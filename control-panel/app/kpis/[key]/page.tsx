import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/StatusBadge";
import { kpiDetail } from "@/server/state/artifactDetails";

export const dynamic = "force-dynamic";

// Drill-down behind a KPI card: latest value and flag, the target and flag
// rule from the shared kpi-targets.json, and the metric history recorded in
// the projection. Read-only.
export default async function KpiPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const d = kpiDetail(key);
  if (!d) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-blue-600 hover:underline">
          ← Overview
        </Link>
        <div className="mt-2 flex items-center gap-3">
          <h1 className="text-lg font-semibold">{d.label}</h1>
          {d.flag && <StatusBadge s={d.flag} />}
        </div>
        <div className="mt-0.5 font-mono text-xs text-gray-400">{d.key}</div>
      </div>

      {d.kind === "metric" ? (
        <MetricView d={d} />
      ) : (
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Freshness</h2>
          <div className="space-y-1 text-xs">
            <Row label="file" value={d.file ?? "unknown"} mono />
            <Row label="age" value={`${d.ageDays} days`} />
            {d.bands && (
              <Row
                label="bands"
                value={`on_track ≤ ${d.bands.onTrack}d · watch ≤ ${d.bands.watch}d · alert beyond`}
              />
            )}
          </div>
          <p className="mt-3 text-xs text-gray-400">
            Bands come from research/&lt;slug&gt;/kpi-targets.json, the same file the cmo skill
            reads. Refresh the artifact in its owning skill session to move this flag.
          </p>
        </section>
      )}
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-gray-500">{label}</span>
      <span className={mono ? "font-mono text-gray-700" : "text-gray-700"}>{value}</span>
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
      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-gray-700">Current value</h2>
        {hasData ? (
          <div className="space-y-1 text-xs">
            <Row label="value" value={d.unit === "ratio" ? pct(d.latestValue as number) : String(d.latestValue)} />
            {d.target !== undefined && (
              <Row
                label="target"
                value={`${d.direction === "lte" ? "≤" : "≥"} ${d.unit === "ratio" ? pct(d.target) : String(d.target)}`}
              />
            )}
            {d.capturedAt && <Row label="captured" value={new Date(d.capturedAt).toLocaleString()} />}
            {rows !== null && cited !== null && <Row label="evidence" value={`${cited}/${rows} rows cited`} />}
            {mentioned !== null && rows !== null && <Row label="brand mentions" value={`${mentioned}/${rows} rows`} />}
          </div>
        ) : (
          <p className="text-sm text-gray-500">
            No data yet: a target exists for this metric, but no sweep has produced a value. Run a
            geo-audit sweep in a Cline session.
          </p>
        )}
        {d.watchBand !== undefined && (
          <p className="mt-3 text-xs text-gray-400">
            Flag rule: target_met when the target is met, watch when the relative gap is at most{" "}
            {d.watchBand}, alert otherwise. Defined in research/&lt;slug&gt;/kpi-targets.json.
          </p>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-gray-700">History</h2>
        {!d.history || d.history.length === 0 ? (
          <p className="text-sm text-gray-500">No recorded history yet.</p>
        ) : (
          <ul className="space-y-0.5">
            {d.history.map((p, i) => (
              <li key={i} className="flex items-baseline justify-between gap-2 text-xs">
                <span className="text-gray-500">{new Date(p.capturedAt).toLocaleString()}</span>
                <span className="text-gray-700">{pct(p.value)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-gray-400">
          One entry per artifact import. Trend claims need 3+ frozen-spine sweeps; a single-run
          shift is sampling noise.
        </p>
      </section>
    </>
  );
}