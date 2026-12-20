// Nightshift Sentinel — Milestone 3.2.1: Execution Store
// Application-level execution store for workflow metadata and results.
// Uses .omega/ directory. Does NOT directly modify Omega's encrypted runs.json.
// Keeps application-owned persistence separate from Omega-owned persistence.

import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");
const EXECUTION_DIR = path.join(STATE_DIR, "execution");

// Ensure directories exist
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(EXECUTION_DIR)) fs.mkdirSync(EXECUTION_DIR, { recursive: true });

// Execution record schema (JavaScript object — Node.js v24 ESM compatible)
const ExecutionRecord = {
  recordId: "",
  workflowId: "",
  runId: "",
  agentId: "",
  agentName: "",
  step: "",
  status: "pending",
  output: undefined,
  error: undefined,
  timestamp: "",
  retryCount: 0,
  maxRetries: 3,
  startedAt: undefined,
  completedAt: undefined,
};

// Default execution record
const DEFAULT_EXECUTION_RECORD = {
  recordId: "",
  workflowId: "",
  runId: "",
  agentId: "",
  agentName: "",
  step: "",
  status: "pending",
  timestamp: new Date().toISOString(),
  retryCount: 0,
  maxRetries: 3,
};

// Execution record file pattern
const RECORD_PATTERN = /^record-\d+-\d+\.json$/;

// ---------------------------------------------------------------------------
// Execution Store Class
// ---------------------------------------------------------------------------

export class ExecutionStore {
  constructor(state) {
    // Load existing records from disk
    this.state = state || {};

    // Load from disk
    this.loadFromDisk();
  }

  // Load records from disk
  loadFromDisk() {
    try {
      // Read all files in the execution directory
      var files = fs.readdirSync(EXECUTION_DIR).filter(function (f) {
        return RECORD_PATTERN.test(f);
      });

      for (var i = 0; i < files.length; i++) {
        try {
          var filePath = path.join(EXECUTION_DIR, files[i]);
          var content = JSON.parse(fs.readFileSync(filePath, "utf8"));

          // Validate that it has the required fields
          if (content.recordId && content.workflowId) {
            this.state[content.recordId] = content;
          } else {
            console.warn("Execution record file " + files[i] + " missing required fields, skipping");
          }
        } catch (e) {
          console.warn("Failed to load execution record file " + files[i] + ": " + e);
        }
      }
    } catch (e) {
      // Directory may not have any files yet — that's fine
      console.debug("Execution store directory read: " + e.message);
    }
  }

  // Create a new execution record
  create(record) {
    try {
      // Generate record ID
      var recordId = "record-" + Date.now() + "-" + Math.random()
        .toString(36)
        .substring(2, 8);

      // Build the execution record
      var rec = {
        recordId: recordId,
        workflowId: record.workflowId,
        runId: record.runId,
        agentId: record.agentId,
        agentName: record.agentName || "unknown",
        step: record.step || "unknown step",
        status: record.status || "pending",
        timestamp: new Date().toISOString(),
        retryCount: 0,
        maxRetries: 3,
      };

      // Store in memory
      this.state[recordId] = rec;

      // Persist to disk atomically
      var fileName = recordId + ".json";
      var filePath = path.join(EXECUTION_DIR, fileName);
      var tmpPath = path.join(EXECUTION_DIR, fileName + ".tmp");

      // Write to temp file
      fs.writeFileSync(tmpPath, JSON.stringify(rec, null, 2));

      // Atomically rename
      fs.renameSync(tmpPath, filePath);

      return {
        success: true,
        error: undefined,
        recordId: recordId,
      };
    } catch (e) {
      console.error("Execution record creation error: " + (e.message || "Unknown error"));
      return {
        success: false,
        error: e.message || "Unknown execution record creation error",
      };
    }
  }

  // Get a record by ID
  get(recordId) {
    if (!recordId) return undefined;
    return this.state[recordId];
  }

  // List all records
  list() {
    return Object.values(this.state).filter(
      function (rec) {
        return rec !== undefined &&
          typeof rec.recordId === "string" &&
          rec.recordId.trim().length > 0;
      }
    );
  }

  // Update an existing record
  update(record) {
    if (!record.recordId) {
      return { success: false, error: "Record ID is required" };
    }

    var rec = this.state[record.recordId];
    if (!rec) {
      return { success: false, error: "Record not found: \"" + record.recordId + "\"" };
    }

    // Update fields if provided
    if (record.status !== undefined) rec.status = record.status;
    if (record.output !== undefined) rec.output = record.output;
    if (record.error !== undefined) rec.error = record.error;
    if (record.retryCount !== undefined) rec.retryCount = record.retryCount;
    if (record.status === "completed" || record.status === "failed") {
      rec.completedAt = new Date().toISOString();
    }
    if (record.status === "running" && !rec.startedAt) {
      rec.startedAt = new Date().toISOString();
    }

    // Persist to disk
    this.persist();

    return { success: true, error: undefined };
  }

  // Get records for a specific workflow
  getForWorkflow(workflowId) {
    if (!workflowId) return [];

    return Object.values(this.state).filter(
      function (rec) {
        return rec.workflowId === workflowId &&
          typeof rec.recordId === "string" &&
          rec.recordId.trim().length > 0;
      }
    );
  }

  // Get records for a specific agent
  getForAgent(agentId) {
    if (!agentId) return [];

    return Object.values(this.state).filter(
      function (rec) {
        return rec.agentId === agentId &&
          typeof rec.recordId === "string" &&
          rec.recordId.trim().length > 0;
      }
    );
  }

  // Validate record schema
  validate(recordId) {
    var errors = [];
    var rec = this.get(recordId);

    if (!rec) {
      return { valid: false, errors: ["Record not found"] };
    }

    // Check required fields
    if (typeof rec.recordId !== "string" || rec.recordId.trim().length === 0) {
      errors.push("recordId must be a non-empty string");
    }
    if (typeof rec.workflowId !== "string" || rec.workflowId.trim().length === 0) {
      errors.push("workflowId must be a non-empty string");
    }
    if (typeof rec.runId !== "string" || rec.runId.trim().length === 0) {
      errors.push("runId must be a non-empty string");
    }
    if (typeof rec.agentId !== "string" || rec.agentId.trim().length === 0) {
      errors.push("agentId must be a non-empty string");
    }
    if (typeof rec.agentName !== "string") {
      errors.push("agentName must be a string");
    }
    if (typeof rec.step !== "string") {
      errors.push("step must be a string");
    }
    var validStatuses = {
      pending: true,
      running: true,
      completed: true,
      failed: true,
      cancelled: true,
    };
    if (!validStatuses[rec.status]) {
      errors.push("status must be one of: " + Object.keys(validStatuses).join(", "));
    }
    if (typeof rec.timestamp !== "string") {
      errors.push("timestamp must be a string");
    }
    if (typeof rec.retryCount !== "number") {
      errors.push("retryCount must be a number");
    }
    if (typeof rec.maxRetries !== "number") {
      errors.push("maxRetries must be a number");
    }

    return {
      valid: errors.length === 0,
      errors: errors,
    };
  }

  // Persist state to disk
  persist() {
    try {
      // Write each record in state to disk
      for (var recordId in this.state) {
        var rec = this.state[recordId];
        var filePath = path.join(EXECUTION_DIR, recordId + ".json");
        var tmpPath = path.join(EXECUTION_DIR, recordId + ".json.tmp");

        // Write to temp file atomically
        fs.writeFileSync(tmpPath, JSON.stringify(rec, null, 2));
        fs.renameSync(tmpPath, filePath);
      }
    } catch (e) {
      console.error("Failed to persist execution store: " + e);
    }
  }

  // Get execution statistics
  getStatistics() {
    var byStatus = {
      pending: 0,
      running: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    };

    var byWorkflow = {};
    var totalRetries = 0;
    var count = 0;

    for (var rec of Object.values(this.state)) {
      if (byStatus[rec.status] !== undefined) {
        byStatus[rec.status]++;
      }
      if (rec.workflowId) {
        byWorkflow[rec.workflowId] = (byWorkflow[rec.workflowId] || 0) + 1;
      }
      totalRetries += rec.retryCount;
      count++;
    }

    return {
      totalRecords: count,
      byStatus: byStatus,
      byWorkflow: byWorkflow,
      averageRetryCount: count > 0 ? totalRetries / count : 0,
    };
  }
}