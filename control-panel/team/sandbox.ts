import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SandboxSettings } from "@anthropic-ai/claude-agent-sdk";
import { DATA_DIR, REPO_ROOT } from "./config.ts";
import type { Worktree } from "./git.ts";

/**
 * The operating-system sandbox every team run's shell commands run in
 * (Seatbelt on macOS, bubblewrap on Linux). This, not a reading of the command
 * text, is what holds a run to its limits:
 *
 *   writes   the run's worktree, tmp, and the shared caches the scripts fill
 *   reads    everything except the secret files below
 *   network  open, except the hosts that spend money or speak for the company
 *
 * A command the policy has never seen therefore runs, confined, instead of
 * being refused. Paid and sending work goes through the `request_external`
 * tool, which shows the user the exact command and runs it outside the sandbox
 * only after Approve.
 *
 * The network is a denylist rather than an allowlist because `verify --links`,
 * `ledger-add` and the harvest's page fetches reach any site. The list is keyed
 * by the setting that unlocks each vendor, and sandbox.test.ts fails when
 * .env.example gains a key that VENDORS, FREE_READS or NOT_VENDOR does not name.
 */

/**
 * The credentials a skill reads that this environment does not set, by name. A script without
 * its key runs and reports no signal, so the team's start line names them rather than leaving a
 * box that was never given SERPER_API_KEY to look like a quiet market. Never a value.
 */
export function missingCredentials(env: Record<string, string | undefined>): string[] {
  return [...Object.keys(VENDORS), ...FREE_READS]
    .filter((k) => k !== "INDEXNOW" && !MODEL_ENV.includes(k))
    .filter((k) => !(env[k] ?? "").trim())
    .sort();
}

/** Every key in .env.example that reaches a vendor, and the hosts it costs money or speaks on. */
export const VENDORS: Record<string, { hosts: string[]; why: string }> = {
  EXA_API_KEY: { hosts: ["api.exa.ai"], why: "paid search" },
  BRAVE_API_KEY: { hosts: ["api.search.brave.com"], why: "paid search" },
  SERPER_API_KEY: { hosts: ["google.serper.dev"], why: "paid search" },
  X_API_BEARER_TOKEN: { hosts: ["api.x.com", "api.twitter.com"], why: "paid reads and list changes" },
  ANTHROPIC_API_KEY: { hosts: ["api.anthropic.com"], why: "paid model calls" },
  OPENROUTER_API_KEY: { hosts: ["openrouter.ai"], why: "paid model calls" },
  OPENAI_API_KEY: { hosts: ["api.openai.com"], why: "paid model calls" },
  GOOGLE_API_KEY: { hosts: ["generativelanguage.googleapis.com"], why: "paid model calls" },
  PERPLEXITY_API_KEY: { hosts: ["api.perplexity.ai"], why: "paid model calls" },
  PANGRAM_API_KEY: { hosts: ["text.external-api.pangram.com"], why: "paid detection" },
  MANUS_API_KEY: { hosts: ["api.manus.ai"], why: "paid research and enrichment" },
  BUFFER_API_KEY: { hosts: ["api.buffer.com", "api.bufferapp.com"], why: "creates posts" },
  SLACK_WEBHOOK_URL: { hosts: ["hooks.slack.com"], why: "posts to Slack" },
  ATTIO_API_KEY: { hosts: ["api.attio.com"], why: "creates CRM fields and upserts records" },
  // Not a .env key: site_ops.py keeps the IndexNow key in site.json.
  INDEXNOW: { hosts: ["api.indexnow.org", "www.bing.com"], why: "submits URLs to search engines" },
  RESEND_API_KEY: { hosts: ["api.resend.com"], why: "creates and sends email" },
  // lifecycle.py audience: a match spends a credit; the Clay webhook sends a subscriber's email out.
  APOLLO_API_KEY: { hosts: ["api.apollo.io"], why: "paid person enrichment" },
  CLAY_WEBHOOK_URL: { hosts: ["api.clay.com"], why: "sends subscriber emails for paid enrichment" },
  // gtm.py keywords: the login and password are one credential, so both block the same host.
  DATAFORSEO_LOGIN: { hosts: ["api.dataforseo.com"], why: "paid keyword and results data" },
  DATAFORSEO_PASSWORD: { hosts: ["api.dataforseo.com"], why: "paid keyword and results data" },
};

/** Keys that reach a vendor only to read, at no charge. Listed so the test can tell them from a new key nobody classified. */
export const FREE_READS = [
  "REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET", "PLAUSIBLE_API_KEY", "GSC_SERVICE_ACCOUNT_FILE", "BING_WEBMASTER_API_KEY",
  // X writes and paid reads go to api.x.com, blocked under X_API_BEARER_TOKEN.
  "X_CLIENT_ID", "X_CLIENT_SECRET", "X_OAUTH_REFRESH_TOKEN",
  // Our own scoring endpoint.
  "SCORE_API_TOKEN",
  // gtm.py warm-paths reads The Swarm's relationships endpoint, which spends no credits. A write
  // (add-connector) or the credit-charging search would move it to VENDORS, bee.theswarm.com blocked.
  "SWARM_API_KEY",
];

/** Keys that hold no credential for an outside service: settings, model names, local ports, our own tokens. */
export const NOT_VENDOR = [
  "ANTHROPIC_MODEL", "BLENDER_BIN", "COMPANY_SLUG", "COMPANY_WEBSITE", "CONSOLE_HOST",
  "CONTROL_DB_PATH", "CONTROL_PANEL_TOKEN", "ENRICH_PROFILE", "ENRICH_REUSE_DAYS", "ENRICH_TIMEOUT",
  "GEO_AUDIT_TARGET_DOMAIN", "GOOGLE_MODEL", "HYPERFRAMES_NO_TELEMETRY", "HYPERFRAMES_SKIP_SKILLS",
  "MANUS_AGENT_PROFILE", "MANUS_TIMEOUT", "MKT_AGENTS_GIT_EMAIL", "MKT_AGENTS_ROOT", "OPENAI_MODEL", "PERPLEXITY_MODEL",
  "AUDIENCE_ENRICH_DAILY_CAP", "PERSON_ENRICH_PROVIDER", "PIPELINE_BRANCH", "PIPELINE_GIT_REMOTE", "PLAUSIBLE_GOAL", "PLAUSIBLE_SITE_ID", "SCORE_PORT",
  "SIGNAL_PROFILE", "SIGNAL_TIMEOUT", "SKIP_CHANNELS", "TEAM_DATA_DIR", "TEAM_DOCS_DIR", "TEAM_EFFORT_MECHANICAL", "TEAM_EFFORT_QUALITY", "TEAM_HARNESS", "TEAM_MODEL_MECHANICAL", "TEAM_MODEL_OPUS", "TEAM_MODEL_QUALITY", "TEAM_OPENROUTER_MODEL_MECHANICAL", "TEAM_OPENROUTER_MODEL_QUALITY", "TEAM_PUBLISH",
  "TEAM_IDLE_COMPACT", "TEAM_IDLE_COMPACT_MS", "TEAM_IDLE_COMPACT_TOKENS", "TEAM_INBOX_DIR", "TEAM_SIMULATE_CREDIT_OUT", "TEAM_SIMULATE_USAGE_LIMIT", "TEAM_STATUS_DIR", "WIKI_JUDGE_MODEL", "X_LIST_IDS", "X_OAUTH_REDIRECT", "X_SEARCH",
  // The runtime's own credentials, hidden from every command by MODEL_ENV below.
  "CLAUDE_CODE_OAUTH_TOKEN", "SLACK_APP_TOKEN", "SLACK_BOT_TOKEN",
];

/** Never readable by a shell command: they hold credentials no script needs. */
const SECRET_FILES = [".env", ".ssh", ".aws", ".config/gh", ".netrc", ".claude", ".config/claude", ".docker", ".kube", ".gnupg"];

/**
 * The runtime's own credentials. The run process needs a model one; no script needs any, approved or not.
 */
export const MODEL_ENV = ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENROUTER_API_KEY", "SLACK_BOT_TOKEN", "SLACK_APP_TOKEN", "CONTROL_PANEL_TOKEN",
  // The OpenRouter route's routing keys (auth.ts). A script that calls Claude itself (gtm.py) honours
  // ANTHROPIC_BASE_URL, so an approved command that inherited it would send the real key to OpenRouter.
  "ANTHROPIC_BASE_URL", "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL", "ANTHROPIC_DEFAULT_HAIKU_MODEL", "CLAUDE_CODE_SUBAGENT_MODEL"];

/**
 * The uv cache sandboxed commands use. It is kept apart from the user's own
 * cache (~/.cache/uv), which approved commands use outside the sandbox: a
 * package a run planted here can never reach a command that holds the keys.
 */
export const SANDBOX_UV_CACHE = process.env.TEAM_DATA_DIR
  ? path.join(DATA_DIR, "sandbox-uv-cache")
  : path.join(REPO_ROOT, ".cache", "team-sandbox-uv");

/**
 * Where the cache lived before 2026-11-22: control-panel/data/team/, inside the console's
 * Turbopack root. server/paths.ts names data/team, so the console build walked the cache too; at
 * 1.1 GB it exhausted the server's memory, and on a Mac its uv symlinks crash the build. The
 * cache sits at the repo root now, outside that root, and the old one is removed.
 */
export function dropOldUvCache(): void {
  if (process.env.TEAM_DATA_DIR) return;
  fs.rmSync(path.join(DATA_DIR, "sandbox-uv-cache"), { recursive: true, force: true });
}

/**
 * The query's environment: the run's, with uv pointed at the sandbox's own cache. TEAM_SANDBOX
 * tells gtm.py that a vendor key it cannot see is hidden, not unset, so a run never reports a key
 * missing from .env when it is only hidden here. An approved command never gets this environment.
 */
export function sandboxEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return { ...env, UV_CACHE_DIR: SANDBOX_UV_CACHE, TEAM_SANDBOX: "1" };
}

/**
 * Hidden from every sandboxed command. The runtime's own credentials, which no
 * script needs, and every vendor key, which is useless behind the host block
 * and would otherwise be one hostname trick away from use.
 */
export function hiddenEnv(): string[] {
  return [...MODEL_ENV, ...Object.keys(VENDORS).filter((k) => k !== "INDEXNOW")];
}

export function deniedHosts(): string[] {
  return [...new Set(Object.values(VENDORS).flatMap((v) => v.hosts))].sort();
}

/** True for a host the sandbox refuses, including its subdomains. */
export function isDeniedHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return deniedHosts().some((d) => h === d || h.endsWith(`.${d}`));
}

/**
 * `readOnly` is the ops review step: it may run the gates, which fill the
 * shared caches, but it writes nothing in the worktree.
 */
export function sandboxFor(wt: Worktree, readOnly = false): SandboxSettings {
  const home = os.homedir();
  // bubblewrap can make writable only a path that exists. On a fresh box nothing has made the
  // cache yet, so it stayed read-only and every uv run failed with "Failed to initialize cache".
  fs.mkdirSync(SANDBOX_UV_CACHE, { recursive: true });
  // A link in the worktree points at the shared checkout, where the sandbox
  // sees the real path. Writes through the cache and work-dir links have to
  // be allowed there; node_modules and .env stay read-only or unreadable, and so
  // does a website/ link: a site kept in its own repository is never changed here.
  const linkedWritable = wt.linked.filter((rel) => rel !== ".env" && rel !== "website" && !rel.endsWith("node_modules")).map((rel) => path.join(REPO_ROOT, rel));
  return {
    enabled: true,
    failIfUnavailable: true,
    autoAllowBashIfSandboxed: true,
    allowUnsandboxedCommands: false,
    filesystem: {
      allowWrite: [
        ...(readOnly ? [] : [wt.dir]),
        ...linkedWritable,
        os.tmpdir(),
        SANDBOX_UV_CACHE,
      ],
      // The runtime runs git. The repository's object store and refs sit outside
      // the worktree, so a model-issued commit or branch fails here.
      denyWrite: [path.join(REPO_ROOT, ".git")],
      // /etc/mkt-agents holds the console's proof file: a run that read it could speak on the
      // Team page under any login (deploy/write-site.sh).
      denyRead: [...SECRET_FILES.map((f) => path.join(home, f)), path.join(REPO_ROOT, ".env"), path.join(wt.dir, ".env"), "/etc/mkt-agents"],
    },
    network: { deniedDomains: deniedHosts() },
    credentials: { envVars: hiddenEnv().map((name) => ({ name, mode: "deny" as const })) },
  } as SandboxSettings;
}
