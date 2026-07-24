import fs from "node:fs";
import path from "node:path";
import { anthropic } from "@ai-sdk/anthropic";
import { convertToModelMessages, stepCountIs, streamText, tool, type UIMessage } from "ai";
import { COMPANY_NAME, paths } from "../paths";
import { dispatchTool } from "./policy";
import { registry } from "./tools";
import type { ToolContext } from "./tools/registry";

const MODEL = process.env.CMO_MODEL ?? "claude-sonnet-4-5";

function buildSystemPrompt(): string {
  const persona = fs
    .readFileSync(path.join(process.cwd(), "server", "agent", "system-prompt.md"), "utf8")
    .replaceAll("{{COMPANY_NAME}}", COMPANY_NAME);
  const strategy = fs.existsSync(paths.strategy)
    ? fs.readFileSync(paths.strategy, "utf8").slice(0, 6000)
    : "(strategy.md missing)";
  return `${persona}\n\n## Current strategy.md (excerpt)\n\n${strategy}`;
}

// One streaming agent turn with the full internal tool registry. The policy gate
// inside dispatchTool is what makes high-impact calls park as approvals.
export async function createCmoStream(messages: UIMessage[], ctx: ToolContext) {
  const tools = Object.fromEntries(
    Object.values(registry).map((t) => [
      t.name,
      tool({
        description: `${t.description} [risk: ${t.risk}]`,
        inputSchema: t.schema,
        execute: (args: unknown) => dispatchTool({ name: t.name, args }, ctx),
      }),
    ]),
  );

  return streamText({
    model: anthropic(MODEL),
    system: buildSystemPrompt(),
    messages: await convertToModelMessages(messages),
    tools,
    stopWhen: stepCountIs(8),
  });
}
