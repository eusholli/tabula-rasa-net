import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * A library draft lives only as long as its work: a live run or a held conversation keeps it, and
 * when the work ends it becomes agreed when its source as saved still reads as offered, and is
 * turned down otherwise. A panel conversation lists its open drafts and says once when nothing is
 * left open.
 *
 *   npm test
 */

const root = fs.mkdtempSync(path.join(os.tmpdir(), "team-drafts-"));
process.env.TEAM_DATA_DIR = path.join(root, "data");
process.env.TEAM_DOCS_DIR = path.join(root, "documents");
process.env.MKT_AGENTS_ROOT = path.join(root, "repo");
const repo = process.env.MKT_AGENTS_ROOT;
fs.mkdirSync(repo, { recursive: true });
const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, encoding: "utf8" }).trim();
git("init", "-q", "-b", "main");
const write = (rel: string, body: string) => {
  fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  fs.writeFileSync(path.join(repo, rel), body);
};
// What is saved: one piece on the approved branch.
write("research/acme/saved.md", "# Saved piece\n\nAs saved.\n");
git("add", "-A");
git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "start");
git("branch", "team-approved");

const D = await import("./documents.ts");
const { settleFinished, reconcileDrafts } = await import("./drafts.ts");
const { markLive, clearLive } = await import("./state.ts");
const { keyOf, wipBranch } = await import("./thread-session.ts");
const { WebSurface, newThreadId, readEntries, readMeta } = await import("./web.ts");
const { WEB } = await import("./approver.ts");
const { registerThread } = await import("./delivery.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}
const status = (id: string, v: number) => D.findDoc(id)?.versions.find((x) => x.v === v)?.status;
const publish = (rel: string, origin?: { run: string; thread?: string }) => D.publishDocument({ rel, cwd: repo, agent: "content", ctx: {}, origin });

// Stamped: every version keeps the hash of its source and where it came from.
const thread = { channel: WEB, thread: "w100000a" };
const tk = D.threadKey(thread);
const same = await publish("research/acme/saved.md", { run: "run-a", thread: tk });
check("origin and source hash are stamped", same.version.origin?.run === "run-a" && same.version.origin?.thread === tk && !!same.version.sourceHash, JSON.stringify(same.version));
check("draftsIn reads the origin thread", D.draftsIn(thread).includes(same.entry.title), JSON.stringify(D.draftsIn(thread)));

// The run is live: its draft stays a draft.
markLive("run-a");
check("a live run keeps its draft", (await settleFinished({ run: "run-a" })).length === 0 && status(same.entry.id, same.version.v) === "draft");
clearLive("run-a");

// The run ended and what it offered is what is saved: agreed.
const s1 = await settleFinished({ run: "run-a" });
check("offered words that are saved become agreed", s1.length === 1 && s1[0].status === "agreed" && status(same.entry.id, same.version.v) === "agreed", JSON.stringify(s1));
check("an agreed version is not a draft of the thread", D.draftsIn(thread).length === 0);

// A new piece that never landed: turned down, and hidden.
write("research/acme/new.md", "# Radar findings\n\nNever saved.\n");
const fresh = await publish("research/acme/new.md", { run: "run-b" });
const s2 = await settleFinished({ run: "run-b" });
check("a piece that never landed is turned down", s2.length === 1 && s2[0].status === "rejected" && status(fresh.entry.id, fresh.version.v) === "rejected", JSON.stringify(s2));

// Saved on the base branch, which the approved branch has not caught up with yet: agreed.
write("research/acme/on-main.md", "# On main\n\nCommitted by hand.\n");
git("add", "research/acme/on-main.md");
git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "by hand");
const byHand = await publish("research/acme/on-main.md", { run: "run-h" });
const sh = await settleFinished({ run: "run-h" });
check("words saved on the base branch count as saved", sh.length === 1 && sh[0].status === "agreed", JSON.stringify(sh));
check("and the approved branch never saw them", git("rev-parse", "team-approved") !== git("rev-parse", "main") && status(byHand.entry.id, byHand.version.v) === "agreed");

// Changed words that were not saved: turned down.
write("research/acme/saved.md", "# Saved piece\n\nChanged and not saved.\n");
const changed = await publish("research/acme/saved.md", { run: "run-c", thread: tk });
check("the changed words are a new version", changed.version.v === same.version.v + 1);

// A conversation that holds its changes keeps its draft, whichever run made it, until it lets go.
const key = keyOf(thread.thread);
git("branch", wipBranch(key), "main");
check("a held conversation keeps its draft", (await settleFinished({ thread: tk })).length === 0 && status(changed.entry.id, changed.version.v) === "draft");
check("so does the backstop", (await reconcileDrafts(true)).length === 0);
git("branch", "-D", wipBranch(key));
const dry = await reconcileDrafts(true);
check("a dry run changes nothing", dry.length === 1 && status(changed.entry.id, changed.version.v) === "draft", JSON.stringify(dry));
const s3 = await settleFinished({ thread: tk });
check("dropped changes turn their draft down", s3.length === 1 && s3[0].status === "rejected" && status(changed.entry.id, changed.version.v) === "rejected", JSON.stringify(s3));

// The same words offered again belong to the work offering them now.
write("research/acme/again.md", "# Again\n\nOne text.\n");
const first = await publish("research/acme/again.md", { run: "run-d" });
markLive("run-e");
const reused = await publish("research/acme/again.md", { run: "run-e", thread: tk });
check("a reused draft takes the new work's origin", reused.reused === true && D.findDoc(first.entry.id)?.versions.at(-1)?.origin?.run === "run-e");
check("and the old run's end leaves it alone", (await settleFinished({ run: "run-d" })).length === 0);
clearLive("run-e");

// Agreeing a version retires the drafts before it; turning a card down never hides an agreed one.
write("research/acme/again.md", "# Again\n\nTwo.\n");
const two = await publish("research/acme/again.md", { run: "run-f" });
write("research/acme/again.md", "# Again\n\nThree.\n");
const three = await publish("research/acme/again.md", { run: "run-f" });
D.setStatus(three.entry.id, "agreed", three.version.v);
check("agreeing retires earlier drafts", status(two.entry.id, two.version.v) === "rejected" && status(first.entry.id, first.version.v) === "rejected");
D.rejectDraft(three.entry.id, three.version.v);
check("rejectDraft leaves an agreed version", status(three.entry.id, three.version.v) === "agreed");

// sentTo counts: a version offered in a thread is that thread's draft.
write("research/acme/sent.md", "# Sent\n\nOffered.\n");
const sent = await publish("research/acme/sent.md");
D.noteSentTo(sent.entry.id, sent.version.v, { channel: "hq", thread: "1.2" });
check("draftsIn reads sentTo", D.draftsIn({ channel: "hq", thread: "1.2" }).includes("Sent"));

// A panel conversation: its drafts are listed while it holds them, and the end says so once.
const web = new WebSurface();
const conv = newThreadId();
const to = { channel: WEB, thread: conv };
const ckey = keyOf(conv);
web.createThread(conv, "colleague@example.com", "draft the radar");
registerThread(to, { agent: "content", task: "draft the radar", session: { key: ckey, agent: "content", mode: "co-create", wip: true, lastAt: new Date().toISOString() } });
git("branch", wipBranch(ckey), "main");
write("research/acme/radar.md", "# Radar\n\nHeld.\n");
await publish("research/acme/radar.md", { run: "run-g", thread: D.threadKey(to) });
await web.settle(to);
check("a held conversation lists its drafts", JSON.stringify(readMeta(conv)?.drafts) === JSON.stringify(["Radar"]) && readMeta(conv)?.held === true, JSON.stringify(readMeta(conv)));
const teamSaid = () => readEntries(conv).filter((e) => e.kind === "team").map((e) => (e as { text: string }).text);
check("no closing line while work is open", !teamSaid().some((t) => t.startsWith("All done")));
git("branch", "-D", wipBranch(ckey));
web.endedUnsaved(to);
await web.settle(to);
const m = readMeta(conv);
check("a drop ends its drafts", !m?.drafts && !m?.held && D.draftsIn(to).length === 0, JSON.stringify(m));
const done = teamSaid().filter((t) => t.startsWith("All done"));
check("the closing line says nothing was saved and names the draft", done.length === 1 && /Nothing from this conversation was saved/.test(done[0]) && /Radar/.test(done[0]), JSON.stringify(done));
await web.settle(to);
check("the closing line comes once", teamSaid().filter((t) => t.startsWith("All done")).length === 1);

fs.rmSync(root, { recursive: true, force: true });
if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("drafts: ok");
