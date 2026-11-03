import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";
import { latestMetrics } from "@/server/state/metrics";

// The scorecard: the operating plan's objectives, each with where it stands now. The
// objectives and workstreams come from research/<slug>/cmo/scorecard.json, which the
// head of marketing writes from the approved plan and updates at each review; the
// numbers come from the files that measure them, read here so each has its real date.
// Nothing here invents a target: an objective whose figure is not set yet says when it will be.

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

export interface WorkstreamView {
  id: string;
  name: string;
  serves: string[];
  owner: string;
  from: string;
  to: string;
  stop: string;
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
  workstreams: WorkstreamView[];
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
  workstreams: WorkstreamView[];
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
  if (o.source.startsWith("metric:")) {
    const key = o.source.slice("metric:".length);
    const m = latestMetrics(key).find((x) => x.key === key);
    if (!m) return base;
    const pct = Math.round(m.value * 1000) / 10;
    return {
      ...base,
      now: {
        value: `${pct}% of answers cite the site`,
        covers: `Last measured ${longDate(new Date(m.capturedAt).toISOString())}`,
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

export function scorecard(): Scorecard | null {
  const raw = readJson<RawScorecard>(paths.scorecard);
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
    workstreams: raw.workstreams ?? [],
  };
}
