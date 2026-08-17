import os from "node:os";
import path from "node:path";
import { REPO_ROOT } from "./config.ts";

/**
 * The permission policy. This is what "guardrailed autonomy" means concretely:
 * ordinary work runs, anything that spends money or reaches outside the repo
 * stops and asks the client in plain English.
 *
 * The agent never runs with permissionMode 'bypassPermissions'. Every decision
 * lands in one of three buckets:
 *
 *   allow — do it, no interruption
 *   ask   — park the run, raise an approval card, wait for the browser
 *   deny  — refuse outright, with a reason the model can act on
 *
 * "deny" is reserved for things no client approval should be able to unlock:
 * reading credentials, writing outside the repo. Everything else that gives us
 * pause is "ask", because a human deciding is better than a rule guessing.
 */

export type Decision =
  | { kind: "allow" }
  | { kind: "deny"; reason: string }
  | { kind: "ask"; title: string; reason: string; estimatedCostUsd?: number };

/** Paths the agent must never read, whatever the client says. */
const SECRET_PATHS = [
  path.join(REPO_ROOT, ".env"),
  path.join(os.homedir(), ".ssh"),
  path.join(os.homedir(), ".claude"),
  path.join(os.homedir(), ".aws"),
  path.join(os.homedir(), ".config", "gh"),
];

/** Resolve a possibly-relative, possibly-~ path against the repo root. */
function resolvePath(p: string): string {
  const expanded = p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p;
  return path.resolve(REPO_ROOT, expanded);
}

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function touchesSecret(p: string): boolean {
  const resolved = resolvePath(p);
  return SECRET_PATHS.some((s) => resolved === s || isInside(resolved, s));
}

/**
 * Bash commands that run without asking. Matched per segment, so a chained
 * command is only allowed when *every* segment is allowed.
 *
 * git is deliberately absent: all history changes go through the checkpointer,
 * never through a model-authored command.
 */
const BASH_ALLOWLIST: RegExp[] = [
  /^uv run (\.\/)?\.cline\/shared\/scripts\/gtm\.py\b/,
  /^(pnpm|npm) (run |--dir website |--dir control-panel )/,
  /^(ls|cat|head|tail|wc|grep|rg|find|file|stat|realpath|basename|dirname)\b/,
  // Existence checks. Observed asking during the first browser session, where
  // `test -f strategy.md` raised an approval card for what is a read-only
  // question the client cannot meaningfully answer.
  /^test\s+-[a-z]\b/,
  /^(pwd|date|echo|true|which)\b/,
  /^mkdir -p\b/,
  /^python3? (\.\/)?\.cline\/(shared|skills)\//,
];

/** Commands that cost real money. These always ask, with the price shown. */
const SPEND_PATTERNS: { re: RegExp; title: string; usd: number }[] = [
  {
    re: /run_audit\.py/,
    title: "Check how AI assistants describe us",
    usd: 3,
  },
  {
    re: /gtm\.py (discover|harvest)\b/,
    title: "Research competitors on the web",
    usd: 0.5,
  },
];

/** Split a shell command into the segments a user would think of as separate commands. */
function segments(command: string): string[] {
  return command
    .split(/\|\||&&|;|\|(?!\|)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Shell features that make static analysis unreliable. Their presence forces an ask. */
const UNANALYZABLE = /\$\(|`|\beval\b|\bsudo\b|\bcurl\b|\bwget\b/;

/**
 * Redirect targets, so a redirect is judged as the path it writes to.
 *
 * Pattern-matching the arrow itself was the first attempt and it was wrong:
 * `2>/dev/null` is the most common idiom in shell and it made every routine
 * `ls` stop and ask. Resolving the target instead keeps `> /tmp/x` an ask while
 * letting the harmless form through.
 */
const REDIRECT = /\d?>>?\s*("[^"]*"|'[^']*'|\S+)/g;

/** Character devices that are writes to nowhere, not writes outside the repo. */
const NULL_SINKS = new Set(["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty"]);

function redirectTargets(command: string): string[] {
  const out: string[] = [];
  for (const m of command.matchAll(REDIRECT)) {
    const target = m[1].replace(/^['"]|['"]$/g, "");
    if (target && !NULL_SINKS.has(target)) out.push(target);
  }
  return out;
}

/**
 * Secret material referenced anywhere in a shell command.
 *
 * The path check above reads structured arguments (`file_path` and friends),
 * which a Bash call does not have — its whole payload is one opaque string.
 * Without this, `cat .env` matched the allowlisted `cat` prefix and would have
 * printed every API key into the chat transcript.
 */
const SECRET_IN_COMMAND =
  /(^|[\s'"=|/])(\.env\b|\.ssh\b|\.aws\b|\.netrc\b|id_rsa\b|id_ed25519\b|credentials\b)/;

/** Bare words in a command that look like filesystem paths worth resolving. */
function pathishArgs(command: string): string[] {
  return command
    .split(/\s+/)
    .slice(1)
    .filter((t) => !t.startsWith("-"))
    .map((t) => t.replace(/^['"]|['"]$/g, ""))
    .filter((t) => t.startsWith("/") || t.startsWith("~") || t.startsWith("."));
}

function bashDecision(command: string): Decision {
  if (SECRET_IN_COMMAND.test(command)) {
    return {
      kind: "deny",
      reason:
        "That command reads credentials, which the console never exposes. Carry on without it.",
    };
  }

  for (const s of SPEND_PATTERNS) {
    if (s.re.test(command)) {
      return {
        kind: "ask",
        title: s.title,
        reason: "This one calls paid services, so it costs money to run.",
        estimatedCostUsd: s.usd,
      };
    }
  }

  if (UNANALYZABLE.test(command)) {
    return {
      kind: "ask",
      title: "Run a command on the server",
      reason: "This command does something I cannot check ahead of time, so I would rather you look at it first.",
    };
  }

  const segs = segments(command);
  const unmatched = segs.filter((seg) => !BASH_ALLOWLIST.some((re) => re.test(seg)));
  if (unmatched.length === 0) {
    // An allowlisted verb still has to stay inside the project. `cat` is
    // routine; `cat /etc/passwd` is not the same request.
    const escaping = [...pathishArgs(command), ...redirectTargets(command)].filter(
      (arg) => !isInside(resolvePath(arg), REPO_ROOT),
    );
    if (escaping.length > 0) {
      return {
        kind: "ask",
        title: "Use a file outside the project",
        reason: `This touches something outside the project folder: ${escaping[0]}`,
      };
    }
    return { kind: "allow" };
  }

  return {
    kind: "ask",
    title: "Run a command on the server",
    reason: `This is not one of the routine commands I run without asking: ${unmatched[0]}`,
  };
}

/** File-touching tools carry their path under one of these keys. */
const PATH_KEYS = ["file_path", "path", "notebook_path"];

function pathFrom(input: Record<string, unknown>): string | null {
  for (const k of PATH_KEYS) {
    const v = input[k];
    if (typeof v === "string" && v.length > 0) return v;
  }
  return null;
}

/**
 * The policy itself. Pure and synchronous so it can be unit-reasoned about;
 * the async waiting for a human happens in session.ts.
 */
export function decide(toolName: string, input: Record<string, unknown>): Decision {
  // Reading credentials is never available, approved or not.
  const target = pathFrom(input);
  if (target && touchesSecret(target)) {
    return {
      kind: "deny",
      reason:
        "That path holds credentials and is off limits to the console. Carry on without it.",
    };
  }

  switch (toolName) {
    case "Read":
    case "Glob":
    case "Grep":
    case "NotebookRead":
    case "WebSearch":
    case "WebFetch":
    case "TodoWrite":
    case "Task":
    case "Skill":
      return { kind: "allow" };

    case "Write":
    case "Edit":
    case "NotebookEdit": {
      if (!target) return { kind: "allow" };
      const resolved = resolvePath(target);
      if (!isInside(resolved, REPO_ROOT)) {
        return {
          kind: "deny",
          reason: `Writing outside the project folder is not allowed (${resolved}). Keep changes inside the project.`,
        };
      }
      return { kind: "allow" };
    }

    case "Bash":
    case "BashOutput": {
      const command = typeof input.command === "string" ? input.command : "";
      if (!command) return { kind: "allow" };
      return bashDecision(command);
    }

    default:
      // Unknown tools ask rather than run. New SDK tools should not silently
      // gain access to a client's repo because we had not heard of them yet.
      return {
        kind: "ask",
        title: `Use ${toolName}`,
        reason: "This is an action I do not have a standing rule for yet.",
      };
  }
}
