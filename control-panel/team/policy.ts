import os from "node:os";
import path from "node:path";

/**
 * The permission policy for team runs.
 *
 * The console's policy (../agent/permissions.ts) makes the model unable to
 * write. A team agent has to write, so this policy draws three different lines:
 *
 *   1. Where. Every write lands inside the run's own git worktree. The shared
 *      checkout, the operator's files and the rest of the machine are refused.
 *      The Write and Edit tools are held tighter still, to the paths the agent's
 *      card says it owns, so an agent learns at once that another agent's file
 *      is not its to change. Shell writes elsewhere in the worktree are allowed
 *      because scripts write scratch files, but the runtime commits only owned
 *      paths, so those never leave the run.
 *   2. Git. The runtime owns every git operation: the worktree, the commit, the
 *      merge after Approve. A model-issued git command is refused outright.
 *   3. The world outside the repo. Anything that spends money, sends, posts or
 *      creates something in a vendor tool is Class C. It comes back as
 *      `approve`, and runner.ts holds the call inside the PreToolUse hook until
 *      the user presses a button in Slack.
 *
 * Point 3 is why `approve` is its own kind rather than the console's `ask`. Under
 * `permissionMode: "auto"` an `ask` goes to a model classifier, which would
 * usually let a Buffer push through without a person seeing it. An `approve` is
 * never returned to the SDK as `ask`: the hook waits for the human and answers
 * `allow` or `deny` itself. `ask` remains for routine commands the policy has no
 * rule for, which the classifier may settle.
 *
 * Pure and synchronous, like the console's, so policy.test.ts runs the whole
 * table without a model.
 */

export type Decision =
  | { kind: "allow" }
  | { kind: "deny"; reason: string }
  | { kind: "approve"; title: string; reason: string }
  | { kind: "ask"; reason: string };

export interface PolicyContext {
  /** Absolute path of the run's worktree, the cwd of the query. */
  worktree: string;
  /** Absolute path of the shared checkout. Readable, never writable. */
  sharedRoot: string;
  /** Repo-relative owned paths from the agent card; a trailing "/" marks a directory. */
  owns: string[];
  /** Owner by path prefix, so a refusal can name who to ask. */
  owners?: { path: string; agent: string }[];
  /** Files every agent may append to: the Source and Assumption Ledgers. */
  shared?: string[];
  /** For the review step: no writes at all. */
  readOnly?: boolean;
}

const HOME = os.homedir();
const TMP = [os.tmpdir(), "/tmp", "/private/tmp"].map((p) => path.resolve(p));

function secretPaths(ctx: PolicyContext): string[] {
  return [
    path.join(ctx.worktree, ".env"),
    path.join(ctx.sharedRoot, ".env"),
    path.join(HOME, ".ssh"),
    path.join(HOME, ".claude"),
    path.join(HOME, ".aws"),
    path.join(HOME, ".config", "gh"),
    path.join(HOME, ".netrc"),
  ];
}

function resolveIn(ctx: PolicyContext, p: string): string {
  const expanded = p.startsWith("~") ? path.join(HOME, p.slice(1)) : p;
  return path.resolve(ctx.worktree, expanded);
}

export function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function inTmp(abs: string): boolean {
  return TMP.some((t) => isInside(abs, t));
}

/**
 * How specifically an owned pattern matches a path, or -1. A trailing "/" marks
 * a directory and covers everything under it; "*" stands for one path segment,
 * so `research/content/<star>/findings.md` names one file in every dated folder.
 * The longer pattern is the more specific one.
 */
export function matchLen(rel: string, pattern: string): number {
  const norm = rel.replace(/\\/g, "/");
  const dir = pattern.endsWith("/");
  const body = (dir ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^/]+");
  const re = new RegExp(dir ? `^${body}(/.*)?$` : `^${body}$`);
  return re.test(norm) ? pattern.length : -1;
}

/**
 * True when the path is this agent's to write: one of its patterns matches, and
 * no other agent holds a more specific one. `content` owns research/content/,
 * but intel's research/content/<star>/findings.md is narrower, so the findings
 * file is intel's.
 */
export function isOwned(rel: string, owns: string[], others: string[] = []): boolean {
  const mine = Math.max(-1, ...owns.map((o) => matchLen(rel, o)));
  if (mine < 0) return false;
  return others.every((o) => owns.includes(o) || matchLen(rel, o) <= mine);
}

/** The most specific owner of a path, so a refusal can name who to ask. */
function ownerOf(ctx: PolicyContext, rel: string): string | null {
  let best: { agent: string; len: number } | null = null;
  for (const o of ctx.owners ?? []) {
    const len = matchLen(rel, o.path);
    if (len >= 0 && (!best || len > best.len)) best = { agent: o.agent, len };
  }
  return best?.agent ?? null;
}

/** Writable by this run: owned, or a shared register any agent appends to. */
export function mayWrite(ctx: PolicyContext, rel: string): boolean {
  const others = (ctx.owners ?? []).map((o) => o.path);
  return isOwned(rel, ctx.owns, others) || (ctx.shared ?? []).some((p) => matchLen(rel, p) >= 0);
}

// ---- shell ---------------------------------------------------------------

const GIT_COMMAND = /(^|[\s;|&(])git\b/;

const SECRET_IN_COMMAND =
  /(^|[\s'"=|/${])(\.env\b|\.ssh\b|\.aws\b|\.netrc\b|id_rsa\b|id_ed25519\b|credentials\b|CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY)/;

/** Verbs that change the machine rather than the worktree. Never available. */
const MACHINE_VERBS = new Set([
  "sudo", "kill", "pkill", "killall", "systemctl", "launchctl", "crontab", "docker", "brew",
  "apt", "apt-get", "chown", "ssh", "scp", "rsync", "gh", "vercel", "open", "osascript",
]);

/** Verbs that write files. Allowed when every path they name is inside the worktree. */
const FILE_WRITERS = new Set(["rm", "rmdir", "mv", "cp", "mkdir", "touch", "tee", "truncate", "ln", "chmod", "patch"]);

const READ_VERBS =
  /^(ls|cat|head|tail|wc|grep|rg|find|file|stat|realpath|basename|dirname|pwd|date|echo|true|which|test|diff|sort|uniq|cut|tr|jq|sed|awk)\b/;

/**
 * Commands with effects outside the repo. Each is Class C (agent-team.md): it
 * spends, sends, posts or creates something in a vendor tool. Matched against
 * the whole segment. Add a script here in the same change that adds it to a
 * skill, with a test case in policy.test.ts.
 */
const EXTERNAL: { re: RegExp; title: string }[] = [
  { re: /gtm\.py\s+harvest\b/, title: "Run a paid competitor harvest" },
  { re: /gtm\.py\s+deep-research\b.*--go\b/, title: "Commission a paid deep-research brief" },
  { re: /gtm\.py\s+x-list\b/, title: "Change an X list" },
  { re: /gtm\.py\s+signal-run\b/, title: "Run account signals (spends API credits)" },
  { re: /gtm\.py\s+enrich\b/, title: "Enrich accounts (spends API credits)" },
  { re: /gtm\.py\s+pipeline-digest\b.*--slack\b/, title: "Post the pipeline digest to Slack" },
  { re: /gtm\.py\s+pipeline-pull\b.*--publish\b/, title: "Publish pipeline counts" },
  { re: /gtm\.py\s+score-serve\b/, title: "Start the live scoring endpoint" },
  { re: /run_audit\.py\b(?!.*(--summarize|--plan-only|--calibrate-sheet))/, title: "Run the paid geo-audit sweep" },
  { re: /social_ops\.py\s+(push|run|init)\b(?!.*--dry-run)/, title: "Create drafts in Buffer" },
  { re: /site_ops\.py\s+(indexnow|init)\b/, title: "Notify search engines or register the site" },
  { re: /lifecycle\.py\s+(push|send|create|schedule)\b/, title: "Create or send email in the ESP" },
  { re: /paid_media\.py\s+(push|create|enable|launch|budget)\b/, title: "Create a campaign or change spend" },
];

/** Inline code an interpreter would run. It can do anything, so a person looks at it. */
const INLINE_CODE = /^(python3?|node|ruby|perl|bash|sh|zsh|deno|bun)\s+(-c|-e|--eval)\b|^uv\s+run\s+(python3?\s+)?-c\b/;

/** Package installs change the environment every later run shares. */
const INSTALL =
  /^(npm|pnpm|yarn)\s+(i|install|ci|add|remove|uninstall|update|upgrade)\b|^npx\b|^(pip3?|pipx)\b|^uv\s+(add|remove|pip|sync|lock|tool)\b/;

const NETWORK_VERBS = /^(curl|wget|nc|ncat|telnet|ftp)\b/;

function headVerb(segment: string): string {
  for (const token of segment.split(/\s+/)) {
    if (!token) continue;
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) continue;
    return path.basename(token);
  }
  return "";
}

/** Split on unquoted `&&`, `||`, `;`, `|` and newlines. A `|` inside quotes is a regex, not a pipe. */
function segments(command: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === "\\" && quote === '"' && i + 1 < command.length) {
        cur += c + command[++i];
        continue;
      }
      if (c === quote) quote = null;
      cur += c;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      cur += c;
      continue;
    }
    if (c === ";" || c === "\n" || c === "|" || (c === "&" && command[i + 1] === "&")) {
      if (c === "&" || (c === "|" && command[i + 1] === "|")) i++;
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

const REDIRECT = /\d?>>?\s*("[^"]*"|'[^']*'|[^\s;|&]+)/g;
const NULL_SINKS = new Set(["/dev/null", "/dev/stdout", "/dev/stderr", "/dev/tty"]);

function redirectTargets(command: string): string[] {
  const out: string[] = [];
  for (const m of command.matchAll(REDIRECT)) {
    const target = m[1].replace(/^['"]|['"]$/g, "");
    if (target && !target.startsWith("&") && !NULL_SINKS.has(target)) out.push(target);
  }
  return out;
}

function pathishArgs(segment: string): string[] {
  return segment
    .split(/\s+/)
    .slice(1)
    .filter((t) => !t.startsWith("-"))
    .map((t) => t.replace(/^['"]|['"]$/g, ""))
    .filter((t) => t.startsWith("/") || t.startsWith("~") || t.startsWith(".") || t.includes("/"));
}

const ASSIGNMENT = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=("[^"]*"|'[^']*'|\S*)$/;

/**
 * Substitute the shell variables the command sets itself. The skills write
 * `G=".cline/shared/scripts/gtm.py"` and then `uv run $G verify`, so the rules
 * below have to see the script path, not `$G`. A variable set outside the
 * command stays as written and falls to the classifier.
 */
export function expandVars(command: string): string {
  const vars = new Map<string, string>();
  for (const seg of segments(command)) {
    const m = seg.match(ASSIGNMENT);
    if (m) vars.set(m[1], m[2].replace(/^['"]|['"]$/g, ""));
  }
  if (vars.size === 0) return command;
  return command.replace(/"?\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?"?/g, (whole, name: string) => vars.get(name) ?? whole);
}

const HEREDOC = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*\n([\s\S]*?)\n\s*\2\s*(?=\n|$)/g;
const INTERPRETER = /^(python3?|node|ruby|perl|bash|sh|zsh|deno|bun|uv\s+run\s+(--\S+\s+)*python3?)\b/;

/**
 * Take heredoc bodies out of a command. A body is data, not commands: the
 * words `gtm.py harvest` written into a findings file must not read as a
 * harvest. A body fed to an interpreter is code, returned so it can be shown.
 */
export function splitHeredocs(command: string): { command: string; code: string[] } {
  const code: string[] = [];
  const stripped = command.replace(HEREDOC, (whole, _q, _tag, body: string, offset: number) => {
    const line = command.slice(command.lastIndexOf("\n", offset) + 1, offset);
    const seg = segments(line).at(-1) ?? "";
    if (INTERPRETER.test(seg.replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*/, ""))) code.push(body);
    return "";
  });
  return { command: stripped, code };
}

function bashDecision(ctx: PolicyContext, full: string): Decision {
  const { command: original, code } = splitHeredocs(full);
  if (SECRET_IN_COMMAND.test(full)) {
    return { kind: "deny", reason: "That command reaches for credentials, which team runs never read. Carry on without it." };
  }
  if (code.length > 0) {
    if (ctx.readOnly) return { kind: "deny", reason: "A review run only reads." };
    return { kind: "approve", title: "Run inline code", reason: `Inline code can do anything, so a person checks it first:\n${code.join("\n---\n").slice(0, 1200)}` };
  }
  const command = expandVars(original);
  if (SECRET_IN_COMMAND.test(original) || SECRET_IN_COMMAND.test(command)) {
    return { kind: "deny", reason: "That command reaches for credentials, which team runs never read. Carry on without it." };
  }
  if (GIT_COMMAND.test(command)) {
    return {
      kind: "deny",
      reason:
        "The runtime runs git for you: it made this worktree and it commits your owned files when the run ends. Do not run git; finish the work and stop.",
    };
  }

  for (const target of redirectTargets(command)) {
    const abs = resolveIn(ctx, target);
    if (ctx.readOnly || !(isInside(abs, ctx.worktree) || inTmp(abs))) {
      return { kind: "deny", reason: `Writing ${target} is outside this run's worktree, which is the only place a team run writes.` };
    }
  }

  const segs = segments(command);
  // Where each segment runs. A run may move around inside its worktree, and
  // every relative path below is read from the directory it was moved to.
  const cwds: string[] = [];
  let cwd = ctx.worktree;
  for (const seg of segs) {
    cwds.push(cwd);
    const verb = headVerb(seg);
    if (verb === "cd" || verb === "pushd") {
      const to = seg.split(/\s+/)[1]?.replace(/^['"]|['"]$/g, "");
      const abs = to ? path.resolve(cwd, to.startsWith("~") ? path.join(HOME, to.slice(1)) : to) : "";
      if (!abs || !(isInside(abs, ctx.worktree) || inTmp(abs))) {
        return { kind: "deny", reason: `Stay in this run's worktree (${ctx.worktree}), which is already the working directory. Run the command from there with repo-relative paths.` };
      }
      cwd = abs;
    }
  }
  for (const seg of segs) {
    const verb = headVerb(seg);
    if (MACHINE_VERBS.has(verb)) {
      return { kind: "deny", reason: `\`${verb}\` changes the machine or reaches outside the repo, which no team run does.` };
    }
    if (INSTALL.test(seg)) {
      return { kind: "deny", reason: "Installing packages changes the environment every run shares. Say what is missing in your summary instead." };
    }
    if (NETWORK_VERBS.test(seg)) {
      return { kind: "deny", reason: "Use WebFetch for a page, or the skill's script for an API. Raw network tools are not available to team runs." };
    }
  }

  for (const seg of segs) {
    for (const e of EXTERNAL) {
      if (e.re.test(seg)) {
        if (ctx.readOnly) return { kind: "deny", reason: "A review run only reads." };
        return { kind: "approve", title: e.title, reason: `This acts outside the repo: ${seg}` };
      }
    }
    if (INLINE_CODE.test(seg)) {
      if (ctx.readOnly) return { kind: "deny", reason: "A review run only reads." };
      return { kind: "approve", title: "Run inline code", reason: `Inline code can do anything, so a person checks it first: ${seg.slice(0, 300)}` };
    }
  }

  for (const [i, seg] of segs.entries()) {
    const verb = headVerb(seg);
    const writes = FILE_WRITERS.has(verb) || (verb === "sed" && /\s-[a-z]*i\b|--in-place\b/.test(seg));
    for (const arg of pathishArgs(seg)) {
      const abs = path.resolve(cwds[i], arg.startsWith("~") ? path.join(HOME, arg.slice(1)) : arg);
      const readable = isInside(abs, ctx.worktree) || isInside(abs, ctx.sharedRoot) || inTmp(abs);
      if (!readable) return { kind: "deny", reason: `${arg} is outside the project, which team runs do not touch.` };
      if (writes && (ctx.readOnly || !(isInside(abs, ctx.worktree) || inTmp(abs)))) {
        return { kind: "deny", reason: `${arg} is outside this run's worktree, which is the only place a team run writes.` };
      }
    }
    if (writes && ctx.readOnly) return { kind: "deny", reason: "A review run only reads." };
  }

  const unmatched = segs.filter((seg) => {
    const verb = headVerb(seg);
    if (READ_VERBS.test(seg) || FILE_WRITERS.has(verb)) return false;
    if (verb === "cd" || verb === "pushd" || verb === "popd" || ASSIGNMENT.test(seg)) return false;
    if (/^uv\s+run\s+(\.\/)?(\.cline\/|website\/|control-panel\/)?\S*\.py\b/.test(seg)) return false;
    if (/^(npm\s+run|npm\s+test)\b/.test(seg)) return false;
    return true;
  });
  if (unmatched.length === 0) return { kind: "allow" };
  return { kind: "ask", reason: `No standing rule for: ${unmatched[0].slice(0, 200)}` };
}

// ---- tools ---------------------------------------------------------------

const PATH_KEYS = ["file_path", "path", "notebook_path"];

function pathFrom(input: Record<string, unknown>): string | null {
  for (const k of PATH_KEYS) {
    const v = input[k];
    if (typeof v === "string" && v.length > 0) return v;
  }
  return null;
}

export function decide(ctx: PolicyContext, toolName: string, input: Record<string, unknown>): Decision {
  const target = pathFrom(input);
  if (target) {
    const abs = resolveIn(ctx, target);
    if (secretPaths(ctx).some((s) => abs === s || isInside(abs, s))) {
      return { kind: "deny", reason: "That path holds credentials and is off limits to team runs." };
    }
  }

  switch (toolName) {
    case "Read":
    case "Glob":
    case "Grep":
    case "NotebookRead": {
      if (!target) return { kind: "allow" };
      const abs = resolveIn(ctx, target);
      if (isInside(abs, ctx.worktree) || isInside(abs, ctx.sharedRoot) || inTmp(abs)) return { kind: "allow" };
      return { kind: "deny", reason: `${target} is outside the project, which team runs do not read.` };
    }

    case "WebSearch":
    case "WebFetch":
    case "TodoWrite":
    case "Skill":
    case "ToolSearch":
    case "Task":
    case "Agent":
    case "TaskOutput":
    case "BashOutput":
    case "KillShell":
      return { kind: "allow" };

    case "Write":
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit": {
      if (ctx.readOnly) return { kind: "deny", reason: "A review run only reads. Put what you found in your answer." };
      if (!target) return { kind: "deny", reason: "A write needs a path." };
      const abs = resolveIn(ctx, target);
      // Ownership first: a worktree may itself sit under a temp directory.
      if (!isInside(abs, ctx.worktree) && inTmp(abs)) return { kind: "allow" };
      if (!isInside(abs, ctx.worktree)) {
        return { kind: "deny", reason: `${target} is outside this run's worktree. Write repo paths relative to the current directory.` };
      }
      const rel = path.relative(ctx.worktree, abs);
      if (mayWrite(ctx, rel)) return { kind: "allow" };
      const owner = ownerOf(ctx, rel);
      return {
        kind: "deny",
        reason: owner
          ? `${rel} belongs to the ${owner} agent. Do not edit it. Say in your summary what should change and why, and the runtime will queue it for ${owner}.`
          : `${rel} is not a path your card owns (${ctx.owns.join(", ")}). Say in your summary what should change there instead.`,
      };
    }

    case "Bash": {
      const command = typeof input.command === "string" ? input.command : "";
      if (!command) return { kind: "allow" };
      return bashDecision(ctx, command);
    }

    default:
      // An MCP server or a new SDK tool. Unknown reach, so refused rather than
      // left to a classifier: a tool we have not read could be one that posts.
      return { kind: "deny", reason: `${toolName} has no rule for team runs yet. Carry on without it.` };
  }
}
