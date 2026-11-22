import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// Each post social-ops sent through Buffer, with its newest metrics, grouped by campaign.
// social-ops writes research/<slug>/social-ops/<domain>/data/posts/<date>.json on each pull,
// one row per post and channel; the campaign comes from the post file's `campaign:` line,
// the same id the post's links carry as utm_campaign. Numbers only: nothing a post file says
// beyond its campaign id reaches the page, and the page names a campaign only by the name
// the plan gives it.

export interface PostView {
  channel: string;
  sentAt: string;
  link?: string;
  impressions?: number;
  reactions?: number;
  comments?: number;
  reposts?: number;
  clicks?: number;
  engagementRate?: number;
}

export interface PostGroup {
  /** The campaign id, matched to the plan's campaigns by the page. */
  campaign: string;
  posts: PostView[];
}

export interface SocialView {
  /** The day the newest pull ran. */
  date: string;
  groups: PostGroup[];
  /** Posts waiting in Buffer, not yet sent. */
  waiting: number;
}

interface Row {
  file?: string;
  channelService?: string;
  status?: string;
  sentAt?: string;
  externalLink?: string;
  metrics?: { type: string; value: number }[];
}

const CHANNEL: Record<string, string> = {
  linkedin: "LinkedIn",
  twitter: "X",
  x: "X",
};

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

/** Every configured site's folder. */
function siteDirs(): string[] {
  try {
    return fs
      .readdirSync(/*turbopackIgnore: true*/ paths.socialOps)
      .map((d) => path.join(/*turbopackIgnore: true*/ paths.socialOps, d))
      .filter((d) => fs.existsSync(path.join(/*turbopackIgnore: true*/ d, "site.json")))
      .sort();
  } catch {
    return [];
  }
}

/** The `campaign:` line of a post file's frontmatter. */
function campaignOf(dir: string, file: string): string {
  try {
    const text = fs.readFileSync(
      path.join(/*turbopackIgnore: true*/ dir, "posts", path.basename(file)),
      "utf8",
    );
    const fm = text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
    return fm.match(/^campaign:\s*(.+?)\s*$/m)?.[1] ?? "";
  } catch {
    return "";
  }
}

export function social(): SocialView | null {
  let date = "";
  let waiting = 0;
  const groups = new Map<string, PostView[]>();
  for (const dir of siteDirs()) {
    const data = path.join(/*turbopackIgnore: true*/ dir, "data", "posts");
    let newest: string | undefined;
    try {
      newest = fs
        .readdirSync(/*turbopackIgnore: true*/ data)
        .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
        .sort()
        .at(-1);
    } catch {
      continue;
    }
    if (!newest) continue;
    if (newest.slice(0, 10) > date) date = newest.slice(0, 10);
    for (const r of readJson<Row[]>(path.join(/*turbopackIgnore: true*/ data, newest)) ?? []) {
      if (r.status !== "sent") {
        if (r.status !== "gone") waiting++;
        continue;
      }
      const m = Object.fromEntries((r.metrics ?? []).map((x) => [x.type, x.value]));
      const campaign = r.file ? campaignOf(dir, r.file) : "";
      const list = groups.get(campaign) ?? [];
      list.push({
        channel: CHANNEL[r.channelService ?? ""] ?? "Social",
        sentAt: r.sentAt ?? "",
        link: r.externalLink || undefined,
        impressions: m.impressions,
        reactions: m.reactions ?? m.likes,
        comments: m.comments,
        reposts: m.reposts ?? m.shares,
        clicks: m.clicks,
        engagementRate: m.engagementRate,
      });
      groups.set(campaign, list);
    }
  }
  if (!date) return null;
  return {
    date,
    waiting,
    groups: [...groups.entries()].map(([campaign, posts]) => ({
      campaign,
      posts: posts.sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
    })),
  };
}
