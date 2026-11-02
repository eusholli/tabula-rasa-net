import { settings } from "./config.ts";

/**
 * Which credential a run uses, and the environment that enforces it.
 *
 * Claude Code picks ANTHROPIC_API_KEY over CLAUDE_CODE_OAUTH_TOKEN when both are
 * set. The repo-root .env holds the API key for the console, so a run that
 * inherited it would bill the API while everyone believed it was on the
 * subscription. The run environment is therefore built here, key by key:
 *
 *   subscription  CLAUDE_CODE_OAUTH_TOKEN present, ANTHROPIC_API_KEY removed
 *   api           ANTHROPIC_API_KEY present, the OAuth token removed
 *
 * Every other key in .env passes through, because the skills' scripts read them
 * (search keys, Buffer, Plausible) and a worktree has no .env of its own.
 */

export type Credential = "subscription" | "api";

const MODEL_CREDENTIALS = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"];

export function available(): Record<Credential, boolean> {
  const s = settings();
  return { subscription: Boolean(s.CLAUDE_CODE_OAUTH_TOKEN), api: Boolean(s.ANTHROPIC_API_KEY) };
}

/**
 * The credential a run uses when nobody chose one: the subscription when its
 * token is set, otherwise the API key. A server holding only a company's API key
 * runs on it without anyone passing --api.
 */
export function defaultCredential(): Credential {
  return available().subscription ? "subscription" : "api";
}

export function runEnv(credential: Credential): Record<string, string | undefined> {
  const s = settings();
  const env: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(s)) if (!MODEL_CREDENTIALS.includes(k)) env[k] = v;
  // Explicit undefined so the SDK does not fall back to the parent's value.
  for (const k of MODEL_CREDENTIALS) env[k] = undefined;

  if (credential === "subscription") {
    if (!s.CLAUDE_CODE_OAUTH_TOKEN) throw new Error("CLAUDE_CODE_OAUTH_TOKEN is not set. Run `claude setup-token` and add it to .env.");
    env.CLAUDE_CODE_OAUTH_TOKEN = s.CLAUDE_CODE_OAUTH_TOKEN;
  } else {
    if (!s.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set.");
    env.ANTHROPIC_API_KEY = s.ANTHROPIC_API_KEY;
  }
  // Slack tokens belong to the runtime, not to a run.
  delete env.SLACK_BOT_TOKEN;
  delete env.SLACK_APP_TOKEN;
  env.CLAUDE_AGENT_SDK_CLIENT_APP = "mkt-agents-team/0.1.0";
  return env;
}
