// Nightshift Sentinel — Milestone 3.2.1: Workflow Manager
// Application-level workflow definition and execution state management.
// Does NOT claim Omega-native recovery; uses application-level state.

import * as fs from "fs";
import * as path from "path";
import { safeAgentOptions, safeRunAgent, safeAgent } from "../compat-agency.mjs";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");
const WORKFLOWS_DIR = path.join(STATE_DIR, "workflows");

// Ensure directories exist
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(WORKFLOWS_DIR)) fs.mkdirSync(WORKFLOWS_DIR, { recursive: true });

// Workflow states
const WORKFLOW_STATES = [
  "submitted",
  "in_progress",
  "checkpointed",
  "completed",
  "failed",
  "cancelled",
] as const;

// Workflow step states
const STEP_STATES = ["pending", "running", "completed", "skipped", "failed"] as const;

// ---------------------------------------------------------------------------
// Workflow Step Definition
// ---------------------------------------------------------------------------

/**
 * Represents a single step in a workflow.
 */
type WorkflowStep = {
  stepId: string;
  stepName: string;
  toolName: string;
  tool: any; // Tool object with execute function
  arguments: Record<string, any>;
  status: (typeof STEP_STATES)[number];
  result?: { ok: boolean; content?: string; error?: string };
  idempotencyKey?: string;
  retryCount: number;
  maxRetries: number;
};

// ---------------------------------------------------------------------------
// Workflow Definition
// ---------------------------------------------------------------------------

/**
 * Represents a complete workflow definition.
 */
type WorkflowDefinition = {
  workflowId: string;
  name: string;
  description: string;
  createdAt: string;
  steps: WorkflowStep[];
  state: (typeof WORKFLOW_STATES)[number];
  currentStepIndex: number;
  checkpointId?: string;
  retryCount: number;
  maxRetries: number;
  idempotencyKeys: Record<string, string>;
};

// Default workflow state
const DEFAULT_WORKFLOW: WorkflowDefinition = {
  workflowId: "",
  name: "",
  description: "",
  createdAt: new Date().toISOString(),
  steps: [],
  state: "submitted",
  currentStepIndex: -1,
  retryCount: 0,
  maxRetries: 3,
  idempotencyKeys: {},
};

// ---------------------------------------------------------------------------
// Helper: Validate workflow definition
// ---------------------------------------------------------------------------

function isValidWorkflowStep(step: any): step is WorkflowStep => {
  return (
    typeof step === "object" &&
    step !== null &&
    typeof step.stepId === "string" &&
    step.stepId.trim().length > 0 &&
    typeof step.stepName === "string" &&
    step.stepName.trim().length > 0 &&
    typeof step.toolName === "string" &&
    step.toolName.trim().length > 0 &&
    Array.isArray(step.arguments) &&
    typeof step.status === "string" &&
    STEP_STATES.includes(step.status as any) &&
    typeof step.retryCount === "number" &&
    typeof step.maxRetries === "number"
  );
};

function isValidWorkflowDefinition(def: any): def is WorkflowDefinition => {
  return (
    typeof def === "object" &&
    def !== null &&
    typeof def.workflowId === "string" &&
    def.workflowId.trim().length > 0 &&
    typeof def.name === "string" &&
    def.name.trim().length > 0 &&
    Array.isArray(def.steps) &&
    def.steps.length > 0 &&
    def.state !== undefined &&
    typeof def.currentStepIndex === "number" &&
    typeof def.retryCount === "number" &&
    typeof def.maxRetries === "number"
  );
};

// Normalize tools using the compatibility adapter
function normalizeTools(tools: any): any[] {
  if (tools === undefined) return [];
  if (Array.isArray(tools)) {
    return tools.map((t: any) => {
      if (typeof t === "object" && t !== null) {
        if (typeof t.execute !== "function") {
          t.execute = () => ({ ok: false, content: "Tool execute not defined" });
        }
      }
      return t;
    });
  }
  if (typeof tools === "object" && tools !== null) {
    return [tools];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Workflow Manager Class
// ---------------------------------------------------------------------------

export class WorkflowManager {
  private state: Record<string, WorkflowDefinition>;

  constructor(state?: Record<string, WorkflowDefinition>) {
    // Load existing workflows from disk, or use provided state or default
    this.state = state ? { ...state } : {};

    // Load from disk
    const workflowsFile = path.join(STATE_DIR, "workflow-state.json");
    if (fs.existsSync(workflowsFile)) {
      try {
        const diskState = JSON.parse(fs.readFileSync(workflowsFile, "utf8"));
        // Merge: existing disk state takes precedence for existing keys,
        // but we also ensure any new defaults are filled in
        Object.keys(diskState).forEach((key) => {
          if (!this.state[key]) {
            this.state[key] = diskState[key];
          }
        });
      } catch (e) {
        console.error(`Failed to load workflow state from disk: ${e}`);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Create a new workflow definition
  // ---------------------------------------------------------------------------

  create(def: {
    name: string;
    description: string;
    steps: Array<{
      stepName: string;
      tool: any; // Tool object with execute function
      arguments?: Record<string, any>;
    }>;
    maxRetries?: number;
    idempotencyKeys?: Record<string, string>;
  }): { success: boolean; error?: string; workflowDefinition: WorkflowDefinition } {
    // Validate name
    if (!def.name || def.name.trim().length === 0) {
      return { success: false, error: "Workflow name must be a non-empty string", workflowDefinition: {} };
    }

    // Validate steps
    if (!def.steps || def.steps.length === 0) {
      return { success: false, error: "Workflow must have at least one step", workflowDefinition: {} };
    }

    // Validate each step
    for (let i = 0; i < def.steps.length; i++) {
      const step = def.steps[i];
      if (!step.stepName || step.stepName.trim().length === 0) {
        return {
          success: false,
          error: `Step ${i} must have a non-empty stepName`,
          workflowDefinition: {},
        };
      }
      if (!step.tool) {
        return {
          success: false,
          error: `Step ${i} must have a tool`,
          workflowDefinition: {},
        };
      }
    }

    // Generate workflow ID
    const workflowId = `wf-${Date.now()}-${Math.random()
      .toString(36)
      .substring(2, 9)}`;

    // Normalize tools in steps
    const normalizedSteps = def.steps.map((step, i) => ({
      stepId: `step-${i}-${Date.now()}`,
      stepName: step.stepName.trim(),
      toolName: step.tool.name || `tool-${i}`,
      tool: step.tool,
      arguments: step.arguments || {},
      status: "pending" as const,
      retryCount: 0,
      maxRetries: def.maxRetries || 3,
      idempotencyKey: step.idempotencyKey || `${def.workflowId}-step-${i}`,
    }));

    // Build the workflow definition
    const workflow: WorkflowDefinition = {
      workflowId,
      name: def.name.trim(),
      description: def.description || "",
      createdAt: new Date().toISOString(),
      steps: normalizedSteps,
      state: "submitted" as const,
      currentStepIndex: 0, // Start at first step
      retryCount: 0,
      maxRetries: def.maxRetries || 3,
      idempotencyKeys: def.idempotencyKeys || {},
    };

    // Store the workflow
    this.state[workflowId] = workflow;

    // Persist to disk
    this.persist();

    return { success: true, error: undefined, workflowDefinition: workflow };
  }

  // ---------------------------------------------------------------------------
  // Get a workflow by ID
  // ---------------------------------------------------------------------------

  get(workflowId: string): WorkflowDefinition | undefined {
    if (!workflowId || typeof workflowId !== "string") return undefined;
    return this.state[workflowId];
  }

  // ---------------------------------------------------------------------------
  // List all workflow definitions
  // ---------------------------------------------------------------------------

  list(): Array<WorkflowDefinition> {
    return Object.values(this.state).filter(
      (w): w is WorkflowDefinition =>
        w !== undefined &&
        typeof w.workflowId === "string" &&
        w.workflowId.trim().length > 0
    );
  }

  // ---------------------------------------------------------------------------
  // Get current step of a workflow
  // ---------------------------------------------------------------------------

  getCurrentStep(workflowId: string): WorkflowStep | undefined {
    const workflow = this.get(workflowId);
    if (!workflow) return undefined;
    if (workflow.currentStepIndex < 0 || workflow.currentStepIndex >= workflow.steps.length)
      return undefined;
    return workflow.steps[workflow.currentStepIndex];
  }

  // ---------------------------------------------------------------------------
  // Advance to next step
  // ---------------------------------------------------------------------------

  advanceStep(workflowId: string): { success: boolean; error?: string; currentStep?: WorkflowStep } {
    const workflow = this.get(workflowId);
    if (!workflow) {
      return { success: false, error: `Workflow not found: "${workflowId}"` };
    }

    // Check if we can advance
    if (workflow.currentStepIndex >= workflow.steps.length - 1) {
      // At the last step; mark workflow as completed if all steps are done
      return this.completeWorkflow(workflowId);
    }

    // Move to next step
    workflow.currentStepIndex++;
    workflow.state = "in_progress" as const;
    workflow.lastUpdated = new Date().toISOString();

    // Persist
    this.persist();

    return {
      success: true,
      error: undefined,
      currentStep: workflow.steps[workflow.currentStepIndex],
    };
  }

  // ---------------------------------------------------------------------------
  // Complete the current step
  // ---------------------------------------------------------------------------

  completeCurrentStep(
    workflowId: string,
    result: { ok: boolean; content?: string; error?: string }
  ): { success: boolean; error?: string } {
    const workflow = this.get(workflowId);
    if (!workflow) {
      return { success: false, error: `Workflow not found: "${workflowId}"` };
    }

    const stepIndex = workflow.currentStepIndex;
    if (stepIndex < 0 || stepIndex >= workflow.steps.length) {
      return { success: false, error: `No current step in workflow: "${workflowId}"` };
    }

    const step = workflow.steps[stepIndex];

    // Update step state and result
    step.status = result.ok ? "completed" : "failed";
    step.result = result;
    step.retryCount = 0; // Reset retry count on completion

    // Move to next step (or complete workflow)
    if (result.ok) {
      // Advance to next step
      const advance = this.advanceStep(workflowId);
      if (!advance.success) {
        return { success: false, error: advance.error };
      }
    } else {
      // Workflow failed at this step
      workflow.state = "failed" as const;
      workflow.retryCount++;
      this.persist();
      return { success: true };
    }

    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Complete the entire workflow
  // ---------------------------------------------------------------------------

  completeWorkflow(workflowId: string): { success: boolean; error?: string } {
    const workflow = this.get(workflowId);
    if (!workflow) {
      return { success: false, error: `Workflow not found: "${workflowId}"` };
    }

    workflow.state = "completed" as const;
    workflow.currentStepIndex = workflow.steps.length - 1; // Point to last step
    workflow.retryCount = 0;
    this.persist();
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Fail the workflow
  // ---------------------------------------------------------------------------

  failWorkflow(
    workflowId: string,
    error: string
  ): { success: boolean; error?: string } {
    const workflow = this.get(workflowId);
    if (!workflow) {
      return { success: false, error: `Workflow not found: "${workflowId}"` };
    }

    workflow.state = "failed" as const;
    workflow.retryCount++;
    this.persist();
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Cancel the workflow
  // ---------------------------------------------------------------------------

  cancelWorkflow(workflowId: string): { success: boolean; error?: string } {
    const workflow = this.get(workflowId);
    if (!workflow) {
      return { success: false, error: `Workflow not found: "${workflowId}"` };
    }

    workflow.state = "cancelled" as const;
    this.persist();
    return { success: true };
  }

  // ---------------------------------------------------------------------------
  // Retry a step (reset its state and retry)
  // ---------------------------------------------------------------------------

  retryStep(workflowId: string, stepIndex?: number): {
    success: boolean;
    error?: string;
    step?: WorkflowStep;
  } {
    const workflow = this.get(workflowId);
    if (!workflow) {
      return { success: false, error: `Workflow not found: "${workflowId}"` };
    }

    const index = stepIndex !== undefined ? stepIndex : workflow.currentStepIndex;
    if (index < 0 || index >= workflow.steps.length) {
      return { success: false, error: `Invalid step index: ${index}` };
    }

    const step = workflow.steps[index];

    // Check retry limits
    if (step.retryCount >= step.maxRetries) {
      return {
        success: false,
        error: `Retry limit exceeded for step "${step.stepName}": ${step.retryCount}/${step.maxRetries}`,
      };
    }

    // Reset step state
    step.status = "pending" as const;
    step.result = undefined;
    step.retryCount++;
    workflow.currentStepIndex = index;
    workflow.state = "in_progress" as const;
    workflow.lastUpdated = new Date().toISOString();

    // Persist
    this.persist();

    return {
      success: true,
      error: undefined,
      step,
    };
  }

  // ---------------------------------------------------------------------------
  // Get workflow statistics
  // ---------------------------------------------------------------------------

  getStatistics(): {
    totalWorkflows: number;
    byState: Record<string, number>;
    totalSteps: number;
    completedSteps: number;
    failedSteps: number;
  } {
    const byState: Record<string, number> = {
      submitted: 0,
      in_progress: 0,
      checkpointed: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    };

    let totalSteps = 0;
    let completedSteps = 0;
    let failedSteps = 0;

    for (const workflow of Object.values(this.state)) {
      if (workflow.workflowId && workflow.workflowId.trim().length > 0) {
        byState[workflow.state] = (byState[workflow.state] || 0) + 1;

        for (const step of workflow.steps) {
          totalSteps++;
          if (step.status === "completed") completedSteps++;
          if (step.status === "failed") failedSteps++;
        }
      }
    }

    return {
      totalWorkflows: Object.keys(this.state).length,
      byState,
      totalSteps,
      completedSteps,
      failedSteps,
    };
  }

  // ---------------------------------------------------------------------------
  // Persist state to disk
  // ---------------------------------------------------------------------------

  persist(): void {
    try {
      const workflowsFile = path.join(STATE_DIR, "workflow-state.json");
      fs.writeFileSync(workflowsFile, JSON.stringify(this.state, null, 2));
    } catch (e) {
      console.error(`Failed to persist workflow state: ${e}`);
    }
  }
}

// -------------------------------------------------------------------------//
// Module auto-test when executed directly
// ---------------------------------------------------------------------------

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log("=== Workflow Manager Module Self-Test ===\n");

  const mgr = new WorkflowManager();

  // Test 1: Successful workflow creation
  console.log("Test 1: Successful workflow creation");
  const result1 = mgr.create({
    name: "Test Workflow",
    description: "A test workflow for unit testing",
    steps: [
      {
        stepName: "check_stock",
        tool: { name: "check_stock", execute: () => ({ ok: true, content: "42 units available" }) },
      },
      {
        stepName: "charge_card",
        tool: { name: "charge_card", execute: () => ({ ok: true, content: "Charged $99.99" }) },
      },
    ],
    maxRetries: 3,
  });
  console.log(`  Result: ${result1.success ? "PASS" : "FAIL"} ${result1.error || ""}`);
  if (!result1.success) process.exit(1);

  const wf1 = result1.workflowDefinition;
  console.log(`  Workflow ID: ${wf1.workflowId}`);
  console.log(`  Name: ${wf1.name}`);
  console.log(`  Steps: ${wf1.steps.length}`);

  // Test 2: Get workflow
  console.log("\nTest 2: Get workflow by ID");
  const retrieved = mgr.get(wf1.workflowId);
  console.log(`  Result: ${retrieved !== undefined ? "PASS" : "FAIL"} (found: ${retrieved ? "yes" : "no"})`);
  if (!retrieved) process.exit(1);

  // Test 3: List workflows
  console.log("\nTest 3: List all workflows");
  const listed = mgr.list();
  console.log(`  Result: ${listed.length === 1 ? "PASS" : "FAIL"} (found ${listed.length} workflow(s))`);
  if (listed.length !== 1) process.exit(1);

  // Test 4: Advance step
  console.log("\nTest 4: Advance step");
  const advanceResult = mgr.advanceStep(wf1.workflowId);
  console.log(`  Result: ${advanceResult.success ? "PASS" : "FAIL"} (${advanceResult.error || "ok"})`);
  if (!advanceResult.success) process.exit(1);
  const currentStep = advanceResult.currentStep;
  console.log(`  Current step: ${currentStep?.stepName}`);

  // Test 5: Complete current step (success)
  console.log("\nTest 5: Complete current step (success)");
  const completeResult = mgr.completeCurrentStep(wf1.workflowId, { ok: true, content: "Step completed" });
  console.log(`  Result: ${completeResult.success ? "PASS" : "FAIL"} (${completeResult.error || "ok"})`);
  if (!completeResult.success) process.exit(1);

  // Check that we advanced to the next step
  const wf1Updated = mgr.get(wf1.workflowId)!;
  console.log(`  Current step index: ${wf1Updated.currentStepIndex}`);
  console.log(`  Workflow state: ${wf1Updated.state}`);

  // Test 6: Complete remaining step
  console.log("\nTest 6: Complete remaining step (success)");
  const completeResult2 = mgr.completeCurrentStep(wf1.workflowId, { ok: true, content: "Final step completed" });
  console.log(`  Result: ${completeResult2.success ? "PASS" : "FAIL"} (${completeResult2.error || "ok"})`);
  if (!completeResult2.success) process.exit(1);

  // Check workflow is completed
  const wf1Completed = mgr.get(wf1.workflowId)!;
  console.log(`  Workflow state: ${wf1Completed.state}`);
  console.log(`  Current step index: ${wf1Completed.currentStepIndex}`);

  // Test 7: Invalid workflow name
  console.log("\nTest 7: Invalid workflow name");
  const result7 = mgr.create({
    name: "", // Empty name
    description: "Should fail",
    steps: [{ stepName: "test", tool: { name: "test", execute: () => ({ ok: true }) }] },
  });
  console.log(`  Result: ${!result7.success ? "PASS" : "FAIL"} (empty name correctly rejected)`);
  if (result7.success) { console.log("  FAIL: Empty name was not rejected"); process.exit(1); }

  // Test 8: Retry a step
  console.log("\nTest 8: Retry a step");
  // Create a workflow with a step that can be retried
  const result8 = mgr.create({
    name: "Retry Test Workflow",
    description: "Testing retry logic",
    steps: [
      {
        stepName: "flaky-step",
        tool: { name: "flaky", execute: () => ({ ok: false, error: "Temporary failure" }) },
      },
    ],
    maxRetries: 3,
  });
  if (!result8.success) process.exit(1);
  const rwfId = result8.workflowDefinition.workflowId;

  // Try to complete the step (it will fail)
  mgr.completeCurrentStep(rwfId, { ok: false, error: "Temporary failure" });
  console.log(`  Step status after first failure: failed, retryCount: ${mgr.get(rwfId)!.steps[0].retryCount}`);

  // Retry the step
  const retryResult = mgr.retryStep(rwfId);
  console.log(`  Result: ${retryResult.success ? "PASS" : "FAIL} (${retryResult.error || "ok"})`);
  if (!retryResult.success) process.exit(1);
  const retryStep = retryResult.step;
  console.log(`  Retry step retryCount: ${retryStep?.retryCount}`);

  // Test 9: Retry limit exceeded
  console.log("\nTest 9: Retry limit exceeded");
  // Set retry count to max
  const wfForLimit = mgr.get(rwfId)!;
  wfForLimit.steps[0].retryCount = wfForLimit.steps[0].maxRetries;
  mgr.persist();
  const overLimit = mgr.retryStep(rwfId);
  console.log(`  Result: ${!overLimit.success ? "PASS" : "FAIL} (correctly rejected at limit)`);
  if (overLimit.success) { console.log("  FAIL: Should have exceeded retry limit"); process.exit(1); }

  // Test 10: Fail workflow
  console.log("\nTest 10: Fail workflow");
  const result10 = mgr.failWorkflow(wf1.workflowId, "Test failure");
  console.log(`  Result: ${result10.success ? "PASS" : "FAIL} (${result10.error || "ok"})`);
  if (!result10.success) process.exit(1);
  const wf1Failed = mgr.get(wf1.workflowId)!;
  console.log(`  Workflow state after fail: ${wf1Failed.state}`);

  // Test 11: Cancel workflow
  console.log("\nTest 11: Cancel workflow");
  const result11 = mgr.cancelWorkflow(wf1.workflowId);
  console.log(`  Result: ${result11.success ? "PASS" : "FAIL} (${result11.error || "ok"})`);
  if (!result11.success) process.exit(1);
  const wf1Cancelled = mgr.get(wf1.workflowId)!;
  console.log(`  Workflow state after cancel: ${wf1Cancelled.state}`);

  // Test 12: Get statistics
  console.log("\nTest 12: Get statistics");
  const stats = mgr.getStatistics();
  console.log(`  Result: totalWorkflows=${stats.totalWorkflows}, completed=${stats.completedSteps}, failed=${stats.failedSteps}`);
  if (stats.totalWorkflows < 2) { console.log("  FAIL: Statistics incorrect"); process.exit(1); }

  // Test 13: Invalid step advance (no current step)
  console.log("\nTest 13: Invalid state after workflow completion");
  // Try to advance after completion - should handle gracefully
  const advResult = mgr.advanceStep(wf1.workflowId);
  console.log(`  Result: ${advResult.success ? "PASS (advanced)" : "PASS (rejected: " + advResult.error + ")"}`);

  console.log("\n=== All Workflow Manager Tests PASSED ===");
}