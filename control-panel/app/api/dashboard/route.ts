import { artifactStatus } from "@/server/state/artifactStatus";
import { briefingSummary } from "@/server/state/briefing";
import { computeKpis } from "@/server/state/kpis";
import { syncArtifacts } from "@/server/skills/import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One aggregated payload for the overview page; the client polls it with SWR.
// The sync is idempotent and cheap (a file-signature gate, not a re-parse), so
// the panel is always current with whatever the Cline sessions produced. The
// briefing summary is parsed (not generated) from the latest cmo artifact.
export async function GET() {
  const sync = syncArtifacts();
  return Response.json({
    kpis: computeKpis(),
    artifacts: artifactStatus(),
    briefing: briefingSummary(),
    sync: { ...sync, syncedAt: new Date().toISOString() },
  });
}
