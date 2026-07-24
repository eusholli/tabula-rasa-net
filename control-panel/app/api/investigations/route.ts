import { assertAuthorized } from "@/server/guard";
import { createInvestigation, listInvestigations } from "@/server/state/investigations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ investigations: listInvestigations() });
}

export async function POST(req: Request) {
  const denied = assertAuthorized(req);
  if (denied) return denied;

  const body = (await req.json()) as { title?: string; kind?: string; hypothesis?: string };
  if (!body.title || !body.kind) {
    return Response.json({ error: "title and kind required" }, { status: 400 });
  }
  const inv = createInvestigation({
    title: body.title,
    kind: body.kind,
    hypothesis: body.hypothesis,
    openedBy: "user",
  });
  return Response.json({ investigation: inv }, { status: 201 });
}
