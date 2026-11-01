import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { MODEL_ENV } from "./sandbox.ts";

/**
 * Class C work (agent-team.md): a command that spends money, sends, posts or
 * creates something in a vendor tool. Inside the sandbox those hosts are
 * blocked, so the run asks for it here instead. The handler shows the user the
 * exact command and why, waits for Approve, and only then runs it, outside the
 * sandbox, in the run's worktree, with the run's environment.
 *
 * The user approves a command, not a description of one, so what runs is
 * exactly what the card showed.
 */

/** How long an approved command may run. A paid harvest or audit sweep takes minutes, not hours. */
const RUN_LIMIT_MS = 30 * 60 * 1000;
const OUTPUT_TAIL = 8000;

export interface ExternalDeps {
  cwd: string;
  env: Record<string, string | undefined>;
  /** Shows the card and resolves true on Approve. */
  approve: (title: string, detail: string) => Promise<boolean>;
  trace: (entry: Record<string, unknown>) => void;
  /**
   * Files the run changed outside what its card owns. An approved command runs
   * the worktree's scripts with the keys and an open network, so it never runs
   * against a script the sandboxed run could have rewritten.
   */
  unowned?: () => Promise<string[]>;
}

export function runCommand(command: string, cwd: string, env: Record<string, string | undefined>): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn("bash", ["-c", command], {
      cwd,
      // The vendor keys, but never the runtime's model or Slack credentials.
      env: Object.fromEntries(Object.entries({ ...process.env, ...env }).filter(([k, v]) => v !== undefined && !MODEL_ENV.includes(k))) as NodeJS.ProcessEnv,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    const keep = (d: Buffer) => {
      out = (out + d.toString()).slice(-OUTPUT_TAIL * 2);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => child.kill("SIGTERM"), RUN_LIMIT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, output: out.slice(-OUTPUT_TAIL) });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: null, output: err.message });
    });
  });
}

export async function handleRequest(deps: ExternalDeps, { command, why }: { command: string; why: string }): Promise<CallToolResult> {
  const stray = (await deps.unowned?.()) ?? [];
  if (stray.length) {
    deps.trace({ tool: "request_external", input: command.slice(0, 500), decision: "refused", stray });
    return {
      content: [
        {
          type: "text",
          text: `Refused before asking the user: this run changed files its card does not own (${stray.slice(0, 10).join(", ")}), and an approved command runs outside the sandbox against this worktree. Delete new files with rm and restore changed ones with \`git show HEAD:<path> > <path>\`, then call request_external again.`,
        },
      ],
      isError: true,
    };
  }
  const ok = await deps.approve(why.slice(0, 150), command);
  deps.trace({ tool: "request_external", input: command.slice(0, 500), decision: ok ? "approved" : "declined" });
  if (!ok) {
    return { content: [{ type: "text", text: "The user declined this. Do not ask again in this run; continue without it and list it in your summary." }], isError: true };
  }
  const r = await runCommand(command, deps.cwd, deps.env);
  deps.trace({ tool: "request_external", input: command.slice(0, 500), exit: r.code });
  return { content: [{ type: "text", text: `exit ${r.code}\n${r.output}` }], isError: r.code !== 0 };
}

/** Larger than any document the skills write; a file past it is data, not something to read in Slack. */
const SHOW_LIMIT = 512 * 1024;

export interface ShowDeps {
  cwd: string;
  /** Posts the file where the person asked. */
  show: (relPath: string, content: string) => Promise<void>;
  trace: (entry: Record<string, unknown>) => void;
}

/**
 * show_file: the person reads in Slack and sees nothing of the run but what is
 * posted to them. So a file is posted from disk as it is, rather than retyped
 * by the model, which could drift from what the file says.
 */
export async function handleShow(deps: ShowDeps, { path: p }: { path: string }): Promise<CallToolResult> {
  const fail = (text: string): CallToolResult => {
    deps.trace({ tool: "show_file", input: p, decision: "refused", reason: text });
    return { content: [{ type: "text", text }], isError: true };
  };
  const abs = path.resolve(deps.cwd, p);
  const rel = path.relative(deps.cwd, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return fail(`${p} is outside this worktree. Give a path relative to the repo root.`);
  if (rel.split(path.sep).some((seg) => seg === ".env" || seg.startsWith(".env."))) return fail("That file holds credentials.");
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    return fail(`${rel} does not exist in this worktree.`);
  }
  if (!stat.isFile()) return fail(`${rel} is not a file.`);
  if (stat.size > SHOW_LIMIT) return fail(`${rel} is ${Math.round(stat.size / 1024)} KB; show_file posts files up to ${SHOW_LIMIT / 1024} KB. Summarise it instead.`);
  try {
    await deps.show(rel, fs.readFileSync(abs, "utf8"));
  } catch (err) {
    return fail(`Posting ${rel} failed: ${(err as Error).message}`);
  }
  deps.trace({ tool: "show_file", input: rel, decision: "posted" });
  return { content: [{ type: "text", text: `Posted ${rel} to the user. Do not paste it into your answer as well.` }] };
}

export function externalServer(deps: ExternalDeps & { show?: ShowDeps["show"] }): McpSdkServerConfigWithInstance {
  const requestExternal = tool(
    "request_external",
    "Run a command that spends money, sends, posts, or creates something in a vendor tool (a paid harvest, a deep-research dispatch, a Buffer push, an IndexNow ping, an ESP send). Those hosts are blocked in Bash. The user sees the exact command and your reason in Slack and approves or declines; on approval it runs in your worktree and you get its output. If declined, continue without it and say so in your summary.",
    {
      command: z.string().describe("The exact shell command, run from the worktree root."),
      why: z.string().describe("One line for the user: what this buys and roughly what it costs."),
    },
    (args) => handleRequest(deps, args),
  );
  const show = deps.show;
  const showFile = show
    ? tool(
        "show_file",
        "Post a file from this worktree to the user, exactly as it is on disk, in the Slack thread where they asked. The user cannot see your files, your tool output or this transcript, so this is how they read a draft, a finding or any document. Never paste a whole document into your answer instead.",
        { path: z.string().describe("The file's path relative to the repo root, e.g. research/content/2026-11-01/post.md.") },
        (args) => handleShow({ cwd: deps.cwd, show, trace: deps.trace }, args),
      )
    : null;
  return createSdkMcpServer({ name: "team", version: "1.0.0", tools: showFile ? [requestExternal, showFile] : [requestExternal], alwaysLoad: true });
}
