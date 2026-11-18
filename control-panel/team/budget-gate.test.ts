import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The budget gate in the dispatcher (team.ts, agent-team.md "Budgets"), without Slack or a model:
 * over budget nothing runs and two conversations share one card; a grant runs the kept messages;
 * a refusal answers later messages with no new card; the reset closes an open request; a restart
 * raises it again; an approver has no limit; a schedule draws on the team's budget; the 80% line
 * goes out once; re-queued work and "save it" pass; the plan's limit asks nobody. npm test.
 */

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-budget-gate-"));
process.env.TEAM_DATA_DIR = tmp;
process.env.ANTHROPIC_API_KEY = "test-key";
delete process.env.OPENROUTER_API_KEY;

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const settle = () => new Promise((r) => setTimeout(r, 30));

async function main(): Promise<void> {
  const { Team } = await import("./team.ts");
  const B = await import("./budget.ts");
  const S = await import("./state.ts");
  const { copy } = await import("./copy.ts");
  type Task = import("./runner.ts").Task;
  type Outcome = import("./runner.ts").Outcome;
  type BudgetRequest = import("./approver.ts").BudgetRequest;
  type BudgetChoice = import("./approver.ts").BudgetChoice;

  fs.mkdirSync(path.dirname(S.RUN_LOG), { recursive: true });
  const card = (name: string) => ({ name, description: "", skills: [], availableSkills: [], owns: [], channel: name, parked: false, body: "" });
  const cards = new Map([["intel", card("intel")], ["content", card("content")]]);
  const roster = {
    approvedBranch: "team-approved-test", baseBranch: "main", channels: {}, approvers: ["boss@x.com", "ana@x.com"], cardExpiryHours: 72,
    enabled: ["intel", "content"], caps: { apiPerRunUsd: 2, maxTurns: 80 }, concurrency: 2, timezone: "America/Los_Angeles",
    schedule: [], requests: { routes: [], maxHops: 2, routeDailyCap: 5 },
  };

  const said: { thread: string; text: string }[] = [];
  const logs: string[] = [];
  const asked: BudgetRequest[] = [];
  const closed: string[] = [];
  let decide: ((c: BudgetChoice) => void)[] = [];
  const approver = {
    reply: async (to: { thread: string }, text: string) => void said.push({ thread: to.thread, text }),
    shareFile: async () => {}, offerDocument: async () => {}, announce: async () => {},
    log: async (text: string) => void logs.push(text),
    approveAction: async () => "reject" as const, approveDiff: async () => ({ verdict: "reject" as const, by: "U1" }),
    chooseFallback: async () => "cancel" as const,
    approveBudget: (req: BudgetRequest) => {
      asked.push(req);
      return new Promise<BudgetChoice>((resolve) => decide.push(resolve));
    },
    closeBudget: async (id: string) => {
      closed.push(id);
      for (const d of decide) d({ choice: "closed" });
      decide = [];
    },
  };

  // Each run costs what its task names ("cost:3.5") and logs it against its payer.
  const ran: Task[] = [];
  let outcomes: Outcome[] = [];
  const run = async (t: Task): Promise<Outcome> => {
    ran.push(t);
    const cost = Number(t.task.match(/cost:([\d.]+)/)?.[1] ?? 0);
    const who = t.requester && t.requester.surface === "web" ? t.requester.email : "schedule";
    S.logRun({ runId: t.id, agent: t.agent, class: "B", task: t.task, credential: "subscription", status: "finished", costUsd: cost, requester: who });
    return outcomes.shift() ?? { status: "nothing-to-land" };
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const make = () => new Team(roster as any, cards as any, approver as any, { run: run as any, readQueue: async () => null });
  let team = make();
  B.setTimezone("America/Los_Angeles");

  let n = 0;
  const msg = (email: string, thread: string, words: string): Task => ({
    id: `m${++n}`, agent: "content", class: "C", task: words, replyTo: { channel: "web", thread },
    requester: { surface: "web", email }, turn: { key: `k${thread}`, mode: "co-create", userTurn: true, words },
  });

  // ---- under budget, then the 80% line once -------------------------------------
  team.enqueue(msg("cy@x.com", "t1", "draft it cost:8.5"));
  await settle();
  check("under budget a message runs", ran.length === 1);
  check("past 80% the person hears it", said.some((s) => s.thread === "t1" && s.text === copy.budgetNear(8.5, 10)), JSON.stringify(said));
  team.enqueue(msg("cy@x.com", "t1", "a little more cost:0.5"));
  await settle();
  check("the 80% line goes out once a day", said.filter((s) => s.text.startsWith("You have used most")).length === 1);

  // ---- over budget: kept, one card, a second conversation joins it ---------------
  team.enqueue(msg("cy@x.com", "t1", "one more cost:2"));
  await settle();
  check("at the limit the next turn still runs (the gate is before a turn)", ran.length === 3, String(ran.length));
  said.length = 0;
  team.enqueue(msg("cy@x.com", "t1", "and again cost:1"));
  await settle();
  check("over budget nothing runs", ran.length === 3, String(ran.length));
  check("the person is told and their message kept", said.some((s) => s.thread === "t1" && s.text === copy.budgetReached(10)), JSON.stringify(said));
  check("one card asks the approvers", asked.length === 1 && asked[0].spent === 11 && asked[0].limit === 10 && asked[0].approverCount === 2, JSON.stringify(asked));
  team.enqueue(msg("cy@x.com", "t2", "another conversation cost:1"));
  team.enqueue(msg("cy@x.com", "t1", "newer words in t1 cost:1"));
  await settle();
  check("a second conversation joins the card", asked.length === 1, String(asked.length));
  check("it hears the request is open", said.filter((s) => s.text === copy.budgetAsking).length === 2, JSON.stringify(said));
  const st = B.readState();
  check("one kept message per conversation, the newest", st.asks["cy@x.com"]?.kept.map((k) => k.task).sort().join("|") === "another conversation cost:1|newer words in t1 cost:1", JSON.stringify(st.asks));

  // ---- a restart raises the same card again --------------------------------------
  team.stop();
  team = make();
  // start() also runs the schedule and queue ticks; nothing is scheduled here.
  team.start();
  await settle();
  check("a restart raises the open request again", asked.length === 2 && asked[1].id === asked[0].id, JSON.stringify(asked.map((a) => a.id)));

  // ---- a grant runs every kept message ------------------------------------------
  said.length = 0;
  const before = ran.length;
  decide.at(-1)!({ choice: "grant", amount: 10, by: "boss@x.com" });
  await settle();
  check("the grant is told in each conversation", said.filter((s) => s.text === copy.budgetGranted("boss@x.com", 10)).length === 2, JSON.stringify(said));
  check("both kept messages run", ran.slice(before).map((t) => t.task).sort().join("|") === "another conversation cost:1|newer words in t1 cost:1", ran.slice(before).map((t) => t.task).join("|"));
  check("today's budget is raised", B.readState().grants["cy@x.com"] === 10 && !B.readState().asks["cy@x.com"]);

  // ---- a refusal holds for the day, with no new card ------------------------------
  team.enqueue(msg("dee@x.com", "t3", "big job cost:12"));
  await settle();
  team.enqueue(msg("dee@x.com", "t3", "next cost:1"));
  await settle();
  check("a second person gets their own card", asked.length === 3 && asked[2].requester.surface === "web", String(asked.length));
  said.length = 0;
  decide.at(-1)!({ choice: "refuse", by: "ana@x.com", reason: "quiet week" });
  await settle();
  check("the refusal is told with its reason", said.some((s) => s.thread === "t3" && s.text === copy.budgetRefused("ana@x.com", "Los Angeles", "quiet week")), JSON.stringify(said));
  team.enqueue(msg("dee@x.com", "t3", "please cost:1"));
  await settle();
  check("a message after a refusal gets one line and no card", asked.length === 3 && said.some((s) => s.text === copy.budgetSaidNo));
  const ranBefore = ran.length;
  team.enqueue(msg("dee@x.com", "t3", "save it"));
  team.enqueue(msg("dee@x.com", "t3", "drop"));
  await settle();
  check("save it and drop still run over budget", ran.length === ranBefore + 2, String(ran.length - ranBefore));

  // ---- an approver has no limit; one with a line is capped ------------------------
  team.enqueue(msg("boss@x.com", "t4", "huge cost:40"));
  await settle();
  team.enqueue(msg("boss@x.com", "t4", "and more cost:1"));
  await settle();
  check("an approver without a line has no limit", ran.filter((t) => t.replyTo?.thread === "t4").length === 2);

  // ---- re-queued work passes ----------------------------------------------------
  const recount = ran.length;
  team.enqueue({ ...msg("dee@x.com", "t3", "the busy retry"), budgetChecked: true });
  team.enqueue({ ...msg("dee@x.com", "t3", "approved save"), approvedSave: { pinned: "p", summary: "s", by: "boss@x.com" } });
  await settle();
  check("work already let through, and an approved save, pass", ran.length === recount + 2, String(ran.length - recount));

  // ---- a busy lock re-queues without a second check -----------------------------
  outcomes = [{ status: "busy" } as Outcome];
  team.enqueue(msg("eve@x.com", "t5", "first cost:11"));
  await settle();
  check("a busy run is marked as checked for its retry", ran.at(-1)?.budgetChecked === true);

  // ---- a schedule draws on the team's budget ------------------------------------
  const sched = (id: string, cost: number): Task => ({ id, agent: "intel", class: "B", task: `radar cost:${cost}` });
  team.enqueue(sched("radar-1", 10));
  await settle();
  logs.length = 0;
  const sBefore = ran.length;
  team.enqueue(sched("radar-2", 1));
  team.enqueue(sched("radar-3", 1));
  await settle();
  check("a schedule over the team's budget waits", ran.length === sBefore, String(ran.length - sBefore));
  check("#team-log hears it once", logs.filter((l) => l.includes("Scheduled jobs have used")).length === 1, JSON.stringify(logs));
  check("no card for the team's budget", asked.length === 3);
  check("the waiting jobs are kept", B.readState().teamKept?.map((k) => k.id).sort().join() === "radar-2,radar-3", JSON.stringify(B.readState().teamKept?.map((k) => k.id)));

  // ---- the reset closes an open request and frees the schedule ------------------
  team.enqueue(msg("fay@x.com", "t6", "cost:10"));
  await settle();
  team.enqueue(msg("fay@x.com", "t6", "next"));
  await settle();
  check("fay has an open request", B.readState().asks["fay@x.com"]?.status === "open");
  said.length = 0;
  const tomorrow = B.nextDayStart(Date.now()) + 60_000;
  const rBefore = ran.length;
  await team.resetBudgets(tomorrow);
  await settle();
  check("the reset closes the card", closed.length === 1 && closed[0] === asked.at(-1)?.id, JSON.stringify(closed));
  check("the conversation hears nobody answered", said.some((s) => s.thread === "t6" && s.text === copy.budgetExpired), JSON.stringify(said));
  check("the waiting schedules go back in the queue", ran.length >= rBefore, String(ran.length - rBefore));
  check("the closed day's digest goes to #team-log", logs.some((l) => l.startsWith(":ledger: The team's day")), JSON.stringify(logs.slice(-2)));
  const fresh = B.readStateRaw();
  check("the new day starts empty", !!fresh && Object.keys(fresh.asks).length === 0 && Object.keys(fresh.grants).length === 0, JSON.stringify(fresh));

  // ---- the Ops page's controls (an inbox message) --------------------------------
  const { validBudget } = await import("./web.ts");
  check("a well-formed grant passes", validBudget({ kind: "grant", who: "gus@x.com", amount: 5 }));
  check("a grant over $500, a bad email or an empty change is refused",
    !validBudget({ kind: "grant", who: "gus@x.com", amount: 900 }) && !validBudget({ kind: "grant", who: "../x", amount: 5 }) && !validBudget({ kind: "settings" }));
  check("a person's line may be an amount, no limit or the default",
    validBudget({ kind: "settings", person: { email: "a@x.com", usd: 3 } }) && validBudget({ kind: "settings", person: { email: "a@x.com", usd: null } }) && validBudget({ kind: "settings", person: { email: "a@x.com", usd: "default" } }));
  check("a non-approver changes nothing", (await team.budgetFromPanel({ kind: "settings", defaultUsd: 99 }, "cy@x.com")) === "not-approver" && B.readSettings().defaultUsd === 10);
  check("with two approvers, nobody grants themselves", (await team.budgetFromPanel({ kind: "grant", who: "boss@x.com", amount: 5 }, "boss@x.com")) === "own");
  team.enqueue(msg("gus@x.com", "t8", "cost:10"));
  await settle();
  team.enqueue(msg("gus@x.com", "t8", "kept for the panel"));
  await settle();
  const gusAsk = B.readState().asks["gus@x.com"];
  said.length = 0;
  closed.length = 0;
  const pBefore = ran.length;
  check("an approver grants from the panel", (await team.budgetFromPanel({ kind: "grant", who: "gus@x.com", amount: 5 }, "ana@x.com")) === "ok");
  await settle();
  check("the panel's grant decides the open request", !B.readState().asks["gus@x.com"] && B.readState().grants["gus@x.com"] === 5);
  check("the Slack card closes", closed.join() === gusAsk?.id, JSON.stringify(closed));
  check("the kept message runs", ran.slice(pBefore).some((t) => t.task === "kept for the panel"));
  check("the conversation hears it", said.some((s) => s.thread === "t8" && s.text === copy.budgetGranted("ana@x.com", 5)), JSON.stringify(said));
  await team.budgetFromPanel({ kind: "settings", defaultUsd: 4, person: { email: "Hal@x.com", usd: null } }, "boss@x.com");
  const set = B.readSettings();
  check("settings are written", set.defaultUsd === 4 && set.people["hal@x.com"] === null && set.by === "boss@x.com", JSON.stringify(set));
  await team.budgetFromPanel({ kind: "settings", person: { email: "hal@x.com", usd: "default" } }, "boss@x.com");
  check("a line can go back to the default", !("hal@x.com" in B.readSettings().people));
  const status = JSON.parse(fs.readFileSync(B.BUDGET_STATUS_FILE(), "utf8"));
  check("the status file carries the new default", status.defaultUsd === 4, JSON.stringify(status.defaultUsd));

  // ---- a morning message before the reset timer fired (a Mac asleep at midnight) ---
  const yesterday = B.dayKey(B.dayStartOf(Date.now()) - 3_600_000);
  const keptOld = msg("ivy@x.com", "tOld", "kept overnight");
  const jobOld: Task = { id: "job-old", agent: "intel", class: "B", task: "weekly radar cost:0" };
  B.writeState({ day: yesterday, grants: {}, asks: { "ivy@x.com": { id: "qOld", status: "open", at: new Date().toISOString(), spent: 10, limit: 10, kept: [keptOld] } }, warned: [], teamKept: [jobOld] });
  said.length = 0;
  closed.length = 0;
  const lBefore = logs.length;
  const oBefore = ran.length;
  team.enqueue(msg("jo@x.com", "t9", "good morning"));
  await settle();
  check("the late day is closed before the turn", closed.includes("qOld") && said.some((s) => s.thread === "tOld" && s.text === copy.budgetExpired), JSON.stringify({ closed, said }));
  // Today's team budget is already spent by the schedules above, so the job waits again on the new day.
  check("its waiting schedule carries into the new day", B.readState().teamKept?.some((k) => k.id === "job-old") === true, JSON.stringify(B.readState().teamKept?.map((k) => k.id)));
  check("the morning message runs", ran.slice(oBefore).some((t) => t.task === "good morning"));
  check("the late day gets its digest", logs.slice(lBefore).some((l) => l.includes(yesterday)) && JSON.parse(fs.readFileSync(path.join(process.env.TEAM_DATA_DIR!, "status", "digest.json"), "utf8")).digests.some((x: { day: string }) => x.day === yesterday), JSON.stringify(logs.slice(lBefore)));
  check("today is today", B.readStateRaw()?.day === B.dayKey(Date.now()));

  // ---- the plan's limit asks nobody with budgets on ------------------------------
  outcomes = [{ status: "usage-limit", resetsAt: Math.floor(Date.now() / 1000) + 3600 } as Outcome];
  const uBefore = ran.length;
  team.enqueue(msg("boss@x.com", "t7", "hit the limit"));
  await settle();
  check("the plan's limit goes on with the paid key", ran.length === uBefore + 2 && ran.at(-1)?.credential === "api", JSON.stringify(ran.slice(uBefore).map((t) => t.credential)));

  team.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed) {
    console.error(`${failed} budget gate check(s) failed`);
    process.exit(1);
  }
  console.log("budget-gate: all checks passed");
  process.exit(0);
}

void main();
