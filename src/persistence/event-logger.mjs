// Nightshift Sentinel — Milestone 3.2.1: Event Logger
// JSONL event logging for agent workflow execution and lifecycle tracking.
// Supports secret redaction and retrieval by various filters.

import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Module configuration
// ---------------------------------------------------------------------------

const PROJECT_DIR = path.resolve("./");
const STATE_DIR = path.join(PROJECT_DIR, ".omega");
const LOG_DIR = path.join(STATE_DIR, "logs");
const EVENT_LOG_FILE = path.join(LOG_DIR, "execution-events.log");

// Ensure directories exist
if (!fs.existsSync(STATE_DIR)) fs.mkdirSync(STATE_DIR, { recursive: true });
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
if (!fs.existsSync(EVENT_LOG_FILE)) fs.writeFileSync(EVENT_LOG_FILE, "");

// ---------------------------------------------------------------------------
// Event Logger class
// ---------------------------------------------------------------------------

export class EventLogger {
  enabled;

  constructor(config) {
    this.enabled = config && config.enabled !== false;
  }

  // Log an event to the JSONL file
  log(event) {
    if (!this.enabled) return;

    // Redact secrets before logging
    var redactedEvent = this.redactSecretsInEvent(event);

    // Append as JSONL line
    var line = JSON.stringify(redactedEvent);
    try {
      fs.appendFileSync(EVENT_LOG_FILE, line + "\n");
    } catch (e) {
      console.debug("Failed to write event log: " + e);
    }
  }

  // Redact secrets from a string
  redactSecrets(value) {
    if (typeof value !== "string") return value;

    // Replace API keys
    var result = value;
    var secretPatterns = [
      /sk-[a-zA-Z0-9]{40}/g,
      /Bearer [a-zA-Z0-9\-._~/+%]+/g,
      /password=["'][^"']*["']/g,
      /token=["'][^"']*["']/g,
    ];

    for (var i = 0; i < secretPatterns.length; i++) {
      result = result.replace(secretPatterns[i], function (match) {
        // Mask the secret, keeping first and last 4 chars
        if (match.length > 8) {
          var prefix = match.substring(0, 4);
          var suffix = match.substring(match.length - 4);
          var stars = match.substring(4, match.length - 4).replace(/./g, "*");
          return prefix + stars + suffix;
        }
        return match.replace(/./g, "*");
      });
    }
    return result;
  }

  // Redact secrets in an event object recursively
  redactSecretsInEvent(event) {
    if (event === null || event === undefined) return event;

    if (typeof event === "string") {
      return this.redactSecrets(event);
    }

    if (Array.isArray(event)) {
      var result = [];
      for (var i = 0; i < event.length; i++) {
        result[i] = this.redactSecretsInEvent(event[i]);
      }
      return result;
    }

    if (typeof event === "object") {
      var result = {};
      for (var key in event) {
        if (event.hasOwnProperty(key)) {
          var value = event[key];
          // Redact known secret field names
          if (key === "apiKey" || key === "secretKey" || key === "password" || key === "token") {
            result[key] = this.redactSecrets(String(value));
          } else {
            result[key] = this.redactSecretsInEvent(value);
          }
        }
      }
      return result;
    }

    return event;
  }

  // Read all events from the log file
  readAll() {
    var events = [];
    try {
      var content = fs.readFileSync(EVENT_LOG_FILE, "utf8");
      var lines = content.split("\n");
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (line.length === 0) continue;
        try {
          var event = JSON.parse(line);
          events.push(event);
        } catch (e) {
          console.debug("Failed to parse event line: " + e);
        }
      }
    } catch (e) {
      // Log file may not exist yet — that's fine
    }
    return events;
  }

  // Read events by type
  getByType(eventType) {
    var events = [];
    var allEvents = this.readAll();
    for (var i = 0; i < allEvents.length; i++) {
      if (allEvents[i].eventType === eventType) {
        events.push(allEvents[i]);
      }
    }
    return events;
  }

  // Read events for a specific workflow
  getForWorkflow(workflowId) {
    var events = [];
    var allEvents = this.readAll();
    for (var i = 0; i < allEvents.length; i++) {
      if (allEvents[i].workflowId === workflowId) {
        events.push(allEvents[i]);
      }
    }
    return events;
  }

  // Read events for a specific agent
  getForAgent(agentId) {
    var events = [];
    var allEvents = this.readAll();
    for (var i = 0; i < allEvents.length; i++) {
      if (allEvents[i].agentId === agentId) {
        events.push(allEvents[i]);
      }
    }
    return events;
  }

  // Read events for a specific run
  getForRun(runId) {
    var events = [];
    var allEvents = this.readAll();
    for (var i = 0; i < allEvents.length; i++) {
      if (allEvents[i].runId === runId) {
        events.push(allEvents[i]);
      }
    }
    return events;
  }

  // Get the size of the log (number of events)
  size() {
    try {
      var content = fs.readFileSync(EVENT_LOG_FILE, "utf8");
      var lines = content.split("\n");
      var count = 0;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].trim().length > 0) count++;
      }
      return count;
    } catch (e) {
      return 0;
    }
  }
}