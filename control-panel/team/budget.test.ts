import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Spend by person (budget.ts): a run counts once at its highest cost, today and the week split at
 * local midnight, old runs without a requester count as unknown, and the file lands where the Ops
 * page reads it. No Slack and no model. npm test.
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

  const now = new Date(2026, 10, 18, 15, 0, 0).getTime();
  const at = (h: number, dayOffset = 0) => new Date(2026, 10, 18 + dayOffset, h, 0, 0).toISOString();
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
  check("the day starts at local midnight", Date.parse(f.dayStart) === new Date(2026, 10, 18).getTime());

  fs.mkdirSync(path.dirname(S.RUN_LOG), { recursive: true });
  S.logRun({ runId: "r9", agent: "intel", class: "B", task: "y", credential: "api", status: "finished", costUsd: 0.5, requester: "cy@x.com" });
  B.writePeopleSpend();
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
