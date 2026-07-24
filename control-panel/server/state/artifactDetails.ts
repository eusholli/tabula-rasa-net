import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, paths } from "../paths";
import type { PerfFlag } from "../db/schema";
import { flagFor, latestMetrics, metricSeries } from "./metrics";
import { readTargetsFile } from "./targetsFile";

// Extended per-panel readers behind the overview cards. Everything here is
// read-only and derived from repo artifacts (plus the rebuildable metrics
// projection for history); the sync stays the only writer.

interface CitationRow {
  timestamp?: string;
  model_used?: string;
  citation_success?: boolean;
  brand_mentioned?: boolean;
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
    const rows = JSON.parse(fs.readFileSync(paths.citationReport, "utf8")) as CitationRow[];
    totalRows = rows.length;
    for (const r of rows) {
      const engine = (r.model_used ?? "unknown").split("/")[0];
      const agg = byEngine.get(engine) ?? { rows: 0, cited: 0, brandRows: 0, brand: 0 };
      agg.rows += 1;
      if (r.citation_success) agg.cited += 1;
      if (typeof r.brand_mentioned === "boolean") {
        agg.brandRows += 1;
        if (r.brand_mentioned) agg.brand += 1;
      }
      byEngine.set(engine, agg);
      if (r.timestamp && (!newest || r.timestamp > newest)) newest = r.timestamp;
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

export interface WebsiteDetail {
  proofLedger: { present: boolean; updatedAt: string | null; sizeKb: number | null };
}

export function websiteDetail(): WebsiteDetail {
  const present = fs.existsSync(paths.proofPoints);
  return {
    proofLedger: {
      present,
      updatedAt: present ? new Date(fs.statSync(paths.proofPoints).mtimeMs).toISOString() : null,
      sizeKb: present ? Math.max(1, Math.round(fs.statSync(paths.proofPoints).size / 1024)) : null,
    },
  };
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

  if (!key.startsWith("geo.")) return null;
  const t = tfile.targets.find((x) => x.key === key);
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

