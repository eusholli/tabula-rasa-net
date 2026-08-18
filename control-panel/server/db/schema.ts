import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// no_target is not a performance verdict, it is the absence of one: the metric was
// imported but kpi-targets.json defines no target for it. It exists so a definition
// gap reads as a gap instead of as green -- a metric silently flagged "on track"
// because nobody set a target is how a real alert stays hidden.
export const PERF_FLAGS = ["on_track", "watch", "alert", "target_met", "no_target"] as const;
export type PerfFlag = (typeof PERF_FLAGS)[number];

// Read-only status dashboard: the DB holds only a rebuildable projection of the
// repo artifacts. metrics is an append-only time series written solely by the
// artifact sync (server/skills/import.ts); targets is seeded from the shared
// research/<slug>/kpi-targets.json. Deleting data/control.db and re-running
// migrate + seed + sync must reproduce the whole dashboard.
export const metrics = sqliteTable(
  "metrics",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    key: text("key").notNull(), // "geo.citation_rate.openai"
    value: real("value").notNull(),
    unit: text("unit"),
    capturedAt: integer("captured_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
    meta: text("meta", { mode: "json" }).$type<Record<string, unknown>>(),
  },
  (t) => [index("metrics_key_idx").on(t.key, t.capturedAt)],
);

export const targets = sqliteTable("targets", {
  key: text("key").primaryKey(), // matches metrics.key
  label: text("label"),
  target: real("target").notNull(),
  direction: text("direction").notNull().default("gte").$type<"gte" | "lte">(),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});
