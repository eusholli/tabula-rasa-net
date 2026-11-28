import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { paths, REPO_ROOT } from "../paths";
import type { PipelineJson } from "../skills/artifacts";
import { flagFor } from "./metrics";
import { readTargetsFile } from "./targetsFile";
import type { PerfFlag } from "../db/schema";

// Read-only view of the outbound loop for /campaigns/outbound. Three sources, none written here:
//
//  - raw/last-companies.json: the CRM's companies as the last pull saw them. Ignored by git and
//    refreshed hourly on the host by `pipeline-pull --raw-only`; the only file that names
//    companies, which is why the console sits behind basic auth.
//  - runs.json: count-only signal and enrich runs, written by `accounts --push` on the laptop.
//  - pipeline.json: the pull's counts, published to the pipeline-data branch on the host.
//
// The host's checkout moves only by a manual `git pull`, so the two tracked files are read from
// the fetched refs with `git show` as well as from the working tree, and the newer copy wins.
// `git show` never moves HEAD or the working tree (control-panel invariant 6).

// Mirrors GTMOS_STAGES in gtm.py: the engine sets the first four, the sequencer and a person the rest.
export const STAGES = [
  "to_enrich",
  "below_bar",
  "qualifies",
  "disqualified",
  "batched",
  "contacted",
  "replied",
  "deal",
] as const;
// The funnel a company climbs once it qualifies. Each count is "reached at least this stage".
export const FUNNEL = ["qualifies", "batched", "contacted", "replied", "deal"] as const;
// Mirrors GTMOS_INTRO_STATUSES in gtm.py. A person sets intro_status in the CRM; the engine never
// moves it. Introduced and meeting both count as an intro made.
export const INTRO_STATUSES = ["asked", "introduced", "meeting", "declined", "no_reply"] as const;
export const INTRO_MADE: string[] = ["introduced", "meeting"];
// Fewer than this many companies in a cell is noise, per the outbound skill's re-tune mode.
export const NOISE_FLOOR = 20;

export interface Company {
  id: string;
  name: string;
  domain: string;
  summary: string;
  stage: string;
  score: number | null;
  segment: string;
  version: string;
  stale: boolean;
  signal: string;
  signalDate: string;
  signalDetail: string;
  signalUrl: string;
  fails: string;
  block: string;
  warmPaths: number | null;
  warmBuyerPaths: number | null;
  warmStrength: number | null;
  warmGroups: string;
  introStatus: string;
  introGroup: string;
  crmStrength: string;
  fit: Record<string, string>;
  replies: Record<string, number>;
  crmUrl: string;
}

export interface Run {
  at: string;
  kind: "signal" | "enrich" | "hiring" | "warm";
  signal: string;
  source: string;
  calibration?: boolean;
  contract_version: string;
  profile?: string;
  proposed?: number;
  passed?: number;
  rejected?: Record<string, number>;
  accounts?: number;
  tasks?: number;
  errors?: number;
  from_signal?: number;
  from_cache?: number;
  measured?: number;
  credits?: number;
  seconds?: number;
  fields?: Record<string, { proposed: number; verified: number }>;
  stages_now?: Record<string, number>;
  // kind "warm": one warm-paths run (signal "") or one --finds list (signal "finds").
  reached?: number;
  buyer_paths?: number;
  hops?: number;
  unknown?: number;
  groups?: Record<string, number>;
}

export interface Rate {
  key: string;
  label: string;
  value: number | null;
  n: number;
  display: string;
  target?: number;
  direction?: "gte" | "lte";
  flag: PerfFlag;
}

export interface OutboundView {
  crm: string;
  pulledAt: string | null;
  contractCurrent: string;
  companies: Company[];
  fitFields: string[];
  runs: Run[];
  runsFrom: string | null;
  pipeline: PipelineJson | null;
  pipelineFrom: string | null;
  stageCounts: Record<string, number>;
  rates: Record<string, Rate>;
  // CRM companies outside the outbound loop that carry the CRM's own connection strength.
  strengthOutsideLoop: number;
}

type Tracked = { generated?: string };

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function gitShow<T>(ref: string, rel: string): T | null {
  try {
    const out = execFileSync("git", ["show", `${ref}:${rel}`], {
      cwd: REPO_ROOT,
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 16 * 1024 * 1024,
    });
    return JSON.parse(out.toString("utf8")) as T;
  } catch {
    return null;
  }
}

// The newest of the working-tree copy and each fetched ref, by the file's own `generated` stamp.
function readTracked<T extends Tracked>(file: string, refs: string[]): { doc: T | null; from: string | null } {
  const rel = path.relative(REPO_ROOT, file).split(path.sep).join("/");
  const found: { doc: T; from: string }[] = [];
  const wt = readJson<T>(file);
  if (wt) found.push({ doc: wt, from: "working tree" });
  for (const ref of refs) {
    const d = gitShow<T>(ref, rel);
    if (d) found.push({ doc: d, from: ref });
  }
  found.sort((a, b) => (b.doc.generated ?? "").localeCompare(a.doc.generated ?? ""));
  return found[0] ?? { doc: null, from: null };
}

// Attio's raw record shape: every attribute is an array of versioned values.
type AttioValue = { value?: unknown; domain?: string; option?: { title?: string } };
type AttioRecord = { id?: { record_id?: string }; values?: Record<string, AttioValue[] | undefined> };

function text(r: AttioRecord, key: string): string {
  const v = r.values?.[key]?.[0];
  if (!v) return "";
  if (typeof v.domain === "string") return v.domain;
  if (typeof v.option?.title === "string") return v.option.title;
  return v.value === undefined || v.value === null ? "" : String(v.value);
}

function rate(key: string, label: string, num: number, den: number, fmt: "pct" | "num"): Rate {
  const t = readTargetsFile().targets.find((x) => x.key === key);
  const value = den > 0 ? num / den : null;
  return {
    key,
    label,
    value,
    n: den,
    display: value === null ? "–" : fmt === "pct" ? `${Math.round(value * 100)}%` : value.toFixed(0),
    target: t?.target,
    direction: t?.direction,
    flag: value === null || den < NOISE_FLOOR ? "no_target" : flagFor(value, t),
  };
}

// A count against its target, for a goal set as a number reached rather than a rate.
function count(key: string, label: string, n: number): Rate {
  const t = readTargetsFile().targets.find((x) => x.key === key);
  return {
    key,
    label,
    value: n,
    n,
    display: String(n),
    target: t?.target,
    direction: t?.direction,
    flag: t ? flagFor(n, t) : "no_target",
  };
}

const num = (s: string): number | null => (s === "" || Number.isNaN(Number(s)) ? null : Number(s));

export function loadOutbound(): OutboundView {
  const records = readJson<AttioRecord[]>(path.join(paths.outboundRaw, "last-companies.json")) ?? [];
  const meta = readJson<{ crm?: string; pulled?: string; record_url?: string }>(
    path.join(paths.outboundRaw, "last-meta.json"),
  );
  const engagement =
    readJson<Record<string, Record<string, number>>>(path.join(paths.outboundRaw, "last-engagement.json")) ?? {};
  const runs = readTracked<{ generated?: string; contract_current?: string; runs?: Run[] }>(paths.outboundRuns, [
    "origin/main",
  ]);
  const pipe = readTracked<PipelineJson & Tracked>(paths.pipeline, ["origin/pipeline-data", "origin/main"]);
  const contractCurrent = runs.doc?.contract_current ?? pipe.doc?.contract_current ?? "";

  const fitFields = new Set<string>();
  const companies: Company[] = [];
  let strengthOutsideLoop = 0;
  for (const r of records) {
    const stage = text(r, "outbound_stage");
    if (!stage) {
      if (text(r, "strongest_connection_strength")) strengthOutsideLoop++;
      continue;
    }
    const id = r.id?.record_id ?? "";
    const fit: Record<string, string> = {};
    for (const [k, v] of Object.entries(r.values ?? {})) {
      if (k.startsWith("fit_") && v?.[0]?.value !== undefined && v[0].value !== null && v[0].value !== "") {
        fit[k.slice(4)] = String(v[0].value);
        fitFields.add(k.slice(4));
      }
    }
    const version = text(r, "icp_contract_version");
    const score = Number(text(r, "icp_score"));
    companies.push({
      id,
      name: text(r, "name") || text(r, "domains"),
      domain: text(r, "domains"),
      // The homepage's own line first, the CRM's enrichment second.
      summary: text(r, "outbound_summary") || text(r, "description"),
      stage,
      score: text(r, "icp_score") === "" || Number.isNaN(score) ? null : score,
      segment: text(r, "icp_segment"),
      version,
      // The CRM holds a snapshot: a score set under an older contract is stale until the next push.
      stale: Boolean(contractCurrent && version && version !== contractCurrent),
      signal: text(r, "source_signal"),
      signalDate: text(r, "signal_date"),
      signalDetail: text(r, "signal_detail"),
      signalUrl: text(r, "signal_url"),
      fails: text(r, "outbound_fails"),
      block: text(r, "outbound_block"),
      warmPaths: num(text(r, "warm_paths")),
      warmBuyerPaths: num(text(r, "warm_buyer_paths")),
      warmStrength: num(text(r, "warm_strength")),
      warmGroups: text(r, "warm_groups"),
      introStatus: text(r, "intro_status").toLowerCase(),
      introGroup: text(r, "intro_group"),
      // Attio's own reading of the team's synced mail and calendar, beside the warm-paths count.
      crmStrength: text(r, "strongest_connection_strength"),
      fit,
      replies: engagement[id] ?? {},
      crmUrl: meta?.record_url && id ? meta.record_url.replace("{id}", id) : "",
    });
  }
  companies.sort(
    (a, b) =>
      STAGES.indexOf(b.stage as (typeof STAGES)[number]) - STAGES.indexOf(a.stage as (typeof STAGES)[number]) ||
      (b.score ?? -1) - (a.score ?? -1),
  );

  const stageCounts: Record<string, number> = {};
  for (const c of companies) stageCounts[c.stage] = (stageCounts[c.stage] ?? 0) + 1;
  const atLeast = (s: (typeof FUNNEL)[number]) =>
    FUNNEL.slice(FUNNEL.indexOf(s)).reduce((n, k) => n + (stageCounts[k] ?? 0), 0);

  const allRuns = runs.doc?.runs ?? [];
  const sig = allRuns.filter((r) => r.kind === "signal");
  const proposed = sig.reduce((n, r) => n + (r.proposed ?? 0), 0);
  const passed = sig.reduce((n, r) => n + (r.passed ?? 0), 0);
  const signalCredits = sig.reduce((n, r) => n + (r.credits ?? 0), 0);
  const enrichCredits = allRuns
    .filter((r) => r.kind === "enrich" && !r.calibration)
    .reduce((n, r) => n + (r.credits ?? 0), 0);
  const enriched = companies.filter((c) => c.stage !== "to_enrich").length;
  const qualified = atLeast("qualifies");
  const contacted = atLeast("contacted");
  const replied = atLeast("replied");
  const positive = companies.filter(
    (c) => STAGES.indexOf(c.stage as (typeof STAGES)[number]) >= STAGES.indexOf("contacted") &&
      ((c.replies.interested ?? 0) > 0 || (c.replies.referral ?? 0) > 0),
  ).length;

  const rates: Record<string, Rate> = {
    signalPass: rate("outbound.signal_pass_rate", "Signal pass rate", passed, proposed, "pct"),
    qualify: rate("outbound.qualify_rate", "Qualify rate", qualified, enriched, "pct"),
    creditsPerQualified: rate(
      "outbound.credits_per_qualified",
      "Credits per qualified",
      signalCredits + enrichCredits,
      qualified,
      "num",
    ),
    reply: rate("outbound.reply_rate", "Reply rate", replied, contacted, "pct"),
    positiveReply: rate("outbound.positive_reply_rate", "Positive reply rate", positive, contacted, "pct"),
    deal: rate("outbound.deal_rate", "Deals per contacted", atLeast("deal"), contacted, "pct"),
    // A person sets intro_status in the CRM; every value means an ask went out.
    introsAsked: count("outbound.intros_asked", "Intros asked", companies.filter((c) => c.introStatus).length),
    introsMade: count(
      "outbound.intros_made",
      "Intros made",
      companies.filter((c) => INTRO_MADE.includes(c.introStatus)).length,
    ),
  };

  return {
    crm: meta?.crm ?? pipe.doc?.crm ?? "crm",
    pulledAt: meta?.pulled ?? null,
    contractCurrent,
    companies,
    fitFields: [...fitFields].sort(),
    runs: allRuns,
    runsFrom: runs.from,
    pipeline: pipe.doc,
    pipelineFrom: pipe.from,
    stageCounts,
    rates,
    strengthOutsideLoop,
  };
}
