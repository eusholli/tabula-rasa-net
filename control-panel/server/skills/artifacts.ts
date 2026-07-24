import fs from "node:fs";
import { paths } from "../paths";
import { recordMetric } from "../state/metrics";

// Citation report rows: v1 has citation_success only; v3 adds brand_mentioned and
// competitors_mentioned. Handle both.
interface CitationRow {
  timestamp: string;
  model_used?: string;
  citation_success?: boolean;
  brand_mentioned?: boolean;
}

// Reads the geo-audit artifacts and records metric snapshots. Metrics are a time
// series: every import appends fresh rows, "latest per key" is the dashboard view.
export function importGeoAuditArtifacts(runId: number | null): { keys: string[] } {
  const keys: string[] = [];
  if (!fs.existsSync(paths.citationReport)) return { keys };

  const rows = JSON.parse(fs.readFileSync(paths.citationReport, "utf8")) as CitationRow[];
  const byEngine = new Map<
    string,
    { rows: number; cited: number; brand: number; brandRows: number }
  >();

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
    recordMetric(runId, `geo.citation_rate.${engine}`, a.rows ? a.cited / a.rows : 0, "ratio", {
      rows: a.rows,
      cited: a.cited,
    });
    keys.push(`geo.citation_rate.${engine}`);
    if (a.brandRows > 0) {
      recordMetric(runId, `geo.brand_mention_rate.${engine}`, a.brand / a.brandRows, "ratio", {
        rows: a.brandRows,
        mentioned: a.brand,
      });
      keys.push(`geo.brand_mention_rate.${engine}`);
    }
    totRows += a.rows;
    totCited += a.cited;
  }

  if (totRows > 0) {
    recordMetric(runId, "geo.citation_rate.overall", totCited / totRows, "ratio", {
      rows: totRows,
      cited: totCited,
    });
    keys.push("geo.citation_rate.overall");
  }
  return { keys };
}
