import type { z } from "zod";

export type RiskTier = "read" | "act_low" | "act_high";

export interface ToolContext {
  threadId: string;
  preApproved?: boolean;
}

export type ToolResult = Record<string, unknown>;

// The complete internal-calling surface of the CMO agent. Each tool is a typed
// in-process function with a risk tier; risk tiers drive the HITL policy gate.
// execute takes validated args (z.infer of schema); typed as any here so the
// registry can hold heterogeneous tools without generics gymnastics.
export interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  risk: RiskTier;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  execute: (args: any, ctx: ToolContext) => Promise<ToolResult>;
}
