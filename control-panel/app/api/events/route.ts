import { and, asc, eq, gt } from "drizzle-orm";
import { db, schema } from "@/server/db/client";
import { getRun } from "@/server/state/runs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TERMINAL = new Set(["completed", "failed", "blocked"]);

// SSE stream for one run's live tail. The worker is a separate process, so this
// polls the DB (WAL allows concurrent reads) instead of an in-process bus.
export async function GET(req: Request) {
  const runId = Number(new URL(req.url).searchParams.get("runId"));
  if (!runId) return new Response("runId required", { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      let lastEventId = 0;
      let lastStatus = "";

      const send = (e: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          /* client gone */
        }
      };

      const cleanup = () => {
        clearInterval(poll);
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      const pollTick = () => {
        const run = getRun(runId);
        if (!run) {
          send({ kind: "error", message: "run not found" });
          cleanup();
          return;
        }
        if (run.status !== lastStatus) {
          lastStatus = run.status;
          send({ kind: "run_status", runId, status: run.status });
        }
        const events = db
          .select()
          .from(schema.runEvents)
          .where(and(eq(schema.runEvents.runId, runId), gt(schema.runEvents.id, lastEventId)))
          .orderBy(asc(schema.runEvents.id))
          .all();
        for (const ev of events) {
          lastEventId = ev.id;
          send({
            kind: "run_event",
            runId,
            level: ev.level,
            message: ev.message,
            ts: ev.ts.toISOString(),
          });
        }
        if (TERMINAL.has(run.status)) {
          send({ kind: "done", runId, status: run.status });
          cleanup();
        }
      };

      const poll = setInterval(pollTick, 1000);
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: hb\n\n`));
        } catch {
          /* client gone */
        }
      }, 15000);
      req.signal.addEventListener("abort", cleanup);
      pollTick();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
