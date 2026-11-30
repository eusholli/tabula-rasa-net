import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The status store the panel reads: a report is stored gated and by field, a
 * conversation turn leaves the latest report alone, the history keeps earlier
 * reports, what waits on the user comes and goes, and each job's next run is
 * worked out from its schedule line. No Slack and no model. npm test.
 */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-status-"));
process.env.TEAM_DATA_DIR = path.join(tmp, "data");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const main = async () => {
  const S = await import("./status.ts");
  const { findLeaks } = await import("./reader.ts");
  const { nextRun } = await import("./team.ts");

  // A run starts, then closes with a report that carries backend text.
  S.recordStart("strategist", "Revisit the strategy");
  check("a running run shows", S.readAgentStatus("strategist").running?.what === "Revisit the strategy");
  await S.recordEnd("strategist", {
    what: "Revisit the strategy",
    outcome: "finished",
    report: {
      headline: "Strategy revised: the platform lead is the first buyer",
      summary: "I changed `strategy.md` section 4 and research/acme/strategy/notes.md, as strategist, with [S12] behind it.",
      decisions_needed: ["Approve the new buyer order in Class C"],
      next_steps: [{ to: "intel", action: "Watch for platform-lead questions on HN", why: "it tests the new first buyer" }],
    },
    documents: [{ id: "strategy", title: "Strategy" }],
  });
  const s = S.readAgentStatus("strategist");
  check("the run is no longer running", !s.running);
  check("the area is named for the user", s.name === "Strategy", s.name);
  check("the headline is kept", s.report?.headline === "Strategy revised: the platform lead is the first buyer", s.report?.headline);
  const said = [s.report?.headline, s.report?.summary, ...(s.report?.decisions ?? []), ...(s.report?.next ?? []).flatMap((n) => [n.action, n.why])].join("\n");
  check("every stored sentence passes the reader gate", findLeaks(said).length === 0, JSON.stringify(findLeaks(said)));
  check("a next step names the area, not the id", s.report?.next[0]?.to === "Market Intel", s.report?.next[0]?.to);
  check("a next step keeps the receiver's id", s.report?.next[0]?.agent === "intel", s.report?.next[0]?.agent);
  check("the documents are kept", s.report?.documents[0]?.title === "Strategy");

  // A conversation turn with no report updates the last run and nothing else.
  await S.recordEnd("strategist", { what: "a question in the thread", outcome: "finished" });
  const t = S.readAgentStatus("strategist");
  check("a reply in a thread does not replace the report", t.report?.headline === s.report?.headline && t.lastRun?.what === "a question in the thread");

  // A second report moves the first into the history.
  await S.recordEnd("strategist", { what: "Weekly check", outcome: "finished", report: { headline: "Nothing changed", summary: "The market is quiet." } });
  const h = S.readAgentStatus("strategist");
  check("the history keeps the earlier report", h.report?.headline === "Nothing changed" && h.history[0]?.headline === s.report?.headline);

  // Plumbing has no area.
  S.recordStart("ops", "hygiene");
  check("ops is not an area", !fs.existsSync(path.join(S.STATUS_DIR, "ops.json")));

  // What waits on the user.
  S.addWaiting({ id: "card-1", kind: "approval", what: "Strategy wants to save the new buyer order" });
  S.addWaiting({ id: "q:111.1", kind: "question", what: "Which buyer comes first?", thread: "111.1" });
  await S.recordUnsaved("strategist", "k1", "Revisit the strategy", true);
  check("three items wait", S.readWaiting().length === 3, JSON.stringify(S.readWaiting()));
  S.answeredIn("111.1");
  check("a reply in the thread answers its question", !S.readWaiting().some((i) => i.kind === "question"));
  S.dropWaiting("card-1");
  check("a decided card goes", !S.readWaiting().some((i) => i.id === "card-1"));
  S.addWaiting({ id: "card-2", kind: "approval", what: "Search wants to run the AI-answer check" });
  S.clearLiveWaits();
  const left = S.readWaiting();
  check("a restart clears cards and keeps held conversations", left.length === 1 && left[0].kind === "unsaved", JSON.stringify(left));
  check("the held conversation passes the gate", findLeaks(left[0].what).length === 0, left[0].what);
  await S.recordUnsaved("strategist", "k1", "", false);
  check("a saved conversation no longer waits", S.readWaiting().length === 0);

  // A restart ends what was running.
  S.recordStart("intel", "Daily market radar");
  S.clearRunning();
  check("a restart clears running", !S.readAgentStatus("intel").running);

  // The board: areas by display name, each job's next run.
  const mon = new Date(2026, 10, 2, 9, 0); // Monday 2 November 2026, 09:00
  const weekdays = nextRun({ when: "weekdays 07:00" }, mon, "2026-11-02");
  check("a weekday job that ran today next runs tomorrow", weekdays?.getDate() === 3 && weekdays.getHours() === 7, String(weekdays));
  const fri = nextRun({ when: "fri 16:00" }, mon);
  check("a Friday job runs on Friday", fri?.getDay() === 5 && fri.getDate() === 6, String(fri));
  const monthly = nextRun({ when: "monthly 1 07:45" }, mon, "2026-11-01");
  check("a monthly job runs next month", monthly?.getMonth() === 11 && monthly.getDate() === 1, String(monthly));
  const due = nextRun({ when: "mon 08:00" }, mon);
  check("a job due and not yet run is due now", due?.getTime() === mon.getTime(), String(due));
  check("a line with no time has no next run", nextRun({ when: "sometimes" }, mon) === null);

  S.writeBoard(["head-of-marketing", "strategist", "ops"], [{ agent: "strategist", title: "Weekly check", next: weekdays }]);
  const board = JSON.parse(fs.readFileSync(path.join(S.STATUS_DIR, "team.json"), "utf8")) as import("./status.ts").TeamBoard;
  check("the board lists areas, not plumbing", board.areas.map((a) => a.slug).join() === "head-of-marketing,strategy", board.areas.map((a) => a.slug).join());
  check("with each job's next run", board.areas[1].jobs[0]?.title === "Weekly check");
  check("a board written with nothing off lists none", (board.off ?? []).length === 0, JSON.stringify(board.off));
  S.writeBoard(["head-of-marketing", "strategist", "ops"], [{ agent: "strategist", title: "Weekly check", next: weekdays }], ["web"]);
  const withOff = JSON.parse(fs.readFileSync(path.join(S.STATUS_DIR, "team.json"), "utf8")) as import("./status.ts").TeamBoard;
  check("the board names agents switched off here", withOff.off?.[0]?.agent === "web" && withOff.off[0].name === "Website", JSON.stringify(withOff.off));
  S.writeBoard(["head-of-marketing", "strategist", "ops"], [{ agent: "strategist", title: "Weekly check", next: weekdays }]);
  const at = fs.statSync(path.join(S.STATUS_DIR, "team.json")).mtimeMs;
  await new Promise((r) => setTimeout(r, 20));
  S.writeBoard(["head-of-marketing", "strategist", "ops"], [{ agent: "strategist", title: "Weekly check", next: weekdays }]);
  check("an unchanged board is not rewritten", fs.statSync(path.join(S.STATUS_DIR, "team.json")).mtimeMs === at);

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `status: ${failed} failed` : "status: all pass");
  process.exit(failed ? 1 : 0);
};
void main();
