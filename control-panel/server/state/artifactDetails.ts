import fs from "node:fs";
import path from "node:path";
import { COMPANY_WEBSITE, REPO_ROOT, paths } from "../paths";
import type { PerfFlag } from "../db/schema";
import { flagFor, getTargets, latestMetrics, metricSeries } from "./metrics";
import { readTargetsFile } from "./targetsFile";

// Extended per-panel readers behind the overview cards. Everything here is
// read-only and derived from repo artifacts (plus the rebuildable metrics
// projection for history); the sync stays the only writer.

// citation-report.json is an append-only log whose rows span four schema
// generations (SKILL.md Phase 5): v1 has only model_used; v2 splits engine/model
// and adds region_localized; v3 adds query_kind and the mention fields; v4 adds
// answer_excerpt/answer_chars. Old rows are never migrated, so every field is
// optional here and readers must tolerate absence.
interface CitationRow {
  timestamp?: string;
  model_used?: string; // v1: "<engine>/<model slug>"
  engine?: string; // v2+
  model?: string; // v2+
  region_localized?: boolean; // v2+
  persona?: string;
  pipeline_stage?: string;
  region?: string;
  query_text?: string;
  query_kind?: string; // v3+: "trend" | "exploration" | "entity"
  citation_success?: boolean;
  extracted_urls?: string[];
  brand_mentioned?: boolean; // v3+
  mention_excerpt?: string; // v3+
  competitors_mentioned?: string[]; // v3+
  answer_excerpt?: string; // v4+
  answer_chars?: number; // v4+
}

// Engine name across all row generations (mirrors row_engine() in run_audit.py).
function rowEngine(r: CitationRow): string {
  if (r.engine) return r.engine;
  return (r.model_used ?? "unknown").split("/")[0];
}

// Headline rates window to the trailing 3 runs, matching skills/artifacts.ts —
// see day-1000 plan step 1. An all-time average over N runs can only move by 1/N
// per sweep, which is why this file's rate must not diverge from what the sync
// actually records into geo.citation_rate.*.
const TRAILING_RUNS = 3;

function runDate(ts?: string): string {
  return (ts ?? "").slice(0, 10);
}

function trailingWindowRows(rows: CitationRow[]): CitationRow[] {
  const dates = [...new Set(rows.map((r) => runDate(r.timestamp)))].sort();
  const window = new Set(dates.slice(-TRAILING_RUNS));
  return rows.filter((r) => window.has(runDate(r.timestamp)));
}

export interface GeoEngineDetail {
  engine: string;
  rows: number;
  cited: number;
  rate: number;
  brandRows: number;
  brandMentioned: number;
  brandRate: number | null;
  citationTarget?: number;
  citationFlag: PerfFlag | null;
  mentionTarget?: number;
  mentionFlag: PerfFlag | null;
}

export interface GeoLayerStatus {
  name: string;
  present: boolean;
  updatedAt: string | null;
}

export interface MetricHistory {
  key: string;
  points: { capturedAt: string; value: number }[];
}

export interface GeoAuditDetail {
  totalRows: number;
  newestRowAt: string | null;
  engines: GeoEngineDetail[]; // "overall" first, then per engine
  layers: GeoLayerStatus[];
  history: MetricHistory[];
}

export function geoAuditDetail(): GeoAuditDetail {
  const tmap = new Map(readTargetsFile().targets.map((t) => [t.key, t]));
  const byEngine = new Map<string, { rows: number; cited: number; brandRows: number; brand: number }>();
  let newest: string | null = null;
  let totalRows = 0;

  if (fs.existsSync(paths.citationReport)) {
    const allRows = JSON.parse(fs.readFileSync(paths.citationReport, "utf8")) as CitationRow[];
    totalRows = allRows.length;
    for (const r of allRows) {
      if (r.timestamp && (!newest || r.timestamp > newest)) newest = r.timestamp;
    }
    // Entity rows stay out of the rates, matching skills/artifacts.ts.
    const rows = trailingWindowRows(allRows.filter((r) => r.query_kind !== "entity"));
    for (const r of rows) {
      const engine = rowEngine(r);
      const agg = byEngine.get(engine) ?? { rows: 0, cited: 0, brandRows: 0, brand: 0 };
      agg.rows += 1;
      if (r.citation_success) agg.cited += 1;
      if (typeof r.brand_mentioned === "boolean") {
        agg.brandRows += 1;
        if (r.brand_mentioned) agg.brand += 1;
      }
      byEngine.set(engine, agg);
    }
  }

  const toDetail = (
    engine: string,
    a: { rows: number; cited: number; brandRows: number; brand: number },
  ): GeoEngineDetail => {
    const rate = a.rows ? a.cited / a.rows : 0;
    const brandRate = a.brandRows > 0 ? a.brand / a.brandRows : null;
    const ct = tmap.get(`geo.citation_rate.${engine}`);
    const mt = tmap.get(`geo.brand_mention_rate.${engine}`) ?? tmap.get("geo.brand_mention_rate.overall");
    return {
      engine,
      rows: a.rows,
      cited: a.cited,
      rate,
      brandRows: a.brandRows,
      brandMentioned: a.brand,
      brandRate,
      citationTarget: ct?.target,
      citationFlag: ct ? flagFor(rate, ct) : null,
      mentionTarget: mt?.target,
      mentionFlag: mt && brandRate !== null ? flagFor(brandRate, mt) : null,
    };
  };

  const engines: GeoEngineDetail[] = [...byEngine.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([engine, a]) => toDetail(engine, a));
  if (byEngine.size > 0) {
    const tot = [...byEngine.values()].reduce(
      (acc, a) => ({
        rows: acc.rows + a.rows,
        cited: acc.cited + a.cited,
        brandRows: acc.brandRows + a.brandRows,
        brand: acc.brand + a.brand,
      }),
      { rows: 0, cited: 0, brandRows: 0, brand: 0 },
    );
    engines.unshift(toDetail("overall", tot));
  }

  const layer = (name: string, file: string): GeoLayerStatus => {
    const present = fs.existsSync(file);
    return {
      name,
      present,
      updatedAt: present ? new Date(fs.statSync(file).mtimeMs).toISOString() : null,
    };
  };

  // History comes from the metrics projection (read-only; written only by the sync).
  const histMap = new Map<string, { capturedAt: string; value: number }[]>();
  for (const m of metricSeries("geo.")) {
    const pts = histMap.get(m.key) ?? [];
    pts.push({ capturedAt: m.capturedAt.toISOString(), value: m.value });
    histMap.set(m.key, pts);
  }
  const history = [...histMap.entries()]
    .map(([key, points]) => ({ key, points }))
    .sort((a, b) => a.key.localeCompare(b.key));

  return {
    totalRows,
    newestRowAt: newest,
    engines,
    layers: [
      layer("belief probes", paths.beliefReport),
      layer("AI-referral pull", paths.aiReferralReport),
    ],
    history,
  };
}

// --- GEO prompt matrix -------------------------------------------------------

// The verbatim buyer queries being checked and what each engine answered, read
// straight from the append-only citation report. Full answer text stays in the
// gitignored raw/ sidecar by design; v4 rows carry a bounded answer_excerpt, so
// "what did the model say" is visible without parsing provider payloads here.
export interface GeoPromptCell {
  engine: string;
  model: string | null;
  timestamp: string | null;
  cited: boolean;
  urls: string[]; // deduped, capped at URL_CAP
  extraUrls: number; // how many deduped URLs were cut by the cap
  ownUrls: string[]; // cited URLs on the company domain (subset of the deduped list)
  brandMentioned: boolean | null; // null = row predates schema v3
  mentionExcerpt: string | null;
  competitors: string[];
  answerExcerpt: string | null; // null = row predates schema v4
  answerChars: number | null;
  localized: boolean | null;
  runs: number; // rows for this query x engine across the whole log
}

export interface GeoPromptGroup {
  queryText: string;
  persona: string | null;
  stage: string | null;
  region: string | null;
  kind: string | null; // "trend" | "exploration" | null on pre-v3 rows
  runs: number; // rows for this query across the whole log
  cells: GeoPromptCell[]; // latest row per engine, engine-sorted
}

export interface GeoPromptMatrix {
  groups: GeoPromptGroup[];
  latestRunAt: string | null;
  stagedQueries: number | null; // staged matrix size when matrix.json is readable
  stagedEngines: string[] | null; // engines named in the staged matrix
  neverRun: string[]; // staged queries with no rows in the log yet
}

const URL_CAP = 12;

function ownHost(): string | null {
  try {
    return new URL(COMPANY_WEBSITE).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function geoPromptMatrix(): GeoPromptMatrix {
  let rows: CitationRow[] = [];
  if (fs.existsSync(paths.citationReport)) {
    try {
      rows = JSON.parse(fs.readFileSync(paths.citationReport, "utf8")) as CitationRow[];
    } catch {
      rows = [];
    }
  }

  const host = ownHost();
  const isOwn = (u: string): boolean => {
    if (!host) return false;
    try {
      const h = new URL(u).hostname.replace(/^www\./, "");
      return h === host || h.endsWith("." + host);
    } catch {
      return false;
    }
  };

  const byQuery = new Map<string, CitationRow[]>();
  let latestRunAt: string | null = null;
  for (const r of rows) {
    const q = (r.query_text ?? "").trim();
    if (!q) continue;
    byQuery.set(q, [...(byQuery.get(q) ?? []), r]);
    if (r.timestamp && (!latestRunAt || r.timestamp > latestRunAt)) latestRunAt = r.timestamp;
  }

  const groups: GeoPromptGroup[] = [...byQuery.entries()].map(([queryText, rs]) => {
    const byEng = new Map<string, CitationRow[]>();
    for (const r of rs) byEng.set(rowEngine(r), [...(byEng.get(rowEngine(r)) ?? []), r]);
    const cells: GeoPromptCell[] = [...byEng.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([engine, ers]) => {
        const latest = [...ers].sort((a, b) =>
          (b.timestamp ?? "").localeCompare(a.timestamp ?? ""),
        )[0];
        const dedup = [...new Set(latest.extracted_urls ?? [])];
        return {
          engine,
          model: latest.model ?? (latest.model_used?.split("/")[1] || null),
          timestamp: latest.timestamp ?? null,
          cited: Boolean(latest.citation_success),
          urls: dedup.slice(0, URL_CAP),
          extraUrls: Math.max(0, dedup.length - URL_CAP),
          ownUrls: dedup.filter(isOwn),
          brandMentioned: typeof latest.brand_mentioned === "boolean" ? latest.brand_mentioned : null,
          mentionExcerpt: latest.mention_excerpt || null,
          competitors: latest.competitors_mentioned ?? [],
          answerExcerpt: latest.answer_excerpt || null,
          answerChars: typeof latest.answer_chars === "number" ? latest.answer_chars : null,
          localized: typeof latest.region_localized === "boolean" ? latest.region_localized : null,
          runs: ers.length,
        };
      });
    const newest = [...rs].sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? ""))[0];
    return {
      queryText,
      persona: newest.persona ?? null,
      stage: newest.pipeline_stage ?? null,
      region: newest.region ?? null,
      kind: newest.query_kind ?? null,
      runs: rs.length,
      cells,
    };
  });
  groups.sort(
    (a, b) => (a.stage ?? "").localeCompare(b.stage ?? "") || a.queryText.localeCompare(b.queryText),
  );

  // The staged matrix is a regenerable, gitignored work intermediate; read it
  // when present for coverage context, degrade silently when not.
  let stagedQueries: number | null = null;
  let stagedEngines: string[] | null = null;
  let neverRun: string[] = [];
  if (fs.existsSync(paths.geoMatrix)) {
    try {
      const m = JSON.parse(fs.readFileSync(paths.geoMatrix, "utf8")) as {
        engines?: string[];
        queries?: { query_text?: string }[];
      };
      const qs = (m.queries ?? []).map((q) => (q.query_text ?? "").trim()).filter(Boolean);
      stagedQueries = qs.length;
      stagedEngines = (m.engines ?? []).filter(Boolean);
      neverRun = qs.filter((q) => !byQuery.has(q));
    } catch {
      stagedQueries = null;
      stagedEngines = null;
    }
  }

  return { groups, latestRunAt, stagedQueries, stagedEngines, neverRun };
}

// --- Brand kit -------------------------------------------------------------

interface BrandKitJson {
  generated_at?: string;
  source_url?: string;
  company?: string;
  colors?: {
    palette?: { hex?: string; var_name?: string | null; confidence?: string; sources?: string[] }[];
  };
  typography?: { font_families?: string[] };
  voice?: {
    status?: string;
    pages_analyzed?: number;
    descriptors?: Record<string, { note?: string; quote?: string }>;
  };
  verbal_identity?: { pillar_names?: string[] };
}

export interface BrandKitDetail {
  generatedAt: string | null;
  sourceUrl: string | null;
  company: string | null;
  palette: { hex: string; varName: string | null; confidence: string; sources: string[] }[];
  fonts: string[];
  voiceStatus: string | null;
  voicePages: number | null;
  descriptors: { name: string; note: string; quote: string }[];
  pillars: string[];
}

export function brandKitDetail(): BrandKitDetail | null {
  if (!fs.existsSync(paths.brandKit)) return null;
  const d = JSON.parse(fs.readFileSync(paths.brandKit, "utf8")) as BrandKitJson;
  return {
    generatedAt: d.generated_at ?? null,
    sourceUrl: d.source_url ?? null,
    company: d.company ?? null,
    palette: (d.colors?.palette ?? []).map((p) => ({
      hex: p.hex ?? "",
      varName: p.var_name ?? null,
      confidence: p.confidence ?? "",
      sources: p.sources ?? [],
    })),
    fonts: d.typography?.font_families ?? [],
    voiceStatus: d.voice?.status ?? null,
    voicePages: d.voice?.pages_analyzed ?? null,
    descriptors: Object.entries(d.voice?.descriptors ?? {}).map(([name, v]) => ({
      name,
      note: v.note ?? "",
      quote: v.quote ?? "",
    })),
    pillars: d.verbal_identity?.pillar_names ?? [],
  };
}

// --- Content radar ---------------------------------------------------------

export interface ContentSweepFile {
  name: string;
  sizeKb: number;
}

export interface ContentSweep {
  date: string;
  isLatest: boolean;
  files: ContentSweepFile[];
}

export interface ContentRadarDetail {
  sweeps: ContentSweep[]; // newest first
}

function listSweepFiles(root: string, dir: string, depth: number): ContentSweepFile[] {
  if (depth > 2) return [];
  const out: ContentSweepFile[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listSweepFiles(root, p, depth + 1));
    else out.push({ name: path.relative(root, p), sizeKb: Math.max(1, Math.round(fs.statSync(p).size / 1024)) });
  }
  return out;
}

export function contentRadarDetail(): ContentRadarDetail {
  const researchDir = path.join(REPO_ROOT, "research", paths.slug);
  if (!fs.existsSync(researchDir)) return { sweeps: [] };
  let latestLink: string | null = null;
  try {
    latestLink = fs.readlinkSync(path.join(researchDir, "latest"));
  } catch {
    latestLink = null;
  }
  const dates = fs
    .readdirSync(researchDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();
  const sweeps = dates.map((date) => {
    const dir = path.join(researchDir, date);
    const files = listSweepFiles(dir, dir, 0)
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 100);
    return { date, isLatest: latestLink === date, files };
  });
  return { sweeps };
}

// --- Website ---------------------------------------------------------------

// The dated audits under research/<slug>/website/: cmo's site audit and the SEO and AI
// audit. Each is written once and never kept in step, so the newest one is the latest
// measurement of the site. Claims are tracked in strategy.md, not here.
export interface WebsiteDetail {
  reports: string[];
}

export function websiteReports(): string[] {
  if (!fs.existsSync(paths.websiteReports)) return [];
  return fs
    .readdirSync(paths.websiteReports)
    .filter((f) => /\d{4}-\d{2}-\d{2}/.test(f) && f.endsWith(".md") && !f.endsWith(".reader.md"))
    .sort((a, b) => (a.match(/\d{4}-\d{2}-\d{2}/)![0] < b.match(/\d{4}-\d{2}-\d{2}/)![0] ? -1 : 1));
}

export function websiteDetail(): WebsiteDetail {
  return { reports: websiteReports() };
}

// --- KPI detail ------------------------------------------------------------

export interface KpiDetail {
  key: string;
  kind: "metric" | "freshness";
  label: string;
  flag: PerfFlag | null; // null when no data exists yet (informational)
  // metric kind
  latestValue?: number;
  unit?: string | null;
  capturedAt?: string;
  meta?: Record<string, unknown>;
  target?: number;
  direction?: "gte" | "lte";
  watchBand?: number;
  history?: { capturedAt: string; value: number }[];
  // freshness kind
  file?: string;
  ageDays?: number;
  bands?: { onTrack: number; watch: number };
}

// One drill-down per KPI card: geo.* metrics come from the projection plus
// the shared targets file; freshness.* KPIs come from the artifact mtimes and
// the shared freshness bands. Unknown keys return null (the page 404s).
export function kpiDetail(key: string): KpiDetail | null {
  const tfile = readTargetsFile();

  if (key === "freshness.spec" || key === "freshness.strategy") {
    const file = key === "freshness.spec" ? paths.spec : paths.strategy;
    const label = key === "freshness.spec" ? "Spec freshness" : "Strategy freshness";
    const { freshDays } = tfile;
    const ageDays = fs.existsSync(file)
      ? Math.floor((Date.now() - fs.statSync(file).mtimeMs) / 86_400_000)
      : 9999;
    const flag: PerfFlag =
      ageDays <= freshDays.onTrack ? "on_track" : ageDays <= freshDays.watch ? "watch" : "alert";
    return {
      key,
      kind: "freshness",
      label,
      flag,
      file: path.relative(REPO_ROOT, file),
      ageDays,
      bands: freshDays,
    };
  }

  if (!key.startsWith("geo.") && !key.startsWith("spec.") && !key.startsWith("strategy."))
    return null;
  // Targets come from the DB (seeded from kpi-targets.json, falling back to
  // FALLBACK_TARGETS when no file exists) so this drill-down agrees with the
  // overview cards, which read the same table via getTargets(). tfile.targets
  // is the raw file only — empty whenever kpi-targets.json is absent, which
  // used to make this page show no target and no flag while the overview did.
  const t = getTargets().find((x) => x.key === key);
  const latest = latestMetrics(key).find((m) => m.key === key);
  if (!latest && !t) return null;

  const history = metricSeries(key).map((m) => ({
    capturedAt: m.capturedAt.toISOString(),
    value: m.value,
  }));
  const base: KpiDetail = {
    key,
    kind: "metric",
    label: t?.label ?? key,
    flag: null,
    target: t?.target,
    direction: t?.direction,
    watchBand: tfile.watchBand,
    history,
  };
  if (!latest) return base; // target defined, no sweep data yet
  return {
    ...base,
    flag: flagFor(latest.value, t),
    latestValue: latest.value,
    unit: latest.unit,
    capturedAt: latest.capturedAt.toISOString(),
    meta: (latest.meta ?? {}) as Record<string, unknown>,
  };
}

