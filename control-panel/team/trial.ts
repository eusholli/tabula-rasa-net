import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Approver } from "./approver.ts";
import { defaultCredential } from "./auth.ts";
import { DATA_DIR, REPO_ROOT, SLUG, settings } from "./config.ts";
import { KEY_URL } from "./credit.ts";
import { HARNESS_PROMPT_HASH } from "./harness/strands.ts";
import { reconcile } from "./git.ts";
import { loadCards, loadRoster } from "./roster.ts";
import { runTask } from "./runner.ts";
import { liveRunIds, RUN_LOG, type RunRecord } from "./state.ts";

/**
 * Run one task on a chosen model for a model trial, and keep what it wrote without landing it.
 *
 *   npm run trial -- <agent> "<task>" --model <id> --name <task-name> [--label <l>] [--skill s] [--effort e] [--base <ref>] [--api]
 *                    [--harness claude-code|strands] [--budget <usd>] [--group <g>] [--cap <usd>] [--max-turns <n>] [--no-score]
 *
 * The run is the production run: same card, skill, sandbox and prompt, as Class C so it stops at
 * the diff card. There the trial copies every file the run committed from its branch into
 * research/<slug>/work/eval/<name>/<label>/, then rejects, so nothing lands and no card reaches
 * Slack. External actions and requests to other agents are refused. --base starts the run from an
 * older commit instead of team-approved, so a task whose output has since landed can be replayed
 * from the tree its first run saw; a temporary trial/base-<name> branch holds it and is deleted after. trials.jsonl beside the
 * outputs records which model each run id used, which the run log does not.
 *
 * Each run's last commit stays under refs/trials/<name>/<label> (a rerun moves it). When another
 * label in the same <name> holds a markdown file at the same path, it checks each label's commit
 * out in a temporary worktree and runs `gtm.py eval` on the files there, so a file is scored
 * against the ledger rows its own run added, not against main's. It runs `gtm.py eval` on them (model-selection.md has the terms a skill must meet to move tier).
 *
 * Two harnesses: claude-code (the Agent SDK, the default) and strands (harness/strands.ts). --model
 * takes an Anthropic id or any OpenRouter slug (provider/model); a slug runs on the paid route, so it
 * needs --api. On claude-code a non-Anthropic slug goes through OpenRouter's Messages endpoint, which
 * OpenRouter promises only for Anthropic models: a failure there is a result, not a bug. --model wins
 * over both tiers for the trial's run, so a mechanical skill is trialled on the model named too.
 *
 * Spend is held to a budget: every run in a --group (default harness-spike) adds its cost to the
 * group's total, read from each trials.jsonl, and the larger of the run's own count and the OpenRouter
 * key's usage moved during it is what counts. A run starts only if the group has at least
 * MIN_START_USD left, and its own cap is TRIAL_RUN_CAP_USD or what is left, whichever is lower.
 */

/** A trial run's own cap. The 52 runs logged to 2026-11-12 had a median of $0.39 and a maximum of $2.42. */
export const TRIAL_RUN_CAP_USD = 2.5;
/** Below this left in the group, a run is not started: a cap under it would stop a real run partway. */
export const MIN_START_USD = 0.5;
export const DEFAULT_BUDGET_USD = 10;

export type Harness = "claude-code" | "strands";


export interface TrialArgs {
  agent: string;
  task: string;
  model: string;
  name: string;
  label: string;
  skill?: string;
  effort?: string;
  base?: string;
  api: boolean;
  harness: Harness;
  budget: number;
  group: string;
  /** The run's own cap; TRIAL_RUN_CAP_USD unless a benchmark suite sets one. */
  cap: number;
  /** Skip the pairwise eval at the end: the benchmark scores each run on its own. */
  score: boolean;
  /** The run's turn ceiling; the roster's caps.maxTurns unless a benchmark suite sets one. */
  maxTurns?: number;
}

export function parseArgs(argv: string[]): TrialArgs {
  const args = [...argv];
  const flag = (n: string): string | undefined => {
    const i = args.indexOf(n);
    if (i < 0) return undefined;
    const v = args[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`${n} needs a value`);
    args.splice(i, 2);
    return v;
  };
  const model = flag("--model");
  const name = flag("--name");
  const label = flag("--label");
  const skill = flag("--skill");
  const effort = flag("--effort");
  const base = flag("--base");
  const harness = (flag("--harness") ?? "claude-code") as Harness;
  const budgetRaw = flag("--budget");
  const group = flag("--group") ?? "harness-spike";
  const capRaw = flag("--cap");
  const turnsRaw = flag("--max-turns");
  const api = args.includes("--api");
  const score = !args.includes("--no-score");
  const [agent, ...rest] = args.filter((a) => a !== "--api" && a !== "--no-score");
  if (!agent || rest.length === 0 || !model || !name) {
    throw new Error('usage: npm run trial -- <agent> "<task>" --model <id> --name <task-name> [--label <l>] [--skill s] [--effort e] [--base <ref>] [--api]');
  }
  if (harness !== "claude-code" && harness !== "strands") throw new Error("--harness is claude-code or strands");
  if (!/^claude-/.test(model) && !/^[a-z0-9][\w.-]*\/[\w.:-]+$/i.test(model)) throw new Error(`${model} is neither an Anthropic id nor an OpenRouter slug (provider/model)`);
  if ((model.includes("/") || harness === "strands") && !api) throw new Error(`${harness === "strands" ? "the strands harness" : model} runs on the OpenRouter key: add --api`);
  const budget = budgetRaw === undefined ? DEFAULT_BUDGET_USD : Number(budgetRaw);
  if (!(budget > 0)) throw new Error("--budget takes a positive number of dollars");
  const cap = capRaw === undefined ? TRIAL_RUN_CAP_USD : Number(capRaw);
  if (!(cap > 0)) throw new Error("--cap takes a positive number of dollars");
  const maxTurns = turnsRaw === undefined ? undefined : Number(turnsRaw);
  if (maxTurns !== undefined && !(Number.isInteger(maxTurns) && maxTurns > 0)) throw new Error("--max-turns takes a positive whole number");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(group)) throw new Error("--group takes lowercase letters, digits and hyphens");
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error("--name takes lowercase letters, digits and hyphens");
  return { agent, task: rest.join(" "), model, name, label: label ?? `${harness === "strands" ? "strands-" : ""}${labelFor(model)}`, skill, effort, base, api, harness, budget, group, cap, score, maxTurns };
}

/** claude-sonnet-5-5 -> sonnet; anthropic/claude-opus-5.5 -> opus; particle-ai/particle-1 -> particle-1. */
/**
 * What a trial run spent. On the paid route it is the larger of the run's own figure and the key's
 * movement, since either can miss a call. The exception is a non-Anthropic model on claude-code: the
 * Agent SDK prices any model it does not know at Claude rates, so its figure overstates a cheap
 * model many times over (Particle-1 read $3.14 where the key moved $0.09), and the key is the truth.
 */
export function trialSpend(credential: string, harness: string, model: string, costUsd: number | null | undefined, keyDeltaUsd: number | null): number {
  if (credential !== "api") return 0;
  const sdkPriced = harness === "claude-code" && !/^(anthropic\/|claude-)/.test(model);
  if (sdkPriced && keyDeltaUsd !== null) return keyDeltaUsd;
  return Math.max(costUsd ?? 0, keyDeltaUsd ?? 0);
}

export function labelFor(model: string): string {
  const m = model.split("/").at(-1) ?? model;
  if (/^claude-/.test(m)) return m.replace(/^claude-/, "").replace(/-\d.*$/, "") || m;
  return m.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || m;
}

/** What a group's runs have spent so far, across every trial name. Rows from before groups existed are not counted. */
export function groupSpend(group: string, root = REPO_ROOT, slug = SLUG): number {
  const evalRoot = path.join(root, "research", slug, "work", "eval");
  if (!fs.existsSync(evalRoot)) return 0;
  let total = 0;
  for (const name of fs.readdirSync(evalRoot)) {
    const f = path.join(evalRoot, name, "trials.jsonl");
    if (!fs.existsSync(f)) continue;
    for (const line of fs.readFileSync(f, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line) as { group?: string; spentUsd?: number; costUsd?: number | null };
      if (r.group === group) total += r.spentUsd ?? r.costUsd ?? 0;
    }
  }
  return total;
}

/** The cap for the next run in a group, or null when too little is left to start one. */
export function nextCap(spent: number, budget: number, runCap = TRIAL_RUN_CAP_USD): number | null {
  const left = budget - spent;
  return left < MIN_START_USD ? null : Math.min(runCap, left);
}

/**
 * The run log's last word on this trial's run: the newest row for the agent and task written since
 * it started that is not the "started" row. It carries what the trial cannot see from the outcome:
 * the run id of a run that stopped before its diff, its turns and tokens, why it stopped, and the
 * harness and model it really ran on, which the benchmark checks against what it asked for.
 */
export function runRow(agent: string, task: string, since: number, log = RUN_LOG): RunRecord | null {
  if (!fs.existsSync(log)) return null;
  const lines = fs.readFileSync(log, "utf8").trim().split("\n").reverse();
  for (const line of lines) {
    let r: RunRecord & { at?: string };
    try {
      r = JSON.parse(line) as RunRecord & { at?: string };
    } catch {
      continue;
    }
    if (r.at && Date.parse(r.at) < since) break;
    if (r.agent === agent && r.task === task && r.status !== "started") return r;
  }
  return null;
}

/** The OpenRouter key's lifetime usage in dollars, or null. The backstop on the run's own count. */
async function keyUsage(): Promise<number | null> {
  const key = settings().OPENROUTER_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch(KEY_URL, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
    const j = (await r.json()) as { data?: { usage?: number } };
    return typeof j.data?.usage === "number" ? j.data.usage : null;
  } catch {
    return null;
  }
}

export function evalDir(name: string, root = REPO_ROOT, slug = SLUG): string {
  return path.join(root, "research", slug, "work", "eval", name);
}

/**
 * Markdown files this label wrote that another label in the same trial also wrote, with every
 * label's copy. Only the newest run per label sits in the folder, so a rerun replaces it.
 */
export function pairs(dir: string, label: string, files: string[]): { rel: string; labels: string[]; paths: string[] }[] {
  if (!fs.existsSync(dir)) return [];
  const labels = fs.readdirSync(dir).filter((l) => fs.statSync(path.join(dir, l)).isDirectory()).sort();
  const out: { rel: string; labels: string[]; paths: string[] }[] = [];
  for (const rel of files.filter((f) => f.endsWith(".md"))) {
    const have = [label, ...labels.filter((l) => l !== label && fs.existsSync(path.join(dir, l, rel)))];
    if (have.length > 1) out.push({ rel, labels: have, paths: have.map((l) => path.join(dir, l, rel)) });
  }
  return out;
}

/** The newest run id each label recorded, for eval's cost and turns columns. */
export function lastRuns(dir: string): Record<string, string> {
  const f = path.join(dir, "trials.jsonl");
  const out: Record<string, string> = {};
  if (!fs.existsSync(f)) return out;
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as { label: string; runId?: string };
    if (r.runId) out[r.label] = r.runId;
  }
  return out;
}

function show(branch: string, rel: string): Buffer {
  return execFileSync("git", ["-C", REPO_ROOT, "show", `${branch}:${rel}`], { maxBuffer: 64 * 1024 * 1024 });
}

async function main(): Promise<void> {
  const si = process.argv.indexOf("--score");
  if (si >= 0) {
    rescore(process.argv[si + 1] ?? "");
    return;
  }
  let a: TrialArgs;
  try {
    a = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error((e as Error).message);
    process.exit(2);
  }
  // settings() lets the process environment win over .env, so this run alone moves the quality
  // tier. The OpenRouter override is emptied, or a .env value would replace the model on that route.
  // Both tiers, so a mechanical skill runs on the model named too.
  process.env.TEAM_MODEL_QUALITY = a.model;
  process.env.TEAM_MODEL_MECHANICAL = a.model;
  process.env.TEAM_OPENROUTER_MODEL_QUALITY = "";
  process.env.TEAM_OPENROUTER_MODEL_MECHANICAL = "";
  if (a.effort) {
    process.env.TEAM_EFFORT_QUALITY = a.effort;
    process.env.TEAM_EFFORT_MECHANICAL = a.effort;
  }
  process.env.TEAM_HARNESS = a.harness;

  const spentBefore = groupSpend(a.group);
  const cap = a.api ? nextCap(spentBefore, a.budget, a.cap) : a.cap;
  if (cap === null) {
    console.error(`group ${a.group} has spent $${spentBefore.toFixed(2)} of its $${a.budget.toFixed(2)}; not starting another run`);
    process.exit(3);
  }
  if (a.api) console.log(`group ${a.group}: $${spentBefore.toFixed(2)} of $${a.budget.toFixed(2)} spent; this run is capped at $${cap.toFixed(2)}`);

  const dir = evalDir(a.name);
  const out = path.join(dir, a.label);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  // The documents the run exports go to a library of the trial's own, beside its outputs: a trial
  // turns down its card, and its drafts have no place in the one the panel shows.
  process.env.TEAM_DOCS_DIR = path.join(out, "documents");

  const removed = await reconcile(REPO_ROOT, path.join(DATA_DIR, "worktrees"), liveRunIds());
  if (removed.length) console.log(`cleaned up after dead runs: ${removed.join(", ")}`);

  let runId: string | undefined;
  let files: string[] = [];
  const replies: string[] = [];
  const say = (where: string, text: string) => console.log(`\n[${where}] ${text.slice(0, 600)}`);
  const trial: Approver = {
    async reply(_to, text) {
      replies.push(text);
      say("reply", text);
    },
    async post(channel, text) {
      say(`#${channel}`, text);
      return { channel, thread: "trial" };
    },
    async shareFile(_to, f) {
      say("file", f.name);
    },
    async offerDocument(_to, o) {
      say("document", o.title);
    },
    async log(text) {
      say("ops-log", text);
    },
    async announce(text) {
      say("hq", text);
    },
    async approveAction(req) {
      say("refused", `${req.title} (a trial runs nothing outside the sandbox)`);
      return "reject";
    },
    async approveDiff(req) {
      runId = req.runId;
      const branch = `team/${req.agent}/${req.runId}`;
      execFileSync("git", ["-C", REPO_ROOT, "update-ref", trialRef(a.name, a.label), branch]);
      for (const rel of req.committed) {
        try {
          const dst = path.join(out, rel);
          fs.mkdirSync(path.dirname(dst), { recursive: true });
          fs.writeFileSync(dst, show(branch, rel));
          files.push(rel);
        } catch {
          // A deleted file has nothing to show; the stat below still names it.
        }
      }
      fs.writeFileSync(path.join(out, "diffstat.txt"), `${req.stat}\n`);
      return { verdict: "reject", by: "trial" };
    },
    async chooseFallback() {
      return "cancel";
    },
    async ask(_to, question, options) {
      say("question", `${question}\n${options.map((o, i) => `  ${i + 1}. ${o}`).join("\n")}`);
    },
    async approveSave() {
      return { verdict: "reject", by: "trial" };
    },
  };

  const roster = loadRoster();
  roster.caps.apiPerRunUsd = cap;
  // A benchmark lets the dollar cap decide, not the production turn limit: a model that runs one
  // tool per turn reaches 80 turns long before $3 (bench.yaml max_turns).
  if (a.maxTurns) roster.caps.maxTurns = a.maxTurns;
  // The runtime syncs its base into the approved branch, so pointing both at one temporary branch
  // makes that sync a no-op and the worktree starts at --base.
  // One per label, so two trials of the same task cannot delete each other's base.
  const baseBranch = a.base ? `trial/base-${a.name}-${a.label}` : undefined;
  if (baseBranch) {
    const sha = execFileSync("git", ["-C", REPO_ROOT, "rev-parse", "--verify", `${a.base}^{commit}`], { encoding: "utf8" }).trim();
    execFileSync("git", ["-C", REPO_ROOT, "update-ref", `refs/heads/${baseBranch}`, sha]);
    roster.approvedBranch = baseBranch;
    roster.baseBranch = baseBranch;
  }
  const credential = a.api ? ("api" as const) : defaultCredential();
  const task = { id: `trial-${Date.now()}`, agent: a.agent, class: "C" as const, skill: a.skill, task: a.task, replyTo: { channel: "terminal", thread: "" }, credential, harness: a.harness };
  let result: Awaited<ReturnType<typeof runTask>>;
  const keyBefore = a.api ? await keyUsage() : null;
  const started = Date.now();
  try {
    result = await runTask(task, { roster, cards: loadCards(undefined, roster.approvedBranch), approver: trial });
  } finally {
    if (baseBranch) execFileSync("git", ["-C", REPO_ROOT, "update-ref", "-d", `refs/heads/${baseBranch}`]);
  }

  fs.writeFileSync(path.join(out, "reply.md"), `${replies.join("\n\n")}\n`);
  files = files.sort();
  const costUsd = "costUsd" in result && typeof result.costUsd === "number" ? result.costUsd : null;
  // The key's usage lags the responses by 20 seconds or more: read it until it stops moving.
  let keyAfter = keyBefore !== null ? await keyUsage() : null;
  for (let i = 0; keyAfter !== null && i < 6; i++) {
    await new Promise((r) => setTimeout(r, 15_000));
    const again = await keyUsage();
    if (again === null || again === keyAfter) break;
    keyAfter = again;
  }
  const keyDeltaUsd = keyBefore !== null && keyAfter !== null ? Math.max(0, keyAfter - keyBefore) : null;
  const spentUsd = trialSpend(credential, a.harness, a.model, costUsd, keyDeltaUsd);
  const row = runRow(a.agent, a.task, started);
  const rec = {
    label: a.label, model: a.model, harness: a.harness, ...(a.harness === "strands" ? { prompt: HARNESS_PROMPT_HASH } : {}),
    effort: a.effort ?? null, base: a.base ?? null, credential, agent: a.agent, skill: a.skill ?? null, task: a.task, runId: runId ?? row?.runId ?? null,
    status: result.status, reason: "reason" in result ? result.reason : (row?.detail ?? null),
    ran: row ? { harness: row.harness ?? null, model: row.model ?? null } : null, turns: row?.turns ?? null, maxTurns: roster.caps.maxTurns, tokens: row?.tokens ?? null, costUsd, keyDeltaUsd, spentUsd, group: a.group, durationMs: Date.now() - started, files, at: new Date().toISOString(),
  };
  fs.appendFileSync(path.join(dir, "trials.jsonl"), `${JSON.stringify(rec)}\n`);
  console.log(`\n${a.label} on ${a.model} (${a.harness}): ${result.status}${costUsd != null ? `, $${costUsd.toFixed(2)}` : ""}${keyDeltaUsd != null ? ` (key moved $${keyDeltaUsd.toFixed(2)})` : ""}, ${files.length} file(s) in ${path.relative(REPO_ROOT, out)}; group ${a.group} now $${(spentBefore + spentUsd).toFixed(2)} of $${a.budget.toFixed(2)}`);
  if (!runId) console.log("The run committed nothing, so there is only its reply to compare.");

  const matched = a.score ? pairs(dir, a.label, files) : [];
  if (matched.length) scorePairs(a.name, matched, lastRuns(dir));
}

export function trialRef(name: string, label: string): string {
  return `refs/trials/${name}/${label}`;
}

/** Score each shared file inside a worktree of each label's own run, then remove the worktrees. */
export function scorePairs(name: string, matched: ReturnType<typeof pairs>, runs: Record<string, string>): void {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `trial-${name}-`));
  const trees: Record<string, string> = {};
  const tree = (label: string): string | undefined => {
    if (label in trees) return trees[label] || undefined;
    trees[label] = "";
    try {
      const sha = execFileSync("git", ["-C", REPO_ROOT, "rev-parse", "--verify", "--quiet", trialRef(name, label)], { encoding: "utf8" }).trim();
      const d = path.join(tmp, label);
      execFileSync("git", ["-C", REPO_ROOT, "worktree", "add", "--quiet", "--detach", d, sha]);
      trees[label] = d;
    } catch {
      // No ref (a run from before refs were kept): score the copy against main's ledger.
    }
    return trees[label] || undefined;
  };
  try {
    for (const p of matched) {
      console.log(`\n=== eval ${p.rel}: ${p.labels.join(" vs ")}`);
      const files = p.labels.map((l, i) => {
        const t = tree(l);
        return t && fs.existsSync(path.join(t, p.rel)) ? path.join(t, p.rel) : p.paths[i];
      });
      const ids = p.labels.map((l) => runs[l]).filter(Boolean);
      const args = ["run", path.join(REPO_ROOT, ".cline/shared/scripts/gtm.py"), "--root", REPO_ROOT, "eval", ...files, "--labels", ...p.labels];
      if (ids.length === p.labels.length) args.push("--runs", ...ids);
      try {
        console.log(execFileSync("uv", args, { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
      } catch (e) {
        // eval exits 1 unless every file passes; its report is the point.
        const err = e as { stdout?: string; stderr?: string };
        console.log(err.stdout ?? "");
        if (err.stderr) console.error(err.stderr);
      }
    }
  } finally {
    for (const d of Object.values(trees)) if (d) execFileSync("git", ["-C", REPO_ROOT, "worktree", "remove", "--force", d]);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Score a finished trial again, e.g. after a scorer fix: npm run trial -- --score <name>. */
function rescore(name: string): void {
  const dir = evalDir(name);
  const labels = fs.existsSync(dir) ? fs.readdirSync(dir).filter((l) => fs.statSync(path.join(dir, l)).isDirectory()).sort() : [];
  if (labels.length < 2) throw new Error(`${dir} has fewer than two labels`);
  const rec = fs.readFileSync(path.join(dir, "trials.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { label: string; files: string[] });
  const files = rec.filter((r) => r.label === labels[0]).at(-1)?.files ?? [];
  scorePairs(name, pairs(dir, labels[0], files), lastRuns(dir));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((err) => {
    console.error((err as Error).message);
    process.exit(1);
  });
}
