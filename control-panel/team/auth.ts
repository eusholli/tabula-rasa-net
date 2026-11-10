import { settings } from "./config.ts";
import { paidRoute, type PaidProvider } from "./credit.ts";
import { modelFor, type Tier } from "./tiers.ts";

/**
 * Which credential a run uses, and the environment that enforces it.
 *
 * Claude Code picks ANTHROPIC_API_KEY over CLAUDE_CODE_OAUTH_TOKEN when both are
 * set. The repo-root .env holds the API key for the console, so a run that
 * inherited it would bill the API while everyone believed it was on the
 * subscription. The run environment is therefore built here, key by key:
 *
 *   subscription  CLAUDE_CODE_OAUTH_TOKEN present, ANTHROPIC_API_KEY removed
 *   api           the paid route, served by one of two providers:
 *     openrouter  when OPENROUTER_API_KEY is set: ANTHROPIC_BASE_URL is OpenRouter's
 *                 Anthropic-compatible endpoint, the key goes in ANTHROPIC_AUTH_TOKEN,
 *                 ANTHROPIC_API_KEY is the empty string (OpenRouter's guide: explicitly
 *                 empty, so a key inherited from anywhere cannot win), and every model
 *                 name the CLI might send is a pinned OpenRouter slug
 *     anthropic   otherwise: ANTHROPIC_API_KEY present, the OAuth token removed
 *
 * While OPENROUTER_API_KEY is set and its key has credit, ANTHROPIC_API_KEY never
 * bills a run. Once the key's credit is used up (credit.ts), the Anthropic key bills
 * as backup, within the limit set on that key at Anthropic. A run resolves its provider once,
 * at its start, and passes it to runEnv and runModel, so its environment and its model
 * names never disagree if the credit runs out while it works. Only
 * Anthropic's own models run through OpenRouter, pinned rather than "~…-latest",
 * so a tier never moves to a new model without a commit (tiers.ts).
 *
 * Every other key in .env passes through, because the skills' scripts read them
 * (search keys, Buffer, Plausible) and a worktree has no .env of its own.
 */

export type Credential = "subscription" | "api";

export type { PaidProvider };

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api";

/**
 * Stripped from every run before the chosen route puts its own back. The
 * routing keys are here too: an ANTHROPIC_BASE_URL left in .env or the parent's
 * environment would otherwise send a subscription run to OpenRouter.
 */
const MODEL_CREDENTIALS = [
  "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN", "OPENROUTER_API_KEY",
  "ANTHROPIC_BASE_URL", "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL", "CLAUDE_CODE_SUBAGENT_MODEL",
];

/**
 * Who serves the paid route now: OpenRouter while its key has credit, then the
 * Anthropic key as backup (credit.ts). When no route can bill, the key that would
 * be refused, so a caller that did not check paidRoute() fails loudly, not silently.
 */
export function paidProvider(s: Record<string, string> = settings()): PaidProvider {
  return paidRoute(s).provider ?? (s.OPENROUTER_API_KEY ? "openrouter" : "anthropic");
}

export function available(): Record<Credential, boolean> {
  const s = settings();
  return { subscription: Boolean(s.CLAUDE_CODE_OAUTH_TOKEN), api: Boolean(s.OPENROUTER_API_KEY || s.ANTHROPIC_API_KEY) };
}

/**
 * Anthropic's id as OpenRouter names it: claude-opus-5-5 is anthropic/claude-opus-5.5.
 * An id that already names a provider passes through.
 */
export function openRouterSlug(model: string): string {
  if (model.includes("/")) return model;
  return `anthropic/${model.replace(/-(\d+)-(\d+)$/, "-$1.$2")}`;
}

/**
 * The model id a query sends on this credential. The tiers name Anthropic ids;
 * on OpenRouter each becomes its slug, or TEAM_OPENROUTER_MODEL_<TIER> when set,
 * which is kept apart from TEAM_MODEL_<TIER> so pinning one route leaves the
 * other alone.
 */
export function runModel(model: string, credential: Credential, s: Record<string, string> = settings(), provider: PaidProvider = paidProvider(s)): string {
  if (credential !== "api" || provider !== "openrouter") return model;
  for (const tier of ["quality", "mechanical"] as Tier[]) {
    const override = s[`TEAM_OPENROUTER_MODEL_${tier.toUpperCase()}`];
    if (override && model === modelFor(tier, s).model) return override;
  }
  return openRouterSlug(model);
}

/**
 * The credential a run uses when nobody chose one: the subscription when its
 * token is set, otherwise the paid route. A server holding only a company's paid
 * key runs on it without anyone passing --api.
 */
export function defaultCredential(): Credential {
  return available().subscription ? "subscription" : "api";
}

export function runEnv(credential: Credential, s: Record<string, string> = settings(), provider: PaidProvider = paidProvider(s)): Record<string, string | undefined> {
  const env: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(s)) if (!MODEL_CREDENTIALS.includes(k)) env[k] = v;
  // Explicit undefined so the SDK does not fall back to the parent's value.
  for (const k of MODEL_CREDENTIALS) env[k] = undefined;

  if (credential === "subscription") {
    if (!s.CLAUDE_CODE_OAUTH_TOKEN) throw new Error("CLAUDE_CODE_OAUTH_TOKEN is not set. Run `claude setup-token` and add it to .env.");
    env.CLAUDE_CODE_OAUTH_TOKEN = s.CLAUDE_CODE_OAUTH_TOKEN;
  } else if (provider === "openrouter") {
    if (!s.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY is not set.");
    const quality = runModel(modelFor("quality", s).model, "api", s, "openrouter");
    const mechanical = runModel(modelFor("mechanical", s).model, "api", s, "openrouter");
    env.ANTHROPIC_BASE_URL = OPENROUTER_BASE_URL;
    env.ANTHROPIC_AUTH_TOKEN = s.OPENROUTER_API_KEY;
    // Empty, not removed: OpenRouter's guide requires it, and it beats any key the CLI could find.
    env.ANTHROPIC_API_KEY = "";
    // The CLI's own calls (background haiku, subagents, an alias) must resolve to pinned slugs too.
    env.ANTHROPIC_DEFAULT_OPUS_MODEL = quality;
    env.ANTHROPIC_DEFAULT_SONNET_MODEL = openRouterSlug("claude-sonnet-5-5");
    env.ANTHROPIC_DEFAULT_HAIKU_MODEL = mechanical;
    env.CLAUDE_CODE_SUBAGENT_MODEL = quality;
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
