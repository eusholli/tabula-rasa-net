import { artifactStatus } from "@/server/state/artifactStatus";
import { computeKpis } from "@/server/state/kpis";
import { syncArtifacts } from "@/server/skills/import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One aggregated payload for the overview page; the client polls it with SWR.
// The sync is idempotent and cheap (a file-signature gate, not a re-parse), so
// the panel is always current with whatever the Cline sessions produced.
export async function GET() {
  const sync = syncArtifacts();
  return Response.json({
    kpis: computeKpis(),
    artifacts: artifactStatus(),
    sync: { ...sync, syncedAt: new Date().toISOString() },
  });
}
