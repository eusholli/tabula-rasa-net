import { desc, eq } from "drizzle-orm";
import { db, schema } from "../db/client";
import type { ActionStatus, RiskTier } from "../db/schema";
import { emitBus } from "./events";

export function proposeAction(input: {
  source: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  title: string;
  rationale: string;
  riskTier: RiskTier;
  evidence?: string[];
}) {
  const row = db
    .insert(schema.actionItems)
    .values({
      source: input.source,
      toolName: input.toolName,
      toolArgs: input.toolArgs,
      title: input.title,
      rationale: input.rationale,
      riskTier: input.riskTier,
      evidence: input.evidence ?? [],
      status: "proposed",
      createdAt: new Date(),
    })
    .returning()
    .get();
  emitBus({ kind: "approval_requested", actionItemId: row.id });
  return row;
}

export function listActions(status?: ActionStatus, limit = 50) {
  if (status) {
    return db
      .select()
      .from(schema.actionItems)
      .where(eq(schema.actionItems.status, status))
      .orderBy(desc(schema.actionItems.id))
      .limit(limit)
      .all();
  }
  return db
    .select()
    .from(schema.actionItems)
    .orderBy(desc(schema.actionItems.id))
    .limit(limit)
    .all();
}

export function getAction(id: number) {
  return db.select().from(schema.actionItems).where(eq(schema.actionItems.id, id)).get();
}

function setActionStatus(
  id: number,
  status: ActionStatus,
  patch: Partial<typeof schema.actionItems.$inferInsert> = {},
) {
  db.update(schema.actionItems)
    .set({ status, ...patch })
    .where(eq(schema.actionItems.id, id))
    .run();
  emitBus({ kind: "action_updated", actionItemId: id, status });
}

export function decideAction(
  id: number,
  decision: "approved" | "rejected",
  note?: string,
  decidedBy = "cmo",
) {
  setActionStatus(id, decision, {
    decidedAt: new Date(),
    decidedBy,
    decisionNote: note ?? null,
  });
}

export function linkRun(id: number, runId: number) {
  setActionStatus(id, "executing", { runId });
}

export function settleAction(id: number, ok: boolean, result?: Record<string, unknown>) {
  setActionStatus(id, ok ? "executed" : "failed", { result: result ?? null });
}
