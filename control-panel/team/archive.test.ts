import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Archiving a panel conversation: refused while the team works or a decision waits, held changes
 * saved, dropped or kept as the person chose, and undone by Reopen or by a reply.
 *
 *   npm test
 */

const root = fs.mkdtempSync(path.join(os.tmpdir(), "team-archive-"));
process.env.TEAM_DATA_DIR = path.join(root, "data");
process.env.MKT_AGENTS_ROOT = path.join(root, "repo");
fs.mkdirSync(process.env.MKT_AGENTS_ROOT, { recursive: true });
const git = (...a: string[]) => execFileSync("git", a, { cwd: process.env.MKT_AGENTS_ROOT, encoding: "utf8" }).trim();
git("init", "-q", "-b", "main");
git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "start");

const { WebSurface, WEB_INBOX, deletedIds, newThreadId, readEntries, readMeta, readIndex } = await import("./web.ts");
const { OUTBOX } = await import("./outbox.ts");
const { INBOX } = await import("./returns.ts");
const { WEB } = await import("./approver.ts");
const { registerThread } = await import("./delivery.ts");
const { wipBranch } = await import("./thread-session.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const web = new WebSurface();
let n = 0;
const msgId = () => `m${(1_000_000 + ++n).toString(36)}aa`;
function open(holding: boolean): { to: { channel: string; thread: string }; key: string } {
  const thread = newThreadId();
  const key = `k${thread.slice(1)}`;
  web.createThread(thread, "colleague@example.com", "draft the plan");
  registerThread({ channel: WEB, thread }, { agent: "brand", task: "draft the plan", session: { key, agent: "brand", mode: "co-create", wip: holding, lastAt: new Date().toISOString() } });
  if (holding) git("branch", wipBranch(key), "main");
  return { to: { channel: WEB, thread }, key };
}
const act = (to: { thread: string }, action: "archive" | "unarchive", choice?: "save" | "drop" | "keep") =>
  ({ id: msgId(), thread: to.thread, text: "", email: "Boss@Example.com", action, choice });
const notes = (t: string) => readEntries(t).filter((e) => e.kind === "team").map((e) => (e as { text: string }).text);
const said: string[] = [];
const say = async (text: string) => (said.push(text), null);

// Nothing held: archived at once, by whoever pressed it, and Reopen undoes it.
const a = open(false);
await web.act(a.to, act(a.to, "archive"), say);
check("archive: nothing held archives at once", readMeta(a.to.thread)?.archived?.by === "boss@example.com" && said.length === 0, JSON.stringify(readMeta(a.to.thread)));
check("archive: the conversation says who and how to undo it", /Archived by boss@example\.com\. Anyone can reopen it/.test(notes(a.to.thread).at(-1) ?? ""), notes(a.to.thread).join(" | "));
await web.act(a.to, act(a.to, "unarchive"), say);
check("reopen: anyone can undo it", !readMeta(a.to.thread)?.archived && /Reopened by boss@example\.com/.test(notes(a.to.thread).at(-1) ?? ""));

// A reply reopens an archived conversation.
await web.act(a.to, act(a.to, "archive"), say);
fs.writeFileSync(path.join(WEB_INBOX, `${msgId()}.json`), JSON.stringify({ id: `m${(5_000_000).toString(36)}bb`, thread: a.to.thread, text: "one more thing", email: "colleague@example.com" }));
await web.scan(async () => {});
check("a reply reopens it", !readMeta(a.to.thread)?.archived, JSON.stringify(readMeta(a.to.thread)));

// Refused while the team works, and while a decision waits in Slack.
const b = open(false);
await web.working(b.to, "brand", true);
await web.act(b.to, act(b.to, "archive"), say);
check("archive: refused while the team works", !readMeta(b.to.thread)?.archived && /still working/.test(notes(b.to.thread).at(-1) ?? ""));
await web.working(b.to, "brand", false);
await web.pending(b.to, "card-1", "a save");
await web.act(b.to, act(b.to, "archive"), say);
check("archive: refused while a decision waits", !readMeta(b.to.thread)?.archived && /waits for an approver.s decision/.test(notes(b.to.thread).at(-1) ?? ""));

// Held and kept: archived with the changes still held, and the branch untouched.
const c = open(true);
await web.settle(c.to);
check("settle: held changes are recorded for the panel", readMeta(c.to.thread)?.held === true);
await web.act(c.to, act(c.to, "archive", "keep"), say);
check("keep: archived, still held", !!readMeta(c.to.thread)?.archived && readMeta(c.to.thread)?.held === true && git("branch", "--list", wipBranch(c.key)) !== "");
check("keep: the note says the changes are not saved", /still held and not saved/.test(notes(c.to.thread).at(-1) ?? ""));

// Held and dropped: the drop goes in as the person's word, then it is archived.
const d = open(true);
said.length = 0;
await web.act(d.to, act(d.to, "archive", "drop"), async (text) => (said.push(text), git("branch", "-D", wipBranch(d.key)), "Dropped."));
check("drop: sent as the person's word", said[0] === "drop" && readEntries(d.to.thread).some((e) => e.kind === "user" && e.text === "drop"));
check("drop: archived with nothing held", !!readMeta(d.to.thread)?.archived && !readMeta(d.to.thread)?.held);

// Held and saved: not archived until the save lands; a rejected save leaves it open.
const e = open(true);
said.length = 0;
await web.act(e.to, act(e.to, "archive", "save"), say);
check("save: sent as the person's word, not archived yet", said[0] === "save it" && !readMeta(e.to.thread)?.archived && !!readMeta(e.to.thread)?.archiveAfterSave);
await web.working(e.to, "brand", true);
git("branch", "-D", wipBranch(e.key));
await web.working(e.to, "brand", false);
check("save: archived once the save has landed", readMeta(e.to.thread)?.archived?.by === "boss@example.com" && !readMeta(e.to.thread)?.archiveAfterSave);

const f = open(true);
await web.act(f.to, act(f.to, "archive", "save"), say);
await web.working(f.to, "brand", true);
web.saveRequested(f.to);
await web.working(f.to, "brand", false);
check("save: a card on its way is waited for", !readMeta(f.to.thread)?.archived && !!readMeta(f.to.thread)?.archiveAfterSave && !notes(f.to.thread).some((x) => /not saved/.test(x)), notes(f.to.thread).join(" | "));
await web.pending(f.to, "card-2", "a save");
check("save: a card raised waits for the decision", !readMeta(f.to.thread)?.archived && !!readMeta(f.to.thread)?.archiveAfterSave);
await web.decided(f.to, "card-2", "reject", { by: "boss@example.com" });
check("save: a rejection leaves it open and says so", !readMeta(f.to.thread)?.archived && !readMeta(f.to.thread)?.archiveAfterSave && /not saved, so this conversation stays open/.test(notes(f.to.thread).at(-1) ?? ""), notes(f.to.thread).join(" | "));

// The index: the panel's list, kept by every change, so the panel reads one file.
const idx = () => readIndex() ?? [];
check("index: every conversation is in it", [a, b, c, d, e, f].every((x) => idx().some((m) => m.id === x.to.thread)), String(idx().length));
check("index: a change shows in it", idx().find((m) => m.id === f.to.thread)?.archived === undefined && idx().find((m) => m.id === c.to.thread)?.archived?.by === "boss@example.com");

// Idle for 14 days with nothing waiting: archived. Held, waiting or recent: left open.
const later = Date.now() + 15 * 86_400_000;
const idle = open(false);
const busy = open(false);
await web.working(busy.to, "brand", true);
const kept = open(true);
await web.settle(kept.to);
const swept = await web.sweep(later);
check("sweep: an idle conversation is archived, by the team", readMeta(idle.to.thread)?.archived?.auto === true && /Archived after 14 days/.test(notes(idle.to.thread).at(-1) ?? ""), JSON.stringify(readMeta(idle.to.thread)?.archived));
check("sweep: one the team works in stays open", !readMeta(busy.to.thread)?.archived);
check("sweep: one holding changes stays open", !readMeta(kept.to.thread)?.archived && readMeta(kept.to.thread)?.held === true);
check("sweep: one waiting on a card stays open", !readMeta(b.to.thread)?.archived);
check("sweep: one that is recent stays open", (await web.sweep(Date.now())) === 0 && swept >= 1);

// Delete: only an archived one; what was said, its files and its held files go; the rest stays.
const gone = open(false);
fs.mkdirSync(path.join(INBOX, "web"), { recursive: true });
const withFile = msgId();
fs.writeFileSync(path.join(WEB_INBOX, `${withFile}-0-note.txt`), "attached");
fs.writeFileSync(path.join(WEB_INBOX, `${withFile}.json`), JSON.stringify({ id: withFile, thread: gone.to.thread, text: "here", email: "colleague@example.com", files: [{ name: "note.txt", stored: `${withFile}-0-note.txt` }] }));
await web.scan(async () => {});
const stored = readMeta(gone.to.thread)?.stored ?? [];
await web.shareFile(gone.to, { name: "out.txt", content: "from the team" });
const token = (readEntries(gone.to.thread).find((x) => x.kind === "file") as { href: string } | undefined)?.href.split("/").pop() ?? "";
check("delete: refused unless archived", !web.remove(gone.to.thread) && !!readMeta(gone.to.thread));
await web.act(gone.to, act(gone.to, "archive"), say);
check("delete: an archived one goes", web.remove(gone.to.thread));
check("delete: what was said is gone", !readMeta(gone.to.thread) && readEntries(gone.to.thread).length === 0 && !idx().some((m) => m.id === gone.to.thread));
check("delete: the files people attached are gone", stored.length === 1 && stored[0].startsWith("web/") && !fs.existsSync(path.join(INBOX, stored[0])), JSON.stringify(stored));
check("delete: the files the team shared are gone", token.length === 36 && !fs.existsSync(path.join(OUTBOX, token)), token);
check("delete: other conversations stay", !!readMeta(idle.to.thread));
check("delete: the index says it was deleted", deletedIds().includes(gone.to.thread), JSON.stringify(deletedIds()));
new WebSurface();
check("delete: a restart's rebuild keeps the deleted ids", deletedIds().includes(gone.to.thread) && idx().some((m) => m.id === idle.to.thread));

// A conversation opened from the library: its upload and sidecar, in done/, go with it. A bare name,
// as written before paths, is under web/. A path that climbs out of the inbox is left alone.
const lib = open(false);
const done = path.join(INBOX, "done");
fs.mkdirSync(done, { recursive: true });
fs.mkdirSync(path.join(INBOX, "web"), { recursive: true });
fs.writeFileSync(path.join(done, "plan.docx"), "x");
fs.writeFileSync(path.join(done, "plan.docx.json"), "{}");
fs.writeFileSync(path.join(INBOX, "web", "m0old-note.txt"), "x");
fs.writeFileSync(path.join(root, "outside.txt"), "x");
web.keep(lib.to.thread, ["done/plan.docx", "done/plan.docx.json", "m0old-note.txt", "../../outside.txt", "done/../../outside.txt"]);
await web.act(lib.to, act(lib.to, "archive"), say);
check("delete: a library conversation goes", web.remove(lib.to.thread));
check("delete: the library upload and its sidecar are gone", !fs.existsSync(path.join(done, "plan.docx")) && !fs.existsSync(path.join(done, "plan.docx.json")));
check("delete: a bare stored name is under web/", !fs.existsSync(path.join(INBOX, "web", "m0old-note.txt")));
check("delete: nothing outside the inbox is touched", fs.existsSync(path.join(root, "outside.txt")));
check("delete: both deleted ids are kept", deletedIds().includes(gone.to.thread) && deletedIds().includes(lib.to.thread), JSON.stringify(deletedIds()));

fs.rmSync(root, { recursive: true, force: true });
if (failed) {
  console.error(`archive: ${failed} failed`);
  process.exit(1);
}
console.log("archive: all pass");
