import fs from "node:fs";
import type { NextRequest } from "next/server";
import { heldFile } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A file the team shared in a conversation, as a download, or with ?view=1 a PDF opened in the
// browser. Read-only: the token names a folder the runtime wrote in its outbox, and nothing
// outside the outbox is ever served.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/team/held/[token]">) {
  const { token } = await ctx.params;
  const f = heldFile(token);
  if (!f) return Response.json({ error: "not found" }, { status: 404 });
  const view = req.nextUrl.searchParams.get("view") === "1" && /\.pdf$/i.test(f.name);
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return new Response(new Uint8Array(fs.readFileSync(/*turbopackIgnore: true*/ f.path)), {
    headers: {
      "Content-Type": view ? "application/pdf" : "application/octet-stream",
      "Content-Disposition": `${view ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "no-store",
    },
  });
}
