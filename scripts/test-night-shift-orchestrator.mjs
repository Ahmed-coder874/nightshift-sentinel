// Nightshift Sentinel — Milestone 3.3: NightShift Orchestrator Test Suite
// Tests the orchestration engine, agent handoff manager, and task contracts.

import {
  NightShiftOrchestrator,
  LIFECYCLE_STATES,
} from "../src/orchestration/night-shift-orchestrator.mjs";
import {
  AgentHandoffManager,
} from "../src/orchestration/agent-handoff-manager.mjs";
import {
  validateTaskContract,
  validateTaskOutput,
  deriveIdempotencyKey,
} from "../src/orchestration/task-contracts.mjs";
import {
  validateAgentInput,
} from "../src/validation/contract-validator.mjs";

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

console.log("\n=== Milestone 3.3: NightShift Orchestrator Tests ===\n");

// Create fresh orchestrator and handoff manager for test isolation
var orchestrator = new NightShiftOrchestrator();
var handoffManager = new AgentHandoffManager();

// Reset registry state to ensure clean test state
orchestrator.registry.reset();

// 1. Orchestrator initialization tests
test("Orchestrator: constructor creates instance", function () {
  if (!(orchestrator instanceof NightShiftOrchestrator)) throw "not NightShiftOrchestrator instance";
});

test("Orchestrator: LIFECYCLE_STATES defined", function () {
  if (!LIFECYCLE_STATES || LIFECYCLE_STATES.length !== 6) throw "wrong LIFECYCLE_STATES";
});

// 2. Agent registration tests
test("Orchestrator: registerAgent successful", function () {
  var r = orchestrator.registerAgent("Test Agent", "test instructions", "openai:gpt-4o-mini", [
    { name: "say_hello", execute: function () { return { ok: true }; } }
  ]);
  if (!r.success) throw "registerAgent failed";
});

test("Orchestrator: duplicate agent registration rejected", function () {
  // Register same agent twice should fail
  // First reset registry state to ensure clean test
  orchestrator.registry.reset();
  var r1 = orchestrator.registerAgent("Test Agent", "test instructions", "openai:gpt-4o-mini", [
    { name: "say_hello", execute: function () { return { ok: true }; } }
  ]);
  if (!r1.success) throw "first register should succeed";
  var r2 = orchestrator.registerAgent("Test Agent", "test instructions", "openai:gpt-4o-mini", [
    { name: "say_hello", execute: function () { return { ok: true }; } }
  ]);
  if (r2.success) throw "duplicate registration should fail";
});

// 3. Workflow initiation tests
test("Orchestrator: initWorkflow valid request", function () {
  var r = orchestrator.initWorkflow({
    type: "scoutRequest",
    id: "test-id",
    name: "Test Agent",
    model: "openai:gpt-4o-mini",
    tools: [{ name: "say_hello", execute: function () { return { ok: true }; } }],
    target: "tools",
    action: "execute",
    steps: [{ stepType: "read", tool: "say_hello", arguments: {} }],
    scope: "local",
  });
  if (!r.success) throw "initWorkflow failed";
  if (!r.workflowId) throw "workflowId missing";
  if (!r.taskId) throw "taskId missing";
});

test("Orchestrator: initWorkflow invalid request", function () {
  var r = orchestrator.initWorkflow({});
  if (r.success) throw "should fail with invalid request";
});

// 4. Agent handoff tests
test("HandoffManager: handoff valid sender->receiver", function () {
  // Register agents in handoff manager's registry
  handoffManager.registry.register({
    id: 'scout-agent',
    name: 'scout-agent',
    instructions: 'scout discovery',
    model: 'test',
    tools: [{ name: 'discover', execute: function () { return {}; } }]
  });
  handoffManager.registry.register({
    id: 'engineer-agent',
    name: 'engineer-agent',
    instructions: 'engineer execution',
    model: 'test',
    tools: [{ name: 'execute', execute: function () { return {}; } }]
  });
  
  var r = handoffManager.handoff("scout-agent", "engineer-agent", {
    type: "engineerTask",
    target: "workflow",
    action: "execute",
    taskId: "test-task-1",
    id: "task-1",
    name: "test-task",
    model: "test",
    tools: [{ name: "execute", execute: function () { return {}; } }],
    steps: [{ stepType: "read", tool: "execute", arguments: {} }]
  });
  if (!r.success) throw "handoff should succeed";
});

test("HandoffManager: handoff unknown sender rejected", function () {
  var r = handoffManager.handoff("nonexistent-agent", "engineer-agent", {
    type: "engineerTask",
    target: "workflow",
    action: "execute",
    taskId: "test-task-1",
  });
  if (r.success) throw "should fail with unknown sender";
});

test("HandoffManager: handoff unknown receiver rejected", function () {
  var r = handoffManager.handoff("scout-agent", "nonexistent-agent", {
    type: "engineerTask",
    target: "workflow",
    action: "execute",
    taskId: "test-task-1",
  });
  if (r.success) throw "should fail with unknown receiver";
});

test("HandoffManager: handoff invalid contract rejected", function () {
  var r = handoffManager.handoff("scout-agent", "engineer-agent", {
    type: "invalidType",
    target: "workflow",
  });
  if (r.success) throw "should fail with invalid contract";
});

// 5. Task contract validation tests
test("TaskContract: validateTaskContract valid", function () {
  var r = validateTaskContract({
    taskId: "test-1",
    taskType: "engineerTask",
    target: "workflow",
    action: "execute",
  });
  if (!r.valid) throw "should be valid";
});

test("TaskContract: validateTaskContract missing taskId", function () {
  var r = validateTaskContract({
    taskType: "engineerTask",
  });
  if (r.valid) throw "should fail with missing taskId";
});

test("TaskContract: validateTaskContract invalid taskType", function () {
  var r = validateTaskContract({
    taskId: "test-1",
    taskType: "invalidType",
  });
  if (r.valid) throw "should fail with invalid taskType";
});

test("TaskContract: validateTaskContract releaseRequest fields", function () {
  var r = validateTaskContract({
    taskId: "test-1",
    taskType: "releaseRequest",
    target: "workflow",
    action: "execute",
    repositoryOwner: "test-owner",
    repositoryName: "test-repo",
    baseBranch: "main",
    featureBranch: "feature/test",
  });
  if (!r.valid) throw "releaseRequest fields should be valid";
});

// 5. Idempotency key derivation tests
test("TaskContract: deriveIdempotencyKey", function () {
  var key = deriveIdempotencyKey({
    taskId: "task-123",
    workflowId: "wf-456",
  });
  if (key !== "task-task-123-wf-456") throw "wrong idempotency key";
});

// 6. Output validation tests
test("TaskContract: validateTaskOutput valid", function () {
  var r = validateTaskOutput({
    type: "engineerResult",
  });
  if (!r.valid) throw "should be valid";
});

test("TaskContract: validateTaskOutput missing type", function () {
  var r = validateTaskOutput({});
  if (r.valid) throw "should fail with missing type";
});

// Summary
console.log("\nTests passed: " + testsPassed + "/" + (testsPassed + testsFailed));
console.log(testsFailed === 0 ? "ALL TESTS PASSED" : "SOME TESTS FAILED");

process.exit(testsFailed > 0 ? 1 : 0);