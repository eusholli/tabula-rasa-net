import Link from "next/link";
import type { Kpi } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

export function KpiCard({ kpi }: { kpi: Kpi }) {
  return (
    <Link
      href={`/kpis/${kpi.key}`}
      className="panel block p-4 transition-colors hover:border-primary"
    >
      <div className="micro-label">{kpi.label}</div>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <span className="stat">{kpi.display}</span>
        <StatusBadge s={kpi.flag} />
      </div>
      {kpi.target !== undefined && (
        <div className="mt-2 font-mono-data text-micro text-neutral-600">
          target {kpi.unit === "ratio" ? `${(kpi.target * 100).toFixed(0)}%` : String(kpi.target)}
          {kpi.capturedAt ? ` · ${new Date(kpi.capturedAt).toLocaleDateString()}` : ""}
        </div>
      )}
    </Link>
  );
}
