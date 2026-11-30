import { readSpend } from "@/server/state/spend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The header's spending badge polls this. A file read, nothing more: the runtime writes the figures.
export async function GET() {
  return Response.json({ spend: readSpend() }, { headers: { "Cache-Control": "no-store" } });
}
