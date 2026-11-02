import http from "node:http";
import { loadEnv, PORT, REPO_ROOT } from "./config.ts";
import {
  closeAll,
  createSession,
  getSession,
  listSessions,
  reapIdle,
  runningSessionIds,
  type Session,
} from "./session.ts";

/**
 * The agent service.
 *
 * Bound to loopback only and never exposed through the tunnel: the console
 * proxies to it. That is what keeps the console's own process free of API keys
 * and keeps `.clinerules/04-control-panel.md` invariant 4 honest.
 *
 * No web framework. The whole surface is six routes, and the reason we are not
 * on CopilotKit is that we did not want a GraphQL server and four provider SDKs
 * riding along behind a chat box. Bringing in Express to serve six routes would
 * be the same mistake at smaller scale.
 */

loadEnv();

/**
 * The SDK warns when something shadows the permission callback — an allow rule
 * in a settings file, or a bare tool name in allowedTools, will auto-approve a
 * tool before canUseTool is consulted. That warning is the difference between a
 * working permission gate and one that silently does nothing, so it is promoted
 * to a loud startup error rather than left on the default warning channel.
 */
process.on("warning", (w) => {
  if ((w as NodeJS.ErrnoException).code === "CLAUDE_SDK_CAN_USE_TOOL_SHADOWED") {
    console.error(`\n[agent] PERMISSION GATE SHADOWED\n[agent] ${w.message}\n`);
  }
});

type Handler = (
  req: http.IncomingMessage,
  res: http.ServerResponse,
  params: Record<string, string>,
) => void | Promise<void>;

const routes: { method: string; pattern: RegExp; handler: Handler }[] = [];

function route(method: string, path: string, handler: Handler): void {
  // /session/:id/stream -> ^/session/([^/]+)/stream$
  const names: string[] = [];
  const pattern = new RegExp(
    `^${path.replace(/:([a-zA-Z]+)/g, (_, name: string) => {
      names.push(name);
      return "([^/]+)";
    })}$`,
  );
  routes.push({
    method,
    pattern,
    handler: (req, res) => {
      const match = new URL(req.url ?? "/", "http://localhost").pathname.match(pattern);
      const params: Record<string, string> = {};
      names.forEach((n, i) => (params[n] = match?.[i + 1] ?? ""));
      return handler(req, res, params);
    },
  });
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

async function readJson<T>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 1_000_000) throw new Error("request body too large");
    chunks.push(chunk as Buffer);
  }
  if (chunks.length === 0) return {} as T;
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

function withSession(
  res: http.ServerResponse,
  params: Record<string, string>,
): Session | null {
  const s = getSession(params.id);
  if (!s) {
    json(res, 404, { error: "no such conversation" });
    return null;
  }
  return s;
}

// ---- routes --------------------------------------------------------------

// Reachable from the browser through the console's proxy, so it says whether
// the service is up and nothing else. The absolute repo path it used to return
// is exactly what redact.ts exists to keep off the wire.
route("GET", "/health", (_req, res) => {
  json(res, 200, { ok: true, sessions: listSessions().length });
});

route("GET", "/sessions", (_req, res) => {
  json(res, 200, {
    sessions: listSessions().map((s) => ({
      id: s.id,
      title: s.title,
      phase: s.phase,
      costUsd: s.costUsd,
      createdAt: s.createdAt,
      viewers: s.viewerCount,
      participant: s.participant,
      transcriptPath: s.transcriptPath,
    })),
    running: runningSessionIds(),
  });
});

/**
 * Start a conversation.
 *
 * The name and role are collected by the browser before the first message and
 * go straight into the transcript's frontmatter, so the next strategy session
 * knows whose view it is weighing. Asking the model to extract them from free
 * text would spend a turn and get it wrong sometimes.
 *
 * There is no `model` in this body any more. The lane is pinned to Sonnet 5 at
 * medium effort in config.ts, and a client is not the right person to choose
 * someone else's spend level.
 */
route("POST", "/session", async (req, res) => {
  const body = await readJson<{ name?: string; role?: string }>(req);
  const s = createSession({ name: body.name, role: body.role });
  json(res, 200, { sessionId: s.id, transcriptPath: s.transcriptPath });
});

route("POST", "/session/:id/message", async (req, res, params) => {
  const s = withSession(res, params);
  if (!s) return;

  // Serialised per conversation, not across the service: colleagues talking at
  // the same time is the normal case, and nothing a conversation does can
  // collide with another one now that none of them can write.
  if (s.phase === "running" || s.phase === "awaiting_approval") {
    json(res, 409, { error: "busy", message: "Still working on the last message." });
    return;
  }

  const body = await readJson<{ text?: string }>(req);
  const text = (body.text ?? "").trim();
  if (!text) {
    json(res, 400, { error: "empty message" });
    return;
  }

  s.send(text);
  json(res, 200, { ok: true });
});

route("POST", "/session/:id/approve", async (req, res, params) => {
  const s = withSession(res, params);
  if (!s) return;
  const body = await readJson<{ requestId?: string; approved?: boolean }>(req);
  if (!body.requestId) {
    json(res, 400, { error: "requestId required" });
    return;
  }
  const ok = s.resolveApproval(body.requestId, body.approved === true);
  json(res, ok ? 200 : 404, ok ? { ok: true } : { error: "no such pending approval" });
});

route("POST", "/session/:id/interrupt", async (_req, res, params) => {
  const s = withSession(res, params);
  if (!s) return;
  await s.interrupt();
  json(res, 200, { ok: true });
});

/** SSE. Replays from Last-Event-ID so a dropped browser catches up mid-run. */
route("GET", "/session/:id/stream", (req, res, params) => {
  const s = withSession(res, params);
  if (!s) return;

  const url = new URL(req.url ?? "/", "http://localhost");
  const header = req.headers["last-event-id"];
  const since = Number(
    (Array.isArray(header) ? header[0] : header) ?? url.searchParams.get("since") ?? 0,
  );

  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    connection: "keep-alive",
    "x-accel-buffering": "no",
  });

  const unsubscribe = s.subscribe((event) => {
    res.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
  }, Number.isFinite(since) ? since : 0);

  // Proxies drop idle connections; a comment frame keeps the pipe warm during
  // the long quiet stretches of a slow tool call.
  const keepAlive = setInterval(() => res.write(": ping\n\n"), 15_000);

  req.on("close", () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

// ---- dispatch ------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
  const match = routes.find((r) => r.method === (req.method ?? "GET") && r.pattern.test(pathname));

  if (!match) {
    json(res, 404, { error: "not found" });
    return;
  }

  try {
    await match.handler(req, res, {});
  } catch (err) {
    console.error("[agent]", err);
    if (!res.headersSent) json(res, 500, { error: (err as Error).message });
  }
});

// Loopback only. The console is the only client; nothing reaches this directly.
server.listen(PORT, "127.0.0.1", () => {
  console.log(`[agent] listening on http://127.0.0.1:${PORT}`);
  console.log(`[agent] repo root ${REPO_ROOT}`);
});

// Idle conversations are closed so the registry does not only grow. See reapable().
const reaper = setInterval(() => {
  reapIdle()
    .then((gone) => gone.length && console.log(`[agent] closed ${gone.length} idle conversation(s)`))
    .catch((e) => console.error(`[agent] reaper: ${(e as Error).message}`));
}, 60_000);
reaper.unref();

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    clearInterval(reaper);
    server.close();
    // Settle each open transcript before exiting, so a restart does not drop
    // the last turn of a conversation.
    closeAll().finally(() => process.exit(0));
  });
}
