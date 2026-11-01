import { query, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { runEnv, type Credential } from "./auth.ts";
import { REPO_ROOT } from "./config.ts";
import { sandboxEnv } from "./sandbox.ts";

/**
 * #hq is the one place the user needs to write. A message there goes to the
 * agent whose card fits it: named outright ("intel: ..."), or picked by a
 * small model from the enabled agents' card descriptions. Anything unclear,
 * and any goal or plan, goes to head-of-marketing, which was #hq's only
 * reader before. The agent channels still work for anyone who wants them.
 */

export const DEFAULT_AGENT = "head-of-marketing";

export interface Candidate {
  name: string;
  description: string;
  /** The agents this one may send a team-request to (roster requests.routes). */
  asks?: string[];
}

export interface Route {
  agent: string;
  /** One line for the reply in #hq, so a wrong pick is visible at once. */
  why: string;
  /** "named" when the user wrote the agent's name, "model" when the router chose, "default" when it could not. */
  how: "named" | "model" | "default";
  /** The message with any "agent:" prefix removed. */
  body: string;
}

/** "intel: ...", "@intel ...", "to intel: ...". Short names for head-of-marketing too. */
export function namedAgent(text: string, agents: string[]): { agent: string; body: string } | null {
  const m = text.match(/^\s*(?:to\s+)?@?([a-z][a-z-]*)\s*[:,]\s*([\s\S]+)$/i) ?? text.match(/^\s*@([a-z][a-z-]*)\s+([\s\S]+)$/i);
  if (!m) return null;
  const said = m[1].toLowerCase();
  const alias: Record<string, string> = { hom: DEFAULT_AGENT, head: DEFAULT_AGENT, cmo: DEFAULT_AGENT };
  const agent = agents.includes(said) ? said : alias[said] && agents.includes(alias[said]) ? alias[said] : null;
  return agent ? { agent, body: m[2].trim() } : null;
}

export function routerPrompt(text: string, candidates: Candidate[]): string {
  return [
    "You route one message from the CEO of a company to the marketing agent best placed to act on it.",
    "The agents:",
    ...candidates.map((c) => `- ${c.name}: ${c.description}${c.asks?.length ? ` It can ask ${c.asks.join(" and ")} to do work.` : ""}`),
    "",
    "A message telling an agent to ask, hand off to, or raise a team-request to another agent goes to the agent that would send it, not to the one named as receiving it.",
    "Pick the one agent that owns the work or the decision, even when it would use another agent's findings to do it.",
    `Pick ${DEFAULT_AGENT} for a goal, a plan, a priority, a question about the team, work that needs several agents to each do a part, or anything you are unsure of.`,
    "Answer with one line of JSON and nothing else: {\"agent\": \"<name>\", \"why\": \"<under 15 words, in plain English>\"}",
    "",
    "The message:",
    text.slice(0, 4000),
  ].join("\n");
}

/** The router's answer, held to the enabled agents. Anything else is the default. */
export function parseRoute(answer: string, agents: string[]): { agent: string; why: string } | null {
  const m = answer.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const v = JSON.parse(m[0]) as { agent?: unknown; why?: unknown };
    const agent = String(v.agent ?? "").toLowerCase().trim();
    if (!agents.includes(agent)) return null;
    return { agent, why: String(v.why ?? "").replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "").slice(0, 160) };
  } catch {
    return null;
  }
}

export type Classify = (prompt: string) => Promise<string>;

export async function routeHq(text: string, candidates: Candidate[], classify: Classify): Promise<Route> {
  const names = candidates.map((c) => c.name);
  const named = namedAgent(text, names);
  if (named) return { ...named, why: "you named it", how: "named" };
  const fallback: Route = { agent: DEFAULT_AGENT, why: "it plans and hands work to the right agent", how: "default", body: text };
  if (!names.includes(DEFAULT_AGENT)) fallback.agent = names[0] ?? DEFAULT_AGENT;
  try {
    const picked = parseRoute(await classify(routerPrompt(text, candidates)), names);
    return picked ? { ...picked, how: "model", body: text } : fallback;
  } catch {
    return fallback;
  }
}

/**
 * The model call: Haiku, one turn, no tools, no project settings. It reads only
 * the prompt, so it needs no worktree and no sandbox, and costs a fraction of a cent.
 */
export function modelClassifier(credential: Credential): Classify {
  return async (prompt) => {
    const q = query({
      prompt,
      options: {
        cwd: REPO_ROOT,
        settingSources: [],
        tools: [],
        model: "haiku",
        maxTurns: 1,
        persistSession: false,
        permissionMode: "default",
        canUseTool: async () => ({ behavior: "deny", message: "The router has no tools." }),
        env: sandboxEnv(runEnv(credential)),
      },
    });
    let text = "";
    for await (const msg of q as AsyncIterable<SDKMessage>) {
      if (msg.type === "result" && msg.subtype === "success") text = msg.result;
    }
    return text;
  };
}
