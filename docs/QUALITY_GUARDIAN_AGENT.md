# Quality Guardian Agent Documentation

## Overview

The Quality Guardian Agent is the third production agent in the NIGHTSHIFT SENTINEL framework, responsible for independently validating code changes produced by the Engineer Agent before they are approved for release. It provides a sequential validation pipeline that ensures code changes satisfy task requirements, pass automated tests, meet output expectations, and introduce no unacceptable security risks.

## Agent Registration and Lifecycle

### Registration

The Quality Guardian Agent registers with the existing Agent Registry using the `register` method. The registration process:

- Assigns the agent ID `quality-guardian-agent`
- Accepts optional name, instructions, model, and tools parameters
- Uses the compatibility adapter (`normalizeTools`) to normalize tools
- Transitions the agent state to `ready` upon successful registration

### Lifecycle States

The agent supports six established lifecycle states:

1. **registered** — Initial state after registration
2. **ready** — Agent is prepared to accept tasks
3. **running** — Agent is processing a task
4. **completed** — Agent has finished all tasks
5. **failed** — Agent encountered an unrecoverable error
6. **disabled** — Agent is temporarily deactivated

### State Transitions

State transitions are validated through the Agent Registry. Duplicate registration is prevented. The agent records execution statistics including task counts, success/failure rates, and timing metrics.

## Task Processing

### Process Task Method

The `processTask(qualityTask)` method is the primary entry point for task validation. It validates the task contract before processing.

### Supported Task Targets

- **engineerResult** — Validates an Engineer Agent result
- **workflow** — Validates a workflow task
- **deliverable** — Validates a deliverable artifact

### Supported Actions

- **validate** — Validate the target against all quality criteria
- **analyze** — Analyze the target for quality and security issues
- **approve** — Approve the target for release (requires all checks to pass)
- **reject** — Reject the target due to validation failures

### Input Validation

Every task is validated before processing:

1. Task type is verified
2. Target is validated against supported values
3. Action is validated against supported values
4. Engineer result structure is checked for required fields
5. Missing or malformed fields cause rejection

## Validation Pipeline

The Quality Guardian uses a sequential validation pipeline with the following stages:

### Stage 1 — Input Contract Validation

Verifies the Engineer result structure:

- `type` field must be `"engineerResult"`
- `taskId` field must be present and non-empty
- `success` field must be present
- `verdict` field must be present
- `completedStages` field must be present
- `failedStages` field must be present
- `checkpointId` field must be present

### Stage 2 — Execution Evidence Validation

Verifies Engineer execution status:

- `success` field must not be missing
- `output` field must be present and non-empty
- `executionLog` field must be present
- `runtimeMetrics` field must be present with `stepCount` and `maxRetries`
- `completedStages` must not be empty
- `failedStages` must be present
- `checkpointId` must be present and non-empty
- `success` field must be consistent with `verdict` (e.g., verdict `"approved"` requires `success` to be `true`)

### Stage 3 — Security Validation

Uses existing validators:

- **Security Validator** — Checks for secret leakage, unauthorized paths, path traversal, and unsafe operations
- **Output Validator** — Validates output structure and content
- **Contract Validator** — Verifies contract compliance

Checks for:

- Secret leakage in output
- Path traversal attempts
- Unauthorized filesystem access
- Invalid deliverables
- Missing evidence
- Unsafe operations

### Stage 4 — Automated Test Execution

Integrates with existing test execution infrastructure:

- Executes only explicitly allowlisted test commands
- Restricts working directories to the project root
- Captures stdout and stderr
- Captures actual exit codes
- Records execution duration
- Detects timeouts (default 30 seconds)
- Handles missing test scripts gracefully
- Requires actual command execution — exit code 0 alone is not sufficient proof

### Stage 5 — SonarQube Validation

Provides a SonarQube client interface:

- **Project identification** — Retrieve project key
- **Analysis identification** — Retrieve analysis ID
- **Quality-gate status** — Retrieve actual quality-gate status
- **Relevant issue information** — Retrieve issue details
- **Validation timestamps** — Record analysis timestamps
- **Evidence references** — Record analysis references

Key distinctions:

- Analysis completed vs. pending
- Quality gate passed vs. failed vs. pending vs. unavailable
- Missing SonarQube configuration is not treated as success
- Never invent API endpoints or responses

### Stage 6 — Security and Output Validation

Reuses existing validators:

- Security Validator — secret leakage, path traversal, unauthorized access
- Contract Validator — contract compliance
- Output Validator — output structure and content validity

### Stage 7 — Final Verdict

Produces exactly one of these outcomes:

| Verdict | Condition |
|---------|-----------|
| **PASS** | All mandatory validation checks succeed with actual evidence |
| **FAIL** | One or more mandatory checks demonstrably failed |
| **NEEDS_HUMAN_REVIEW** | Evidence is ambiguous or human decision required |
| **BLOCKED** | Required infrastructure or configuration unavailable |

**Critical rule**: BLOCKED must never be converted to PASS.

## Output Contract

The Quality Guardian produces a `qualityGuardianResult` object with these required fields:

| Field | Type | Description |
|-------|------|-------------|
| `type` | `"qualityGuardianResult"` | Output type identifier |
| `taskId` | `string` | Identifier of the validated task |
| `success` | `boolean` | Must be `true` only when verdict is PASS |
| `verdict` | `"approved" | "rejected" | "needs_human_review" | "blocked"` | Final determination |
| `validationResults` | `array` | Per-stage validation results |
| `testResults` | `array` | Test execution results |
| `securityResults` | `object` | Security validation details |
| `sonarResults` | `object` | SonarQube analysis results |
| `completedStages` | `array` | Validation stages that completed successfully |
| `failedStages` | `array` | Validation stages that failed |
| `retryCount` | `number` | Number of retry attempts |
| `checkpointId` | `string` | Identifier of the created checkpoint |
| `errors` | `array` | Collected error messages |
| `warnings` | `array` | Collected warning messages |
| `requiresHumanReview` | `boolean` | Whether human review is needed |

**Critical rule**: The `success` field must be `true` only when verdict is PASS.

## Security Requirements

### Secret Redaction

- Never log access tokens or API keys
- Redact secrets before persistence
- Use the existing Security Validator's `redactSecrets` method
- The `hasSecrets` method detects patterns like `sk-`, `password`, `token`, etc.

### Path Validation

- Validate all filesystem paths
- Restrict command execution to allowlisted commands
- Prevent path traversal (e.g., `../` sequences)
- Validate external API responses

### Command Allowlist

- Only allow explicitly listed test commands
- Reject disallowed commands
- Restrict working directories to project root
- Validate command output against expected patterns

### Output Validation

- Check for secret leakage in all output
- Validate file paths remain inside authorized workspace
- Prevent unauthorized file modifications
- Check for executable content in output (eval, exec, script tags)

## Dependencies and Infrastructure

### Reused Infrastructure

- **Agent Registry** — Agent lifecycle management and registration
- **Checkpoint Manager** — Persistence of validation state and checkpoints
- **Execution Store** — Execution record storage and recovery
- **Event Logger** — Event logging with secret redaction
- **Contract Validator** — Input contract validation
- **Output Validator** — Output structure and content validation
- **Security Validator** — Security and secret detection

### Persistence

The following data is persisted after validation:

- Task ID
- Workflow ID
- Engineer execution ID
- Current validation stage
- Completed validation stages
- Failed validation stages
- Test results
- SonarQube analysis reference
- Quality-gate status
- Final verdict
- Retry count
- Timestamps
- Evidence references

Checkpoints are created after successfully completed validation stages. The agent uses application-level recovery mechanisms for restart recovery, but does not claim Omega-native cross-process recovery.

## Known Limitations

1. Quality Guardian operates as application-level validation, not Omega-native execution
2. SonarQube integration requires proper configuration — unavailable SonarQube should not produce PASS
3. Automated test execution is restricted to allowlisted commands only
4. Security validation depends on Output Validator and Security Validator accuracy
5. Quality Guardian cannot execute arbitrary code or modify its own verdict
6. Missing required validation results must not be interpreted as success
7. Exit code 0 alone is not sufficient proof of successful execution
8. Quality Guardian must never fabricate successful validation results or evidence

## Acceptance Checklist (12-Point)

1. ✅ Quality Guardian implementation exists at `src/agents/quality-guardian-agent.mjs`
2. ✅ Agent Registry integration works
3. ✅ Lifecycle management works (6 states, transitions)
4. ✅ Task contracts validate correctly
5. ✅ Engineer execution evidence is verified
6. ✅ Workspace validation works
7. ✅ Automated tests execute (allowlisted commands only)
8. ✅ SonarQube integration handles quality-gate status
9. ✅ Actual quality-gate status is retrieved (or honestly marked unavailable)
10. ✅ Commit SHA association is verified
11. ✅ Security validation works
12. ✅ All four verdicts (PASS, FAIL, NEEDS_HUMAN_REVIEW, BLOCKED) work correctly

## Event Logging Events

The Quality Guardian logs the following event types using the existing Event Logger:

- `quality_task_submitted` — When a task is submitted for validation
- `input_validation_completed` — When input contract validation completes
- `execution_evidence_verified` — When execution evidence validation completes
- `workspace_validation_completed` — When workspace validation completes
- `tests_started` — When test execution begins
- `tests_completed` — When test execution completes
- `sonarqube_analysis_started` — When SonarQube analysis begins
- `sonarqube_analysis_completed` — When SonarQube analysis completes
- `quality_gate_retrieved` — When quality-gate status is retrieved
- `security_validation_completed` — When security validation completes
- `quality_verdict_generated` — When final verdict is determined
- `quality_validation_failed` — When validation fails
- `quality_validation_blocked` — When validation is blocked due to missing infrastructure
- `checkpoint_created` — When a checkpoint is created after successful stage completion