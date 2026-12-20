import * as fs from "fs";
// ---------------------------------------------------------------------------
// Task Contracts
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Contract Validation
// ---------------------------------------------------------------------------

/**
 * Validate a task contract against the unified schema.
 * Returns { valid: boolean, errors: Array<string> }.
 */
function validateTaskContract(task) {
  var errors = [];

  // Check required top-level fields
  if (!task || typeof task !== "object") {
    return { valid: false, errors: ["Task contract is missing or not an object"] };
  }

  if (task.taskId === undefined || task.taskId === "") {
    errors.push("taskId is required and must be a non-empty string");
  }

  if (task.taskType === undefined) {
    errors.push("taskType is required");
  } else {
    var validTaskTypes = [
      "scoutRequest",
      "architectBrief",
      "engineerTask",
      "qualityCheck",
      "releaseRequest",
    ];
    if (validTaskTypes.indexOf(task.taskType) === -1) {
      errors.push(
        "taskType must be one of: " + validTaskTypes.join(", ")
      );
    }
  }

  // Validate taskType-specific required fields (inline, not via validateAgentInput)
  if (task.taskType === "scoutRequest") {
    if (!task.target) {
      errors.push("scoutRequest requires field: target");
    }
  } else if (task.taskType === "architectBrief") {
    if (!task.objective) {
      errors.push("architectBrief requires field: objective");
    }
  } else if (task.taskType === "engineerTask") {
    if (!task.target) {
      errors.push("engineerTask requires field: target");
    }
    if (!task.action) {
      errors.push("engineerTask requires field: action");
    }
  } else if (task.taskType === "qualityCheck") {
    if (!task.checkId) {
      errors.push("qualityCheck requires field: checkId");
    }
  } else if (task.taskType === "releaseRequest") {
    if (!task.repositoryOwner) {
      errors.push("releaseRequest requires field: repositoryOwner");
    }
    if (!task.repositoryName) {
      errors.push("releaseRequest requires field: repositoryName");
    }
    if (!task.baseBranch) {
      errors.push("releaseRequest requires field: baseBranch");
    }
    if (!task.featureBranch) {
      errors.push("releaseRequest requires field: featureBranch");
    }
  }

  return {
    valid: errors.length === 0,
    errors: errors,
  };
}

/**
 * Derive an idempotency key from a task/contract object.
 * Format: task-{taskId}-wf-{workflowId}
 */
function deriveIdempotencyKey({ taskId, workflowId }) {
  return `task-${taskId}-wf-${workflowId}`;
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

// Export all contract validation functions
export {
  validateTaskContract,
  validateTaskOutput,
  deriveIdempotencyKey,
};