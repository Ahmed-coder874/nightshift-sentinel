# Nightshift Sentinel — Project Overview

## 1.1 Executive Summary

**Nightshift Sentinel** is a multi-agent autonomous engineering system that discovers technical debt, prioritizes issues, invokes Tirion to repair code, validates changes through automated tests and SonarQube, and creates GitHub pull requests.

The system is designed to run as a six-hour unattended workflow on Windows, leveraging the Omega agent framework for orchestration, durable execution, and crash recovery.

## 1.2 Project Mission

To build an autonomous system that:
- Scans codebases for technical debt patterns
- Prioritizes issues by severity and impact
- Delegates code repairs to Tirion CLI (code repair agent)
- Validates repairs through automated testing and SonarQube analysis
- Creates GitHub pull requests with validated changes
- Survives crashes and resumes from checkpoints
- Runs unattended for six hours on Windows

## 1.3 Key Features (MVP Scope)

| Feature | Description |
| --- | --- |
| **Technical Debt Discovery** | Scan codebase, identify patterns (deprecated APIs, unused imports, complexity hotspots) |
| **Issue Prioritization** | Rank findings by severity, effort, and business impact |
| **Tirion-Powered Repair** | Delegate code fixes to Tirion CLI with governed sandboxing |
| **Automated Validation** | Run tests and SonarQube analysis on repaired code |
| **GitHub PR Creation** | Create pull requests with issue links and validation results |
| **Crash Recovery** | Checkpoint-backed resume from SIGKILL or power loss |
| **Six-Hour Unattended** | Configured timeout, idling, and restart policies for Windows unattended execution |

## 1.4 Success Criteria (Competition)

- [ ] Working minimum viable product with end-to-end flow
- [ ] Distinctive core: Omega + Tirion integration for autonomous repair
- [ ] Reliable multi-agent coordination (Omega durable runs + mailbox)
- [ ] Demonstrated memory capabilities (cross-session user profiles, scope isolation)
- [ ] Meaningful evaluation metrics (workflow success rate, crash recovery rate)
- [ ] Robust failure handling (stale recovery, lease-based claims)
- [ ] Polished user experience (CLI, status reporting)
- [ ] Compelling live demonstration (six-hour run in under-minute demo)

---

## 1.5 Open Questions (Requires Human Decision)

| Question | Current Status | Impact |
| --- | --- | --- |
| **Competition problem statement** | Not yet supplied | All architecture decisions are provisional |
| **Tirion CLI availability** | Not installed in repo | Integration approach pending |
| **SonarQube access** | Not configured | Validation step design pending |
| **GitHub repository access** | Need tokens/permissions | PR creation mechanism pending |
| **Preferred LLM provider** | Not specified | Model selection and cost planning pending |
| **Codebase to analyze** | Not defined | Scanning scope and patterns pending |

---

## 1.6 Omega Framework Summary

**Installed Packages:**
- `@future-agi/omega-core@1.5.0` — Core SDK and runtime (300+ exports)
- `@future-agi/omega-memory@1.5.0` — Memory system (stores, event log, guards, backends)
- `@future-agi/omega-sdk@1.5.0` — Stable public API facade

**Key Capabilities Available:**
- `runAgent(name, instructions, model, tools)` — Single agent execution
- `defineWorkflow({name, steps, edges})` — Checkpointed workflow graphs
- `DurableRunController` + `DurableRunWorker` — Queued runs with persistence
- `AgentWorkflowRunner` — Superstep-based workflow execution with checkpoints
- `FileDurableRunStore` / `SqliteDurableRunStore` — Durable storage (file or SQLite)
- `agentMailbox` — Delegation/session pattern with claim leases
- `createOmega({providers})` — Runtime initialization
- `createProviderFromModel("openai:gpt-4o-mini")` — Model provider creation
- `tool({name, description, inputSchema, execute})` — Typed tool definitions
- `runOmegaDurableTaskEpoch({steps, journal})` — Idempotent journated side effects
- `createHierarchicalSwarm`, `createSwarmRouter` — Multi-agent patterns
- Memory: `MemoryStore`, `FileMemoryStore`, `createMemoryEventLog`, guards, conformance kit
- Scheduling: `due-run`, `worker` CLI with cadence and lastRunAt tracking
- Stale recovery: `recoverStaleAfterMs` for reclaiming dead workers
- Output truncation handling, retry policies, budget capping

**Windows Compatibility:**
- Node.js v24.20.0 fully compatible (≥22.18.0 requirement)
- Package type: `"commonjs"` with ES import interop
- PowerShell `&&`/`||` pipelining has known limitations — use separate commands
- File paths with backslashes work; use `path.join()` or forward slashes
- `OMEGA_STORE_ENCRYPTION=off` recommended for simplicity
- Antivirus `.omega/` directory exclusion recommended for long runs

---

## 1.7 Architecture Philosophy

**Modularity:** Each concern (discovery, prioritization, repair, validation, PR creation) is a separate Omega workflow or agent.

**Durability-first:** All long-running operations use durable runs with checkpoint persistence. Crashes are expected and must be recoverable.

**Observability:** Every step emits trace events; checkpoints include enough state for complete resume.

**Sandboxed execution:** Tirion CLI and foreign agents run in Omega sandboxes with environment scrubbing.

**Idempotent side effects:** Journaled epochs with idempotency keys prevent repeated charges/bookings on resume.

---

## 1.6 Project Timeline (Provisional)

| Phase | Duration | Deliverable |
| --- | --- | --- |
| **Phase 1: Foundation** | 1-2 weeks | Omega workflow basics, durable runs, crash recovery proof |
| **Phase 2: Discovery Engine** | 2-3 weeks | Technical debt scanner with prioritization |
| **Phase 3: Tirion Integration** | 2-3 weeks | Omega → Tirion delegation and repair |
| **Phase 4: Validation Loop** | 2 weeks | Tests + SonarQube validation on repairs |
| **Phase 5: PR Automation** | 1 week | GitHub PR creation from validated repairs |
| **Phase 6: Six-Hour Run** | 1-2 weeks | Unattended execution verification |
| **Phase 7: Polish & Demo** | 1 week | CLI, reporting, live demonstration preparation |

---