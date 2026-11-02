import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Approver, ReplyTarget } from "./approver.ts";
import { DATA_DIR, QUEUE_PATH, REPO_ROOT } from "./config.ts";
import { registerThread } from "./delivery.ts";
import * as G from "./git.ts";
import {
  checkRequest,
  nextChain,
  normaliseRoute,
  receiverChain,
  receiverTask,
  tag,
  validRoute,
  type AgentRequest,
  type RawRequest,
} from "./requests.ts";
import type { AgentCard, Roster, RunClass, ScheduleEntry } from "./roster.ts";
import { runTask, type Outcome, type Task } from "./runner.ts";
import { apiSpendToday, loadTrusted, logRequest, readRequests, readRuns, routeRaisedToday, setTaskStatus, setTrusted, taskStatus } from "./state.ts";

/** The trusted-route record. control-panel/data/team/trusted-routes.json in production; an in-memory list in the tests. */
export interface TrustStore {
  list(): string[];
  set(change: { add?: string; remove?: string; clear?: boolean }): string[];
}

/**
 * The dispatcher: one queue of tasks, a concurrency limit from the roster, and
 * three sources that feed it.
 *
 *   the schedule in roster.yaml          (when a time comes round)
 *   cmo/queue.json on the approved branch (rows whose dependencies are done)
 *   Slack messages in #hq and agent channels
 *   requests one agent's finished run raises for another (requests.ts)
 *
 * A usage-limit result pauses the whole queue, because every other run would
 * hit the same limit, and asks the user what to do.
 */

export class Team {
  private queue: Task[] = [];
  private running = new Set<string>();
  /** Runs waiting on a person. They keep their locks but not a slot. */
  private parked = new Set<string>();
  private paused = false;
  private timer: NodeJS.Timeout | null = null;

  private run: typeof runTask;
  private readQueue: () => Promise<string | null>;
  private trust: TrustStore;

  constructor(
    private roster: Roster,
    private cards: Map<string, AgentCard>,
    private approver: Approver,
    /** Stand-ins for the tests: the runner, and the queue file on the approved branch. */
    deps: { run?: typeof runTask; readQueue?: () => Promise<string | null>; trust?: TrustStore } = {},
  ) {
    this.run = deps.run ?? runTask;
    this.trust = deps.trust ?? { list: () => loadTrusted(), set: (c) => setTrusted(c) };
    this.readQueue = deps.readQueue ?? (() => G.showFile(REPO_ROOT, this.roster.approvedBranch, QUEUE_PATH));
  }

  enabled(agent: string): boolean {
    return this.roster.enabled.includes(agent) && this.cards.has(agent);
  }

  enqueue(t: Task): string | null {
    if (!this.enabled(t.agent)) return `${t.agent} is not enabled in roster.yaml.`;
    if (this.queue.some((q) => q.id === t.id) || this.running.has(t.id)) return null;
    this.queue.push(t);
    queueMicrotask(() => this.pump());
    return null;
  }

  status(): string {
    const lines = [
      this.paused ? "Queue *paused* (usage limit)." : "Queue running.",
      `Running: ${[...this.running].filter((id) => !this.parked.has(id)).join(", ") || "none"}`,
      `Waiting on you: ${[...this.parked].join(", ") || "none"}`,
      `Waiting: ${this.queue.map((t) => `${t.agent}:${t.id}`).join(", ") || "none"}`,
      `API spend today: $${apiSpendToday().toFixed(2)} of $${this.roster.caps.apiDailyUsd}`,
    ];
    return lines.join("\n");
  }

  private pump(): void {
    if (this.paused) return;
    while (this.running.size - this.parked.size < this.roster.concurrency && this.queue.length > 0) {
      const t = this.queue.shift()!;
      this.running.add(t.id);
      void this.execute(t);
    }
  }

  private async execute(t: Task): Promise<void> {
    setTaskStatus(t.id, "running");
    if (t.request) await this.approver.log(`:arrow_forward: ${tag(t.request)} *${t.agent}* started.`);
    const out = await this.run(t, {
      roster: this.roster,
      cards: this.cards,
      approver: this.approver,
      parked: (waiting) => {
        if (waiting) this.parked.add(t.id);
        else this.parked.delete(t.id);
        this.pump();
      },
    });
    this.running.delete(t.id);
    this.parked.delete(t.id);

    switch (out.status) {
      case "busy":
        // Another run holds one of this agent's paths. Try again in a minute.
        setTaskStatus(t.id, "queued");
        setTimeout(() => this.enqueue(t), 60_000);
        break;
      case "usage-limit": {
        this.paused = true;
        setTaskStatus(t.id, "paused");
        const left = Math.max(0, this.roster.caps.apiDailyUsd - apiSpendToday());
        const choice = await this.approver.chooseFallback({
          runId: t.id,
          agent: t.agent,
          task: t.task,
          resetsAt: out.resetsAt,
          perRunCapUsd: Math.min(this.roster.caps.apiPerRunUsd, left),
          dailyLeftUsd: left,
          thread: out.thread,
        });
        if (choice === "api") {
          this.paused = false;
          this.queue.unshift({ ...t, credential: "api" });
        } else if (choice === "wait") {
          const ms = out.resetsAt ? Math.max(60_000, out.resetsAt * 1000 - Date.now() + 60_000) : 60 * 60_000;
          this.queue.unshift(t);
          setTimeout(() => {
            this.paused = false;
            this.pump();
          }, ms);
          const until = `:hourglass: Queue paused until ${new Date(Date.now() + ms).toLocaleString()}.`;
          await this.approver.log(until);
          await this.say(out.thread, `${until} This run starts again then.`);
        } else {
          this.paused = false;
          setTaskStatus(t.id, "cancelled");
          await this.say(out.thread, "Cancelled at the usage limit. Nothing landed.");
        }
        break;
      }
      case "landed":
      case "nothing-to-land":
        setTaskStatus(t.id, "done");
        break;
      default:
        setTaskStatus(t.id, out.status);
    }
    if (t.request && out.status !== "busy" && out.status !== "usage-limit") await this.requestFinished(t.request, out);
    if ((out.status === "landed" || out.status === "nothing-to-land") && out.requests?.length) await this.submitRequests(t, out.requests, out.thread ?? t.replyTo);
    this.pump();
  }

  // ---- agent requests ------------------------------------------------------------

  private async requestFinished(req: AgentRequest, out: Outcome): Promise<void> {
    const cost = typeof out.costUsd === "number" ? ` ($${out.costUsd.toFixed(2)})` : "";
    const detail = out.status === "stopped" ? out.reason : out.status === "conflict" ? out.detail : undefined;
    logRequest({ event: "finished", id: req.id, chain: req.chain.id, hop: req.chain.hop, from: req.from, to: req.to, route: req.route, detail: `${out.status}${cost}${detail ? `: ${detail.slice(0, 300)}` : ""}` });
    await this.approver.log(`:checkered_flag: ${tag(req)} *${req.to}* finished: ${out.status}${cost}.`);
  }

  /**
   * Requests a finished run raised. Each passes the guards or is refused, then
   * starts at once on a trusted route or waits on a card. Every step is one line
   * in requests.jsonl and one in #team-log, in that order.
   */
  async submitRequests(from: Task, raws: RawRequest[], thread?: ReplyTarget): Promise<void> {
    const chain = nextChain(from.agent, from.id, from.chain);
    for (const raw of raws) {
      const id = `r-${randomUUID().slice(0, 8)}`;
      const base = { id, chain: chain.id, hop: chain.hop, from: from.agent, to: raw.to, skill: raw.skill, task: raw.task.slice(0, 500), source: raw.source };
      const res = checkRequest(from.agent, raw, chain, {
        settings: this.roster.requests,
        enabled: (a) => this.enabled(a),
        skillsOf: (a) => this.cards.get(a)?.availableSkills ?? [],
        raisedToday: routeRaisedToday,
      });
      if (!res.ok) {
        logRequest({ ...base, event: "refused", route: res.route, class: raw.class, detail: res.reason });
        await this.approver.log(`:no_entry: [${chain.id} · ${id}] *${from.agent}* asked *${raw.to}*, refused: ${res.reason}.`);
        await this.say(thread, `:no_entry: *${from.agent}* asked *${raw.to}* to ${raw.task.slice(0, 200)}. The runtime refused it: ${res.reason}.`);
        continue;
      }
      const req: AgentRequest = { ...base, task: raw.task, mode: raw.mode, class: res.class, route: res.route, chain, fromTask: from.id, replyTo: thread };
      logRequest({ ...base, event: "raised", route: req.route, class: req.class });
      await this.approver.log(`:incoming_envelope: ${tag(req)} *${req.from}* asks *${req.to}*${req.skill ? ` (\`${req.skill}\`)` : ""}, Class ${req.class}: ${req.task.slice(0, 200)} (prompted by \`${req.source}\`)`);
      if (this.trust.list().includes(req.route)) {
        logRequest({ ...base, event: "auto-approved", route: req.route, class: req.class, by: "trust" });
        await this.approver.log(`:white_check_mark: ${tag(req)} auto-approved: the route is trusted.`);
        await this.say(thread, `:incoming_envelope: *${req.from}* asked *${req.to}* to ${req.task.slice(0, 200)}. \`${req.route}\` is trusted, so it starts now; the answer comes here.`);
        await this.startRequest(req);
      } else {
        // The card can wait days; the dispatcher must not.
        void this.decideRequest(req);
      }
    }
  }

  private async decideRequest(req: AgentRequest): Promise<void> {
    const base = { id: req.id, chain: req.chain.id, hop: req.chain.hop, from: req.from, to: req.to, route: req.route, class: req.class };
    const { choice, by } = await this.approver.approveRequest({
      id: req.id, chain: req.chain.id, hop: req.chain.hop, from: req.from, to: req.to, route: req.route,
      skill: req.skill, class: req.class, task: req.task, source: req.source, thread: req.replyTo,
    });
    if (choice === "reject") {
      logRequest({ ...base, event: "rejected", by });
      await this.approver.log(`:x: ${tag(req)} rejected${by === "expiry" ? ": no decision in time" : ` by <@${by}>`}.`);
      await this.say(req.replyTo, `:x: *${req.from}*'s request to *${req.to}* was ${by === "expiry" ? "rejected: no decision in time" : "rejected"}. Nothing runs.`);
      return;
    }
    if (choice === "trust") {
      this.trust.set({ add: req.route });
      logRequest({ ...base, event: "approved-and-trusted", by });
      await this.approver.log(`:white_check_mark: ${tag(req)} approved by <@${by}>, and \`${req.route}\` is now trusted. Undo with \`untrust ${req.route}\` in #hq.`);
    } else {
      logRequest({ ...base, event: "approved", by });
      await this.approver.log(`:white_check_mark: ${tag(req)} approved by <@${by}>.`);
    }
    await this.startRequest(req);
  }

  private async startRequest(req: AgentRequest): Promise<void> {
    const err = this.enqueue({
      id: `req-${req.id}`,
      agent: req.to,
      class: req.class,
      skill: req.skill,
      mode: req.mode,
      task: receiverTask(req),
      request: req,
      chain: receiverChain(req),
      replyTo: req.replyTo,
    });
    if (err) {
      await this.approver.log(`:warning: ${tag(req)} could not start: ${err}`);
      await this.say(req.replyTo, `:warning: *${req.from}*'s request to *${req.to}* could not start: ${err}`);
    }
  }

  /** A line in a run's conversation, when it has one. */
  private async say(thread: ReplyTarget | undefined, text: string): Promise<void> {
    if (!thread) return;
    await this.approver.reply(thread, text).catch((e) => console.error(`[team] reply failed: ${(e as Error).message}`));
  }

  /**
   * The #hq commands over trust: routes, trust <route>, untrust <route>, untrust all.
   * Null when the text is not one of them. Only the roster's approvers may change trust.
   */
  async trustCommand(text: string, user: string): Promise<string | null> {
    // Only "routes", "untrust all", or trust/untrust with a route: a goal that starts
    // "Trust signals are weak" must still reach head-of-marketing.
    const m = text.trim().match(/^(routes|trust|untrust)\b\s*(.*)$/i);
    if (!m) return null;
    const isAll = /^untrust\s+all$/i.test(text.trim());
    if (m[1].toLowerCase() === "routes" ? m[2].trim() !== "" : !isAll && !m[2].includes("->")) return null;
    const verb = m[1].toLowerCase();
    const arg = normaliseRoute(m[2] ?? "");
    const trusted = this.trust.list();
    if (verb === "routes") {
      const rows = this.roster.requests.routes.map((r) => `\`${r}\` ${trusted.includes(r) ? "trusted" : "card each time"}, ${routeRaisedToday(r)}/${this.roster.requests.routeDailyCap} today`);
      return rows.length ? `Routes:\n${rows.join("\n")}` : "No routes in roster.yaml under requests.routes.";
    }
    if (this.roster.approvers.length > 0 && !this.roster.approvers.includes(user)) return "Only the approvers named in roster.yaml can change trust.";
    if (verb === "untrust" && arg === "all") {
      this.trust.set({ clear: true });
      await this.approver.log(`:lock: <@${user}> removed trust from every route (${trusted.join(", ") || "none were trusted"}). Every request raises a card again.`);
      return "Trust removed from every route.";
    }
    if (!validRoute(arg)) return "Name a route as from->to or from->to:skill, as `routes` lists them.";
    if (verb === "untrust") {
      if (!trusted.includes(arg)) return `\`${arg}\` was not trusted.`;
      this.trust.set({ remove: arg });
      await this.approver.log(`:lock: <@${user}> removed trust from \`${arg}\`. Its requests raise a card again.`);
      return `\`${arg}\` is no longer trusted.`;
    }
    if (!this.roster.requests.routes.includes(arg)) return `\`${arg}\` is not a route in roster.yaml, so it cannot be trusted.`;
    this.trust.set({ add: arg });
    await this.approver.log(`:unlock: <@${user}> trusted \`${arg}\`. Its requests start without a card; Class C work still raises its own.`);
    return `\`${arg}\` is trusted.`;
  }

  // ---- schedule ------------------------------------------------------------

  private firedFile = path.join(DATA_DIR, "schedule-fired.json");

  private fired(): Record<string, string> {
    try {
      return JSON.parse(fs.readFileSync(this.firedFile, "utf8"));
    } catch {
      return {};
    }
  }

  /** Check the schedule and the task board every 30 seconds. */
  start(): void {
    const tick = () => {
      this.tickSchedule(new Date());
      void this.tickQueue();
    };
    tick();
    this.timer = setInterval(tick, 30_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * "run <schedule-id>" in #hq: fire a schedule entry now, as the schedule would,
   * without waiting for its slot or marking the slot fired. Approvers only.
   * The result comes back to the thread the command was posted in, since the
   * person who fired it is waiting there; a scheduled firing opens a post in #hq.
   */
  async runCommand(text: string, user: string, replyTo?: ReplyTarget): Promise<string | null> {
    const m = text.trim().match(/^run\s+([a-z0-9][a-z0-9-]*)$/i);
    if (!m) return null;
    const s = this.roster.schedule.find((e) => e.id === m[1].toLowerCase());
    if (!s) return `No schedule entry \`${m[1]}\`. The roster has: ${this.roster.schedule.map((e) => e.id).join(", ") || "none"}.`;
    if (this.roster.approvers.length > 0 && !this.roster.approvers.includes(user)) return "Only the approvers named in roster.yaml can fire a schedule entry.";
    const id = `${s.id}-now-${Date.now()}`;
    const err = this.enqueue({ id, agent: s.agent, class: s.class, skill: s.skill, mode: s.mode, postTo: s.postTo, label: s.id, replyTo, task: s.task.replaceAll("{week_stats}", weekStats()) });
    if (err) return err;
    // A reply in this thread goes to the agent that ran, as if they had asked it.
    if (replyTo) registerThread(replyTo, { agent: s.agent, task: s.task });
    await this.approver.log(`:arrow_forward: <@${user}> fired \`${s.id}\` now, as \`${id}\`.`);
    return `Fired \`${s.id}\` for *${s.agent}* (Class ${s.class}). ${replyTo ? "The result comes back in this thread" : `The result is posted in #${s.postTo ?? "hq"}`}${s.class === "C" ? ", and anything that changes files waits on a card" : ""}.`;
  }

  tickSchedule(now: Date): void {
    const fired = this.fired();
    let changed = false;
    for (const s of this.roster.schedule) {
      const slot = dueSlot(s, now);
      if (!slot || fired[s.id] === slot) continue;
      fired[s.id] = slot;
      changed = true;
      this.enqueue({
        id: `${s.id}-${slot}`,
        agent: s.agent,
        class: s.class,
        skill: s.skill,
        mode: s.mode,
        postTo: s.postTo,
        label: s.id,
        task: s.task.replaceAll("{week_stats}", weekStats()),
      });
    }
    if (changed) fs.writeFileSync(this.firedFile, JSON.stringify(fired, null, 2));
  }

  /** Rows of cmo/queue.json, read from the approved branch, whose dependencies are done. */
  async tickQueue(): Promise<void> {
    const raw = await this.readQueue();
    if (!raw) return;
    let rows: QueueRow[];
    try {
      const parsed = JSON.parse(raw) as QueueRow[] | { tasks: QueueRow[] };
      rows = Array.isArray(parsed) ? parsed : parsed.tasks ?? [];
    } catch {
      return;
    }
    const st = taskStatus();
    for (const r of rows) {
      if (!r.id || !r.agent) continue;
      const current = st[r.id]?.status ?? r.status ?? "queued";
      // An interrupted row died with a previous process before it landed, so it runs again.
      if (current !== "queued" && current !== "interrupted") continue;
      const deps = r.depends_on ?? [];
      if (!deps.every((d) => st[d]?.status === "done" || rows.find((x) => x.id === d)?.status === "done")) continue;
      if (!this.enabled(r.agent)) continue;
      setTaskStatus(r.id, "queued");
      this.enqueue({
        id: r.id,
        agent: r.agent,
        class: (r.class ?? "C") as RunClass,
        skill: r.skill,
        mode: r.mode,
        label: `queue row ${r.id}`,
        task: r.task ?? `Run ${r.skill ?? "your skill"}${r.mode ? ` in ${r.mode} mode` : ""} for action ${r.action ?? "adhoc"} in cmo/actions.md.`,
      });
    }
  }
}

interface QueueRow {
  id: string;
  agent: string;
  skill?: string;
  mode?: string;
  action?: string;
  class?: string;
  depends_on?: string[];
  status?: string;
  task?: string;
}

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * The slot key for a schedule entry when it is due at `now`, else null. Due
 * means the clock has passed today's time; the key is the date, so an entry
 * fires once per slot even if the process restarts, and a Mac that was asleep
 * at 07:00 runs the job when it wakes rather than skipping the day.
 */
export function dueSlot(s: Pick<ScheduleEntry, "when">, now: Date): string | null {
  const parts = s.when.trim().toLowerCase().split(/\s+/);
  const hm = parts.at(-1)!.match(/^(\d{1,2}):(\d{2})$/);
  if (!hm) return null;
  const minutes = Number(hm[1]) * 60 + Number(hm[2]);
  if (now.getHours() * 60 + now.getMinutes() < minutes) return null;
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  if (parts[0] === "daily") return date;
  if (parts[0] === "weekdays") return now.getDay() >= 1 && now.getDay() <= 5 ? date : null;
  if (DAYS.includes(parts[0])) return DAYS[now.getDay()] === parts[0] ? date : null;
  if (parts[0] === "monthly") return now.getDate() === Number(parts[1]) ? date : null;
  return null;
}

/** The week's runs, for the Friday review's prompt. */
export function weekStats(): string {
  const runs = readRuns(Date.now() - 7 * 86_400_000);
  const done = runs.filter((r) => r.status !== "started");
  const cost = (c: string) => done.filter((r) => r.credential === c).reduce((s, r) => s + (r.costUsd ?? 0), 0);
  const cards: Record<string, number> = {};
  for (const r of runs) if (r.card) cards[r.card.type] = (cards[r.card.type] ?? 0) + 1;
  const byStatus: Record<string, number> = {};
  for (const r of done) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
  return [
    `Runs this week by outcome: ${JSON.stringify(byStatus)}`,
    `Estimated cost: subscription $${cost("subscription").toFixed(2)} (no extra charge), API $${cost("api").toFixed(2)}`,
    `Cards by type: ${JSON.stringify(cards)}${Object.entries(cards).some(([, n]) => n > 5) ? " (a type above 5 is a candidate to move into a hook or a lower class)" : ""}`,
    `Agent requests by route: ${requestStats()}`,
    `Stopped runs: ${done.filter((r) => r.status === "stopped" || r.status === "error").map((r) => `${r.agent}: ${r.detail ?? ""}`).join("; ") || "none"}`,
  ].join("\n");
}

/** This week's requests per route: how many were raised, and how each was decided. */
function requestStats(): string {
  const recs = readRequests(Date.now() - 7 * 86_400_000);
  const by: Record<string, Record<string, number>> = {};
  for (const r of recs) {
    if (r.event === "finished") continue;
    const k = r.route ?? `${r.from}->${r.to} (no route)`;
    by[k] ??= {};
    by[k][r.event] = (by[k][r.event] ?? 0) + 1;
  }
  return Object.keys(by).length ? JSON.stringify(by) : "none";
}
