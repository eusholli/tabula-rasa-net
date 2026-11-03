import fs from "node:fs";
import type { NextRequest } from "next/server";
import { exportFile } from "@/server/state/documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One export from the document library, as a download. Read-only: the registry decides
// which file an id, version and kind name, never a path in the request.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/documents/[id]/[v]/[kind]">) {
  const { id, v, kind } = await ctx.params;
  const f = exportFile(id, Number(v), kind);
  if (!f) return Response.json({ error: "not found" }, { status: 404 });
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  return new Response(new Uint8Array(fs.readFileSync(/*turbopackIgnore: true*/ f.path)), {
    headers: {
      "Content-Type": f.type,
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "no-store",
    },
  });
}
