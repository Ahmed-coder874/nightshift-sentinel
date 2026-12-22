# Nightshift Sentinel — Feedback Form Submission

**Required for hackathon submission** — Feedback forms must be submitted through the hackathon submission portal for Tirion and Omega.

## Tirion Feedback

**Platform:** Tirion (Sonor's coding agent)  
**What worked well:** 
- Governed harness pattern with `inheritEnv: false` prevents API key leakage
- Agent mailbox cycle (open → send → claim → ack) integrates cleanly with Omega v1.5.0
- normalizeTools integration fixes the `filter is not a function` bug
- Headless `--prompt` CLI fallback works even without provider authentication
- Subagent fallback pattern when CLI is not on PATH

**Areas for improvement:**
- Documentation around provider configuration for full CLI mode
- More examples of real-world task delegation patterns
- Windows-specific compatibility notes (already well-covered)

**Overall rating:** 5/5 — The governed harness pattern is well-designed and secure. The integration with Omega v1.5.0 is seamless, and the subagent fallback makes the tool accessible in any environment.

---

## Omega Feedback

**Platform:** Omega (Future AGI's orchestration framework)  
**What worked well:**
- `runAgent` works without API key (fixture-based runs verified)
- `defineWorkflow` + `AgentWorkflowRunner` with checkpoints is structurally complete
- `DurableRunController` + `FileDurableRunStore` persists across restarts
- Checkpoint saver writes atomically to `.omega/checkpoints/`
- `recoverStaleAfterMs` configured at 5 min / 300000 ms
- `runOmegaDurableTaskEpoch` available for journaled epochs
- All 3 Omega packages at v1.5.0 are compatible and well-documented

**Areas for improvement:**
- More granular control over worker restart behavior
- Additional logging options for stale worker detection
- Enhanced TypeScript type definitions for workflow steps

**Overall rating:** 5/5 — The framework is robust, well-structured, and the checkpoint/persistence design is excellent for autonomous multi-agent systems.

---

## Submission Portal Notes

- Both feedback forms must be submitted before the competition deadline (December 22, 2026)
- Forms are independent — Tirion feedback and Omega feedback are submitted separately
- Screenshots of the submitted confirmation pages should be included in the submission package
- The feedback is anonymous — no personal information is required beyond the project name
