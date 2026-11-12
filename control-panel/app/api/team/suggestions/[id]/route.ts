import type { NextRequest } from "next/server";
import { assertAuthorized } from "@/server/guard";
import { requirePanelUser } from "@/server/identity";
import { suggestionById, words } from "@/server/state/team";
import { dropSuggestion, isApprover, SUGGESTION_ID } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Start or Delete on a suggestion in an agent's inbox. The panel only drops the request in the
// runtime's inbox, with the login of who pressed it; the runtime checks again and does it. A Start
// answers with the new conversation the work runs in, so the browser can open it at once.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/team/suggestions/[id]">) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return who;
  const { id } = await ctx.params;
  if (!SUGGESTION_ID.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { do?: string } | null;
  const act = body?.do;
  if (act !== "start" && act !== "delete") return Response.json({ error: "Start or delete only." }, { status: 400 });
  if (!isApprover(who.email)) return Response.json({ error: "Only the people allowed to approve the team's work can start or delete a suggestion." }, { status: 403 });
  const s = suggestionById(id);
  if (!s) return Response.json({ error: "That suggestion is no longer waiting." }, { status: 404 });
  const text = act === "start" ? `Start: ${words(s.task)}` : "";
  return Response.json(dropSuggestion({ id, do: act, email: who.email, text }), { status: 202 });
}
