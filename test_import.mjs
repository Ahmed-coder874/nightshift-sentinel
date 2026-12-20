import * as fs from "fs";
import * as path from "path";

// Test compat-agency.mjs
try {
  const mgmt = await import("./compat-agency.mjs", { assert: { type: "module" } });
  console.log("compat-agency.mjs loaded OK");
  console.log("normalizeTools exists:", typeof mgmt.normalizeTools);
} catch (e) {
  console.error("compat-agency.mjs failed:", e.message);
}

// Test security-validator.mjs
try {
  const svc = await import("./src/validation/security-validator.mjs", { assert: { type: "module" } });
  console.log("security-validator.mjs loaded OK");
  console.log("SecurityValidator class exists:", typeof svc.SecurityValidator);
  const sv = new svc.SecurityValidator();
  console.log("redactSecrets exists:", typeof sv.redactSecrets);
  const result = sv.redactSecrets("sk-abcdefghijklmnopqrstuvwxyz123456");
  console.log("redactSecrets result:", result);
} catch (e) {
  console.error("security-validator.mjs failed:", e.message);
}

// Test contract-validator.mjs
try {
  const cv = await import("./src/validation/contract-validator.mjs", { assert: { type: "module" } });
  console.log("contract-validator.mjs loaded OK");
  console.log("validateAgentInput exists:", typeof cv.validateAgentInput);
} catch (e) {
  console.error("contract-validator.mjs failed:", e.message);
}

// Test output-validator.mjs
try {
  const ov = await import("./src/validation/output-validator.mjs", { assert: { type: "module" } });
  console.log("output-validator.mjs loaded OK");
  console.log("OutputValidator exists:", typeof ov.OutputValidator);
} catch (e) {
  console.error("output-validator.mjs failed:", e.message);
}

// Test quality-guardian-agent.mjs
try {
  const qg = await import("./src/agents/quality-guardian-agent.mjs", { assert: { type: "module" } });
  console.log("quality-guardian-agent.mjs loaded OK");
  console.log("QualityGuardianAgent class exists:", typeof qg.QualityGuardianAgent);
  const agent = new qg.QualityGuardianAgent();
  console.log("agent created OK");
  console.log("LIFECYCLE_STATES:", qg.LIFECYCLE_STATES);
} catch (e) {
  console.error("quality-guardian-agent.mjs failed:", e.message);
}