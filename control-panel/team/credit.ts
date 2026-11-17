import fs from "node:fs";
import path from "node:path";
import { settings } from "./config.ts";
import { STATUS_DIR, writeJson } from "./status.ts";
import { effective, readSetting } from "./harness-setting.ts";

/**
 * The paid route's money: what the OpenRouter key has left, when it resets, whether
 * the Anthropic key is carrying the work as backup, and the spend file the panel's
 * header badge reads.
 *
 * Order of payment (agent-team.md, "Cost and credentials"): the subscription first;
 * past the plan's limit, OpenRouter while its key has at least FLOOR_USD of credit
 * left; then ANTHROPIC_API_KEY as backup. With only one paid key, that key is the
 * route and there is no backup.
 *
 * Each key's own limit, set at its provider, holds spending over time: OpenRouter's
 * key limit and reset, and the Anthropic workspace's spend limit. The runtime holds
 * no period budget of its own and adds up no log; it learns a key is spent when the
 * provider refuses (markOut). The one cap it holds is the roster's per-task cap,
 * which the SDK enforces inside a run.
 *
 * The key read (GET /api/v1/key) is free. It runs at start, every five minutes, after
 * each paid run, and at once when OpenRouter refuses a run for credit.
 *
 * data/team/status/spend.json holds numbers, enums and timestamps, never a sentence:
 * the panel's own fixed copy turns them into words, including the name of who pays,
 * from a fixed list (invariant 10).
 */

export type PaidProvider = "openrouter" | "anthropic";

/** Below this much credit left on the OpenRouter key, paid runs move to the backup rather than fail partway. */
export const FLOOR_USD = 1;
export const KEY_URL = "https://openrouter.ai/api/v1/key";
export const SPEND_FILE = () => path.join(STATUS_DIR, "spend.json");

export type Interval = "daily" | "weekly" | "monthly" | null;

export interface KeyCredit {
  /** null: the key has no credit limit. */
  limit: number | null;
  remaining: number | null;
  /** Spent in the current period (lifetime when the limit never resets). */
  spent: number;
  interval: Interval;
  /** The next reset, ISO; null when the limit never resets. */
  resetsAt: string | null;
}

export interface Caps {
  apiPerRunUsd: number;
}

/** OpenRouter's /api/v1/key body, read defensively: effective_budget first, the older flat fields after. */
export function parseKeyCredit(body: unknown): KeyCredit | null {
  const d = (body as { data?: Record<string, unknown> } | null)?.data;
  if (!d || typeof d !== "object") return null;
  const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const eb = (d.effective_budget ?? null) as Record<string, unknown> | null;
  const asInterval = (v: unknown): Interval => (v === "daily" || v === "weekly" || v === "monthly" ? v : null);
  if (eb && typeof eb === "object") {
    return {
      limit: num(eb.limit_usd),
      remaining: num(eb.remaining_usd),
      spent: num(eb.spend_usd) ?? 0,
      interval: asInterval(eb.reset_interval),
      resetsAt: typeof eb.resets_at === "string" ? eb.resets_at : null,
    };
  }
  const interval = asInterval(d.limit_reset);
  return {
    limit: num(d.limit),
    remaining: num(d.limit_remaining),
    spent: num(interval ? d[`usage_${interval}`] : d.usage) ?? 0,
    interval,
    resetsAt: null,
  };
}

/** When the current period began: the reset minus its interval, or Monday 00:00 UTC of this week. */
export function periodStart(credit: KeyCredit | null, now: number): number {
  if (credit?.resetsAt && credit.interval) {
    const d = new Date(credit.resetsAt);
    if (credit.interval === "daily") d.setUTCDate(d.getUTCDate() - 1);
    else if (credit.interval === "weekly") d.setUTCDate(d.getUTCDate() - 7);
    else d.setUTCMonth(d.getUTCMonth() - 1);
    return d.getTime();
  }
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getTime();
}

/** When the current period ends: the key's reset, or next Monday 00:00 UTC. */
export function periodEnd(credit: KeyCredit | null, now: number): number {
  if (credit?.resetsAt) return Date.parse(credit.resetsAt);
  return periodStart(null, now) + 7 * 86_400_000;
}

export interface RouteInputs {
  hasOpenRouter: boolean;
  hasAnthropic: boolean;
  credit: KeyCredit | null;
  /** Set when OpenRouter refused a run for credit; holds until this time. */
  outUntil: number | null;
  /** Set when the Anthropic key refused a run for credit (its limit at Anthropic); holds until this time. */
  anthropicOutUntil?: number | null;
  now: number;
}

function anthropicOut(i: RouteInputs): boolean {
  return i.anthropicOutUntil != null && i.now < i.anthropicOutUntil;
}

export function openRouterOutFor(i: RouteInputs): boolean {
  if (!i.hasOpenRouter) return false;
  if (i.outUntil !== null && i.now < i.outUntil) return true;
  return i.credit?.remaining != null && i.credit.remaining < FLOOR_USD;
}

/** Which provider a paid run starting now bills, or why none can. */
export function chooseRoute(i: RouteInputs): { provider: PaidProvider; backup: boolean } | { provider: null; reason: "nokey" | "period" | "backup" } {
  if (!i.hasOpenRouter && !i.hasAnthropic) return { provider: null, reason: "nokey" };
  if (!i.hasOpenRouter) return anthropicOut(i) ? { provider: null, reason: "period" } : { provider: "anthropic", backup: false };
  if (!openRouterOutFor(i)) return { provider: "openrouter", backup: false };
  if (!i.hasAnthropic) return { provider: null, reason: "period" };
  if (anthropicOut(i)) return { provider: null, reason: "backup" };
  return { provider: "anthropic", backup: true };
}

// ---- the runtime's state ----------------------------------------------------------

const st = {
  credit: null as KeyCredit | null,
  checkedAt: null as number | null,
  outUntil: null as number | null,
  /** What the key had left when OpenRouter refused; a later read well above it means the limit was raised or reset. */
  remainingAtOut: null as number | null,
  anthropicOutUntil: null as number | null,
  paidActive: 0,
  planBackAt: null as number | null,
  caps: { apiPerRunUsd: 2 } as Caps,
  lastRoute: null as string | null,
  onChange: null as ((from: SpendFile["route"] | null, now: SpendFile) => void) | null,
};

export function configureCredit(caps: Caps, onChange?: (from: SpendFile["route"] | null, now: SpendFile) => void): void {
  st.caps = caps;
  if (onChange) st.onChange = onChange;
}

/** For tests: put the module back as it starts. */
export function resetCredit(): void {
  Object.assign(st, { credit: null, checkedAt: null, outUntil: null, remainingAtOut: null, anthropicOutUntil: null, paidActive: 0, planBackAt: null, lastRoute: null, onChange: null });
}

/** For tests and the rehearsal switch: set what the last key read said. */
export function setCredit(credit: KeyCredit | null): void {
  st.credit = credit;
  st.checkedAt = Date.now();
}

function inputs(s: Record<string, string>, now = Date.now()): RouteInputs {
  const hasOpenRouter = Boolean(s.OPENROUTER_API_KEY);
  // The rehearsal switch: behave as if OpenRouter had refused for credit.
  const simulated = s.TEAM_SIMULATE_CREDIT_OUT === "1";
  return {
    hasOpenRouter,
    hasAnthropic: Boolean(s.ANTHROPIC_API_KEY),
    credit: st.credit,
    outUntil: simulated ? now + 3_600_000 : st.outUntil,
    anthropicOutUntil: st.anthropicOutUntil,
    now,
  };
}

/** The route a paid run starting now takes, or why none can. */
export function paidRoute(s: Record<string, string> = settings()): ReturnType<typeof chooseRoute> {
  return chooseRoute(inputs(s));
}

/**
 * The error text a paid run ended with means the key is out of credit. OpenRouter answers 402
 * "Insufficient credits". Anthropic answers 402 billing_error, or, more often, a 400 with "Your credit
 * balance is too low" or, when the workspace's spend limit is reached, "You have reached your specified
 * API usage limits".
 */
export function isCreditError(error: string | undefined): boolean {
  return !!error && /billing_error|\b402\b|insufficient credit|credit balance is too low|specified API usage limits|spend limit/i.test(error);
}

/** OpenRouter refused a run for credit: hold it out until the period resets (or an hour, without a reset). */
export function markOpenRouterOut(now = Date.now()): void {
  // A refusal while the last read showed plenty left may be a misread error: hold off for an hour, not
  // to the reset. Real exhaustion shows in the next read, and the floor then keeps the backup on.
  const plenty = st.credit?.remaining != null && st.credit.remaining > 5;
  st.outUntil = !plenty && st.credit?.resetsAt ? Date.parse(st.credit.resetsAt) : now + 3_600_000;
  st.remainingAtOut = st.credit?.remaining ?? 0;
  writeSpend();
}

/**
 * The Anthropic key refused a run for credit: its limit at Anthropic is spent. Held for an hour,
 * since the runtime cannot read when that limit resets; the next paid run after it tries again.
 */
export function markAnthropicOut(now = Date.now()): void {
  st.anthropicOutUntil = now + 3_600_000;
  writeSpend();
}

/** A paid run's provider refused it for credit. */
export function markOut(provider: PaidProvider, now = Date.now()): void {
  if (provider === "openrouter") markOpenRouterOut(now);
  else markAnthropicOut(now);
}

export function setPaidActive(delta: 1 | -1): void {
  st.paidActive = Math.max(0, st.paidActive + delta);
  writeSpend();
}

export function setPlanBackAt(ms: number | null): void {
  if (st.planBackAt === ms) return;
  st.planBackAt = ms;
  writeSpend();
}

/** Read the key's credit (free) and rewrite the spend file. A failed read keeps the last one. */
export async function refreshCredit(fetchImpl: typeof fetch = fetch): Promise<SpendFile> {
  const key = settings().OPENROUTER_API_KEY;
  if (key) {
    try {
      const r = await fetchImpl(KEY_URL, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
      if (r.ok) {
        const credit = parseKeyCredit(await r.json());
        if (credit) {
          st.credit = credit;
          st.checkedAt = Date.now();
          // The limit was raised, or the period reset: OpenRouter serves again.
          if (st.outUntil !== null && credit.remaining !== null && credit.remaining >= Math.max(FLOOR_USD, (st.remainingAtOut ?? 0) + FLOOR_USD)) {
            st.outUntil = null;
            st.remainingAtOut = null;
          }
        }
      }
    } catch {
      /* keep the last read; the panel shows its age */
    }
  }
  if (st.outUntil !== null && Date.now() >= st.outUntil) {
    st.outUntil = null;
    st.remainingAtOut = null;
  }
  if (st.anthropicOutUntil !== null && Date.now() >= st.anthropicOutUntil) st.anthropicOutUntil = null;
  return writeSpend();
}

// ---- the spend file ---------------------------------------------------------------

export interface SpendFile {
  updatedAt: string;
  /** When OpenRouter was last read; null when it has no key or never answered. */
  checkedAt: string | null;
  /** openrouter: its key pays. fallback: the Anthropic key pays as backup. direct: the Anthropic key is the only paid key. none: no paid key. */
  route: "openrouter" | "fallback" | "direct" | "none";
  /** Who pays for new work now: the subscription while its allowance lasts, else the paid route's key. */
  paying: "subscription" | "openrouter" | "anthropic" | "none";
  /** A subscription token is set. */
  subscription: boolean;
  /** The OpenRouter key's period; null without an OpenRouter key or a read. */
  period: { spent: number; limit: number | null; interval: Interval; resetsAt: string } | null;
  perRunCap: number;
  fallback: { available: boolean; active: boolean };
  /** Paid runs going right now. */
  inUse: boolean;
  /** When the plan's allowance returns, while it is used up. */
  planBackAt: string | null;
  state: "ok" | "low" | "fallback" | "stopped";
  /** period: the only paid key is spent. backup: OpenRouter's credit and the Anthropic key are both spent. */
  stoppedReason: "period" | "backup" | null;
  resumesAt: string | null;
  /** The Strands switch is in force: research runs bill the OpenRouter key, with no Anthropic backup (harness-setting.ts). */
  strandsActive?: boolean;
}

export interface SpendInputs extends RouteInputs {
  checkedAt: number | null;
  hasSubscription: boolean;
  caps: Caps;
  paidActive: number;
  planBackAt: number | null;
}

export function buildSpend(i: SpendInputs): SpendFile {
  const route = chooseRoute(i);
  const end = periodEnd(i.credit, i.now);
  const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());
  let kind: SpendFile["route"];
  if (route.provider === null) kind = route.reason === "nokey" ? "none" : !i.hasOpenRouter ? "direct" : i.hasAnthropic ? "fallback" : "openrouter";
  else if (route.provider === "openrouter") kind = "openrouter";
  else kind = route.backup ? "fallback" : "direct";

  let state: SpendFile["state"] = "ok";
  let stoppedReason: SpendFile["stoppedReason"] = null;
  let resumesAt: number | null = null;
  if (route.provider === null && route.reason !== "nokey") {
    state = "stopped";
    stoppedReason = route.reason;
    // The OpenRouter key comes back at its reset (or when its refusal lapses); the Anthropic key when its
    // hour's hold lapses and the next paid run tries it again. With both out, whichever comes first.
    if (!i.hasOpenRouter) resumesAt = i.anthropicOutUntil ?? null;
    else if (route.reason === "backup") resumesAt = Math.min(end, i.anthropicOutUntil ?? end);
    else resumesAt = i.outUntil !== null ? Math.min(i.outUntil, end) : end;
  } else if (kind === "fallback") {
    state = "fallback";
  } else {
    const periodLow = kind === "openrouter" && i.credit?.limit ? i.credit.spent >= 0.8 * i.credit.limit : false;
    if (periodLow) state = "low";
  }
  const planBack = i.planBackAt !== null && i.planBackAt > i.now ? i.planBackAt : null;
  const paying: SpendFile["paying"] = i.hasSubscription && planBack === null ? "subscription" : (route.provider ?? "none");

  return {
    updatedAt: new Date(i.now).toISOString(),
    checkedAt: iso(i.checkedAt),
    route: kind,
    paying,
    subscription: i.hasSubscription,
    period:
      i.hasOpenRouter && i.credit
        ? { spent: round(i.credit.spent), limit: i.credit.limit, interval: i.credit.interval, resetsAt: new Date(end).toISOString() }
        : null,
    perRunCap: i.caps.apiPerRunUsd,
    fallback: {
      available: i.hasOpenRouter && i.hasAnthropic,
      active: kind === "fallback" && route.provider === "anthropic",
    },
    inUse: i.paidActive > 0,
    planBackAt: iso(planBack),
    state,
    stoppedReason,
    resumesAt: iso(resumesAt),
  };
}

function round(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

/** Recompute the spend file from the current state and write it (temp file, then rename). */
export function writeSpend(): SpendFile {
  const s = settings();
  const spend = buildSpend({
    ...inputs(s),
    checkedAt: st.checkedAt,
    hasSubscription: Boolean(s.CLAUDE_CODE_OAUTH_TOKEN),
    caps: st.caps,
    paidActive: st.paidActive,
    planBackAt: st.planBackAt,
  });
  spend.strandsActive = effective(readSetting(s), Boolean(s.OPENROUTER_API_KEY), chooseRoute(inputs(s))) === "on";
  try {
    fs.mkdirSync(STATUS_DIR, { recursive: true });
    writeJson(SPEND_FILE(), spend);
  } catch (e) {
    console.error(`[team] spend file: ${(e as Error).message}`);
  }
  const key = `${spend.route}/${spend.state}`;
  if (st.lastRoute !== null && st.lastRoute !== key) st.onChange?.(st.lastRoute.split("/")[0] as SpendFile["route"], spend);
  st.lastRoute = key;
  return spend;
}
