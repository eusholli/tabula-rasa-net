import assert from "node:assert/strict";
import { cancelIdleCompact, compactsWhenIdle, idleCompactConfig, idleCompactPending, IDLE_COMPACT_MS, IDLE_COMPACT_TOKENS, scheduleIdleCompact } from "./compact.ts";

const cfg = { enabled: true, minTokens: 100_000, delayMs: 20 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Only API-key runs compact: a subscription keeps its cache for an hour.
assert.equal(compactsWhenIdle("subscription", undefined), false);
assert.equal(compactsWhenIdle("subscription", "anthropic"), false);
assert.equal(compactsWhenIdle("api", "anthropic"), true);
assert.equal(compactsWhenIdle("api", "openrouter"), true);
assert.equal(compactsWhenIdle("api", undefined), false);

// The switch and the threshold: on unless TEAM_IDLE_COMPACT=0.
assert.equal(idleCompactConfig({}).enabled, true);
assert.equal(idleCompactConfig({ TEAM_IDLE_COMPACT: "1" }).enabled, true);
assert.equal(idleCompactConfig({}).minTokens, IDLE_COMPACT_TOKENS);
assert.equal(idleCompactConfig({ TEAM_IDLE_COMPACT: "0" }).enabled, false);
assert.equal(idleCompactConfig({ TEAM_IDLE_COMPACT_TOKENS: "150000" }).minTokens, 150_000);
assert.equal(idleCompactConfig({ TEAM_IDLE_COMPACT_TOKENS: "nonsense" }).minTokens, IDLE_COMPACT_TOKENS);
assert.equal(idleCompactConfig({ TEAM_IDLE_COMPACT_MS: "5000" }).delayMs, 5000);
// Never past the cache's lifetime.
assert.equal(idleCompactConfig({ TEAM_IDLE_COMPACT_MS: "600000" }).delayMs, IDLE_COMPACT_MS);

{
  // The wait counts from the last model call: a turn whose saving took most of it sets nothing.
  const real = { enabled: true, minTokens: 100_000, delayMs: IDLE_COMPACT_MS };
  const now = Date.now();
  assert.equal(scheduleIdleCompact("late", 150_000, now - IDLE_COMPACT_MS + 10_000, async () => {}, real, now), false);
  assert.equal(scheduleIdleCompact("nocall", 150_000, undefined, async () => {}, real, now), false);
  assert.equal(scheduleIdleCompact("intime", 150_000, now - 60_000, async () => {}, real, now), true);
  cancelIdleCompact("intime");
}

{
  // Below the threshold, or with no context known, nothing is set.
  let fired = 0;
  assert.equal(scheduleIdleCompact("small", 60_000, Date.now(), async () => void fired++, cfg), false);
  assert.equal(scheduleIdleCompact("unknown", undefined, Date.now(), async () => void fired++, cfg), false);
  assert.equal(scheduleIdleCompact("off", 200_000, Date.now(), async () => void fired++, { ...cfg, enabled: false }), false);
  await wait(40);
  assert.equal(fired, 0);
}

{
  // Above it, the compaction fires once the delay passes.
  let fired = 0;
  assert.equal(scheduleIdleCompact("big", 150_000, Date.now(), async () => void fired++, cfg), true);
  assert.equal(idleCompactPending("big"), true);
  await wait(40);
  assert.equal(fired, 1);
  assert.equal(idleCompactPending("big"), false);
}

{
  // A reply first cancels it.
  let fired = 0;
  scheduleIdleCompact("replied", 150_000, Date.now(), async () => void fired++, cfg);
  assert.equal(cancelIdleCompact("replied"), true);
  await wait(40);
  assert.equal(fired, 0);
  assert.equal(cancelIdleCompact("replied"), false);
}

{
  // A later turn replaces the earlier timer; a small later turn clears it.
  let first = 0;
  let second = 0;
  scheduleIdleCompact("again", 150_000, Date.now(), async () => void first++, cfg);
  scheduleIdleCompact("again", 160_000, Date.now(), async () => void second++, cfg);
  await wait(40);
  assert.deepEqual([first, second], [0, 1]);
  scheduleIdleCompact("shrunk", 150_000, Date.now(), async () => void first++, cfg);
  scheduleIdleCompact("shrunk", 50_000, Date.now(), async () => void first++, cfg);
  await wait(40);
  assert.equal(first, 0);
}

{
  // A failing compaction is reported, never thrown into the process.
  scheduleIdleCompact("fails", 150_000, Date.now(), async () => {
    throw new Error("boom");
  }, cfg);
  await wait(40);
}

console.log("compact.test.ts: ok");
