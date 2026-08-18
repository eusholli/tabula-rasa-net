import os from "node:os";
import { REPO_ROOT } from "./config.ts";

/**
 * Strips machine paths out of anything on its way to a browser.
 *
 * The client must never see where the repo lives on disk. Absolute paths leak
 * the operator's home directory and, on the deployed box, the service layout —
 * and they mean nothing to someone who has never seen a terminal. Measured in
 * the first browser run: a `grep` the model wrote itself put
 * `/Users/<name>/dev/<repo>/strategy.md` on screen.
 *
 * This runs in the agent rather than the console so every surface is covered by
 * one pass: tool arguments, tool results, and any error text that quotes a path.
 * Redacting in a React component would have to be repeated in each renderer and
 * would be forgotten in exactly the one that mattered.
 */

const HOME = os.homedir();

/** Longest first, so the repo root is consumed before the home directory. */
const REPLACEMENTS: [string, string][] = [
  [`${REPO_ROOT}/`, ""],
  [REPO_ROOT, "the project"],
  [`${HOME}/`, "~/"],
];

export function redactPaths(text: string): string {
  let out = text;
  for (const [from, to] of REPLACEMENTS) {
    out = out.split(from).join(to);
  }
  return out;
}

/** Deep-redact a tool's arguments, preserving shape so renderers still work. */
export function redactValue<T>(value: T): T {
  if (typeof value === "string") return redactPaths(value) as unknown as T;
  if (Array.isArray(value)) return value.map(redactValue) as unknown as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactValue(v);
    }
    return out as unknown as T;
  }
  return value;
}
