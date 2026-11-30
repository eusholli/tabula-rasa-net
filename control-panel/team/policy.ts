import os from "node:os";
import path from "node:path";

/**
 * The permission policy for team runs: the checks that need to know who the
 * agent is. Everything else is the sandbox's job (sandbox.ts).
 *
 * The split is deliberate. A rule written against command text has to parse
 * shell, and every shell form it cannot parse becomes a refused command and a
 * failed run. So the shell is not parsed here. Bash commands are allowed, and
 * the operating system holds them to the worktree, away from the secret files,
 * and off the hosts that spend money or speak for the company.
 *
 * What stays here is structured input the SDK hands over already parsed:
 *
 *   1. Write and Edit go only to the paths the agent's card owns, so an agent
 *      learns at once that another agent's file is not its to change, and is
 *      told whose it is.
 *   2. Read, Glob and Grep stay inside the project and off the secret files.
 *   3. Paid and sending work goes through `request_external`, whose handler
 *      shows the user the exact command and waits. A Bash command that names
 *      one of the known paid scripts is refused with a pointer to that tool.
 *   4. A tool with no rule is refused rather than left to a classifier.
 *
 * Pure and synchronous, so policy.test.ts runs the whole table without a model.
 */

export type Decision = { kind: "allow" } | { kind: "deny"; reason: string };

/** The in-process tool that holds Class C work for the user. */
export const REQUEST_EXTERNAL = "mcp__team__request_external";
/** The in-process tools that send a worktree file to the person who asked (show_file is the old name). */
export const SHOW_FILE = "mcp__team__show_file";
export const PUBLISH_DOCUMENT = "mcp__team__publish_document";
/** The in-process tool a run closes with; it only records the report. */
export const REPORT = "mcp__team__report";
/** A conversation's save, on the user's word in the thread (thread-session.ts). */
export const SAVE_CHANGES = "mcp__team__save_changes";
/** Hands the user's request and its thread to the agent that owns the work; its handler holds the guards. */
export const HAND_OFF = "mcp__team__hand_off";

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
  /** Set when the site lives in its own repository: nothing under website/ is writable. */
  siteRepo?: string;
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

export function resolveIn(ctx: PolicyContext, p: string): string {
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
 * no other agent holds a more specific one. `web` owns website/,
 * but brand's website/src/app/globals.css is narrower, so the design tokens are
 * brand's (the one nesting roster.test.ts allows).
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

/**
 * Paid and sending commands, by the script that runs them. This list does not
 * enforce anything: the sandbox blocks their hosts whatever the command looks
 * like. It only lets the run learn at once to use `request_external` instead of
 * finding out from a failed connection. A form it misses still fails safe.
 *
 * A harvest is not on it: it fetches pages, which is free. `discover` runs in the shell too, where
 * no search key reaches it, so it prints its queries for the run's own web search (the free pass).
 * The paid search is `discover` through request_external, which a run offers and never starts on
 * its own (runtime-contract.md, "Search: free first").
 */
export const EXTERNAL: { re: RegExp; title: string }[] = [
  { re: /gtm\.py\s+deep-research\b.*--go\b/, title: "Commission a paid deep-research brief" },
  { re: /gtm\.py\s+x-list\b/, title: "Change an X list" },
  { re: /gtm\.py\s+signal-run\b/, title: "Run account signals (spends API credits)" },
  { re: /gtm\.py\s+enrich\b/, title: "Enrich accounts (spends API credits)" },
  { re: /run_audit\.py\b(?!.*(--summarize|--plan-only|--calibrate-sheet))/, title: "Run the paid geo-audit sweep" },
  { re: /social_ops\.py\s+(push|run|init)\b(?!.*--dry-run)/, title: "Create drafts in Buffer" },
  { re: /site_ops\.py\s+(indexnow|init)\b/, title: "Notify search engines or register the site" },
  { re: /site_ops\.py\s+submit-sitemap\b/, title: "Submit the sitemap to Google" },
  { re: /lifecycle\.py\s+(push|send|create|schedule)\b/, title: "Create or send email in the ESP" },
  { re: /lifecycle\.py\s+automation\b(?!.*--dry-run)/, title: "Create an automation in the ESP" },
  // The 06:30 server timer runs it outside the sandbox and writes gtm-os/pipeline.json; a run reads that.
  { re: /gtm\.py\s+pipeline-pull\b/, title: "Pull the pipeline from the CRM" },
  // The 06:45 server timer publishes the site-ops pull to main; a run pulls, if at all, without it.
  { re: /site_ops\.py\s+pull\b.*--publish\b/, title: "Publish the site-ops pull to main" },
  { re: /paid_media\.py\s+(push|create|enable|launch|budget)\b/, title: "Create a campaign or change spend" },
];

/** The first line of a command, where the command itself is: heredoc bodies below it are data. */
function commandLine(command: string): string {
  return command.split("\n")[0];
}

export function externalTitle(command: string): string | null {
  const head = commandLine(command);
  return EXTERNAL.find((e) => e.re.test(head))?.title ?? null;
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
      if (ctx.siteRepo && matchLen(rel, "website/") >= 0) {
        return {
          kind: "deny",
          reason: `The site is managed in its own repository, ${ctx.siteRepo}, and this repo never changes it. Put the change you would make, and why, in your summary or a draft under your own paths.`,
        };
      }
      if (mayWrite(ctx, rel)) return { kind: "allow" };
      const owner = ownerOf(ctx, rel);
      return {
        kind: "deny",
        reason: owner
          ? `${rel} belongs to the ${owner} agent. Do not edit it. Write what should change and why into a file you own, then add a next step for ${owner} in your report with that file as its source; the user decides whether ${owner} does it.`
          : `${rel} is not a path your card owns (${ctx.owns.join(", ")}). Say in your report what should change there instead.`,
      };
    }

    case "Bash": {
      const command = typeof input.command === "string" ? input.command : "";
      const title = externalTitle(command);
      if (title) {
        return {
          kind: "deny",
          reason: ctx.readOnly
            ? "A review run only reads."
            : `That command acts outside the repo (${title}), and its hosts are blocked here. Call the request_external tool with the same command and a one-line reason; an approver decides it.`,
        };
      }
      // Confined by the sandbox: writes to the worktree, no secrets, no paid hosts.
      return { kind: "allow" };
    }

    case SHOW_FILE:
    case PUBLISH_DOCUMENT: {
      // Sends to the person who asked, in our own workspace: a read, held to the worktree.
      const abs = target ? resolveIn(ctx, target) : "";
      if (target && isInside(abs, ctx.worktree)) return { kind: "allow" };
      return { kind: "deny", reason: "publish_document sends files from this worktree only. Give a repo-relative path." };
    }

    case SAVE_CHANGES:
    case HAND_OFF:
    case REPORT:
      return ctx.readOnly ? { kind: "deny", reason: "A review run only reads." } : { kind: "allow" };

    case REQUEST_EXTERNAL:
      if (ctx.readOnly) return { kind: "deny", reason: "A review run only reads." };
      // The tool's own handler holds the call for the user.
      return { kind: "allow" };

    default:
      // An MCP server or a new SDK tool. Unknown reach, so refused rather than
      // left to a classifier: a tool we have not read could be one that posts.
      return { kind: "deny", reason: `${toolName} has no rule for team runs yet. Carry on without it.` };
  }
}
