// Nightshift Sentinel — Milestone 3.2.1: Checkpoint Manager
// Application-level durable checkpoint handling for workflow recovery.
// Persists to .omega/checkpoints/. Does NOT claim Omega-native recovery.

import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");
const CHECKPOINT_DIR = path.join(STATE_DIR, "checkpoints");

// Ensure directories exist
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(CHECKPOINT_DIR)) fs.mkdirSync(CHECKPOINT_DIR, { recursive: true });

// Checkpoint class
class CheckpointManager {
  constructor() {
    this.checkpointDir = CHECKPOINT_DIR;
  }

  // Create a new checkpoint
  create(state) {
    const timestamp = Date.now().toString();
    const filename = "checkpoint-" + timestamp + ".json";
    const filepath = path.join(this.checkpointDir, filename);

    const checkpoint = {
      checkpointId: filename,
      workflowId: state.workflowId || "unknown",
      runId: state.runId || "unknown",
      timestamp: timestamp,
      state: state.state || {},
      completedSteps: state.completedSteps || [],
      idempotencyKeys: state.idempotencyKeys || {},
      retryCount: state.retryCount || 0,
      maxRetries: state.maxRetries || 3,
    };

    // Write checkpoint file atomically (temp + rename)
    const tempPath = filepath + ".tmp";
    try {
      fs.writeFileSync(tempPath, JSON.stringify(checkpoint, null, 2));
      fs.renameSync(tempPath, filepath);
    } catch (e) {
      // If atomic write fails, try direct write
      try {
        fs.writeFileSync(filepath, JSON.stringify(checkpoint, null, 2));
      } catch (e2) {
        return { success: false, error: e2.message };
      }
    }

    return { success: true, filepath: filepath, checkpoint: checkpoint };
  }

  // Validate a checkpoint file
  validate(filepath) {
    if (!fs.existsSync(filepath)) {
      return { success: false, error: "Checkpoint file not found" };
    }

    let content;
    try {
      content = JSON.parse(fs.readFileSync(filepath, "utf8"));
    } catch (e) {
      return { success: false, error: "Invalid JSON: " + e.message };
    }

    // Check required fields
    const requiredFields = ["checkpointId", "workflowId", "runId", "timestamp", "state"];
    for (const field of requiredFields) {
      if (content[field] === undefined) {
        return { success: false, error: "Missing required field: " + field };
      }
    }

    return { success: true, checkpoint: content };
  }

  // Get the checkpoint directory
  getCheckpointDir() {
    return this.checkpointDir;
  }
}

// Export for use by other modules
export { CheckpointManager };