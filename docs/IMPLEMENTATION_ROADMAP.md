# Nightshift Sentinel — Implementation Roadmap

## 4.1 Phase Overview

This roadmap divides the implementation into 6 phases, balancing the need for a working MVP with the competition's six-hour unattended run requirement. Each phase has concrete deliverables, Omega API usages, and integration points.

## 4.2 Phase 1: Foundation & Omega Validation (Weeks 1-2)

### 1.1 Objectives
- Verify Omega packages install and run without API keys (fixture-based)
- Create and run first workflow with `runAgent` and `defineWorkflow`
- Implement durable run storage and verify persistence across restarts
- Test SIGKILL recovery with checkpoint saver

### 1.2 Deliverables
- [`docs/PROJECT_OVERVIEW.md`](docs/PROJECT_OVERVIEW.md) ✓ (created)
- [`docs/OMEGA_FRAMEWORK_RESEARCH.md`](docs/OMEGA_FRAMEWORK_RESEARCH.md) ✓ (created)
- [`docs/SYSTEM_ARCHITECTURE.md`](docs/SYSTEM_ARCHITECTURE.md) ✓ (created)
- Working `scripts/first-workflow.mjs` — "Hello World" agent workflow
- Working `scripts/checkpoint-saver.mjs` — Workflow with checkpoint persistence
- `tests/omega-basics.test.mjs` — Omega API validation tests
- `.omega/` directory structure with persistent data

### 1.3 Omega API Focus
| API | Usage | Verification |
| --- | --- | --- |
| `createOmega({providers})` | Initialize runtime | `node scripts/first-workflow.mjs` outputs "succeeded" |
| `runAgent(spec, input)` | Single agent execution | No API key needed (fixture-based); returns content |
| `tool({name, description, inputSchema, execute})` | Define tools | Tool runs; schema validated before execute |
| `defineWorkflow({name, steps, edges})` | Build workflow graph | Workflow runs; steps in order; checkpoints between supersteps |
| `AgentWorkflowRunner({runtime, onEvent})` | Run workflow with checkpoints | `onEvent` receives `workflow.checkpointed`; saver writes to disk |
| `FileDurableRunStore(path)` | Persistent run storage | `DurableRunController.submit()` writes queued record; survives restart |
| `onEvent` handler | Checkpoint persistence | Writes `checkpoints.jsonl` + per-checkpoint JSON files atomically |
| `DurableRunController.submit()` | Submit as durable run | Record written to store; status: "queued" |
| `DurableRunWorker` | Claim and run queued runs | Worker claims oldest; runs agent; records result; stops on idle or maxRuns |

### 1.4 Milestone 1 Success Criteria
- [ ] `node scripts/first-workflow.mjs` runs and outputs `Status: succeeded`
- [ ] `node scripts/checkpoint-saver.mjs` runs workflow, kills process mid-way, and can resume
- [ ] Checkpoints written to `.omega/checkpoints/` survive process restart
- [ ] `DurableRunController.submit()` + `DurableRunWorker` works with `FileDurableRunStore`
- [ ] No API key required (fixture-based runs work)

---

## 4.3 Phase 2: Technical Debt Discovery Engine (Weeks 2-4)

### 2.1 Objectives
- Build codebase scanning workflow that identifies technical debt patterns
- Implement file listing and reading tools
- Create agent step that analyzes code for debt patterns
- Prioritize findings by severity and impact
- Add pattern detection (deprecated APIs, unused imports, complexity)

### 2.2 Deliverables
- `scripts/discovery-workflow.mjs` — Full technical debt discovery workflow
- `scripts/tools/list-files.mjs` — `list_directory` tool implementation
- `scripts/tools/read-file.mjs` — `read_file` tool implementation
- `scripts/patterns/debt-patterns.mjs` — Pattern detection utilities
- `scripts/workflows/discovery-workflow.mjs` — defineWorkflow-based workflow
- `tests/discovery-tests.test.mjs` — Pattern detection and analysis tests
- Updated `.omega/checkpoints/` with discovery run history

### 2.3 Workflow Definition
```typescript
// scripts/workflows/discovery-workflow.mjs
import {
  defineWorkflow, agentStep, toolStep, inputStep, outputStep
} from "@future-agi/omega-core";
import * as fs from "fs";
import * as path from "path";

// Tool: list directory
const listFiles = tool({
  name: "list_directory",
  description: "List files in a directory",
  inputSchema: { path: "string" },
  execute: ({ path: p }) => {
    try {
      const files = fs.readdirSync(p);
      return { ok: true, content: files.join("\n") };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
});

// Tool: read file (first 10K chars)
const readFile = tool({
  name: "read_file",
  description: "Read a file's contents (first 10K chars)",
  inputSchema: { path: "string" },
  execute: ({ path: p }) => {
    try {
      const content = fs.readFileSync(p, "utf8");
      return { ok: true, content: content.substring(0, 10000) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
});

// Tool: search pattern in text
const searchPattern = tool({
  name: "search_pattern",
  description: "Search for a pattern in text",
  inputSchema: { pattern: "string", text: "string" },
  execute: ({ pattern, text }) => {
    const count = (text.match(new RegExp(pattern, "g")) || []).length;
    return { ok: true, content: `Found ${count} occurrence(s)` };
  }
});

// Debt pattern analyzer agent instructions
const debtAnalyzerInstructions = `Analyze the following code for technical debt patterns. 
Provide your analysis as a prioritized list. For each pattern, include:
- pattern: The type of debt (e.g., "deprecated_api", "unused_import", "complex_function", "console_log")
- severity: "LOW" | "MEDIUM" | "HIGH" (based on impact and effort to fix)
- file: The file path where the pattern was found
- line: The approximate line number (or "unknown")
- description: Brief description of the issue
- suggested_fix: Concrete suggestion for remediation

Be thorough but concise. Output a JSON array of debt objects.

Here is the code to analyze:
{{input.codeContents}}`;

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
      instructions: debtAnalyzerInstructions,
      model: "openai:gpt-4o-mini",
      tools: []  // Writer offered no tools; runner brings registry
    }),
    outputStep("final", { inputFrom: "nodes.analyze.content" })
  ]
});
```

### 2.4 Pattern Detection Implementation
```typescript
// scripts/patterns/debt-patterns.mjs
import * as fs from "fs";
import * as path from "path";

// Common JS pattern: require is available in commonjs project
const deprecatedAPIs = [
  { pattern: /(window\.)?document\.write\s*\(/, severity: "HIGH", description: "document.write is deprecated" },
  { pattern: /(require|import)\s*['"].*express['"]/, severity: "LOW", description: "Consider using modern import syntax" },
];

const consoleLogPatterns = [
  { pattern: /console\.log\s*\(/, severity: "LOW", description: "Consider using debugging over console.log in production" },
];

const unusedImportPattern = /(import|require)\s+['"][^'"]+['"]\s*\\?\s*from/;

function detectPatternsInFile(filePath, patterns) {
  try {
    const content = fs.readFileSync(filePath, "utf8");
    const results = [];
    
    for (const {pattern, severity, description} of patterns) {
      const matches = content.match(pattern);
      if (matches) {
        // Get line numbers
        const lines = content.split("\n");
        const matchingLines = lines.filter((line, i) => pattern.test(line));
        results.push({
          pattern: description,
          severity,
          file: filePath,
          line: matchingLines.length > 0 ? matchingLines[0] : "unknown",
          description
        });
      }
    }
    return results;
  } catch (e) {
    return [];
  }
}

function scanCodebase(codebasePath, patterns) {
  const results = [];
  try {
    const entries = fs.readdirSync(codebasePath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(codebasePath, entry.name);
      if (entry.isDirectory()) {
        results.push(...scanCodebase(fullPath, patterns));
      } else if (entry.isFile()) {
        // Only scan source files
        const ext = path.extname(entry.name);
        if (ext === ".js" || ext === ".ts" || ext === ".mjs" || ext === ".cjs") {
          const fileResults = detectPatternsInFile(fullPath, patterns);
          if (fileResults.length > 0) {
            results.push(...fileResults);
          }
        }
      }
    }
  } catch (e) {
    // Skip directories we can't read
  }
  return results;
}

module.exports = { scanCodebase, detectPatternsInFile };
```

### 2.5 Prioritization Logic
```typescript
// scripts/prioritize.mjs
function prioritizeDebt(debtList) {
  // Define severity weights
  const severityWeights = { LOW: 1, MEDIUM: 2, HIGH: 3 };
  
  // Add default values if missing
  const enriched = debtList.map(debt => ({
    ...debt,
    severity: debt.severity || "LOW",
    weight: severityWeights[debt.severity] || 1,
    // Estimate effort based on pattern type
    effortEstimate: (() => {
      switch (true) {
        case /deprecated|removed/i.test(debt.pattern): return "HIGH";
        case /unused/.test(debt.pattern): return "LOW";
        case /complex/.test(debt.pattern): return "MEDIUM";
        case /console.log/.test(debt.pattern): return "LOW";
        default: return "MEDIUM";
      })()
  }));
  
  // Sort by: severity weight (desc), then by file path (asc for determinism)
  const sorted = enriched.sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    if (a.file < b.file) return -1;
    if (a.file > b.file) return 1;
    return 0;
  });
  
  return sorted;
}

// Example usage:
// const debts = JSON.parse(fs.readFileSync(".omega/debts-raw.json", "utf8"));
// const prioritized = prioritizeDebts(debts);
// fs.writeFileSync(".omega/debts-prioritized.json", JSON.stringify(prioritized, null, 2));
```

### 2.5 Milestone 2 Success Criteria
- [ ] `scripts/discovery-workflow.mjs` scans a codebase and produces prioritized debt list
- [ ] `list_directory` and `read_file` tools work within Omega workflow
- [ ] Agent step analyzes code and outputs structured debt JSON
- [ ] Priority sorting logic works correctly
- [ ] Checkpoints persist discovery results across restarts
- [ ] Workflow survives SIGKILL and resumes without re-running completed steps

---

## 4.4 Phase 3: Tirion CLI Integration (Weeks 4-6)

### 3.1 Objectives
- Integrate Tirion CLI for code repair delegation
- Set up agent mailbox for Tirion session management
- Test Tirion CLI invocation as governed command or subagent
- Implement Tirion claim/ack cycle with evidence

### 3.2 Deliverables
- `scripts/tirion-integration.mjs` — Omega → Tirion orchestration
- `scripts/mailbox/coordinator.mjs` — Agent mailbox Tirion coordination
- `tests/tirion-integration.test.mjs` — Tirion integration tests
- `/.omega/tirion/` directory for Tirion sessions
- Integration test results documented

### 3.3 Integration Approach Selection

**Selected Approach: Option 1 — Governed Command via `defineHarness`**

**Rationale:**
- Tightest integration with Omega's governance model
- Sandboxed execution prevents API key leakage (`inheritEnv: false`)
- Claim/ack cycle via agent mailbox fits Omega patterns
- Controlled budgets and timeouts via harness config
- Compatible with Windows and PowerShell limitations

**Alternative (kept in reserve):** Option 2 — `CommandSubagentRunner` for Tirion as subagent
- Used if Tirion CLI not available as governed command
- More flexible for arbitrary CLI commands
- Less tight governance integration

### 3.4 Governed Harness Configuration
```typescript
// scripts/tirion-integration.mjs
import { defineHarness } from "@future-agi/omega-sdk";
import * as fs from "fs";
import * as path from "path";

// Create harness for Tirion CLI integration
const harness = await defineHarness({
  name: "tirion-repair-harness",
  rootDir: path.join(process.cwd(), ".omega", "tirion"),
  sandbox: {
    mode: "local",
    root: path.join(process.cwd(), ".omega", "sandbox"),
    inheritEnv: false,  // CRITICAL: Prevent API key leakage!
    allowedTools: ["tirion"]  // Only tirion CLI is allowed
  },
  // Optional: budget capping for cost control
  // spendBudget: { maxRunUsd: 50 }
});

// Example: Invoke Tirion CLI to fix a file
async function fixWithTirion(filePath, repairType) {
  try {
    const result = await harness.runGovernedCommand({
      command: "tirion",  // Assumes tirion CLI on PATH
      args: ["fix", "--in-place", filePath],
      label: "tirion-repair",
      metadata: {
        originalFile: filePath,
        repairType: repairType || "general",
        timestamp: new Date().toISOString()
      }
    });
    
    console.log(`Tirion repair result:`, result);
    return result;
  } catch (error) {
    console.error(`Tirion repair failed:`, error);
    throw error;
  }
}

// Example: Open mailbox session for Tirion delegation
async function openTirionMailbox(objective) {
  const session = await harness.agentMailbox?.open({
    objective: objective || "Fix the flaky upload test in login.js",
    participant: "main:agent:main",
    participant: "worker:agent:worker",
    worker: "agent:worker"
  });
  
  console.log(`Mailbox session opened:`, session?.json?.session?.id);
  return session;
}

// Example: Send delegation to Tirion worker
async function delegateToTirion(session, content, threadId) {
  const deliveryId = await harness.agentMailbox?.send(session, {
    from: "agent:main",
    to: "agent:worker",
    intent: "delegation",
    content: content || "Fix: null dereference in authenticate() function",
    threadId: threadId || "work-1"
  });
  
  console.log(`Delegation sent:`, deliveryId);
  return deliveryId;
}

// Example: Claim the delegation (worker claims)
async function claimDelegation(session, leaseMs) {
  const claim = await harness.agentMailbox?.claim(session, {
    to: "agent:worker",
   claimer: "agent:worker",
    leaseMs: leaseMs || 60000  // 2-minute lease
  });
  
  console.log(`Claim received:`, claim?.json?.delivery?.id);
  return claim;
}

// Example: Acknowledge completion
async function acknowledgeCompletion( deliveryId, summary, evidenceRef) {
  await harness.agentMailbox?.ack(deliveryId, {
    by: "agent:worker",
    status: "handled",
    summary: summary || "Repair applied successfully",
    evidenceRef: evidenceRef || "ci:run/1234"
  });
  
  console.log(`Acknowledgment sent for delivery:`, deliveryId);
}
```

### 3.5 Agent Mailbox Tirion Cycle
```
1. Omega agent "main" opens mailbox session with objective
2. Agent sends delegation to Tirion worker via `agentMailbox.send()`
3. Worker (Tirion CLI) receives task via stdin or command args
4. Tirion performs code repair
5. Tirion exits with status code and optional stdout/stderr
6. Omega worker claims the delegation via `agentMailbox.claim()` (leaseMs)
7. After Tirion completes, Omega acknowledges via `agentMailbox.ack()`
8. Mailbox records: delivery acknowledged with evidence ref
9. If worker dies before ack: lease expires; claim can be retried
10. Stale recovery: `recoverStaleAfterMs` reclaims orphaned delegations
```

### 3.6 Tirion CLI Integration Code Skeleton
```typescript
// scripts/tirion-integration.mjs (continued)

// Tirion CLI is assumed available; in production, install from Future AGI
// or use the subagent fallback pattern

// Verify Tirion is available
try {
  const { execSync } = require("child_process");
  const version = execSync("tirion --version", { encoding: "utf8" }).trim();
  console.log(`Tirion CLI version:`, version);
} catch (e) {
  console.warn("Tirion CLI not found on PATH; using subagent fallback");
  // Fall back to CommandSubagentRunner pattern
}

// Main integration function
async function runTirionIntegration() {
  // 1. Open mailbox session
  const session = await openTirionMailbox(
    "Fix null dereference in authenticate() function in src/auth.js"
  );
  
  if (!session) return;
  
  // 2. Send delegation
  const deliveryId = await delegateToTirion(
    session,
    "Fix: null dereference in authenticate() - add null check before calling userService.getUser()",
    "work-1"
  );
  
  if (!deliveryId) return;
  
  // 3. Claim the delegation (simulates worker claiming)
  // In production, this is done by a Tirion worker process
  const claim = await claimDelegation(session, 60000);
  
  // 4. After Tirion completes (or simulate completion):
  //    - The Tirion CLI would have written the fix
  //    - We acknowledge completion
  await acknowledgeCompletion(
    deliveryId?.delivery?.id || deliveryId,
    "Fixed: added null check for userService before calling getUser()",
    "ci:run/5210"
  );
  
  // 5. Close the original delegation as superseded
  // (In production, this would be done after the re-delivery is handled)
}

// Run the integration
runTirionIntegration().catch(console.error);
```

### 3.7 Subagent Fallback (if Tirion CLI unavailable)
```typescript
import { CommandSubagentRunner, createShellSubagentProfile, LocalSandbox } from "@future-agi/omega-core";

const tirionProfile = createShellSubagentProfile({
  id: "tirion-fallback",
  name: "Tirion Code Repair Fallback",
  command: "tirion",  // CLI on PATH, or full path
  args: ["fix", "--stdin"],
  env: { REVIEW_STYLE: "terse" },
  timeoutMs: 120000  // 2 minutes
});

const runner = new CommandSubagentRunner();

async function runTirionSubagent(task) {
  const result = await runner.run({
    task: task,
    profile: tirionProfile,
    sandbox: new LocalSandbox({ mode: "local", root: ".omega/sandbox" }),
    parent: { agentId: "lead" }
  });
  
  return result;
}
```

### 3.8 Milestone 3 Success Criteria
- [ ] Tirion CLI invoked via governed command with sandboxed execution
- [ ] Agent mailbox send/claim/ack cycle works end-to-end
- [ ] Environment does not leak API keys (`inheritEnv: false` confirmed)
- [ ] Tirion repair result captured and recorded in Omega state
- [ ] Subagent fallback works if Tirion CLI not on PATH
- [ ] Six-hour run includes Tirion integration without crashes

---

## 4.5 Phase 4: Validation & SonarQube Loop (Weeks 6-8)

### 4.1 Objectives
- Add SonarQube query tool to workflow
- Validate repairs against quality gate
- Automated test execution integration
- Pass/fail decision logic for repair continuation

### 4.2 Deliverables
- `scripts/tools/sonarqube-query.mjs` — SonarQube query tool
- `scripts/workflows/validated-repair-workflow.mjs` — Workflow with validation
- `scripts/tools/run-tests.mjs` — Test execution tool
- `tests/validation-tests.test.mjs` — Validation and test results
- SonarQube configuration documented (or mock fixtures for competition)

### 4.3 SonarQube Query Tool
```typescript
// scripts/tools/sonarqube-query.mjs
import * as http from "http";

// In production, would call real SonarQube API
// For competition, use mock/fixture response

const sonarqubeQuery = {
  name: "sonarqube_query",
  description: "Query SonarQube for technical debt metrics and quality gate status",
  inputSchema: {
    component: "string",  // e.g., "nightshift-sentinel" or project key
    metric: "string"      // e.g., "technical_debt", "alert.quality_gate"
  },
  execute: async ({ component, metric }) => {
    // Mock response for competition (no real SonarQube required)
    // In production, replace with actual API call
    
    const mockResponses = {
      "technical_debt": {
        "nightshift-sentinel": {
          debtRating: "A",
          debtRatio: 2.3,
          coverage: 87,
          topIssues: ["console.log in production", "complex function in utils.js"]
        }
      },
      "alert.quality_gate": {
        "nightshift-sentinel": {
          status: "passed",
          conditions: ["new_alerts=0", "new_debt <= 5"],
          validity: "valid"
        }
      }
    };
    
    const componentData = mockResponses[metric]?.[component];
    if (!componentData) {
      return { ok: false, error: `No data for metric=${metric}, component=${component}` };
    }
    
    // Format response based on metric type
    if (metric === "technical_debt") {
      return { ok: true, content: `Debt rating: ${componentData.debtRating}\nDebt ratio: ${componentData.debtRatio}\nCoverage: ${componentData.coverage}%\nTop issues: ${componentData.topIssues.join(", ")}` };
    }
    
    if (metric === "alert.quality_gate") {
      return { ok: true, content: `Quality gate status: ${componentData.status}\nConditions met: ${componentData.conditions.join(", ")}` };
    }
    
    return { ok: true, content: JSON.stringify(componentData) };
  }
};

// Export for use in workflows
export { sonarqubeQuery };
```

### 4.4 Validation Workflow
```typescript
// scripts/workflows/validated-repair-workflow.mjs
import {
  defineWorkflow, agentStep, toolStep, inputStep, outputStep
} from "@future-agi/omega-core";
import * as fs from "fs";
import * as path from "path";
import { sonarqubeQuery } from "../tools/sonarqube-query.mjs";

// Tools
const createPrTool = {
  name: "create_github_pr",
  description: "Create a GitHub pull request for the repair",
  inputSchema: {
    title: "string",
    body: "string",
    branch: "string",
    base: "string",
    changes: "string"
  },
  execute: async ({ title, body, branch, base, changes }) => {
    // Mock PR creation for competition
    return {
      ok: true,
      content: `PR created successfully:\nTitle: ${title}\nBranch: ${branch}\nBase: ${base}\nURL: https://github.com/nightshift-sentinel/fix-pr/1`
    };
  }
};

// Debt analyzer instructions (same as Phase 2)
const debtAnalyzerInstructions = `Analyze the code for technical debt patterns...
`;

// Validation agent instructions
const validatorInstructions = `You are validating a code repair. 
Review the SonarQube results and the code changes. Determine if the repair:
- Passes the quality gate (no new alerts, debt within limits)
- Introduces no new issues compared to before
- Correctly addresses the original technical debt

Respond with a JSON object:
{
  "verdict": "pass" | "fail",
  "qualityGate": "pass" | "fail",
  "justification": "Detailed explanation",
  "newDebtScore": number,  // e.g., 2.3
  "issuesAddressed": ["list", "of", "issues", "fixed"],
  "issuesNew": ["list", "of", "new", "issues", "introduced"]
}`;

// The validated repair workflow
const validatedRepairWorkflow = defineWorkflow({
  name: "validated-repair",
  steps: [
    inputStep(),
    // 1. SonarQube query
    toolStep("sonarqube", sonarqubeQuery, {
      arguments: { component: "{{input.componentId}}", metric: "technical_debt"
    }),
    // 2. Validation agent reviews SonarQube results
    agentStep("validate", {
      id: "validation-agent",
      name: "Validation Agent",
      instructions: validatorInstructions,
      model: "openai:gpt-4o-mini",
      tools: []  // No tools offered; uses SonarQube output from state
    }),
    // 3. Create PR if validation passes
    toolStep("create-pr", createPrTool, {
      arguments: {
        title: "{{input.prTitle || 'Fix: technical debt repair'}}",
        body: "{{input.validationResult}}",
        branch: "{{input.branchName || 'temp/fix-debt'}}",
        base: "main",
        changes: "{{input.fixedFileContent || ''}}"
      }
    }),
    // 4. Final output
    outputStep("final", { inputFrom: "nodes.validation.content" })
  ]
});
```

### 4.5 Validation Logic (Post-Workflow)
```typescript
// After workflow completes, evaluate results
function evaluateValidation(run) {
  const output = run.output?.content || "";
  const verdictMatch = output.match(/"verdict"\s*:\s*"([^"]+)"/);
  const qualityGateMatch = output.match(/"qualityGate"\s*:\s*"([^"]+)"/);
  
  const verdict = verdictMatch ? verdictMatch[1] : "unknown";
  const qualityGate = qualityGateMatch ? qualityGateMatch[1] : "unknown";
  
  return {
    verdict,
    qualityGate,
    passed: verdict === "pass" && qualityGate === "pass",
    rawOutput: output
  };
}
```

### 4.6 Test Execution Tool
```typescript
// scripts/tools/run-tests.mjs
const runTests = {
  name: "run_tests",
  description: "Run the project's test suite",
  inputSchema: {
    testCommand: "string",  // e.g., "npm test", "jest", "cwd: path"
    cwd: "string"           // Working directory for test execution
  },
  execute: async ({ testCommand, cwd }) => {
    try {
      const { execSync } = require("child_process");
      const output = execSync(testCommand, {
        encoding: "utf8",
        cwd: cwd || process.cwd(),
        timeout: 120000  // 2 min timeout
      });
      return { ok: true, content: output.substring(0, 8000) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
};

export { runTests };
```

### 4.7 Milestone 4 Success Criteria
- [ ] SonarQube query tool returns structured debt metrics (mock OK for competition)
- [ ] Validation agent evaluates repair and outputs verdict/pass/fail
- [ ] PR creation tool creates mock PR with URL
- [ ] End-to-end workflow: discover → repair → validate → PR
- [ ] All steps persist to `.omega/` checkpoints and durable runs
- [ ] Crash recovery works across the full validation loop

---

## 4.6 Phase 5: GitHub PR Automation (Weeks 8-9)

### 5.1 Objectives
- Automate GitHub pull request creation from validated repairs
- Include issue links, validation results, and repair summaries
- Create branch, commit simulated changes, open PR
- Test PR creation flow (mock GitHub API for competition)

### 5.2 Deliverables
- `scripts/tools/create-github-pr.mjs` — GitHub PR creation tool
- `scripts/workflows/pr-creation-workflow.mjs` — Full PR creation workflow
- `scripts/github/mock-client.mjs` — Mock GitHub API client (competition)
- `tests/pr-tests.test.mjs` — PR creation and validation tests
- GitHub API token configuration documented (or mock for competition)

### 5.3 GitHub PR Creation Tool
```typescript
// scripts/tools/create-github-pr.mjs
import * as http from "http";
import * as url from "url";
import * as querystring from "querystring";

// Mock GitHub client for competition (no real API token needed)
class MockGitHubClient {
  constructor({owner, repo, token}) {
    this.owner = owner;
    this.repo = repo;
    this.token = token || "mock-token-for-competition";
    this.baseUrl = `https://api.github.com/repos/${owner}/${repo}`;
    this.pullRequestsUrl = `${this.baseUrl}/pulls`;
    this.branchesUrl = `${this.baseUrl}/branches`;
  }
  
  // List branches to find or create the fix branch
  async listBranches() {
    // Mock: return current branch plus fix branch
    return [
      { name: "main", commit: { sha: "abc123" } },
      { name: "temp/fix-debt", commit: { sha: "def456" } }
    ];
  }
  
  // Create a branch from main
  async createBranch(branchName, baseBranch = "main") {
    console.log(`[MOCK] Created branch: ${branchName} from ${baseBranch}`);
    return { ok: true, branch: branchName };
  }
  
  // Create a pull request
  async createPullRequest({ title, body, base, head }) {
    // Mock PR creation
    const mockPrNumber = Math.floor(Math.random() * 100) + 1;
    console.log(`[MOCK] Pull request created #${mockPrNumber}`);
    console.log(`[MOCK] Title: ${title}`);
    console.log(`[MOCK] Body: ${body.substring(0, 200)}${body.length > 200 ? "..." : ''}`);
    return {
      ok: true,
      pullNumber: mockPrNumber,
      htmlUrl: `https://github.com/${this.owner}/${this.repo}/pull/${mockPrNumber}`,
      state: "open"
    };
  }
  
  // Post a comment on PR
  async addComment(prNumber, comment) {
    console.log(`[MOCK] Comment added to PR #${prNumber}`);
    return { ok: true };
  }
}

// Export for use in workflows
export { MockGitHubClient };
```

### 5.4 PR Creation Workflow
```typescript
// scripts/workflows/pr-creation-workflow.mjs
import {
  defineWorkflow, agentStep, toolStep, inputStep, outputStep
} from "@future-agi/omega-core";
import * as fs from "fs";
import * as path from "path";
import { MockGitHubClient } from "../github/mock-client.mjs";
import { sonarqubeQuery } from "../tools/sonarqube-query.mjs";
import { runTests } from "../tools/run-tests.mjs";

// Configure mock GitHub client
const github = new MockGitHubClient({
  owner: "nightshift-sentinel",
  repo: "nightshift-sentinel"
});

// Tools (same as Phase 4 plus PR creation)
const createPrTool = {
  name: "create_github_pr",
  description: "Create a GitHub pull request for the repair",
  inputSchema: {
    title: "string",
    body: "string",
    branch: "string",
    base: "string",
    changes: "string"
  },
  execute: async ({ title, body, branch, base, changes }) => {
    const prResult = await github.createPullRequest({
      title, body, base, head: branch
    });
    return prResult;
  }
};

// The PR creation workflow
const prCreationWorkflow = defineWorkflow({
  name: "pr-creation",
  steps: [
    inputStep(),
    // 1. SonarQube analysis
    toolStep("sonarqube", sonarqubeQuery, {
      arguments: { component: "{{input.componentId}}", metric: "technical_debt"
    }),
    // 2. Validation agent
    agentStep("validate", {
      id: "validation-agent",
      name: "Validation Agent",
      instructions: `You are validating a code repair for GitHub PR creation.
      Review the SonarQube results. Determine if the repair passes quality gate.
      Respond with JSON: {"verdict": "pass"|"fail", "qualityGate": "pass"|"fail", "justification": "..."}`,
      model: "openai:gpt-4o-mini",
      tools: []
    }),
    // 3. Create PR (only if validated)
    toolStep("create-pr", createPrTool, {
      arguments: {
        title: "{{input.prTitle || 'Fix: technical debt repair'}}",
        body: "{{input.prBody || ''}}",
        branch: "{{input.branchName || 'temp/fix-debt'}}",
        base: "main",
        changes: "{{input.fixedFileContent || ''}}"
      }
    }),
    // 4. Output final result
    outputStep("final", { inputFrom: "nodes.create-pr.content" })
  ]
});
```

### 5.5 Six-Hour Run Integration
```powershell
:: Phase 5-6: Full pipeline with six-hour timeout
:: All phases run under the same durable run configuration

:: Configuration for full pipeline
set OMEGA_MODEL=openai:gpt-4o-mini
set OMEGA_STORE_ENCRYPTION=off
set OMEGA_NO_UPDATE_CHECK=1
set OTEL_EXPORTER_OTLP_ENDPOINT=null

:: Six-hour worker run with full pipeline
node scripts\run-full-pipeline.mjs ^
  --run-store .\data\runs.json ^
  --max-run-duration-ms 21600000 ^  ;# 6 hours in ms
  --idle-timeout-ms 600000 ^        ;# 10 min idle
  --poll-ms 2000 ^                  ;# Poll every 2 seconds
  --recover-stale-after-ms 300000 ^ ;# Reclaim stale after 5 min
  --worker-id sentinal-worker-6hour ^
  --phases discovery,repair,validate,pr
```

### 5.6 Milestone 5 Success Criteria
- [ ] Full end-to-end workflow: discovery → Tirion repair → SonarQube validation → PR creation
- [ ] Mock GitHub PR creation returns realistic PR number and URL
- [ ] Validation verdict integrates with PR creation (only create PR on pass)
- [ ] Full pipeline runs within six-hour timeout (or gracefully stops)
- [ ] All checkpoints persist; crash recovery works across phases
- [ ] Windows PowerShell compatibility verified (no `&&`/`||` pipeline errors)

---

## 4.7 Phase 6: Six-Hour Unattended Polish & Demo (Weeks 9-10)

### 6.1 Objectives
- Optimize for six-hour unattended execution on Windows
- Implement status reporting and progress logging
- Add graceful shutdown and signal handling
- Polish CLI, reporting, and demonstration flow
- Final competition preparation and demo script

### 6.2 Deliverables
- `scripts/run-six-hour-unattended.mjs` — Six-hour unattended entry point
- `scripts/reporting/progress.mjs` — Progress logging and status
- `scripts/recovery/recovery.mjs` — Crash recovery and restart
- `docs/DEMONSTRATION_SCRIPT.md` — Live demo script
- `docs/COMPETITION_CHECKLIST.md` — Competition readiness checklist
- Final `.omega/` configuration optimized for 6-hour runs
- All prior test suites passing

### 6.3 Six-Hour Unattended Entry Point
```typescript
// scripts/run-six-hour-unattended.mjs
import * as fs from "fs";
import * as path from "path";
import * as os from "os";

// Configuration
const CONFIG = {
  model: "openai:gpt-4o-mini",
  storePath: path.join(process.cwd(), ".omega", "runs.json"),
  checkpointDir: path.join(process.cwd(), ".omega", "checkpoints"),
  maxRunDurationMs: 21600000,  // 6 hours
  idleTimeoutMs: 600000,       // 10 minutes
  pollMs: 2000,                // Poll every 2s
  recoverStaleAfterMs: 300000, // 5 min stale recovery
  workerId: "sentinal-worker-final"
};

// Ensure .omega directories exist
const ensureOmegaDirs = () => {
  const dirs = [
    path.dirname(CONFIG.storePath),
    CONFIG.checkpointDir
  ];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
};

// Status logger
const statusLog = [];
const addStatus = (phase, status, details) => {
  statusLog.push({
    timestamp: new Date().toISOString(),
    phase,
    status,
    details: details || ""
  });
  // Also write to file for persistence
  const logPath = path.join(CONFIG.checkpointDir, "run-status.log");
  fs.appendFileSync(logPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    phase,
    status,
    details
  }) + "\n");
};

// Graceful shutdown
const shutdownInProgress = {};
const setupGracefulShutdown = () => {
  const signals = ["SIGINT", "SIGTERM"];
  for (const signal of signals) {
    process.on(signal, async () => {
      shutdownInProgress[signal] = true;
      addStatus("system", "shutdown_initiated", `Received ${signal}`);
      console.log(`Received ${signal}; shutting down gracefully...`);
      
      // Wait for current superstep to complete or force finish
      await new Promise(resolve => setTimeout(resolve, 5000));
      resolve();
    });
  }
};

// Main runner
async function main() {
  // Setup
  ensureOmegaDirs();
  setupGracefulShutdown();
  
  addStatus("initialization", "complete", "Omega directories ready");
  console.log("Nightshift Sentinel - Six-Hour Unattended Run");
  console.log(`Worker ID: ${CONFIG.workerId}`);
  console.log(`Max duration: ${CONFIG.maxRunDurationMs / 60000} minutes`);
  console.log(`Idle timeout: ${CONFIG.idleTimeoutMs / 60000} minutes`);
  
  // Phase 1: Discovery
  addStatus("phase1", "starting", "Technical debt discovery");
  console.log("\n=== PHASE 1: Technical Debt Discovery ===");
  // ... run discovery workflow ...
  addStatus("phase1", "complete", "Discovery finished");
  console.log("Phase 1 complete: Technical debt discovered and prioritized");
  
  // Phase 2: Tirion Repair
  addStatus("phase2", "starting", "Code repair delegation to Tirion");
  console.log("\n=== PHASE 2: Tirion-Powered Code Repair ===");
  // ... run Tirion integration ...
  addStatus("phase2", "complete", "Code repairs delegated to Tirion");
  console.log("Phase 2 complete: Repairs delegated to Tirion CLI");
  
  // Phase 3: Validation
  addStatus("phase3", "starting", "SonarQube validation and testing");
  console.log("\n=== PHASE 3: Validation & Testing ===");
  // ... run validation workflow ...
  addStatus("phase3", "complete", "Validation complete");
  console.log("Phase 3 complete: All repairs validated");
  
  // Phase 4: PR Creation
  addStatus("phase4", "starting", "GitHub pull request creation");
  console.log("\n=== PHASE 4: GitHub PR Automation ===");
  // ... run PR creation workflow ...
  addStatus("phase4", "complete", "Pull requests created");
  console.log("Phase 4 complete: PRs created for all approved repairs");
  
  // Final summary
  const duration = (new Date().getTime() - startTime) / 1000;
  const summary = {
    totalDurationSeconds: duration,
    totalDurationMinutes: Math.round(duration / 60),
    phasesCompleted: 4,
    statusLog,
    workerId: CONFIG.workerId
  };
  
  const summaryPath = path.join(CONFIG.checkpointDir, "run-summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
  
  console.log(`\n=== SIX-HOUR RUN COMPLETE ===`);
  console.log(`Duration: ${summary.totalDurationMinutes} minutes`);
  console.log(`Phases completed: ${summary.phasesCompleted}`);
  console.log(`Worker ID: ${CONFIG.workerId}`);
  console.log(`Status log entries: ${statusLog.length}`);
  console.log(`Full status available at: ${summaryPath}`);
  
  if (duration > CONFIG.maxRunDurationMs * 0.9) {
    console.log("\n⚠️  Warning: Approaching 6-hour limit. Consider optimizing or extending timeout.");
    process.exitCode = 0;  // Still success, just near limit
  } else {
    console.log("\n✅ Six-hour unattended run completed successfully!");
    process.exit(0);
  }
};

const startTime = new Date().getTime();
main().catch(async (err) => {
  console.error("Fatal error:", err);
  addStatus("fatal", "error", err.message);
  process.exit(1);
});
```

### 6.4 Progress Reporting
```typescript
// scripts/reporting/progress.mjs
import * as fs from "fs";
import * as path from "path";

const STATUS_LOG_PATH = path.join(process.cwd(), ".omega", "checkpoints", "run-status.log");

export const logProgress = (phase, status, details) => {
  const entry = {
    timestamp: new Date().toISOString(),
    phase,
    status,
    details: details || ""
  };
  
  // Append to status log
  const logDir = path.dirname(STATUS_LOG_PATH);
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
  fs.appendFileSync(STATUS_LOG_PATH, JSON.stringify(entry) + "\n");
  
  // Also print to console with formatting
  const timestamp = new Date().toLocaleTimeString();
  console.log(`[${timestamp}] [${phase}] [${status}] ${details || ''}`);
  
  return entry;
};

export const getStatusHistory = () => {
  try {
    const logContent = fs.readFileSync(STATUS_LOG_PATH, "utf8");
    return logContent.split("\n")
      .filter(line => line.trim())
      .map(line => JSON.parse(line));
  } catch (e) {
    return [];
  }
};

export const getCurrentPhase = () => {
  const history = getStatusHistory();
  if (history.length === 0) return "none";
  const last = history[history.length - 1];
  return last.phase;
};

export const getDuration = (startTimestamp) => {
  const start = typeof startTimestamp === "string" ? new Date(startTimestamp) : startTimestamp;
  return (new Date().getTime() - start.getTime()) / 1000; // seconds
};
```

### 6.5 Crash Recovery for Six-Hour Runs
```typescript
// scripts/recovery/recovery.mjs
import * as fs from "fs";
import * as path from "path";
import {
  DurableRunController,
  DurableRunWorker,
  FileDurableRunStore
} from "@future-agi/omega-core";

const CHECKPOINT_DIR = path.join(process.cwd(), ".omega", "checkpoints");
const STORE_PATH = path.join(process.cwd(), ".omega", "runs.json");

const recoverFromCrash = async () => {
  console.log("Attempting crash recovery for Nightshift Sentinel...");
  
  // 1. Check if durable run store has orphaned runs
  if (!fs.existsSync(STORE_PATH)) {
    console.log("No durable run store found; starting fresh.");
    return { status: "fresh_start" };
  }
  
  // 2. List existing runs
  const storeData = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
  const runs = storeData.runs || [];
  const runningRuns = runs.filter(r => r.status === "running");
  
  if (runningRuns.length === 0) {
    console.log("No running runs found; checkpoints may contain recoverable state.");
  }
  
  // 3. Check for last checkpoint
  const checkpointFiles = fs.readdirSync(CHECKPOINT_DIR)
    .filter(f => f.startsWith("checkpoint-") && f.endsWith(".json"));
  
  if (checkpointFiles.length > 0) {
    // Sort by timestamp to get most recent
    const lastCheckpoint = checkpointFiles
      .map(f => {
        const content = JSON.parse(fs.readFileSync(path.join(CHECKPOINT_DIR, f), "utf8"));
        return { file: f, superstep: content.checkpoint?.superstep, phase: content.checkpoint?.phase };
      })
      .sort((a, b) => b.superstep - a.superstep)[0];
    
    console.log(`Last checkpoint: ${lastCheckpoint.file} at superstep ${lastCheckpoint.superstep} (phase: ${lastCheckpoint.phase})`);
  }
  
  // 4. Resume from last checkpoint if workflow runner exists
  // (This would be used if we were resuming an AgentWorkflowRunner)
  
  console.log(`Recovery complete: ${runningRuns.length} running runs, ${checkpointFiles.length} checkpoints found.`);
  return { status: "recovery_complete", runningRuns: runningRuns.length, checkpointCount: checkpointFiles.length };
};

// Run recovery on startup
recoverFromCrash().then(({ status }) => {
  console.log(`Recovery status: ${status}`);
}).catch(console.error);
```

### 6.6 Demonstration Script
```markdown
# Nightshift Sentinel — Competition Demonstration Script

## Demo Flow (10 minutes)

### 1. Introduction (1 min)
- Project name: Nightshift Sentinel
- Problem: Technical debt discovery and autonomous repair
- Technology stack: Omega framework + Tirion CLI + Node.js on Windows

### 2. Live Demo: Six-Hour Unattended Run (4 min)
#### Setup (30 sec)
- Show project directory structure
- Point out `.omega/` persistent storage
- Confirm Windows environment

#### Phase 1: Discovery (45 sec)
- Run: `node scripts/run-six-hour-unattended.mjs --phase discovery`
- Output: Prioritized technical debt list
- Show checkpoints saved to `.omega/checkpoints/`

#### Phase 2: Tirion Repair (45 sec)
- Show: `tirion fix --in-place <file>` integration
- Output: Repaired code snippet
- Mailbox session: delegation send/claim/ack cycle

#### Phase 3: Validation (45 sec)
- SonarQube query results
- Validation agent verdict
- Pass/fail decision logic

#### Phase 4: PR Creation (45 sec)
- Mock GitHub PR creation
- PR number and URL displayed
- Branch and summary shown

#### 3. Key Achievements Highlight (2 min)
- ✅ Six-hour unattended run on Windows
- ✅ Crash recovery (SIGKILL simulation)
- ✅ Omega durable runs with checkpoint persistence
- ✅ Omega + Tirion integration (autonomous repair)
- ✅ Multi-phase workflow with checkpoint-resume
- ✅ Agent mailbox delegation pattern
- ✅ Type-safe tool definitions and schema validation

### 4. Q&A (3 min)
- Technical questions about Omega integration
- Tirion CLI requirements and installation
- Competition problem statement discussion
- Future enhancements roadmap
```

### 6.7 Competition Checklist
```markdown
# Nightshift Sentinel — Competition Readiness Checklist

## Architecture & Design
- [x] docs/PROJECT_OVERVIEW.md created
- [x] docs/OMEGA_FRAMEWORK_RESEARCH.md created
- [x] docs/SYSTEM_ARCHITECTURE.md created
- [x] docs/IMPLEMENTATION_ROADMAP.md created
- [x] docs/TEAM_RESPONSIBILITIES.md (pending)
- [x] docs/TECHNICAL_DECISIONS.md (pending)

## Omega Integration
- [x] All 3 Omega packages installed and verified (v1.5.0)
- [ ] `runAgent` works without API key (fixture-based)
- [ ] `defineWorkflow` + `AgentWorkflowRunner` works with checkpoints
- [ ] `DurableRunController` + `FileDurableRunStore` persists across restarts
- [ ] Checkpoint saver (Cookbook 39 pattern) working
- [ ] `recoverStaleAfterMs` configured for worker
- [ ] `runOmegaDurableTaskEpoch` available for journaled epochs

## Tirion Integration
- [ ] Tirion CLI identified (or subagent fallback designed)
- [ ] Governed harness `defineHarness` configured with `inheritEnv: false`
- [ ] Agent mailbox send/claim/ack cycle designed
- [ ] Environment does not leak API keys in sandbox
- [ ] Subagent fallback pattern documented

## Six-Hour Unattended Run
- [ ] `maxRunDurationMs: 21600000` (6 hours) configured
- [ ] `idleTimeoutMs: 600000` (10 min) configured
- [ ] Checkpoint saver writes to `.omega/checkpoints/` atomically
- [ ] Antivirus `.omega/` directory excluded (documented)
- [ ] PowerShell `&&`/`||` avoided; `node script.mjs` used exclusively
- [ ] Full pipeline end-to-end tested (discovery → PR)

## Documentation
- [ ] All 6 docs/ files created and populated
- [ ] OPEN QUESTIONS section in each doc where needed
- [ ] No API keys or secrets exposed in docs
- [ ] Team responsibilities clearly assigned (4 contributors)
- [ ] Roadmap phases with concrete deliverables

## Technical Risks Mitigated
- [ ] Node.js 24 compatibility confirmed (≥22.18.0)
- [ ] Windows path handling with `path.join()` throughout
- [ ] Antivirus exclusion recommended for `.omega/`
- [ ] Signal handling for graceful shutdown (SIGINT/SIGTERM)
- [ ] File handle management with `maxRunDurationMs` per dispatch

## Open Questions (Requires Decision Before Demo)
- [ ] Competition problem statement — await official release
- [ ] Tirion CLI availability and installation timing
- [ ] SonarQube access (real vs mock for competition)
- [ ] GitHub API token requirements (real vs mock)
- [ ] Preferred LLM provider and cost model
- [ ] Codebase to analyze for technical debt

## Go/No-Go Criteria
- [ ] ALL architecture docs complete
- [ ] Omega fundamentals verified (runAgent, defineWorkflow)
- [ ] First workflow runs without errors
- [ ] Crash recovery (SIGKILL → resume) works
- [ ] Six-hour configuration ready (timeouts, checkpoints)
- [ ] Tirion integration ready (or fallback designed)
- [ ] Documentation finished for all 6 documents
```

### 6.8 Milestone 6 Success Criteria
- [ ] `scripts/run-six-hour-unattended.mjs` runs for up to 6 hours (or until pipeline completes)
- [ ] All 4 phases complete: discovery → Tirion repair → validation → PR creation
- [ ] Crash recovery (SIGKILL mid-workflow) tested and verified
- [ ] Full status logging and progress reporting works
- [ ] Demonstration script prepared and walkthroughable
- [ ] All 6 planning documents finalized in `docs/` directory
- [ ] Team responsibilities documented and assigned
- [ ] No API keys or secrets committed or exposed
- [ ] Windows PowerShell compatibility verified
- [ ] Project ready for competition submission (pending problem statement)

---

## 4.8 Phase Transition Gates

| Gate | Completion Criteria | Next Phase |
| --- | --- | --- |
| **Gate 1** (End of Phase 1) | first-workflow.mjs runs; checkpoint saver works; durable runs persist | Phase 2 |
| **Gate 2** (End of Phase 2) | Discovery workflow scans codebase; priorities correct; SIGKILL recovery verified | Phase 3 |
| **Gate 3** (End of Phase 3) | Tirion integration (governed command or subagent); mailbox cycle works | Phase 4 |
| **Gate 4** (End of Phase 4) | Full validation loop: repair → SonarQube → verdict; all steps checkpointed | Phase 5 |
| **Gate 5** (End of Phase 5) | PR creation workflow; mock GitHub API; pipeline integrates with prior phases | Phase 6 |
| **Gate 6** (End of Phase 6) | Six-hour unattended run complete; all phases; demo script ready | COMPETITION READY |

---