import { assertAuthorized } from "@/server/guard";
import { requirePanelUser } from "@/server/identity";
import { ATTACH_LIMIT, dropMessage, TEXT_LIMIT, THREAD_ID, threadExists } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A message to the team from the Team page. The panel only drops it in the runtime's inbox, with the
// sender's login; the runtime routes it as it would a message in #hq and answers in the conversation.
// No model call and no repo write happen here. Without a thread, the message starts one.
export async function POST(req: Request) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return who;
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: "The message did not arrive. Try again." }, { status: 400 });
  // A browser sends a text field's line breaks as CRLF; the conversation keeps the newline the person typed.
  const text = String(form.get("text") ?? "").replace(/\r\n?/g, "\n").trim();
  const thread = String(form.get("thread") ?? "") || undefined;
  const file = form.get("file");
  const attached = file instanceof File && file.name && file.size > 0 ? file : null;
  if (!text && !attached) return Response.json({ error: "Write something, or attach a file." }, { status: 400 });
  if (text.length > TEXT_LIMIT) return Response.json({ error: `That is longer than ${TEXT_LIMIT} characters. Attach it as a file instead.` }, { status: 400 });
  if (attached && attached.size > ATTACH_LIMIT) return Response.json({ error: "That file is over 20 MB." }, { status: 400 });
  if (thread && (!THREAD_ID.test(thread) || !threadExists(thread))) return Response.json({ error: "That conversation is not there any more." }, { status: 404 });
  const sent = dropMessage({
    thread,
    text,
    email: who.email,
    file: attached ? { name: attached.name, bytes: Buffer.from(await attached.arrayBuffer()) } : undefined,
  });
  return Response.json(sent, { status: 202 });
}
