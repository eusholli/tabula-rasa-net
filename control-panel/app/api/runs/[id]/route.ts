import { getRun } from "@/server/state/runs";
import { listRunEvents } from "@/server/state/runEvents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = getRun(Number(id));
  if (!run) return Response.json({ error: "not found" }, { status: 404 });
  return Response.json({ run, events: listRunEvents(run.id) });
}
