import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The dispatcher without Slack or a model: the schedule's slots, the task board's
 * dependency gate, the usage-limit pause and its three answers, and the API caps.
 * The runner and the queue file are stand-ins, and runtime state goes to a
 * throwaway TEAM_DATA_DIR.
 *
 *   npm test
 */

process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-dispatch-"));

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const settle = () => new Promise((r) => setTimeout(r, 20));

async function main(): Promise<void> {
  const { Team, dueSlot } = await import("./team.ts");
  const { apiBudget } = await import("./runner.ts");
  const { taskStatus } = await import("./state.ts");
  type Task = import("./runner.ts").Task;
  type Outcome = import("./runner.ts").Outcome;

  // ---- dueSlot ----------------------------------------------------------------
  const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min);
  // 2026-11-02 is a Monday; 2026-11-07 a Saturday.
  check("daily before its time", dueSlot({ when: "daily 07:00" }, at(2026, 11, 2, 6, 59)) === null);
  check("daily at its time", dueSlot({ when: "daily 07:00" }, at(2026, 11, 2, 7, 0)) === "2026-11-02");
  check("asleep at the hour, runs on waking", dueSlot({ when: "daily 07:00" }, at(2026, 11, 2, 13, 5)) === "2026-11-02");
  check("weekdays skips Saturday", dueSlot({ when: "weekdays 07:00" }, at(2026, 11, 7, 9, 0)) === null);
  check("weekdays runs Monday", dueSlot({ when: "weekdays 07:00" }, at(2026, 11, 2, 9, 0)) === "2026-11-02");
  check("mon only on Monday", dueSlot({ when: "mon 07:30" }, at(2026, 11, 3, 9, 0)) === null
    && dueSlot({ when: "mon 07:30" }, at(2026, 11, 2, 7, 30)) === "2026-11-02");
  check("fri", dueSlot({ when: "fri 16:00" }, at(2026, 11, 6, 16, 1)) === "2026-11-06");
  check("monthly on its day", dueSlot({ when: "monthly 1 09:00" }, at(2026, 11, 1, 9, 0)) === "2026-11-01"
    && dueSlot({ when: "monthly 1 09:00" }, at(2026, 11, 2, 9, 0)) === null);
  check("a malformed when never fires", dueSlot({ when: "sometime" }, at(2026, 11, 2, 9, 0)) === null);

  // ---- a team with stand-ins ----------------------------------------------------
  const card = (name: string) => ({ name, description: "", model: "sonnet", effort: "low", skills: [], availableSkills: [], owns: [], channel: name, body: "" });
  const cards = new Map([["intel", card("intel")], ["comms", card("comms")], ["social", card("social")]]);
  const roster = {
    approvedBranch: "team-approved-test", baseBranch: "main", channels: {}, approvers: [], cardExpiryHours: 72,
    enabled: ["intel", "comms"], caps: { apiPerRunUsd: 2, apiDailyUsd: 10, maxTurns: 80 }, concurrency: 2,
    schedule: [{ id: "radar", agent: "intel", when: "weekdays 07:00", class: "B" as const, task: "radar {week_stats}" }],
  };
  let fallback: "wait" | "api" | "cancel" = "api";
  const fallbacks: unknown[] = [];
  const approver = {
    reply: async () => {}, shareFile: async () => {}, log: async () => {}, announce: async () => {},
    approveAction: async () => "reject" as const, approveDiff: async () => "reject" as const,
    chooseFallback: async (req: unknown) => { fallbacks.push(req); return fallback; },
  };
  const ran: Task[] = [];
  let outcomes: Outcome[] = [];
  const run = async (t: Task): Promise<Outcome> => {
    ran.push(t);
    return outcomes.shift() ?? { status: "landed", sha: "x" };
  };
  let queueFile: string | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const team = new Team(roster as any, cards as any, approver as any, { run: run as any, readQueue: async () => queueFile });

  // ---- schedule: once per slot ---------------------------------------------------
  team.tickSchedule(at(2026, 11, 2, 7, 1));
  team.tickSchedule(at(2026, 11, 2, 7, 31));
  await settle();
  check("a slot fires once", ran.filter((t) => t.agent === "intel").length === 1, JSON.stringify(ran));
  check("the slot's id carries the date", ran[0]?.id === "radar-2026-11-02", ran[0]?.id);
  check("week_stats is filled in", !!ran[0] && !ran[0].task.includes("{week_stats}"), ran[0]?.task);
  team.tickSchedule(at(2026, 11, 3, 7, 1));
  await settle();
  check("the next day fires again", ran.length === 2, String(ran.length));

  // ---- the task board -----------------------------------------------------------
  ran.length = 0;
  queueFile = JSON.stringify({
    tasks: [
      { id: "q-1", agent: "comms", skill: "comms", task: "pack", status: "queued", depends_on: [] },
      { id: "q-2", agent: "comms", task: "after the pack", status: "queued", depends_on: ["q-1"] },
      { id: "q-3", agent: "social", task: "a disabled agent", status: "queued", depends_on: [] },
      { id: "q-4", agent: "intel", task: "already done in git", status: "done", depends_on: [] },
    ],
  });
  await team.tickQueue();
  await settle();
  check("only the unblocked row runs", ran.map((t) => t.id).join() === "q-1", ran.map((t) => t.id).join());
  check("a row with no class runs as C", ran[0]?.class === "C", ran[0]?.class);
  check("q-1 is done", taskStatus()["q-1"]?.status === "done", JSON.stringify(taskStatus()["q-1"]));
  await team.tickQueue();
  await settle();
  check("its dependant runs next", ran.map((t) => t.id).join() === "q-1,q-2", ran.map((t) => t.id).join());
  await team.tickQueue();
  await settle();
  check("a done row never runs again", ran.length === 2, ran.map((t) => t.id).join());
  check("a disabled agent's row never runs", !ran.some((t) => t.id === "q-3"));
  queueFile = "not json";
  await team.tickQueue();
  check("a broken queue file is ignored", ran.length === 2);

  // ---- usage limit -----------------------------------------------------------------
  ran.length = 0;
  outcomes = [{ status: "usage-limit", resetsAt: Math.floor(Date.now() / 1000) + 3600 }];
  fallback = "api";
  team.enqueue({ id: "u-1", agent: "intel", class: "B", task: "t" });
  await settle();
  check("the limit asks the user", fallbacks.length === 1);
  check("on api the run goes again on the API key", ran.length === 2 && ran[1].credential === "api", JSON.stringify(ran));
  const req = fallbacks[0] as { perRunCapUsd: number; dailyLeftUsd: number };
  check("the card states the caps", req.perRunCapUsd === 2 && req.dailyLeftUsd === 10, JSON.stringify(req));

  ran.length = 0;
  outcomes = [{ status: "usage-limit" }];
  fallback = "cancel";
  team.enqueue({ id: "u-2", agent: "intel", class: "B", task: "t" });
  await settle();
  check("on cancel the run is dropped", ran.length === 1 && taskStatus()["u-2"]?.status === "cancelled", JSON.stringify(taskStatus()["u-2"]));
  team.enqueue({ id: "u-3", agent: "intel", class: "B", task: "t" });
  await settle();
  check("after cancel the queue runs again", ran.length === 2);

  ran.length = 0;
  outcomes = [{ status: "usage-limit" }];
  fallback = "wait";
  team.enqueue({ id: "u-4", agent: "intel", class: "B", task: "t" });
  await settle();
  team.enqueue({ id: "u-5", agent: "comms", class: "B", task: "t" });
  await settle();
  check("on wait the queue holds", ran.length === 1 && /paused/.test(team.status()), `${ran.length} ${team.status()}`);
  check("the waiting run keeps its place", /intel:u-4/.test(team.status()), team.status());

  // ---- API caps -------------------------------------------------------------------
  const caps = { apiDailyUsd: 10, apiPerRunUsd: 2 };
  const b0 = apiBudget(caps, 0);
  check("fresh day: the per-run cap", "maxBudgetUsd" in b0 && b0.maxBudgetUsd === 2, JSON.stringify(b0));
  const b1 = apiBudget(caps, 9.25);
  check("near the daily cap: what is left", "maxBudgetUsd" in b1 && Math.abs(b1.maxBudgetUsd - 0.75) < 1e-9, JSON.stringify(b1));
  check("daily cap spent: refused", "refuse" in apiBudget(caps, 10));

  team.stop();
  console.log(failed ? `dispatch: ${failed} failed` : "dispatch: all pass");
  process.exit(failed ? 1 : 0);
}

void main();
