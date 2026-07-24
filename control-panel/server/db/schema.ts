import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const RUN_STATUSES = [
  "queued",
  "running",
  "awaiting_approval",
  "blocked",
  "completed",
  "failed",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const PERF_FLAGS = ["on_track", "watch", "alert", "target_met"] as const;
export type PerfFlag = (typeof PERF_FLAGS)[number];

export const ACTION_STATUSES = [
  "proposed",
  "approved",
  "rejected",
  "executing",
  "executed",
  "failed",
] as const;
export type ActionStatus = (typeof ACTION_STATUSES)[number];

export const RISK_TIERS = ["read", "act_low", "act_high"] as const;
export type RiskTier = (typeof RISK_TIERS)[number];

export const skills = sqliteTable("skills", {
  id: text("id").primaryKey(), // "geo-audit", "gtm", ...
  name: text("name").notNull(),
  adapter: text("adapter").notNull().default("none"), // key in server/skills/adapters
  description: text("description"),
});

export const investigations = sqliteTable("investigations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  kind: text("kind").notNull(), // geo_sweep | content_gap | brand_refresh | general
  hypothesis: text("hypothesis"),
  status: text("status").notNull().default("open"), // open | concluded | abandoned
  openedBy: text("opened_by").notNull().default("user"), // user | agent
  openedAt: integer("opened_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
  closedAt: integer("closed_at", { mode: "timestamp" }),
  summary: text("summary"),
});

export const runs = sqliteTable(
  "runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    skillId: text("skill_id")
      .notNull()
      .references(() => skills.id),
    investigationId: integer("investigation_id").references(() => investigations.id),
    status: text("status").notNull().default("queued").$type<RunStatus>(),
    trigger: text("trigger").notNull().default("manual"), // manual | agent | approval
    params: text("params", { mode: "json" }).$type<Record<string, unknown>>(),
    startedAt: integer("started_at", { mode: "timestamp" }),
    endedAt: integer("ended_at", { mode: "timestamp" }),
    exitCode: integer("exit_code"),
    digest: text("digest"), // bounded stdout/stderr tail from the script
    artifacts: text("artifacts", { mode: "json" }).$type<string[]>(),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("runs_status_idx").on(t.status), index("runs_skill_idx").on(t.skillId)],
);

export const runEvents = sqliteTable(
  "run_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id")
      .notNull()
      .references(() => runs.id),
    ts: integer("ts", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
    level: text("level").notNull().default("info"),
    message: text("message").notNull(),
  },
  (t) => [index("run_events_run_idx").on(t.runId, t.id)],
);

export const metrics = sqliteTable(
  "metrics",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id").references(() => runs.id),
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
  target: real("target").notNull(),
  direction: text("direction").notNull().default("gte").$type<"gte" | "lte">(),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const actionItems = sqliteTable(
  "action_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    source: text("source").notNull().default("agent"), // agent | system
    title: text("title").notNull(),
    rationale: text("rationale").notNull(),
    evidence: text("evidence", { mode: "json" }).$type<string[]>(),
    riskTier: text("risk_tier").notNull().default("act_high").$type<RiskTier>(),
    status: text("status").notNull().default("proposed").$type<ActionStatus>(),
    toolName: text("tool_name").notNull(),
    toolArgs: text("tool_args", { mode: "json" }).$type<Record<string, unknown>>(),
    runId: integer("run_id").references(() => runs.id), // set when executed
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
    decidedAt: integer("decided_at", { mode: "timestamp" }),
    decidedBy: text("decided_by"),
    decisionNote: text("decision_note"),
    result: text("result", { mode: "json" }).$type<Record<string, unknown>>(),
  },
  (t) => [index("action_items_status_idx").on(t.status)],
);

// Chat persistence is UI memory only. Dashboard widgets never read these tables;
// all deterministic state lives in the tables above.
export const agentThreads = sqliteTable("agent_threads", {
  id: text("id").primaryKey(),
  title: text("title"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const agentMessages = sqliteTable(
  "agent_messages",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => agentThreads.id),
    role: text("role").notNull(),
    parts: text("parts", { mode: "json" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("agent_messages_thread_idx").on(t.threadId)],
);
