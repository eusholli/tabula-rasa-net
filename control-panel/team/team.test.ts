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
  const { copy } = await import("./copy.ts");
  const { turnShare } = await import("./runner.ts");
  const { interruptStale, setTaskStatus, taskStatus } = await import("./state.ts");
  const { activeAgent } = await import("./roster.ts");
  const { agentIdFor } = await import("./reader-context.ts");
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
  const card = (name: string) => ({ name, description: "", skills: [], availableSkills: [], owns: [], channel: name, parked: false, body: "" });
  const cards = new Map([["intel", card("intel")], ["comms", card("comms")], ["social", card("social")]]);
  const roster = {
    approvedBranch: "team-approved-test", baseBranch: "main", channels: {}, approvers: [], cardExpiryHours: 72,
    enabled: ["intel", "comms"], caps: { apiPerRunUsd: 2, maxTurns: 80 }, concurrency: 2,
    schedule: [{ id: "radar", agent: "intel", when: "weekdays 07:00", class: "B" as const, task: "radar {week_stats}" }],
  };
  let fallback: "wait" | "api" | "cancel" = "api";
  const fallbacks: unknown[] = [];
  const approver = {
    reply: async () => {}, shareFile: async () => {}, offerDocument: async () => {}, log: async () => {}, announce: async () => {},
    approveAction: async () => "reject" as const, approveDiff: async () => ({ verdict: "reject" as const, by: "U1" }),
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
  const req = fallbacks[0] as { perRunCapUsd: number };
  check("the card states the per-task cap", req.perRunCapUsd === 2, JSON.stringify(req));

  ran.length = 0;
  outcomes = [{ status: "usage-limit" }];
  fallback = "cancel";
  team.enqueue({ id: "u-2", agent: "intel", class: "B", task: "t" });
  await settle();
  check("on cancel the run is dropped", ran.length === 1 && taskStatus()["u-2"]?.status === "cancelled", JSON.stringify(taskStatus()["u-2"]));
  team.enqueue({ id: "u-3", agent: "intel", class: "B", task: "t" });
  await settle();
  check("after cancel the queue runs again", ran.length === 2);

  // One Approve on the usage-limit card covers the rest of that conversation; another thread asks again.
  const D = await import("./delivery.ts");
  const registerThread = D.registerThread;
  const ownerOf = D.threadOwner;
  const th = { channel: "hq", thread: "1700000000.000100" };
  const other = { channel: "hq", thread: "1700000000.000200" };
  registerThread(th, { agent: "intel", task: "t" });
  registerThread(other, { agent: "intel", task: "t" });
  ran.length = 0;
  fallbacks.length = 0;
  const soon = Math.floor(Date.now() / 1000) + 3600;
  outcomes = [{ status: "usage-limit", resetsAt: soon, thread: th }];
  fallback = "api";
  team.enqueue({ id: "s-1", agent: "intel", class: "B", task: "t", replyTo: th });
  await settle();
  check("the first limit in a thread asks", fallbacks.length === 1 && !!ownerOf(th)?.extraSpend, JSON.stringify(ownerOf(th)));
  team.enqueue({ id: "s-2", agent: "intel", class: "B", task: "t", replyTo: th });
  await settle();
  check("a later turn in that thread runs on the API with no card", fallbacks.length === 1 && ran.at(-1)?.id === "s-2" && ran.at(-1)?.credential === "api", JSON.stringify(ran.at(-1)));
  outcomes = [{ status: "usage-limit", resetsAt: soon, thread: th }];
  team.enqueue({ id: "s-3", agent: "intel", class: "B", task: "t", replyTo: th, credential: "subscription" });
  await settle();
  check("a limit hit again in an approved thread goes on without a card", fallbacks.length === 1 && ran.at(-1)?.id === "s-3" && ran.at(-1)?.credential === "api", JSON.stringify(ran.slice(-2)));
  outcomes = [{ status: "usage-limit", resetsAt: soon, thread: other }];
  fallback = "cancel";
  team.enqueue({ id: "s-4", agent: "intel", class: "B", task: "t", replyTo: other });
  await settle();
  check("another thread gets its own card", fallbacks.length === 2 && !ownerOf(other)?.extraSpend);
  registerThread(th, { agent: "comms", task: "t" });
  check("handing the thread over drops the approval", !ownerOf(th)?.extraSpend);
  ran.length = 2;

  // A run that hands its request on: the dispatcher calls the hand-over and says so in the thread.
  const replies: string[] = [];
  const realReply = approver.reply;
  approver.reply = (async (_to: unknown, text: string) => { replies.push(text); }) as typeof approver.reply;
  const handOvers: string[] = [];
  team.handOver = async (from, to, why) => { handOvers.push(`${from.agent}->${to}:${why}`); return to === "comms" ? null : "not enabled"; };
  outcomes = [{ status: "nothing-to-land", handoff: { to: "comms", why: "it owns the press list" }, thread: th }];
  team.enqueue({ id: "h-1", agent: "intel", class: "C", task: "t", replyTo: th });
  await settle();
  check("a hand-off outcome hands the thread over", handOvers.join() === "intel->comms:it owns the press list" && replies.some((r) => r.includes("handed this thread to")), JSON.stringify({ handOvers, replies }));
  outcomes = [{ status: "nothing-to-land", handoff: { to: "social", why: "x" }, thread: th }];
  team.enqueue({ id: "h-2", agent: "intel", class: "C", task: "t", replyTo: th });
  await settle();
  check("a hand-off that cannot start is said", replies.at(-1) === copy.handoffCouldNotStart("intel", "social"), String(replies.at(-1)));
  approver.reply = realReply;
  team.handOver = undefined;
  ran.length = 2;

  ran.length = 0;
  outcomes = [{ status: "usage-limit" }];
  fallback = "wait";
  team.enqueue({ id: "u-4", agent: "intel", class: "B", task: "t" });
  await settle();
  team.enqueue({ id: "u-5", agent: "comms", class: "B", task: "t" });
  await settle();
  check("on wait the queue holds", ran.length === 1 && /paused/.test(team.status()), `${ran.length} ${team.status()}`);
  check("the waiting run keeps its place", /Next up\*\n• \*Market Intel\*/.test(team.status()), team.status());

  // ---- a turn's own cost --------------------------------------------------------------
  // A resumed session reports its whole total; a turn logs only what it added (2026-11-10: a thread's
  // replies each logged the running total, and the day's sum reached $100 against $30 billed).
  const tok = (input: number, cacheRead: number) => ({ input, output: input, cacheRead, cacheWrite: 0 });
  const own = turnShare({ costUsd: 5.4, tokens: tok(1010, 9000) }, { costUsd: 5, tokens: tok(1000, 8000) });
  check("resumed turn: only its own cost", Math.abs(own.costUsd - 0.4) < 1e-9 && own.tokens?.input === 10 && own.tokens.cacheRead === 1000, JSON.stringify(own));
  check("new session: the total is the turn's", turnShare({ costUsd: 0.3, tokens: tok(5, 5) }, undefined).costUsd === 0.3);
  check("a total below the prior is the turn's own", turnShare({ costUsd: 0.2, tokens: tok(5, 5) }, { costUsd: 5, tokens: tok(1000, 8000) }).costUsd === 0.2);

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
  const logs: string[] = [];
  const rapprover = {
    ...approver,
    log: async (t: string) => { logs.push(t); },
  };
  const rran: Task[] = [];
  let next: Outcome[] = [];
  const rrun = async (t: Task): Promise<Outcome> => { rran.push(t); return next.shift() ?? { status: "nothing-to-land" }; };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rteam = new Team(rroster as any, rcards as any, rapprover as any, { run: rrun as any, readQueue: async () => null });
  const ask = (o: Record<string, string> = {}) => ({ to: "content", skill: "content-writer", class: "C", task: "Draft brief 1.", why: "The brief is ready.", source: "research/content/2026-11-02/findings.md", ...o });
  const { openSuggestions, logRequest } = await import("./state.ts");
  const { STATUS_DIR } = await import("./status.ts");
  type InboxFile = { agents: Record<string, { id: string; count: number; why?: string }[]> };
  const readInbox = (): InboxFile | null => {
    try {
      return JSON.parse(fs.readFileSync(path.join(STATUS_DIR, "suggestions.json"), "utf8")) as InboxFile;
    } catch {
      return null;
    }
  };
  // The write goes through the reader gate, so it lands a little after the run settles.
  const inboxWhen = async (ok: (f: InboxFile) => boolean): Promise<InboxFile | null> => {
    for (let i = 0; i < 200; i++) {
      const f = readInbox();
      if (f && ok(f)) return f;
      await new Promise((r) => setTimeout(r, 25));
    }
    return readInbox();
  };

  // A suggestion waits in the receiver's inbox: no card, nothing runs.
  next = [{ status: "landed", sha: "a", requests: [ask()] }];
  rteam.enqueue({ id: "radar-2026-11-02", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("a suggestion starts nothing", !rran.some((t) => t.agent === "content"), rran.map((t) => t.id).join());
  const first = openSuggestions();
  check("a suggestion waits in the receiver's inbox", first.length === 1 && first[0].to === "content" && first[0].why === "The brief is ready.", JSON.stringify(first));
  const shown = await inboxWhen((f) => !!f.agents.content?.length);
  check("the panel's inbox file lists it", shown?.agents.content?.[0]?.id === first[0].id, JSON.stringify(shown));
  check("#team-log has the line", logs.some((l) => l.includes("inbox_tray")), logs.join("\n"));

  // The same suggestion again counts against the open one.
  next = [{ status: "nothing-to-land", requests: [ask({ task: "Draft brief one, please.", why: "Still ready." })] }];
  rteam.enqueue({ id: "radar-2026-11-03", agent: "intel", class: "B", task: "radar" });
  await settle();
  const merged = openSuggestions();
  check("a repeat merges into the open one", merged.length === 1 && merged[0].count === 2 && merged[0].why === "Still ready.", JSON.stringify(merged));
  check("the inbox file shows the count", (await inboxWhen((f) => f.agents.content?.[0]?.count === 2))?.agents.content?.[0]?.count === 2);

  // One per run: the second suggestion a run makes is dropped.
  next = [{ status: "nothing-to-land", requests: [ask({ source: "b.md", task: "Draft brief 2." }), ask({ source: "c.md", task: "Draft brief 3." })] }];
  rteam.enqueue({ id: "radar-2026-11-04", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("one suggestion per run", openSuggestions().length === 2 && readRequests(0).at(-1)?.detail === "one suggestion per run", JSON.stringify(readRequests(0).at(-1)));

  // The daily cap: three raised on this route today, so the fourth is refused.
  next = [{ status: "nothing-to-land", requests: [ask({ source: "d.md", task: "Draft brief 4." })] }];
  rteam.enqueue({ id: "radar-2026-11-05", agent: "intel", class: "B", task: "radar" });
  await settle();
  next = [{ status: "nothing-to-land", requests: [ask({ source: "e.md", task: "Draft brief 5." })] }];
  rteam.enqueue({ id: "radar-2026-11-06", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("the fourth today is refused", readRequests(0).at(-1)?.event === "refused" && /daily cap/.test(readRequests(0).at(-1)?.detail ?? ""), JSON.stringify(readRequests(0).at(-1)));

  // Delete: approvers only, then it is gone and says so if pressed again.
  const del = openSuggestions().find((o) => o.source === "b.md")!;
  check("a non-approver cannot delete", /Only the people allowed/.test(await rteam.actOnSuggestion(del.id, "delete", "nobody@example.com")));
  // An approver on the panel is matched by email; with no Slack directory here, an empty approvers list lets anyone.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oteam = new Team({ ...rroster, approvers: [] } as any, rcards as any, rapprover as any, { run: rrun as any, readQueue: async () => null });
  check("delete removes it", (await oteam.actOnSuggestion(del.id, "delete", "approver@example.com")) === "" && !openSuggestions().some((o) => o.id === del.id));
  check("a deleted suggestion is gone", /no longer waiting/.test(await oteam.actOnSuggestion(del.id, "delete", "approver@example.com")));

  // Start: the receiver runs once, in the conversation the panel opened, and raises nothing more.
  const go = openSuggestions().find((o) => o.count === 2)!;
  rran.length = 0;
  next = [{ status: "nothing-to-land", requests: [{ to: "web", class: "C", task: "Fix the page.", source: "x.md" }] }];
  const started = await oteam.actOnSuggestion(go.id, "start", "approver@example.com", { channel: "web", thread: "wabcdef12" });
  await settle();
  const recv = rran.find((t) => t.agent === "content");
  check("Start says it started", /is starting work/.test(started), started);
  check("Start runs the receiver", !!recv && recv.id === `req-${go.id}` && recv.class === "C" && recv.skill === "content-writer", JSON.stringify(rran));
  check("the receiver is told which file to read", !!recv && recv.task.includes("research/content/2026-11-02/findings.md"), recv?.task);
  check("the receiver answers in the panel conversation", recv?.replyTo?.thread === "wabcdef12");
  check("the receiver works for the person who pressed Start", recv?.requester?.surface === "web" && (recv.requester as { email: string }).email === "approver@example.com");
  check("a suggestion-started run suggests nothing more", !openSuggestions().some((o) => o.to === "web"), JSON.stringify(openSuggestions()));
  check("a second Start is refused", /no longer waiting/.test(await oteam.actOnSuggestion(go.id, "start", "approver@example.com", { channel: "web", thread: "wabcdef13" })));
  check("started then finished, in the log", ["started", "finished"].every((e) => readRequests(0).some((r) => r.id === go.id && r.event === e)));
  oteam.stop();

  // A step on no route stays text in the report and reaches no inbox.
  const before = openSuggestions().length;
  next = [{ status: "nothing-to-land", requests: [{ to: "intel", class: "C", task: "Check what buyers say about the gap.", source: "" }] }];
  rteam.enqueue({ id: "w-3", agent: "web", class: "B", task: "geo summary" });
  await settle();
  check("an off-route step queues nothing", openSuggestions().length === before && !rran.some((t) => t.agent === "intel" && t.id.startsWith("req-")));

  // A rejected run's suggestions are dropped.
  next = [{ status: "rejected", requests: [ask({ source: "f.md", task: "Draft brief 6." })] } as Outcome];
  rteam.enqueue({ id: "w-1", agent: "intel", class: "C", task: "site change" });
  await settle();
  check("a rejected run suggests nothing", openSuggestions().length === before);

  // The cap and the age-out, on a log built by hand.
  const fake = (id: string, at: string, to = "web") => ({ event: "raised" as const, id, chain: "ch-x", hop: 1, from: "intel", to, task: `task ${id}`, at });
  const now = Date.parse("2026-11-20T12:00:00Z");
  const aged = openSuggestions(now, [fake("r-old", "2026-11-05T11:00:00Z"), fake("r-new", "2026-11-19T12:00:00Z")]);
  check("a suggestion older than 14 days ages out", aged.map((o) => o.id).join() === "r-new", JSON.stringify(aged));
  const legacy = openSuggestions(now, [fake("r-def", "2026-11-18T12:00:00Z"), { ...fake("r-def", "2026-11-18T13:00:00Z"), event: "deferred" as const }]);
  check("a step put off with the old Not now is still waiting", legacy.length === 1);
  const old = openSuggestions(now, [fake("r-ok", "2026-11-18T12:00:00Z"), { ...fake("r-ok", "2026-11-18T13:00:00Z"), event: "approved" as const }]);
  check("an old approval closes it", old.length === 0);
  for (let i = 0; i < 10; i++) logRequest({ event: "raised", id: `r-cap${i}`, chain: "ch-cap", hop: 1, from: "web", to: "content", task: `Capped task ${i}.`, source: `cap${i}.md` });
  next = [{ status: "nothing-to-land", requests: [{ to: "content", class: "C", task: "One past the cap.", source: "cap-new.md" }] }];
  rteam.enqueue({ id: "w-cap", agent: "web", class: "B", task: "geo summary" });
  await settle();
  const capped = openSuggestions().filter((o) => o.to === "content");
  check("an inbox holds ten at most", capped.length === 10 && capped.some((o) => o.task === "One past the cap."), `${capped.length}`);
  check("past the cap, the oldest goes", readRequests(0).some((r) => r.event === "expired" && r.detail?.includes("cap")));

  // A parked agent's work goes to its successor: queue rows and suggestions.
  rran.length = 0;
  const pcards = new Map<string, unknown>([...rcards, ["comms", { ...card("comms"), parked: true, successor: "web" }]]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pteam = new Team({ ...rroster, requests: { ...rroster.requests, routes: [...rroster.requests.routes, "intel->comms"] } } as any, pcards as any, rapprover as any, { run: rrun as any, readQueue: async () => null });
  check("a parked agent resolves to its successor", pteam.resolve("comms") === "web" && pteam.resolve("intel") === "intel");
  check("a queue row for a parked agent runs as its successor", pteam.enqueue({ id: "q-p", agent: "comms", class: "C", task: "pitch" }) === null);
  await settle();
  check("the successor ran it", rran.some((t) => t.id === "q-p" && t.agent === "web"), JSON.stringify(rran.map((t) => [t.id, t.agent])));
  next = [{ status: "nothing-to-land", requests: [{ to: "comms", class: "C", task: "Pitch the finding.", source: "a.md" }] }];
  pteam.enqueue({ id: "radar-p", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("a suggestion for a parked agent waits in its successor's inbox", openSuggestions().some((o) => o.to === "web" && o.task === "Pitch the finding."), JSON.stringify(openSuggestions().map((o) => o.to)));
  // A report's next steps are reader text, so a run may name the receiver as the user sees it.
  check("display names resolve to agent ids", ["Market Intel", "Head of Marketing", "Strategy", "Website", "the Head of Marketing", "intel", "@search"].map(agentIdFor).join() === "intel,head-of-marketing,strategist,web,head-of-marketing,intel,search");
  next = [{ status: "nothing-to-land", requests: [{ to: "Website", class: "C", task: "Fix the page.", source: "dn.md" }] }];
  pteam.enqueue({ id: "radar-dn", agent: "intel", class: "B", task: "radar" });
  await settle();
  check("a step addressed to a display name reaches that agent's inbox", openSuggestions().some((o) => o.to === "web" && o.source === "dn.md"), JSON.stringify(openSuggestions().map((o) => o.to)));
  // A parked card left in `enabled` by an older roster still hands its work on.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  check("a parked card left enabled resolves to its successor", activeAgent("comms", pcards as any, ["comms", "web"]) === "web");
  pteam.stop();
  // run <id>: a schedule entry fires now, with its skill and post_to; anything else is not a command.
  rran.length = 0;
  check("run names an unknown entry", /no regular job/.test((await rteam.runCommand("run no-such-job", "U1")) ?? ""));
  check("run needs an approver", /Only the people allowed/.test((await rteam.runCommand("run radar-test", "U2")) ?? ""));
  check("run is not a sentence", (await rteam.runCommand("run the numbers on pricing for me", "U1")) === null);
  const firedMsg = await rteam.runCommand("run radar-test", "U1", { channel: "hq", thread: "123.456" });
  await settle();
  const fired = rran.find((t) => t.id.startsWith("radar-test-now-"));
  check("run fires the entry now", !!fired && fired.skill === "content-radar" && fired.postTo === "intel" && fired.class === "B", JSON.stringify(rran));
  check("run answers in the thread it was fired from", fired?.replyTo?.thread === "123.456" && /in this thread/.test(firedMsg ?? ""), JSON.stringify(fired?.replyTo));
  check("the week's stats count suggestions", /intel->content:content-writer/.test(weekStats()) && /started/.test(weekStats()), weekStats());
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
  const dteam = new Team(droster as any, rcards as any, dapprover as any, { run: drun as any, readQueue: async () => dqueue });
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
  check("a schedule opens a post in #hq headed by agent and job", !!sched && /\(new post\)/.test(sched.where) && sched.where.startsWith("hq:") && sched.text.startsWith("*Market Intel* · Radar d"), JSON.stringify(sched));
  check("the thread keeps what the run said, for a follow-up", /result of radar-d-\d{4}/.test(threadOwner({ channel: "hq", thread: sched?.where.split(":")[1].split(" ")[0] ?? "" })?.said ?? ""));
  check("a reply under that post goes to its agent", threadOwner({ channel: "hq", thread: sched?.where.split(":")[1].split(" ")[0] ?? "" })?.agent === "intel");

  dqueue = JSON.stringify([{ id: "q-9", agent: "content", task: "a row", status: "queued" }]);
  await dteam.tickQueue();
  await settle();
  const qrow = where("q-9");
  check("a queue row opens a post in #hq", !!qrow && /\(new post\)/.test(qrow.where) && qrow.text.includes("from this week's plan"), JSON.stringify(qrow));

  // A scheduled run's suggestion says nothing in its post: it waits in the inbox.
  said.length = 0;
  dnext = [{ status: "nothing-to-land", requests: [{ to: "web", class: "B", task: "Check the gap.", source: "research/content/2026-11-02/findings-x.md" }] }];
  dteam.enqueue({ id: "radar-x", agent: "intel", class: "B", label: "radar-x", task: "radar" });
  await settle();
  check("a suggestion posts nothing in the thread", said.every((s) => s.text.includes("result of radar-x")), JSON.stringify(said));
  dteam.stop();

  const { splitReview, slackText, clip, emoji } = await import("./slack.ts");
  const c = clip("Weigh the survey figure (46% of enterprise engineering orgs place accountability for failures", 80);
  check("a clipped line ends on a word", c.endsWith("…") && !/accountabil…/.test(c) && c.length <= 81, c);
  check("a short line is not clipped", clip("short", 80) === "short");
  check("shortcodes become characters", emoji(":raised_hand: wait :x: no :nope:") === "✋ wait ❌ no :nope:");
  check("Slack's escaped arrow is read as a route", slackText("routes intel-&gt;strategist") === "routes intel->strategist");
  check("an escaped ampersand is read back", slackText("Q&amp;A &lt;draft&gt;") === "Q&A <draft>");
  const sr = splitReview("**Verdict: a new unpublished draft, land it.**\nDeciding: whether this spine is good enough for the interview.\n\n- detail one");
  check("the review's verdict and decision are split out", sr.verdict === "a new unpublished draft, land it." && sr.deciding.startsWith("whether") && sr.rest === "- detail one", JSON.stringify(sr));
  check("a review without them keeps its text", splitReview("just text").rest === "just text" && splitReview("just text").verdict === "");

  console.log(failed ? `dispatch: ${failed} failed` : "dispatch: all pass");
  process.exit(failed ? 1 : 0);
}

void main();
