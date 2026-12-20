// Test all module imports
import * as fs from 'fs';
import * as path from 'path';

const projectDir = '/e/Projects/NIGHTSHIFT-SENTINEL';
const results = {};

function testImport(modulePath, label) {
  try {
    // Use dynamic import
    import(modulePath)
      .then(mod => {
        results[label] = { status: 'OK', exports: Object.keys(mod) };
        console.log(`✓ ${label}: OK (exports: ${Object.keys(mod).join(', ')})`);
      })
      .catch(e => {
        results[label] = { status: 'FAIL', error: e.message };
        console.log(`✗ ${label}: FAIL - ${e.message}`);
      });
  } catch (e) {
    results[label] = { status: 'FAIL', error: e.message };
    console.log(`✗ ${label}: FAIL - ${e.message}`);
  }
}

// Wait for all imports to complete then report
setTimeout(() => {
  console.log('\n--- Summary ---');
  let ok = 0, fail = 0;
  for (const [label, result] of Object.entries(results)) {
    if (result.status === 'OK') { ok++; } else { fail++; }
  }
  console.log(`OK: ${ok}, FAIL: ${fail}`);
  process.exit(fail > 0 ? 1 : 0);
}, 3000);

// Test all modules
testImport('./src/agents/scout-agent.mjs', 'ScoutAgent');
testImport('./src/agents/architect-agent.mjs', 'ArchitectAgent');
testImport('./src/agents/engineer-agent.mjs', 'EngineerAgent');
testImport('./src/agents/quality-guardian-agent.mjs', 'QualityGuardianAgent');
testImport('./src/agents/release-agent.mjs', 'ReleaseAgent');
testImport('./src/orchestration/agent-registry.mjs', 'AgentRegistry');
testImport('./src/orchestration/night-shift-orchestrator.mjs', 'NightShiftOrchestrator');
testImport('./src/orchestration/agent-handoff-manager.mjs', 'AgentHandoffManager');
testImport('./src/orchestration/task-contracts.mjs', 'TaskContracts');

// Also test the validation modules
testImport('./src/validation/contract-validator.mjs', 'ContractValidator');
testImport('./src/validation/output-validator.mjs', 'OutputValidator');
testImport('./src/validation/security-validator.mjs', 'SecurityValidator');

// Test scripts
testImport('./scripts/test-night-shift-orchestrator.mjs', 'TestOrchestrator');
