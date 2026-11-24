import type { NextRequest } from "next/server";
import { assertAuthorized } from "@/server/guard";
import { requirePanelUser } from "@/server/identity";
import { dropDecision, isApprover, panelCards, THREAD_ID } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REASON_LIMIT = 2000;

// An approver's Approve or Reject on a card waiting in this conversation. The panel checks the login
// approves, that the card waits here and that it offers this choice, then drops the decision in the
// runtime's inbox. The runtime checks all three again, and the first decision, here or in Slack, wins.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/team/threads/[id]/decide">) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return who;
  if (!isApprover(who.email)) return Response.json({ error: "Only an approver can decide this." }, { status: 403 });
  const { id } = await ctx.params;
  if (!THREAD_ID.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { card?: unknown; choice?: unknown; reason?: unknown } | null;
  const card = panelCards(id).find((c) => c.card === body?.card);
  if (!card) return Response.json({ error: "That decision has already been made." }, { status: 409 });
  if (card.revising) return Response.json({ error: "This is being revised. A new card follows when the work is done." }, { status: 409 });
  if (typeof body?.choice !== "string" || !card.choices.includes(body.choice)) return Response.json({ error: "That is not one of the choices." }, { status: 400 });
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, REASON_LIMIT) : undefined;
  return Response.json(dropDecision({ thread: id, email: who.email, card: card.card, choice: body.choice, reason: reason || undefined }), { status: 202 });
}
