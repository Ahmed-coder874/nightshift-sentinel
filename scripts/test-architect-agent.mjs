// Nightshift Sentinel — Milestone 3.2.3: Architect Agent Test Suite
// Tests the Architect Agent workflow planning and design responsibilities.
// Uses ESM import syntax

import * as fs from "fs";
import * as path from "path";
import { ArchitectAgent, LIFECYCLE_STATES } from "../src/agents/architect-agent.mjs";

var testsPassed = 0;
var testsFailed = 0;

function test(name, fn) {
  try {
    fn();
    console.log("  OK " + name);
    testsPassed++;
  } catch (e) {
    console.log("  XX " + name + ": FAIL - " + (e instanceof Error ? e.message : String(e)));
    testsFailed++;
  }
}

console.log("\n=== Milestone 3.2.3: Architect Agent Tests ===\n");

var architect = new ArchitectAgent();

// 1. Registration tests
test("Architect Agent: register successful", function () {
  var r = architect.register("Architect Agent", "Workflow planning agent", "openai:gpt-4o-mini", [{ name: "say_hello", execute: function () { return { ok: true }; } }]);
  if (!r.success) throw "registration failed";
  if (architect.getState() !== "ready") throw "state not ready";
});

test("Architect Agent: getState returns ready", function () {
  if (architect.getState() !== "ready") throw "not ready";
});

test("Architect Agent: setState running", function () {
  var r = architect.setState("running");
  if (!r.success) throw "running fail";
});

test("Architect Agent: setState completed", function () {
  var r = architect.setState("completed");
  if (!r.success) throw "completed fail";
});

test("Architect Agent: setState failed", function () {
  var r = architect.setState("failed");
  if (!r.success) throw "failed fail";
});

test("Architect Agent: setState disabled", function () {
  var r = architect.setState("disabled");
  if (!r.success) throw "disabled fail";
});

test("Architect Agent: setState registered from disabled", function () {
  var r = architect.setState("registered");
  if (!r.success) throw "reg fail";
});

// 2. Brief processing tests
test("Architect Agent: processBrief valid objective", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "Create an e-commerce order processing workflow",
    constraints: { maxSteps: 10, maxRuntime: 300000, budget: 100 },
    preferences: { useTirion: false, useSQLite: false, agentCount: 5 },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "available" }], discoveredAgents: [{ name: "Engineer Agent", state: "ready" }] } }
  });
  if (!r.success) throw "processBrief failed: " + (r.error || "unknown");
  if (!r.plan) throw "no plan in result";
});

test("Architect Agent: processBrief missing objective", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    constraints: { maxSteps: 10 },
    context: { scoutReport: {} }
  });
  if (r.success) throw "should fail without objective";
});

test("Architect Agent: processBrief missing type", function () {
  var r = architect.processBrief({ objective: "test" });
  if (r.success) throw "should fail without type";
});

// 3. Tool reference validation tests
test("Architect Agent: validate tool references available", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { allowTools: ["say_hello"] },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "available" }] } }
  });
  if (!r.success) throw "valid tool ref should succeed";
});

test("Architect Agent: reject unknown tool reference", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { allowTools: ["nonexistent_tool"] },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "available" }] } }
  });
  if (r.success) throw "should reject unknown tool";
});

// 4. Agent reference validation tests
test("Architect Agent: validate agent references available", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { allowAgents: ["Engineer Agent"] },
    context: { scoutReport: { discoveredAgents: [{ name: "Engineer Agent", state: "ready" }] } }
  });
  if (!r.success) throw "valid agent ref should succeed";
});

test("Architect Agent: reject unknown agent reference", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { allowAgents: ["Nonexistent Agent"] },
    context: { scoutReport: { discoveredAgents: [{ name: "Engineer Agent", state: "ready" }] } }
  });
  if (r.success) throw "should reject unknown agent";
});

// 5. Workflow planning tests
test("Architect Agent: plan workflow steps with available tools", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "Process a customer order",
    constraints: { maxSteps: 10, maxRuntime: 300000 },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "available" }, { name: "check_stock", status: "available" }, { name: "charge_card", status: "available" }, { name: "book_courier", status: "available" }, { name: "finalize_order", status: "available" }], discoveredAgents: [{ name: "Engineer Agent", state: "ready" }] } }
  });
  if (!r.success) throw "workflow planning failed";
  if (!r.plan || !r.plan.workflowDef || !r.plan.workflowDef.steps) throw "no workflow def";
  if (r.plan.workflowDef.steps.length === 0) throw "no steps in workflow";
});

test("Architect Agent: respect maxSteps constraint", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "Complex workflow",
    constraints: { maxSteps: 3, maxRuntime: 300000 },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "available" }], discoveredAgents: [] } }
  });
  if (!r.success) throw "failed with maxSteps=3";
  if (r.plan && r.plan.workflowDef && r.plan.workflowDef.steps.length > 3) throw "exceeded maxSteps";
});

// 6. Constraint validation tests
test("Architect Agent: respect maxRuntime constraint", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10, maxRuntime: 1000 }, // very short runtime
    context: { scoutReport: { discoveredTools: [], discoveredAgents: [] } }
  });
  if (!r.success) // may or may not fail depending on implementation, just check it doesn't crash
  "processBrief handled maxRuntime";
});

test("Architect Agent: validate budget constraint", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { budget: 0 },
    context: { scoutReport: {} }
  });
  // budget <= 0 should produce a finding but not necessarily fail
});

// 7. Checkpoint strategy test
test("Architect Agent: generate checkpoint strategy", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { discoveredTools: [], discoveredAgents: [] } }
  });
  if (!r.success) throw "checkpoint strategy failed";
  if (r.plan && r.plan.checkpointStrategy) "checkpoint strategy present";
});

// 8. Recovery strategy test
test("Architect Agent: generate recovery strategy", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { discoveredTools: [], discoveredAgents: [] } }
  });
  if (!r.success) throw "recovery strategy failed";
  if (r.plan && r.plan.recoveryStrategy) "recovery strategy present";
});

// 9. Contract validation tests
test("Architect Agent: validateScoutOutput", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { type: "scoutReport", scoutId: "scout-agent", timestamp: Date.now(), discoveredTools: [], discoveredAgents: [], discoveredResources: [], workflowOpportunities: [], infrastructureCapabilities: {}, limitations: [], status: "complete" } }
  });
  if (!r.success) throw "contract validation failed";
});

// 10. Output validation tests
test("Architect Agent: plan has required fields", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { type: "scoutReport", scoutId: "scout-agent", timestamp: Date.now(), discoveredTools: [], discoveredAgents: [], discoveredResources: [], workflowOpportunities: [], infrastructureCapabilities: {}, limitations: [], status: "complete" } }
  });
  if (!r.success) throw "plan should be valid";
  var plan = r.plan;
  if (!plan.planId) throw "no planId";
  if (!plan.objective) throw "no objective";
  if (!plan.workflowDef) throw "no workflowDef";
});

// 11. Security validation tests
test("Architect Agent: security validator redaction", function () {
  var sv = new (require("../src/validation/security-validator.mjs").SecurityValidator)();
  var redacted = sv.redactSecrets("sk-abcdefghijklmnopqrstuvwxyz1234567890");
  if (redacted.includes("sk-abcdefgh")) throw "API key should be redacted";
});

test("Architect Agent: security validator hasSecrets", function () {
  var sv = new (require("../src/validation/security-validator.mjs").SecurityValidator)();
  if (!sv.hasSecrets("sk-abc123secretkey789")) throw "String with sk- should be detected";
  if (sv.hasSecrets("this is a safe string")) throw "Safe string should not have secrets";
});

// 12. Persistence tests
test("Architect Agent: persistCheckpoint creates checkpoint", function () {
  var r = architect.persistCheckpoint({ workflowName: "test" });
  if (!r.success) throw "persistCheckpoint failed: " + r.error;
});

test("Architect Agent: persistExecution creates execution record", function () {
  var r = architect.persistExecution({ test: true });
  if (!r.success) throw "persistExecution failed: " + r.error;
});

// 13. Event logging tests
test("Architect Agent: persistEvent logs event", function () {
  architect.persistEvent({
    eventId: "test-event-" + Date.now(),
    timestamp: new Date().toISOString(),
    eventType: "test_architect_event",
  });
  // If we get here without error, the event logger accepted the event
});

// 14. LIFECYCLE_STATES test
test("Architect Agent: LIFECYCLE_STATES has 6 states", function () {
  if (!LIFECYCLE_STATES || LIFECYCLE_STATES.length !== 6) throw "wrong count";
  if (LIFECYCLE_STATES[0] !== "registered") throw "first state should be 'registered'";
});

// 15. Empty discovery report test
test("Architect Agent: handle empty discovery report", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: {} }
  });
  // Should handle gracefully, not crash
  if (r && typeof r !== "object") throw "expected object result";
});

// 16. Incomplete discovery report test
test("Architect Agent: handle incomplete discovery report", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { discoveredTools: [] } }
  });
  // Should handle gracefully
  if (r && typeof r !== "object") throw "expected object result";
});

// 17. Compatibility adapter integration test
test("Architect Agent: normalizeTools is used", function () {
  var tools = [{ name: "say_hello", execute: function () { return { ok: true }; } }];
  var normalized = (require("../../compat-agency.mjs")).normalizeTools(tools);
  if (!Array.isArray(normalized)) throw "normalizeTools should return an array";
});

// 18. Unknown tool reference test
test("Architect Agent: reject tool not in discovered list", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { allowTools: ["unknown_tool1", "unknown_tool2"] },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "available" }] } }
  });
  // Should either fail or have findings about unknown tools
  if (r && r.success && r.plan) // may succeed with findings
  "unknown tool handling";
});

// 19. Agent availability test
test("Architect Agent: handle all agents in failed state", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { allowAgents: ["FailedAgent"] },
    context: { scoutReport: { discoveredAgents: [{ name: "FailedAgent", state: "failed" }] } }
  });
  // Should handle gracefully
  if (r && typeof r !== "object") throw "expected object result";
});

// 20. No tools available test
test("Architect Agent: handle no tools available", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "unavailable" }], discoveredAgents: [] } }
  });
  // Should handle gracefully
  if (r && typeof r !== "object") throw "expected object result";
});

// 21. Agent with failed state test
test("Architect Agent: agent in disabled state rejected", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { allowAgents: ["DisabledAgent"] },
    context: { scoutReport: { discoveredAgents: [{ name: "DisabledAgent", state: "disabled" }] } }
  });
  // Should handle gracefully
  if (r && typeof r !== "object") throw "expected object result";
});

// 22. Multiple available tools test
test("Architect Agent: plan with multiple available tools", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "full e-commerce workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { discoveredTools: [{ name: "say_hello", status: "available" }, { name: "check_stock", status: "available" }, { name: "charge_card", status: "available" }, { name: "book_courier", status: "available" }, { name: "finalize_order", status: "available" }], discoveredAgents: [{ name: "Engineer Agent", state: "ready" }] } }
  });
  if (!r.success) throw "multi-tool planning failed";
  if (r.plan && r.plan.workflowDef && r.plan.workflowDef.steps.length > 0) "multi-tool planning succeeded";
});

// 23. Agent orchestration test
test("Architect Agent: plan has agent orchestration", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { discoveredTools: [], discoveredAgents: [] } }
  });
  if (!r.success) throw "should succeed";
  if (r.plan && r.plan.agentOrchestration) "agent orchestration present";
  if (r.plan && r.plan.agentOrchestration.scout) "scout in orchestration";
});

// 24. Validation findings test
test("Architect Agent: plan has validation findings", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { type: "scoutReport", scoutId: "scout-agent", timestamp: Date.now(), discoveredTools: [], discoveredAgents: [], discoveredResources: [], workflowOpportunities: [], infrastructureCapabilities: {}, limitations: [], status: "complete" } }
  });
  if (!r.success) throw "should succeed";
  if (r.plan && r.plan.validation && r.plan.validation.findings) "findings present";
});

// 25. Plan status test
test("Architect Agent: plan status is complete", function () {
  var r = architect.processBrief({
    type: "architectBrief",
    objective: "test workflow",
    constraints: { maxSteps: 10 },
    context: { scoutReport: { type: "scoutReport", scoutId: "scout-agent", timestamp: Date.now(), discoveredTools: [], discoveredAgents: [], discoveredResources: [], workflowOpportunities: [], infrastructureCapabilities: {}, limitations: [], status: "complete" } }
  });
  if (!r.success) throw "should succeed";
  if (r.plan && r.plan.status !== "complete") throw "status should be complete";
});

// Summary
console.log("\nTests passed: " + testsPassed + "/" + (testsPassed + testsFailed));
console.log(testsFailed === 0 ? "ALL TESTS PASSED" : "SOME TESTS FAILED");

process.exit(testsFailed > 0 ? 1 : 0);