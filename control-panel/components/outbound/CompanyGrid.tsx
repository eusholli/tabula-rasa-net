"use client";

import { useMemo, useState } from "react";
import type { Company } from "@/server/state/outbound";

// The CRM's own connection-strength options, weakest first. Kept here: this is a client module,
// and the state module it types against reads the disk.
const CRM_STRENGTHS = ["Very weak", "Weak", "Good", "Strong", "Very strong"];

// The named grid: one row per company the CRM holds for the outbound loop. Rows arrive as props
// from the server page; filtering and sorting happen here and never leave the browser.
//
// Stage chips reuse the flag language from globals.css, and every chip carries its word, so the
// stage is never read from colour alone.
const STAGE_CLS: Record<string, string> = {
  qualifies: "flag-met",
  batched: "flag-met",
  contacted: "flag-met",
  replied: "flag-met",
  deal: "flag-met",
  to_enrich: "flag-ok",
  below_bar: "flag-watch",
  disqualified: "flag-none",
};

export function StageChip({ stage }: { stage: string }) {
  return <span className={`flag ${STAGE_CLS[stage] ?? "flag-none"}`}>{stage.replace("_", " ")}</span>;
}

type Mode = "signals" | "enrichment" | "pipeline" | "warm";
type SortKey = string;

interface Col {
  key: SortKey;
  head: string;
  get: (c: Company) => string | number | null;
  cell: (c: Company) => React.ReactNode;
  wide?: boolean;
}

const host = (d: string) => (d ? `https://${d}` : "");

function baseCols(): Col[] {
  return [
    {
      key: "name",
      head: "Company",
      get: (c) => c.name.toLowerCase(),
      cell: (c) => (
        <div>
          <div className="text-small font-medium text-ink">{c.name}</div>
          {c.domain && (
            <a href={host(c.domain)} target="_blank" rel="noreferrer" className="font-mono-data text-micro text-primary hover:underline">
              {c.domain}
            </a>
          )}
        </div>
      ),
    },
    {
      key: "summary",
      head: "What they do",
      get: (c) => c.summary.toLowerCase(),
      cell: (c) => <span className="line-clamp-3 text-micro text-neutral-600">{c.summary || "–"}</span>,
      wide: true,
    },
    {
      key: "stage",
      head: "Stage",
      get: (c) => c.stage,
      cell: (c) => <StageChip stage={c.stage} />,
    },
  ];
}

const scoreCol: Col = {
  key: "score",
  head: "Score",
  get: (c) => c.score,
  cell: (c) => (
    <span className="font-mono-data" title={c.stale ? `Scored under ${c.version}; push again to rescore` : c.version}>
      {c.score ?? "–"}
      {c.stale && <span className="ml-1 text-secondary">stale</span>}
    </span>
  ),
};

// Warm-path columns, shared by the pipeline and warm views. "–" means no path found, or not checked.
const warmCol: Col = {
  key: "warm",
  head: "Warm",
  get: (c) => (c.warmPaths === null ? null : (c.warmBuyerPaths ?? 0) * 1000 + c.warmPaths),
  cell: (c) => (
    <span className="font-mono-data" title="Buyer paths / all paths, from warm-paths">
      {c.warmPaths === null ? "–" : `${c.warmBuyerPaths ?? 0}/${c.warmPaths}`}
    </span>
  ),
};

const crmStrengthCol: Col = {
  key: "crmStrength",
  head: "CRM strength",
  get: (c) => (c.crmStrength ? CRM_STRENGTHS.indexOf(c.crmStrength) : null),
  cell: (c) => <span className="font-mono-data">{c.crmStrength || "–"}</span>,
};

const INTRO_CLS: Record<string, string> = {
  asked: "flag-ok",
  introduced: "flag-met",
  meeting: "flag-met",
  declined: "flag-watch",
  no_reply: "flag-watch",
};

const introCol: Col = {
  key: "intro",
  head: "Intro",
  get: (c) => c.introStatus || null,
  cell: (c) =>
    c.introStatus ? (
      <span className={`flag ${INTRO_CLS[c.introStatus] ?? "flag-none"}`}>{c.introStatus.replace("_", " ")}</span>
    ) : (
      <span className="text-neutral-400">not asked</span>
    ),
};

const crmCol: Col = {
  key: "crm",
  head: "CRM",
  get: () => null,
  cell: (c) =>
    c.crmUrl ? (
      <a href={c.crmUrl} target="_blank" rel="noreferrer" className="text-micro text-primary hover:underline">
        Open
      </a>
    ) : (
      "–"
    ),
};

function colsFor(mode: Mode, fitFields: string[]): Col[] {
  if (mode === "signals") {
    return [
      ...baseCols(),
      { key: "signal", head: "Signal", get: (c) => c.signal, cell: (c) => <span className="font-mono-data">{c.signal || "–"}</span> },
      { key: "signalDate", head: "Date", get: (c) => c.signalDate, cell: (c) => <span className="font-mono-data">{c.signalDate || "–"}</span> },
      {
        key: "signalDetail",
        head: "What fired",
        get: (c) => c.signalDetail.toLowerCase(),
        cell: (c) => (
          <span className="text-micro">
            {c.signalDetail || "–"}
            {c.signalUrl && (
              <>
                {" "}
                <a href={c.signalUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                  source
                </a>
              </>
            )}
          </span>
        ),
        wide: true,
      },
      scoreCol,
      crmCol,
    ];
  }
  if (mode === "warm") {
    const [company, , stage] = baseCols();
    return [
      company,
      stage,
      scoreCol,
      warmCol,
      {
        key: "warmStrength",
        head: "Path strength",
        get: (c) => c.warmStrength,
        cell: (c) => <span className="font-mono-data">{c.warmStrength ?? "–"}</span>,
      },
      { key: "warmGroups", head: "Through", get: (c) => c.warmGroups, cell: (c) => <span className="font-mono-data">{c.warmGroups || "–"}</span> },
      crmStrengthCol,
      introCol,
      { key: "introGroup", head: "Asked via", get: (c) => c.introGroup, cell: (c) => <span className="font-mono-data">{c.introGroup || "–"}</span> },
      crmCol,
    ];
  }
  if (mode === "pipeline") {
    return [
      ...baseCols(),
      scoreCol,
      { key: "segment", head: "Segment", get: (c) => c.segment, cell: (c) => <span className="font-mono-data">{c.segment || "–"}</span> },
      { key: "signal", head: "Signal", get: (c) => c.signal, cell: (c) => <span className="font-mono-data">{c.signal || "–"}</span> },
      { key: "block", head: "Block", get: (c) => c.block, cell: (c) => <span className="font-mono-data">{c.block || "–"}</span> },
      warmCol,
      crmStrengthCol,
      introCol,
      {
        key: "replies",
        head: "Replies",
        get: (c) => Object.values(c.replies).reduce((a, b) => a + b, 0),
        cell: (c) => (
          <span className="font-mono-data">
            {Object.entries(c.replies)
              .map(([k, n]) => `${k} ${n}`)
              .join(", ") || "–"}
          </span>
        ),
      },
      crmCol,
    ];
  }
  return [
    ...baseCols(),
    scoreCol,
    { key: "segment", head: "Segment", get: (c) => c.segment, cell: (c) => <span className="font-mono-data">{c.segment || "–"}</span> },
    {
      key: "fails",
      head: "Fails or missing",
      get: (c) => c.fails,
      cell: (c) => <span className="text-micro">{c.fails || "–"}</span>,
      wide: true,
    },
    ...fitFields.map<Col>((f) => ({
      key: `fit:${f}`,
      head: f.replaceAll("_", " "),
      get: (c) => c.fit[f] ?? null,
      cell: (c) => <span className="font-mono-data">{c.fit[f] ?? "–"}</span>,
    })),
    crmCol,
  ];
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-2">
      <span className="micro-label">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border-2 border-neutral-300 bg-panel px-2 py-1 font-mono-data text-micro"
      >
        <option value="">all</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CompanyGrid({ companies, fitFields, mode }: { companies: Company[]; fitFields: string[]; mode: Mode }) {
  const [stage, setStage] = useState("");
  const [segment, setSegment] = useState("");
  const [signal, setSignal] = useState("");
  const [intro, setIntro] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const cols = useMemo(() => colsFor(mode, fitFields), [mode, fitFields]);

  const uniq = (f: (c: Company) => string) => [...new Set(companies.map(f).filter(Boolean))].sort();
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = companies.filter(
      (c) =>
        (!stage || c.stage === stage) &&
        (!segment || c.segment === segment) &&
        (!signal || c.signal === signal) &&
        (!intro || (intro === "not asked" ? !c.introStatus : c.introStatus === intro)) &&
        (!needle || `${c.name} ${c.domain} ${c.summary}`.toLowerCase().includes(needle)),
    );
    if (!sort) return out;
    const col = cols.find((c) => c.key === sort.key);
    if (!col) return out;
    return [...out].sort((a, b) => {
      const x = col.get(a);
      const y = col.get(b);
      if (x === y) return 0;
      if (x === null || x === "") return 1;
      if (y === null || y === "") return -1;
      return (x < y ? -1 : 1) * sort.dir;
    });
  }, [companies, stage, segment, signal, intro, q, sort, cols]);

  const toggle = (key: SortKey) =>
    setSort((s) => (s?.key === key ? (s.dir === 1 ? { key, dir: -1 } : null) : { key, dir: 1 }));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <Select label="Stage" value={stage} options={uniq((c) => c.stage)} onChange={setStage} />
        <Select label="Segment" value={segment} options={uniq((c) => c.segment)} onChange={setSegment} />
        {mode === "warm" ? (
          <Select label="Intro" value={intro} options={["not asked", ...uniq((c) => c.introStatus)]} onChange={setIntro} />
        ) : (
          <Select label="Signal" value={signal} options={uniq((c) => c.signal)} onChange={setSignal} />
        )}
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, domain, what they do"
          className="min-w-[14rem] flex-1 rounded-md border-2 border-neutral-300 bg-panel px-2 py-1 text-micro"
        />
        <span className="font-mono-data text-micro text-neutral-600">
          {rows.length} of {companies.length}
        </span>
      </div>
      <div className="max-h-[70vh] overflow-auto rounded-md border-2 border-neutral-300">
        <table className="w-max min-w-full border-collapse bg-panel">
          <thead className="sticky top-0 z-20 bg-panel">
            <tr>
              {cols.map((c, i) => (
                <th
                  key={c.key}
                  className={`micro-label border-b-2 border-neutral-300 bg-panel px-3 py-2 text-left ${i === 0 ? "sticky left-0 z-30" : ""}`}
                >
                  <button type="button" onClick={() => toggle(c.key)} className="uppercase hover:text-ink">
                    {c.head}
                    {sort?.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id || r.domain} className="align-top hover:bg-neutral-100">
                {cols.map((c, i) => (
                  <td
                    key={c.key}
                    className={`border-b border-neutral-300 px-3 py-2 text-micro text-ink ${
                      c.wide ? "min-w-[16rem] max-w-[24rem]" : "whitespace-nowrap"
                    } ${i === 0 ? "sticky left-0 z-10 bg-panel" : ""}`}
                  >
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-4 text-small text-neutral-600">No company matches these filters.</p>}
      </div>
    </div>
  );
}
