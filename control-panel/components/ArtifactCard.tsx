import Link from "next/link";
import type { ArtifactStatus } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

// Presentational status card for one artifact area (GEO audit, brand kit,
// content sweeps, website proof ledger, CMO briefings). Links to the
// drill-down page for the area; the panel stays read-only.
export function ArtifactCard({ a }: { a: ArtifactStatus }) {
  const href = a.id === "cmo" ? "/cmo" : `/artifacts/${a.id}`;
  return (
    <Link
      href={href}
      className="block rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition-colors hover:border-blue-300"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium">{a.name}</div>
        <StatusBadge s={a.flag} />
      </div>
      <div className="mt-1 text-xs text-gray-400">
        {a.updatedAt
          ? `updated ${new Date(a.updatedAt).toLocaleString()} · ${a.ageDays}d ago`
          : "no artifact yet"}
      </div>
      <div className="mt-2 space-y-1">
        {a.details.map((d) => (
          <div key={d.label} className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-gray-500">{d.label}</span>
            <span className="text-right text-gray-700">{d.value}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 text-xs font-medium text-blue-600">View details →</div>
    </Link>
  );
}
