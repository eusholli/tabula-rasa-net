import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { query, type EffortLevel, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { defaultCredential, runEnv, runModel } from "./auth.ts";
import { companyDoc, REPO_ROOT, SLUG } from "./config.ts";
import { codesFrom, DEFAULT_NAMES, gateText, type Leak, type ReaderContext } from "./reader.ts";
import { sandboxEnv } from "./sandbox.ts";
import { modelFor } from "./tiers.ts";

/**
 * What the reader gate needs to know about this company, read from the shared
 * checkout: the plan's codes and their names, both ledgers, and the display
 * names. Rebuilt when one of the files changes, so a new plan row or ledger row
 * reads properly in the next message.
 */

const exec = promisify(execFile);
const GTM = path.join(REPO_ROOT, ".cline", "shared", "scripts", "gtm.py");

const files = () => [
  path.join(REPO_ROOT, "research", SLUG, "cmo", "operating-plan.md"),
  path.join(REPO_ROOT, "research", SLUG, "cmo", "actions.md"),
  ...["company", "spec"].flatMap((d) => [
    path.join(REPO_ROOT, "research", SLUG, d, "source-ledger.md"),
    path.join(REPO_ROOT, "research", SLUG, d, "assumption-ledger.md"),
  ]),
  companyDoc(),
];

let cached: { key: string; ctx: ReaderContext } | null = null;
let display: Record<string, string> = {};

/** The roster's display names, set once the roster is loaded. */
export function setDisplayNames(names: Record<string, string>): void {
  display = names;
  cached = null;
}

export function displayName(agent: string): string {
  return display[agent] ?? DEFAULT_NAMES[agent] ?? agent;
}

/**
 * The agent id behind a name a run wrote for the reader: "Market Intel" -> "intel".
 * A report's next steps are reader text, so a run may name the receiver as the user
 * sees it. An id passes through; an unknown name comes back lower-cased.
 */
export function agentIdFor(name: string): string {
  const said = name.trim().replace(/^@/, "").replace(/^the\s+/i, "").toLowerCase();
  const names = { ...DEFAULT_NAMES, ...display };
  if (said in names) return said;
  const hit = Object.entries(names).find(([, v]) => v.replace(/^the\s+/i, "").toLowerCase() === said);
  return hit ? hit[0] : said;
}

function mtimes(): string {
  return files()
    .map((f) => {
      try {
        return String(fs.statSync(f).mtimeMs);
      } catch {
        return "-";
      }
    })
    .join("|");
}

function read(f: string): string | null {
  try {
    return fs.readFileSync(f, "utf8");
  } catch {
    return null;
  }
}

export async function readerContext(): Promise<ReaderContext> {
  const key = mtimes();
  if (cached?.key === key) return cached.ctx;
  const [plan, actions] = files();
  const ctx: ReaderContext = { names: { ...DEFAULT_NAMES, ...display }, codes: codesFrom(read(plan), read(actions)) };
  try {
    const { stdout } = await exec("uv", ["run", GTM, "render-refs", "--ledgers"], { cwd: REPO_ROOT, timeout: 60_000, maxBuffer: 8 * 1024 * 1024 });
    const l = JSON.parse(stdout) as { sources: ReaderContext["sources"]; assumptions: ReaderContext["assumptions"] };
    ctx.sources = l.sources;
    ctx.assumptions = l.assumptions;
  } catch (e) {
    console.error(`[reader] ledgers unavailable, tags will be dropped rather than named: ${(e as Error).message.split("\n")[0]}`);
  }
  cached = { key, ctx };
  return ctx;
}

/**
 * The rewrite pass: one quality-tier turn with no tools, given what the rules
 * left behind. Quality, because the user reads the result (their rule of
 * 2026-11-03). It keeps every fact, figure, name and link.
 */
export async function rewriteForReader(text: string, leaks: Leak[]): Promise<string | null> {
  const choice = modelFor("quality");
  const prompt = [
    "Rewrite the message below for the company's CEO, who has never seen the system that wrote it.",
    "Remove or replace in plain words every one of these backend terms, and nothing else:",
    ...leaks.slice(0, 40).map((l) => `- ${l.text} (${l.kind})`),
    "",
    "Rules: keep every fact, figure, date, name, decision and link exactly as it is. Keep the order and the formatting (Slack markdown). No file paths, commands, codes, ids or branch names. Name a plan code by what it is, or leave it out if the sentence still reads. Do not add anything, do not summarise, do not comment on the rewrite. Reply with the rewritten message only.",
    "",
    "<message>",
    text,
    "</message>",
  ].join("\n");
  const q = query({
    prompt,
    options: {
      cwd: REPO_ROOT,
      settingSources: [],
      tools: [],
      model: runModel(choice.model, defaultCredential()),
      effort: choice.effort as EffortLevel,
      maxTurns: 1,
      persistSession: false,
      permissionMode: "default",
      canUseTool: async () => ({ behavior: "deny", message: "The rewrite has no tools." }),
      env: sandboxEnv(runEnv(defaultCredential())),
    },
  });
  let out = "";
  for await (const msg of q as AsyncIterable<SDKMessage>) {
    if (msg.type === "result" && msg.subtype === "success") out = msg.result;
  }
  out = out.replace(/^<message>\s*|\s*<\/message>$/g, "").trim();
  return out || null;
}

/** How long the rewrite may take before the message goes out with the rules-only fix. */
const REWRITE_LIMIT_MS = 45_000;

function inTime(text: string, leaks: Leak[]): Promise<string | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.error("[reader] rewrite took too long; sending the rules-only text");
      resolve(null);
    }, REWRITE_LIMIT_MS);
  });
  return Promise.race([rewriteForReader(text, leaks).catch(() => null), late]).finally(() => clearTimeout(timer));
}

/** The whole gate for one outgoing message. Never throws, and never waits more than the rewrite limit. */
export async function forReader(text: string, opts: { rewrite?: boolean } = {}): Promise<string> {
  if (!text.trim()) return text;
  try {
    const ctx = await readerContext();
    return await gateText(text, ctx, opts.rewrite === false ? undefined : inTime);
  } catch (e) {
    console.error(`[reader] gate failed, sending the rules-only text: ${(e as Error).message}`);
    const { stripLeaks } = await import("./reader.ts");
    return stripLeaks(text, {});
  }
}
