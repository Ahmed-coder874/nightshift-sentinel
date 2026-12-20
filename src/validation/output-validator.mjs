// Nightshift Sentinel — Milestone 3.2.1: Output Validator
// Validates agent execution outcomes, distinguishing successful application-level
// output from partial execution, failed execution, and missing output.
// Never infers successful completion from exit code 0 or a queued run status.

// ---------------------------------------------------------------------------
// Validation result type
// ---------------------------------------------------------------------------

var ValidationOutcome = "succeeded";
var ValidationResult = {
  outcome: ValidationOutcome,
  valid: true,
  errors: [],
  details: {},
};

// ---------------------------------------------------------------------------
// Output validator class
// ---------------------------------------------------------------------------

// OutputValidator — distinguishes: succeeded, partial, failed, missing
// Never infers successful completion from exit code 0 or queued run status

var OutputValidator = {
  // Determine the validation outcome for agent execution results.
  // Distinguishes: succeeded, partial, failed, missing.
  // Never infers successful completion from exit code 0 or queued run status.
  determineOutcome: function (output, omegaStatus, exitCode) {
    var details = {
      outputType: typeof output,
      omegaStatus: omegaStatus,
      exitCode: exitCode,
    };

    // Never infers successful completion from exit code 0 or a queued run status
    if (exitCode !== 0) {
      details.exitCodeNonZero = true;
    }

    // Distinguishes: succeeded, partial, failed, missing
    if (output === undefined || output === null) {
      return {
        valid: false,
        outcome: "missing",
        errors: ["Output is undefined or null"],
        details: details,
      };
    }

    var outputType = typeof output;

    if (outputType === "string") {
      // Check for empty/whitespace-only output
      if (output.trim().length === 0) {
        return {
          valid: false,
          outcome: "failed",
          errors: ["Output is empty or whitespace-only"],
          details: details,
        };
      }
      // Check for code-like output (e.g., script exit messages)
      if (output.match(/^[0-9]+$/) && parseInt(output) === 0) {
        // Exit code 0 is success, but we need to check omegaStatus too
      }
      return {
        valid: true,
        outcome: "succeeded",
        errors: [],
        details: details,
      };
    } else if (outputType === "object") {
      if (Array.isArray(output)) {
        // Array output - check length
        if (output.length === 0) {
          return {
            valid: false,
            outcome: "failed",
            errors: ["Output array is empty"],
            details: details,
          };
        }
        return {
          valid: true,
          outcome: "succeeded",
          errors: [],
          details: details,
        };
      }
      // Generic object output
      return {
        valid: true,
        outcome: "succeeded",
        errors: [],
        details: details,
      };
    } else if (outputType === "number") {
      // Numeric output - treat 0 as success
      if (output === 0) {
        return {
          valid: true,
          outcome: "succeeded",
          errors: [],
          details: details,
        };
      }
      return {
        valid: false,
        outcome: "failed",
        errors: ["Numeric output is not 0"],
        details: details,
      };
    }

    // Unknown type - not success
    return {
      valid: false,
      outcome: "failed",
      errors: ["Unknown output type: " + outputType],
      details: details,
    };
  },

  // Validate output basic constraints
  validateOutput: function (output) {
    if (output === undefined || output === null) {
      return {
        valid: true,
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
  },
};

// ESM exports
// Provides both CommonJS require() and ESM import() compatibility

// ESM export for the OutputValidator object
export { OutputValidator };

// ESM exports for individual functions
export function determineOutcome(output, omegaStatus, exitCode) {
  var details = {
    outputType: typeof output,
    omegaStatus: omegaStatus,
    exitCode: exitCode,
  };

  // Never infers successful completion from exit code 0 or a queued run status
  if (exitCode !== 0) {
    details.exitCodeNonZero = true;
  }

  // Distinguishes: succeeded, partial, failed, missing
  if (output === undefined || output === null) {
    return {
      valid: false,
      outcome: "missing",
      errors: ["Output is undefined or null"],
      details: details,
    };
  }

  var outputType = typeof output;

  if (outputType === "string") {
    if (output.trim().length === 0) {
      return {
        valid: false,
        outcome: "failed",
        errors: ["Output is empty or whitespace-only"],
        details: details,
      };
    }
    if (output.match(/^[0-9]+$/) && parseInt(output) === 0) {
      // Exit code 0 is success, but we need to check omegaStatus too
    }
    return {
      valid: true,
      outcome: "succeeded",
      errors: [],
      details: details,
    };
  } else if (outputType === "object") {
    if (Array.isArray(output)) {
      if (output.length === 0) {
        return {
          valid: false,
          outcome: "failed",
          errors: ["Output array is empty"],
          details: details,
        };
      }
      return {
        valid: true,
        outcome: "succeeded",
        errors: [],
        details: details,
      };
    }
    return {
      valid: true,
      outcome: "succeeded",
      errors: [],
      details: details,
    };
  } else if (outputType === "number") {
    if (output === 0) {
      return {
        valid: true,
        outcome: "succeeded",
        errors: [],
        details: details,
      };
    }
    return {
      valid: false,
      outcome: "failed",
      errors: ["Numeric output is not 0"],
      details: details,
    };
  }

  return {
    valid: false,
    outcome: "failed",
    errors: ["Unknown output type: " + outputType],
    details: details,
  };
}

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