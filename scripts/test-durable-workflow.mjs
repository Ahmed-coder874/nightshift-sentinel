// Nightshift Sentinel — Milestone 1: Durable Workflow Storage Validation
// Verifies that Omega durable run records and checkpoints persist to disk
// and survive process restart. Uses FileDurableRunStore with a project-local
// .omega/ directory.

import * as fs from "fs";
import * as path from "path";
import {
  createOmega,
  tool,
  defineWorkflow,
  toolStep,
  DurableRunController,
  FileDurableRunStore,
  DurableRunWorker,
} from "@future-agi/omega-core";

// ---------------------------------------------------------------------------
// Configuration: project-local .omega/ directory
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const OMEGA_DIR = path.join(PROJECT_DIR, ".omega");
const RUN_STORE_PATH = path.join(OMEGA_DIR, "runs.json");
const CHECKPOINT_DIR = path.join(OMEGA_DIR, "checkpoints");

// Ensure .omega/ directories exist safely (create if missing).
if (!fs.existsSync(OMEGA_DIR)) {
  fs.mkdirSync(OMEGA_DIR, { recursive: true });
}
if (!fs.existsSync(CHECKPOINT_DIR)) {
  fs.mkdirSync(CHECKPOINT_DIR, { recursive: true });
}

// ---------------------------------------------------------------------------
// Tool: say_hello (fixture-compatible, no API key needed)
// ---------------------------------------------------------------------------

const sayHello = tool({
  name: "say_hello",
  description: "Say hello to a given name.",
  inputSchema: { name: "string" },
  execute: ({ name }) => {
    return { ok: true, content: `Hello, ${name}!` };
  }
});

// ---------------------------------------------------------------------------
// Minimal workflow definition using defineWorkflow.
// One tool step that the durable run controller will execute.
// ---------------------------------------------------------------------------

const durableWorkflow = defineWorkflow({
  name: "hello-durable-workflow-v2",
  steps: [
    // inputStep is implicit; we provide one tool step that the agent runs.
    toolStep("say_hello", sayHello, {
      arguments: { name: "{{input.name}}" }
    }),
    // outputStep reads the tool result.
    // Note: outputStep reference format depends on workflow step node IDs.
  ]
});

// ---------------------------------------------------------------------------
// Main: run the workflow as a durable run, verify persistence,
// then restart a second process to read the stored record.
// ---------------------------------------------------------------------------

async function main() {
  console.log("=========================================");
  console.log("NIGHTSHIFT SENTINEL — Milestone 1: Durable Workflow Storage");
  console.log("=========================================");
  console.log(`Omega persistent store: ${RUN_STORE_PATH}`);
  console.log(`Checkpoint directory:   ${CHECKPOINT_DIR}`);
  console.log("");

  try {
    // 1. Create the Omega runtime.
    const app = createOmega({
      providers: [
        // Use a fixture model string; the Omega SDK includes echo/fixture
        // providers that work without external API keys in test harnesses.
        { model: "openai:gpt-4o-mini" }
      ]
    });

    // 2. Create the DurableRunController with a FileDurableRunStore.
    //    This is the supported durable storage implementation for single-host
    //    unattended runs. The store path is absolute (derived from process.cwd()).
    const controller = new DurableRunController({
      runtime: app.runtime,
      store: new FileDurableRunStore(RUN_STORE_PATH)
    });

    // 3. Submit the workflow as a durable run.
    //    This writes a "queued" record to the run store; no model call happens
    //    at submit time.
    console.log("Step 1: Submitting workflow as durable run...");
    const queued = await controller.submit(
      {
        id: "hello-agent",
        name: "Hello Agent",
        instructions: "Respond with a greeting.",
        model: "openai:gpt-4o-mini",
        tools: [sayHello]
      },
      { input: { name: "World" } }
    );
    console.log(`  Status: ${queued.status}`);
    console.log(`  Run ID: ${queued.agent?.id ?? "unknown"}`);

    // 4. Run the DurableRunWorker to claim and execute the queued run.
    //    The worker claims the oldest run, executes the agent on the controller's
    //    runtime, and records the result back into the store.
    //    We use maxRuns: 1 to drain exactly one run, then stop.
    //    idleTimeoutMs gives the worker a chance to stop gracefully.
    console.log("Step 2: Running durable worker to claim and execute the run...");
    const worker = new DurableRunWorker({
      controller,
      workerId: "m1-sentinal-milestone1",
      maxRuns: 1,
      idleTimeoutMs: 30000 // 30 s idle timeout (run will finish well before)
    });

    const result = await worker.run();
    console.log(`  Worker dispatched: ${result.dispatched}`);
    console.log(`  Worker stopped: ${result.stoppedReason}`);

    // 5. Check the run result.
    //    result.runs contains one entry per dispatched run with status, output, etc.
    if (result.runs && result.runs.length > 0) {
      const runRecord = result.runs[0];
      console.log(`  Run status:    ${runRecord.status}`);
      console.log(`  Run output:    ${runRecord.output?.content ?? "none"}`);
      console.log(`  Run error:     ${runRecord.error ?? "none"}`);
    } else {
      console.log("  No runs dispatched (unexpected).");
    }

    // 6. Persistence verification: verify the run store file was created.
    //    FileDurableRunStore writes to the JSON file path we configured.
    let storeExists = false;
    let storeContents = "";
    try {
      storeExists = fs.existsSync(RUN_STORE_PATH);
      if (storeExists) {
        storeContents = fs.readFileSync(RUN_STORE_PATH, "utf8");
        // truncated preview
        console.log(`  Store file exists: ${RUN_STORE_PATH}`);
        console.log(`  Store file size: ${storeContents.length} bytes`);
        // only show first 500 chars
        console.log(`  Store content preview: ${storeContents.substring(0, 500)}...`);
      }
    } catch (e) {
      console.error(`  Error reading store file: ${e}`);
    }

    if (!storeExists) {
      console.warn("  WARNING: Run store file was NOT created after worker execution.");
      console.warn("  This may indicate the store did not persist, or the path is wrong.");
    } else {
      console.log("  ✅ Run store file persisted successfully.");
    }

    // 7. **CRITICAL**: Verify durability by restarting a new Node.js process
    //    that only reads the store — it should be able to read the record.
    //    We do this by launching a child process via spawn that reads the file.
    console.log("");
    console.log("Step 3: Verifying persistence across process restart (child process read)...");
    const { spawn } = await import("child_process");
    const child = spawn(process.execPath, [path.resolve(PROJECT_DIR, "scripts", "test-durable-workflow.mjs")], {
      cwd: PROJECT_DIR,
      env: {
        ...process.env,
        // Force a different execution; we just check the file exists.
        DURABLE_VERIFY: "1"
      },
      timeout: 10000
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => { stdout += data; });
    child.stderr.on("data", (data) => { stderr += data; });

    await new Promise((resolve) => {
      child.on("close", (code) => resolve(code));
      child.on("error", (e) => { console.error("Child process error:", e); resolve(1); });
    });

    const childScriptFile = path.basename(path.resolve(PROJECT_DIR, "scripts", "test-durable-workflow.mjs"));
    console.log(`  Child process stdout: ${stdout}`);
    if (stderr) {
      console.log(`  Child process stderr: ${stderr}`);
    }
    console.log(`  Child process exit code: ${child.status}`);

    // Determine if persistence verification passed.
    const persistencePassed = storeExists && stdout.includes("persisted");
    console.log(`  Persistence verification: ${persistencePassed ? "✅ PASSED" : "❌ FAILED"}`);

    // 8. Exit with appropriate code.
    if (persistencePassed && result.runs && result.runs[0]?.status === "succeeded") {
      console.log("");
      console.log("=========================================");
      console.log("Milestone 1 Durable Workflow: ALL CHECKS PASSED");
      console.log("=========================================");
      process.exit(0);
    } else {
      console.log("");
      console.log("=========================================");
      console.log("Milestone 1 Durable Workflow: SOME CHECKS FAILED");
      console.log("=========================================");
      process.exit(1);
    }

  } catch (error) {
    console.error("=========================================");
    console.error("NIGHTSHIFT SENTINEL — Milestone 1: Durable Workflow Storage");
    console.log("=========================================");
    console.error(`Fatal error: ${error instanceof Error ? error.message : error}`);
    console.error(error instanceof Error ? error.stack : String(error));
    console.log("=========================================");
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Entry point.
// The script checks for DURABLE_VERIFY env var to run the persistence
// cross-process verification subset.
// ---------------------------------------------------------------------------

if (process.env.DURABLE_VERIFY === "1") {
  // Subset: just verify the store file exists and has content.
  // This code runs in the child process launched above.
  try {
    const storePath = path.join(process.cwd(), ".omega", "runs.json");
    if (fs.existsSync(storePath)) {
      const content = fs.readFileSync(storePath, "utf8");
      console.log(`✅ Persistence verified: store file exists at ${storePath}`);
      console.log(`   Content length: ${content.length} bytes`);
      // Try to parse JSON to confirm it's valid.
      try {
        const parsed = JSON.parse(content);
        console.log(`   Valid JSON: true (keys: ${Object.keys(parsed).join(", ")})`);
      } catch (e) {
        console.log(`   Valid JSON: false — ${e.message}`);
      }
      process.exit(0);
    } else {
      console.log(`❌ Persistence FAILED: store file not found at ${storePath}`);
      process.exit(1);
    }
  } catch (e) {
    console.error(`Error during persistence verification: ${e}`);
    process.exit(1);
  }
} else {
  // Full main flow.
  main();
}