import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { MAX_TOOL_RESULT_CHARS } from "./config.ts";
import type { ConsoleEvent } from "./events.ts";
import { redactPaths, redactValue } from "./redact.ts";

/** ConsoleEvent before the session stamps it with a sequence number. */
type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type EmittedEvent = DistOmit<ConsoleEvent, "seq">;

/**
 * Translates the SDK's message stream into console events.
 *
 * The SDK's SDKMessage union has 37 members and grows. We translate the handful
 * the client needs and drop the rest silently, so an SDK upgrade adds new
 * variants without breaking the console.
 *
 * Two ordering notes that matter:
 *
 * 1. Text streams token by token from `stream_event`, but tool arguments are
 *    taken from the *completed* `assistant` message rather than reassembled
 *    from `input_json_delta` fragments. A tool card therefore appears when the
 *    model finishes composing the call rather than as it types the arguments.
 *    That costs a fraction of a second and saves a partial-JSON parser.
 * 2. Because of (1), an assistant message's text has usually already been
 *    streamed. We track which message ids streamed and only emit text wholesale
 *    for ones that did not, so a replayed or non-streaming turn is not lost.
 */
export class MessageTranslator {
  /** Message ids whose text arrived as deltas, so we do not repeat it. */
  private streamedText = new Set<string>();
  /** Content-block index -> message id, for the currently streaming message. */
  private openTextBlocks = new Map<number, string>();
  private currentMessageId: string | null = null;

  model?: string;
  skills?: string[];

  /**
   * `enabledSkills` is what we asked for, which is not what the SDK reports.
   * The init message's `skills` field lists every skill discovered on disk
   * (measured: 28 on a developer machine with personal skills installed),
   * while the `skills` option filters what the model may actually see
   * (measured: the model listed exactly our thirteen). The console must show
   * the client the second number, so we carry it ourselves.
   */
  constructor(private readonly enabledSkills: string[] = []) {}

  translate(msg: SDKMessage): EmittedEvent[] {
    switch (msg.type) {
      case "system":
        return this.onSystem(msg);
      case "stream_event":
        return this.onStreamEvent(msg);
      case "assistant":
        return this.onAssistant(msg);
      case "user":
        return this.onUser(msg);
      case "result":
        return this.onResult(msg);
      default:
        return [];
    }
  }

  private onSystem(msg: Extract<SDKMessage, { type: "system" }>): EmittedEvent[] {
    if (msg.subtype === "init") {
      this.model = msg.model;
      this.skills = this.enabledSkills.length ? this.enabledSkills : (msg.skills ?? []);
      return [{ type: "SESSION_INFO", model: msg.model, skills: this.skills }];
    }

    // A refusal the auto classifier settled, so the participant was never asked.
    // Hook denials do not arrive here (sdk.d.ts is explicit that they resolve
    // before this fires); the session emits those itself from the hook.
    if (msg.subtype === "permission_denied") {
      return [
        {
          type: "PERMISSION_DENIED",
          toolName: msg.tool_name,
          reason: redactPaths(msg.decision_reason ?? msg.message),
        },
      ];
    }
    return [];
  }

  /** Token-level text streaming. Everything else in the raw event stream is ignored. */
  private onStreamEvent(
    msg: Extract<SDKMessage, { type: "stream_event" }>,
  ): EmittedEvent[] {
    const ev = msg.event as {
      type: string;
      index?: number;
      message?: { id?: string };
      content_block?: { type?: string };
      delta?: { type?: string; text?: string };
    };

    if (ev.type === "message_start") {
      this.currentMessageId = ev.message?.id ?? msg.uuid;
      return [];
    }

    if (ev.type === "content_block_start" && ev.content_block?.type === "text") {
      const id = `${this.currentMessageId ?? msg.uuid}:${ev.index ?? 0}`;
      this.openTextBlocks.set(ev.index ?? 0, id);
      if (this.currentMessageId) this.streamedText.add(this.currentMessageId);
      return [{ type: "TEXT_MESSAGE_START", messageId: id }];
    }

    if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
      const id = this.openTextBlocks.get(ev.index ?? 0);
      if (!id || !ev.delta.text) return [];
      return [{ type: "TEXT_MESSAGE_CONTENT", messageId: id, delta: ev.delta.text }];
    }

    if (ev.type === "content_block_stop") {
      const id = this.openTextBlocks.get(ev.index ?? 0);
      if (!id) return [];
      this.openTextBlocks.delete(ev.index ?? 0);
      return [{ type: "TEXT_MESSAGE_END", messageId: id }];
    }

    return [];
  }

  private onAssistant(
    msg: Extract<SDKMessage, { type: "assistant" }>,
  ): EmittedEvent[] {
    const out: EmittedEvent[] = [];
    const messageId = msg.message.id ?? msg.uuid;
    const blocks = (msg.message.content ?? []) as unknown[];

    for (const raw of blocks) {
      const block = raw as {
        type?: string;
        text?: string;
        id?: string;
        name?: string;
        input?: Record<string, unknown>;
      };

      if (block.type === "text") {
        // Only if the deltas did not already carry it.
        if (!this.streamedText.has(messageId) && block.text) {
          const id = `${messageId}:full`;
          out.push({ type: "TEXT_MESSAGE_START", messageId: id });
          out.push({ type: "TEXT_MESSAGE_CONTENT", messageId: id, delta: block.text });
          out.push({ type: "TEXT_MESSAGE_END", messageId: id });
        }
        continue;
      }

      if (block.type === "tool_use" && block.id && block.name) {
        const input = redactValue(block.input ?? {});
        out.push({
          type: "TOOL_CALL_START",
          toolCallId: block.id,
          toolName: block.name,
          input,
        });
        // A Skill call drives the run timeline, so the client can see the shape
        // of a long interview rather than an undifferentiated wait.
        if (block.name === "Skill" && typeof input.command === "string") {
          out.push({ type: "SKILL_STARTED", skill: input.command });
        } else if (block.name === "Skill" && typeof input.skill === "string") {
          out.push({ type: "SKILL_STARTED", skill: input.skill });
        }
      }
    }

    this.streamedText.delete(messageId);
    return out;
  }

  /** User messages in the SDK stream are tool results being fed back to the model. */
  private onUser(msg: Extract<SDKMessage, { type: "user" }>): EmittedEvent[] {
    const out: EmittedEvent[] = [];
    const content = msg.message?.content;
    if (!Array.isArray(content)) return out;

    for (const raw of content) {
      const block = raw as {
        type?: string;
        tool_use_id?: string;
        is_error?: boolean;
        content?: unknown;
      };
      if (block.type !== "tool_result" || !block.tool_use_id) continue;
      out.push({
        type: "TOOL_CALL_RESULT",
        toolCallId: block.tool_use_id,
        content: redactPaths(truncate(flattenContent(block.content))),
        isError: block.is_error === true,
      });
    }
    return out;
  }

  private onResult(msg: Extract<SDKMessage, { type: "result" }>): EmittedEvent[] {
    // The session emits RUN_FINISHED itself so it can carry cumulative cost;
    // the raw numbers are read from the message there.
    void msg;
    return [];
  }
}

/** Tool results arrive as a string or as a content-block array. Flatten to text. */
function flattenContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((b) => {
      const block = b as { type?: string; text?: string };
      return block.type === "text" ? (block.text ?? "") : `[${block.type ?? "content"}]`;
    })
    .join("\n");
}

function truncate(text: string): string {
  if (text.length <= MAX_TOOL_RESULT_CHARS) return text;
  const omitted = text.length - MAX_TOOL_RESULT_CHARS;
  return `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n… ${omitted.toLocaleString()} more characters`;
}
