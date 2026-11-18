import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  query,
  type CanUseTool,
  type EffortLevel,
  type HookCallback,
  type ModelUsage,
  type SDKMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { isWeb, type Approver, type AskAnswer, type CardOrigin, type DocOffer, type ReplyTarget, type Revision } from "./approver.ts";
import { defaultCredential, paidProvider, runEnv, runModel, type Credential } from "./auth.ts";
import { isCreditError, markOut, paidRoute, refreshCredit, setPaidActive, type PaidProvider } from "./credit.ts";
import { DATA_DIR, LIBRARY_URL, REPO_ROOT, SHARED_REGISTERS, SITE_REPO, settings } from "./config.ts";
import { copy, dn } from "./copy.ts";
import { Conversation, destinationFor, noteSaid, threadOwner, updateThread } from "./delivery.ts";
import { noteSentTo, publishDocument, setStatus, sourcesSentTo, wasSentTo } from "./documents.ts";
import { holdFile } from "./outbox.ts";
import * as G from "./git.ts";
import { externalServer, type HandoffHandler, type RunReport, type SaveHandler } from "./external.ts";
import { agentIdFor, forReader, readerContext } from "./reader-context.ts";
import { decide, mayWrite, type PolicyContext } from "./policy.ts";
import { isDeniedHost, sandboxEnv, sandboxFor } from "./sandbox.ts";
import { parseRequests, routesFrom, stripRequests, type AgentRequest, type Chain, type RawRequest } from "./requests.ts";
import { activeAgent, type AgentCard, type Roster, type RunClass } from "./roster.ts";
import { modelFor, modelForRun } from "./tiers.ts";
import { harnessName, runStrands, type HarnessName } from "./harness/strands.ts";
import { chooseHarness, readSetting } from "./harness-setting.ts";
import { costOf, openRouterPrice, sdkMisprices, type Price } from "./harness/price.ts";
import { recordEnd, recordStart, recordUnsaved, taskWords } from "./status.ts";
import { acquireLocks, clearLive, logRun, markLive, releaseLocks } from "./state.ts";
import { pendingChanges, verifyChanged, type VerifyRunner } from "./save.ts";
import { isException, namesOf, savesNow } from "./exceptions.ts";
import { splitReview } from "./review-text.ts";
import { isApprover, label, type Actor } from "./identity.ts";
import { emailOf } from "./people.ts";
import { audit, trailers } from "./audit.ts";
import { cancelIdleCompact, compactsWhenIdle, scheduleIdleCompact } from "./compact.ts";
import { holdTurn, keyOf, releaseTurn, wipBranch, type Mode, type Session, type ThreadTurn } from "./thread-session.ts";

/**
 * One run of one agent on one task.
 *
 *   lock owned paths -> worktree -> query() -> commit owned changes
 *   A/B: land on the approved branch, post a line
 *   C:   ops explains the diff, a card waits for Approve or Reject
 *
 * A failure stops the run and says why (agent-team.md rule 4). Nothing retries
 * on its own except a usage-limit pause the user chose to wait out.
 */

export interface Task {
  /** queue.json row id, schedule entry id, or "adhoc-…". */
  id: string;
  agent: string;
  class: RunClass;
  skill?: string;
  mode?: string;
  /** What the agent is asked to do, in words. */
  task: string;
  credential?: Credential;
  /** The harness, chosen by the caller (a trial or the bench); absent, the run chooses (harness-setting.ts). */
  harness?: HarnessName;
  /** Set when this task already went again on the backup after OpenRouter refused it for credit. */
  creditRetried?: boolean;
  /**
   * What a queue row or schedule entry asked for. It can only raise the run to the
   * quality tier, never lower it (tiers.ts).
   */
  model?: string;
  /**
   * The thread the run answers in: where a person asked, or where the chain an
   * agent's request belongs to started. Without one the run opens a post in
   * #hq (delivery.ts), so every outcome reaches a place the user reads.
   */
  replyTo?: ReplyTarget;
  /** A channel to open that post in instead of #hq (a schedule's post_to). */
  postTo?: string;
  /** The job's name in the post's heading, in the user's words: a schedule's title. */
  label?: string;
  /** Set when another agent's request started this run. */
  request?: AgentRequest;
  /** The chain this run belongs to, so requests it raises extend it. */
  chain?: Chain;
  /**
   * A turn of a thread's conversation (thread-session.ts). Without one, the run
   * is a task as before, and its thread still gets a session a reply can resume.
   */
  turn?: ThreadTurn;
  /** The agent that handed this request over (hand_off), so it cannot be handed on again. */
  handedFrom?: string;
  /**
   * The person whose words started this turn, or the person at the head of the chain an agent's
   * request belongs to. Absent for a schedule. Recorded on every landing commit (audit.ts).
   */
  requester?: Actor;
  /**
   * Set when an approver approved a save someone else asked for in this conversation. The run
   * calls no model: it saves what the conversation holds if that is still exactly what was
   * pinned when the save was asked for, and refuses otherwise.
   */
  /**
   * `files` are the ones the card showed, and `pinned` their content (`G.contentPin`): Approve saves
   * those files only, and other changes stay held. Without `files`, `pinned` is the held commit.
   */
  approvedSave?: { pinned: string; summary: string; by: string; docs?: SaveDoc[]; files?: string[]; tries?: number };
  /**
   * The payer's budget was checked when this first came to run (team.ts). A re-queue of the same
   * work (a lock that was busy, the plan's limit, a key out of credit) or a kept message a grant
   * released runs without a second check: the gate stops a new turn, never one already let through.
   */
  budgetChecked?: boolean;
}

/** A document shown on a save card: the version made for the card, which takes the card's outcome. */
export interface SaveDoc {
  rel: string;
  offer: DocOffer;
  version?: { id: string; v: number };
}

/** Who a run is for: its own requester, or the person who started the chain its request came from. */
export function requesterOf(t: Task): Actor | undefined {
  return t.requester ?? t.request?.requester;
}

/** Whose spend a run is, as the run log records it: the person's email wherever it is known. */
export function payerOf(t: Task): string {
  const a = requesterOf(t);
  if (a?.surface === "slack" && !a.email) return label({ ...a, email: emailOf(a.slackId) });
  return label(a);
}

/** A card's opening line for this run: whose request it is, and in their words. */
export function originOf(t: Task): CardOrigin {
  return { requester: requesterOf(t), words: t.turn?.words || t.request?.task || t.task.slice(0, 400) };
}

/** A card's decider as the record names them: their email when Slack has given it. */
export function deciderLabel(by: string): string {
  if (by === "expiry" || by === "operator" || !/^[UW][A-Z0-9]+$/.test(by)) return by;
  return label({ surface: "slack", slackId: by, email: emailOf(by) });
}

/** A finished run's request blocks, handed to the dispatcher; only work that landed or changed nothing raises any. */
export type Outcome = (
  | { status: "landed"; sha: string; requests?: RawRequest[]; note?: string }
  | { status: "nothing-to-land"; requests?: RawRequest[]; handoff?: { to: string; why: string } }
  | { status: "rejected" }
  | { status: "busy" }
  | { status: "usage-limit"; resetsAt?: number }
  /** The paid key refused for credit; team.ts runs the task again on another route, or tells the user. */
  | { status: "credit-out"; provider: PaidProvider }
  | { status: "stopped"; reason: string }
  | { status: "conflict"; detail: string }
) & {
  costUsd?: number;
  /** The thread the run's words went to, so requests it raised are reported there too. */
  thread?: ReplyTarget;
  /** What a conversation turn answered, so a question asked from a card can quote it there. */
  said?: string;
};

const WORKTREES = path.join(DATA_DIR, "worktrees");

/** The SDK's two fields from a tier choice. */
function pick(c: { model: string; effort: string }): { model: string; effort: string } {
  return { model: c.model, effort: c.effort };
}

/** What every run needs to know (runtime-contract.md), in place of the whole of agent-team.md. */
function runtimeContract(): string {
  const p = path.join(REPO_ROOT, ".cline", "shared", "references", "runtime-contract.md");
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

/**
 * Which next steps become suggestions in the receiver's inbox. A run the user started from a
 * suggestion suggests nothing more (runLead says so, and the team queues none of its steps).
 */
function requestHelp(roster: Roster, agent: string): string {
  const routes = routesFrom(roster.requests.routes, agent);
  if (routes.length === 0) {
    return "## Next steps\nNone of your next steps can queue work for another agent from this run, so leave out `source`; the user reads them as recommendations.";
  }
  return [
    "## Next steps",
    `A next step with a \`source\` waits in the receiving agent's inbox until the user starts or deletes it, on these routes only: ${routes.map((r) => `\`${r}\``).join(", ")} ("from->to" allows any of the receiver's skills). Any other next step is shown as text.`,
    "The receiver reads the source file itself, so write what it needs into that file and keep the action short. Add `skill` when you know it, and say in `why` what the user gains.",
    "Suggest only work worth the user's attention, at most one per run. Never suggest work to the agent that asked you.",
  ].join("\n");
}

/**
 * What is particular to this run: who asked, where the report goes, the skill to load. It heads the
 * run's first prompt rather than the system prompt, so the system prompt is the same for every run
 * of an agent in a mode and its prompt cache is shared across runs.
 */
export function runLead(t: Task, note?: string, resumed = false): string {
  const where = isWeb(t.replyTo) ? "on the control panel's Team page" : "in Slack";
  const asker = requesterOf(t);
  const named = asker && asker.surface !== "schedule" ? ` The person asking is ${label(asker)}.` : "";
  const who = t.request
    ? `${dn(t.request.from)} suggested this run and the user started it; your report goes to the user in the thread where that started. Next steps from this run are read as text only, so suggest none for another agent.`
    : t.replyTo
      ? `The user asked for this ${where}, and your report goes to them in that thread.${named}`
      : `Nobody asked for this run: it is the regular job "${t.label ?? t.id}". Your report is posted in #${t.postTo ?? "hq"}, where the user reads it as if they had asked.`;
  // A resumed session loaded its skill on its first turn; asking again would load it again.
  const skill = t.skill && !resumed ? `Load the \`${t.skill}\` skill first${t.mode ? ` in ${t.mode} mode` : ""}.` : "";
  return [who, skill, note ?? ""].filter(Boolean).join("\n\n");
}

function systemAppend(card: AgentCard, t: Task, cls: RunClass, roster: Roster): string {
  const where = isWeb(t.replyTo) ? "on the control panel's Team page" : "in Slack";
  const talk = t.turn && t.turn.mode !== "task";
  return [
    talk
      ? `You are ${dn(card.name)} (the ${card.name} agent) on the marketing team, in a conversation with the user in a thread ${where}, working in your own git worktree.`
      : `You are ${dn(card.name)} (the ${card.name} agent) on the marketing team, running unattended in your own git worktree.`,
    talk
      ? conversationRules(t.turn!.mode)
      : cls === "C"
        ? "Do the work in full. Your changes are saved only if the user approves them when you finish."
        : "Your changes are saved when you finish, without the user approving them first, so keep to findings and drafts.",
    "What this run is for, who asked and where your report goes are at the head of the user's first message.",
    "",
    runtimeContract(),
    "",
    "## Your card",
    card.body,
    "",
    requestHelp(roster, card.name),
  ].join("\n");
}

/** How a conversation turn differs from an unattended run: it may ask, and it saves only on the user's word. */
export function conversationRules(mode: Mode): string {
  return [
    "## This is a conversation",
    "This thread is a session with the user, the way a local Claude Code session is: each message they send resumes it, with everything you read and said before. The rule in the contract that no one can answer a question does not apply here.",
    mode === "answer"
      ? "The user asked a question. Answer it from the company's documents and your sources, briefly. Change no file unless they ask you to."
      : "You are working on a document with the user. Where the skill says to ask the user, ask: call AskUserQuestion (it is posted in the thread with a button per answer) or end your turn with the question in plain words. Then end your turn and wait for the reply. Ask one thing at a time, the way the skill does in a local session.",
    "Your changes are not saved when your turn ends. They are held in this conversation, and your next turn starts with them in your worktree. Offer the document with publish_document whenever it changes, so the user can download the current draft as Word or PDF.",
    "When the user says in the thread that they agree to the changes (for example \"yes, save it\"), call save_changes with a one-line summary. It runs verify on each changed document first; fix what fails and call it again. Never call it on your own judgment or because the work looks finished: only the user's words in their latest message allow it.",
    "Whether a save already waits for an approver is for save_changes to say, never your memory of an earlier turn: a card can lapse, for example when the team restarts. When the user asks to save, call it.",
    "End each turn with a short plain reply. Use the report tool only when a piece of work is finished and has next steps or documents to list.",
  ].join("\n");
}

/** The report as the user reads it. The reader gate still runs on it at the Slack exit. */
export function renderReport(r: RunReport): string {
  const parts = [`*${r.headline.trim()}*`, r.summary.trim()];
  if (r.decisions_needed?.length) parts.push([copy.reportHeadingDecisions, ...r.decisions_needed.map((d) => `• ${d.trim()}`)].join("\n"));
  if (r.next_steps?.length) parts.push([copy.reportHeadingNext, ...r.next_steps.map((n) => `• *${dn(n.to)}*: ${n.action.trim()} (${n.why.trim()})`)].join("\n"));
  return parts.filter(Boolean).join("\n\n");
}

/**
 * Every next step for another agent, as a request the team checks against the routes. One that
 * names no file is prompted by the report's first document, or by nothing but the report.
 */
export function requestsFromReport(r: RunReport | undefined): RawRequest[] {
  const fallback = r?.documents?.find((d) => d.trim())?.trim() ?? "";
  return (r?.next_steps ?? [])
    .filter((n) => n.to?.trim() && n.action?.trim())
    .map((n) => ({ to: n.to.trim(), task: n.action.trim(), why: n.why?.trim() || undefined, source: n.source?.trim() || fallback, skill: n.skill?.trim() || undefined, class: "C" }));
}

/** A markdown file the user would read as a document, rather than a working file. */
export function isReadableDoc(rel: string): boolean {
  if (!/\.mdx?$/i.test(rel)) return false;
  if (/(^|\/)(work|\.cache|decisions)\//.test(rel) || /ledger\.md$|(^|\/)(README|SKILL)\.md$/i.test(rel)) return false;
  return !/^(\.cline|\.claude|\.agents|memory|memory-archive|control-panel|deploy)\//.test(rel) && (!rel.startsWith("website/") || rel.startsWith("website/content/"));
}

function sumUsage(mu: Record<string, ModelUsage> | undefined) {
  if (!mu) return undefined;
  const t = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  for (const u of Object.values(mu)) {
    t.input += u.inputTokens ?? 0;
    t.output += u.outputTokens ?? 0;
    t.cacheRead += u.cacheReadInputTokens ?? 0;
    t.cacheWrite += u.cacheCreationInputTokens ?? 0;
  }
  return t;
}

export interface QueryResult {
  ok: boolean;
  text: string;
  costUsd: number;
  turns: number;
  tokens?: ReturnType<typeof sumUsage>;
  usageLimit?: { resetsAt?: number };
  error?: string;
  /** The SDK session, which a later turn resumes. */
  sessionId?: string;
  /** The paid key refused the run for credit: its limit at the provider is spent (credit.ts). */
  creditOut?: boolean;
  /** The session's totals after this turn. costUsd and tokens above are this turn's share of them. */
  session?: SessionTotals;
  /** Tokens the last main-thread call sent (uncached, cache read and cache write): the context a resume starts from. */
  lastContext?: number;
  /** When that call came back, which is when its cache entry's lifetime started. */
  lastCallAt?: number;
  /** The session was compacted in this query, from this many tokens to about postTokens. */
  compacted?: { preTokens: number; postTokens?: number };
}

/**
 * A session's running totals. A resumed session's result carries the total its transcript saved plus
 * this turn (total_cost_usd in the Agent SDK's types), so the turn's own figures are the difference.
 * maxBudgetUsd is different: the SDK counts only this query's spend against it.
 */
export interface SessionTotals {
  costUsd: number;
  tokens?: ReturnType<typeof sumUsage>;
}

/**
 * This turn's cost and tokens: the session's totals less what it had before. A total below the
 * prior one means the SDK counted this turn alone (a new session), so the total is the turn's.
 */
export function turnShare(total: SessionTotals, prior: SessionTotals | undefined): SessionTotals {
  if (!prior || total.costUsd < prior.costUsd) return total;
  const t = total.tokens;
  const p = prior.tokens;
  return {
    costUsd: total.costUsd - prior.costUsd,
    tokens: t && p && t.input >= p.input
      ? { input: t.input - p.input, output: Math.max(0, t.output - p.output), cacheRead: Math.max(0, t.cacheRead - p.cacheRead), cacheWrite: Math.max(0, t.cacheWrite - p.cacheWrite) }
      : t,
  };
}

/** What one query is given: the same for both harnesses (harness/strands.ts). */
export interface QueryOptions {
  prompt: string;
  wt: G.Worktree;
  ctx: PolicyContext;
  skills: string[];
  append: string;
  model: string;
  effort: string;
  credential: Credential;
  /** Who bills a paid query, resolved once by the run; resolved here when absent. */
  provider?: PaidProvider;
  /** The agent harness; absent means .env's TEAM_HARNESS (the probe). A run passes its choice (harness-setting.ts). */
  harness?: HarnessName;
  maxTurns: number;
  /** This turn's budget. The SDK counts only this query's own spend against it, resumed or not. */
  maxBudgetUsd?: number;
  /** The resumed session's totals before this turn; absent for a new session. */
  prior?: SessionTotals;
  onAction: (title: string, detail: string) => Promise<boolean>;
  /** Registers publish_document (and its old name show_file), sending to the person. Absent for the review step. */
  show?: (relPath: string, o: { title?: string; note?: string }) => Promise<string>;
  /** Registers the report tool; the run's structured close. */
  report?: (r: RunReport) => void;
  /** Registers hand_off: the user's request goes to the agent that owns it. */
  handoff?: HandoffHandler;
  /** One line per tool decision, so a run's refusals can be read afterwards. */
  traceFile?: string;
  /** Keep the session on disk, so a later turn can resume it. */
  persist?: boolean;
  /** The session to resume: a thread's earlier turns. */
  resume?: string;
  /** Posts a question with answer buttons (AskUserQuestion); absent in a run no one can answer. */
  ask?: (question: string, options: string[]) => Promise<void>;
  /** Registers save_changes: a conversation turn the user's reply started. */
  save?: SaveHandler;
}

/** Run one query to completion and collect what the runner needs from the stream. Exported for sandbox-probe.ts. */
export async function runQuery(opts: QueryOptions): Promise<QueryResult> {
  // The second harness rebuilds this loop on Strands Agents (harness-setting.ts picks it per run); the default is the Agent SDK below.
  if ((opts.harness ?? harnessName()) === "strands") return runStrands(opts);
  const trace = (entry: Record<string, unknown>) => {
    if (!opts.traceFile) return;
    try {
      fs.mkdirSync(path.dirname(opts.traceFile), { recursive: true });
      fs.appendFileSync(opts.traceFile, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
    } catch {
      /* tracing never stops a run */
    }
  };
  const preToolUse: HookCallback = async (input) => {
    if (input.hook_event_name !== "PreToolUse") return {};
    const tin = (input.tool_input ?? {}) as Record<string, unknown>;
    if (input.tool_name === "AskUserQuestion" && opts.ask) {
      // The question goes to the thread; the answer is the user's next message, which resumes this session.
      const qs = (Array.isArray(tin.questions) ? tin.questions : []) as { question?: string; options?: { label?: string }[] }[];
      for (const q of qs) {
        if (q.question) await opts.ask(q.question, (q.options ?? []).map((o) => o.label ?? "").filter(Boolean));
      }
      trace({ tool: input.tool_name, input: qs.map((q) => q.question).join(" | ").slice(0, 500), decision: "posted" });
      return {
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: "Not an error: your question has been posted in the thread, with a button for each answer, and the user can see it. Do not repeat it or say it failed. End your turn now in one short line; their answer arrives as their next message in this conversation.",
        },
      };
    }
    const d = decide(opts.ctx, input.tool_name, tin);
    const what = typeof tin.command === "string" ? tin.command : (tin.file_path ?? tin.path ?? tin.url ?? tin.skill ?? "");
    trace({ tool: input.tool_name, input: String(what).slice(0, 500), decision: d.kind, reason: d.kind === "deny" ? d.reason : undefined });
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: d.kind,
        permissionDecisionReason: d.kind === "deny" ? d.reason : "Inside this run's rules.",
      },
    };
  };

  // The hook settles every tool call, so two things reach here. A request to
  // reach a host the sandbox has not seen: allowed unless it is a paid or
  // sending host (the sandbox refuses those before asking, so this is a second
  // check). Anything else is a gap in the policy: refused, and traced as one
  // so the run's summary and the trace both show it.
  const canUseTool: CanUseTool = async (toolName, toolInput) => {
    if (toolName === "SandboxNetworkAccess") {
      const host = String((toolInput as { host?: unknown }).host ?? "");
      const ok = host !== "" && !isDeniedHost(host);
      trace({ tool: toolName, input: host, decision: ok ? "allow" : "deny" });
      return ok
        ? { behavior: "allow", updatedInput: toolInput }
        : { behavior: "deny", message: `${host} costs money or posts for the company. Use the request_external tool.` };
    }
    gaps.push(toolName);
    trace({ tool: toolName, input: JSON.stringify(toolInput).slice(0, 500), decision: "deny", reason: "policy gap: no rule settled this call" });
    return {
      behavior: "deny",
      message: "No one is available to approve this during an unattended run. Continue without it and list it in your summary.",
    };
  };
  const gaps: string[] = [];
  // One provider for the whole query, so its environment and its model names agree.
  const provider = opts.credential === "api" ? (opts.provider ?? paidProvider()) : undefined;
  const env = runEnv(opts.credential, undefined, provider);

  if (opts.credential === "subscription" && settings().TEAM_SIMULATE_USAGE_LIMIT === "1") {
    // For the smoke test: behave as if the plan's limit was hit at once.
    return { ok: false, text: "", costUsd: 0, turns: 0, usageLimit: { resetsAt: Math.floor(Date.now() / 1000) + 3600 } };
  }

  // A model the SDK cannot price is costed at its real rate, from OpenRouter's catalogue. Where its
  // replies carry usage the run is held to the real cap as it goes; on routes whose replies carry
  // none (OpenRouter's non-Anthropic models, 2026-11-16) the SDK's own cap, raised to BACKSTOP
  // times, is the live stop, and the result's token totals give the real cost. With no catalogue
  // price the SDK's cap stands as it is: it overstates, so it can only stop a run early.
  const slug = runModel(opts.model, opts.credential, undefined, provider);
  const price: Price | null = sdkMisprices(slug, opts.credential, provider) ? await openRouterPrice(slug) : null;
  const sdkCap = opts.maxBudgetUsd !== undefined && price ? opts.maxBudgetUsd * BACKSTOP : opts.maxBudgetUsd;
  const real = { usd: 0, seen: new Set<string>() };

  const q = query({
    prompt: opts.prompt,
    options: {
      cwd: opts.wt.dir,
      settingSources: ["project"],
      skills: opts.skills,
      // The worktree path and git status differ on every run, so they go in the first user message,
      // not the system prompt, and the system prompt's cache is shared across runs.
      systemPrompt: { type: "preset", preset: "claude_code", append: opts.append, excludeDynamicSections: true },
      // Never bypassPermissions (invariant 7). The hook settles every call, so
      // the mode is only a backstop, and "default" sends anything unsettled to
      // canUseTool rather than to a classifier.
      permissionMode: "default",
      canUseTool,
      hooks: { PreToolUse: [{ hooks: [preToolUse] }] },
      sandbox: sandboxFor(opts.wt, opts.ctx.readOnly),
      ...(opts.ctx.readOnly
        ? {}
        : {
            mcpServers: {
              team: externalServer({
                cwd: opts.wt.dir,
                env,
                approve: opts.onAction,
                show: opts.show,
                report: opts.report,
                save: opts.save,
                handoff: opts.handoff,
                trace,
                unowned: async () => (await G.changedPaths(opts.wt.dir, opts.wt.linked)).filter((p) => !mayWrite(opts.ctx, p)),
              }),
            },
          }),
      model: slug,
      effort: opts.effort as EffortLevel,
      maxTurns: opts.maxTurns,
      ...(sdkCap !== undefined ? { maxBudgetUsd: sdkCap } : {}),
      env: sandboxEnv(env),
      persistSession: opts.persist ?? false,
      ...(opts.resume ? { resume: opts.resume } : {}),
      stderr: (d) => process.stderr.write(`[sdk] ${d}`),
    },
  });

  const res: QueryResult = { ok: false, text: "", costUsd: 0, turns: 0 };
  const texts: string[] = [];
  try {
    for await (const msg of q as AsyncIterable<SDKMessage>) {
      if ("session_id" in msg && typeof msg.session_id === "string" && msg.session_id) res.sessionId ??= msg.session_id;
      // Only the subscription has a usage limit to fall back from; an API run
      // that is rate limited is retried by the SDK and ends on its own budget.
      if (msg.type === "rate_limit_event" && msg.rate_limit_info.status === "rejected" && opts.credential === "subscription") {
        res.usageLimit = { resetsAt: msg.rate_limit_info.resetsAt };
      }
      if (msg.type === "assistant") {
        if (msg.error === "rate_limit" && opts.credential === "subscription") res.usageLimit ??= {};
        if (msg.error === "billing_error" || msg.error === "authentication_failed") res.error = msg.error;
        // Every reply counts, a subagent's too. One API reply can arrive as several messages sharing
        // its id and its usage: count it once.
        const mu = msg.message.usage;
        if (price && mu && !real.seen.has(msg.message.id)) {
          real.seen.add(msg.message.id);
          real.usd += costOf({ input: mu.input_tokens ?? 0, output: mu.output_tokens ?? 0, cacheRead: mu.cache_read_input_tokens ?? 0, cacheWrite: mu.cache_creation_input_tokens ?? 0 }, price);
          if (opts.maxBudgetUsd !== undefined && real.usd >= opts.maxBudgetUsd) {
            res.error = "error_max_budget_usd";
            await q.interrupt().catch(() => {});
            break;
          }
        }
        if (msg.parent_tool_use_id === null) {
          for (const block of msg.message.content) if (block.type === "text") texts.push(block.text);
          const u = msg.message.usage;
          const sent = u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : 0;
          if (sent > 0) {
            res.lastContext = sent;
            res.lastCallAt = Date.now();
          }
        }
        // An API refusal can arrive as the reply's text rather than as an error field (parity.ts checks the same).
        if (provider && !res.creditOut) {
          const said = msg.message.content.map((b) => (b.type === "text" ? b.text : "")).join(" ");
          if ((msg.error === "billing_error" || /^API Error/.test(said.trim())) && isCreditError(`${msg.error ?? ""} ${said.slice(0, 300)}`)) res.creditOut = true;
        }
      }
      if (msg.type === "system" && msg.subtype === "compact_boundary") {
        res.compacted = { preTokens: msg.compact_metadata.pre_tokens, postTokens: msg.compact_metadata.post_tokens };
      }
      if (msg.type === "result") {
        res.session = { costUsd: msg.total_cost_usd ?? 0, tokens: sumUsage(msg.modelUsage) };
        const own = turnShare(res.session, opts.resume ? opts.prior : undefined);
        // The result's token totals are the authority; replies on some routes carry no usage of their own.
        res.costUsd = price && own.tokens ? Math.max(real.usd, costOf(own.tokens, price)) : price ? real.usd : own.costUsd;
        res.turns = msg.num_turns ?? 0;
        res.tokens = own.tokens;
        if (msg.subtype === "success") {
          res.ok = !res.usageLimit && !res.error;
          res.text = msg.result || texts.at(-1) || "";
        } else {
          res.error ??= msg.subtype;
          res.text = texts.at(-1) ?? "";
        }
      }
      if (res.usageLimit) {
        await q.interrupt().catch(() => {});
        break;
      }
    }
  } catch (err) {
    res.error ??= (err as Error).message;
  }
  if (price && res.costUsd === 0) res.costUsd = real.usd; // interrupted before a result arrived
  if (provider && !res.ok && isCreditError(res.error)) res.creditOut = true;
  if (res.creditOut) res.ok = false;
  if (gaps.length) res.text += `\n\nPolicy gap: the runtime refused ${[...new Set(gaps)].join(", ")} with no rule. Read the run trace and add one.`;
  return res;
}

/** How far above the real cap the SDK's own cap sits for a model it misprices (Claude rates ran 27-36x on 2026-11-16). */
const BACKSTOP = 20;

export interface RunnerDeps {
  roster: Roster;
  cards: Map<string, AgentCard>;
  approver: Approver;
  /**
   * Called with true while the run waits on a person and false when it carries
   * on, so the dispatcher can free the slot: an open card must not stop the
   * schedule. The run keeps its locks while parked.
   */
  parked?: (waiting: boolean) => void;
  /** verify on a document before a conversation saves it; the real gtm.py unless a test stands in. */
  verify?: VerifyRunner;
  /** Queues a run, as the dispatcher would: an approved save is one, started when its card is approved. */
  enqueue?: (t: Task) => void;
}

async function waiting<T>(deps: RunnerDeps, fn: () => Promise<T>): Promise<T> {
  deps.parked?.(true);
  try {
    return await fn();
  } finally {
    deps.parked?.(false);
  }
}

/** The card's skills whose SKILL.md exists in the given tree. */
export function skillsIn(dir: string, skills: string[]): string[] {
  return skills.filter((s) => fs.existsSync(path.join(dir, ".cline", "skills", s, "SKILL.md")));
}

export async function runTask(t: Task, deps: RunnerDeps): Promise<Outcome> {
  const { roster, cards, approver } = deps;
  // Every run's words go where the user reads them (delivery.ts decides where).
  // The operator channel stays one line per step; it is the record, not the conversation.
  const conv = new Conversation(approver, destinationFor(t), { agent: t.agent, task: t.task });
  const answer = (text: string) => conv.say(text);
  /** `why` is for the user; `detail`, the technical reason, goes to the operator channel only. */
  const refuse = async (why: string, detail: string): Promise<Outcome> => {
    await approver.log(`:no_entry: *${t.agent}* did not start (${detail}): ${t.task.slice(0, 120)}`);
    await answer(copy.couldNotStart(why));
    return { status: "stopped", reason: detail, thread: conv.thread };
  };
  const card = cards.get(t.agent);
  if (!card) return refuse(copy.notSetUp, `no card for agent ${t.agent}`);
  if (card.availableSkills.length === 0) return refuse(copy.notSetUp, `${t.agent} has no built skill yet (${card.skills.join(", ")})`);
  if (t.skill && !card.availableSkills.includes(t.skill)) return refuse(copy.notSetUp, `${t.agent} may not run ${t.skill}, or it is not built`);

  // The harness first: a Strands run bills the OpenRouter key, whatever the default credential.
  // A thread's later turns keep the harness its session started on (harness-setting.ts).
  const threadSession = t.replyTo ? threadOwner(t.replyTo)?.session : undefined;
  const pinned: HarnessName | undefined = t.turn?.resume && threadSession?.id === t.turn.resume ? (threadSession.harness ?? "claude-code") : undefined;
  const choice = t.harness
    ? { harness: t.harness }
    : chooseHarness({ skill: t.skill, mode: t.mode, setting: readSetting(), hasKey: !!settings().OPENROUTER_API_KEY, route: t.approvedSave ? { provider: null } : paidRoute(), credential: t.credential, pinned });
  const harness: HarnessName = choice.harness;
  /** The session cannot carry over to another harness; the turn starts a new one from the thread's text. */
  const switched = !!t.turn?.resume && (pinned ?? "claude-code") !== harness;
  const resume = switched ? undefined : t.turn?.resume;
  const credential: Credential = harness === "strands" ? "api" : (t.credential ?? defaultCredential());
  let maxBudgetUsd: number | undefined;
  let provider: PaidProvider | undefined;
  let backup = false;
  // An approved save lands what is held and calls no model, so it needs no paid route and spends nothing.
  if (credential === "api" && !t.approvedSave) {
    const route = paidRoute();
    if (!route.provider) return refuse(route.reason === "nokey" ? copy.notSetUp : copy.extraSpendingOut, `no paid route: ${route.reason}`);
    provider = route.provider;
    backup = route.backup;
    // The per-task cap is the one limit the code holds; each key's own limit at its provider holds the rest.
    maxBudgetUsd = roster.caps.apiPerRunUsd;
  }

  const runId = `${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  const turn = t.turn;
  /** A conversation turn (answer or co-create): its changes are held between turns and saved on the user's word. */
  const talk = !!turn && turn.mode !== "task";
  const key = turn?.key ?? runId;
  // One turn at a time per thread: they share a session and a worktree directory.
  if (turn && !holdTurn(key)) return { status: "busy" };
  // The reply is here, so the cache is about to be read: a compaction set by the last turn is not wanted.
  if (turn) cancelIdleCompact(key);
  // A conversation holds no locks while it talks, which can go on for days; it takes them to save.
  let locked = false;
  if (!talk) {
    if (!acquireLocks(card.owns, runId)) {
      if (turn) releaseTurn(key);
      return { status: "busy" };
    }
    locked = true;
  }
  markLive(runId);
  if (provider) setPaidActive(1);
  recordStart(t.agent, taskWords(t));
  // The panel shows the agent at work in its conversation until the run ends.
  if (t.replyTo) await approver.working?.(t.replyTo, t.agent, true).catch(() => {});
  /** How the run ended, for the area's status. Set as the run gets past each way of stopping. */
  let outcome: "finished" | "stopped" | "paused" = "stopped";
  // A conversation's worktree is named by its key, so a cleanup elsewhere (run-once, a restart) must see that as live too.
  if (key !== runId) markLive(key);
  const wip = wipBranch(key);
  let sessionId: string | undefined = resume;
  /** What the turn's last call sent, so a large conversation can be compacted while its cache is warm. */
  let lastContext: number | undefined;
  let lastCallAt: number | undefined;
  /** Whether the turn offered hand_off, so a compaction of it offers the same tools and reads its cache. */
  let offeredHandoff = false;
  /** The session's running totals, so each query logs only its own share (turnShare). */
  let totals: SessionTotals | undefined = (() => {
    const s = t.replyTo ? threadOwner(t.replyTo)?.session : undefined;
    return resume && s?.id === resume && typeof s.costUsd === "number" ? { costUsd: s.costUsd, tokens: s.tokens } : undefined;
  })();
  let wipHeld = false;
  /** What happened after the turn, told to the agent when the next one starts. */
  let lastOutcome: string | undefined;
  /** Set by save_changes once its checks pass; the save itself runs when the turn ends. */
  let saveAsked: string | undefined;
  /** The requests that made what the conversation holds, carried in its session for the save card. */
  let asks = (t.replyTo ? threadOwner(t.replyTo)?.session?.asks : undefined) ?? [];
  /** Set by hand_off once its checks pass; the thread changes hands when the turn ends. */
  let handoffAsked: { to: string; why: string } | undefined;

  // A parked card owns nothing while it is parked; its successor lists the same paths.
  const owners = [...cards.values()].filter((c) => !c.parked).flatMap((c) => c.owns.map((p) => ({ path: p, agent: c.name })));
  let wt: G.Worktree | null = null;
  const started = Date.now();
  const base = {
    runId, agent: t.agent, class: t.class, task: t.task.slice(0, 200), requester: payerOf(t), credential, ...(provider ? { provider, backup } : {}),
    harness, model: "model" in choice && choice.model ? choice.model : runModel(pick(modelForRun(t.skill, t.mode, t.model)).model, credential, undefined, provider),
  };
  let report: RunReport | undefined;
  /**
   * What each document became when it was last exported in this run. It is exported again only when
   * its text has changed since, so a card revised after a question offers the version it now saves.
   */
  type Exported = { offer: DocOffer; said: string; version?: { id: string; v: number; title: string }; hash?: string };
  const exported = new Map<string, Exported>();
  const exportDoc = async (rel: string, o: { title?: string; note?: string } = {}): Promise<Exported> => {
    const dir = (wt as G.Worktree).dir;
    const hash = (() => {
      try {
        return createHash("sha1").update(fs.readFileSync(path.join(dir, rel))).digest("hex");
      } catch {
        return undefined;
      }
    })();
    const done = exported.get(rel);
    if (done && done.hash === hash) return done;
    let out: Exported;
    if (/\.mdx?$/i.test(rel)) {
      // The note is shown in the library beside the document, so it passes the reader gate like any word to the user.
      const note = o.note ? await forReader(o.note) : undefined;
      const { entry, version } = await publishDocument({ rel, cwd: dir, agent: t.agent, area: dn(t.agent), ctx: await readerContext(), title: o.title, note });
      const rich = version.files.filter((f) => f.kind !== "md");
      const files = rich.length
        ? rich.map((f) => ({ kind: f.kind as "docx" | "pdf", label: f.kind === "docx" ? "Word" : "PDF", size: fs.statSync(f.path).size }))
        : [];
      const libraryUrl = LIBRARY_URL ? `${LIBRARY_URL}#${encodeURIComponent(entry.id)}` : undefined;
      let offer: DocOffer;
      if (files.length) offer = { title: entry.title, note, files, ref: { doc: entry.id, v: version.v }, libraryUrl };
      else {
        // No pandoc on this machine: the plain text is all there is, offered as a file.
        const md = version.files.find((f) => f.kind === "md") ?? version.files[0];
        offer = { title: entry.title, note, files: [{ kind: "file", label: "Download", size: fs.statSync(md.path).size }], ref: { held: holdFile(md.path, md.name) }, libraryUrl };
      }
      const formats = files.length ? files.map((f) => f.label).join(" or ") : "a text file";
      out = { offer, said: copy.offeredDocument(entry.title, version.v, formats), version: { id: entry.id, v: version.v, title: entry.title } };
    } else {
      const abs = path.join(dir, rel);
      const name = path.basename(rel);
      out = {
        offer: { title: o.title ?? name, note: o.note ? await forReader(o.note) : undefined, files: [{ kind: "file", label: "Download", size: fs.statSync(abs).size }], ref: { held: holdFile(abs, name) } },
        said: "Offered to the user on a card. They download it if they want it.",
      };
    }
    out.hash = hash;
    exported.set(rel, out);
    return out;
  };
  /** Files offered in this run that the library does not version, by their held reference. */
  const offeredFiles = new Set<string>();
  /**
   * Offers a document in the conversation, once per version: a version already on a card there is
   * not sent again, so the person sees one card for each change, in the order the changes were made.
   */
  const deliver = async (rel: string, o: { title?: string; note?: string } = {}): Promise<string> => {
    const { offer, said, version } = await exportDoc(rel, o);
    const to = await conv.target();
    if (version && to && wasSentTo(version.id, version.v, to)) return copy.alreadyOffered(version.title, version.v);
    if (!version) {
      const k = JSON.stringify(offer.ref);
      if (offeredFiles.has(k)) return said;
      offeredFiles.add(k);
    }
    await conv.offer(offer);
    // The thread it was offered in, so a copy the user edits and drops back there is known for this version.
    if (version && to) noteSentTo(version.id, version.v, to);
    return said;
  };

  try {
    await G.ensureApprovedBranch(REPO_ROOT, roster.approvedBranch, roster.baseBranch);
    const sync = await G.syncFrom(REPO_ROOT, roster.approvedBranch, roster.baseBranch);
    if (sync && !sync.ok) {
      throw new Error(`could not bring ${roster.baseBranch} into ${roster.approvedBranch} (${sync.reason}): ${sync.detail.slice(0, 400)}. Merge ${roster.approvedBranch} into ${roster.baseBranch} and resolve it there.`);
    }
    // A conversation's unsaved changes live on its own branch. Work saved since it started is brought in first,
    // so each turn starts from the latest of both.
    const held = talk && (await G.resolve(REPO_ROOT, `refs/heads/${wip}`)) !== null;
    // Until this turn says otherwise, what earlier turns held is still held, even if this one fails.
    wipHeld = held;
    // An approved save saves what was pinned when it was asked for, or nothing: the card's files as
    // they stood, whatever else the conversation changed. Checked before saved work is brought in
    // below, which moves the branch without changing what the agent wrote.
    if (t.approvedSave) {
      const sha = held ? await G.resolve(REPO_ROOT, `refs/heads/${wip}`) : null;
      const now = sha && t.approvedSave.files ? await G.contentPin(REPO_ROOT, wip, t.approvedSave.files) : sha;
      if (now !== t.approvedSave.pinned) {
        outcome = "finished";
        logRun({ ...base, status: "finished", detail: `approved save refused: ${now ? `held changes moved from ${t.approvedSave.pinned.slice(0, 7)} to ${now.slice(0, 7)}` : "nothing held"}` });
        await answer(now ? copy.saveChangedSince : copy.saveGone);
        return { status: "nothing-to-land", thread: conv.thread };
      }
    }
    if (held && !(await G.isAncestor(REPO_ROOT, roster.approvedBranch, wip))) {
      const up = await G.land(REPO_ROOT, wip, roster.approvedBranch, `team: bring saved work into conversation ${key}`);
      if (!up.ok) await approver.log(`:warning: *${t.agent}* conversation ${key} could not take in work saved since it started (${up.reason}); it carries on from its own copy. ${up.detail.slice(0, 300)}`);
    }
    wt = await G.createWorktree(REPO_ROOT, WORKTREES, t.agent, runId, held ? wip : roster.approvedBranch, key);
    // The roster saw the skills in the checked-out tree; the run sees the base branch. A skill on an
    // unmerged branch is missing here, and a run without its SKILL.md drafts blind.
    const skills = skillsIn(wt.dir, card.availableSkills);
    if (t.skill && !skills.includes(t.skill)) {
      throw new Error(`${t.skill} is not on ${roster.baseBranch} yet, so the run cannot load it. Merge the branch that adds it into ${roster.baseBranch}`);
    }
    if (skills.length === 0) throw new Error(`none of ${t.agent}'s skills is on ${roster.baseBranch} yet`);
    logRun({ ...base, status: "started" });

    const ctx: PolicyContext = { worktree: wt.dir, sharedRoot: REPO_ROOT, owns: card.owns, owners, shared: SHARED_REGISTERS, siteRepo: SITE_REPO };
    const tree = wt;
    const save: SaveHandler = async (summary) => {
      if (!turn?.userTurn) {
        return { ok: false, text: "Only a turn the user's own reply started can save. Ask them in plain words whether to save these changes, and end your turn." };
      }
      const here = conv.thread ?? t.replyTo;
      const files = await pendingChanges(REPO_ROOT, roster.approvedBranch, tree, (p) => mayWrite(ctx, p));
      if (files.length === 0) return { ok: false, text: "There is nothing to save: no file you own has changed in this conversation." };
      const approves = isApprover(requesterOf(t), roster.approvers, emailOf);
      // A card already waiting keeps its files; the save takes what it does not cover.
      const onCard = cardFilesIn(here) ?? (here && saveWaitsIn(here) ? files : undefined);
      if (onCard && savesNow(files, approves, onCard).length === 0) {
        return { ok: false, text: "Everything changed here is already on the save card that waits for an approver in Slack. Tell the user so in one line, and end your turn." };
      }
      const failed = await verifyChanged(tree.dir, files, deps.verify);
      if (failed.length) {
        return { ok: false, text: `verify failed, so nothing is saved yet:\n\n${failed.map((f) => `${f.file}\n${f.output}`).join("\n\n")}\n\nFix these, then call save_changes again.` };
      }
      saveAsked = summary;
      if (onCard) {
        return { ok: true, text: "Accepted. When you end your turn the changes the waiting save card does not cover are saved, and the card keeps its part for an approver. The team tells the user this itself. End your turn now, saying nothing more." };
      }
      if (!approves) {
        const free = savesNow(files, false);
        const held = files.filter((f) => !free.includes(f));
        if (held.length && free.length) {
          return { ok: true, text: `Accepted. When you end your turn the routine files are saved, and the change to ${namesOf(held)} goes to an approver in Slack and stays held here until one decides: the user who asked is not an approver. The team tells the user this itself. End your turn now, saying nothing more.` };
        }
        if (held.length) {
          return { ok: true, text: `Accepted. A change to ${namesOf(held)} needs an approver, and the user who asked is not one, so when you end your turn the changes go to an approver in Slack and stay held here until one decides. The team tells the user this itself. End your turn now, saying nothing more.` };
        }
      }
      return { ok: true, text: "Accepted. The changes are saved when you end your turn, and the user is offered the saved versions of the documents they have been working on here. End your turn now with one short line." };
    };
    /**
     * Saves what the conversation holds: a turn whose author may approve, or an approved save.
     * `said` is the turn's reply, empty for an approved save, which calls no model.
     */
    const saveHeld = async (pending: string[], said: string, metrics: { costUsd: number; turns: number; durationMs: number }, listed: string[], approvedBy: string, why: string): Promise<Outcome> => {
      const withNote = (n: string) => (said ? `${said}\n\n_${n}_` : n);
      if (!acquireLocks(card.owns, runId)) {
        lastOutcome = "The user asked to save, and other work was being saved at that moment, so the changes are still held. They were told to say save again.";
        await answer(withNote(copy.saveWaiting));
        return { status: "nothing-to-land", thread: conv.thread };
      }
      locked = true;
      await approver.log(`:speech_balloon: *${t.agent}* saves conversation ${key} ${why}`);
      const landed = await landAndReport(t, tree, runId, base, metrics, { committed: pending }, said, deps, approvedBy);
      if (landed.status !== "landed") {
        lastOutcome = "The user agreed to save, and saving failed, so the changes are still held.";
        await answer(withNote(copy.approvedNotSaved(landedNote(landed))));
        return { ...landed, thread: conv.thread };
      }
      await G.git(REPO_ROOT, ["branch", "-D", wip]).catch(() => {});
      wipHeld = false;
      // An approver's card decided this one: the requester is told who approved it, and the panel's decision line already has.
      const byCard = t.approvedSave ? deciderLabel(t.approvedSave.by) : undefined;
      const head = byCard ? (isWeb(t.replyTo) ? copy.saved : copy.savedApproved(byCard)) : copy.savedAgreed;
      lastOutcome = byCard ? `Your changes were saved: ${byCard} approved them in Slack.` : "Your changes were saved, as the user agreed.";
      await answer(withNote(landed.note && landed.note !== copy.saved ? `${head} ${landed.note}` : head));
      await offerSaved(pending, listed);
      return landed;
    };
    /**
     * The saved documents, as agreed versions: the ones the person worked on in this conversation, in
     * the order they were first offered, then any the report lists. Working files the agent never
     * offered are saved and stay out of the thread, and a version already on a card is not sent again.
     */
    const offerSaved = async (pending: string[], listed: string[]): Promise<void> => {
      const to = await conv.target();
      const shownRels = (t.approvedSave?.docs ?? []).map((x) => x.rel);
      for (const d of [...new Set([...(to ? sourcesSentTo(to) : []).filter((p) => pending.includes(p)), ...shownRels, ...listed])]) {
        // A document the card showed was made for it: that version is the one saved, not a new one.
        const shown = t.approvedSave?.docs?.find((x) => x.rel === d);
        if (shown) {
          if (shown.version) setStatus(shown.version.id, "agreed", shown.version.v);
          if (shown.version && to && wasSentTo(shown.version.id, shown.version.v, to)) continue;
          await conv.offer(shown.offer);
          if (shown.version && to) noteSentTo(shown.version.id, shown.version.v, to);
          continue;
        }
        try {
          const e = await exportDoc(d);
          if (e.version && pending.includes(d)) setStatus(e.version.id, "agreed", e.version.v);
          await deliver(d);
        } catch (e) {
          await approver.log(`:warning: *${t.agent}* saved ${d} and it could not be sent: ${(e as Error).message.slice(0, 300)}`);
        }
      }
    };
    /**
     * Saves part of what is held: the files `take` picks land now, and the rest stays held on the
     * conversation's branch. The routine part of a save whose protected part goes to a card, an
     * approved card's files with other edits left held, or what a waiting card does not cover.
     * Resolves to the files saved and still held; "busy" when other work holds the locks; null when
     * the split could not be made, which leaves everything held. Nothing is said to the user here.
     */
    const savePart = async (
      take: (rel: string) => boolean,
      approvedBy: string,
      said: string,
      metrics: { costUsd: number; turns: number; durationMs: number },
    ): Promise<{ landed: Outcome; rest: string[]; saved: string[] } | "busy" | null> => {
      if (!acquireLocks(card.owns, runId)) return "busy";
      locked = true;
      // Ledger rows are free, and the likeliest files to have moved on the approved branch meanwhile:
      // the run's copy follows what landed first, with IDs renumbered, before anything is split.
      const caught = await G.catchUpRegisters(REPO_ROOT, tree, roster.approvedBranch, SHARED_REGISTERS);
      if (!caught.ok) {
        await approver.log(`:warning: *${t.agent}* could not split the save of conversation ${key}, so all of it waits for a card: ${caught.detail.slice(0, 300)}`);
        return null;
      }
      const head = await G.git(tree.dir, ["rev-parse", "HEAD"]);
      const before = await G.resolve(REPO_ROOT, `refs/heads/${wip}`);
      if (head !== before) await G.git(REPO_ROOT, ["update-ref", `refs/heads/${wip}`, head, ...(before ? [before] : [])]);
      const split = await G.splitHeld(REPO_ROOT, roster.approvedBranch, wip, take, `team(${t.agent}): part of a save, run ${runId}`);
      if (!split.ok || split.freeFiles.length === 0) {
        if (!split.ok) await approver.log(`:warning: *${t.agent}* could not split the save of conversation ${key}, so all of it waits for a card: ${split.detail}`);
        return null;
      }
      const branch = `team-split/${runId}`;
      await G.git(REPO_ROOT, ["update-ref", `refs/heads/${branch}`, split.free]);
      const landed = await landAndReport(t, tree, runId, base, metrics, { committed: split.freeFiles }, said, deps, approvedBy, branch);
      await G.git(REPO_ROOT, ["update-ref", "-d", `refs/heads/${branch}`]).catch(() => {});
      if (landed.status !== "landed") return null;
      if (split.restFiles.length === 0) {
        await G.git(REPO_ROOT, ["branch", "-D", wip]).catch(() => {});
        wipHeld = false;
        return { landed, rest: [], saved: split.freeFiles };
      }
      // The conversation now holds only the protected part, with what just landed brought in, so the
      // next turn finds nothing to bring in and leaves the card's pin where it is. The worktree
      // matches, so a card's question or revision measures the same change the card shows.
      await G.git(REPO_ROOT, ["update-ref", `refs/heads/${wip}`, split.rest, head]);
      const up = await G.land(REPO_ROOT, wip, roster.approvedBranch, `team: bring saved work into conversation ${key}`);
      if (!up.ok) await approver.log(`:warning: *${t.agent}* conversation ${key} could not take in the part it just saved (${up.reason}); the card may need a fresh save. ${up.detail.slice(0, 300)}`);
      await G.git(tree.dir, ["reset", "--hard", "--quiet", `refs/heads/${wip}`]);
      wipHeld = true;
      return { landed, rest: split.restFiles, saved: split.freeFiles };
    };
    if (t.approvedSave) {
      outcome = "finished";
      const pending = await G.changedSince(REPO_ROOT, roster.approvedBranch, wip);
      const onCard = t.approvedSave.files;
      const by = deciderLabel(t.approvedSave.by);
      if (!onCard || pending.every((f) => onCard.includes(f))) {
        return await saveHeld(pending, "", { costUsd: 0, turns: 0, durationMs: 0 }, [], by, `on an approver's card: ${t.approvedSave.summary}`);
      }
      // The card's files only: edits the approver never saw stay held until the person saves them.
      await approver.log(`:speech_balloon: *${t.agent}* saves the approved part of conversation ${key}: ${t.approvedSave.summary.slice(0, 200)}`);
      const got = await savePart((f) => onCard.includes(f), by, "", { costUsd: 0, turns: 0, durationMs: 0 });
      // The approval still stands while other work holds the locks, so the save tries again by itself.
      const tries = t.approvedSave.tries ?? 0;
      if (got === "busy" && deps.enqueue && tries < 5) {
        const again = { ...t, id: `${t.id.replace(/-again\d+$/, "")}-again${tries + 1}`, approvedSave: { ...t.approvedSave, tries: tries + 1 } };
        setTimeout(() => deps.enqueue?.(again), 60_000).unref?.();
        lastOutcome = "An approver approved the save. Other work was being saved at that moment, so it tries again in a minute.";
        await answer(copy.approvedRetrying);
        return { status: "nothing-to-land", thread: conv.thread };
      }
      if (got === "busy" || !got) {
        lastOutcome = "An approver approved the save, and it could not be saved, so everything is still held.";
        await answer(copy.approvedNotSaved(got === "busy" ? copy.saveWaitingApproved : copy.approvedPartNotSplit));
        return { status: "nothing-to-land", thread: conv.thread };
      }
      const head = isWeb(t.replyTo) ? copy.saved : copy.savedApproved(by);
      const note = got.landed.status === "landed" && got.landed.note && got.landed.note !== copy.saved ? ` ${got.landed.note}` : "";
      lastOutcome = `The change on the approver's card was saved: ${by} approved it. The other changes made in this conversation are still held and not saved.`;
      await answer(`${head}${note}${got.rest.length ? ` ${copy.othersStillHeld}` : ""}`);
      await offerSaved(got.saved, []);
      return got.landed;
    }
    // Only the user's own request can be handed on, once, and only before anything is held or changed.
    const handoff: HandoffHandler = async (given, why) => {
      const to = activeAgent(agentIdFor(given), cards, roster.enabled);
      if (to === t.agent) return { ok: false, text: "That is you. Do the work yourself." };
      if (!roster.enabled.includes(to) || !cards.has(to)) return { ok: false, text: `${given} is not on the team at the moment. Do what you can, and say who should do the rest.` };
      if (wipHeld || (await G.changedPaths(tree.dir, tree.linked)).length) {
        return { ok: false, text: "This conversation holds changes, so it cannot be handed on. Carry on, and name the agent that owns the rest in your reply." };
      }
      handoffAsked = { to, why: why.trim() };
      return { ok: true, text: `Accepted. The thread goes to ${dn(to)} when you end your turn, with the user's message. End your turn now, saying nothing more.` };
    };
    offeredHandoff = !!(turn?.userTurn && t.replyTo?.thread && !t.handedFrom && !t.request);
    const go = async (prompt: string, resume: string | undefined) => {
      // A save already waiting on a card is a live fact of this conversation: the agent is told, so
      // it never asks for another "save it" while the card follows its changes.
      const note = talk && repinWaits(conv.thread ?? t.replyTo) ? copy.saveWaitingNote : undefined;
      const q = await runQuery({
      prompt: `${runLead(t, note, !!resume)}\n\n${prompt}`,
      resume,
      prior: resume ? totals : undefined,
      persist: true,
      ask: talk
        ? async (question, options) => {
            const to = await conv.target();
            if (to) await approver.ask(to, question, options);
          }
        : undefined,
      save: talk ? save : undefined,
      handoff: offeredHandoff ? handoff : undefined,
      wt: tree,
      ctx,
      skills,
      append: systemAppend(card, t, t.class, roster),
      ...pick(modelForRun(t.skill, t.mode, t.model)),
      ...("model" in choice && choice.model ? { model: choice.model } : {}),
      harness,
      credential,
      provider,
      maxTurns: roster.caps.maxTurns,
      maxBudgetUsd,
      traceFile: path.join(DATA_DIR, "runs", `${runId}.jsonl`),
      onAction: async (title, detail) => {
        const thread = await conv.target();
        const v = await waiting(deps, () => approver.approveAction({ runId, agent: t.agent, title, detail, thread, origin: originOf(t) }));
        logRun({ ...base, status: "started", card: { type: `action:${title}`, decision: v } });
        return v === "approve";
      },
      show: (rel, o) => deliver(rel, o),
      report: (rep) => {
        report = rep;
      },
      });
      if (q.session) totals = q.session;
      return q;
    };
    if (switched) {
      await approver.log(`:twisted_rightwards_arrows: *${t.agent}* conversation ${key} started on ${pinned}; this turn runs on ${harness}, so it starts a new session from the thread's text`);
    }
    const carried = switched && t.replyTo ? threadOwner(t.replyTo)?.said : undefined;
    let r = await go(carried ? `Earlier in this thread:\n${carried}\n\n${t.task}` : t.task, resume);
    if (!r.ok && resume && r.turns === 0 && !r.usageLimit) {
      // The session is gone from disk (a new server, a cleared home). Start a new one with what the thread holds.
      await approver.log(`:warning: *${t.agent}* could not resume conversation ${key} (${r.error ?? "unknown"}); starting a new session from the thread's text`);
      const said = t.replyTo ? threadOwner(t.replyTo)?.said : undefined;
      r = await go(said ? `Earlier in this thread:\n${said}\n\n${t.task}` : t.task, undefined);
    }
    sessionId = r.sessionId ?? sessionId;
    lastContext = r.lastContext;
    lastCallAt = r.lastCallAt;
    const durationMs = Date.now() - started;
    const metrics = { costUsd: r.costUsd, turns: r.turns, tokens: r.tokens, durationMs };
    // The report is the close; free text is the fallback for a run that did not call it.
    // team-request blocks still parse, so older skill text keeps working.
    const parsed = parseRequests(r.text);
    if (parsed.errors.length) await approver.log(`:warning: *${t.agent}* wrote a request the runtime could not read: ${parsed.errors.join("; ")}`);
    const said = report ? renderReport(report) : stripRequests(r.text);
    const all = [...requestsFromReport(report), ...parsed.requests];
    const requests = all.length ? all : undefined;
    // A conversation turn ends with a plain reply; only a task is expected to close with the report.
    if (!report && r.ok && !talk) await approver.log(`:memo: *${t.agent}* run ${runId} closed without the report tool; its final text was sent instead.`);

    if (r.creditOut) {
      outcome = "paused";
      const who = provider ?? "openrouter";
      logRun({ ...base, ...metrics, status: "stopped", detail: `${who === "openrouter" ? "OpenRouter" : "the Anthropic key"} refused for credit` });
      markOut(who);
      return { status: "credit-out", provider: who, thread: conv.thread };
    }
    if (r.usageLimit) {
      outcome = "paused";
      logRun({ ...base, ...metrics, status: "usage-limit" });
      await answer(copy.usageLimit);
      return { status: "usage-limit", resetsAt: r.usageLimit.resetsAt, thread: conv.thread };
    }
    if (!r.ok) {
      logRun({ ...base, ...metrics, status: "stopped", detail: r.error });
      await approver.log(`:octagonal_sign: *${t.agent}* stopped (${r.error}) on: ${t.task.slice(0, 120)}`, r.text.slice(0, 4000));
      await answer(copy.stopped(said));
      return { status: "stopped", reason: r.error ?? "unknown", thread: conv.thread };
    }
    outcome = "finished";

    // A hand-off says nothing itself: the dispatcher gives the thread to the owner and says so there.
    if (handoffAsked && !wipHeld && (await G.changedPaths(wt.dir, wt.linked)).length === 0) {
      logRun({ ...base, ...metrics, status: "finished", detail: `handed to ${handoffAsked.to}: ${handoffAsked.why}` });
      await approver.log(`:arrow_right: *${t.agent}* handed the user's request to *${handoffAsked.to}* (${handoffAsked.why}).`);
      return { status: "nothing-to-land", handoff: handoffAsked, costUsd: r.costUsd, thread: conv.thread };
    }
    if (handoffAsked) await approver.log(`:warning: *${t.agent}* asked to hand off to *${handoffAsked.to}* and then changed files, so it kept the thread.`);

    const commit = await G.commitOwned(wt, (p) => mayWrite(ctx, p), `team(${t.agent}): ${t.task.slice(0, 60)}\n\nrun ${runId}, class ${t.class}`);
    // Documents the report lists go with the answer for work that saves without a card,
    // and on the card for work that waits for one.
    const listed = (report?.documents ?? []).map((d) => d.trim()).filter(Boolean);

    if (talk) {
      if (commit.sha) await G.git(REPO_ROOT, ["update-ref", `refs/heads/${wip}`, commit.sha]);
      let pending = (await G.resolve(REPO_ROOT, `refs/heads/${wip}`)) ? await G.changedSince(REPO_ROOT, roster.approvedBranch, wip) : [];
      wipHeld = pending.length > 0;
      // This turn's request made part of what is held; a save request itself is not one.
      if (commit.sha && turn?.userTurn && turn.words?.trim() && !saveAsked) asks = [...asks, { by: label(requesterOf(t)), words: turn.words.trim().slice(0, 400) }].slice(-6);
      if (!saveAsked || !wipHeld) {
        lastOutcome = wipHeld ? (repinWaits(conv.thread ?? t.replyTo) ? "Your changes are held, and the save card waiting in Slack shows them." : "Your changes are held in this conversation and not saved.") : undefined;
        logRun({ ...base, ...metrics, status: "finished", detail: wipHeld ? `conversation ${key}: ${pending.length} file(s) held` : "conversation turn" });
        // While a save waits on a card, the card is where the change is decided. Any turn that moved
        // the held work, a question from the card or the requester's own edit, re-pins the card to it.
        const here = conv.thread ?? t.replyTo;
        const repin = commit.sha && here ? savePins.get(threadKey(here)) : undefined;
        let footer = copy.heldNotSaved;
        if (repin) {
          const by = label(requesterOf(t));
          const got = await repin({ tree: wt, card, owners, credential, runId, asked: turn?.words?.trim() ? { by, words: turn.words.trim() } : undefined, exportDoc });
          footer = got.ok ? (got.moved ? copy.heldOnCard : copy.heldBesideCard) : copy.revisionNotOnCard(got.why);
          if (!got.ok || !got.moved) lastOutcome = "Your changes are held in this conversation and not saved. The save card waiting in Slack does not show this turn's changes.";
        }
        await answer(wipHeld && commit.sha ? `${said}\n\n_${footer}_` : said);
        await deliverAll(listed, deliver, approver, t.agent);
        return { status: "nothing-to-land", requests, costUsd: r.costUsd, thread: conv.thread, said };
      }
      // An approver saves everything by agreement. Anyone else saves what is not on the exception
      // list (exceptions.ts) the same way; a protected file is pinned and goes to a card. With a card
      // already waiting, the save takes what the card does not cover, and the card keeps its part.
      const approves = isApprover(requesterOf(t), roster.approvers, emailOf);
      const by = approves ? `${label(requesterOf(t))} (in conversation)` : APPROVED_FREE;
      const here = conv.thread ?? t.replyTo;
      const onCard = cardFilesIn(here);
      const now = savesNow(pending, approves, onCard);
      const busy = async () => {
        lastOutcome = "The user asked to save, and other work was being saved at that moment, so the changes are still held. They were told to say save again.";
        logRun({ ...base, ...metrics, status: "finished", detail: `conversation ${key}: save waited on a lock` });
        await answer(copy.saveWaiting);
        return { status: "nothing-to-land" as const, requests, costUsd: r.costUsd, thread: conv.thread };
      };
      if (onCard) {
        const got = now.length ? await savePart((f) => now.includes(f), by, said, metrics) : null;
        if (got === "busy") return await busy();
        if (!got) {
          lastOutcome = "The user asked to save while a save card waits, and nothing outside that card could be saved, so everything is still held.";
          logRun({ ...base, ...metrics, status: "finished", detail: `conversation ${key}: save beside a waiting card, nothing saved` });
          await answer(now.length ? copy.saveBesideCardFailed : copy.cardCoversIt);
          return { status: "nothing-to-land", requests, costUsd: r.costUsd, thread: conv.thread };
        }
        // A protected file changed outside the card joins it, to the same bar as any revision.
        const repin = here ? savePins.get(threadKey(here)) : undefined;
        const moved = repin && got.rest.length ? await repin({ tree: wt, card, owners, credential, runId, exportDoc }) : undefined;
        const waits = namesOf(cardFilesIn(here) ?? onCard);
        const note = got.landed.status === "landed" && got.landed.note && got.landed.note !== copy.saved ? ` ${got.landed.note}` : "";
        const off = moved && !moved.ok ? ` ${copy.revisionNotOnCard(moved.why)}` : "";
        lastOutcome = `The user asked to save while a save card waits. Everything the card does not cover was saved; the card's part still waits for an approver.${off ? " A new protected change could not join the card and is held here." : ""}`;
        await answer(`${got.rest.length ? copy.savedCardWaits(waits) : copy.savedAgreed}${note}${off}`);
        await offerSaved(got.saved, listed.filter((f) => now.includes(f)));
        return got.landed.status === "landed" ? { ...got.landed, requests, costUsd: r.costUsd, thread: conv.thread } : got.landed;
      }
      if (now.length === pending.length) {
        const landed = await saveHeld(pending, said, metrics, listed, by, `on the user's word in the thread${approves ? "" : ", nothing on the exception list"}: "${(turn?.words ?? "").slice(0, 300)}". ${saveAsked}`);
        return landed.status === "landed" ? { ...landed, requests, costUsd: r.costUsd, thread: conv.thread } : landed;
      }
      {
        // Mixed: the routine part saves now, and only the protected part waits.
        const got = now.length ? await savePart((f) => now.includes(f), APPROVED_FREE, said, metrics) : null;
        if (got === "busy") return await busy();
        const part = got;
        if (part) pending = part.rest;
        const sha = (await G.resolve(REPO_ROOT, `refs/heads/${wip}`)) as string;
        const pinned = await G.contentPin(REPO_ROOT, wip, pending);
        const summary = saveAsked;
        lastOutcome = part
          ? `The user asked to save. The routine files were saved, and the change to ${namesOf(part.rest)} went to an approver and is still held until one decides.`
          : "The user asked to save a change on the exception list and cannot approve one, so it went to an approver. The changes are still held until one decides.";
        logRun({ ...base, ...metrics, status: "finished", detail: `conversation ${key}: save sent for approval, held at ${sha.slice(0, 7)}` });
        audit({ event: "save-requested", requester: requesterOf(t), agent: t.agent, runId, sha, what: summary.slice(0, 300), surface: isWeb(t.replyTo) ? "web" : "slack" });
        // The team says it once: on the panel the waiting notice does, in Slack this line. A split
        // save says what saved and what waits, on both, then offers what saved.
        if (part) {
          const note = part.landed.status === "landed" && part.landed.note && part.landed.note !== copy.saved ? ` ${part.landed.note}` : "";
          await answer(`${copy.savedPartHeld(namesOf(part.rest))}${note}`);
          await offerSaved(part.saved, listed.filter((f) => !isException(f)));
        } else {
          if (!isWeb(t.replyTo)) await answer(copy.sentForApproval);
          await deliverAll(listed, deliver, approver, t.agent);
        }
        const diff = await G.git(REPO_ROOT, ["diff", "--no-color", `${roster.approvedBranch}...${sha}`, "--", ...pending]).catch(() => "");
        const docs: SaveDoc[] = [];
        // The card shows what the person has been working on here, before any other changed document.
        const here = await conv.target();
        const worked = here ? sourcesSentTo(here).filter((p) => pending.includes(p)) : [];
        for (const d of (worked.length ? worked : pending.filter(isReadableDoc)).slice(0, 3)) {
          try {
            const e = await exportDoc(d);
            docs.push({ rel: d, offer: e.offer, version: e.version });
          } catch (e) {
            await approver.log(`:warning: could not export ${d} for the save card of run ${runId}: ${(e as Error).message.slice(0, 300)}`);
          }
        }
        const first = asks[0]?.words ?? (t.replyTo ? threadOwner(t.replyTo)?.task : undefined);
        requestSave(t, deps, {
          runId,
          pinned,
          summary,
          files: pending,
          thread: conv.thread ?? t.replyTo,
          asks,
          diff,
          docs,
          words: first,
          wip,
        });
        return { status: "nothing-to-land", requests, costUsd: r.costUsd, thread: conv.thread };
      }
    }
    if (!commit.sha) {
      logRun({ ...base, ...metrics, status: "finished", detail: "no owned changes" });
      await approver.log(`:white_check_mark: *${t.agent}* (${t.class}) finished with no file changes. ${firstLine(said)}`);
      await answer(said);
      await deliverAll(listed, deliver, approver, t.agent);
      return { status: "nothing-to-land", requests, costUsd: r.costUsd, thread: conv.thread };
    }

    if (t.class !== "C") {
      const out = await landAndReport(t, wt, runId, base, metrics, commit, said, deps, `none (class ${t.class})`);
      lastOutcome = out.status === "landed" ? "Your changes were saved when the run finished." : "Your changes could not be saved.";
      await answer(`${said}\n\n_${landedNote(out)}_`);
      await deliverAll(listed, deliver, approver, t.agent);
      return out.status === "landed" ? { ...out, requests, costUsd: r.costUsd, thread: conv.thread } : { ...out, thread: conv.thread };
    }

    await answer(said);
    let stat = await G.diffStat(wt.dir, wt.base);
    const review = await explainDiff(wt, card, owners, credential, t, runId);
    // A question on the card goes back to this agent, in this run's tree and session, and is
    // answered in the conversation the work came from, so whoever started it sees the flow
    // continue. A revision commits here and Approve lands the latest. One question at a time.
    let committed = [...commit.committed];
    let extraCost = 0;
    let shown: SaveDoc[] = [];
    let asking: Promise<unknown> = Promise.resolve();
    const tree2 = wt;
    const askAgent = async (question: string, from?: Actor): Promise<AskAnswer> => {
      const who = from ? label(from) : "An approver";
      const origin = await conv.target();
      const elsewhere = !!origin && origin.channel !== "approvals";
      if (elsewhere) await answer(copy.askedFromApprovals(who, question));
      const before = report;
      report = undefined;
      const q = await go(copy.approverQuestionPrompt(who, question), sessionId);
      sessionId = q.sessionId ?? sessionId;
      extraCost += q.costUsd;
      const reply = report ? renderReport(report) : stripRequests(q.text);
      report = report ?? before;
      if (!q.ok) {
        if (elsewhere) await answer(copy.askFailed);
        return copy.askFailed;
      }
      const again = await G.commitOwned(tree2, (p) => mayWrite(ctx, p), `team(${t.agent}): revise after a question from #approvals\n\nrun ${runId}, class ${t.class}`);
      let revision: Revision | undefined;
      let check = "";
      if (again.sha) {
        committed = [...new Set([...committed, ...again.committed])];
        stat = await G.diffStat(tree2.dir, tree2.base);
        const re = await explainDiff(tree2, card, owners, credential, t, runId);
        extraCost += re.costUsd;
        check = `\n\n${copy.diffCheckHeading}\n${re.text}`;
        const { docs, changed } = await reexport(shown, committed, exportDoc, (d, e) => approver.log(`:warning: could not export ${d} for the revised card of run ${runId}: ${e.message.slice(0, 300)}`));
        shown = docs;
        revision = { agent: dn(t.agent), asked: { by: who, words: question }, summary: reply, review: re.text, files: committed, documents: changed };
        await approver.log(`:pencil2: *${t.agent}* revised run ${runId} after a question from #approvals`, stat.slice(0, 2500));
      }
      if (elsewhere) {
        await answer(reply);
        return { text: `${copy.answeredInOrigin(dn(t.agent))}\n\n${reply}${check}`, revision };
      }
      return { text: `${reply}${check}`, revision };
    };
    const ask = (question: string, from?: Actor): Promise<AskAnswer> => {
      const next = asking.then(() => askAgent(question, from));
      asking = next.catch(() => {});
      return next.catch((e) => `${copy.askFailed} (${(e as Error).message.slice(0, 200)})`);
    };
    const forCard = [...new Set([...listed, ...commit.committed.filter(isReadableDoc)])].filter((d) => commit.committed.includes(d) || listed.includes(d)).slice(0, 3);
    // The library versions this card shows take the card's outcome: agreed when saved, rejected
    // otherwise. A revision replaces them with the versions it made.
    const settle = (status: "agreed" | "rejected") => shown.forEach((x) => x.version && setStatus(x.version.id, status, x.version.v));
    for (const d of forCard) {
      try {
        const e = await exportDoc(d);
        shown.push({ rel: d, offer: e.offer, version: e.version });
      } catch (e) {
        await approver.log(`:warning: could not export ${d} for the card of run ${runId}: ${(e as Error).message.slice(0, 300)}`);
      }
    }
    const { verdict, by, reason } = await waiting(deps, () => approver.approveDiff({
      runId,
      agent: t.agent,
      task: t.task,
      summary: said,
      review: review.text,
      stat,
      committed: commit.committed,
      dropped: commit.dropped,
      costUsd: r.costUsd + review.costUsd,
      credential,
      landsOn: roster.approvedBranch,
      requestedBy: t.request ? { from: t.request.from, id: t.request.id, chain: t.request.chain.id, task: t.request.task } : undefined,
      documents: shown.map((d) => d.offer),
      ask,
      thread: conv.thread,
      origin: originOf(t),
    }));
    // A question still being answered finishes before anything lands or the tree is removed, and
    // Approve lands what the card holds then, revisions included.
    await asking.catch(() => {});
    commit.committed = committed;
    if (verdict === "reject") {
      settle("rejected");
      lastOutcome = copy.rejectedOutcome(deciderLabel(by), "changes", reason);
      logRun({ ...base, ...metrics, status: "rejected", card: { type: "diff", decision: "reject" } });
      await approver.log(`:x: Rejected *${t.agent}*: ${t.task.slice(0, 120)}. Nothing landed.`);
      // On the panel the decision line has said it, with the reason.
      if (!isWeb(t.replyTo)) await answer(copy.rejected(deciderLabel(by), reason));
      if (requests) await approver.log(`:x: ${requests.length} request(s) from *${t.agent}* dropped with its rejected run.`);
      return { status: "rejected", costUsd: r.costUsd + review.costUsd + extraCost, thread: conv.thread };
    }
    const landed = await landAndReport(t, wt, runId, base, metrics, commit, said, deps, deciderLabel(by));
    settle(landed.status === "landed" ? "agreed" : "rejected");
    lastOutcome = landed.status === "landed" ? "The user approved your changes and they were saved." : "The user approved your changes and they could not be saved.";
    await answer(landed.status === "landed" ? copy.approvedSaved(landed.note === copy.saved ? undefined : landed.note) : copy.approvedNotSaved(landedNote(landed)));
    return landed.status === "landed" ? { ...landed, requests, costUsd: r.costUsd + review.costUsd + extraCost, thread: conv.thread } : { ...landed, thread: conv.thread };
  } catch (err) {
    outcome = "stopped";
    const msg = (err as Error).message;
    logRun({ ...base, status: "error", detail: msg, durationMs: Date.now() - started });
    await approver.log(`:warning: *${t.agent}* run ${runId} failed: ${msg.slice(0, 800)}`);
    await answer(copy.failed);
    return { status: "stopped", reason: msg, thread: conv.thread };
  } finally {
    if (wt) await G.removeWorktree(REPO_ROOT, wt);
    if (locked) releaseLocks(card.owns, runId);
    clearLive(runId);
    if (key !== runId) clearLive(key);
    if (provider) {
      setPaidActive(-1);
      // What the run cost reaches the panel's badge within seconds, not at the next five-minute read.
      void refreshCredit().catch(() => {});
    }
    if (turn) releaseTurn(key);
    try {
      // The panel's view of the area: the report when there is one, the run either way, and any held conversation.
      const documents = [...exported.values()].flatMap((e) => (e.version ? [{ id: e.version.id, title: e.version.title }] : []));
      await recordEnd(t.agent, { what: taskWords(t), outcome, report: outcome === "finished" ? report : undefined, documents });
      if (talk) await recordUnsaved(t.agent, key, taskWords(t), wipHeld);
      // The thread's session, so a reply there resumes this conversation. A run another agent asked
      // for answers in someone else's thread, and leaves that thread's session alone.
      const to = conv.thread;
      // A run another agent asked for takes the thread over once it has made a change, so a reply
      // there reaches the agent that made it; it never takes over a thread whose owner holds changes.
      const takeOver = !!t.request && !!to?.thread && !threadOwner(to)?.session?.wip;
      if (to?.thread && sessionId && (!t.request || takeOver)) {
        const prior = threadOwner(to)?.session;
        const session: Session = {
          key,
          id: sessionId,
          agent: t.agent,
          skill: t.skill ?? prior?.skill,
          mode: turn?.mode ?? "task",
          harness,
          wip: wipHeld,
          lastAt: new Date().toISOString(),
          lastOutcome,
          asks: wipHeld && asks.length ? asks : undefined,
          ...(totals ? { costUsd: totals.costUsd, tokens: totals.tokens } : {}),
        };
        updateThread(to, t.agent, (o) => ({ ...o, ...(takeOver ? { agent: t.agent } : {}), task: o.task || t.task.slice(0, 1500), session }));
        if (turn && outcome === "finished" && harness === "claude-code" && compactsWhenIdle(credential, provider)) {
          const id = sessionId;
          scheduleIdleCompact(key, lastContext, lastCallAt, () => compactIdle({ key, to, sessionId: id, t, card, deps, credential, talk, handoff: offeredHandoff }));
        }
      }
    } finally {
      // Last, so the panel reads the session this turn just wrote when it records what is held.
      if (t.replyTo) await approver.working?.(t.replyTo, t.agent, false).catch(() => {});
    }
  }
}

/**
 * Compacts a thread's session while its prompt cache is still warm (compact.ts says why). It runs
 * as a turn of the thread, so a reply that arrives meanwhile waits for it, and it changes nothing
 * the conversation holds: it reads the session and writes the summary the next turn resumes from.
 */
async function compactIdle(o: {
  key: string;
  to: ReplyTarget;
  sessionId: string;
  t: Task;
  card: AgentCard;
  deps: RunnerDeps;
  credential: Credential;
  talk: boolean;
  handoff: boolean;
}): Promise<void> {
  const { key, to, sessionId, t, card, deps, credential } = o;
  const { roster, cards, approver } = deps;
  const held = threadOwner(to)?.session;
  // The thread moved on (another turn, another agent, a new session): this compaction is stale.
  if (held?.id !== sessionId || held.agent !== t.agent) return;
  if (!holdTurn(key)) return;
  let provider: PaidProvider | undefined;
  if (credential === "api") {
    const route = paidRoute();
    if (!route.provider) {
      releaseTurn(key);
      return;
    }
    provider = route.provider;
    setPaidActive(1);
  }
  const runId = `${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  const base = { runId, agent: t.agent, class: t.class, task: `compact conversation ${key}`, requester: payerOf(t), credential, ...(provider ? { provider } : {}) };
  let wt: G.Worktree | null = null;
  markLive(key);
  try {
    // The session is stored under its working directory, which is named by the thread's key.
    const wip = wipBranch(key);
    const branch = held.wip && (await G.resolve(REPO_ROOT, `refs/heads/${wip}`)) !== null ? wip : roster.approvedBranch;
    wt = await G.createWorktree(REPO_ROOT, WORKTREES, t.agent, runId, branch, key);
    const owners = [...cards.values()].filter((c) => !c.parked).flatMap((c) => c.owns.map((p) => ({ path: p, agent: c.name })));
    const totals = typeof held.costUsd === "number" ? { costUsd: held.costUsd, tokens: held.tokens } : undefined;
    // The compaction reads the turn's cache only if it sends the same tools and system prompt, so it
    // offers the turn's tools with the turn's context. It calls none: /compact only summarises.
    const refused = async () => ({ ok: false, text: "This is a compaction. Do nothing." });
    const q = await runQuery({
      prompt: "/compact",
      harness: "claude-code",
      resume: sessionId,
      prior: totals,
      persist: true,
      wt,
      ctx: { worktree: wt.dir, sharedRoot: REPO_ROOT, owns: card.owns, owners, shared: SHARED_REGISTERS, siteRepo: SITE_REPO },
      show: async () => "This is a compaction. Do nothing.",
      report: () => {},
      save: o.talk ? refused : undefined,
      handoff: o.handoff ? refused : undefined,
      skills: skillsIn(wt.dir, card.availableSkills),
      append: systemAppend(card, t, t.class, roster),
      ...pick(modelForRun(t.skill, t.mode, t.model)),
      credential,
      provider,
      maxTurns: 1,
      maxBudgetUsd: credential === "api" ? roster.caps.apiPerRunUsd : undefined,
      traceFile: path.join(DATA_DIR, "runs", `${runId}.jsonl`),
      onAction: async () => false,
    });
    if (q.creditOut && provider) markOut(provider);
    const metrics = { costUsd: q.costUsd, turns: q.turns, tokens: q.tokens };
    if (!q.compacted) {
      logRun({ ...base, ...metrics, status: "stopped", detail: `compaction did not run: ${q.error ?? "no compact boundary"}` });
      return;
    }
    const { preTokens, postTokens } = q.compacted;
    logRun({ ...base, ...metrics, status: "finished", detail: `compacted from ${preTokens} tokens${postTokens ? ` to ${postTokens}` : ""}` });
    updateThread(to, t.agent, (th) =>
      th.session?.id === sessionId
        ? { ...th, session: { ...th.session, id: q.sessionId ?? sessionId, ...(q.session ? { costUsd: q.session.costUsd, tokens: q.session.tokens } : {}) } }
        : th,
    );
    await approver.reply(to, copy.compacted).catch(() => {});
  } catch (err) {
    logRun({ ...base, status: "error", detail: `compaction failed: ${(err as Error).message}` });
  } finally {
    if (wt) await G.removeWorktree(REPO_ROOT, wt);
    clearLive(key);
    if (provider) {
      setPaidActive(-1);
      void refreshCredit().catch(() => {});
    }
    releaseTurn(key);
  }
}

/**
 * Raises the card for a save someone who may not approve asked for, without holding the turn.
 * Approve queues a run that saves what was pinned; Reject or expiry leaves it held, and the
 * thread is told (the panel's own decision line says it there).
 */
/** Threads whose save waits on an approver's card, in memory because a card does not survive a restart either. */
const savesWaiting = new Set<string>();
const threadKey = (to: ReplyTarget) => `${to.channel}:${to.thread}`;
/** A save from this thread waits on an approver. */
export const saveWaitsIn = (to: ReplyTarget): boolean => savesWaiting.has(threadKey(to));
type Repin = (o: {
  tree: G.Worktree;
  card: AgentCard;
  owners: { path: string; agent: string }[];
  credential: Credential;
  runId: string;
  asked?: { by: string; words: string };
  /** The turn's own export, so the card offers the documents as the revision left them. */
  exportDoc: (rel: string) => Promise<{ offer: DocOffer; version?: { id: string; v: number } }>;
}) => Promise<{ ok: true; moved: boolean } | { ok: false; why: string }>;
/** Per thread whose save waits: moves the card to the held work as it now stands, or says why not. */
const savePins = new Map<string, Repin>();
/** Per thread whose save waits: the files its card shows and Approve saves. */
const cardScopes = new Map<string, () => string[]>();
/** The files the save card waiting in this thread covers, or undefined when none waits. */
export const cardFilesIn = (to?: ReplyTarget): string[] | undefined => (to ? cardScopes.get(threadKey(to))?.() : undefined);
const repinWaits = (to?: ReplyTarget): boolean => !!to && savePins.has(threadKey(to));

/**
 * The documents a card offers, after a revision: every readable document the change now touches, at
 * most three, exported as it stands, and any the card already offered that the change leaves alone. `changed` holds the offers that are new versions, which the
 * card posts in its thread; an unchanged document keeps its version.
 */
async function reexport(
  before: SaveDoc[],
  files: string[],
  exportDoc: (rel: string) => Promise<{ offer: DocOffer; version?: { id: string; v: number } }>,
  warn: (rel: string, e: Error) => Promise<unknown>,
): Promise<{ docs: SaveDoc[]; changed: DocOffer[] }> {
  const docs: SaveDoc[] = [];
  const changed: DocOffer[] = [];
  for (const d of [...new Set([...before.map((x) => x.rel), ...files.filter(isReadableDoc)])].slice(0, 3)) {
    const kept = before.find((x) => x.rel === d && !files.includes(d));
    if (kept) {
      docs.push(kept);
      continue;
    }
    try {
      const e = await exportDoc(d);
      const was = before.find((x) => x.rel === d);
      docs.push({ rel: d, offer: e.offer, version: e.version });
      if (!was || JSON.stringify(was.offer.ref) !== JSON.stringify(e.offer.ref)) changed.push(e.offer);
    } catch (e) {
      await warn(d, e as Error);
    }
  }
  return { docs, changed };
}

export function requestSave(
  t: Task,
  deps: RunnerDeps,
  o: {
    runId: string;
    pinned: string;
    summary: string;
    files: string[];
    thread?: ReplyTarget;
    asks?: { by: string; words: string }[];
    diff?: string;
    docs?: SaveDoc[];
    /** The request the card quotes: the first that made the held changes, never the "save it". */
    words?: string;
    /** The conversation's held-work branch. A question on the card can move it, and Approve saves its latest. */
    wip?: string;
  },
): void {
  // The card covers these files and pins their content (`G.contentPin`): a routine edit to any other
  // file leaves it alone, and Approve saves these files only.
  let scope = o.files;
  const origin = { ...originOf(t), ...(o.words ? { words: o.words } : {}) };
  // Before the card is posted, which can land after this turn has ended.
  const where = o.thread ?? t.replyTo;
  let pinned = o.pinned;
  let summary = o.summary;
  let docs = o.docs ?? [];
  let asking: Promise<unknown> = Promise.resolve();
  let onCard: ((r: Revision) => Promise<void>) | undefined;
  let lastRepin: { ok: true; moved: boolean } | { ok: false; why: string } | undefined;
  // Whatever changed the card's files while it waits, the card follows, held to the same bar as the
  // first save: verify passes, and the check describes the change against what is approved. Its
  // files are the ones it showed plus any protected file the conversation has changed since.
  const repin: Repin = async (x) => {
    if (!o.wip) return (lastRepin = { ok: false, why: copy.revisionNoBranch });
    const now = await G.resolve(REPO_ROOT, `refs/heads/${o.wip}`);
    if (!now) return (lastRepin = { ok: true, moved: false });
    const files = (await G.changedSince(REPO_ROOT, deps.roster.approvedBranch, o.wip)).filter((f) => scope.includes(f) || isException(f));
    const pin = await G.contentPin(REPO_ROOT, o.wip, files);
    if (pin === pinned) return (lastRepin = { ok: true, moved: false });
    // Nothing of the card's is held any more: it stays as it is, and Approve refuses on the pin.
    if (files.length === 0) return (lastRepin = { ok: true, moved: false });
    const failed = await verifyChanged(x.tree.dir, files, deps.verify);
    if (failed.length) {
      const why = failed.map((f) => `${f.file}: ${f.output.split("\n")[0]}`).join("; ").slice(0, 400);
      await deps.approver.log(`:warning: *${t.agent}* changed the held save of run ${o.runId}, and verify failed, so the card keeps ${pinned.slice(0, 7)}: ${why}`);
      return (lastRepin = { ok: false, why });
    }
    const since = (await G.git(x.tree.dir, ["merge-base", deps.roster.approvedBranch, "HEAD"])).trim();
    const review = await explainDiff(x.tree, x.card, x.owners, x.credential, t, x.runId, since, files);
    const diff = await G.diffText(x.tree.dir, since, undefined, files).catch(() => "");
    pinned = pin;
    scope = files;
    const { verdict, rest } = splitReview(review.text);
    summary = rest || verdict || summary;
    const { docs: fresh, changed } = await reexport(docs, files, x.exportDoc, (d, e) => deps.approver.log(`:warning: could not export ${d} for the revised save card of run ${o.runId}: ${e.message.slice(0, 300)}`));
    docs = fresh;
    await deps.approver.log(`:pencil2: *${t.agent}* revised the held save of run ${o.runId}, now ${pinned.slice(0, 7)}`);
    await onCard?.({ agent: dn(t.agent), asked: x.asked ?? { by: label(requesterOf(t)), words: "" }, summary, diff, review: review.text, files, documents: changed });
    return (lastRepin = { ok: true, moved: true });
  };
  // A question on the card is a turn of the conversation the save came from, with its session and
  // tools, so whoever started it sees the question and the answer there. A revision re-pins the card.
  const askTurn = async (question: string, from?: Actor): Promise<AskAnswer> => {
    if (!where || !o.wip) return copy.askFailed;
    const who = from ? label(from) : "An approver";
    await deps.approver.reply(where, copy.askedFromApprovals(who, question));
    const sess = threadOwner(where)?.session;
    const out = await runTask(
      {
        ...t,
        id: `${t.id}-ask-${Date.now().toString(36)}`,
        replyTo: where,
        request: undefined,
        approvedSave: undefined,
        requester: from ?? requesterOf(t),
        task: copy.approverQuestionPrompt(who, question),
        turn: { key: sess?.key ?? keyOf(where.thread), resume: sess?.id, mode: "co-create", userTurn: true, words: question },
      },
      { ...deps, parked: undefined },
    );
    if (out.status === "stopped") return copy.askFailed;
    // The approver reads the answer where they asked, and whoever started the conversation reads it
    // there. The turn's end re-pinned the card if it changed the held work.
    const said = out.said?.trim() ? out.said.trim() : undefined;
    const reply = said ? `${copy.answeredInOrigin(dn(t.agent))}\n\n${said}` : copy.answeredInOriginOnly(dn(t.agent));
    return lastRepin && !lastRepin.ok ? `${reply}\n\n_${copy.revisionNotOnCard(lastRepin.why)}_` : reply;
  };
  const ask = (question: string, from?: Actor): Promise<AskAnswer> => {
    const next = asking.then(() => askTurn(question, from));
    asking = next.catch(() => {});
    return next.catch((e) => `${copy.askFailed} (${(e as Error).message.slice(0, 200)})`);
  };
  if (where) deps.approver.saveRequested?.(where);
  if (where) savesWaiting.add(threadKey(where));
  if (where) savePins.set(threadKey(where), repin);
  if (where) cardScopes.set(threadKey(where), () => scope);
  void deps.approver
    .approveSave({
      runId: o.runId, agent: t.agent, summary: o.summary, files: o.files, asks: o.asks, diff: o.diff,
      documents: o.docs?.map((d) => d.offer), ask: o.wip ? ask : undefined, thread: o.thread, origin,
      onRevise: (fn) => (onCard = fn),
    })
    .then(async (d) => {
      // A question still being answered finishes first, so Approve saves what the card holds then.
      await asking.catch(() => {});
      if (where) savesWaiting.delete(threadKey(where));
      if (where) savePins.delete(threadKey(where));
      if (where) cardScopes.delete(threadKey(where));
      if (d.verdict === "approve") {
        if (!deps.enqueue) throw new Error("this runtime cannot queue the approved save");
        deps.enqueue({
          ...t,
          id: `${t.id}-save-${pinned.slice(0, 7)}`,
          replyTo: o.thread ?? t.replyTo,
          // The save is the person's, not a reply to another agent's request.
          request: undefined,
          requester: requesterOf(t),
          task: `Save the changes held in this conversation: ${summary}`,
          approvedSave: { pinned, summary, by: d.by, docs, files: scope },
        });
        return;
      }
      for (const x of docs) if (x.version) setStatus(x.version.id, "rejected", x.version.v);
      const by = deciderLabel(d.by);
      const to = o.thread ?? t.replyTo;
      if (!to) return;
      // The agent hears it at the next message, as what happened rather than as work to do.
      updateThread(to, t.agent, (x) => (x.session ? { ...x, session: { ...x.session, lastOutcome: copy.rejectedOutcome(by, "save", d.reason) } } : x));
      if (!isWeb(to)) await deps.approver.reply(to, copy.saveNotApproved(by, d.reason));
      else noteSaid(to, "team", copy.saveNotApproved(by, d.reason));
    })
    .catch((e) => deps.approver.log(`:warning: *${t.agent}* save card for run ${o.runId} failed: ${(e as Error).message.slice(0, 300)}`).catch(() => {}));
}

/** Sends each listed document; one that fails is logged for the operator and the rest still go. */
async function deliverAll(paths: string[], deliver: (rel: string) => Promise<string>, approver: Approver, agent: string): Promise<void> {
  for (const p of paths) {
    try {
      await deliver(p);
    } catch (e) {
      await approver.log(`:warning: *${agent}* listed ${p} in its report, and it could not be sent: ${(e as Error).message.slice(0, 300)}`);
    }
  }
}

/** What happened at saving, in the user's words. */
function landedNote(out: Outcome): string {
  if (out.status === "landed") return out.note ?? copy.saved;
  if (out.status === "conflict") return copy.clash;
  return copy.couldNotSave;
}

function firstLine(s: string): string {
  return (s.split("\n").find((l) => l.trim()) ?? "").slice(0, 200);
}

/** The Approved-by trailer of a save nobody had to approve: nothing in it is on the exception list. */
const APPROVED_FREE = "none (within budget)";

async function landAndReport(
  t: Task,
  wt: G.Worktree,
  runId: string,
  base: { runId: string; agent: string; class: string; task: string; credential: Credential; provider?: PaidProvider; backup?: boolean },
  metrics: { costUsd: number; turns: number; durationMs: number },
  commit: { committed: string[] },
  summary: string,
  deps: RunnerDeps,
  /** Who agreed to it, for the Approved-by trailer: a card's decider, a turn's author, or none for Class B. */
  approvedBy: string,
  /** A branch to land in place of the run's own, already caught up: the routine part of a split save. */
  only?: string,
): Promise<Outcome> {
  const roster = deps.roster;
  // A site change held for a second look never touches the approved branch: landing it there
  // would carry it to main with the next publish. The run's own branch goes up for review.
  if (roster.publish === "main" && roster.publishWebsite === "branch" && commit.committed.some((f) => f === "website" || f.startsWith("website/"))) {
    const name = `team-review/${runId}`;
    const pushed = await G.pushForReview(REPO_ROOT, wt.branch, name);
    if (!pushed.ok) {
      logRun({ ...base, ...metrics, status: "conflict", detail: pushed.detail });
      await deps.approver.log(`:warning: *${t.agent}* run ${runId} changes the site and could not be pushed for review: ${pushed.detail}`);
      return { status: "conflict", detail: `the site change could not be pushed for review (${pushed.detail})` };
    }
    const sha = await G.git(REPO_ROOT, ["rev-parse", wt.branch]);
    const link = await G.compareUrl(REPO_ROOT, name);
    logRun({ ...base, ...metrics, status: "landed", detail: `review ${name} ${sha}` });
    await deps.approver.log(`:mag: *${t.agent}* (${t.class}) pushed \`${name}\` for review${link ? ` (<${link}|compare>)` : ""}. Merge it when it has had its second look.\n${firstLine(summary)}`, summary);
    return { status: "landed", sha, note: copy.savedForReview };
  }
  const caught: G.CatchUp = only ? { ok: true, renumbered: [] } : await G.catchUpRegisters(REPO_ROOT, wt, deps.roster.approvedBranch, SHARED_REGISTERS);
  if (!caught.ok) {
    logRun({ ...base, ...metrics, status: "conflict", detail: caught.detail });
    await deps.approver.log(`:warning: *${t.agent}* could not land run ${runId} (conflict): ${caught.detail.slice(0, 600)}`);
    return { status: "conflict", detail: caught.detail };
  }
  const renumbered = caught.renumbered.length ? `\nLedger rows renumbered to follow what landed first: ${caught.renumbered.join(", ")}.` : "";
  const res = await G.land(
    REPO_ROOT,
    deps.roster.approvedBranch,
    only ?? wt.branch,
    `team: land ${t.agent} run ${runId}\n\n${t.task.slice(0, 200)}${renumbered}\n\n${trailers(requesterOf(t), approvedBy)}`,
  );
  if (!res.ok) {
    logRun({ ...base, ...metrics, status: "conflict", detail: res.detail });
    await deps.approver.log(`:warning: *${t.agent}* could not land run ${runId} (${res.reason}): ${res.detail.slice(0, 600)}`);
    return { status: "conflict", detail: res.detail };
  }
  logRun({ ...base, ...metrics, status: "landed", detail: res.sha, ...(t.class === "C" ? { card: { type: "diff", decision: "approve" } } : {}) });
  audit({ event: "landed", requester: requesterOf(t), by: approvedBy, agent: t.agent, runId, sha: res.sha, surface: isWeb(t.replyTo) ? "web" : "slack" });
  const pub = roster.publish === "main" ? await publishLanded(roster, runId) : undefined;
  const files = commit.committed.slice(0, 6).map((f) => `\`${f}\``).join(", ");
  // The log line stays short; the whole summary goes in its thread, so a run nobody
  // asked for in Slack (a schedule, another agent's request) is still read in full.
  await deps.approver.log(
    `:white_check_mark: *${t.agent}* (${t.class}) landed on \`${deps.roster.approvedBranch}\` ${res.sha.slice(0, 8)}${pub ? ` (${pub.ops})` : ""}: ${files}${commit.committed.length > 6 ? ` and ${commit.committed.length - 6} more` : ""}\n${firstLine(summary)}${summary.trim().length > firstLine(summary).length ? " _(full summary in the thread)_" : ""}${renumbered}`,
    summary,
  );
  return { status: "landed", sha: res.sha, note: pub?.user };
}

/**
 * publish: main. Push the approved branch to main on GitHub. `user` is what the
 * thread hears, `ops` what the operator channel records. Nothing here can lose
 * the work: a conflict leaves it on a pushed team-conflict/ branch, and a
 * failure leaves it on the approved branch, where the next publish carries it.
 */
async function publishLanded(roster: Roster, runId: string): Promise<{ user: string; ops: string }> {
  const lockFile = path.join(REPO_ROOT, ".git", "mkt-tree.lock");
  const p = await G.publish(REPO_ROOT, roster.approvedBranch, { runId, main: roster.baseBranch, lockFile });
  if (p.ok) return { user: copy.saved, ops: `merged to main on GitHub, ${p.sha.slice(0, 8)}` };
  if (p.reason === "conflict" && p.branch) {
    const link = await G.compareUrl(REPO_ROOT, p.branch, roster.baseBranch);
    return { user: copy.clashOnPublish, ops: `clashes with main; saved as \`${p.branch}\`${link ? ` (<${link}|compare>)` : ""}, merge it by hand` };
  }
  return { user: copy.notPublishedYet, ops: `not pushed yet (${p.detail.slice(0, 200)}); safe on \`${roster.approvedBranch}\`` };
}

/** ops reads the diff and explains it, the way content-review and website-review do, without committing. */
async function explainDiff(
  wt: G.Worktree,
  card: AgentCard,
  owners: { path: string; agent: string }[],
  credential: Credential,
  t: Task,
  runId: string,
  /** What the change is measured from: the run's base, or the approved branch for a held save. */
  base: string = wt.base,
  /** Only these files, when a card covers part of what is held. */
  paths?: string[],
): Promise<{ text: string; costUsd: number }> {
  const site = card.owns.some((o) => o.startsWith("website/"));
  const skill = site ? "website-review" : "content-review";
  const diff = await G.diffText(wt.dir, base, undefined, paths);
  const r = await runQuery({
    prompt: [
      `The ${t.agent} agent finished this task: ${t.task}`,
      "The agent's own summary is what the user reads about the substance. Yours is the factual check beside it, and you never restate, reframe or argue the agent's position or the company's strategy.",
      "Start with exactly these two lines, each one sentence, no bold:",
      "Verdict: whether verify passes on the changed documents, and any fault you found (an unsourced line, a broken link, a file outside the request).",
      "Deciding: which documents change, named by title, in a few words.",
      "Then a blank line and at most 6 short lines, one per changed document: its title and what changed in it, in plain words. Then one line per fault, if any. Nothing else.",
      "Do not commit and do not edit.",
      "",
      "```diff",
      diff,
      "```",
    ].join("\n"),
    wt,
    ctx: { worktree: wt.dir, sharedRoot: REPO_ROOT, owns: [], owners, readOnly: true },
    skills: [skill],
    append: `You are the ops agent, the checker for another agent's work. You read and report; you never approve.`,
    harness: "claude-code",
    ...pick(modelFor("quality")),
    credential,
    maxTurns: 20,
    traceFile: path.join(DATA_DIR, "runs", `${runId}.review.jsonl`),
    onAction: async () => false,
  });
  return { text: r.ok ? r.text : `(review step failed: ${r.error})`, costUsd: r.costUsd };
}
