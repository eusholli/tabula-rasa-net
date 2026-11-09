import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// What paid work has spent, as the team runtime wrote it (control-panel/team/credit.ts). Read-only:
// the panel holds no key and asks no provider, so this file is the only place the figures come from.
// The shape is copied, not imported, because the panel does not build the runtime. It holds numbers,
// an enum and times; every word the badge shows is the badge's own fixed copy.

export type SpendState = "ok" | "low" | "fallback" | "stopped";

export interface SpendFile {
  updatedAt: string;
  checkedAt: string | null;
  route: "openrouter" | "fallback" | "direct" | "none";
  period: { spent: number; limit: number | null; interval: "daily" | "weekly" | "monthly" | null; resetsAt: string } | null;
  today: { spent: number; cap: number; resetsAt: string };
  perRunCap: number;
  fallback: { available: boolean; active: boolean; spent: number; cap: number };
  inUse: boolean;
  planBackAt: string | null;
  state: SpendState;
  stoppedReason: "period" | "daily" | "backup" | null;
  resumesAt: string | null;
}

export interface Spend extends SpendFile {
  /** The figures are older than STALE_MS: the runtime is down, or the key could not be read. */
  stale: boolean;
  /** When the figures were last true. */
  asOf: string;
}

/** Five-minute reads, so three missed in a row. */
const STALE_MS = 15 * 60_000;

/** Null when there is nothing to show: no file yet, or no paid key at all. */
export function readSpend(now = Date.now()): Spend | null {
  let s: SpendFile;
  try {
    s = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(paths.teamStatus, "spend.json"), "utf8")) as SpendFile;
  } catch {
    return null;
  }
  if (!s || typeof s !== "object" || !s.route || s.route === "none" || !s.today) return null;
  // The week's figure comes from the key's last read, so that read's age is the figure's age.
  const asOf = s.period && s.checkedAt ? s.checkedAt : s.updatedAt;
  const ages = [s.updatedAt, s.period ? (s.checkedAt ?? s.updatedAt) : s.updatedAt].map((t) => now - Date.parse(t));
  return { ...s, asOf, stale: ages.some((a) => !(a < STALE_MS)) };
}
