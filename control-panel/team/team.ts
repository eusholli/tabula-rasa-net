import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Approver, ReplyTarget } from "./approver.ts";
import { DATA_DIR, QUEUE_PATH, REPO_ROOT } from "./config.ts";
import { copy, dn } from "./copy.ts";
import { registerThread, threadOwner, updateThread } from "./delivery.ts";
import { agentIdFor } from "./reader-context.ts";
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
import { activeAgent, type AgentCard, type Roster, type RunClass, type ScheduleEntry } from "./roster.ts";
import { originOf, requesterOf, runTask, type Outcome, type Task } from "./runner.ts";
import { label } from "./identity.ts";
import { paidProvider } from "./auth.ts";
import { configureCredit, paidRoute, refreshCredit, setPlanBackAt, writeSpend, type SpendFile } from "./credit.ts";
import { taskWords, writeBoard } from "./status.ts";
import { apiSpendToday, deferredRequests, loadTrusted, logRequest, readRequests, readRuns, routeRaisedToday, setTaskStatus, setTrusted, taskStatus } from "./state.ts";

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
  /** The task behind each running id, so the status board can say what is in hand. */
  private inHand = new Map<string, Task>();
  /** Runs waiting on a person. They keep their locks but not a slot. */
  private parked = new Set<string>();
  private paused = false;
  /**
   * Gives a thread and the user's request to the agent a run handed it to (hand_off). Set by main.ts
   * to inbound's handOver, the same steps as the user naming that agent. Returns an error to say, or null.
   */
  handOver?: (from: Task, to: string, why: string) => Promise<string | null>;
  /** Until when (epoch ms) the subscription's allowance is used up, from the last usage-limit result. */
  private subscriptionOutUntil = 0;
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

  /** Who does this agent's work now: itself, or the successor of a parked card. */
  resolve(agent: string): string {
    return activeAgent(agent, this.cards, this.roster.enabled);
  }

  /** A route with each end moved to whoever does that agent's work now, so trust survives a parked card. */
  private resolveRoute(route: string): string {
    const m = normaliseRoute(route).match(/^([a-z0-9-]+)->([a-z0-9-]+)(:.*)?$/);
    return m ? `${this.resolve(m[1])}->${this.resolve(m[2])}${m[3] ?? ""}` : route;
  }

  enqueue(t: Task): string | null {
    t = { ...t, agent: this.resolve(t.agent) };
    if (!this.enabled(t.agent)) return copy.switchedOff(t.agent);
    if (this.queue.some((q) => q.id === t.id) || this.running.has(t.id)) return null;
    this.queue.push(t);
    queueMicrotask(() => this.pump());
    return null;
  }

  /** The board `status` returns in Slack: who is doing what, in the user's words. */
  status(): string {
    const row = (t: Task) => `• *${dn(t.agent)}*: ${taskWords(t)}`;
    const ids = (pick: (id: string) => boolean) => [...this.running].filter(pick).map((id) => this.inHand.get(id)).filter((t): t is Task => !!t);
    const working = ids((id) => !this.parked.has(id));
    const waiting = ids((id) => this.parked.has(id));
    const lines = [
      this.paused ? "*The team is paused*: it has used its plan allowance for now." : "*Team status*",
      `*Working now*\n${working.map(row).join("\n") || "Nobody."}`,
      `*Waiting on your decision*\n${waiting.map(row).join("\n") || "Nothing."}`,
      `*Next up*\n${this.queue.slice(0, 8).map(row).join("\n") || "Nothing queued."}${this.queue.length > 8 ? `\nand ${this.queue.length - 8} more` : ""}`,
      `Extra spending today: $${apiSpendToday().toFixed(2)} of the $${this.roster.caps.apiDailyUsd} daily limit.`,
      ...this.periodLine(),
    ];
    return lines.join("\n\n");
  }

  /** The paid route's period, as the badge on the panel shows it. */
  private periodLine(): string[] {
    const s = writeSpend();
    if (!s.period) return [];
    return [
      copy.spendLine({
        spent: s.period.spent,
        limit: s.period.limit,
        resets: whenWords(s.period.resetsAt),
        backup: s.fallback.active ? { spent: s.fallback.spent, cap: s.fallback.cap } : undefined,
      }),
    ];
  }

  /** The same state as plain facts, for the Monday plan, which has to see what is already in hand. */
  liveState(): string {
    const fmt = (t: Task) => `${t.agent}: ${taskWords(t)}`;
    const running = [...this.running].map((id) => this.inHand.get(id)).filter((t): t is Task => !!t);
    const counts: Record<string, number> = {};
    for (const r of Object.values(taskStatus())) counts[r.status] = (counts[r.status] ?? 0) + 1;
    return [
      `Running now: ${running.map(fmt).join("; ") || "none"}`,
      `Waiting on the user: ${[...this.parked].map((id) => this.inHand.get(id)).filter((t): t is Task => !!t).map(fmt).join("; ") || "none"}`,
      `Queued: ${this.queue.map(fmt).join("; ") || "none"}`,
      `Plan rows by status: ${JSON.stringify(counts)}`,
    ].join("\n");
  }

  private pump(): void {
    if (this.paused) return;
    while (this.running.size - this.parked.size < this.roster.concurrency && this.queue.length > 0) {
      const t = this.queue.shift()!;
      this.running.add(t.id);
      this.inHand.set(t.id, t);
      void this.execute(t);
    }
  }

  /**
   * A thread whose usage-limit card the user approved runs at extra cost while the allowance is out,
   * rather than failing on the subscription and asking again. Every other run keeps its own credential.
   */
  private credentialFor(t: Task): Task["credential"] {
    if (t.credential) return t.credential;
    return Date.now() < this.subscriptionOutUntil && this.spendApproved(t.replyTo) ? "api" : undefined;
  }

  private spendApproved(thread: ReplyTarget | undefined): boolean {
    return !!thread?.thread && !!threadOwner(thread)?.extraSpend;
  }

  private async execute(t: Task): Promise<void> {
    const credential = this.credentialFor(t);
    if (credential !== t.credential) {
      t = { ...t, credential };
      await this.approver.log(`:moneybag: *${t.agent}* continues at extra cost: the user approved it for this conversation.`);
    }
    setTaskStatus(t.id, "running");
    if (t.request) await this.approver.log(`:arrow_forward: ${tag(t.request)} *${t.agent}* started.`);
    const out = await this.run(t, {
      roster: this.roster,
      cards: this.cards,
      approver: this.approver,
      enqueue: (next) => void this.enqueue(next),
      parked: (waiting) => {
        if (waiting) this.parked.add(t.id);
        else this.parked.delete(t.id);
        this.pump();
      },
    });
    this.running.delete(t.id);
    this.inHand.delete(t.id);
    this.parked.delete(t.id);

    switch (out.status) {
      case "busy":
        // Another run holds one of this agent's paths. Try again in a minute.
        setTaskStatus(t.id, "queued");
        setTimeout(() => this.enqueue(t), 60_000);
        break;
      case "usage-limit": {
        const where = out.thread ?? t.replyTo;
        this.subscriptionOutUntil = out.resetsAt ? out.resetsAt * 1000 : Date.now() + 60 * 60_000;
        setPlanBackAt(this.subscriptionOutUntil);
        // One Approve covers the conversation: a thread already approved goes on at extra cost without a new card.
        if (this.spendApproved(where)) {
          this.queue.unshift({ ...t, credential: "api" });
          await this.approver.log(`:moneybag: *${t.agent}* hit the plan's limit in a conversation the user approved for extra cost; it goes on at extra cost.`);
          break;
        }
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
          origin: originOf(t),
        });
        if (choice === "api") {
          this.paused = false;
          // The approval holds for the rest of this conversation (agent-team.md, "Cost and credentials").
          if (where?.thread && threadOwner(where)) updateThread(where, t.agent, (o) => ({ ...o, extraSpend: { approvedAt: new Date().toISOString() } }));
          this.queue.unshift({ ...t, credential: "api" });
        } else if (choice === "wait") {
          const ms = out.resetsAt ? Math.max(60_000, out.resetsAt * 1000 - Date.now() + 60_000) : 60 * 60_000;
          this.queue.unshift(t);
          setTimeout(() => {
            this.paused = false;
            this.pump();
          }, ms);
          const when = new Date(Date.now() + ms).toLocaleString();
          await this.approver.log(`:hourglass: Queue paused until ${when}.`);
          await this.say(out.thread, copy.pausedUntil(when));
        } else {
          this.paused = false;
          setTaskStatus(t.id, "cancelled");
          await this.say(out.thread, copy.cancelledAtLimit);
        }
        break;
      }
      case "credit-out": {
        // OpenRouter refused for credit partway. The backup runs it again once; with no backup, the user hears why.
        const route = paidRoute();
        if (route.provider && !t.creditRetried) {
          this.queue.unshift({ ...t, credential: "api", creditRetried: true });
          setTaskStatus(t.id, "queued");
          await this.approver.log(`:moneybag: *${t.agent}*: the OpenRouter key's credit ran out partway; the run starts again on ${route.provider === "anthropic" ? "the Anthropic key (backup)" : "OpenRouter"}.`);
          this.pump();
          return;
        }
        setTaskStatus(t.id, "stopped");
        const s = writeSpend();
        await this.approver.log(`:no_entry: *${t.agent}* stopped: the OpenRouter key's credit ran out and no backup can pay (${route.provider ? "already retried once" : route.reason}).`);
        await this.say(out.thread ?? t.replyTo, copy.creditOutStopped(whenWords(s.resumesAt ?? s.period?.resetsAt ?? null)));
        break;
      }
      case "landed":
      case "nothing-to-land":
        setTaskStatus(t.id, "done");
        break;
      default:
        setTaskStatus(t.id, out.status);
    }
    if (out.status === "nothing-to-land" && out.handoff) {
      const thread = out.thread ?? t.replyTo;
      const err = this.handOver ? await this.handOver(t, out.handoff.to, out.handoff.why) : "nothing can take the thread";
      if (err) {
        await this.approver.log(`:warning: *${t.agent}* could not hand the thread to *${out.handoff.to}*: ${err}`);
        await this.say(thread, copy.handoffCouldNotStart(t.agent, out.handoff.to));
      } else {
        await this.say(thread, copy.handedTo(t.agent, out.handoff.to, out.handoff.why));
      }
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
    for (const given of raws) {
      const raw = { ...given, to: this.resolve(agentIdFor(given.to)) };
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
        await this.say(thread, copy.handoffRefused(from.agent, raw.to, raw.task.slice(0, 200)));
        continue;
      }
      const req: AgentRequest = { ...base, task: raw.task, mode: raw.mode, class: res.class, route: res.route, chain, fromTask: from.id, replyTo: thread, offRoute: res.offRoute, requester: requesterOf(from) };
      logRequest({ ...base, event: "raised", route: req.route, class: req.class, requester: label(req.requester) });
      await this.approver.log(`:incoming_envelope: ${tag(req)} *${req.from}* asks *${req.to}*${req.skill ? ` (\`${req.skill}\`)` : ""}, Class ${req.class}: ${req.task.slice(0, 200)} (prompted by \`${req.source}\`)`);
      if (!req.offRoute && this.trust.list().map((r) => this.resolveRoute(r)).includes(req.route)) {
        logRequest({ ...base, event: "auto-approved", route: req.route, class: req.class, by: "trust" });
        await this.approver.log(`:white_check_mark: ${tag(req)} auto-approved: the route is trusted.`);
        await this.say(thread, copy.handoffStarted(req.from, req.to, req.task.slice(0, 200)));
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
      skill: req.skill, class: req.class, task: req.task, source: req.source, thread: req.replyTo, trustable: !req.offRoute,
      origin: { requester: req.requester },
    });
    if (choice === "reject") {
      // Not now keeps the step for the Monday plan; a card nobody answered is dropped.
      const expired = by === "expiry";
      logRequest({ ...base, event: expired ? "rejected" : "deferred", by, task: req.task.slice(0, 500), source: req.source });
      await this.approver.log(`:${expired ? "x" : "hourglass"}: ${tag(req)} ${expired ? "rejected: no decision in time" : `put off by <@${by}>; it goes into the Monday plan`}.`);
      await this.say(req.replyTo, copy.handoffRejected(req.from, req.to, expired));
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
      requester: req.requester,
    });
    if (err) {
      await this.approver.log(`:warning: ${tag(req)} could not start: ${err}`);
      await this.say(req.replyTo, copy.handoffCouldNotStart(req.from, req.to));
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
      // The route id stays in the row: `trust` and `untrust` take it, and the rest of the row says it in words.
      const rows = this.roster.requests.routes.map((r) => `• ${copy.routeRow(r, trusted.includes(r), routeRaisedToday(r), this.roster.requests.routeDailyCap)} (\`${r}\`)`);
      return rows.length ? `*Hand-offs between agents*\n${rows.join("\n")}` : copy.routesNone;
    }
    if (this.roster.approvers.length > 0 && !this.roster.approvers.includes(user)) return copy.trustNotAllowed;
    if (verb === "untrust" && arg === "all") {
      this.trust.set({ clear: true });
      await this.approver.log(`:lock: <@${user}> removed trust from every route (${trusted.join(", ") || "none were trusted"}). Every request raises a card again.`);
      return copy.trustClearedAll;
    }
    if (!validRoute(arg)) return copy.trustBadName;
    if (verb === "untrust") {
      if (!trusted.includes(arg)) return copy.trustNotTrusted(arg);
      this.trust.set({ remove: arg });
      await this.approver.log(`:lock: <@${user}> removed trust from \`${arg}\`. Its requests raise a card again.`);
      return copy.trustRemoved(arg);
    }
    if (!this.roster.requests.routes.includes(arg)) return copy.trustUnknown(arg);
    this.trust.set({ add: arg });
    await this.approver.log(`:unlock: <@${user}> trusted \`${arg}\`. Its requests start without a card; Class C work still raises its own.`);
    return copy.trustAdded(arg);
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
  /**
   * Trust given to a route whose agent is now parked moves to the successor's
   * route, so "search->comms" becomes "search->campaigns" and the user is not
   * asked again for a hand-off they already let start on its own.
   */
  migrateTrust(): string[] {
    const moved: string[] = [];
    for (const r of this.trust.list()) {
      const now = this.resolveRoute(r);
      if (now === r) continue;
      this.trust.set({ remove: r });
      this.trust.set({ add: now });
      moved.push(`${r} -> ${now}`);
    }
    return moved;
  }

  start(): void {
    // The paid route's money: read at start and every five minutes, and a change of route goes to #team-log.
    configureCredit(this.roster.caps, (from, now) => void this.approver.log(spendChange(from, now)).catch(() => {}));
    void refreshCredit().catch(() => {});
    const credit = setInterval(() => void refreshCredit().catch(() => {}), 5 * 60_000);
    credit.unref();
    const moved = this.migrateTrust();
    if (moved.length) void this.approver.log(`:twisted_rightwards_arrows: Trust moved to the agents now doing the work: ${moved.join(", ")}.`);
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
    // "run daily-radar" or "run the daily market radar": the id, or the job's title.
    // A sentence that names no job is not a command and goes to an agent as usual.
    const m = text.trim().match(/^run\s+(?:the\s+)?(.+?)[.!]?$/i);
    if (!m) return null;
    const want = m[1].toLowerCase().trim();
    const s = this.roster.schedule.find((e) => e.id === want || jobTitle(e).toLowerCase() === want);
    if (!s) return /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(want) ? copy.jobUnknown(want) : null;
    if (this.roster.approvers.length > 0 && !this.roster.approvers.includes(user)) return copy.jobNotAllowed;
    const id = `${s.id}-now-${Date.now()}`;
    const err = this.enqueue({ id, agent: s.agent, class: s.class, skill: s.skill, mode: s.mode, postTo: s.postTo, label: jobTitle(s), replyTo, task: this.fill(s.task) });
    if (err) return err;
    // A reply in this thread goes to the agent that ran, as if they had asked it.
    if (replyTo) registerThread(replyTo, { agent: s.agent, task: s.task });
    await this.approver.log(`:arrow_forward: <@${user}> fired \`${s.id}\` now, as \`${id}\`.`);
    return `${copy.jobStarted(s.agent, !!replyTo)}${s.class === "C" ? ` ${copy.askBeforeSaving}` : ""}`;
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
        label: jobTitle(s),
        task: this.fill(s.task),
      });
    }
    if (changed) fs.writeFileSync(this.firedFile, JSON.stringify(fired, null, 2));
    // The panel's areas and when each job runs next.
    writeBoard(
      this.roster.enabled,
      this.roster.schedule.filter((e) => this.enabled(this.resolve(e.agent))).map((e) => ({ agent: this.resolve(e.agent), title: jobTitle(e), next: nextRun(e, now, fired[e.id]) })),
    );
  }

  /** A schedule entry's task with its placeholders filled: the week's numbers and what is in hand now. */
  private fill(task: string): string {
    let out = task;
    if (out.includes("{week_stats}")) out = out.replaceAll("{week_stats}", `${weekStats()}\nThe team right now:\n${this.liveState()}`);
    if (out.includes("{open_steps}")) out = out.replaceAll("{open_steps}", this.openSteps());
    return out;
  }

  /** Recommended next steps the user put off in the last four weeks, for the Monday plan to weigh again. */
  openSteps(sinceMs = Date.now() - 28 * 86_400_000): string {
    const rows = deferredRequests(sinceMs).slice(0, 12);
    if (!rows.length) return "none";
    return rows.map((r) => `${this.resolve(r.to)} (suggested by ${r.from}, put off ${r.at.slice(0, 10)}): ${(r.task ?? "").slice(0, 300)}${r.source ? ` [prompted by ${r.source}]` : ""}`).join("\n");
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
      if (!this.enabled(this.resolve(r.agent))) continue;
      // A row the plan holds to a later date waits for it, so a January embargo is not drafted in November.
      if (r.not_before && r.not_before > localDate(new Date())) continue;
      setTaskStatus(r.id, "queued");
      this.enqueue({
        id: r.id,
        agent: r.agent,
        class: (r.class ?? "C") as RunClass,
        skill: r.skill,
        mode: r.mode,
        // A row may ask for the quality tier; it can never lower a run below it (tiers.ts).
        model: r.model ?? r.effort,
        label: "from this week's plan",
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
  /** "quality" or a model or effort name; only ever raises a run's tier. */
  model?: string;
  effort?: string;
  /** YYYY-MM-DD: the row does not start before this local date. */
  not_before?: string;
}

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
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
    `Estimated cost: subscription $${cost("subscription").toFixed(2)} (no extra charge), ${paidProvider() === "openrouter" ? "OpenRouter" : "API"} $${cost("api").toFixed(2)}`,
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

/** A scheduled job's name for the user: its title, or its id in words. */
export function jobTitle(s: Pick<ScheduleEntry, "id" | "title">): string {
  if (s.title) return s.title;
  const w = s.id.replace(/[-_]+/g, " ").trim();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export { taskWords };

/** When a schedule entry runs next: its first slot from now that has not fired. A due, unfired slot is now. */
export function nextRun(s: Pick<ScheduleEntry, "when">, now: Date, firedSlot?: string): Date | null {
  const hm = s.when.trim().split(/\s+/).at(-1)!.match(/^(\d{1,2}):(\d{2})$/);
  if (!hm) return null;
  for (let d = 0; d <= 62; d++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, Number(hm[1]), Number(hm[2]));
    const slot = dueSlot(s, at);
    if (!slot || slot === firedSlot) continue;
    return at < now ? now : at;
  }
  return null;
}

/** A time the user reads, in the runtime's zone, said in full so it is never mistaken for another day. */
function whenWords(iso: string | null): string {
  if (!iso) return "soon";
  const d = new Date(iso);
  return d.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true, timeZoneName: "short" });
}

/** The operator's line when the paid route or its state changes. */
function spendChange(from: SpendFile["route"] | null, now: SpendFile): string {
  if (now.state === "stopped") return `:no_entry: Paid runs are stopped (${now.stoppedReason}) until ${whenWords(now.resumesAt)}. Subscription runs carry on.`;
  if (now.route === "fallback" && from !== "fallback") return `:moneybag: The OpenRouter key's credit is used up; paid runs now bill the Anthropic key as backup, up to $${now.fallback.cap} this period.`;
  if (now.route === "openrouter" && from === "fallback") return `:white_check_mark: OpenRouter has credit again; paid runs bill it, not the backup.`;
  if (now.state === "low") return `:warning: Paid-route credit is running low: ${now.period ? `$${now.period.spent.toFixed(2)} of $${now.period.limit ?? "?"} this period` : ""}, $${now.today.spent.toFixed(2)} of $${now.today.cap} today.`;
  return `:moneybag: Paid route: ${now.route}, ${now.state}.`;
}
