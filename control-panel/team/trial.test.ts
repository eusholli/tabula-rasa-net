import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEFAULT_BUDGET_USD, groupSpend, labelFor, lastRuns, nextCap, pairs, parseArgs, runRow, TRIAL_RUN_CAP_USD, trialSpend } from "./trial.ts";

// Spend: the key wins for a model the Agent SDK prices at Claude rates.
assert.equal(trialSpend("api", "claude-code", "particle-ai/particle-1", 3.14, 0.09), 0.09);
assert.equal(trialSpend("api", "claude-code", "anthropic/claude-opus-5.5", 1.26, 1.1), 1.26);
assert.equal(trialSpend("api", "strands", "particle-ai/particle-1", 0.08, 0.09), 0.09);
assert.equal(trialSpend("api", "claude-code", "particle-ai/particle-1", 3.14, null), 3.14);
assert.equal(trialSpend("subscription", "claude-code", "claude-opus-5-5", 1, null), 0);

// Arguments: flags anywhere, the task is the rest after the agent.
const a = parseArgs(["content", "Draft", "a", "post", "--model", "claude-sonnet-5-5", "--name", "radar-post", "--skill", "content-writer"]);
assert.equal(a.agent, "content");
assert.equal(a.task, "Draft a post");
assert.equal(a.label, "sonnet");
assert.equal(a.skill, "content-writer");
assert.equal(a.api, false);
assert.equal(a.base, undefined);
assert.equal(parseArgs(["content", "x", "--model", "claude-opus-5-5", "--name", "n", "--base", "9c6a097^"]).base, "9c6a097^");
assert.equal(parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n", "--label", "opus-high", "--api"]).label, "opus-high");
assert.equal(parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n", "--api"]).api, true);

// The guards: a model id and a name are required; non-Anthropic models go through OpenCode.
assert.throws(() => parseArgs(["intel", "x", "--name", "n"]), /usage/);
assert.throws(() => parseArgs(["intel", "x", "--model", "claude-opus-5-5"]), /usage/);
assert.throws(() => parseArgs(["intel", "x", "--model", "moonshotai/kimi-k3", "--name", "n"]), /--api/);
assert.throws(() => parseArgs(["intel", "x", "--model", "kimi k3", "--name", "n", "--api"]), /OpenRouter slug/);
assert.throws(() => parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n", "--harness", "strands"]), /--api/);
assert.throws(() => parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n", "--harness", "other"]), /--harness/);
assert.throws(() => parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n", "--budget", "0"]), /--budget/);

// Harness, model and budget: a slug runs on the paid route, the strands label says so.
const st = parseArgs(["intel", "x", "--model", "anthropic/claude-opus-5.5", "--name", "n", "--harness", "strands", "--api"]);
assert.equal(st.harness, "strands");
assert.equal(st.label, "strands-opus");
assert.equal(st.budget, DEFAULT_BUDGET_USD);
assert.equal(st.group, "harness-spike");
assert.equal(parseArgs(["intel", "x", "--model", "particle-ai/particle-1", "--name", "n", "--api"]).label, "particle-1");
assert.equal(parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n"]).harness, "claude-code");
assert.equal(labelFor("anthropic/claude-opus-5.5"), "opus");
assert.equal(nextCap(0, 10), TRIAL_RUN_CAP_USD);
assert.ok(Math.abs((nextCap(8.8, 10) ?? 0) - 1.2) < 1e-9);
assert.equal(nextCap(9.6, 10), null);
assert.throws(() => parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "Bad Name"]), /--name/);
assert.throws(() => parseArgs(["intel", "x", "--model", "--name", "n"]), /needs a value/);

assert.equal(labelFor("claude-opus-5-5"), "opus");
assert.equal(labelFor("claude-haiku-5-5"), "haiku");

// Pairing: only markdown another label also wrote, at the same path.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trial-"));
const put = (rel: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), "x");
};
put("opus/research/c/post.md");
put("opus/research/c/only-opus.md");
put("sonnet/research/c/post.md");
put("sonnet/research/c/data.json");
const p = pairs(dir, "sonnet", ["research/c/post.md", "research/c/data.json"]);
assert.equal(p.length, 1);
assert.equal(p[0].rel, "research/c/post.md");
assert.deepEqual(p[0].labels, ["sonnet", "opus"]);
assert.deepEqual(pairs(dir, "opus", ["research/c/only-opus.md"]), []);
assert.deepEqual(pairs(path.join(dir, "missing"), "opus", ["a.md"]), []);

// The newest run per label wins.
fs.writeFileSync(path.join(dir, "trials.jsonl"), [
  { label: "opus", runId: "r1" }, { label: "sonnet", runId: null }, { label: "opus", runId: "r3" },
].map((r) => JSON.stringify(r)).join("\n") + "\n");
assert.deepEqual(lastRuns(dir), { opus: "r3" });
fs.rmSync(dir, { recursive: true, force: true });

// A benchmark sets its own cap and skips the pairwise eval.
const bench = parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n", "--api", "--cap", "3", "--no-score"]);
assert.equal(bench.cap, 3);
assert.equal(bench.score, false);
assert.equal(bench.task, "x");
assert.equal(parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n"]).cap, TRIAL_RUN_CAP_USD);
assert.equal(nextCap(0, 25, 3), 3);
assert.throws(() => parseArgs(["intel", "x", "--model", "claude-opus-5-5", "--name", "n", "--cap", "0"]), /--cap/);

// The run log's row for the trial: newest first, never the "started" row, nothing from before it began.
const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "trial-log-")), "team-runs.jsonl");
fs.writeFileSync(log, [
  { runId: "old", agent: "intel", task: "t", status: "stopped", at: "2026-11-17T09:00:00Z" },
  { runId: "new", agent: "intel", task: "t", status: "started", at: "2026-11-17T10:00:00Z" },
  { runId: "new", agent: "intel", task: "t", status: "stopped", detail: "error_max_turns", turns: 80, harness: "strands", model: "deepseek/x", at: "2026-11-17T10:08:00Z" },
].map((r) => JSON.stringify(r)).join("\n") + "\n");
const got = runRow("intel", "t", Date.parse("2026-11-17T09:59:00Z"), log);
assert.equal(got?.runId, "new");
assert.equal(got?.detail, "error_max_turns");
assert.equal(runRow("intel", "t", Date.parse("2026-11-17T10:30:00Z"), log), null);
fs.rmSync(path.dirname(log), { recursive: true, force: true });

console.log("trial: ok");
