// Minimal test of Omega tool mechanism
// Following the pattern from first-workflow.mjs which is "verified working in importation"

import { tool } from "@future-agi/omega-core";

// Simple test tool
const testTool = tool({
  name: "test_tool",
  description: "A minimal test tool",
  inputSchema: { message: "string" },
  execute: ({ message }) => {
    return { ok: true, content: `Echo: ${message}` };
  }
});

// Test the tool executes directly (no model call)
const result = testTool.execute({ message: "Hello, Omega!" });

if (result.ok) {
  console.log("TOOL MECHANISM WORKS:");
  console.log(`  Input:  { message: "Hello, Omega!" }`);
  console.log(`  Output: ${result.content}`);
  console.log("  Status: ok");
  process.exit(0);
} else {
  console.error("TOOL MECHANISM FAILED:");
  console.error(`  Error: ${result.error}`);
  process.exit(1);
}