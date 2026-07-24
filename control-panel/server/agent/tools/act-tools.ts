import { z } from "zod";
import { COMPANY_WEBSITE } from "../../paths";
import { enqueueRun } from "../../state/runs";
import type { ToolDef } from "./registry";

// ACT, low risk: auto-execute (enqueued to the worker), always logged in run_events.
export const actLowTools: ToolDef[] = [
  {
    name: "run_gtm_validate",
    description: "Parse company_specification.md via gtm.py validate; lists spec gaps. Zero cost.",
    schema: z.object({}),
    risk: "act_low",
    execute: async () => ({
      status: "queued",
      runId: enqueueRun({ skillId: "gtm", params: { command: "validate" }, trigger: "agent" }).id,
    }),
  },
  {
    name: "run_gtm_diff",
    description: "Which cached competitor pages changed since the last harvest. Zero cost, cache only.",
    schema: z.object({}),
    risk: "act_low",
    execute: async () => ({
      status: "queued",
      runId: enqueueRun({ skillId: "gtm", params: { command: "diff" }, trigger: "agent" }).id,
    }),
  },
  {
    name: "run_geo_audit_plan",
    description:
      "Print the geo-audit call matrix without spending anything (plan-only). Uses the staged smoke matrix unless told otherwise.",
    schema: z.object({
      maxCalls: z.number().int().min(1).max(40).default(6),
      matrix: z.string().optional(),
    }),
    risk: "act_low",
    execute: async ({ maxCalls, matrix }) => ({
      status: "queued",
      runId: enqueueRun({
        skillId: "geo-audit",
        params: { mode: "plan", maxCalls, matrix },
        trigger: "agent",
      }).id,
    }),
  },
  {
    name: "run_verify",
    description:
      "The hard gate: gtm.py verify on a document (untagged statistics, dangling citations, slop, style). Exits 1 on failure; a failed run IS the gate working.",
    schema: z.object({
      file: z.string().optional(),
      links: z.boolean().default(false),
    }),
    risk: "act_low",
    execute: async ({ file, links }) => ({
      status: "queued",
      runId: enqueueRun({
        skillId: "gtm",
        params: { command: "verify", file, links },
        trigger: "agent",
      }).id,
    }),
  },
];

// ACT, high impact: the policy gate intercepts these and parks an approval
// request instead of executing. They run only after CMO approval.
export const actHighTools: ToolDef[] = [
  {
    name: "run_geo_audit_live",
    description:
      "Execute a live geo-audit sweep: up to N paid LLM API calls, appends to citation-report.json. REQUIRES CMO approval.",
    schema: z.object({
      maxCalls: z.number().int().min(1).max(40).default(40),
      matrix: z.string().optional(),
      investigationId: z.number().int().optional(),
      rationale: z.string().min(20),
    }),
    risk: "act_high",
    execute: async ({ maxCalls, matrix, investigationId }) => ({
      status: "queued",
      runId: enqueueRun({
        skillId: "geo-audit",
        params: { mode: "live", maxCalls, matrix },
        trigger: "approval",
        investigationId,
      }).id,
    }),
  },
  {
    name: "run_harvest",
    description:
      "Fetch and cache competitor pages via gtm.py harvest (network fetch, content-hashed cache). REQUIRES CMO approval.",
    schema: z.object({
      pages: z.number().int().min(1).max(20).default(5),
      competitors: z.number().int().min(1).max(12).default(4),
      rationale: z.string().min(20),
    }),
    risk: "act_high",
    execute: async ({ pages, competitors }) => ({
      status: "queued",
      runId: enqueueRun({
        skillId: "gtm",
        params: { command: "harvest", pages, competitors },
        trigger: "approval",
      }).id,
    }),
  },
  {
    name: "run_brand_kit_refresh",
    description:
      "Re-extract brand-kit.json from the live website. Overwrites the committed artifact (git-revertible). REQUIRES CMO approval.",
    schema: z.object({
      url: z.string().url().default(COMPANY_WEBSITE),
      rationale: z.string().min(20),
    }),
    risk: "act_high",
    execute: async ({ url }) => ({
      status: "queued",
      runId: enqueueRun({
        skillId: "brand-kit",
        params: { url },
        trigger: "approval",
      }).id,
    }),
  },
];
