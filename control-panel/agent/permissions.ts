import os from "node:os";
import path from "node:path";
import { REPO_ROOT } from "./config.ts";

/**
 * The permission policy for the strategy console.
 *
 * The console is a conversation, not a worker. A participant comes here to ask
 * what the strategy says and why, to argue with it, and to offer evidence. They
 * do not come here to run the repo, and several of them may be talking at once
 * on different machines, so nothing said in this lane may change a file.
 *
 * That is enforced here rather than asked for in a prompt. This module is layer
 * one, and it is absolute: a PreToolUse hook deny resolves before canUseTool
 * runs and is unaffected by permission mode, so nothing downstream can unlock
 * what this refuses.
 *
 *   allow — do it, no interruption
 *   deny  — refuse outright, with a reason the model can act on
 *   ask    — hand to layer two
 *
 * Layer two is `permissionMode: "auto"` in session.ts: a model classifier
 * settles the leftovers so routine server work never interrupts a participant
 * with a question they cannot meaningfully answer. `canUseTool` stays wired as
 * the escalation surface for whatever the classifier declines to settle, which
 * should be rare. If a card starts appearing often, the case belongs here, not
 * in a wider mode.
 *
 * Writes are the sharpest change from the general-purpose console this replaces.
 * There is no write tool at all: the server writes the one file a conversation
 * produces (transcript.ts), so the model needs none and gets none.
 */

export type Decision =
  | { kind: "allow" }
  | { kind: "deny"; reason: string }
  | { kind: "ask"; title: string; reason: string; estimatedCostUsd?: number };

/** Paths the agent must never read, whatever anyone says. */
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
 * Read-only shell that runs without asking. Matched per segment, so a chained
 * command is only allowed when *every* segment is allowed.
 *
 * Narrower than the general console's list. `mkdir -p`, `npm run` and the
 * skill scripts are gone: none of them belong in a read-only conversation, and
 * leaving them in leaves a way to produce side effects the transcript would not
 * record. `gtm.py` is limited to `verify`, so the console can check whether a
 * claim passes the gate without being able to run anything that spends money.
 */
const BASH_ALLOWLIST: RegExp[] = [
  /^uv run (\.\/)?\.cline\/shared\/scripts\/gtm\.py verify\b/,
  /^(ls|cat|head|tail|wc|grep|rg|find|file|stat|realpath|basename|dirname)\b/,
  // Existence checks. Observed asking during the first browser session, where
  // `test -f strategy.md` raised an approval card for what is a read-only
  // question the participant cannot meaningfully answer.
  /^test\s+-[a-z]\b/,
  /^(pwd|date|echo|true|which)\b/,
];

/**
 * git is the server's own business now.
 *
 * The transcript is committed by git.ts, on a ref named for the session, using
 * plumbing that never moves the working tree. A model-authored git command
 * could move those refs, stage the operator's work, or check out a branch under
 * a live session. None of that is worth a conversational convenience, so git is
 * denied outright rather than left to a classifier.
 */
const GIT_COMMAND = /(^|[\s;|&])git\b/;

/**
 * Shell verbs that change the filesystem or the machine.
 *
 * The write tools are already denied, so leaving these to the classifier would
 * mean the guarantee holds for `Edit` and not for `sed -i`. Same rule, stated in
 * the one other language that can reach a file.
 *
 * Matched against a segment's head verb rather than anywhere in the string, so
 * `grep -rn npm .` stays a read of the repo instead of being mistaken for a
 * package install.
 */
const MUTATORS = new Set([
  "rm", "rmdir", "mv", "cp", "mkdir", "touch", "tee", "truncate", "dd", "ln",
  "chmod", "chown", "install", "patch", "kill", "pkill", "systemctl", "launchctl",
  "npm", "pnpm", "yarn", "npx", "pip", "pip3", "apt", "apt-get", "brew", "docker",
]);

/** The verb a segment actually runs, past `sudo` and `VAR=value` prefixes. */
function headVerb(segment: string): string {
  for (const token of segment.split(/\s+/)) {
    if (!token) continue;
    if (token === "sudo" || /^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) continue;
    return path.basename(token);
  }
  return "";
}

/** `sed -i` and `uv add` write; their bare forms do not. */
function isMutating(segment: string): boolean {
  const verb = headVerb(segment);
  if (MUTATORS.has(verb)) return true;
  if (verb === "sed") return /\s-[a-z]*i\b|--in-place\b/.test(segment);
  if (verb === "uv") return /^\s*uv\s+(add|remove|pip|sync|lock)\b/.test(segment);
  return false;
}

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
 * The path check below reads structured arguments (`file_path` and friends),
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

  if (GIT_COMMAND.test(command)) {
    return {
      kind: "deny",
      reason:
        "The console does not run git. This conversation is recorded and committed for you, on its own branch, by the server. Carry on without it.",
    };
  }

  // A write that dodges the missing write tool by going through the shell.
  const writingTargets = redirectTargets(command);
  if (writingTargets.length > 0) {
    return {
      kind: "deny",
      reason: `Writing files is not something this console does (${writingTargets[0]}). Say what you would change and why instead; the strategy session decides.`,
    };
  }

  const segs = segments(command);
  const mutating = segs.find(isMutating);
  if (mutating) {
    return {
      kind: "deny",
      reason: `That command changes the machine (${headVerb(mutating)}), which the console never does. ${NO_WRITES}`,
    };
  }

  if (UNANALYZABLE.test(command)) {
    return {
      kind: "ask",
      title: "Run a command on the server",
      reason: "This command does something I cannot check ahead of time.",
    };
  }

  const unmatched = segs.filter((seg) => !BASH_ALLOWLIST.some((re) => re.test(seg)));
  if (unmatched.length === 0) {
    // An allowlisted verb still has to stay inside the project. `cat` is
    // routine; `cat /etc/passwd` is not the same request.
    const escaping = pathishArgs(command).filter(
      (arg) => !isInside(resolvePath(arg), REPO_ROOT),
    );
    if (escaping.length > 0) {
      return {
        kind: "deny",
        reason: `That is outside the project folder (${escaping[0]}), which the console does not read.`,
      };
    }
    return { kind: "allow" };
  }

  return {
    kind: "ask",
    title: "Run a command on the server",
    reason: `This is not one of the read-only commands I run without asking: ${unmatched[0]}`,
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

/** The sentence handed back to the model whenever it reaches for a write tool. */
const NO_WRITES =
  "This console never changes files. Describe the change you would make and the evidence for it; the strategy session decides whether it lands. Your suggestion is recorded either way.";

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
    case "Skill":
      return { kind: "allow" };

    case "Write":
    case "Edit":
    case "NotebookEdit":
      return { kind: "deny", reason: NO_WRITES };

    case "Bash":
    case "BashOutput": {
      const command = typeof input.command === "string" ? input.command : "";
      if (!command) return { kind: "allow" };
      return bashDecision(command);
    }

    default:
      // Unknown tools go to the classifier rather than running blind. A new SDK
      // tool should not silently gain access to a repo because we had not heard
      // of it yet, and it should not interrupt a participant either.
      return {
        kind: "ask",
        title: `Use ${toolName}`,
        reason: "This is an action I do not have a standing rule for yet.",
      };
  }
}
