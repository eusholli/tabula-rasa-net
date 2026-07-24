import { z } from "zod";
import { listActions } from "../../state/actions";
import { computeKpis } from "../../state/kpis";
import { metricSeries } from "../../state/metrics";
import { getRun, listRuns } from "../../state/runs";
import { listRunEvents } from "../../state/runEvents";
import type { ToolDef } from "./registry";
import { getStrategySummary } from "./strategy";

const runView = (r: ReturnType<typeof getRun>) =>
  r && {
    id: r.id,
    skillId: r.skillId,
    status: r.status,
    trigger: r.trigger,
    params: r.params,
    createdAt: r.createdAt,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    error: r.error,
  };

// READ tools: auto-execute, no side effects.
export const readTools: ToolDef[] = [
  {
    name: "get_kpi_dashboard",
    description:
      "Current KPI values with performance flags (on_track / watch / alert / target_met) and pending approval count. This is what the CMO sees on the overview page.",
    schema: z.object({}),
    risk: "read",
    execute: async () => ({
      kpis: computeKpis(),
      pendingApprovals: listActions("proposed").length,
    }),
  },
  {
    name: "get_citation_trends",
    description:
      "GEO citation-rate time series per LLM engine, from past geo-audit runs. Trend claims need at least 3 runs of the frozen query spine; a single-run shift is sampling noise.",
    schema: z.object({
      engine: z.enum(["anthropic", "openai", "google", "perplexity"]).optional(),
    }),
    risk: "read",
    execute: async ({ engine }) => ({
      series: metricSeries("geo.citation_rate", engine).map((m) => ({
        key: m.key,
        value: m.value,
        capturedAt: m.capturedAt,
        meta: m.meta,
      })),
    }),
  },
  {
    name: "list_runs",
    description:
      "Recent skill runs with execution status (queued / running / completed / failed / blocked).",
    schema: z.object({
      status: z
        .enum(["queued", "running", "awaiting_approval", "blocked", "completed", "failed"])
        .optional(),
      limit: z.number().int().min(1).max(50).default(20),
    }),
    risk: "read",
    execute: async ({ status, limit }) => ({
      runs: listRuns({ status, limit }).map(runView),
    }),
  },
  {
    name: "get_run_digest",
    description: "One run in detail: status, error, bounded output digest and the last log events.",
    schema: z.object({ runId: z.number().int() }),
    risk: "read",
    execute: async ({ runId }) => ({
      run: runView(getRun(runId)),
      digest: getRun(runId)?.digest ?? null,
      events: listRunEvents(runId, 30),
    }),
  },
  {
    name: "get_strategy_summary",
    description: "Headings and excerpt of strategy.md, the committed market strategy and decision of record.",
    schema: z.object({}),
    risk: "read",
    execute: async () => getStrategySummary(),
  },
  {
    name: "get_action_items",
    description: "Agent/system recommendations and their HITL status (proposed / approved / rejected / executing / executed / failed).",
    schema: z.object({
      status: z
        .enum(["proposed", "approved", "rejected", "executing", "executed", "failed"])
        .optional(),
    }),
    risk: "read",
    execute: async ({ status }) => ({ actions: listActions(status) }),
  },
];
