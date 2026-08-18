import type { ConsoleEvent, SessionPhase } from "@/agent/events";

/**
 * The console's view of a conversation, folded from the agent's event stream.
 *
 * One rule governs this file: **every event goes through `reduce`, including
 * the ones inside a STATE_SNAPSHOT's history.** A reconnecting client receives
 * its backlog as `snapshot.history`, not as live frames, so a reducer that
 * only handled live frames would show a blank transcript after a reconnect and
 * would sit waiting for a RUN_FINISHED that already fired. Measured during the
 * reconnect gate: dropping at seq 6 and returning at seq 18 delivered eleven
 * events — the tool call, every text token and the run's completion — entirely
 * inside the snapshot.
 */

/** One entry in the visible transcript. Tool calls are entries, not annotations. */
export type Turn =
  | { kind: "user"; id: string; text: string }
  | { kind: "text"; id: string; text: string; streaming: boolean }
  | {
      kind: "tool";
      id: string;
      toolName: string;
      input: Record<string, unknown>;
      result?: string;
      isError?: boolean;
      done: boolean;
    }
  | {
      kind: "approval";
      id: string;
      requestId: string;
      toolName: string;
      input: Record<string, unknown>;
      title: string;
      reason: string;
      estimatedCostUsd?: number;
      /** undefined while the client has not answered yet. */
      approved?: boolean;
    }
  | { kind: "skill"; id: string; skill: string }
  /** Something the console tried and was refused. Shown, never hidden. */
  | { kind: "refused"; id: string; toolName: string; reason: string };

export type ChatState = {
  sessionId: string | null;
  phase: SessionPhase;
  turns: Turn[];
  costUsd: number;
  /** Token counts behind the cost, so the figure is legible rather than magic. */
  tokens?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  model?: string;
  skills: string[];
  /** Where this conversation is being recorded, repo-relative. */
  transcriptPath?: string;
  participant?: { name: string; role: string };
  /** The approval blocking the run, if any. Drives the action bar. */
  pending: Extract<Turn, { kind: "approval" }> | null;
  lastSeq: number;
  error: string | null;
};

export const initialState: ChatState = {
  sessionId: null,
  phase: "idle",
  turns: [],
  costUsd: 0,
  skills: [],
  pending: null,
  lastSeq: 0,
  error: null,
};

/** Replace one turn in place, matched by id, without disturbing order. */
function patch(turns: Turn[], id: string, fn: (t: Turn) => Turn): Turn[] {
  const i = turns.findIndex((t) => t.id === id);
  if (i === -1) return turns;
  const next = turns.slice();
  next[i] = fn(next[i]);
  return next;
}

export function reduce(state: ChatState, event: ConsoleEvent): ChatState {
  const s = { ...state, lastSeq: Math.max(state.lastSeq, event.seq) };

  switch (event.type) {
    case "STATE_SNAPSHOT": {
      // A snapshot for the session we are already showing is a reconnect: keep
      // what is on screen, because the server only replays what we missed. A
      // snapshot for a different session is a switch, so start clean.
      const sameSession = state.sessionId === event.sessionId;
      const base: ChatState = {
        ...initialState,
        sessionId: event.sessionId,
        phase: event.phase,
        costUsd: event.costUsd,
        model: event.model,
        skills: event.skills ?? [],
        transcriptPath: event.transcriptPath,
        participant: event.participant,
        tokens: sameSession ? state.tokens : undefined,
        lastSeq: event.seq,
        turns: sameSession ? state.turns : [],
        pending: sameSession ? state.pending : null,
      };
      // Fold the backlog through this same function so replayed and live events
      // cannot diverge.
      return event.history.reduce(reduce, base);
    }

    case "SESSION_INFO":
      return { ...s, model: event.model, skills: event.skills };

    case "PHASE_CHANGED":
      return { ...s, phase: event.phase };

    case "RUN_STARTED":
      return { ...s, phase: "running", error: null };

    case "RUN_FINISHED":
      return {
        ...s,
        phase: "idle",
        costUsd: event.costUsd,
        tokens: event.tokens ?? s.tokens,
        // A run cannot end with an approval still open.
        pending: null,
        turns: s.turns.map((t) =>
          t.kind === "text" && t.streaming ? { ...t, streaming: false } : t,
        ),
      };

    case "RUN_ERROR":
      return { ...s, phase: "error", error: event.message, pending: null };

    case "USER_MESSAGE":
      return {
        ...s,
        turns: [...s.turns, { kind: "user", id: `u${event.seq}`, text: event.text }],
      };

    case "TEXT_MESSAGE_START":
      if (s.turns.some((t) => t.id === event.messageId)) return s;
      return {
        ...s,
        turns: [
          ...s.turns,
          { kind: "text", id: event.messageId, text: "", streaming: true },
        ],
      };

    case "TEXT_MESSAGE_CONTENT":
      return {
        ...s,
        turns: patch(s.turns, event.messageId, (t) =>
          t.kind === "text" ? { ...t, text: t.text + event.delta } : t,
        ),
      };

    case "TEXT_MESSAGE_END":
      return {
        ...s,
        turns: patch(s.turns, event.messageId, (t) =>
          t.kind === "text" ? { ...t, streaming: false } : t,
        ),
      };

    case "TOOL_CALL_START":
      if (s.turns.some((t) => t.id === event.toolCallId)) return s;
      return {
        ...s,
        turns: [
          ...s.turns,
          {
            kind: "tool",
            id: event.toolCallId,
            toolName: event.toolName,
            input: event.input,
            done: false,
          },
        ],
      };

    case "TOOL_CALL_RESULT":
      return {
        ...s,
        turns: patch(s.turns, event.toolCallId, (t) =>
          t.kind === "tool"
            ? { ...t, result: event.content, isError: event.isError, done: true }
            : t,
        ),
      };

    case "APPROVAL_REQUESTED": {
      const turn: Extract<Turn, { kind: "approval" }> = {
        kind: "approval",
        id: event.requestId,
        requestId: event.requestId,
        toolName: event.toolName,
        input: event.input,
        title: event.title,
        reason: event.reason,
        estimatedCostUsd: event.estimatedCostUsd,
      };
      if (s.turns.some((t) => t.id === event.requestId)) return { ...s, pending: turn };
      return { ...s, turns: [...s.turns, turn], pending: turn };
    }

    case "APPROVAL_RESOLVED":
      return {
        ...s,
        pending: null,
        turns: patch(s.turns, event.requestId, (t) =>
          t.kind === "approval" ? { ...t, approved: event.approved } : t,
        ),
      };

    case "PERMISSION_DENIED":
      return {
        ...s,
        turns: [
          ...s.turns,
          { kind: "refused", id: `d${event.seq}`, toolName: event.toolName, reason: event.reason },
        ],
      };

    case "SKILL_STARTED":
      return {
        ...s,
        turns: [...s.turns, { kind: "skill", id: `k${event.seq}`, skill: event.skill }],
      };

    default:
      // An SDK upgrade may introduce events this build has never seen. Ignoring
      // them is correct: the transcript stays readable rather than crashing.
      return s;
  }
}
