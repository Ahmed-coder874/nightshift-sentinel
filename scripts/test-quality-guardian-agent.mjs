// Nightshift Sentinel — Milestone 3.2.5: Quality Guardian Agent Test Suite
// Tests the Quality Guardian Agent validation and approval responsibilities.
// Uses ESM import syntax

import { QualityGuardianAgent, LIFECYCLE_STATES } from "../src/agents/quality-guardian-agent.mjs";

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

console.log("\n=== Milestone 3.2.5: Quality Guardian Agent Tests ===\n");

var guardian = new QualityGuardianAgent();

// 1. Registration tests
test("Quality Guardian Agent: register successful", function () {
  var r = guardian.register("Quality Guardian", "Quality validation agent", "openai:gpt-4o-mini", [{ name: "say_hello", execute: function () { return { ok: true }; } }]);
  if (!r.success) throw "registration failed";
  if (guardian.getState() !== "ready") throw "state not ready";
});

test("Quality Guardian Agent: getState returns ready", function () {
  if (guardian.getState() !== "ready") throw "not ready";
});

test("Quality Guardian Agent: setState running", function () {
  var r = guardian.setState("running");
  if (!r.success) throw "running fail";
});

test("Quality Guardian Agent: setState completed", function () {
  var r = guardian.setState("completed");
  if (!r.success) throw "completed fail";
});

test("Quality Guardian Agent: setState failed", function () {
  var r = guardian.setState("failed");
  if (!r.success) throw "failed fail";
});

test("Quality Guardian Agent: setState disabled", function () {
  var r = guardian.setState("disabled");
  if (!r.success) throw "disabled fail";
});

test("Quality Guardian Agent: setState registered from disabled", function () {
  var r = guardian.setState("registered");
  if (!r.success) throw "reg fail";
});

// 2. Task processing tests
test("Quality Guardian Agent: processTask valid engineerResult validate", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "engineerResult",
    target: "engineerResult",
    action: "validate",
    engineerResult: {
      type: "engineerResult",
      taskId: "task-001",
      success: true,
      output: "Workflow executed successfully",
      executionLog: [],
      runtimeMetrics: { stepCount: 5, maxRetries: 3 },
      completedSteps: [0, 1, 2, 3, 4],
      failedSteps: [],
      retryCount: 0,
      checkpointId: "checkpoint-123",
      errors: [],
    },
  });
  if (!r.success) throw "valid engineer result validation failed";
  if (r.verdict !== "approved") throw "verdict should be approved";
});

test("Quality Guardian Agent: processTask reject invalid engineerResult", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "engineerResult",
    target: "engineerResult",
    action: "validate",
    engineerResult: {
      type: "invalidType",
      taskId: "task-001",
    },
  });
  if (r.success) throw "should reject invalid engineer result";
});

test("Quality Guardian Agent: processTask valid workflow validate", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "workflow",
    target: "workflow",
    action: "validate",
  });
  if (!r.success) throw "workflow validate failed";
});

test("Quality Guardian Agent: processTask valid deliverable validate", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "deliverable",
    target: "deliverable",
    action: "validate",
  });
  if (!r.success) throw "deliverable validate failed";
});

// 3. Validation pipeline tests
test("Quality Guardian Agent: input contract validation", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "engineerResult",
    target: "engineerResult",
    action: "validate",
    engineerResult: {},
  });
  if (r.success) throw "should fail with missing engineerResult";
});

test("Quality Guardian Agent: execution evidence validation", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "engineerResult",
    target: "engineerResult",
    action: "validate",
    engineerResult: {
      type: "engineerResult",
      taskId: "task-001",
      success: true,
      output: "",
    },
  });
  if (r.success) throw "should fail with missing output";
});

// 3. Approval decision tests
test("Quality Guardian Agent: verdict approved", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "engineerResult",
    target: "engineerResult",
    action: "validate",
    engineerResult: {
      type: "engineerResult",
      taskId: "task-001",
      success: true,
      output: "Valid output",
      executionLog: [],
      runtimeMetrics: { stepCount: 5, maxRetries: 3 },
      completedSteps: [0, 1, 2, 3, 4],
      failedSteps: [],
      retryCount: 0,
      checkpointId: "checkpoint-123",
      errors: [],
    },
  });
  if (r.verdict !== "approved") throw "verdict should be approved";
});

test("Quality Guardian Agent: verdict rejected", function () {
  var r = guardian.processTask({
    type: "qualityGuardianTask",
    taskType: "engineerResult",
    target: "engineerResult",
    action: "validate",
    engineerResult: {
      type: "engineerResult",
      taskId: "task-001",
      success: false,
    },
  });
  if (r.verdict !== "rejected") throw "verdict should be rejected";
});

// 4. LIFECYCLE_STATES test
test("Quality Guardian Agent: LIFECYCLE_STATES has 6 states", function () {
  if (!LIFECYCLE_STATES || LIFECYCLE_STATES.length !== 6) throw "wrong count";
  if (LIFECYCLE_STATES[0] !== "registered") throw "first state should be 'registered'";
});

// 5. Persistence tests
test("Quality Guardian Agent: persistCheckpoint creates checkpoint", function () {
  var r = guardian.persistCheckpoint({ workflowName: "test" });
  if (!r.success) throw "persistCheckpoint failed: " + r.error;
});

test("Quality Guardian Agent: persistExecution creates execution record", function () {
  var r = guardian.persistExecution({ test: true, step: "say_hello", status: "completed" });
  if (!r.success) throw "persistExecution failed: " + r.error;
});

// 5. Event logging test
test("Quality Guardian Agent: persistEvent logs event", function () {
  guardian.persistEvent({
    eventId: "test-event-" + Date.now(),
    timestamp: new Date().toISOString(),
    eventType: "test_quality_guardian_event",
  });
  // If we get here without error, the event logger accepted the event
});

// 6. Compatibility test
test("Quality Guardian Agent: normalizeTools is used", function () {
  var tools = [{ name: "say_hello", execute: function () { return { ok: true }; } }];
  var normalized = (require("../../compat-agency.mjs")).normalizeTools(tools);
  if (!Array.isArray(normalized)) throw "normalizeTools should return an array";
});

// 5. Security test
test("Quality Guardian Agent: security validator redaction", function () {
  var sv = new (require("../src/validation/security-validator.mjs").SecurityValidator)();
  var redacted = sv.redactSecrets("sk-abcdefghijklmnopqrstuvwxyz1234567890");
  if (redacted.includes("sk-abcdefgh")) throw "API key should be redacted";
});

test("Quality Guardian Agent: security validator hasSecrets", function () {
  var sv = new (require("../src/validation/security-validator.mjs").SecurityValidator)();
  if (!sv.hasSecrets("sk-abc123secretkey789")) throw "String with sk- should be detected";
  if (sv.hasSecrets("this is a safe string")) throw "Safe string should not have secrets";
});

// Summary
console.log("\nTests passed: " + testsPassed + "/" + (testsPassed + testsFailed));
console.log(testsFailed === 0 ? "ALL TESTS PASSED" : "SOME TESTS FAILED");

process.exit(testsFailed > 0 ? 1 : 0);