"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { ConsoleEvent } from "@/agent/events";
import { type ChatState, initialState, reduce } from "./state";

/**
 * Connects the browser to one agent session.
 *
 * We use the platform's own `EventSource` rather than a hand-rolled fetch
 * reader. It reconnects on its own and replays its `Last-Event-ID` header,
 * which is precisely the resume contract the agent service implements — the
 * server replays everything newer than that seq. Writing our own would mean
 * reimplementing backoff and resume to arrive at the same behaviour.
 *
 * The session id is kept in localStorage so closing the tab and returning
 * rejoins the conversation instead of starting a blank one. The browser is a
 * viewer here, never the owner of the run: a run started before a refresh is
 * still going when the page comes back.
 *
 * A conversation does not start until someone says who they are. The name and
 * role go into the transcript's frontmatter, which is how the next strategy
 * session knows whose view it is weighing. Collecting them in a form is more
 * reliable than asking the model to parse them out of a first message, and it
 * costs no turn.
 */

const STORAGE_KEY = "console.sessionId";
const IDENTITY_KEY = "console.participant";

export type Identity = { name: string; role: string };

export type ChatApi = ChatState & {
  connected: boolean;
  send: (text: string) => Promise<void>;
  respond: (requestId: string, approved: boolean) => Promise<void>;
  interrupt: () => Promise<void>;
  /** Start a conversation as this person. Also used to begin the first one. */
  startNew: (who: Identity) => Promise<void>;
  /** The name and role this browser last used, so a returning client is not re-asked. */
  knownIdentity: Identity | null;
  /** True once we know there is no conversation to attach to and none started. */
  needsIdentity: boolean;
  busy: boolean;
};

function readIdentity(): Identity | null {
  try {
    const raw = window.localStorage.getItem(IDENTITY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Identity>;
    if (!parsed.name) return null;
    return { name: parsed.name, role: parsed.role ?? "" };
  } catch {
    return null;
  }
}

/** The agent closed this conversation, after it sat idle, or restarted since. */
class GoneError extends Error {}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/agent${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json()) as T & { message?: string; error?: string };
  if (res.status === 404 && path.startsWith("/session/")) {
    throw new GoneError("This conversation was closed after it sat idle. Start a new one.");
  }
  if (!res.ok) throw new Error(data.message ?? data.error ?? `request failed (${res.status})`);
  return data;
}

export function useAgentStream(): ChatApi {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [needsIdentity, setNeedsIdentity] = useState(false);
  const [knownIdentity, setKnownIdentity] = useState<Identity | null>(null);
  const sourceRef = useRef<EventSource | null>(null);

  // The agent closes a conversation nobody has touched for a while. A tab left
  // open across that goes back to the identity form, which starts a fresh one.
  const forget = useCallback(() => {
    window.localStorage.removeItem(STORAGE_KEY);
    sourceRef.current?.close();
    setSessionId(null);
    setConnected(false);
    setNeedsIdentity(true);
  }, []);

  const call = useCallback(
    async <T,>(path: string, body?: unknown): Promise<T> => {
      try {
        return await api<T>(path, body);
      } catch (e) {
        if (e instanceof GoneError) forget();
        throw e;
      }
    },
    [forget],
  );

  // Rejoin the stored conversation if the server still has it. If it does not,
  // wait: a session is only created once someone has said who they are.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!cancelled) setKnownIdentity(readIdentity());
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          const { sessions } = await api<{ sessions: { id: string }[] }>("/sessions");
          if (sessions.some((s) => s.id === stored)) {
            if (!cancelled) setSessionId(stored);
            return;
          }
        } catch {
          // Agent down. The identity form surfaces the error on first send.
        }
      }
      if (!cancelled) setNeedsIdentity(true);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Attach the stream. EventSource handles reconnect and resume itself.
  useEffect(() => {
    if (!sessionId) return;

    const source = new EventSource(`/api/agent/session/${sessionId}/stream`);
    sourceRef.current = source;

    source.onopen = () => setConnected(true);
    source.onerror = () => {
      setConnected(false);
      // EventSource gives up only on a non-200 answer, which here means the
      // conversation no longer exists. A dropped connection it retries itself.
      if (source.readyState !== EventSource.CLOSED) return;
      api<{ sessions: { id: string }[] }>("/sessions")
        .then(({ sessions }) => {
          if (!sessions.some((s) => s.id === sessionId)) forget();
        })
        .catch(() => {});
    };
    source.onmessage = (e) => {
      try {
        dispatch(JSON.parse(e.data) as ConsoleEvent);
      } catch {
        // A truncated frame is not worth tearing the transcript down for.
      }
    };

    return () => {
      source.close();
      sourceRef.current = null;
    };
  }, [sessionId, forget]);

  const send = useCallback(
    async (text: string) => {
      if (!sessionId || !text.trim()) return;
      await call(`/session/${sessionId}/message`, { text });
    },
    [sessionId, call],
  );

  const respond = useCallback(
    async (requestId: string, approved: boolean) => {
      if (!sessionId) return;
      await call(`/session/${sessionId}/approve`, { requestId, approved });
    },
    [sessionId, call],
  );

  const interrupt = useCallback(async () => {
    if (!sessionId) return;
    await call(`/session/${sessionId}/interrupt`, {});
  }, [sessionId, call]);

  const startNew = useCallback(async (who: Identity) => {
    const identity = { name: who.name.trim(), role: who.role.trim() };
    const { sessionId: id } = await api<{ sessionId: string }>("/session", identity);
    window.localStorage.setItem(STORAGE_KEY, id);
    window.localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
    setKnownIdentity(identity);
    setNeedsIdentity(false);
    sourceRef.current?.close();
    // No reset needed: the new session's snapshot carries a different
    // sessionId, and the reducer clears the transcript on that.
    setSessionId(id);
  }, []);

  return {
    ...state,
    sessionId,
    connected,
    send,
    respond,
    interrupt,
    startNew,
    knownIdentity,
    needsIdentity,
    busy: state.phase === "running" || state.phase === "awaiting_approval",
  };
}
