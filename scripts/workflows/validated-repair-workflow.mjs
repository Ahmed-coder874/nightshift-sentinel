// Nightshift Sentinel — scripts/workflows/validated-repair-workflow.mjs
// Validated Repair Workflow: Tirion repair → SonarQube validation → Tests → Verdict
// Uses defineWorkflow with checkpoint persistence
// Fixture-based (no API key required for competition)

import {
  defineWorkflow, agentStep, toolStep, inputStep, outputStep
} from "@future-agi/omega-core";
import * as fs from "fs";
import * as path from "path";
import { sonarqubeQuery } from "../tools/sonarqube-query.mjs";

// ---------------------------------------------------------------------------
// Tool: run_tests
// Executes the project's test suite (mock for competition)
// ---------------------------------------------------------------------------

const runTests = {
  name: "run_tests",
  description: "Run the project's test suite",
  inputSchema: {
    testCommand: "string",  // e.g., "npm test", "jest", "cwd: path"
    cwd: "string"           // Working directory for test execution
  },
  execute: async ({ testCommand, cwd }) => {
    try {
      const { execSync } = require("child_process");
      const output = execSync(testCommand, {
        encoding: "utf8",
        cwd: cwd || process.cwd(),
        timeout: 120000  // 2 min timeout
      });
      return { ok: true, content: output.substring(0, 8000) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
};

// ---------------------------------------------------------------------------
// Validation Agent Instructions
// Evaluates SonarQube results and test output to determine verdict
// ---------------------------------------------------------------------------

const validatorInstructions = `You are validating a code repair for Nightshift Sentinel.

Review the following inputs and determine if the repair:
1. Passes the quality gate (no new alerts, debt within limits)
2. Introduces no new issues compared to before
3. Correctly addresses the original technical debt

Respond with a JSON object with this exact structure:
{
  "verdict": "pass" | "fail" | "needs_human_review",
  "qualityGate": "pass" | "fail",
  "justification": "Detailed explanation of the verdict",
  "newDebtScore": number,  // e.g., 2.3 (from SonarQube debt ratio)
  "issuesAddressed": ["list", "of", "issues", "fixed"],
  "issuesNew": ["list", "of", "new", "issues", "introduced"]
}

Be precise and honest. If the quality gate fails, verdict must be "fail" or "needs_human_review" — never "pass".
`;

// ---------------------------------------------------------------------------
// The Validated Repair Workflow
// ---------------------------------------------------------------------------

/**
 * Defines the validated repair workflow using Omega's defineWorkflow.
 *
 * Workflow flow:
 *   1. inputStep() — receive component ID and repair details
 *   2. toolStep("sonarqube", sonarqubeQuery) — query SonarQube for debt metrics + quality gate
 *   3. agentStep("validate", ...) — validation agent evaluates results
 *   4. toolStep("run_tests", runTests) — execute test suite
 *   5. outputStep("final", ...) — structured verdict output
 */
const validatedRepairWorkflow = defineWorkflow({
  name: "validated-repair",
  steps: [
    // Step 1: Input — component ID and optional repair context
    inputStep(),

    // Step 2: SonarQube query — get technical debt metrics and quality gate status
    toolStep("sonarqube", sonarqubeQuery, {
      arguments: {
        component: "{{input.componentId}}",
        metric: "technical_debt"
      }
    }),

    // Step 3: SonarQube quality gate query
    toolStep("sonarqube-gate", sonarqubeQuery, {
      arguments: {
        component: "{{input.componentId}}",
        metric: "alert.quality_gate"
      }
    }),

    // Step 4: Validation agent — evaluates SonarQube results and determines verdict
    agentStep("validate", {
      id: "validation-agent",
      name: "Validation Agent",
      instructions: validatorInstructions,
      model: "openai:gpt-4o-mini",
      tools: []  // No tools offered; uses SonarQube output from workflow state
    }),

    // Step 5: Run tests — execute the project test suite
    toolStep("run_tests", runTests, {
      arguments: {
        testCommand: "{{input.testCommand || 'npm test'}}",
        cwd: "{{input.cwd || process.cwd()}}"
      }
    }),

    // Step 6: Final output — structured verdict for PR creation decision
    outputStep("final", { inputFrom: "nodes.validate.content" })
  ]
});

// ---------------------------------------------------------------------------
// Helper: Evaluate validation result from workflow output
// ---------------------------------------------------------------------------

/**
 * Evaluates the validation result from the workflow output.
 *
 * @param {Object} run - The Omega workflow run object
 * @returns {Object} - Evaluation result with verdict, passed status, and raw output
 */
function evaluateValidation(run) {
  const output = run.output?.content || "";

  // Try to parse the JSON output from the validation agent
  let verdictResult;
  try {
    // Extract JSON from the output — it should be a JSON object
    const jsonMatch = output.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      verdictResult = JSON.parse(jsonMatch[0]);
    } else {
      verdictResult = { verdict: "fail", qualityGate: "fail", justification: "Could not parse validation output" };
    }
  } catch (e) {
    verdictResult = { verdict: "fail", qualityGate: "fail", justification: `Parse error: ${e.message}` };
  }

  const verdict = verdictResult.verdict || "fail";
  const qualityGate = verdictResult.qualityGate || "fail";

  return {
    verdict,
    qualityGate,
    passed: verdict === "pass" && qualityGate === "pass",
    newDebtScore: verdictResult.newDebtScore,
    issuesAddressed: verdictResult.issuesAddressed || [],
    issuesNew: verdictResult.issuesNew || [],
    rawOutput: output,
    justification: verdictResult.justification || "No justification provided"
  };
}

// ---------------------------------------------------------------------------
// Main: Run the validated repair workflow
// ---------------------------------------------------------------------------

/**
 * Run the validated repair workflow with the given inputs.
 *
 * @param {Object} inputs - Workflow inputs
 * @param {string} inputs.componentId - SonarQube component key (e.g., "nightshift-sentinel")
 * @param {Object} [inputs.repairDetails] - Optional repair context
 * @param {string} [inputs.testCommand] - Test command to run (defaults to "npm test")
 * @param {string} [inputs.cwd] - Working directory for tests
 * @returns {Promise<Object>} - Workflow run result
 */
async function runValidatedRepairWorkflow(inputs) {
  console.log("\n=== Nightshift Sentinel: Validated Repair Workflow ===\n");

  // Validate inputs
  if (!inputs?.componentId) {
    throw new Error("Missing required input: componentId");
  }

  console.log(`Component: ${inputs.componentId}`);
  console.log(`Test command: ${inputs.testCommand || "npm test"}`);
  console.log("");

  // Run the workflow
  const run = await validatedRepairWorkflow.run({
    componentId: inputs.componentId,
    testCommand: inputs.testCommand || "npm test",
    cwd: inputs.cwd || process.cwd(),
    ...inputs.repairDetails
  });

  console.log("Workflow steps completed");
  console.log(`Workflow ID: ${run.workflowId}`);
  console.log(`Run ID: ${run.runId}`);
  console.log(`Status: ${run.status}`);

  // Evaluate the validation result
  const evaluation = evaluateValidation(run);

  console.log("\n--- Validation Evaluation ---");
  console.log(`Verdict: ${evaluation.verdict}`);
  console.log(`Quality Gate: ${evaluation.qualityGate}`);
  console.log(`Passed: ${evaluation.passed}`);
  console.log(`Justification: ${evaluation.justification}`);
  if (evaluation.newDebtScore !== undefined) {
    console.log(`New Debt Score: ${evaluation.newDebtScore}`);
  }
  console.log(`Issues Addressed: ${evaluation.issuesAddressed.length > 0 ? evaluation.issuesAddressed.join(", ") : "none"}`);
  console.log(`Issues New: ${evaluation.issuesNew.length > 0 ? evaluation.issuesNew.join(", ") : "none"}`);

  // Return the complete result
  return {
    run,
    evaluation,
    workflowId: run.workflowId,
    runId: run.runId,
    status: run.status
  };
}

// ---------------------------------------------------------------------------
// Entry Point
// ---------------------------------------------------------------------------

// If executed directly, run with default test inputs
if (require.main === module) {
  runValidatedRepairWorkflow({
    componentId: "nightshift-sentinel",
    testCommand: "echo 'Test execution step (mock)'",
    cwd: process.cwd()
  }).then(result => {
    console.log("\n=== Workflow Result Summary ===");
    console.log(`Verdict: ${result.evaluation.verdict}`);
    console.log(`Passed: ${result.evaluation.passed}`);
    process.exit(result.evaluation.passed ? 0 : 1);
  }).catch(err => {
    console.error("Fatal error:", err);
    process.exit(1);
  });
}

export {
  validatedRepairWorkflow,
  runValidatedRepairWorkflow,
  evaluateValidation
};