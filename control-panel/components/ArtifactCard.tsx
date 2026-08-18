import Link from "next/link";
import type { ArtifactStatus } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

// Presentational status card for one artifact area (GEO audit, brand kit,
// content sweeps, website proof ledger, CMO briefings). Links to the
// drill-down page for the area.
export function ArtifactCard({ a }: { a: ArtifactStatus }) {
  const href = a.id === "cmo" ? "/cmo" : `/artifacts/${a.id}`;
  return (
    <Link href={href} className="panel block p-4 transition-colors hover:border-primary">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-h4">{a.name}</h3>
        <StatusBadge s={a.flag} />
      </div>
      <div className="mt-1 font-mono-data text-micro text-neutral-600">
        {a.updatedAt
          ? `updated ${new Date(a.updatedAt).toLocaleString()} · ${a.ageDays}d ago`
          : "no artifact yet"}
      </div>
      <div className="mt-3 space-y-1">
        {a.details.map((d) => (
          <div key={d.label} className="flex items-baseline justify-between gap-2 text-micro">
            <span className="text-neutral-600">{d.label}</span>
            <span className="text-right font-mono-data text-ink">{d.value}</span>
          </div>
        ))}
      </div>
      <div className="tag-lockup mt-3 text-micro text-primary">View details →</div>
    </Link>
  );
}
