import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Budgets (budget.ts): a run counts once at its highest cost, today and the week split at midnight
 * in the company's timezone (right across a clock change), old runs without a requester count as
 * unknown, settings and limits read as Ops sets them, and the files land where the Ops page reads
 * them. No Slack and no model. npm test.
 */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-budget-"));
process.env.TEAM_DATA_DIR = path.join(tmp, "data");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const main = async () => {
  const B = await import("./budget.ts");
  const S = await import("./state.ts");

  // 15:00 in Los Angeles on 18 November (PST, eight hours behind UTC).
  const pst = (d: number, h: number) => Date.UTC(2026, 10, d, h + 8);
  const now = pst(18, 15);
  const at = (h: number, dayOffset = 0) => new Date(pst(18 + dayOffset, h)).toISOString();
  const run = (runId: string, requester: string | undefined, status: string, costUsd: number | undefined, when: string) =>
    ({ runId, agent: "content", class: "B", task: "x", credential: "subscription", status, at: when, ...(requester ? { requester } : {}), ...(costUsd !== undefined ? { costUsd } : {}) }) as never;

  const f = B.spendByPerson(
    [
      run("r1", "ana@x.com", "started", undefined, at(9)),
      run("r1", "ana@x.com", "finished", 0.4, at(9)),
      run("r1", "ana@x.com", "landed", 0.4, at(9)),
      run("r2", "ana@x.com", "finished", 0.25, at(11)),
      run("r3", "ana@x.com", "finished", 1.0, at(10, -1)),
      run("r4", "schedule", "finished", 0.3, at(7)),
      run("r5", undefined, "finished", 0.2, at(8)),
      run("r6", "bo@x.com", "finished", 5, at(9, -9)),
    ],
    now,
  );
  const ana = f.people.find((p) => p.who === "ana@x.com");
  check("a run counts once across its lines", ana?.today === 0.65, JSON.stringify(ana));
  check("yesterday counts in the week only", ana?.week === 1.65 && ana?.runsToday === 2, JSON.stringify(ana));
  check("a schedule has its own line", f.people.some((p) => p.who === "schedule" && p.today === 0.3));
  check("a run with no requester is unknown", f.people.some((p) => p.who === "unknown" && p.today === 0.2));
  check("a run older than the week is left out", !f.people.some((p) => p.who === "bo@x.com"));
  check("the highest spender today comes first", f.people[0]?.who === "ana@x.com");
  check("the day starts at midnight in Los Angeles", Date.parse(f.dayStart) === pst(18, 0), f.dayStart);

  // The day across both clock changes in Los Angeles, and in a zone east of UTC.
  const LA = "America/Los_Angeles";
  check("a 23-hour day: midnight on 8 March is PST", B.dayStartOf(Date.UTC(2026, 2, 8, 20), LA) === Date.UTC(2026, 2, 8, 8));
  check("the next midnight after 8 March is PDT", B.nextDayStart(Date.UTC(2026, 2, 8, 20), LA) === Date.UTC(2026, 2, 9, 7));
  check("a 25-hour day: midnight on 1 November is PDT", B.dayStartOf(Date.UTC(2026, 10, 1, 20), LA) === Date.UTC(2026, 10, 1, 7));
  check("the next midnight after 1 November is PST", B.nextDayStart(Date.UTC(2026, 10, 1, 20), LA) === Date.UTC(2026, 10, 2, 8));
  check("just before midnight is still the old day", B.dayKey(Date.UTC(2026, 10, 19, 7, 59), LA) === "2026-11-18");
  check("midnight is the new day", B.dayKey(Date.UTC(2026, 10, 19, 8, 0), LA) === "2026-11-19");
  check("London's midnight in summer", B.dayStartOf(Date.UTC(2026, 6, 1, 12), "Europe/London") === Date.UTC(2026, 5, 30, 23));
  check("Tokyo's midnight", B.dayStartOf(Date.UTC(2026, 6, 1, 12), "Asia/Tokyo") === Date.UTC(2026, 5, 30, 15));

  // Settings and limits.
  check("no settings file reads as $10 each and $10 for the team", JSON.stringify(B.readSettings()) === JSON.stringify({ defaultUsd: 10, teamUsd: 10, people: {} }));
  B.writeSettings({ defaultUsd: 4, teamUsd: 6, people: { "Ana@x.com": 2, "boss@x.com": 20, "free@x.com": null } });
  const set = B.readSettings();
  check("an email reads in lower case", set.people["ana@x.com"] === 2);
  const st = { day: "2026-11-18", grants: { "ana@x.com": 5 }, asks: {}, warned: [] };
  check("a person's line plus today's grant", B.limitOf("ana@x.com", false, set, st) === 7);
  check("anyone without a line gets the default", B.limitOf("new@x.com", false, set, st) === 4);
  check("an approver without a line has no limit", B.limitOf("ap@x.com", true, set, st) === Infinity);
  check("an approver with a line is capped", B.limitOf("boss@x.com", true, set, st) === 20);
  check("a null line is no limit", B.limitOf("free@x.com", false, set, st) === Infinity);
  check("the team has its own budget", B.limitOf(B.TEAM, false, set, st) === 6);

  // The day's state: a file from yesterday reads as a fresh day, and yesterday's stays readable.
  B.writeState({ day: "2026-11-17", grants: { "ana@x.com": 5 }, asks: {}, warned: ["ana@x.com"] });
  check("yesterday's grants are gone today", JSON.stringify(B.readState(now).grants) === "{}");
  check("the raw state still holds yesterday", B.readStateRaw()?.day === "2026-11-17");
  B.changeState((x) => (x.grants["bo@x.com"] = 3), now);
  check("a change is kept for today", B.readState(now).grants["bo@x.com"] === 3 && B.readState(now).day === "2026-11-18");

  fs.mkdirSync(path.dirname(S.RUN_LOG), { recursive: true });
  S.logRun({ runId: "r9", agent: "intel", class: "B", task: "y", credential: "api", status: "finished", costUsd: 0.5, requester: "cy@x.com" });
  B.writePeopleSpend(Date.now(), (w) => w === "boss@x.com");
  const status = JSON.parse(fs.readFileSync(B.BUDGET_STATUS_FILE(), "utf8"));
  check("the budget file lists the team first", status.people?.[0]?.who === "schedule", JSON.stringify(status.people));
  check("the budget file shows a person's spend and limit", status.people.some((p: { who: string; spent: number; limit: number }) => p.who === "cy@x.com" && p.spent === 0.5 && p.limit === 4));
  check("the budget file marks approvers", status.people.some((p: { who: string; approver: boolean }) => p.who === "boss@x.com" && p.approver));
  const written = JSON.parse(fs.readFileSync(B.PEOPLE_SPEND_FILE(), "utf8"));
  check("the file is written for the panel", written.people?.[0]?.who === "cy@x.com" && written.people[0].today === 0.5, JSON.stringify(written));

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed) {
    console.error(`${failed} budget check(s) failed`);
    process.exit(1);
  }
  console.log("budget: all checks passed");
};

void main();
