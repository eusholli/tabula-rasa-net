import { proposeAction } from "../state/actions";
import { registry } from "./tools";
import type { ToolContext, ToolResult } from "./tools/registry";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function titleFor(name: string, args: any): string {
  switch (name) {
    case "run_geo_audit_live":
      return `Run live GEO audit sweep (${args?.maxCalls ?? 40} paid calls)`;
    case "run_harvest":
      return `Harvest competitor pages (${args?.pages ?? 5} pages, ${args?.competitors ?? 4} competitors)`;
    case "run_brand_kit_refresh":
      return `Refresh brand kit from ${args?.url ?? "live site"}`;
    default:
      return name;
  }
}

// The single interception point for every agent tool call. High-impact tools do
// not execute here: they become approval requests (🟡 on the dashboard) and the
// agent is told to inform the user. Approvals execute via /api/approvals/[id],
// which re-dispatches with preApproved = true.
export async function dispatchTool(
  call: { name: string; args: unknown },
  ctx: ToolContext,
): Promise<ToolResult> {
  const tool = registry[call.name];
  if (!tool) return { error: `unknown tool ${call.name}` };

  const parsed = tool.schema.safeParse(call.args ?? {});
  if (!parsed.success) return { error: `invalid arguments: ${parsed.error.message}` };

  if (tool.risk === "act_high" && !ctx.preApproved) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const args = parsed.data as any;
    const item = proposeAction({
      source: "agent",
      toolName: tool.name,
      toolArgs: args,
      title: titleFor(tool.name, args),
      rationale: String(args?.rationale ?? "No rationale given."),
      riskTier: tool.risk,
      evidence: [],
    });
    return {
      status: "pending_approval",
      actionItemId: item.id,
      note: "Queued for CMO approval; it executes only after approval in the Approvals view. Tell the user this clearly.",
    };
  }

  try {
    const out = await tool.execute(parsed.data, ctx);
    // Tool outputs must be JSON values (AI SDK validates them): Dates from the
    // DB would fail validation, so round-trip through JSON here once.
    return JSON.parse(JSON.stringify(out)) as ToolResult;
  } catch (err) {
    return { error: (err as Error).message };
  }
}
