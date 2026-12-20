// Nightshift Sentinel — SonarQube Cloud Integration Client
// Integrates SonarQube Cloud API with the Engineer Agent workflow
// Follows Omega v1.5.0 compatibility patterns from compat-agency.mjs
//
// Key design:
// - REST API integration via fetch (ESM node.js v24 compatible)
// - Quality gate validation
// - Issue retrieval with severity classification
// - Evidence collection for PR validation
// - normalizeTools integration for Omega compatibility

import * as fs from "fs";
import * as path from "path";
import { normalizeTools } from "../../compat-agency.mjs";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");

if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "sonarqube"))) fs.mkdirSync(path.join(STATE_DIR, "sonarqube"), { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "sandbox"))) fs.mkdirSync(path.join(STATE_DIR, "sandbox"), { recursive: true });

// SonarQube integration state
const sonarqubeState = {
  projectKey: null,
  authenticated: false,
  lastQualityGateStatus: null,
};

// ---------------------------------------------------------------------------
// SonarQube API Configuration
// ---------------------------------------------------------------------------

/**
 * SonarQube Cloud API base URLs
 */
const SONARQUBE_API_BASE = "https://sonarcloud.io/api";
const SONARQUBE_QUALITY_GATE_ENDPOINT = `${SONARQUBE_API_BASE}/quality_gate`;
const SONARQUBE_PROJECT_ENDPOINT = `${SONARQUBE_API_BASE}/projects/show`;
const SONARQUBE_ISSUES_ENDPOINT = `${SONARQUBE_API_BASE}/issues/search`;
const SONARQUBE_MEASURES_ENDPOINT = `${SONARQUBE_API_BASE}/project_measures/component`;

/**
 * SonarQube authentication patterns:
 * - Token-based: login parameter with API token
 * - Cookie-based: session cookie after OAuth
 * - Environment variable: SONAR_TOKEN
 *
 * In this integration module, authentication is configured via
 * environment variables or passed as parameters.
 */

// ---------------------------------------------------------------------------
// Authentication
// -------------------------------------------------------------------------*/

/**
 * Check if SonarQube integration is authenticated.
 *
 * @returns {Promise<boolean>} - True if SonarQube is authenticated
 */
async function isSonarQubeAuthenticated() {
  try {
    // Check for SONAR_TOKEN environment variable
    const { env } = await import("process");
    const token = env.SONAR_TOKEN || "";

    if (!token) {
      // No token configured - not authenticated
      return false;
    }

    // Attempt a basic API call to verify authentication
    const response = await fetch(`${SONARQUBE_API_BASE}/quality_gate`, {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      // Use redirect: "error" to throw on HTTP errors instead of following
      redirect: "error",
    });

    // If we get here without throwing, authentication works
    sonarqubeState.authenticated = true;
    return true;
  } catch (error) {
    console.warn("SonarQube authentication check failed:", error);
    sonarqubeState.authenticated = false;
    return false;
  }
}

/**
 * Set the SonarQube project key for subsequent operations.
 *
 * @param {string} projectKey - The SonarQube project key (e.g., "my-organization/my-project")
 */
function setProjectKey(projectKey) {
  sonarqubeState.projectKey = projectKey;
  console.log(`SonarQube project key set to:`, projectKey);
}

/**
 * Get the current SonarQube project key.
 *
 * @returns {string|null} - The project key, or null if not set
 */
function getProjectKey() {
  return sonarqubeState.projectKey;
}

// ---------------------------------------------------------------------------
// Quality Gate Validation
// -------------------------------------------------------------------------*/

/**
 * Get the quality gate status for a SonarQube project.
 *
 * @param {Object} options - Configuration options
 * @param {string} [options.projectKey] - The project key (uses state if not provided)
 * @param {string} [options.token] - SonarQube API token (uses state if not provided)
 * @returns {Promise<Object>} - Quality gate status result
 */
async function getQualityGateStatus(options = {}) {
  const projectKey = options.projectKey || getProjectKey();
  const token = options.token || "";

  if (!projectKey) {
    return {
      success: false,
      error: "Project key is required for quality gate check",
    };
  }

  try {
    const response = await fetch(`${SONARQUBE_QUALITY_GATE_ENDPOINT}?component=${projectKey}`, {
      method: "GET",
      headers: {
        "Authorization": token ? `Bearer ${token}` : "",
        "Content-Type": "application/json",
      },
      redirect: "error",
    });

    if (!response.ok) {
      throw new Error(`SonarQube API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    // Store the result in state
    sonarqubeState.lastQualityGateStatus = data;

    // Parse the quality gate result
    const status = data?.status || " UNKNOWN";
    const component = data?.component || projectKey;
    // qualityGate.status can be: "OK", "WARNING", "ERROR"
    // qualityGate.conditions can include: " New Condition", " Reliability", " Security", " Bug", " Vulnerability"

    const qualityGate = data?.qualityGate || {};
    const conditions = qualityGate.conditions || [];

    return {
      success: true,
      status: status,
      component,
      conditions: conditions.map((c) => c?.metric ?? c),
      // detailed broken down conditions
      reliability: conditions.find((c) => c?.metric === "reliability_index")?.status,
      security: conditions.find((c) => c?.metric === "security_rating")?.status,
      bugs: conditions.find((c) => c?.metric === "bugs")?.status,
      vulnerabilities: conditions.find((c) => c?.metric === "vulnerabilities")?.status,
      coverage: qualityGate?.coverage,
    };
  } catch (error) {
    console.error("SonarQube quality gate check failed:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Check if the SonarQube project passes the quality gate.
 *
 * @param {Object} options - Configuration options
 * @param {string} [options.projectKey] - The project key
 * @param {string} [options.token] - SonarQube API token
 * @returns {Promise<Object>} - Whether the project passes quality gate
 */
async function checkQualityGatePasses(options = {}) {
  const result = await getQualityGateStatus(options);

  if (!result.success) {
    return {
      success: false,
      passes: false,
      error: result.error,
    };
  }

  const passes = result.status === "OK";

  return {
    success: true,
    passes,
    status: result.status,
    projectKey: options.projectKey,
  };
}

/**
 * Get quality gate verdict for use in workflow validation.
 *
 * @param {Object} options - Configuration options
 * @returns {Promise<Object>} - Verdict object for workflow integration
 */
async function getQualityGateVerdict(options = {}) {
  const result = await getQualityGateStatus(options);

  if (!result.success) {
    return {
      success: false,
      verdict: "error",
      error: result.error,
    };
  }

  // Map SonarQube status to workflow verdict
  const verdictMap = {
    OK: "pass",
    WARNING: "conditional",
    ERROR: "fail",
    UNKNOWN: "unknown",
  };

  const verdict = verdictMap[result.status] || "unknown";

  return {
    success: true,
    verdict,
    status: result.status,
    projectKey: options.projectKey,
  };
}

// ---------------------------------------------------------------------------
// Issue Retrieval
// -------------------------------------------------------------------------*/

/**
 * Search for issues in a SonarQube project.
 *
 * @param {Object} options - Configuration options
 * @param {string} [options.projectKey] - The project key
 * @param {string} [options.token] - SonarQube API token
 * @param {number} [options.page] - Page number (default: 1)
 * @param {number} [options.pageSize] - Page size (default: 100, max: 1000)
 * @param {string} [options.severity] - Filter by severity (blocker, critical, major, minor, info)
 * @param {string} [options.type] - Filter by issue type (BUG, VULNERABILITY, CODE_SMELL, etc.)
 * @returns {Promise<Object>} - Issues search result
 */
async function searchIssues(options = {}) {
  const projectKey = options.projectKey || getProjectKey();
  const token = options.token || "";

  if (!projectKey) {
    return {
      success: false,
      error: "Project key is required for issue search",
    };
  }

  try {
    const params = new URLSearchParams({
      component: projectKey,
      "ps": options.pageSize || 100,
      "p": options.page || 1,
    });

    // Add optional filters
    if (options.severity) {
      params.append("severities", options.severity);
    }
    if (options.type) {
      params.append("types", options.type);
    }

    const response = await fetch(`${SONARQUBE_ISSUES_ENDPOINT}?${params}`, {
      method: "GET",
      headers: {
        "Authorization": token ? `Bearer ${token}` : "",
        "Content-Type": "application/json",
      },
      redirect: "error",
    });

    if (!response.ok) {
      throw new Error(`SonarQube API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    // Extract issues from the response
    const issues = data?.issues || [];

    // Classify issues by severity
    const classifiedIssues = issues.map((issue) => ({
      key: issue?.key,
      component: issue?.component,
      message: issue?.message,
      severity: issue?.severity,
      type: issue?.type,
      status: issue?.status,
      effort: issue?.effort?.effort ?? "0m",
      description: issue?.text,
    }));

    return {
      success: true,
      total: data?.total ?? issues.length,
      issues: classifiedIssues,
      // Summary counts by severity
      summary: {
        blocker: classifiedIssues.filter((i) => i.severity === "blocker").length,
        critical: classifiedIssues.filter((i) => i.severity === "critical").length,
        major: classifiedIssues.filter((i) => i.severity === "major").length,
        minor: classifiedIssues.filter((i) => i.severity === "minor").length,
        info: classifiedIssues.filter((i) => i.severity === "info").length,
      },
    };
  } catch (error) {
    console.error("SonarQube issue search failed:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Get issues by severity filter.
 *
 * @param {Object} options - Configuration options
 * @param {string} [options.projectKey] - The project key
 * @param {string} [options.token] - SonarQube API token
 * @param {string} [options.severity] - Severity filter (blocker, critical, major, minor, info)
 * @returns {Promise<Object>} - Filtered issues
 */
async function getIssuesBySeverity(options = {}) {
  const severity = options.severity || "blocker";
  const result = await searchIssues({
    projectKey: options.projectKey,
    token: options.token,
    severity,
  });

  if (!result.success) {
    return result;
  }

  return {
    success: true,
    severity,
    count: result.summary[severity] || 0,
    issues: result.issues.filter((i) => i.severity === severity),
  };
}

// ---------------------------------------------------------------------------
// Project Analysis
// -------------------------------------------------------------------------*/

/**
 * Get project measures/details from SonarQube.
 *
 * @param {Object} options - Configuration options
 * @param {string} [options.projectKey] - The project key
 * @param {string} [options.token] - SonarQube API token
 * @returns {Promise<Object>} - Project measures
 */
async function getProjectMeasures(options = {}) {
  const projectKey = options.projectKey || getProjectKey();
  const token = options.token || "";

  if (!projectKey) {
    return {
      success: false,
      error: "Project key is required for project measures",
    };
  }

  try {
    const response = await fetch(`${SONARQUBE_MEASURES_ENDPOINT}?component=${projectKey}`, {
      method: "GET",
      headers: {
        "Authorization": token ? `Bearer ${token}` : "",
        "Content-Type": "application/json",
      },
      redirect: "error",
    });

    if (!response.ok) {
      throw new Error(`SonarQube API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();

    // Extract key metrics
    const component = data?.component || {};
    const measures = data?.component?.measures || [];

    // Parse key metrics
    const metrics = measures.reduce((acc, measure) => {
      const key = measure?.metric;
      const value = measure?.value;
      if (key && value !== undefined && value !== null) {
        acc[key] = value;
      }
      return acc;
    }, {});

    return {
      success: true,
      projectKey,
      metrics,
    };
  } catch (error) {
    console.error("SonarQube project measures failed:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// ---------------------------------------------------------------------------
// Workflow Integration
// -------------------------------------------------------------------------*/

/**
 * Process a task using SonarQube integration.
 * Integrates with Engineer Agent's processTask flow for workflow targets.
 *
 * @param {Object} task - The task object
 * @returns {Promise<Object>} - Result with SonarQube integration outcome
 */
async function processTaskWithSonarQube(task) {
  const target = task.target || "";
  const action = task.action || "";

  // Only process SonarQube integration for workflow targets
  if (target !== "workflow") {
    return {
      success: false,
      error: `SonarQube integration only supports workflow targets, got: ${target}`,
    };
  }

  if (action !== "validate" && action !== "analyze") {
    return {
      success: false,
      error: `SonarQube integration supports "validate" or "analyze" actions, got: ${action}`,
    };
  }

  // Extract project key
  const projectKey = task.projectKey || getProjectKey();

  if (!projectKey) {
    return {
      success: false,
      error: "Project key is required for SonarQube integration. Set projectKey in task or via setProjectKey().",
    };
  }

  // Execute the requested action
  if (action === "validate") {
    // Validate using quality gate
    const verdictResult = await getQualityGateVerdict({ projectKey });

    if (!verdictResult.success) {
      return {
        success: false,
        type: "sonarQubeResult",
        taskId: task.taskId || Date.now().toString(),
        success: false,
        output: `SonarQube validation failed for ${projectKey}: ${verdictResult.error || "unknown error"}`,
        executionLog: [`Quality gate check failed: ${verdictResult.error || "unknown"}`],
        runtimeMetrics: {
          executionTime: new Date().getTime() - (task.timestampStart || new Date().getTime()),
          projectKey,
        },
        checkpointId: "checkpoint-" + Date.now(),
        errors: verdictResult.error ? [verdictResult.error] : ["SonarQube validation error"],
      };
    }

    return {
      success: true,
      type: "sonarQubeResult",
      taskId: task.taskId || Date.now().toString(),
      success: true,
      output: `SonarQube validation for ${projectKey}: ${verdictResult.verdict} (status: ${verdictResult.status})`,
      executionLog: [
        `Quality gate check completed`,
        `Status: ${verdictResult.status}`,
        `Verdict: ${verdictResult.verdict}`,
        `Project: ${projectKey}`,
      ],
      runtimeMetrics: {
        executionTime: new Date().getTime() - (task.timestampStart || new Date().getTime()),
        projectKey,
      },
      checkpointId: "checkpoint-" + Date.now(),
      errors: [],
      qualityGateVerdict: verdictResult.verdict,
    };
  }

  if (action === "analyze") {
    // Full analysis: quality gate + issue retrieval
    const [verdictResult, issuesResult] = await Promise.all([
      getQualityGateVerdict({ projectKey }),
      searchIssues({ projectKey, pageSize: 50 }),
    ]);

    const combinedErrors = [];
    if (!verdictResult.success) combinedErrors.push(verdictResult.error || "quality gate error");
    if (!issuesResult.success) combinedErrors.push(issuesResult.error || "issue search error");

    return {
      success: combinedErrors.length === 0,
      type: "sonarQubeResult",
      taskId: task.taskId || Date.now().toString(),
      success: combinedErrors.length === 0,
      output: `SonarQube analysis for ${projectKey}: ${verdictResult.success ? verdictResult.verdict : "error"} ${verdictResult.success ? `( ${issuesResult.success ? issuesResult.summary : ""} issues found)` : ""}`,
      executionLog: [
        ...(verdictResult.success ? [`Quality gate: ${verdictResult.verdict}`] : [`Quality gate error: ${verdictResult.error}`]),
        ...(issuesResult.success ? [`Issues found: ${issuesResult.summary}`] : [`Issues search error: ${issuesResult.error}`]),
      ],
      runtimeMetrics: {
        executionTime: new Date().getTime() - (task.timestampStart || new Date().getTime()),
        projectKey,
        qualityGateVerdict: verdictResult.verdict,
        issueCount: issuesResult.success ? (issuesResult.summary.blocker + issuesResult.summary.critical + issuesResult.summary.major + issuesResult.summary.minor + issuesResult.summary.info) : 0,
      },
      checkpointId: "checkpoint-" + Date.now(),
      errors: combinedErrors,
      qualityGateVerdict: verdictResult.success ? verdictResult.verdict : null,
      issueSummary: issuesResult.success ? issuesResult.summary : null,
    };
  }

  // Should not reach here
  return {
    success: false,
    error: `Unknown SonarQube action: ${action}`,
  };
}

// ---------------------------------------------------------------------------
// Module exports
// -------------------------------------------------------------------------*/

export {
  isSonarQubeAuthenticated,
  setProjectKey,
  getProjectKey,
  getQualityGateStatus,
  checkQualityGatePasses,
  getQualityGateVerdict,
  searchIssues,
  getIssuesBySeverity,
  getProjectMeasures,
  processTaskWithSonarQube,
  sonarqubeState,
};

// Export normalizeTools-compatible function for Omega compatibility
export function sonarqubeNormalizeTools(tools) {
  // Normalize SonarQube tool definitions to arrays
  if (tools === undefined) return tools;
  if (!Array.isArray(tools)) {
    return [tools];
  }
  return tools;
}

// Default export for CommonJS compatibility (if needed)
export default {
  isSonarQubeAuthenticated,
  setProjectKey,
  getProjectKey,
  getQualityGateStatus,
  checkQualityGatePasses,
  getQualityGateVerdict,
  searchIssues,
  getIssuesBySeverity,
  getProjectMeasures,
  processTaskWithSonarQube,
  sonarqubeNormalizeTools,
  sonarqubeState,
};
