// Nightshift Sentinel — Milestone 3.2.1: Agent Registry
// Shared infrastructure for agent lifecycle management.

import * as fs from "fs";
import * as path from "path";

const LIFECYCLE_STATES = ["registered", "ready", "running", "completed", "failed", "disabled"];

// Simple in-memory registry for testing
const registryState = {};

// ESM export for import { AgentRegistry } from "../orchestration/agent-registry.mjs"
// Provides both CommonJS require() and ESM import() compatibility
export class AgentRegistry {
  constructor() {
    this.state = registryState;
  }

  register(agent) {
    if (!agent.id) return { success: false, error: "Missing agent ID" };
    if (registryState[agent.id]) return { success: false, error: "Duplicate agent ID" };
    if (!agent.name || agent.name.trim().length === 0) return { success: false, error: "Missing agent name" };
    if (!agent.instructions || agent.instructions.trim().length === 0) return { success: false, error: "Missing instructions" };
    if (!agent.model || agent.model.trim().length === 0) return { success: false, error: "Missing model" };
    if (!agent.tools || !Array.isArray(agent.tools) || agent.tools.length === 0) return { success: false, error: "Missing tools" };
    registryState[agent.id] = {
      id: agent.id,
      name: agent.name,
      instructions: agent.instructions,
      model: agent.model,
      tools: agent.tools,
      state: "registered",
      runCount: 0,
      failureCount: 0,
    };
    return { success: true };
  }

  get(id) {
    return registryState[id];
  }

  list() {
    return Object.keys(registryState).map(function (id) { return registryState[id]; });
  }

  has(id) {
    return id in registryState;
  }

  updateState(id, newState) {
    if (!registryState[id]) return { success: false, error: "Agent not found" };
    registryState[id].state = newState;
    return { success: true };
  }

  incrementRunCount(id) {
    if (registryState[id]) registryState[id].runCount++;
  }

  /** Reset the registry state — clears all registered agents */
  reset() {
    for (var key in registryState) {
        delete registryState[key];
    }
  }

  incrementFailureCount(id) {
    if (registryState[id]) registryState[id].failureCount++;
  }

  getStatistics() {
    var total = Object.keys(registryState).length;
    var byState = { registered: 0, ready: 0, running: 0, completed: 0, failed: 0, disabled: 0 };
    for (var id in registryState) {
      if (registryState[id].state in byState) byState[registryState[id].state]++;
    }
    return { totalAgents: total, byState: byState, totalRuns: 0, totalFailures: 0 };
  }
}