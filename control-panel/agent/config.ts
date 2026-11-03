import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Agent service configuration.
 *
 * This is the only process in the console that holds API keys. The Next app
 * must never import this file: `.clinerules/04-control-panel.md` invariant 4
 * ("no LLM calls, no secrets") stays true for the console precisely because
 * the agent runs separately and the console proxies to it.
 *
 * Nothing company-specific is hardcoded here. Identity is read from the spec's
 * frontmatter at runtime, so these files promote to the template unchanged.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** <repo>/control-panel/agent -> <repo> */
export const REPO_ROOT = process.env.MKT_AGENTS_ROOT ?? path.resolve(HERE, "..", "..");

/** Load the repo-root .env into the environment. Node's own loader, no dependency. */
export function loadEnv(): void {
  const envPath = path.join(REPO_ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  try {
    process.loadEnvFile(envPath);
  } catch (err) {
    console.warn(`[agent] could not read .env: ${(err as Error).message}`);
  }
}

export const PORT = Number(process.env.AGENT_PORT ?? 8787);

/**
 * The console lane is Anthropic-only, a deliberate deviation from
 * model-selection.md's multi-vendor tiering.
 *
 * The console is the user's own conversation (a strategy interview that reads
 * the repo and argues), so it runs on the team's quality tier: Opus 5.5 at
 * medium effort, the user's rule of 2026-11-03 that anything they read or
 * decide on matches a local Claude Code session. There is no per-session
 * override: a client picking a model would be picking a spend level for
 * someone else's budget. `CONSOLE_MODEL` and `CONSOLE_EFFORT` stay as
 * operator-level escape hatches, set in the environment on the host, not in a
 * request body.
 */
export const DEFAULT_MODEL = process.env.CONSOLE_MODEL ?? "claude-opus-5-5";
export const DEFAULT_EFFORT = process.env.CONSOLE_EFFORT ?? "medium";

/** Tool results are truncated before they cross the wire. The client reads documents in /docs, not in chat. */
export const MAX_TOOL_RESULT_CHARS = 4000;

/** How many events to keep for reconnect replay. A long strategy interview fits comfortably. */
export const MAX_HISTORY_EVENTS = 2000;

/** Company identity, read from the spec exactly as the console's paths.ts does. */
function specFrontmatter(): Record<string, string> {
  const specPath = path.join(REPO_ROOT, "company_specification.md");
  if (!fs.existsSync(specPath)) return {};
  const match = fs.readFileSync(specPath, "utf8").match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const fm: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const m = line.match(/^([a-z_]+):\s*(.+?)\s*$/);
    if (m) fm[m[1]] = m[2];
  }
  return fm;
}

const FM = specFrontmatter();
export const SLUG = process.env.COMPANY_SLUG ?? FM.slug ?? "company";
export const COMPANY_NAME = FM.company ?? SLUG;
