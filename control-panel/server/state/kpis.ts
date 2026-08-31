import fs from "node:fs";
import { paths } from "../paths";
import type { PerfFlag } from "../db/schema";
import { flagFor, getTargets, latestMetrics } from "./metrics";
import { readTargetsFile } from "./targetsFile";

export interface Kpi {
  key: string;
  label: string;
  display: string;
  value: number;
  unit?: string;
  flag: PerfFlag;
  target?: number;
  capturedAt?: string;
}

// Freshness bands come from the shared kpi-targets.json (fallback 30/90) so the
// dashboard and the cmo skill age spec/strategy identically.
function freshnessKpi(key: string, label: string, file: string): Kpi {
  const { freshDays } = readTargetsFile();
  const days = fs.existsSync(file)
    ? Math.floor((Date.now() - fs.statSync(file).mtimeMs) / 86_400_000)
    : 9999;
  const flag: PerfFlag =
    days <= freshDays.onTrack ? "on_track" : days <= freshDays.watch ? "watch" : "alert";
  return { key, label, display: `${days}d`, value: days, unit: "days", flag };
}

export function computeKpis(): Kpi[] {
  const tmap = new Map(getTargets().map((t) => [t.key, t]));
  const kpis: Kpi[] = [];

  for (const m of [...latestMetrics("geo."), ...latestMetrics("spec."), ...latestMetrics("strategy.")]) {
    const t = tmap.get(m.key);
    kpis.push({
      key: m.key,
      label: t?.label ?? m.key,
      display: m.unit === "ratio" ? `${(m.value * 100).toFixed(0)}%` : String(m.value),
      value: m.value,
      unit: m.unit ?? undefined,
      flag: flagFor(m.value, t),
      target: t?.target,
      capturedAt: m.capturedAt.toISOString(),
    });
  }

  kpis.push(freshnessKpi("freshness.spec", "Spec freshness", paths.spec));
  kpis.push(freshnessKpi("freshness.strategy", "Strategy freshness", paths.strategy));
  return kpis;
}
