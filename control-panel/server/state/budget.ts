import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// The daily budgets, as the team runtime wrote them (control-panel/team/budget.ts, "budget.json").
// Numbers, emails and times only; every sentence a page shows is its own fixed copy. The full file
// names people by email, so only the operator's Ops page reads it whole; the header's chip reads
// one row, the viewer's own (`mine`). The shape is copied, not imported: the panel does not build
// the runtime.

export interface BudgetRow {
  /** An email, "slack:<id>", or "schedule" for the team's own budget. */
  who: string;
  spent: number;
  /** Null for no limit. */
  limit: number | null;
  granted: number;
  /** Their own line, when they have one (null: no limit). */
  own?: number | null;
  approver: boolean;
  asking: "open" | "refused" | null;
}

export interface BudgetStatus {
  /** Budgets are enforced (the roster names an approver). */
  on: boolean;
  updatedAt: string;
  timezone: string;
  dayStart: string;
  resetsAt: string;
  defaultUsd: number;
  teamUsd: number;
  people: BudgetRow[];
}

/** Null when the runtime has not written the file, or budgets are off (no approvers). */
export function readBudget(): BudgetStatus | null {
  try {
    const f = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(paths.teamStatus, "budget.json"), "utf8")) as BudgetStatus;
    return f && Array.isArray(f.people) ? f : null;
  } catch {
    return null;
  }
}

/**
 * The viewer's own figures for today, or null when budgets are off. Someone with no run yet has
 * spent nothing against the default, or against no limit if they approve.
 */
export function mine(email: string | null, approves: boolean): { spent: number; limit: number | null; resetsAt: string } | null {
  if (!email) return null;
  const b = readBudget();
  if (!b?.on) return null;
  const who = email.toLowerCase();
  const row = b.people.find((p) => p.who === who);
  if (row) return { spent: row.spent, limit: row.limit, resetsAt: b.resetsAt };
  return { spent: 0, limit: approves ? null : b.defaultUsd, resetsAt: b.resetsAt };
}
