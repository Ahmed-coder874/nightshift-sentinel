import * as fs from "fs";
import * as path from "path";

import { AgentRegistry } from "../orchestration/agent-registry.mjs";
import { validateAgentInput } from "../validation/contract-validator.mjs";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");

// ---------------------------------------------------------------------------
// AgentHandoffManager class
// ---------------------------------------------------------------------------

export class AgentHandoffManager {
  constructor() {
    this.registry = new AgentRegistry();
  }

  // ---------------------------------------------------------------------------
  // Validate Handoff
  // ---------------------------------------------------------------------------

  handoff(senderAgent, receiverAgent, task) {
    // Validate sender identity
    var sender = this.registry.get(senderAgent);
    if (!sender) {
      return {
        success: false,
        error: "Sender agent not found in registry: " + senderAgent,
        status: "rejected",
      };
    }

    // Validate receiver identity
    var receiver = this.registry.get(receiverAgent);
    if (!receiver) {
      return {
        success: false,
        error: "Receiver agent not found in registry: " + receiverAgent,
        status: "rejected",
      };
    }

    // Validate input contract
    var inputValidation = validateAgentInput(task);
    if (!inputValidation.valid) {
      return {
        success: false,
        error: "Invalid task contract: " + inputValidation.errors.join(", "),
        status: "rejected",
      };
    }

    // Validate output contract if present
    if (task.output && task.output.type) {
      // Basic output validation - check for required fields
      if (!task.output.type) {
        return {
          success: false,
          error: "Output contract missing required field: type",
          status: "rejected",
        };
      }
    }

    // Preserve workflow and task identifiers
    var handoffResult = {
      success: true,
      sender: senderAgent,
      receiver: receiverAgent,
      taskId: task.taskId || "unknown",
      workflowId: task.workflowId || "unknown",
      checkpointId: task.checkpointId || "unknown",
      idempotencyKey: task.idempotencyKey || "unknown",
      status: "handoff_accepted",
    };

    // Preserve checkpoint references
    if (task.checkpointId) {
      handoffResult.checkpointReference = task.checkpointId;
    }
    if (task.executionId) {
      handoffResult.executionReference = task.executionId;
    }

    // Reject duplicate handoffs (same sender->receiver->taskId combination)
    var handoffs = this._getHandoffHistory();
    for (var i = 0; i < handoffs.length; i++) {
      if (
        handoffs[i].sender === senderAgent &&
        handoffs[i].receiver === receiverAgent &&
        handoffs[i].taskId === task.taskId
      ) {
        return {
          success: false,
          error: "Duplicate handoff detected: " +
            senderAgent + " -> " + receiverAgent + " -> " + task.taskId,
          status: "rejected",
        };
      }
    }

    // Record handoff event
    this._recordHandoff(handoffResult);

    return handoffResult;
  }

  // ---------------------------------------------------------------------------
  // Handoff History
  // ---------------------------------------------------------------------------

  _getHandoffHistory() {
    var handoffsFile = path.join(PROJECT_DIR, ".omega", "handoff-history.json");
    try {
      var content = fs.readFileSync(handoffsFile, "utf8");
      var parsed = JSON.parse(content);
      // Return fresh copy to avoid mutation issues
      return Array.isArray(parsed) ? [...parsed] : [];
    } catch (e) {
      return [];
    }
  }

  _recordHandoff(handoffResult) {
    var handoffsFile = path.join(PROJECT_DIR, ".omega", "handoff-history.json");
    var handoffs = this._getHandoffHistory();

    // Add the new handoff
    handoffs.push(handoffResult);

    // Write back (atomic write via temp file)
    try {
      var tempFile = handoffsFile + ".tmp";
      fs.writeFileSync(tempFile, JSON.stringify(handoffs, null, 2));
      fs.renameSync(tempFile, handoffsFile);
    } catch (e) {
      // If atomic write fails, try direct write
      try {
        fs.writeFileSync(handoffsFile, JSON.stringify(handoffs, null, 2));
      } catch (e2) {
        // Ignore handoff history write errors; do not block the handoff
      }
    }
  }

  clearHandoffHistory() {
    var handoffsFile = path.join(PROJECT_DIR, ".omega", "handoff-history.json");
    try {
      fs.writeFileSync(handoffsFile, "[]");
    } catch (e) {
      // Ignore if unable to clear history
    }
  }
}

// ---------------------------------------------------------------------------
// Module configuration (continued)
// ---------------------------------------------------------------------------