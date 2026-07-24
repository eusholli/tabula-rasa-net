import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { listActions } from "@/server/state/actions";
import { computeKpis } from "@/server/state/kpis";
import { lastRunPerSkill, listRuns } from "@/server/state/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One aggregated payload for the overview page; the client polls it with SWR.
export async function GET() {
  const lastRuns = lastRunPerSkill();
  const skills = db
    .select()
    .from(schema.skills)
    .all()
    .map((s) => ({ ...s, lastRun: lastRuns.get(s.id) ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const activeRun = db
    .select()
    .from(schema.runs)
    .where(eq(schema.runs.status, "running"))
    .limit(1)
    .get();

  return Response.json({
    kpis: computeKpis(),
    skills,
    activeRun: activeRun ?? null,
    approvals: listActions("proposed"),
    recentActions: listActions(undefined, 10),
    recentRuns: listRuns({ limit: 10 }),
  });
}
