"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { fetcher, postJson } from "@/lib/api";
import type { BudgetRow, BudgetStatus } from "@/server/state/budget";

// The daily budgets on the Ops page (team/budget.ts, agent-team.md "Budgets"): the default, the
// team's own budget, a line per person, today's spend, and a grant for today. Approvers change
// them; everyone else reads. The runtime decides and writes the result, so a change shows as sent
// until the status file moves.

const money = (n: number) => `$${n.toFixed(2)}`;
const amountOf = (raw: string): number | null => {
  const n = Number(raw.trim().replace(/^\$/, ""));
  return Number.isFinite(n) && n >= 0 && n <= 10_000 ? Math.round(n * 100) / 100 : null;
};

function line(p: BudgetRow): string {
  if (p.who === "schedule") return "team budget";
  if (p.own === null) return "no limit (own line)";
  if (p.own !== undefined) return `${money(p.own)} (own line)`;
  return p.approver ? "no limit (approver)" : "default";
}

export function BudgetSettings() {
  const { data, mutate } = useSWR<{ budget: BudgetStatus | null; mayChange: boolean; viewer: string | null }>("/api/team/budget", fetcher, {
    refreshInterval: 30_000,
    revalidateOnFocus: true,
  });
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [def, setDef] = useState("");
  const [team, setTeam] = useState("");
  const [email, setEmail] = useState("");
  const [own, setOwn] = useState("");

  // After a change, look again every few seconds until the runtime writes the file again: `sent`
  // holds the file's time when the change went, so no browser clock is compared with the runtime's.
  const at = data?.budget?.updatedAt ?? "";
  const waiting = sent !== null && at === sent;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void mutate(), 3_000);
    return () => clearInterval(t);
  }, [waiting, mutate]);

  if (!data) return null;
  const b = data.budget;
  const may = data.mayChange;

  const send = async (change: object) => {
    setError(null);
    try {
      await postJson("/api/team/budget", change);
      setSent(at);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const grant = (who: string, amount: number) => void send({ kind: "grant", who, amount });

  if (!b) {
    return (
      <section>
        <h2 className="mb-3 text-h3">Daily budgets</h2>
        <div className="panel-empty p-5 text-small text-neutral-600">The team runtime has not reported budgets yet. It writes them when it starts.</div>
      </section>
    );
  }

  const zone = b.timezone.replace(/^.*\//, "").replace(/_/g, " ");
  return (
    <section>
      <h2 className="mb-1 text-h3">Daily budgets</h2>
      <p className="mb-3 max-w-[var(--container-max-prose)] text-small text-neutral-600">
        {b.on
          ? `Each person's model cost today, checked before each turn. Over budget, their next message waits and a card asks the approvers in #approvals for more. The day starts at midnight in ${zone} (${b.timezone}); grants last until then. Next reset ${new Date(b.resetsAt).toLocaleString()}.`
          : "Budgets are off: the roster names no approver, so nothing is checked. The figures below are what each person has spent today."}
      </p>

      <div className="mb-3 flex flex-wrap gap-x-6 gap-y-2 font-mono-data text-micro">
        <span>default per person: {money(b.defaultUsd)}</span>
        <span>team (scheduled jobs): {money(b.teamUsd)}</span>
      </div>

      {may ? (
        <div className="mb-4 flex flex-wrap items-end gap-3 text-micro">
          <label className="flex flex-col gap-1">
            default ($)
            <input className="w-24 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1" value={def} onChange={(e) => setDef(e.target.value)} placeholder={String(b.defaultUsd)} inputMode="decimal" />
          </label>
          <label className="flex flex-col gap-1">
            team ($)
            <input className="w-24 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1" value={team} onChange={(e) => setTeam(e.target.value)} placeholder={String(b.teamUsd)} inputMode="decimal" />
          </label>
          <button
            className="tag-lockup rounded-md border-2 border-neutral-300 px-3 py-1.5 transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
            disabled={waiting || (amountOf(def) === null && amountOf(team) === null)}
            onClick={() => {
              const d = def.trim() ? amountOf(def) : null;
              const t = team.trim() ? amountOf(team) : null;
              if (def.trim() && d === null) return setError("The default is a dollar amount.");
              if (team.trim() && t === null) return setError("The team's budget is a dollar amount.");
              void send({ kind: "settings", ...(d !== null ? { defaultUsd: d } : {}), ...(t !== null ? { teamUsd: t } : {}) }).then(() => {
                setDef("");
                setTeam("");
              });
            }}
          >
            Set
          </button>
          <span className="mx-2 text-neutral-400">|</span>
          <label className="flex flex-col gap-1">
            person (email)
            <input className="w-56 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" />
          </label>
          <label className="flex flex-col gap-1">
            their budget
            <input className="w-28 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="$, none, default" />
          </label>
          <button
            className="tag-lockup rounded-md border-2 border-neutral-300 px-3 py-1.5 transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
            disabled={waiting || !email.includes("@") || !own.trim()}
            onClick={() => {
              const raw = own.trim().toLowerCase();
              const usd = raw === "none" ? null : raw === "default" ? "default" : amountOf(raw);
              if (usd === null && raw !== "none") return setError("Their budget is a dollar amount, none for no limit, or default.");
              void send({ kind: "settings", person: { email: email.trim(), usd } }).then(() => {
                setEmail("");
                setOwn("");
              });
            }}
          >
            Set line
          </button>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full font-mono-data text-micro">
          <thead className="text-left text-neutral-600">
            <tr>
              <th className="py-1 pr-4 font-normal">who</th>
              <th className="py-1 pr-4 font-normal">budget</th>
              <th className="py-1 pr-4 text-right font-normal">spent today</th>
              <th className="py-1 pr-4 text-right font-normal">today&apos;s limit</th>
              <th className="py-1 pr-4 text-right font-normal">granted</th>
              <th className="py-1 pr-4 font-normal">request</th>
              {may ? <th className="py-1 font-normal">grant for today</th> : null}
            </tr>
          </thead>
          <tbody>
            {b.people.map((p) => {
              const self = p.who === data.viewer?.toLowerCase();
              return (
                <tr key={p.who} className="border-t border-neutral-300">
                  <td className="py-1 pr-4 break-all">{p.who === "schedule" ? "team (scheduled jobs)" : p.who}</td>
                  <td className="py-1 pr-4">{line(p)}</td>
                  <td className="py-1 pr-4 text-right">{money(p.spent)}</td>
                  <td className="py-1 pr-4 text-right">{p.limit === null ? "none" : money(p.limit)}</td>
                  <td className="py-1 pr-4 text-right">{p.granted ? money(p.granted) : ""}</td>
                  <td className="py-1 pr-4">{p.asking === "open" ? "waiting for an approver" : p.asking === "refused" ? "refused today" : ""}</td>
                  {may ? (
                    <td className="py-1">
                      {p.limit === null || p.who.startsWith("slack:") ? null : (
                        <span className="flex gap-2">
                          {[5, 10].map((n) => (
                            <button key={n} className="underline hover:text-primary disabled:opacity-50" disabled={waiting} onClick={() => grant(p.who, n)} title={self ? "The runtime refuses your own grant while another approver exists." : undefined}>
                              +${n}
                            </button>
                          ))}
                        </span>
                      )}
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-1 font-mono-data text-micro text-neutral-600">
        updated {new Date(b.updatedAt).toLocaleTimeString()}
        {waiting ? <span> · sent; the runtime applies it within a minute</span> : null}
        {error ? <span className="text-secondary"> · {error}</span> : null}
      </div>
    </section>
  );
}
