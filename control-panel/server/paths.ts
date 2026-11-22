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
  // company.md carries the strategy since the 2026-11 areas refactor; strategy.md until a clone moves.
  strategy: fs.existsSync(path.join(REPO_ROOT, "company.md")) ? path.join(REPO_ROOT, "company.md") : path.join(REPO_ROOT, "strategy.md"),
  spec: companyDoc(),
  citationReport: research("geo-audit", "citation-report.json"),
  beliefReport: research("geo-audit", "belief-report.json"),
  aiReferralReport: research("geo-audit", "ai-referral-report.json"),
  geoMatrix: research("work", "geo-audit", "matrix.json"),
  brandKit: research("brand-kit", "brand-kit.json"),
  websiteReports: research("website"),
  cmoDir: research("cmo"),
  kpiTargets: research("kpi-targets.json"),
  specHealth: research("work", "spec-health.json"),
  pipeline: research("gtm-os", "pipeline.json"),
  outboundRuns: research("gtm-os", "runs.json"),
  // Ignored by git: refreshed hourly on the host by `pipeline-pull --raw-only`. The only files here
  // that name companies, which is why the console sits behind basic auth.
  outboundRaw: research("gtm-os", "raw"),
  // The weekly site numbers site-ops pulls: research/<slug>/site-ops/<domain>/data/<source>/<date>.json.
  siteOps: research("site-ops"),
  // Each post social-ops sent through Buffer, and its metrics: research/<slug>/social-ops/<domain>/.
  socialOps: research("social-ops"),
  // content-radar's dated sweeps: research/<slug>/intel/radar/<date>/, with a latest link.
  contentDir: research("intel", "radar"),
  scorecard: research("cmo", "scorecard.json"),
  campaigns: research("campaigns"),
  operatingPlan: research("campaigns", "plan.md"),
  // What the team runtime writes for the panel (control-panel/team/status.ts), read-only here.
  teamStatus: process.env.TEAM_STATUS_DIR ?? path.join(process.env.TEAM_DATA_DIR ?? path.join(REPO_ROOT, "control-panel", "data", "team"), "status"),
  gtmScript: path.join(REPO_ROOT, ".cline", "shared", "scripts", "gtm.py"),
  geoAuditScript: path.join(REPO_ROOT, ".cline", "skills", "web-measure", "run_audit.py"),
  brandKitScript: path.join(REPO_ROOT, ".cline", "skills", "brand-kit", "extract_brand.py"),
};
