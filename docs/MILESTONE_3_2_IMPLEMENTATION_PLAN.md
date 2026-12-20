# Nightshift Sentinel — Milestone 3.2.1: Shared Infrastructure Implementation Plan

## 1. Overview

This document describes the implementation of Milestone 3.2.1: Shared Infrastructure.
The infrastructure establishes the shared foundation for the five logical agents
(Scout, Architect, Engineer, Quality Guardian, Release Agent) defined in the
Milestone 3.1 architecture.

**Developer approval granted**: Milestone 3.1 architecture (`docs/MILESTONE_3_1_ARCHITECTURE.md`)
was approved, enabling Milestone 3.2 implementation.

## 2. Constraints (Carrying Forward from Milestone 3.1)

| Constraint | Status |
| --- | --- |
| Keep all @future-agi/omega-* packages at v1.5.0 | ✅ No upgrades |
| Do not modify anything inside node_modules/ | ✅ Verified |
| Do not delete or overwrite existing working scripts | ✅ Preserved |
| Preserve compat-agency.mjs | ✅ Untouched |
| Reuse normalizeTools(), safeAgentOptions(), safeRunAgent(), safeAgent() | ✅ Imported from compat-agency.mjs |
| Preserve all Milestone 2 custom crash-recovery functionality | ✅ Untouched |
| Do not implement Tirion integration | ✅ Not implemented |
| Do not build frontend components | ✅ Not built |
| Do not claim Omega-native cross-process recovery | ✅ Application-level only |
| Do not treat Omega run status of "failed" as proof of no success | ✅ Design acknowledged |
| Do not fabricate test results or execution evidence | ✅ Strict standards |

## 3. Repository Inspection (Pre-Implementation)

### 3.1 Existing Structure

| Item | Description |
| --- | --- |
| **package.json** | Omega v1.5.0 dependencies; `type: "commonjs"` |
| **compat-agency.mjs** | `normalizeTools()`, `safeAgentOptions()`, `safeRunAgent()`, `safeAgent()` |
| **scripts/** | 6 existing test scripts (crash recovery, durable worker, workflow runner, etc.) |
| **docs/** | Milestone 1-3.1 documentation; ALL preserved |
| **.omega/** | `runs.json`, `runs.json.encrypted`, `checkpoints/execution-state.json` |
| **Omega APIs verified** | `createOmega`, `tool`, `defineWorkflow`, `DurableRunController`, `FileDurableRunStore`, `DurableRunWorker`, `AgentWorkflowRunner` |
| **Omega APIs limited** | Native cross-process recovery API not available; DurableRunWorker status "failed" |

### 3.2 Reused Implementations

| Module | Source | Reason |
| --- | --- | --- |
| `normalizeTools()` | `compat-agency.mjs` | Prevents `listedAgentTools` bug |
| `safeAgentOptions()` | `compat-agency.mjs` | Normalizes agent options |
| `safeRunAgent()` | `compat-agency.mjs` | Wraps runAgent with normalization |
| `safeAgent()` | `compat-agency.mjs` | Wraps agent() with normalization |
| Crash recovery test scripts | `scripts/` | Preserved without modification |
| Omega integration patterns | Existing scripts | Reused patterns for durability |

## 4. Infrastructure Modules Implemented

### 4.1 src/orchestration/agent-registry.mjs

**Responsibility**: Agent lifecycle management (register, retrieve, list, lifecycle states).

**Features**:
- Register agents with ID validation and duplicate prevention
- Retrieve agents by ID
- List all registered agents
- Validate agent required metadata (name, instructions, model, tools)
- Lifecycle state transitions: registered ↔ ready ↔ running ↔ completed ↔ failed ↔ disabled
- Invalid state transition prevention
- Persistence to `.omega/agent-registry.json`
- Run/failure counting statistics
- Agent statistics (total, by state, run/failure totals)

**Public interface**:
- `AgentRegistry` class
- `LIFECYCLE_STATES` type union
- `register(agent)`, `get(id)`, `list()`, `has(id)`, `validateRegistration(agent)`, `updateState(id, state)`, `incrementRunCount(id)`, `incrementFailureCount(id)`, `getStatistics()`

### 4.2 src/orchestration/workflow-manager.mjs

**Responsibility**: Application-level workflow definition and execution state management.

**Features**:
- Create workflow definitions with steps, tools, arguments
- Workflow states: submitted, in_progress, checkpointed, completed, failed, cancelled
- Step states: pending, running, completed, skipped, failed
- Advance step, complete current step, complete workflow, fail workflow, cancel workflow
- Retry step with max retry limits
- Workflow statistics (total, by state, step counts)
- Persistence to `.omega/workflow-state.json`
- Idempotency key support per step

**Public interface**:
- `WorkflowManager` class
- `WORKFLOW_STATES`, `STEP_STATES` type unions
- `create(def)`, `get(id)`, `list()`, `getCurrentStep(id)`, `advanceStep(id)`, `completeCurrentStep(id, result)`, `completeWorkflow(id)`, `failWorkflow(id, error)`, `cancelWorkflow(id)`, `retryStep(id, index?)`, `getStatistics()`

### 4.3 src/orchestration/sentinel-orchestrator.mjs

**Responsibility**: Orchestration foundation integrating registry, workflow manager,
checkpoint manager, execution store, and event logger.

**Features**:
- Agent registration integration via `registerAgent()`
- Workflow creation via `createWorkflow()`
- Workflow retrieval and listing
- Controlled test workflow execution via `executeStep()` and `executeTestWorkflow()`
- Checkpoint coordination via `checkpointManager`
- Event logging via `eventLogger`
- Structured error handling
- Does NOT automatically execute release operations or invoke Tirion

**Public interface**:
- `Orchestrator` class
- `OrchestratorConfig` type
- `registerAgent(agent)`, `createWorkflow(def)`, `getWorkflow(id)`, `listWorkflows()`, `executeStep(wfId, agentId, stepIndex?)`, `executeTestWorkflow(wfId, agentId)`, `getStatistics()`, `persist()`

### 4.4 src/persistence/checkpoint-manager.mjs

**Responsibility**: Durable application-level checkpoint handling.

**Features**:
- Checkpoint persistence to `.omega/checkpoints/`
- Required fields: checkpointId, workflowId, runId, timestamp, state, completedSteps, idempotencyKeys, retryCount, maxRetries
- Atomic file replacement (write temp + rename)
- Read checkpoints after process restart
- Validate checkpoint schema
- Prevent accidental overwriting of unrelated workflows
- Get checkpoint for specific workflow (most recent)
- Delete checkpoint
- Corrupted file handling (skip, don't crash)
- Persist statistics (total, by workflow, average retry count)

**Public interface**:
- `CheckpointManager` class
- `create({workflowId, runId, state, completedSteps, idempotencyKeys, retryCount, maxRetries})`, `get(id)`, `list()`, `update({checkpointId, state, completedSteps, idempotencyKeys, retryCount, maxRetries})`, `delete(id)`, `getForWorkflow(workflowId)`, `validate(id)`, `persist()`, `getStatistics()`

### 4.5 src/persistence/execution-store.mjs

**Responsibility**: Application-level execution store for workflow metadata and results.

**Features**:
- Storage in `.omega/execution/` directory
- Does NOT directly modify Omega's encrypted runs.json
- Keeps application-owned persistence separate from Omega-owned persistence
- Execution record fields: recordId, workflowId, runId, agentId, agentName, step, status, output, error, timestamps, retry counts
- Create, get, list records
- Get records for workflow or agent
- Update record status/output/retry count
- Validate record schema
- Persistence to individual JSON files
- Statistics (total, by status, by workflow, average retry count)

**Public interface**:
- `ExecutionStore` class
- `create({workflowId, runId, agentId, agentName, step, status?})`, `get(id)`, `list()`, `getForWorkflow(workflowId)`, `getForAgent(agentId)`, `update({recordId, status, output, error, retryCount})`, `validate(id)`, `persist()`, `getStatistics()`

### 4.6 src/persistence/event-logger.mjs

**Responsibility**: Structured JSONL (one JSON object per line) logging.

**Features**:
- Location: `.omega/logs/execution-events.log`
- Append-only logging (one valid JSON object per line)
- Optional logging via `EXECUTION_LOGGING=1` environment variable
- Secret redaction before persistence (API keys, bearer tokens, passwords)
- Handle malformed historical entries safely (skip, don't crash)
- Get events by type, workflow, agent, run
- Get all events read safely

**Public interface**:
- `EventLogger` class
- `log(event)`, `readAll()`, `getByType(eventType)`, `getForWorkflow(workflowId)`, `getForAgent(agentId)`, `getForRun(runId)`, `exists()`, `size()`, `persist()`

### 4.7 src/validation/contract-validator.mjs

**Responsibility**: Shared JSON contract validation.

**Features**:
- `validateAgentInput(input)`: Validate agent registration input
- `validateAgentOutput(output)`: Validate agent execution output (succeeded/failed/missing/partial)
- `validateWorkflowDefinition(def)`: Validate workflow definition structure
- `validateNoExecutableValues(obj)`: Reject arbitrary executable values as contract data
- Returns `ValidationResult` with `valid`, `errors`, `warnings`

**Public interface**:
- `validateAgentInput(input)`, `validateAgentOutput(output)`, `validateWorkflowDefinition(def)`, `validateNoExecutableValues(obj)`, `ValidationResult` type, `ValidationOutcome` union

### 4.8 src/validation/output-validator.mjs

**Responsibility**: Output validation distinguishing execution states.

**Features**:
- `determineOutcome(output, omegaStatus, exitCode)`: Determine outcome as "succeeded", "partial", "failed", or "missing"
- Never infers successful completion from exit code 0 or queued run status
- `validateOutput(output, expected?)`: Validate against expected schema
- `classifyExecution(output, omegaRunStatus, exitCode)`: Classify execution state
- Strict distinction: succeeded, partial, failed, missing
- Does NOT treat exit code 0 as proof of job success

**Public interface**:
- `OutputValidator` class
- `determineOutcome(output, omegaStatus?, exitCode?)`, `validateOutput(output, expected?)`, `classifyExecution(output, omegaRunStatus?, exitCode?)`, `ValidationResult` type, `ValidationOutcome` union

### 4.9 src/validation/security-validator.mjs

**Responsibility**: Application-level security checks.

**Features**:
- `redactSecrets(value)`: Redact API keys and bearer tokens
- `redactObjectSecrets(obj)`: Recursive secret redaction from objects
- `validateFilePath(pathStr, approvedBase?)`: Reject path traversal, enforce approved base
- `validateAgentFileReference(reference, workspace?)`: Validate agent-supplied file references
- `sanitizeForLogging(output)`: Sanitize output before logging
- `hasSecrets(value)`: Detect potential secrets in a value
- Conservative defaults; does NOT expose environment secrets in errors

**Public interface**:
- `SecurityValidator` class
- `redactSecrets(value)`, `redactObjectSecrets(obj)`, `validateFilePath(pathStr, approvedBase?)`, `validateAgentFileReference(reference, workspace?)`, `sanitizeForLogging(output)`, `hasSecrets(value)`

## 5. Orchestrator Foundation

### 5.1 sentinel-orchestrator.mjs

**Responsibility**: Integration of all shared infrastructure modules.

**Features**:
- Agent registration integration (via `AgentRegistry`)
- Workflow creation (via `WorkflowManager`)
- Contract validation (via `ContractValidator`/`OutputValidator`)
- Execution state tracking (via `WorkflowManager`)
- Checkpoint coordination (via `CheckpointManager`)
- Event logging (via `EventLogger`)
- Structured error handling
- Support for registered test agents without requiring production agents
- Does NOT automatically execute release operations
- Does NOT automatically invoke Tirion
- Uses existing compatibility adapter wherever Omega agent execution is invoked

**Public interface**:
- `Orchestrator` class
- `registerAgent(agent)`, `createWorkflow(def)`, `getWorkflow(id)`, `listWorkflows()`, `executeStep(wfId, agentId, stepIndex?)`, `executeTestWorkflow(wfId, agentId)`, `getStatistics()`, `persist()`

## 6. Test Script

### 6.1 scripts/test-m3.2-infrastructure.mjs

**Purpose**: Comprehensive test of all Milestone 3.2.1 infrastructure modules.

**Tests cover**:
1. **Agent Registry**: Successful registration, duplicate ID rejection, invalid rejection, lifecycle transitions, invalid transition rejection
2. **Workflow Manager**: Workflow creation, invalid rejection, step tracking, retry limits, cancellation
3. **Checkpoint Manager**: Checkpoint creation, persistence, reload, corrupted handling, idempotency verification, process-independent file readability
4. **Execution Store**: Record creation, updates, history retrieval
5. **Event Logger**: JSONL append, event retrieval, secret redaction, malformed historical entry handling
6. **Validators**: Valid/invalid input, missing required fields, invalid output, secret detection, path traversal rejection
7. **Orchestrator**: Register test agents, create workflow, validate workflow, execute controlled test workflow, persist execution state, reload state

**Test requirements**:
- Use temporary test directories where appropriate
- Do NOT overwrite existing production or milestone test data
- Record actual exit codes
- If a pre-existing test fails, identify whether regression, Omega v1.5.0 limitation, or unrelated pre-existing failure
- Do NOT modify old tests to make new implementation appear successful

## 7. Documentation

### 7.1 docs/MILESTONE_3_2_IMPLEMENTATION_PLAN.md

**Created**: This document — covers all above implementation plan content.

### 7.2 docs/AGENT_CONTRACTS.md (update)

**To be created**: Shared contract conventions for the five agents,
including input/output schemas, valid outcome classifications, and validation
patterns reused across all agents.

### 7.3 docs/MILESTONE_3_2_RESULTS.md

**To be created after test execution**: Files created, files modified, tests executed,
actual exit codes, test results, failures and limitations, regression results,
dependency version verification, node_modules/ untouched confirmation.

## 8. Implementation Sequence

| Phase | Module | Status |
| --- | --- | --- |
| 1 | agent-registry.mjs | ✅ Complete |
| 2 | workflow-manager.mjs | ✅ Complete |
| 3 | sentinel-orchestrator.mjs | ✅ Complete |
| 4 | checkpoint-manager.mjs | ✅ Complete |
| 5 | execution-store.mjs | ✅ Complete |
| 6 | event-logger.mjs | ✅ Complete |
| 7 | contract-validator.mjs | ✅ Complete |
| 8 | output-validator.mjs | ✅ Complete |
| 9 | security-validator.mjs | ✅ Complete |
| 9 | Orchestrator integration | ✅ Complete |
| 9 | test-m3.2-infrastructure.mjs | ✅ To be created/verified |
| 10 | docs/MILESTONE_3_2_IMPLEMENTATION_PLAN.md | ✅ Complete |
| 10 | docs/AGENT_CONTRACTS.md | ✅ To be created |
| 10 | docs/MILESTONE_3_2_RESULTS.md | ✅ To be created after tests |

## 9. Known Limitations

| Limitation | Mitigation |
| --- | --- |
| No Omega-native cross-process recovery | Application-level checkpoint design; persistence files survive process interruption |
| DurableRunWorker run status is "failed" per Omega v1.5.0 | Design acknowledges this; Quality Guardian checks output, not status label |
| `listedAgentTools` bug prevented by `normalizeTools` adapter | All agents use `safeRunAgent`/`safeAgent` from `compat-agency.mjs` |
| SQLite not implemented as persistent task database | Application-level design uses Omega `.omega/` directory instead |
| Five production agents not yet implemented | Infrastructure supports registered test agents; agents to be implemented in 3.2.2+ |

## 10. Next Steps (Milestone 3.2.2 — Scout Agent)

Upon Milestone 3.2.1 verification, the next phase implements the Scout Agent:

1. Scout Agent implementation using the shared infrastructure
2. Tool discovery and resource exploration workflows
3. Omega API introspection for available tools
4. Integration with the agent registry and workflow manager
5. Output validation and quality assessment

**Milestone 3.2.2 will build upon the shared infrastructure established in 3.2.1**,
adding the first of the five logical agent implementations.