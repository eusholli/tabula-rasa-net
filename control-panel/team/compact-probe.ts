import fs from "node:fs";
import path from "node:path";
import { available } from "./auth.ts";
import { DATA_DIR, REPO_ROOT, SHARED_REGISTERS } from "./config.ts";
import * as G from "./git.ts";
import { loadRoster } from "./roster.ts";
import { runQuery } from "./runner.ts";
import { clearLive, markLive } from "./state.ts";
import { modelFor } from "./tiers.ts";

/**
 * Does the installed Agent SDK's /compact read the conversation from the prompt cache?
 * compact.ts compacts an API-key run's idle conversation, and that pays only if it does.
 *
 *   npm run compact-probe                          (a few cents of Haiku on ANTHROPIC_API_KEY)
 *   npm run compact-probe -- --provider openrouter (the same on OPENROUTER_API_KEY)
 *
 * It builds a session of about 60K tokens, then at once resumes it with /compact, through the same
 * runQuery a real compaction uses (same system prompt, same tools), and prints what the compaction
 * read from cache against what it sent or wrote again. It passes when cache reads cover most of the
 * history the compaction summarised. Run it after upgrading the SDK.
 */

if (!available().api) {
  console.error("compact-probe: no ANTHROPIC_API_KEY or OPENROUTER_API_KEY in .env; the probe runs on the API route.");
  process.exit(2);
}
const flag = process.argv.indexOf("--provider");
const provider = (flag > 0 ? process.argv[flag + 1] : "anthropic") as "anthropic" | "openrouter";
if (provider !== "anthropic" && provider !== "openrouter") {
  console.error("compact-probe: --provider is anthropic or openrouter.");
  process.exit(2);
}
console.log(`provider: ${provider}`);

// About 60K tokens of fixed text: the shared references, in name order, cut to size.
const refs = path.join(REPO_ROOT, ".cline", "shared", "references");
let filler = "";
for (const f of fs.readdirSync(refs).filter((n) => n.endsWith(".md")).sort()) {
  if (filler.length > 240_000) break;
  filler += `\n\n# ${f}\n\n${fs.readFileSync(path.join(refs, f), "utf8")}`;
}
filler = filler.slice(0, 240_000);

const runId = `compact-probe-${Date.now()}`;
markLive(runId);
const roster = loadRoster();
await G.ensureApprovedBranch(REPO_ROOT, roster.approvedBranch, roster.baseBranch);
const wt = await G.createWorktree(REPO_ROOT, path.join(DATA_DIR, "worktrees"), "probe", runId, roster.approvedBranch);
const common = {
  wt,
  ctx: { worktree: wt.dir, sharedRoot: REPO_ROOT, owns: ["research/probe/"], shared: SHARED_REGISTERS },
  skills: [] as string[],
  append: "You are a test harness. Answer in one short line.",
  model: modelFor("mechanical").model,
  effort: modelFor("mechanical").effort,
  credential: "api" as const,
  provider,
  persist: true,
  maxTurns: 1,
  maxBudgetUsd: 1,
  onAction: async () => false,
};
let failed = true;
try {
  const first = await runQuery({ ...common, prompt: `Read this reference text, then say "read" and nothing else.\n\n${filler}` });
  if (!first.sessionId) throw new Error(`the first turn left no session: ${first.error ?? first.text}`);
  console.log(`turn 1: ${JSON.stringify(first.tokens)} ok=${first.ok} ${(first.error ?? first.text ?? "").slice(0, 300)}`);
  const q = await runQuery({ ...common, prompt: "/compact", resume: first.sessionId, prior: first.session });
  const t = q.tokens;
  console.log(`compaction: ${JSON.stringify(t)} ${q.compacted ? `pre ${q.compacted.preTokens}, post ${q.compacted.postTokens ?? "?"}` : `no compact boundary (${q.error ?? q.text})`}`);
  if (q.compacted && t) {
    const pre = q.compacted.preTokens;
    const share = t.cacheRead / pre;
    failed = share < 0.8;
    console.log(`${failed ? "FAIL" : "PASS"} the compaction read ${t.cacheRead} of the history's ${pre} tokens from cache (${Math.round(share * 100)}%); it wrote ${t.cacheWrite} and sent ${t.input} uncached.`);
  } else {
    console.log("FAIL the compaction did not run, so nothing was measured.");
  }
} finally {
  await G.removeWorktree(REPO_ROOT, wt);
  clearLive(runId);
}
if (failed) process.exitCode = 1;
