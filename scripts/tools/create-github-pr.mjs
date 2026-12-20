// Nightshift Sentinel — scripts/tools/create-github-pr.mjs
// Mock GitHub PR creation tool for competition
// No real GITHUB_TOKEN required; creates mock PR with realistic URL

import * as fs from "fs";
import * as path from "path";

// Mock GitHub client class
class MockGitHubClient {
  constructor({ owner, repo, token }) {
    this.owner = owner;
    this.repo = repo;
    this.token = token || "mock-token-for-competition";
    this.baseUrl = `https://api.github.com/repos/${owner}/${repo}`;
    this.pullRequestsUrl = `${this.baseUrl}/pulls`;
    this.branchesUrl = `${this.baseUrl}/branches`;

    console.log(`[MOCK] GitHub client initialized for ${owner}/${repo}`);
  }

  // List branches to find or create the fix branch
  async listBranches() {
    // Mock: return current branch plus a fix branch
    return [
      { name: "main", commit: { sha: "abc123def456" } },
      { name: "temp/fix-debt", commit: { sha: "789ghi012jkl" } }
    ];
  }

  // Create a branch from main
  async createBranch(branchName, baseBranch = "main") {
    console.log(`[MOCK] Created branch: ${branchName} from ${baseBranch}`);
    return { ok: true, branch: branchName };
  }

  // Create a pull request
  async createPullRequest({ title, body, base, head }) {
    // Mock PR creation with realistic number
    const mockPrNumber = Math.floor(Math.random() * 800) + 100; // PR #100-899
    const mockPrUrl = `https://github.com/${this.owner}/${this.repo}/pull/${mockPrNumber}`;

    console.log(`[MOCK] Pull request created #${mockPrNumber}`);
    console.log(`[MOCK] Title: ${title}`);
    console.log(`[MOCK] Body: ${body ? body.substring(0, 200) + (body.length > 200 ? "..." : "") : "(empty)"}`);
    console.log(`[MOCK] Base: ${base}`);
    console.log(`[MOCK] Head: ${head}`);

    return {
      ok: true,
      pullNumber: mockPrNumber,
      htmlUrl: mockPrUrl,
      state: "open",
      title,
      body
    };
  }

  // Post a comment on PR
  async addComment(prNumber, comment) {
    console.log(`[MOCK] Comment added to PR #${prNumber}`);
    return { ok: true };
  }

  // Get PR by number
  async getPullRequest(prNumber) {
    return {
      ok: true,
      pull: {
        number: prNumber,
        title: "Fix: technical debt repair",
        state: "open",
        body: "Automated repair PR",
        user: { login: "nightshift-sentinel[bot]" },
        merged: false,
        mergedAt: null,
        htmlUrl: `https://github.com/${this.owner}/${this.repo}/pull/${prNumber}`
      }
    };
  }
}

// ---------------------------------------------------------------------------
// Tool: create_github_pr
// GitHub PR creation tool definition for Omega workflows
// ---------------------------------------------------------------------------

/**
 * Creates a GitHub pull request for the code repair.
 * Uses MockGitHubClient for competition (no real token needed).
 *
 * @param {Object} params - PR creation parameters
 * @param {string} params.title - PR title
 * @param {string} params.body - PR body/summary
 * @param {string} params.branch - Feature branch name
 * @param {string} params.base - Base branch (default: "main")
 * @param {string} params.changes - Summary of changes
 * @returns {Promise<Object>} - PR creation result
 */
export const createGithubPr = {
  name: "create_github_pr",
  description: "Create a GitHub pull request for the repair",
  inputSchema: {
    title: "string",
    body: "string",
    branch: "string",
    base: "string",
    changes: "string"
  },
  execute: async ({ title, body, branch, base, changes }) => {
    const github = new MockGitHubClient({
      owner: "nightshift-sentinel",
      repo: "nightshift-sentinel"
    });

    try {
      const prResult = await github.createPullRequest({
        title,
        body,
        base: base || "main",
        head: branch || "temp/fix-debt"
      });

      if (!prResult.ok) {
        return { ok: false, error: prResult.error || "Unknown PR creation error" };
      }

      // Also add a comment summarizing the repair
      await github.addComment(prResult.pullNumber, `## Repair Summary\n\n${changes || "No change summary provided."}`);

      console.log(`[MOCK] PR #${prResult.pullNumber} created successfully`);
      console.log(`[MOCK] URL: ${prResult.htmlUrl}`);

      return {
        ok: true,
        content: `PR created successfully:\nTitle: ${prResult.title}\nPull Request #${prResult.pullNumber}\nURL: ${prResult.htmlUrl}\nBase: ${prResult.base || "main"}\nHead: ${prResult.head || "temp/fix-debt"}\nState: ${prResult.state}`,
        pullNumber: prResult.pullNumber,
        htmlUrl: prResult.htmlUrl,
        title: prResult.title,
        state: prResult.state
      };
    } catch (error) {
      console.error(`[MOCK] PR creation failed:`, error);
      return { ok: false, error: error.message || "PR creation failed" };
    }
  }
};

// ---------------------------------------------------------------------------
// Helper: Run PR creation from CLI
// ---------------------------------------------------------------------------

/**
 * CLI entry point for testing the GitHub PR creation tool.
 *
 * Usage: node scripts/tools/create-github-pr.mjs --title "Fix" --body "Summary" --branch "temp/fix-debt"
 */
async function runPrCreation({ title, body, branch, base }) {
  console.log("Creating GitHub PR (mock)...\n");

  const result = await createGithubPr.execute({
    title: title || "Fix: technical debt repair",
    body: body || "Automated code repair via Nightshift Sentinel",
    branch: branch || "temp/fix-debt",
    base: base || "main",
    changes: changes || "Null dereference fix in authenticate(); function"
  });

  if (result.ok) {
    console.log("\n--- PR Creation Result ---");
    console.log(result.content);
    process.exit(0);
  } else {
    console.error("\n--- PR Creation Error ---");
    console.error(result.error);
    process.exit(1);
  }
}

// If executed directly, run PR creation
const args = process.argv.slice(2);

let title, body, branch, base, changes;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--title" && args[i + 1]) {
    title = args[++i];
  } else if (args[i] === "--body" && args[i + 1]) {
    body = args[++i];
  } else if (args[i] === "--branch" && args[i + 1]) {
    branch = args[++i];
  } else if (args[i] === "--base" && args[i + 1]) {
    base = args[++i];
  } else if (args[i] === "--changes" && args[i + 1]) {
    changes = args[++i];
  }
}

runPrCreation({ title, body, branch, base, changes }).then(code => {
  process.exit(code);
}).catch(err => {
  console.error("Fatal error:", err);
  process.exit(1);
});