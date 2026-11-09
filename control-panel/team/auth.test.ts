import { openRouterSlug, OPENROUTER_BASE_URL, paidProvider, runEnv, runModel } from "./auth.ts";
import { hiddenEnv, isDeniedHost, MODEL_ENV } from "./sandbox.ts";

/** Which credential a run carries, and the OpenRouter route's environment. npm test */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const both = { CLAUDE_CODE_OAUTH_TOKEN: "oauth", ANTHROPIC_API_KEY: "sk-ant", OPENROUTER_API_KEY: "sk-or", ANTHROPIC_BASE_URL: "https://stray", EXA_API_KEY: "exa" };
const anthropicOnly = { ANTHROPIC_API_KEY: "sk-ant" };

check("OpenRouter serves the paid route when its key is set", paidProvider(both) === "openrouter");
check("the Anthropic key serves it otherwise", paidProvider(anthropicOnly) === "anthropic");

const or = runEnv("api", both);
check("OpenRouter: base URL", or.ANTHROPIC_BASE_URL === OPENROUTER_BASE_URL, String(or.ANTHROPIC_BASE_URL));
check("OpenRouter: key in the auth token", or.ANTHROPIC_AUTH_TOKEN === "sk-or");
check("OpenRouter: ANTHROPIC_API_KEY is empty, not missing", or.ANTHROPIC_API_KEY === "" && "ANTHROPIC_API_KEY" in or);
check("OpenRouter: no OAuth token", or.CLAUDE_CODE_OAUTH_TOKEN === undefined);
check("OpenRouter: the raw key is not passed on", or.OPENROUTER_API_KEY === undefined);
check("OpenRouter: pinned default models", or.ANTHROPIC_DEFAULT_OPUS_MODEL === "anthropic/claude-opus-5.5" && or.ANTHROPIC_DEFAULT_HAIKU_MODEL === "anthropic/claude-haiku-5.5" && or.ANTHROPIC_DEFAULT_SONNET_MODEL === "anthropic/claude-sonnet-5.5");
check("OpenRouter: subagents on the quality slug", or.CLAUDE_CODE_SUBAGENT_MODEL === "anthropic/claude-opus-5.5");
check("OpenRouter: no floating alias", !Object.values(or).some((v) => typeof v === "string" && v.includes("~anthropic")));
check("OpenRouter: other keys pass through", or.EXA_API_KEY === "exa");

const sub = runEnv("subscription", both);
check("subscription: OAuth only", sub.CLAUDE_CODE_OAUTH_TOKEN === "oauth" && sub.ANTHROPIC_API_KEY === undefined && sub.ANTHROPIC_AUTH_TOKEN === undefined);
check("subscription: a stray base URL is stripped", sub.ANTHROPIC_BASE_URL === undefined);
check("subscription: no OpenRouter key or model names", sub.OPENROUTER_API_KEY === undefined && sub.ANTHROPIC_DEFAULT_OPUS_MODEL === undefined && sub.CLAUDE_CODE_SUBAGENT_MODEL === undefined);

const ant = runEnv("api", { ...anthropicOnly, ANTHROPIC_BASE_URL: "https://stray" });
check("Anthropic key: as before", ant.ANTHROPIC_API_KEY === "sk-ant" && ant.ANTHROPIC_BASE_URL === undefined && ant.ANTHROPIC_AUTH_TOKEN === undefined);

check("slug: opus", openRouterSlug("claude-opus-5-5") === "anthropic/claude-opus-5.5");
check("slug: haiku", openRouterSlug("claude-haiku-5-5") === "anthropic/claude-haiku-5.5");
check("slug: a provider-named id passes through", openRouterSlug("anthropic/claude-opus-5") === "anthropic/claude-opus-5");
check("runModel: subscription keeps Anthropic's id", runModel("claude-opus-5-5", "subscription", both) === "claude-opus-5-5");
check("runModel: Anthropic key keeps Anthropic's id", runModel("claude-opus-5-5", "api", anthropicOnly) === "claude-opus-5-5");
check("runModel: OpenRouter maps", runModel("claude-haiku-5-5", "api", both) === "anthropic/claude-haiku-5.5");
check("runModel: OpenRouter tier override", runModel("claude-opus-5-5", "api", { ...both, TEAM_OPENROUTER_MODEL_QUALITY: "anthropic/claude-opus-5.5[1m]" }) === "anthropic/claude-opus-5.5[1m]");
check("override reaches the default model too", runEnv("api", { ...both, TEAM_OPENROUTER_MODEL_QUALITY: "x/y" }).ANTHROPIC_DEFAULT_OPUS_MODEL === "x/y");

check("sandbox hides the OpenRouter key", hiddenEnv().includes("OPENROUTER_API_KEY"));
for (const k of Object.keys(or).filter((k) => or[k] !== undefined && /^(ANTHROPIC_|CLAUDE_CODE_|OPENROUTER_)/.test(k)))
  check(`approved commands never inherit ${k}`, MODEL_ENV.includes(k));
check("sandbox denies openrouter.ai", isDeniedHost("openrouter.ai"));

if (failed) {
  console.error(`${failed} auth check(s) failed`);
  process.exit(1);
}
console.log("auth: ok");
