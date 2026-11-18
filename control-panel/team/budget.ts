import path from "node:path";
import { readRuns, type RunRecord } from "./state.ts";
import { STATUS_DIR, writeJson } from "./status.ts";

/**
 * Spend by person: step one of per-person daily budgets. It reads the run log, where every run
 * names who its cost belongs to (`requester`, from payerOf in runner.ts), and writes the sums for
 * the Ops page. It decides nothing and gates nothing yet.
 *
 * A run logs several lines (started, finished, landed); each carries the cost of that run so far,
 * never a resumed session's total (runner.ts), so a run counts once at its highest figure. Runs
 * logged before `requester` existed count as "unknown". The day is the runtime host's local day
 * until the roster sets a company timezone.
 */

export const PEOPLE_SPEND_FILE = () => path.join(STATUS_DIR, "people-spend.json");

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

/** Local midnight of the day holding `now`. */
export function dayStartOf(now: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Each run's cost once, at the highest figure any of its lines carries. */
function perRun(runs: RunRecord[]): Map<string, { who: string; cost: number; at: string }> {
  const out = new Map<string, { who: string; cost: number; at: string }>();
  for (const r of runs) {
    const had = out.get(r.runId);
    const who = r.requester ?? had?.who ?? "unknown";
    const cost = Math.max(had?.cost ?? 0, r.costUsd ?? 0);
    const at = had && had.at > r.at ? had.at : r.at;
    out.set(r.runId, { who: had?.who && had.who !== "unknown" ? had.who : who, cost, at });
  }
  return out;
}

export function spendByPerson(runs: RunRecord[], now = Date.now()): PeopleSpendFile {
  const dayStart = dayStartOf(now);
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
  const round = (n: number) => Math.round(n * 10_000) / 10_000;
  return {
    updatedAt: new Date(now).toISOString(),
    dayStart: new Date(dayStart).toISOString(),
    people: [...people.values()].map((p) => ({ ...p, today: round(p.today), week: round(p.week) })).sort((a, b) => b.today - a.today || b.week - a.week),
  };
}

/** Writes the Ops page's file from the last eight days of the run log. Never throws. */
export function writePeopleSpend(now = Date.now()): void {
  try {
    writeJson(PEOPLE_SPEND_FILE(), spendByPerson(readRuns(now - 8 * 24 * 3_600_000), now));
  } catch (e) {
    console.log(`[team] could not write spend by person: ${(e as Error).message}`);
  }
}
