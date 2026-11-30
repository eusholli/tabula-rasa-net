import fs from "node:fs";
import { paths } from "@/server/paths";
import { flagFor, latestMetrics } from "@/server/state/metrics";
import { readTargetsFile } from "@/server/state/targetsFile";
import { areas, plain as fromSlack, waiting, type WaitingItem } from "@/server/state/team";
import {
  counted,
  daysAfter,
  scorecard,
  stopState,
  stopWords,
  today,
  type CampaignView,
  type PieceView,
  type StopState,
} from "@/server/state/scorecard";

// Home's own reads: the stop rules that fall due, the pieces coming up, the radar's open
// opportunities and the targets that are off. Each one reads an artifact the team wrote; nothing
// here is stored, so it is the same after a rebuild of the database.

export interface StopDue {
  campaign: CampaignView;
  state: StopState;
}

/**
 * Running campaigns whose stop rule is due, falls due within a week, or that ran past their end, and
 * ended campaigns whose stop rule was never read.
 */
export function stopsDue(on = today()): StopDue[] {
  return (scorecard()?.campaigns ?? [])
    .map((campaign) => ({ campaign, state: stopState(campaign, on) }))
    .filter((s) => s.state.kind === "due" || s.state.kind === "soon" || s.state.kind === "overrun" || s.state.kind === "unread");
}

export interface ComingPiece {
  campaign: CampaignView;
  piece: PieceView;
}

const DONE = /^(published|sent|done|live|cut|dropped)$/i;

/** The next dated pieces of running campaigns, from today for `days` days, soonest first. */
export function comingUp(days = 14, on = today()): ComingPiece[] {
  const until = daysAfter(on, days);
  const out: ComingPiece[] = [];
  for (const campaign of scorecard()?.campaigns ?? []) {
    if (campaign.status !== "live") continue;
    for (const piece of campaign.pieces) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(piece.date) || DONE.test(piece.status)) continue;
      if (piece.date >= on && piece.date <= until) out.push({ campaign, piece });
    }
  }
  return out.sort((a, b) => a.piece.date.localeCompare(b.piece.date));
}

/** A campaign's next piece not yet out, dated or not. */
export function nextPiece(c: CampaignView, on = today()): PieceView | undefined {
  const open = c.pieces.filter((p) => !DONE.test(p.status));
  const dated = open
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.date >= on)
    .sort((a, b) => a.date.localeCompare(b.date));
  return dated[0] ?? open[0];
}

export interface Opportunity {
  rank: string;
  gap: string;
  query: string;
  /** The campaign id the gap serves, when the radar names one the plan holds. */
  campaign?: string;
}

const plain = (t: string) =>
  t
    .replace(/\s*`?\[(?:S\d+|A\d+|Inferred|Assumption)\]`?/g, "")
    .replace(/`/g, "")
    .trim();

/** The newest radar's Gaps table: Rank | Gap | Kind | Target query | Serves | Evidence. */
export function opportunities(file = paths.radar): { date: string; rows: Opportunity[] } | null {
  let text = "";
  try {
    text = fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  } catch {
    return null;
  }
  const ids = new Set((scorecard()?.campaigns ?? []).map((c) => c.id));
  const date = /(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] ?? "";
  const start = text.search(/^## Gaps\s*$/m);
  if (start < 0) return { date, rows: [] };
  const rest = text.slice(start + 3);
  const end = rest.search(/^## /m);
  const rows: Opportunity[] = [];
  for (const line of (end < 0 ? rest : rest.slice(0, end)).split("\n")) {
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.length < 5 || !/^\d+$/.test(cells[0])) continue;
    // The cell leads with a campaign id or "none"; any words after it are for the reader.
    const lead = /^([a-z0-9][a-z0-9-]*)\b/.exec(plain(cells[4]))?.[1] ?? "";
    const serves = lead;
    rows.push({
      rank: cells[0],
      gap: plain(cells[1]),
      query: plain(cells[3]),
      campaign: ids.has(serves) ? serves : undefined,
    });
  }
  return { date, rows };
}

export interface OffTarget {
  key: string;
  label: string;
  value: number;
  target: number;
  direction: "gte" | "lte";
  unit?: string;
  flag: "watch" | "alert";
}

/** Each target in kpi-targets.json whose latest figure is off it, the worst first. */
export function offTarget(): OffTarget[] {
  let latest: ReturnType<typeof latestMetrics> = [];
  try {
    latest = latestMetrics();
  } catch {
    return [];
  }
  const byKey = new Map(latest.map((m) => [m.key, m]));
  // An audience figure counts only for the newest week imported: one the week did not have (no
  // LinkedIn export, say) is missing, never last week's number flagged again.
  const audienceWeek = (byKey.get("audience.imported")?.meta as { week?: string } | null)?.week;
  const out: OffTarget[] = [];
  for (const t of readTargetsFile().targets) {
    const m = byKey.get(t.key);
    if (!m) continue;
    if (t.key.startsWith("audience.") && (m.meta as { week?: string } | null)?.week !== audienceWeek) continue;
    const flag = flagFor(m.value, t);
    if (flag !== "watch" && flag !== "alert") continue;
    out.push({
      key: t.key,
      label: t.label ?? t.key,
      value: m.value,
      target: t.target,
      direction: t.direction,
      unit: t.unit ?? m.unit ?? undefined,
      flag,
    });
  }
  return out.sort((a, b) => (a.flag === b.flag ? 0 : a.flag === "alert" ? -1 : 1));
}

export interface Attention {
  key: string;
  /** What kind of thing it is, in the user's words. */
  label: string;
  text: string;
  /** When it started waiting, an ISO time or a date. */
  since?: string;
  href?: string;
  /** The link leaves the console (a Slack message). */
  external?: boolean;
  action?: string;
  /** A request for the Home box, to talk it over with the area that owns it. */
  discuss?: string;
  tone?: "alert" | "watch";
}

const WAIT_LABEL: Record<WaitingItem["kind"], string> = {
  approval: "Needs your decision",
  question: "A question for you",
  unsaved: "Not saved yet",
};

/** A rate as a percentage, anything else as it is. */
export function fmt(key: string, v: number, unit?: string): string {
  if (!unit && /rate/.test(key)) return `${Math.round(v * 1000) / 10}%`;
  return unit ? `${v} ${unit}` : String(v);
}

/**
 * Everything that needs the user, in one list: what waits on them, then the stop rules that fall
 * due, then the targets that are off, then the decisions an area's recent report asks of them.
 */
export function attention(on = today(), days = 14): Attention[] {
  const out: Attention[] = [];
  for (const w of waiting()) {
    const panel = w.where === "panel" && w.thread;
    out.push({
      key: `w-${w.id}`,
      label: WAIT_LABEL[w.kind] ?? "Waiting on you",
      text: fromSlack(w.what),
      since: w.since,
      href: panel ? `/team/${w.thread}` : w.link,
      external: !panel && Boolean(w.link),
      action: panel ? "Answer" : w.link ? "Open in Slack" : undefined,
      tone: w.kind === "approval" ? "alert" : undefined,
    });
  }
  for (const { campaign: c, state } of stopsDue(on)) {
    out.push({
      key: `s-${c.id}`,
      label: "Stop rule",
      text: `${c.name}: ${stopWords(state, counted(c)) ?? ""}`.trim(),
      href: `/campaigns/${c.id}`,
      action: "Open",
      discuss: `Campaigns: read the stop rule for the campaign "${c.name}" and tell me where it stands. `,
      tone: state.kind === "soon" ? "watch" : "alert",
    });
  }
  for (const o of offTarget()) {
    const said = `${o.label}: ${fmt(o.key, o.value, o.unit)} against ${o.direction === "gte" ? "at least" : "at most"} ${fmt(o.key, o.target, o.unit)}`;
    out.push({
      key: `t-${o.key}`,
      label: "Off target",
      text: said,
      href: "/performance#site",
      action: "Figures",
      discuss: `Performance: ${said}. What is behind it, and what would move it? `,
      tone: o.flag,
    });
  }
  const since = daysAfter(on, -days);
  for (const a of areas()) {
    const r = a.status?.report;
    if (!r || r.at.slice(0, 10) < since) continue;
    r.decisions.forEach((d, i) => {
      out.push({
        key: `d-${a.slug}-${i}`,
        label: `From ${a.name}`,
        text: fromSlack(d),
        since: r.at,
        href: `/team/area/${a.slug}`,
        action: "Open",
        discuss: `${a.name}: about your report's decision, "${fromSlack(d).replace(/\s+/g, " ").replace(/[.\s]+$/, "").slice(0, 200)}". `,
      });
    });
  }
  return out;
}
