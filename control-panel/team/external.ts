import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createSdkMcpServer, tool, type McpSdkServerConfigWithInstance, type SdkMcpToolDefinition } from "@anthropic-ai/claude-agent-sdk";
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
  /**
   * Offers one file to the person on a card: a markdown document is exported as
   * Word and PDF and they tap the format they want; anything else is offered as
   * it is on disk. Resolves to what was offered, in words, for the tool result.
   */
  show: (relPath: string, opts: { title?: string; note?: string }) => Promise<string>;
  trace: (entry: Record<string, unknown>) => void;
}

/**
 * publish_document (show_file is the old name, kept so older skill text still
 * works): the person reads in Slack and sees nothing of the run but what is
 * sent to them. A document goes from disk, not retyped by the model, which
 * could drift from what the file says, and is offered on a card as a file they
 * can edit, so a person on a phone downloads only the format they need.
 */
export async function handleShow(deps: ShowDeps, { path: p, title, note }: { path: string; title?: string; note?: string }, name = "publish_document"): Promise<CallToolResult> {
  const fail = (text: string): CallToolResult => {
    deps.trace({ tool: name, input: p, decision: "refused", reason: text });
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
  if (stat.size > SHOW_LIMIT) return fail(`${rel} is ${Math.round(stat.size / 1024)} KB; ${name} sends files up to ${SHOW_LIMIT / 1024} KB. Summarise it instead.`);
  let sent: string;
  try {
    sent = await deps.show(rel, { title, note });
  } catch (err) {
    return fail(`Sending ${rel} failed: ${(err as Error).message}`);
  }
  deps.trace({ tool: name, input: rel, decision: "posted" });
  return { content: [{ type: "text", text: `${sent} Do not paste it into your answer as well, and do not mention its path.` }] };
}

/** The structured close of a run: what the runtime renders for the user, instead of free text. */
export interface RunReport {
  headline: string;
  summary: string;
  decisions_needed?: string[];
  next_steps?: { to: string; action: string; why: string; skill?: string; source?: string }[];
  documents?: string[];
}

const reportSchema = {
  headline: z.string().describe("One sentence: what the user most needs to know or act on. Plain words, no file names, codes or tags."),
  summary: z.string().describe("A short plain account for the CEO: what you found or did and what it means. Slack markdown; links as <url|name>. No paths, commands, codes, [S#] tags or agent ids."),
  decisions_needed: z.array(z.string()).optional().describe("Each choice you made that the user should confirm, as one plain sentence."),
  next_steps: z
    .array(
      z.object({
        to: z.string().describe("The agent id that should act, e.g. content."),
        action: z.string().describe("What it should do, in one sentence the user can read."),
        why: z.string().describe("Why, in one short clause."),
        skill: z.string().optional().describe("The receiver's skill, when you know it."),
        source: z.string().optional().describe("Repo path of the file that prompts it, so whoever runs the step starts from it. A next step is a recommendation the user reads; it starts nothing."),
      }),
    )
    .optional(),
  documents: z.array(z.string()).optional().describe("Repo paths of documents to offer the user, who downloads Word or PDF from a card, if you have not already offered them with publish_document."),
};

/**
 * The save in a conversation. Resolves to what the model is told: either that
 * the save will happen when the turn ends, or why it cannot (not the user's
 * turn, or verify failed on a document, with its output to fix).
 */
export type SaveHandler = (summary: string) => Promise<{ ok: boolean; text: string }>;

/**
 * Hands the user's request, and the thread with it, to the agent whose card owns the work: the
 * same as the user starting the message with that agent's name. Resolves to what the model is told.
 */
export type HandoffHandler = (to: string, why: string) => Promise<{ ok: boolean; text: string }>;

export function externalServer(deps: ExternalDeps & { show?: ShowDeps["show"]; report?: (r: RunReport) => void; save?: SaveHandler; handoff?: HandoffHandler }): McpSdkServerConfigWithInstance {
  const requestExternal = tool(
    "request_external",
    "Run a command that spends money, sends, posts, or creates something in a vendor tool (a paid search, a deep-research dispatch, a Buffer push, an IndexNow ping, an ESP send). Those hosts are blocked in Bash. A competitor harvest is not one: it is free, so run it in Bash. An approver approves or declines, seeing your reason; the exact command is kept in the operator log and is what runs. On approval it runs in your worktree and you get its output. If declined, continue without it and say so in your report.",
    {
      command: z.string().describe("The exact shell command, run from the worktree root."),
      why: z.string().describe("One plain sentence for the CEO: what this buys and roughly what it costs. No commands, paths or codes."),
    },
    (args) => handleRequest(deps, args),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tools: SdkMcpToolDefinition<any>[] = [requestExternal];
  const show = deps.show;
  if (show) {
    const args = {
      path: z.string().describe("The file's path relative to the repo root, e.g. research/content/2026-11-01/post.md."),
      title: z.string().optional().describe("The document's name as the user should see it, e.g. 'Market strategy'. Use the same title each time you offer the document, and never put a version or draft number in it: the library numbers the versions."),
      note: z.string().optional().describe("What changed in this version, in one plain sentence."),
    };
    const desc =
      "Offer a document from this worktree to the user in the thread where they asked. A markdown document is exported as Word and PDF, cleaned of tags, codes and paths, and kept in the user's document library as a new version; the user gets a card in the thread and downloads the format they want. A finished PDF you built yourself is kept in the library as it is, as a new version. Any other file is offered as it is, and the library does not keep it. Offer the document the user is working on each time it changes, and not your working files: earlier drafts, copies kept for comparison or notes for yourself. A version already offered in this conversation is not sent again. Do not tell the user you have sent them a file: say the document is ready on the card. The user cannot see your files, your tool output or this transcript, so this is how they read a draft, a finding or any document. Never paste a whole document into your answer instead.";
    tools.push(tool("publish_document", desc, args, (a) => handleShow({ cwd: deps.cwd, show, trace: deps.trace }, a, "publish_document")));
    tools.push(tool("show_file", `The old name for publish_document; it does the same. ${desc}`, args, (a) => handleShow({ cwd: deps.cwd, show, trace: deps.trace }, a, "show_file")));
  }
  const report = deps.report;
  if (report) {
    tools.push(
      tool(
        "report",
        "Close the run with a structured report. Call it once, as your last step. The runtime turns it into the message the CEO reads and offers the documents you list on cards. Next steps are recommendations the user reads: none of them starts work for another agent. Write every field for someone who has never seen this system.",
        reportSchema,
        async (a) => {
          report(a as RunReport);
          deps.trace({ tool: "report", input: a.headline.slice(0, 200), decision: "recorded" });
          return { content: [{ type: "text", text: "Report recorded. End your turn now with one line saying you have reported." }] };
        },
      ),
    );
  }
  const save = deps.save;
  if (save) {
    tools.push(
      tool(
        "save_changes",
        "Save this conversation's changes, when the user has said in the thread that they agree. It checks every changed document with verify first; if one fails, fix it and call again. The save happens when you end your turn, and the user is then offered the saved documents on cards. Only a turn the user's own reply started can save: in any other turn, ask them whether to save instead.",
        { summary: z.string().describe("What is being saved, in one plain sentence for the CEO.") },
        async (a) => {
          const r = await save(a.summary);
          deps.trace({ tool: "save_changes", input: a.summary.slice(0, 200), decision: r.ok ? "accepted" : "refused" });
          return { content: [{ type: "text", text: r.text }], isError: !r.ok };
        },
      ),
    );
  }
  const handoff = deps.handoff;
  if (handoff) {
    tools.push(
      tool(
        "hand_off",
        "Hand the user's request, and this thread, to the agent whose card owns the work, when it is not yours: a document another agent owns, or a job its card describes. It is the same as the user starting their message with that agent's name. Call it before doing any of the work and change no file; when it is accepted, end your turn without answering the request. Never hand off work your own card owns.",
        {
          to: z.string().describe("The agent id that owns the work, e.g. company."),
          why: z.string().describe("Why it is theirs, as one short clause the user reads, e.g. 'it owns the strategy'."),
        },
        async (a) => {
          const r = await handoff(a.to, a.why);
          deps.trace({ tool: "hand_off", input: `${a.to}: ${a.why}`.slice(0, 200), decision: r.ok ? "accepted" : "refused" });
          return { content: [{ type: "text", text: r.text }], isError: !r.ok };
        },
      ),
    );
  }
  return createSdkMcpServer({ name: "team", version: "1.0.0", tools, alwaysLoad: true });
}
