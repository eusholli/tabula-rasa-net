import { assertAuthorized } from "@/server/guard";
import { syncArtifacts } from "@/server/skills/import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The panel's only mutating route: re-import repo artifacts into the metrics
// projection. Idempotent, local, no LLM calls. Everything else the panel shows
// is read-only; all real work happens in Cline sessions.
export async function POST(req: Request) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const result = syncArtifacts();
  return Response.json({ ...result, syncedAt: new Date().toISOString() });
}
