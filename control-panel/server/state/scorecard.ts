import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";
import { latestMetrics } from "@/server/state/metrics";

// The scorecard: what we are testing now, each objective with where it stands, and the campaigns
// that move them. The objectives are company.md's "What we are testing now" table; the campaigns
// are research/<slug>/campaigns/<id>/campaign.md, one per campaign, its frontmatter in the
// user's words; the plan's dates are research/<slug>/campaigns/plan.md's frontmatter. The
// numbers come from the files that measure them, read here so each has its real date. A clone
// still on research/<slug>/cmo/scorecard.json reads that instead. Nothing here invents a
// target: an objective whose figure is not set yet says when it will be.

export interface Point {
  /** The last day the figure covers. */
  date: string;
  value: number;
}

export interface ObjectiveView {
  id: string;
  name: string;
  measure: string;
  baseline: string;
  target: string;
  by: string;
  /** The latest figure, in words, with what it covers. Absent when nothing has measured it yet. */
  now?: { value: string; covers: string; extra?: string };
  /** Earlier figures, oldest first, for the trend. */
  trend: Point[];
  manualNote?: string;
}

/** One row of a campaign's "Pieces and channels" table. */
export interface PieceView {
  piece: string;
  writer: string;
  channel: string;
  date: string;
  status: string;
}

export interface CampaignView {
  id: string;
  name: string;
  play?: string;
  owner?: string;
  from: string;
  to: string;
  serves?: string[];
  status: "planned" | "live" | "ended";
  result?: string;
  /** The result that would make us stop. */
  stop?: string;
  /** Where the campaign runs, in the plan's words. */
  channels?: string[];
  /** The date its stop rule is read, from `stop_check` in the frontmatter. */
  stopCheck?: string;
  /** What it is meant to achieve, in its own words. */
  target?: string;
  /** Its Theme section, when written. */
  theme?: string;
  /** Its Pieces and channels table, placeholder rows left out. */
  pieces: PieceView[];
  /** Its Results section, when written. */
  results?: string;
}

export interface Scorecard {
  date: string;
  plan: {
    version: number;
    approved: string;
    horizon: string;
    nextReview?: string;
  };
  objectives: ObjectiveView[];
  campaigns: CampaignView[];
}

interface RawObjective {
  id: string;
  name: string;
  measure: string;
  source: string;
  baseline: string;
  target: string;
  by: string;
  manual?: { value: number; counted: string; note?: string };
}

interface RawScorecard {
  date: string;
  plan: Scorecard["plan"];
  objectives: RawObjective[];
  campaigns?: CampaignView[];
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** The one measured site, or the first when there are several. */
function siteData(): string | null {
  try {
    // turbopackIgnore: a path built from a listing makes the build trace every
    // folder under the app, including the team's tool cache, whose links leave it.
    const sites = fs
      .readdirSync(/*turbopackIgnore: true*/ paths.siteOps)
      .filter((d) =>
        fs.existsSync(path.join(/*turbopackIgnore: true*/ paths.siteOps, d, "data")),
      );
    return sites.length
      ? path.join(/*turbopackIgnore: true*/ paths.siteOps, sites.sort()[0], "data")
      : null;
  } catch {
    return null;
  }
}

/** Each dated file of one source, newest last. */
function dated(source: string): { date: string; file: string }[] {
  const dir = siteData();
  if (!dir) return [];
  try {
    return fs
      .readdirSync(path.join(/*turbopackIgnore: true*/ dir, source))
      .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
      .sort()
      .map((n) => ({
        date: n.slice(0, 10),
        file: path.join(/*turbopackIgnore: true*/ dir, source, n),
      }));
  } catch {
    return [];
  }
}

function daysBefore(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/**
 * Visitors per week: each Plausible file carries the seven days to its date, so the
 * weeks are the files 0, 7, 14 ... days back from the newest. Daily files are never summed.
 */
export function weeklyVisitors(weeks = 8): Point[] {
  const files = new Map(dated("plausible").map((f) => [f.date, f.file]));
  const latest = [...files.keys()].at(-1);
  if (!latest) return [];
  const out: Point[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const date = daysBefore(latest, w * 7);
    const file = files.get(date);
    const v = file
      ? readJson<{ week?: { totals?: { visitors?: number } } }>(file)?.week
          ?.totals?.visitors
      : undefined;
    if (typeof v === "number") out.push({ date, value: v });
  }
  // Weeks before the site had a visitor are before measurement began, not a week of zero.
  const first = out.findIndex((p) => p.value > 0);
  return first < 0 ? [] : out.slice(first);
}

/** Search impressions per week: the daily Search Console files, summed seven at a time back from the newest. */
export function weeklyImpressions(weeks = 8): Point[] {
  const days = new Map(
    dated("gsc").map((f) => [
      f.date,
      readJson<{ totals?: { impressions?: number } }>(f.file)?.totals
        ?.impressions ?? 0,
    ]),
  );
  const latest = [...days.keys()].at(-1);
  if (!latest) return [];
  const out: Point[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const end = daysBefore(latest, w * 7);
    let sum = 0;
    let seen = 0;
    for (let d = 0; d < 7; d++) {
      const v = days.get(daysBefore(end, d));
      if (v !== undefined) {
        sum += v;
        seen++;
      }
    }
    if (seen === 7) out.push({ date: end, value: sum });
  }
  const first = out.findIndex((p) => p.value > 0);
  return first < 0 ? [] : out.slice(first);
}

/** The share of checked pages Google has indexed, from the newest inspection. */
export function indexedShare(): {
  indexed: number;
  checked: number;
  date: string;
} | null {
  const latest = dated("inspect").at(-1);
  const rows = latest
    ? readJson<Record<string, { coverage?: string }>>(latest.file)
    : null;
  if (!latest || !rows) return null;
  const all = Object.values(rows);
  return {
    indexed: all.filter((r) => r.coverage === "Submitted and indexed").length,
    checked: all.length,
    date: latest.date,
  };
}

export function longDate(d: string): string {
  return new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function view(o: RawObjective): ObjectiveView {
  const base = {
    id: o.id,
    name: o.name,
    measure: o.measure,
    baseline: o.baseline,
    target: o.target,
    by: o.by,
    trend: [] as Point[],
  };
  if (o.source === "site-visitors") {
    const weeks = weeklyVisitors();
    const last4 = weeks.slice(-4);
    if (!last4.length) return base;
    const avg = Math.round(
      last4.reduce((s, p) => s + p.value, 0) / last4.length,
    );
    const span =
      last4.length === 4
        ? "the four weeks"
        : last4.length === 1
          ? "the one week measured so far, of four"
          : `the ${last4.length} weeks measured so far, of four`;
    return {
      ...base,
      trend: weeks,
      now: {
        value: `${avg} visitors a week`,
        covers: `Average over ${span}, to ${longDate(last4.at(-1)!.date)}`,
      },
    };
  }
  if (o.source === "search-impressions") {
    const weeks = weeklyImpressions();
    const idx = indexedShare();
    const last = weeks.at(-1);
    if (!last && !idx) return base;
    return {
      ...base,
      trend: weeks,
      now: {
        value: last
          ? `${last.value} impressions a week`
          : "No search impressions yet",
        covers: last ? `The 7 days to ${longDate(last.date)}` : "",
        extra: idx
          ? `${idx.indexed} of ${idx.checked} checked pages indexed, as of ${longDate(idx.date)}`
          : undefined,
      },
    };
  }
  if (o.source === "manual" && o.manual) {
    return {
      ...base,
      now: {
        value: String(o.manual.value),
        covers: `Counted ${longDate(o.manual.counted)}`,
      },
      manualNote: o.manual.note,
    };
  }
  return base;
}

/** A flat YAML frontmatter block: `key: value`, quoted strings and `[a, "b"]` lists. */
export function frontmatter(text: string): Record<string, string | string[]> {
  const m = /^---\n([\s\S]*?)\n---/.exec(text);
  const out: Record<string, string | string[]> = {};
  if (!m) return out;
  const unquote = (v: string) => {
    const t = v.trim();
    if (t.startsWith('"')) {
      try {
        return JSON.parse(t) as string;
      } catch {
        return t.slice(1, -1);
      }
    }
    return t.replace(/^'(.*)'$/, "$1");
  };
  for (const line of m[1].split("\n")) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const v = kv[2].trim();
    if (v.startsWith("[") && v.endsWith("]")) {
      const inner = v.slice(1, -1).trim();
      out[kv[1]] = inner
        ? (inner.match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? []).map(unquote).filter(Boolean)
        : [];
    } else {
      out[kv[1]] = unquote(v);
    }
  }
  return out;
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** Evidence tags and code marks stay in the gated file; a reader sees the words. */
function plain(cell: string): string {
  return cell
    .replace(/\s*`?\[(?:S\d+|A\d+|Inferred|Assumption)\]`?/g, "")
    .replace(/`/g, "")
    .trim();
}

/** The objectives table under company.md's "What we are testing now": ID | Objective | Measure | Baseline | Target | By. */
export function companyObjectives(text: string): RawObjective[] {
  const start = text.search(/^## (?:\d+\.\s*)?What we are testing now\s*$/m);
  if (start < 0) return [];
  const rest = text.slice(start);
  const next = rest.slice(3).search(/^## /m);
  const section = next < 0 ? rest : rest.slice(0, next + 3);
  const out: RawObjective[] = [];
  for (const line of section.split("\n")) {
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.length < 6 || !/^O\d+$/.test(cells[0])) continue;
    const manual = /^manual\b[^:]*:\s*/i.exec(cells[2]);
    const measure = plain(manual ? cells[2].slice(manual[0].length) : cells[2]);
    out.push({
      id: cells[0],
      name: plain(cells[1]),
      measure: measure.charAt(0).toUpperCase() + measure.slice(1),
      source: manual ? "manual" : "",
      baseline: plain(cells[3]),
      target: plain(cells[4]),
      by: plain(cells[5]),
    });
  }
  return out;
}

function readText(file: string): string | null {
  try {
    return fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    return null;
  }
}

/** The body of one `## Heading` section, up to the next heading of that level. */
function section(text: string, heading: string): string {
  const lines = text.replace(/^---\n[\s\S]*?\n---\n?/, "").split("\n");
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading.toLowerCase()}`);
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && /^##?\s/.test(l));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join("\n")
    .trim();
}

/** A section's words, or nothing when it still holds the template's placeholder. */
function written(body: string): string | undefined {
  const t = plain(body);
  if (!t || /^<[^>]*>$/.test(t) || /^Filled from the Performance page at each Friday review/.test(t)) {
    return undefined;
  }
  return t;
}

/** The Pieces and channels table: Piece | Writer | Channel | Date | Status. */
export function pieces(text: string): PieceView[] {
  const out: PieceView[] = [];
  for (const line of section(text, "Pieces and channels").split("\n")) {
    const cells = line.split("|").slice(1, -1).map((c) => plain(c));
    if (cells.length < 5 || /^-+$/.test(cells[0]) || /^piece$/i.test(cells[0])) continue;
    if (/^<.*>$/.test(cells[0])) continue;
    const [piece, writer, channel, date, status] = cells;
    out.push({ piece, writer, channel, date, status });
  }
  return out;
}

/** One campaign per research/<slug>/campaigns/<id>/campaign.md. */
export function campaignFiles(dir = paths.campaigns): CampaignView[] {
  let ids: string[] = [];
  try {
    ids = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  } catch {
    return [];
  }
  const out: CampaignView[] = [];
  for (const id of ids.sort()) {
    const text = readText(path.join(/*turbopackIgnore: true*/ dir, id, "campaign.md"));
    if (!text) continue;
    const f = frontmatter(text);
    const status = str(f.status);
    out.push({
      id: str(f.id) || id,
      name: str(f.name),
      play: str(f.play) || undefined,
      owner: str(f.owner) || undefined,
      from: str(f.from),
      to: str(f.to),
      serves: Array.isArray(f.serves) ? f.serves : undefined,
      status: status === "live" || status === "ended" ? status : "planned",
      result: str(f.result) || undefined,
      stop: str(f.stop) || undefined,
      channels: Array.isArray(f.channels) && f.channels.length ? f.channels : undefined,
      stopCheck: /^\d{4}-\d{2}-\d{2}$/.test(str(f.stop_check)) ? str(f.stop_check) : undefined,
      target: str(f.target) || undefined,
      theme: written(section(text, "Theme")),
      pieces: pieces(text),
      results: written(section(text, "Results")),
    });
  }
  return out;
}

function fromAreas(): RawScorecard | null {
  const company = readText(paths.spec);
  const objectives = company ? companyObjectives(company) : [];
  const campaigns = campaignFiles();
  if (!objectives.length && !campaigns.length) return null;
  const planText = readText(path.join(/*turbopackIgnore: true*/ paths.campaigns, "plan.md"));
  const f = planText ? frontmatter(planText) : {};
  const horizon = str(f.horizon);
  return {
    date: str(f.last_reviewed) || str(f.approved),
    plan: {
      version: Number(str(f.version)) || 0,
      approved: str(f.approved),
      // "2026-09-24 to 2026-12-23" ends on its last date.
      horizon: horizon.match(/\d{4}-\d{2}-\d{2}/g)?.at(-1) ?? horizon,
      nextReview: str(f.next_review) || undefined,
    },
    objectives,
    campaigns,
  };
}

export function scorecard(): Scorecard | null {
  const raw = fromAreas();
  if (!raw?.objectives) return null;
  return {
    date: raw.date,
    plan: raw.plan,
    objectives: raw.objectives.map(view),
    // Live first, then planned, then ended; within each, the soonest start first.
    campaigns: (raw.campaigns ?? [])
      .filter((c) => c && c.name && c.from && c.to)
      .sort(
        (a, b) =>
          ["live", "planned", "ended"].indexOf(a.status) -
            ["live", "planned", "ended"].indexOf(b.status) ||
          a.from.localeCompare(b.from),
      ),
  };
}

/** One campaign by its id, or undefined. */
export function campaignById(id: string): CampaignView | undefined {
  return scorecard()?.campaigns.find((c) => c.id === id);
}

export type StopState =
  | { kind: "none" }
  | { kind: "later"; on: string }
  | { kind: "soon"; on: string }
  | { kind: "due"; on: string }
  | { kind: "overrun"; on: string }
  | { kind: "unread"; on: string };

/**
 * Whether a campaign's Results count anything. A Results section that opens "Not counted" is the
 * campaigns skill's way of writing missing figures as missing, so it reads as no result.
 */
export function counted(c: CampaignView): boolean {
  return Boolean(c.results) && !/^not counted\b/i.test(c.results!.trim());
}

/**
 * Where a campaign's stop rule stands today. A running campaign is watched against its dates; an
 * ended one only until its Results count something, so a stop rule never read stays in view.
 */
export function stopState(c: CampaignView, today: string): StopState {
  if (c.status === "ended") {
    const on = c.stopCheck ?? c.to;
    return on && on <= today && !counted(c) ? { kind: "unread", on } : { kind: "none" };
  }
  if (c.status !== "live") return { kind: "none" };
  if (c.to && c.to < today) return { kind: "overrun", on: c.to };
  if (!c.stopCheck) return { kind: "none" };
  if (c.stopCheck <= today) return { kind: "due", on: c.stopCheck };
  if (c.stopCheck <= daysAfter(today, 7)) return { kind: "soon", on: c.stopCheck };
  return { kind: "later", on: c.stopCheck };
}

/** The stop rule's state in words; `hasResult` is `counted(c)`. */
export function stopWords(s: StopState, hasResult: boolean): string | null {
  switch (s.kind) {
    case "none":
      return null;
    case "later":
      return `Stop rule read on ${longDate(s.on)}.`;
    case "soon":
      return `Stop rule read on ${longDate(s.on)}, within the week.`;
    case "due":
      return hasResult
        ? `Stop rule was due on ${longDate(s.on)}; the results below say where it stands.`
        : `Stop rule was due on ${longDate(s.on)} and no result is recorded.`;
    case "overrun":
      return `Still marked running, though it was due to end on ${longDate(s.on)}.`;
    case "unread":
      return `Ended with its stop rule unread: due on ${longDate(s.on)}, and no result is counted.`;
  }
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysAfter(date: string, n: number): string {
  return daysBefore(date, -n);
}

export interface Ranked {
  label: string;
  visitors: number;
}

export interface SiteWeek {
  /** The last day the week covers. */
  date: string;
  visitors: number;
  engaged?: number;
  sources: Ranked[];
  pages: Ranked[];
  /** Visitors by utm_campaign, keyed by the campaign id the post links carry. */
  campaigns: Map<string, number>;
  search?: { impressions: number; clicks: number; days: number };
}

function ranked(rows: unknown, n: number): Ranked[] {
  return (Array.isArray(rows) ? rows : [])
    .filter(
      (r): r is { label: string; visitors: number } =>
        typeof r?.label === "string" && typeof r?.visitors === "number",
    )
    .slice(0, n)
    .map((r) => ({ label: r.label, visitors: r.visitors }));
}

/** The newest seven days the site measured: visitors, where they came from, what they read, and search. */
export function siteWeek(): SiteWeek | null {
  const latest = dated("plausible").at(-1);
  const week = latest
    ? readJson<{
        week?: {
          totals?: { visitors?: number };
          engaged?: { visitors?: number };
          source?: unknown;
          entry_page?: unknown;
          utm_campaign?: unknown;
        };
      }>(latest.file)?.week
    : undefined;
  if (!latest || !week) return null;
  const end = latest.date;
  const gsc = new Map(dated("gsc").map((f) => [f.date, f.file]));
  let impressions = 0;
  let clicks = 0;
  let days = 0;
  for (let d = 0; d < 7; d++) {
    const file = gsc.get(daysBefore(end, d));
    const t = file
      ? readJson<{ totals?: { impressions?: number; clicks?: number } }>(file)?.totals
      : undefined;
    if (t) {
      impressions += t.impressions ?? 0;
      clicks += t.clicks ?? 0;
      days++;
    }
  }
  return {
    date: end,
    visitors: week.totals?.visitors ?? 0,
    engaged: week.engaged?.visitors,
    sources: ranked(week.source, 8),
    pages: ranked(week.entry_page, 8),
    campaigns: new Map(ranked(week.utm_campaign, 50).map((r) => [r.label, r.visitors])),
    search: days ? { impressions, clicks, days } : undefined,
  };
}

/** The share of AI answers that cite the site, from web-measure's Answers mode (citation-report.json). */
export function answersCited(): { pct: number; rows: number; date: string } | null {
  const m = latestMetrics("geo.citation_rate.overall").find((x) => x.key === "geo.citation_rate.overall");
  if (!m) return null;
  const rows = Number((m.meta as { rows?: number } | null)?.rows ?? 0);
  return {
    pct: Math.round(m.value * 1000) / 10,
    rows,
    date: new Date(m.capturedAt).toISOString().slice(0, 10),
  };
}
