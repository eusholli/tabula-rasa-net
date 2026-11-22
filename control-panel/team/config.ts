import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Team runtime configuration.
 *
 * This process, like ../agent, holds model credentials, so the Next.js app never
 * imports it (control-panel invariant 4). Unlike ../agent it writes, which is why
 * every run happens in its own git worktree and nothing here touches the shared
 * checkout's working tree, index or HEAD (invariant 6).
 *
 * Nothing company-specific is hardcoded. The slug comes from the spec's
 * frontmatter and everything else from the instance's roster.yaml.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** <repo>/control-panel/team -> <repo> */
export const REPO_ROOT = process.env.MKT_AGENTS_ROOT ?? path.resolve(HERE, "..", "..");

/** Runtime state: worktrees, locks, run log, approval state. Gitignored via control-panel/data/. */
export const DATA_DIR = process.env.TEAM_DATA_DIR ?? path.join(REPO_ROOT, "control-panel", "data", "team");

/** The panel's document library, where the console has a public address (CONSOLE_HOST, set per company on the server). */
export const LIBRARY_URL = process.env.CONSOLE_HOST ? `https://${process.env.CONSOLE_HOST.replace(/^https?:\/\//, "").replace(/\/+$/, "")}/documents` : undefined;

/**
 * The repo-root .env, read into a plain object rather than into process.env.
 *
 * The console loads .env into its own environment because it holds only one
 * credential. The team cannot: .env carries ANTHROPIC_API_KEY for the console,
 * and an API key in a run's environment outranks CLAUDE_CODE_OAUTH_TOKEN, so a
 * run meant for the subscription would bill the API without anyone noticing.
 * auth.ts builds each run's environment from this object on purpose.
 */
export function readEnvFile(): Record<string, string> {
  const envPath = path.join(REPO_ROOT, ".env");
  if (!fs.existsSync(envPath)) return {};
  const out: Record<string, string> = {};
  for (const raw of fs.readFileSync(envPath, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, "");
    out[m[1]] = v;
  }
  return out;
}

/** Shell exports beat the file, as in gtm.py's loader (override=False). */
export function settings(): Record<string, string> {
  const file = readEnvFile();
  const merged: Record<string, string> = { ...file };
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) merged[k] = v;
  return merged;
}

// The company document, newest name first: company.md replaces company_specification.md in the
// 2026-11 areas refactor, and the old name still resolves until every clone has moved. The
// same order as gtm.py COMPANY_DOCS.
export function companyDoc(): string {
  for (const name of ["company.md", "company_specification.md"]) {
    const p = path.join(REPO_ROOT, name);
    if (fs.existsSync(p)) return p;
  }
  return path.join(REPO_ROOT, "company_specification.md");
}

function specFrontmatter(): Record<string, string> {
  const specPath = companyDoc();
  if (!fs.existsSync(specPath)) return {};
  const match = fs.readFileSync(specPath, "utf8").match(/^---\n([\s\S]*?)\n---/);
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
/**
 * Files every agent may append to, outside single-writer ownership. AGENTS.md:
 * a skill writing a gated document adds the ledger row it cites in its own
 * session. Only strategist edits existing rows; that rule lives in its card.
 */
export const SHARED_REGISTERS = [
  `research/${SLUG}/company/source-ledger.md`,
  `research/${SLUG}/company/assumption-ledger.md`,
  // The folder before company.md replaced the specification (2026-11 areas refactor).
  `research/${SLUG}/spec/source-ledger.md`,
  `research/${SLUG}/spec/assumption-ledger.md`,
];
export const COMPANY_NAME = FM.company ?? SLUG;
/**
 * The site's own repository, when the spec declares one (site_repo). website/ is then a
 * read-only clone, every site change is made in that repository, and no run writes under it
 * (.cline/shared/references/site-repo.md).
 */
export const SITE_REPO: string | undefined = FM.site_repo || undefined;

export const AGENTS_DIR = path.join(REPO_ROOT, ".cline", "agents");
export const SKILLS_DIR = path.join(REPO_ROOT, ".cline", "skills");
export const ROSTER_PATH = path.join(REPO_ROOT, "research", SLUG, "team", "roster.yaml");
export const QUEUE_PATH = `research/${SLUG}/cmo/queue.json`;
