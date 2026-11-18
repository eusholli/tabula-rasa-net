import type { NextRequest } from "next/server";
import { assertAuthorized } from "@/server/guard";
import { panelUser, requirePanelUser } from "@/server/identity";
import { readBudget } from "@/server/state/budget";
import { type BudgetChange, dropBudget, isApprover } from "@/server/state/web";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The daily budgets on the Ops page. GET is what the runtime last wrote, and whether the viewer may
// change it. POST only drops the change in the runtime's inbox with the login of who pressed it; the
// runtime checks again (team.ts, budgetFromPanel), and the result shows in the next GET.
export async function GET(req: NextRequest) {
  const who = panelUser(req.headers);
  return Response.json({ budget: readBudget(), mayChange: isApprover(who), viewer: who }, { headers: { "Cache-Control": "no-store" } });
}

const EMAIL = /^[^\s@]{1,100}@[^\s@]{1,100}$/;
const amount = (n: unknown, max = 10_000): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;

function parse(b: unknown): BudgetChange | string {
  const c = b as BudgetChange | null;
  if (!c || typeof c !== "object") return "Send a change.";
  if (c.kind === "grant") {
    if (c.who !== "schedule" && !EMAIL.test(String(c.who))) return "Grant to an email, or to the team.";
    if (!amount(c.amount, 500) || c.amount <= 0) return "A grant is more than $0 and at most $500.";
    return { kind: "grant", who: c.who.toLowerCase(), amount: Math.round(c.amount * 100) / 100 };
  }
  if (c.kind !== "settings") return "Send a change.";
  const out: BudgetChange = { kind: "settings" };
  if (c.defaultUsd !== undefined) {
    if (!amount(c.defaultUsd)) return "The default is a dollar amount.";
    out.defaultUsd = c.defaultUsd;
  }
  if (c.teamUsd !== undefined) {
    if (!amount(c.teamUsd)) return "The team's budget is a dollar amount.";
    out.teamUsd = c.teamUsd;
  }
  if (c.person !== undefined) {
    if (!EMAIL.test(String(c.person?.email))) return "A person's line needs their email.";
    if (!(c.person.usd === null || c.person.usd === "default" || amount(c.person.usd))) return "A person's line is an amount, no limit, or the default.";
    out.person = { email: c.person.email.toLowerCase(), usd: c.person.usd };
  }
  if (out.defaultUsd === undefined && out.teamUsd === undefined && !out.person) return "Send a change.";
  return out;
}

export async function POST(req: NextRequest) {
  const denied = assertAuthorized(req);
  if (denied) return denied;
  const who = requirePanelUser(req);
  if (who instanceof Response) return who;
  if (!isApprover(who.email)) return Response.json({ error: "Only the people allowed to approve the team's work can change budgets." }, { status: 403 });
  const change = parse(await req.json().catch(() => null));
  if (typeof change === "string") return Response.json({ error: change }, { status: 400 });
  return Response.json(dropBudget(who.email, change), { status: 202 });
}
