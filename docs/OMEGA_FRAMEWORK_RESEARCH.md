# Nightshift Sentinel — Omega Framework Research

## 2.1 Installed Package Versions

| Package | Version | Role |
| --- | --- | --- |
| `@future-agi/omega-core` | 1.5.0 | Core SDK and runtime for Omega agents |
| `@future-agi/omega-memory` | 1.5.0 | Memory system as standalone package |
| `@future-agi/omega-sdk` | 1.5.0 | Stable public API facade over omega-core |

All packages require Node.js `>=22.18.0`; we run on Node.js v24.20.0.

## 2.2 Omega-Core API Reference (Actual Installed Declarations)

### 2.2.1 Core Exports (from `dist/index.d.ts` — 300+ entries)

**Agent Execution:**
- `runAgent(spec, input, options?)` — Run one agent, return result with tool results and token usage
- `tool(definition)` — Define a typed tool with name, description, inputSchema, execute
- `createModel()` — Create a model provider declaration

**Workflow Definitions:**
- `defineWorkflow(options)` — Build validated workflow graph; returns `{workflow, agents, tools}`
- `inputStep()` — Input step (entry node)
- `outputStep(id, config?)` — Output step
- `agentStep(id, agentSpec)` — Run an agent as a workflow step
- `toolStep(id, toolName, config?)` — Call a tool directly (no model)
- `decisionStep(id, config?)` — Decision node with branching
- `workflowEdge(source, target, options?)` — Edge between steps (with conditions/fallback)
- `defineTeam({name, agents})` — Pre-built handoff team graph

**Durable Execution:**
- `DurableRunController(options)` — Controller with store, lease, claim management
- `DurableRunWorker(options)` — Worker loop: claimNext → run → record result
- `FileDurableRunStore(path)` — One-host file store, AES-256-GCM encrypted
- `SqliteDurableRunStore.open(path, options)` — Concurrent workers, transactional claims
- `InMemoryDurableRunStore` — In-memory only (lost on restart)
- `DurableRunSubmitOptions` — `paused`, `reason`, `metadata`
- `DurableRunWorkerOptions` — `maxRuns`, `idleTimeoutMs`, `recoverStaleAfterMs`, `workerId`
- `submit(agent, input, options)` → writes `queued` record, no model call
- `start(agent, input, options)` → submit + run immediately
- `claimNext` / `dispatchNext` → claim oldest queued run, run it
- `complete(id, output)` / `fail(id, error)` → record outcome
- `pause(id, reason)` / `resume(id, options)` → park/resume run
- `waitForInput(id, reason)` → park waiting for external input
- `cancel(id)` → mark cancelled, abort runtime call

**Checkpoint/Resume (Workflows):**
- `AgentWorkflowRunner({runtime, onEvent?})` — Run workflow with supersteps
- `onEvent` handler receives `workflow.checkpointed` between supersteps
- `runner.resume(workflow, input, {checkpoint})` — Resume from saved checkpoint
- Checkpoints saved between supersteps; saver writes through to disk
- `validateAgentWorkflow(graph)` — Validate acyclicity and connectivity

**Memory System (omega-memory integration):**
- `createMemoryEventLog({filePath})` — Append-only, hash-chained event log
- `createManagedMemoryService({eventLog, tree, rootDir, superAdminIds})` — Managed service with scope tree
- `MemoryStore`, `InMemoryMemoryStore`, `FileMemoryStore` — Record store layers
- `createMemoryRecord({scope, ownerId, content, tags, importance})` — Create a record
- `store.put(record)` / `store.get(id)` / `store.delete(id)` — CRUD operations
- `store.createLink({sourceId, targetId, kind})` — Link records (contradicts, etc.)
- `ingestMemoryConversation(conversation, {store, factWriter})` — Import conversation
- `MemoryConnector` — External backend drivers (pgvector, Qdrant, Chroma, Redis, etc.)
- `retrieval`, `ranking`, `temporal envelope`, `ontology` — Recall and retrieval pipeline
- `writeGate` — Screen writes for secrets/PII/contradictions
- `sourceTimeEnvelope` — Record source timestamps at insertion

**Agent Mailbox (delegation/handoff):**
- `agentMailbox.open({objective, participant, worker})` — Open a mailbox session
- `agentMailbox.send(session, {from, to, intent, content, threadId})` — Send a delivery
- `agentMailbox.claim(session, {to,claimer, leaseMs})` — Claim a delegation with lease
- `agentMailbox.ack(deliveryId, {by, status, summary, evidenceRef})` — Acknowledge completion
- `agentMailbox.deliveries({sessionId})` — List deliveries for a session
- `agentMailbox.ask({sessionId, question})` — Ask a question within a session

**Provider & Model:**
- `createProviderFromModel("openai:gpt-4o-mini")` — Create provider from model string
- `createModel({id, ...})` — Model declaration
- `withCallBudget(provider, {maxCalls})` — Cap model calls
- `ModelTokenCount` / `countModelInputTokens` — Token counting

**Swarm/Society Patterns:**
- `createHierarchicalSwarm({app, director, workers, maxLoops})` — Director/worker swarm
- `createSwarmRouter({app, type, agents, aggregator, fallback})` — Mixture/sequential router
- `runSociety`, `runSocietyTree`, `runElasticSociety` — Society execution primitives

**Sandbox & Governance:**
- `defineHarness({name, rootDir, sandbox})` — Governed runtime with sandbox
- `harness.runGovernedCommand({command, args, label})` — Sandboxed command execution
- `createSandbox({mode, root, inheritEnv, confineShell})` — Execution sandbox
- `preActionAuthorization` / `preWriteVerify` — Guardrails before tool writes
- `defaultDenyToolFirewall` — Deny tools by default, allow on rule

**Runtime & Tracing:**
- `createOmega({providers})` — Create Omega app with runtime
- `app.runtime` — Runtime used by workers, controllers, runners
- `traceEventSpanId`, `registerTraceEventDetailConsumer` — Tracing
- `withCustomSpan` — Add custom spans to traces
- `DEFAULT_RUNTIME_MODEL_RETRY_BASE_DELAY_MS` etc. — Retry defaults

**MCP (Model-Context-Protocol):**
- `McpStdioClient`, `McpHttpClient` — MCP server tool integration
- `connectAndRegisterMcpServer({url or.stdio})` — Register MCP server tools
- `cacheToolsList: true` — Share tools list across calls/sessions

**Errors and Error Codes:**
- `HarnessSdkError`, `SandboxError`, `RealtimeRoomError`
- `isHarnessSdkError(error)`, `isRealtimeRoomError(error)`
- Error codes: `invalid_request`, `invalid_token`, `wrong_region`, `OMEGA_STORE_KEY_MISMATCH`, `OMEGA_STORE_CONTEXT_MISMATCH`, `OMEGA_STORE_PLAIN_REFUSED`

---

### 2.2.2 Key Types (from `dist/types.d.ts`)

| Type | Description |
| --- | --- |
| `AgentId` | Unique agent identifier |
| `AgentSpec` | Agent definition: id, name, instructions, model, tools |
| `OmegaAgent` | Internal agent representation |
| `OmegaAppOptions` | Options for `createOmega` |
| `OmegaRuntime` | Runtime with models, tools, memory |
| `RunOutput` | Result from `runAgent`: content, toolResults, tokenUsage |
| `OutputTruncation` | Output truncation status |
| `ModelProviderDefault` | Default model provider settings |
| `ModelProviderDefaultsReport` | Report of provider defaults |
| `ModelTokenCount` | Token count type |
| `ModelTokenCountOmitted` | Omitted token count |
| `HarnessConfig` | Harness configuration |
| `HarnessDefinition` | Defined harness structure |
| `HarnessHandle` | Handle from `defineHarness().start()` |
| `HarnessSdkError` | SDK error type |
| `SandboxError` | Sandbox error type |
| `SandboxProviderKind` | `local`, `docker`, etc. |
| `ContainerSandboxOptions` | Sandbox configuration |
| `GovernedCommandSpec` | Command spec for `runGovernedCommand` |
| `GovernedCommandResult` | Result from governed command |
| `AgentProcessDefinition` | One-file agent process definition |
| `AgentProcessHandle` | Handle from `harness.defineAgentProcess` |
| `AgentProcessContext` | Context during agent process execution |
| `AgentProcessMain` | Main function of agent process |
| `AgentProcessResult` | Result from agent process |
| `SdkAgentMemoryContext` | Memory context for SDK agents |
| `SocietyDefinition` | Society configuration |
| `SocietyHandle` | Handle from `harness.defineSociety` |
| `SocietyMemberDefinition` | Individual society member |
| `MemoryView` | Read-only memory view |
| `MemoryViewConfig` | Memory view configuration |
| `ToolHandle` | Handle to a registered tool |
| `ToolCallContext` | Context for tool calls |
| `ToolProbeEnv` | Environment probing for tools |
| `SdkToolDefinition` | SDK tool definition |
| `SkillDefinition` | Skill definition for society |
| `SkillHandle` | Handle to a skill |
| `SkillAdmissionResult` | Result of skill admission |
| `GraduationOptions` | Graduation criteria for skills |
| `HarnessSdkErrorCode` | Error code enum |

---

### 2.2.3 Workflow Step Builders (Actual Declarations)

From `omega-core/dist/workflow.d.ts` and related type files:

```typescript
// Step kinds and their outputs:

inputStep() → { kind: "input", config: {}, output: input }
outputStep(id?, config?) → { kind: "output", config: {}, output: any }
agentStep(id, agentSpec) → { kind: "agent", config: { id, agent: agentSpec }, output: agentRunResult }
toolStep(id, toolName, config?) → { kind: "tool", config: { id, tool: toolName }, output: toolResult { ok, content, error } }
decisionStep(id, config?) → { kind: "decision", config: { id, input }, output: { path, value } }
waitStep(id) → { kind: "wait", config: { id }, output: { resumed: true, value } }
approvalStep(id) → { kind: "approval", config: { id }, output: { approved, reason } }
subworkflowStep(id, workflow) → { kind: "workflow", config: { id, workflow }, output: childResult }
mapStep(id, workflow) → { kind: "map", config: { id, workflow }, output: [childResults] }
decisionStep(id, config?) → { kind: "decision", config: { id, input }, output: branchTaken }
```

**Edge/Kinds Conditions:**

```typescript
workflowEdge(source, target, options?)  // options: { kind: "branch"|"fallback"|"next", condition? }

// Condition tests (from omega-core types):
// { path: "output.priority", equals: "urgent" }
// { path: "output.category", exists }
// { path: "output.priority", gt: 5 }
// { path: "output.category", truthy }
// all(condition1, condition2) — combine
// any(condition1, condition2) — combine
```

---

### 2.2.4 Durable Task Epochs (Journaled Side Effects)

From `omega-core/dist/durable-task-epoch-tenancy.d.ts` and related:

```typescript
OmegaDurableTaskStepDefinition = {
  stepId: string,           // Unique step identifier
  stepKind: "activity" | "compute",  // activity = side effect, compute = read-only
  input: JsonObject,        // Step input
  handler: (inputs) => Promise<{ result, rollbackRefs? }>  // Your handler
}

OmegaDurableTaskJournalStore = {
  create(record), get(id), update(record), list(), checkpoint(record)
}

// Journal states per step:
// - not started
// - started (step recorded as in-progress)
// - succeeded (step completed, result journaled)
// - failed (step threw, epoch stops)
// - compensated (step undone via rollbackRefs)

// runOmegaDurableTaskEpoch(task) → Promise<{ receipt: { steps: Array<{ stepId, status, replayed? }>, status: "succeeded"|"failed" }, journal }>
// - receipt.steps[i].replayed = true if step already ran (idempotency key matched)
// - activity steps with idempotency keys are NOT repeated on replay
// - compute steps ALWAYS run again (must return pure function of priorResults)

// Interruption/recovery:
// - crash(journal) → simulates SIGKILL mid-epoch
// - replayOmegaDurableTaskEpoch({task, expectedStepIds}) → rebuild receipt from journal
// - planOmegaDurableTaskRecovery({task, expectedStepIds, staleAfterMs}) → decide next action
// - applyOmegaDurableTaskRecoveryPlan(plan) → execute the plan's action
```

---

### 2.2.5 Memory Research Highlights

**Store Layer:**
- `MemoryStore` — Abstract store interface
- `InMemoryMemoryStore` — In-memory store (fast, volatile)
- `FileMemoryStore(path, options?)` — File-backed store with optional `sourceTimeEnvelope: true`
- `MemoryConnector` — Interface for external backends (pgvector, Qdrant, Chroma, Redis, Weaviate, Elasticsearch, MongoDB, Milvus, Pinecone, SQLite vector, LanceDB)
- `createMemoryRecord({scope, ownerId, content, tags, importance})` — Record with tenancy
- `store.put(record)` — Write with write gate screening
- `store.get(id)` — Read a record
- `store.delete(id)` — Delete with verifiability
- `store.createLink({sourceId, targetId, kind})` — Link records (contradicts, supports, etc.)

**Event Log:**
- `createMemoryEventLog({filePath})` — Append-only, hash-chained
- `createManagedMemoryService({eventLog, tree, rootDir, superAdminIds})` — Scope tree + grants management
- Event log stores: `InMemoryDurableEventLog`, `FileDurableEventLog`, `SqliteDurableEventLog`
- Trust tiers: `unverified`, `reviewed`, `promoted`
- Write guards: secret scanning, PII masking, contradiction detection

**Recall & Retrieval:**
- `MemoryQuery` — Query structure with scope, tenancy, ranking
- `retrieval` options: `supersessionDemotion`, `supersessionOrder`, `answerTimeSelection`, `selectionNoPad`
- Ranking laws: `default-law`, custom rankers
- Temporal envelope: `validFrom`, `validUntil`, `coverage: "asserted"` / "retracted"
- `ingestMemoryConversation(conversation, {store, factWriter, ...})` — Import with fact extraction
- `factWindows: "all"` / `undefined` / number — Window size for fact extraction

**Graph & Ontology:**
- `createMemoryScopeTree()` — Scope tree structure
- `MemoryOntology` — Type system for links and relations
- `graph recall` — Two-leg leg (entity extraction → graph lookup)
- `provenance` — Source tracking per record
- `reconciliation` — Contradiction resolution

**Quarantine:**
- Unreviewed writes go to quarantine shelf
- `createMemoryQuarantine` — Shelf for unreviewed content
- `reviewMemoryQuarantineItem` — Review and promote/reject
- `memoryQuarantineStats` — Quarantine statistics

**Tenancy & Scoping:**
- Records have `scope: "user"` / `"workspace"` / `"org"` etc.
- `MemoryTenantScopedStore` — Tenant isolation
- `createMemoryScopeTree()` — Hierarchical scope tree
- `grantAccess`, `revokeAccess` — Grant/revoke tenancy access
- `getTenantsWithAccess` — List tenants with access to a record
- Cross-session user profiles follow one user into new sessions

---

### 2.2.6 Scheduling and Queues Research

**CLI Scheduling (`omega durable-task`):**

```
omega durable-task due-run --spec omega.agent.json --schedule-file schedule.json --run-store runs.sqlite
omega worker --run-store runs.sqlite --max-runs 10
```

**Schedule File Format:**
```json
{
  "scheduleId": "nightly-digest",
  "taskId": "digest",
  "cadence": "daily",        // daily, hourly, weekly, interval
  "lastRunAt": "2026-09-23T02:00:00.000Z"
}
```

**Cadences:**
- `daily` — 24 hours from lastRunAt
- `hourly` — intervalMs from lastRunAt
- `weekly` — 7 days from lastRunAt
- `interval` — intervalMs specified

**Due-Run Logic:**
- Reads `lastRunAt` from schedule file
- Builds epoch id from due time (not from `now`)
- Queues run under key `scheduleId::taskId::epochId`
- Before submit, checks for existing run with same key → `alreadyQueued=1`
- `--input-template` fills `{epochId}`, `{scheduleId}`, `{taskId}`, `{dueReason}`

**Worker:**
- `--max-runs N` — Stop after N runs
- `--watch` — Keep polling empty queue
- `--idle-timeout-ms N` — Stop N ms after first empty poll
- `--poll-ms N` — Wait between empty polls (default 1000)
- `--recover-stale-after-ms N` — Reclaim running runs older than N ms
- `--fail-on-idle` — Exit 1 when nothing was drained
- `--json` — Print result as JSON

**Drain Logic (from cookbook 41):**
```typescript
// After worker drains, advance lastRunAt to newest succeeded run's nextRunAt
const ranUntil = run.json.worker.runs
  .filter((record) => record.status === "succeeded" && record.metadata?.durableTaskScheduleId === scheduleId)
  .map((record) => record.metadata.durableTaskScheduleDueState.nextRunAt)
  .filter((dueAt) => dueAt !== undefined)
  .sort()
  .at(-1);
if (ranUntil !== undefined && ranUntil > (rest.lastRunAt ?? "")) {
  writeFileSync(join(dir, SCHEDULE_FILE), `${JSON.stringify({ scheduleId, ...rest, lastRunAt: ranUntil }, null, 2)}\n`);
}
```

---

### 2.2.7 Key Non-Features (Important Distinctions)

| Feature | Not Available (in 1.5.0) | Alternative |
| --- | --- | --- |
| Hosted control plane | Omega implements no hosted control plane, billing, identity, or product UI | Self-hosted only; control plane lives outside the repository |
| Python client | Only JavaScript/TypeScript API | Use Node.js throughout |
| Real-time model streaming as primary | Streaming supported but not the primary run mode | Use `runtime.run(spec, input, { continueOnOutputTruncation: true })` |
| Built-in CI/CD integration | No GitHub Actions integration in open-source package | Custom CI integration via durable runs + mailbox |
| Native TypeScript source | Packages ship `.d.ts` but source is JavaScript | Use TypeScript with `.d.ts` declarations |
| Graph mid-run changes | Workflow graph cannot change mid-run | Resume with stored `record.workflow` or opt out with `allowGraphChange: true` |
| Distributed task queue across hosts (without SQLite) | File store is single-host; SQLite for concurrent | Use `SqliteDurableRunStore` or implement custom `DurableRunStore` |
| Automatic model routing between providers | No built-in model router in core | Use `modelRouter` or implement failover in app code |
| Built-in Web UI | No desktop app, product UI, or control panel | Consume via API; VS Code extension available separately |

---

### 2.2.8 Windows-Specific Omega Considerations

| Concern | Detail | Recommendation |
| --- | --- | --- |
| **Node.js version** | v24.20.0 ≥ 22.18.0 minimum | No upgrade needed; fully compatible |
| **Package type** | `"type": "commonjs"` in project `package.json` | ESM import interop works via Node.js 24 |
| **File store encryption** | `FileDurableRunStore` uses AES-256-GCM under `OMEGA_STORE_KEY` | Use `OMEGA_STORE_ENCRYPTION=off` for development/debugging |
| **Path separators** | Windows `\` vs Unix `/` | Node.js accepts both; use `path.join()` for safety |
| **Store key management** | `OMEGA_STORE_KEY` as base64 or `store.key` file | Rotate key via `OMEGA_STORE_ENCRYPTION=off` then back on |
| **Real-time antivirus** | May lock `.omega/` files during 6-hour runs | Exclude `.omega/` directory from real-time scanning |
| **PowerShell syntax** | `&&`, `||`, piping have known issues | Use separate `node script.mjs` commands; avoid inline PowerShell pipelines |
| **Handle exhaustion** | GDI/figure handles can exhaustion in long runs | `maxRunDurationMs`; ensure savers close files; periodic worker restart |
| **Environment variables** | `OMEGA_*` variables work | Use `set OMEGA_MODEL=openai:gpt-4o-mini` in PowerShell |
| **CLI working directory** | Omega CLI uses `process.cwd()`; project dir has its own `HOME` | Use `--run-store` with absolute or project-relative paths |
| **Six-hour unattended** | May hit idle timeout or model context limits | `idleTimeoutMs`, `maxTurns`, `maxRunDurationMs`, checkpoint every 2-3 supersteps |

---

### 2.3 Omega Capabilities Availability Matrix

| Capability | Available | Notes |
| --- | --- | --- |
| Single agent `runAgent` | ✅ | Full support, fixture-based (no API key needed) |
| Workflow `defineWorkflow` + `AgentWorkflowRunner` | ✅ | Checkpoints between supersteps |
| Durable runs with file store | ✅ | `FileDurableRunStore`, survives restart with saver |
| Durable runs with SQLite | ✅ | `SqliteDurableRunStore`, concurrent workers |
| Stale recovery (`recoverStaleAfterMs`) | ✅ | CLI `--recover-stale-after-ms`, worker option |
| Workflow resume from checkpoint | ✅ | `runner.resume(workflow, input, {checkpoint})` |
| Journaled epochs with idempotency | ✅ | `runOmegaDurableTaskEpoch`, `FileOmegaDurableTaskJournalStore` |
| Agent mailbox delegation | ✅ | `agentMailbox.send/claim/ack`, session-based |
| Multi-agent swarms/hierarchies | ✅ | `createHierarchicalSwarm`, `createSwarmRouter` |
| Memory store (FileMemoryStore) | ✅ | `new FileMemoryStore(path, {sourceTimeEnvelope: true})` |
| Memory event log | ✅ | `createMemoryEventLog`, hash-chained |
| Write guards (secrets/PII) | ✅ | `createMemoryWriteGate`, guard screens writes |
| Model provider wrapping | ✅ | `createProviderFromModel`, `withCallBudget`, retry |
| Tool schema validation | ✅ | `tool({name, description, inputSchema, execute})` |
| Workflow branching/conditions | ✅ | `workflowEdge` with `kind: "branch"`/`"fallback"`/`"next"` |
| Scheduling CLI (`due-run`, `worker`) | ✅ | `omega durable-task` and `omega worker` |
| Output truncation handling | ✅ | `continueOnOutputTruncation`, `maxTurns` |
| Sandboxed governed commands | ✅ | `defineHarness().runGovernedCommand()` |
| TLS/HTTPS model providers | ✅ | Via `createProviderFromModel("openai:gpt-4o-mini")` |
| Distributed workers across hosts | ✅ (with SQLite) | File store is single-host only |
| In-process subagent execution | ✅ | `CommandSubagentRunner`, `SubagentSupervisor` |
| Event-driven workflows | ✅ | `workflowEvent`, `createEventWorkflow` |
| Workflow approval steps | ✅ | `approvalStep`, `omega workflow approve` |
| Workflow wait steps | ✅ | `waitStep`, resume with value |
| Workflow map steps | ✅ | `mapStep`, run child workflow per item |
| Workflow subworkflow steps | ✅ | `subworkflowStep`, run child workflow |
| Tracing and span emission | ✅ | `traceEventSpanId`, `registerTraceEventDetailConsumer` |
| Custom output parsers/structured output | ✅ | `structured-output-extraction`, `onEvent` |
| Model call budget capping | ✅ | `withCallBudget`, `DEFAULT_RUNTIME_MODEL_RETRY_*` |
| Tool fork/extension | ✅ | `tool-forge`, `forge-tool`, `forge-sandbox-runtime` |
| Permission-based tool access | ✅ | `agent-tool-allowlist`, `default-deny-tool-firewall` |
| Retry policies on tool steps | ✅ | `retry: { maxAttempts, backoffMs }` on tool steps |
| Budget capping (`spendBudget`) | ✅ | `spendBudget: { maxRunUsd }` in agent spec |
| Prompt versioning | ✅ | `createModel`, prompt registry patterns |
| MCP server integration | ✅ | `connectAndRegisterMcpServer`, `McpStdioClient` |
| Distributed tracing (OTEL) | ✅ | `OTEL_EXPORTER_OTLP_ENDPOINT`, trace sinks |
| JSON-schema form validation | ✅ | Tool inputSchema validated before execute |
| `maxSupersteps` enforcement | ✅ | Workflow fails after N supersteps |
| `maxSendItems` per superstep | ✅ | Default 1000, configurable |
| `allowGraphChange: true` | ✅ | Finished steps keep old definition outputs |
| `OMEGA_LIVE_MODEL` for live runs | ✅ | Set vendor:model string for live provider |
| `OMEGA_STORE_ENCRYPTION=off` | ✅ | Plain JSON reads/writes for debugging |
| `OMEGA_NO_UPDATE_CHECK` | ✅ | Suppress update checks (`omega run`) |
| `--now` flag for scheduling | ✅ | Simulate clock for due-run testing |
| `--max-duration-ms` on worker | ✅ | Cap per-dispatch runtime |
| `--recover-stale-after-ms` | ✅ | Reclaim running runs after N ms |

---

### 2.3 Omega Limitations (Documented Gaps vs. Roadmap)

| Limitation | Workaround |
| --- | --- |
| No built-in GitHub API client | Use `agentMailbox` + custom tool, or Omega SDK `DeploymentClient` for internal ops |
| No native Docker sandbox in open-source | Use `sandbox: "local"` or implement custom sandbox adapter |
| No automatic PR creation API | Omega can write files; PR creation requires custom tool or GitHub API integration |
| No real-time collaboration features | Omega is single-process per run; multi-host via SQLite store |
| No built-in test execution framework | Use Omega's `onEvent` to hook test runners; or invoke externally |
| No OIDC/Auth integration | Use environment variables for API keys; `OMEGA_API_KEY_ENV` |
| No multi-tenant scaffolding | Use `omega-memory` scopes/tenancy; build your own multi-tenant on top |
| No visual workflow editor | Define workflows in TypeScript/JSON; `defineWorkflow` is the editor |
| No distributed task queue without SQLite | For single-host unattended, file store + checkpoint saver suffices |
| No automatic model failover | Configure `modelRouter` in app or implement in application code |
| No real-time progress dashboard | Use `onEvent` trace sinks; write to file or stdout for external dashboard |

---