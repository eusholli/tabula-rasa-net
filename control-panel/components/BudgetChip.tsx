"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/api";

// The viewer's own budget for today, beside the spending badge (D9). Only the viewer's figures
// reach this page (/api/team/budget/me); nothing shows while budgets are off. Fixed copy.

interface Mine {
  spent: number;
  limit: number | null;
  resetsAt: string;
}

const usd = (n: number) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

export function BudgetChip() {
  const { data } = useSWR<{ mine: Mine | null }>("/api/team/budget/me", fetcher, { refreshInterval: 60_000, revalidateOnFocus: true, keepPreviousData: true });
  const m = data?.mine;
  if (!m) return null;
  const reset = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(m.resetsAt)).toLowerCase();
  const over = m.limit !== null && m.spent >= m.limit;
  const near = m.limit !== null && !over && m.spent >= 0.8 * m.limit;
  const text = m.limit === null ? `Today: ${usd(m.spent)}, no limit` : `Today: ${usd(m.spent)} of ${usd(m.limit)}`;
  return (
    <span className={`budget-chip${over ? " budget-chip-over" : near ? " budget-chip-near" : ""}`} title={`Your budget for today. It starts again at ${reset}.`}>
      {text}
    </span>
  );
}
