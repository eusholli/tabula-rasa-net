import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import {
  query,
  type CanUseTool,
  type HookCallback,
  type Query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { DEFAULT_MODEL, MAX_HISTORY_EVENTS, REPO_ROOT } from "./config.ts";
import type { ConsoleEvent, SessionPhase } from "./events.ts";
import { isHistorical } from "./events.ts";
import { decide } from "./permissions.ts";
import { redactPaths, redactValue } from "./redact.ts";
import { MessageTranslator, type EmittedEvent } from "./stream.ts";

/**
 * A conversation with the agent, owned by the server rather than the browser.
 *
 * This is what makes a closed laptop harmless: the run continues here, events
 * accumulate in `history`, and a reconnecting browser replays from the last
 * sequence number it saw. The browser is a viewer, never the owner.
 *
 * We use the SDK's streaming input mode — one long-lived `query()` fed by an
 * input queue — rather than a fresh `resume` per turn. A strategy interview is
 * one conversation in which the agent asks and waits, and that maps directly
 * onto a query whose input iterable has not yet produced its next message.
 */

/** A queue that reads as an async iterable, so it can be handed to `query()` as the prompt. */
class InputQueue<T> {
  private items: T[] = [];
  private waiting: ((r: IteratorResult<T>) => void)[] = [];
  private closed = false;

  push(item: T): void {
    if (this.closed) return;
    const waiter = this.waiting.shift();
    if (waiter) waiter({ value: item, done: false });
    else this.items.push(item);
  }

  close(): void {
    this.closed = true;
    for (const w of this.waiting) w({ value: undefined as never, done: true });
    this.waiting = [];
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<T> {
    for (;;) {
      const item = this.items.shift();
      if (item !== undefined) {
        yield item;
        continue;
      }
      if (this.closed) return;
      const next = await new Promise<IteratorResult<T>>((resolve) => this.waiting.push(resolve));
      if (next.done) return;
      yield next.value;
    }
  }
}

export type Subscriber = (event: ConsoleEvent) => void;

export class Session {
  readonly id = randomUUID();
  readonly createdAt = new Date().toISOString();

  private seq = 0;
  private history: ConsoleEvent[] = [];
  private subscribers = new Set<Subscriber>();
  private pending = new Map<string, (approved: boolean) => void>();
  private input = new InputQueue<SDKUserMessage>();
  /** The repo's own skills, resolved once so the console and the SDK agree. */
  private enabledSkills = discoverProjectSkills();
  private translator = new MessageTranslator(this.enabledSkills);
  private q: Query | null = null;
  private pump: Promise<void> | null = null;

  phase: SessionPhase = "idle";
  costUsd = 0;
  turns = 0;
  title = "New conversation";

  /** Session-level model override, so the operator can raise strategy work to Opus. */
  constructor(private readonly model: string = DEFAULT_MODEL) {}

  // ---- event plumbing ----------------------------------------------------

  private emit(event: EmittedEvent): ConsoleEvent {
    const full = { ...event, seq: ++this.seq } as ConsoleEvent;
    if (isHistorical(full)) {
      this.history.push(full);
      if (this.history.length > MAX_HISTORY_EVENTS) {
        this.history.splice(0, this.history.length - MAX_HISTORY_EVENTS);
      }
    }
    for (const s of this.subscribers) {
      try {
        s(full);
      } catch {
        // A dead writer must never take down the run.
      }
    }
    return full;
  }

  private setPhase(phase: SessionPhase): void {
    if (this.phase === phase) return;
    this.phase = phase;
    this.emit({ type: "PHASE_CHANGED", phase });
  }

  /**
   * Attach a viewer. `sinceSeq` replays everything newer, so a browser that
   * dropped mid-run catches up rather than starting blank.
   */
  subscribe(fn: Subscriber, sinceSeq = 0): () => void {
    const snapshot: ConsoleEvent = {
      type: "STATE_SNAPSHOT",
      seq: this.seq,
      sessionId: this.id,
      phase: this.phase,
      history: this.history.filter((e) => e.seq > sinceSeq),
      model: this.translator.model ?? this.model,
      skills: this.translator.skills ?? this.enabledSkills,
      costUsd: this.costUsd,
    };
    fn(snapshot);
    this.subscribers.add(fn);
    return () => this.subscribers.delete(fn);
  }

  get viewerCount(): number {
    return this.subscribers.size;
  }

  // ---- permissions -------------------------------------------------------

  /**
   * The complete gate. Unlike `canUseTool`, a PreToolUse hook is consulted for
   * every tool call, so the policy is not silently skipped for calls the CLI
   * already considers safe.
   *
   * This matters more than it sounds. Measured before the hook existed: a Bash
   * `whoami` ran to completion without the policy ever being asked, because the
   * CLI's own sandbox auto-approved it and `canUseTool` is only consulted when
   * the CLI decides to prompt. The two mechanisms compose exactly as the SDK's
   * own shadowing warning suggests: the hook decides policy for everything, and
   * an 'ask' from here escalates into the permission prompt that drives
   * `canUseTool`, which is where a human gets to answer.
   */
  private preToolUse: HookCallback = async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    const decision = decide(input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);

    const permissionDecision =
      decision.kind === "allow" ? "allow" : decision.kind === "deny" ? "deny" : "ask";

    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision,
        permissionDecisionReason:
          decision.kind === "allow"
            ? "Routine work inside the project."
            : decision.kind === "deny"
              ? decision.reason
              : decision.reason,
      },
    };
  };

  private canUseTool: CanUseTool = async (toolName, input, opts) => {
    const decision = decide(toolName, input as Record<string, unknown>);

    if (decision.kind === "allow") return { behavior: "allow", updatedInput: input };
    if (decision.kind === "deny") return { behavior: "deny", message: decision.reason };

    const requestId = opts.requestId ?? randomUUID();
    this.emit({
      type: "APPROVAL_REQUESTED",
      requestId,
      toolName,
      input: redactValue(input as Record<string, unknown>),
      title: decision.title,
      // The policy quotes resolved paths back at the client when it refuses
      // something, so this needs the same scrub the tool stream gets.
      reason: redactPaths(decision.reason),
      estimatedCostUsd: decision.estimatedCostUsd,
    });
    this.setPhase("awaiting_approval");

    const approved = await new Promise<boolean>((resolve) => {
      this.pending.set(requestId, resolve);
      // If the run is cancelled while parked, stop waiting.
      opts.signal.addEventListener("abort", () => resolve(false), { once: true });
    });

    this.pending.delete(requestId);
    this.emit({ type: "APPROVAL_RESOLVED", requestId, approved });
    this.setPhase("running");

    return approved
      ? { behavior: "allow", updatedInput: input }
      : {
          behavior: "deny",
          message:
            "The client declined this action. Do not try it again; continue with what you can do without it, and tell them what you skipped.",
        };
  };

  /** Resolve a parked approval. Returns false when the request is unknown or already answered. */
  resolveApproval(requestId: string, approved: boolean): boolean {
    const resolve = this.pending.get(requestId);
    if (!resolve) return false;
    resolve(approved);
    return true;
  }

  // ---- conversation ------------------------------------------------------

  /** Send a client turn. Starts the query on the first call. */
  send(text: string): void {
    if (this.title === "New conversation") {
      this.title = text.length > 60 ? `${text.slice(0, 57)}…` : text;
    }

    this.emit({ type: "USER_MESSAGE", text, at: new Date().toISOString() });

    const message: SDKUserMessage = {
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
      // The SDK treats unattributed input as untrusted at strict gates; this is
      // a person typing, so say so.
      origin: { kind: "human" },
    };

    if (!this.q) this.start();
    this.input.push(message);

    const runId = randomUUID();
    this.currentRunId = runId;
    this.runStartedAt = Date.now();
    this.emit({ type: "RUN_STARTED", runId, startedAt: new Date().toISOString() });
    this.setPhase("running");
  }

  private currentRunId: string | null = null;
  private runStartedAt = 0;

  private start(): void {
    const consoleMode = loadConsoleMode();

    this.q = query({
      prompt: this.input,
      options: {
        cwd: REPO_ROOT,
        // 'project' only. It is required for CLAUDE.md and .clinerules to load,
        // and excluding 'user' keeps the operator's own machine settings out of
        // a client's session — measured: adding 'user' pulled 16 personal
        // skills into the client's skill list alongside the repo's own.
        settingSources: ["project"],
        // The repo's skills, named explicitly rather than 'all'. Same result on
        // a clean box, but deterministic on a developer machine, and it keeps a
        // stray skill in a parent directory out of a client conversation.
        skills: this.enabledSkills,
        systemPrompt: consoleMode
          ? { type: "preset", preset: "claude_code", append: consoleMode }
          : { type: "preset", preset: "claude_code" },
        // Never bypassPermissions. canUseTool is the gate.
        permissionMode: "default",
        canUseTool: this.canUseTool,
        hooks: { PreToolUse: [{ hooks: [this.preToolUse] }] },
        includePartialMessages: true,
        persistSession: true,
        model: this.model,
        stderr: (d) => process.stderr.write(`[sdk] ${d}`),
      },
    });

    this.pump = this.consume();
  }

  private async consume(): Promise<void> {
    if (!this.q) return;
    try {
      for await (const msg of this.q) {
        for (const e of this.translator.translate(msg)) this.emit(e);

        if (msg.type === "result") {
          this.costUsd += msg.total_cost_usd ?? 0;
          this.turns += msg.num_turns ?? 0;
          this.emit({
            type: "RUN_FINISHED",
            runId: this.currentRunId ?? "unknown",
            costUsd: this.costUsd,
            turns: msg.num_turns ?? 0,
            durationMs: Date.now() - this.runStartedAt,
          });
          this.setPhase("idle");
        }
      }
    } catch (err) {
      this.emit({
        type: "RUN_ERROR",
        runId: this.currentRunId ?? "unknown",
        message: (err as Error).message,
      });
      this.setPhase("error");
    }
  }

  /** Stop the current run but keep the conversation open. */
  async interrupt(): Promise<void> {
    for (const [id, resolve] of this.pending) {
      resolve(false);
      this.pending.delete(id);
    }
    await this.q?.interrupt();
    this.setPhase("idle");
  }

  /** End the conversation and release the query. */
  async close(): Promise<void> {
    this.input.close();
    await this.q?.interrupt().catch(() => {});
    await this.pump?.catch(() => {});
    this.subscribers.clear();
  }
}

/**
 * The skills this repo ships, read from the tracked `.claude/skills/` symlink
 * registry. Read at runtime rather than listed here, so the file promotes to
 * the template and to any instance without edits.
 */
function discoverProjectSkills(): string[] {
  const dir = path.join(REPO_ROOT, ".claude", "skills");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() || e.isSymbolicLink())
    .map((e) => e.name)
    .filter((name) => fs.existsSync(path.join(dir, name, "SKILL.md")))
    .sort();
}

/**
 * The one place skills adapt to the console. Appended to the system prompt so
 * the thirteen SKILL.md files stay untouched.
 */
function loadConsoleMode(): string | null {
  const p = path.join(REPO_ROOT, ".cline", "shared", "references", "console-mode.md");
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, "utf8");
}

// ---- registry ------------------------------------------------------------

const sessions = new Map<string, Session>();

export function createSession(model?: string): Session {
  const s = new Session(model);
  sessions.set(s.id, s);
  return s;
}

export function getSession(id: string): Session | undefined {
  return sessions.get(id);
}

export function listSessions(): Session[] {
  return [...sessions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * One active run at a time across the whole repo. Two runs against one working
 * tree corrupt each other, and no client-facing feature is worth that.
 */
export function busySessionId(): string | null {
  for (const s of sessions.values()) {
    if (s.phase === "running" || s.phase === "awaiting_approval") return s.id;
  }
  return null;
}
