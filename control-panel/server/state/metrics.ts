import { desc, like } from "drizzle-orm";
import { db, schema } from "../db/client";
import type { PerfFlag } from "../db/schema";
import { readTargetsFile } from "./targetsFile";

export function recordMetric(
  key: string,
  value: number,
  unit?: string,
  meta?: Record<string, unknown>,
) {
  db.insert(schema.metrics)
    .values({ key, value, unit, meta, capturedAt: new Date() })
    .run();
}

// Latest row per key (metrics is an append-only time series).
export function latestMetrics(prefix?: string) {
  const rows = prefix
    ? db
        .select()
        .from(schema.metrics)
        .where(like(schema.metrics.key, `${prefix}%`))
        .orderBy(desc(schema.metrics.capturedAt), desc(schema.metrics.id))
        .all()
    : db
        .select()
        .from(schema.metrics)
        .orderBy(desc(schema.metrics.capturedAt), desc(schema.metrics.id))
        .all();
  const byKey = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!byKey.has(r.key)) byKey.set(r.key, r);
  return [...byKey.values()];
}

export function metricSeries(prefix: string, engine?: string, limit = 200) {
  const key = engine ? `${prefix}.${engine}` : prefix;
  return db
    .select()
    .from(schema.metrics)
    .where(like(schema.metrics.key, `${key}%`))
    .orderBy(desc(schema.metrics.capturedAt), desc(schema.metrics.id))
    .limit(limit)
    .all()
    .reverse();
}

export function getTargets() {
  return db.select().from(schema.targets).all();
}

// Performance flag derivation: a pure function of metric vs target. Targets and the
// watch band both come from the shared kpi-targets.json, so these flags are
// definitionally the same ones the cmo skill computes. No target defined means no
// verdict to give: say so rather than defaulting to green.
export function flagFor(
  value: number,
  t?: { target: number; direction: "gte" | "lte" },
): PerfFlag {
  if (!t) return "no_target";
  const met = t.direction === "gte" ? value >= t.target : value <= t.target;
  if (met) return "target_met";
  const denom = Math.abs(t.target) || 1;
  const near = Math.abs(value - t.target) / denom <= readTargetsFile().watchBand;
  return near ? "watch" : "alert";
}
