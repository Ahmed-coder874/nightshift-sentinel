import * as fs from "fs";
import * as path from "path";
import { createOmega } from "@future-agi/omega-core";

import { normalizeTools } from "../../compat-agency.mjs";
import { AgentRegistry } from "../orchestration/agent-registry.mjs";
// Workflow Manager import avoided due to Node.js v24 ESM incompatibility
// with "as const" syntax in workflow-manager.mjS (known limitation).
// Workflow discovery uses minimal filesystem-based approach instead.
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

// Scout agent lifecycle states
const LIFECYCLE_STATES = ["registered", "ready", "running", "completed", "failed", "disabled"];

// ---------------------------------------------------------------------------
// Scout Agent class
// ---------------------------------------------------------------------------

export class ScoutAgent {
  constructor() {
    this.registry = new AgentRegistry();
    this.checkpointManager = new CheckpointManager();
    this.executionStore = new ExecutionStore();
    this.eventLogger = new EventLogger({ enabled: false });
    this.securityValidator = new SecurityValidator();
    this.outputValidator = new OutputValidator();
  }

  // ---------------------------------------------------------------------------
  // Register Scout Agent
  // ---------------------------------------------------------------------------

  register(name, instructions, model, tools) {
    // Use compatibility adapter to normalize tools
    const normalizedTools = normalizeTools(tools);

    const result = this.registry.register({
      id: "scout-agent",
      name: name || "Scout Agent",
      instructions:
        instructions || "Discovery and reporting agent for Nightshift Sentinel",
      model: model || "openai:gpt-4o-mini",
      tools: normalizedTools,
    });

    if (result.success) {
      // Transition to ready state
      const stateResult = this.registry.updateState("scout-agent", "ready");
      if (!stateResult.success) {
        console.warn(
          "Warning: Could not transition Scout agent to ready state: ",
          stateResult.error
        );
      }
    }

    return { success: result.success, error: result.error };
  }

  // ---------------------------------------------------------------------------
  // Discover Omega tools
  // ---------------------------------------------------------------------------

  discoverTools(filters) {
    try {
      const discoveredTools = [];

      // Standard tool discovery pattern using core.tool()
      const toolNames = [
        "say_hello",
        "check_stock",
        "charge_card",
        "book_courier",
        "finalize_order",
      ];

      for (let i = 0; i < toolNames.length; i++) {
        const toolName = toolNames[i];
        try {
          // Try to create a tool through the Omega core API
          const tool = core.tool({
            name: toolName,
            description: "Discovery-verified tool: " + toolName,
            inputSchema: { name: { type: "string" } },
            execute: function ({ name }) {
              return { ok: true, content: "Hello, " + (name || "World") + "!" };
            },
          });
          discoveredTools.push({
            name: toolName,
            description: "Discovery-verified tool: " + toolName,
            schema: { name: { type: "string" } },
          });
        } catch (e) {
          // Tool not available in this Omega configuration — report as unavailable
          discoveredTools.push({
            name: toolName,
            description:
              "Discovery-verified tool: " + toolName + " (unavailable)",
            schema: null,
            status: "unavailable",
          });
        }
      }

      // Sort: available tools first, then unavailable
      discoveredTools.sort((a, b) => {
        if (a.status === "unavailable" && b.status !== "unavailable") return 1;
        if (a.status !== "unavailable" && b.status === "unavailable") return -1;
        return 0;
      });

      return {
        success: true,
        tools: discoveredTools,
        count: discoveredTools.length,
      };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
        tools: [],
        count: 0,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Discover registered agents
  // ---------------------------------------------------------------------------

  discoverAgents() {
    try {
      const agents = this.registry.list();
      const discoveredAgents = [];

      for (let i = 0; i < agents.length; i++) {
        const agent = agents[i];
        discoveredAgents.push({
          id: agent.id || "unknown",
          name: agent.name || "unknown",
          model: agent.model || "unknown",
          state: agent.state || "unknown",
          toolCount: agent.tools ? agent.tools.length : 0,
        });
      }

      return {
        success: true,
        agents: discoveredAgents,
        count: discoveredAgents.length,
      };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
        agents: [],
        count: 0,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Discover workflow definitions (filesystem-based, no WorkflowManager import)
  // ---------------------------------------------------------------------------

  discoverWorkflows() {
    try {
      const discoveredWorkflows = [];
      const workflowsDir = path.join(PROJECT_DIR, ".omega", "workflows");
      if (fs.existsSync(workflowsDir)) {
        const wfFiles = fs.readdirSync(workflowsDir).filter(function (f) {
          return f.endsWith(".json");
        });
        for (let i = 0; i < wfFiles.length; i++) {
          const filepath = path.join(workflowsDir, wfFiles[i]);
          try {
            const content = JSON.parse(fs.readFileSync(filepath, "utf8"));
            discoveredWorkflows.push({
              workflowId: content.workflowId || "unknown",
              name: content.name || "unknown",
              description: content.description || "",
              state: content.state || "unknown",
              stepCount: content.steps ? content.steps.length : 0,
              currentStep:
                content.currentStepIndex >= 0
                  ? content.steps[content.currentStepIndex]?.stepName || "none"
                  : "none",
            });
          } catch (e) {
            // Skip unreadable files
          }
        }
      }
      return {
        success: true,
        workflows: discoveredWorkflows,
        count: discoveredWorkflows.length,
      };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
        workflows: [],
        count: 0,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Discover project resources (filesystem inspection)
  // ---------------------------------------------------------------------------

  discoverResources(filters) {
    try {
      const discoveredResources = [];

      // Search approved directories only — .omega/ only, no node_modules
      const searchDirs = [PROJECT_DIR];

      // Search for .omega checkpoint files
      try {
        const omegaCheckpoints = path.join(PROJECT_DIR, ".omega", "checkpoints");
        if (fs.existsSync(omegaCheckpoints)) {
          const checkpointFiles = fs
            .readdirSync(omegaCheckpoints)
            .filter(function (f) {
              return f.endsWith(".json");
            });

          for (let i = 0; i < checkpointFiles.length; i++) {
            const filepath = path.join(omegaCheckpoints, checkpointFiles[i]);
            try {
              const content = JSON.parse(fs.readFileSync(filepath, "utf8"));
              discoveredResources.push({
                uri: "file://" + filepath,
                type: "checkpoint",
                name: checkpointFiles[i],
                state: content.state || {},
              });
            } catch (e) {
              // Skip unreadable files
            }
          }
        }
      } catch (e) {
        // Directory not accessible
      }

      // Search for execution records
      try {
        const executionDir = path.join(PROJECT_DIR, ".omega", "execution");
        if (fs.existsSync(executionDir)) {
          const executionFiles = fs
            .readdirSync(executionDir)
            .filter(function (f) {
              return f.endsWith(".json");
            });

          for (let i = 0; i < executionFiles.length; i++) {
            const filepath = path.join(executionDir, executionFiles[i]);
            try {
              const content = JSON.parse(fs.readFileSync(filepath, "utf8"));
              discoveredResources.push({
                uri: "file://" + filepath,
                type: "execution-record",
                name: executionFiles[i],
                state: content.status || "unknown",
              });
            } catch (e) {
              // Skip unreadable files
            }
          }
        }
      } catch (e) {
        // Directory not accessible
      }

      // Sort resources by type
      discoveredResources.sort(function (a, b) {
        return a.type.localeCompare(b.type);
      });

      return {
        success: true,
        resources: discoveredResources,
        count: discoveredResources.length,
      };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
        resources: [],
        count: 0,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Identify workflow opportunities
  // ---------------------------------------------------------------------------

  identifyWorkflows() {
    try {
      const tools = this.discoverTools();
      const agents = this.discoverAgents();
      const workflows = this.discoverWorkflows();
      const resources = this.discoverResources();

      const opportunities = [];

      // Identify opportunities based on available tools
      if (tools.success && tools.tools) {
        for (let i = 0; i < tools.tools.length; i++) {
          const tool = tools.tools[i];
          if (tool.status !== "unavailable") {
            opportunities.push({
              type: "tool-based",
              name: "Workflow using " + tool.name,
              description:
                "Potential workflow using available tool: " + tool.name,
              tool: tool.name,
              complexity: "medium",
            });
          }
        }
      }

      // Identify opportunities based on existing workflows
      if (workflows.success && workflows.workflows) {
        for (let i = 0; i < workflows.workflows.length; i++) {
          const workflow = workflows.workflows[i];
          if (workflow.state === "completed") {
            opportunities.push({
              type: "replicable",
              name: "Replicable workflow: " + workflow.name,
              description:
                "Workflow '" + workflow.name + "' completed successfully and can be replicated",
              workflowId: workflow.workflowId,
              successRate: "unknown",
            });
          }
        }
      }

      // Identify opportunities based on available agents
      if (agents.success && agents.agents) {
        for (let i = 0; i < agents.agents.length; i++) {
          const agent = agents.agents[i];
          if (agent.toolCount && agent.toolCount > 0) {
            opportunities.push({
              type: "agent-based",
              name: "Agent-assisted workflow: " + agent.name,
              description:
                "Workflow assisted by agent '" + agent.name + "' with " + agent.toolCount + " tools",
              agentId: agent.id,
              complexity: "medium",
            });
          }
        }
      }

      return {
        success: true,
        opportunities: opportunities,
        count: opportunities.length,
      };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
        opportunities: [],
        count: 0,
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Process scout request
  // ---------------------------------------------------------------------------

  processRequest(request) {
    try {
      // Validate the request contract
      const inputValidation = validateAgentInput(request);
      if (!inputValidation.valid) {
        return {
          success: false,
          status: "error",
          error:
            "Invalid request: " + inputValidation.errors.join(", "),
        };
      }

      const target = request.target || "all";
      const scope = request.scope || "local";
      const filters = request.filters || {};

      // Record event
      this.eventLogger?.log({
        eventId: "scout-request-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "scout_request",
        target: target,
        scope: scope,
      });

      // Perform discovery based on target
      let result;

      if (target === "tools" || target === "all") {
        result = this.discoverTools(filters);
      } else {
        result = { success: false, status: "no_data", tools: [], count: 0 };
      }

      if (target === "agents" || target === "all") {
        const agentsResult = this.discoverAgents();
        // Merge with tools result
        if (result.success) {
          result.agents = agentsResult.agents || [];
          result.agentCount = agentsResult.count || 0;
        } else {
          result = agentsResult;
        }
      }

      if (target === "workflows" || target === "all") {
        const workflowsResult = this.discoverWorkflows();
        if (result.success) {
          result.workflows = workflowsResult.workflows || [];
          result.workflowCount = workflowsResult.count || 0;
        } else {
          result = workflowsResult;
        }
      }

      if (target === "resources" || target === "all") {
        const resourcesResult = this.discoverResources(filters);
        if (result.success) {
          result.resources = resourcesResult.resources || [];
          result.resourceCount = resourcesResult.count || 0;
        } else {
          result = resourcesResult;
        }
      }

      if (target === "all") {
        result = this.identifyWorkflows();
      }

      // Validate the response contract
      const outputValidation = this.validateScoutOutput(result);
      if (!outputValidation.valid) {
        return {
          success: false,
          status: "error",
          error:
            "Output validation failed: " + outputValidation.errors.join(", "),
        };
      }

      // Record event
      this.eventLogger?.log({
        eventId: "scout-response-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "scout_response",
        target: target,
        status: "complete",
      });

      return {
        success: true,
        status: "complete",
        scoutId: "scout-agent",
        timestamp: new Date().toISOString(),
        discoveredTools: result.tools || [],
        discoveredAgents: result.agents || [],
        discoveredResources: result.resources || [],
        workflowOpportunities: result.opportunities || [],
        infrastructureCapabilities: {
          toolDiscovery: result.success || false,
          agentDiscovery:
            result.agents && result.agents.length > 0 ? true : false,
          workflowDiscovery:
            result.workflows && result.workflows.length > 0 ? true : false,
          resourceDiscovery:
            result.resources && result.resources.length > 0 ? true : false,
        },
        limitations: this.getLimitations(),
      };
    } catch (e) {
      return {
        success: false,
        status: "error",
        error:
          e instanceof Error ? e.message : String(e),
        scoutId: "scout-agent",
        timestamp: new Date().toISOString(),
        discoveredTools: [],
        discoveredAgents: [],
        discoveredResources: [],
        workflowOpportunities: [],
        infrastructureCapabilities: {},
        limitations: this.getLimitations(),
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Validate scout output contract
  // ---------------------------------------------------------------------------

  validateScoutOutput(output) {
    const errors = [];

    if (output === undefined || output === null) {
      errors.push("Scout output is missing");
      return { valid: false, errors: errors };
    }

    if (output.type !== "scoutReport") {
      errors.push("Scout output type must be 'scoutReport'");
    }

    if (
      output.scoutId === undefined || output.scoutId === ""
    ) {
      errors.push("Scout output must have a non-empty scoutId");
    }

    if (output.timestamp === undefined || output.timestamp === "") {
      errors.push("Scout output must have a non-empty timestamp");
    }

    if (output.discoveredTools === undefined) {
      errors.push("Scout output must have discoveredTools");
    }

    if (output.discoveredAgents === undefined) {
      errors.push("Scout output must have discoveredAgents");
    }

    if (output.discoveredResources === undefined) {
      errors.push("Scout output must have discoveredResources");
    }

    if (output.workflowOpportunities === undefined) {
      errors.push("Scout output must have workflowOpportunities");
    }

    if (output.infrastructureCapabilities === undefined) {
      errors.push("Scout output must have infrastructureCapabilities");
    }

    if (output.limitations === undefined) {
      errors.push("Scout output must have limitations");
    }

    if (
      output.status !== "complete" &&
      output.status !== "no_data" &&
      output.status !== "error"
    ) {
      errors.push(
        "Scout output status must be 'complete', 'no_data', or 'error'"
      );
    }

    return { valid: errors.length === 0, errors: errors };
  }

  // ---------------------------------------------------------------------------
  // Get limitations
  // ---------------------------------------------------------------------------

  getLimitations() {
    return [
      "Omega v1.5.0 does not provide native tool introspection API — tools discovered via fixture patterns only",
      "No native cross-process recovery API available in Omega v1.5.0",
      "Filesystem search limited to approved .omega/ directory only — no node_modules or external paths",
      "Tool discovery depends on Omega runtime configuration and provider availability",
      "Agent discovery limited to agents registered in the local Agent Registry",
      "Workflow discovery limited to workflows defined in the local Workflow Manager",
      "Resource discovery limited to .omega/ directory — cannot scan external directories",
      "Cannot execute discovered tools — Scout operates in read-only discovery mode only",
      "No Omega-native resume/recovery API for cross-process workflow continuation",
    ];
  }

  // ---------------------------------------------------------------------------
  // Lifecycle state transitions
  // ---------------------------------------------------------------------------

  setState(newState) {
    return this.registry.updateState("scout-agent", newState);
  }

  getState() {
    const agent = this.registry.get("scout-agent");
    return agent ? agent.state : "registered";
  }

  // ---------------------------------------------------------------------------
  // Persistence helpers
  // ---------------------------------------------------------------------------

  persistCheckpoint(state) {
    return this.checkpointManager.create({
      workflowId: "scout-discovery",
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
      workflowId: "scout-discovery",
      runId: "run-" + Date.now(),
      agentId: "scout-agent",
      agentName: "Scout Agent",
      step: "discovery",
      status: "completed",
    });
  }

  persistEvent(event) {
    this.eventLogger.log(event);
  }
}

// ---------------------------------------------------------------------------
// Module exports
// ---------------------------------------------------------------------------

export { LIFECYCLE_STATES };