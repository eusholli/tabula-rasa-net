import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// The agent harness switch, as the team runtime wrote it (control-panel/team/harness-setting.ts).
// Read-only: the panel holds no key and asks no provider, so OpenRouter's catalogue reaches it only
// through this file. The shape is copied, not imported, because the panel does not build the runtime.
// It holds enums, numbers, times and the catalogue's model slugs and names; every sentence the Ops
// page shows is its own fixed copy, keyed by the enums.

export type HarnessName = "claude-code" | "strands";
export type HarnessEffective = "on" | "off" | "nokey" | "nocredit";
export type ChangeResult = "ok" | "not-approver" | "unknown-model" | "no-key" | "bad-request";

export interface CatalogueModel {
  id: string;
  name: string;
  inPerM: number;
  outPerM: number;
  context: number | null;
}

export interface BenchRow {
  model: string;
  harness: HarnessName;
  truthPassRate: number | null;
  depthShare: number | null;
  judgeWinRate: number | null;
  medianCostUsd: number | null;
  runs: number;
  date: string;
}

export interface HarnessStatus {
  updatedAt: string;
  setting: { harness: HarnessName; model: string; source: "panel" | "env"; at: string | null };
  effective: HarnessEffective;
  openrouterKey: boolean;
  skills: string[];
  lastChange: { at: string; result: ChangeResult; id?: string } | null;
  models: CatalogueModel[];
  bench: BenchRow[];
}

/** Ten minutes: two of the runtime's five-minute writes missed. */
const STALE_MS = 10 * 60_000;

/** Null when the runtime has not written the file yet. */
export function readHarness(now = Date.now()): (HarnessStatus & { stale: boolean }) | null {
  let s: HarnessStatus;
  try {
    s = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(paths.teamStatus, "harness.json"), "utf8")) as HarnessStatus;
  } catch {
    return null;
  }
  if (!s || typeof s !== "object" || !s.setting || !s.effective) return null;
  return { ...s, models: Array.isArray(s.models) ? s.models : [], bench: Array.isArray(s.bench) ? s.bench : [], stale: !(now - Date.parse(s.updatedAt) < STALE_MS) };
}
