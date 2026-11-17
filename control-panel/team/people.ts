import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.ts";

/**
 * Slack member id -> email, so a request from Slack is recorded by the same identity as one from
 * the panel (identity.ts). Slack answers through users.info, which needs the users:read and
 * users:read.email scopes. Answers are cached in data/team/people.json; an id Slack would not
 * resolve is asked again after a day, so adding the scopes later fixes the record on its own.
 */

interface Entry {
  email?: string;
  at: string;
}

const RETRY_MS = 24 * 3_600_000;
let cache: Record<string, Entry> | undefined;

function file(): string {
  return path.join(DATA_DIR, "people.json");
}

function load(): Record<string, Entry> {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(file(), "utf8")) as Record<string, Entry>;
  } catch {
    cache = {};
  }
  return cache;
}

function save(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(cache ?? {}, null, 1));
  } catch (e) {
    console.error(`[team] could not save people: ${(e as Error).message}`);
  }
}

/** The email on record for a Slack member, without asking Slack. */
export function emailOf(slackId: string): string | undefined {
  return load()[slackId]?.email;
}

/** The Slack member on record for an email, without asking Slack: the reverse of emailOf. */
export function idOf(email: string): string | undefined {
  const want = email.trim().toLowerCase();
  if (!want) return undefined;
  for (const [id, e] of Object.entries(load())) if (e.email === want) return id;
  return undefined;
}

/** Records an answer; used by resolve and by the tests. */
export function remember(slackId: string, email: string | undefined): void {
  load()[slackId] = { email: email?.toLowerCase(), at: new Date().toISOString() };
  save();
}

/** What a lookup is told to do: users.info, answering the profile email or throwing Slack's error. */
export type Lookup = (slackId: string) => Promise<string | undefined>;

/**
 * The member's email, from the cache or from Slack. A failure is not fatal: the request goes
 * through attributed to the member id, and `onScope` hears once that the app lacks the scope.
 */
export async function resolve(slackId: string, lookup: Lookup, onScope?: (why: string) => void): Promise<string | undefined> {
  const hit = load()[slackId];
  if (hit?.email) return hit.email;
  if (hit && Date.now() - Date.parse(hit.at) < RETRY_MS) return undefined;
  try {
    const email = await lookup(slackId);
    remember(slackId, email);
    return email?.toLowerCase();
  } catch (e) {
    const why = (e as { data?: { error?: string } }).data?.error ?? (e as Error).message;
    remember(slackId, undefined);
    if (/missing_scope|not_allowed|no_permission/.test(why)) onScope?.(why);
    return undefined;
  }
}

/** For the tests: forget the in-memory cache, so the next read is from disk. */
export function resetPeople(): void {
  cache = undefined;
}
