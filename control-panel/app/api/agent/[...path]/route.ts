import { AGENT_ORIGIN } from "@/server/agentOrigin";

/**
 * Transparent proxy from the console to the agent service.
 *
 * The agent binds to loopback and is never exposed through the tunnel, so this
 * route is the only way a browser reaches it. That indirection is what keeps
 * `.clinerules/04-control-panel.md` invariant 4 true: the console process makes
 * no LLM calls and holds no API keys — it forwards bytes to a process that does.
 *
 * The SSE stream passes through untouched. `response.body` is a ReadableStream
 * and handing it straight back means no buffering layer sits between a token
 * being generated and a client rendering it. Buffering here would silently undo
 * the whole point of `includePartialMessages`.
 */

// Streams must never be cached or statically analysed.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ path: string[] }> };

async function forward(req: Request, ctx: Ctx): Promise<Response> {
  const { path } = await ctx.params;
  const url = new URL(req.url);
  const target = `${AGENT_ORIGIN}/${path.join("/")}${url.search}`;

  const headers = new Headers();
  const accept = req.headers.get("accept");
  const contentType = req.headers.get("content-type");
  const lastEventId = req.headers.get("last-event-id");
  if (accept) headers.set("accept", accept);
  if (contentType) headers.set("content-type", contentType);
  // Carries the client's resume point on reconnect.
  if (lastEventId) headers.set("last-event-id", lastEventId);

  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.text();

  let upstream: Response;
  try {
    upstream = await fetch(target, {
      method: req.method,
      headers,
      body,
      signal: req.signal,
      // Node refuses a streaming request body without this.
      // @ts-expect-error -- duplex is valid at runtime, absent from the DOM types
      duplex: "half",
    });
  } catch (err) {
    if (req.signal.aborted) return new Response(null, { status: 499 });
    // The agent being down is the single most likely failure in development,
    // and a raw ECONNREFUSED in the browser console tells a client nothing.
    return Response.json(
      {
        error: "agent_unavailable",
        message:
          "The assistant is not running right now. If this persists, the service needs restarting.",
        detail: (err as Error).message,
      },
      { status: 503 },
    );
  }

  const out = new Headers();
  for (const key of ["content-type", "cache-control"]) {
    const v = upstream.headers.get(key);
    if (v) out.set(key, v);
  }
  // Proxies buffer text/event-stream unless told not to, which shows up as a
  // chat that renders nothing for thirty seconds and then everything at once.
  if (out.get("content-type")?.includes("text/event-stream")) {
    out.set("cache-control", "no-cache, no-transform");
    out.set("x-accel-buffering", "no");
    out.set("connection", "keep-alive");
  }

  return new Response(upstream.body, { status: upstream.status, headers: out });
}

export const GET = forward;
export const POST = forward;
