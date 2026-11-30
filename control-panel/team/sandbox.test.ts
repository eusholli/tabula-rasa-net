import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REPO_ROOT } from "./config.ts";
import { deniedHosts, FREE_READS, isDeniedHost, missingCredentials, NOT_VENDOR, SANDBOX_UV_CACHE, sandboxEnv, sandboxFor, VENDORS } from "./sandbox.ts";

/**
 * The sandbox's contract, without a model. Whether the operating system honours
 * it is sandbox-probe.ts's job; this checks that the settings say what we mean.
 *
 *   npm test
 */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

// A new vendor key cannot slip in unclassified: each one is blocked, free, or not a vendor.
const example = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
const keys = [...new Set([...example.matchAll(/^#? ?([A-Z][A-Z0-9_]{2,})=/gm)].map((m) => m[1]))];
const known = new Set([...Object.keys(VENDORS), ...FREE_READS, ...NOT_VENDOR]);
for (const k of keys) check(`.env.example key ${k} is classified in sandbox.ts`, known.has(k));
check(".env.example parsed", keys.length > 20, String(keys.length));

for (const h of ["api.exa.ai", "API.EXA.AI", "hooks.slack.com", "api.buffer.com", "api.resend.com", "api.attio.com", "eu.api.x.com"]) {
  check(`${h} is denied`, isDeniedHost(h));
}
for (const h of ["example.com", "hn.algolia.com", "www.reddit.com", "plausible.io", "pypi.org", "exa.ai.example.com"]) {
  check(`${h} is open`, !isDeniedHost(h));
}

const wt = { dir: path.join(os.tmpdir(), "wt-run"), branch: "team/x/r", base: "0", linked: [".env", "research/.cache", "website", "website/node_modules", "research/acme/radar/work"] };
const s = sandboxFor(wt);
const fsRules = s.filesystem!;
check("enabled and fails closed", s.enabled === true && s.failIfUnavailable === true && s.allowUnsandboxedCommands === false);
check("worktree writable", fsRules.allowWrite!.includes(wt.dir));
check("cache link writable at its target", fsRules.allowWrite!.includes(path.join(REPO_ROOT, "research/.cache")));
check("work dir link writable at its target", fsRules.allowWrite!.includes(path.join(REPO_ROOT, "research/acme/radar/work")));
check("node_modules not writable", !fsRules.allowWrite!.some((p) => p.endsWith("node_modules")));
check("linked site not writable", !fsRules.allowWrite!.includes(path.join(REPO_ROOT, "website")));
check(".env not writable", !fsRules.allowWrite!.some((p) => p.endsWith(".env")));
check("shared .env unreadable", fsRules.denyRead!.includes(path.join(REPO_ROOT, ".env")));
check("ssh unreadable", fsRules.denyRead!.includes(path.join(os.homedir(), ".ssh")));
check("console proof unreadable", fsRules.denyRead!.includes("/etc/mkt-agents"));
check("git store unwritable", fsRules.denyWrite!.includes(path.join(REPO_ROOT, ".git")));
check("every vendor host denied", deniedHosts().every((h) => s.network!.deniedDomains!.includes(h)));
const hidden = (s.credentials!.envVars ?? []).map((e) => (e as { name: string }).name);
// gtm.py reads TEAM_SANDBOX to say a vendor key is hidden here, not missing from .env.
check("a sandboxed command is marked as one", sandboxEnv({ A: "1" }).TEAM_SANDBOX === "1" && sandboxEnv({ A: "1" }).A === "1");
check("sandbox uv cache is its own", fsRules.allowWrite!.includes(SANDBOX_UV_CACHE) && !fsRules.allowWrite!.some((p) => p.startsWith(path.join(os.homedir(), ".cache"))));
for (const k of ["CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "SLACK_BOT_TOKEN", "CONTROL_PANEL_TOKEN", "EXA_API_KEY", "BUFFER_API_KEY", "RESEND_API_KEY", "ATTIO_API_KEY"]) check(`${k} hidden from commands`, hidden.includes(k));
check("review cannot write the worktree", !sandboxFor(wt, true).filesystem!.allowWrite!.includes(wt.dir));

const gone = missingCredentials({ SERPER_API_KEY: "x", PLAUSIBLE_API_KEY: "  ", ANTHROPIC_API_KEY: "" });
check("missing credentials named", gone.includes("PLAUSIBLE_API_KEY") && !gone.includes("SERPER_API_KEY"), gone.join(","));
check("runtime and non-key entries left out", !gone.includes("ANTHROPIC_API_KEY") && !gone.includes("INDEXNOW"));

console.log(failed ? `sandbox: ${failed} failed` : "sandbox: all pass");
if (failed) process.exit(1);
