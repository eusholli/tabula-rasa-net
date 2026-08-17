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
 */

const STORAGE_KEY = "console.sessionId";

export type ChatApi = ChatState & {
  connected: boolean;
  send: (text: string) => Promise<void>;
  respond: (requestId: string, approved: boolean) => Promise<void>;
  interrupt: () => Promise<void>;
  startNew: () => Promise<void>;
  busy: boolean;
};

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/agent${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json()) as T & { message?: string; error?: string };
  if (!res.ok) throw new Error(data.message ?? data.error ?? `request failed (${res.status})`);
  return data;
}

export function useAgentStream(): ChatApi {
  const [state, dispatch] = useReducer(reduce, initialState);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  // Resolve which session to attach to: the stored one if the server still has
  // it, otherwise a fresh one.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        try {
          const { sessions } = await api<{ sessions: { id: string }[] }>("/sessions");
          if (sessions.some((s) => s.id === stored)) {
            if (!cancelled) setSessionId(stored);
            return;
          }
        } catch {
          // Agent down. Fall through and try to create; the error surfaces there.
        }
      }
      try {
        const { sessionId: id } = await api<{ sessionId: string }>("/session", {});
        window.localStorage.setItem(STORAGE_KEY, id);
        if (!cancelled) setSessionId(id);
      } catch {
        if (!cancelled) setConnected(false);
      }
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
    source.onerror = () => setConnected(false);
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
  }, [sessionId]);

  const send = useCallback(
    async (text: string) => {
      if (!sessionId || !text.trim()) return;
      await api(`/session/${sessionId}/message`, { text });
    },
    [sessionId],
  );

  const respond = useCallback(
    async (requestId: string, approved: boolean) => {
      if (!sessionId) return;
      await api(`/session/${sessionId}/approve`, { requestId, approved });
    },
    [sessionId],
  );

  const interrupt = useCallback(async () => {
    if (!sessionId) return;
    await api(`/session/${sessionId}/interrupt`, {});
  }, [sessionId]);

  const startNew = useCallback(async () => {
    const { sessionId: id } = await api<{ sessionId: string }>("/session", {});
    window.localStorage.setItem(STORAGE_KEY, id);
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
    busy: state.phase === "running" || state.phase === "awaiting_approval",
  };
}
