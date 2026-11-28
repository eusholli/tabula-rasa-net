import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";
import { flagFor } from "@/server/state/metrics";
import { campaignFiles } from "@/server/state/scorecard";
import { readTargetsFile } from "@/server/state/targetsFile";
import { areas } from "@/server/state/team";
import type { PerfFlag } from "@/server/db/schema";

// The Growth page's reading of the audience: reports/growth.json (`gtm.py growth --write`, derived
// from the daily pulls), the newest week's actions (reports/<date>-week.json, written beside the
// report by `performance review-week`) and the persona names (gtm-os/persona-contract.json).
// Read-only. growth.json is written in the backend's words (file paths, command names, persona
// and channel keys), so nothing here passes its prose through: each gap and note arrives with a
// code, and the words the page shows are this file's own, keyed by that code.

// ---------------------------------------------------------------- the file

interface GChannel {
  service?: string | null;
  name?: string | null;
  followers: number | null;
  new_followers: number | null;
  impressions: number | null;
  engagements: number | null;
  posts: number;
}
interface GWeek {
  week: string;
  start: string;
  end: string;
  partial: boolean;
  channels: Record<string, GChannel>;
  newsletter: {
    subscribers?: number | null;
    unsubscribed?: number | null;
    new_7d?: number | null;
    by_persona?: Record<string, number> | null;
    by_persona_new_7d?: Record<string, number> | null;
    target_share?: number | null;
    target_share_new_7d?: number | null;
  } | null;
  site: {
    visitors?: number | null;
    by_source?: { source: string; visitors: number | null }[];
    signups_30d?: number | null;
    signups_by_source_30d?: { label: string; visitors: number | null; signups: number | null }[] | null;
  } | null;
  totals: { impressions: number | null; engagements: number | null };
  issues?: { code: string; channel?: string; site?: string }[];
}
interface GMetrics {
  impressions?: number | null;
  engagements?: number | null;
  reactions?: number | null;
  comments?: number | null;
  reposts?: number | null;
  clicks?: number | null;
  rate?: number | null;
}
interface GPost {
  id: string;
  channel: string;
  sent?: string | null;
  link?: string | null;
  campaign?: string;
  format?: string;
  topic?: string;
  series: ({ date: string } & GMetrics)[];
  latest: GMetrics;
  visitors?: { visitors_30d?: number; signups_30d?: number; visitors_7d?: number } | null;
  not_scored?: string | null;
  ratio: number | null;
}
interface GDoc {
  generated: string;
  weeks: GWeek[];
  posts: GPost[];
  medians: Record<string, { n: number; median_rate: number | null; is_norm: boolean }>;
  gap_codes?: { code: string }[];
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- words

const SERVICE: Record<string, string> = {
  twitter: "X",
  x: "X",
  linkedin: "LinkedIn",
  threads: "Threads",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
};

const NOT_SCORED: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/under a day old/, () => "Less than a day old"],
  [/older than/, () => "Older than 90 days"],
  [/under (\d+) impressions/, (m) => `Seen fewer than ${m[1]} times`],
  [/no engagement rate/, () => "No engagement figure"],
  [/not sent/, () => "Not sent yet"],
];

const KIND: Record<string, string> = {
  "do-more": "Do more of",
  "post-idea": "Post idea",
  "fix-data": "Fix the figures",
  target: "Target",
  "stop-rule": "Stop rule",
};

export interface Health {
  key: string;
  text: string;
  /** The request to put in the Team box, for the person to read and send. */
  ask?: string;
  /** What to do before sending, when the request needs a file. */
  hint?: string;
}

function issueWords(code: string, ch: string): Omit<Health, "key"> | null {
  switch (code) {
    case "followers_x_token":
      return {
        text: `${ch}: followers are not counted, because the X connection is not set up.`,
        ask: "Ops: set up the X connection so the daily pull counts our X followers.",
      };
    case "followers_x_handle":
      return {
        text: `${ch}: followers are not counted, because no account name is set for it.`,
        ask: `Campaigns: set the account name for ${ch} so its followers are counted.`,
      };
    case "followers_x_api":
      return {
        text: `${ch}: X did not give the follower count this week.`,
        ask: "Ops: the X follower count failed this week. What went wrong?",
      };
    case "followers_csv":
      return {
        text: `${ch}: no LinkedIn follower export this week, so its followers are not counted.`,
        ask: "Campaigns: file the attached LinkedIn follower export for this week.",
        hint: "Download the follower export from LinkedIn's analytics, attach it in the box, then send.",
      };
    case "followers_other":
      return { text: `${ch}: the follower count was not read this week.` };
    case "no_audience_file":
      return {
        text: `${ch}: nothing was pulled this week.`,
        ask: `Ops: nothing was pulled for ${ch} this week. Is the daily pull running?`,
      };
    case "no_totals_buffer_key":
      return {
        text: `${ch}: impressions and engagements are not read, because Buffer is not connected.`,
        ask: "Ops: connect Buffer so the daily pull reads each channel's impressions and engagements.",
      };
    case "no_totals":
      return { text: `${ch}: no impressions or engagements this week.` };
    case "no_newsletter_week":
      return {
        text: "Newsletter: no subscriber count this week.",
        ask: "Campaigns: there is no newsletter subscriber count this week. What is missing?",
      };
    case "no_site_week":
      return { text: "Website: no visitor figures this week." };
    case "no_signups":
      return {
        text: "Website: signups are not counted, so no source can be given a conversion rate.",
        ask: "Web: count newsletter signups on the site so each source gets a conversion rate.",
      };
    case "signup_goal_missing":
      return {
        text: "Website: Plausible has no goal under the signup name the site uses, so signups are not counted.",
        ask: "Web: Plausible has no signup goal yet. What do I add, and where?",
      };
    case "no_social":
      return {
        text: "No social channel is set up, so no followers or posts are counted.",
        ask: "Campaigns: set up our social channels so followers and posts are counted.",
      };
    case "no_newsletter":
      return {
        text: "Newsletter subscribers are not counted yet.",
        ask: "Campaigns: start counting newsletter subscribers each day, and who they are.",
      };
    case "no_site":
      return {
        text: "The website's visitors are not counted yet.",
        ask: "Web: start counting the website's visitors.",
      };
    default:
      return null;
  }
}

// ---------------------------------------------------------------- views

export interface WeekPoint {
  week: string;
  end: string;
  value: number | null;
}

export interface Flag {
  flag: PerfFlag;
  target: number;
  direction: "gte" | "lte";
}

export interface ChannelView {
  /** An anchor for the page, never shown. */
  anchor: string;
  label: string;
  followers: WeekPoint[];
  impressions: WeekPoint[];
  engagements: WeekPoint[];
  posts: WeekPoint[];
  now: { followers: number | null; newFollowers: number | null; pct: number | null; impressions: number | null; engagements: number | null; posts: number };
  /** The newest week with a follower count, when this week has none. */
  lastCounted?: string;
  flag?: Flag;
  targetKey: string;
}

export interface PersonaRow {
  name: string;
  target: boolean;
  thisWeek: number;
  /** The weekly average over the four weeks before. */
  before: number | null;
  total: number | null;
}

export interface NewsletterView {
  subscribers: WeekPoint[];
  /** New subscribers each week, split into the target personas and everyone else. */
  split: { week: string; end: string; target: number; rest: number }[] | null;
  targetShare: WeekPoint[];
  now: { subscribers: number | null; newThisWeek: number | null; pct: number | null; targetShare: number | null; unsubscribed: number | null };
  personas: PersonaRow[];
  hasContract: boolean;
  flag?: Flag;
  flagNew?: Flag;
  flagShare?: Flag;
}

export interface SourceRow {
  source: string;
  visitors: number | null;
  signups: number | null;
  /** Signups over visitors; null when there is no visit figure. */
  rate: number | null;
}

export interface PostRow {
  /** A short opaque handle for the URL, never shown. */
  ref: string;
  channel: string;
  channelAnchor: string;
  sent: string | null;
  link: string | null;
  format: string | null;
  topic: string | null;
  campaign: string | null;
  impressions: number | null;
  engagements: number | null;
  rate: number | null;
  ratio: number | null;
  notScored: string | null;
  series: { date: string; impressions: number | null; engagements: number | null }[];
  visitors: number | null;
  signups: number | null;
}

export interface Cell {
  median: number;
  n: number;
}

export interface ActionView {
  key: string;
  kind: string;
  area: string;
  text: string;
  ask: string;
  /** What to do before sending, when the request carries a file. */
  hint?: string;
  /** A link to the figures behind it: an anchor on the page, or a post to open. */
  evidence?: { label: string; href: string; post?: string };
}

export interface GrowthView {
  generated: string;
  /** The newest full week, the one the headline figures read. */
  week: { week: string; start: string; end: string } | null;
  /** Every week in the chosen range, oldest first. */
  range: { week: string; end: string }[];
  channels: ChannelView[];
  totals: { impressions: WeekPoint[]; engagements: WeekPoint[] };
  newsletter: NewsletterView | null;
  site: { visitors: number | null; sources: SourceRow[]; signups: number | null; conversion: boolean } | null;
  posts: PostRow[];
  medians: { channel: string; n: number; rate: number | null; norm: boolean }[];
  formats: string[];
  topics: string[];
  grid: Record<string, Record<string, Cell>>;
  actions: ActionView[];
  actionsWeek: string | null;
  health: Health[];
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const safeKey = (k: string) => k.replace(/[^a-z0-9_-]+/gi, ".");
const ref = (id: string) => crypto.createHash("sha1").update(id).digest("hex").slice(0, 10);

function median(xs: number[]): number | null {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}

function flagOf(key: string, value: number | null): Flag | undefined {
  if (value === null) return undefined;
  const t = readTargetsFile().targets.find((x) => x.key === key);
  if (!t) return undefined;
  return { flag: flagFor(value, t), target: t.target, direction: t.direction };
}

function channelLabels(weeks: GWeek[]): Map<string, string> {
  const meta = new Map<string, { service?: string | null; name?: string | null }>();
  for (const w of weeks)
    for (const [k, c] of Object.entries(w.channels ?? {})) {
      const m = meta.get(k) ?? {};
      meta.set(k, { service: c.service ?? m.service, name: c.name ?? m.name });
    }
  const out = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const [k, m] of meta) {
    const svc = SERVICE[(m.service ?? "").toLowerCase()] ?? (m.service ? m.service[0].toUpperCase() + m.service.slice(1) : "Channel");
    let label = m.name ? `${svc}, ${m.name.replace(/^@?/, svc === "X" ? "@" : "")}` : svc;
    const n = (seen.get(label) ?? 0) + 1;
    seen.set(label, n);
    if (n > 1) label = `${label} (${n})`;
    out.set(k, label);
  }
  return out;
}

function areaName(agent: string): string {
  const a = areas().find((x) => x.agent === agent);
  if (a) return a.name;
  const w = agent.replace(/[^a-z-]/gi, "").replace(/-/g, " ");
  return w ? w[0].toUpperCase() + w.slice(1) : "The team";
}

/** A request in Home's form, "Area: …", whatever case or name the report used. */
function asked(area: string, agent: string, prefill: string): string {
  const body = prefill.replace(new RegExp(`^\\s*(${agent}|${area})\\s*:\\s*`, "i"), "").trim();
  return `${area}: ${body}`;
}

interface WeekJson {
  week?: string;
  actions?: { id?: string; kind?: string; agent?: string; text?: string; evidence?: Record<string, string>; prefill?: string }[];
}

/** The newest <date>-week.json whose report sits beside it. */
function weekActions(dir = paths.reports): { date: string; doc: WeekJson } | null {
  let names: string[] = [];
  try {
    names = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  } catch {
    return null;
  }
  const have = new Set(names);
  const name = names
    .filter((n) => /^\d{4}-\d{2}-\d{2}-week\.json$/.test(n) && have.has(n.replace(/\.json$/, ".md")))
    .sort()
    .at(-1);
  if (!name) return null;
  const doc = readJson<WeekJson>(path.join(/*turbopackIgnore: true*/ dir, name));
  return doc ? { date: name.slice(0, 10), doc } : null;
}

export interface GrowthFilters {
  weeks: number;
  channel?: string;
  format?: string;
  topic?: string;
  campaign?: string;
}

export function growth(f: GrowthFilters = { weeks: 12 }): GrowthView | null {
  const doc = readJson<GDoc>(paths.growth);
  if (!doc || !Array.isArray(doc.weeks)) return null;
  const all = doc.weeks;
  const full = all.filter((w) => !w.partial);
  const head = full.at(-1) ?? all.at(-1) ?? null;
  const shown = (full.length ? full : all).slice(-f.weeks);
  const labels = channelLabels(all);
  const anchorOf = (k: string) => `ch-${safeKey(k).replace(/\./g, "-")}`;

  // Channels, in the order the newest week lists them.
  const keys = [...new Set([...(head ? Object.keys(head.channels ?? {}) : []), ...all.flatMap((w) => Object.keys(w.channels ?? {}))])];
  const channels: ChannelView[] = keys.map((k) => {
    const pt = (m: keyof GChannel) =>
      shown.map((w) => ({ week: w.week, end: w.end, value: num(w.channels?.[k]?.[m]) }));
    const cur = head?.channels?.[k];
    const prev = head ? full[full.indexOf(head) - 1]?.channels?.[k] : undefined;
    const fNow = num(cur?.followers);
    const fPrev = num(prev?.followers);
    const lastCounted = fNow === null ? [...all].reverse().find((w) => num(w.channels?.[k]?.followers) !== null)?.end : undefined;
    const targetKey = `audience.${safeKey(k)}.followers`;
    return {
      anchor: anchorOf(k),
      label: labels.get(k) ?? "Channel",
      followers: pt("followers"),
      impressions: pt("impressions"),
      engagements: pt("engagements"),
      posts: pt("posts"),
      now: {
        followers: fNow,
        newFollowers: num(cur?.new_followers),
        pct: fNow !== null && fPrev ? Math.round((1000 * (fNow - fPrev)) / fPrev) / 10 : null,
        impressions: num(cur?.impressions),
        engagements: num(cur?.engagements),
        posts: cur?.posts ?? 0,
      },
      lastCounted,
      flag: flagOf(targetKey, fNow),
      targetKey,
    };
  });

  // The newsletter, with persona names from the contract.
  const contract = readJson<{ personas?: { id: string; name: string; target: boolean }[] }>(paths.personaContract);
  const pmeta = new Map((contract?.personas ?? []).map((p) => [p.id, p]));
  const pname = (slug: string) =>
    pmeta.get(slug)?.name ?? (slug === "other" ? "Other roles" : slug === "unknown" ? "No job title found" : slug === "pending" ? "Not looked up yet" : "Another persona");
  const isTarget = (slug: string) => Boolean(pmeta.get(slug)?.target);
  let newsletter: NewsletterView | null = null;
  if (all.some((w) => w.newsletter)) {
    const nl = head?.newsletter ?? null;
    const i = head ? full.indexOf(head) : -1;
    const before = i > 0 ? full.slice(Math.max(0, i - 4), i) : [];
    const byNew = nl?.by_persona_new_7d ?? {};
    const slugs = [...new Set([...Object.keys(nl?.by_persona ?? {}), ...Object.keys(byNew), ...before.flatMap((w) => Object.keys(w.newsletter?.by_persona_new_7d ?? {}))])];
    const personas: PersonaRow[] = slugs
      .map((s) => {
        const prior = before.map((w) => num(w.newsletter?.by_persona_new_7d?.[s]) ?? (w.newsletter ? 0 : null)).filter((v): v is number => v !== null);
        return {
          name: pname(s),
          target: isTarget(s),
          thisWeek: byNew[s] ?? 0,
          before: prior.length ? Math.round((10 * prior.reduce((a, b) => a + b, 0)) / prior.length) / 10 : null,
          total: num(nl?.by_persona?.[s]),
        };
      })
      .sort((a, b) => Number(b.target) - Number(a.target) || b.thisWeek - a.thisWeek || (b.total ?? 0) - (a.total ?? 0));
    const prevSubs = i > 0 ? num(full[i - 1]?.newsletter?.subscribers) : null;
    const subs = num(nl?.subscribers);
    const split = contract
      ? shown.map((w) => {
          const b = w.newsletter?.by_persona_new_7d ?? {};
          const target = Object.entries(b).filter(([s]) => isTarget(s)).reduce((a, [, n]) => a + n, 0);
          const total = num(w.newsletter?.new_7d) ?? Object.values(b).reduce((a, n) => a + n, 0);
          return { week: w.week, end: w.end, target, rest: Math.max(0, total - target) };
        })
      : null;
    newsletter = {
      subscribers: shown.map((w) => ({ week: w.week, end: w.end, value: num(w.newsletter?.subscribers) })),
      split,
      targetShare: shown.map((w) => ({ week: w.week, end: w.end, value: num(w.newsletter?.target_share_new_7d) })),
      now: {
        subscribers: subs,
        newThisWeek: num(nl?.new_7d),
        pct: subs !== null && prevSubs ? Math.round((1000 * (subs - prevSubs)) / prevSubs) / 10 : null,
        targetShare: num(nl?.target_share),
        unsubscribed: num(nl?.unsubscribed),
      },
      personas,
      hasContract: Boolean(contract),
      flag: flagOf("audience.newsletter.subscribers", subs),
      flagNew: flagOf("audience.newsletter.new_per_week", num(nl?.new_7d)),
      flagShare: flagOf("audience.newsletter.target_share", num(nl?.target_share)),
    };
  }

  // The website: signups and conversion by source over 30 days, or visitors by source for the week.
  let site: GrowthView["site"] = null;
  const st = head?.site;
  if (st) {
    const conv = st.signups_by_source_30d;
    const sources: SourceRow[] = conv
      ? conv.map((r) => ({
          source: r.label,
          visitors: num(r.visitors),
          signups: num(r.signups) ?? 0,
          rate: num(r.visitors) ? (num(r.signups) ?? 0) / (r.visitors as number) : null,
        }))
      : (st.by_source ?? []).map((r) => ({ source: r.source, visitors: num(r.visitors), signups: null, rate: null }));
    site = { visitors: num(st.visitors), sources, signups: num(st.signups_30d), conversion: Boolean(conv) };
  }

  // Posts: named campaigns only, every figure from the newest daily file.
  const names = new Map(campaignFiles().map((c) => [c.id, c.name]));
  let posts: PostRow[] = (doc.posts ?? []).map((p) => {
    const why = p.not_scored ? NOT_SCORED.find(([re]) => re.test(p.not_scored!)) : undefined;
    const m = why ? p.not_scored!.match(why[0]) : null;
    return {
      ref: ref(p.id),
      channel: labels.get(p.channel) ?? "Channel",
      channelAnchor: anchorOf(p.channel),
      sent: p.sent ? p.sent.slice(0, 10) : null,
      link: p.link && /^https?:\/\//.test(p.link) ? p.link : null,
      format: p.format ?? null,
      topic: p.topic ?? null,
      campaign: (p.campaign && names.get(p.campaign)) || null,
      impressions: num(p.latest?.impressions),
      engagements: num(p.latest?.engagements),
      rate: num(p.latest?.rate),
      ratio: num(p.ratio),
      notScored: p.not_scored ? (why && m ? why[1](m) : "Not scored") : null,
      series: (p.series ?? []).map((s) => ({ date: s.date, impressions: num(s.impressions), engagements: num(s.engagements) })),
      visitors: num(p.visitors?.visitors_30d ?? p.visitors?.visitors_7d),
      signups: num(p.visitors?.signups_30d),
    };
  });
  if (f.channel) posts = posts.filter((p) => p.channelAnchor === f.channel);
  if (f.format) posts = posts.filter((p) => p.format === f.format);
  if (f.topic) posts = posts.filter((p) => p.topic === f.topic);
  if (f.campaign) posts = posts.filter((p) => p.campaign === f.campaign);

  const scored = posts.filter((p) => p.ratio !== null);
  const formats = [...new Set((doc.posts ?? []).map((p) => p.format).filter((x): x is string => Boolean(x)))].sort();
  const topics = [...new Set((doc.posts ?? []).map((p) => p.topic).filter((x): x is string => Boolean(x)))].sort();
  const grid: GrowthView["grid"] = {};
  for (const fm of formats)
    for (const tp of topics) {
      const r = scored.filter((p) => p.format === fm && p.topic === tp).map((p) => p.ratio as number);
      const med = median(r);
      if (med !== null) (grid[fm] ??= {})[tp] = { median: Math.round(med * 100) / 100, n: r.length };
    }

  // What to do: the week's actions, then every gap the newest week has.
  const wa = weekActions();
  const actions: ActionView[] = (wa?.doc.actions ?? [])
    .filter((a) => a.text && a.prefill && a.agent)
    .map((a, i) => {
      const area = areaName(a.agent!);
      const ev = a.evidence ?? {};
      let evidence: ActionView["evidence"];
      if (ev.post) {
        const p = (doc.posts ?? []).find((x) => x.id === ev.post);
        if (p) evidence = { label: "The post", href: "#post", post: ref(p.id) };
      } else if (ev.metric?.startsWith("audience.newsletter") || ev.metric?.startsWith("audience.persona")) {
        evidence = { label: "Newsletter figures", href: "#newsletter" };
      } else if (ev.metric?.startsWith("audience.")) {
        const k = keys.find((x) => ev.metric!.startsWith(`audience.${safeKey(x)}.`));
        evidence = k ? { label: `${labels.get(k)} figures`, href: `#${anchorOf(k)}` } : { label: "The figures", href: "#channels" };
      } else if (ev.chart) {
        evidence = { label: "What's working", href: "#content" };
      }
      const hint = /\battach/i.test(a.prefill!) ? "Attach the file in the box, then send." : undefined;
      return { key: a.id ?? String(i), kind: KIND[a.kind ?? ""] ?? "Next step", area, text: a.text!, ask: asked(area, a.agent!, a.prefill!), hint, evidence };
    });

  const health: Health[] = [];
  for (const g of doc.gap_codes ?? []) {
    const w = issueWords(g.code, "");
    if (w) health.push({ key: `g-${g.code}`, ...w });
  }
  for (const [i, is] of (head?.issues ?? []).entries()) {
    const w = issueWords(is.code, is.channel ? labels.get(is.channel) ?? "A channel" : "");
    if (w) health.push({ key: `w-${i}-${is.code}`, ...w });
  }
  if (newsletter && !newsletter.hasContract) {
    health.push({
      key: "personas",
      text: "Newsletter subscribers are not sorted by buyer yet: no persona rules are agreed.",
      ask: "Company: draft the persona rules from our buyers for me to agree.",
    });
  }
  if (head && head.end < new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10)) {
    health.unshift({
      key: "stale",
      text: `The newest figures are for the week to ${head.end}. Nothing newer has been worked out.`,
      ask: "Performance: bring the weekly audience figures up to date.",
    });
  }

  return {
    generated: doc.generated,
    week: head ? { week: head.week, start: head.start, end: head.end } : null,
    range: shown.map((w) => ({ week: w.week, end: w.end })),
    channels,
    totals: {
      impressions: shown.map((w) => ({ week: w.week, end: w.end, value: num(w.totals?.impressions) })),
      engagements: shown.map((w) => ({ week: w.week, end: w.end, value: num(w.totals?.engagements) })),
    },
    newsletter,
    site,
    posts,
    medians: Object.entries(doc.medians ?? {}).map(([k, m]) => ({ channel: labels.get(k) ?? "Channel", n: m.n, rate: num(m.median_rate), norm: m.is_norm })),
    formats,
    topics,
    grid,
    actions,
    actionsWeek: wa?.date ?? null,
    health,
  };
}

/** For Home: the headline audience figures, the week's actions and the gaps, or null. */
export function growthHome(): { followers: number | null; newFollowers: number | null; subscribers: number | null; newSubscribers: number | null; end: string; actions: ActionView[]; actionsWeek: string | null; health: Health[] } | null {
  const g = growth({ weeks: 2 });
  if (!g || !g.week) return null;
  // A total only over the channels counted this week; new followers only when every one of them
  // has last week's count too, so a part never passes for the whole.
  const counted = g.channels.filter((c) => c.now.followers !== null);
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const allNew = counted.length > 0 && counted.every((c) => c.now.newFollowers !== null);
  return {
    followers: counted.length ? sum(counted.map((c) => c.now.followers as number)) : null,
    newFollowers: allNew ? sum(counted.map((c) => c.now.newFollowers as number)) : null,
    subscribers: g.newsletter?.now.subscribers ?? null,
    newSubscribers: g.newsletter?.now.newThisWeek ?? null,
    end: g.week.end,
    actions: g.actions,
    actionsWeek: g.actionsWeek,
    health: g.health,
  };
}
