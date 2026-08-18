/**
 * The wire vocabulary between the agent service and the console.
 *
 * Event names deliberately follow the AG-UI protocol's nouns (RUN_STARTED,
 * TEXT_MESSAGE_CONTENT, TOOL_CALL_START, …). We do not depend on AG-UI or its
 * Claude adapter — that package is a major version behind the SDK and has not
 * shipped since May 2026 — but borrowing the vocabulary costs nothing today and
 * keeps a future translation mechanical if we ever want a second surface.
 *
 * Every event carries a monotonic `seq` scoped to its session. The console
 * sends the last seq it saw as `Last-Event-ID` when it reconnects, and the
 * server replays from there, so a closed laptop loses nothing.
 */

/** Where a session is in its lifecycle. Drives the console's input affordance. */
export type SessionPhase =
  | "idle" // waiting for the client to say something
  | "running" // the agent is working
  | "awaiting_approval" // blocked on a permission decision in the browser
  | "error";

export type ConsoleEvent =
  // ---- session lifecycle -------------------------------------------------
  /** First frame on any stream. Full state so a fresh or reconnecting client can render immediately. */
  | {
      type: "STATE_SNAPSHOT";
      seq: number;
      sessionId: string;
      phase: SessionPhase;
      /** Everything said so far, in order. Replayed on reconnect. */
      history: ConsoleEvent[];
      model?: string;
      /** Skills the SDK discovered. Proves the thirteen loaded. */
      skills?: string[];
      /** Cumulative spend for this session, in USD. */
      costUsd: number;
      /** Where this conversation is being recorded, repo-relative. */
      transcriptPath?: string;
      /** Who the console believes it is talking to, from POST /session. */
      participant?: { name: string; role: string };
    }
  /**
   * Emitted once the SDK reports what it actually loaded. The snapshot a client
   * receives on first subscribe is sent before the query starts, so this is how
   * the console learns the real model and skill list.
   */
  | { type: "SESSION_INFO"; seq: number; model: string; skills: string[] }
  | { type: "RUN_STARTED"; seq: number; runId: string; startedAt: string }
  | {
      type: "RUN_FINISHED";
      seq: number;
      runId: string;
      /** Cumulative session spend after this run. */
      costUsd: number;
      turns: number;
      durationMs: number;
      /**
       * Token counts behind the dollar figure, summed across every model the
       * run used. Shown beside the cost so a client can see what the estimate
       * is made of rather than being handed a bare number.
       */
      tokens?: {
        input: number;
        output: number;
        cacheRead: number;
        cacheWrite: number;
      };
    }
  | { type: "RUN_ERROR"; seq: number; runId: string; message: string }

  // ---- conversation ------------------------------------------------------
  /** A client turn, echoed back so history has one ordered source of truth. */
  | { type: "USER_MESSAGE"; seq: number; text: string; at: string }
  | { type: "TEXT_MESSAGE_START"; seq: number; messageId: string }
  /** Token-level delta. Many of these per message. */
  | { type: "TEXT_MESSAGE_CONTENT"; seq: number; messageId: string; delta: string }
  | { type: "TEXT_MESSAGE_END"; seq: number; messageId: string }

  // ---- tools -------------------------------------------------------------
  /**
   * The agent is about to use a tool. `input` is the complete arguments —
   * the console renders these through a per-tool component, never as JSON.
   */
  | {
      type: "TOOL_CALL_START";
      seq: number;
      toolCallId: string;
      toolName: string;
      input: Record<string, unknown>;
    }
  | {
      type: "TOOL_CALL_RESULT";
      seq: number;
      toolCallId: string;
      /** Already truncated server-side; the console never receives a megabyte of file. */
      content: string;
      isError: boolean;
    }

  // ---- permissions -------------------------------------------------------
  /**
   * A tool call hit the permission policy and is parked. The run is suspended
   * until POST /session/:id/approve arrives with a matching requestId.
   */
  | {
      type: "APPROVAL_REQUESTED";
      seq: number;
      requestId: string;
      toolName: string;
      input: Record<string, unknown>;
      /** Plain-English sentence for the client. Never a tool signature. */
      title: string;
      /** Why the policy stopped here, in the client's language. */
      reason: string;
      /** Set when the action costs money, so the card can say so. */
      estimatedCostUsd?: number;
    }
  | {
      type: "APPROVAL_RESOLVED";
      seq: number;
      requestId: string;
      approved: boolean;
    }
  /**
   * A tool call was refused without ever reaching the client: either the policy
   * denied it outright or the auto classifier declined it. Surfaced so a
   * participant sees that the console tried something and could not, rather
   * than watching it silently skip.
   */
  | {
      type: "PERMISSION_DENIED";
      seq: number;
      toolName: string;
      reason: string;
    }

  // ---- progress ----------------------------------------------------------
  /** A skill was invoked. Drives the run timeline so a long interview has visible shape. */
  | { type: "SKILL_STARTED"; seq: number; skill: string }
  /** Phase transitions, so the console knows whether to show an input box. */
  | { type: "PHASE_CHANGED"; seq: number; phase: SessionPhase };

/** Events worth keeping in replay history. Snapshots are rebuilt, never stored. */
export function isHistorical(e: ConsoleEvent): boolean {
  return e.type !== "STATE_SNAPSHOT" && e.type !== "PHASE_CHANGED";
}
