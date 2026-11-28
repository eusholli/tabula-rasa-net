import fs from "node:fs";
import path from "node:path";

// The control panel lives in <repo>/control-panel; the repo root holds .cline/, research/, company.md.
export const REPO_ROOT = process.env.MKT_AGENTS_ROOT ?? path.resolve(process.cwd(), "..");

// The company document, newest name first: company.md replaces company_specification.md in the
// 2026-11 areas refactor, and the old name still resolves until every clone has moved. The
// same order as gtm.py COMPANY_DOCS.
export function companyDoc(): string {
  for (const name of ["company.md", "company_specification.md"]) {
    const p = path.join(REPO_ROOT, name);
    if (fs.existsSync(p)) return p;
  }
  return path.join(REPO_ROOT, "company.md");
}

// Company identity comes from the spec's YAML frontmatter (company / slug / website),
// overridable by env. No company-specific hardcoding anywhere else in the app.
function specFrontmatter(): Record<string, string> {
  const specPath = companyDoc();
  if (!fs.existsSync(specPath)) return {};
  const text = fs.readFileSync(specPath, "utf8");
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return {};
  const fm: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const m = line.match(/^([a-z_]+):\s*(.+?)\s*$/);
    if (m) fm[m[1]] = m[2];
  }
  return fm;
}

const FM = specFrontmatter();

export const SLUG = process.env.COMPANY_SLUG ?? FM.slug ?? "company";
export const COMPANY_NAME = FM.company ?? SLUG;
export const COMPANY_WEBSITE = process.env.COMPANY_WEBSITE ?? FM.website ?? "https://example.com";

const research = (...parts: string[]) => path.join(REPO_ROOT, "research", SLUG, ...parts);

export const paths = {
  repoRoot: REPO_ROOT,
  slug: SLUG,
  spec: companyDoc(),
  citationReport: research("geo-audit", "citation-report.json"),
  kpiTargets: research("kpi-targets.json"),
  pipeline: research("gtm-os", "pipeline.json"),
  outboundRuns: research("gtm-os", "runs.json"),
  // Ignored by git: refreshed hourly on the host by `pipeline-pull --raw-only`. The only files here
  // that name companies, which is why the console sits behind basic auth.
  outboundRaw: research("gtm-os", "raw"),
  // The weekly site numbers site-ops pulls: research/<slug>/site-ops/<domain>/data/<source>/<date>.json.
  siteOps: research("site-ops"),
  // Each post social-ops sent through Buffer, and its metrics: research/<slug>/social-ops/<domain>/.
  socialOps: research("social-ops"),
  campaigns: research("campaigns"),
  // The newest content radar, written by intel: research/<slug>/intel/radar/latest/findings.md.
  radar: research("intel", "radar", "latest", "findings.md"),
  // The performance agent's weekly read: research/<slug>/reports/<date>-week.md.
  reports: research("reports"),
  // The weekly audience rows `gtm.py growth --write` derives from the daily pulls; the Growth page
  // charts it and the sync records its newest full week as audience.* metrics for the flags.
  growth: research("reports", "growth.json"),
  // The persona rules compiled from company.md's buyers: each persona's plain name and target flag.
  personaContract: research("gtm-os", "persona-contract.json"),
  // What the team runtime writes for the panel (control-panel/team/status.ts), read-only here.
  teamStatus: process.env.TEAM_STATUS_DIR ?? path.join(process.env.TEAM_DATA_DIR ?? path.join(REPO_ROOT, "control-panel", "data", "team"), "status"),
};
