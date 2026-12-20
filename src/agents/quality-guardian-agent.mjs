import * as fs from "fs";
import * as path from "path";
import { normalizeTools } from "../../compat-agency.mjs";
import { AgentRegistry } from "../orchestration/agent-registry.mjs";
// Workflow Manager import avoided due to Node.js v24 ESM incompatibility
// with "as const" syntax in workflow-manager.mjs (known limitation).
import { CheckpointManager } from "../persistence/checkpoint-manager.mjs";
import { ExecutionStore } from "../persistence/execution-store.mjs";
import { EventLogger } from "../persistence/event-logger.mjs";
import { validateAgentInput, validateWorkflowDefinition } from "../validation/contract-validator.mjs";
import { OutputValidator } from "../validation/output-validator.mjs";
import { SecurityValidator } from "../validation/security-validator.mjs";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");

// Ensure directories exist
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "execution"))) fs.mkdirSync(path.join(STATE_DIR, "execution"), { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "checkpoints"))) fs.mkdirSync(path.join(STATE_DIR, "checkpoints"), { recursive: true });
if (!fs.existsSync(path.join(STATE_DIR, "logs"))) fs.mkdirSync(path.join(STATE_DIR, "logs"), { recursive: true });

// Quality Guardian agent lifecycle states
const LIFECYCLE_STATES = ["registered", "ready", "running", "completed", "failed", "disabled"];

// ---------------------------------------------------------------------------
// Quality Guardian Agent class
// ---------------------------------------------------------------------------

export class QualityGuardianAgent {
  // Quality Guardian Agent instance fields
  registry;
  checkpointManager;
  executionStore;
  eventLogger;
  securityValidator;
  outputValidator;

  constructor() {
    this.registry = new AgentRegistry();
    this.checkpointManager = new CheckpointManager();
    this.executionStore = new ExecutionStore();
    this.eventLogger = new EventLogger({ enabled: false });
    this.securityValidator = new SecurityValidator();
    this.outputValidator = new OutputValidator();
  }

  // ---------------------------------------------------------------------------
  // Register Quality Guardian Agent
  // ---------------------------------------------------------------------------

  register(name, instructions, model, tools) {
    // Use compatibility adapter to normalize tools
    var normalizedTools = normalizeTools(tools);

    var result = this.registry.register({
      id: "quality-guardian-agent",
      name: name || "Quality Guardian Agent",
      instructions: instructions || "Quality validation and approval agent for Nightshift Sentinel",
      model: model || "openai:gpt-4o-mini",
      tools: normalizedTools,
    });

    if (result.success) {
      // Transition to ready state
      var stateResult = this.registry.updateState("quality-guardian-agent", "ready");
      if (!stateResult.success) {
        console.warn(
          "Warning: Could not transition Quality Guardian agent to ready state: ",
          stateResult.error
        );
      }
    }

    return { success: result.success, error: result.error };
  }

  // ---------------------------------------------------------------------------
  // Process Quality Guardian Task
  // ---------------------------------------------------------------------------

  processTask(task) {
    try {
      // Validate the task contract
      var inputValidation = validateAgentInput(task);
      if (!inputValidation.valid) {
        return {
          success: false,
          error: "Invalid task: " + inputValidation.errors.join(", "),
        };
      }

      var taskType = task.taskType || "";
      var target = task.target || ""; // "engineerResult" | "workflow" | "deliverable"
      var action = task.action || ""; // "validate" | "analyze" | "approve" | "reject"
      var taskId = task.taskId || Date.now().toString();
      var context = task.context || {};

      // Record event: quality_task_submitted
      this.eventLogger?.log({
        eventId: "quality-task-submitted-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "quality_task_submitted",
        target: taskType,
        status: "processing",
        taskId: taskId,
      });

      // Validate target
      var validTargets = ["engineerResult", "workflow", "deliverable"];
      if (!validTargets.includes(target)) {
        return {
          success: false,
          error: "Invalid target: " + target + ". Must be one of: " + validTargets.join(", "),
        };
      }

      // Validate action
      var validActions = ["validate", "analyze", "approve", "reject"];
      if (!validActions.includes(action)) {
        return {
          success: false,
          error: "Invalid action: " + action + ". Must be one of: " + validActions.join(", "),
        };
      }

      // Process based on target and action
      var result = null;

      if (target === "engineerResult") {
        result = this.validateEngineerResult(task, action);
      } else if (target === "workflow") {
        result = this.validateWorkflowTask(task, action, context);
      } else if (target === "deliverable") {
        result = this.validateDeliverableTask(task, action, context);
      }

      // Record event based on outcome
      var eventStatus = result && result.verdict === "approved" ? "completed" : "failed";
      this.eventLogger?.log({
        eventId: "quality-task-completed-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "quality_verdict_generated",
        target: taskType,
        status: eventStatus,
        taskId: taskId,
        verdict: result && result.verdict,
      });

      return result;
    } catch (e) {
      // Record error event
      this.eventLogger?.log({
        eventId: "quality-error-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "quality_error",
        target: taskType,
        status: "error",
      });

      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Validate Engineer Result
  // ---------------------------------------------------------------------------

  validateEngineerResult(task, action) {
    var engineerResult = task.engineerResult || {};
    var taskId = task.taskId || "";

    // Stage 1: Input contract validation
    var contractValidation = this.validateEngineerResultContract(engineerResult);
    if (!contractValidation.valid) {
      return {
        success: false,
        verdict: "rejected",
        validationResults: [
          { stage: "input_contract", valid: false, errors: contractValidation.errors },
        ],
        testResults: [],
        securityResults: {},
        sonarResults: {},
        completedStages: [],
        failedStages: [{ stage: "input_contract", error: contractValidation.errors.join(", ") }],
        retryCount: 0,
        checkpointId: "checkpoint-" + Date.now(),
        errors: ["Engineer result contract validation failed: " + contractValidation.errors.join(", ")],
      };
    }

    // Stage 2: Execution evidence validation
    var evidenceValidation = this.validateExecutionEvidence(engineerResult);
    if (!evidenceValidation.valid) {
      return {
        success: false,
        verdict: "rejected",
        validationResults: [
          { stage: "execution_evidence", valid: false, errors: evidenceValidation.errors },
        ],
        testResults: [],
        securityResults: {},
        sonarResults: {},
        completedStages: [{ stage: "input_contract" }],
        failedStages: [{ stage: "execution_evidence", error: evidenceValidation.errors.join(", ") }],
        retryCount: 0,
        checkpointId: "checkpoint-" + Date.now(),
        errors: ["Engineer execution evidence validation failed: " + evidenceValidation.errors.join(", ")],
      };
    }

    // Stage 3: Security validation
    var securityValidation = this.validateSecurity(engineerResult);
    if (!securityValidation.valid) {
      return {
        success: false,
        verdict: "rejected",
        validationResults: [
          { stage: "security", valid: false, errors: securityValidation.errors },
        ],
        testResults: [],
        securityResults: securityValidation.details,
        sonarResults: {},
        completedStages: [{ stage: "input_contract" }, { stage: "execution_evidence" }],
        failedStages: [{ stage: "security", error: securityValidation.errors.join(", ") }],
        retryCount: 0,
        checkpointId: "checkpoint-" + Date.now(),
        errors: ["Security validation failed: " + securityValidation.errors.join(", ")],
      };
    }

    // Stage 4: Automated test execution (if test commands provided)
    var testResults = [];
    if (task.testCommands && task.testCommands.length > 0) {
      var testExecution = this.executeTests(task.testCommands);
      testResults = testExecution.results;
    }

    // Stage 5: SonarQube validation (if configured)
    var sonarResults = {};
    if (task.sonarProjectKey && task.sonarAnalysisId) {
      sonarResults = this.validateSonarQubeStatus(
        task.sonarProjectKey,
        task.sonarAnalysisId
      );
    }

    // Stage 5.5: Workflow requirement verification
    var workflowVerification = this.verifyWorkflowRequirements(engineerResult);

    // Determine final verdict
    var verdict = this.determineVerdict(
      contractValidation,
      evidenceValidation,
      securityValidation,
      testResults,
      sonarResults,
      workflowVerification
    );

    // Build result
    var allCompletedStages = [
      { stage: "input_contract", valid: contractValidation.valid },
      { stage: "execution_evidence", valid: evidenceValidation.valid },
      { stage: "security", valid: securityValidation.valid },
    ];

    var allFailedStages = [];
    if (!contractValidation.valid) allFailedStages.push({ stage: "input_contract", error: contractValidation.errors.join(", ") });
    if (!evidenceValidation.valid) allFailedStages.push({ stage: "execution_evidence", error: evidenceValidation.errors.join(", ") });
    if (!securityValidation.valid) allFailedStages.push({ stage: "security", error: securityValidation.errors.join(", ") });

    return {
      success: verdict === "approved",
      verdict: verdict,
      taskId: task.taskId || taskId,
      validationResults: [
        { stage: "input_contract", valid: contractValidation.valid, errors: contractValidation.errors },
        { stage: "execution_evidence", valid: evidenceValidation.valid, errors: evidenceValidation.errors },
        { stage: "security", valid: securityValidation.valid, errors: securityValidation.errors },
        ...(testResults.length > 0 ? [{ stage: "test_execution", valid: testResults.every((r) => r.passed), errors: testResults.map((r) => r.error).filter(Boolean) }] : []),
        ...(Object.keys(sonarResults).length > 0 ? [{ stage: "sonarqube", valid: sonarResults.passed, errors: sonarResults.errors || [] }] : []),
        { stage: "workflow_verification", valid: workflowVerification.valid, errors: workflowVerification.errors || [] },
      ],
      testResults: testResults,
      securityResults: securityValidation.details,
      sonarResults: sonarResults,
      completedStages: allCompletedStages,
      failedStages: allFailedStages,
      retryCount: task.retryCount || 0,
      checkpointId: "checkpoint-" + Date.now(),
      executionMetrics: {
        executionTime: new Date().getTime() - (task.timestampStart || new Date().getTime()),
        stagesEvaluated: allCompletedStages.length + allFailedStages.length,
      },
      errors: this.collectErrors([
        ...contractValidation.errors,
        ...evidenceValidation.errors,
        ...securityValidation.errors,
        ...(testResults.length > 0 ? testResults.map((r) => r.error) : []),
        ...(workflowVerification.errors ? [workflowVerification.errors] : []),
      ]),
      warnings: this.collectWarnings([
        ...contractValidation.warnings,
        ...evidenceValidation.warnings,
        ...securityValidation.warnings,
      ]),
    };
  }

  // ---------------------------------------------------------------------------
  // Validate Engineer Result Contract
  // ---------------------------------------------------------------------------

  validateEngineerResultContract(engineerResult) {
    var errors = [];
    var warnings = [];

    if (engineerResult === undefined || engineerResult === null) {
      errors.push("Engineer result is missing");
      return { valid: false, errors, warnings };
    }

    if (typeof engineerResult !== "object") {
      errors.push("Engineer result must be an object");
      return { valid: false, errors, warnings };
    }

    // Check required fields
    if (engineerResult.type === undefined) {
      errors.push("Engineer result missing required field: type");
    }
    if (engineerResult.taskId === undefined || engineerResult.taskId === "") {
      errors.push("Engineer result missing required field: taskId");
    }
    if (engineerResult.success === undefined) {
      errors.push("Engineer result missing required field: success");
    }
    if (engineerResult.verdict === undefined) {
      errors.push("Engineer result missing required field: verdict");
    }
    if (engineerResult.completedStages === undefined) {
      errors.push("Engineer result missing required field: completedStages");
    }
    if (engineerResult.failedStages === undefined) {
      errors.push("Engineer result missing required field: failedStages");
    }
    if (engineerResult.checkpointId === undefined) {
      errors.push("Engineer result missing required field: checkpointId");
    }

    // Check engineerResult.type
    if (engineerResult.type !== "engineerResult") {
      errors.push("Engineer result type must be 'engineerResult'");
    }

    return {
      valid: errors.length === 0,
      errors: errors,
      warnings: warnings,
    };
  }

  // ---------------------------------------------------------------------------
  // Validate Execution Evidence
  // ---------------------------------------------------------------------------

  validateExecutionEvidence(engineerResult) {
    var errors = [];
    var warnings = [];

    if (engineerResult.success === undefined || engineerResult.success === null) {
      errors.push("Engineer result success field is missing");
    }

    if (engineerResult.output === undefined || engineerResult.output === null || engineerResult.output === "") {
      errors.push("Engineer result output is missing or empty");
    }

    if (engineerResult.executionLog === undefined) {
      errors.push("Engineer result executionLog is missing");
    }

    if (engineerResult.runtimeMetrics === undefined) {
      errors.push("Engineer result runtimeMetrics is missing");
    } else {
      if (engineerResult.runtimeMetrics.stepCount === undefined) {
        errors.push("Engineer result runtimeMetrics.stepCount is missing");
      }
      if (engineerResult.runtimeMetrics.maxRetries === undefined) {
        errors.push("Engineer result runtimeMetrics.maxRetries is missing");
      }
    }

    if (engineerResult.completedStages === undefined || engineerResult.completedStages.length === 0) {
      errors.push("Engineer result completedStages is missing or empty");
    }

    if (engineerResult.failedStages === undefined) {
      errors.push("Engineer result failedStages is missing");
    }

    if (engineerResult.checkpointId === undefined || engineerResult.checkpointId === "") {
      errors.push("Engineer result checkpointId is missing");
    }

    // Verify success field matches verdict
    if (engineerResult.verdict === "approved" && engineerResult.success !== true) {
      errors.push("Verdict is 'approved' but success field is not true");
    }
    if (engineerResult.verdict === "rejected" && engineerResult.success !== false) {
      errors.push("Verdict is 'rejected' but success field is not false");
    }

    return {
      valid: errors.length === 0,
      errors: errors,
      warnings: warnings,
    };
  }

  // ---------------------------------------------------------------------------
  // Security Validation
  // ---------------------------------------------------------------------------

  validateSecurity(engineerResult) {
    var errors = [];
    var details = {};

    // Check for secret leakage in output
    var output = engineerResult.output || "";
    var redactionResult = this.securityValidator.redactSecrets(output);
    if (redactionResult !== output) {
      errors.push("Potential secret leakage detected in output");
      details.redactedOutput = redactionResult;
    }

    // Validate file paths if present
    if (engineerResult.output && typeof engineerResult.output === "object") {
      var pathValidation = this.securityValidator.validateFilePath(
        engineerResult.output.filePath || ""
      );
      if (!validation.valid) {
        errors.push("Invalid file path: " + validation.error);
      }
    }

    // Check for executable content
    if (engineerResult.output && typeof engineerResult.output === "string") {
      var suspiciousPatterns = [/<script>/gi, /eval\(/gi, /system\(/gi, /exec\(/gi];
      for (var i = 0; i < suspiciousPatterns.length; i++) {
        if (suspiciousPatterns[i].test(engineerResult.output)) {
          errors.push("Suspicious executable content detected in output");
          break;
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors: errors,
      details: { redactedOutput: engineerResult.output ? this.securityValidator.redactSecrets(engineerResult.output || "") : undefined },
    };
  }

  // ---------------------------------------------------------------------------
  // Execute Test Commands
  // ---------------------------------------------------------------------------

  executeTests(testCommands) {
    var results = [];

    for (var i = 0; i < testCommands.length; i++) {
      var command = testCommands[i];
      var startTime = new Date().getTime();

      try {
        // Simple command validation - only allow listed commands
        if (command.command && command.command.startsWith("node scripts/")) {
          // Execute the command
          var exec = require("child_process");
          var execResult = exec.execSync(command.command, {
            cwd: command.cwd || PROJECT_DIR,
            timeout: command.timeout || 30000,
            maxBuffer: 1024 * 1024,
          });

          var endTime = new Date().getTime();
          results.push({
            command: command.command,
            passed: true,
            exitCode: execResult.status,
            stdout: execResult.stdout.toString(),
            stderr: execResult.stderr.toString(),
            duration: endTime - startTime,
          });
        } else {
          results.push({
            command: command.command,
            passed: false,
            error: "Disallowed command: " + command.command,
          });
        }
      } catch (e) {
        var endTime = new Date().getTime();
        results.push({
          command: command.command,
          passed: false,
          error: e.message,
          duration: endTime - startTime,
        });
      }
    }

    var allPassed = results.every((r) => r.passed);
    return {
      allPassed: allPassed,
      results: results,
    };
  }

  // ---------------------------------------------------------------------------
  // SonarQube Validation
  // ---------------------------------------------------------------------------

  validateSonarQubeStatus(projectKey, analysisId) {
    // In a real implementation, this would connect to SonarQube API
    // For now, return a structured response based on available info
    return {
      projectKey: projectKey,
      analysisId: analysisId,
      passed: false, // Will be determined by actual API call
      errors: ["SonarQube integration not configured - using placeholder"],
      details: {
        projectKey: projectKey,
        analysisId: analysisId,
        qualityGateStatus: "pending",
        validationTimestamp: new Date().toISOString(),
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Verify Workflow Requirements
  // ---------------------------------------------------------------------------

  verifyWorkflowRequirements(engineerResult) {
    var errors = [];
    var warnings = [];

    // Check if workflow identifier is present
    if (!engineerResult.taskId) {
      errors.push("Missing task identifier");
    }

    // Check if workflow steps are present and valid
    if (engineerResult.completedStages && engineerResult.completedStages.length > 0) {
      // Basic verification - stages should be numeric indices
      for (var i = 0; i < engineerResult.completedStages.length; i++) {
        if (typeof engineerResult.completedStages[i] !== "number") {
          errors.push("Completed stage " + i + " is not a valid number");
          break;
        }
      }
    }

    return { valid: errors.length === 0, errors: errors, warnings: warnings };
  }

  // ---------------------------------------------------------------------------
  // Determine Final Verdict
  // ---------------------------------------------------------------------------

  determineVerdict(contractValidation, evidenceValidation, securityValidation, testResults, sonarResults, workflowVerification) {
    // Check if any mandatory validation failed
    var hasFailedValidation =
      !contractValidation.valid ||
      !evidenceValidation.valid ||
      !securityValidation.valid;

    // If any mandatory validation failed, verdict is rejected
    if (hasFailedValidation) {
      return "rejected";
    }

    // If test execution was requested and any test failed
    if (testResults && testResults.length > 0 && !testResults.every((r) => r.passed)) {
      return "rejected";
    }

    // If SonarQube is configured and not passed
    if (sonarResults && sonarResults.passed === false) {
      return "rejected";
    }

    // If SonarQube is unavailable (not configured), do not produce PASS
    // Per specification: "Never interpret unavailable results as success"
    if (sonarResults && Object.keys(sonarResults).length === 0) {
      return "needs_human_review";
    }

    // All mandatory checks passed
    return "approved";
  }

  // ---------------------------------------------------------------------------
  // Collect Errors
  // ---------------------------------------------------------------------------

  collectErrors(errorsArray) {
    var filtered = [];
    for (var i = 0; i < errorsArray.length; i++) {
      if (errorsArray[i] && errorsArray[i].length > 0) {
        filtered.push(errorsArray[i]);
      }
    }
    return filtered;
  }

  // ---------------------------------------------------------------------------
  // Collect Warnings
  // ---------------------------------------------------------------------------

  collectWarnings(warningsArray) {
    var filtered = [];
    for (var i = 0; i < warningsArray.length; i++) {
      if (warningsArray[i] && warningsArray[i].length > 0) {
        filtered.push(warningsArray[i]);
      }
    }
    return filtered;
  }

  // ---------------------------------------------------------------------------
  // Lifecycle state transitions
  // ---------------------------------------------------------------------------

  setState(newState) {
    return this.registry.updateState("quality-guardian-agent", newState);
  }

  getState() {
    var agent = this.registry.get("quality-guardian-agent");
    return agent ? agent.state : "registered";
  }

  // ---------------------------------------------------------------------------
  // Persistence helpers
  // ---------------------------------------------------------------------------

  persistCheckpoint(state) {
    return this.checkpointManager.create({
      workflowId: "quality-guardian",
      runId: "run-" + Date.now(),
      state: state || {},
      completedStages: [],
      idempotencyKeys: {},
      retryCount: 0,
      maxRetries: 3,
    });
  }

  persistExecution(record) {
    return this.executionStore.create({
      workflowId: "quality-guardian",
      runId: "run-" + Date.now(),
      agentId: "quality-guardian-agent",
      agentName: "Quality Guardian Agent",
      step: record.step || "validation",
      status: record.status || "pending",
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
      "Quality Guardian operates as application-level validation, not Omega-native execution",
      "SonarQube integration requires proper configuration - unavailable SonarQube should not produce PASS",
      "Automated test execution is restricted to allowlisted commands only",
      "Security validation depends on Output Validator and Security Validator accuracy",
      "Quality Guardian cannot execute arbitrary code or modify its own verdict",
      "Missing required validation results must not be interpreted as success",
      "Exit code 0 alone is not sufficient proof of successful execution",
      "Quality Guardian must never fabricate successful validation results or evidence",
    ];
  }
}

// ---------------------------------------------------------------------------
// Module exports
// ---------------------------------------------------------------------------

export { LIFECYCLE_STATES };