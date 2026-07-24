import { desc, eq } from "drizzle-orm";
import { db, schema } from "../db/client";
import { emitBus } from "./events";

export function appendRunEvent(runId: number, message: string, level = "info"): void {
  const ts = new Date();
  db.insert(schema.runEvents).values({ runId, ts, level, message }).run();
  emitBus({ kind: "run_event", runId, level, message, ts: ts.toISOString() });
}

export function listRunEvents(runId: number, limit = 500) {
  return db
    .select()
    .from(schema.runEvents)
    .where(eq(schema.runEvents.runId, runId))
    .orderBy(desc(schema.runEvents.id))
    .limit(limit)
    .all()
    .reverse();
}
