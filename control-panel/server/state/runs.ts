import { desc, eq } from "drizzle-orm";
import { db, schema } from "../db/client";
import type { RunStatus } from "../db/schema";
import { emitBus } from "./events";
import { appendRunEvent } from "./runEvents";

export function enqueueRun(input: {
  skillId: string;
  params?: Record<string, unknown>;
  trigger: string;
  investigationId?: number;
}) {
  const row = db
    .insert(schema.runs)
    .values({
      skillId: input.skillId,
      params: input.params ?? {},
      trigger: input.trigger,
      investigationId: input.investigationId ?? null,
      status: "queued",
      createdAt: new Date(),
    })
    .returning()
    .get();
  appendRunEvent(row.id, `run queued (trigger: ${input.trigger})`);
  emitBus({ kind: "run_status", runId: row.id, status: "queued" });
  return row;
}

export function listRuns(opts: { status?: RunStatus; limit?: number } = {}) {
  const limit = opts.limit ?? 50;
  if (opts.status) {
    return db
      .select()
      .from(schema.runs)
      .where(eq(schema.runs.status, opts.status))
      .orderBy(desc(schema.runs.id))
      .limit(limit)
      .all();
  }
  return db.select().from(schema.runs).orderBy(desc(schema.runs.id)).limit(limit).all();
}

export function getRun(id: number) {
  return db.select().from(schema.runs).where(eq(schema.runs.id, id)).get();
}

export function lastRunPerSkill() {
  const all = db.select().from(schema.runs).orderBy(desc(schema.runs.id)).all();
  const bySkill = new Map<string, (typeof all)[number]>();
  for (const r of all) if (!bySkill.has(r.skillId)) bySkill.set(r.skillId, r);
  return bySkill;
}

function setStatus(
  id: number,
  status: RunStatus,
  patch: Partial<typeof schema.runs.$inferInsert> = {},
) {
  db.update(schema.runs).set({ status, ...patch }).where(eq(schema.runs.id, id)).run();
  emitBus({ kind: "run_status", runId: id, status });
  appendRunEvent(id, `status -> ${status}`);
}

export function markRunning(id: number) {
  setStatus(id, "running", { startedAt: new Date() });
}

export function markCompleted(
  id: number,
  patch: { exitCode: number; digest: string; artifacts?: string[] },
) {
  setStatus(id, "completed", { endedAt: new Date(), ...patch });
}

export function markFailed(id: number, error: string, exitCode?: number, digest?: string) {
  setStatus(id, "failed", { endedAt: new Date(), error, exitCode, digest });
}

export function markBlocked(id: number, reason: string) {
  setStatus(id, "blocked", { endedAt: new Date(), error: reason });
}

// Worker queue helpers (single-concurrency: one running run at a time).
export function nextQueuedRun() {
  return db
    .select()
    .from(schema.runs)
    .where(eq(schema.runs.status, "queued"))
    .orderBy(schema.runs.id)
    .limit(1)
    .get();
}

export function anyRunning() {
  return db
    .select()
    .from(schema.runs)
    .where(eq(schema.runs.status, "running"))
    .limit(1)
    .get();
}

export function staleRunningRuns() {
  return db.select().from(schema.runs).where(eq(schema.runs.status, "running")).all();
}
