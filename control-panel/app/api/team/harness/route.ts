import type { NextRequest } from "next/server";
import { assertAuthorized } from "@/server/guard";
import { panelUser, requirePanelUser } from "@/server/identity";
import { readHarness } from "@/server/state/harness";
import { dropSetting, isApprover } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The agent harness switch on the Ops page. GET is what the runtime last wrote, and whether the
// viewer may change it. POST only drops the change in the runtime's inbox with the login of who
// pressed it; the runtime checks again, and the result shows in the next GET.
export async function GET(req: NextRequest) {
  const who = panelUser(req.headers);
  return Response.json({ harness: readHarness(), mayChange: isApprover(who) }, { headers: { "Cache-Control": "no-store" } });
}

const SLUG = /^[\w.:/-]{1,120}$/;

export async function POST(req: NextRequest) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return who;
  if (!isApprover(who.email)) return Response.json({ error: "Only the people allowed to approve the team's work can change the agent harness." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { harness?: string; model?: string } | null;
  const harness = body?.harness;
  if (harness !== "claude-code" && harness !== "strands") return Response.json({ error: "Claude Code or Strands only." }, { status: 400 });
  const model = typeof body?.model === "string" && body.model ? body.model : undefined;
  if (model !== undefined && !SLUG.test(model)) return Response.json({ error: "That is not an OpenRouter model id." }, { status: 400 });
  const h = readHarness();
  if (harness === "strands" && h && !h.openrouterKey) return Response.json({ error: "The Strands harness needs OPENROUTER_API_KEY set for the team runtime." }, { status: 409 });
  if (model !== undefined && h && model !== h.setting.model && !h.models.some((m) => m.id === model)) return Response.json({ error: "That model is not in OpenRouter's list of models that take tools." }, { status: 400 });
  return Response.json(dropSetting({ email: who.email, harness, model }), { status: 202 });
}
