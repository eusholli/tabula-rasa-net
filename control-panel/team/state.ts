import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.ts";

/**
 * Runtime state that is not company data and never enters git: artifact locks,
 * the run log, task status, and the day's API spend. All of it lives under
 * control-panel/data/team/, which the control panel's .gitignore already covers.
 */

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---- locks -----------------------------------------------------------------

const LOCK_DIR = path.join(DATA_DIR, "locks");
fs.mkdirSync(LOCK_DIR, { recursive: true });

function lockFile(owned: string): string {
  return path.join(LOCK_DIR, `${owned.replace(/[^A-Za-z0-9._-]+/g, "_")}.lock`);
}

/**
 * Take a lock on every owned path, or none. `wx` makes each create atomic, so
 * two runs cannot both believe they hold a path. A lock held by a process that
 * is gone (crash, reboot) is reclaimed.
 */
export function acquireLocks(owns: string[], runId: string): boolean {
  const taken: string[] = [];
  for (const o of owns) {
    const f = lockFile(o);
    try {
      fs.writeFileSync(f, JSON.stringify({ runId, pid: process.pid, at: new Date().toISOString() }), { flag: "wx" });
      taken.push(f);
    } catch {
      if (staleLock(f)) {
        fs.rmSync(f, { force: true });
        try {
          fs.writeFileSync(f, JSON.stringify({ runId, pid: process.pid, at: new Date().toISOString() }), { flag: "wx" });
          taken.push(f);
          continue;
        } catch {
          /* fall through */
        }
      }
      for (const t of taken) fs.rmSync(t, { force: true });
      return false;
    }
  }
  return true;
}

function staleLock(f: string): boolean {
  try {
    const { pid } = JSON.parse(fs.readFileSync(f, "utf8")) as { pid: number };
    if (pid === process.pid) return false;
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
}

export function releaseLocks(owns: string[], runId: string): void {
  for (const o of owns) {
    const f = lockFile(o);
    try {
      if ((JSON.parse(fs.readFileSync(f, "utf8")) as { runId: string }).runId === runId) fs.rmSync(f, { force: true });
    } catch {
      /* already gone */
    }
  }
}

/** On start, nothing from a previous process can still be running. */
export function clearOwnLocks(): void {
  for (const f of fs.readdirSync(LOCK_DIR)) if (staleLock(path.join(LOCK_DIR, f))) fs.rmSync(path.join(LOCK_DIR, f), { force: true });
}

// ---- live runs -------------------------------------------------------------

const LIVE_DIR = path.join(DATA_DIR, "live");
fs.mkdirSync(LIVE_DIR, { recursive: true });

/** Mark a run live for as long as this process is, so a second process's reconcile leaves its worktree alone. */
export function markLive(runId: string): void {
  fs.writeFileSync(path.join(LIVE_DIR, runId), String(process.pid));
}

export function clearLive(runId: string): void {
  fs.rmSync(path.join(LIVE_DIR, runId), { force: true });
}

/** Runs whose process is still alive. A marker left by a dead process is removed. */
export function liveRunIds(): Set<string> {
  const live = new Set<string>();
  for (const id of fs.readdirSync(LIVE_DIR)) {
    const f = path.join(LIVE_DIR, id);
    try {
      process.kill(Number(fs.readFileSync(f, "utf8")), 0);
      live.add(id);
    } catch {
      fs.rmSync(f, { force: true });
    }
  }
  return live;
}

// ---- run log ---------------------------------------------------------------

export const RUN_LOG = path.join(DATA_DIR, "team-runs.jsonl");

export interface RunRecord {
  runId: string;
  agent: string;
  class: string;
  task: string;
  credential: "subscription" | "api";
  /** Who billed a paid run, and whether it was the backup (credit.ts). */
  provider?: "openrouter" | "anthropic";
  backup?: boolean;
  status: "started" | "finished" | "landed" | "rejected" | "stopped" | "usage-limit" | "error" | "conflict";
  costUsd?: number;
  turns?: number;
  tokens?: { input: number; output: number; cacheRead: number; cacheWrite: number };
  durationMs?: number;
  detail?: string;
  card?: { type: string; decision?: string; openedDiff?: boolean };
  at: string;
}

export function logRun(rec: Omit<RunRecord, "at">): void {
  fs.appendFileSync(RUN_LOG, `${JSON.stringify({ ...rec, at: new Date().toISOString() })}\n`);
}

export function readRuns(sinceMs: number): RunRecord[] {
  if (!fs.existsSync(RUN_LOG)) return [];
  return fs
    .readFileSync(RUN_LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as RunRecord)
    .filter((r) => Date.parse(r.at) >= sinceMs);
}

/** API spend today (local day), from the run log. Subscription runs cost the user nothing extra. */
export function apiSpendToday(): number {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return readRuns(start.getTime())
    .filter((r) => r.credential === "api" && typeof r.costUsd === "number" && r.status !== "started")
    .reduce((s, r) => s + (r.costUsd ?? 0), 0);
}

// ---- agent requests ------------------------------------------------------------

export const REQUEST_LOG = path.join(DATA_DIR, "requests.jsonl");

export type RequestEvent =
  /** Passed every guard; waits on a card or goes straight to a trusted route. */
  | "raised"
  | "refused"
  | "approved"
  | "approved-and-trusted"
  | "auto-approved"
  | "rejected"
  /** The user pressed Not now: kept, and offered again in the Monday plan. */
  | "deferred"
  | "finished";

export interface RequestRecord {
  event: RequestEvent;
  id: string;
  chain: string;
  hop: number;
  from: string;
  to: string;
  route?: string;
  skill?: string;
  class?: string;
  task?: string;
  source?: string;
  /** Who decided (a Slack user id), "trust" for an auto-approval, or "expiry". */
  by?: string;
  detail?: string;
  /** The person at the head of the chain, as identity.ts labels them: an email, a Slack member, or schedule. */
  requester?: string;
  at: string;
}

/** The ordered, durable record of every request and what became of it. Slack's #team-log mirrors it. */
export function logRequest(rec: Omit<RequestRecord, "at">): void {
  fs.appendFileSync(REQUEST_LOG, `${JSON.stringify({ ...rec, at: new Date().toISOString() })}\n`);
}

/**
 * Recommendations the user put off with Not now, not since taken up, newest first.
 * The Monday plan reads them, so a step put off comes back once a week rather than vanishing.
 */
export function deferredRequests(sinceMs: number, records = readRequests(sinceMs)): RequestRecord[] {
  const last = new Map<string, RequestRecord>();
  const raised = new Map<string, RequestRecord>();
  for (const r of records) {
    if (r.event === "raised") raised.set(r.id, r);
    last.set(r.id, r);
  }
  return [...last.values()]
    .filter((r) => r.event === "deferred")
    .map((r) => ({ ...raised.get(r.id), ...r, task: r.task ?? raised.get(r.id)?.task }))
    .reverse();
}

export function readRequests(sinceMs: number): RequestRecord[] {
  if (!fs.existsSync(REQUEST_LOG)) return [];
  return fs
    .readFileSync(REQUEST_LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as RequestRecord)
    .filter((r) => Date.parse(r.at) >= sinceMs);
}

/** Requests on a route that passed the guards today (local day), decided or not. */
export function routeRaisedToday(route: string): number {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return readRequests(start.getTime()).filter((r) => r.event === "raised" && r.route === route).length;
}

/**
 * Trusted routes: a request on one starts without a card. Runtime state, so it
 * lives here rather than in roster.yaml, which stays as the user wrote it. Read
 * on every request, so a card's trust button, an untrust command in #hq or a
 * hand edit of this file takes effect at once. Every change is a #team-log line.
 */
export const TRUST_FILE = path.join(DATA_DIR, "trusted-routes.json");

export function loadTrusted(): string[] {
  try {
    const v = JSON.parse(fs.readFileSync(TRUST_FILE, "utf8")) as unknown;
    return Array.isArray(v) ? v.map((r) => String(r).replace(/\s+/g, "").toLowerCase()) : [];
  } catch {
    return [];
  }
}

export function setTrusted(change: { add?: string; remove?: string; clear?: boolean }): string[] {
  let list = loadTrusted();
  if (change.clear) list = [];
  if (change.remove) list = list.filter((r) => r !== change.remove);
  if (change.add && !list.includes(change.add)) list.push(change.add);
  fs.writeFileSync(TRUST_FILE, `${JSON.stringify(list, null, 2)}\n`);
  return list;
}

// ---- task status -------------------------------------------------------------

const STATUS_FILE = path.join(DATA_DIR, "task-status.json");

/**
 * Status of queue.json rows, keyed by row id. queue.json itself is
 * head-of-marketing's file in git; the runtime never writes it, so status lives
 * here and the Friday review reads both.
 */
export function taskStatus(): Record<string, { status: string; runId?: string; at: string }> {
  try {
    return JSON.parse(fs.readFileSync(STATUS_FILE, "utf8"));
  } catch {
    return {};
  }
}

/**
 * On start, a task the previous process left running or paused died with it, and its
 * status would say otherwise forever. Each one becomes "interrupted"; tickQueue offers a
 * queue row in that state again, and the ids go into the start line for the rest.
 */
export function interruptStale(): string[] {
  const all = taskStatus();
  const ids = Object.keys(all).filter((id) => all[id].status === "running" || all[id].status === "paused");
  for (const id of ids) all[id] = { status: "interrupted", runId: all[id].runId, at: new Date().toISOString() };
  if (ids.length) fs.writeFileSync(STATUS_FILE, JSON.stringify(all, null, 2));
  return ids;
}

export function setTaskStatus(id: string, status: string, runId?: string): void {
  const all = taskStatus();
  all[id] = { status, runId, at: new Date().toISOString() };
  fs.writeFileSync(STATUS_FILE, JSON.stringify(all, null, 2));
}
