import * as fs from "fs";
import * as path from "path";
import { createOmega } from "@future-agi/omega-core";

import { normalizeTools } from "../../compat-agency.mjs";
import { AgentRegistry } from "../orchestration/agent-registry.mjs";
// Workflow Manager import avoided due to Node.js v24 ESM incompatibility
// with "as const" syntax in workflow-manager.mjs (known limitation).
// Workflow planning uses minimal filesystem-based approach instead.
import { CheckpointManager } from "../persistence/checkpoint-manager.mjs";
import { ExecutionStore } from "../persistence/execution-store.mjs";
import { EventLogger } from "../persistence/event-logger.mjs";
import { validateAgentInput, validateAgentOutput, validateWorkflowDefinition } from "../validation/contract-validator.mjs";
import { OutputValidator } from "../validation/output-validator.mjs";
import { SecurityValidator } from "../validation/security-validator.mjs";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");

// Ensure directories exist
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });

// Architect agent lifecycle states
const LIFECYCLE_STATES = ["registered", "ready", "running", "completed", "failed", "disabled"];

// ---------------------------------------------------------------------------
// Architect Agent class
// ---------------------------------------------------------------------------

export class ArchitectAgent {
  constructor() {
    this.registry = new AgentRegistry();
    this.checkpointManager = new CheckpointManager();
    this.executionStore = new ExecutionStore();
    this.eventLogger = new EventLogger({ enabled: false });
    this.securityValidator = new SecurityValidator();
    this.outputValidator = new OutputValidator();
  }

  // ---------------------------------------------------------------------------
  // Register Architect Agent
  // ---------------------------------------------------------------------------

  register(name, instructions, model, tools) {
    // Use compatibility adapter to normalize tools
    var normalizedTools = normalizeTools(tools);

    var result = this.registry.register({
      id: "architect-agent",
      name: name || "Architect Agent",
      instructions:
        instructions || "Workflow planning and design agent for Nightshift Sentinel",
      model: model || "openai:gpt-4o-mini",
      tools: normalizedTools,
    });

    if (result.success) {
      // Transition to ready state
      var stateResult = this.registry.updateState("architect-agent", "ready");
      if (!stateResult.success) {
        console.warn(
          "Warning: Could not transition Architect agent to ready state: ",
          stateResult.error
        );
      }
    }

    return { success: result.success, error: result.error };
  }

  // ---------------------------------------------------------------------------
  // Process Architect Brief
  // ---------------------------------------------------------------------------

  processBrief(brief) {
    try {
      // Validate the brief contract
      var inputValidation = validateAgentInput(brief);
      if (!inputValidation.valid) {
        return {
          success: false,
          error: "Invalid request: " + inputValidation.errors.join(", "),
        };
      }

      var objective = brief.objective || "";
      var constraints = brief.constraints || {};
      var preferences = brief.preferences || {};
      var context = brief.context || {};

      // Record event
      this.eventLogger?.log({
        eventId: "architect-request-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "architect_request",
        target: "brief",
        status: "processing",
      });

      // Validate objective
      if (!objective || objective.trim().length === 0) {
        return {
          success: false,
          error: "Objective is required and cannot be empty",
        };
      }

      // Extract scout report from context
      var scoutReport = context.scoutReport || {};
      var discoveredTools = scoutReport.discoveredTools || [];
      var discoveredAgents = scoutReport.discoveredAgents || [];
      var discoveredResources = scoutReport.discoveredResources || [];
      var workflowOpportunities = scoutReport.workflowOpportunities || [];

      // Validate tool references
      var toolValidation = this.validateToolReferences(
        constraints.allowTools || [],
        discoveredTools
      );

      // Validate agent references
      var agentValidation = this.validateAgentReferences(
        constraints.allowAgents || [],
        discoveredAgents
      );

      // If there are invalid references, return error
      if (!toolValidation.valid) {
        return {
          success: false,
          error: "Tool reference validation failed: " + toolValidation.errors.join(", "),
        };
      }

      if (!agentValidation.valid) {
        return {
          success: false,
          error: "Agent reference validation failed: " + agentValidation.errors.join(", "),
        };
      }

      // Identify available tools (from discovered tools, not unavailable ones)
      var availableTools = discoveredTools
        .filter(function (t) {
          return t.status !== "unavailable";
        })
        .map(function (t) {
          return t.name || "";
        });

      // Identify available agents (from discovered agents)
      var availableAgents = discoveredAgents
        .filter(function (a) {
          return a.state !== "failed" && a.state !== "disabled";
        })
        .map(function (a) {
          return {
            id: a.id || "unknown",
            name: a.name || "unknown",
            model: a.model || "unknown",
            toolCount: a.toolCount || 0,
          };
        });

      // Plan workflow steps based on available tools and objective
      var workflowSteps = this.planWorkflowSteps(
        objective,
        availableTools,
        availableAgents,
        constraints
      );

      // Generate checkpoint strategy
      var checkpointStrategy = this.generateCheckpointStrategy(
        workflowSteps,
        constraints
      );

      // Generate recovery strategy
      var recoveryStrategy = this.generateRecoveryStrategy(
        workflowSteps,
        constraints
      );

      // Build the architect plan
      var architectPlan = {
        type: "architectPlan",
        planId: "plan-" + Date.now(),
        objective: objective,
        workflowDef: {
          name: objective.substring(0, 50) + (objective.length > 50 ? "..." : ""),
          steps: workflowSteps,
        },
        agentOrchestration: {
          scout: {
            id: "scout-agent",
            name: "Scout Agent",
            state: scoutReport.scoutId ? "ready" : "unregistered",
            toolCount: availableTools.length,
          },
          architect: {
            id: "architect-agent",
            name: "Architect Agent",
            state: "ready",
          },
          engineer: {
            id: "engineer-agent",
            name: "Engineer Agent",
            state: "unregistered",
          },
          releaseAgent: {
            id: "release-agent",
            name: "Release Agent",
            state: "unregistered",
          },
        },
        checkpointStrategy: checkpointStrategy,
        recoveryStrategy: recoveryStrategy,
        validation: {
          valid: toolValidation.valid && agentValidation.valid,
          findings: [
            ...toolValidation.errors,
            ...agentValidation.errors,
            ...this.validateWorkflowConstraints(constraints, workflowSteps),
          ],
        },
        status: "complete",
      };

      // Record success event
      this.eventLogger?.log({
        eventId: "architect-response-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "architect_response",
        target: "brief",
        status: "complete",
      });

      return {
        success: true,
        plan: architectPlan,
      };
    } catch (e) {
      // Record error event
      this.eventLogger?.log({
        eventId: "architect-error-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "architect_error",
        target: "brief",
        status: "error",
      });

      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Validate tool references against discovered tools
  // ---------------------------------------------------------------------------

  validateToolReferences(allowedTools, discoveredTools) {
    var errors = [];

    // Check for unknown tool references
    for (var i = 0; i < allowedTools.length; i++) {
      var found = false;
      for (var j = 0; j < discoveredTools.length; j++) {
        if (
          discoveredTools[j].name === allowedTools[i] &&
          discoveredTools[j].status !== "unavailable"
        ) {
          found = true;
          break;
        }
      }
      if (!found) {
        errors.push("Tool '" + allowedTools[i] + "' is not available or not discovered");
      }
    }

    // Check that all discovered available tools are accounted for
    var availableToolNames = discoveredTools
      .filter(function (t) {
        return t.status !== "unavailable";
      })
      .map(function (t) {
        return t.name || "";
      });

    for (var i = 0; i < availableToolNames.length; i++) {
      var allowed = false;
      for (var j = 0; j < allowedTools.length; j++) {
        if (allowedTools[j] === availableToolNames[i]) {
          allowed = true;
          break;
        }
      }
      if (!allowed && allowedTools.length > 0) {
        errors.push("Tool '" + availableToolNames[i] + "' is not in the allowed list");
      }
    }

    return { valid: errors.length === 0, errors: errors };
  }

  // ---------------------------------------------------------------------------
  // Validate agent references against discovered agents
  // ---------------------------------------------------------------------------

  validateAgentReferences(allowedAgents, discoveredAgents) {
    var errors = [];

    // Check for unknown agent references
    for (var i = 0; i < allowedAgents.length; i++) {
      var found = false;
      for (var j = 0; j < discoveredAgents.length; j++) {
        if (
          discoveredAgents[j].name === allowedAgents[i] ||
          discoveredAgents[j].id === allowedAgents[i]
        ) {
          found = true;
          break;
        }
      }
      if (!found) {
        errors.push("Agent '" + allowedAgents[i] + "' is not registered or not discovered");
      }
    }

    return { valid: errors.length === 0, errors: errors };
  }

  // ---------------------------------------------------------------------------
  // Plan workflow steps based on objective and available resources
  // ---------------------------------------------------------------------------

  planWorkflowSteps(objective, availableTools, availableAgents, constraints) {
    var maxSteps = constraints.maxSteps ?? 10;
    var steps = [];
    var stepIndex = 0;

    // Base steps based on available tools
    if (availableTools.includes("say_hello")) {
      steps.push({
        stepIndex: stepIndex++,
        stepName: "greet",
        description: "Initialize workflow with greeting",
        tool: "say_hello",
        type: "tool-task",
      });
    }

    if (availableTools.includes("check_stock")) {
      steps.push({
        stepIndex: stepIndex++,
        stepName: "check-inventory",
        description: "Check stock levels for required items",
        tool: "check_stock",
        type: "tool-task",
      });
    }

    if (availableTools.includes("charge_card")) {
      steps.push({
        stepIndex: stepIndex++,
        stepName: "process-payment",
        description: "Process payment using card",
        tool: "charge_card",
        type: "tool-task",
      });
    }

    if (availableTools.includes("book_courier")) {
      steps.push({
        stepIndex: stepIndex++,
        stepName: "ship-shipment",
        description: "Book courier for shipment",
        tool: "book_courier",
        type: "tool-task",
      });
    }

    if (availableTools.includes("finalize_order")) {
      steps.push({
        stepIndex: stepIndex++,
        stepName: "complete-order",
        description: "Finalize and confirm the order",
        tool: "finalize_order",
        type: "tool-task",
      });
    }

    // Agent-assisted steps
    if (availableAgents.length > 0) {
      steps.push({
        stepIndex: stepIndex++,
        stepName: "coordinate-agents",
        description: "Coordinate available agents for workflow execution",
        agent: availableAgents[0] ? availableAgents[0].name || "unknown" : "unknown",
        type: "agent-task",
      });
    }

    // Core workflow steps based on objective keywords
    var objectiveLower = objective.toLowerCase();

    if (objectiveLower.includes("checkout") || objectiveLower.includes("order")) {
      // Ensure we have order-related steps
      var hasOrderStep = steps.some(function (s) {
        return s.stepName === "complete-order";
      });
      if (!hasOrderStep && stepIndex < maxSteps) {
        steps.push({
          stepIndex: stepIndex++,
          stepName: "complete-order",
          description: "Complete the order process",
          type: "tool-task",
        });
      }
    }

    if (objectiveLower.includes("stock") || objectiveLower.includes("inventory")) {
      var hasStockStep = steps.some(function (s) {
        return s.stepName === "check-inventory";
      });
      if (!hasStockStep && stepIndex < maxSteps) {
        steps.push({
          stepIndex: stepIndex++,
          stepName: "check-inventory",
          description: "Check inventory levels",
          type: "tool-task",
        });
      }
    }

    if (objectiveLower.includes("payment") || objectiveLower.includes("pay")) {
      var hasPaymentStep = steps.some(function (s) {
        return s.stepName === "process-payment";
      });
      if (!hasPaymentStep && stepIndex < maxSteps) {
        steps.push({
          stepIndex: stepIndex++,
          stepName: "process-payment",
          description: "Process payment for the order",
          type: "tool-task",
        });
      }
    }

    // Sort by stepIndex and ensure we don't exceed maxSteps
    steps.sort(function (a, b) {
      return a.stepIndex - b.stepIndex;
    });

    // Trim to maxSteps if needed
    if (steps.length > maxSteps) {
      steps.splice(maxSteps);
    }

    // Fill in any missing step indices
    for (var i = 0; i < steps.length; i++) {
      if (steps[i].stepIndex !== i) {
        steps[i].stepIndex = i;
      }
    }

    return steps;
  }

  // ---------------------------------------------------------------------------
  // Generate checkpoint strategy
  // ---------------------------------------------------------------------------

  generateCheckpointStrategy(workflowSteps, constraints) {
    var maxRetries = constraints.maxRetries ?? 3;

    return {
      checkpointInterval: Math.max(1, Math.floor(workflowSteps.length / 2)),
      maxRetries: maxRetries,
      retryDelay: 5000, // 5 seconds
      persistTo: ".omega/checkpoints/",
      checkpointData: {
        workflowId: "architect-plan-" + Date.now(),
        stepsCompleted: [],
        idempotencyKeys: {},
        recoveryPoint: 0,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Generate recovery strategy
  // ---------------------------------------------------------------------------

  generateRecoveryStrategy(workflowSteps, constraints) {
    var maxRetries = constraints.maxRetries ?? 3;

    return {
      autoRecovery: true,
      recoverySteps: [],
      failedStepHandling: "retry-with-backoff",
      maxRetryAttempts: maxRetries,
      rollbackStrategy: "revert-to-last-checkpoint",
      conditionsForRecovery: [
        "tool-execution-failure",
        "agent-unavailable",
        "timeout-exceeded",
        "resource-unavailable",
      ],
    };
  }

  // ---------------------------------------------------------------------------
  // Validate workflow constraints
  // ---------------------------------------------------------------------------

  validateWorkflowConstraints(constraints, workflowSteps) {
    var findings = [];

    // Check maxSteps constraint
    if (workflowSteps.length > constraints.maxSteps ?? 10) {
      findings.push(
        "Workflow exceeds maxSteps constraint: " +
          workflowSteps.length +
          " > " +
          (constraints.maxSteps ?? 10)
      );
    }

    // Check maxRuntime constraint (in milliseconds)
    var maxRuntime = constraints.maxRuntime ?? 300000;
    if (maxRuntime > 0 && workflowSteps.length * 1000 > maxRuntime) {
      findings.push(
        "Workflow estimated runtime exceeds maxRuntime: " +
          workflowSteps.length +
          " steps x 1000ms > " +
          maxRuntime +
          "ms"
      );
    }

    // Check budget constraint if provided
    if (constraints.budget !== null && constraints.budget <= 0) {
      findings.push("Budget constraint must be positive or null");
    }

    return findings;
  }

  // ---------------------------------------------------------------------------
  // Lifecycle state transitions
  // ---------------------------------------------------------------------------

  setState(newState) {
    return this.registry.updateState("architect-agent", newState);
  }

  getState() {
    var agent = this.registry.get("architect-agent");
    return agent ? agent.state : "registered";
  }

  // ---------------------------------------------------------------------------
  // Persistence helpers
  // ---------------------------------------------------------------------------

  persistCheckpoint(state) {
    return this.checkpointManager.create({
      workflowId: "architect-planning",
      runId: "run-" + Date.now(),
      state: state || {},
      completedSteps: [],
      idempotencyKeys: {},
      retryCount: 0,
      maxRetries: 3,
    });
  }

  persistExecution(record) {
    return this.executionStore.create({
      workflowId: "architect-planning",
      runId: "run-" + Date.now(),
      agentId: "architect-agent",
      agentName: "Architect Agent",
      step: "planning",
      status: "completed",
    });
  }

  persistEvent(event) {
    this.eventLogger.log(event);
  }

  // ---------------------------------------------------------------------------
  // Get limitations
  // ---------------------------------------------------------------------------

  getLimitations() {
    return [
      "Omega v1.5.0 does not provide native workflow definition API — planning is application-level",
      "No Omega-native cross-process recovery API available",
      "Filesystem search limited to approved .omega/ directory only",
      "Tool discovery depends on Scout report accuracy and Omega runtime configuration",
      "Agent availability limited to agents registered in the local Agent Registry",
      "Workflow planning is application-level design, not Omega execution",
      "Cannot execute discovered tools — Architect operates in planning mode only",
      "No Omega-native resume/recovery API for cross-process workflow continuation",
      "Plan quality depends on Scout report completeness and accuracy",
      "Step ordering is heuristic-based, not Omega-guaranteed",
    ];
  }
}

// ---------------------------------------------------------------------------
// Module exports
// ---------------------------------------------------------------------------

export { LIFECYCLE_STATES };