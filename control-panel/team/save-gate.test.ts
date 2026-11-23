import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The save gate after the card: an approved save lands exactly what was pinned when it was asked
 * for, and refuses when the conversation moved on or holds nothing. These runs call no model, so
 * the test drives the real runner over a scratch repository.
 *
 *   npm test
 */

const repo = fs.mkdtempSync(path.join(os.tmpdir(), "team-gate-repo-"));
process.env.MKT_AGENTS_ROOT = repo;
process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-gate-data-"));
process.env.TEAM_DOCS_DIR = path.join(process.env.TEAM_DATA_DIR, "documents");

const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, encoding: "utf8" }).trim();
git("init", "-q", "-b", "main");
git("config", "user.email", "test@example.com");
git("config", "user.name", "test");
fs.mkdirSync(path.join(repo, ".cline/skills/strategy"), { recursive: true });
fs.writeFileSync(path.join(repo, ".cline/skills/strategy/SKILL.md"), "# strategy\n");
fs.mkdirSync(path.join(repo, "docs"));
fs.writeFileSync(path.join(repo, "docs/plan.md"), "first\n");
git("add", "-A");
git("commit", "-qm", "base");
git("branch", "team-approved-gate");

const { runTask, requesterOf, requestSave, saveWaitsIn, planLimitHit } = await import("./runner.ts");
const { wipBranch } = await import("./thread-session.ts");
const { readAudit } = await import("./audit.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

// The plan's limit: a spent window pauses the run only when usage credits do not carry it on.
check("a spent window with no credits is the plan's limit", planLimitHit({ status: "rejected", overageStatus: "rejected" }));
check("a spent window on usage credits runs on", !planLimitHit({ status: "rejected", overageStatus: "allowed", isUsingOverage: true, overageInUse: true }));
check("credits allowed but not yet in use still run on", !planLimitHit({ status: "rejected", overageStatus: "allowed_warning" }));
check("an open window is no limit", !planLimitHit({ status: "allowed_warning" }));

/** A conversation's held changes: a commit on its wip branch, as a turn leaves them. */
function hold(key: string, text: string): string {
  const wip = wipBranch(key);
  const parent = git("branch", "--list", wip) ? wip : "team-approved-gate";
  git("checkout", "-q", "-B", "scratch", parent);
  fs.writeFileSync(path.join(repo, "docs/plan.md"), text);
  git("commit", "-qam", `hold ${text.trim()}`);
  const sha = git("rev-parse", "HEAD");
  git("update-ref", `refs/heads/${wip}`, sha);
  git("checkout", "-q", "main");
  return sha;
}

const said: string[] = [];
const approver = {
  reply: async (_t: unknown, text: string) => void said.push(text),
  post: async () => ({ channel: "hq", thread: "1.1" }),
  shareFile: async () => {},
  offerDocument: async () => {},
  log: async () => {},
  announce: async () => {},
  ask: async () => {},
  approveAction: async () => "reject" as const,
  approveDiff: async () => ({ verdict: "reject" as const, by: "U1" }),
  chooseFallback: async () => "cancel" as const,
  approveRequest: async () => ({ choice: "reject" as const, by: "U1" }),
  approveSave: async () => ({ verdict: "reject" as const, by: "U1" }),
};
const roster = {
  approvedBranch: "team-approved-gate",
  baseBranch: "main",
  publish: "none",
  approvers: ["UBOSS"],
  enabled: ["strategist"],
  caps: { apiPerRunUsd: 1, maxTurns: 5 },
  channels: {},
  display: {},
  schedule: [],
};
const cards = new Map([["strategist", { name: "strategist", description: "", skills: ["strategy"], availableSkills: ["strategy"], owns: ["docs/"], channel: "strategy", parked: false, body: "" }]]);
const deps = { roster, cards, approver } as never;
const colleague = { surface: "web" as const, email: "colleague@example.com" };
const to = { channel: "@panel", thread: "wgate0001" };
const task = (key: string, pinned: string) => ({
  id: `save-${key}`,
  agent: "strategist",
  class: "C" as const,
  replyTo: to,
  task: "Save the changes held in this conversation: rewrote the plan",
  turn: { key, mode: "co-create" as const, userTurn: false, words: "save it" },
  requester: colleague,
  approvedSave: { pinned, summary: "rewrote the plan", by: "UBOSS" },
});

// Approve with nothing moved: what was pinned lands, and the record names both people.
const pinned = hold("kgate1", "second\n");
const out = await runTask(task("kgate1", pinned) as never, deps);
check("an unchanged pin lands", out.status === "landed", JSON.stringify(out));
check("the approved branch has the held change", git("show", "team-approved-gate:docs/plan.md") === "second");
const msg = git("log", "-1", "--format=%B", "team-approved-gate");
check("the landing names who asked and who approved", /Requested-by: colleague@example\.com/.test(msg) && /Approved-by: slack:UBOSS/.test(msg), msg);
check("the held branch is dropped once saved", git("branch", "--list", wipBranch("kgate1")) === "");
check("the thread is told it is saved", said.some((s) => /Saved/.test(s)), said.join(" | "));
check("the requester is never told they agreed", !said.some((s) => /as you agreed/.test(s)), said.join(" | "));
check("audit: the landing is recorded", readAudit().some((r) => r.event === "landed" && r.requester === "colleague@example.com"));
check("requester carried", requesterOf(task("x", "y") as never)?.surface === "web");

// The conversation changed after the save was asked for: nothing lands.
said.length = 0;
const asked = hold("kgate2", "third\n");
hold("kgate2", "fourth\n");
const moved = await runTask(task("kgate2", asked) as never, deps);
check("a moved pin is refused", moved.status === "nothing-to-land" && git("show", "team-approved-gate:docs/plan.md") === "second", JSON.stringify(moved));
check("the thread is told why", said.some((s) => /changed after the save/.test(s)), said.join(" | "));
check("the changes stay held", git("branch", "--list", wipBranch("kgate2")) !== "");

// Nothing held any more: nothing lands.
said.length = 0;
const gone = await runTask(task("kgate3", asked) as never, deps);
check("a dropped conversation saves nothing", gone.status === "nothing-to-land" && said.some((s) => /no longer held/.test(s)), said.join(" | "));

// A card covers its own files. Approve saves those only, other edits stay held, and an edit to another
// file after the card was raised does not block it; an edit to the card's own file does.
{
  const G = await import("./git.ts");
  const holdMany = (key: string, files: Record<string, string>): void => {
    const wip = wipBranch(key);
    git("checkout", "-q", "-B", "scratch", git("branch", "--list", wip) ? wip : "team-approved-gate");
    for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(repo, f), body);
    git("add", "-A");
    git("commit", "-qm", `hold ${key}`);
    git("update-ref", `refs/heads/${wipBranch(key)}`, git("rev-parse", "HEAD"));
    git("checkout", "-q", "main");
  };
  const scoped = (key: string, pin: string) => ({ ...task(key, pin), approvedSave: { pinned: pin, summary: "rewrote the plan", by: "UBOSS", files: ["docs/plan.md"] } });

  said.length = 0;
  holdMany("kgate4", { "docs/plan.md": "scoped plan\n", "docs/side.md": "side note\n" });
  const pin4 = await G.contentPin(repo, wipBranch("kgate4"), ["docs/plan.md"]);
  holdMany("kgate4", { "docs/side.md": "side note, edited after the card\n" });
  const part = await runTask(scoped("kgate4", pin4) as never, deps);
  check("an approved card saves its files despite a later routine edit", part.status === "landed" && git("show", "team-approved-gate:docs/plan.md") === "scoped plan", JSON.stringify(part));
  check("an approved card leaves other edits unsaved", !git("ls-tree", "--name-only", "team-approved-gate", "docs/").includes("docs/side.md"));
  check("those edits stay held in the conversation", git("show", `${wipBranch("kgate4")}:docs/side.md`) === "side note, edited after the card");
  check("the conversation holds only the other edits now", (await G.changedSince(repo, "team-approved-gate", wipBranch("kgate4"))).join() === "docs/side.md");
  check("the thread is told the rest is still held", said.some((s) => /other changes here are still held/.test(s)), said.join(" | "));

  said.length = 0;
  holdMany("kgate5", { "docs/plan.md": "plan five\n" });
  const pin5 = await G.contentPin(repo, wipBranch("kgate5"), ["docs/plan.md"]);
  holdMany("kgate5", { "docs/plan.md": "plan five, changed\n" });
  const refused = await runTask(scoped("kgate5", pin5) as never, deps);
  check("a change to the card's own file is refused", refused.status === "nothing-to-land" && git("show", "team-approved-gate:docs/plan.md") === "scoped plan", JSON.stringify(refused));

  const E = await import("./exceptions.ts");
  check("save beside a card takes what it does not cover", E.savesNow(["a.md", "strategy.md", "b.md"], false, ["a.md"]).join() === "b.md");
  check("an approver beside a card saves even protected files it does not cover", E.savesNow(["a.md", "strategy.md"], true, ["a.md"]).join() === "strategy.md");
  check("with no card, a colleague saves the routine part", E.savesNow(["a.md", "strategy.md"], false).join() === "a.md");
}

// The card itself: Approve queues the save run with the pin, Reject tells a Slack thread and queues nothing.
const queued: { id: string; approvedSave?: { pinned: string; by: string }; requester?: unknown }[] = [];
const cardsRaised: { files: string[]; origin?: { requester?: unknown; words?: string }; asks?: unknown[]; diff?: string }[] = [];
let verdict: "approve" | "reject" = "approve";
const cardDeps = {
  roster, cards,
  approver: { ...approver, approveSave: async (r: { files: string[] }) => (cardsRaised.push(r), { verdict, by: "UBOSS", reason: verdict === "reject" ? "drop the date" : undefined }) },
  enqueue: (t: never) => void queued.push(t),
} as never;
const asker = { id: "adhoc-1", agent: "strategist", class: "C" as const, replyTo: to, task: "save it", requester: colleague };
let release: (d: unknown) => void = () => {};
requestSave(asker as never, { ...(cardDeps as object), approver: { ...approver, approveSave: () => new Promise((r) => (release = r)) } } as never, { runId: "r0", pinned: "abcdef1234", summary: "x", files: [], thread: to });
check("a save waiting on its card is known in its thread, and only there", saveWaitsIn(to) && !saveWaitsIn({ channel: "hq", thread: "9.9" }));
release({ verdict: "cancel", by: undefined });
await new Promise((r) => setTimeout(r, 20));
check("a decided card no longer waits", !saveWaitsIn(to));
requestSave(asker as never, cardDeps, { runId: "r1", pinned: "abcdef1234", summary: "rewrote the plan", files: ["docs/plan.md"], thread: to, words: "rewrite the plan around three bets", asks: [{ by: "colleague@example.com", words: "rewrite the plan around three bets" }], diff: "+three bets" });
await new Promise((r) => setTimeout(r, 20));
check("a non-approver's save raises a card naming them", cardsRaised.length === 1 && (cardsRaised[0].origin?.requester as { email?: string })?.email === "colleague@example.com");
check("the card quotes the request that made the change, not the save", cardsRaised[0].origin?.words === "rewrite the plan around three bets" && cardsRaised[0].asks?.length === 1 && cardsRaised[0].diff === "+three bets", JSON.stringify(cardsRaised[0]));
check("approve queues the save with its pin", queued.length === 1 && queued[0].approvedSave?.pinned === "abcdef1234" && queued[0].approvedSave?.by === "UBOSS", JSON.stringify(queued));
said.length = 0;
verdict = "reject";
requestSave(asker as never, cardDeps, { runId: "r2", pinned: "abcdef1234", summary: "x", files: [], thread: { channel: "hq", thread: "1.2" } });
await new Promise((r) => setTimeout(r, 20));
check("reject queues nothing and tells a Slack thread", queued.length === 1 && said.some((s) => /turned down/.test(s)), said.join(" | "));
check("the reject names who decided and the reason", said.some((s) => /drop the date/.test(s) && /still held/.test(s)), said.join(" | "));

// The documents a save sends: the one offered in this conversation, at its saved version, and not the
// working files saved beside it. The same words already on a card are not sent again.
{
  const D = await import("./documents.ts");
  const docTo = { channel: "@panel", thread: "wgatedocs" };
  const cardsSent: { title: string; v?: number }[] = [];
  const docDeps = { roster, cards, approver: { ...approver, offerDocument: async (_t: unknown, o: { title: string; ref: { v?: number } }) => void cardsSent.push({ title: o.title, v: o.ref.v }) } } as never;
  const offered = fs.mkdtempSync(path.join(os.tmpdir(), "team-gate-offered-"));
  fs.mkdirSync(path.join(offered, "docs"));
  const holdDocs = (key: string, files: Record<string, string>): string => {
    const wip = wipBranch(key);
    git("checkout", "-q", "-B", "scratch", "team-approved-gate");
    for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(repo, f), body);
    git("add", "-A");
    git("commit", "-qm", `hold ${key}`);
    const sha = git("rev-parse", "HEAD");
    git("update-ref", `refs/heads/${wip}`, sha);
    git("checkout", "-q", "main");
    return sha;
  };
  const docTask = (key: string, pinned: string) => ({ ...task(key, pinned), replyTo: docTo });

  // The person was sent an earlier draft of the plan; the save holds a new one plus two working files.
  fs.writeFileSync(path.join(offered, "docs/plan.md"), "# The plan\n\nAn earlier draft.\n");
  const first = await D.publishDocument({ rel: "docs/plan.md", cwd: offered, agent: "strategist", ctx: {} });
  D.noteSentTo(first.entry.id, first.version.v, docTo);
  const p1 = holdDocs("kgatedocs1", { "docs/plan.md": "# The plan\n\nThe saved words.\n", "docs/draft.md": "# The plan\n\nA working copy.\n", "docs/notes.md": "# Notes\n\nFor the agent.\n" });
  const saved = await runTask(docTask("kgatedocs1", p1) as never, docDeps);
  check("a save with documents lands", saved.status === "landed", JSON.stringify(saved));
  check("the save sends only the document offered here, at its next version", cardsSent.length === 1 && cardsSent[0].title === "The plan" && cardsSent[0].v === 2, JSON.stringify(cardsSent));
  check("the saved version is agreed and known as sent", D.findDoc(first.entry.id)?.versions.at(-1)?.status === "agreed" && D.wasSentTo(first.entry.id, 2, docTo));

  // A later save that leaves the plan's words as the person already has them sends no card.
  cardsSent.length = 0;
  const p2 = holdDocs("kgatedocs2", { "docs/notes.md": "# Notes\n\nMore for the agent.\n" });
  const quiet = await runTask(docTask("kgatedocs2", p2) as never, docDeps);
  check("a save with no offered document changed sends no card", quiet.status === "landed" && cardsSent.length === 0, JSON.stringify(cardsSent));

  // The usual path: a turn offered the plan, then the person said save. The saved words are the ones on
  // that card, so the version keeps its number, is marked agreed, and no second card goes out.
  // A draft an earlier turn here offered and never saved ends when this conversation's save does.
  fs.writeFileSync(path.join(offered, "docs/aside.md"), "# An aside\n\nNever saved.\n");
  const aside = await D.publishDocument({ rel: "docs/aside.md", cwd: offered, agent: "strategist", ctx: {}, origin: { run: "an-earlier-turn", thread: D.threadKey(docTo) } });
  cardsSent.length = 0;
  fs.writeFileSync(path.join(offered, "docs/plan.md"), "# The plan\n\nThe third words.\n");
  const third = await D.publishDocument({ rel: "docs/plan.md", cwd: offered, agent: "strategist", ctx: {} });
  D.noteSentTo(third.entry.id, third.version.v, docTo);
  const p3 = holdDocs("kgatedocs3", { "docs/plan.md": "# The plan\n\nThe third words.\n" });
  const same = await runTask(docTask("kgatedocs3", p3) as never, docDeps);
  const latest = D.findDoc(third.entry.id)?.versions.at(-1);
  check("a save of the words already on a card sends no second card", same.status === "landed" && cardsSent.length === 0, JSON.stringify(cardsSent));
  check("that version keeps its number and is agreed", latest?.v === third.version.v && latest?.status === "agreed", JSON.stringify(latest));
  check("the save's end turns down the thread's unsaved draft", D.findDoc(aside.entry.id)?.versions.at(-1)?.status === "rejected", JSON.stringify(D.findDoc(aside.entry.id)?.versions.at(-1)));
  check("and leaves no draft in the conversation", D.draftsIn(docTo).length === 0, JSON.stringify(D.draftsIn(docTo)));
  fs.rmSync(offered, { recursive: true, force: true });
}

fs.rmSync(repo, { recursive: true, force: true });
if (failed) {
  console.error(`save-gate: ${failed} failed`);
  process.exit(1);
}
console.log("save-gate: all pass");
