import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Conversations in threads, without Slack or a model: the session record, the
 * idle "save or drop" sweep, the one-turn-at-a-time hold, the "drop" phrase, and
 * what save_changes checks (which documents verify gates, and that a failure
 * comes back). Runtime state goes to a throwaway TEAM_DATA_DIR.
 *
 *   npm test
 */

process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-thread-"));

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

async function main(): Promise<void> {
  const S = await import("./thread-session.ts");
  const { registerThread, threadOwner } = await import("./delivery.ts");
  const { isGated, verifyChanged } = await import("./save.ts");

  // ---- session record ---------------------------------------------------------
  const to = { channel: "hq", thread: "1730000000.000100" };
  registerThread(to, { agent: "strategist", task: "revisit the buyers" });
  const key = S.keyOf(to.thread);
  check("key has no dot", key === "t1730000000000100", key);
  check("wip branch sits outside team/", S.wipBranch(key) === "team-thread/t1730000000000100" && !S.wipBranch(key).startsWith("team/"));
  const old = new Date(Date.now() - (S.IDLE_DAYS + 1) * 86_400_000).toISOString();
  S.recordSession(to, { key, id: "sess-1", agent: "strategist", skill: "strategy", mode: "co-create", wip: true, lastAt: old });
  check("session is kept with the thread", S.sessionOf(to)?.id === "sess-1" && threadOwner(to)?.task === "revisit the buyers");

  // A second thread: unsaved but recent, and one saved long ago. Neither is idle.
  const fresh = { channel: "hq", thread: "1730000000.000200" };
  S.recordSession(fresh, { key: "t2", agent: "content", mode: "co-create", wip: true, lastAt: new Date().toISOString() });
  const saved = { channel: "content", thread: "1730000000.000300" };
  S.recordSession(saved, { key: "t3", agent: "content", mode: "co-create", wip: false, lastAt: old });

  const idle = S.idleSessions();
  check("only the old unsaved thread is idle", idle.length === 1 && idle[0].to.thread === to.thread, JSON.stringify(idle.map((i) => i.to)));

  const sent: string[] = [];
  const n = await S.askIdle({ reply: async (_t, text) => void sent.push(text) });
  check("idle sweep asks once", n === 1 && sent.length === 1 && /save|drop/i.test(sent[0]), sent.join("|"));
  check("asked once is remembered", S.sessionOf(to)?.idleAsked === true && (await S.askIdle({ reply: async () => {} })) === 0);

  // ---- one turn at a time -----------------------------------------------------
  check("first hold", S.holdTurn("k"));
  check("second hold waits", !S.holdTurn("k"));
  S.releaseTurn("k");
  check("hold again after release", S.holdTurn("k"));
  S.releaseTurn("k");

  // ---- drop -------------------------------------------------------------------
  for (const w of ["drop", "Drop.", "discard these changes", "throw them away", "drop it please", "discard the draft"]) check(`"${w}" drops`, S.DROP.test(w));
  for (const w of ["drop the third section", "discard the buyers paragraph and keep the rest", "dropbox link?", "we should drop pricing from the page"]) check(`"${w}" is an instruction, not a drop`, !S.DROP.test(w));

  // ---- what save_changes gates ------------------------------------------------
  for (const g of ["strategy.md", "company_specification.md", "research/acme/strategy/strategy.md", "research/acme/cmo/2026-11-02.md", "research/content/2026-11-03/findings.md"]) check(`${g} is gated`, isGated(g));
  for (const u of ["research/acme/strategy/work/notes.md", "research/acme/team/roster.yaml", "website/content/blog/a.md", "research/content/2026-11-03/work/x.md"]) check(`${u} is not gated`, !isGated(u));

  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "team-save-"));
  fs.writeFileSync(path.join(cwd, "strategy.md"), "x\n");
  fs.mkdirSync(path.join(cwd, "notes"));
  fs.writeFileSync(path.join(cwd, "notes", "a.md"), "x\n");
  const ran: string[] = [];
  const stub = async (_c: string, rel: string) => {
    ran.push(rel);
    return { ok: false, output: "FAIL untagged statistic" };
  };
  const fails = await verifyChanged(cwd, ["strategy.md", "notes/a.md", "company_specification.md"], stub);
  check("verify runs only on gated files that exist", ran.join() === "strategy.md", ran.join());
  check("a failure comes back with its output", fails.length === 1 && fails[0].file === "strategy.md" && /untagged/.test(fails[0].output));
  check("all passing is no failures", (await verifyChanged(cwd, ["strategy.md"], async () => ({ ok: true, output: "" }))).length === 0);

  // An approver's agreement in the thread, as the whole message; anything more is a revision.
  for (const w of ["save it", "Save it please.", "approve", "Approve it", "approve the changes", "looks good, save it", "LGTM save it", "keep it"]) check(`"${w}" approves a waiting card`, S.APPROVE.test(w));
  for (const w of ["yes, do the deeper search", "approve it but change the title", "looks good", "save the battlecard for later and add pricing"]) check(`"${w}" does not approve`, !S.APPROVE.test(w));
  // save_changes needs the latest message to ask for a save at all.
  check("a research request is not leave to save", !S.asksToSave("Run the paid search to find series a announcement companies and add them to the report"));
  check("a plain save is", S.asksToSave("save it") && S.asksToSave("Great, please save that and send it to Sam"));
  check("no words is not", !S.asksToSave(undefined));
  check("a tapped yes saves what was held before the turn", S.asksToSave("Yes", true) && S.asksToSave("Go ahead", true));
  check("a yes with nothing held before is not a save", !S.asksToSave("Yes", false));
  check("a research request is not a save even with changes held", !S.asksToSave("Run the paid search and add them to the report", true));
  // A reply waiting on a busy turn runs once the turn is released, and at once when none runs.
  const order: string[] = [];
  S.holdTurn("k-q");
  S.whenTurnFree("k-q", () => order.push("queued"));
  await Promise.resolve();
  check("a queued reply waits while the turn runs", order.length === 0);
  S.releaseTurn("k-q");
  await Promise.resolve();
  check("and runs when it is released", order.join() === "queued", order.join());
  S.whenTurnFree("k-free", () => order.push("free"));
  await Promise.resolve();
  check("a free thread runs it at once", order.join() === "queued,free", order.join());

  console.log(failed ? `thread-session: ${failed} failed` : "thread-session: all pass");
  process.exit(failed ? 1 : 0);
}

void main();
