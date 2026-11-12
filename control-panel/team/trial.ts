import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Approver } from "./approver.ts";
import { defaultCredential } from "./auth.ts";
import { DATA_DIR, REPO_ROOT, SLUG } from "./config.ts";
import { reconcile } from "./git.ts";
import { loadCards, loadRoster } from "./roster.ts";
import { runTask } from "./runner.ts";
import { liveRunIds } from "./state.ts";

/**
 * Run one task on a chosen model for a model trial, and keep what it wrote without landing it.
 *
 *   npm run trial -- <agent> "<task>" --model <id> --name <task-name> [--label <l>] [--skill s] [--effort e] [--base <ref>] [--api]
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
 * Anthropic models only: the tiers and the OpenRouter route speak Claude Code's tool format.
 * Non-Anthropic candidates are trialled through OpenCode, on public-web work only.
 */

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
  const api = args.includes("--api");
  const [agent, ...rest] = args.filter((a) => a !== "--api");
  if (!agent || rest.length === 0 || !model || !name) {
    throw new Error('usage: npm run trial -- <agent> "<task>" --model <id> --name <task-name> [--label <l>] [--skill s] [--effort e] [--base <ref>] [--api]');
  }
  if (!/^claude-/.test(model)) throw new Error(`${model} is not an Anthropic model id; trial non-Anthropic models through OpenCode`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error("--name takes lowercase letters, digits and hyphens");
  return { agent, task: rest.join(" "), model, name, label: label ?? labelFor(model), skill, effort, base, api };
}

/** claude-sonnet-5-5 -> sonnet. */
export function labelFor(model: string): string {
  return model.replace(/^claude-/, "").replace(/-\d.*$/, "") || model;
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
  process.env.TEAM_MODEL_QUALITY = a.model;
  process.env.TEAM_OPENROUTER_MODEL_QUALITY = "";
  if (a.effort) process.env.TEAM_EFFORT_QUALITY = a.effort;

  const dir = evalDir(a.name);
  const out = path.join(dir, a.label);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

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
    async approveRequest(req) {
      say("refused", `request to ${req.to}: ${req.task.slice(0, 200)}`);
      return { choice: "reject", by: "trial" };
    },
  };

  const roster = loadRoster();
  // The runtime syncs its base into the approved branch, so pointing both at one temporary branch
  // makes that sync a no-op and the worktree starts at --base.
  const baseBranch = a.base ? `trial/base-${a.name}` : undefined;
  if (baseBranch) {
    const sha = execFileSync("git", ["-C", REPO_ROOT, "rev-parse", "--verify", `${a.base}^{commit}`], { encoding: "utf8" }).trim();
    execFileSync("git", ["-C", REPO_ROOT, "update-ref", `refs/heads/${baseBranch}`, sha]);
    roster.approvedBranch = baseBranch;
    roster.baseBranch = baseBranch;
  }
  const credential = a.api ? ("api" as const) : defaultCredential();
  const task = { id: `trial-${Date.now()}`, agent: a.agent, class: "C" as const, skill: a.skill, task: a.task, replyTo: { channel: "terminal", thread: "" }, credential };
  let result: Awaited<ReturnType<typeof runTask>>;
  try {
    result = await runTask(task, { roster, cards: loadCards(undefined, roster.approvedBranch), approver: trial });
  } finally {
    if (baseBranch) execFileSync("git", ["-C", REPO_ROOT, "update-ref", "-d", `refs/heads/${baseBranch}`]);
  }

  fs.writeFileSync(path.join(out, "reply.md"), `${replies.join("\n\n")}\n`);
  files = files.sort();
  const rec = { label: a.label, model: a.model, effort: a.effort ?? null, base: a.base ?? null, credential, agent: a.agent, skill: a.skill ?? null, task: a.task, runId: runId ?? null, status: result.status, costUsd: "costUsd" in result ? result.costUsd : null, files, at: new Date().toISOString() };
  fs.appendFileSync(path.join(dir, "trials.jsonl"), `${JSON.stringify(rec)}\n`);
  console.log(`\n${a.label} on ${a.model}: ${result.status}${rec.costUsd != null ? `, $${Number(rec.costUsd).toFixed(2)}` : ""}, ${files.length} file(s) in ${path.relative(REPO_ROOT, out)}`);
  if (!runId) console.log("The run committed nothing, so there is only its reply to compare.");

  const matched = pairs(dir, a.label, files);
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
