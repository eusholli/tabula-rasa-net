import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.ts";
import type { RunReport } from "./external.ts";
import type { Task } from "./runner.ts";
import { agentIdFor, displayName, forReader } from "./reader-context.ts";

/**
 * The status store: what the panel shows the user about each area, written by the
 * runtime and only read by the panel. Every sentence in it has been through the
 * reader gate already, because the panel makes no model calls and cannot gate text
 * itself. The gate here runs without its rewrite pass, so a status write costs
 * nothing; the same report goes to Slack through the full gate.
 *
 * data/team/status/
 *   team.json       the areas the user sees, their names, and each one's next scheduled job
 *   <agent>.json    the latest report, the last run, what is running now, earlier reports
 *   waiting.json    what is waiting on the user: cards, questions, unsaved conversations
 *   suggestions.json  each agent's inbox: work another agent suggested, for the user's Start or Delete
 *
 * Writes go through a temporary file and a rename, so the panel never reads half a file.
 */

export const STATUS_DIR = process.env.TEAM_STATUS_DIR ?? path.join(DATA_DIR, "status");

/** How many earlier reports an area keeps for its history. */
const HISTORY = 10;

/** What each area is for, in the user's words. Phase 5's cards can override it through the roster. */
export const DEFAULT_AREAS: Record<string, string> = {
  "head-of-marketing": "The marketing plan, the weekly plan and review, and the scorecard",
  strategist: "The company profile and the strategy",
  brand: "The brand: voice, colours and type",
  web: "The website",
  search: "How the site does in search and in AI answers",
  intel: "What the market, competitors and buyers are saying",
  content: "Articles and posts, drafted for you to approve",
  campaigns: "Campaigns, press and social posts: what goes out, when, and how it did",
  comms: "Media, analyst and influencer outreach",
  social: "Social posts",
  demand: "Demand generation",
  enablement: "Sales material",
};

/** Agents that are plumbing rather than an area the user works with. */
const HIDDEN = new Set(["ops"]);

export interface StatusReport {
  at: string;
  /** What the run was, in the user's words: the job's title or their ask. */
  what: string;
  headline: string;
  summary: string;
  decisions: string[];
  /** `agent` is the receiver's id, so the panel can tell when that agent is off. */
  next: { to: string; agent?: string; action: string; why: string }[];
  documents: { id: string; title: string }[];
}

export interface AgentStatus {
  agent: string;
  name: string;
  updatedAt: string;
  running?: { since: string; what: string };
  lastRun?: { at: string; what: string; outcome: "finished" | "stopped" | "paused" };
  report?: StatusReport;
  history: StatusReport[];
}

export interface WaitingItem {
  id: string;
  kind: "approval" | "question" | "unsaved";
  /** The agent's display name, when the item belongs to one. */
  who?: string;
  what: string;
  since: string;
  /** A link straight to it in Slack, when there is one. */
  link?: string;
  /** For a question: the thread it was asked in, so the user's reply clears it. */
  thread?: string;
  /** Where to answer it: in Slack (the default, through `link`), or on the panel's Team page, in that thread. */
  where?: "slack" | "panel";
}

export interface TeamBoard {
  updatedAt: string;
  areas: { agent: string; name: string; slug: string; about: string; jobs: { title: string; next: string }[] }[];
  /** Agents switched off on this machine, so a recommendation for one says to run it on the Mac. */
  off?: { agent: string; name: string }[];
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** A URL-safe name made from the display name, so the address bar shows the area, not an id. */
export function slugOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "area";
}

function agentFile(agent: string): string {
  return path.join(STATUS_DIR, `${agent.replace(/[^a-z0-9-]/gi, "")}.json`);
}

export function readAgentStatus(agent: string): AgentStatus {
  return readJson<AgentStatus>(agentFile(agent), { agent, name: displayName(agent), updatedAt: new Date(0).toISOString(), history: [] });
}

function update(agent: string, change: (s: AgentStatus) => void): void {
  const s = readAgentStatus(agent);
  s.name = displayName(agent);
  change(s);
  s.updatedAt = new Date().toISOString();
  writeJson(agentFile(agent), s);
}

/** The gate without the rewrite: mechanical fixes, then anything left is stripped. */
async function plain(text: string | undefined): Promise<string> {
  const t = (text ?? "").trim();
  return t ? (await forReader(t, { rewrite: false })).trim() : "";
}

/** What a task is about, in the user's words: a job's title, or the ask without the runtime's framing. */
export function taskWords(t: Pick<Task, "label" | "task">): string {
  if (t.label && t.label !== "from this week's plan") return t.label;
  const asked = t.task.match(/"([^"]{1,400})"/);
  const words = (asked ? asked[1] : t.task).replace(/\s+/g, " ").trim();
  return words.length > 100 ? `${words.slice(0, 97)}...` : words;
}

/** A run started: the area shows it is at work. */
export function recordStart(agent: string, what: string): void {
  if (HIDDEN.has(agent)) return;
  try {
    update(agent, (s) => {
      s.running = { since: new Date().toISOString(), what };
    });
  } catch (e) {
    console.error(`[status] ${agent}: ${(e as Error).message}`);
  }
}

/**
 * A run ended. Only a run that closed with the report changes what the area says;
 * a conversation turn or a run that closed without one updates the last run and
 * leaves the latest report alone, so a reply in a thread never replaces it.
 */
export async function recordEnd(
  agent: string,
  run: { what: string; outcome: "finished" | "stopped" | "paused"; report?: RunReport; documents?: { id: string; title: string }[] },
): Promise<void> {
  if (HIDDEN.has(agent)) return;
  try {
    const what = (await plain(run.what)) || "Work for you";
    let report: StatusReport | undefined;
    if (run.report) {
      const r = run.report;
      report = {
        at: new Date().toISOString(),
        what,
        headline: await plain(r.headline),
        summary: await plain(r.summary),
        decisions: (await Promise.all((r.decisions_needed ?? []).map(plain))).filter(Boolean),
        next: (
          await Promise.all(
            (r.next_steps ?? []).map(async (n) => {
              const to = n.to?.trim() ?? "";
              return { to: displayName(to), agent: to ? agentIdFor(to) : undefined, action: await plain(n.action), why: await plain(n.why) };
            }),
          )
        ).filter((n) => n.action),
        documents: run.documents ?? [],
      };
    }
    update(agent, (s) => {
      delete s.running;
      s.lastRun = { at: new Date().toISOString(), what, outcome: run.outcome };
      if (report) {
        if (s.report) s.history = [s.report, ...s.history].slice(0, HISTORY);
        s.report = report;
      }
    });
  } catch (e) {
    console.error(`[status] ${agent}: ${(e as Error).message}`);
  }
}

/** A restart ends every run in flight; none of them is still at work. */
export function clearRunning(): void {
  let names: string[];
  try {
    names = fs.readdirSync(STATUS_DIR).filter((n) => n.endsWith(".json") && !["team.json", "waiting.json", "suggestions.json"].includes(n));
  } catch {
    return;
  }
  for (const n of names) {
    const s = readJson<AgentStatus | null>(path.join(STATUS_DIR, n), null);
    if (s?.running) update(s.agent, (x) => void delete x.running);
  }
}

// ---- waiting on the user ----------------------------------------------------

const WAITING = () => path.join(STATUS_DIR, "waiting.json");

export function readWaiting(): WaitingItem[] {
  return readJson<{ items?: WaitingItem[] }>(WAITING(), {}).items ?? [];
}

function setWaiting(change: (items: WaitingItem[]) => WaitingItem[]): void {
  try {
    const before = readWaiting();
    const after = change(before);
    if (JSON.stringify(after) !== JSON.stringify(before)) writeJson(WAITING(), { updatedAt: new Date().toISOString(), items: after });
  } catch (e) {
    console.error(`[status] waiting: ${(e as Error).message}`);
  }
}

/** Adds or replaces one item. Its text must already be gated. */
export function addWaiting(item: Omit<WaitingItem, "since"> & { since?: string }): void {
  setWaiting((items) => [...items.filter((i) => i.id !== item.id), { ...item, since: item.since ?? new Date().toISOString() }]);
}

export function dropWaiting(id: string): void {
  setWaiting((items) => items.filter((i) => i.id !== id));
}

/** The user said something in a thread: a question asked there is answered. */
export function answeredIn(thread: string): void {
  setWaiting((items) => items.filter((i) => !(i.kind === "question" && i.thread === thread)));
}

/** A conversation holds unsaved changes, or no longer does. */
export async function recordUnsaved(agent: string, key: string, what: string, held: boolean): Promise<void> {
  const id = `unsaved:${key}`;
  if (!held) return dropWaiting(id);
  const name = displayName(agent);
  addWaiting({ id, kind: "unsaved", who: name, what: `Changes from your conversation with ${name} about "${(await plain(what)) || "your request"}" are held and not saved yet. Say save in that Slack thread to keep them, or drop to discard them.` });
}

/** A restart kills every open card and question: the runs they belonged to are gone. Unsaved work stays. */
export function clearLiveWaits(): void {
  setWaiting((items) => items.filter((i) => i.kind === "unsaved"));
}

// ---- suggested work ----------------------------------------------------------

/** One suggestion as the panel lists it. */
export interface SuggestionView {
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

export type SuggestionsFile = { updatedAt: string; agents: Record<string, SuggestionView[]> };

/**
 * Each agent's inbox, newest first, through the reader gate without its rewrite. Written only when
 * it changes, so the 30-second tick that ages items out costs a file read and nothing else.
 */
export async function writeSuggestions(byAgent: Record<string, { id: string; from: string; task?: string; why?: string; source?: string; at: string; last: string; count: number }[]>): Promise<void> {
  const agents: Record<string, SuggestionView[]> = {};
  for (const [agent, items] of Object.entries(byAgent)) {
    if (!items.length) continue;
    agents[agent] = [];
    for (const s of [...items].sort((a, b) => b.last.localeCompare(a.last))) {
      agents[agent].push({
        id: s.id,
        from: s.from,
        fromName: displayName(s.from),
        task: await plain(s.task),
        ...(s.why ? { why: await plain(s.why) } : {}),
        ...(s.source ? { source: s.source } : {}),
        at: s.at,
        last: s.last,
        count: s.count,
      });
    }
  }
  const file = path.join(STATUS_DIR, "suggestions.json");
  const prior = readJson<SuggestionsFile | null>(file, null);
  if (prior && JSON.stringify(prior.agents) === JSON.stringify(agents)) return;
  try {
    writeJson(file, { updatedAt: new Date().toISOString(), agents } satisfies SuggestionsFile);
  } catch (e) {
    console.error(`[status] suggestions: ${(e as Error).message}`);
  }
}

// ---- the areas and their schedule --------------------------------------------

/** The areas the user sees and the next run of each job. Written only when it changes. */
export function writeBoard(enabled: string[], jobs: { agent: string; title: string; next: Date | null }[], offAgents: string[] = []): void {
  const areas = enabled
    .filter((a) => !HIDDEN.has(a))
    .map((agent) => {
      const name = displayName(agent);
      return {
        agent,
        name,
        slug: slugOf(name),
        about: DEFAULT_AREAS[agent] ?? `${name}'s work`,
        jobs: jobs
          .filter((j) => j.agent === agent && j.next)
          .map((j) => ({ title: j.title, next: j.next!.toISOString() }))
          .sort((a, b) => a.next.localeCompare(b.next)),
      };
    });
  const off = offAgents.filter((a) => !HIDDEN.has(a)).map((agent) => ({ agent, name: displayName(agent) }));
  const file = path.join(STATUS_DIR, "team.json");
  const prior = readJson<TeamBoard | null>(file, null);
  if (prior && JSON.stringify(prior.areas) === JSON.stringify(areas) && JSON.stringify(prior.off ?? []) === JSON.stringify(off)) return;
  try {
    writeJson(file, { updatedAt: new Date().toISOString(), areas, off } satisfies TeamBoard);
  } catch (e) {
    console.error(`[status] board: ${(e as Error).message}`);
  }
}
