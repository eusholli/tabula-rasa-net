import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import {
  query,
  type CanUseTool,
  type EffortLevel,
  type HookCallback,
  type ModelUsage,
  type Query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { DEFAULT_EFFORT, DEFAULT_MODEL, MAX_HISTORY_EVENTS, REPO_ROOT } from "./config.ts";
import type { ConsoleEvent, SessionPhase } from "./events.ts";
import { isHistorical } from "./events.ts";
import { decide } from "./permissions.ts";
import { redactPaths, redactValue } from "./redact.ts";
import { MessageTranslator, type EmittedEvent } from "./stream.ts";
import { Transcript, type Participant } from "./transcript.ts";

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
 *
 * The session also owns the record. Every turn, both sides of it, goes to a
 * `Transcript` that writes one file and commits it on a ref named for this
 * session. The model is not involved in that and has no write tool to be
 * involved with: the conversation is captured whatever it says or forgets.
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
  /**
   * One skill, not thirteen. The console is the strategy conversation, and a
   * client who wanted a website build or a geo audit would be asking for a job
   * this lane cannot run anyway now that it cannot write.
   *
   * The SDK is explicit that `skills` is a context filter rather than a sandbox
   * (sdk.d.ts): the other twelve stay on disk and are readable. permissions.ts
   * is the guarantee; this is the focus.
   */
  private readonly enabledSkills = ["strategy"];
  private translator = new MessageTranslator(this.enabledSkills);
  private q: Query | null = null;
  private pump: Promise<void> | null = null;
  private readonly transcript: Transcript;
  /** Assistant text accumulating per message id, flushed to the transcript at end of block. */
  private openText = new Map<string, string>();

  phase: SessionPhase = "idle";
  /** Last event, viewer attach or viewer detach, in ms. The reaper reads it. */
  lastActive = Date.now();
  costUsd = 0;
  turns = 0;
  title = "New conversation";

  constructor(participant?: Partial<Participant>) {
    this.transcript = new Transcript(this.id, this.createdAt, DEFAULT_MODEL, DEFAULT_EFFORT);
    if (participant) this.transcript.setParticipant(participant);
  }

  /** Where this conversation is being written, repo-relative. Shown to the client. */
  get transcriptPath(): string {
    return this.transcript.relPath;
  }

  get participant(): Participant {
    return this.transcript.who;
  }

  // ---- event plumbing ----------------------------------------------------

  private emit(event: EmittedEvent): ConsoleEvent {
    this.lastActive = Date.now();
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
      model: this.translator.model ?? DEFAULT_MODEL,
      skills: this.translator.skills ?? this.enabledSkills,
      costUsd: this.costUsd,
      transcriptPath: this.transcript.relPath,
      participant: this.transcript.who,
    };
    fn(snapshot);
    this.subscribers.add(fn);
    this.lastActive = Date.now();
    return () => {
      this.subscribers.delete(fn);
      this.lastActive = Date.now();
    };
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

    // The SDK's own permission_denied message does not fire for hook denials
    // (they resolve before that path runs), so the refusal is announced here or
    // not at all. A participant should see the console hit a wall rather than
    // watch it quietly change the subject.
    if (decision.kind === "deny") {
      const reason = redactPaths(decision.reason);
      this.emit({ type: "PERMISSION_DENIED", toolName: input.tool_name, reason });
      this.transcript.recordRefusal(input.tool_name, reason);
    }

    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision,
        permissionDecisionReason:
          decision.kind === "allow" ? "Reading the project, which the console may do." : decision.reason,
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
    this.transcript.recordParticipant(text);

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
        // Named explicitly rather than 'all', so a stray skill in a parent
        // directory can never appear in a client conversation.
        skills: this.enabledSkills,
        systemPrompt: consoleMode
          ? { type: "preset", preset: "claude_code", append: consoleMode }
          : { type: "preset", preset: "claude_code" },
        /**
         * 'auto' hands whatever the hook left as 'ask' to a model classifier
         * instead of to the browser. That is a deliberate loosening of the
         * 'default' this shipped with, and it is safe here only because the
         * hook denies every write, every git call and every path out of the
         * repo before the classifier is consulted: the widest thing the
         * classifier can approve is a read.
         *
         * The point is the client's experience. A participant asked to approve
         * `stat strategy.md` learns nothing and cannot judge it; an approval
         * card should mean a real decision. Never bypassPermissions, which
         * would skip the hook's escalation path as well.
         */
        permissionMode: "auto",
        canUseTool: this.canUseTool,
        hooks: { PreToolUse: [{ hooks: [this.preToolUse] }] },
        includePartialMessages: true,
        persistSession: true,
        // Pinned, not chosen per session. See config.ts.
        model: DEFAULT_MODEL,
        effort: DEFAULT_EFFORT as EffortLevel,
        stderr: (d) => process.stderr.write(`[sdk] ${d}`),
      },
    });

    this.pump = this.consume();
  }

  private async consume(): Promise<void> {
    if (!this.q) return;
    try {
      for await (const msg of this.q) {
        for (const e of this.translator.translate(msg)) {
          this.captureAssistantText(e);
          this.emit(e);
        }

        if (msg.type === "result") {
          /**
           * Assignment, not `+=`. `total_cost_usd` is documented as the running
           * total for the whole `query()` call, and a streaming-input session
           * like this one is a single call, so every result carries the sum so
           * far. Adding them showed roughly N(N+1)/2 turn-costs: three times the
           * real figure by turn five, ten times by turn twenty. `num_turns` is
           * cumulative in the same way.
           */
          this.costUsd = msg.total_cost_usd ?? this.costUsd;
          this.turns = msg.num_turns ?? this.turns;
          this.emit({
            type: "RUN_FINISHED",
            runId: this.currentRunId ?? "unknown",
            costUsd: this.costUsd,
            turns: this.turns,
            durationMs: Date.now() - this.runStartedAt,
            tokens: sumUsage(msg.modelUsage),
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

  /**
   * Reassemble the console's own words for the record.
   *
   * The text the client reads arrives as deltas, so the transcript is built
   * from the same stream rather than from a second copy of the message. A block
   * is written when it closes, which is also when the client has finished
   * reading it.
   */
  private captureAssistantText(e: EmittedEvent): void {
    if (e.type === "TEXT_MESSAGE_START") {
      this.openText.set(e.messageId, "");
      return;
    }
    if (e.type === "TEXT_MESSAGE_CONTENT") {
      this.openText.set(e.messageId, (this.openText.get(e.messageId) ?? "") + e.delta);
      return;
    }
    if (e.type === "TEXT_MESSAGE_END") {
      const text = this.openText.get(e.messageId);
      this.openText.delete(e.messageId);
      if (text) this.transcript.recordConsole(text);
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
    await this.transcript.settle();
    this.subscribers.clear();
  }
}

/**
 * Tokens behind the cost, across every model a run touched.
 *
 * `usage` is the tempting field and the wrong one: the SDK marks it main-agent
 * only and per-turn, while `modelUsage` covers the same calls the cost figure
 * does. Reading a different denominator than the numerator would produce a
 * token count that quietly disagrees with the dollars beside it.
 */
function sumUsage(
  modelUsage: Record<string, ModelUsage> | undefined,
): { input: number; output: number; cacheRead: number; cacheWrite: number } | undefined {
  if (!modelUsage) return undefined;
  const total = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  for (const u of Object.values(modelUsage)) {
    total.input += u.inputTokens ?? 0;
    total.output += u.outputTokens ?? 0;
    total.cacheRead += u.cacheReadInputTokens ?? 0;
    total.cacheWrite += u.cacheCreationInputTokens ?? 0;
  }
  return total;
}

/**
 * The console's mandate, appended to the preset system prompt.
 *
 * It lives in the repo rather than in this file so it is reviewed as writing,
 * alongside the skills it constrains, and so the strategy SKILL.md stays
 * untouched by console concerns.
 */
function loadConsoleMode(): string | null {
  const p = path.join(REPO_ROOT, ".cline", "shared", "references", "console-mode.md");
  if (!fs.existsSync(p)) return null;
  return fs.readFileSync(p, "utf8");
}

// ---- registry ------------------------------------------------------------

const sessions = new Map<string, Session>();

export function createSession(participant?: Partial<Participant>): Session {
  const s = new Session(participant);
  sessions.set(s.id, s);
  return s;
}

/**
 * Whether a conversation can be closed. Nobody is watching it, it is not mid-run
 * or waiting on an approval, and nothing has happened in it for `idleMs`.
 *
 * Without this the registry only grew. Every conversation kept its CLI process
 * until the agent restarted, `/health` never reported zero sessions so the sync
 * deferred every agent update, and the chat collector treated every transcript
 * as still open and collected none of them.
 */
export function reapable(
  s: Pick<Session, "phase" | "viewerCount" | "lastActive">,
  now: number,
  idleMs: number,
): boolean {
  if (s.phase === "running" || s.phase === "awaiting_approval") return false;
  if (s.viewerCount > 0) return false;
  return now - s.lastActive >= idleMs;
}

/** Minutes a conversation may sit idle before it is closed. Read late, after loadEnv. */
export function idleMs(): number {
  const n = Number(process.env.CONSOLE_SESSION_IDLE_MINUTES ?? 30);
  return (Number.isFinite(n) && n > 0 ? n : 30) * 60_000;
}

/** Close and forget every idle conversation. Its transcript settles on the way out. */
export async function reapIdle(now = Date.now(), limit = idleMs()): Promise<string[]> {
  const gone: string[] = [];
  for (const s of [...sessions.values()]) {
    if (!reapable(s, now, limit)) continue;
    sessions.delete(s.id);
    gone.push(s.id);
    await s.close().catch((e) => console.error(`[agent] closing ${s.id}: ${(e as Error).message}`));
  }
  return gone;
}

/**
 * Close every conversation, for shutdown. Bounded, because systemd sends
 * SIGKILL after its own timeout and a transcript half-settled then is worse
 * than one the next start never had.
 */
export async function closeAll(timeoutMs = 10_000): Promise<void> {
  const all = [...sessions.values()];
  sessions.clear();
  await Promise.race([
    Promise.allSettled(all.map((s) => s.close())),
    new Promise((r) => setTimeout(r, timeoutMs).unref()),
  ]);
}

export function getSession(id: string): Session | undefined {
  return sessions.get(id);
}

export function listSessions(): Session[] {
  return [...sessions.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Which conversations are mid-run, for the operator's session list.
 *
 * This used to be a lock: one run at a time across the whole repo, because two
 * runs against one working tree corrupt each other. Nothing running here can
 * touch the working tree any more — no write tool, no shell that mutates, and
 * transcript commits are built through a private index — so several colleagues
 * can now think out loud at the same time, which is the point of the console.
 * The only remaining serialisation is per conversation, in server.ts.
 */
export function runningSessionIds(): string[] {
  return [...sessions.values()]
    .filter((s) => s.phase === "running" || s.phase === "awaiting_approval")
    .map((s) => s.id);
}
