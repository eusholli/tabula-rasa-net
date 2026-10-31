import { spawn } from "node:child_process";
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

export function externalServer(deps: ExternalDeps): McpSdkServerConfigWithInstance {
  const requestExternal = tool(
    "request_external",
    "Run a command that spends money, sends, posts, or creates something in a vendor tool (a paid harvest, a deep-research dispatch, a Buffer push, an IndexNow ping, an ESP send). Those hosts are blocked in Bash. The user sees the exact command and your reason in Slack and approves or declines; on approval it runs in your worktree and you get its output. If declined, continue without it and say so in your summary.",
    {
      command: z.string().describe("The exact shell command, run from the worktree root."),
      why: z.string().describe("One line for the user: what this buys and roughly what it costs."),
    },
    (args) => handleRequest(deps, args),
  );
  return createSdkMcpServer({ name: "team", version: "1.0.0", tools: [requestExternal], alwaysLoad: true });
}
