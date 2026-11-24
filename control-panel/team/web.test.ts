import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The panel's Team page as the runtime sees it: the inbox the panel writes, the thread files only
 * the runtime writes, and the router that sends a panel thread's words to the panel and every card
 * to Slack.
 *
 *   npm test
 */

process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-web-"));
const { WebSurface, WEB_INBOX, WEB_INDEX, listThreads, newThreadId, readEntries, readMeta, THREAD_ID, validDecide } = await import("./web.ts");
const { Surfaces } = await import("./surfaces.ts");
const { WEB, isWeb } = await import("./approver.ts");
const { readAudit } = await import("./audit.ts");
const { readWaiting } = await import("./status.ts");
const { slackOnly } = await import("./inbound.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const web = new WebSurface();

// ---- ids ----
const id = newThreadId();
check("thread id is safe", THREAD_ID.test(id) && /^[a-z0-9]+$/.test(id), id);
check("isWeb", isWeb({ channel: WEB, thread: id }) && !isWeb({ channel: "hq", thread: "1.2" }) && !isWeb({ channel: "web", thread: "1.2" }));

// ---- the inbox: a new conversation with a file, then a reply ----
fs.writeFileSync(path.join(WEB_INBOX, "mabc12345-0-notes.txt"), "some notes");
fs.writeFileSync(
  path.join(WEB_INBOX, "mabc12345.json"),
  JSON.stringify({ id: "mabc12345", thread: id, new: true, text: "Draft the pricing page", email: "Colleague@Example.com", files: [{ name: "notes.txt", stored: "mabc12345-0-notes.txt" }] }),
);
fs.writeFileSync(path.join(WEB_INBOX, "mabc12399.json"), JSON.stringify({ id: "mabc12399", thread: id, text: "and keep it short", email: "ceo@example.com" }));
// One naming a file the panel did not write beside it, and one that is not a message at all.
fs.writeFileSync(path.join(WEB_INBOX, "mabc12400.json"), JSON.stringify({ id: "mabc12400", thread: id, text: "x", email: "a@b.co", files: [{ name: "p", stored: "../../etc/passwd" }] }));
fs.writeFileSync(path.join(WEB_INBOX, "mzzz00001.json"), "{not json");

const turns: { to: { channel: string; thread: string }; text: string; files: number; isNew?: boolean }[] = [];
const n = await web.scan(async (t) => {
  turns.push({ to: t.to, text: t.msg.text, files: t.files.length, isNew: t.msg.new });
});
check("scan takes the good messages, oldest first", n === 3 && turns[0].text === "Draft the pricing page" && turns[1].text === "and keep it short", JSON.stringify(turns));
check("a new conversation is answered in it", turns[0].to.channel === WEB && turns[0].to.thread === id && turns[0].isNew === true);
check("the attachment is moved to the runtime's inbox", turns[0].files === 1);
check("a file outside the message is never taken", turns[2].files === 0);
check("a malformed message is set aside", fs.existsSync(path.join(WEB_INBOX, "mzzz00001.json.bad")));
check("the inbox is empty of taken messages", !fs.readdirSync(WEB_INBOX).some((f) => f.endsWith(".json") || f.endsWith(".taking")));

const meta = readMeta(id)!;
check("meta: started by the login, lower-cased", meta.startedBy === "colleague@example.com", meta.startedBy);
check("meta: titled by the first words", meta.title === "Draft the pricing page");
let entries = readEntries(id);
check("each person's words are recorded with who wrote them", entries[0].kind === "user" && entries[0].by === "colleague@example.com" && entries[1].kind === "user" && (entries[1] as { by: string }).by === "ceo@example.com");
check("an attachment is named on the message", (entries[0] as { files?: string[] }).files?.[0] === "notes.txt");
check("a second scan takes nothing", (await web.scan(async () => {})) === 0);

// ---- a retired suggestion message ----
{
  const t2 = newThreadId();
  fs.writeFileSync(path.join(WEB_INBOX, "msug00002.json"), JSON.stringify({ id: "msug00002", thread: t2, text: "", email: "ceo@example.com", suggestion: { id: "r-0a1b2c3e", do: "delete" } }));
  const k = await web.scan(async () => {});
  check("a suggestion message from an older panel is set aside", k === 0 && fs.existsSync(path.join(WEB_INBOX, "msug00002.json.bad")) && !readMeta(t2));
}

// Two people at once: a slow message in one conversation never holds up another's, and each
// conversation keeps its own order.
{
  const a = "wpar0001aa", b = "wpar0002bb";
  const drop = (mid: string, thread: string, text: string, email: string) =>
    fs.writeFileSync(path.join(WEB_INBOX, `${mid}.json`), JSON.stringify({ id: mid, thread, new: mid.endsWith("1"), text, email }));
  drop("mpar00001", a, "first in a", "ceo@example.com");
  drop("mpar00002", a, "second in a", "ceo@example.com");
  drop("mpar00011", b, "first in b", "colleague@example.com");
  const order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const scanned = web.scan(async (t) => {
    if (t.msg.text === "first in a") await gate;
    order.push(t.msg.text);
  });
  await new Promise((r) => setTimeout(r, 50));
  check("another conversation goes ahead while one is slow", order.join("|") === "first in b", order.join("|"));
  release();
  await scanned;
  check("one conversation's messages keep their order", order.join("|") === "first in b|first in a|second in a", order.join("|"));
}

// ---- what the team says ----
const to = { channel: WEB, thread: id };
await web.working(to, "content", true);
check("working: shown while an agent works", readMeta(id)?.working === "content");
await web.reply(to, "Here is the draft. :white_check_mark:");
entries = readEntries(id);
const last = entries[entries.length - 1] as { kind: string; agent?: string; text: string };
check("reply: attributed to the agent at work", last.kind === "agent" && last.agent === "content", JSON.stringify(last));
check("reply: shortcodes are characters", last.text.includes("✅"), last.text);
await web.working(to, "content", false);
check("working: cleared when the run ends", readMeta(id)?.working === undefined && readMeta(id)?.agent === "content");
check("answeredAt: set when the run ends, in the file and the index", !!readMeta(id)?.answeredAt && (JSON.parse(fs.readFileSync(WEB_INDEX, "utf8")) as { threads: { id: string; answeredAt?: string }[] }).threads.find((x) => x.id === id)?.answeredAt === readMeta(id)?.answeredAt);

await web.ask(to, { questions: [{ question: "Which tone?", options: [{ label: "Plain" }, { label: "Bold" }] }] });
const asked = readEntries(id).at(-1) as { kind: string; options: string[]; questions: { question: string }[] };
check("ask: options become buttons", asked.kind === "ask" && asked.options.join() === "Plain,Bold");
check("ask: the question is kept whole", asked.questions.length === 1 && asked.questions[0].question === "Which tone?", JSON.stringify(asked));
check("ask: waits on the panel", readWaiting().some((w) => w.id === `q:${id}` && w.where === "panel"));
web.appendUser(id, "ceo@example.com", "Plain");
check("a reply answers the question", !readWaiting().some((w) => w.id === `q:${id}`));

// Several questions in one call are one entry, answered once; multiSelect and descriptions survive.
const beforeAsk = readEntries(id).length;
await web.ask(to, {
  questions: [
    { question: "Which buyers?", header: "Buyers", multiSelect: true, options: [{ label: "CFO", description: "Owns the budget" }, { label: "CTO" }] },
    { question: "Which tone?", header: "Tone", options: [{ label: "Plain" }, { label: "Bold" }] },
  ],
});
const form = readEntries(id).slice(beforeAsk) as { kind: string; questions: { header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] }[] }[];
check("ask: several questions are one entry", form.length === 1 && form[0].kind === "ask" && form[0].questions.length === 2, JSON.stringify(form));
check("ask: multiSelect, header and descriptions kept", form[0].questions[0].multiSelect === true && form[0].questions[0].header === "Buyers" && form[0].questions[0].options[0].description === "Owns the budget");
check("ask: one waiting item names how many", readWaiting().filter((w) => w.id === `q:${id}`).length === 1 && /1 more question/.test(readWaiting().find((w) => w.id === `q:${id}`)!.what));
web.appendUser(id, "ceo@example.com", "Buyers: CFO, CTO\nTone: Plain");

await web.offerDocument(to, { title: "Pricing page", files: [{ kind: "docx", label: "Word", size: 100 }, { kind: "pdf", label: "PDF", size: 200 }], ref: { doc: "pricing", v: 3 } });
const doc = readEntries(id).at(-1) as { kind: string; files: { href: string }[]; libraryUrl?: string };
check("doc: a link per format, through the library route", doc.kind === "doc" && doc.files[0].href === "/api/documents/pricing/3/docx" && doc.files[1].href === "/api/documents/pricing/3/pdf", JSON.stringify(doc));
check("doc: the library link is the panel's own", doc.libraryUrl === "/documents#pricing");

await web.shareFile(to, { name: "table.csv", content: "a,b\n1,2\n" });
const file = readEntries(id).at(-1) as { kind: string; href: string; size: number; name: string };
check("file: held and linked by token", file.kind === "file" && /^\/api\/team\/held\/[0-9a-f-]{36}$/.test(file.href) && file.size === 8 && file.name === "table.csv", JSON.stringify(file));

await web.note(to, "On it.");
check("note: the team's own line", readEntries(id).at(-1)?.kind === "team");

check("entries after a seq", readEntries(id, readMeta(id)!.seq - 1).length === 1);
check("listThreads", listThreads().some((t) => t.id === id));

// ---- the router: words where the conversation is, cards in Slack ----
const slackCalls: string[] = [];
type Hooks = { raised?: (e: unknown) => Promise<void>; decided?: (e: unknown) => Promise<void>; revising?: (e: unknown) => Promise<void>; revised?: (e: unknown) => Promise<void> };
const fakeSlack = {
  hooks: {} as Hooks,
  reply: async (t: { channel: string }) => void slackCalls.push(`reply:${t.channel}`),
  post: async () => (slackCalls.push("post"), { channel: "hq", thread: "9.9" }),
  shareFile: async () => void slackCalls.push("shareFile"),
  offerDocument: async () => void slackCalls.push("offerDocument"),
  ask: async () => void slackCalls.push("ask"),
  log: async () => void slackCalls.push("log"),
  announce: async () => void slackCalls.push("announce"),
  approveAction: async () => (slackCalls.push("approveAction"), "approve" as const),
  approveDiff: async () => (slackCalls.push("approveDiff"), { verdict: "approve" as const, by: "U1" }),
  chooseFallback: async () => (slackCalls.push("chooseFallback"), "wait" as const),
  approveRequest: async () => (slackCalls.push("approveRequest"), { choice: "approve" as const, by: "U1" }),
};
const s = new Surfaces(fakeSlack as never, web);
const before = readEntries(id).length;
await s.reply(to, "to the panel");
await s.reply({ channel: "hq", thread: "1.2" }, "to slack");
check("router: a panel thread's reply stays on the panel", readEntries(id).length === before + 1 && slackCalls.join() === "reply:hq", slackCalls.join());
await s.working({ channel: "hq", thread: "1.2" }, "content", true);
check("router: Slack ignores working", slackCalls.length === 1);
await s.approveDiff({ thread: to } as never);
check("router: a card from the panel goes to Slack", slackCalls.includes("approveDiff"));

// The hooks Slack fires around a card from the panel.
const origin = { requester: { surface: "web" as const, email: "colleague@example.com" }, words: "Draft the pricing page" };
await fakeSlack.hooks.raised!({ id: "card-1", what: "Content has changes ready for you", thread: to, origin });
check("hook: the conversation shows the card waiting", readMeta(id)?.pending.length === 1 && readEntries(id).at(-1)?.kind === "pending");
await fakeSlack.hooks.decided!({ id: "card-1", what: "Content has changes ready for you", thread: to, origin, value: "approve", by: "U1" });
check("hook: the decision clears it and says so", readMeta(id)?.pending.length === 0 && readEntries(id).at(-1)?.kind === "decision");
const rows = readAudit();
check("audit: raised and decided, with the requester", rows.some((r) => r.event === "card-raised" && r.requester === "colleague@example.com" && r.surface === "web") && rows.some((r) => r.event === "card-decided" && r.decision === "approve"), JSON.stringify(rows));
// A save turned down with a reason: a cross, who decided, the reason, and where the changes are.
await fakeSlack.hooks.raised!({ id: "card-r", what: "A colleague asks to save a change", thread: to, origin, held: true });
await fakeSlack.hooks.decided!({ id: "card-r", what: "A colleague asks to save a change", thread: to, origin, held: true, value: "reject", by: "boss@example.com", reason: "make it one sentence" });
const line = (readEntries(id).at(-1) as { kind: string; text: string });
check("decision: a rejection is a cross with who and why", line.kind === "decision" && line.text.startsWith("❌") && /boss@example\.com/.test(line.text) && /make it one sentence/.test(line.text) && /still held/.test(line.text), line.text);
check("audit: the reason is kept", readAudit().some((r) => r.card === "card-r" && r.reason === "make it one sentence"));
// The panel's inline decision: the card's choices are kept for the approver's buttons, a revision retitles its line.
await fakeSlack.hooks.raised!({ id: "card-p", what: "A colleague asks to save a change to the strategy", thread: to, origin, held: true, choices: ["approve", "reject", "reason"] });
check("panel: the card's choices are kept, and it waits here", readMeta(id)?.pending.find((p) => p.card === "card-p")?.choices?.join() === "approve,reject,reason" && web.waitsHere(id, "card-p") && !web.waitsHere(id, "card-x"));
await fakeSlack.hooks.revising!({ id: "card-p", what: "A colleague asks to save a change to the strategy", thread: to });
check("panel: a card under revision is withdrawn, not decidable", readMeta(id)?.pending.find((p) => p.card === "card-p")?.revising === true, JSON.stringify(readMeta(id)?.pending));
const linesBefore = readEntries(id).length;
await fakeSlack.hooks.revised!({ id: "card-p", what: "A colleague asks to save a change to the strategy and the website", thread: to });
check("panel: a revision retitles the waiting line", /and the website/.test(readMeta(id)?.pending.find((p) => p.card === "card-p")?.what ?? ""), JSON.stringify(readMeta(id)?.pending));
check("panel: the revised card is back, as a new line after the work", readMeta(id)?.pending.find((p) => p.card === "card-p")?.revising === undefined && readEntries(id).length === linesBefore + 1 && readEntries(id).at(-1)?.kind === "pending");
await fakeSlack.hooks.decided!({ id: "card-p", what: "x", thread: to, origin, held: true, value: "approve", by: "boss@example.com" });
check("panel: decided here, the line names the approver without a surface", (readEntries(id).at(-1) as { text: string }).text === "✅ Approved by boss@example.com.", (readEntries(id).at(-1) as { text: string }).text);
check("panel: a decision message is checked", validDecide({ card: "0f3c-9a", choice: "approve" }) && validDecide({ card: "a", choice: "reason", reason: "not now" }) && !validDecide({ card: "../x", choice: "approve" }) && !validDecide({ card: "a", choice: "APPROVE!" }) && !validDecide({ card: "a", choice: "approve", reason: "x".repeat(3000) }));
await fakeSlack.hooks.decided!({ id: "card-2", what: "x", thread: { channel: "hq", thread: "1.2" }, value: "reject", by: "expiry" });
check("audit: an expired card is recorded as expired", readAudit().some((r) => r.card === "card-2" && r.decision === "expired" && r.by === "expiry"));

// ---- a restart ----
await fakeSlack.hooks.raised!({ id: "card-3", what: "Run a paid search", thread: to, origin });
await web.working(to, "content", true);
const told = await web.afterRestart();
check("restart: a conversation that waited on a card is told to ask again", told === 1 && readMeta(id)?.pending.length === 0 && readEntries(id).at(-1)?.kind === "team");
check("restart: nothing is shown at work", readMeta(id)?.working === undefined);

// ---- what the panel cannot do ----
const roster = { schedule: [{ id: "daily-radar", agent: "intel", title: "Daily market radar" }] } as never;
check("slackOnly: restart", slackOnly("restart", roster));
check("slackOnly: run a job", slackOnly("run daily-radar", roster) && slackOnly("run the daily market radar", roster));
check("slackOnly: a sentence is a request", !slackOnly("run a competitor analysis", roster) && !slackOnly("Trust signals are weak", roster) && !slackOnly("routes", roster));

if (failed) {
  console.error(`${failed} web check(s) failed`);
  process.exit(1);
}
console.log("web: all checks passed");
