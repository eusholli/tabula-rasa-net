import { dispatchTool } from "@/server/agent/policy";
import { assertAuthorized } from "@/server/guard";
import { decideAction, getAction, linkRun, settleAction } from "@/server/state/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The HITL decision point. Approve re-dispatches the parked tool call with
// preApproved, which enqueues the run; the worker executes it and settles the
// action item. Reject just records the decision.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = assertAuthorized(req);
  if (denied) return denied;

  const { id } = await params;
  const action = getAction(Number(id));
  if (!action) return Response.json({ error: "not found" }, { status: 404 });
  if (action.status !== "proposed") {
    return Response.json({ error: `action is ${action.status}, not proposed` }, { status: 409 });
  }

  const body = (await req.json()) as { decision?: string; note?: string; decidedBy?: string };
  const note = body.note;
  const decidedBy = body.decidedBy ?? "cmo";

  if (body.decision === "reject") {
    decideAction(action.id, "rejected", note, decidedBy);
    return Response.json({ action: getAction(action.id) });
  }
  if (body.decision !== "approve") {
    return Response.json({ error: "decision must be approve or reject" }, { status: 400 });
  }

  decideAction(action.id, "approved", note, decidedBy);
  const result = await dispatchTool(
    { name: action.toolName, args: action.toolArgs ?? {} },
    { threadId: `approval-${action.id}`, preApproved: true },
  );
  if (result.error || typeof result.runId !== "number") {
    settleAction(action.id, false, result);
    return Response.json({ action: getAction(action.id), result }, { status: 500 });
  }
  linkRun(action.id, result.runId);
  return Response.json({ action: getAction(action.id), result });
}
