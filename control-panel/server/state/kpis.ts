import fs from "node:fs";
import { paths } from "../paths";
import type { PerfFlag } from "../db/schema";
import { flagFor, getTargets, latestMetrics } from "./metrics";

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

const KPI_LABELS: Record<string, string> = {
  "geo.citation_rate.overall": "GEO citation rate",
  "geo.citation_rate.openai": "Citation rate: OpenAI",
  "geo.citation_rate.anthropic": "Citation rate: Anthropic",
  "geo.citation_rate.google": "Citation rate: Gemini",
  "geo.citation_rate.perplexity": "Citation rate: Perplexity",
  "geo.brand_mention_rate.overall": "Brand mention rate",
};

function freshnessKpi(key: string, label: string, file: string): Kpi {
  const days = fs.existsSync(file)
    ? Math.floor((Date.now() - fs.statSync(file).mtimeMs) / 86_400_000)
    : 9999;
  const flag: PerfFlag = days <= 30 ? "on_track" : days <= 90 ? "watch" : "alert";
  return { key, label, display: `${days}d`, value: days, unit: "days", flag };
}

export function computeKpis(): Kpi[] {
  const tmap = new Map(getTargets().map((t) => [t.key, t]));
  const kpis: Kpi[] = [];

  for (const m of latestMetrics("geo.")) {
    const t = tmap.get(m.key);
    kpis.push({
      key: m.key,
      label: KPI_LABELS[m.key] ?? m.key,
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
