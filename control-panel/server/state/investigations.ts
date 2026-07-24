import { desc, eq } from "drizzle-orm";
import { db, schema } from "../db/client";

export function createInvestigation(input: {
  title: string;
  kind: string;
  hypothesis?: string;
  openedBy?: string;
}) {
  return db
    .insert(schema.investigations)
    .values({
      title: input.title,
      kind: input.kind,
      hypothesis: input.hypothesis ?? null,
      openedBy: input.openedBy ?? "user",
      openedAt: new Date(),
      status: "open",
    })
    .returning()
    .get();
}

export function listInvestigations(limit = 50) {
  return db
    .select()
    .from(schema.investigations)
    .orderBy(desc(schema.investigations.id))
    .limit(limit)
    .all();
}

export function runsForInvestigation(id: number) {
  return db
    .select()
    .from(schema.runs)
    .where(eq(schema.runs.investigationId, id))
    .orderBy(desc(schema.runs.id))
    .all();
}

export function closeInvestigation(id: number, status: "concluded" | "abandoned", summary?: string) {
  db.update(schema.investigations)
    .set({ status, closedAt: new Date(), summary: summary ?? null })
    .where(eq(schema.investigations.id, id))
    .run();
}
