// Nightshift Sentinel — Milestone 3.2.2: Scout Agent Test Suite
// Uses ESM import syntax

import * as fs from "fs";
import * as path from "path";
import { ScoutAgent, LIFECYCLE_STATES } from "../src/agents/scout-agent.mjs";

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

console.log("\n=== Milestone 3.2.2: Scout Agent Tests ===\n");

var scout = new ScoutAgent();

// 1. Registration
test("Agent registers successfully", function () {
  var r = scout.register("SA", "inv", "mod", [{name: "t1", execute: function() { return {ok:true};}}]);
  if (!r.success) throw "reg fail";
  if (scout.getState() !== "ready") throw "state not ready";
});

// 2. Lifecycle
test("getState returns ready", function () {
  if (scout.getState() !== "ready") throw "not ready";
});

test("setState running", function () {
  var r = scout.setState("running");
  if (!r.success) throw "running fail";
});

test("setState completed", function () {
  var r = scout.setState("completed");
  if (!r.success) throw "completed fail";
});

test("setState failed", function () {
  var r = scout.setState("failed");
  if (!r.success) throw "failed fail";
});

test("setState disabled", function () {
  var r = scout.setState("disabled");
  if (!r.success) throw "disabled fail";
});

test("setState registered from disabled", function () {
  var r = scout.setState("registered");
  if (!r.success) throw "reg fail";
});

// 3. Discovery
test("discoverTools returns array", function () {
  var r = scout.discoverTools();
  if (!r.success || !Array.isArray(r.tools)) throw "no tools";
});

test("discoverAgents returns array", function () {
  var r = scout.discoverAgents();
  if (!r.success || !Array.isArray(r.agents)) throw "no agents";
});

test("discoverWorkflows returns array", function () {
  var r = scout.discoverWorkflows();
  if (!r.success || !Array.isArray(r.workflows)) throw "no wfs";
});

test("discoverResources returns array", function () {
  var r = scout.discoverResources();
  if (!r.success || !Array.isArray(r.resources)) throw "no resources";
});

test("identifyWorkflows returns array", function () {
  var r = scout.identifyWorkflows();
  if (!r.success || !Array.isArray(r.opportunities)) throw "no opps";
});

// 4. Process request
test("processRequest tools", function () {
  var r = scout.processRequest({type: "scoutRequest", target: "tools", scope: "local"});
  if (!r.success) throw "process fail";
});

test("processRequest all", function () {
  var r = scout.processRequest({type: "scoutRequest", target: "all", scope: "local"});
  if (!r.success) throw "process all fail";
  if (!r.discoveredTools) throw "no tools in result";
});

// 5. Validation
test("validateScoutOutput", function () {
  var r = scout.processRequest({type: "scoutRequest", target: "tools", scope: "local"});
  var v = scout.validateScoutOutput(r);
  if (!v.valid) throw "validation fail";
});

// 6. LIFECYCLE_STATES
test("LIFECYCLE_STATES has 6 states", function () {
  if (LIFECYCLE_STATES.length !== 6) throw "wrong count";
});

console.log("\nTests passed: " + testsPassed + "/" + (testsPassed + testsFailed));
console.log(testsFailed === 0 ? "ALL TESTS PASSED" : "SOME TESTS FAILED");