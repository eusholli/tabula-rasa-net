import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// The team's status as the runtime wrote it (control-panel/team/status.ts). Read-only:
// the runtime gated every sentence before writing it, and the panel never rewrites one.
// Shapes are copied, not imported, because the panel does not build the runtime.

export interface StatusReport {
  at: string;
  what: string;
  headline: string;
  summary: string;
  decisions: string[];
  next: { to: string; agent?: string; action: string; why: string }[];
  documents: { id: string; title: string }[];
}

export interface AgentStatus {
  agent: string;
  name: string;
  updatedAt: string;
  running?: { since: string; what: string };
  lastRun?: {
    at: string;
    what: string;
    outcome: "finished" | "stopped" | "paused";
  };
  report?: StatusReport;
  history: StatusReport[];
}

export interface WaitingItem {
  id: string;
  kind: "approval" | "question" | "unsaved";
  who?: string;
  what: string;
  since: string;
  link?: string;
  /** For a question: the conversation it was asked in. */
  thread?: string;
  /** Where to answer it: in Slack through `link`, or on the Team page in `thread`. */
  where?: "slack" | "panel";
}

export interface Area {
  agent: string;
  name: string;
  slug: string;
  about: string;
  jobs: { title: string; next: string }[];
  status?: AgentStatus;
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** The areas the user works with, in roster order, each with its status when it has one. */
export function areas(): Area[] {
  const board = readJson<{ areas?: Omit<Area, "status">[] }>(
    path.join(/*turbopackIgnore: true*/ paths.teamStatus, "team.json"),
  );
  return (board?.areas ?? []).map((a) => ({
    ...a,
    status:
      readJson<AgentStatus>(
        path.join(/*turbopackIgnore: true*/ 
          paths.teamStatus,
          `${a.agent.replace(/[^a-z0-9-]/gi, "")}.json`,
        ),
      ) ?? undefined,
  }));
}

/** Agents switched off on this machine (team.json `off`), by id and display name. */
export function offAgents(): { agent: string; name: string }[] {
  return (
    readJson<{ off?: { agent: string; name: string }[] }>(
      path.join(/*turbopackIgnore: true*/ paths.teamStatus, "team.json"),
    )?.off ?? []
  );
}

/** The skill to run on the Mac for an agent that is off here. */
const MAC_SKILL: Record<string, string> = {
  web: "website-builder",
  search: "site-audit",
  social: "social-ops",
  demand: "outbound",
  enablement: "enablement",
  comms: "comms",
};

/**
 * The note under a recommendation whose agent is off here, or undefined when it is on.
 * Matches on the agent id, or on the display name for a report written before ids were kept.
 */
export function offNote(
  n: { to: string; agent?: string },
  off: { agent: string; name: string }[],
): string | undefined {
  const hit = off.find((o) => (n.agent ? o.agent === n.agent : o.name === n.to));
  if (!hit) return undefined;
  const skill = MAC_SKILL[hit.agent];
  return `${hit.name} is off on this server, so nothing was queued. Run it on your Mac${skill ? ` with \`/${skill}\`` : ""}.`;
}

export function areaBySlug(slug: string): Area | undefined {
  return areas().find((a) => a.slug === slug);
}

/** A suggestion waiting in an agent's inbox (team/status.ts writes suggestions.json). */
export interface Suggestion {
  id: string;
  from: string;
  fromName: string;
  task: string;
  why?: string;
  source?: string;
  at: string;
  last: string;
  count: number;
}

/** Every agent's inbox, newest first, keyed by agent id. */
export function suggestions(): Record<string, Suggestion[]> {
  return (
    readJson<{ agents?: Record<string, Suggestion[]> }>(
      path.join(/*turbopackIgnore: true*/ paths.teamStatus, "suggestions.json"),
    )?.agents ?? {}
  );
}

/** One suggestion by id, from any inbox, with the agent it waits for. */
export function suggestionById(id: string): (Suggestion & { to: string }) | undefined {
  for (const [to, items] of Object.entries(suggestions())) {
    const s = items.find((i) => i.id === id);
    if (s) return { ...s, to };
  }
  return undefined;
}

/** What waits on the user, oldest first. */
export function waiting(): WaitingItem[] {
  const items =
    readJson<{ items?: WaitingItem[] }>(
      path.join(/*turbopackIgnore: true*/ paths.teamStatus, "waiting.json"),
    )?.items ?? [];
  return [...items].sort((a, b) => a.since.localeCompare(b.since));
}

/** Slack's mrkdwn as the panel's inline markdown: links become [words](url), emphasis marks go. */
export function plain(mrkdwn: string): string {
  return mrkdwn
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "[$2]($1)")
    .replace(/<([^|>]+)\|([^>]+)>/g, "$2")
    .replace(/<(https?:[^>]+)>/g, "$1")
    .replace(
      /(^|[\s(])[*_~]+(\S[^*_~\n]*?\S|\S)[*_~]+(?=[\s.,;:!?)]|$)/g,
      "$1$2",
    )
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Plain text with source links reduced to their names, for a line that is itself a link. */
export function words(text: string): string {
  return plain(text).replace(/\[([^\]]+)\]\((?:https?:[^)\s]+)\)/g, "$1");
}
