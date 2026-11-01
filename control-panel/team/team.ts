import fs from "node:fs";
import path from "node:path";
import type { Approver } from "./approver.ts";
import { DATA_DIR, QUEUE_PATH, REPO_ROOT } from "./config.ts";
import * as G from "./git.ts";
import type { AgentCard, Roster, RunClass, ScheduleEntry } from "./roster.ts";
import { runTask, type Task } from "./runner.ts";
import { apiSpendToday, readRuns, setTaskStatus, taskStatus } from "./state.ts";

/**
 * The dispatcher: one queue of tasks, a concurrency limit from the roster, and
 * three sources that feed it.
 *
 *   the schedule in roster.yaml          (when a time comes round)
 *   cmo/queue.json on the approved branch (rows whose dependencies are done)
 *   Slack messages in #hq and agent channels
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
          await this.approver.log(`:hourglass: Queue paused until ${new Date(Date.now() + ms).toLocaleString()}.`);
        } else {
          this.paused = false;
          setTaskStatus(t.id, "cancelled");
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
    this.pump();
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
      if (current !== "queued") continue;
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
    `Stopped runs: ${done.filter((r) => r.status === "stopped" || r.status === "error").map((r) => `${r.agent}: ${r.detail ?? ""}`).join("; ") || "none"}`,
  ].join("\n");
}
