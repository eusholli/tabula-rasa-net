import assert from "node:assert/strict";
import { reapable, idleMs } from "./session.ts";

/** The reaper's rule, on plain objects: no SDK, no transcript, no clock. */
const min = 60_000;
const now = 1_000 * min;
const base = { phase: "idle" as const, viewerCount: 0, lastActive: now - 31 * min };

assert.equal(reapable(base, now, 30 * min), true, "idle, unwatched and quiet for 31 min is closed");
assert.equal(reapable({ ...base, lastActive: now - 29 * min }, now, 30 * min), false, "active 29 min ago stays");
assert.equal(reapable({ ...base, viewerCount: 1 }, now, 30 * min), false, "a watched conversation stays");
assert.equal(reapable({ ...base, phase: "running" }, now, 30 * min), false, "a running turn stays");
assert.equal(reapable({ ...base, phase: "awaiting_approval" }, now, 30 * min), false, "a pending approval stays");
assert.equal(reapable({ ...base, phase: "error" }, now, 30 * min), true, "a failed conversation is closed");

delete process.env.CONSOLE_SESSION_IDLE_MINUTES;
assert.equal(idleMs(), 30 * min);
process.env.CONSOLE_SESSION_IDLE_MINUTES = "5";
assert.equal(idleMs(), 5 * min);
process.env.CONSOLE_SESSION_IDLE_MINUTES = "nonsense";
assert.equal(idleMs(), 30 * min);

console.log("session reaper: 9/9");
