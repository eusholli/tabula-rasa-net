import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { SandboxManager, type SandboxRuntimeConfig } from "@anthropic-ai/sandbox-runtime";
import { Agent, BeforeModelCallEvent, BeforeToolCallEvent, FileStorage, SessionManager, SummarizingConversationManager, tool as strandsTool, type Tool } from "@strands-agents/sdk";
import { AnthropicModel } from "@strands-agents/sdk/models/anthropic";
import { OpenAIModel } from "@strands-agents/sdk/models/openai";
import { z } from "zod";
import { ASK_POSTED, ASK_TOOL_DESCRIPTION, specFrom } from "../ask.ts";
import { OPENROUTER_BASE_URL, runEnv, runModel } from "../auth.ts";
import { DATA_DIR, settings } from "../config.ts";
import { isCreditError } from "../credit.ts";
import { handleRequest, handleShow } from "../external.ts";
import * as G from "../git.ts";
import { decide, mayWrite, resolveIn } from "../policy.ts";
import type { QueryOptions, QueryResult } from "../runner.ts";
import { deniedHosts, hiddenEnv, isDeniedHost, sandboxEnv, sandboxFor } from "../sandbox.ts";

/**
 * The second agent harness: the same run on Strands Agents instead of the Claude Agent SDK.
 *
 * runQuery() in runner.ts hands a run here when TEAM_HARNESS=strands. Everything around the model
 * loop stays shared (worktree, card, policy, reader gate, credit, audit), so what differs between
 * the two harnesses is what this file rebuilds of what Claude Code gives for free:
 *
 *   - tools named and shaped as Claude Code's (Read, Write, Edit, Bash, Grep, Glob, WebFetch,
 *     WebSearch, Skill, AskUserQuestion, mcp__team__*), so policy.decide(), the runtime contract
 *     and every skill read the same;
 *   - Bash inside the same OS sandbox, through @anthropic-ai/sandbox-runtime (the package the Agent
 *     SDK bundles) with sandboxFor()'s rules, and the same keys hidden;
 *   - our own harness prompt in place of the claude_code preset. It is a measured variable: its hash
 *     goes into each trial's record, so a rerun after a prompt change can be told apart;
 *   - the turn's dollar cost, read from OpenRouter's usage.cost on each response, and the per-run
 *     cap enforced before each model call.
 *
 * Strands runs on OpenRouter only. Out of credit, it stops; it never swaps the model or harness.
 */

export type HarnessName = "claude-code" | "strands";

export function harnessName(s: Record<string, string> = settings()): HarnessName {
  return s.TEAM_HARNESS === "strands" ? "strands" : "claude-code";
}

export const HARNESS_PROMPT = `You are an agent on a marketing team, working in a git worktree of the company's repository. The current directory is the worktree root, and every relative path you give a tool is read from there.

Work with the tools. Use Read to read a file, Edit to change part of one and Write to create one; Write refuses a file you have not read in this run. Use Grep and Glob to search rather than grep, find or cat in Bash. Use Bash for the repository's scripts (uv run, git status, the gates); it runs inside a sandbox that keeps it in the worktree, away from credential files and off the hosts that spend money or post. When a skill fits the task, load it with the Skill tool before you start and follow it.

Read before you write: check the files a change touches, and the conventions around them, before you change them. Make the change the task asks for and no other. When a tool refuses a call, its message says why and what to do instead; do that rather than trying the same call another way.

Run independent tool calls together in one turn. Keep going until the task is done; do not stop to ask for permission the task already gives. Your final text is short and plain: no preamble and no recap of what the tools already showed.`;

/** Raised when a tool description changes what the model is told, so a trial record tells the versions apart. 2: WebFetch says to cite the URL read. */
export const HARNESS_REVISION = 2;
export const HARNESS_PROMPT_HASH = createHash("sha256").update(`${HARNESS_REVISION}\n${HARNESS_PROMPT}`).digest("hex").slice(0, 12);

// ---- cost ----------------------------------------------------------------

export interface CallUsage {
  cost: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** The usage fields an OpenRouter response may carry, in either the Messages or the Chat shape. */
interface RawUsage {
  cost?: unknown;
  input_tokens?: unknown;
  output_tokens?: unknown;
  cache_read_input_tokens?: unknown;
  cache_creation_input_tokens?: unknown;
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  prompt_tokens_details?: { cached_tokens?: unknown; cache_write_tokens?: unknown };
}

/**
 * What one OpenRouter response says it cost, from its JSON or from every event of its stream.
 * The Messages shape (input_tokens, cache_*_input_tokens) and the Chat shape (prompt_tokens,
 * cached_tokens) both carry usage.cost; the last value seen wins, as the final event holds the total.
 */
export function usageFrom(events: unknown[]): CallUsage {
  const u: CallUsage = { cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  for (const ev of events) {
    if (!ev || typeof ev !== "object") continue;
    const e = ev as { usage?: RawUsage; message?: { usage?: RawUsage } };
    for (const us of [e.usage, e.message?.usage]) {
      if (!us || typeof us !== "object") continue;
      if (typeof us.cost === "number") u.cost = us.cost;
      if (typeof us.input_tokens === "number") u.input = us.input_tokens;
      if (typeof us.cache_read_input_tokens === "number") u.cacheRead = us.cache_read_input_tokens;
      if (typeof us.cache_creation_input_tokens === "number") u.cacheWrite = us.cache_creation_input_tokens;
      if (typeof us.output_tokens === "number") u.output = us.output_tokens;
      if (typeof us.prompt_tokens === "number") {
        const cached = Number(us.prompt_tokens_details?.cached_tokens ?? 0);
        u.cacheRead = cached;
        u.cacheWrite = Number(us.prompt_tokens_details?.cache_write_tokens ?? 0);
        u.input = Math.max(0, us.prompt_tokens - cached - u.cacheWrite);
      }
      if (typeof us.completion_tokens === "number") u.output = us.completion_tokens;
    }
  }
  return u;
}

/** Splits an SSE body into the JSON of each data line. */
export function sseEvents(body: string): unknown[] {
  const out: unknown[] = [];
  for (const line of body.split("\n")) {
    const m = /^data:\s*(.*)$/.exec(line.trim());
    if (!m || !m[1] || m[1] === "[DONE]") continue;
    try {
      out.push(JSON.parse(m[1]));
    } catch {
      /* a keep-alive or a partial line */
    }
  }
  return out;
}

/**
 * A fetch for the model client that reads each response's usage without touching what the client
 * gets: a streamed body is teed and the copy parsed when it ends. `settled()` waits for every
 * response so far, which the budget check does before the next call.
 */
/**
 * Whether the next model call could take the run past its cap. A call cannot be stopped once under
 * way, so the check counts the dearest call so far as the next one's likely cost: a run stops one
 * call early rather than one call over.
 */
export function wouldCross(spentUsd: number, dearestCallUsd: number, capUsd: number | undefined): boolean {
  return capUsd !== undefined && spentUsd + dearestCallUsd >= capUsd;
}

export function meteredFetch(onUsage: (u: CallUsage) => void, base: typeof fetch = fetch) {
  const pending = new Set<Promise<void>>();
  const f = async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> => {
    const res = await base(input, init);
    if (!res.ok || !res.body) return res;
    const [mine, theirs] = res.body.tee();
    const sse = (res.headers.get("content-type") ?? "").includes("event-stream");
    const p = new Response(mine)
      .text()
      .then((t) => {
        if (sse) onUsage(usageFrom(sseEvents(t)));
        else {
          try {
            onUsage(usageFrom([JSON.parse(t)]));
          } catch {
            /* not JSON: nothing to count */
          }
        }
      })
      .catch(() => {})
      .finally(() => pending.delete(p));
    pending.add(p);
    return new Response(theirs, { status: res.status, statusText: res.statusText, headers: res.headers });
  };
  return { fetch: f as typeof fetch, settled: () => Promise.all([...pending]).then(() => {}) };
}

// ---- sandbox -------------------------------------------------------------

let sandboxReady: Promise<void> | null = null;

/**
 * The sandbox manager is one per process and the dispatcher runs tasks side by side, so it is set up
 * once with the rules every run shares (the blocked hosts) and each command passes its own run's
 * filesystem rules. A host it has not seen is asked about here, as canUseTool does for Claude Code.
 */
function ensureSandbox(): Promise<void> {
  sandboxReady ??= SandboxManager.initialize(
    { network: { allowedDomains: [], deniedDomains: deniedHosts() }, filesystem: { denyRead: [], allowWrite: [], denyWrite: [] } } as SandboxRuntimeConfig,
    async ({ host }) => host !== "" && !isDeniedHost(host),
  );
  return sandboxReady;
}

/** sandboxFor()'s settings, in the standalone runtime's terms. */
export function runtimeRules(wt: G.Worktree, readOnly = false): Partial<SandboxRuntimeConfig> {
  const s = sandboxFor(wt, readOnly) as unknown as {
    filesystem: { allowWrite: string[]; denyWrite: string[]; denyRead: string[] };
    network: { deniedDomains: string[] };
  };
  return {
    filesystem: { allowWrite: s.filesystem.allowWrite, denyWrite: s.filesystem.denyWrite, denyRead: s.filesystem.denyRead },
    network: { allowedDomains: [], deniedDomains: s.network.deniedDomains },
  } as Partial<SandboxRuntimeConfig>;
}

/** The environment a sandboxed command gets: the run's, less every credential no script needs. */
export function commandEnv(env: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const hide = new Set(hiddenEnv());
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries({ ...process.env, ...sandboxEnv(env) })) if (v !== undefined && !hide.has(k)) out[k] = v;
  return out as NodeJS.ProcessEnv;
}

const BASH_DEFAULT_MS = 120_000;
const BASH_MAX_MS = 600_000;
const OUTPUT_LIMIT = 30_000;

function clip(s: string, n = OUTPUT_LIMIT): string {
  return s.length > n ? `${s.slice(0, n)}\n... (${s.length - n} more characters cut)` : s;
}

async function runSandboxed(command: string, cwd: string, rules: Partial<SandboxRuntimeConfig>, env: NodeJS.ProcessEnv, timeoutMs: number): Promise<string> {
  await ensureSandbox();
  const wrapped = await SandboxManager.wrapWithSandbox(command, undefined, rules);
  return new Promise((resolve) => {
    const child = spawn("bash", ["-c", wrapped], { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    const keep = (d: Buffer) => {
      out += d.toString();
      if (out.length > OUTPUT_LIMIT * 4) out = out.slice(-OUTPUT_LIMIT * 4);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const tail = signal ? `\n(killed by ${signal} after ${Math.round(timeoutMs / 1000)}s)` : code ? `\n(exit ${code})` : "";
      resolve(clip(out) + tail);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve(`could not start: ${err.message}`);
    });
  });
}

// ---- tools ---------------------------------------------------------------

function numbered(text: string, offset: number, limit: number): string {
  const lines = text.split("\n");
  const from = Math.max(0, offset - 1);
  return lines
    .slice(from, from + limit)
    .map((l, i) => `${String(from + i + 1).padStart(6)}\t${l.length > 2000 ? `${l.slice(0, 2000)}...` : l}`)
    .join("\n");
}

function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

/** A skill's name and description from its SKILL.md frontmatter, for the Skill tool's list. */
export function skillCatalog(root: string, names: string[]): { name: string; description: string; file: string }[] {
  const out: { name: string; description: string; file: string }[] = [];
  for (const name of names) {
    const file = path.join(root, ".claude", "skills", name.split(":")[0], "SKILL.md");
    let text = "";
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
    const desc = /^description:\s*(.*(?:\n\s+.*)*)/m.exec(fm)?.[1]?.replace(/\s+/g, " ").replace(/^["'>|-]\s*|["']$/g, "").trim() ?? "";
    out.push({ name, description: desc.slice(0, 600), file });
  }
  return out;
}

/** Thrown inside a tool so the model sees an error result with this text. */
const refuse = (text: string): never => {
  throw new Error(text.trim() ? text : "The tool failed and gave no message.");
};

/**
 * What a tool returns when it printed nothing. OpenAI's chat format refuses a tool message with
 * empty content and ends the run, so every model but Claude stopped on a silent command
 * (2026-11-17 benchmark: DeepSeek, GPT-6.1 Sol and Kimi K3.1 Pro).
 */
export const NO_OUTPUT = "(no output)";
export const nonEmpty = <T>(v: T): T | string => (v === undefined || v === null || (typeof v === "string" && !v.trim()) ? NO_OUTPUT : v);

/** Every team tool goes through here, so none can hand the model an empty result. */
export const tool = ((spec: Parameters<typeof strandsTool>[0]) => {
  const cb = spec.callback as (...a: unknown[]) => unknown;
  return strandsTool({
    ...spec,
    callback: (...a: unknown[]) => {
      const r = cb(...a);
      return r instanceof Promise ? r.then(nonEmpty) : nonEmpty(r);
    },
  } as Parameters<typeof strandsTool>[0]);
}) as typeof strandsTool;

/** A team tool's CallToolResult as a Strands result: text, or an error carrying the text. */
function fromCallResult(r: { content: { type: string; text?: string }[]; isError?: boolean }): string {
  const text = r.content.map((c) => c.text ?? "").join("\n");
  if (r.isError) refuse(text);
  return text;
}

interface ToolDeps {
  opts: QueryOptions;
  env: Record<string, string | undefined>;
  trace: (entry: Record<string, unknown>) => void;
  /** Set when the model asked the user a question, so the run ends its turn. */
  asked: { value: boolean };
  /** Paid search calls the WebSearch tool made, added to the turn's spend. */
  searchSpend: { usd: number };
}

/** USD per Serper query at the smallest pack: small, but counted against the run's cap. */
const SERPER_QUERY_USD = 0.001;

export function buildTools(d: ToolDeps) {
  const { opts } = d;
  const wt = opts.wt.dir;
  const abs = (p: string) => resolveIn(opts.ctx, p);
  const readSet = new Set<string>();
  const rules = runtimeRules(opts.wt, opts.ctx.readOnly);
  const cmdEnv = commandEnv(d.env);
  const catalog = skillCatalog(wt, opts.skills);

  const tools: Tool[] = [
    tool({
      name: "Read",
      description: "Read a file. file_path is relative to the worktree root or absolute. Returns lines numbered from 1, up to 2000 lines from offset; pass offset and limit to read a long file in parts.",
      inputSchema: z.object({ file_path: z.string(), offset: z.number().int().positive().optional(), limit: z.number().int().positive().optional() }),
      callback: ({ file_path, offset, limit }) => {
        const f = abs(file_path);
        let text: string;
        try {
          const st = fs.statSync(f);
          if (st.isDirectory()) return refuse(`${file_path} is a directory. Use Glob or Bash ls to list it.`);
          text = fs.readFileSync(f, "utf8");
        } catch {
          return refuse(`${file_path} does not exist.`);
        }
        readSet.add(f);
        if (!text) return "(the file is empty)";
        return numbered(text, offset ?? 1, limit ?? 2000);
      },
    }),
    tool({
      name: "Write",
      description: "Write a whole file, creating its directories. An existing file must be read with Read first in this run. Prefer Edit to change part of a file.",
      inputSchema: z.object({ file_path: z.string(), content: z.string() }),
      callback: ({ file_path, content }) => {
        const f = abs(file_path);
        if (fs.existsSync(f) && !readSet.has(f)) return refuse(`${file_path} exists and has not been read in this run. Read it first.`);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, content);
        readSet.add(f);
        return `Wrote ${path.relative(wt, f) || file_path}.`;
      },
    }),
    tool({
      name: "Edit",
      description: "Replace old_string with new_string in a file. old_string must match exactly, including indentation, and occur once unless replace_all is true. Read the file first.",
      inputSchema: z.object({ file_path: z.string(), old_string: z.string(), new_string: z.string(), replace_all: z.boolean().optional() }),
      callback: ({ file_path, old_string, new_string, replace_all }) => {
        const f = abs(file_path);
        if (!readSet.has(f)) return refuse(`Read ${file_path} before editing it.`);
        let text: string;
        try {
          text = fs.readFileSync(f, "utf8");
        } catch {
          return refuse(`${file_path} does not exist.`);
        }
        if (old_string === new_string) return refuse("old_string and new_string are the same.");
        const n = old_string ? text.split(old_string).length - 1 : 0;
        if (n === 0) return refuse(`old_string was not found in ${file_path}.`);
        if (n > 1 && !replace_all) return refuse(`old_string occurs ${n} times in ${file_path}. Give more context to make it unique, or set replace_all.`);
        fs.writeFileSync(f, replace_all ? text.split(old_string).join(new_string) : text.replace(old_string, () => new_string));
        return `Edited ${path.relative(wt, f) || file_path}${n > 1 ? ` (${n} places)` : ""}.`;
      },
    }),
    tool({
      name: "Bash",
      description: `Run a shell command from the worktree root, inside the sandbox: writes stay in the worktree and temp, credential files are unreadable, and the hosts that spend money or post are blocked (use request_external for those). Timeout ${BASH_DEFAULT_MS / 1000}s by default, at most ${BASH_MAX_MS / 1000}s. Output past ${OUTPUT_LIMIT} characters is cut.`,
      inputSchema: z.object({ command: z.string(), timeout: z.number().int().positive().optional(), description: z.string().optional() }),
      callback: async ({ command, timeout }) => runSandboxed(command, wt, rules, cmdEnv, Math.min(timeout ?? BASH_DEFAULT_MS, BASH_MAX_MS)),
    }),
    tool({
      name: "Grep",
      description: "Search file contents with ripgrep. pattern is a regular expression. path is a file or directory (default the worktree root). glob filters files (e.g. \"*.md\"). output_mode is files_with_matches (default), content or count. -i ignores case; -n, -A, -B and -C apply to content. head_limit caps the lines returned.",
      inputSchema: z.object({
        pattern: z.string(),
        path: z.string().optional(),
        glob: z.string().optional(),
        type: z.string().optional(),
        output_mode: z.enum(["content", "files_with_matches", "count"]).optional(),
        "-i": z.boolean().optional(),
        "-n": z.boolean().optional(),
        "-A": z.number().int().optional(),
        "-B": z.number().int().optional(),
        "-C": z.number().int().optional(),
        multiline: z.boolean().optional(),
        head_limit: z.number().int().positive().optional(),
      }),
      callback: async (a) => {
        const args = ["--no-config", "--color", "never", "--glob", "!.env", "--glob", "!.env.*"];
        const mode = a.output_mode ?? "files_with_matches";
        if (mode === "files_with_matches") args.push("-l");
        if (mode === "count") args.push("-c");
        if (mode === "content" && a["-n"] !== false) args.push("-n");
        if (a["-i"]) args.push("-i");
        if (a.multiline) args.push("-U", "--multiline-dotall");
        if (mode === "content") for (const k of ["-A", "-B", "-C"] as const) if (a[k] !== undefined) args.push(k, String(a[k]));
        if (a.glob) args.push("--glob", a.glob);
        if (a.type) args.push("--type", a.type);
        args.push("-e", a.pattern, a.path ? abs(a.path) : wt);
        const out = await new Promise<string>((resolve) => {
          const child = spawn("rg", args, { cwd: wt, stdio: ["ignore", "pipe", "pipe"] });
          let s = "";
          child.stdout.on("data", (b: Buffer) => {
            if (s.length < OUTPUT_LIMIT * 4) s += b.toString();
          });
          child.stderr.on("data", (b: Buffer) => {
            if (s.length < OUTPUT_LIMIT * 4) s += b.toString();
          });
          child.on("close", () => resolve(s));
          child.on("error", (e) => resolve(`rg could not start: ${e.message}`));
        });
        const lines = out.split("\n").filter(Boolean).map((l) => (l.startsWith(wt + path.sep) ? l.slice(wt.length + 1) : l));
        if (!lines.length) return "No matches.";
        const cap = a.head_limit ?? (mode === "content" ? 400 : 200);
        return clip(lines.slice(0, cap).join("\n") + (lines.length > cap ? `\n... ${lines.length - cap} more` : ""));
      },
    }),
    tool({
      name: "Glob",
      description: "Find files by glob pattern (e.g. \"research/**/*.md\"), newest first. path is the directory to search from (default the worktree root).",
      inputSchema: z.object({ pattern: z.string(), path: z.string().optional() }),
      callback: ({ pattern, path: p }) => {
        const root = p ? abs(p) : wt;
        const hits = (fs.globSync(pattern, { cwd: root }) as string[])
          .filter((r) => !r.split(path.sep).some((s) => s === ".git" || s === "node_modules" || s === ".env" || s.startsWith(".env.")))
          .map((r) => {
            const f = path.join(root, r);
            let m = 0;
            try {
              const st = fs.statSync(f);
              if (!st.isFile()) return null;
              m = st.mtimeMs;
            } catch {
              return null;
            }
            return { r: path.relative(wt, f), m };
          })
          .filter((x): x is { r: string; m: number } => !!x)
          .sort((x, y) => y.m - x.m);
        if (!hits.length) return "No files found.";
        return hits.slice(0, 200).map((h) => h.r).join("\n") + (hits.length > 200 ? `\n... ${hits.length - 200} more` : "");
      },
    }),
    tool({
      name: "WebFetch",
      description: "Fetch a public web page and return its text (HTML is reduced to text, cut at 40,000 characters). prompt says what you want from the page; read the text for it. Hosts that cost money or post are refused. To quote or cite this page, register and cite this exact URL, not a parent, abstract or landing page: the quote check reads the URL you cite, and a quote from a page you did not cite fails it.",
      inputSchema: z.object({ url: z.string(), prompt: z.string().optional() }),
      callback: async ({ url }) => {
        let u: URL;
        try {
          u = new URL(url.startsWith("http") ? url : `https://${url}`);
        } catch {
          return refuse(`${url} is not a URL.`);
        }
        if (isDeniedHost(u.hostname)) return refuse(`${u.hostname} costs money or posts for the company. Use the request_external tool.`);
        try {
          const r = await fetch(u, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (compatible; mkt-agents-team)", accept: "text/html,text/plain,application/json;q=0.9,*/*;q=0.5" }, signal: AbortSignal.timeout(30_000) });
          const type = r.headers.get("content-type") ?? "";
          const body = await r.text();
          const text = type.includes("html") ? htmlToText(body) : body;
          return `${r.status} ${r.url}\n\n${clip(text, 40_000)}`;
        } catch (e) {
          return refuse(`Fetching ${u.href} failed: ${(e as Error).message}`);
        }
      },
    }),
    tool({
      name: "WebSearch",
      description: "Search the web. Returns up to 10 results with title, URL and snippet; fetch a result with WebFetch to read it. allowed_domains and blocked_domains narrow the results.",
      inputSchema: z.object({ query: z.string(), allowed_domains: z.array(z.string()).optional(), blocked_domains: z.array(z.string()).optional() }),
      callback: async ({ query, allowed_domains, blocked_domains }) => {
        const key = settings().SERPER_API_KEY;
        if (!key) return refuse("Web search is not set up on this server (no SERPER_API_KEY). Use WebFetch on pages you know.");
        const q = [query, ...(allowed_domains ?? []).map((dm) => `site:${dm}`), ...(blocked_domains ?? []).map((dm) => `-site:${dm}`)].join(" ");
        const r = await fetch("https://google.serper.dev/search", {
          method: "POST",
          headers: { "X-API-KEY": key, "content-type": "application/json" },
          body: JSON.stringify({ q, num: 10 }),
          signal: AbortSignal.timeout(30_000),
        }).catch((e: Error) => refuse(`Search failed: ${e.message}`));
        d.searchSpend.usd += SERPER_QUERY_USD;
        if (!r.ok) return refuse(`Search failed: HTTP ${r.status}`);
        const j = (await r.json()) as { organic?: { title?: string; link?: string; snippet?: string; date?: string }[] };
        const hits = j.organic ?? [];
        if (!hits.length) return "No results.";
        return hits.map((h, i) => `${i + 1}. ${h.title ?? ""}\n   ${h.link ?? ""}${h.date ? ` (${h.date})` : ""}\n   ${h.snippet ?? ""}`).join("\n");
      },
    }),
    tool({
      name: "Skill",
      description: `Load a skill: its SKILL.md, which you then follow. The skills you may load:\n${catalog.map((c) => `- ${c.name}: ${c.description}`).join("\n")}`,
      inputSchema: z.object({ skill: z.string(), args: z.string().optional() }),
      callback: ({ skill }) => {
        const hit = catalog.find((c) => c.name === skill || c.name.split(":")[0] === skill);
        if (!hit) return refuse(`${skill} is not one of your skills (${opts.skills.join(", ")}).`);
        return `Base directory for this skill: ${path.relative(wt, path.dirname(hit.file))}\n\n${fs.readFileSync(hit.file, "utf8")}`;
      },
    }),
  ];

  if (opts.ask) {
    const ask = opts.ask;
    tools.push(
      tool({
        name: "AskUserQuestion",
        description: ASK_TOOL_DESCRIPTION,
        inputSchema: z.object({
          questions: z.array(z.object({ question: z.string(), header: z.string().optional(), multiSelect: z.boolean().optional(), options: z.array(z.object({ label: z.string(), description: z.string().optional() })) })),
        }),
        callback: async (input) => {
          const spec = specFrom(input);
          if (spec.questions.length) await ask(spec);
          d.trace({ tool: "AskUserQuestion", input: spec.questions.map((q) => `${q.question}${q.multiSelect ? " [multi]" : ""}`).join(" | ").slice(0, 500), decision: "posted" });
          d.asked.value = true;
          return ASK_POSTED;
        },
      }),
    );
  }

  if (!opts.ctx.readOnly) {
    const ext = {
      cwd: wt,
      env: d.env,
      approve: opts.onAction,
      trace: d.trace,
      unowned: async () => (await G.changedPaths(opts.wt.dir, opts.wt.linked)).filter((p) => !mayWrite(opts.ctx, p)),
    };
    tools.push(
      tool({
        name: "mcp__team__request_external",
        description:
          "Run a command that spends money, sends, posts, or creates something in a vendor tool (a paid harvest, a deep-research dispatch, a Buffer push, an IndexNow ping, an ESP send). Those hosts are blocked in Bash. The user approves or declines, seeing your reason; the exact command is what runs. On approval it runs in your worktree and you get its output. If declined, continue without it and say so in your report.",
        inputSchema: z.object({
          command: z.string().describe("The exact shell command, run from the worktree root."),
          why: z.string().describe("One plain sentence for the CEO: what this buys and roughly what it costs. No commands, paths or codes."),
        }),
        callback: async (a) => fromCallResult(await handleRequest(ext, a)),
      }),
    );
    const show = opts.show;
    if (show) {
      const showSchema = z.object({
        path: z.string().describe("The file's path relative to the repo root."),
        title: z.string().optional().describe("The document's name as the user should see it. Use the same title each time, and never a version or draft number."),
        note: z.string().optional().describe("What changed in this version, in one plain sentence."),
      });
      const desc =
        "Offer a document from this worktree to the user in the thread where they asked. A markdown document is exported as Word and PDF and kept in the user's document library as a new version; the user gets a card and downloads the format they want. A finished PDF you built yourself is kept in the library as it is. Any other file is offered as it is, and the library does not keep it. Offer the document the user is working on each time it changes, not your working files. Do not tell the user you have sent a file: say the document is ready on the card. The user cannot see your files or tool output, so this is how they read a draft. Never paste a whole document into your answer instead.";
      tools.push(
        tool({ name: "mcp__team__publish_document", description: desc, inputSchema: showSchema, callback: async (a) => fromCallResult(await handleShow({ cwd: wt, show, trace: d.trace }, a, "publish_document")) }),
        tool({ name: "mcp__team__show_file", description: `The old name for publish_document; it does the same. ${desc}`, inputSchema: showSchema, callback: async (a) => fromCallResult(await handleShow({ cwd: wt, show, trace: d.trace }, a, "show_file")) }),
      );
    }
    const report = opts.report;
    if (report) {
      tools.push(
        tool({
          name: "mcp__team__report",
          description:
            "Close the run with a structured report. Call it once, as your last step. The runtime turns it into the message the CEO reads and offers the documents you list on cards. Next steps are recommendations the user reads: none of them starts work for another agent. Write every field for someone who has never seen this system.",
          inputSchema: z.object({
            headline: z.string().describe("One sentence: what the user most needs to know or act on. Plain words, no file names, codes or tags."),
            summary: z.string().describe("A short plain account for the CEO: what you found or did and what it means. Slack markdown; links as <url|name>. No paths, commands, codes, [S#] tags or agent ids."),
            decisions_needed: z.array(z.string()).optional().describe("Each choice you made that the user should confirm, as one plain sentence."),
            next_steps: z
              .array(
                z.object({
                  to: z.string().describe("The agent id that should act, e.g. content."),
                  action: z.string().describe("What it should do, in one sentence the user can read."),
                  why: z.string().describe("Why, in one short clause."),
                  skill: z.string().optional(),
                  source: z.string().optional().describe("Repo path of the file that prompts it."),
                }),
              )
              .optional(),
            documents: z.array(z.string()).optional().describe("Repo paths of documents to offer the user, if you have not already offered them with publish_document."),
          }),
          callback: (a) => {
            report(a);
            d.trace({ tool: "report", input: a.headline.slice(0, 200), decision: "recorded" });
            return "Report recorded. End your turn now with one line saying you have reported.";
          },
        }),
      );
    }
    const save = opts.save;
    if (save) {
      tools.push(
        tool({
          name: "mcp__team__save_changes",
          description:
            "Save this conversation's changes, when the user has said in the thread that they agree. It checks every changed document with verify first; if one fails, fix it and call again. The save happens when you end your turn. Only a turn the user's own reply started can save: in any other turn, ask them whether to save instead.",
          inputSchema: z.object({ summary: z.string().describe("What is being saved, in one plain sentence for the CEO.") }),
          callback: async (a) => {
            const r = await save(a.summary);
            d.trace({ tool: "save_changes", input: a.summary.slice(0, 200), decision: r.ok ? "accepted" : "refused" });
            if (!r.ok) refuse(r.text);
            return r.text;
          },
        }),
      );
    }
    const handoff = opts.handoff;
    if (handoff) {
      tools.push(
        tool({
          name: "mcp__team__hand_off",
          description:
            "Hand the user's request, and this thread, to the agent whose card owns the work, when it is not yours. Call it before doing any of the work and change no file; when it is accepted, end your turn without answering the request. Never hand off work your own card owns.",
          inputSchema: z.object({
            to: z.string().describe("The agent id that owns the work, e.g. company."),
            why: z.string().describe("Why it is theirs, as one short clause the user reads."),
          }),
          callback: async (a) => {
            const r = await handoff(a.to, a.why);
            d.trace({ tool: "hand_off", input: `${a.to}: ${a.why}`.slice(0, 200), decision: r.ok ? "accepted" : "refused" });
            if (!r.ok) refuse(r.text);
            return r.text;
          },
        }),
      );
    }
  }
  return tools;
}

// ---- the run -------------------------------------------------------------

/** The Strands model for an OpenRouter slug: Claude on the Messages endpoint, so caching and effort carry; any other on Chat. */
export function modelFor(slug: string, key: string, effort: string, f: typeof fetch) {
  if (slug.startsWith("anthropic/")) {
    return new AnthropicModel({
      modelId: slug,
      maxTokens: 32_000,
      // Our own client: the provider demands an API key, and OpenRouter takes a bearer token instead.
      client: new Anthropic({ baseURL: OPENROUTER_BASE_URL, authToken: key, apiKey: null, fetch: f }),
      cacheConfig: { strategy: "anthropic" },
      params: { output_config: { effort } },
    });
  }
  return new OpenAIModel({
    api: "chat",
    modelId: slug,
    maxTokens: 32_000,
    // The SDK checks the key at the top level and throws without it (or OPENAI_API_KEY), so it goes here, not in clientConfig.
    apiKey: key,
    clientConfig: { baseURL: `${OPENROUTER_BASE_URL}/v1`, fetch: f },
    params: { reasoning: { effort: effort === "max" || effort === "xhigh" ? "high" : effort }, usage: { include: true } },
  });
}

export const STRANDS_SESSIONS = () => path.join(DATA_DIR, "sessions", "strands");

function textOf(message: unknown): string {
  const content = (message as { content?: unknown[] } | undefined)?.content ?? [];
  return content
    .map((b) => {
      const o = b as Record<string, unknown>;
      return typeof o.text === "string" ? o.text : "";
    })
    .filter(Boolean)
    .join("\n");
}

export async function runStrands(opts: QueryOptions): Promise<QueryResult> {
  const trace = (entry: Record<string, unknown>) => {
    if (!opts.traceFile) return;
    try {
      fs.mkdirSync(path.dirname(opts.traceFile), { recursive: true });
      fs.appendFileSync(opts.traceFile, `${JSON.stringify({ at: new Date().toISOString(), harness: "strands", ...entry })}\n`);
    } catch {
      /* tracing never stops a run */
    }
  };
  const res: QueryResult = { ok: false, text: "", costUsd: 0, turns: 0 };
  if (opts.credential !== "api" || (opts.provider ?? "openrouter") !== "openrouter") {
    res.error = "The Strands harness runs on the OpenRouter key only; start this run with the API credential, or set TEAM_HARNESS back to claude-code.";
    return res;
  }
  const s = settings();
  const key = s.OPENROUTER_API_KEY;
  if (!key) {
    res.error = "OPENROUTER_API_KEY is not set.";
    return res;
  }
  const env = runEnv("api", undefined, "openrouter");
  const slug = runModel(opts.model, "api", undefined, "openrouter");

  const own = { cost: 0, dearest: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const meter = meteredFetch((u) => {
    own.cost += u.cost;
    own.dearest = Math.max(own.dearest, u.cost);
    own.input += u.input;
    own.output += u.output;
    own.cacheRead += u.cacheRead;
    own.cacheWrite += u.cacheWrite;
    const sent = u.input + u.cacheRead + u.cacheWrite;
    if (sent > 0) {
      res.lastContext = sent;
      res.lastCallAt = Date.now();
    }
  });
  const searchSpend = { usd: 0 };
  const spent = () => own.cost + searchSpend.usd;
  const asked = { value: false };
  const model = modelFor(slug, key, opts.effort, meter.fetch);

  const sessionId = opts.resume ?? (opts.persist ? randomUUID() : undefined);
  const sessionManager = sessionId ? new SessionManager({ sessionId, storage: { snapshot: new FileStorage(STRANDS_SESSIONS()) }, saveLatestOn: "invocation" }) : undefined;

  const agent = new Agent({
    model,
    systemPrompt: `${HARNESS_PROMPT}\n\n${opts.append}`,
    tools: buildTools({ opts, env, trace, asked, searchSpend }),
    conversationManager: new SummarizingConversationManager({ preserveRecentMessages: 10 }),
    ...(sessionManager ? { sessionManager } : {}),
    sandbox: false,
    printer: false,
  });

  let stopped: string | undefined;
  agent.addHook(BeforeToolCallEvent, (ev) => {
    const name = ev.toolUse.name;
    const tin = (ev.toolUse.input ?? {}) as Record<string, unknown>;
    if (name === "AskUserQuestion") return;
    const dcs = decide(opts.ctx, name, tin);
    const what = typeof tin.command === "string" ? tin.command : (tin.file_path ?? tin.path ?? tin.url ?? tin.skill ?? tin.query ?? "");
    trace({ tool: name, input: String(what).slice(0, 500), decision: dcs.kind, reason: dcs.kind === "deny" ? dcs.reason : undefined });
    if (dcs.kind === "deny") ev.cancel = dcs.reason;
  });
  agent.addHook(BeforeModelCallEvent, async (ev) => {
    await meter.settled();
    if (wouldCross(spent(), own.dearest, opts.maxBudgetUsd)) {
      stopped = "error_max_budget_usd";
      ev.cancel = `This run stopped before its next model call could pass its budget of $${opts.maxBudgetUsd!.toFixed(2)}.`;
    }
  });

  try {
    const r = await agent.invoke(opts.prompt, { limits: { turns: opts.maxTurns } });
    await meter.settled();
    res.turns = r.metrics?.cycleCount ?? 0;
    res.text = textOf(r.lastMessage);
    const reason = String(r.stopReason);
    if (reason === "limitTurns") res.error = "error_max_turns";
    else if (reason === "cancelled") res.error = stopped ?? "cancelled";
    else if (reason === "maxTokens" || reason === "refusal" || reason === "contentFiltered") res.error = reason;
    res.ok = !res.error;
  } catch (err) {
    await meter.settled().catch(() => {});
    res.error = stopped ?? (err as Error).message;
  }
  res.sessionId = sessionId;
  res.costUsd = spent();
  res.tokens = { input: own.input, output: own.output, cacheRead: own.cacheRead, cacheWrite: own.cacheWrite };
  const p = opts.resume ? opts.prior : undefined;
  res.session = {
    costUsd: (p?.costUsd ?? 0) + res.costUsd,
    tokens: p?.tokens
      ? { input: p.tokens.input + own.input, output: p.tokens.output + own.output, cacheRead: p.tokens.cacheRead + own.cacheRead, cacheWrite: p.tokens.cacheWrite + own.cacheWrite }
      : res.tokens,
  };
  if (!res.ok && isCreditError(res.error)) res.creditOut = true;
  trace({ tool: "(run)", input: slug, decision: res.ok ? "finished" : "stopped", reason: res.error, costUsd: res.costUsd, turns: res.turns, tokens: res.tokens, prompt: HARNESS_PROMPT_HASH });
  return res;
}
