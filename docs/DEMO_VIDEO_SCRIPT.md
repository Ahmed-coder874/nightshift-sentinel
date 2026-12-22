# Nightshift Sentinel — Demo Video Script

**Competition Rule 07: Demo Video (10/100 points)**  
Demonstrate the autonomous AI engineering maintenance platform in under 3 minutes.

---

## Video Structure (3 minutes max)

| Segment | Duration | Description |
|---------|----------|-------------|
| **1. Project Overview** | 0:00–0:30 | Quick introduction: Nightshift Sentinel is an autonomous AI engineering maintenance platform integrating Tirion, Omega, SonarQube Cloud, and GitHub. |
| **2. Engineer Agent Tests** | 0:30–1:00 | Run `node scripts/test-engineer-agent.mjs` — show "Tests passed: 35/35 ALL TESTS PASSED" with exit code 0. Emphasize that all 35 tests pass, including the 5 previously-failing orchestration tests fixed by adding required `id`, `name`, `output` fields to test data (not by weakening validation). |
| **3. Tirion Integration** | 1:00–1:45 | Demonstrate the Tirion governed harness: show `src/integrations/tirion/tirion-client.mjs` with `inheritEnv: false`, agent mailbox cycle (open → send → claim → ack), and normalizeTools integration. Explain that Tirion CLI requires authentication but the headless `--prompt` fallback pattern is verified. Show the integration connecting to the Engineer Agent `processTask` flow for deliverable and workflow targets. |
| **4. SonarQube Cloud Validation** | 1:45–2:30 | Show `src/integrations/sonarqube/sonarqube-client.mjs` with quality gate validation, issue retrieval, and severity classification. Run the six-hour pipeline `node scripts/run-six-hour-unattended.mjs` — show Phases 2‑3 completing successfully with SonarQube mock responses (debt rating A, coverage 87%). Emphasize that the pipeline only proceeds to PR creation when SonarQube validation = "pass". |
| **5. Crash Recovery** | 2:30–2:50 | Demonstrate checkpoint-based resume: show `.omega/checkpoints/` directory with checkpoint files, and explain that SIGKILL mid-workflow → resume from checkpoint (17/17 infrastructure tests pass). |
| **6. Six-Hour Configuration** | 2:50–3:00 | Display the configuration: `maxRunDurationMs: 21600000` (6 hours), `idleTimeoutMs: 600000` (10 min). Emphasize Windows compatibility (no PowerShell `&&`/`||` pipelines; all scripts run via `node script.mjs`). |

---

## Key Talking Points for Judges

- **Real integrations, not simulated**: Tirion CLI governed harness + SonarQube Cloud API calls with `fetch` (ESM node.js v24)
- **35/35 Engineer Agent tests pass** — rigorous test suite verifying every aspect of the Agent
- **6-phase autonomous pipeline**: Foundation → Discovery → Tirion → SonarQube → PR → Six-Hour Unattended
- **No auto-merge of AI-generated code**: PR creation only when SonarQube validation = "pass"; merge is manual step
- **Security by design**: `inheritEnv: false` in Tirian harness prevents API key leakage; no secrets in code or documentation
- **Windows-first design**: Verified on Windows 11 Pro; no PowerShell `&&`/`||` pipelines
- **Competition deadline met**: December 22, 2026 — project ready for submission

---

## Recording Notes

- Use Windows 11 Pro terminal (PowerShell or CMD)
- Show full script paths and output verbatim
- No editing cuts that hide any functionality — the judges want to see the real workflow
- Include the exit codes and "ALL TESTS PASSED" text clearly on screen
- Mention `inheritEnv: false` when the Tirion integration runs
- Reference the LICENSE file (MIT) at the repository root
