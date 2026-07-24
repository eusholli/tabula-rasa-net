import { actHighTools, actLowTools } from "./act-tools";
import { readTools } from "./read-tools";
import type { ToolDef } from "./registry";

export const registry: Record<string, ToolDef> = Object.fromEntries(
  [...readTools, ...actLowTools, ...actHighTools].map((t) => [t.name, t]),
);

export type { RiskTier, ToolContext, ToolDef, ToolResult } from "./registry";
