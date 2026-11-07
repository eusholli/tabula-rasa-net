import type { NextRequest } from "next/server";
import { assertAuthorized } from "@/server/guard";
import { requirePanelUser } from "@/server/identity";
import { dropAction, readThread, THREAD_ID } from "@/server/state/web";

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

const CHOICES = new Set(["save", "drop", "keep"]);

// Archive or reopen. The panel only drops the request in the runtime's inbox, with the login of
// who pressed it; the runtime refuses while the team works or a decision waits in Slack.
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
  if (action !== "archive" && action !== "unarchive") return Response.json({ error: "Archive or reopen only." }, { status: 400 });
  const choice = body?.choice && CHOICES.has(body.choice) ? (body.choice as "save" | "drop" | "keep") : undefined;
  if (action === "archive") {
    if (view.thread.working || view.thread.waiting) return Response.json({ error: "Not while the team is working or a decision waits in Slack." }, { status: 409 });
    if (view.thread.held && !choice) return Response.json({ error: "Say what to do with the unsaved changes." }, { status: 400 });
  }
  return Response.json(dropAction({ thread: id, email: who.email, action, choice }), { status: 202 });
}
