"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { fetcher, postJson } from "@/lib/api";
import type { BenchRow, ChangeResult, HarnessEffective, HarnessName, HarnessStatus } from "@/server/state/harness";

// The agent harness switch (team/harness-setting.ts). Claude Code runs everything by default;
// switched to Strands, the public-web research skills run on the OpenRouter model picked here.
// Approvers change it; everyone else sees it read-only. The runtime decides and writes the result,
// so a change shows as waiting until the status file moves.

const EFFECTIVE: Record<HarnessEffective, string> = {
  off: "Every run uses Claude Code.",
  on: "Research runs use Strands on the model below. Every other run uses Claude Code.",
  nokey: "Strands is switched on but cannot run without an OpenRouter key, so every run uses Claude Code.",
  nocredit: "Strands is switched on, but OpenRouter has no credit now, so research runs use Claude Code until it returns.",
};

const RESULT: Record<ChangeResult, string> = {
  ok: "Changed.",
  "not-approver": "The runtime refused: only an approver can change this.",
  "unknown-model": "The runtime refused: that model is not in OpenRouter's list of models that take tools.",
  "no-key": "The runtime refused: Strands needs OPENROUTER_API_KEY.",
  "bad-request": "The runtime could not read the change.",
};

const pct = (n: number | null) => (n === null ? "–" : `${Math.round(n * 100)}%`);
const usd = (n: number) => (n < 1 ? n.toFixed(2) : n.toFixed(n < 10 ? 2 : 0));

function benchLine(b: BenchRow | undefined): string {
  if (!b) return "";
  return ` · bench ${b.date}: truth ${pct(b.truthPassRate)}, depth ${pct(b.depthShare)}, judge ${pct(b.judgeWinRate)}${b.medianCostUsd === null ? "" : `, $${b.medianCostUsd.toFixed(2)}/run`}`;
}

export function HarnessSwitch() {
  const { data, mutate } = useSWR<{ harness: (HarnessStatus & { stale: boolean }) | null; mayChange: boolean }>("/api/team/harness", fetcher, {
    refreshInterval: 30_000,
    revalidateOnFocus: true,
  });
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState<string>("");
  const [query, setQuery] = useState("");
  const h = data?.harness ?? null;

  // A change is done when the runtime reports the inbox message it came in: no clock comparison,
  // so a browser clock ahead of the runtime's cannot leave the page waiting.
  const waiting = !!pending && h?.lastChange?.id !== pending;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void mutate(), 3_000);
    return () => clearInterval(t);
  }, [waiting, mutate]);

  if (!data) return null;

  const send = async (harness: HarnessName, m?: string) => {
    setError(null);
    try {
      const { id } = await postJson<{ id: string }>("/api/team/harness", { harness, ...(m ? { model: m } : {}) });
      setPending(id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!h) {
    return (
      <section>
        <h2 className="mb-3 text-h3">Agent harness</h2>
        <div className="panel-empty p-5 text-small text-neutral-600">
          The team runtime has not reported its harness yet. It writes this when it starts.
        </div>
      </section>
    );
  }

  const strands = h.setting.harness === "strands";
  const choice = model || h.setting.model;
  const may = data.mayChange && !waiting;
  const benchFor = (id: string) => h.bench.find((b) => b.harness === "strands" && b.model === id);
  const ccBench = h.bench.find((b) => b.harness === "claude-code");
  const current = h.models.find((m) => m.id === h.setting.model);
  // Every word of the search must appear in the slug or the name, so "deepseek flash" finds them all.
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? h.models.filter((m) => words.every((w) => `${m.id} ${m.name}`.toLowerCase().includes(w))) : h.models;
  // The chosen model stays in the list whatever the search, so the select never shows a model it does not hold.
  const chosenModel = h.models.find((m) => m.id === choice);
  const options = chosenModel && !shown.includes(chosenModel) ? [chosenModel, ...shown] : shown;
  const lastResult = h.lastChange && h.lastChange.result !== "ok" ? RESULT[h.lastChange.result] : null;

  return (
    <section>
      <h2 className="mb-3 text-h3">Agent harness</h2>
      <div className="panel space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Agent harness">
          {(["claude-code", "strands"] as const).map((name) => {
            const chosen = h.setting.harness === name;
            const blocked = name === "strands" && !h.openrouterKey;
            return (
              <button
                key={name}
                role="radio"
                aria-checked={chosen}
                disabled={!may || chosen || blocked}
                onClick={() => void send(name, name === "strands" ? choice : undefined)}
                className={`tag-lockup rounded-md border-2 px-3 py-1.5 text-micro transition-colors disabled:cursor-default ${
                  chosen ? "border-primary text-primary" : "border-neutral-300 hover:border-primary hover:text-primary disabled:opacity-50"
                }`}
              >
                {name === "claude-code" ? "Claude Code" : "Strands (OpenRouter)"}
              </button>
            );
          })}
          {waiting ? <span className="micro-label">waiting for the team runtime…</span> : null}
        </div>

        <p className="text-small">{EFFECTIVE[h.effective]}</p>

        {!h.openrouterKey ? (
          <p className="max-w-[var(--container-max-prose)] text-small text-secondary">
            The Strands harness runs on OpenRouter only. Set OPENROUTER_API_KEY in the repo&apos;s .env (on a server,
            /etc/mkt-agents/&lt;slug&gt;.env) and restart the team runtime.
          </p>
        ) : null}

        <p className="text-micro text-neutral-600">
          Strands takes only these skills: {h.skills.join(", ")}. Conversations stay on the harness they started on.
          {ccBench ? ` Claude Code${benchLine(ccBench)}.` : ""}
        </p>

        {strands || data.mayChange ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2">
              <span className="micro-label">Find</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="deepseek, qwen, flash…"
                disabled={!may || !h.openrouterKey || h.models.length === 0}
                className="w-48 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1 font-mono-data text-micro"
              />
              <span className="font-mono-data text-micro text-neutral-600">
                {shown.length} of {h.models.length}
              </span>
            </label>
            <label className="flex items-center gap-2">
              <span className="micro-label">Strands model</span>
              <select
                value={choice}
                onChange={(e) => setModel(e.target.value)}
                disabled={!may || !h.openrouterKey || h.models.length === 0}
                className="max-w-full rounded-md border-2 border-neutral-300 bg-panel px-2 py-1 font-mono-data text-micro"
              >
                {current || h.models.length === 0 ? null : <option value={h.setting.model}>{h.setting.model}</option>}
                {options.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} · ${usd(m.inPerM)}/${usd(m.outPerM)} per M{m.context ? ` · ${Math.round(m.context / 1000)}K` : ""}
                    {benchLine(benchFor(m.id))}
                  </option>
                ))}
              </select>
            </label>
            {data.mayChange && strands && choice !== h.setting.model ? (
              <button
                disabled={!may}
                onClick={() => void send("strands", choice)}
                className="tag-lockup rounded-md border-2 border-neutral-300 px-3 py-1.5 text-micro transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
              >
                Use this model
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="font-mono-data text-micro text-neutral-600">
          {strands ? `model ${h.setting.model}${current ? ` ($${usd(current.inPerM)} in, $${usd(current.outPerM)} out per M)` : ""}${benchLine(benchFor(h.setting.model))} · ` : ""}
          set by {h.setting.source === "panel" ? `the panel${h.setting.at ? `, ${new Date(h.setting.at).toLocaleString()}` : ""}` : ".env"}
          {h.stale ? " · runtime not reporting (stale)" : ""}
          {data.mayChange ? "" : " · read-only: only approvers can change this"}
        </div>
        {lastResult ? <p className="text-small text-secondary">{lastResult}</p> : null}
        {error ? <p className="text-small text-secondary">{error}</p> : null}
      </div>
    </section>
  );
}
