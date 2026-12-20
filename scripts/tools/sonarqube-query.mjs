// Nightshift Sentinel — scripts/tools/sonarqube-query.mjs
// SonarQube query tool for technical debt metrics and quality gate status
// Mock response for competition (no real SonarQube required)
// In production, replace with actual API call

import * as fs from "fs";
import * as path from "path";

// Cache for mock responses to avoid re-reading on every call
let _mockCache = null;

/**
 * Load mock responses from a local fixture file.
 * If the file doesn't exist, returns default mock data.
 */
function loadMockResponses() {
  if (_mockCache) return _mockCache;

  const fixturePath = path.join(
    process.cwd(),
    "scripts",
    "fixtures",
    "sonarqube-mock-responses.json"
  );

  try {
    if (fs.existsSync(fixturePath)) {
      _mockCache = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
      console.log(`Loaded SonarQube mock responses from: ${fixturePath}`);
      return _mockCache;
    }
  } catch (e) {
    console.warn("Could not load SonarQube mock fixture, using defaults:", e.message);
  }

  // Default mock responses if fixture doesn't exist
  _mockCache = {
    technical_debt: {
      "nightshift-sentinel": {
        debtRating: "A",
        debtRatio: 2.3,
        coverage: 87,
        topIssues: ["console.log in production", "complex function in utils.js"]
      }
    },
    "alert.quality_gate": {
      "nightshift-sentinel": {
        status: "passed",
        conditions: ["new_alerts=0", "new_debt <= 5"],
        validity: "valid"
      }
    }
  };

  console.log("Using default SonarQube mock responses");
  return _mockCache;
}

// ---------------------------------------------------------------------------
// SonarQube Query Export
// ---------------------------------------------------------------------------

/**
 * Queries SonarQube for technical debt metrics and quality gate status.
 * Uses mock responses for the competition; production would call the real API.
 *
 * @param {Object} params - Query parameters
 * @param {string} params.component - Component key (e.g., "nightshift-sentinel")
 * @param {string} params.metric - Metric type (e.g., "technical_debt", "alert.quality_gate")
 * @returns {Promise<Object>} - Query result with ok/content or ok/error
 */
export { loadMockResponses };

// Named export for the query function
export const sonarqubeQuery = {
  name: "sonarqube_query",
  description:
    "Query SonarQube for technical debt metrics and quality gate status",
  inputSchema: {
    component: "string", // e.g., "nightshift-sentinel" or project key
    metric: "string" // e.g., "technical_debt", "alert.quality_gate"
  },
  execute: async ({ component, metric }) => {
    const responses = loadMockResponses();

    // Get the component data for this metric type
    const componentData = responses[metric]?.[component];

    if (!componentData) {
      return {
        ok: false,
        error: `No data for metric="${metric}", component="${component}". ` +
               `Available metrics: ${Object.keys(responses).join(", ")}`
      };
    }

    // Format response based on metric type
    if (metric === "technical_debt") {
      const topIssues = componentData.topIssues?.join(", ") || "none";
      return {
        ok: true,
        content: `Debt rating: ${componentData.debtRating}\n` +
                 `Debt ratio: ${componentData.debtRatio}\n` +
                 `Coverage: ${componentData.coverage}%\n` +
                 `Top issues: ${topIssues}`
      };
    }

    if (metric === "alert.quality_gate") {
      const conditions = componentData.conditions?.join(", ") || "none";
      return {
        ok: true,
        content: `Quality gate status: ${componentData.status}\n` +
                 `Conditions met: ${conditions}`
      };
    }

    // For any other metric type, return the data as JSON
    return {
      ok: true,
      content: JSON.stringify(componentData, null, 2)
    };
  }
};

// ---------------------------------------------------------------------------
// Helper: Run SonarQube query from CLI
// ---------------------------------------------------------------------------

/**
 * CLI entry point for testing the SonarQube query tool.
 *
 * Usage: node scripts/tools/sonarqube-query.mjs --component <key> --metric <type>
 */
async function runQuery({ component, metric }) {
  console.log(`SonarQube Query: component=${component}, metric=${metric}\n`);

  const result = await sonarqubeQuery.execute({ component, metric });

  if (result.ok) {
    console.log("Result:");
    console.log(result.content);
    return 0;
  } else {
    console.error("Error:");
    console.error(result.error);
    return 1;
  }
}

// If executed directly as a script, run the query
const args = process.argv.slice(2);

let component = "nightshift-sentinel";
let metric = "technical_debt";

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--component" && args[i + 1]) {
    component = args[++i];
  } else if (args[i] === "--metric" && args[i + 1]) {
    metric = args[++i];
  }
}

runQuery({ component, metric }).then(code => {
  process.exit(code);
}).catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});