import { readDigests } from "@/server/state/digest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The Ops page's end-of-day digests. A file read, nothing more: the runtime writes them at the reset.
export async function GET() {
  return Response.json({ digests: readDigests() }, { headers: { "Cache-Control": "no-store" } });
}
