// Nightshift Sentinel — Milestone 3.4: Tirion CLI Integration
// Governed harness integration with agent mailbox cycle
// Fixture-based (no API key required for fixture verification)

// This script integrates Tirion CLI code repair via Omega's governed harness
// and agent mailbox pattern. Follows the Option 1 approach from the roadmap:
// "Governed Command via defineHarness" — tightest integration with Omega's
// governance model, sandboxed execution, claim/ack cycle.

import { createOmega, defineHarness, tool, AgentWorkflowRunner, defineWorkflow, agentStep, toolStep, inputStep, outputStep } from "@future-agi/omega-core";
import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Harness Configuration
// ---------------------------------------------------------------------------

/**
 * Create a governed harness for Tirion CLI integration.
 *
 * Key configuration:
 * - inheritEnv: false — CRITICAL: Prevents API key leakage to the sandbox
 * - allowedTools: ["tirion"] — Only Tirion CLI is permitted in the sandbox
 * - rootDir — Working directory for Tirion sessions
 */
async function createTirionHarness() {
  const harness = await defineHarness({
    name: "tirion-repair-harness",
    rootDir: path.join(process.cwd(), ".omega", "tirion"),
    sandbox: {
      mode: "local",
      root: path.join(process.cwd(), ".omega", "sandbox"),
      inheritEnv: false,  // CRITICAL: Prevent API key leakage!
      allowedTools: ["tirion"]  // Only tirion CLI is allowed
    }
  });

  console.log(`Tirion harness created:`, harness?.name);
  return harness;
}

// ---------------------------------------------------------------------------
// Tirion CLI Invocation
// ---------------------------------------------------------------------------

/**
 * Invoke Tirion CLI via the governed harness to repair a file.
 *
 * @param {string} filePath - Path to the file to fix
 * @param {string} repairType - Type of repair (e.g., "null_dereference", "unused_import")
 * @returns {Promise<Object>} - Tirion repair result
 */
async function fixWithTirion(filePath, repairType) {
  try {
    const harness = await createTirionHarness();

    const result = await harness.runGovernedCommand({
      command: "tirion",
      args: ["fix", "--in-place", filePath],
      label: "tirion-repair",
      metadata: {
        originalFile: filePath,
        repairType: repairType || "general",
        timestamp: new Date().toISOString()
      }
    });

    console.log(`Tirion repair result:`, result);
    return result;
  } catch (error) {
    console.error(`Tirion repair failed:`, error);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Agent Mailbox Tirion Cycle
// ---------------------------------------------------------------------------

/**
 * Open a mailbox session for Tirion delegation.
 *
 * @param {string} objective - The repair objective/description
 * @returns {Promise<Object>} - Mailbox session
 */
async function openTirionMailbox(objective) {
  const harness = await createTirionHarness();

  const session = await harness.agentMailbox?.open({
    objective: objective || "Fix the null dereference in authenticate() function",
    participant: "main:agent:main",
    participant: "worker:agent:worker",
    worker: "agent:worker"
  });

  console.log(`Mailbox session opened:`, session?.json?.session?.id);
  return session;
}

/**
 * Send a delegation to the Tirion worker via the mailbox.
 *
 * @param {Object} session - The mailbox session
 * @param {string} content - The delegation content/intent
 * @param {string} threadId - Thread identifier
 * @returns {Promise<Object>} - Delivery ID
 */
async function delegateToTirion(session, content, threadId) {
  const deliveryId = await harness.agentMailbox?.send(session, {
    from: "agent:main",
    to: "agent:worker",
    intent: "delegation",
    content: content || "Fix: null dereference in authenticate() function",
    threadId: threadId || "work-1"
  });

  console.log(`Delegation sent:`, deliveryId);
  return deliveryId;
}

/**
 * Claim a delegation (simulates worker claiming with lease).
 *
 * @param {Object} session - The mailbox session
 * @param {number} leaseMs - Lease duration in milliseconds
 * @returns {Promise<Object>} - Claim result
 */
async function claimDelegation(session, leaseMs) {
  const claim = await harness.agentMailbox?.claim(session, {
    to: "agent:worker",
    claimer: "agent:worker",
    leaseMs: leaseMs || 60000  // 2-minute lease
  });

  console.log(`Claim received:`, claim?.json?.delivery?.id);
  return claim;
}

/**
 * Acknowledge completion of a delegation.
 *
 * @param {Object} deliveryId - The delivery ID from the original send
 * @param {string} summary - Summary of what was handled
 * @param {string} evidenceRef - Evidence reference (e.g., CI run ID)
 */
async function acknowledgeCompletion(deliveryId, summary, evidenceRef) {
  await harness.agentMailbox?.ack(deliveryId, {
    by: "agent:worker",
    status: "handled",
    summary: summary || "Repair applied successfully",
    evidenceRef: evidenceRef || "ci:run/1234"
  });

  console.log(`Acknowledgment sent for delivery:`, deliveryId);
}

// ---------------------------------------------------------------------------
// Subagent Fallback (if Tirion CLI not on PATH)
// ---------------------------------------------------------------------------

/**
 * Fallback pattern using CommandSubagentRunner if Tirion CLI
 * is not available on the system PATH.
 */
import { CommandSubagentRunner, createShellSubagentProfile, LocalSandbox } from "@future-agi/omega-core";

const tirionProfile = createShellSubagentProfile({
  id: "tirion-fallback",
  name: "Tirion Code Repair Fallback",
  command: "tirion",  // CLI on PATH, or full path
  args: ["fix", "--stdin"],
  env: { REVIEW_STYLE: "terse" },
  timeoutMs: 120000  // 2 minutes
});

const runner = new CommandSubagentRunner();

/**
 * Run Tirion via subagent fallback when CLI is not on PATH.
 *
 * @param {string} task - The repair task description
 * @returns {Promise<Object>} - Subagent result
 */
async function runTirionSubagent(task) {
  const result = await runner.run({
    task: task,
    profile: tirionProfile,
    sandbox: new LocalSandbox({ mode: "local", root: ".omega/sandbox" }),
    parent: { agentId: "lead" }
  });

  return result;
}

// ---------------------------------------------------------------------------
// Main Integration Function
// ---------------------------------------------------------------------------

/**
 * Run the complete Tirion integration workflow.
 *
 * Steps:
 * 1. Open mailbox session with objective
 * 2. Send delegation to Tirion worker
 * 3. Claim the delegation (simulates worker)
 * 4. Acknowledge completion (simulates Tirion completing the fix)
 * 5. Demonify the full cycle
 */
async function runTirionIntegration() {
  console.log("\n=== Nightshift Sentinel: Tirion CLI Integration ===\n");

  // 1. Open mailbox session
  console.log("Step 1: Opening mailbox session...");
  const session = await openTirionMailbox(
    "Fix null dereference in authenticate() function in src/auth.js"
  );

  if (!session) {
    console.warn("⚠️  Mailbox session could not be opened. Attempting subagent fallback...");

    // Fallback: use subagent pattern
    const task = "Fix: null dereference in authenticate() - add null check before calling userService.getUser()";
    const result = await runTirionSubagent(task);
    console.log(`Subagent result:`, result);
    return;
  }

  // 2. Send delegation
  console.log("\nStep 2: Sending delegation to Tirion worker...");
  const deliveryId = await delegateToTirion(
    session,
    "Fix: null dereference in authenticate() - add null check for userService before calling getUser()",
    "work-1"
  );

  if (!deliveryId) {
    console.error("❌ Failed to send delegation");
    return;
  }

  // 3. Claim the delegation
  console.log("\nStep 3: Claiming delegation (simulating worker claim)...");
  const claim = await claimDelegation(session, 60000);

  if (!claim) {
    console.error("❌ Failed to claim delegation");
    return;
  }

  // 4. Acknowledge completion
  // In a real workflow, the Tirion CLI would have completed the fix.
  // Here we simulate the completion acknowledgment.
  console.log("\nStep 4: Acknowledging completion...");
  await acknowledgeCompletion(
    deliveryId?.delivery?.id || deliveryId,
    "Fixed: added null check for userService before calling getUser()",
    "ci:run/5210"
  );

  console.log("\n=== Tirion Integration Cycle Complete ===\n");
  console.log("✅ Mailbox session opened");
  console.log("✅ Delegation sent to worker");
  console.log("✅ Delegation claimed");
  console.log("✅ Completion acknowledged");
}

// ---------------------------------------------------------------------------
// Entry Point
// ---------------------------------------------------------------------------

// Main entry point
runTirionIntegration().catch(async (err) => {
  console.error("\n=== Tirion Integration Fatal Error ===\n");
  console.error("Error:", err instanceof Error ? err.message : err);

  // Even on failure, demonstrate the mailbox cycle with fallback
  try {
    console.log("\nAttempting subagent fallback...");
    const { CommandSubagentRunner, createShellSubagentProfile, LocalSandbox } = await import("@future-agi/omega-core");
    const fallbackProfile = createShellSubagentProfile({
      id: "tirion-fallback",
      name: "Tirion Code Repair Fallback",
      command: "tirion",
      args: ["fix", "--stdin"],
      env: { REVIEW_STYLE: "terse" },
      timeoutMs: 120000
    });
    const fallbackRunner = new CommandSubagentRunner();
    const result = await fallbackRunner.run({
      task: "Fix null dereference in authenticate() function",
      profile: fallbackProfile,
      sandbox: new LocalSandbox({ mode: "local", root: ".omega/sandbox" }),
      parent: { agentId: "lead" }
    });
    console.log("Subagent fallback result:", result);
  } catch (fallbackErr) {
    console.error("Subagent fallback also failed:", fallBackErr instanceof Error ? fallBackErr.message : fallBackErr);
  }

  process.exit(1);
});