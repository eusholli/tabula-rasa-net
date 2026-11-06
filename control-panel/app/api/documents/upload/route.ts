import { assertAuthorized } from "@/server/guard";
import { requirePanelUser } from "@/server/identity";
import { dropInInbox, titleOf, UPLOAD_KINDS, UPLOAD_LIMIT } from "@/server/state/documents";
import { newId } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// An edited copy of a document, sent back from the library. The panel only drops it in the
// team runtime's inbox with the sender's login; the runtime opens a conversation on the Team page,
// under the id named here, and hands it to the agent that owns the document. No model call and no
// repo write happen here.
export async function POST(req: Request) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return new Response(null, { status: 303, headers: { Location: "/documents?error=who" } });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const back = (q: string) => new Response(null, { status: 303, headers: { Location: `/documents?${q}` } });
  if (!(file instanceof File) || !file.name) return back("error=nofile");
  if (!UPLOAD_KINDS.test(file.name)) return back("error=kind");
  if (file.size > UPLOAD_LIMIT) return back("error=size");
  const doc = String(form?.get("doc") ?? "") || undefined;
  const v = Number(form?.get("v") ?? 0) || undefined;
  const note = String(form?.get("note") ?? "").trim().slice(0, 2000) || undefined;
  if (doc && !titleOf(doc)) return back("error=nodoc");
  const thread = newId("w");
  dropInInbox(file.name, Buffer.from(await file.arrayBuffer()), { doc, v, note, email: who.email, thread });
  return new Response(null, { status: 303, headers: { Location: `/team/${thread}` } });
}
