import type { Point } from "@/server/state/scorecard";

// One measure over the weeks, as a small line. A single series, so no legend: the
// objective above it names it. Each point carries its value on hover, and the same
// figures are listed under the line, so nothing depends on seeing the chart.

const W = 240;
const H = 56;
const PAD = 6;

function short(d: string): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function Trend({ points, unit }: { points: Point[]; unit: string }) {
  // One point is already the figure above it; a line needs two.
  if (points.length < 2) return null;
  const max = Math.max(...points.map((p) => p.value), 1);
  const x = (i: number) =>
    points.length === 1
      ? W / 2
      : PAD + (i * (W - 2 * PAD)) / (points.length - 1);
  const y = (v: number) => H - PAD - (v / max) * (H - 2 * PAD);
  const line = points
    .map(
      (p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`,
    )
    .join(" ");
  return (
    <figure className="space-y-1">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-14 w-full max-w-[240px] text-primary"
        role="img"
        aria-label={`${unit} by week`}
      >
        <line
          x1={PAD}
          x2={W - PAD}
          y1={H - PAD}
          y2={H - PAD}
          stroke="currentColor"
          strokeOpacity={0.15}
          strokeWidth={1}
        />
        <path
          d={line}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {points.map((p, i) => (
          <g key={p.date}>
            <circle
              cx={x(i)}
              cy={y(p.value)}
              r={i === points.length - 1 ? 4 : 3}
              fill="currentColor"
              stroke="var(--color-panel)"
              strokeWidth={2}
            />
            <circle cx={x(i)} cy={y(p.value)} r={12} fill="transparent">
              <title>{`Week to ${short(p.date)}: ${p.value} ${unit}`}</title>
            </circle>
          </g>
        ))}
      </svg>
      <figcaption className="font-mono-data text-micro text-neutral-600">
        By week: {points.map((p) => `${short(p.date)} ${p.value}`).join(" · ")}
      </figcaption>
    </figure>
  );
}
