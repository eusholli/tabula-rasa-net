import Link from "next/link";
import type { Kpi } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

export function KpiCard({ kpi }: { kpi: Kpi }) {
  return (
    <Link
      href={`/kpis/${kpi.key}`}
      className="block rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-300"
    >
      <div className="text-xs text-gray-500">{kpi.label}</div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold">{kpi.display}</span>
        <StatusBadge s={kpi.flag} />
      </div>
      {kpi.target !== undefined && (
        <div className="mt-1 text-xs text-gray-400">
          target {kpi.unit === "ratio" ? `${(kpi.target * 100).toFixed(0)}%` : String(kpi.target)}
          {kpi.capturedAt ? ` · ${new Date(kpi.capturedAt).toLocaleDateString()}` : ""}
        </div>
      )}
    </Link>
  );
}
