import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { labelFor, lastRuns, pairs, parseArgs } from "./trial.ts";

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
assert.throws(() => parseArgs(["intel", "x", "--model", "moonshotai/kimi-k3", "--name", "n"]), /OpenCode/);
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

console.log("trial: ok");
