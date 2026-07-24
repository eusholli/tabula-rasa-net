import { desc, like } from "drizzle-orm";
import { db, schema } from "../db/client";
import type { PerfFlag } from "../db/schema";

export function recordMetric(
  runId: number | null,
  key: string,
  value: number,
  unit?: string,
  meta?: Record<string, unknown>,
) {
  db.insert(schema.metrics)
    .values({ runId, key, value, unit, meta, capturedAt: new Date() })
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

// Performance flag derivation: the second status axis. Execution state lives on
// runs; flags live here and are pure functions of metric vs target.
export function flagFor(
  value: number,
  t?: { target: number; direction: "gte" | "lte" },
): PerfFlag {
  if (!t) return "on_track";
  const met = t.direction === "gte" ? value >= t.target : value <= t.target;
  if (met) return "target_met";
  const denom = Math.abs(t.target) || 1;
  const near = Math.abs(value - t.target) / denom <= 0.15;
  return near ? "watch" : "alert";
}
