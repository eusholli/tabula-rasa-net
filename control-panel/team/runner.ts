import { randomUUID } from "node:crypto";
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
import type { Approver, ReplyTarget } from "./approver.ts";
import { defaultCredential, runEnv, type Credential } from "./auth.ts";
import { DATA_DIR, REPO_ROOT, SHARED_REGISTERS, SITE_REPO, settings } from "./config.ts";
import { Conversation, destinationFor } from "./delivery.ts";
import * as G from "./git.ts";
import { externalServer } from "./external.ts";
import { decide, mayWrite, type PolicyContext } from "./policy.ts";
import { isDeniedHost, sandboxEnv, sandboxFor } from "./sandbox.ts";
import { parseRequests, routesFrom, stripRequests, type AgentRequest, type Chain, type RawRequest } from "./requests.ts";
import type { AgentCard, Roster, RunClass } from "./roster.ts";
import { acquireLocks, apiSpendToday, clearLive, logRun, markLive, releaseLocks } from "./state.ts";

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
  /** Override the card's model for this run. */
  model?: string;
  effort?: string;
  /**
   * The thread the run answers in: where a person asked, or where the chain an
   * agent's request belongs to started. Without one the run opens a post in
   * #hq (delivery.ts), so every outcome reaches a place the user reads.
   */
  replyTo?: ReplyTarget;
  /** A channel to open that post in instead of #hq (a schedule's post_to). */
  postTo?: string;
  /** The job's name in the post's heading: a schedule id or a queue row. */
  label?: string;
  /** Set when another agent's request started this run. */
  request?: AgentRequest;
  /** The chain this run belongs to, so requests it raises extend it. */
  chain?: Chain;
}

/** A finished run's request blocks, handed to the dispatcher; only work that landed or changed nothing raises any. */
export type Outcome = (
  | { status: "landed"; sha: string; requests?: RawRequest[]; note?: string }
  | { status: "nothing-to-land"; requests?: RawRequest[] }
  | { status: "rejected" }
  | { status: "busy" }
  | { status: "usage-limit"; resetsAt?: number }
  | { status: "stopped"; reason: string }
  | { status: "conflict"; detail: string }
) & {
  costUsd?: number;
  /** The thread the run's words went to, so requests it raised are reported there too. */
  thread?: ReplyTarget;
};

const WORKTREES = path.join(DATA_DIR, "worktrees");

/**
 * Cards name Claude Code's aliases (opus, sonnet, haiku), which the SDK resolves
 * to the current model, so nothing here goes stale. TEAM_MODEL_<ALIAS> in .env
 * pins one alias to an exact id when a run must not move.
 */
function modelId(alias: string): string {
  return settings()[`TEAM_MODEL_${alias.toUpperCase()}`] || alias;
}

function teamMode(): string {
  const p = path.join(REPO_ROOT, ".cline", "shared", "references", "agent-team.md");
  return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
}

/**
 * How to ask another agent for work. A card may tell its agent to hand off with a
 * team-request, so an agent with no routes is told plainly not to write one, or it
 * improvises a block the runtime cannot read.
 */
function requestHelp(roster: Roster, agent: string): string {
  const routes = routesFrom(roster.requests.routes, agent);
  if (routes.length === 0) {
    return [
      "## Asking another agent",
      "You have no request routes in this roster, so do not write a team-request block. Name the agent that should act, and what it should do, in your closing message instead.",
    ].join("\n");
  }
  return [
    "## Asking another agent",
    `You may ask another agent to run, on these routes only: ${routes.map((r) => `\`${r}\``).join(", ")} ("from->to" allows any of the receiver's skills).`,
    "Do it by ending your closing message with one fenced block per request, tagged team-request, holding JSON:",
    "```team-request",
    '{"to": "<agent>", "skill": "<skill>", "class": "C", "task": "<what to do, in one or two sentences>", "source": "<repo path of the file you wrote or read that prompts it>"}',
    "```",
    "The receiver reads the source file itself, so write what it needs into that file and keep the task short. Class C unless the work is only findings or a proposal (B).",
    "Raise a request only for work that cannot wait for the weekly plan, at most two per run. The user approves each one unless they have trusted the route. Never ask the agent that asked you.",
  ].join("\n");
}

function systemAppend(card: AgentCard, t: Task, cls: RunClass, roster: Roster): string {
  return [
    `You are the ${card.name} agent on the marketing team, running unattended in your own git worktree.`,
    `This run is Class ${cls}. ${
      cls === "C"
        ? "Do the work in full. Your changes reach the approved branch only if the user approves the card the runtime posts when you finish."
        : "Your changes land on the team's approved branch when you finish, without a card, so keep to findings and drafts."
    }`,
    "There is no one to answer a question during the run. Where a skill says to ask the user, make the reasonable choice, write it down, and list it in your closing summary under 'Decisions for the user'.",
    "Your shell is sandboxed. It writes only inside this worktree and the shared caches, it cannot read credentials, and the hosts that cost money or post for the company are blocked. Never run git: the runtime commits your owned files when you stop.",
    "Anything that spends money, sends, posts or creates something in a vendor tool (a paid harvest, deep-research --go, a Buffer push, an IndexNow ping) goes through the request_external tool with the exact command and a one-line reason. The user approves it in Slack. If they decline, continue without it and say so.",
    "If verify or any gate fails, stop and report the failure. Do not work around a gate.",
    `${t.request ? `${t.request.from} asked for this run, and your closing message goes to the user in the Slack thread the request came from` : t.replyTo ? "A person asked for this in Slack, and your closing message goes to them in that thread" : `This run was not asked for by a person (it is ${t.label ?? t.id}), and your closing message is posted to #${t.postTo ?? "hq"}, where the user reads it as if they had asked`}, in full. They see nothing else of this run: not your files, not your tool output, not this transcript. Never write 'above' or 'printed', and never paste a whole document. To let them read a file, call show_file with its repo path; it posts the file as it is on disk.`,
    "Lead your closing message with what the user needs to know or act on, in one or two sentences, with links. If you found nothing new, say so in one line and stop there.",
    "Then a short plain summary: what you did, the files you wrote, what failed or was skipped, and what another agent should do next (name the agent).",
    "",
    "## Your card",
    card.body,
    "",
    requestHelp(roster, card.name),
    "",
    "## Team rules",
    teamMode(),
    t.skill ? `\nLoad the \`${t.skill}\` skill first${t.mode ? ` in ${t.mode} mode` : ""}.` : "",
  ].join("\n");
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

interface QueryResult {
  ok: boolean;
  text: string;
  costUsd: number;
  turns: number;
  tokens?: ReturnType<typeof sumUsage>;
  usageLimit?: { resetsAt?: number };
  error?: string;
}

/** Run one query to completion and collect what the runner needs from the stream. Exported for sandbox-probe.ts. */
export async function runQuery(opts: {
  prompt: string;
  wt: G.Worktree;
  ctx: PolicyContext;
  skills: string[];
  append: string;
  model: string;
  effort: string;
  credential: Credential;
  maxTurns: number;
  maxBudgetUsd?: number;
  onAction: (title: string, detail: string) => Promise<boolean>;
  /** Registers show_file, posting to the person who asked. Absent for scheduled runs and the review step. */
  show?: (relPath: string, content: string) => Promise<void>;
  /** One line per tool decision, so a run's refusals can be read afterwards. */
  traceFile?: string;
}): Promise<QueryResult> {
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
  const env = runEnv(opts.credential);

  if (opts.credential === "subscription" && settings().TEAM_SIMULATE_USAGE_LIMIT === "1") {
    // For the smoke test: behave as if the plan's limit was hit at once.
    return { ok: false, text: "", costUsd: 0, turns: 0, usageLimit: { resetsAt: Math.floor(Date.now() / 1000) + 3600 } };
  }

  const q = query({
    prompt: opts.prompt,
    options: {
      cwd: opts.wt.dir,
      settingSources: ["project"],
      skills: opts.skills,
      systemPrompt: { type: "preset", preset: "claude_code", append: opts.append },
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
                trace,
                unowned: async () => (await G.changedPaths(opts.wt.dir, opts.wt.linked)).filter((p) => !mayWrite(opts.ctx, p)),
              }),
            },
          }),
      model: opts.model,
      effort: opts.effort as EffortLevel,
      maxTurns: opts.maxTurns,
      ...(opts.maxBudgetUsd !== undefined ? { maxBudgetUsd: opts.maxBudgetUsd } : {}),
      env: sandboxEnv(env),
      persistSession: false,
      stderr: (d) => process.stderr.write(`[sdk] ${d}`),
    },
  });

  const res: QueryResult = { ok: false, text: "", costUsd: 0, turns: 0 };
  const texts: string[] = [];
  try {
    for await (const msg of q as AsyncIterable<SDKMessage>) {
      // Only the subscription has a usage limit to fall back from; an API run
      // that is rate limited is retried by the SDK and ends on its own budget.
      if (msg.type === "rate_limit_event" && msg.rate_limit_info.status === "rejected" && opts.credential === "subscription") {
        res.usageLimit = { resetsAt: msg.rate_limit_info.resetsAt };
      }
      if (msg.type === "assistant") {
        if (msg.error === "rate_limit" && opts.credential === "subscription") res.usageLimit ??= {};
        if (msg.error === "billing_error" || msg.error === "authentication_failed") res.error = msg.error;
        if (msg.parent_tool_use_id === null) {
          for (const block of msg.message.content) if (block.type === "text") texts.push(block.text);
        }
      }
      if (msg.type === "result") {
        res.costUsd = msg.total_cost_usd ?? 0;
        res.turns = msg.num_turns ?? 0;
        res.tokens = sumUsage(msg.modelUsage);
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
  if (gaps.length) res.text += `\n\nPolicy gap: the runtime refused ${[...new Set(gaps)].join(", ")} with no rule. Read the run trace and add one.`;
  return res;
}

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

/** What an API run may spend: the per-run cap, cut to what is left of today's, or a refusal. */
export function apiBudget(caps: { apiDailyUsd: number; apiPerRunUsd: number }, spentToday: number): { maxBudgetUsd: number } | { refuse: string } {
  const left = caps.apiDailyUsd - spentToday;
  if (left <= 0) return { refuse: `today's API cap of $${caps.apiDailyUsd} is spent` };
  return { maxBudgetUsd: Math.min(caps.apiPerRunUsd, left) };
}

export async function runTask(t: Task, deps: RunnerDeps): Promise<Outcome> {
  const { roster, cards, approver } = deps;
  // A person who asked gets the answer where they asked, whatever the outcome.
  // #team-log stays one line per run; it is the record, not the conversation.
  // Every run's words go where the user reads them (delivery.ts decides where).
  // #team-log stays one line per step; it is the record, not the conversation.
  const conv = new Conversation(approver, destinationFor(t), { agent: t.agent, task: t.task });
  const answer = (text: string) => conv.say(text);
  const refuse = async (reason: string): Promise<Outcome> => {
    await answer(`I could not start: ${reason}.`);
    return { status: "stopped", reason, thread: conv.thread };
  };
  const card = cards.get(t.agent);
  if (!card) return refuse(`no card for agent ${t.agent}`);
  if (card.availableSkills.length === 0) return refuse(`${t.agent} has no built skill yet (${card.skills.join(", ")})`);
  if (t.skill && !card.availableSkills.includes(t.skill)) return refuse(`${t.agent} may not run ${t.skill}, or it is not built`);

  const credential: Credential = t.credential ?? defaultCredential();
  let maxBudgetUsd: number | undefined;
  if (credential === "api") {
    const b = apiBudget(roster.caps, apiSpendToday());
    if ("refuse" in b) return refuse(b.refuse);
    maxBudgetUsd = b.maxBudgetUsd;
  }

  const runId = `${new Date().toISOString().slice(0, 10)}-${randomUUID().slice(0, 8)}`;
  if (!acquireLocks(card.owns, runId)) return { status: "busy" };
  markLive(runId);

  const owners = [...cards.values()].flatMap((c) => c.owns.map((p) => ({ path: p, agent: c.name })));
  let wt: G.Worktree | null = null;
  const started = Date.now();
  const base = { runId, agent: t.agent, class: t.class, task: t.task.slice(0, 200), credential };

  try {
    await G.ensureApprovedBranch(REPO_ROOT, roster.approvedBranch, roster.baseBranch);
    const sync = await G.syncFrom(REPO_ROOT, roster.approvedBranch, roster.baseBranch);
    if (sync && !sync.ok) {
      throw new Error(`could not bring ${roster.baseBranch} into ${roster.approvedBranch} (${sync.reason}): ${sync.detail.slice(0, 400)}. Merge ${roster.approvedBranch} into ${roster.baseBranch} and resolve it there.`);
    }
    wt = await G.createWorktree(REPO_ROOT, WORKTREES, t.agent, runId, roster.approvedBranch);
    // The roster saw the skills in the checked-out tree; the run sees the base branch. A skill on an
    // unmerged branch is missing here, and a run without its SKILL.md drafts blind.
    const skills = skillsIn(wt.dir, card.availableSkills);
    if (t.skill && !skills.includes(t.skill)) {
      throw new Error(`${t.skill} is not on ${roster.baseBranch} yet, so the run cannot load it. Merge the branch that adds it into ${roster.baseBranch}`);
    }
    if (skills.length === 0) throw new Error(`none of ${t.agent}'s skills is on ${roster.baseBranch} yet`);
    logRun({ ...base, status: "started" });

    const ctx: PolicyContext = { worktree: wt.dir, sharedRoot: REPO_ROOT, owns: card.owns, owners, shared: SHARED_REGISTERS, siteRepo: SITE_REPO };
    const r = await runQuery({
      prompt: t.task,
      wt,
      ctx,
      skills,
      append: systemAppend(card, t, t.class, roster),
      model: modelId(t.model ?? card.model),
      effort: t.effort ?? card.effort,
      credential,
      maxTurns: roster.caps.maxTurns,
      maxBudgetUsd,
      traceFile: path.join(DATA_DIR, "runs", `${runId}.jsonl`),
      onAction: async (title, detail) => {
        const thread = await conv.target();
        const v = await waiting(deps, () => approver.approveAction({ runId, agent: t.agent, title, detail, thread }));
        logRun({ ...base, status: "started", card: { type: `action:${title}`, decision: v } });
        return v === "approve";
      },
      show: (rel, content) => conv.share(rel, content),
    });
    const durationMs = Date.now() - started;
    const metrics = { costUsd: r.costUsd, turns: r.turns, tokens: r.tokens, durationMs };
    // Request blocks are for the runtime; the person reads the summary without them.
    const parsed = parseRequests(r.text);
    r.text = stripRequests(r.text);
    if (parsed.errors.length) await approver.log(`:warning: *${t.agent}* wrote a request the runtime could not read: ${parsed.errors.join("; ")}`);
    const requests = parsed.requests.length ? parsed.requests : undefined;

    if (r.usageLimit) {
      logRun({ ...base, ...metrics, status: "usage-limit" });
      await answer("The subscription's usage limit stopped this. A card asks whether to wait for the reset or continue on the API key.");
      return { status: "usage-limit", resetsAt: r.usageLimit.resetsAt, thread: conv.thread };
    }
    if (!r.ok) {
      logRun({ ...base, ...metrics, status: "stopped", detail: r.error });
      await approver.log(`:octagonal_sign: *${t.agent}* stopped (${r.error}) on: ${t.task.slice(0, 120)}\n${r.text.slice(0, 1500)}`);
      await answer(`I stopped (${r.error}).${r.text ? `\n\n${r.text}` : ""}`);
      return { status: "stopped", reason: r.error ?? "unknown", thread: conv.thread };
    }

    const commit = await G.commitOwned(wt, (p) => mayWrite(ctx, p), `team(${t.agent}): ${t.task.slice(0, 60)}\n\nrun ${runId}, class ${t.class}`);
    if (!commit.sha) {
      logRun({ ...base, ...metrics, status: "finished", detail: "no owned changes" });
      await approver.log(`:white_check_mark: *${t.agent}* (${t.class}) finished with no file changes. ${firstLine(r.text)}`);
      await answer(r.text);
      return { status: "nothing-to-land", requests, costUsd: r.costUsd, thread: conv.thread };
    }

    if (t.class !== "C") {
      const out = await landAndReport(t, wt, runId, base, metrics, commit, r.text, deps);
      await answer(`${r.text}\n\n_${landedNote(out, roster.approvedBranch)}_`);
      return out.status === "landed" ? { ...out, requests, costUsd: r.costUsd, thread: conv.thread } : { ...out, thread: conv.thread };
    }

    await answer(r.text);
    const stat = await G.diffStat(wt.dir, wt.base);
    const review = await explainDiff(wt, card, owners, credential, t, runId);
    const verdict = await waiting(deps, () => approver.approveDiff({
      runId,
      agent: t.agent,
      task: t.task,
      summary: r.text,
      review: review.text,
      stat,
      committed: commit.committed,
      dropped: commit.dropped,
      costUsd: r.costUsd + review.costUsd,
      credential,
      landsOn: roster.approvedBranch,
      requestedBy: t.request ? { from: t.request.from, id: t.request.id, chain: t.request.chain.id, task: t.request.task } : undefined,
      files: readableFiles((wt as G.Worktree).dir, commit.committed),
      ask: (question) => answerQuestion(wt as G.Worktree, owners, credential, question, runId),
      thread: conv.thread,
    }));
    if (verdict === "reject") {
      logRun({ ...base, ...metrics, status: "rejected", card: { type: "diff", decision: "reject" } });
      await approver.log(`:x: Rejected *${t.agent}*: ${t.task.slice(0, 120)}. Nothing landed.`);
      await answer("Rejected. Nothing landed.");
      if (requests) await approver.log(`:x: ${requests.length} request(s) from *${t.agent}* dropped with its rejected run.`);
      return { status: "rejected", costUsd: r.costUsd + review.costUsd, thread: conv.thread };
    }
    const landed = await landAndReport(t, wt, runId, base, metrics, commit, r.text, deps);
    await answer(landed.status === "landed" ? `Approved. ${landedNote(landed, roster.approvedBranch)}` : `Approved, but ${landedNote(landed, roster.approvedBranch)}`);
    return landed.status === "landed" ? { ...landed, requests, costUsd: r.costUsd + review.costUsd, thread: conv.thread } : { ...landed, thread: conv.thread };
  } catch (err) {
    const msg = (err as Error).message;
    logRun({ ...base, status: "error", detail: msg, durationMs: Date.now() - started });
    await approver.log(`:warning: *${t.agent}* run ${runId} failed: ${msg.slice(0, 800)}`);
    await answer(`The run failed: ${msg.slice(0, 800)}`);
    return { status: "stopped", reason: msg, thread: conv.thread };
  } finally {
    if (wt) await G.removeWorktree(REPO_ROOT, wt);
    releaseLocks(card.owns, runId);
    clearLive(runId);
  }
}

/** Up to six changed text files, small enough to read in Slack, for the card's thread. */
function readableFiles(dir: string, paths: string[]): { path: string; content: string }[] {
  const out: { path: string; content: string }[] = [];
  for (const p of paths) {
    if (out.length >= 6) break;
    if (!/\.(md|mdx|txt|json|ya?ml|csv|html|css|ts|tsx|js|py)$/i.test(p)) continue;
    const f = path.join(dir, p);
    try {
      if (fs.statSync(f).size > 150_000) continue;
      out.push({ path: p, content: fs.readFileSync(f, "utf8") });
    } catch {
      /* deleted in this run */
    }
  }
  return out;
}

/** What happened at landing, in words for the conversation. */
function landedNote(out: Outcome, branch: string): string {
  if (out.status === "landed") return out.note ?? `Landed on \`${branch}\`.`;
  if (out.status === "conflict") return `it could not land: it conflicts with work landed since the run started (${out.detail.slice(0, 300)}). Ask again to re-run it on the current branch.`;
  return `it could not land (${out.status}).`;
}

function firstLine(s: string): string {
  return (s.split("\n").find((l) => l.trim()) ?? "").slice(0, 200);
}

async function landAndReport(
  t: Task,
  wt: G.Worktree,
  runId: string,
  base: { runId: string; agent: string; class: string; task: string; credential: Credential },
  metrics: { costUsd: number; turns: number; durationMs: number },
  commit: { committed: string[] },
  summary: string,
  deps: RunnerDeps,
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
    const note = `This changes the website, so it went to GitHub as branch \`${name}\` for a second look rather than to main${link ? ` (<${link}|compare>)` : ""}. Merge it on your Mac when you are happy.`;
    logRun({ ...base, ...metrics, status: "landed", detail: `review ${name} ${sha}` });
    await deps.approver.log(`:mag: *${t.agent}* (${t.class}) pushed \`${name}\` for review.\n${firstLine(summary)}`, summary);
    return { status: "landed", sha, note };
  }
  const caught = await G.catchUpRegisters(REPO_ROOT, wt, deps.roster.approvedBranch, SHARED_REGISTERS);
  if (!caught.ok) {
    logRun({ ...base, ...metrics, status: "conflict", detail: caught.detail });
    await deps.approver.log(`:warning: *${t.agent}* could not land run ${runId} (conflict): ${caught.detail.slice(0, 600)}`);
    return { status: "conflict", detail: caught.detail };
  }
  const renumbered = caught.renumbered.length ? `\nLedger rows renumbered to follow what landed first: ${caught.renumbered.join(", ")}.` : "";
  const res = await G.land(REPO_ROOT, deps.roster.approvedBranch, wt.branch, `team: land ${t.agent} run ${runId}\n\n${t.task.slice(0, 200)}${renumbered}`);
  if (!res.ok) {
    logRun({ ...base, ...metrics, status: "conflict", detail: res.detail });
    await deps.approver.log(`:warning: *${t.agent}* could not land run ${runId} (${res.reason}): ${res.detail.slice(0, 600)}`);
    return { status: "conflict", detail: res.detail };
  }
  logRun({ ...base, ...metrics, status: "landed", detail: res.sha, ...(t.class === "C" ? { card: { type: "diff", decision: "approve" } } : {}) });
  const note = roster.publish === "main" ? await publishLanded(roster, runId) : undefined;
  const files = commit.committed.slice(0, 6).map((f) => `\`${f}\``).join(", ");
  // The log line stays short; the agent's whole summary goes in its thread, so a
  // run nobody asked for in Slack (a schedule, another agent's request) is still read in full.
  await deps.approver.log(
    `:white_check_mark: *${t.agent}* (${t.class}) landed on \`${deps.roster.approvedBranch}\` ${res.sha.slice(0, 8)}${note ? ` (${note})` : ""}: ${files}${commit.committed.length > 6 ? ` and ${commit.committed.length - 6} more` : ""}\n${firstLine(summary)}${summary.trim().length > firstLine(summary).length ? " _(full summary in the thread)_" : ""}${renumbered}`,
    summary,
  );
  return { status: "landed", sha: res.sha, note };
}

/**
 * publish: main. Push the approved branch to main on GitHub and say what happened in
 * words for the thread. Nothing here can lose the work: a conflict leaves it on a
 * pushed team-conflict/ branch, and a failure leaves it on the approved branch,
 * where the next publish carries it.
 */
async function publishLanded(roster: Roster, runId: string): Promise<string> {
  const lockFile = path.join(REPO_ROOT, ".git", "mkt-tree.lock");
  const p = await G.publish(REPO_ROOT, roster.approvedBranch, { runId, main: roster.baseBranch, lockFile });
  if (p.ok) return `Merged to main on GitHub (${p.sha.slice(0, 8)}).`;
  if (p.reason === "conflict" && p.branch) {
    const link = await G.compareUrl(REPO_ROOT, p.branch, roster.baseBranch);
    return `It clashes with main on GitHub, so it is saved there as branch \`${p.branch}\`${link ? ` (<${link}|compare>)` : ""}. Merge it on your Mac. The team carries on from GitHub's main.`;
  }
  return `It could not reach GitHub yet (${p.detail.slice(0, 200)}). It is safe on \`${roster.approvedBranch}\` here, and the next approval carries it.`;
}

/** ops reads the diff and explains it, the way content-review and website-review do, without committing. */
async function explainDiff(
  wt: G.Worktree,
  card: AgentCard,
  owners: { path: string; agent: string }[],
  credential: Credential,
  t: Task,
  runId: string,
): Promise<{ text: string; costUsd: number }> {
  const site = card.owns.some((o) => o.startsWith("website/"));
  const skill = site ? "website-review" : "content-review";
  const diff = await G.diffText(wt.dir, wt.base);
  const r = await runQuery({
    prompt: [
      `The ${t.agent} agent finished this task: ${t.task}`,
      "Explain its changes to the user in plain language, the way your review skill does. Start with exactly these two lines, each one sentence, no bold:",
      "Verdict: what this change is and whether you would land it.",
      "Deciding: the one thing the user is really deciding by approving, in their terms (for example: whether this draft is a good enough spine to take to an interview).",
      "Then a blank line and at most 12 short lines: what changed, what a reader of the site or the document would notice, anything that looks wrong or unsupported, and whether verify passes on the changed documents.",
      "Do not commit and do not edit. The user decides with the card your account goes on.",
      "",
      "```diff",
      diff,
      "```",
    ].join("\n"),
    wt,
    ctx: { worktree: wt.dir, sharedRoot: REPO_ROOT, owns: [], owners, readOnly: true },
    skills: [skill],
    append: `You are the ops agent, the checker for another agent's work. You read and report; you never approve.`,
    model: modelId("sonnet"),
    effort: "low",
    credential,
    maxTurns: 20,
    traceFile: path.join(DATA_DIR, "runs", `${runId}.review.jsonl`),
    onAction: async () => false,
  });
  return { text: r.ok ? r.text : `(review step failed: ${r.error})`, costUsd: r.costUsd };
}

async function answerQuestion(
  wt: G.Worktree,
  owners: { path: string; agent: string }[],
  credential: Credential,
  question: string,
  runId: string,
): Promise<string> {
  const diff = await G.diffText(wt.dir, wt.base, 30_000);
  const r = await runQuery({
    prompt: `The user is deciding whether to approve this change and asks: ${question}\n\nAnswer briefly from the files and the diff.\n\n\`\`\`diff\n${diff}\n\`\`\``,
    wt,
    ctx: { worktree: wt.dir, sharedRoot: REPO_ROOT, owns: [], owners, readOnly: true },
    skills: [],
    append: "You answer questions about a pending change. Read only.",
    model: modelId("sonnet"),
    effort: "low",
    credential,
    maxTurns: 12,
    traceFile: path.join(DATA_DIR, "runs", `${runId}.review.jsonl`),
    onAction: async () => false,
  });
  return r.ok ? r.text : `I could not answer that (${r.error}).`;
}
