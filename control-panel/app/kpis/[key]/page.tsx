import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/StatusBadge";
import { kpiDetail } from "@/server/state/artifactDetails";

export const dynamic = "force-dynamic";

// Drill-down behind a KPI card: latest value and flag, the target and flag
// rule from the shared kpi-targets.json, and the metric history recorded in
// the projection.
export default async function KpiPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const d = kpiDetail(key);
  if (!d) notFound();

  return (
    <div className="space-y-section-sm">
      <div>
        <Link href="/" className="tag-lockup text-micro text-primary hover:underline">
          ← Overview
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="text-h2">{d.label}</h1>
          {d.flag && <StatusBadge s={d.flag} />}
        </div>
        <div className="mt-1 font-mono-data text-micro text-neutral-600">{d.key}</div>
      </div>

      {d.kind === "metric" ? (
        <MetricView d={d} />
      ) : (
        <section className="panel p-6">
          <h2 className="mb-4 text-h3">Freshness</h2>
          <div className="space-y-1.5">
            <Row label="file" value={d.file ?? "unknown"} />
            <Row label="age" value={`${d.ageDays} days`} />
            {d.bands && (
              <Row
                label="bands"
                value={`on_track ≤ ${d.bands.onTrack}d · watch ≤ ${d.bands.watch}d · alert beyond`}
              />
            )}
          </div>
          <p className="mt-4 max-w-[var(--container-max-prose)] text-micro text-neutral-600">
            Bands come from research/&lt;slug&gt;/kpi-targets.json, the same file the cmo skill
            reads. Refresh the artifact in its owning skill session to move this flag.
          </p>
        </section>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-neutral-300 pb-1.5 text-micro">
      <span className="text-neutral-600">{label}</span>
      <span className="text-right font-mono-data text-ink">{value}</span>
    </div>
  );
}

function MetricView({ d }: { d: NonNullable<ReturnType<typeof kpiDetail>> }) {
  const hasData = d.latestValue !== undefined;
  const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
  const meta = d.meta ?? {};
  const rows = typeof meta.rows === "number" ? meta.rows : null;
  const cited = typeof meta.cited === "number" ? meta.cited : null;
  const mentioned = typeof meta.mentioned === "number" ? meta.mentioned : null;

  return (
    <>
      <section className="panel p-6">
        <h2 className="mb-4 text-h3">Current value</h2>
        {hasData ? (
          <>
            <div className="stat mb-4">
              {d.unit === "ratio" ? pct(d.latestValue as number) : String(d.latestValue)}
            </div>
            <div className="space-y-1.5">
              {d.target !== undefined && (
                <Row
                  label="target"
                  value={`${d.direction === "lte" ? "≤" : "≥"} ${d.unit === "ratio" ? pct(d.target) : String(d.target)}`}
                />
              )}
              {d.capturedAt && <Row label="captured" value={new Date(d.capturedAt).toLocaleString()} />}
              {rows !== null && cited !== null && <Row label="evidence" value={`${cited}/${rows} rows cited`} />}
              {mentioned !== null && rows !== null && (
                <Row label="brand mentions" value={`${mentioned}/${rows} rows`} />
              )}
            </div>
          </>
        ) : (
          <p className="max-w-[var(--container-max-prose)] text-small text-neutral-600">
            No data yet: a target exists for this metric, but no sweep has produced a value. Run a
            geo-audit sweep in a skill session.
          </p>
        )}
        {d.watchBand !== undefined && (
          <p className="mt-4 max-w-[var(--container-max-prose)] text-micro text-neutral-600">
            Flag rule: target_met when the target is met, watch when the relative gap is at most{" "}
            {d.watchBand}, alert otherwise. Defined in research/&lt;slug&gt;/kpi-targets.json.
          </p>
        )}
      </section>

      <section className="panel p-6">
        <h2 className="mb-4 text-h3">History</h2>
        {!d.history || d.history.length === 0 ? (
          <p className="text-small text-neutral-600">No recorded history yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {d.history.map((p, i) => (
              <li
                key={i}
                className="flex items-baseline justify-between gap-3 border-b border-neutral-300 pb-1.5 text-micro"
              >
                <span className="text-neutral-600">{new Date(p.capturedAt).toLocaleString()}</span>
                <span className="font-mono-data text-ink">{pct(p.value)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 max-w-[var(--container-max-prose)] text-micro text-neutral-600">
          One entry per artifact import. Trend claims need 3+ frozen-spine sweeps; a single-run
          shift is sampling noise.
        </p>
      </section>
    </>
  );
}
