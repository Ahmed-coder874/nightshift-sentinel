# Nightshift Sentinel — Competition Demonstration Script

## Demo Flow (10 minutes)

### 1. Introduction (1 min)
- **Project name:** Nightshift Sentinel
- **Problem:** Technical debt discovery and autonomous repair
- **Technology stack:** Omega framework + Tirion CLI + Node.js on Windows
- **Competition deadline:** December 22, 2026

### 2. Live Demo: Six-Hour Unattended Run (4 min)

#### Setup (30 sec)
- Show project directory structure
- Point out `.omega/` persistent storage directory
- Confirm Windows environment (Windows 11 Pro, Node.js v22)
- Brief overview of the 4-phase pipeline

#### Phase 1: Technical Debt Discovery (45 sec)
- **Command:** `node scripts/discovery-workflow.mjs`
- **Output:** Prioritized technical debt list saved to `.omega/checkpoints/`
- **Show:** Discovered patterns (deprecated APIs, console.log, unused imports, complexity hotspots)
- **Show:** Checkpoints saved to `.omega/checkpoints/` (run-status.log, discovered-debts.json)
- **Key point:** Omega workflow with checkpoint persistence across restarts

#### Phase 2: Tirion-Powered Code Repair (45 sec)
- **Integration:** Governed harness with `defineHarness`
- **Configuration:** `inheritEnv: false` (critical: prevents API key leakage)
- **Show:** `scripts/tirion-integration.mjs` — mailbox cycle demonstration
- **Demo:** Mailbox session opened → delegation sent → worker claimed → completion acknowledged
- **Show:** Subagent fallback pattern if Tirion CLI not on PATH
- **Key point:** Sandboxed execution, claim/ack cycle, environment isolation

#### Phase 3: SonarQube Validation + Test Execution (45 sec)
- **SonarQube query:** `sonarqube_query` tool with mock responses
- **Show:** Technical debt metrics (debt rating A, ratio 2.3, coverage 87%)
- **Show:** Quality gate status (passed, conditions: new_alerts=0, new_debt <= 5)
- **Validation agent:** Evaluates results and outputs verdict (pass/fail/needs_human_review)
- **Test execution:** Mock test suite run
- **Key point:** Structured verdict determines whether PR is created

#### Phase 4: GitHub PR Automation (45 sec)
- **Show:** Mock GitHub PR creation
- **Output:** PR #208 created at `https://github.com/nightshift-sentinel/nightshift-sentinel/pull/208`
- **PR body:** Includes validation summary (verdict, quality gate, justification)
- **Branch:** temp/fix-debt created from main
- **Key point:** PR only created when validation verdict = "pass"

### 3. Key Achievements Highlight (2 min)
- ✅ **Six-hour unattended run on Windows** — configured timeouts, checkpoints, crash recovery
- ✅ **Crash recovery (SIGKILL → resume)** — checkpoints persist workflow progress, restart skips completed stages
- ✅ **Omega durable runs with checkpoint persistence** — `.omega/` survives process restart
- ✅ **Omega + Tirion integration** — autonomous repair via governed harness + agent mailbox
- ✅ **Multi-phase workflow with checkpoint-resume** — 4 phases, each persistable and resumeable
- ✅ **Agent mailbox delegation pattern** — send/claim/ack cycle with lease-based claims
- ✅ **Type-safe tool definitions and schema validation** — Omega tool() mechanism with inputSchema
- ✅ **Mock SonarQube and GitHub API** — competition-ready without real credentials needed

### 4. Q&A (3 min)
- Technical questions about Omega integration and governed harness
- Tirion CLI requirements and installation (governed harness pattern; subagent fallback)
- SonarQube access (mock fixtures for competition — no Cloud credentials needed)
- GitHub API token requirements (mock client for competition — no GITHUB_TOKEN needed)
- Future enhancements roadmap (real SonarQube, real GitHub, Tirion CLI production install)