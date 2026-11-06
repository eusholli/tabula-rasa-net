import { listThreads } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every conversation on the Team page, the most recent first. Read-only.
export async function GET() {
  return Response.json({ threads: listThreads() }, { headers: { "Cache-Control": "no-store" } });
}
