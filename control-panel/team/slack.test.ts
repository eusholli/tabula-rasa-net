// The Slack exit, with a stubbed client: a document is offered on a card and
// nothing uploads until a tap, a tap sends that format's bytes into the card's
// thread, and every part of a long message has passed the reader gate.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The library and the outbox live in a scratch directory, set before the modules read it.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slack-test-"));
process.env.TEAM_DOCS_DIR = path.join(dir, "documents");
process.env.TEAM_DATA_DIR = path.join(dir, "team");
const { SlackApprover, afterTap, sizeLabel, changedLines, reasonForm, grantOf, parseGrant, MAX_GRANT_USD, askBlocks, formAnswer } = await import("./slack.ts");
const { addWaiting, answeredIn, questionOpen } = await import("./status.ts");

// A question the team asks: one answer is a button each; several answers or questions are one form.
{
  const simple = askBlocks({ questions: [{ question: "Which tone?", options: [{ label: "Plain" }, { label: "Bold" }] }] });
  const buttons = simple.find((b) => b.type === "actions") as { elements: { action_id: string; value: string }[] };
  assert.deepEqual(buttons.elements.map((e) => e.action_id), ["thread_answer_0", "thread_answer_1"], "one answer keeps one-tap buttons");
  assert.ok(!JSON.stringify(simple).includes("thread_submit"), "one answer has no Send");

  const spec = {
    questions: [
      { question: "Which buyers?", header: "Buyers", multiSelect: true, options: [{ label: "CFO", description: "Owns the budget" }, { label: "CTO" }, { label: "COO" }] },
      { question: "Which tone?", header: "Tone", options: [{ label: "Plain" }, { label: "Bold" }] },
    ],
  };
  const form = askBlocks(spec) as { type: string; block_id?: string; elements?: { type: string; action_id: string; value?: string; options?: { description?: unknown }[] }[] }[];
  const q0 = form.find((b) => b.block_id === "ask_q0")!.elements![0];
  const q1 = form.find((b) => b.block_id === "ask_q1")!.elements![0];
  assert.equal(q0.type, "checkboxes", "multiSelect is a checkbox group");
  assert.equal(q1.type, "radio_buttons", "one answer among several questions is a radio group");
  assert.ok(q0.options![0].description, "an option's description is shown");
  const send = form.find((b) => b.block_id === "ask_send")!.elements![0];
  assert.equal(send.action_id, "thread_submit");

  const state = { ask_q0: { thread_pick_0: { selected_options: [{ value: "0" }, { value: "2" }] } }, ask_q1: { thread_pick_1: { selected_option: { value: "1" } } } };
  assert.deepEqual(formAnswer(send.value!, state), { text: "Buyers: CFO, COO\nTone: Bold" }, "Send gives one line per question");
  assert.deepEqual(formAnswer(send.value!, { ask_q0: state.ask_q0 }), { missing: ["Tone"] }, "an unanswered question holds the form");
  const one = askBlocks({ questions: [{ question: "Which buyers?", multiSelect: true, options: [{ label: "CFO" }, { label: "CTO" }] }] });
  const oneSend = (one.find((b) => b.block_id === "ask_send") as { elements: { value: string }[] }).elements[0];
  assert.deepEqual(formAnswer(oneSend.value, { ask_q0: { thread_pick_0: { selected_options: [{ value: "0" }, { value: "1" }] } } }), { text: "CFO, CTO" }, "one question gives its answers alone");

  // A question replaced by a newer one takes no tap; one with nothing waiting (answered, or a restart) still does.
  addWaiting({ id: "q:T1", kind: "question", what: "Which tone?", thread: "T1", ts: "100.1" });
  assert.ok(questionOpen("T1", "100.1"), "the open question takes its answer");
  assert.ok(!questionOpen("T1", "99.9"), "an older question in the thread does not");
  answeredIn("T1");
  assert.ok(questionOpen("T1", "99.9"), "after a restart or a reply, the buttons still answer");
}

// A budget card's buttons and its typed amount.
assert.equal(grantOf("grant5", 10), 5);
assert.equal(grantOf("grant10", 10), 10);
assert.equal(grantOf("double", 12.5), 12.5, "double adds today's budget again");
assert.equal(grantOf("grant:7.5", 10), 7.5);
assert.equal(grantOf("refuse", 10), null);
assert.equal(parseGrant("$12.50"), 12.5);
assert.equal(parseGrant(" 20 "), 20);
assert.equal(parseGrant(String(MAX_GRANT_USD + 1)), null, "a grant over the cap is refused");
assert.equal(parseGrant("0"), null);
assert.equal(parseGrant("ten"), null);
const { holdFile, heldFile, pruneOutbox, OUTBOX } = await import("./outbox.ts");

// Bolt checks the bot token when the app is built; the fake token fails that check, and nothing else depends on it.
process.on("unhandledRejection", (e) => {
  if ((e as { data?: { error?: string } }).data?.error === "invalid_auth") return;
  throw e;
});

const calls: { method: string; args: Record<string, unknown> }[] = [];
const fake = {
  chat: {
    postMessage: async (args: Record<string, unknown>) => (calls.push({ method: "postMessage", args }), { ts: "111.222" }),
    postEphemeral: async (args: Record<string, unknown>) => (calls.push({ method: "postEphemeral", args }), {}),
    update: async (args: Record<string, unknown>) => (calls.push({ method: "update", args }), {}),
  },
  files: { uploadV2: async (args: Record<string, unknown>) => (calls.push({ method: "uploadV2", args }), {}) },
};

const s = new SlackApprover({ bot: "xoxb-test", app: "xapp-test" }, { hq: "C1", approvals: "C2", "team-log": "C3", search: "C4" }, [], async () => null);
(s as unknown as { app: { client: unknown } }).app.client = fake;

// A library version with Word and PDF, as documents.ts records it.
const vdir = path.join(process.env.TEAM_DOCS_DIR!, "weekly-report", "v1");
fs.mkdirSync(vdir, { recursive: true });
const docx = path.join(vdir, "Weekly website report, version 1.docx");
const pdf = path.join(vdir, "Weekly website report, version 1.pdf");
const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0xfe, 0x80, 0x81]);
fs.writeFileSync(docx, bytes);
fs.writeFileSync(pdf, Buffer.from("%PDF-1.7 test"));
const registry = (status: string) => ({
  docs: {
    "weekly-report": {
      id: "weekly-report", title: "Weekly website report", source: "research/acme/site-ops/weekly.md", agent: "search",
      versions: [{ v: 1, at: "2026-11-06T10:00:00Z", status, files: [{ kind: "docx", name: path.basename(docx), path: docx }, { kind: "pdf", name: path.basename(pdf), path: pdf }] }],
    },
  },
});
fs.writeFileSync(path.join(process.env.TEAM_DOCS_DIR!, "registry.json"), JSON.stringify(registry("draft")));

// The offer: one card in the thread, a button per format with its size, Both, the library link. No upload.
await s.offerDocument({ channel: "search", thread: "999.000" }, {
  title: "Weekly website report", note: "Added the referral numbers.", ref: { doc: "weekly-report", v: 1 },
  files: [{ kind: "docx", label: "Word", size: 48_000 }, { kind: "pdf", label: "PDF", size: 1_300_000 }],
  libraryUrl: "https://console.example.org/documents#weekly-report",
});
assert.equal(calls.filter((c) => c.method === "uploadV2").length, 0, "the offer uploaded a file");
const card = calls.find((c) => c.method === "postMessage");
assert.ok(card, "no card");
assert.equal(card.args.channel, "C4");
assert.equal(card.args.thread_ts, "999.000");
const blocks = card.args.blocks as { type: string; elements?: { action_id: string; value?: string; url?: string; text: { text: string } }[] }[];
const els = blocks.find((b) => b.type === "actions")!.elements!;
assert.deepEqual(els.map((e) => e.action_id), ["doc_docx", "doc_pdf", "doc_both", "doc_link"]);
assert.equal(els[0].text.text, "Word · 47 KB");
assert.equal(els[1].text.text, "PDF · 1.2 MB");
assert.equal(els[0].value, "d:weekly-report:1|docx");
assert.equal(els[3].url, "https://console.example.org/documents#weekly-report");
assert.equal(sizeLabel(10), "1 KB");

// A tap on Word: the docx goes up from its bytes, unchanged, in the card's thread; the card keeps PDF and the link.
const tap = (value: string, cardBlocks = blocks) =>
  s.docTap({ action_id: `doc_${value.split("|")[1]}`, value }, { user: { id: "U9" }, channel: { id: "C4" }, message: { ts: "999.111", thread_ts: "999.000", blocks: cardBlocks as never } });
calls.length = 0;
await tap(els[0].value!);
const up = calls.find((c) => c.method === "uploadV2");
assert.ok(up, "no upload");
assert.equal(calls.filter((c) => c.method === "uploadV2").length, 1, "Word tap sent more than Word");
assert.equal(up.args.channel_id, "C4");
assert.equal(up.args.thread_ts, "999.000");
assert.equal(up.args.filename, "Weekly website report, version 1.docx");
assert.ok(Buffer.isBuffer(up.args.file), "the file went as text, not bytes");
assert.ok((up.args.file as Buffer).equals(bytes), "the bytes changed on the way");
assert.equal(up.args.content, undefined);
const upd = calls.find((c) => c.method === "update");
assert.ok(upd, "the card was not updated");
const left = (upd.args.blocks as typeof blocks).find((b) => b.type === "actions")!.elements!.map((e) => e.action_id);
assert.deepEqual(left, ["doc_pdf", "doc_link"]);
assert.match(JSON.stringify(upd.args.blocks), /Word sent to <@U9>/);

// Both: two uploads. A card that survives a restart works the same, since the tap reads the registry.
calls.length = 0;
const fresh = new SlackApprover({ bot: "xoxb-test", app: "xapp-test" }, { search: "C4" }, ["U1"], async () => null);
(fresh as unknown as { app: { client: unknown } }).app.client = fake;
await fresh.docTap({ action_id: "doc_both", value: "d:weekly-report:1|both" }, { user: { id: "U9" }, channel: { id: "C4" }, message: { ts: "999.111", thread_ts: "999.000", blocks: blocks as never } });
assert.deepEqual(calls.filter((c) => c.method === "uploadV2").map((c) => c.args.filename), [path.basename(docx), path.basename(pdf)]);

// A rejected version is never sent: the user is told, and the download buttons go.
fs.writeFileSync(path.join(process.env.TEAM_DOCS_DIR!, "registry.json"), JSON.stringify(registry("rejected")));
calls.length = 0;
await tap("d:weekly-report:1|pdf");
assert.equal(calls.filter((c) => c.method === "uploadV2").length, 0, "a rejected version was sent");
assert.ok(calls.find((c) => c.method === "postEphemeral"), "no word to the user");
const rej = calls.find((c) => c.method === "update")!;
assert.deepEqual((rej.args.blocks as typeof blocks).find((b) => b.type === "actions")!.elements!.map((e) => e.action_id), ["doc_link"]);

// A version that is gone: told, nothing sent, card left alone.
calls.length = 0;
await tap("d:no-such-doc:4|docx");
assert.equal(calls.filter((c) => c.method === "uploadV2" || c.method === "update").length, 0);
assert.ok(calls.find((c) => c.method === "postEphemeral"));

// The library link needs only the ack.
calls.length = 0;
await s.docTap({ action_id: "doc_link" }, { user: { id: "U9" }, channel: { id: "C4" }, message: { ts: "999.111" } });
assert.equal(calls.length, 0);

// afterTap on the last format leaves no empty actions block.
const only = afterTap([{ type: "actions", elements: [{ action_id: "doc_file" }] }], "file", "The file sent");
assert.deepEqual(only.map((b) => b.type), ["context"]);

// The outbox: a held file is read back by its token, a foreign token is refused, and old copies are pruned.
const loose = path.join(dir, "chart.png");
fs.writeFileSync(loose, Buffer.from([1, 2, 3]));
const token = holdFile(loose, "chart.png");
assert.equal(heldFile(token)?.name, "chart.png");
assert.equal(heldFile("../registry.json"), undefined);
calls.length = 0;
await tap(`h:${token}|file`);
assert.equal(calls.find((c) => c.method === "uploadV2")?.args.filename, "chart.png");
assert.equal(pruneOutbox(30), 0);
assert.equal(pruneOutbox(30, Date.now() + 31 * 86_400_000), 1);
assert.equal(fs.readdirSync(OUTBOX).length, 0);

// A long post: split into several messages, and no part of it carries a path, tag or command.
calls.length = 0;
const para = (i: number) => `Paragraph ${i}: the report in \`research/acme/site-ops/2026-11-02.md\` shows 12 of 40 visitors from LinkedIn [S1], per \`gtm.py verify\`. ${"Plain words follow. ".repeat(40)}`;
const long = Array.from({ length: 30 }, (_, i) => para(i)).join("\n\n");
const to = await s.post("search", long);
assert.equal(to?.thread, "111.222");
const parts = calls.filter((c) => c.method === "postMessage").map((c) => String(c.args.text));
assert.ok(parts.length > 1, `expected a split post, got ${parts.length} part(s)`);
for (const p of parts) {
  assert.doesNotMatch(p, /research\/|gtm\.py|\[S\d+\]/, `an ungated part reached Slack: ${p.slice(0, 120)}`);
}
// Every part after the first is in the first part's thread.
for (const c of calls.filter((c) => c.method === "postMessage").slice(1)) assert.equal(c.args.thread_ts, "111.222");

// A card from a panel conversation: it opens with who asked and what, points to nothing in Slack,
// and its hooks hear it go up and come down with who decided.
calls.length = 0;
(s as unknown as { app: { client: unknown } }).app.client = { ...fake, chat: { ...fake.chat, getPermalink: async () => ({ permalink: "https://x.slack.com/p1" }) } };
const heard: string[] = [];
s.hooks = {
  raised: (e) => void heard.push(`raised:${e.thread?.channel}:${e.origin?.requester?.surface}`),
  decided: (e) => void heard.push(`decided:${e.value}:${e.by}`),
};
const panel = { channel: "@panel", thread: "wabc123456" };
const verdict = s.approveAction({
  runId: "r1", agent: "search", title: "Run a paid keyword pull", detail: "uv run gtm.py keywords", thread: panel,
  origin: { requester: { surface: "web", email: "colleague@example.com" }, words: "Find our best keywords" },
});
await new Promise((r) => setTimeout(r, 50));
const raisedCard = calls.find((c) => c.method === "postMessage" && c.args.channel === "C2");
assert.ok(raisedCard, "no card in #approvals");
const first = JSON.stringify((raisedCard.args.blocks as unknown[])[0]);
assert.match(first, /colleague@example\.com on the panel/);
assert.match(first, /Find our best keywords/);
assert.equal(calls.filter((c) => c.method === "postMessage" && c.args.channel !== "C2" && c.args.channel !== "C3").length, 0, "a pointer was posted for a panel thread");
assert.deepEqual(heard, ["raised:@panel:web"]);
const cardId = [...(s as unknown as { cards: Map<string, unknown> }).cards.keys()].at(-1)!;
(s as unknown as { waits: { settle: (id: string, v: string, u: string) => boolean } }).waits.settle(cardId, "approve", "U1");
assert.equal(await verdict, "approve");
assert.deepEqual(heard, ["raised:@panel:web", "decided:approve:U1"]);

// A Slack thread's card names the asker without quoting them, and still gets its pointer.
calls.length = 0;
void s.approveAction({ runId: "r2", agent: "search", title: "Another pull", detail: "x", thread: { channel: "hq", thread: "5.5" }, origin: { requester: { surface: "slack", slackId: "U7", email: "u7@example.com" }, words: "secret words" } });
await new Promise((r) => setTimeout(r, 50));
const slackCard = calls.find((c) => c.method === "postMessage" && c.args.channel === "C2")!;
const head = JSON.stringify((slackCard.args.blocks as unknown[])[0]);
assert.match(head, /u7@example\.com/);
assert.doesNotMatch(head, /secret words|on the panel/);
assert.ok(calls.some((c) => c.method === "postMessage" && c.args.channel === "C1"), "no pointer in the Slack thread");
for (const id of (s as unknown as { cards: Map<string, unknown> }).cards.keys()) (s as unknown as { waits: { settle: (id: string, v: string, u: string) => boolean } }).waits.settle(id, "reject", "U1");

// The save card: who asks and for which document, the request that made it, the changed lines,
// Reject with reason and Ask; a reason given in the form comes back with the decision.
{
  const lines = changedLines("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n keep\n+added line\n-gone line\n", 1);
  assert.equal(lines.shown, "+added line");
  assert.equal(lines.more, 1);
  const form = reasonForm("card-9") as { callback_id: string; private_metadata: string; blocks: { optional: boolean; label: { text: string } }[] };
  assert.equal(form.callback_id, "team_reason");
  assert.equal(form.private_metadata, "card-9");
  assert.ok(form.blocks[0].optional && form.blocks[0].label.text === "Why rejected?");

  calls.length = 0;
  const decision = s.approveSave({
    runId: "r9", agent: "brand", summary: "One line added at the end of the Voice section",
    files: ["research/acme/brand/brand-kit.md"], diff: "+++ b/x\n+Test note", ask: async () => "an answer",
    asks: [{ by: "colleague@example.com", words: "add a test note" }, { by: "colleague@example.com", words: "make it shorter" }],
    thread: { channel: "@panel", thread: "wsave1" },
    origin: { requester: { surface: "web", email: "colleague@example.com" }, words: "add a test note" },
  });
  await new Promise((r) => setTimeout(r, 50));
  const posted = calls.find((c) => c.method === "postMessage" && c.args.channel === "C2")!;
  const text = JSON.stringify(posted.args.blocks);
  assert.match(String(posted.args.text), /colleague@example\.com asks to save/);
  assert.match(text, /add a test note/);
  assert.match(text, /Then asked:.*make it shorter/);
  assert.match(text, /\+Test note/);
  assert.doesNotMatch(text, /save it|brand-kit\.md/);
  assert.match(text, /team_reason/);
  assert.match(text, /team_ask/);
  const id = [...(s as unknown as { cards: Map<string, unknown> }).cards.keys()].at(-1)!;
  await (s as unknown as { decide: (...a: unknown[]) => Promise<void> }).decide(id, "reject", "U1", "C2", "111.222", posted.args.blocks, "drop the date");
  const d = await decision;
  assert.deepEqual(d, { verdict: "reject", by: "U1", reason: "drop the date" });
  const marked = JSON.stringify(calls.filter((c) => c.method === "update").at(-1)!.args.blocks);
  assert.match(marked, /Rejected by <@U1>\. Reason: \\"drop the date\\"/);
  assert.doesNotMatch(marked, /team_approve/);
}

// An approver decides on the panel, inside the conversation the card waits in (step 4).
{
  const events: { value: string; by: string; choices?: string[] }[] = [];
  const raised: { choices?: string[] }[] = [];
  s.hooks = { raised: (e) => void raised.push(e), decided: (e) => void events.push(e) };
  const save = (thread: string) =>
    s.approveSave({
      runId: "r11", agent: "strategist", summary: "One line in the strategy", files: ["strategy.md"], diff: "+++ b/x\n+a line",
      thread: { channel: "@panel", thread }, origin: { requester: { surface: "web", email: "colleague@example.com" }, words: "add a line" },
    });
  const cardsOf = () => (s as unknown as { cards: Map<string, unknown> }).cards;
  calls.length = 0;
  const first = save("wpanel1");
  await new Promise((r) => setTimeout(r, 50));
  const id = [...cardsOf().keys()].at(-1)!;
  assert.deepEqual(raised.at(-1)?.choices, ["approve", "reject", "reason"], "the panel is told which decisions the card offers");
  assert.equal(await s.decideFromPanel("wother", id, "approve", "boss@example.com"), "not-here", "a card from another conversation was decided");
  assert.equal(await s.decideFromPanel("wpanel1", id, "ask", "boss@example.com"), "bad-choice", "Ask is not a decision");
  assert.equal(await s.decideFromPanel("wpanel1", id, "reason", "boss@example.com", "  not this week  "), "ok");
  const d = await first;
  assert.equal(d.verdict, "reject", "Reject with a reason did not reject");
  assert.equal(d.by, "boss@example.com");
  assert.equal(d.reason, "not this week");
  const marked = JSON.stringify(calls.filter((c) => c.method === "update").at(-1)!.args.blocks);
  assert.match(marked, /Rejected by boss@example\.com on the panel\. Reason: \\"not this week\\"/);
  assert.doesNotMatch(marked, /<@[^U]/, "an email became a Slack mention");
  assert.equal(events.at(-1)?.by, "boss@example.com");
  assert.equal(await s.decideFromPanel("wpanel1", id, "approve", "ana@example.com"), "gone", "a second decision counted");

  // Slack first: the panel's decision after it changes nothing.
  const second = save("wpanel2");
  await new Promise((r) => setTimeout(r, 50));
  const id2 = [...cardsOf().keys()].at(-1)!;
  await (s as unknown as { decide: (...a: unknown[]) => Promise<boolean> }).decide(id2, "approve", "U1", "C2", "111.222", []);
  assert.equal((await second).verdict, "approve");
  assert.equal(await s.decideFromPanel("wpanel2", id2, "reject", "ana@example.com"), "gone");
  s.hooks = {};
}

// A question that revised the change rewrites what each card says changes, so the card always
// shows what its Approve does. Both cards that offer Ask, and a second revision replaces the first.
{
  const priv = s as unknown as { revise: (ts: string, r: unknown) => Promise<void>; cards: Map<string, { ts?: string }> };
  const lastUpdate = () => JSON.stringify(calls.filter((c) => c.method === "update").at(-1)!.args.blocks);
  const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

  const decideLast = async () => {
    const id = [...priv.cards.keys()].at(-1)!;
    await (s as unknown as { decide: (...a: unknown[]) => Promise<void> }).decide(id, "reject", "U1", "C2", "111.222", [], "test over");
  };
  calls.length = 0;
  const saved = s.approveSave({
    runId: "r10", agent: "strategist", summary: "Adds the item under Position and proof",
    files: ["research/acme/strategy/open-questions.md"], diff: "+++ b/x\n+- Northwind as a rival", ask: async () => "an answer",
    thread: { channel: "@panel", thread: "wsave2" },
    origin: { requester: { surface: "web", email: "colleague@example.com" }, words: "add the item" },
  });
  await new Promise((r) => setTimeout(r, 50));
  await priv.revise("111.222", {
    agent: "Strategy", asked: { by: "geoff@example.com", words: "Move it under a new Market map heading" },
    summary: "I moved the item under a new Market map heading.", diff: "+++ b/x\n+## Market map\n+- Northwind as a rival",
  });
  let text = lastUpdate();
  assert.match(text, /Moved|moved the item under a new Market map heading/);
  assert.doesNotMatch(text, /under Position and proof/, "the save card still shows the old change");
  assert.match(text, /\+## Market map/);
  assert.match(text, /Revised after geoff@example\.com asked/);
  assert.match(text, /:pencil2: Strategy revised this change/);
  await priv.revise("111.222", {
    agent: "Strategy", asked: { by: "geoff@example.com", words: "Drop the heading again" },
    summary: "I put it back under Position and proof.", diff: "",
  });
  text = lastUpdate();
  assert.equal(count(text, /Revised after/g), 1, "a second revision added a second question line");
  assert.equal(count(text, /:pencil2:/g), 1, "a second revision added a second note");
  assert.doesNotMatch(text, /## Market map/, "lines from the first revision were kept");
  assert.match(text, /Drop the heading again/);
  // The requester's own edit while the card waits revises it too, and says so without a question.
  await priv.revise("111.222", {
    agent: "Strategy", asked: { by: "colleague@example.com", words: "" },
    summary: "Open questions: the Northwind item now names its source.", diff: "+++ b/x\n+- Northwind as a rival, with its launch post",
    files: ["research/acme/strategy/open-questions.md", "strategy.md"],
  });
  text = lastUpdate();
  assert.match(text, /Revised in colleague@example\.com's conversation/);
  assert.doesNotMatch(text, /Drop the heading again/);
  assert.match(text, /with its launch post/);
  assert.match(String(calls.filter((c) => c.method === "update").at(-1)!.args.text), /strategy/i, "the title did not follow the documents");
  await decideLast();
  await saved;

  calls.length = 0;
  const diffed = s.approveDiff({
    runId: "r11", agent: "content", task: "draft the piece", summary: "Drafted it.",
    review: "Verdict: A first draft with a weak ending.\nDeciding: whether the ending works",
    stat: "1 file changed", committed: ["research/acme/content/drafts/piece.md"], dropped: [], costUsd: 0.1,
    credential: "subscription", landsOn: "team-approved", ask: async () => "an answer",
  } as never);
  await new Promise((r) => setTimeout(r, 50));
  await priv.revise("111.222", {
    agent: "Content", asked: { by: "geoff@example.com", words: "Rewrite the ending" },
    summary: "I rewrote the ending.", review: "Verdict: A clean draft that I would save.\nDeciding: whether to publish",
    files: ["research/acme/content/drafts/piece.md"],
  });
  text = lastUpdate();
  assert.match(text, /A clean draft that I would save/);
  assert.doesNotMatch(text, /weak ending/, "the diff card still shows the old check");
  assert.match(text, /Revised after geoff@example\.com asked/);
  assert.match(text, /:pencil2: Content revised this change/);
  // A revision that made a new version of a document offers it in the card's thread, so the
  // version an approver opens is the one Approve saves.
  const before = calls.filter((c) => c.method === "postMessage").length;
  await priv.revise("111.222", {
    agent: "Content", asked: { by: "geoff@example.com", words: "Cut the second section" },
    summary: "I cut it.", review: "Verdict: A shorter draft that I would save.\nDeciding: whether to publish",
    files: ["research/acme/content/drafts/piece.md"],
    documents: [{ title: "Weekly website report", ref: { doc: "weekly-report", v: 1 }, files: [{ kind: "docx", label: "Word", size: 48_000 }] }],
  });
  const offered = calls.filter((c) => c.method === "postMessage").slice(before);
  assert.equal(offered.length, 1, "the revised document was not offered again");
  assert.equal(offered[0].args.thread_ts, "111.222", "the revised document went somewhere other than the card's thread");
  await decideLast();
  await diffed;
}

// A reply in the conversation revises a waiting diff card, through the real methods. While the agent
// works, the card has no buttons and nothing may decide it: not the panel, not "save it", not Slack.
// When the work is done the card is back with its buttons, and the panel is told to show it again.
{
  calls.length = 0;
  // Each post its own ts, as Slack gives, so the card is found by its own and not an earlier one's.
  const chat = (s as unknown as { app: { client: { chat: { postMessage: (a: Record<string, unknown>) => Promise<{ ts: string }> } } } }).app.client.chat;
  const post = chat.postMessage;
  let n = 0;
  chat.postMessage = async (args) => (calls.push({ method: "postMessage", args }), { ts: `333.${++n}` });
  const hooked: string[] = [];
  s.hooks = { revising: (e) => void hooked.push(`revising ${e.id}`), revised: (e) => void hooked.push(`revised ${e.id}`) };
  let finish: (a: string) => void = () => {};
  const vias: unknown[] = [];
  const panel = { channel: "@panel", thread: "wrev1" };
  const diffed = s.approveDiff({
    runId: "r12", agent: "brand", task: "a mood board", summary: "Drafted it.",
    review: "Verdict: A first board.\nDeciding: whether it is right",
    stat: "1 file changed", committed: ["research/acme/brand-kit/board.md"], dropped: [], costUsd: 0.1,
    credential: "subscription", landsOn: "team-approved", thread: panel,
    ask: (_q: string, _from: unknown, via: unknown) => (vias.push(via), new Promise<string>((r) => (finish = r))),
  } as never);
  await new Promise((r) => setTimeout(r, 50));
  const id = [...(s as unknown as { cards: Map<string, { thread?: { thread: string } }> }).cards.entries()].find(([, c]) => c.thread?.thread === "wrev1")![0];
  assert.ok(s.waitsOnDiff(panel), "the diff card does not wait on its conversation");
  // Called as a method, as inbound.ts must: the revision reaches the agent as a reply from the conversation.
  const revising = s.reviseFromThread(panel, "Drop the exo-skeleton creative", { surface: "web", email: "geoff@example.com" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(vias, ["thread"], "the reply did not reach the agent as a reply from the conversation");
  assert.deepEqual(hooked, [`revising ${id}`], "the panel was not told the card is being revised");
  const withdrawn = calls.filter((c) => c.method === "update").at(-1)!;
  assert.ok(!(withdrawn.args.blocks as { type: string }[]).some((b) => b.type === "actions"), "the card kept its buttons while being revised");
  assert.match(JSON.stringify(withdrawn.args.blocks), /Being revised after a request from geoff@example\.com/);
  assert.equal(await s.decideFromPanel("wrev1", id, "approve", "geoff@example.com"), "revising", "the panel decided a card under revision");
  assert.equal(await s.approveFromThread(panel, "U1"), "revising", "save it decided a card under revision");
  finish("I dropped it.");
  assert.equal(await revising, true);
  assert.deepEqual(hooked, [`revising ${id}`, `revised ${id}`], "the panel was not told the new card is up");
  const restored = calls.filter((c) => c.method === "update").at(-1)!;
  assert.ok((restored.args.blocks as { type: string }[]).some((b) => b.type === "actions"), "the card's buttons did not come back");
  assert.equal(await s.decideFromPanel("wrev1", id, "approve", "geoff@example.com"), "ok", "the card could not be decided after the revision");
  assert.equal((await diffed).verdict, "approve");
  s.hooks = {};
  chat.postMessage = post;
}

fs.rmSync(dir, { recursive: true, force: true });
console.log("slack: all pass");
