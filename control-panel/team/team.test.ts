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
  const { Team, dueSlot, weekStats } = await import("./team.ts");
  const { apiBudget } = await import("./runner.ts");
  const { interruptStale, setTaskStatus, taskStatus } = await import("./state.ts");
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
  // A row the last process was running when it died runs again; a dead schedule does not.
  setTaskStatus("q-5", "running");
  setTaskStatus("sched-x", "paused");
  const stale = interruptStale();
  check("a dead process's running and paused tasks are interrupted", stale.join() === "q-5,sched-x"
    && taskStatus()["q-5"]?.status === "interrupted" && taskStatus()["sched-x"]?.status === "interrupted", JSON.stringify(stale));
  check("nothing else is touched", taskStatus()["q-1"]?.status === "done");
  queueFile = JSON.stringify({ tasks: [{ id: "q-5", agent: "comms", task: "cut off by a restart", status: "queued" }] });
  await team.tickQueue();
  await settle();
  check("an interrupted queue row runs again", ran.map((t) => t.id).join() === "q-1,q-2,q-5", ran.map((t) => t.id).join());
  ran.length = 2;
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

  // ---- agent requests -------------------------------------------------------------
  const { readRequests } = await import("./state.ts");
  const rcards = new Map([
    ["intel", card("intel")],
    ["content", { ...card("content"), availableSkills: ["content-writer"] }],
    ["web", { ...card("web"), availableSkills: ["site-ops", "geo-audit"] }],
  ]);
  const rroster = {
    ...roster, enabled: ["intel", "content", "web"], approvers: ["U1"],
    schedule: [{ id: "radar-test", agent: "intel", when: "monthly 31 23:59", class: "B", skill: "content-radar", postTo: "intel", task: "radar" }],
    requests: { routes: ["intel->content:content-writer", "intel->web", "web->content"], maxHops: 2, routeDailyCap: 3 },
  };
  let trusted: string[] = [];
  const trust = {
    list: () => trusted,
    set: (c: { add?: string; remove?: string; clear?: boolean }) => {
      if (c.clear) trusted = [];
      if (c.remove) trusted = trusted.filter((r) => r !== c.remove);
      if (c.add && !trusted.includes(c.add)) trusted.push(c.add);
      return trusted;
    },
  };
  const logs: string[] = [];
  const cardsShown: { id: string; route: string }[] = [];
  let answer: "approve" | "trust" | "reject" = "approve";
  const rapprover = {
    ...approver,
    log: async (t: string) => { logs.push(t); },
    approveRequest: async (c: { id: string; route: string }) => { cardsShown.push(c); return { choice: answer, by: "U1" }; },
  };
  const rran: Task[] = [];
  let next: Outcome[] = [];
  const rrun = async (t: Task): Promise<Outcome> => { rran.push(t); return next.shift() ?? { status: "nothing-to-land" }; };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rteam = new Team(rroster as any, rcards as any, rapprover as any, { run: rrun as any, readQueue: async () => null, trust });
  const ask = (o: Record<string, string> = {}) => ({ to: "content", skill: "content-writer", class: "C", task: "Draft brief 1.", source: "research/content/2026-11-02/findings.md", ...o });

  // An untrusted route: a card, then the receiver runs with the chain on its task.
  next = [{ status: "landed", sha: "a", requests: [ask()] }];
  rteam.enqueue({ id: "radar-2026-11-02", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("an untrusted route raises a card", cardsShown.length === 1 && cardsShown[0].route === "intel->content:content-writer", JSON.stringify(cardsShown));
  const recv = rran.find((t) => t.agent === "content");
  check("approved: the receiver runs", !!recv && recv.id.startsWith("req-r-") && recv.class === "C" && recv.skill === "content-writer", JSON.stringify(rran));
  check("the receiver is told which file to read", !!recv && recv.task.includes("research/content/2026-11-02/findings.md"), recv?.task);
  check("the receiver carries the chain", recv?.chain?.id === "ch-radar-2026-11-02" && recv.chain.members.join() === "intel,content", JSON.stringify(recv?.chain));
  const ev = readRequests(0).map((r) => r.event);
  check("the log is in order", ev.join() === "raised,approved,finished", ev.join());
  check("#team-log has a line for each step", ["incoming_envelope", "approved by", "started", "finished"].every((k) => logs.some((l) => l.includes(k))), logs.join("\n"));

  // Approve and trust: the next request on the route needs no card.
  answer = "trust";
  cardsShown.length = 0;
  rran.length = 0;
  next = [{ status: "nothing-to-land", requests: [ask()] }];
  rteam.enqueue({ id: "radar-2026-11-03", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("the trust button trusts the route", trusted.includes("intel->content:content-writer"), JSON.stringify(trusted));
  next = [{ status: "nothing-to-land", requests: [ask()] }];
  rteam.enqueue({ id: "radar-2026-11-04", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("a trusted route starts without a card", cardsShown.length === 1 && rran.filter((t) => t.agent === "content").length === 2, `${cardsShown.length} ${rran.map((t) => t.id).join()}`);
  check("an auto-approval is logged as one", readRequests(0).some((r) => r.event === "auto-approved" && r.by === "trust"));

  // The daily cap: three raised on this route today, so the fourth is refused.
  next = [{ status: "nothing-to-land", requests: [ask()] }];
  rteam.enqueue({ id: "radar-2026-11-05", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("the fourth today is refused", readRequests(0).at(-1)?.event === "refused" && /daily cap/.test(readRequests(0).at(-1)?.detail ?? ""), JSON.stringify(readRequests(0).at(-1)));

  // Untrust: approvers only, and the next request on the route raises a card again.
  check("a non-approver cannot untrust", /Only the approvers/.test((await rteam.trustCommand("untrust intel->content:content-writer", "U2")) ?? ""));
  check("untrust removes it", /no longer trusted/.test((await rteam.trustCommand("untrust intel -> content:content-writer", "U1")) ?? "") && trusted.length === 0, JSON.stringify(trusted));
  check("trust needs a route that exists", /not a route/.test((await rteam.trustCommand("trust intel->comms", "U1")) ?? ""));
  await rteam.trustCommand("trust web->content", "U1");
  await rteam.trustCommand("untrust all", "U1");
  check("untrust all clears every route", trusted.length === 0);
  check("routes lists them", /intel->web/.test((await rteam.trustCommand("routes", "U2")) ?? ""));
  check("other text is not a command", (await rteam.trustCommand("trusting the process", "U1")) === null);
  check("a goal that starts with Trust is not a command", (await rteam.trustCommand("Trust signals on the site are weak, fix that", "U1")) === null);
  check("routes with more words is not a command", (await rteam.trustCommand("routes to market need a rethink", "U1")) === null);

  // A rejected run's requests are dropped; a rejected card starts nothing.
  rran.length = 0;
  cardsShown.length = 0;
  next = [{ status: "rejected" }];
  rteam.enqueue({ id: "w-1", agent: "web", class: "C", task: "site change" });
  await settle();
  check("a rejected run raises nothing", cardsShown.length === 0);
  answer = "reject";
  next = [{ status: "nothing-to-land", requests: [{ to: "content", class: "C", task: "Write a page for the gap.", source: "research/acme/geo-audit/citation-report.json" }] }];
  rteam.enqueue({ id: "w-2", agent: "web", class: "B", task: "geo summary" });
  await settle();
  check("a rejected card starts nothing", cardsShown.length === 1 && !rran.some((t) => t.agent === "content"), rran.map((t) => t.id).join());
  check("the rejection is logged", readRequests(0).at(-1)?.event === "rejected");
  // run <id>: a schedule entry fires now, with its skill and post_to; anything else is not a command.
  rran.length = 0;
  check("run names an unknown entry", /No schedule entry/.test((await rteam.runCommand("run nope", "U1")) ?? ""));
  check("run needs an approver", /Only the approvers/.test((await rteam.runCommand("run radar-test", "U2")) ?? ""));
  check("run is not a sentence", (await rteam.runCommand("run the numbers on pricing for me", "U1")) === null);
  const firedMsg = await rteam.runCommand("run radar-test", "U1", { channel: "hq", thread: "123.456" });
  await settle();
  const fired = rran.find((t) => t.id.startsWith("radar-test-now-"));
  check("run fires the entry now", !!fired && fired.skill === "content-radar" && fired.postTo === "intel" && fired.class === "B", JSON.stringify(rran));
  check("run answers in the thread it was fired from", fired?.replyTo?.thread === "123.456" && /in this thread/.test(firedMsg ?? ""), JSON.stringify(fired?.replyTo));
  check("the week's stats count requests", /intel->content:content-writer/.test(weekStats()), weekStats());
  rteam.stop();

  // ---- every way a run starts is answered where the user reads ------------------------
  // The stand-in runner speaks through a real Conversation, as runTask does, so
  // this checks the destination each path gets, end to end through the dispatcher.
  const { Conversation, destinationFor, threadOwner } = await import("./delivery.ts");
  const said: { where: string; text: string }[] = [];
  let posts = 0;
  const dapprover = {
    ...rapprover,
    reply: async (to: { channel: string; thread: string }, text: string) => { said.push({ where: `${to.channel}:${to.thread}`, text }); },
    post: async (channel: string, text: string) => {
      const to = { channel, thread: `p.${++posts}` };
      said.push({ where: `${channel}:${to.thread} (new post)`, text });
      return to;
    },
    approveRequest: async (c: { thread?: { thread: string } }) => { said.push({ where: `card for ${c.thread?.thread ?? "nowhere"}`, text: "" }); return { choice: "approve" as const, by: "U1" }; },
  };
  let dnext: Outcome[] = [];
  const drun = async (t: Task): Promise<Outcome> => {
    const conv = new Conversation(dapprover as never, destinationFor(t), { agent: t.agent, task: t.task });
    await conv.say(`result of ${t.id}`);
    return { ...(dnext.shift() ?? { status: "nothing-to-land" }), thread: conv.thread };
  };
  const droster = {
    ...rroster,
    schedule: [{ id: "radar-d", agent: "intel", when: "daily 00:00", class: "B" as const, task: "radar" }],
  };
  let dqueue: string | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dteam = new Team(droster as any, rcards as any, dapprover as any, { run: drun as any, readQueue: async () => dqueue, trust });
  const where = (id: string) => said.find((s) => s.text.includes(`result of ${id}`));

  dteam.enqueue({ id: "adhoc-1", agent: "intel", class: "C", task: "a question", replyTo: { channel: "hq", thread: "m.1" } });
  await settle();
  check("a message is answered in its thread", where("adhoc-1")?.where === "hq:m.1", JSON.stringify(said));

  await dteam.runCommand("run radar-d", "U1", { channel: "hq", thread: "c.1" });
  await settle();
  check("run is answered in its thread", said.some((s) => s.where === "hq:c.1" && s.text.includes("result of radar-d-now-")), JSON.stringify(said));
  check("a reply in the run thread goes to the agent that ran", threadOwner({ channel: "hq", thread: "c.1" })?.agent === "intel");

  dteam.tickSchedule(new Date());
  await settle();
  const sched = said.find((s) => /result of radar-d-\d{4}/.test(s.text));
  check("a schedule opens a post in #hq headed by agent and job", !!sched && /\(new post\)/.test(sched.where) && sched.where.startsWith("hq:") && sched.text.startsWith("*intel* · radar-d"), JSON.stringify(sched));
  check("the thread keeps what the run said, for a follow-up", /result of radar-d-\d{4}/.test(threadOwner({ channel: "hq", thread: sched?.where.split(":")[1].split(" ")[0] ?? "" })?.said ?? ""));
  check("a reply under that post goes to its agent", threadOwner({ channel: "hq", thread: sched?.where.split(":")[1].split(" ")[0] ?? "" })?.agent === "intel");

  dqueue = JSON.stringify([{ id: "q-9", agent: "content", task: "a row", status: "queued" }]);
  await dteam.tickQueue();
  await settle();
  const qrow = where("q-9");
  check("a queue row opens a post in #hq", !!qrow && /\(new post\)/.test(qrow.where) && qrow.text.includes("queue row q-9"), JSON.stringify(qrow));

  // A scheduled run's request: the card points from the run's post, and the
  // receiver answers in that same thread, labelled as the requester's.
  said.length = 0;
  trusted = [];
  dnext = [{ status: "nothing-to-land", requests: [{ to: "web", class: "B", task: "Check the gap.", source: "research/content/2026-11-02/findings.md" }, { to: "comms", class: "B", task: "Pitch it.", source: "x.md" }] }];
  dteam.enqueue({ id: "radar-x", agent: "intel", class: "B", label: "radar-x", task: "radar" });
  await settle();
  const post = said.find((s) => s.text.includes("result of radar-x"));
  const thread = post?.where.split(":")[1].split(" ")[0];
  check("the request's card is pointed to from the run's post", said.some((s) => s.where === `card for ${thread}`), JSON.stringify(said));
  const recvd = said.find((s) => s.text.includes("result of req-r-"));
  check("the receiver answers in the requester's thread, labelled", recvd?.where === `hq:${thread}` && recvd.text.startsWith("*web*, on *intel*'s request"), JSON.stringify(recvd));
  check("a refused request is said in the thread too", said.some((s) => s.where === `hq:${thread}` && /refused/.test(s.text) && s.text.includes("comms")), JSON.stringify(said));
  dteam.stop();

  const { splitReview, slackText, clip, emoji } = await import("./slack.ts");
  const c = clip("Weigh the survey figure (46% of enterprise engineering orgs place accountability for failures", 80);
  check("a clipped line ends on a word", c.endsWith("…") && !/accountabil…/.test(c) && c.length <= 81, c);
  check("a short line is not clipped", clip("short", 80) === "short");
  check("shortcodes become characters", emoji(":raised_hand: wait :x: no :nope:") === "✋ wait ❌ no :nope:");
  check("Slack's escaped arrow is read as a route", slackText("untrust intel-&gt;strategist") === "untrust intel->strategist");
  check("an escaped ampersand is read back", slackText("Q&amp;A &lt;draft&gt;") === "Q&A <draft>");
  const sr = splitReview("**Verdict: a new unpublished draft, land it.**\nDeciding: whether this spine is good enough for the interview.\n\n- detail one");
  check("the review's verdict and decision are split out", sr.verdict === "a new unpublished draft, land it." && sr.deciding.startsWith("whether") && sr.rest === "- detail one", JSON.stringify(sr));
  check("a review without them keeps its text", splitReview("just text").rest === "just text" && splitReview("just text").verdict === "");

  console.log(failed ? `dispatch: ${failed} failed` : "dispatch: all pass");
  process.exit(failed ? 1 : 0);
}

void main();
