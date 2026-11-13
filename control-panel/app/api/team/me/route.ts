import { panelUser } from "@/server/identity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Who the panel takes the viewer to be, for the result notifier on every page. The root layout does
// not read headers itself, so the static pages stay static. Read-only.
export async function GET(req: Request) {
  return Response.json({ email: panelUser(req.headers) }, { headers: { "Cache-Control": "no-store" } });
}
