import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import type { RunStatus } from "@/server/db/schema";
import { assertAuthorized } from "@/server/guard";
import { enqueueRun, listRuns } from "@/server/state/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const status = url.searchParams.get("status") as RunStatus | null;
  const limit = Number(url.searchParams.get("limit") ?? 50);
  return Response.json({ runs: listRuns({ status: status ?? undefined, limit }) });
}

// Manual trigger: enqueue a run for the worker.
export async function POST(req: Request) {
  const denied = assertAuthorized(req);
  if (denied) return denied;

  const body = await req.json();
  const { skillId, params, investigationId } = body as {
    skillId?: string;
    params?: Record<string, unknown>;
    investigationId?: number;
  };
  if (!skillId) return Response.json({ error: "skillId required" }, { status: 400 });

  const skill = db.select().from(schema.skills).where(eq(schema.skills.id, skillId)).get();
  if (!skill) return Response.json({ error: `unknown skill ${skillId}` }, { status: 404 });
  if (skill.adapter === "none") {
    return Response.json(
      { error: `skill '${skillId}' is conversational; it has no executable adapter` },
      { status: 400 },
    );
  }

  const run = enqueueRun({ skillId, params, trigger: "manual", investigationId });
  return Response.json({ run }, { status: 201 });
}
