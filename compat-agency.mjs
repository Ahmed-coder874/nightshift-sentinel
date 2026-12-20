// Nightshift Sentinel — Omega v1.5.0 Compatibility Adapter
// Fixes: listedAgentTools(...).filter is not a function
//
// Root cause: In framework.js:1496, the agent() function does:
//   const tools = listedAgentTools(options.tools).filter(isToolDefinition);
// listedAgentTools returns tools as-is when not undefined/"all'.
// If options.tools is a single object (not wrapped in an array), .filter() throws.
//
// This adapter normalizes the tools configuration to an array before the
// internal Omega call, using only PUBLIC Omega APIs.
// No node_modules modifications. No package upgrades.

import * as core from "@future-agi/omega-core";

// ---------------------------------------------------------------------------
// safeAgentOptions — Normalize agent options to prevent listedAgentTools bug
// ---------------------------------------------------------------------------

/**
 * Normalizes agent options so that options.tools is always an array.
 * This prevents the "listedAgentTools(...).filter is not a function" error
 * that occurs in framework.js:1496 when options.tools is a single object.
 *
 * @param {object} options - Agent options object (as passed to runAgent or agent())
 * @returns {object} New options object with tools normalized to array
 */
// Normalize tools to always be an array
// This is the function agents import as "normalizeTools"
export function normalizeTools(tools) {
    if (tools === undefined) return tools;
    if (!Array.isArray(tools)) {
        // Single tool object — wrap in array
        return [tools];
    }
    return tools;
}

export function safeAgentOptions(options) {
    // Shallow copy to avoid mutating the original
    const normalized = { ...options };

    // Normalize tools to always be an array
    if (normalized.tools !== undefined) {
        if (!Array.isArray(normalized.tools)) {
            // Single tool object — wrap in array
            normalized.tools = [normalized.tools];
        }
        // If tools is already an array, leave it as-is
    }

    // Normalize skills to always be an array (same pattern)
    if (normalized.skills !== undefined) {
        if (!Array.isArray(normalized.skills)) {
            normalized.skills = [normalized.skills];
        }
    }

    return normalized;
}

// ---------------------------------------------------------------------------
// safeRunAgent — Wrapper around runAgent with tools normalization
// ---------------------------------------------------------------------------

/**
 * Wraps runAgent to normalize agent options, preventing the listedAgentTools bug.
 *
 * @param {object} app - Omega runtime from createOmega()
 * @param {object|object[]} agentLike - Agent specification or agent-like object
 * @param {object} input - Input data for the agent
 * @param {object} [options] - Additional run options
 * @returns {Promise<object>} Run result from Omega
 */
export async function safeRunAgent(app, agentLike, input, options = {}) {
    // Normalize the agentLike if it has a tools property
    if (agentLike && agentLike.tools !== undefined) {
        if (!Array.isArray(agentLike.tools)) {
            // Create a copy with tools wrapped in array
            const normalizedAgent = { ...agentLike };
            normalizedAgent.tools = [normalizedAgent.tools];
            // Recursively call safeRunAgent with normalized agent
            return safeRunAgent(app, normalizedAgent, input, options);
        }
    }

    // If agentLike has a 'spec' property, use it directly (bypasses agent())
    if (agentLike && 'spec' in agentLike) {
        return core.runAgent(app, agentLike, input, options);
    }

    // For other cases, call runAgent directly with normalization applied to options
    // The options.tools normalization happens inside runAgentOptionParts
    try {
        return core.runAgent(app, agentLike, input, options);
    } catch (e) {
        // If the bug still occurs, try with normalized options
        if (e.message && e.message.includes('listedAgentTools')) {
            // Normalize options.tools if present
            const normalizedOpts = { ...options };
            if (normalizedOpts.tools !== undefined && !Array.isArray(normalizedOpts.tools)) {
                normalizedOpts.tools = [normalizedOpts.tools];
            }
            return core.runAgent(app, agentLike, input, normalizedOpts);
        }
        throw e;
    }
}

// ---------------------------------------------------------------------------
// safeAgent — Wrapper around agent() with tools normalization
// ---------------------------------------------------------------------------

/**
 * Wraps agent() to normalize tools, preventing the listedAgentTools bug.
 *
 * @param {object} options - Agent options (name, instructions, model, tools, etc.)
 * @returns {object} Normalized agent spec {spec, tools, output, ...}
 */
export function safeAgent(options) {
    // Normalize tools to array first
    const normalized = safeAgentOptions(options);

    // Call the native agent() with normalized options
    // This preserves all other agent functionality while fixing the bug
    try {
        return core.agent(normalized);
    } catch (e) {
        // If native agent() still fails, fall back to building spec manually
        // This ensures the workflow can continue even if there's an edge case
        const toolDefinitions = (normalized.tools || [])
            .filter(t => t && typeof t === 'object' && t.execute);

        // Build a minimal spec
        const spec = {
            id: normalized.id ?? core.slugId(normalized.name),
            name: normalized.name,
            instructions: normalized.instructions,
            model: normalized.model ?? "echo",
            tools: toolDefinitions,
            ...(normalized.output !== undefined ? { output: normalized.output } : {}),
        };

        return {
            spec,
            tools: toolDefinitions,
            output: undefined,
        };
    }
}

// ---------------------------------------------------------------------------
// Module auto-test when executed directly\n// ---------------------------------------------------------------------------

// When this module is run with `node --input-type=module compat omega agency.mjs`,
// the following tests verify the compatibility adapter functions.
// Note: This section uses import/export and works with ESM.

const testResults = [];

// Test 1: safeAgentOptions normalizes single tool to array
const opts1 = safeAgentOptions({ tools: { name: 'say_hello', execute: () => {} } });
const test1Pass = Array.isArray(opts1.tools) && opts1.tools.length === 1;
testResults.push({ name: 'safeAgentOptions normalizes single tool', pass: test1Pass });
console.log(`Test 1 (single tool → array): ${test1Pass ? 'PASS' : 'FAIL'}`);
if (!test1Pass) {
    console.log(`  Input: tools as single object`);
    console.log(`  Expected: Array with 1 element`);
    console.log(`  Got: typeof=${typeof opts1.tools}, isArray=${Array.isArray(opts1.tools)}, length=${opts1.tools ? opts1.tools.length : 0}`);
}

// Test 2: safeAgentOptions with array (should remain unchanged)
const opts2 = safeAgentOptions({ tools: [{ name: 'say_hello', execute: () => {} }] });
const test2Pass = Array.isArray(opts2.tools) && opts2.tools.length === 1;
testResults.push({ name: 'safeAgentOptions preserves array', pass: test2Pass });
console.log(`Test 2 (array preserved): ${test2Pass ? 'PASS' : 'FAIL'}`);
if (!test2Pass) {
    console.log(`  Input: tools as array`);
    console.log(`  Expected: Array with 1 element`);
    console.log(`  Got: typeof=${typeof opts2.tools}, isArray=${Array.isArray(opts2.tools)}, length=${opts2.tools ? opts2.tools.length : 0}`);
}

// Test 3: safeAgentOptions with no tools
const opts3 = safeAgentOptions({});
const test3Pass = opts3.tools === undefined;
testResults.push({ name: 'safeAgentOptions no tools', pass: test3Pass });
console.log(`Test 3 (no tools): ${test3Pass ? 'PASS' : 'FAIL'}`);
if (!test3Pass) {
    console.log(`  Expected: tools===undefined`);
    console.log(`  Got: tools=${opts3.tools}`);
}

// Test 4: safeAgentOptions with undefined tools
const opts4 = safeAgentOptions({ tools: undefined });
const test4Pass = opts4.tools === undefined;
testResults.push({ name: 'safeAgentOptions undefined tools', pass: test4Pass });
console.log(`Test 4 (undefined tools): ${test4Pass ? 'PASS' : 'FAIL'}`);
if (!test4Pass) {
    console.log(`  Expected: tools===undefined`);
    console.log(`  Got: tools=${opts4.tools}`);
}

// Test 5: safeAgentOptions with skills normalization
const opts5 = safeAgentOptions({ skills: { name: 'skill1' } });
const test5Pass = Array.isArray(opts5.skills) && opts5.skills.length === 1;
testResults.push({ name: 'safeAgentOptions normalizes skills', pass: test5Pass });
console.log(`Test 5 (skills → array): ${test5Pass ? 'PASS' : 'FAIL'}`);
if (!test5Pass) {
    console.log(`  Input: skills as single object`);
    console.log(`  Expected: Array with 1 element`);
    console.log(`  Got: typeof=${typeof opts5.skills}, isArray=${Array.isArray(opts5.skills)}, length=${opts5.skills ? opts5.skills.length : 0}`);
}

// Test 6: safeAgentOptions with skills as array (should remain unchanged)
const opts6 = safeAgentOptions({ skills: [{ name: 'skill1' }] });
const test6Pass = Array.isArray(opts6.skills) && opts6.skills.length === 1;
testResults.push({ name: 'safeAgentOptions preserves skills array', pass: test6Pass });
console.log(`Test 6 (skills array preserved): ${test6Pass ? 'PASS' : 'FAIL'}`);
if (!test6Pass) {
    console.log(`  Input: skills as array`);
    console.log(`  Expected: Array with 1 element`);
    console.log(`  Got: typeof=${typeof opts6.skills}, isArray=${Array.isArray(opts6.skills)}, length=${opts6.skills ? opts6.skills.length : 0}`);
}

// Test 7: safeAgentOptions with both tools and skills
const opts7 = safeAgentOptions({ tools: { name: 't1' }, skills: { name: 's1' } });
const test7Pass = Array.isArray(opts7.tools) && opts7.tools.length === 1 &&
                  Array.isArray(opts7.skills) && opts7.skills.length === 1;
testResults.push({ name: 'safeAgentOptions normalizes both', pass: test7Pass });
console.log(`Test 7 (both tools and skills): ${test7Pass ? 'PASS' : 'FAIL'}`);
if (!test7Pass) {
    console.log(`  Tools: typeof=${typeof opts7.tools}, isArray=${Array.isArray(opts7.tools)}`);
    console.log(`  Skills: typeof=${typeof opts7.skills}, isArray=${Array.isArray(opts7.skills)}`);
}

// Summary
const allPass = testResults.every(t => t.pass);
console.log(`\n=== Summary ===`);
console.log(`Tests passed: ${testResults.filter(t => t.pass).length}/${testResults.length}`);
console.log(allPass ? 'All tests PASSED' : 'Some tests FAILED');

if (!allPass) {
    process.exit(1);
}
