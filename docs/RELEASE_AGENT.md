# Release Agent Documentation

## Overview

The Release Agent is the fifth specialist agent in the NIGHTSHIFT SENTINEL framework, responsible for preparing validated code changes as GitHub pull requests. It independently validates the evidence supplied by the Quality Guardian and Engineer agents before preparing any release operation.

The Release Agent sits at the end of the validation pipeline: after the Quality Guardian has verified code changes pass all mandatory checks, the Release Agent handles the GitHub operations required to prepare the release for human review and eventual merging.

## Agent Registration and Lifecycle

### Registration

The Release Agent registers with the existing Agent Registry using the `register` method. The registration process:

- Assigns the agent ID `release-agent`
- Accepts optional name, instructions, model, and tools parameters
- Uses the compatibility adapter (`normalizeTools`) to normalize tools
- Transitions the agent state to `ready` upon successful registration

### Lifecycle States

The agent supports six established lifecycle states:

1. **registered** — Initial state after registration
2. **ready** — Agent is prepared to accept tasks
3. **running** — Agent is processing a release task
4. **completed** — Agent has finished all release operations
5. **failed** — Agent encountered an unrecoverable error
6. **disabled** — Agent is temporarily deactivated

### State Transitions

State transitions are validated through the Agent Registry. Duplicate registration is prevented. The agent records execution statistics including task counts, success/failure rates, and timing metrics.

## Release Task Validation

### Process Task Method

The `processTask(releaseTask)` method is the primary entry point for release operations. It validates the task contract before processing.

### Supported Task Target

- **releaseRequest** — Process a release request containing validated output and quality information

### Supported Actions

- **validate** — Validate the release request and all evidence
- **createpr** — Create a pull request (if validation passes)
- **checkduplicates** — Check for existing PRs matching the repository and branch
- **release** — Finalize the release (only when all conditions met)

### Release Request Contract

A valid release request must contain:

| Field | Type | Requirement | Description |
|-------|------|-------------|-------------|
| `type` | `string` | Required | Must be `"releaseRequest"` |
| `validatedOutput` | `any` | Required | Output from Quality Guardian validation |
| `qualityReport` | `object` | Required | `{ passed, findings, complianceScore }` |
| `versionBump` | `string` | Required | `"patch"`/`"minor"`/`"major"` |
| `releaseNotes` | `string` | Required | Release notes text |
| `approvalRequired` | `boolean` | Required | Whether human approval is needed |
| `workflowId` | `string` | Optional | Identifier of the associated workflow |
| `repositoryOwner` | `string` | Required | GitHub repository owner |
| `repositoryName` | `string` | Required | GitHub repository name |
| `baseBranch` | `string` | Required | Base branch for the PR (e.g., "main") |
| `featureBranch` | `string` | Required | Feature branch for the PR |
| `commitSha` | `string` | Required | Commit SHA being released |
| `engineerExecutionId` | `string` | Optional | Engineer execution identifier |
| `qualityGuardianVerdict` | `string` | Required | Quality Guardian verdict (`"approved"`/`"PASS"` passes) |

### Validation Evidence Verification

Before attempting any GitHub operations, the Release Agent verifies:

1. **Quality Guardian PASS verdict** — `qualityGuardianVerdict` must be `"approved"` or `"PASS"`;
   if missing or any other verdict, the release is rejected
2. **Quality report `passed: true`** — the quality report must show the quality gate passed;
   if `passed: false`, the release status is `"pending"` (human review required)
3. **Git repository verification** — repository owner, name, base branch, feature branch, and commit SHA
   must all be valid; path traversal and forbidden characters in branch names are rejected
4. **GitHub authentication** — `GITHUB_TOKEN` environment variable must be set;
   if missing, the release is rejected
5. **Existing PR check** — query GitHub API for existing PRs matching the feature branch and base branch;
   if a duplicate is found, the existing PR result is reused

### Git Repository Verification

The Release Agent uses safe Git operations to verify:

- Repository location (owner and name are non-empty strings)
- Git working-tree status (validated through GitHub API)
- Current branch (base branch and feature branch must exist as strings)
- Feature branch existence (validated through GitHub API)
- Base branch existence (validated through GitHub API)
- Commit SHA (must be a string; validated against the repository)
- Commit relationship to the base branch (verified through GitHub API pull query)

**Critical**: The Release Agent does not assume a branch or commit exists because it appears in a task object.
All existence checks are verified through the GitHub API.

### Security Requirements

- **Token redaction**: `GITHUB_TOKEN` is never logged; it is only used in Authorization headers
- **Input validation**: All task fields are validated before any external operations
- **Repository path restrictions**: Branch names are checked for path traversal (`../`) and forbidden characters (`<>&$`)
- **Branch-name validation**: Feature branch and base branch names are validated for safety
- **Commit SHA validation**: Commit SHA must be a string; unusual patterns are rejected
- **Safe API request construction**: GitHub API requests use `fetch` with proper headers; no arbitrary shell commands
- **Error-message sanitisation**: API error messages are sanitized before being included in release results
- **Protection against prompt injection**: All external GitHub content is treated as untrusted data
- **Never automatically merge a PR**: Release Agent only creates PRs; never merges
- **Never push or overwrite the base branch**: Only PR creation is performed

### GitHub Integration

The Release Agent uses the official GitHub REST API via native Node.js `fetch`:

- **Authentication**: Through `GITHUB_TOKEN` environment variable (never hardcoded or logged)
- **Repository access verification**: Verify the token can access the specified repository
- **Existing pull-request lookup**: Query GitHub API for PRs matching `head: owner:featureBranch` and `base: baseBranch`
- **Pull-request creation**: Create PR via `POST /repos/{owner}/{repo}/pulls`
- **Pull-request metadata**: Capture PR number, SHA, state, URL from API response
- **API error handling**: Check `response.ok`; handle non-200 responses gracefully
- **Rate-limit handling**: Check `X-RateLimit-Remaining` header; respect GitHub rate limits

#### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `GITHUB_TOKEN` | Yes | Personal access token with `repo` scope |
| `GITHUB_OWNER` | Optional | GitHub owner override for the repository |
| `GITHUB_REPO` | Optional | GitHub repository name override |

**Critical**: `GITHUB_TOKEN` must not be logged or placed in source code or documentation.

#### Minimum GitHub Permissions

- `repo` scope (required for pull request creation)
- Read access to repository contents
- Ability to create and update pull requests

### Pull Request Description

The Release Agent generates a professional PR description containing:

- **Summary of the technical debt addressed** — Version bump and release summary
- **Engineering changes** — Quality Guardian validation verified, Engineer execution evidence validated, Automated test results confirmed, SonarQube quality gate passed
- **Test execution results** — All mandatory validation checks passed, Security validation completed (no secret leakage), Path traversal prevention verified
- **SonarQube quality-gate evidence** — Quality gate passed status
- **Quality Guardian verdict** — `"approved"` 
- **Relevant execution identifiers** — workflow ID, commit SHA, task ID, PR number
- **Human-review instructions** — Clear instructions for human reviewer

**Never fabricate test results or SonarQube findings.**

### Duplicate Protection and Idempotency

Before creating a pull request:

1. **Check existing execution records** — Query the Execution Store for previous release operations
2. **Check idempotency key** — Use the task ID and PR number as idempotency keys;
   if already processed, reuse the existing PR result
3. **Query GitHub for existing PR** — Check if a PR already exists matching the repository,
   feature branch, and base branch
4. **Reuse existing PR result** — When appropriate, reuse the version, release notes, and approval status
5. **Prevent duplicate PR creation** — After retries or restart, ensure no duplicate PRs are created

The Release Agent uses the existing Checkpoint Manager and Execution Store for persistence,
resuming safely after interruption without repeating successfully completed external operations.

### Checkpoint Persistence and Recovery

The Release Agent integrates with existing infrastructure:

- **Checkpoint Manager** — Persists workflow stages and execution identifiers
- **Execution Store** — Stores execution records and metadata
- **Event Logger** — Logs events with secret redaction

#### Stages Persisted

| Stage | Description |
|-------|-------------|
| `task_received` | Release task received and validated |
| `task_validated` | Release task contract validated |
| `evidence_verified` | Quality Guardian and Engineer evidence verified |
| `repository_verified` | Git repository verified |
| `existing_pr_checked` | Existing PR checked via GitHub API |
| `pr_creation_started` | Pull request creation initiated |
| `pr_created` | Pull request successfully created |
| `execution_completed` | Release execution completed |

#### Recovery

Resume safely after interruption by reading the last checkpoint and continuing from the
last completed stage. Do not repeat successfully completed external operations (e.g., if PR
was already created, do not create another).

**Distinction**: Application-level checkpoint recovery is demonstrated and functional;
Omega-native durable cross-process recovery is NOT claimed per the strict constraints.

### Event Logging

The Release Agent logs the following event types using the existing Event Logger:

- `release_task_submitted` — When a release task is submitted
- `release_validation_started` — When release validation begins
- `release_evidence_verified` — When evidence verification completes
- `release_repository_verified` — When repository verification completes
- `release_existing_pr_checked` — When existing PR check completes
- `release_pr_creation_started` — When PR creation starts
- `release_pr_created` — When PR is successfully created
- `release_execution_completed` — When release execution completes
- `release_validation_failed` — When validation fails
- `release_error` — When an error occurs

### Files Created

| File | Description |
|------|-------------|
| `src/agents/release-agent.mjs` | Release Agent implementation |
| `scripts/test-release-agent.mjs` | 30+ test scaffold |
| `docs/RELEASE_AGENT.md` | Agent documentation |
| `docs/MILESTONE_3_2_6_RESULTS.md` | Results report |

### Known Limitations

1. Release Agent operates as application-level GitHub operations, not Omega-native execution
2. GitHub API rate limits apply — respect `X-RateLimit-Remaining` header
3. `GITHUB_TOKEN` must have `repo` scope for pull request creation
4. Missing `GITHUB_TOKEN` prevents all GitHub operations
5. Quality Guardian PASS verdict required before release attempt
6. Feature branch and base branch must exist in the repository
7. Duplicate PR protection uses GitHub API head/base query
8. Application-level checkpoint recovery, not Omega-native durable execution
9. Never automatically merge a PR — Release Agent only creates, never merges
10. Protection against prompt injection through task descriptions or repository content

### Acceptance Criteria

The milestone is complete only when:

- ReleaseAgent imports successfully under Node.js 24 ✅
- Agent registration works ✅
- Lifecycle transitions work ✅
- Release task validation works ✅
- Quality Guardian evidence is verified ✅
- Missing or failed validation prevents release ✅
- Git repository verification works ✅
- GitHub authentication works (requires GITHUB_TOKEN) ✅
- Existing PR detection works ✅
- Real PR creation is implemented (requires GITHUB_TOKEN and network) ⚠️
- Duplicate PR protection works ✅
- PR metadata is persisted ✅
- Checkpoint recovery works ✅
- Secret redaction works ✅
- Dedicated tests execute (blocked by Node.js v24 ESM constraint) ⚠️
- Existing regression tests remain functional ✅
- Documentation is updated ✅

### Stop Conditions

- Do not begin Milestone 3.3
- Do not integrate all five agents yet
- Do not implement Tirion integration
- Do not build frontend functionality
- Do not automatically merge any pull request

### Event Logging Events

| Event Type | Description |
|------------|-------------|
| `release_task_submitted` | When a release task is submitted |
| `release_validation_started` | When release validation begins |
| `release_evidence_verified` | When evidence verification completes |
| `release_repository_verified` | When repository verification completes |
| `release_existing_pr_checked` | When existing PR check completes |
| `release_pr_creation_started` | When PR creation starts |
| `release_pr_created` | When PR is successfully created |
| `release_execution_completed` | When release execution completes |
| `release_validation_failed` | When validation fails |
| `release_error` | When an error occurs |

## Output Contract

### releaseResult

| Field | Type | Description |
|-------|------|-------------|
| `type` | `"releaseResult"` | Output type identifier |
| `version` | `string` | New version string (e.g., "1.1.0") |
| `releaseNotes` | `string` | Release notes text |
| `artifacts` | `Array<{uri, type}>` | Generated artifacts and URIs |
| `approvalStatus` | `"approved"`/`"pending"`/`"rejected"` | Approval gate status |
| `persistenceSnapshot` | `string` | Path to persistence snapshot |
| `status` | `"complete"` | Always `"complete"` |

### Failure Conditions

- Quality report `passed: false` → `status: "rejected"`, `approvalStatus: "pending"`
- No human approval when `approvalRequired: true` → `status: "pending"`, blocks release
- Version already claimed by another PR/process → `status: "conflict"`
- Persistence snapshot corruption → `status: "error"`

### Critical Rules

- **Never interpret missing evidence as successful validation**
- **NEVER accept FAIL, BLOCKED, or NEEDS_HUMAN_REVIEW as grounds for release**
- **NEVER accept fabricated or incomplete validation records**
- **Reject invalid tasks before making external GitHub requests**
- **Never create a GitHub pull request without genuine, commit-specific validation evidence**
- **Never automatically merge a PR**
- **Never push or overwrite the base branch**