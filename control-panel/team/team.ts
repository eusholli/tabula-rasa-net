import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { isWeb, type Approver, type BudgetChoice, type ReplyTarget } from "./approver.ts";
import { audit } from "./audit.ts";
import { DROP, SAVE } from "./thread-session.ts";
import { DATA_DIR, QUEUE_PATH, REPO_ROOT } from "./config.ts";
import { copy, dn, placeOf } from "./copy.ts";
import { registerThread, threadOwner, updateThread } from "./delivery.ts";
import { agentIdFor } from "./reader-context.ts";
import * as G from "./git.ts";
import { checkRequest, nextChain, receiverChain, receiverTask, tag, type AgentRequest, type RawRequest } from "./requests.ts";
import { activeAgent, type AgentCard, type Roster, type RunClass, type ScheduleEntry } from "./roster.ts";
import { deciderLabel, originOf, payerOf, requesterOf, runTask, type Outcome, type Task } from "./runner.ts";
import { isApprover, label } from "./identity.ts";
import { emailOf } from "./people.ts";
import { paidProvider } from "./auth.ts";
import { configureCredit, paidRoute, refreshCredit, setPlanBackAt, writeSpend, type SpendFile } from "./credit.ts";
import { taskWords, writeBoard, writeSuggestions } from "./status.ts";
import { logRequest, openSuggestions, readRequests, readRuns, routeRaisedToday, sameTask, setTaskStatus, taskStatus, type Suggestion } from "./state.ts";
import { approvesSlack } from "./approvers.ts";
import { digestFor, digestText } from "./digest.ts";
import * as B from "./budget.ts";

/** How many suggestions one agent's inbox holds. A new one past it retires the oldest. */
export const INBOX_CAP = 10;

/**
 * The dispatcher: one queue of tasks, a concurrency limit from the roster, and
 * three sources that feed it.
 *
 *   the schedule in roster.yaml          (when a time comes round)
 *   cmo/queue.json on the approved branch (rows whose dependencies are done)
 *   Slack messages in #hq and agent channels
 *   suggestions one agent's finished run makes for another, once the user presses Start
 *
 * A usage-limit result pauses the whole queue, because every other run would
 * hit the same limit, and asks the user what to do.
 */

/** What the Ops page asks of the budgets: new amounts, or more for today. */
export type BudgetChange =
  | { kind: "settings"; defaultUsd?: number; teamUsd?: number; person?: { email: string; usd: number | null | "default" } }
  | { kind: "grant"; who: string; amount: number };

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
  private budgetTimer: NodeJS.Timeout | null = null;

  private run: typeof runTask;
  private readQueue: () => Promise<string | null>;
  /** What the panel's inbox file last showed, so an unchanged inbox is not gated and written again. */
  private shownInbox = "";

  constructor(
    private roster: Roster,
    private cards: Map<string, AgentCard>,
    private approver: Approver,
    /** Stand-ins for the tests: the runner, and the queue file on the approved branch. */
    deps: { run?: typeof runTask; readQueue?: () => Promise<string | null> } = {},
  ) {
    this.run = deps.run ?? runTask;
    this.readQueue = deps.readQueue ?? (() => G.showFile(REPO_ROOT, this.roster.approvedBranch, QUEUE_PATH));
  }

  enabled(agent: string): boolean {
    return this.roster.enabled.includes(agent) && this.cards.has(agent);
  }

  /** Who does this agent's work now: itself, or the successor of a parked card. */
  resolve(agent: string): string {
    return activeAgent(agent, this.cards, this.roster.enabled);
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
        backup: s.fallback.active,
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
    // With budgets on, each person's budget already decides what they spend, so the paid key carries on.
    return Date.now() < this.subscriptionOutUntil && (this.paysOnBudget() || this.spendApproved(t.replyTo)) ? "api" : undefined;
  }

  private spendApproved(thread: ReplyTarget | undefined): boolean {
    return !!thread?.thread && !!threadOwner(thread)?.extraSpend;
  }

  private async execute(t: Task): Promise<void> {
    // The budget gate: before a turn starts, never during one (agent-team.md, "Budgets").
    if (this.budgetsOn() && !this.budgetExempt(t)) {
      await this.catchUpDay();
      const { who, approver } = this.payer(t);
      const limit = B.limitOf(who, approver, B.readSettings(), B.readState());
      const spent = Number.isFinite(limit) ? B.spentToday(who) : 0;
      if (spent >= limit) {
        // Off the slot at once, so the rest of the queue runs while this waits.
        this.running.delete(t.id);
        this.inHand.delete(t.id);
        this.pump();
        await this.overBudget(t, who, spent, limit).catch((e) => console.error(`[team] budget: ${(e as Error).message}`));
        return;
      }
    }
    t = { ...t, budgetChecked: true };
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
    this.writeSpend();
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
        // With budgets on, nobody is asked: the run goes on with the paid key, inside its payer's budget.
        if (this.paysOnBudget()) {
          this.queue.unshift({ ...t, credential: "api" });
          await this.approver.log(`:moneybag: *${t.agent}* hit the plan's limit; budgets are on, so it goes on with the paid key.`);
          break;
        }
        // One Approve covers the conversation: a thread already approved goes on at extra cost without a new card.
        if (this.spendApproved(where)) {
          this.queue.unshift({ ...t, credential: "api" });
          await this.approver.log(`:moneybag: *${t.agent}* hit the plan's limit in a conversation the user approved for extra cost; it goes on at extra cost.`);
          break;
        }
        this.paused = true;
        setTaskStatus(t.id, "paused");
        const choice = await this.approver.chooseFallback({
          runId: t.id,
          agent: t.agent,
          task: t.task,
          resetsAt: out.resetsAt,
          perRunCapUsd: this.roster.caps.apiPerRunUsd,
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
        // A paid key refused for credit partway. Another route runs it again once; with none, the user hears why.
        const keyName = (p: string) => (p === "anthropic" ? "the Anthropic key" : "the OpenRouter key");
        const route = paidRoute();
        if (route.provider && route.provider !== out.provider && !t.creditRetried) {
          this.queue.unshift({ ...t, credential: "api", creditRetried: true });
          setTaskStatus(t.id, "queued");
          await this.approver.log(`:moneybag: *${t.agent}*: ${keyName(out.provider)} ran out of credit partway; the run starts again on ${keyName(route.provider)}${route.provider === "anthropic" ? " (backup)" : ""}.`);
          this.pump();
          return;
        }
        setTaskStatus(t.id, "stopped");
        const s = writeSpend();
        await this.approver.log(`:no_entry: *${t.agent}* stopped: ${keyName(out.provider)} ran out of credit and no other key can pay (${route.provider ? "already retried once" : route.reason}).`);
        const stopped = copy.creditOutStopped(whenWords(s.resumesAt ?? s.period?.resetsAt ?? null));
        await this.say(out.thread ?? t.replyTo, this.budgetsOn() ? `${copy.teamMoneyOut} ${stopped}` : stopped);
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
    if (out.status !== "busy" && out.status !== "usage-limit") await this.nearBudget(t).catch((e) => console.error(`[team] budget: ${(e as Error).message}`));
    // A run the user started from a suggestion suggests nothing more: its next steps stay text in its report.
    if ((out.status === "landed" || out.status === "nothing-to-land") && out.requests?.length && !t.request) await this.submitRequests(t, out.requests);
    this.pump();
  }

  // ---- budgets -------------------------------------------------------------------

  /**
   * Budgets are on once the roster names an approver (D1: an empty list means everyone approves)
   * and the surface can raise a budget card. Otherwise nothing is gated, as before.
   */
  budgetsOn(): boolean {
    return this.roster.approvers.length > 0 && !!this.approver.approveBudget;
  }

  /** Budgets on and a paid key to carry on with: the plan's limit asks nobody. */
  private paysOnBudget(): boolean {
    return this.budgetsOn() && !!paidRoute().provider;
  }

  /** Whether this person approves, by email or "slack:<id>": the one test, from the roster and the people map. */
  readonly approves = (who: string): boolean =>
    who !== B.TEAM && isApprover(who.startsWith("slack:") ? { surface: "slack", slackId: who.slice(6) } : { surface: "web", email: who }, this.roster.approvers, emailOf);

  /** The Ops page's spend and budget files. */
  writeSpend(): void {
    B.writePeopleSpend(Date.now(), this.approves, this.budgetsOn());
  }

  /** Who pays for a task: the person who sent the message, or the team's budget for a schedule (D2, D10). */
  private payer(t: Task): { who: string; approver: boolean } {
    const who = B.whoKey(payerOf(t));
    return { who, approver: who !== B.TEAM && isApprover(requesterOf(t), this.roster.approvers, emailOf) };
  }

  /**
   * Work the gate lets through: a re-queue of work already let through, an approved save, and
   * "save it" or "drop", which the budget message promises still work.
   */
  private budgetExempt(t: Task): boolean {
    if (t.budgetChecked || t.approvedSave) return true;
    const words = t.turn?.userTurn ? (t.turn.words ?? "").trim() : "";
    return !!words && (SAVE.test(words) || DROP.test(words));
  }

  /**
   * A turn that found its payer's budget used up. A person's message is kept and one card asks the
   * approvers for more (row 7); a second conversation joins that card (row 10). A schedule waits
   * for the reset, and #team-log hears it once (D10).
   */
  private async overBudget(t: Task, who: string, spent: number, limit: number): Promise<void> {
    if (who === B.TEAM) {
      setTaskStatus(t.id, "queued");
      const first = B.changeState((s) => {
        s.teamKept = [...(s.teamKept ?? []).filter((k) => k.id !== t.id), t];
        const was = !!s.teamOut;
        s.teamOut = true;
        return !was;
      });
      if (first) await this.approver.log(copy.teamBudgetOut(spent, limit, placeOf(B.timezone())));
      this.writeSpend();
      return;
    }
    setTaskStatus(t.id, "waiting");
    const now = Date.now();
    const got = B.changeState((s): { kind: "refused" | "asking" } | { kind: "new"; ask: B.BudgetAsk } => {
      const a = s.asks[who];
      if (a?.status === "refused") return { kind: "refused" };
      if (a) {
        // One kept message per conversation: the newest says what the person wants now.
        a.kept = [...a.kept.filter((k) => !sameThread(k.replyTo, t.replyTo)), t];
        return { kind: "asking" };
      }
      const ask: B.BudgetAsk = { id: `budget-${s.day}-${randomUUID().slice(0, 8)}`, status: "open", at: new Date(now).toISOString(), spent, limit, kept: [t] };
      s.asks[who] = ask;
      return { kind: "new", ask };
    });
    this.writeSpend();
    if (got.kind !== "new") return this.say(t.replyTo, got.kind === "refused" ? copy.budgetSaidNo : copy.budgetAsking);
    await this.say(t.replyTo, copy.budgetReached(limit));
    audit({ event: "budget-requested", requester: requesterOf(t), card: got.ask.id, agent: t.agent, spent, limit, surface: isWeb(t.replyTo) ? "web" : "slack" });
    await this.approver.log(`:moneybag: ${label(requesterOf(t))} reached today's budget (${B.usd(spent)} of ${B.usd(limit)}) and asks for more; their message waits.`);
    void this.raiseBudget(who, got.ask);
  }

  /** The card for an open request, raised when it opens and again after a restart (D8). */
  private async raiseBudget(who: string, ask: B.BudgetAsk): Promise<void> {
    const from = ask.kept[0];
    const requester = from && requesterOf(from);
    if (!from || !requester || !this.approver.approveBudget) return;
    const choice = await this.approver
      .approveBudget({
        id: ask.id,
        requester,
        spent: ask.spent,
        limit: ask.limit,
        agent: from.agent,
        words: (from.turn?.words ?? from.task).slice(0, 400),
        onPanel: isWeb(from.replyTo),
        expiresAt: B.nextDayStart(Date.now()),
        approverCount: this.roster.approvers.length,
      })
      .catch((e): BudgetChoice => {
        console.error(`[team] budget card failed: ${(e as Error).message}`);
        return { choice: "closed" };
      });
    await this.budgetDecided(who, ask.id, choice);
  }

  /**
   * An approver decided (rows 8 and 9). A grant adds to today's budget and runs every kept message;
   * a refusal holds for the rest of the day. A request the reset already closed is left alone.
   */
  async budgetDecided(who: string, id: string, choice: BudgetChoice): Promise<void> {
    const ask = B.readState().asks[who];
    if (!ask || ask.id !== id || ask.status !== "open" || choice.choice === "closed") return;
    const by = deciderLabel(choice.by);
    // What the person reads: a Slack member the runtime has no email for is "An approver", never an id.
    const shown = by.startsWith("slack:") || /^[UW][A-Z0-9]+$/.test(by) ? "An approver" : by;
    const requester = ask.kept[0] && requesterOf(ask.kept[0]);
    const threads = uniqueThreads(B.threadsOf(ask));
    if (choice.choice === "grant") {
      B.changeState((s) => {
        s.grants[who] = Math.round(((s.grants[who] ?? 0) + choice.amount) * 100) / 100;
        delete s.asks[who];
      });
      audit({ event: "budget-granted", requester, card: id, by, amount: choice.amount });
      await this.approver.log(`:white_check_mark: ${by} added ${B.usd(choice.amount)} to ${who}'s budget for today.`);
      for (const th of threads) await this.say(th, copy.budgetGranted(shown, choice.amount));
      for (const k of ask.kept) this.enqueue({ ...k, budgetChecked: true });
    } else {
      B.changeState((s) => {
        s.asks[who] = { ...ask, status: "refused", kept: [], by, ...(choice.reason ? { reason: choice.reason } : {}) };
      });
      audit({ event: "budget-refused", requester, card: id, by, reason: choice.reason });
      await this.approver.log(`:x: ${by} did not add to ${who}'s budget today.`);
      for (const th of threads) await this.say(th, copy.budgetRefused(shown, placeOf(B.timezone()), choice.reason));
      for (const k of ask.kept) setTaskStatus(k.id, "cancelled");
    }
    this.writeSpend();
  }

  /**
   * The Ops page's budget controls (an inbox message, web.ts). The runtime checks again that the
   * sender approves, and an approver grants their own request only when nobody else can (D7).
   * A grant to someone with an open request decides that request, and the Slack card says so.
   */
  async budgetFromPanel(c: BudgetChange, email: string): Promise<"ok" | "not-approver" | "own"> {
    const by = email.toLowerCase();
    if (!this.approves(by)) return "not-approver";
    await this.catchUpDay();
    if (c.kind === "grant") {
      const who = c.who.toLowerCase();
      if (who === by && this.roster.approvers.length > 1) return "own";
      const ask = B.readState().asks[who];
      if (ask?.status === "open") {
        await this.budgetDecided(who, ask.id, { choice: "grant", amount: c.amount, by });
        await this.approver.closeBudget?.(ask.id, copy.budgetGrantedOnPanel(by, c.amount)).catch(() => {});
      } else {
        B.changeState((s) => {
          s.grants[who] = Math.round(((s.grants[who] ?? 0) + c.amount) * 100) / 100;
          if (s.asks[who]?.status === "refused") delete s.asks[who];
        });
        audit({ event: "budget-granted", by, amount: c.amount, what: `${who}, from the panel` });
        await this.approver.log(`:white_check_mark: ${by} added ${B.usd(c.amount)} to ${who === B.TEAM ? "the team's" : `${who}'s`} budget for today.`).catch(() => {});
        if (who === B.TEAM) this.releaseTeam();
      }
    } else {
      const s = B.readSettings();
      const before = JSON.stringify({ d: s.defaultUsd, t: s.teamUsd, p: s.people });
      if (c.defaultUsd !== undefined) s.defaultUsd = c.defaultUsd;
      if (c.teamUsd !== undefined) s.teamUsd = c.teamUsd;
      if (c.person) {
        const who = c.person.email.toLowerCase();
        if (c.person.usd === "default") delete s.people[who];
        else s.people[who] = c.person.usd;
      }
      B.writeSettings({ ...s, updatedAt: new Date().toISOString(), by });
      const after = JSON.stringify({ d: s.defaultUsd, t: s.teamUsd, p: s.people });
      audit({ event: "budget-set", by, surface: "web", what: `budgets ${before} to ${after}` });
      await this.approver.log(`:gear: ${by} changed the daily budgets on the panel.`).catch(() => {});
      if (c.teamUsd !== undefined) this.releaseTeam();
    }
    this.writeSpend();
    return "ok";
  }

  /**
   * A day that ended before its reset ran (a Mac asleep at midnight, whose timers do not count
   * sleep): close it now, before anything writes the new day over it. resetBudgets reads and
   * rewrites the state with no await between, so two callers cannot both close the same day.
   */
  async catchUpDay(now = Date.now()): Promise<void> {
    const day = B.readStateRaw()?.day;
    if (day && day !== B.dayKey(now)) await this.resetBudgets(now);
  }

  /** Row 2: once a day, the line under the answer that took a person past 80% of their budget. */
  private async nearBudget(t: Task): Promise<void> {
    if (!this.budgetsOn() || !t.replyTo) return;
    await this.catchUpDay();
    const { who, approver } = this.payer(t);
    if (who === B.TEAM) return;
    const limit = B.limitOf(who, approver, B.readSettings(), B.readState());
    if (!Number.isFinite(limit) || limit <= 0) return;
    const spent = B.spentToday(who);
    if (spent < 0.8 * limit || spent >= limit) return;
    const first = B.changeState((s) => {
      if (s.warned.includes(who)) return false;
      s.warned.push(who);
      return true;
    });
    if (first) await this.say(t.replyTo, copy.budgetNear(spent, limit));
  }

  /**
   * Midnight in the roster's timezone: grants end, and an open request nobody answered is closed
   * (row 11). Scheduled jobs that waited on the team's budget run again under the new day's.
   */
  async resetBudgets(now = Date.now()): Promise<void> {
    const old = B.readStateRaw();
    if (!old || old.day === B.dayKey(now)) return;
    B.writeState({ day: B.dayKey(now), grants: {}, asks: {}, warned: [] });
    for (const a of Object.values(old.asks)) {
      if (a.status !== "open") continue;
      await this.approver.closeBudget?.(a.id, copy.budgetExpiredCard).catch(() => {});
      audit({ event: "budget-expired", requester: a.kept[0] && requesterOf(a.kept[0]), card: a.id, by: "expiry" });
      for (const th of uniqueThreads(B.threadsOf(a))) await this.say(th, copy.budgetExpired);
      for (const k of a.kept) setTaskStatus(k.id, "cancelled");
    }
    for (const k of old.teamKept ?? []) this.enqueue({ ...k, budgetChecked: false });
    this.writeSpend();
    // D6: the closed day's digest for #team-log and Ops. It informs; nothing waits on it.
    const d = await digestFor(old).catch((e) => void console.error(`[team] digest: ${(e as Error).message}`));
    if (d) await this.approver.log(digestText(d)).catch(() => {});
  }

  /** The team's budget was raised (Ops): the scheduled jobs waiting on it go back in the queue. */
  releaseTeam(): void {
    const kept = B.changeState((s) => {
      const k = s.teamKept ?? [];
      s.teamKept = [];
      s.teamOut = false;
      return k;
    });
    for (const k of kept) this.enqueue({ ...k, budgetChecked: false });
  }

  /** At startup: yesterday's state is closed, and each open request's card is raised again (D8). */
  private async resumeBudgets(): Promise<void> {
    B.setTimezone(this.roster.timezone);
    await this.resetBudgets();
    for (const [who, a] of Object.entries(B.readState().asks)) if (a.status === "open") void this.raiseBudget(who, a);
    this.writeSpend();
  }

  private armReset(): void {
    const ms = B.nextDayStart(Date.now()) - Date.now() + 1000;
    this.budgetTimer = setTimeout(() => {
      void this.resetBudgets()
        .catch((e) => console.error(`[team] budget reset: ${(e as Error).message}`))
        .finally(() => this.armReset());
    }, ms);
    this.budgetTimer.unref?.();
  }

  // ---- agent requests ------------------------------------------------------------

  private async requestFinished(req: AgentRequest, out: Outcome): Promise<void> {
    const cost = typeof out.costUsd === "number" ? ` ($${out.costUsd.toFixed(2)})` : "";
    const detail = out.status === "stopped" ? out.reason : out.status === "conflict" ? out.detail : undefined;
    logRequest({ event: "finished", id: req.id, chain: req.chain.id, hop: req.chain.hop, from: req.from, to: req.to, route: req.route, detail: `${out.status}${cost}${detail ? `: ${detail.slice(0, 300)}` : ""}` });
    await this.approver.log(`:checkered_flag: ${tag(req)} *${req.to}* finished: ${out.status}${cost}.`);
  }

  /**
   * The suggestions a finished run made. Each passes the guards or is refused; one on no roster route
   * stays text in the report. The first that passes waits in the receiver's inbox, or counts against
   * the same suggestion already waiting there, and the rest of the run's are dropped: one per run.
   * Nothing reaches the user but the count on the panel. Every step is a line in requests.jsonl and
   * in #team-log, in that order.
   */
  async submitRequests(from: Task, raws: RawRequest[]): Promise<void> {
    const chain = nextChain(from.agent, from.id, from.chain);
    let queued = false;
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
        await this.approver.log(
          res.off
            ? `:information_source: [${chain.id} · ${id}] ${copy.suggestedForOff(from.agent, raw.to)}`
            : `:no_entry: [${chain.id} · ${id}] *${from.agent}* suggested work for *${raw.to}*, refused: ${res.reason}.`,
        );
        continue;
      }
      if (res.offRoute) continue;
      if (queued) {
        logRequest({ ...base, event: "refused", route: res.route, class: res.class, detail: "one suggestion per run" });
        continue;
      }
      queued = true;
      const open = openSuggestions().filter((o) => this.resolve(o.to) === raw.to);
      const same = open.find((o) => (o.skill ?? "") === (raw.skill ?? "") && ((!!raw.source && o.source === raw.source) || sameTask(o.task ?? "", raw.task)));
      if (same) {
        logRequest({ ...base, id: same.id, event: "merged", route: res.route, why: raw.why?.slice(0, 500), detail: `again from ${from.id}` });
        await this.approver.log(`:heavy_plus_sign: [${same.chain} · ${same.id}] *${from.agent}* suggested it again for *${raw.to}*; it waits in the inbox as before.`);
        continue;
      }
      const req: AgentRequest = { ...base, task: raw.task, why: raw.why, mode: raw.mode, class: res.class, route: res.route, chain, fromTask: from.id, requester: requesterOf(from) };
      logRequest({ ...base, event: "raised", route: req.route, class: req.class, mode: req.mode, why: raw.why?.slice(0, 500), requester: label(req.requester) });
      await this.approver.log(`:inbox_tray: ${tag(req)} *${req.from}* suggests work for *${req.to}*${req.skill ? ` (\`${req.skill}\`)` : ""}, Class ${req.class}: ${req.task.slice(0, 200)}${req.source ? ` (prompted by \`${req.source}\`)` : ""}`);
      // Past the cap, the oldest goes, so the inbox never grows into a backlog.
      for (const old of open.slice(0, Math.max(0, open.length + 1 - INBOX_CAP))) {
        logRequest({ event: "expired", id: old.id, chain: old.chain, hop: old.hop, from: old.from, to: old.to, route: old.route, by: "expiry", detail: `past the inbox cap of ${INBOX_CAP}` });
      }
    }
    await this.refreshInbox();
  }

  /**
   * Start or Delete, pressed on the panel by `email`. Start opens the conversation `thread` the panel
   * chose and runs the suggestion there, as a request the user approved. Returns the words to show.
   */
  async actOnSuggestion(id: string, act: "start" | "delete", email: string, thread?: ReplyTarget): Promise<string> {
    if (!isApprover({ surface: "web", email }, this.roster.approvers, emailOf)) return copy.suggestionNotAllowed;
    const s = openSuggestions().find((o) => o.id === id);
    if (!s) return copy.suggestionGone;
    const base = { id: s.id, chain: s.chain, hop: s.hop, from: s.from, to: s.to, route: s.route, by: email };
    if (act === "delete") {
      logRequest({ ...base, event: "deleted" });
      await this.approver.log(`:wastebasket: [${s.chain} · ${s.id}] ${email} deleted *${s.from}*'s suggestion for *${s.to}*.`);
      await this.refreshInbox();
      return "";
    }
    const req = this.requestOf(s, email, thread);
    logRequest({ ...base, event: "started" });
    await this.approver.log(`:arrow_forward: ${tag(req)} ${email} started *${req.from}*'s suggestion for *${req.to}*.`);
    if (thread) registerThread(thread, { agent: req.to, task: req.task });
    await this.startRequest(req);
    await this.refreshInbox();
    return copy.suggestionStarted(req.from, req.to, req.task.slice(0, 200));
  }

  /** The request a waiting suggestion stands for, rebuilt from its raised record. */
  private requestOf(s: Suggestion, email: string, thread?: ReplyTarget): AgentRequest {
    return {
      id: s.id,
      from: s.from,
      to: this.resolve(s.to),
      skill: s.skill,
      mode: s.mode,
      task: s.task ?? "",
      why: s.why,
      class: (s.class ?? "C") as RunClass,
      source: s.source ?? "",
      route: s.route ?? `${s.from}->${s.to}`,
      chain: { id: s.chain, hop: s.hop, members: [s.from] },
      fromTask: "",
      replyTo: thread,
      // The person who pressed Start is the one the run works for.
      requester: { surface: "web", email },
    };
  }

  /** Writes the panel's inbox file when what is waiting has changed, so an age-out shows within a tick. */
  async refreshInbox(now = Date.now()): Promise<void> {
    const open = openSuggestions(now);
    const key = JSON.stringify(open.map((o) => [o.id, this.resolve(o.to), o.count, o.last]));
    if (key === this.shownInbox) return;
    const by: Record<string, Suggestion[]> = {};
    for (const o of open) (by[this.resolve(o.to)] ??= []).push(o);
    await writeSuggestions(by);
    this.shownInbox = key;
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

  /** "routes" in #hq: the hand-offs between agents and how many each carried today. Null for any other text. */
  routesCommand(text: string): string | null {
    if (!/^routes$/i.test(text.trim())) return null;
    const rows = this.roster.requests.routes.map((r) => `• ${copy.routeRow(r, routeRaisedToday(r), this.roster.requests.routeDailyCap)} (\`${r}\`)`);
    return rows.length ? `*Hand-offs between agents*\n${rows.join("\n")}` : copy.routesNone;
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

  /** Check the schedule, the task board and the inbox's age-outs every 30 seconds. */
  start(): void {
    void this.resumeBudgets().catch((e) => console.error(`[team] budgets: ${(e as Error).message}`));
    this.armReset();
    // The paid route's money: read at start and every five minutes, and a change of route goes to #team-log.
    configureCredit(this.roster.caps, (from, now) => void this.approver.log(spendChange(from, now)).catch(() => {}));
    void refreshCredit().catch(() => {});
    const credit = setInterval(() => void refreshCredit().catch(() => {}), 5 * 60_000);
    credit.unref();
    const tick = () => {
      this.tickSchedule(new Date());
      void this.tickQueue();
      void this.refreshInbox().catch((e) => console.error(`[team] inbox: ${(e as Error).message}`));
    };
    tick();
    this.timer = setInterval(tick, 30_000);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.budgetTimer) clearTimeout(this.budgetTimer);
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
    if (!approvesSlack(this.roster.approvers, user)) return copy.jobNotAllowed;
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
      // Agents switched off here with no successor: their recommended work runs on the Mac.
      [...this.cards.keys()].filter((a) => !this.enabled(a) && this.resolve(a) === a),
    );
  }

  /** A schedule entry's task with its placeholders filled: the week's numbers and what is in hand now. */
  private fill(task: string): string {
    let out = task;
    if (out.includes("{week_stats}")) out = out.replaceAll("{week_stats}", `${weekStats()}\nThe team right now:\n${this.liveState()}`);
    // Suggestions wait in each agent's inbox for the user and are never re-asked; an older roster's placeholder reads as none.
    if (out.includes("{open_steps}")) out = out.replaceAll("{open_steps}", "none");
    return out;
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

/** Two replies go to the same conversation. */
function sameThread(a: ReplyTarget | undefined, b: ReplyTarget | undefined): boolean {
  return !!a && !!b && a.channel === b.channel && a.thread === b.thread;
}

function uniqueThreads(ts: ReplyTarget[]): ReplyTarget[] {
  return ts.filter((t, i) => ts.findIndex((u) => sameThread(t, u)) === i);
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

/** This week's suggestions per route: raised, merged, refused, started, deleted, expired. */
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
  if (now.route === "fallback" && from !== "fallback") return `:moneybag: The OpenRouter key's credit is used up; paid runs now bill the Anthropic key as backup, within its limit at Anthropic.`;
  if (now.route === "openrouter" && from === "fallback") return `:white_check_mark: OpenRouter has credit again; paid runs bill it, not the backup.`;
  if (now.state === "low") return `:warning: OpenRouter credit is running low: ${now.period ? `$${now.period.spent.toFixed(2)} of $${now.period.limit ?? "?"} this period` : "under the floor"}.`;
  return `:moneybag: Paid route: ${now.route}, ${now.state}.`;
}
