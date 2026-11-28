// The Growth page's charts, hand-drawn SVG in Trend's manner: thin marks, one hue for the point
// and neutral for context, one axis per chart (a second measure is a second chart, never a second
// scale), each mark's figure on hover, and the same figures in words beside it, so nothing rests on
// seeing the chart. Colour comes from the panel's tokens: primary is the measure, neutral-400 the
// rest, and a ratio to the channel's normal diverges primary above and secondary below a neutral 1.

export interface Pt {
  /** The date the value belongs to, YYYY-MM-DD: a week's last day, or a post's pull day. */
  end: string;
  value: number | null;
}

export function short(d: string): string {
  return new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function n0(v: number | null | undefined): string {
  return v === null || v === undefined ? "–" : Math.round(v).toLocaleString("en-GB");
}

function tick(v: number): string {
  if (v >= 10_000) return `${Math.round(v / 1000)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(Math.round(v * 100) / 100);
}

const W = 320;
const H = 120;
const L = 34; // room for the axis figures
const R = 8;
const T = 8;
const B = 18; // room for the first and last dates

/** One measure over time. A gap in the data is a gap in the line, never a drawn guess. */
export function Line({ points, unit, from0 = false, label }: { points: Pt[]; unit: string; from0?: boolean; label: string }) {
  const have = points.filter((p): p is { end: string; value: number } => p.value !== null);
  if (have.length < 2) {
    return (
      <p className="text-small text-neutral-600">
        {have.length === 1
          ? `Two weeks are needed for a line. So far: ${n0(have[0].value)} ${unit} in the week to ${short(have[0].end)}.`
          : "Not counted yet."}
      </p>
    );
  }
  const vals = have.map((p) => p.value);
  let lo = from0 ? 0 : Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi === lo) {
    hi += 1;
    lo = Math.max(0, lo - 1);
  }
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, points.length - 1);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let d = "";
  let pen = false;
  points.forEach((p, i) => {
    if (p.value === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)} `;
    pen = true;
  });
  const last = points.length - 1;
  return (
    <figure className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[560px] text-primary" role="img" aria-label={label}>
        {[lo, hi].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-neutral-300)" strokeWidth={1} />
            <text x={L - 4} y={y(v) + 3} textAnchor="end" className="fill-neutral-600 font-mono-data" fontSize={9}>
              {tick(v)}
            </text>
          </g>
        ))}
        <text x={L} y={H - 4} className="fill-neutral-600 font-mono-data" fontSize={9}>
          {short(points[0].end)}
        </text>
        <text x={W - R} y={H - 4} textAnchor="end" className="fill-neutral-600 font-mono-data" fontSize={9}>
          {short(points[last].end)}
        </text>
        <path d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) =>
          p.value === null ? null : (
            <g key={p.end}>
              <circle cx={x(i)} cy={y(p.value)} r={i === last ? 4 : 2.5} fill="currentColor" stroke="var(--color-panel)" strokeWidth={2} />
              <circle cx={x(i)} cy={y(p.value)} r={10} fill="transparent">
                <title>{`${short(p.end)}: ${n0(p.value)} ${unit}`}</title>
              </circle>
            </g>
          ),
        )}
      </svg>
      <Figures points={points} unit={unit} />
    </figure>
  );
}

/** Columns for a count each week; with `rest`, each column splits into the point and the rest. */
export function Columns({
  points,
  unit,
  label,
  rest,
  parts,
}: {
  points: Pt[];
  unit: string;
  label: string;
  rest?: (number | null)[];
  parts?: [string, string];
}) {
  const tot = points.map((p, i) => (p.value === null ? null : p.value + (rest?.[i] ?? 0)));
  const hi = Math.max(1, ...tot.map((v) => v ?? 0));
  const counted = points.map((p, i) => ({ p, t: tot[i] })).filter((x) => x.t !== null);
  if (counted.length === 0) return <p className="text-small text-neutral-600">Not counted yet.</p>;
  if (counted.length === 1) {
    const { p, t } = counted[0];
    const i = points.indexOf(p);
    return (
      <p className="text-small text-neutral-600">
        Two weeks are needed for a chart. So far:{" "}
        {parts ? `${n0(p.value)} ${parts[0]} and ${n0(rest?.[i] ?? 0)} ${parts[1]}` : `${n0(t)} ${unit}`} in the week to {short(p.end)}.
      </p>
    );
  }
  const slot = (W - L - R) / points.length;
  const bw = Math.max(3, Math.min(18, slot - 4));
  const y = (v: number) => T + (1 - v / hi) * (H - T - B);
  const base = H - B;
  return (
    <figure className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[560px]" role="img" aria-label={label}>
        {[0, hi].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-neutral-300)" strokeWidth={1} />
            <text x={L - 4} y={y(v) + 3} textAnchor="end" className="fill-neutral-600 font-mono-data" fontSize={9}>
              {tick(v)}
            </text>
          </g>
        ))}
        <text x={L} y={H - 4} className="fill-neutral-600 font-mono-data" fontSize={9}>
          {short(points[0].end)}
        </text>
        <text x={W - R} y={H - 4} textAnchor="end" className="fill-neutral-600 font-mono-data" fontSize={9}>
          {short(points[points.length - 1].end)}
        </text>
        {points.map((p, i) => {
          if (p.value === null) return null;
          const cx = L + slot * i + (slot - bw) / 2;
          const a = p.value;
          const b = rest?.[i] ?? 0;
          const ya = y(a);
          const yb = y(a + b);
          const tip = parts
            ? `${short(p.end)}: ${n0(a)} ${parts[0]}, ${n0(b)} ${parts[1]}`
            : `${short(p.end)}: ${n0(a)} ${unit}`;
          return (
            <g key={p.end}>
              {a > 0 && <rect x={cx} y={ya} width={bw} height={Math.max(0, base - ya)} rx={2} className="fill-primary" />}
              {b > 0 && (
                <rect x={cx} y={yb} width={bw} height={Math.max(0, ya - yb - (a > 0 ? 2 : 0))} rx={2} fill="var(--color-neutral-400)" />
              )}
              <rect x={L + slot * i} y={T} width={slot} height={base - T} fill="transparent">
                <title>{tip}</title>
              </rect>
            </g>
          );
        })}
      </svg>
      {parts ? (
        <figcaption className="flex flex-wrap gap-x-4 text-micro text-neutral-600">
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-sm bg-primary align-middle" />
            {parts[0]}
          </span>
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-sm align-middle" style={{ background: "var(--color-neutral-400)" }} />
            {parts[1]}
          </span>
        </figcaption>
      ) : null}
      <Figures points={points} unit={unit} rest={rest} parts={parts} />
    </figure>
  );
}

function Figures({ points, unit, rest, parts }: { points: Pt[]; unit: string; rest?: (number | null)[]; parts?: [string, string] }) {
  return (
    <details className="text-micro text-neutral-600">
      <summary className="cursor-pointer">The figures</summary>
      <ul className="mt-1 font-mono-data">
        {points.map((p, i) => (
          <li key={p.end}>
            {short(p.end)}: {p.value === null ? "not counted" : parts ? `${n0(p.value)} ${parts[0]}, ${n0(rest?.[i] ?? 0)} ${parts[1]}` : `${n0(p.value)} ${unit}`}
          </li>
        ))}
      </ul>
    </details>
  );
}

/**
 * A post against its channel's normal, 1 being the normal: a bar from the centre, primary to the
 * right when ahead, secondary to the left when behind. Its figure is always written beside it.
 */
export function RatioBar({ ratio }: { ratio: number | null }) {
  if (ratio === null) return <span className="text-neutral-600">–</span>;
  const span = Math.min(1, Math.abs(Math.log2(Math.max(ratio, 0.01))) / 2); // 4x or 1/4 fills the half
  const ahead = ratio >= 1;
  return (
    <span className="inline-flex items-center gap-2" title={`${ratio.toFixed(2)} times the channel's normal`}>
      <span className="relative inline-block h-2 w-16 rounded-sm bg-neutral-100">
        <span className="absolute inset-y-0 left-1/2 w-px" style={{ background: "var(--color-neutral-400)" }} />
        <span
          className={`absolute inset-y-0 rounded-sm ${ahead ? "bg-primary" : "bg-secondary"}`}
          style={ahead ? { left: "50%", width: `${span * 50}%` } : { right: "50%", width: `${span * 50}%` }}
        />
      </span>
      <span className="font-mono-data">{ratio.toFixed(2)}×</span>
    </span>
  );
}

/** Format by topic, each cell the median ratio to the channel's normal and the posts behind it. */
export function Heatmap({
  rows,
  cols,
  grid,
  min = 3,
}: {
  rows: string[];
  cols: string[];
  grid: Record<string, Record<string, { median: number; n: number }>>;
  min?: number;
}) {
  const shade = (m: number) => {
    const t = Math.min(1, Math.abs(Math.log2(Math.max(m, 0.01))) / 1.5);
    const pct = Math.round(15 + t * 70);
    const hue = m >= 1 ? "var(--color-primary)" : "var(--color-secondary)";
    return `color-mix(in srgb, ${hue} ${pct}%, var(--color-neutral-100))`;
  };
  return (
    <div className="overflow-x-auto">
      <table className="text-small">
        <thead>
          <tr>
            <th className="py-1 pr-3 text-left font-normal text-neutral-600">Format, by topic</th>
            {cols.map((c) => (
              <th key={c} className="px-1 py-1 text-center font-normal text-neutral-600">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th className="py-1 pr-3 text-left font-normal">{r}</th>
              {cols.map((c) => {
                const cell = grid[r]?.[c];
                if (!cell)
                  return (
                    <td key={c} className="px-1 py-1">
                      <div className="h-11 w-16 rounded-sm border-2 border-dashed border-neutral-300" title="No posts" />
                    </td>
                  );
                const thin = cell.n < min;
                const big = cell.median >= 1.6;
                return (
                  <td key={c} className="px-1 py-1">
                    <div
                      className="flex h-11 w-16 flex-col items-center justify-center rounded-sm font-mono-data"
                      style={thin ? { background: "var(--color-neutral-100)" } : { background: shade(cell.median), color: big ? "var(--color-panel)" : undefined }}
                      title={`${r}, ${c}: ${cell.median.toFixed(2)} times the normal over ${cell.n} post${cell.n === 1 ? "" : "s"}${thin ? ", too few to say" : ""}`}
                    >
                      <span className={thin ? "text-neutral-600" : ""}>{cell.median.toFixed(2)}×</span>
                      <span className={`text-micro ${thin || !big ? "text-neutral-600" : ""}`}>{cell.n} post{cell.n === 1 ? "" : "s"}</span>
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
