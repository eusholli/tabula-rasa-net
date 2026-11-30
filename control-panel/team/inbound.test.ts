import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The message handler with a stand-in team and router: a document sent back from the
 * library or dropped in a thread reaches the agent that owns it as a merge it can save on
 * the user's word, a file we never sent goes to the router with its text, and a file the
 * team cannot read is answered in plain words. No Slack and no model. npm test (the Word
 * cases are skipped, and said so, where pandoc is not installed).
 */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-inbound-"));
process.env.TEAM_DOCS_DIR = path.join(tmp, "documents");
process.env.TEAM_DATA_DIR = path.join(tmp, "data");
process.env.TEAM_INBOX_DIR = path.join(tmp, "inbox");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const main = async () => {
  const { handOverHandler, inboundHandler } = await import("./inbound.ts");
  const D = await import("./documents.ts");
  const R = await import("./returns.ts");
  const { copy } = await import("./copy.ts");
  const { registerThread, threadOwner } = await import("./delivery.ts");
  type Task = import("./runner.ts").Task;
  type Deps = Parameters<typeof inboundHandler>[0];

  const card = (name: string, channel: string) => ({ name, channel, description: `${name} work`, availableSkills: [], owns: [] });
  const cards = new Map([
    ["head-of-marketing", card("head-of-marketing", "hq")],
    ["strategist", card("strategist", "strategy")],
    ["intel", card("intel", "intel")],
  ]) as unknown as Deps["cards"];
  const roster = { enabled: ["head-of-marketing", "strategist", "intel"], approvers: [], display: {} } as unknown as Deps["roster"];
  const queued: Task[] = [];
  const routed: string[] = [];
  const handle = inboundHandler({
    roster,
    cards,
    classify: async (prompt) => {
      routed.push(prompt);
      return '{"agent": "intel", "skill": "", "mode": "answer", "why": "it reads what buyers say"}';
    },
    team: {
      status: () => "STATUS",
      runCommand: async () => null,
      enqueue: (t: Task) => {
        queued.push(t);
        return null;
      },
    },
    slack: () => ({ log: async () => {} }),
    shutdown: async () => {},
  });
  let ts = 1000;
  const msg = (o: { text?: string; files?: { name: string; path: string }[]; threadTs?: string; channelName?: string; docHint?: { id: string; v?: number } }) => ({
    channelName: o.channelName ?? "hq",
    text: o.text ?? "",
    user: "U1",
    ts: `${ts++}.0001`,
    threadTs: o.threadTs,
    files: o.files,
    docHint: o.docHint,
  });

  // A file we cannot read, with nothing said: answered in plain words, and nobody is started.
  const pdf = path.join(tmp, "deck.pdf");
  fs.writeFileSync(pdf, "%PDF-1.7");
  const noWords = await handle(msg({ files: [{ name: "deck.pdf", path: pdf }] }));
  check("an unreadable file alone is answered, not queued", noWords === copy.fileUnreadable("deck.pdf", "kind") && queued.length === 0, String(noWords));
  // With words, the words go ahead and the reply says the file could not be read.
  const withWords = await handle(msg({ text: "what do buyers say about pricing?", files: [{ name: "deck.pdf", path: pdf }] }));
  check("an unreadable file with words: the words are routed", queued.length === 1 && queued[0].agent === "intel" && String(withWords).endsWith(copy.fileUnreadable("deck.pdf", "kind")), String(withWords));

  // A word sent with a file is never a command.
  const txt = path.join(tmp, "status.txt");
  fs.writeFileSync(txt, "Notes from the analyst call.\n");
  const notCommand = await handle(msg({ text: "status", files: [{ name: "status.txt", path: txt }] }));
  check("'status' with a file is not the status command", notCommand !== "STATUS" && queued.length === 2);
  // A file we never sent goes to the router with its text, and the agent gets all of it.
  queued.length = 0;
  routed.length = 0;
  await handle(msg({ files: [{ name: "status.txt", path: txt }] }));
  check("a file of the user's own is routed by its text", routed.at(-1)?.includes("Notes from the analyst call") === true);
  check("and the agent reads it", queued[0]?.task.includes('attached a file, "status.txt"') && queued[0].task.includes("Notes from the analyst call"), queued[0]?.task);
  // Who asked rides with the task, by email when the surface gave one, else by Slack member.
  check("requester carried: Slack member without email", queued[0]?.requester?.surface === "slack" && (queued[0].requester as { slackId: string }).slackId === "U1");
  queued.length = 0;
  await handle({ ...msg({ text: "what do buyers say about onboarding?" }), from: { surface: "web", email: "colleague@example.com" } });
  check("requester carried: the panel login", queued[0]?.requester?.surface === "web" && (queued[0].requester as { email: string }).email === "colleague@example.com", JSON.stringify(queued[0]?.requester));

  // `b:` saves without a card only for an approver; anyone else's runs with one.
  (roster as { approvers: string[] }).approvers = ["UBOSS"];
  queued.length = 0;
  await handle(msg({ text: "b: refresh the battlecard" }));
  check("b: from someone who cannot approve runs with a card", queued[0]?.class === "C" && !/^b:/i.test(queued[0]?.task ?? ""), JSON.stringify(queued[0]?.class));
  queued.length = 0;
  await handle({ ...msg({ text: "b: refresh the battlecard" }), user: "UBOSS" });
  check("b: from an approver saves without a card", queued[0]?.class === "B");
  (roster as { approvers: string[] }).approvers = [];

  // The panel's Team page is routed like #hq, and refuses what only #hq may do.
  const fromPanel = (text: string, threadTs?: string) => ({ ...msg({ text, channelName: "@panel", threadTs }), from: { surface: "web" as const, email: "colleague@example.com" } });
  queued.length = 0;
  await handle(fromPanel("what do buyers say about support?"));
  check("panel: an unnamed message is routed like #hq", queued[0]?.agent === "intel" && queued[0]?.replyTo?.channel === "@panel", JSON.stringify(queued[0]?.replyTo));
  check("panel: status works", (await handle(fromPanel("status"))) === "STATUS");
  check("panel: restart is Slack's", (await handle(fromPanel("restart"))) === copy.slackOnlyCommand);
  check("panel: run a job is Slack's", (await handle(fromPanel("run daily-radar"))) === copy.slackOnlyCommand);

  if (!(await R.hasPandoc())) {
    console.log("inbound: pandoc not installed, Word returns skipped");
    console.log(failed ? `inbound: ${failed} failed` : "inbound: all pass");
    process.exit(failed ? 1 : 0);
  }

  const cwd = path.join(tmp, "repo");
  fs.mkdirSync(path.join(cwd, "research", "acme", "strategy"), { recursive: true });
  const rel = "research/acme/strategy/plan.md";
  fs.writeFileSync(path.join(cwd, rel), "# Plan\n\nWe sell to the platform lead first.\n");
  const { entry, version } = await D.publishDocument({ rel, cwd, agent: "strategist", area: "Strategy", ctx: {} });
  const docx = version.files.find((f) => f.kind === "docx")!.path;

  // Sent back from the panel's library, saying to apply it: the owner merges it, and may save on those words.
  queued.length = 0;
  routed.length = 0;
  const lib = await handle({ ...msg({ text: "Please apply this", files: [{ name: "Plan, version 1.docx", path: docx }], docHint: { id: entry.id } }), user: "library" });
  const t = queued[0];
  check("a library return goes to the document's owner", t?.agent === "strategist", t?.agent);
  check("as a merge held until the user says save", t?.turn?.mode === "co-create" && t.turn.userTurn === true && t.turn.words === "Please apply this", JSON.stringify(t?.turn));
  check("with the merge instructions and the user's words", t?.task.includes(rel) && t.task.includes('With it they wrote: "Please apply this"') && /verbatim/.test(t.task), t?.task.slice(0, 300));
  check("and the reply says who has it", lib === copy.returnedOnIt("strategist", entry.title, 1), String(lib));
  check("the router is not asked to choose the agent", routed.every((p) => !p.includes("- intel")), routed.join("\n---\n").slice(0, 400));

  // Dropped in a thread Strategy already holds: the same conversation continues.
  const thread = `${ts++}.0001`;
  registerThread({ channel: "hq", thread }, { agent: "strategist", task: "revisit the plan" });
  queued.length = 0;
  await handle(msg({ threadTs: thread, files: [{ name: "mine.docx", path: docx }], docHint: undefined }));
  check("a return in the owner's thread is a follow-up there", queued[0]?.agent === "strategist" && queued[0].task.startsWith("The user sent back an edited copy"), queued[0]?.task.slice(0, 200));

  // Dropped in a thread another agent holds unsaved work in: the user is told, and nothing is lost.
  const busy = `${ts++}.0001`;
  registerThread({ channel: "hq", thread: busy }, { agent: "intel", task: "a sweep", session: { key: "k-busy", id: "s1", mode: "co-create", wip: true, lastAt: new Date().toISOString() } as never });
  queued.length = 0;
  const held = await handle(msg({ threadTs: busy, files: [{ name: "Plan, version 1.docx", path: docx }] }));
  check("a return into another agent's unsaved thread is held back", held === copy.heldByOther("intel") && queued.length === 0, String(held));
  check("and that thread is still the other agent's", threadOwner({ channel: "hq", thread: busy })?.agent === "intel");

  // A reply while the conversation's change waits on its card revises it, and never starts a turn.
  {
    const { holdTurn, releaseTurn } = await import("./thread-session.ts");
    // A class, as SlackApprover is: its methods read `this`, so a call detached from the object throws
    // here as it did in production (2026-11-24, "Cannot read properties of undefined (reading 'diffIn')").
    class Card {
      open = true;
      fail = false;
      revisingNow = false;
      asked: { words: string; who: unknown }[] = [];
      approvedBy: string[] = [];
      async log(): Promise<void> {}
      waitsOnDiff(): boolean {
        return this.open;
      }
      async reviseFromThread(_to: unknown, words: string, who: unknown): Promise<boolean> {
        if (this.fail) throw new Error("the agent could not be reached");
        this.asked.push({ words, who });
        return true;
      }
      async approveFromThread(_to: unknown, user: string): Promise<"ok" | "gone" | "revising"> {
        if (this.revisingNow) return "revising";
        this.approvedBy.push(user);
        this.open = false;
        return "ok";
      }
    }
    const card = new Card();
    const { asked, approvedBy } = card;
    const said: string[] = [];
    const parkedRoster = { ...roster, approvers: ["boss@x.io"] } as unknown as Deps["roster"];
    const handleCard = inboundHandler({
      roster: parkedRoster,
      cards,
      classify: async () => '{"agent": "intel", "skill": "", "mode": "task", "why": "x"}',
      team: { status: () => "", runCommand: async () => null, enqueue: (t: Task) => (queued.push(t), null) },
      slack: () => card,
      say: async (_to, text) => void said.push(text),
      shutdown: async () => {},
    });
    const th = `${ts++}.0001`;
    const web = { channel: "web", thread: th };
    registerThread(web, { agent: "intel", task: "a market report", session: { key: "k-card", id: "s9", mode: "task", lastAt: new Date().toISOString() } as never });
    holdTurn("k-card");
    queued.length = 0;
    const wmsg = (text: string, email: string) => ({ channelName: "web", text, user: email, ts: `${ts++}.0001`, threadTs: th, from: { surface: "web" as const, email } });
    const r1 = await handleCard(wmsg("yes, do the deeper search", "ceo@x.io"));
    await new Promise((r) => setTimeout(r, 0));
    check("a reply on a waiting card goes to the agent as a revision", r1 === copy.revisingOnCard("intel") && asked.length === 1 && asked[0].words === "yes, do the deeper search" && queued.length === 0, String(r1));
    card.revisingNow = true;
    const rw = await handleCard(wmsg("save it", "boss@x.io"));
    check("save it while the revision runs is refused until the new card is up", rw === copy.waitForRevision("intel") && approvedBy.length === 0, String(rw));
    card.revisingNow = false;
    card.fail = true;
    const rf = await handleCard(wmsg("make it shorter", "ceo@x.io"));
    await new Promise((r) => setTimeout(r, 0));
    check("a revision that fails tells the person, and keeps their words for the agent", rf === copy.revisingOnCard("intel") && said.join() === copy.reviseFailed && queued.length === 0, `${rf} | ${said.join(" | ")}`);
    card.fail = false;
    const r2 = await handleCard(wmsg("save it", "ceo@x.io"));
    check("someone who is not an approver cannot approve it by saying so", r2 === copy.onlyApproverSaves && approvedBy.length === 0, String(r2));
    const r3 = await handleCard(wmsg("looks good, save it", "boss@x.io"));
    check("an approver's save it is the card's Approve", r3 === copy.approvedInThread && approvedBy.join() === "boss@x.io", String(r3));
    // The card is decided and the run is landing: a reply now waits for the turn, and is taken after it.
    const r4 = await handleCard(wmsg("also send me the PDF", "ceo@x.io"));
    const r5 = await handleCard(wmsg("and a short summary", "ceo@x.io"));
    check("a reply while the turn runs is queued, not dropped", r4 === copy.queuedReply && r5 === copy.queuedReply && queued.length === 0, `${r4} ${r5}`);
    releaseTurn("k-card");
    await new Promise((r) => setTimeout(r, 20));
    check("the queued replies run as one turn once it is free", queued.length === 1 && queued[0].task.includes("make it shorter") && queued[0].task.includes("also send me the PDF") && queued[0].task.includes("and a short summary"), JSON.stringify(queued.map((q) => q.task)));
    check("and its answer is posted", said.length === 2, said.join(" | "));
    queued.length = 0;
  }

  // A run hands the user's request on: the thread changes owner and the request starts there, once.
  const handed: Task[] = [];
  const handOver = handOverHandler({
    roster,
    cards,
    classify: async () => '{"agent": "strategist", "skill": "", "mode": "co-create", "why": "x"}',
    team: { status: () => "", runCommand: async () => null, enqueue: (t: Task) => (handed.push(t), null) },
    slack: () => ({ log: async () => {} }),
    shutdown: async () => {},
  });
  const hq = { channel: "hq", thread: `${ts++}.0001` };
  registerThread(hq, { agent: "head-of-marketing", task: "fill in the strategy", said: "the user: fill in the strategy" });
  (threadOwner(hq) as { extraSpend?: unknown }).extraSpend = { approvedAt: "x" };
  const from = { id: "adhoc-1", agent: "head-of-marketing", class: "C" as const, task: "t", replyTo: hq, turn: { key: "k", mode: "co-create" as const, userTurn: true, words: "fill in the strategy" } };
  const err = await handOver(from, "strategist", "it owns the strategy");
  check("a hand-off moves the thread to the owner", err === null && threadOwner(hq)?.agent === "strategist", String(err));
  check("the owner gets the user's words, once, as a new conversation", handed.length === 1 && handed[0].agent === "strategist" && handed[0].handedFrom === "head-of-marketing"
    && handed[0].turn?.userTurn === true && !handed[0].turn?.resume && handed[0].task.includes('"fill in the strategy"'), JSON.stringify(handed[0]));
  check("the old owner's spend approval does not travel", !threadOwner(hq)?.extraSpend);
  check("a hand-off to an agent not on the team is refused", (await handOver(from, "web", "x")) !== null && handed.length === 1);

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `inbound: ${failed} failed` : "inbound: all pass");
  process.exit(failed ? 1 : 0);
};
void main();
