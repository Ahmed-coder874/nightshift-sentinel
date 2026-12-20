# Nightshift Sentinel — Agent Contracts

## Overview

Shared contract conventions for the five logical agents defined in the
Milestone 3.1 architecture: Scout, Architect, Engineer, Quality Guardian,
and Release Agent. These contracts ensure consistent interaction patterns,
validation, and data flow across all agent implementations.

All contracts reuse the `normalizeTools()`, `safeAgentOptions()`, `safeRunAgent()`,
and `safeAgent()` functions from `compat-agency.mjs` to prevent the
`listedAgentTools(...).filter is not a function` bug at `framework.js:1496`.

## 1. Contract Conventions

### 1.1 JSON-Only Contract Data

All agent communication contracts use **JSON-serializable data only**.
No arbitrary executable values, functions, or code objects are accepted
as contract data. Use `validateNoExecutableValues()` from the contract
validator to reject unsuitable values.

### 1.2 Normalization Requirement

All agent tool configurations must be normalized using `normalizeTools()`
before being passed to Omega API calls. This prevents the `listedAgentTools`
bug and is enforced by the `safeRunAgent()` and `safeAgent()` adapters.

### 1.3 Output Outcome Classification

All agent execution outputs must be classified using the
`OutputValidator.determineOutcome()` method, which distinguishes:
- `succeeded` — successful execution with captured output
- `partial` — partial or ambiguous result
- `failed` — execution failed (Omega status or output.ok === false)
- `missing` — no output captured

**Never infer successful completion merely from exit code 0 or a queued run.**

## 2. Scout Agent Contract

### 2.1 Input Contract: scoutRequest

| Field | Type | Requirement | Description |
| --- | --- | --- | --- |
| `type` | `string` | Required | Must be `"explore"` |
| `target` | `string` | Required | `"tools"`, `"resources"`, or `"workflows"` |
| `scope` | `string` | Required | `"local"`, `"remote"`, or `"omega"` |
| `filters` | `object` | Optional | Filter criteria for discovery |
| `omegaRuntime` | `object` | Optional | Omega runtime from `createOmega()` |
| `tirionRef` | `string` | Optional | Tirion soul reference ID |

**Example**:
```json
{
  "type": "explore",
  "target": "tools",
  "scope": "local",
  "filters": { "category": "productivity" }
}
```

### 2.2 Output Contract: scoutReport

| Field | Type | Description |
| --- | --- | --- |
| `type` | `string` | Must be `"scoutReport"` |
| `discoveredTools` | `Array<{name, description, schema}>` | Available tool definitions |
| `discoveredResources` | `Array<{uri, type, summary}>` | Available resources/URIs |
| `workflowOpportunities` | `Array<{name, steps, requirements}>` | Potential workflow patterns |
| `status` | `"complete"`/`"no_data"`/`"error"` | Completion status |
| `error` | `string` | Error message if status is `"error"` |

**Example**:
```json
{
  "type": "scoutReport",
  "discoveredTools": [
    { "name": "say_hello", "description": "Say hello", "schema": { "name": "string" } }
  ],
  "discoveredResources": [],
  "workflowOpportunities": [],
  "status": "complete"
}
```

### 2.3 Failure Conditions

- Omega runtime unavailable → `status: "error"`, `error: "Omega runtime not initialized"`
- No tools or resources matching filters → `status: "no_data"`
- Tirion CLI not accessible (optional) → non-blocking, reported in findings

## 3. Architect Agent Contract

### 3.1 Input Brief: architectBrief

| Field | Type | Requirement | Description |
| --- | --- | --- | --- |
| `type` | `string` | Required | Must be `"architectBrief"` |
| `objective` | `string` | Required | Non-empty description of the goal |
| `constraints` | `object` | Optional | `{ maxSteps, maxRuntime, budget }` |
| `preferences` | `object` | Optional | `{ useTirion, useSQLite, agentCount }` |
| `context` | `scoutReport` | Required | Scout agent's output |

**Example**:
```json
{
  "type": "architectBrief",
  "objective": "Build a customer order processing system",
  "constraints": { "maxSteps": 10, "maxRuntime": 30000 },
  "preferences": { "useTirion": false, "useSQLite": false, "agentCount": 5 },
  "context": { ...scoutReport... }
}
```

### 3.2 Output Plan: architectPlan

| Field | Type | Description |
| --- | --- | --- |
| `type` | `string` | Must be `"architectPlan"` |
| `workflowDef` | `{ name, steps: Array<{stepType, tool, arguments}> }` | Workflow definition using `defineWorkflow()` |
| `agentOrchestration` | `{ scout, architect, engineer, qualityGuardian, releaseAgent }` | Roles and responsibilities |
| `checkpointStrategy` | `object` | Checkpoint format and location |
| `recoveryStrategy` | `object` | Process restart recovery design |
| `status` | `"complete"`/`"error"` | Completion status |
| `error` | `string` | Error message if status is `"error"` |

### 3.3 Failure Conditions

- Invalid objective or contradictory constraints → `status: "error"`
- Unknown tool references → `status: "error"`, `error: "Tool not found: <name>"`
- SQLite not available (if requested) → optional fallback to Omega file store

## 4. Engineer Agent Contract

### 4.1 Input Task: engineerTask

| Field | Type | Requirement | Description |
| --- | --- | --- | --- |
| `type` | `string` | Required | Must be `"engineerTask"` |
| `target` | `string` | Required | `"workflow"`, `"agent"`, or `"deliverable"` |
| `workflowDef` | `object` | Optional | Workflow definition from architect |
| `agentSpec` | `object` | Optional | Agent specification with name, instructions, model, tools |
| `action` | `string` | Required | `"execute"`, `"analyze"`, or `"transform"` |
| `inputData` | `any` | Optional | Input data for the execution |
| `compatOptions` | `object` | Optional | `{ normalizeTools: true }` — must use `safeRunAgent`/`safeAgent` |

**Example**:
```json
{
  "type": "engineerTask",
  "target": "workflow",
  "workflowDef": { "name": "order-processing", "steps": [...] },
  "agentSpec": {
    "name": "processing-agent",
    "instructions": "Process customer orders",
    "model": "openai:gpt-4o-mini",
    "tools": [normalizeTools({ tools: [...] })]
  },
  "action": "execute",
  "inputData": { "orderId": "ORD-123" }
}
```

### 4.2 Output Result: engineerResult

| Field | Type | Description |
| --- | --- | --- |
| `type` | `string` | Must be `"engineerResult"` |
| `success` | `boolean` | Whether the task completed |
| `output` | `any` | Execution output ( validated via `OutputValidator` ) |
| `executionLog` | `Array<{step, status, output, error}>` | Step-by-step execution log |
| `runtimeMetrics` | `{ dispatched, stoppedReason, duration }` | Omega runtime metrics |
| `status` | `"complete"`/`"failed"`/`"partial"` | Task status |

**Critical Design Note**: The Engineer agent acknowledges that Omega v1.5.0 sets
run status to `"failed"` after worker execution. The `output` field captures actual
tool execution results, not the run status label. The `status` field reflects the
task's success, not the Omega run status.

### 4.3 Failure Conditions

- `listedAgentTools` bug without adapter → `status: "failed"`, captured in findings
- Omega worker returns status "failed" → partial success; output captured
- Tool execution fails → `status: "failed"`, includes actual error from tool execute
- Insufficient permissions or resources → `status: "failed"`

## 5. Quality Guardian Agent Contract

### 5.1 Input Check: qualityCheck

| Field | Type | Requirement | Description |
| --- | --- | --- | --- |
| `type` | `string` | Required | Must be `"qualityCheck"` |
| `target` | `string` | Required | `"workflowResult"`, `"engineerOutput"`, or `"persistenceState"` |
| `checkId` | `string` | Required | Identifier for the check |
| `criteria` | `object` | Required | `{ validateOutput, validateIdempotency, validatePersistence, validateErrorHandling }` |
| `expectedOutput` | `any` | Optional | Expected output for comparison |

**Example**:
```json
{
  "type": "qualityCheck",
  "target": "engineerOutput",
  "checkId": "check-1",
  "criteria": {
    "validateOutput": true,
    "validateIdempotency": true,
    "validatePersistence": true,
    "validateErrorHandling": true
  },
  "expectedOutput": "Order ORD-555 finalized successfully"
}
```

### 5.2 Output Report: qualityReport

| Field | Type | Description |
| --- | --- | --- |
| `type` | `string` | Must be `"qualityReport"` |
| `checkId` | `string` | Identifier matching the check |
| `passed` | `boolean` | Whether all criteria passed |
| `findings` | `Array<{category, severity, message, suggestion}>` | Detailed findings |
| `complianceScore` | `number` (0-100) | Overall compliance score |
| `status` | `"complete"` | Always `"complete"` |

### 5.3 Failure Conditions

- Output does not match expected → `findings` populated, `passed: false`
- Persistence corruption detected → `findings` populated, `passed: false`
- Idempotency violation → `findings` populated, `passed: false`
- Omega runtime error not properly captured → `findings` populated

**Quality Guardian checks**: persistence state (.omega/), checkpoint format,
idempotency keys in state (e.g., `courierBooked` from crash recovery test),
normalizeTools application where tools are present, Omega run status acknowledgment.

## 6. Release Agent Contract

### 6.1 Input Request: releaseRequest

| Field | Type | Requirement | Description |
| --- | --- | --- | --- |
| `type` | `string` | Required | Must be `"releaseRequest"` |
| `validatedOutput` | `any` | Required | Output from Quality Guardian validation |
| `qualityReport` | `object` | Required | `{ passed, findings, complianceScore }` |
| `versionBump` | `"patch"`/`"minor"`/`"major"` | Required | Version bump type |
| `releaseNotes` | `string` | Required | Release notes text |
| `approvalRequired` | `boolean` | Required | Whether human approval is needed |

**Example**:
```json
{
  "type": "releaseRequest",
  "validatedOutput": { "ok": true, "content": "Order finalized" },
  "qualityReport": {
    "passed": true,
    "findings": [],
    "complianceScore": 100
  },
  "versionBump": "minor",
  "releaseNotes": "Added order processing workflow",
  "approvalRequired": true
}
```

### 6.2 Output Result: releaseResult

| Field | Type | Description |
| --- | --- | --- |
| `type` | `string` | Must be `"releaseResult"` |
| `version` | `string` | New version string (e.g., "1.1.0") |
| `releaseNotes` | `string` | Release notes text |
| `artifacts` | `Array<{uri, type}>` | Generated artifacts and URIs |
| `approvalStatus` | `"approved"`/`"pending"`/`"rejected"` | Approval gate status |
| `persistenceSnapshot` | `string` | Path to persistence snapshot |
| `status` | `"complete"` | Always `"complete"` |

### 6.3 Failure Conditions

- Quality report `passed: false` → `status: "rejected"`, `approvalStatus: "pending"`
- No human approval when `approvalRequired: true` → `status: "pending"`, blocks release
- Version already claimed by another PR/process → `status: "conflict"`
- Persistence snapshot corruption → `status: "error"`

## 7. Contract Validation

All agent inputs and outputs should be validated using the shared contract
validators:

```javascript
import { validateAgentInput, validateAgentOutput, validateWorkflowDefinition } from "./src/validation/contract-validator.mjs";

// Validate agent input
const inputValidation = validateAgentInput(agentLike);
// Validate agent output
const outputValidation = validateAgentOutput(executionResult);
// Validate workflow definition
const wfValidation = validateWorkflowDefinition(workflowDef);

// Reject executable values
const executableViolations = validateNoExecutableValues(someObject);
```

**Validation requirements**:
- Reject malformed structures
- Return structured validation errors
- Avoid accepting arbitrary executable values as contract data
- Use the project's dependencies if suitable (no new packages installed)

## 8. Cross-Agent Contract Patterns

### 8.1 normalizeTools Usage

All agent tool configurations MUST be normalized before Omega API calls:

```javascript
import { normalizeTools } from "./compat-agency.mjs";

const normalized = normalizeTools({
  tools: [sayHelloTool, chargeCardTool]
});
// normalized.tools is now guaranteed to be an array
```

### 8.2 safeRunAgent / safeAgent Usage

All `runAgent()` and `agent()` calls must use the compatibility adapters:

```javascript
import { safeRunAgent, safeAgent } from "./compat-agency.mjs";

// Safe runAgent call
const result = await safeRunAgent(app, agentSpec, input);

// Safe agent call  
const specResult = safeAgent(agentOptions);
```

### 8.3 Output Validation Pattern

All agent execution outputs should be validated:

```javascript
import { OutputValidator } from "./src/validation/output-validator.mjs";

const validator = new OutputValidator();
const result = validator.determineOutcome(executionOutput, omegaStatus);
const validated = validator.validateOutput(executionOutput, { hasContent: true });
```

### 8.4 Security Redaction

All output written to logs or persistence must be sanitized:

```javascript
import { SecurityValidator } from "./src/validation/security-validator.mjs";

const sec = new SecurityValidator();
const sanitized = sec.sanitizeForLogging(executionOutput);
```

## 9. Contract Versioning

Contract conventions are versioned as part of the Milestone 3.1 architecture
document. Any breaking changes to contract schemas require:

1. Updated `docs/AGENT_CONTRACTS.md` with new version designation
2. Backward compatibility where possible
3. Migration guidance for existing agent implementations
4. Documentation of changed fields and their new semantics

**Current version**: 3.2.1 (Milestone 3.2.1 shared infrastructure)