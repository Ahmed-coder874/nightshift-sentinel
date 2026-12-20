// Verification subset for Milestone 2 crash recovery
// Runs in a child process to verify persistence

import * as fs from "fs";
import * as path from "path";

const PROJ_DIR = process.cwd();
const OMEGA_DIR = path.join(PROJ_DIR, ".omega");
const STATE_PATH = path.join(OMEGA_DIR, "checkpoints", "execution-state.json");

console.log("=== Cross-Process Persistence Verification ===");
console.log(`Omega directory: ${OMEGA_DIR}`);

try {
  // Check runs.json
  const runsPath = path.join(OMEGA_DIR, "runs.json");
  const runsExists = fs.existsSync(runsPath);
  console.log(`runs.json exists: ${runsExists}`);

  // Check execution-state.json
  const stateExists = fs.existsSync(STATE_PATH);
  console.log(`execution-state.json exists: ${stateExists}`);

  if (stateExists) {
    const state = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
    console.log(`Execution state:`);
    console.log(`  checkStock: ${state.checkStock}`);
    console.log(`  chargeCard: ${state.chargeCard}`);
    console.log(`  courierBooked: ${state.courierBooked}`);

    // Verify idempotency expectations
    const expectations = {
      checkStock: false,
      chargeCard: false,
      courierBooked: true,
    };

    let allMatch = true;
    for (const [key, expected] of Object.entries(expectations)) {
      const actual = state[key];
      if (actual !== expected) {
        console.log(`❌ ${key}: expected ${expected}, got ${actual}`);
        allMatch = false;
      } else {
        console.log(`✅ ${key}: ${actual} matches expected ${expected}`);
      }
    }

    if (allMatch) {
      console.log("✅ All idempotency expectations match.");
    } else {
      console.log("❌ Some idempotency expectations did not match.");
    }
  }

  console.log("=== Verification Complete ===");
  process.exit(0);
} catch (e) {
  console.error("Verification error:", e);
  process.exit(1);
}