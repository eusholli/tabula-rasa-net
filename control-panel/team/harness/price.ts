/**
 * What a model call really cost, for a model the Agent SDK cannot price.
 *
 * The SDK prices any model it does not know at Claude rates: on the 2026-11-16 trials it read $3.14
 * for a Particle-1 run the OpenRouter key charged $0.09, so its maxBudgetUsd stopped cheap models
 * long before they had spent anything. For a non-Anthropic slug on the OpenRouter route the runner
 * prices each reply's tokens from OpenRouter's own catalogue and holds the run to the real cap.
 */

export interface Price {
  /** USD per token. */
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface Tokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** Whether the Agent SDK misprices this run: the OpenRouter route with a model that is not Claude. */
export function sdkMisprices(slug: string, credential: string, provider: string | undefined): boolean {
  return credential === "api" && provider === "openrouter" && !/^(anthropic\/|claude-)/.test(slug);
}

/** A catalogue entry's price, or null when it names none. A cache rate it omits is the input rate. */
export function priceOf(pricing: Record<string, string | undefined> | undefined): Price | null {
  const n = (v: string | undefined) => (v === undefined || v === "" ? NaN : Number(v));
  const input = n(pricing?.prompt);
  const output = n(pricing?.completion);
  if (!Number.isFinite(input) || !Number.isFinite(output)) return null;
  const read = n(pricing?.input_cache_read);
  const write = n(pricing?.input_cache_write);
  return { input, output, cacheRead: Number.isFinite(read) ? read : input, cacheWrite: Number.isFinite(write) ? write : input };
}

export function costOf(t: Tokens, p: Price): number {
  return t.input * p.input + t.output * p.output + t.cacheRead * p.cacheRead + t.cacheWrite * p.cacheWrite;
}

type Catalogue = { data?: { id: string; pricing?: Record<string, string> }[] };

let catalogue: Promise<Map<string, Price>> | undefined;

/** OpenRouter's price for a slug, fetched once per process; null when the catalogue cannot say. */
export async function openRouterPrice(slug: string, get: typeof fetch = fetch): Promise<Price | null> {
  catalogue ??= get("https://openrouter.ai/api/v1/models")
    .then(async (r) => (r.ok ? ((await r.json()) as Catalogue) : { data: [] }))
    .then((j: Catalogue) => {
      const m = new Map<string, Price>();
      for (const e of j.data ?? []) {
        const p = priceOf(e.pricing);
        if (p) m.set(e.id, p);
      }
      return m;
    })
    .catch(() => new Map<string, Price>());
  const m = await catalogue;
  if (!m.size) catalogue = undefined; // a failed fetch is retried next run, not cached
  return m.get(slug) ?? null;
}
