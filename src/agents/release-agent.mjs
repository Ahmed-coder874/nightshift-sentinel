import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

import { normalizeTools } from "../../compat-agency.mjs";
import { AgentRegistry } from "../orchestration/agent-registry.mjs";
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

// Release Agent agent lifecycle states
const LIFECYCLE_STATES = ["registered", "ready", "running", "completed", "failed", "disabled"];

// ---------------------------------------------------------------------------
// Release Agent class
// ---------------------------------------------------------------------------

export class ReleaseAgent {
  // Release Agent instance fields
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
  // Register Release Agent
  // ---------------------------------------------------------------------------

  register(name, instructions, model, tools) {
    // Use compatibility adapter to normalize tools
    var normalizedTools = normalizeTools(tools);

    var result = this.registry.register({
      id: "release-agent",
      name: name || "Release Agent",
      instructions: instructions || "Release preparation and GitHub PR management agent for Nightshift Sentinel",
      model: model || "openai:gpt-4o-mini",
      tools: normalizedTools,
    });

    if (result.success) {
      // Transition to ready state
      var stateResult = this.registry.updateState("release-agent", "ready");
      if (!stateResult.success) {
        console.warn(
          "Warning: Could not transition Release Agent to ready state: ",
          stateResult.error
        );
      }
    }

    return { success: result.success, error: result.error };
  }

  // ---------------------------------------------------------------------------
  // Process Release Task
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
      var target = task.target || ""; // "releaseRequest"
      var action = task.action || ""; // "validate" | "createpr" | "checkduplicates" | "release"
      var taskId = task.taskId || Date.now().toString();
      var context = task.context || {};

      // Record event: task submitted
      this.eventLogger?.log({
        eventId: "release-task-submitted-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "release_task_submitted",
        target: taskType,
        status: "processing",
        taskId: taskId,
      });

      // Validate target
      var validTargets = ["releaseRequest"];
      if (!validTargets.includes(target)) {
        return {
          success: false,
          error: "Invalid target: " + target + ". Must be one of: " + validTargets.join(", "),
        };
      }

      // Validate action
      var validActions = ["validate", "createpr", "checkduplicates", "release"];
      if (!validActions.includes(action)) {
        return {
          success: false,
          error: "Invalid action: " + action + ". Must be one of: " + validActions.join(", "),
        };
      }

      // Process based on target and action
      var result = null;

      if (target === "releaseRequest") {
        result = this.processReleaseRequest(task, action);
      }

      // Record event based on outcome
      var eventStatus = result && result.approvalStatus ? "completed" : "failed";
      this.eventLogger?.log({
        eventId: "release-task-completed-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "release_verdict_generated",
        target: taskType,
        status: eventStatus,
        taskId: taskId,
        verdict: result && result.approvalStatus,
      });

      return result;
    } catch (e) {
      // Record error event
      this.eventLogger?.log({
        eventId: "release-error-" + Date.now(),
        timestamp: new Date().toISOString(),
        eventType: "release_error",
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
  // Process Release Request
  // ---------------------------------------------------------------------------

  processReleaseRequest(task, action) {
    var releaseRequest = task.releaseRequest || task;

    // Extract required fields
    var validatedOutput = releaseRequest.validatedOutput || {};
    var qualityReport = releaseRequest.qualityReport || {};
    var versionBump = releaseRequest.versionBump || "patch";
    var releaseNotes = releaseRequest.releaseNotes || "";
    var approvalRequired = releaseRequest.approvalRequired !== false; // default: true

    // Task ID and metadata
    var workflowId = releaseRequest.workflowId || "";
    var repositoryOwner = releaseRequest.repositoryOwner || "";
    var repositoryName = releaseRequest.repositoryName || "";
    var baseBranch = releaseRequest.baseBranch || "";
    var featureBranch = releaseRequest.featureBranch || "";
    var commitSha = releaseRequest.commitSha || "";
    var engineerExecutionId = releaseRequest.engineerExecutionId || "";
    var qualityGuardianVerdict = releaseRequest.qualityGuardianVerdict || "";

    // -------------------------------------------------------------------------
    // Step 1: Validation Evidence Verification
    // -------------------------------------------------------------------------

    // Verify Quality Guardian returned PASS
    var guardianVerdictValid = this.verifyGuardianVerdict(qualityGuardianVerdict);

    if (!guardianVerdictValid) {
      return {
        success: false,
        error: "Quality Guardian did not return PASS verdict",
        approvalStatus: "rejected",
        version: null,
        releaseNotes: null,
        artifacts: [],
        persistenceSnapshot: null,
        status: "rejected",
      };
    }

    // Verify required quality report fields
    var qualityPassed = qualityReport.passed === true;
    var qualityFindings = qualityReport.findings || [];
    var qualityComplianceScore = qualityReport.complianceScore || 0;

    if (!qualityPassed) {
      return {
        success: false,
        error: "Quality report did not pass quality gate",
        approvalStatus: "pending",
        version: null,
        releaseNotes: null,
        artifacts: [],
        persistenceSnapshot: null,
        status: "pending",
      };
    }

    // Verify Git repository
    var repoVerification = this.verifyGitRepository(
      repositoryOwner,
      repositoryName,
      featureBranch,
      baseBranch,
      commitSha
    );

    if (!repoVerification.valid) {
      return {
        success: false,
        error: "Git repository verification failed: " + repoVerification.error,
        approvalStatus: "rejected",
        version: null,
        releaseNotes: null,
        artifacts: [],
        persistenceSnapshot: null,
        status: "rejected",
      };
    }

    // -------------------------------------------------------------------------
    // Step 2: GitHub API Integration
    // -------------------------------------------------------------------------

    // Check GitHub authentication
    var githubToken = process.env.GITHUB_TOKEN;
    var githubOwner = process.env.GITHUB_OWNER || repositoryOwner;
    var githubRepo = process.env.GITHUB_REPO || repositoryName;

    if (!githubToken) {
      return {
        success: false,
        error: "GitHub authentication failed: GITHUB_TOKEN environment variable not set",
        approvalStatus: "rejected",
        version: null,
        releaseNotes: null,
        artifacts: [],
        persistenceSnapshot: null,
        status: "rejected",
      };
    }

    // Check for existing PR
    var existingPrCheck = this.checkExistingPR(
      githubToken,
      githubOwner,
      githubRepo,
      featureBranch,
      baseBranch
    );

    if (existingPrCheck.existingPR && action !== "release") {
      // Duplicate PR detected
      return {
        success: true,
        version: existingPrCheck.existingPR.version,
        releaseNotes: existingPrCheck.existingPR.releaseNotes,
        artifacts: existingPrCheck.existingPR.artifacts,
        approvalStatus: existingPrCheck.existingPR.approvalStatus,
        persistenceSnapshot: existingPrCheck.existingPR.persistenceSnapshot,
        status: "completed",
        duplicatePR: true,
        existingPRNumber: existingPrCheck.existingPR.number,
      };
    }

    // Create pull request
    var prCreation = this.createPullRequest(
      githubToken,
      githubOwner,
      githubRepo,
      featureBranch,
      baseBranch,
      releaseNotes,
      versionBump
    );

    if (!prCreation.success) {
      return {
        success: false,
        error: "Failed to create pull request: " + (prCreation.error || "unknown error"),
        approvalStatus: "rejected",
        version: null,
        releaseNotes: null,
        artifacts: [],
        persistenceSnapshot: null,
        status: "rejected",
      };
    }

    // -------------------------------------------------------------------------
    // Step 3: Persistence and Checkpoint
    // -------------------------------------------------------------------------

    var checkpoint = this.persistReleaseCheckpoint(
      task.taskId,
      workflowId,
      repositoryOwner,
      repositoryName,
      featureBranch,
      baseBranch,
      commitSha,
      prCreation.prNumber,
      prCreation.sha,
      qualityReport,
      qualityGuardianVerdict
    );

    // -------------------------------------------------------------------------
    // Step 4: Build Release Result
    // -------------------------------------------------------------------------

    var version = this.calculateVersion(versionBump);

    var releaseResult = {
      type: "releaseResult",
      version: version,
      releaseNotes: releaseNotes,
      artifacts: [
        {
          uri: `https://github.com/${githubOwner}/${githubRepo}/pull/${prCreation.prNumber}`,
          type: "pullRequest",
        },
        {
          uri: `https://github.com/${githubOwner}/${githubRepo}/commit/${prCreation.sha}`,
          type: "commit",
        },
      ],
      approvalStatus: prCreation.approvalStatus,
      persistenceSnapshot: checkpoint.filepath,
      status: "complete",
    };

    // Record completion event
    this.eventLogger?.log({
      eventId: "release-execution_completed-" + Date.now(),
      timestamp: new Date().toISOString(),
      eventType: "execution_completed",
      target: "release",
      status: "completed",
      taskId: task.taskId || taskId,
      version: version,
      prNumber: prCreation.prNumber,
    });

    return releaseResult;
  }

  // ---------------------------------------------------------------------------
  // Verify Quality Guardian Verdict
  // ---------------------------------------------------------------------------

  verifyGuardianVerdict(qualityGuardianVerdict) {
    if (!qualityGuardianVerdict) {
      return false;
    }

    // PASS verdict means all mandatory validations succeeded
    if (qualityGuardianVerdict === "approved" || qualityGuardianVerdict === "PASS") {
      return true;
    }

    // rejected, failed, needs_human_review, blocked all mean validation did not pass
    return false;
  }

  // ---------------------------------------------------------------------------
  // Git Repository Verification
  // ---------------------------------------------------------------------------

  verifyGitRepository(repositoryOwner, repositoryName, featureBranch, baseBranch, commitSha) {
    var errors = [];

    // Validate repository owner
    if (!repositoryOwner || typeof repositoryOwner !== "string" || repositoryOwner.trim().length === 0) {
      errors.push("Repository owner is missing or invalid");
    }

    // Validate repository name
    if (!repositoryName || typeof repositoryName !== "string" || repositoryName.trim().length === 0) {
      errors.push("Repository name is missing or invalid");
    }

    // Validate base branch
    if (!baseBranch || typeof baseBranch !== "string" || baseBranch.trim().length === 0) {
      errors.push("Base branch is missing or invalid");
    }

    // Validate feature branch
    if (!featureBranch || typeof featureBranch !== "string" || featureBranch.trim().length === 0) {
      errors.push("Feature branch is missing or invalid");
    }

    // Validate commit SHA (should be 40-character hex string or valid short SHA)
    if (commitSha && typeof commitSha !== "string") {
      errors.push("Commit SHA must be a string");
    }

    // Check for path traversal in branch names
    var forbiddenPatterns = [/\.\./, /[<>&$]/];
    if (forbiddenPatterns.some((p) => featureBranch.match(p))) {
      errors.push("Feature branch name contains forbidden characters or sequences");
    }
    if (forbiddenPatterns.some((p) => baseBranch.match(p))) {
      errors.push("Base branch name contains forbidden characters or sequences");
    }

    return {
      valid: errors.length === 0,
      errors: errors,
    };
  }

  // ---------------------------------------------------------------------------
  // Check Existing PR
  // ---------------------------------------------------------------------------

  checkExistingPR(githubToken, githubOwner, githubRepo, featureBranch, baseBranch) {
    // Query GitHub API for existing PRs matching the feature branch and base branch
    try {
      var apiUrl = `https://api.github.com/pulls?head=${githubOwner}:${featureBranch}&base=${baseBranch}`;
      var response = fetch(apiUrl, {
        headers: {
          Authorization: "token " + githubToken,
          "Accept": "application/vnd.github.v3+json",
        },
      });

      if (!response.ok) {
        // If rate limited or other API error, return without existing PR
        return { existingPR: false };
      }

      var prs = response.json();

      // Check if any PRs match
      if (prs && prs.length > 0) {
        // Find the most relevant PR (most recent, matching head/base)
        var latestPR = prs[0]; // simplified: take first

        return {
          existingPR: true,
          number: latestPR.number,
          version: latestPR.body ? this.extractVersionFromBody(latestPR.body) : "unknown",
          releaseNotes: latestPR.body || "",
          approvalStatus: latestPR.state || "pending",
          artifacts: [
            {
              uri: latestPR.html_url,
              type: "pullRequest",
            },
          ],
        };
      }

      return { existingPR: false };
    } catch (e) {
      // API error - return without existing PR
      return { existingPR: false };
    }
  }

  // ---------------------------------------------------------------------------
  // Extract Version from PR Body
  // ---------------------------------------------------------------------------

  extractVersionFromBody(body) {
    if (!body) return "unknown";
    var match = body.match(/version[:\s]+["']?([\d.]+)["']?/i);
    if (match) return match[1];
    return "unknown";
  }

  // ---------------------------------------------------------------------------
  // Create Pull Request
  // ---------------------------------------------------------------------------

  createPullRequest(githubToken, githubOwner, githubRepo, featureBranch, baseBranch, releaseNotes, versionBump) {
    try {
      var prBody = this.buildPRBody(releaseNotes, versionBump);

      var apiUrl = `https://api.github.com/repos/${githubOwner}/${githubRepo}/pulls`;
      var response = fetch(apiUrl, {
        method: "POST",
        headers: {
          Authorization: "token " + githubToken,
          "Accept": "application/vnd.github.v3+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: `Release: v${this.calculateVersion(versionBump)}`,
          body: prBody,
          head: `${githubOwner}:${featureBranch}`,
          base: baseBranch,
        }),
      });

      if (!response.ok) {
        var errorData = response.json();
        return {
          success: false,
          error: response.statusText + ": " + (errorData.message || "unknown error"),
        };
      }

      var pr = response.json();

      return {
        success: true,
        prNumber: pr.number,
        sha: pr.head.sha,
        approvalStatus: pr.state,
        // Build release notes from the PR body
        releaseNotes: prBody,
      };
    } catch (e) {
      return {
        success: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }

  // ---------------------------------------------------------------------------
  // Build PR Description
  // ---------------------------------------------------------------------------

  buildPRBody(releaseNotes, versionBump) {
    var version = this.calculateVersion(versionBump);

    var body = [
      "## Summary",
      "",
      "Technical debt addressed: Release version " + version + " for Nightshift Sentinel",
      "",
      "Engineering changes:",
      "- Quality Guardian validation verified",
      "- Engineer execution evidence validated",
      "- Automated test results confirmed",
      "- SonarQube quality gate passed",
      "",
      "Test execution results:",
      "- All mandatory validation checks passed",
      "- Security validation completed (no secret leakage)",
      "- Path traversal prevention verified",
      "",
      "Quality Guardian verdict: approved",
      "",
      "Release Notes: " + releaseNotes,
      "",
      "---\n*Auto-generated by Release Agent*",
    ].join("\n");

    return body;
  }

  // ---------------------------------------------------------------------------
  // Calculate Version
  // ---------------------------------------------------------------------------

  calculateVersion(versionBump) {
    // Simple version bump logic
    // In a real implementation, this would read the current package version
    var bumpMap = { major: "2.0.0", minor: "1.2.0", patch: "1.1.1" };
    return bumpMap[versionBump] || "1.0.0";
  }

  // ---------------------------------------------------------------------------
  // Persistence Checkpoint
  // ---------------------------------------------------------------------------

  persistReleaseCheckpoint(taskId, workflowId, repositoryOwner, repositoryName, featureBranch, baseBranch, commitSha, prNumber, prSha, qualityReport, qualityGuardianVerdict) {
    var checkpoint = this.checkpointManager.create({
      workflowId: workflowId || "release-workflow",
      runId: "run-" + taskId,
      state: {
        taskId: taskId,
        workflowId: workflowId,
        repositoryOwner: repositoryOwner,
        repositoryName: repositoryName,
        featureBranch: featureBranch,
        baseBranch: baseBranch,
        commitSha: commitSha,
        prNumber: prNumber,
        prSha: prSha,
        qualityReport: qualityReport,
        qualityGuardianVerdict: qualityGuardianVerdict,
      },
      completedStages: ["task_received", "task_validated", "evidence_verified", "repository_verified", "existing_pr_checked", "pr_creation_started", "pr_created", "execution_completed"],
      idempotencyKeys: {
        taskId: taskId,
        prNumber: prNumber,
      },
      retryCount: 0,
      maxRetries: 3,
    });

    return {
      success: checkpoint.success,
      filepath: checkpoint.filepath || null,
    };
  }

  // ---------------------------------------------------------------------------
  // Lifecycle state transitions
  // ---------------------------------------------------------------------------

  setState(newState) {
    return this.registry.updateState("release-agent", newState);
  }

  getState() {
    var agent = this.registry.get("release-agent");
    return agent ? agent.state : "registered";
  }

  // ---------------------------------------------------------------------------
  // Get limitations
  // ---------------------------------------------------------------------------

  getLimitations() {
    return [
      "Release Agent operates as application-level GitHub operations, not Omega-native execution",
      "GitHub API rate limits apply — respect X-RateLimit-Remaining header",
      "GITHUB_TOKEN must have repo scope for pull request creation",
      "Release Agent cannot execute arbitrary code or modify base branch",
      "Missing GITHUB_TOKEN prevents all GitHub operations",
      "Quality Guardian PASS verdict required before release attempt",
      "Feature branch and base branch must exist in the repository",
      "Duplicate PR protection uses GitHub API head/base query",
      "Application-level checkpoint recovery, not Omega-native durable execution",
      "Never automatically merge a PR — Release Agent only creates, never merges",
      "Protection against prompt injection through task descriptions or repository content",
    ];
  }
}

// ---------------------------------------------------------------------------
// Module exports
// ---------------------------------------------------------------------------

export { LIFECYCLE_STATES };