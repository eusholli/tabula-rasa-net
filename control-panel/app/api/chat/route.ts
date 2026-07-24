import { randomUUID } from "node:crypto";
import type { UIMessage } from "ai";
import { eq } from "drizzle-orm";
import { createCmoStream } from "@/server/agent/cmo";
import { db, schema } from "@/server/db/client";
import { assertAuthorized } from "@/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// CMO agent chat. Reasoning stays in agent_threads/agent_messages (UI memory);
// every state change the agent causes goes through tools into the state tables.
export async function POST(req: Request) {
  const denied = assertAuthorized(req);
  if (denied) return denied;

  const body = (await req.json()) as { messages?: UIMessage[]; threadId?: string };
  const messages = body.messages ?? [];
  const threadId = body.threadId ?? "default";

  persistThreadSnapshot(threadId, messages);

  const result = await createCmoStream(messages, { threadId });
  return result.toUIMessageStreamResponse();
}

// Snapshot persistence: the client holds the canonical history and resends it,
// so we store the current snapshot on each turn (assistant's latest reply lands
// on the following request). Deliberately simple; dashboards never read this.
function persistThreadSnapshot(threadId: string, messages: UIMessage[]) {
  db.insert(schema.agentThreads)
    .values({ id: threadId, createdAt: new Date() })
    .onConflictDoNothing()
    .run();
  db.delete(schema.agentMessages)
    .where(eq(schema.agentMessages.threadId, threadId))
    .run();
  for (const m of messages) {
    db.insert(schema.agentMessages)
      .values({
        id: m.id ?? randomUUID(),
        threadId,
        role: m.role,
        parts: m.parts ?? [],
        createdAt: new Date(),
      })
      .run();
  }
}
