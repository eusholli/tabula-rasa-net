import { readPeopleSpend } from "@/server/state/peopleSpend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The Ops page's spend by person. A file read, nothing more: the runtime writes the figures.
export async function GET() {
  return Response.json({ spend: readPeopleSpend() }, { headers: { "Cache-Control": "no-store" } });
}
