import type { NextRequest } from "next/server";
import { assertAuthorized } from "@/server/guard";
import { panelUser, requirePanelUser } from "@/server/identity";
import { dropAction, isApprover, mayDelete, panelCards, readThread, THREAD_ID, wasDeleted } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One conversation, and what was said after the entry the page already has (?after=<seq>).
// Read-only. A conversation the runtime has not opened yet answers 404, and the page keeps asking;
// one someone deleted answers 410, and the page says so. An approver's view also carries the cards
// they may decide here; nobody else's does.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/team/threads/[id]">) {
  const { id } = await ctx.params;
  const after = Math.max(0, Number(req.nextUrl.searchParams.get("after") ?? 0) || 0);
  const view = readThread(id, after);
  if (!view) return wasDeleted(id) ? Response.json({ error: "deleted" }, { status: 410 }) : Response.json({ error: "not found" }, { status: 404 });
  const decisions = isApprover(panelUser(req.headers)) ? panelCards(id) : undefined;
  return Response.json(decisions ? { ...view, decisions } : view, { headers: { "Cache-Control": "no-store" } });
}

const CHOICES = new Set(["save", "drop", "keep"]);

// Archive, reopen or delete. The panel only drops the request in the runtime's inbox, with the login
// of who pressed it; the runtime refuses while the team works or a decision waits, and
// deletes only an archived conversation, for the person who started it or an approver.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/team/threads/[id]">) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return who;
  const { id } = await ctx.params;
  if (!THREAD_ID.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const view = readThread(id, Number.MAX_SAFE_INTEGER);
  if (!view) return Response.json({ error: "That conversation is not there any more." }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { action?: string; choice?: string } | null;
  const action = body?.action;
  if (action !== "archive" && action !== "unarchive" && action !== "delete") return Response.json({ error: "Archive, reopen or delete only." }, { status: 400 });
  if (action === "delete") {
    if (!view.thread.archived) return Response.json({ error: "Only an archived conversation can be deleted." }, { status: 409 });
    if (!mayDelete(id, who.email)) return Response.json({ error: "Only the person who started it, or an approver, can delete it." }, { status: 403 });
  }
  const choice = body?.choice && CHOICES.has(body.choice) ? (body.choice as "save" | "drop" | "keep") : undefined;
  if (action === "archive") {
    if (view.thread.working || view.thread.waiting) return Response.json({ error: "Not while the team is working or a decision waits." }, { status: 409 });
    if (view.thread.held && !choice) return Response.json({ error: "Say what to do with the unsaved changes." }, { status: 400 });
  }
  return Response.json(dropAction({ thread: id, email: who.email, action, choice }), { status: 202 });
}
