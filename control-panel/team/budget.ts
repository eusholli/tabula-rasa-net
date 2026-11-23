import fs from "node:fs";
import path from "node:path";
import type { ReplyTarget } from "./approver.ts";
import { DATA_DIR } from "./config.ts";
import { DEFAULT_TIMEZONE } from "./roster.ts";
import type { Task } from "./runner.ts";
import { readRuns, type RunRecord } from "./state.ts";
import { STATUS_DIR, writeJson } from "./status.ts";

/**
 * Per-person daily budgets (agent-team.md, "Budgets"). Each person's model cost today, at each
 * run's logged `costUsd` whoever paid, against the budget set for them on the Admin page; scheduled
 * jobs and work nobody asked for draw on the team's own budget. Under it, work runs freely. Over
 * it, the person's next turn waits for an approver to grant more for the day (team.ts).
 *
 * A run logs several lines (started, finished, landed); each carries the cost of that run so far,
 * never a resumed session's total (runner.ts), so a run counts once at its highest figure. Runs
 * logged before `requester` existed count as "unknown". The day starts at midnight in the
 * roster's timezone, America/Los_Angeles unless it names another.
 *
 * Three files: the settings (`budgets.json`, written only by the runtime, from an approver's change
 * on Admin), the day's state (`budget-state.json`: grants, open requests and the messages they keep,
 * so all of it survives a restart), and the numbers the panel reads (`status/budget.json`).
 */

export const PEOPLE_SPEND_FILE = () => path.join(STATUS_DIR, "people-spend.json");
export const BUDGET_STATUS_FILE = () => path.join(STATUS_DIR, "budget.json");
export const SETTINGS_FILE = () => path.join(DATA_DIR, "budgets.json");
export const STATE_FILE = () => path.join(DATA_DIR, "budget-state.json");

/** Who pays for scheduled jobs and work nobody asked for: the team's own budget. */
export const TEAM = "schedule";

let zone = DEFAULT_TIMEZONE;
/** Set once from the roster at startup. */
export function setTimezone(tz: string | undefined): void {
  zone = tz || DEFAULT_TIMEZONE;
}
export const timezone = (): string => zone;

// ---- the day --------------------------------------------------------------------------

function wall(t: number, tz: string): { y: number; m: number; d: number; h: number; mi: number; s: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t));
  const g = (k: string) => Number(parts.find((p) => p.type === k)?.value ?? 0);
  return { y: g("year"), m: g("month"), d: g("day"), h: g("hour") % 24, mi: g("minute"), s: g("second") };
}

/** How far the zone's clock is ahead of UTC at `t`, in ms. */
function offset(t: number, tz: string): number {
  const w = wall(t, tz);
  return Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s) - Math.floor(t / 1000) * 1000;
}

/** Midnight, in the zone, of the day holding `now`, as epoch ms. Right across a clock change. */
export function dayStartOf(now: number, tz = zone): number {
  const w = wall(now, tz);
  const midnight = Date.UTC(w.y, w.m - 1, w.d);
  const first = midnight - offset(midnight, tz);
  return midnight - offset(first, tz);
}

/** The next midnight in the zone: when today's budgets and grants end. */
export function nextDayStart(now: number, tz = zone): number {
  return dayStartOf(dayStartOf(now, tz) + 36 * 3_600_000, tz);
}

/** The zone's date holding `now`, "2026-11-18". */
export function dayKey(now: number, tz = zone): string {
  const w = wall(now, tz);
  return `${w.y}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
}

// ---- spend ----------------------------------------------------------------------------

export interface PersonSpend {
  /** An email, "slack:<id>", "schedule", or "unknown" for runs logged before the field. */
  who: string;
  today: number;
  week: number;
  runsToday: number;
  lastAt: string;
}

export interface PeopleSpendFile {
  updatedAt: string;
  /** When "today" began, as an ISO time. */
  dayStart: string;
  people: PersonSpend[];
}

/** One spelling per payer: emails in lower case; a "slack:<id>" keeps its case, which the id needs. */
export const whoKey = (who: string): string => (who.includes("@") ? who.toLowerCase() : who);

/** Each run's cost once, at the highest figure any of its lines carries. */
export function perRun(runs: RunRecord[]): Map<string, { who: string; cost: number; at: string }> {
  const out = new Map<string, { who: string; cost: number; at: string }>();
  for (const r of runs) {
    const had = out.get(r.runId);
    const who = whoKey(r.requester ?? had?.who ?? "unknown");
    const cost = Math.max(had?.cost ?? 0, r.costUsd ?? 0);
    const at = had && had.at > r.at ? had.at : r.at;
    out.set(r.runId, { who: had?.who && had.who !== "unknown" ? had.who : who, cost, at });
  }
  return out;
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

export function spendByPerson(runs: RunRecord[], now = Date.now(), tz = zone): PeopleSpendFile {
  const dayStart = dayStartOf(now, tz);
  const weekStart = now - 7 * 24 * 3_600_000;
  const people = new Map<string, PersonSpend>();
  for (const run of perRun(runs).values()) {
    const at = Date.parse(run.at);
    if (at < weekStart) continue;
    const p = people.get(run.who) ?? { who: run.who, today: 0, week: 0, runsToday: 0, lastAt: run.at };
    p.week += run.cost;
    if (at >= dayStart) {
      p.today += run.cost;
      p.runsToday++;
    }
    if (run.at > p.lastAt) p.lastAt = run.at;
    people.set(run.who, p);
  }
  return {
    updatedAt: new Date(now).toISOString(),
    dayStart: new Date(dayStart).toISOString(),
    people: [...people.values()].map((p) => ({ ...p, today: round(p.today), week: round(p.week) })).sort((a, b) => b.today - a.today || b.week - a.week),
  };
}

/** One person's model cost since today's midnight in the zone. */
export function spentToday(who: string, now = Date.now()): number {
  const start = dayStartOf(now);
  let sum = 0;
  for (const r of perRun(readRuns(start)).values()) if (r.who === who && Date.parse(r.at) >= start) sum += r.cost;
  return round(sum);
}

// ---- settings -------------------------------------------------------------------------

export interface BudgetSettings {
  /** Each person's daily budget unless they have a line of their own. */
  defaultUsd: number;
  /** The team's own daily budget, for scheduled jobs and work nobody asked for. */
  teamUsd: number;
  /** A line per email: an amount, or null for no limit. An approver without one has no limit. */
  people: Record<string, number | null>;
  updatedAt?: string;
  by?: string;
}

export const DEFAULT_SETTINGS: BudgetSettings = { defaultUsd: 10, teamUsd: 10, people: {} };

export function readSettings(): BudgetSettings {
  try {
    const s = JSON.parse(fs.readFileSync(SETTINGS_FILE(), "utf8")) as Partial<BudgetSettings>;
    const usd = (n: unknown, d: number) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : d);
    const people: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(s.people ?? {})) if (v === null || (typeof v === "number" && v >= 0)) people[k.toLowerCase()] = v;
    return { defaultUsd: usd(s.defaultUsd, DEFAULT_SETTINGS.defaultUsd), teamUsd: usd(s.teamUsd, DEFAULT_SETTINGS.teamUsd), people, updatedAt: s.updatedAt, by: s.by };
  } catch {
    return { ...DEFAULT_SETTINGS, people: {} };
  }
}

export function writeSettings(s: BudgetSettings): void {
  writeJson(SETTINGS_FILE(), s);
}

// ---- the day's state ------------------------------------------------------------------

/** A person over budget, asking an approver for more. One per person per day. */
export interface BudgetAsk {
  /** The card's id. */
  id: string;
  status: "open" | "refused";
  at: string;
  /** What they had spent and could spend when they asked. */
  spent: number;
  limit: number;
  /** The messages that hit the limit, one per conversation, run on a grant. */
  kept: Task[];
  by?: string;
  reason?: string;
}

export interface BudgetState {
  day: string;
  /** Extra granted today, per person. */
  grants: Record<string, number>;
  asks: Record<string, BudgetAsk>;
  /** Who has been told they are near today's budget. */
  warned: string[];
  /** The team budget ran out today and #team-log was told. */
  teamOut?: boolean;
  /** Scheduled jobs that met the team's budget: they run after the reset, or on a top-up. */
  teamKept?: Task[];
}

const empty = (day: string): BudgetState => ({ day, grants: {}, asks: {}, warned: [] });

/** The state as stored, whatever its day: the reset (team.ts) reads yesterday's before clearing it. */
export function readStateRaw(): BudgetState | null {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE(), "utf8")) as BudgetState;
    return { ...empty(s.day), ...s };
  } catch {
    return null;
  }
}

/** Today's state: a file from an earlier day reads as a fresh day. */
export function readState(now = Date.now()): BudgetState {
  const day = dayKey(now);
  const s = readStateRaw();
  return s && s.day === day ? s : empty(day);
}

export function writeState(s: BudgetState): void {
  writeJson(STATE_FILE(), s);
}

/** Changes today's state in one read and write. */
export function changeState<T>(fn: (s: BudgetState) => T, now = Date.now()): T {
  const s = readState(now);
  const out = fn(s);
  writeState(s);
  return out;
}

/**
 * What `who` may spend today: their line on Admin, else the default (the team's budget for the team),
 * plus what approvers granted. Infinity for no limit: an approver without a line of their own.
 */
export function limitOf(who: string, approver: boolean, settings: BudgetSettings, state: BudgetState): number {
  const own = who === TEAM ? settings.teamUsd : who in settings.people ? settings.people[who] : approver ? null : settings.defaultUsd;
  if (own === null || own === undefined) return Infinity;
  return round(own + (state.grants[who] ?? 0));
}

// ---- what the panel reads -------------------------------------------------------------

export interface BudgetStatusFile {
  /** Budgets are enforced: the roster names an approver and the surface can raise a budget card. */
  on: boolean;
  updatedAt: string;
  timezone: string;
  dayStart: string;
  resetsAt: string;
  defaultUsd: number;
  teamUsd: number;
  /** Each person seen in the last 30 days, the team, and anyone with a line of their own. */
  people: {
    who: string;
    spent: number;
    /** Null for no limit. */
    limit: number | null;
    granted: number;
    /** Their own line on Admin, when they have one (null: no limit). */
    own?: number | null;
    approver: boolean;
    asking: "open" | "refused" | null;
  }[];
}

export function budgetStatus(runs: RunRecord[], approves: (who: string) => boolean, now = Date.now(), on = false): BudgetStatusFile {
  const settings = readSettings();
  const state = readState(now);
  const spend = spendByPerson(runs, now);
  const today = new Map(spend.people.map((p) => [p.who, p.today]));
  const seen = new Set<string>([TEAM, ...Object.keys(settings.people), ...[...perRun(runs).values()].map((r) => r.who)]);
  seen.delete("unknown");
  const people = [...seen].map((who) => {
    const approver = who !== TEAM && approves(who);
    const limit = limitOf(who, approver, settings, state);
    return {
      who,
      spent: today.get(who) ?? 0,
      limit: Number.isFinite(limit) ? limit : null,
      granted: state.grants[who] ?? 0,
      ...(who in settings.people ? { own: settings.people[who] } : {}),
      approver,
      asking: state.asks[who]?.status ?? null,
    };
  });
  people.sort((a, b) => (a.who === TEAM ? -1 : b.who === TEAM ? 1 : b.spent - a.spent || a.who.localeCompare(b.who)));
  return {
    on,
    updatedAt: new Date(now).toISOString(),
    timezone: zone,
    dayStart: new Date(dayStartOf(now)).toISOString(),
    resetsAt: new Date(nextDayStart(now)).toISOString(),
    defaultUsd: settings.defaultUsd,
    teamUsd: settings.teamUsd,
    people,
  };
}

/** Writes the Admin page's files from the run log. Never throws. */
export function writePeopleSpend(now = Date.now(), approves: (who: string) => boolean = () => false, on = false): void {
  try {
    writeJson(PEOPLE_SPEND_FILE(), spendByPerson(readRuns(now - 8 * 24 * 3_600_000), now));
    writeJson(BUDGET_STATUS_FILE(), budgetStatus(readRuns(now - 30 * 24 * 3_600_000), approves, now, on));
  } catch (e) {
    console.log(`[team] could not write spend by person: ${(e as Error).message}`);
  }
}

/** A dollar figure as the user reads it: "$8.10". */
export const usd = (n: number): string => `$${n.toFixed(2)}`;

/** Where a kept message's answer goes, for telling it what was decided. */
export const threadsOf = (a: BudgetAsk): ReplyTarget[] => a.kept.map((t) => t.replyTo).filter((r): r is ReplyTarget => !!r);
