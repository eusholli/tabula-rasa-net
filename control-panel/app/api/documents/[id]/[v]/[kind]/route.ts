import fs from "node:fs";
import type { NextRequest } from "next/server";
import { exportFile } from "@/server/state/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One export from the document library, as a download, or with ?view=1 a PDF opened in the
// browser. Read-only: the registry decides which file an id, version and kind name, never a
// path in the request.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/documents/[id]/[v]/[kind]">) {
  const { id, v, kind } = await ctx.params;
  const f = exportFile(id, Number(v), kind);
  if (!f) return Response.json({ error: "not found" }, { status: 404 });
  const disposition = req.nextUrl.searchParams.get("view") === "1" && f.type === "application/pdf" ? "inline" : "attachment";
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return new Response(new Uint8Array(fs.readFileSync(/*turbopackIgnore: true*/ f.path)), {
    headers: {
      "Content-Type": f.type,
      "Content-Disposition": `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "no-store",
    },
  });
}
