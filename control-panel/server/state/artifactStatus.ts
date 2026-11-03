import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, paths } from "../paths";
import type { PerfFlag } from "../db/schema";
import { readTargetsFile } from "./targetsFile";
import { websiteReports } from "./artifactDetails";

export interface ArtifactDetail {
  label: string;
  value: string;
}

export interface ArtifactStatus {
  id: string;
  name: string;
  updatedAt: string | null; // ISO string of the newest artifact file
  ageDays: number | null;
  flag: PerfFlag; // freshness against the shared bands; missing artifact = watch
  details: ArtifactDetail[];
}

function ageOf(file: string): { updatedAt: string; ageDays: number } | null {
  if (!fs.existsSync(file)) return null;
  const st = fs.statSync(file);
  return {
    updatedAt: new Date(st.mtimeMs).toISOString(),
    ageDays: Math.floor((Date.now() - st.mtimeMs) / 86_400_000),
  };
}

// Freshness uses the shared bands from kpi-targets.json (fallback 30/90), the
// same numbers the cmo skill reads. Missing artifacts are watch (attention),
// not alert: an absent sweep is a gap to schedule, not a failure.
function freshnessFlag(ageDays: number | null): PerfFlag {
  const { freshDays } = readTargetsFile();
  if (ageDays === null) return "watch";
  if (ageDays <= freshDays.onTrack) return "on_track";
  if (ageDays <= freshDays.watch) return "watch";
  return "alert";
}

function card(
  id: string,
  name: string,
  age: { updatedAt: string; ageDays: number } | null,
  details: ArtifactDetail[],
): ArtifactStatus {
  return {
    id,
    name,
    updatedAt: age?.updatedAt ?? null,
    ageDays: age?.ageDays ?? null,
    flag: freshnessFlag(age?.ageDays ?? null),
    details,
  };
}

// Per-area status, computed straight from the artifact files (never from chat
// history, never from an execution queue — there is none).
export function artifactStatus(): ArtifactStatus[] {
  const out: ArtifactStatus[] = [];
  const researchDir = path.join(REPO_ROOT, "research", paths.slug);

  // GEO audit: citation report stats + optional layers.
  let rows = 0;
  let engines: string[] = [];
  if (fs.existsSync(paths.citationReport)) {
    const parsed = JSON.parse(fs.readFileSync(paths.citationReport, "utf8")) as {
      model_used?: string;
    }[];
    rows = parsed.length;
    engines = [...new Set(parsed.map((r) => (r.model_used ?? "unknown").split("/")[0]))].sort();
  }
  out.push(
    card("geo-audit", "GEO Audit", ageOf(paths.citationReport), [
      { label: "sweep rows", value: String(rows) },
      { label: "engines", value: engines.length > 0 ? engines.join(", ") : "none yet" },
      { label: "belief probes", value: fs.existsSync(paths.beliefReport) ? "present" : "not run" },
      { label: "AI-referral pull", value: fs.existsSync(paths.aiReferralReport) ? "present" : "not run" },
    ]),
  );

  // Brand kit.
  out.push(
    card("brand-kit", "Brand Kit", ageOf(paths.brandKit), [
      {
        label: "artifact",
        value: fs.existsSync(paths.brandKit) ? "brand-kit.json" : "missing",
      },
    ]),
  );

  // Content sweeps: dated directories under research/<slug>/.
  const sweeps = fs.existsSync(paths.contentDir)
    ? fs
        .readdirSync(paths.contentDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name))
        .map((d) => d.name)
        .sort()
    : [];
  const latestSweep = sweeps[sweeps.length - 1] ?? null;
  out.push(
    card(
      "content-radar",
      "Content Radar",
      latestSweep ? ageOf(path.join(/*turbopackIgnore: true*/ paths.contentDir, latestSweep)) : null,
      [
        { label: "sweeps", value: String(sweeps.length) },
        { label: "latest", value: latestSweep ?? "none yet" },
      ],
    ),
  );

  // Website: the newest dated audit of the site.
  const reports = websiteReports();
  const latestReport = reports[reports.length - 1] ?? null;
  out.push(
    card(
      "website",
      "Website",
      latestReport ? ageOf(path.join(/*turbopackIgnore: true*/ paths.websiteReports, latestReport)) : null,
      [
        { label: "audits", value: String(reports.length) },
        { label: "latest", value: latestReport ?? "none yet" },
      ],
    ),
  );

  // CMO briefings written by the cmo skill.
  const cmoDir = path.join(researchDir, "cmo");
  const briefings = fs.existsSync(cmoDir)
    ? fs
        .readdirSync(cmoDir)
        .filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
        .sort()
    : [];
  const lastBriefing = briefings[briefings.length - 1] ?? null;
  out.push(
    card("cmo", "CMO Briefings", lastBriefing ? ageOf(path.join(cmoDir, lastBriefing)) : null, [
      { label: "briefings", value: String(briefings.length) },
      { label: "latest", value: lastBriefing ?? "none yet" },
    ]),
  );

  return out;
}
