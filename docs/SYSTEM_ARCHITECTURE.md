# Nightshift Sentinel — System Architecture

## 3.1 Overview

This document proposes a modular, durable, and crash-safe architecture for the Nightshift Sentinel competition entry. The architecture leverages the Omega framework's core capabilities: durable runs, checkpointed workflows, agent mailbox delegation, and journaled epochs.

## 3.2 High-Level Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                    NIGHTSHIFT SENTINEL ARCHITECTURE                │
├─────────────────────┬─────────────────────┬───────────────────────┤
│                   │                     │                       │
│      ┌────────────▼─────────┐  ┌────────────▼─────────┐ │
│      │   Omega Runtime      │  │   Tirion CLI Layer   │ │
│      │   (createOmega)      │  │  (governed command)  │ │
│      └─────────────────────┘  └─────────────────────┘ │
│                ▲                     ▲                  │
│                │                     │                  │
│      ┌─────────┴─────────┐  ┌─────────┴─────────┐ │
│      │   Persistent Store │  │   Agent Mailbox   │ │
│      │   (.omega/)        │  │   (sessions,     │ │
│      │   runs.json /      │  │    claims,      │ │
│      │   checkpoints/)    │  │    acknowledgements││
│      └─────────────────────┘  └─────────────────────┘ │
│                ▲                     ▲                  │
│      ┌─────────┴─────────┐  ┌─────────┴─────────┐ │
│      │   Workflows &      │  │   Journaled Epochs│ │
│      │   Agents           │  │   (idempotent     │ │
│      │   (defineWorkflow)  │  │    side effects)  │ │
│      └─────────────────────┘  └─────────────────────┘ │
│                                 │                   │
│                                 ▼                   │
│                        ┌─────────────────────────────────┐ │
│                        │   External Integrations           │ │
│                        │  (SonarQube, GitHub API, Test Runner)││
│                        └─────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────────────┘
```

## 3.3 Component Architecture

### 3.3.1 Omega Runtime Layer (Foundation)

**Responsibilities:**
- Model provider management (OpenAI, local, or other vendor)
- Tool registration and schema validation
- Sandbox creation for foreign CLI execution (Tirion)
- Trace and event emission
- Durable run controller and worker coordination

**Omega API Calls:**
```typescript
import { createOmega } from "@future-agi/omega-sdk";

const app = createOmega({
  providers: [createProviderFromModel("openai:gpt-4o-mini")],
  tools: [/* registered tools */]
});

const runtime = app.runtime; // Used by workers, controllers, runners
```

**Key Configurations:**
- `OMEGA_LIVE_MODEL=openai:gpt-4o-mini` — Default model for all runs
- `OMEGA_STORE_ENCRYPTION=off` — For development; AES-256-GCM for production
- `OMEGA_MODEL=openai:gpt-4o-mini` — Env var overrides per-run
- `OMEGA_NO_UPDATE_CHECK=1` — Suppress CLI update checks
- `OTEL_EXPORTER_OTLP_ENDPOINT=null` — Disable telemetry for stability

### 3.3.2 Technical Debt Discovery Workflow

**Purpose:** Scan codebase, identify patterns, produce prioritized list.

**Workflow Structure (defineWorkflow):**
```typescript
import {
  defineWorkflow, agentStep, toolStep, inputStep, outputStep,
  workflowEdge
} from "@future-agi/omega-core";

// Tool: list files in directory
const listFiles = tool({
  name: "list_directory",
  description: "List files in a directory",
  inputSchema: { path: "string" },
  execute: ({ path: p }) => {
    try {
      const files = require("fs").readdirSync(p);
      return { ok: true, content: files.join("\n") };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
});

// Tool: read file contents (first 10K chars)
const readFile = tool({
  name: "read_file",
  description: "Read a file's contents",
  inputSchema: { path: "string" },
  execute: ({ path: p }) => {
    try {
      const content = require("fs").readFileSync(p, "utf8");
      return { ok: true, content: content.substring(0, 10000) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
);

// Tool: simple pattern search in text
const searchPattern = tool({
  name: "search_pattern",
  description: "Search for a pattern in text",
  inputSchema: { pattern: "string", text: "string" },
  execute: ({ pattern, text }) => {
    const matches = text.split(pattern).length - 1;
    return { ok: true, content: `Found ${matches} occurrence(s)` };
  }
);

// The workflow
const technicalDebtWorkflow = defineWorkflow({
  name: "technical-debt-discovery",
  steps: [
    inputStep(),
    toolStep("list", listFiles, {
      arguments: { path: "{{input.codebasePath}}"}
    }),
    agentStep("analyze", {
      id: "debt-analyzer",
      name: "Debt Analyzer",
      instructions: "Analyze the listed files for technical debt patterns:
        - Deprecated APIs (syntax, imports, usage)
        - Unused imports
        - Large files (>5KB)
        - Complex functions (>50 lines)
        - Missing type annotations
        - Console.log statements
      Provide a prioritized list with: pattern, severity (LOW/MEDIUM/HIGH),
        file location, line number, and suggested fix.",
      model: "openai:gpt-4o-mini",
      tools: []  // Writer offered no tools; runner brings them
    }),
    outputStep("final", { inputFrom: "nodes.analyze.content" })
  ]
});
```

**Checkpoint Saver (Cookbook 39 pattern):**
```typescript
const checkpointDir = path.join(process.cwd(), ".omega", "checkpoints");
if (!fs.existsSync(checkpointDir)) fs.mkdirSync(checkpointDir, { recursive: true });

const onEvent = (event) => {
  if (event.kind !== "workflow.checkpointed") return;
  const chkPath = path.join(checkpointDir, `ckpt-${event.workflowRunId}.json`);
  // Atomic write: temp file then rename
  const tmpPath = chkPath + ".tmp";
  require("fs").writeFileSync(tmpPath, JSON.stringify(event.checkpoint), "utf8");
  require("fs").renameSync(tmpPath, chkPath);
  // Also append to history
  const historyPath = path.join(checkpointDir, "checkpoints.jsonl");
  const entry = {
    phase: event.checkpoint.phase,
    superstep: event.checkpoint.superstep,
    next: event.checkpoint.nextNodeIds,
    timestamp: new Date().toISOString()
  };
  // Append line (ensure dir exists)
  const fs = require("fs");
  if (!fs.existsSync(checkpointDir)) fs.mkdirSync(checkpointDir, { recursive: true });
  require("fs").appendFileSync(historyPath, JSON.stringify(entry) + "\n");
};
```

### 3.3.3 Tirion CLI Integration Layer

**Purpose:** Delegate code repair to Tirion CLI with governed sandboxing.

**Integration Pattern (Option 1: Governed Command):**
```typescript
import { defineHarness } from "@future-agi/omega-sdk";

const harness = await defineHarness({
  name: "tirion-repair-harness",
  rootDir: path.join(process.cwd(), ".omega", "tirion"),
  sandbox: {
    mode: "local",
    root: path.join(process.cwd(), ".omega", "sandbox"),
    inheritEnv: false,  // CRITICAL: Don't leak API keys!
    allowedTools: ["tirion"]
  }
});

// Invoke Tirion CLI as a governed command
const result = await harness.runGovernedCommand({
  command: "tirion",  // CLI executable path or on PATH
  args: ["fix", "--in-place", "{{input.filePath}}"],
  label: "tirion-repair",
  metadata: {
    originalFile: "{{input.filePath}}",
    repairType: "{{input.repairType}}"
  }
});
```

**Integration Pattern (Option 2: Subagent/CommandRunner):**
```typescript
import { CommandSubagentRunner, createShellSubagentProfile } from "@future-agi/omega-core";

const reviewerProfile = createShellSubagentProfile({
  id: "tirion-reviewer",
  name: "Tirion Code Repair",
  command: "tirion",  // CLI on PATH
  args: ["fix", "--stdin", "{{input.task}}"],
  env: { REVIEW_STYLE: "terse" },
  timeoutMs: 120000  // 2 minutes
});

const runner = new CommandSubagentRunner();
const result = await runner.run({
  task: "Fix the null dereference in authenticate() function",
  profile: reviewerProfile,
  sandbox: new LocalSandbox({ mode: "local", root: ".omega/sandbox" }),
  parent: { agentId: "lead" }
});
```

**Tirion CLI Configuration (assumed available after installation):**
- `tirion fix --stdin <task` — Receive task on stdin, output result to stdout
- `tirion fix --in-place <file` — Apply fix to file in-place
- `tirion --version` — Version check
- `tirian --help` — Usage information
- Environment variables: `TIRION_API_KEY`, `TIRION_MODEL` (if needed)

**Environment Scrubbing (Critical for Windows):**
```typescript
// The sandbox inherits ONLY what is explicitly set:
// - PATH, HOME, TMPDIR (platform defaults)
// - Profile's `env` object (e.g., { REVIEW_STYLE: "terse" })
// - NO API keys, NO user environment variables
// - NO confidential data

// Never set inheritEnv: true in production!
// The local sandbox sets working directory, environment, and timeout.
// It does not confine what the command reads/writes/connects to unless
// you set confineShell: true (use with caution).
```

### 3.3.4 Validation & SonarQube Layer

**Purpose:** Validate repairs through automated testing and SonarQube analysis.

**Workflow Extension:**
```typescript
import { defineWorkflow, agentStep, toolStep, inputStep, outputStep } from "@future-agi/omega-core";

// SonarQube query tool
const sonarqubeQuery = tool({
  name: "sonarqube_query",
  description: "Query SonarQube for technical debt metrics",
  inputSchema: { component: "string", metric: "string" },
  execute: async ({ component, metric }) => {
    // In production: call SonarQube API
    // For competition: use fixture/mock response
    return { ok: true, content: `SonarQube metric result for ${component}:${metric}` };
  }
});

// Workflow extension with validation
const validatedRepairWorkflow = defineWorkflow({
  name: "validated-repair",
  steps: [
    // ... existing repair steps ...
    toolStep("sonarqube", sonarqubeQuery, {
      arguments: { component: "{{input.componentId}}", metric: "technical_debt"
    }),
    agentStep("validator", {
      id: "validation-agent",
      name: "Validation Agent",
      instructions: "Review the SonarQube results and the code changes.
        Determine if the repair:
        - Passes quality gate
        - Introduces no new issues
        - Correctly addresses the original debt
      Respond with: pass/fail, justification, new debt score.",
      model: "openai:gpt-4o-mini",
      tools: []
    }),
    outputStep("final", { inputFrom: "nodes.validator.content" })
  ]
});
```

**Test Execution Pattern:**
```typescript
const runTests = tool({
  name: "run_tests",
  description: "Run the project's test suite",
  inputSchema: { testCommand: "string" },
  execute: async ({ testCommand }) => {
    try {
      const { execSync } = require("child_process");
      const output = execSync(testCommand, { encoding: "utf8" });
      return { ok: true, content: output.substring(0, 5000) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
});
```

### 3.3.5 GitHub PR Creation Layer

**Purpose:** Create pull requests with validated changes.

**PR Creation Tool:**
```typescript
import { tool } from "@future-agi/omega-core";

const createPrTool = tool({
  name: "create_github_pr",
  description: "Create a GitHub pull request for the repair",
  inputSchema: {
    title: "string",
    body: "string",
    branch: "string",
    base: "string",
    changes: "string"  // patched file contents or paths
  },
  execute: async ({ title, body, branch, base, changes }) => {
    // In production: call GitHub API
    // For competition: mock response
    return {
      ok: true,
      content: `PR created: ${title}\nURL: https://github.com/nightshift-sentinel/fix/pull/1`
    };
  }
});
```

**Integration in Workflow:**
```typescript
const prWorkflow = defineWorkflow({
  name: "pr-creation",
  steps: [
    // ... prior steps produce repair validation results ...
    toolStep("create-pr", createPrTool, {
      arguments: {
        title: "Fix: null dereference in authenticate()",
        body: "{{input.validationResult}} - Repair approved after SonarQube validation",
        branch: "temp/fix-null-dereference",
        base: "main",
        changes: "{{input.fixedFileContent}}"
      }
    }),
    outputStep("final", { inputFrom: "nodes.create-pr.content" })
  }
});
```

### 3.3.6 Crash Recovery & Durability Layer

**Multi-Layer Protection:**

| Layer | Mechanism | Omega API |
| --- | --- | --- |
| **Superstep Checkpoints** | Write checkpoint after each superstep; resume from last checkpoint | `onEvent: workflow.checkpointed` |
| **Durable Runs** | Submit as durable run; worker claims and runs; persists across restarts | `DurableRunController`, `FileDurableRunStore` |
| **Stale Recovery** | Worker reclaims running runs older than `recoverStaleAfterMs` | `recoverStaleAfterMs` on worker/CLI |
| **Journaled Epochs** | Idempotent side effects with keys; replay on re-drive | `runOmegaDurableTaskEpoch`, journal store |
| **Agent Mailbox** | Delegation with claim leases; recovery on dead worker | `agentMailbox.send/claim/ack`, leaseMs |

**Checkpoint Saver Implementation (Cookbook 39):**
```typescript
import * as fs from "fs";
import * as path from "path";

const checkpointDir = path.join(process.cwd(), ".omega", "checkpoints");
if (!fs.existsSync(checkpointDir)) fs.mkdirSync(checkpointDir, { recursive: true });

const checkpointSaver = (event) => {
  if (event.kind !== "workflow.checkpointed") return;
  
  const runId = event.workflowRunId;
  const chkPath = path.join(checkpointDir, `checkpoint-${runId}.json`);
  const tmpPath = chkPath + ".tmp";
  
  // Atomic write: write to temp file, then rename
  fs.writeFileSync(tmpPath, JSON.stringify(event.checkpoint), "utf8");
  fs.renameSync(tmpPath, chkPath);
  
  // Also append to history log
  const historyPath = path.join(checkpointDir, "checkpoints.jsonl");
  const entry = {
    runId,
    phase: event.checkpoint.phase,
    superstep: event.checkpoint.superstep,
    nextNodeIds: event.checkpoint.nextNodeIds,
    timestamp: new Date().toISOString()
  };
  
  // Append (ensure dir still exists)
  if (!fs.existsSync(checkpointDir)) fs.mkdirSync(checkpointDir, { recursive: true });
  fs.appendFileSync(historyPath, JSON.stringify(entry) + "\n");
};
```

**Durable Run Worker Configuration:**
```typescript
import {
  DurableRunController,
  DurableRunWorker,
  FileDurableRunStore
} from "@future-agi/omega-core";

const controller = new DurableRunController({
  runtime: app.runtime,
  store: new FileDurableRunStore(path.join(process.cwd(), ".omega", "runs.json"))
});

// Submit workflow as durable run
const queued = await controller.submit({
  id: "tech-debt-discovery",
  name: "Technical Debt Discovery",
  instructions: "Scan codebase for technical debt",
  model: "openai:gpt-4o-mini",
  tools: [listFiles, readFile, ...]
}, { input: { codebasePath: process.cwd() } });

console.log(`Submitted: ${queued.status}`);

// Worker with stale recovery (5 minutes)
const worker = new DurableRunWorker({
  controller,
  workerId: "sentinal-worker-1",
  maxRuns: 10,       // Max runs per session
  idleTimeoutMs: 300000,  // 5 min idle stops worker
  recoverStaleAfterMs: 300000  // 5 min: reclaim running runs older than 5 min
});

// Run the worker
const result = await worker.run();
console.log(`Worker ran ${result.dispatched} runs, stopped: ${result.stoppedReason}`);

for (const run of result.runs) {
  console.log(`${run.status}: ${run.output?.content?.substring(0, 200)}`);
}
```

**Six-Hour Unattended Run Configuration:**
```powershell
:: Windows PowerShell configuration for six-hour unattended run
set OMEGA_MODEL=openai:gpt-4o-mini
set OMEGA_STORE_ENCRYPTION=off
set OMEGA_NO_UPDATE_CHECK=1
set OTEL_EXPORTER_OTLP_ENDPOINT=null

:: Run the workflow with 6-hour timeout
:: --max-run-duration-ms caps each dispatch; worker exits after idle timeout
node .\scripts\run-six-hour.mjs ^
  --run-store .\data\runs.json ^
  --max-run-duration-ms 21600000 ^  ;# 6 hours = 21600000 ms
  --idle-timeout-ms 600000 ^       ;# 10 min idle timeout
  --poll-ms 2000 ^                 ;# Poll every 2 seconds
  --recover-stale-after-ms 300000 ^;# Reclaim after 5 min of stale running
  --worker-id sentinal-worker-1
```

**Crash Recovery Scenario (SIGKILL mid-workflow):**

1. **Process killed** during `book_courier` tool step in technical debt workflow
2. **Checkpoints on disk**: After supersteps 1, 2, 3 completed (input, list_files, agent_analyze)
3. **Last checkpoint** says: `nextNodeIds: ["outputStep"]`, completed nodes: [input, list_files, charge_card]
4. **On restart**: `AgentWorkflowRunner.resume()` loads last checkpoint
5. **Resume from checkpoint**: Starts at superstep 4 (output step)
6. **Completed nodes skipped**: `list_files` and `agent_analyze` do not run again
7. **In-flight node re-runs**: `book_courier` runs again with idempotency key
8. **Workflow completes**: No side effect repeated (or repeated once with key)

**Verified Pattern (Cookbook 39):** "the stock check and the charge do not run again. The courier booking, which was in flight when the process died, runs a second time."

---

### 3.3.7 Error Handling & Guardrails

**Pre-Authorization (Before Tool Calls):**
```typescript
const authorizedTools = tool({
  name: "authorized_tool",
  description: "Tool with pre-action authorization",
  inputSchema: { /* ... */ },
  execute: async ({ /* ... */ }) => { /* ... */ }
});

// Register with allowlist
const toolRegistry = new ToolRegistry();
toolRegistry.register(authorizedTools);

// In agent step, tools are checked against allowlist
// Unoffered tools are refused without running (throws without executing)
```

**Default-Deny Tool Firewall:**
```typescript
// In agent spec or harness config
const agentSpec = {
  name: "safe-agent",
  instructions: "You have access to a limited tool set.",
  model: "openai:gpt-4o-mini",
  tools: []  // No tools offered by default
};
```

**Post-Execution Verification:**
```typescript
// Check tool results for ok:false
if (toolResult.ok === false) {
  // Branch on error, retry, or fail the step
  // Step output carries ok: false and error, usable in conditions
}
```

**Workflow Error Handling:**
- Step fails without recovery → run stops with `failed` checkpoint
- Tool step's tool fails and `failOnError: false` → step succeeds with `ok: false` in output
- Agent step names unknown agent → step fails with `Workflow node <id> references unknown agent: <agentId>`
- Step goes quiet with `idleMs` → attempt fails with `WorkflowNodeTimeoutError` kind `idle`
- Graph invalid → `defineWorkflow`, `run`, `resume` throw before anything runs
- Exceeds `maxSupersteps` → fails with `Workflow exceeded max supersteps: <n>`
- Send items exceed `maxSendItems` (1000 default) → fails before round runs

---

### 3.4 Data Flow Diagram

```
┌──────────────────┐
│   Codebase Input │
│ (path, patterns) │
└──────────────────┘
              ▼
       ┌──────────────────┐
       │ Discovery Workflow│
       │ (defineWorkflow) │
       └──────────────────┘
              ▼
       ┌─────────────────────────────┐
       │   Step 1: list_files    │→ Output: file list
       │   Step 2: agent Step  │→ Output: debt analysis
       │   Step 3: output      │→ Output: prioritized list
       └─────────────────────────────┘
              ▼
       ┌─────────────────────────────────────────────────┐
       │   Durable Run Persistence (runs.json / runs.sqlite)│
       │   Checkpoints (checkpoints.jsonl / .checkpoint-*.json)│
       └─────────────────────────────────────────────────┘
              ▼
       ┌─────────────────────────────┐
       │   Tirion CLI Layer          │
       │   (governed command / subagent)│
       └─────────────────────────────────────────────────┘
              ▼
       ┌─────────────────────────────┐
       │   Validation & SonarQube    │
       │   (tools + agent step)      │
       └─────────────────────────────┘
              ▼
       ┌─────────────────────────────┐
       │   GitHub PR Creation        │
       │   (tool + API or mock)      │
       └─────────────────────────────┘
              ▼
       ┌─────────────────────────────┐
       │   Output & Reporting        │
       │   (console, file, API)      │
       └─────────────────────────────┘
```

---

### 3.5 Error Recovery Paths

| Error Scenario | Recovery Path | Omega Mechanism |
| --- | --- | --- |
| **Process killed (SIGKILL)** | Resume from last checkpoint | `onEvent` checkpoint + `runner.resume()` |
| **Model timeout** | Retry with backoff; `maxTurns` limit | `retry` on tool step, `maxTurns` on agent |
| **Tool schema violation** | Tool never executes; schema rejected before run | `tool({inputSchema, execute})` validation |
| **Stale worker (hung)** | `recoverStaleAfterMs` reclaims run | `DurableRunWorker` option / `--recover-stale-after-ms` |
| **Lease expiration conflict** | Controller checks fence; only one writer | `leaseStore` + `leaseTtlMs` on controller |
| **Checkpoint saver throws** | Run fails at that checkpoint; nothing after runs | Saver exception propagates; checkpoint lost |
| **Disk full (checkpoints)** | Old checkpoints can be pruned; `checkpoints.jsonl` rotation | Manual cleanup or TTL-based rotation |
| **Memory leak in long run** | `maxRunDurationMs` per dispatch; worker idle timeout | Worker config: `maxRunDurationMs`, `idleTimeoutMs` |
| **Antivirus locking .omega/** | Exclude directory; use `OMEGA_STORE_ENCRYPTION=off` to reduce file locks | Documentation recommendation |
| **PowerShell pipeline errors** | Use `node script.mjs` instead of inline pipes | Architecture recommendation |
| **Output truncation mid-answer** | `continueOnOutputTruncation: true`; checkpoint before next superstep | Runtime option + checkpoint saver |

---

### 3.6 Windows-Specific Architecture Considerations

| Concern | Detail | Architecture Response |
| --- | --- | --- |
| **PowerShell `&&`/`||` limitations** | Cannot pipe command outputs in PowerShell 5. | Use separate `node script.mjs` files; capture output to files, then read |
| **File handle exhaustion** | 6-hour run may accumulate open handles | `maxRunDurationMs` per dispatch; ensure checkpoint savers close files; worker exits after idle timeout |
| **Antivirus interference** | Real-time scanning may lock `.omega/` files | Recommendation: Add `.omega/` to antivirus exclusion list; use `OMEGA_STORE_ENCRYPTION=off` |
| **Path separator inconsistencies** | Windows `\` vs Unix `/` | Use `path.join()` throughout; Node.js accepts both separators |
| **Environment variable syntax** | PowerShell `set VAR=value` vs `export VAR=value` | Document both; use a `configure.ps1` setup script |
| **Working directory stability** | CWD may drift in long-running processes | Use absolute paths via `path.resolve()` and `path.join()`; never rely on relative CWD |
| **6-hour unattended execution** | May hit model context limits, idle timeouts, or memory pressure | Configuration: `maxRunDurationMs: 21600000` (6h), `idleTimeoutMs: 600000` (10min), checkpoint every 2-3 supersteps |
| **Node.js module resolution** | `import` vs `require` with `"type": "commonjs"` | Project uses `"type": "commonjs"`; `import` works via Node.js 24 interop; use `.mjs` extension for ESM or build step |
| **Crash recovery across restarts** | Must survive process exit and resume | Durable runs + file checkpoints + stove saver pattern; all state in `.omega/` |

---

### 3.7 Deployment Architecture (Windows)

```
┌─────────────────────────────────────────────────────────────────┐
│                   WINDOWS DEPLOYMENT                           │
├─────────────────────┬─────────────────────┬───────────────────────┤
│                     │                     │                       │
│   ┌────────────────▼─────────┐  ┌────────────▼─────────┐ │
│   │  Nightshift Sentinel     │  │   Tirion CLI         │ │
│   │   (node scripts/)        │  │   (tirion fix, etc.) │ │
│   └─────────────────────────┘  └─────────────────────┘ │
│                        │                     │                       │
│                .omega/                          │
│                │                          │
│                ├── runs.json / runs.sqlite   │◀ Durable runs
│                ├── checkpoints.jsonl       │◀ Workflow checkpoints
│                ├── mailboxes.json         │◐ Agent sessions
│                └── memory.jsonl             │◐ Memory event log
│                        │                          │
│                └─────────────────────────────────┘
│                                   │
│                     Windows Task Scheduler   │
│                     (or cron equivalent)   │
│                     triggers six-hour run    │
│                                   │
│                   Optional:                │
│                     · SonarQube instance     │
│                     · GitHub repo with API token│
│                     · Antivirus exception    │
│                     · PowerShell profile       │
└─────────────────────────────────────────────────────────────────┘
```

**Windows Task Scheduler Setup (example):**
- Action: `powershell -ExecutionPolicy Bypass -File "C:\path\nightshift-sentinel\scripts\run-six-hour.ps1"`
- Trigger: Once daily, or manual six-hour run
- Start in: `C:\path\nightshift-sentinel`
- Run with highest privileges: Optional (depends on GitHub API token needs)

**Alternative: Batch file wrapper:**
```batch
@echo off
cd C:\path\nightshift-sentinel
node scripts\run-six-hour.mjs %*
exit %errorlevel%
```

---

### 3.8 Architecture Summary Table

| Concern | Decision | Rationale |
| --- | --- | --- |
| **Runtime** | Omega `createOmega` + `openai:gpt-4o-mini` | Fully compatible; fixture-based runs without API key |
| **Workflow engine** | `defineWorkflow` + `AgentWorkflowRunner` | Checkpointed supersteps; resume from disk |
| **Durable execution** | `DurableRunController` + `FileDurableRunStore` / `SqliteDurableRunStore` | Survives process restart; file store for single-host, SQLite for concurrent |
| **Checkpoint persistence** | Custom saver writing `checkpoints.jsonl` + per-checkpoint JSON | Cookbook 39 pattern; atomic write (temp + rename) |
| **Stale recovery** | `recoverStaleAfterMs: 300000` (5 min) | Reclaim running runs from dead workers |
| **Tirion integration** | Option 1: Governed command via `defineHarness` | Tightest integration; sandboxed; regulated budgets |
| **Idempotent side effects** | Journaled epochs with `runOmegaDurableTaskEpoch` | Activity steps replayed with idempotency; compute steps always re-run |
| **Memory system** | `omega-memory` `FileMemoryStore` + `createMemoryEventLog` | Persistent memory across sessions; scopes and tenancy |
| **Tool governance** | `ToolRegistry` + `default-deny-tool-firewall` | Only offered tools execute; approval gating |
| **Error handling** | Multi-layer: try/catch + guardrails + crash recovery | Pre-action auth + post-execution check + SIGKILL recovery |
| **Windows compatibility** | `OMEGA_STORE_ENCRYPTION=off`; `path.join()`; antivirus exclusion | Node.js 24 + commonjs; avoid PowerShell pipelines |
| **Six-hour unattended** | `maxRunDurationMs: 21600000`; `idleTimeoutMs: 600000`; checkpoint every 2-3 supersteps | Prevents runaway; worker stops at idle; progress saved to disk |

---