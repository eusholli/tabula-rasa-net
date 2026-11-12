import type { RunClass } from "./roster.ts";
import type { ReplyTarget } from "./approver.ts";
import type { Actor } from "./identity.ts";

/**
 * Agent-to-agent requests. A request is a proposed run for another agent, never
 * free text: the sender names the receiver, the skill, the task, the class and
 * the file that prompted it, and the receiver reads that file itself.
 *
 * An agent raises one by ending its closing message with a fenced block:
 *
 *   ```team-request
 *   {"to": "content", "skill": "content-writer", "class": "C",
 *    "task": "Draft the piece the first brief describes.",
 *    "source": "research/content/2026-11-02/findings.md"}
 *   ```
 *
 * Only the runtime records requests (state.ts), so the single-writer rule holds
 * and cmo/queue.json stays head-of-marketing's. Everything here is pure, so the
 * guards are a case table in requests.test.ts.
 */

export interface RawRequest {
  to: string;
  skill?: string;
  mode?: string;
  task: string;
  class?: string;
  /** The file that prompted it, which the receiver reads first. Empty when nothing prompted it but the report. */
  source: string;
  /** Why the sender suggests it, for the user reading the inbox. */
  why?: string;
}

/** Where a request sits in a cascade. The first request a scheduled or asked-for run raises is hop 1. */
export interface Chain {
  id: string;
  hop: number;
  /** Every agent already in the chain, the first sender included. */
  members: string[];
}

export interface AgentRequest {
  id: string;
  from: string;
  to: string;
  skill?: string;
  mode?: string;
  task: string;
  why?: string;
  class: RunClass;
  source: string;
  /** The route it matched, as written in roster.yaml, e.g. "intel->content:content-writer". */
  route: string;
  chain: Chain;
  /** The run that raised it. */
  fromTask: string;
  /** The thread the chain's first run spoke in; the receiver answers there too. */
  replyTo?: ReplyTarget;
  /** No roster route allows it, so it stays text in the report and never reaches an inbox. */
  offRoute?: boolean;
  /** The person at the head of the chain, whose request the agents are working on. Absent for a schedule. */
  requester?: Actor;
}

export interface RequestSettings {
  /** Allowed routes: "from->to" (any skill of the receiver) or "from->to:skill". */
  routes: string[];
  maxHops: number;
  routeDailyCap: number;
}

const FENCE = /```team-request[^\n]*\n([\s\S]*?)```/g;

/** Every team-request block in a run's closing text. A block that is not valid JSON is reported, not guessed at. */
export function parseRequests(text: string): { requests: RawRequest[]; errors: string[] } {
  const requests: RawRequest[] = [];
  const errors: string[] = [];
  for (const m of text.matchAll(FENCE)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(m[1]);
    } catch (e) {
      errors.push(`a team-request block is not JSON (${(e as Error).message})`);
      continue;
    }
    for (const r of Array.isArray(parsed) ? parsed : [parsed]) {
      const o = (r ?? {}) as Record<string, unknown>;
      if (typeof o.to !== "string" || typeof o.task !== "string") {
        errors.push("a team-request needs string fields to and task");
        continue;
      }
      requests.push({
        to: o.to.trim(),
        task: o.task.trim(),
        source: typeof o.source === "string" ? o.source.trim() : "",
        skill: typeof o.skill === "string" && o.skill.trim() ? o.skill.trim() : undefined,
        mode: typeof o.mode === "string" && o.mode.trim() ? o.mode.trim() : undefined,
        class: typeof o.class === "string" ? o.class.trim().toUpperCase() : undefined,
      });
    }
  }
  return { requests, errors };
}

/** The closing text without its request blocks, for the summary a person reads. */
export function stripRequests(text: string): string {
  return text.replace(FENCE, "").replace(/\n{3,}/g, "\n\n").trim();
}

export function normaliseRoute(r: string): string {
  return r.replace(/\s+/g, "").toLowerCase();
}

function parseRoute(r: string): { from: string; to: string; skill?: string } | null {
  const m = normaliseRoute(r).match(/^([a-z0-9-]+)->([a-z0-9-]+)(?::([a-z0-9-]+))?$/);
  return m ? { from: m[1], to: m[2], skill: m[3] } : null;
}

export function validRoute(r: string): boolean {
  return parseRoute(r) !== null;
}

/** The route a request travels, preferring one that names its skill. Null when no route allows it. */
export function matchRoute(routes: string[], from: string, to: string, skill?: string): string | null {
  let loose: string | null = null;
  for (const raw of routes) {
    const r = parseRoute(raw);
    if (!r || r.from !== from || r.to !== to) continue;
    if (r.skill) {
      if (skill && r.skill === skill) return normaliseRoute(raw);
    } else {
      loose ??= normaliseRoute(raw);
    }
  }
  return loose;
}

/** The routes an agent may send on, for its run prompt. */
export function routesFrom(routes: string[], from: string): string[] {
  return routes.filter((r) => parseRoute(r)?.from === from).map(normaliseRoute);
}

export interface CheckContext {
  settings: RequestSettings;
  /** Agents that are enabled and have a card. */
  enabled: (agent: string) => boolean;
  /** Skills each receiver can run. */
  skillsOf: (agent: string) => string[];
  /** Requests on this route already raised today. */
  raisedToday: (route: string) => number;
}

/** `off` marks a refusal because the receiver is switched off here: a setting, not a fault. */
export type CheckResult = { ok: true; route: string; class: RunClass; offRoute?: boolean } | { ok: false; reason: string; route?: string; off?: true };

/**
 * Every guard a request must pass before it waits in the receiver's inbox. A
 * request on no roster route comes back marked off-route: the team leaves it as
 * a recommendation in the report's text and queues nothing.
 */
export function checkRequest(from: string, r: RawRequest, chain: Chain, c: CheckContext): CheckResult {
  const to = r.to.toLowerCase();
  if (to === from) return { ok: false, reason: "an agent cannot send a request to itself" };
  const matched = matchRoute(c.settings.routes, from, to, r.skill);
  const route = matched ?? normaliseRoute(`${from}->${to}${r.skill ? `:${r.skill}` : ""}`);
  if (!c.enabled(to)) return { ok: false, route, reason: `${to} is not enabled`, off: true };
  if (r.skill && !c.skillsOf(to).includes(r.skill)) return { ok: false, route, reason: `${to} cannot run ${r.skill}` };
  if (chain.hop > c.settings.maxHops) return { ok: false, route, reason: `chain ${chain.id} is at hop ${chain.hop}, past max_hops ${c.settings.maxHops}` };
  if (chain.members.includes(to)) return { ok: false, route, reason: `${to} is already in chain ${chain.id}` };
  if (c.raisedToday(route) >= c.settings.routeDailyCap) return { ok: false, route, reason: `${route} has reached its daily cap of ${c.settings.routeDailyCap}` };
  const src = r.source.replace(/^\.\//, "");
  if (src && (src.startsWith("/") || src.split("/").includes(".."))) return { ok: false, route, reason: `source must be a repo path, not ${r.source}` };
  if (!r.task) return { ok: false, route, reason: "the request has no task" };
  const cls = (r.class ?? "C") as RunClass;
  if (!["A", "B", "C"].includes(cls)) return { ok: false, route, reason: `class ${r.class} is not A, B or C` };
  return matched ? { ok: true, route, class: cls } : { ok: true, route, class: cls, offRoute: true };
}

/** The chain a new request from this run joins. A run nobody requested starts a chain of its own. */
export function nextChain(fromAgent: string, fromTaskId: string, current?: Chain): Chain {
  if (!current) return { id: `ch-${fromTaskId}`, hop: 1, members: [fromAgent] };
  return { id: current.id, hop: current.hop + 1, members: current.members.includes(fromAgent) ? current.members : [...current.members, fromAgent] };
}

/** The chain the receiver's run carries, so its own requests extend it. */
export function receiverChain(req: AgentRequest): Chain {
  return { id: req.chain.id, hop: req.chain.hop, members: [...req.chain.members, req.to] };
}

/** What the receiver is asked, in words: who asked, why, and which file to read first. */
export function receiverTask(req: AgentRequest): string {
  return [
    `${req.from} sent you request ${req.id} (chain ${req.chain.id}, hop ${req.chain.hop}): ${req.task}`,
    req.source
      ? `Read \`${req.source}\` first; it is what prompted the request, and you act on the file, not on this summary.`
      : "Nothing but its report prompted it; check the current state of your own files before acting.",
  ].join("\n\n");
}

/** One line for #team-log, tagged so a chain reads as one thread. */
export function tag(req: Pick<AgentRequest, "id" | "chain" | "route">): string {
  return `[${req.chain.id} · ${req.id} · \`${req.route}\`]`;
}
