import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, paths } from "../paths";
import { latestMetrics, recordMetric } from "../state/metrics";

// Citation report rows: v1 has citation_success only; v3 adds brand_mentioned and
// competitors_mentioned. Handle both.
interface CitationRow {
  timestamp: string;
  model_used?: string;
  citation_success?: boolean;
  brand_mentioned?: boolean;
}

// File-signature gate: re-import only when the artifact changed since the last
// import. The signature rides in every metric row's meta, so the check is a
// lookup, not a parse. This is what makes frequent syncs cheap and safe.
function signature(file: string): { mtimeMs: number; size: number } {
  const st = fs.statSync(file);
  return { mtimeMs: Math.floor(st.mtimeMs), size: st.size };
}

function alreadyImported(sig: { mtimeMs: number; size: number }): boolean {
  const latest = latestMetrics("geo.").find((m) => m.key === "geo.citation_rate.overall");
  const meta = (latest?.meta ?? {}) as { sourceMtimeMs?: number; sourceSize?: number };
  return meta.sourceMtimeMs === sig.mtimeMs && meta.sourceSize === sig.size;
}

// Reads the geo-audit artifacts and records metric snapshots. Metrics are a time
// series: every import appends fresh rows, "latest per key" is the dashboard view.
export function importGeoAuditArtifacts(): { keys: string[]; skipped: boolean } {
  const none = { keys: [] as string[], skipped: false };
  if (!fs.existsSync(paths.citationReport)) return none;

  const sig = signature(paths.citationReport);
  if (alreadyImported(sig)) return { keys: [], skipped: true };

  const source = path.relative(REPO_ROOT, paths.citationReport);
  const metaBase = { source, sourceMtimeMs: sig.mtimeMs, sourceSize: sig.size };
  const keys: string[] = [];
  const rows = JSON.parse(fs.readFileSync(paths.citationReport, "utf8")) as CitationRow[];
  const byEngine = new Map<string, { rows: number; cited: number; brand: number; brandRows: number }>();

  for (const r of rows) {
    const engine = (r.model_used ?? "unknown").split("/")[0];
    const agg = byEngine.get(engine) ?? { rows: 0, cited: 0, brand: 0, brandRows: 0 };
    agg.rows += 1;
    if (r.citation_success) agg.cited += 1;
    if (typeof r.brand_mentioned === "boolean") {
      agg.brandRows += 1;
      if (r.brand_mentioned) agg.brand += 1;
    }
    byEngine.set(engine, agg);
  }

  let totRows = 0;
  let totCited = 0;
  for (const [engine, a] of byEngine) {
    recordMetric(`geo.citation_rate.${engine}`, a.rows ? a.cited / a.rows : 0, "ratio", {
      ...metaBase,
      rows: a.rows,
      cited: a.cited,
    });
    keys.push(`geo.citation_rate.${engine}`);
    if (a.brandRows > 0) {
      recordMetric(`geo.brand_mention_rate.${engine}`, a.brand / a.brandRows, "ratio", {
        ...metaBase,
        rows: a.brandRows,
        mentioned: a.brand,
      });
      keys.push(`geo.brand_mention_rate.${engine}`);
    }
    totRows += a.rows;
    totCited += a.cited;
  }

  if (totRows > 0) {
    recordMetric("geo.citation_rate.overall", totCited / totRows, "ratio", {
      ...metaBase,
      rows: totRows,
      cited: totCited,
    });
    keys.push("geo.citation_rate.overall");
  }
  return { keys, skipped: false };
}
