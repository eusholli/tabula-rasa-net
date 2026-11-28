import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, paths } from "../paths";
import { latestMetrics, recordMetric } from "../state/metrics";

// Citation report rows: v1 has citation_success only; v3 adds brand_mentioned and
// competitors_mentioned. Handle both.
interface CitationRow {
  timestamp: string;
  model_used?: string;
  query_kind?: string;
  citation_success?: boolean;
  brand_mentioned?: boolean;
}

// Headline rates window to the trailing 3 runs (a "run" = a distinct sweep date),
// not the whole append-only log — see day-1000 plan step 1. An all-time average
// over N runs can only move by 1/N per sweep, so it stops telling the CMO whether
// recent work is landing. The full log stays intact for run_audit.py's own
// per-query trend detection, which already windows correctly and is untouched.
const TRAILING_RUNS = 3;

// Bumps whenever the aggregation formula changes (not the source file). The
// mtime+size signature below only detects a changed citation-report.json, so a
// formula change alone would leave the stale all-time value in the projection
// until the next real sweep. Gating on both means a formula change self-heals
// on the very next sync with no manual data/control.db deletion required.
const FORMULA_VERSION = 3;

function runDate(ts: string): string {
  return ts.slice(0, 10);
}

function trailingWindowRows(rows: CitationRow[]): CitationRow[] {
  const dates = [...new Set(rows.map((r) => runDate(r.timestamp)))].sort();
  const window = new Set(dates.slice(-TRAILING_RUNS));
  return rows.filter((r) => window.has(runDate(r.timestamp)));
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
  const meta = (latest?.meta ?? {}) as {
    sourceMtimeMs?: number;
    sourceSize?: number;
    formulaVersion?: number;
  };
  return (
    meta.sourceMtimeMs === sig.mtimeMs &&
    meta.sourceSize === sig.size &&
    meta.formulaVersion === FORMULA_VERSION
  );
}

// Reads the geo-audit artifacts and records metric snapshots. Metrics are a time
// series: every import appends fresh rows, "latest per key" is the dashboard view.
export function importGeoAuditArtifacts(): { keys: string[]; skipped: boolean } {
  const none = { keys: [] as string[], skipped: false };
  if (!fs.existsSync(paths.citationReport)) return none;

  const sig = signature(paths.citationReport);
  if (alreadyImported(sig)) return { keys: [], skipped: true };

  const source = path.relative(REPO_ROOT, paths.citationReport);
  const metaBase = {
    source,
    sourceMtimeMs: sig.mtimeMs,
    sourceSize: sig.size,
    formulaVersion: FORMULA_VERSION,
  };
  const keys: string[] = [];
  const allRows = JSON.parse(fs.readFileSync(paths.citationReport, "utf8")) as CitationRow[];
  // A branded "entity" query always names the brand, so it is kept out of every rate
  // (geo-audit SKILL.md Phase 2), the same as run_audit.py --summarize.
  const rows = trailingWindowRows(allRows.filter((r) => r.query_kind !== "entity"));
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
      window: `trailing_${TRAILING_RUNS}_runs`,
    });
    keys.push(`geo.citation_rate.${engine}`);
    if (a.brandRows > 0) {
      recordMetric(`geo.brand_mention_rate.${engine}`, a.brand / a.brandRows, "ratio", {
        ...metaBase,
        rows: a.brandRows,
        mentioned: a.brand,
        window: `trailing_${TRAILING_RUNS}_runs`,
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
      window: `trailing_${TRAILING_RUNS}_runs`,
      allTimeRows: allRows.length,
    });
    keys.push("geo.citation_rate.overall");
  }
  return { keys, skipped: false };
}

// The outbound loop's counts, written by `gtm.py pipeline-pull`. The file holds no
// person, by construction on the Python side; the panel records only the totals as
// metrics and reads the breakdowns straight from the file for the Outbound page's Pipeline tab (/campaigns/outbound).
export interface PipelineJson {
  generated: string;
  crm: string;
  contract_current: string;
  accounts: {
    segment: string;
    contract_version: string;
    source_signal: string;
    channel: string;
    block?: string;
    stage?: string;
    count: number;
  }[];
  deals: {
    segment: string;
    contract_version: string;
    source_signal: string;
    channel: string;
    block?: string;
    stage: string;
    count: number;
    value: number;
  }[];
  replies: {
    category: string;
    segment?: string;
    contract_version?: string;
    source_signal?: string;
    channel?: string;
    block?: string;
    count: number;
  }[];
  totals: {
    accounts_attributed: number;
    accounts_contacted?: number;
    accounts_unattributed: number;
    deals: number;
    deals_unattributed: number;
    pipeline_value: number;
    replies: number;
  };
}

function alreadyImportedPipeline(sig: { mtimeMs: number; size: number }): boolean {
  const latest = latestMetrics("pipeline.").find((m) => m.key === "pipeline.deals");
  const meta = (latest?.meta ?? {}) as { sourceMtimeMs?: number; sourceSize?: number };
  return meta.sourceMtimeMs === sig.mtimeMs && meta.sourceSize === sig.size;
}

export function importPipelineArtifacts(): { keys: string[]; skipped: boolean } {
  if (!fs.existsSync(paths.pipeline)) return { keys: [], skipped: true };

  const sig = signature(paths.pipeline);
  if (alreadyImportedPipeline(sig)) return { keys: [], skipped: true };

  const source = path.relative(REPO_ROOT, paths.pipeline);
  const p = JSON.parse(fs.readFileSync(paths.pipeline, "utf8")) as PipelineJson;
  const metaBase = {
    source,
    sourceMtimeMs: sig.mtimeMs,
    sourceSize: sig.size,
    contractVersion: p.contract_current,
  };
  const keys: string[] = [];
  const put = (key: string, value: number, unit?: string) => {
    recordMetric(key, value, unit, metaBase);
    keys.push(key);
  };

  put("pipeline.accounts_attributed", p.totals.accounts_attributed, "count");
  put("pipeline.accounts_contacted", p.totals.accounts_contacted ?? 0, "count");
  put("pipeline.deals_unattributed", p.totals.deals_unattributed, "count");
  put("pipeline.value", p.totals.pipeline_value, "currency");
  put("pipeline.replies", p.totals.replies, "count");
  // Last, because the signature gate reads this key's meta.
  put("pipeline.deals", p.totals.deals, "count");

  return { keys, skipped: false };
}

// The audience figures of the newest full week in reports/growth.json (`gtm.py growth --write`),
// recorded so the shared targets can flag them (`flagFor`, Home's Off target). Only the newest
// full week is recorded, because a metric row is stamped with the import time, not the week: the
// Growth page charts the weeks from the file itself. A figure the week does not have (a LinkedIn
// count with no export, say) is not recorded, and every row carries its week in meta, so a reader
// can tell last week's number from this week's (`isCurrentAudience`).
interface GrowthWeekRow {
  week: string;
  partial: boolean;
  channels: Record<
    string,
    { followers: number | null; new_followers: number | null; impressions: number | null; engagements: number | null; posts: number }
  >;
  newsletter: {
    subscribers?: number | null;
    new_7d?: number | null;
    target_share?: number | null;
    target_share_new_7d?: number | null;
    by_persona_new_7d?: Record<string, number> | null;
  } | null;
}

const AUDIENCE_GATE = "audience.imported";

function alreadyImportedGrowth(sig: { mtimeMs: number; size: number }): boolean {
  const latest = latestMetrics("audience.").find((m) => m.key === AUDIENCE_GATE);
  const meta = (latest?.meta ?? {}) as { sourceMtimeMs?: number; sourceSize?: number };
  return meta.sourceMtimeMs === sig.mtimeMs && meta.sourceSize === sig.size;
}

export function importGrowthArtifacts(): { keys: string[]; skipped: boolean } {
  if (!fs.existsSync(paths.growth)) return { keys: [], skipped: true };
  const sig = signature(paths.growth);
  if (alreadyImportedGrowth(sig)) return { keys: [], skipped: true };

  let doc: { weeks?: GrowthWeekRow[] };
  try {
    doc = JSON.parse(fs.readFileSync(paths.growth, "utf8"));
  } catch {
    return { keys: [], skipped: true };
  }
  const weeks = doc.weeks ?? [];
  const row = [...weeks].reverse().find((w) => !w.partial) ?? weeks.at(-1);
  const metaBase = {
    source: path.relative(REPO_ROOT, paths.growth),
    sourceMtimeMs: sig.mtimeMs,
    sourceSize: sig.size,
    week: row?.week ?? null,
  };
  const keys: string[] = [];
  const put = (key: string, value: unknown, unit?: string) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return;
    recordMetric(key, value, unit, metaBase);
    keys.push(key);
  };
  const safe = (k: string) => k.replace(/[^a-z0-9_-]+/gi, ".");
  if (row) {
    for (const [k, c] of Object.entries(row.channels ?? {})) {
      const ch = `audience.${safe(k)}`;
      put(`${ch}.followers`, c.followers, "followers");
      put(`${ch}.new`, c.new_followers, "followers");
      put(`${ch}.impressions`, c.impressions, "impressions");
      put(`${ch}.engagements`, c.engagements, "engagements");
      put(`${ch}.posts`, c.posts, "posts");
    }
    const nl = row.newsletter;
    if (nl) {
      put("audience.newsletter.subscribers", nl.subscribers, "subscribers");
      put("audience.newsletter.new_per_week", nl.new_7d, "subscribers");
      put("audience.newsletter.target_share", nl.target_share, "ratio");
      put("audience.newsletter.target_share_new", nl.target_share_new_7d, "ratio");
      for (const [slug, n] of Object.entries(nl.by_persona_new_7d ?? {})) {
        put(`audience.persona.${safe(slug)}.new`, n, "subscribers");
      }
    }
  }
  // Last, because the signature gate reads this key's meta.
  recordMetric(AUDIENCE_GATE, keys.length, "count", metaBase);
  keys.push(AUDIENCE_GATE);
  return { keys, skipped: false };
}
