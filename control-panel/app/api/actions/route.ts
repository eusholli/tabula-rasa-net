import type { ActionStatus } from "@/server/db/schema";
import { listActions } from "@/server/state/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const status = new URL(req.url).searchParams.get("status") as ActionStatus | null;
  return Response.json({ actions: listActions(status ?? undefined) });
}
