import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { CompanyGrid, StageChip } from "@/components/outbound/CompanyGrid";
import {
  FUNNEL,
  INTRO_MADE,
  NOISE_FLOOR,
  STAGES,
  loadOutbound,
  type Company,
  type OutboundView,
  type Rate,
  type Run,
} from "@/server/state/outbound";

export const dynamic = "force-dynamic";

// The outbound loop, from the first signal to a deal. Signals and Enrichment read the count-only
// run log and the CRM's companies; Pipeline reads the same companies past the batch, and the
// pull's counts. Company names come only from the ignored raw/ pull, behind the console's auth.
const TABS = [
  { id: "signals", label: "Signals" },
  { id: "enrichment", label: "Enrichment" },
  { id: "warm", label: "Warm intros" },
  { id: "pipeline", label: "Pipeline" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function OutboundPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const raw = (await searchParams).tab;
  const tab: Tab = TABS.some((t) => t.id === raw) ? (raw as Tab) : "signals";
  const v = loadOutbound();

  return (
    <div className="space-y-section-sm">
      <Link href="/campaigns" className="tag-lockup text-micro text-primary hover:underline">
        ← Campaigns
      </Link>

      <div>
        <div className="micro-label">Outbound</div>
        <h1 className="mt-1 text-h2">From signal to deal</h1>
        <div className="mt-1 font-mono-data text-micro text-neutral-600">
          {v.crm} · companies pulled {v.pulledAt ? stamp(v.pulledAt) : "never"} · runs from {v.runsFrom ?? "nowhere yet"}{" "}
          · contract {v.contractCurrent || "unknown"}
        </div>
      </div>

      <StageStrip v={v} />

      <nav className="flex gap-2 border-b-2 border-neutral-300" aria-label="Outbound views">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={`/campaigns/outbound?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-[2px] border-b-2 px-3 py-2 text-small ${
              tab === t.id ? "border-primary text-ink" : "border-transparent text-neutral-600 hover:text-ink"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "signals" && <SignalsTab v={v} />}
      {tab === "enrichment" && <EnrichmentTab v={v} />}
      {tab === "warm" && <WarmTab v={v} />}
      {tab === "pipeline" && <PipelineTab v={v} />}
    </div>
  );
}

const stamp = (iso: string) => iso.slice(0, 16).replace("T", " ");

// Where every company stands right now, in loop order. A count, not a chart: eight numbers read
// faster as numbers.
function StageStrip({ v }: { v: OutboundView }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {STAGES.map((s) => (
        <div key={s} className="panel p-3">
          <StageChip stage={s} />
          <div className="mt-2 font-mono-data text-h3 text-ink">{v.stageCounts[s] ?? 0}</div>
        </div>
      ))}
    </div>
  );
}

function RateTile({ r, note }: { r: Rate; note?: string }) {
  return (
    <div className="panel p-5">
      <div className="micro-label">{r.label}</div>
      <div className="stat mt-2">{r.display}</div>
      <div className="mt-2 flex flex-wrap items-center gap-2 font-mono-data text-micro text-neutral-600">
        <StatusBadge s={r.flag} />
        <span>
          n={r.n}
          {r.target !== undefined && ` · target ${r.direction === "lte" ? "≤" : "≥"} ${fmtTarget(r)}`}
          {r.n > 0 && r.n < NOISE_FLOOR && " · under 20, noise"}
        </span>
      </div>
      {note && <p className="mt-2 text-micro text-neutral-600">{note}</p>}
    </div>
  );
}

const fmtTarget = (r: Rate) =>
  r.target === undefined ? "" : r.key.includes("credits") ? String(r.target) : `${Math.round(r.target * 100)}%`;

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="panel p-5">
      <div className="micro-label">{label}</div>
      <div className="stat mt-2">{value}</div>
      {note && <p className="mt-2 text-micro text-neutral-600">{note}</p>}
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="panel p-6">
      <h2 className="text-h3">{title}</h2>
      {note && <p className="mt-1 text-micro text-neutral-600">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Th({ children, right = false }: { children?: React.ReactNode; right?: boolean }) {
  return (
    <th className={`micro-label border-b-2 border-neutral-300 pb-2 pr-4 ${right ? "text-right" : "text-left"}`}>{children}</th>
  );
}

function Td({ children, right = false, quiet = false }: { children: React.ReactNode; right?: boolean; quiet?: boolean }) {
  return (
    <td
      className={`border-b border-neutral-300 py-2 pr-4 font-mono-data text-micro whitespace-nowrap ${
        right ? "text-right" : ""
      } ${quiet ? "text-neutral-400" : "text-ink"}`}
    >
      {children}
    </td>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="panel-empty p-5 text-small text-neutral-600">{children}</div>;
}

// A single-series line: one hue, 2px stroke, 8px markers, each with a native tooltip. Drawn only
// from two runs on; one point is a number, not a trend.
function Trend({ points, label, pct = true }: { points: { at: string; y: number; n: number }[]; label: string; pct?: boolean }) {
  if (points.length < 2) return null;
  const W = 480;
  const H = 140;
  const P = { l: 40, r: 12, t: 12, b: 24 };
  const max = pct ? 1 : Math.max(...points.map((p) => p.y)) * 1.1 || 1;
  const x = (i: number) => P.l + (i * (W - P.l - P.r)) / (points.length - 1);
  const y = (val: number) => P.t + (1 - val / max) * (H - P.t - P.b);
  const fmt = (val: number) => (pct ? `${Math.round(val * 100)}%` : val.toFixed(0));
  return (
    <figure className="mt-4">
      <figcaption className="micro-label mb-1">{label}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-xl" role="img" aria-label={label}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--brand-neutral-300)" strokeWidth={1} />
            <text x={P.l - 6} y={y(max * f) + 4} textAnchor="end" className="fill-neutral-600 font-mono-data" fontSize={10}>
              {fmt(max * f)}
            </text>
          </g>
        ))}
        <polyline
          fill="none"
          stroke="var(--brand-primary)"
          strokeWidth={2}
          strokeLinejoin="round"
          points={points.map((p, i) => `${x(i)},${y(p.y)}`).join(" ")}
        />
        {points.map((p, i) => (
          <g key={p.at}>
            <circle cx={x(i)} cy={y(p.y)} r={10} fill="transparent">
              <title>{`${stamp(p.at)}: ${fmt(p.y)} (n=${p.n})`}</title>
            </circle>
            <circle cx={x(i)} cy={y(p.y)} r={4} fill="var(--brand-primary)" stroke="var(--brand-panel)" strokeWidth={2} pointerEvents="none" />
            <text x={x(i)} y={H - 6} textAnchor="middle" className="fill-neutral-600 font-mono-data" fontSize={10}>
              {p.at.slice(5, 10)}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}

// A share against its whole: a same-hue track, so it reads as one quantity.
function Meter({ num, den }: { num: number; den: number }) {
  const f = den > 0 ? num / den : 0;
  return (
    <div className="flex items-center gap-2" title={`${num} of ${den}`}>
      <div className="h-2 w-28 rounded-sm bg-neutral-300">
        <div className="h-2 rounded-sm bg-primary" style={{ width: `${Math.round(f * 100)}%` }} />
      </div>
      <span className="font-mono-data text-micro text-ink">{den > 0 ? `${Math.round(f * 100)}%` : "–"}</span>
    </div>
  );
}

function StagesNow({ s }: { s?: Record<string, number> }) {
  if (!s) return <>–</>;
  return (
    <>
      {STAGES.filter((k) => s[k])
        .map((k) => `${k.replace("_", " ")} ${s[k]}`)
        .join(", ") || "–"}
    </>
  );
}

// ---------------------------------------------------------------- Signals

function SignalsTab({ v }: { v: OutboundView }) {
  const runs = v.runs.filter((r) => r.kind === "signal");
  const found = v.companies.filter((c) => c.signal);
  const reasons = new Map<string, number>();
  for (const r of runs) for (const [k, n] of Object.entries(r.rejected ?? {})) reasons.set(k, (reasons.get(k) ?? 0) + n);
  const rejected = [...reasons.values()].reduce((a, b) => a + b, 0);
  const bySignal = new Map<string, Run[]>();
  for (const r of runs) bySignal.set(r.signal, [...(bySignal.get(r.signal) ?? []), r]);
  const qualifiedNow = runs.reduce((n, r) => n + (r.stages_now?.qualifies ?? 0), 0);
  const credits = runs.reduce((n, r) => n + (r.credits ?? 0), 0);
  const passed = runs.reduce((n, r) => n + (r.passed ?? 0), 0);

  if (runs.length === 0 && found.length === 0) {
    return <Empty>No signal runs yet. Run gtm.py signal-run &lt;id&gt; --go, then gtm.py accounts --push.</Empty>;
  }
  return (
    <div className="space-y-section-sm">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Signal runs" value={runs.length} note={`${bySignal.size} signal${bySignal.size === 1 ? "" : "s"} registered and run`} />
        <RateTile r={v.rates.signalPass} note="Companies proposed that survived the page check." />
        <Stat label="Qualify now" value={qualifiedNow} note={`of ${passed} passed, rescored against the current contract`} />
        <Stat label="Credits per passed company" value={passed ? (credits / passed).toFixed(0) : "–"} note={`${credits.toFixed(0)} credits on signal runs`} />
      </div>

      <Section title="Runs" note="One row per signal run. 'Now' is where those companies stand today, not where they stood on the day.">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Signal</Th>
                <Th right>Proposed</Th>
                <Th right>Passed</Th>
                <Th>Pass rate</Th>
                <Th right>Credits</Th>
                <Th right>Minutes</Th>
                <Th>Now</Th>
              </tr>
            </thead>
            <tbody>
              {[...runs].reverse().map((r) => (
                <tr key={r.at}>
                  <Td>{stamp(r.at)}</Td>
                  <Td>{r.signal}</Td>
                  <Td right>{r.proposed ?? 0}</Td>
                  <Td right>{r.passed ?? 0}</Td>
                  <Td>
                    <Meter num={r.passed ?? 0} den={r.proposed ?? 0} />
                  </Td>
                  <Td right>{(r.credits ?? 0).toFixed(0)}</Td>
                  <Td right>{Math.round((r.seconds ?? 0) / 60)}</Td>
                  <Td>
                    <StagesNow s={r.stages_now} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {[...bySignal.entries()].map(([s, rs]) => (
          <Trend
            key={s}
            label={`${s}: pass rate per run`}
            points={rs.map((r) => ({ at: r.at, y: r.proposed ? (r.passed ?? 0) / r.proposed : 0, n: r.proposed ?? 0 }))}
          />
        ))}
        {[...bySignal.values()].every((rs) => rs.length < 2) && (
          <p className="mt-3 text-micro text-neutral-600">A trend line appears for a signal from its second run.</p>
        )}
      </Section>

      {rejected > 0 && (
        <Section title="Why proposals were rejected" note="Each proposed company is checked on its own page. These are the reasons the check gave, across every run.">
          <table className="border-collapse">
            <tbody>
              {[...reasons.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([k, n]) => (
                  <tr key={k}>
                    <Td>{k}</Td>
                    <Td right>{n}</Td>
                    <Td>
                      <Meter num={n} den={rejected} />
                    </Td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section title="Companies the signals found" note="Every company that passed a signal check, with the event that surfaced it.">
        <CompanyGrid companies={found} fitFields={v.fitFields} mode="signals" />
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- Enrichment

function EnrichmentTab({ v }: { v: OutboundView }) {
  const enrich = v.runs.filter((r) => r.kind === "enrich");
  const live = enrich.filter((r) => !r.calibration);
  const latest = live.at(-1) ?? enrich.at(-1);
  const hiring = v.runs.filter((r) => r.kind === "hiring").at(-1);
  const enriched = v.companies.filter((c) => c.stage !== "to_enrich");
  const fields = [...new Set([...v.fitFields, ...Object.keys(latest?.fields ?? {})])].sort();
  const liveCredits = live.reduce((n, r) => n + (r.credits ?? 0), 0);
  const liveAccounts = live.reduce((n, r) => n + (r.accounts ?? 0), 0);

  return (
    <div className="space-y-section-sm">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Enriched companies" value={enriched.length} note={`${v.stageCounts.to_enrich ?? 0} waiting to enrich`} />
        <RateTile r={v.rates.qualify} note="Qualifying companies over enriched ones." />
        <RateTile r={v.rates.creditsPerQualified} note="Signal and enrich credits, calibration runs left out." />
        <Stat
          label="Credits per account"
          value={liveAccounts ? (liveCredits / liveAccounts).toFixed(0) : "–"}
          note={live.length ? `${live.length} enrich runs on live lists` : "No enrich run on a live list yet: only calibration runs."}
        />
      </div>

      <Section
        title="Field quality"
        note={
          latest
            ? `Proposed and verified from the ${latest.calibration ? "latest calibration" : "latest"} enrich run (${stamp(latest.at)}, ${latest.accounts} accounts). Coverage is across every enriched company in the CRM.`
            : "Coverage across every enriched company in the CRM."
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>Field</Th>
                <Th>Proposed</Th>
                <Th>Verified of proposed</Th>
                <Th>Coverage</Th>
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => {
                const s = latest?.fields?.[f];
                const have = enriched.filter((c) => c.fit[f]).length;
                return (
                  <tr key={f}>
                    <Td>{f}</Td>
                    <Td>{s ? <Meter num={s.proposed} den={latest?.accounts ?? 0} /> : "–"}</Td>
                    <Td>{s ? <Meter num={s.verified} den={s.proposed} /> : "–"}</Td>
                    <Td>
                      <Meter num={have} den={enriched.length} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {hiring && (
          <p className="mt-3 text-micro text-neutral-600">
            Hiring counted from public job boards on {stamp(hiring.at)}: {hiring.measured ?? 0} of {hiring.accounts ?? 0} accounts measured.
          </p>
        )}
        <Trend
          label="Verified share per live enrich run"
          points={live.map((r) => {
            const t = Object.values(r.fields ?? {}).reduce((a, x) => ({ p: a.p + x.proposed, v: a.v + x.verified }), { p: 0, v: 0 });
            return { at: r.at, y: t.p ? t.v / t.p : 0, n: t.p };
          })}
        />
      </Section>

      <Section title="Runs" note="Calibration runs test the questions on accounts whose answers are known; they stay out of every rate and trend.">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Source</Th>
                <Th right>Accounts</Th>
                <Th right>Tasks</Th>
                <Th right>Errors</Th>
                <Th right>Credits</Th>
                <Th right>Minutes</Th>
                <Th>Verified</Th>
              </tr>
            </thead>
            <tbody>
              {[...enrich].reverse().map((r) => {
                const t = Object.values(r.fields ?? {}).reduce((a, x) => ({ p: a.p + x.proposed, v: a.v + x.verified }), { p: 0, v: 0 });
                return (
                  <tr key={r.at}>
                    <Td quiet={r.calibration}>{stamp(r.at)}</Td>
                    <Td quiet={r.calibration}>
                      {r.calibration ? "calibration" : r.signal || r.source}
                      {r.profile ? ` · ${r.profile}` : ""}
                    </Td>
                    <Td right quiet={r.calibration}>{r.accounts ?? 0}</Td>
                    <Td right quiet={r.calibration}>{r.tasks ?? 0}</Td>
                    <Td right quiet={r.calibration}>{r.errors ?? 0}</Td>
                    <Td right quiet={r.calibration}>{(r.credits ?? 0).toFixed(0)}</Td>
                    <Td right quiet={r.calibration}>{Math.round((r.seconds ?? 0) / 60)}</Td>
                    <Td>
                      <Meter num={t.v} den={t.p} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Every company, scored now" note="Score, stage and what fails or is missing, with each value the score read. Scroll sideways for the fields.">
        <CompanyGrid companies={v.companies} fitFields={v.fitFields} mode="enrichment" />
      </Section>
    </div>
  );
}

// ---------------------------------------------------------------- Warm intros

// Who can introduce us, and what came of each ask. Path counts come from warm-paths through the CRM
// push, so the host shows the same numbers as the laptop; the people behind them stay in the
// ignored raw/warm/ on the machine that ran it. intro_status is set by a person in the CRM.
function WarmTab({ v }: { v: OutboundView }) {
  const all = v.runs.filter((r) => r.kind === "warm");
  const runs = all.filter((r) => r.signal !== "finds");
  const finds = all.filter((r) => r.signal === "finds");
  const latest = runs.at(-1);
  const reached = v.companies.filter((c) => (c.warmPaths ?? 0) > 0);
  const buyer = v.companies.reduce((n, c) => n + (c.warmBuyerPaths ?? 0), 0);
  const asked = v.companies.filter((c) => c.introStatus);
  const by = (s: string) => asked.filter((c) => c.introStatus === s).length;
  const made = asked.filter((c) => INTRO_MADE.includes(c.introStatus)).length;
  const funnel = [
    { label: "Asked", n: asked.length, of: 0 },
    { label: "Introduced", n: made, of: asked.length },
    { label: "Meeting", n: by("meeting"), of: made },
  ];
  // Who to ask next first: buyer paths, then any path, then the CRM's own strength, then score.
  const rank = (c: Company) => [
    -(c.warmBuyerPaths ?? 0),
    -(c.warmPaths ?? 0),
    -(c.crmStrength ? 1 : 0),
    -(c.score ?? -1),
  ];
  const ordered = [...v.companies].sort((a, b) => {
    const x = rank(a);
    const y = rank(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  });

  if (all.length === 0 && asked.length === 0) {
    return (
      <Empty>
        No warm-paths run yet. Put each connector&apos;s LinkedIn export under raw/network/&lt;group&gt;/, or set
        SWARM_API_KEY, then run gtm.py warm-paths and gtm.py accounts --push.
      </Empty>
    );
  }
  return (
    <div className="space-y-section-sm">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <RateTile r={v.rates.introsAsked} note="Companies with an intro_status set in the CRM." />
        <RateTile r={v.rates.introsMade} note="Introduced or meeting." />
        <Stat
          label="Accounts with a path"
          value={`${reached.length} of ${v.companies.length}`}
          note={
            latest
              ? `Each account's newest path count, across every run and backend. Last run ${stamp(latest.at)}.`
              : "No run against held accounts yet."
          }
        />
        <Stat label="Buyer paths" value={buyer} note="Connections who hold a target persona's title, across held accounts." />
      </div>

      <Section title="Intro funnel" note="Each step counts companies that reached at least that step. The rate is against the step before.">
        <div className="grid gap-2 sm:grid-cols-5">
          {funnel.map((st, i) => (
            <div key={st.label} className="panel-quiet p-4">
              <div className="micro-label">{st.label}</div>
              <div className="stat mt-2">{st.n}</div>
              {i > 0 && (
                <div className={`mt-1 font-mono-data text-micro ${st.of < NOISE_FLOOR ? "text-neutral-400" : "text-neutral-600"}`}>
                  {st.of > 0 ? `${Math.round((st.n / st.of) * 100)}% of ${st.of}` : "–"}
                  {st.of > 0 && st.of < NOISE_FLOOR && " · noise"}
                </div>
              )}
            </div>
          ))}
          <div className="panel-quiet p-4">
            <div className="micro-label">Declined</div>
            <div className="stat mt-2">{by("declined")}</div>
          </div>
          <div className="panel-quiet p-4">
            <div className="micro-label">No reply</div>
            <div className="stat mt-2">{by("no_reply")}</div>
          </div>
        </div>
        {asked.length === 0 && (
          <p className="mt-3 text-micro text-neutral-600">
            No ask recorded yet. Set intro_status to asked on the company in the CRM when a connector agrees to make one.
          </p>
        )}
      </Section>

      <Section
        title="Who to ask next"
        note="Every held company, buyer paths first, then any path, then the CRM's own strength, then score. Filter by intro to see open asks. The names behind a count are in raw/warm/ on the machine that ran warm-paths."
      >
        <CompanyGrid companies={ordered} fitFields={v.fitFields} mode="warm" />
        {v.strengthOutsideLoop > 0 && (
          <p className="mt-3 text-micro text-neutral-600">
            {v.strengthOutsideLoop} more companies in the CRM carry a connection strength from the team&apos;s mail and calendar but
            are outside the outbound loop, so they are not listed here. Add the ones that fit as a list and run them through enrich.
          </p>
        )}
      </Section>

      {runs.length > 0 && (
        <Section title="Warm-paths runs" note="One row per run against held accounts or a list. Counts only.">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <Th>When</Th>
                  <Th>Backend</Th>
                  <Th right>Checked</Th>
                  <Th>Reached</Th>
                  <Th right>Buyer</Th>
                  <Th right>Hops</Th>
                  <Th right>Unknown</Th>
                  <Th>By group</Th>
                </tr>
              </thead>
              <tbody>
                {[...runs].reverse().map((r) => (
                  <tr key={r.at}>
                    <Td>{stamp(r.at)}</Td>
                    <Td>{r.source}</Td>
                    <Td right>{r.accounts ?? 0}</Td>
                    <Td>
                      <Meter num={r.reached ?? 0} den={r.accounts ?? 0} />
                    </Td>
                    <Td right>{r.buyer_paths ?? 0}</Td>
                    <Td right>{r.hops ?? 0}</Td>
                    <Td right quiet={!r.unknown}>{r.unknown ?? 0}</Td>
                    <Td>
                      {Object.entries(r.groups ?? {})
                        .map(([k, n]) => `${k} ${n}`)
                        .join(", ") || "–"}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {runs.some((r) => r.unknown) && (
            <p className="mt-3 text-micro text-neutral-600">
              Unknown paths ran without a current persona contract: run gtm.py persona-contract, then warm-paths again.
            </p>
          )}
        </Section>
      )}

      {finds.length > 0 && (
        <Section
          title="New companies our network reaches"
          note="warm-paths --finds: companies we do not hold where a connector knows someone with a buyer's title. A company joins the loop once its domain is filled in and it is enriched."
        >
          <table className="border-collapse">
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Backend</Th>
                <Th right>Found</Th>
                <Th>With a domain</Th>
                <Th>Now</Th>
              </tr>
            </thead>
            <tbody>
              {[...finds].reverse().map((r) => (
                <tr key={r.at}>
                  <Td>{stamp(r.at)}</Td>
                  <Td>{r.source}</Td>
                  <Td right>{r.proposed ?? 0}</Td>
                  <Td>
                    <Meter num={r.passed ?? 0} den={r.proposed ?? 0} />
                  </Td>
                  <Td>
                    <StagesNow s={r.stages_now} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Pipeline

function PipelineTab({ v }: { v: OutboundView }) {
  const reached = (s: (typeof FUNNEL)[number]) =>
    FUNNEL.slice(FUNNEL.indexOf(s)).reduce((n, k) => n + (v.stageCounts[k] ?? 0), 0);
  const steps = FUNNEL.map((s) => ({ s, n: reached(s) }));
  const engaged: Company[] = v.companies.filter(
    (c) => STAGES.indexOf(c.stage as (typeof STAGES)[number]) >= STAGES.indexOf("batched"),
  );
  const p = v.pipeline;
  const contacted = reached("contacted");

  return (
    <div className="space-y-section-sm">
      <Section title="Funnel" note="Each step counts companies that reached at least that stage. The rate is against the step before.">
        <div className="grid gap-2 sm:grid-cols-5">
          {steps.map((st, i) => {
            const prev = i > 0 ? steps[i - 1].n : 0;
            const noise = i > 0 && prev < NOISE_FLOOR;
            return (
              <div key={st.s} className="panel-quiet p-4">
                <StageChip stage={st.s} />
                <div className="stat mt-2">{st.n}</div>
                {i > 0 && (
                  <div className={`mt-1 font-mono-data text-micro ${noise ? "text-neutral-400" : "text-neutral-600"}`}>
                    {prev > 0 ? `${Math.round((st.n / prev) * 100)}% of ${prev}` : "–"}
                    {noise && prev > 0 && " · noise"}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Section>

      {contacted === 0 && (
        <Empty>
          Nothing contacted yet. No sequencer is wired, so the contacted, replied and deal stages wait for one: its CRM sync
          moves a company on, and sets reply_category on the person. Batched companies show below once a batch is imported.
        </Empty>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Contacted" value={contacted} />
        <RateTile r={v.rates.reply} />
        <RateTile r={v.rates.positiveReply} note="Interested or referral." />
        <RateTile r={v.rates.deal} />
      </div>

      {p && (
        <div className="grid gap-section-sm lg:grid-cols-2">
          <Section title="Replies by category">
            {p.replies.length === 0 ? (
              <p className="text-small text-neutral-600">No categorised replies yet.</p>
            ) : (
              <Counts rows={rollup(p.replies, (r) => r.category)} head="Category" />
            )}
          </Section>
          <Section title="Deals by stage" note={`Pipeline value ${p.totals.pipeline_value.toLocaleString("en-US")}; ${p.totals.deals_unattributed} deals with no source signal.`}>
            {p.deals.length === 0 ? (
              <p className="text-small text-neutral-600">No deals yet.</p>
            ) : (
              <Counts rows={rollup(p.deals, (r) => r.stage)} head="Stage" />
            )}
          </Section>
          <Section title="Replies by segment, signal and block" note="Cells under 20 are noise; compare within one contract version only.">
            {p.replies.length === 0 ? (
              <p className="text-small text-neutral-600">Nothing to split yet.</p>
            ) : (
              <div className="space-y-4">
                <Counts rows={rollup(p.replies, (r) => r.segment ?? "unset")} head="Segment" />
                <Counts rows={rollup(p.replies, (r) => r.source_signal ?? "unset")} head="Signal" />
                <Counts rows={rollup(p.replies, (r) => r.block ?? "unset")} head="Block" />
              </div>
            )}
          </Section>
          <Section title="Pull" note={`From ${v.pipelineFrom}, generated ${stamp(p.generated)}.`}>
            <p className="text-small text-neutral-600">
              {p.totals.accounts_attributed} companies carry attribution in the CRM; {p.totals.accounts_unattributed} do not and
              stay out of every rate here.
            </p>
          </Section>
        </div>
      )}

      <Section title="Companies in play" note="Batched or later, with their replies by category.">
        {engaged.length === 0 ? (
          <p className="text-small text-neutral-600">No company has been batched yet.</p>
        ) : (
          <CompanyGrid companies={engaged} fitFields={v.fitFields} mode="pipeline" />
        )}
      </Section>
    </div>
  );
}

function rollup<T extends { count: number }>(rows: T[], key: (r: T) => string): { key: string; n: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + r.count);
  return [...m.entries()].map(([k, n]) => ({ key: k, n })).sort((a, b) => b.n - a.n);
}

function Counts({ rows, head }: { rows: { key: string; n: number }[]; head: string }) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          <Th>{head}</Th>
          <Th right>Count</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <Td>{r.key}</Td>
            <Td right quiet={r.n < NOISE_FLOOR}>
              {r.n}
            </Td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
