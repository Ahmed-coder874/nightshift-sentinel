// Nightshift Sentinel — Milestone 3.2.1: Contract Validator
// Shared JSON contract validation for agent inputs, outputs, and workflow definitions.
// Uses project dependencies only; no new packages installed.

// ---------------------------------------------------------------------------
// Validation result type
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Agent input contract validator
// ---------------------------------------------------------------------------

/**
 * Validate an agent registration input.
 * Ensures required properties are present and have correct types.
 * @param {object} input - Agent input object
 * @returns {object} Validation result with valid, errors, and warnings
 */
export function validateAgentInput(input) {
  var errors = [];
  var warnings = [];

  // Check id
  if (input.id === undefined) {
    errors.push("Agent input missing required field: id");
  } else if (typeof input.id !== "string" || input.id.trim().length === 0) {
    errors.push("Agent input id must be a non-empty string");
  }

  // Check name
  if (input.name === undefined) {
    errors.push("Agent input missing required field: name");
  } else if (typeof input.name !== "string" || input.name.trim().length === 0) {
    errors.push("Agent input name must be a non-empty string");
  }

  // Check type
  if (input.type === undefined) {
    errors.push("Agent input missing required field: type");
  } else if (typeof input.type !== "string" || input.type.trim().length === 0) {
    errors.push("Agent input type must be a non-empty string");
  }

  // Check target
  if (input.target === undefined) {
    errors.push("Agent input missing required field: target");
  } else if (typeof input.target !== "string") {
    errors.push("Agent input target must be a string");
  }

  // Check action
  if (input.action === undefined) {
    errors.push("Agent input missing required field: action");
  } else {
    var validActions = ["execute", "analyze", "transform"];
    if (validActions.indexOf(input.action) === -1) {
      errors.push("Agent input action must be one of: " + validActions.join(", "));
    }
  }

  // Check steps (for workflow targets only)
  if (input.target === "workflow" && input.steps === undefined) {
    errors.push("Agent input missing required field: steps");
  } else if (input.steps !== undefined && !Array.isArray(input.steps)) {
    errors.push("Agent input steps must be an array");
  } else if (input.steps !== undefined && input.steps.length === 0) {
    errors.push("Agent input steps must have at least one step");
  }

  return {
    valid: errors.length === 0,
    errors: errors,
    warnings: warnings,
  };
}

// ---------------------------------------------------------------------------
// Workflow definition validator
// ---------------------------------------------------------------------------

/**
 * Validate a workflow definition.
 * @param {Array} steps - Array of workflow step objects
 * @returns {object} Validation result with valid, errors
 */
export function validateWorkflowDefinition(steps) {
  var errors = [];

  if (!Array.isArray(steps)) {
    errors.push("Workflow definition steps must be an array");
    return { valid: false, errors: errors };
  }

  if (steps.length === 0) {
    errors.push("Workflow definition must have at least one step");
    return { valid: false, errors: errors };
  }

  for (var i = 0; i < steps.length; i++) {
    var step = steps[i];
    if (step.stepType === undefined) {
      errors.push("Workflow step " + i + " missing required field: stepType");
    }
    if (step.tool === undefined) {
      errors.push("Workflow step " + i + " missing required field: tool");
    }
    if (step.arguments === undefined) {
      errors.push("Workflow step " + i + " missing required field: arguments");
    }
  }

  return {
    valid: errors.length === 0,
    errors: errors,
  };
}

// ---------------------------------------------------------------------------
// Output validator integration
// ---------------------------------------------------------------------------

/**
 * Validate output using the Output Validator.
 * @param {any} output - Output to validate
 * @returns {object} Validation result with valid, errors
 */
export function validateOutput(output) {
  if (output === undefined || output === null) {
    return {
      valid: true, // null/undefined output is allowed in some contexts
      errors: [],
    };
  }

  if (typeof output !== "string") {
    return {
      valid: false,
      errors: ["Output must be a string"],
    };
  }

  // Basic output validation - check for empty/whitespace-only output
  if (output.trim().length === 0) {
    return {
      valid: false,
      errors: ["Output is empty or whitespace-only"],
    };
  }

  return {
    valid: true,
    errors: [],
  };
}

/**
 * Validate an agent output result.
 * @param {object} output - Agent output object
 * @returns {object} Validation result with valid, errors
 */
export function validateAgentOutput(output) {
  var errors = [];

  if (output === undefined || output === null) {
    errors.push("Agent output is undefined or null");
  } else if (typeof output !== "object") {
    errors.push("Agent output must be an object");
  } else if (output.type === undefined) {
    errors.push("Agent output missing required field: type");
  } else if (output.success === undefined) {
    errors.push("Agent output missing required field: success");
  }

  return {
    valid: errors.length === 0,
    errors: errors,
  };
}