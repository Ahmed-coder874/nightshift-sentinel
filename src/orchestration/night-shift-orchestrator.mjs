import * as fs from "fs";
import * as path from "path";

import { AgentRegistry } from "../orchestration/agent-registry.mjs";
import { CheckpointManager } from "../persistence/checkpoint-manager.mjs";
import { ExecutionStore } from "../persistence/execution-store.mjs";
import { EventLogger } from "../persistence/event-logger.mjs";
import { normalizeTools } from "../../compat-agency.mjs";
import { validateAgentInput, validateWorkflowDefinition } from "../validation/contract-validator.mjs";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");

// Ensure directories exist
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "execution"))) fs.mkdirSync(path.join(STATE_DIR, "execution"), { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "checkpoints"))) fs.mkdirSync(path.join(STATE_DIR, "checkpoints"), { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "logs"))) fs.mkdirSync(path.join(STATE_DIR, "logs"), { recursive: true });

// NightShiftOrchestrator lifecycle states
const LIFECYCLE_STATES = ["registered", "ready", "running", "completed", "failed", "disabled"];

// ESM export for import { NightShiftOrchestrator, LIFECYCLE_STATES } from "../orchestration/night-shift-orchestrator.mjs"
export { LIFECYCLE_STATES };

// ---------------------------------------------------------------------------
// NightShiftOrchestrator class
// ---------------------------------------------------------------------------

export class NightShiftOrchestrator {
  constructor() {
    this.registry = new AgentRegistry();
    this.checkpointManager = new CheckpointManager();
    this.executionStore = new ExecutionStore();
    this.eventLogger = new EventLogger({ enabled: false });
  }

  // ---------------------------------------------------------------------------
  // Agent Registration
  // ---------------------------------------------------------------------------

  registerAgent(name, instructions, model, tools) {
    var normalizedTools = normalizeTools(tools);
    var result = this.registry.register({
      id: name.toLowerCase().replace(/\s+/g, "-"),
      name: name,
      instructions: instructions,
      model: model,
      tools: normalizedTools,
    });

    if (result.success) {
      this.eventLogger?.log({
        eventId: "orchestrator-agent-registered-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "orchestrator_agent_registered",
        agentName: name,
        status: "registered",
      });
    }

    return result;
  }

  getState() {
    var agent = this.registry.get("nightshift-orchestrator");
    return agent ? agent.state : "registered";
  }

  setState(newState) {
    return this.registry.updateState("nightshift-orchestrator", newState);
  }

  // ---------------------------------------------------------------------------
  // Workflow Initialisation
  // ---------------------------------------------------------------------------

  initWorkflow(request) {
    // Validate the workflow request contract
    var inputValidation = validateAgentInput(request);
    if (!inputValidation.valid) {
      this.eventLogger?.log({
        eventId: "orchestrator-workflow-invalid-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "orchestrator_workflow_invalid",
        status: "rejected",
        errors: inputValidation.errors,
      });
      return {
        success: false,
        error: "Invalid workflow request: " + inputValidation.errors.join(", "),
        status: "rejected",
      };
    }

    // Store workflow ID and task ownership
    var workflowId = "wf-" + Date.now();
    var taskId = "task-" + Date.now();

    this.eventLogger?.log({
      eventId: "orchestrator-workflow-initiated-" + Date.now(),
      timestamp: new Date().toISOString(),
      eventType: "orchestrator_workflow_initiated",
      workflowId: workflowId,
      taskId: taskId,
      status: "initiated",
      request: JSON.stringify(request).substring(0, 200),
    });

    // Persist workflow start
    this.checkpointManager.create({
      workflowId: workflowId,
      runId: "run-" + Date.now(),
      state: { status: "initiated", taskId: taskId, currentAgent: "orchestrator" },
      completedStages: [],
      idempotencyKeys: {},
      retryCount: 0,
      maxRetries: 3,
    });

    return {
      success: true,
      workflowId: workflowId,
      taskId: taskId,
      status: "initiated",
    };
  }

  // ---------------------------------------------------------------------------
  // Agent Handoff
  // ---------------------------------------------------------------------------

  async handoffToAgent(agentName, task) {
    // Validate the agent exists in the registry
    var agent = this.registry.get(agentName);
    if (!agent) {
      this.eventLogger?.log({
        eventId: "orchestrator-handoff-failed-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "orchestrator_handoff_failed",
        agentName: agentName,
        status: "failed",
        error: "Agent not found in registry: " + agentName,
      });
      return {
        success: false,
        error: "Agent not found in registry: " + agentName,
        status: "failed",
      };
    }

    // Validate the task contract for the target agent
    var inputValidation = validateAgentInput(task);
    if (!inputValidation.valid) {
      this.eventLogger?.log({
        eventId: "orchestrator-handoff-contract-invalid-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "orchestrator_handoff_contract_invalid",
        agentName: agentName,
        status: "rejected",
        errors: inputValidation.errors,
      });
      return {
        success: false,
        error: "Invalid task contract for " + agentName + ": " + inputValidation.errors.join(", "),
        status: "rejected",
      };
    }

    // Record handoff start
    this.eventLogger?.log({
      eventId: "orchestrator-handoff-start-" + Date.now(),
      timestamp: new Date().toISOString(),
      eventType: "orchestrator_handoff_start",
      agentName: agentName,
      taskId: task.taskId || "unknown",
      status: "handoff_started",
    });

    // Update orchestrator state to running
    this.setState("running");

    return {
      success: true,
      agentName: agentName,
      status: "handoff_started",
    };
  }

  // ---------------------------------------------------------------------------
  // Status Tracking
  // ---------------------------------------------------------------------------

  getWorkflowStatus(workflowId) {
    // Check checkpoint manager for workflow status
    var checkpoints = this._listCheckpoints();
    var latestCheckpoint = null;

    for (var i = 0; i < checkpoints.length; i++) {
      if (checkpoints[i].workflowId === workflowId) {
        if (!latestCheckpoint || checkpoints[i].timestamp > latestCheckpoint.timestamp) {
          latestCheckpoint = checkpoints[i];
        }
      }
    }

    if (!latestCheckpoint) {
      return { success: false, error: "Workflow not found: " + workflowId, status: "unknown" };
    }

    return {
      success: true,
      workflowId: workflowId,
      status: latestCheckpoint.state.status || "unknown",
      currentAgent: latestCheckpoint.state.currentAgent || "orchestrator",
      completedStages: latestCheckpoint.completedStages || [],
      pendingStages: this._getPendingStages(latestCheckpoint),
      failedStages: latestCheckpoint.state && latestCheckpoint.state.failedStages
        ? latestCheckpoint.state.failedStages
        : [],
      retryCount: latestCheckpoint.state && latestCheckpoint.state.retryCount
        ? latestCheckpoint.state.retryCount
        : 0,
      checkpointId: latestCheckpoint.checkpointId || "unknown",
    };
  }

  _listCheckpoints() {
    // List checkpoint files from the checkpoint directory
    var checkpointDir = this.checkpointManager.getCheckpointDir();
    try {
      var files = fs.readdirSync(checkpointDir).filter(function (f) {
        return f.startsWith("checkpoint-") && f.endsWith(".json");
      });
      var checkpoints = [];

      for (var i = 0; i < files.length; i++) {
        try {
          var content = JSON.parse(
            fs.readFileSync(path.join(checkpointDir, files[i]), "utf8")
          );
          checkpoints.push(content);
        } catch (e) {
          // Skip invalid checkpoint files
        }
      }

      return checkpoints;
    } catch (e) {
      return [];
    }
  }

  _getPendingStages(latestCheckpoint) {
    // Derive pending stages from the workflow definition and completed stages
    // This is a simplified implementation; full implementation would depend on
    // the specific workflow being executed
    var completed = latestCheckpoint.completedStages || [];
    var allStages = ["task_received", "task_validated", "evidence_verified",
      "repository_verified", "existing_pr_checked", "pr_creation_started",
      "pr_created", "execution_completed"];
    var pending = [];

    for (var i = 0; i < allStages.length; i++) {
      if (!completed.includes(allStages[i])) {
        pending.push(allStages[i]);
      }
    }

    return pending;
  }

  // ---------------------------------------------------------------------------
  // Recovery
  // ---------------------------------------------------------------------------

  recoverWorkflow(workflowId) {
    var status = this.getWorkflowStatus(workflowId);
    if (!status.success) {
      return status;
    }

    this.eventLogger?.log({
      eventId: "orchestrator-recovery-" + Date.now(),
      timestamp: new Date().toISOString(),
      eventType: "orchestrator_recovery",
      workflowId: workflowId,
      status: "recovery_initiated",
    });

    // Load incomplete workflow and identify stages to resume
    var completedStages = status.completedStages;
    var pendingStages = status.pendingStages;

    this.eventLogger?.log({
      eventId: "orchestrator-recovery-stages-" + Date.now(),
      timestamp: new Date().toISOString(),
      eventType: "orchestrator_recovery_stages",
      workflowId: workflowId,
      completedStages: completedStages,
      pendingStages: pendingStages,
    });

    return {
      success: true,
      workflowId: workflowId,
      status: "recovery_initiated",
      completedStages: completedStages,
      pendingStages: pendingStages,
    };
  }
}

// ---------------------------------------------------------------------------
// Module configuration (continued)
// ---------------------------------------------------------------------------