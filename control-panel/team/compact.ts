/**
 * Idle compaction: a thread's session is compacted while its prompt cache is still warm.
 *
 * A reply that comes after the provider's five-minute cache has expired makes the next call write
 * the whole history again, at 1.25x the input price; on the VPS that was 54K to 190K tokens a reply.
 * Compacting at the reply is too late, since the compaction call would send that same cold history.
 * So when a turn ends with a large context, a timer fires just inside the cache's lifetime and runs
 * `/compact` on the session. A reply before then cancels it, and resumes on the warm cache as before.
 *
 * Timers live in memory: a restart drops them, and the next large turn sets one again.
 *
 * Off unless TEAM_IDLE_COMPACT=1. Measured on 11 Nov 2026 (Agent SDK 0.3.316), the compaction call
 * read only the system prompt and tools from cache and sent the conversation as uncached input, so
 * it costs about the input price of the whole history. Replayed over the VPS's first three days it
 * lost about $1 to $3 net: a thread that ends without a reply pays for a compaction it never uses.
 * Turn it on, and judge it with spend-report.ts, if a later SDK reads the history from cache.
 */
import { settings } from "./config.ts";

/** Inside the provider's five-minute cache lifetime, with time left for the compaction call itself. */
export const IDLE_COMPACT_MS = 4 * 60_000;
/** Less time than this left before the cache expires, and the compaction would likely land on a cold cache. */
export const IDLE_COMPACT_MIN_MS = 30_000;
/** Below this the rewrite a late reply causes is small, and a summary would lose detail for little. */
export const IDLE_COMPACT_TOKENS = 100_000;

export interface IdleCompactConfig {
  enabled: boolean;
  minTokens: number;
  delayMs: number;
}

/**
 * TEAM_IDLE_COMPACT=1 turns it on; TEAM_IDLE_COMPACT_TOKENS moves the threshold. TEAM_IDLE_COMPACT_MS
 * shortens the wait, for a local test only: past five minutes the cache has expired and it saves nothing.
 */
export function idleCompactConfig(s: Record<string, string> = settings()): IdleCompactConfig {
  const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
  return { enabled: s.TEAM_IDLE_COMPACT === "1", minTokens: num(s.TEAM_IDLE_COMPACT_TOKENS, IDLE_COMPACT_TOKENS), delayMs: Math.min(num(s.TEAM_IDLE_COMPACT_MS, IDLE_COMPACT_MS), IDLE_COMPACT_MS) };
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Sets the compaction for a thread whose last model call, at `lastCallAt`, sent `context` tokens.
 * The wait counts from that call, not from when the turn's saving and checks finished, since the
 * cache's lifetime does. Returns whether one was set. A later turn of the same thread replaces it.
 */
export function scheduleIdleCompact(
  key: string,
  context: number | undefined,
  lastCallAt: number | undefined,
  fire: () => Promise<void>,
  cfg: IdleCompactConfig = idleCompactConfig(),
  now = Date.now(),
): boolean {
  cancelIdleCompact(key);
  if (!cfg.enabled || !context || context < cfg.minTokens || !lastCallAt) return false;
  const wait = cfg.delayMs - (now - lastCallAt);
  if (wait < Math.min(IDLE_COMPACT_MIN_MS, cfg.delayMs / 2)) return false;
  const timer = setTimeout(() => {
    timers.delete(key);
    void fire().catch((e) => process.stderr.write(`[compact] ${key}: ${(e as Error).message}\n`));
  }, wait);
  // A waiting compaction never keeps the process alive on its own.
  timer.unref?.();
  timers.set(key, timer);
  return true;
}

/** A turn of the thread is starting: the cache is about to be read, so no compaction is wanted. */
export function cancelIdleCompact(key: string): boolean {
  const timer = timers.get(key);
  if (!timer) return false;
  clearTimeout(timer);
  timers.delete(key);
  return true;
}

export function idleCompactPending(key: string): boolean {
  return timers.has(key);
}
