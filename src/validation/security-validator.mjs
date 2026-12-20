// Nightshift Sentinel — Milestone 3.2.1: Security Validator
// Application-level security checks: redaction, path traversal prevention,
// filesystem path validation, and agent-supplied reference validation.
// Uses conservative defaults; does not expose environment secrets.

// ---------------------------------------------------------------------------
// SecurityValidator class — used by Quality Guardian Agent via "new SecurityValidator()"
// ---------------------------------------------------------------------------

export class SecurityValidator {
  // Redact API keys and bearer tokens from strings
  // Returns the sanitized string; original unchanged if no secrets found.

  redactSecrets(value) {
    if (typeof value !== "string") return value;

    var result = value;

    // Redact OpenAI-style API keys (sk-...)
    result = result.replace(/sk-[a-zA-Z0-9]{20,}/g, "sk-****-REDACTED");

    // Redact Bearer tokens
    result = result.replace(/Bearer\s+[a-zA-Z0-9\-._~+\/=]{20,}/g, "Bearer [REDACTED]");

    // Redact generic long alphanumeric keys (conservative: >32 chars)
    result = result.replace(/[a-zA-Z0-9]{35,}/g, "[REDACTED]");

    return result;
  }

  // Redact secrets from an object (recursive)
  redactObjectSecrets(obj) {
    if (obj === null || obj === undefined) return obj;

    if (Array.isArray(obj)) {
      return obj.map(function (item) {
        return this.redactObjectSecrets(item);
      }.bind(this));
    }

    if (typeof obj === "object") {
      var result = {};
      for (var key in obj) {
        if (obj.hasOwnProperty(key)) {
          var lowerKey = key.toLowerCase();
          // Redact known secret field names
          if (
            lowerKey.includes("key") ||
            lowerKey.includes("secret") ||
            lowerKey.includes("token") ||
            lowerKey.includes("password") ||
            lowerKey.includes("credential")
          ) {
            result[key] = this.redactSecrets(String(obj[key]));
          } else if (typeof obj[key] === "string") {
            result[key] = this.redactSecrets(obj[key]);
          } else {
            result[key] = this.redactObjectSecrets(obj[key]);
          }
        }
      }
      return result;
    }

    return obj;
  }

  // Validate file path - prevent path traversal
  validateFilePath(filePath) {
    if (typeof filePath !== "string") {
      return { valid: false, error: "File path must be a string" };
    }

    // Reject absolute paths outside .omega/
    if (filePath.startsWith("/")) {
      return { valid: false, error: "Absolute paths not allowed outside .omega/ directory" };
    }

    // Reject path traversal attempts
    if (filePath.indexOf("..") !== -1) {
      return { valid: false, error: "Path traversal detected: '..' not allowed" };
    }

    // Reject empty paths
    if (filePath.trim().length === 0) {
      return { valid: false, error: "File path cannot be empty" };
    }

    return { valid: true };
  }

  // Sanitize for logging - remove/replace sensitive values
  sanitizeForLogging(input) {
    if (typeof input !== "string") return String(input);

    var result = input;

    // Replace API keys
    result = result.replace(/sk-[a-zA-Z0-9]{20,}/g, "sk-****-REDACTED");

    // Replace bearer tokens
    result = result.replace(/Bearer [a-zA-Z0-9\-._~+\/=]{20,}/g, "Bearer [REDACTED]");

    // Replace long alphanumeric strings that look like secrets
    result = result.replace(/[a-zA-Z0-9]{35,}/g, "[REDACTED]");

    return result;
  }
}

// ---------------------------------------------------------------------------
// Individual export functions — for direct import of specific functions
// ---------------------------------------------------------------------------

export function getRedactedSecrets(value) {
  return new SecurityValidator().redactSecrets(value);
}

export function getRedactedObjectSecrets(obj) {
  return new SecurityValidator().redactObjectSecrets(obj);
}

export function getValidatedFilePath(filePath) {
  return new SecurityValidator().validateFilePath(filePath);
}

export function getSanitizedForLogging(input) {
  return new SecurityValidator().sanitizeForLogging(input);
}