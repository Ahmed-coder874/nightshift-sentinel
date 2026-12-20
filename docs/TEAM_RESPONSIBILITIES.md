# Nightshift Sentinel — Team Responsibilities

## 5.1 Overview

This document proposes a practical division of responsibilities for the four human contributors to the Nightshift Sentinel competition project. Each contributor owns specific domains, with clear integration points and shared responsibilities.

## 5.2 Contributor Roles

### Contributor A — AI and Agent Orchestration Lead

**Primary Focus:** Omega agent workflows, multi-agent orchestration, Tirion integration, and overall system flow.

**Responsibilities:**
- Design and implement Omega workflows (`defineWorkflow`, `AgentWorkflowRunner`)
- Implement durable run management (`DurableRunController`, `DurableRunWorker`)
- Integrate Tirion CLI via governed commands or subagent pattern
- Design agent mailbox delegation cycles (send/claim/ack)
- Implement agent specifications and tool registries
- Optimize model prompts and tool schemas for Omega runtime
- Ensure crash recovery (SIGKILL, stale worker) works across all phases
- Configure `maxRunDurationMs`, `idleTimeoutMs`, and checkpoint intervals

**Specific Deliverables:**
- `scripts/first-workflow.mjs` — Omega foundation workflow
- `scripts/discovery-workflow.mjs` — Technical debt discovery
- `scripts/tirion-integration.mjs` — Tirion CLI orchestration
- `scripts/recovery/recovery.mjs` — Crash recovery script
- `docs/OMEGA_FRAMEWORK_RESEARCH.md` — Omega capability research (primary author)
- `docs/SYSTEM_ARCHITECTURE.md` — System architecture (primary author)
- Milestone gate reviews and architecture decisions

**Required Omega Expertise:**
- Deep familiarity with `omega-core` dist declarations (`workflow.d.ts`, `durable-task-*.d.ts`, `agent-mailbox*.d.ts`)
- Experience with `DurableRunController`/`DurableRunWorker` lifecycle
- Understanding of `onEvent` checkpoint handlers and atomic write patterns
- Familiarity with `AgentWorkflowRunner` and superstep/resume mechanics
- Knowledge of `FileDurableRunStore` vs `SqliteDurableRunStore` trade-offs

**Time Allocation:** ~40% of total project effort

---

### Contributor B — Backend and Integrations Lead

**Primary Focus:** SonarQube integration, GitHub API, test execution, and external system integrations.

**Responsibilities:**
- Design and implement SonarQube query tool and quality gate logic
- Implement GitHub PR creation (mock API for competition, real API optional)
- Design and implement test execution tool (`run_tests`)
- Integrate all external system APIs (SonarQube, GitHub, test runners)
- Configure environment variables and API key management (Windows PowerShell)
- Set up `.omega/` directory structure and persistent storage design
- Implement progress logging and status reporting system
- Ensure Windows PowerShell compatibility for all CLI commands
- Manage antivirus exclusion recommendations for `.omega/` directory
- Configure `OMEGA_*` environment variables for Windows

**Specific Deliverables:**
- `scripts/tools/sonarqube-query.mjs` — SonarQube integration tool
- `scripts/tools/run-tests.mjs` — Test execution tool
- `scripts/tools/create-github-pr.mjs` — GitHub PR creation tool
- `scripts/github/mock-client.mjs` — Mock GitHub client (competition)
- `scripts/reporting/progress.mjs` — Progress logging and status history
- `scripts/run-six-hour-unattended.mjs` — Six-hour unattended entry point
- `docs/TEAM_RESPONSIBILITIES.md` (secondary author)
- `docs/TECHNICAL_DECISIONS.md` (secondary author)

**Required Integration Expertise:**
- SonarQube API (Quality Gate API, Technical Debt API) — or mock design for competition
- GitHub REST API (pull creation, branch management, comments) — or mock design
- Node.js `child_process` for test execution and CLI commands
- Windows PowerShell environment variable management (`set VAR=value`)
- File I/O patterns (atomic writes, checkpoint savers from Cookbook 39)
- Best practices for API key storage and environment variable separation

**Time Allocation:** ~30% of total project effort

---

### Contributor C — Frontend and User Experience Lead

**Primary Focus:** CLI design, status reporting, demonstration script, and competition presentation.

**Responsibilities:**
- Design the six-hour unattended execution CLI entry point
- Design progress logging format and status history output
- Create demonstration script and competition walkthrough
- Design project folder structure and documentation organization
- Prepare competition presentation materials and slides
- Format all output for Windows console readability
- Ensure all scripts have clear usage instructions and error handling
- Design the visual design of any console output or reports
- Create the `docs/DEMONSTRATION_SCRIPT.md` and `docs/COMPETITION_CHECKLIST.md`

**Specific Deliverables:**
- `scripts/run-six-hour-unattended.mjs` — Main entry point (co-lead with Contributor B)
- `docs/DEMONSTRATION_SCRIPT.md` — Primary author
- `docs/COMPETITION_CHECKLIST.md` — Primary author
- `docs/PROJECT_OVERVIEW.md` (co-lead with Contributor A)
- All script usage messages and help text
- Console output formatting for Windows readability
- Error messages that are clear and actionable on Windows

**Required UX/Frontend Expertise:**
- Windows console output design (line clearing, progress bars, color if appropriate)
- Readable error message design (actionable, not technical jargon where possible)
- Documentation structure and navigation
- Presentation and demo flow design
- Clear usage instructions for non-technical reviewers

**Time Allocation:** ~20% of total project effort

---

### Contributor D — Testing, Evaluation, and Documentation Lead

**Primary Focus:** Test suites, evaluation metrics, documentation quality, and OPEN QUESTIONS management.

**Responsibilities:**
- Design and write test suites for all Omega workflows
- Design evaluation metrics (success rates, crash recovery rates, phase completion rates)
- Write and maintain all 6 planning documents in `docs/`
- Manage OPEN QUESTIONS section across all documents
- Ensure no API keys or secrets are exposed in any file
- Create and run integration tests between phases
- Design the technical decisions rationale document
- Verify TypeScript compatibility with Omega `.d.ts` files
- Set up the project health dashboard (basic metrics)

**Specific Deliverables:**
- `tests/omega-basics.test.mjs` — Omega API fundamental tests
- `tests/discovery-tests.test.mjs` — Discovery workflow tests
- `tests/tirion-integration.test.mjs` — Tirion integration tests
- `tests/validation-tests.test.mjs` — Validation and test results
- `tests/pr-tests.test.mjs` — PR creation and validation tests
- `docs/TECHNICAL_DECISIONS.md` — Primary author
- `docs/PROJECT_OVERVIEW.md` (co-lead with Contributor A)
- ALL other `docs/` files populated and verified
- Test coverage report and metric calculations

**Required Testing/Evaluation Expertise:**
- JavaScript test writing (assertions, test organization)
- Omega API test patterns (fixture-based, no API key needed)
- Metric calculation (success rates, phase completion, recovery rates)
- Technical writing and documentation standards (Diataxis-inspired)
- OPEN QUESTIONS tracking and decision logging
- TypeScript declaration compatibility checking (`*.d.ts` files)

**Time Allocation:** ~10% of total project effort

---

## 5.3 Integration Points and Collaboration

### 5.3.1 Daily Coordination

| Activity | Lead | Participants | Frequency |
| --- | --- | --- | --- |
| **Morning stand-up** | Contributor A | All 4 contributors | Daily (15 min) |
| **Omega API review** | Contributor A | All 4 contributors | Twice weekly |
| **Integration test** | Contributor B | Contributor A + C | End of each phase |
| **Documentation sync** | Contributor D | All 4 contributors | Weekly |
| **Six-hour run prep** | Contributors B + C | Contributor A | Before Phase 6 |

### 5.3.2 File and State Sharing

**Shared State:**
- `.omega/` directory: All contributors read/write as needed
  - `runs.json` / `runs.sqlite` — Durable run store (Contributor B primary)
  - `checkpoints.jsonl` — Workflow checkpoints (Contributor A primary)
  - `checkpoints/` — Per-checkpoint JSON files (All)
  - `mailboxes.json` — Agent sessions (Contributor A primary)

**Code Sharing:**
- `scripts/` directory: All contributors add tools/workflows
- `scripts/tools/` — Individual tool implementations
- `scripts/workflows/` — Workflow definitions
- `tests/` — Test suites (Contributor D primary, all contribute tests)

**Documentation Sharing:**
- `docs/` — All 6 documents (Contributor D primary, all contribute)
- Decisions logged in `docs/TECHNICAL_DECISIONS.md`
- OPEN QUESTIONS tracked across all documents

### 5.3.3 Integration Responsibilities

| Integration Point | Owner | Handoff |
| --- | --- | --- |
| **Omega → Tirion** | Contributor A | Hands off environment config to Contributor B |
| **SonarQube results** | Contributor B | Passes verdict to Contributor A for workflow continuation |
| **GitHub PR creation** | Contributor B | Returns PR number to Contributor D for documentation |
| **Crash recovery** | Contributor A | Tests recovery; Contributor D documents results |
| **Six-hour configuration** | Contributors B + C | Contributor A integrates into worker runner |
| **Documentation updates** | Contributor D | All contributors propose updates; D finalizes |

### 5.3.3 Conflict Resolution

**If two contributors modify the same file:**
1. The file owner (by domain) has final veto
2. If unclear, Contributor D mediates and decides based on project goals
3. All changes logged in `docs/TECHNICAL_DECISIONS.md`
4. Git `git stash` used before modifications; `git merge` after resolution

### 5.3.4 Dependency Chain

```
Contributor A (Orchestration)
    ↓ designs workflow flow
    ↓
Contributor B (Integrations) 
    ↓ adds external system APIs (SonarQube, GitHub)
    ↓
Contributor C (UX) 
    ↓ designs CLI and demo flow
    ↓
Contributor D (Testing/Docs) 
    ↓ writes tests and documents everything
    ↓
Back to Contributor A (verify workflow still works)
```

---

## 5.4 Shared Configuration (Windows)

### 5.4.1 Environment Variables (PowerShell compatible)

| Variable | Value | Set by | Description |
| --- | --- | --- | --- |
| `OMEGA_MODEL` | `openai:gpt-4o-mini` | All (default) | Default model for all runs |
| `OMEGA_STORE_ENCRYPTION` | `off` | Contributor B | Disable encryption for simplicity |
| `OMEGA_NO_UPDATE_CHECK` | `1` | Contributor B | Suppress CLI update checks |
| `OTEOL_EXPORTER_OTLP_ENDPOINT` | `` (empty) | Contributor B | Disable telemetry |
| `OMEGA_STORE_KEY` | (generated) | Contributor B (first save) | AES-256-GCM key (if encryption enabled) |
| `OMEGA_API_KEY_ENV` | `OPENAI_API_KEY` | Contributor B | If using live model with API key |

**PowerShell set examples:**
```powershell
# Session-level (current session only)
set OMEGA_MODEL=openai:gpt-4o-mini
set OMEGA_STORE_ENCRYPTION=off

# Persist to profile (all sessions)
# Add to $PROFILE.CurrentUserAllHosts:
#   set OMEGA_MODEL=openai:gpt-4o-mini
#   set OMEGA_STORE_ENCRYPTION=off
```

**Batch file examples:**
```batch
@echo off
set OMEGA_MODEL=openai:gpt-4o-mini
set OMEGA_STORE_ENCRYPTION=off
node scripts\run-six-hour-unattended.mjs %*
```

### 5.4.2 Directory Structure (Shared)

```
E:\Projects\NIGHTSHIFT-SENTINEL\
├── .omega/                    # Persistent storage (ALL contributors)
│   ├── runs.json              # Durable runs (Contributor B)
│   ├── runs.sqlite            # Optional SQLite store (Contributor B)
│   ├── checkpoints/           # Per-checkpoint JSON files (Contributor A)
│   ├── checkpoints.jsonl      # Checkpoint history (Contributor A)
│   ├── mailboxes.json         # Agent sessions (Contributor A)
│   └── run-status.log         # Progress logging (Contributor C)
│
├── scripts/                   # All scripts (ALL contributors)
│   ├── tools/                 # Individual tool implementations
│   │   ├── list-files.mjs
│   │   ├── read-file.mjs
│   │   ├── sonarqube-query.mjs
│   │   ├── run-tests.mjs
│   │   └── create-github-pr.mjs
│   ├── workflows/             # Workflow definitions
│   │   ├── discovery-workflow.mjs
│   │   ├── validated-repair-workflow.mjs
│   │   └── pr-creation-workflow.mjs
│   ├── tirion-integration.mjs # Tirion orchestration (Contributor A)
│   ├── recovery/              # Crash recovery scripts (Contributor A)
│   ├── reporting/             # Progress logging (Contributor C)
│   └── run-six-hour-unattended.mjs (Contributor C)
│
├── tests/                     # Test suites (Contributor D)
│   ├── omega-basics.test.mjs
│   ├── discovery-tests.test.mjs
│   ├── tirion-integration.test.mjs
│   ├── validation-tests.test.mjs
│   └── pr-tests.test.mjs
│
├── docs/                      # All 6 planning documents (Contributor D)
│   ├── PROJECT_OVERVIEW.md
│   ├── OMEGA_FRAMEWORK_RESEARCH.md
│   ├── SYSTEM_ARCHITECTURE.md
# IMPLEMENTATION_ROADMAP.md
# TEAM_RESPONSIBILITIES.md
# TECHNICAL_DECISIONS.md
│   └── DEMONSTRATION_SCRIPT.md
│   └── COMPETITION_CHECKLIST.md
│
└── package.json               # Project dependencies (shared)
```

### 5.5 Communication Guidelines

| Topic | Channel | Response Expectation |
| --- | --- | --- |
| **Urgent blocker** | Direct message / call | Within 2 hours |
| **Omega API question** | Discussion thread | Within 24 hours |
| **Integration question** | Discussion thread | Within 48 hours |
| **Documentation update** | Docs repository | Within 48 hours |
| ** Weekly status** | Written update | Every Friday EOD |

### 5.6 Escalation Path

| Issue Level | Resolution | Authority |
| --- | --- | --- |
| **Minor code conflict** | Git merge with review | Contributor D mediates |
| **Omega API disagreement** | Design decision document | Contributor A (Omega expertise) |
| **Integration design dispute** | Prototyping session | Contributor A + B pair 2 hours |
| **Six-hour run failure** | Debug session + fix | Contributor A + B pair 4 hours |
| **Documentation omission** | Add to docs; update checklist | Contributor D responsibility |

---

## 5.7 Recognition and Handoff

**Phase Completion Handoff:**
At the end of each phase, the phase lead prepares a handoff document containing:
1. What was completed
2. Known issues or open questions
3. State of `.omega/` persistent storage
4. Test results and coverage
5. What the next phase needs to start
6. Any environment or configuration changes

**Handoff documents are stored in `docs/phase-handoffs/`** (created as needed).

**Final Project Handoff:**
Upon competition submission, all contributors receive:
1. Complete `.omega/` directory state
2. All source scripts and workflows
3. All documentation (`docs/` directory)
4. Test suite results and metric calculations
5. Competition submission package preparation

---