import { panelUser } from "@/server/identity";
import { mine } from "@/server/state/budget";
import { isApprover } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The header's budget chip: the viewer's own figures for today and nobody else's (D9). Read-only.
export async function GET(req: Request) {
  const who = panelUser(req.headers);
  return Response.json({ mine: mine(who, isApprover(who)) }, { headers: { "Cache-Control": "no-store" } });
}
