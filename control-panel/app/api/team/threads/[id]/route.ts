import type { NextRequest } from "next/server";
import { readThread } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One conversation, and what was said after the entry the page already has (?after=<seq>).
// Read-only. A conversation the runtime has not opened yet answers 404, and the page keeps asking.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/team/threads/[id]">) {
  const { id } = await ctx.params;
  const after = Math.max(0, Number(req.nextUrl.searchParams.get("after") ?? 0) || 0);
  const view = readThread(id, after);
  if (!view) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json(view, { headers: { "Cache-Control": "no-store" } });
}
