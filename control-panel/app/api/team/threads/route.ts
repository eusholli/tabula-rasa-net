import type { NextRequest } from "next/server";
import { assertAuthorized } from "@/server/guard";
import { requirePanelUser } from "@/server/identity";
import { dropAction, listThreads, refuseAction, THREAD_ID, threadSummary, type HeldChoice } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every conversation on the Team page, the most recent first. Read-only.
export async function GET() {
  return Response.json(listThreads(), { headers: { "Cache-Control": "no-store" } });
}

/** The most conversations one press of the list's bulk bar acts on. */
const MAX_IDS = 200;
const CHOICES = new Set(["save", "drop", "keep"]);

// Archive, reopen or delete several conversations from the list at once. Each one passes the same
// check as a single press, and each accepted one is an ordinary inbox message, so the runtime sees
// nothing new and still decides every one. What the panel would not send comes back with the reason.
export async function POST(req: NextRequest) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return who;
  const body = (await req.json().catch(() => null)) as { ids?: unknown; action?: string; choice?: string } | null;
  const action = body?.action;
  if (action !== "archive" && action !== "unarchive" && action !== "delete") return Response.json({ error: "Archive, reopen or delete only." }, { status: 400 });
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === "string"))] : [];
  if (!ids.length) return Response.json({ error: "Choose at least one conversation." }, { status: 400 });
  if (ids.length > MAX_IDS) return Response.json({ error: `At most ${MAX_IDS} at a time.` }, { status: 400 });
  const choice = body?.choice && CHOICES.has(body.choice) ? (body.choice as HeldChoice) : undefined;
  const accepted: string[] = [];
  const skipped: { id: string; reason: string }[] = [];
  for (const id of ids) {
    const t = THREAD_ID.test(id) ? threadSummary(id) : null;
    if (!t) {
      skipped.push({ id, reason: "It is not there any more." });
      continue;
    }
    const refused = refuseAction(t, who.email, action, choice);
    if (refused) {
      skipped.push({ id, reason: refused.error });
      continue;
    }
    dropAction({ thread: id, email: who.email, action, choice });
    accepted.push(id);
  }
  return Response.json({ accepted, skipped }, { status: 202 });
}
