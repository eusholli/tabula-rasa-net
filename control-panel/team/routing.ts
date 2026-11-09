import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { query, type EffortLevel, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { runEnv, runModel, type Credential } from "./auth.ts";
import { REPO_ROOT } from "./config.ts";
import { sandboxEnv } from "./sandbox.ts";
import { modelFor } from "./tiers.ts";
import { MODES, type Mode } from "./thread-session.ts";

/**
 * #hq is the one place the user needs to write. A message there goes to the
 * agent whose card fits it: named outright ("intel: ..."), or picked by a
 * small model from the enabled agents' card descriptions. Anything unclear,
 * and any goal or plan, goes to head-of-marketing, which was #hq's only
 * reader before. The agent channels still work for anyone who wants them.
 *
 * The router answers who should do this, with which skill, and how: answer a
 * question, run a task, or work on a document with the user (thread-session.ts).
 * The agent it picks does the work: the user's message is the approval. Team-requests
 * (requests.ts) are a different thing, work an agent proposes from its own
 * findings that nobody asked for, so the router knows nothing about routes.
 */

export const DEFAULT_AGENT = "head-of-marketing";

export interface Candidate {
  name: string;
  description: string;
  /** The name the user sees, e.g. "Market Intel", which they may start a message with. */
  display?: string;
  /** The agent's skills, each with its SKILL.md description, so the router can load the right one. */
  skills?: { name: string; description: string }[];
  /** What the agent's card owns (its `owns:` list), so a message about a document goes to its owner. */
  owns?: string[];
}

/** The mode when the router cannot say: a conversation, which saves nothing until the user agrees. */
export const DEFAULT_MODE: Mode = "co-create";

export interface Route {
  agent: string;
  /** One line for the reply in #hq, so a wrong pick is visible at once. */
  why: string;
  /** "named" when the user wrote the agent's name, "model" when the router chose, "default" when it could not. */
  how: "named" | "model" | "default";
  /** The message with any "agent:" prefix removed. */
  body: string;
  /** The skill to load first, when one fits. */
  skill?: string;
  mode: Mode;
}

const described = new Map<string, string>();

/** A skill's frontmatter description, cut to what the router needs. */
export function skillDescription(name: string, root = REPO_ROOT, branch?: string): string {
  const k = `${root}:${branch ?? ""}:${name}`;
  if (!described.has(k)) {
    let d = "";
    try {
      // Read where runs read: the approved branch when given, so the router describes what a run will load.
      const file = `.cline/skills/${name}/SKILL.md`;
      const text = branch
        ? execFileSync("git", ["show", `${branch}:${file}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
        : fs.readFileSync(path.join(root, file), "utf8");
      const head = text.slice(0, 4000);
      const m = head.match(/^description:\s*"?([\s\S]*?)"?\s*$/m);
      d = (m?.[1] ?? "").split(/\s+DO NOT USE FOR:/)[0].trim();
    } catch {
      /* a skill without a SKILL.md is not offered */
    }
    described.set(k, d.length > 400 ? `${d.slice(0, 400)}…` : d);
  }
  return described.get(k)!;
}

/**
 * "intel: ...", "@intel ...", "to intel: ...". Short names for head-of-marketing too.
 * The user sees display names ("Market Intel", "Strategy"), so "Market Intel: ..." and
 * "@Strategy ..." route the same way, longest name first.
 */
export function namedAgent(text: string, agents: string[], display: Record<string, string> = {}): { agent: string; body: string } | null {
  const shown = Object.entries(display)
    .filter(([id, name]) => agents.includes(id) && name.trim())
    .sort((a, b) => b[1].length - a[1].length);
  for (const [id, name] of shown) {
    const esc = name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const d = text.match(new RegExp(`^\\s*(?:to\\s+)?@?${esc}\\s*[:,]\\s*([\\s\\S]+)$`, "i")) ?? text.match(new RegExp(`^\\s*@${esc}\\s+([\\s\\S]+)$`, "i"));
    if (d) return { agent: id, body: d[1].trim() };
  }
  const m = text.match(/^\s*(?:to\s+)?@?([a-z][a-z-]*)\s*[:,]\s*([\s\S]+)$/i) ?? text.match(/^\s*@([a-z][a-z-]*)\s+([\s\S]+)$/i);
  if (!m) return null;
  const said = m[1].toLowerCase();
  const alias: Record<string, string> = { hom: DEFAULT_AGENT, head: DEFAULT_AGENT, cmo: DEFAULT_AGENT };
  const agent = agents.includes(said) ? said : alias[said] && agents.includes(alias[said]) ? alias[said] : null;
  return agent ? { agent, body: m[2].trim() } : null;
}

export function routerPrompt(text: string, candidates: Candidate[]): string {
  const one = candidates.length === 1;
  return [
    one
      ? `One message from the CEO of a company goes to the ${candidates[0].name} agent. Say which of its skills fits and how to handle it.`
      : "You route one message from the CEO of a company to the marketing agent best placed to act on it.",
    one ? "The agent:" : "The agents:",
    ...candidates.flatMap((c) => [
      `- ${c.name}${c.display && c.display.toLowerCase() !== c.name ? ` (the user calls it "${c.display}")` : ""}: ${c.description}`,
      ...(c.owns?.length ? [`    owns: ${c.owns.join(", ")}`] : []),
      ...(c.skills ?? []).map((k) => `    skill ${k.name}: ${k.description}`),
    ]),
    "",
    ...(one
      ? []
      : [
          "Pick the one agent that owns the work or the decision, even when it would use another agent's findings to do it.",
          "A message about a document, or a part of one, goes to the agent that owns it (its owns line, or the skill that keeps it), however the message is phrased: a goal, a plan or a request to work on it together.",
          `Pick ${DEFAULT_AGENT} for a goal or priority no single agent owns, the operating plan, a question about the team, work that needs several agents to each do a part, or anything you are unsure of.`,
        ]),
    "Pick the skill that fits, or none when no skill does. Then the mode:",
    "- answer: a question to answer from what the company already has, changing no document.",
    "- co-create: work on a document with the user, deciding with them as it goes: the company specification, the strategy, the brand, the plan, a draft they want to shape, or a request to change one of those.",
    "- task: a self-contained job to do and report back on: a report, a check, a sweep, research, a draft from a brief.",
    `When unsure of the mode, pick ${DEFAULT_MODE}.`,
    `Answer with one line of JSON and nothing else: {"agent": "<name>", "skill": "<skill or empty>", "mode": "answer|co-create|task", "why": "<under 15 words, in plain English>"}`,
    "",
    "The message:",
    text.slice(0, 4000),
  ].join("\n");
}

/**
 * The router's answer, held to the enabled agents. Anything else is the default.
 * A skill the agent does not have is dropped; an unknown mode is the default mode.
 */
export function parseRoute(answer: string, agents: string[], skillsOf: (agent: string) => string[] = () => []): { agent: string; why: string; skill?: string; mode: Mode } | null {
  const m = answer.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const v = JSON.parse(m[0]) as { agent?: unknown; why?: unknown; skill?: unknown; mode?: unknown };
    const agent = String(v.agent ?? "").toLowerCase().trim();
    if (!agents.includes(agent)) return null;
    const skill = String(v.skill ?? "").toLowerCase().trim();
    const mode = String(v.mode ?? "").toLowerCase().trim() as Mode;
    return {
      agent,
      why: String(v.why ?? "").replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "").slice(0, 160),
      skill: skill && skillsOf(agent).includes(skill) ? skill : undefined,
      mode: MODES.includes(mode) ? mode : DEFAULT_MODE,
    };
  } catch {
    return null;
  }
}

export type Classify = (prompt: string) => Promise<string>;

export async function routeHq(text: string, candidates: Candidate[], classify: Classify): Promise<Route> {
  const names = candidates.map((c) => c.name);
  const display = Object.fromEntries(candidates.filter((c) => c.display).map((c) => [c.name, c.display!]));
  const skillsOf = (a: string) => (candidates.find((c) => c.name === a)?.skills ?? []).map((k) => k.name);
  const named = namedAgent(text, names, display);
  if (named) {
    // The user chose the agent; the model only picks its skill and mode.
    const only = candidates.filter((c) => c.name === named.agent);
    const how = await pick(named.body, only, [named.agent], skillsOf, classify);
    return { ...named, why: "you named it", how: "named", skill: how?.skill, mode: how?.mode ?? DEFAULT_MODE };
  }
  return routeTo(text, candidates, classify);
}

/** Skill and mode for a message to one agent (its own channel), or the full pick among several. */
export async function routeTo(text: string, candidates: Candidate[], classify: Classify): Promise<Route> {
  const names = candidates.map((c) => c.name);
  const skillsOf = (a: string) => (candidates.find((c) => c.name === a)?.skills ?? []).map((k) => k.name);
  const fallback: Route = { agent: DEFAULT_AGENT, why: "it plans and hands work to the right agent", how: "default", body: text, mode: DEFAULT_MODE };
  if (!names.includes(DEFAULT_AGENT)) fallback.agent = names[0] ?? DEFAULT_AGENT;
  const picked = await pick(text, candidates, names, skillsOf, classify);
  return picked ? { ...picked, how: "model", body: text } : fallback;
}

async function pick(text: string, candidates: Candidate[], names: string[], skillsOf: (a: string) => string[], classify: Classify) {
  try {
    return parseRoute(await classify(routerPrompt(text, candidates)), names, skillsOf);
  } catch {
    return null;
  }
}

/**
 * The model call: the mechanical tier (tiers.ts), one turn, no tools, no project settings. It reads only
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
        model: runModel(modelFor("mechanical").model, credential),
        effort: modelFor("mechanical").effort as EffortLevel,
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
