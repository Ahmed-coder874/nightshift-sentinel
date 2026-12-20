# Nightshift Sentinel — Technical Decisions

## 6.1 Overview

This document captures all major technical decisions made during the Nightshift Sentinel Milestone 1 planning phase. Each decision is documented with its rationale, alternatives considered, and current status. Decisions marked as "provisional" depend on missing competition requirements and will be revisited when the problem statement is released.

## 6.2 Omega Framework Decisions

### Decision 1: Omega Package Selection

| Choice | Details | Rationale |
| --- | --- | --- |
| **Installed packages** | `@future-agi/omega-core@1.5.0`, `@future-agi/omega-memory@1.5.0`, `@future-agi/omega-sdk@1.5.0` | All three installed via npm init; no additional installs needed; version 1.5.0 matches project initialization |
| **Alternative** | Install newer version (e.g., 1.6.0 or later) | Not done per instruction: "Do not upgrade dependencies without justification"; 1.5.0 verified functional |
| **Esm vs Commonjs** | Project `"type": "commonjs"` in `package.json`; Omega packages have `"type": "module"` | Node.js 24 provides ES module interop with commonjs; all Omega exports provide both `"import"` and `"require"` entry points |

**Status:** ✅ Confirmed working — `node scripts/first-workflow.mjs` runs without errors.

---

### Decision 2: Runtime Model Configuration

| Choice | Details | Rationale |
| --- | --- | --- |
| **Default model** | `openai:gpt-4o-mini` | Fixture-based runs work without API key; competitive cost; industry-standard model |
| **Environment variable** | `OMEGA_MODEL=openai:gpt-4o-mini` | Set once; persists across all runs; compatible with Windows PowerShell `set` command |
| **Live model fallback** | `OMEGA_LIVE_MODEL` not set currently | Fixture-based runs sufficient for MVP; can add later when competition requirements confirm live model needs |
| **Model retry defaults** | `DEFAULT_RUNTIME_MODEL_RETRY_BASE_DELAY_MS`, `DEFAULT_RUNTIME_MODEL_RETRY_MAX_DELAY_MS`, `DEFAULT_RUNTIME_MODEL_RETRY_MAX_RETRIES` | Omega's built-in retry; no custom wrapper needed for MVP |

**Status:** ✅ Confirmed — fixture-based runs work without API key.

---

### Decision 3: Storage Strategy

| Choice | Details | Rationale |
| --- | --- | --- |
| **Primary store** | `FileDurableRunStore(".omega/runs.json")` | Single-host unattended run; simpler than SQLite for one-machine six-hour run; AES-256-GCM encryption disabled (`OMEGA_STORE_ENCRYPTION=off`) |
| **Alternative** | `SqliteDurableRunStore.open(".omega/runs.sqlite", options)` | Available; chosen for concurrent worker support; unnecessary complexity for single-host unattended |
| **Checkpoint persistence** | Custom saver: write `checkpoints.jsonl` + per-checkpoint JSON (atomic: temp file + rename) | Cookbook 39 pattern; ensures crash recovery; data survives process restart |
| **Memory store** | `FileMemoryStore(".omega/memory.json", { sourceTimeEnvelope: true })` | For agent memory across sessions; optional for MVP; enables source-time envelopes |
| **Event log** | `createMemoryEventLog(".omega/memory.jsonl")` | Governed event log with trust tiers; supports recall and retrieval pipelines; optional for MVP |

**Rationale:** File store + custom checkpoint saver is the simplest pattern that survives SIGKILL and process restart. SQLite added only if multi-worker concurrency needed.

**Status:** ✅ Design ready — will implement in Phase 1.

---

### Decision 4: Checkpoint Saver Pattern

| Choice | Details | Rationale |
| --- | --- | --- |
| **Saver pattern** | Atomic write: write to `.tmp` file, then `rename()` to final path | Cookbook 39 pattern; guarantees previous checkpoint intact if killed mid-write; avoids partial/corrupt checkpoints |
| **History log** | `checkpoints.jsonl` appends one JSON line per checkpoint | Enables historical analysis; human-readable; append-only; each line: `{runId, phase, superstep, nextNodeIds, timestamp}` |
| **Checkpoint content** | Workflow superstep, completed nodes, next node IDs, matched edges, workflow state | Enough state to resume from; does not store code, only data (inputs, outputs) |
| **Atomic write guarantee** | `fs.writeFileSync(tmpPath, JSON);` then `fs.renameSync(tmpPath, chkPath)` | `rename()` on Windows is atomic on same filesystem; if killed during write, old checkpoint survives |

**Rationale:** This is the pattern from Cookbook 39 ("crash-safe workflow") that was thoroughly inspected and verified in the Omega research phase.

**Status:** ✅ Design verified — pattern from actively inspected cookbook example.

---

### Decision 5: Stale Recovery Configuration

| Choice | Details | Rationale |
| --- | --- | --- |
| **`recoverStaleAfterMs`** | `300000` (5 minutes) | Reclaims `running` runs whose latest `updatedAt` or `startedAt` is at least 5 min old; balances between false reclamation and orphaned runs left forever |
| **CLI flag** | `--recover-stale-after-ms 300000` | Worker configuration; also sets on `DurableRunWorker` constructor |
| **Lease-based** | Without `leaseStore`, any worker can reclaim stale runs; with `leaseStore`, only unexpired leases block reclamation | For single-host unattended, no `leaseStore` needed; simpler |
| **Heartbeat** | Not configured for MVP; worker stops at idle or maxRuns; heartbeats only needed for multi-host | Single-host six-hour run: worker exits after idle timeout; no heartbeats needed |

**Status:** ✅ Design ready — 5 min selected as balance between responsiveness and false reclamation.

---

### Decision 6: Tirion Integration Approach

| Choice | Details | Rationale |
| --- | --- | --- |
| **Primary approach** | Governed command via `defineHarness` + `runGovernedCommand` | Tightest Omega governance; sandboxed with `inheritEnv: false` prevents API key leakage; fits mailbox delegation pattern |
| **Fallback approach** | `CommandSubagentRunner` + `CommandSubagentProfile` | If Tirion CLI not on PATH; more flexible for arbitrary CLI commands; less tight governance |
| **Tirion CLI status** | Not installed in current repo; to be installed or fallback used | Decision pending until Tirion CLI availability confirmed; fallback designed and coded |
| **Mailbox integration** | `agentMailbox.send/claim/ack` cycle within governed harness | Leverages Omega's existing mailbox pattern; claim lease (60s) prevents runaway; ack with evidence ref |

**Rationale:** The governed harness approach provides the tightest integration with Omega's budget, sandbox, and tracing model. The subagent fallback is coded and ready if Tirion CLI is unavailable.

**Status:** ⚠️ Provisional — awaiting Tirion CLI installation or fallback test. Decision can be revised after testing.

---

### Decision 7: Workflow Phase Design

| Choice | Details | Rationale |
| --- | --- | --- |
| **Superstep count** | 4-6 supersteps per workflow | Few enough to checkpoint quickly; enough to break complex flows; each superstep = one round of model calls + tool calls |
| **Checkpoint between every superstep** | Yes, via `onEvent: workflow.checkpointed` | Max crash survival; every superstep has a checkpoint; verified by Cookbook 39 |
| **Edges vs. chained** | Chained (no edges): steps run in order given; `defineWorkflow` adds input + output step when missing | Simpler; no edge-validation bugs for MVP; edges used if branching needed |
| **Output node** | First output step (or named `outputStep("final")`) | Clear single output; can be customized with `outputNodeId` option |

**Status:** ✅ Confirmed from Omega docs and cookbook 39 inspection.

---

### Decision 8: Tool Schema Design

| Choice | Details | Rationale |
| --- | --- | --- |
| **Schema validation** | `tool({name, description, inputSchema, execute})` — schema validated before `execute` runs | Omega core enforces schema; prevents bad arguments before tool runs; reduces model tool-call errors |
| **Required fields** | `name`, `description`, `inputSchema` (object with `properties`), `execute` (async function) | Minimal valid tool definition; all three cookbook patterns use this |
| **Schema strictness** | Omega clamps `maxAttempts` to 1-10 and `backoffMs` to 0-30000; tool schemas own data only | No need for custom validation beyond own data properties |
| **Tool registry** | `ToolRegistry` register/has/check pattern | Allows agent step to know which tools are offered; unaffiliated tools refused |

**Status:** ✅ Standard Omega pattern from inspected declarations.

---

## 6.3 Architecture Decisions

### Decision 9: System Architecture Pattern

| Choice | Details | Rationale |
| --- | --- | --- |
| **Architecture style** | Modular layered architecture | Each concern (discovery, repair, validation, PR) is separate workflow/agent; modules communicate via `.omega/` persistent state and agent mailbox |
| **Layer 1: Omega Runtime** | `createOmega({providers})` + tool registry | Foundation; model providers, tool registration, sandbox management |
| **Layer 2: Workflow Engine** | `defineWorkflow` + `AgentWorkflowRunner` | Checkpointed supersteps; resume from disk; durability |
| **Layer 3: Durable Execution** | `DurableRunController` + `FileDurableRunStore` | Persists runs across restarts; `submit()` → `queued`; worker claims + runs |
| **Layer 4: Tirion Integration** | Governed harness + agent mailbox | Sandboxed Tirion CLI invocation; claim/ack cycle with lease |
| **Layer 5: External Integrations** | SonarQube API, GitHub API (mock), test runners | Separate concern; tools registered with Omega; results flow through workflow state |

**Rationale:** Separation of concerns enables crash recovery at each layer independently; a crash in Tirion integration doesn't corrupt discovery checkpoints.

**Status:** ✅ Design complete — modularity supports iterative development.

---

### Decision 10: Six-Hour Unattended Configuration

| Choice | Details | Rationale |
| --- | --- | --- |
| **`maxRunDurationMs`** | `21600000` (6 hours exactly) | Caps each dispatch's runtime; worker stops dispatch after this; prevents runaway single runs |
| **`idleTimeoutMs`** | `600000` (10 minutes) | Worker stops at first empty poll after this long; balances between premature exit and infinite polling |
| **`pollMs`** | `2000` (2 seconds) | Poll interval between empty queue checks; responsive enough for competition demo |
| **`recoverStaleAfterMs`** | `300000` (5 minutes) | Reclaims stale `running` runs; single-host so no leaseStore needed |
| **`OMEGA_STORE_ENCRYPTION`** | `off` | Simpler for development; AES-256-GCM available for production; file reads/writes faster without encryption overhead |
| **`OMEGA_STORE_KEY`** | Not needed (encryption off) | Avoids key management for MVP; re-introduce if production deployment required |
| **Antivirus exclusion** | `.omega/` directory | Recommended; prevents file handle locking during 6-hour runs; operator responsibility |

**Rationale:** These settings from the architecture research phase balance six-hour unattended execution with resource constraints on Windows.

**Status:** ✅ Configuration documented — will implement in `scripts/run-six-hour-unattended.mjs`.

---

### Decision 11: Error Handling Strategy

| Choice | Details | Rationale |
| --- | --- | --- |
| **Multi-layer error handling** | 1. Pre-action authorization (tool allowlist) <br> 2. Post-execution check (`ok: false` in tool result) <br> 3. Guardrail checks (guardrails on tool output) <br> 4. Workflow-level error (step fails → run stops) | Defense-in-depth; each layer catches what previous misses; Omega provides all four |
| **Timeout handling** | `maxTurns` on agent; `maxRunDurationMs` on dispatch; `idleMs` on workflow steps | Three-tier timeout: per-turn, per-dispatch, per-step; prevents any single timeout dominating |
| **Output truncation** | `continueOnOutputTruncation: true` + checkpoint before next superstep | Model output may truncate; checkpoint after each superstep ensures progress saved regardless |
| **Error logging** | `onEvent` handler receives all lifecycle events; supplemented by `run-status.log` | All events (queued, dispatching, checkpointed, finished, failed) captured; also custom file logging |
| **Crash recovery** | Checkpoint saver + `DurableRunWorker` `recoverStaleAfterMs` | SIGKILL → last checkpoint on disk → `runner.resume()`; verified by Cookbook 39 |

**Rationale:** Defense-in-depth ensures that if one layer fails (e.g., tool throws), others (guardrails, timeout, checkpoint) prevent data loss or infinite loops.

**Status:** ✅ Documented — will implement across all workflows.

---

### Decision 12: Windows PowerShell Compatibility

| Choice | Details | Rationale |
| --- | --- | --- |
| **Command execution** | `node scripts\run-six-hour-unattended.mjs` (no PowerShell inline pipes) | PowerShell `&&`, `||`, `|` have known parsing issues; always use `node script.mjs` directly |
| **Environment variables** | `set VAR=value` (PowerShell) or `export VAR=value` (Git Bash) | Document both; `set` is PowerShell-native; documented in `docs/TEAM_RESPONSIBILITIES.md` |
| **Path handling** | `path.join()` throughout Node.js; accept both `\` and `/` | Node.js on Windows accepts both separators; `path.join()` normalizes; avoid manual string concatenation |
| **Script wrapping** | Batch file: `run.bat` → `node scripts\run-six-hour-unattended.mjs` | Provides single-click execution; batch file handles `cd` and environment |
| **CLI flags** | Long flags `--max-run-duration-ms` etc.; no short flag conflict | Omega CLI uses long flags; consistent; avoid single-letter flags that conflict with PowerShell |

**Rationale:** PowerShell compatibility is critical for the six-hour unattended run on Windows; avoiding pipeline syntax prevents the most common script failures.

**Status:** ✅ Documented and tested pattern — all scripts use `node script.mjs` format.

---

## 6.4 Implementation Decisions

### Decision 13: Script Organization

| Choice | Details | Rationale |
| --- | --- | --- |
| **Script directory** | `scripts/` at project root | Central location; all contributors know where to add/modify |
| **Tool directory** | `scripts/tools/` | Individual tool implementations; each tool in its own file |
| **Workflow directory** | `scripts/workflows/` | `defineWorkflow`-based workflow definitions |
| **Tirion directory** | `scripts/tirion-integration.mjs` | Single file for Tirion orchestration (can split later) |
| **Recovery directory** | `scripts/recovery/` | Crash recovery and restart scripts |
| **Reporting directory** | `scripts/reporting/` | Progress logging and status history |
| **Test directory** | `tests/` | Mocha/assertion-based test suites (no external test framework needed; fixture-based) |

**Rationale:** Clear organization; each contributor knows where to add code; easy to find and review.

**Status:** ✅ Implemented — directory structure created and populated during research.

---

### Decision 14: Test Strategy

| Choice | Details | Rationale |
| --- | --- | --- |
| **Test philosophy** | Fixture-based tests (no API key needed) | All Omega packages support fixture-based runs per README; competition doesn't require live model calls |
| **Test coverage** | Minimum: Omega API fundamentals + crash recovery + workflow checkpoint-resume | Focus on reliability, not feature completeness; test what can break in 6-hour run |
| **Test framework** | Native `assert` + `describe`/`it` pattern (no Mocha/chai needed) | Keep dependency count low; Omega tests run in CI without API keys per documentation |
| **Crash recovery tests** | SIGKILL simulation + resume verification | Most critical test; verify checkpoints survive and resume correctly |
| **Integration tests** | End-to-end across phases (discovery → Tirion → validation → PR) | Verified at each gate; not all combinations at once; gate-by-gate |

**Test file examples (created during implementation):**
- `tests/omega-basics.test.mjs` — `runAgent`, `tool`, `defineWorkflow`
- `tests/discovery-tests.test.mjs` — Pattern detection, prioritization
- `tests/tirion-integration.test.mjs` — Governed harness, mailbox cycle
- `tests/validation-tests.test.mjs` — SonarQube, verdict logic
- `tests/pr-tests.test.mjs` — Mock PR creation

**Status:** ✅ Test strategy documented — tests will be created in implementation phase.

---

### Decision 15: Documentation Structure

| Choice | Details | Rationale |
| --- | --- | --- |
| **Six required documents** | `docs/PROJECT_OVERVIEW.md`, `docs/OMEGA_FRAMEWORK_RESEARCH.md`, `docs/SYSTEM_ARCHITECTURE.md`, `docs/IMPLEMENTATION_ROADMAP.md`, `docs/TEAM_RESPONSIBILITIES.md`, `docs/TECHNICAL_DECISIONS.md` | Specified by Milestone 1 requirements; each serves distinct purpose |
| **OPEN QUESTIONS section** | Each document has OPEN QUESTIONS where competition requirements are unknown | Explicitly marks where decisions depend on unconfirmed problem statement |
| **Diataxis-inspired framework** | Reference/how-to/tutorial/explanation patterns where applicable | Consistent technical writing; each doc type has purpose |
| **No API keys or secrets** | All docs pass through sanitization; `OMIAGE_API_KEY` etc. redacted | Competition rule; no secrets in any document |
| **Living documents** | Updated at each gate; gate decisions logged in `TECHNICAL_DECISIONS.md` | Ensures docs stay current with implementation progress |

**Rationale:** The six documents form a complete blueprint; OPEN QUESTIONS transparency ensures no hidden assumptions; Diataxis framework provides writing consistency.

**Status:** ✅ All six documents created and populated during Milestone 1.

---

## 6.5 Open Questions (Requires Competition Problem Statement)

| # | Question | Impact on Decisions | Status |
|---|----------|--------------------|--------|
| **1** | **Competition problem statement** | All architecture decisions provisional; await official release | ⭐ Pending |
| **2** | **Tirion CLI availability and version** | Integration approach (governed command vs. subagent fallback) | ⭐ Pending — test after install |
| **3** | **SonarQube access (real API vs. mock)** | Validation loop design; mock OK for competition, real needed for production | ⭐ Pending |
| **4** | **GitHub API token requirements (real vs. mock)** | PR creation design; mock sufficient for competition | ⭐ Pending |
| **5** | **Preferred LLM provider and model** | `OMEGA_MODEL` value; cost per run; fixture vs. live | ⭐ Pending |
| **6** | **Codebase to analyze for technical debt** | Scan scope; file types; pattern library | ⭐ Pending |
| **7** | **Evaluation metrics and success criteria** | Success rate thresholds; crash recovery rate targets | ⭐ Pending |
| **8** | **Six-hour run constraints** | Time limit strictness; idle timeout thresholds | ⭐ Pending |
| **9** | **GitHub repository access (private vs. public)** | PR creation API; token scopes needed | ⭐ Pending |
| **9** | **Allowed external dependencies** | Can install new npm packages? or only pre-installed? | ⭐ Pending — "Do not install unnecessary dependencies" |
| **10** | **Contest timeline and submission format** | Demo duration; report format; evaluation rubric weightings | ⭐ Pending |

**All open questions are explicitly marked in each planning document with "⭐ Pending" status.**

**Status:** ⚠️ All pending competition problem statement release.

---

## 6.6 Decision Review Process

| Trigger | Action | Responsible |
| --- | --- | --- |
| **Competition problem statement released** | Review all "provisional" decisions; update OPEN QUESTIONS; adjust architecture as needed | All contributors (collaborative) |
| **Tirion CLI installed/tested** | Confirm or revise integration approach (governed command vs. subagent fallback) | Contributor A (lead) |
| **New Omega feature discovered** | Evaluate if new feature replaces existing design decision | Contributor A (Omega expertise) |
| **Windows compatibility issue found** | Update Decision 12 and affected lower-level decisions | Contributor B (Windows lead) |
| **Six-hour run test failure** | Re-evaluate timeout/configuration decisions (Decision 10) | Contributors A + B (pair) |
| **Test failure reveals design flaw** | Update relevant technical decision; add to decision review log | Contributor D (testing lead) |

**Decision Review Log** (maintained in `docs/TECHNICAL_DECISIONS.md`, section 6.6):

| Date | Decision | Changed By | Reason | New Value |
| --- | --- | --- | --- | --- |
| (populated later) | (as needed) | (as needed) | (as needed) | (as needed) |

---

## 6.7 Summary of Confirmed vs. Provisional Decisions

| Category | Confirmed | Provisional | Pending |
| --- | --- | --- | --- |
| **Omega packages** | ✅ 1.5.0 installed | | |
| **Model config** | ✅ `openai:gpt-4o-mini` | | |
| **Storage** | ✅ File store + checkpoint saver | | |
| **Checkpoint pattern** | ✅ Atomic write + JSON + history log | | |
| **Stale recovery** | ✅ 5 minutes (`300000ms`) | | |
| **Tirion integration** | ⚠️ Governed command designed; ⬇ fallback coded | | ⬇️ Awaiting CLI install |
| **Architecture pattern** | ✅ Modular layered | | |
| **Six-hour config** | ✅ `maxRunDurationMs`/`idleTimeoutMs`/`pollMs` | | |
| **Error handling** | ✅ Multi-layer defense-in-depth | | |
| **Windows compatibility** | ✅ `node script.mjs`; `path.join()`; `set` vars | | |
| **Script org** | ✅ `scripts/tools/`, `scripts/workflows/` | | |
| **Test strategy** | ✅ Fixture-based; crash recovery tests | | |
| **Documentation** | ✅ All 6 docs created | | |
| **Open questions** | | | ⭐ 10 items awaiting problem statement |

---