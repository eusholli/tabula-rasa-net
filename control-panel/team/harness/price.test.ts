import { costOf, openRouterPrice, priceOf, sdkMisprices } from "./price.ts";

/**
 * Real-cost pricing for models the Agent SDK misprices.
 *
 *   npm test
 */
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
};

check("a cheap slug on OpenRouter is mispriced", sdkMisprices("particle-ai/particle-1", "api", "openrouter"));
check("Claude on OpenRouter is priced by the SDK", !sdkMisprices("anthropic/claude-opus-5.5", "api", "openrouter"));
check("the Anthropic route is priced by the SDK", !sdkMisprices("claude-opus-5-5", "api", "anthropic"));
check("the subscription is not metered", !sdkMisprices("particle-ai/particle-1", "subscription", undefined));

const p = priceOf({ prompt: "0.00000006", completion: "0.0000005", input_cache_read: "0.00000004" });
check("price reads the catalogue's per-token rates", p !== null && p.input === 6e-8 && p.output === 5e-7 && p.cacheRead === 4e-8 && p.cacheWrite === 6e-8, JSON.stringify(p));
check("no price, no entry", priceOf({ prompt: "" }) === null && priceOf(undefined) === null);
// The 2026-11-16 Particle-1 run's tokens, at the catalogue's rates: about the key's $0.09.
const c = costOf({ input: 188426, output: 21517, cacheRead: 1505792, cacheWrite: 0 }, p!);
check("Particle-1 run costs cents, not dollars", c > 0.05 && c < 0.12, String(c));

const fake = (async () => new Response(JSON.stringify({ data: [{ id: "x/y", pricing: { prompt: "0.000001", completion: "0.000002" } }] }))) as unknown as typeof fetch;
const got = await openRouterPrice("x/y", fake);
check("catalogue lookup by slug", got?.input === 1e-6 && got?.output === 2e-6, JSON.stringify(got));
check("an unknown slug has no price", (await openRouterPrice("nope/none", fake)) === null);

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("price: all checks passed");
