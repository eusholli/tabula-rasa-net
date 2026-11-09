import readline from "node:readline/promises";
import type { ActionRequest, Approver, Decision, DiffRequest, FallbackChoice, FallbackRequest, ReplyTarget, RequestCard, RequestChoice, SaveRequest, Verdict } from "./approver.ts";
import { defaultCredential, paidProvider } from "./auth.ts";
import { loadCards, loadRoster, type RunClass } from "./roster.ts";
import { runTask } from "./runner.ts";
import { forReader } from "./reader-context.ts";
import path from "node:path";
import { DATA_DIR, REPO_ROOT } from "./config.ts";
import { reconcile } from "./git.ts";
import { apiSpendToday, liveRunIds } from "./state.ts";

/**
 * Run one task from the terminal, with the terminal standing in for Slack.
 * For testing a card or a skill locally before the Slack app exists.
 *
 *   npm run run-once -- <agent> <A|B|C> "<task>" [--skill name] [--api]
 */

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

async function yes(prompt: string): Promise<boolean> {
  const a = (await rl.question(`${prompt} [y/N] `)).trim().toLowerCase();
  return a === "y" || a === "yes";
}

const terminal: Approver = {
  async reply(_to, text) {
    // The terminal shows what Slack would: the reader gate runs on every user-bound word.
    console.log(`\n[reply]\n${await forReader(text)}\n`);
  },
  async post(channel, text) {
    console.log(`\n[#${channel}]\n${await forReader(text)}\n`);
    return { channel, thread: "terminal" };
  },
  async shareFile(_to, f) {
    console.log(`\n[file] ${f.name}${f.path ? ` (${f.path})` : ""}\n${f.content ? `${"-".repeat(60)}\n${f.content}\n${"-".repeat(60)}\n` : ""}`);
  },
  async offerDocument(_to, o) {
    console.log(`\n[document card] ${o.title}: ${o.files.map((f) => `${f.label} (${Math.round(f.size / 1024)} KB)`).join(", ")}${o.note ? `\n  ${o.note}` : ""}\n`);
  },
  async log(text) {
    console.log(`\n[ops-log] ${text}\n`);
  },
  async announce(text) {
    console.log(`\n[hq] ${await forReader(text)}\n`);
  },
  async approveAction(req: ActionRequest): Promise<Verdict> {
    console.log(`\n=== ${req.agent} wants to: ${req.title}\n${req.detail}\n`);
    return (await yes("Approve?")) ? "approve" : "reject";
  },
  async approveDiff(req: DiffRequest): Promise<Decision> {
    console.log(`\n=== ${req.agent} finished: ${req.task}\n\n--- ops review\n${req.review}\n\n--- summary\n${req.summary}\n\n--- files\n${req.stat}\n`);
    if (req.dropped.length) console.log(`not landing: ${req.dropped.join(", ")}`);
    console.log(`cost $${req.costUsd.toFixed(2)} on ${req.credential}`);
    for (;;) {
      const a = (await rl.question("Approve, reject, or type a question: ")).trim();
      if (/^a(pprove)?$/i.test(a)) return { verdict: "approve", by: "operator" };
      if (/^r(eject)?$/i.test(a) || a === "") return { verdict: "reject", by: "operator" };
      console.log(await req.ask(a));
    }
  },
  async chooseFallback(req: FallbackRequest): Promise<FallbackChoice> {
    console.log(`\nUsage limit reached. Resets ${req.resetsAt ? new Date(req.resetsAt * 1000).toLocaleString() : "at an unknown time"}.`);
    return (await yes(`Continue on ${paidProvider() === "openrouter" ? "OpenRouter" : "the API key"} (cap $${req.perRunCapUsd.toFixed(2)})?`)) ? "api" : "cancel";
  },
  async ask(_to: ReplyTarget, question: string, options: string[]): Promise<void> {
    // run-once ends with the turn; the question is shown, and a later turn would carry the answer.
    console.log(`\n[question] ${await forReader(question)}\n${options.map((o, i) => `  ${i + 1}. ${o}`).join("\n")}\n`);
  },
  async approveSave(req: SaveRequest): Promise<Decision> {
    console.log(`\n=== ${req.agent} was asked to save: ${req.summary}\n${req.files.join("\n")}\n`);
    return (await yes("Approve the save?")) ? { verdict: "approve", by: "operator" } : { verdict: "reject", by: "operator" };
  },
  async approveRequest(req: RequestCard): Promise<RequestChoice> {
    // run-once runs one task, so a request is shown and never started from here.
    console.log(`\n=== ${req.from} asks ${req.to} (${req.route}, Class ${req.class}): ${req.task}\nprompted by ${req.source}\n(run-once does not start requested runs; the team runtime does)\n`);
    return { choice: "reject", by: "terminal" };
  },
};

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flag = (n: string) => {
    const i = args.indexOf(n);
    if (i < 0) return undefined;
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
  };
  const skill = flag("--skill");
  const api = args.includes("--api");
  const pos = args.filter((a) => a !== "--api");
  const [agent, cls, ...rest] = pos;
  if (!agent || !["A", "B", "C"].includes(cls ?? "") || rest.length === 0) {
    console.error('usage: npm run run-once -- <agent> <A|B|C> "<task>" [--skill name] [--api]');
    process.exit(2);
  }
  // A run this command was interrupted in (Ctrl-C) left its worktree and branch.
  const removed = await reconcile(REPO_ROOT, path.join(DATA_DIR, "worktrees"), liveRunIds());
  if (removed.length) console.log(`cleaned up after dead runs: ${removed.join(", ")}`);
  const roster = loadRoster();
  const task = { id: `cli-${Date.now()}`, agent, class: cls as RunClass, skill, task: rest.join(" "), replyTo: { channel: "terminal", thread: "" }, credential: api ? ("api" as const) : defaultCredential() };
  const deps = { roster, cards: loadCards(undefined, roster.approvedBranch), approver: terminal };
  let out = await runTask(task, deps);
  if (out.status === "usage-limit") {
    const left = Math.max(0, roster.caps.apiDailyUsd - apiSpendToday());
    const choice = await terminal.chooseFallback({
      runId: task.id,
      agent,
      task: task.task,
      resetsAt: out.resetsAt,
      perRunCapUsd: Math.min(roster.caps.apiPerRunUsd, left),
      dailyLeftUsd: left,
    });
    if (choice === "api") out = await runTask({ ...task, credential: "api" }, deps);
  }
  console.log(JSON.stringify(out));
  rl.close();
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
