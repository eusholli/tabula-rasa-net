/**
 * The reader gate: every word that leaves the box for the user passes here.
 *
 * The user has no access to the backend and should never need to know it
 * exists (their rule, 2026-11-03). Agents work in the machine layer: repo
 * paths, [S#] tags, gtm.py, plan codes, branch names. This module finds that
 * vocabulary in user-bound text, fixes what it can by rule, and as a last
 * resort strips what is left. A model rewrite pass sits between the two in the
 * runtime (reader-rewrite.ts); this file holds no model and imports nothing
 * with a credential, so the panel can run the same check.
 *
 * It never blocks a message. A message that fails is fixed, then sent.
 */

export interface ReaderContext {
  /** Agent id -> the name the user sees ("intel" -> "Market Intel"). */
  names?: Record<string, string>;
  /** Plan codes -> their names ("W1" -> "Weekly update", "O3" -> "Get cited by an answer engine"). */
  codes?: Record<string, string>;
  /** Source ledger rows: "S12" -> a short name and its URL. */
  sources?: Record<string, { name: string; url: string }>;
  /** Assumption ledger rows: "A3" -> the claim in a few words. */
  assumptions?: Record<string, string>;
  /** Codes a document defines in its own tables, so they read as its row labels and stay. */
  keepCodes?: Set<string>;
}

export interface Leak {
  kind: string;
  text: string;
}

/** Display names for the agent ids, used when the roster gives none. */
export const DEFAULT_NAMES: Record<string, string> = {
  "head-of-marketing": "Head of Marketing",
  company: "Company",
  strategist: "Strategy",
  brand: "Brand",
  web: "Website",
  search: "Search",
  intel: "Market Intel",
  performance: "Performance",
  content: "Content",
  campaigns: "Campaigns",
  comms: "PR",
  social: "Social",
  demand: "Demand",
  enablement: "Enablement",
  ops: "the team",
};

/** What a skill is called when a sentence names it. */
const SKILL_NAMES: Record<string, string> = {
  "company-spec": "the company specification",
  strategy: "the strategy",
  "brand-kit": "the brand kit",
  "website-builder": "the website work",
  company: "the company document",
  review: "the review",
  "web-measure": "the website measurement",
  performance: "the week in numbers",
  campaigns: "the campaign plan",
  "website-review": "the website review",
  "site-ops": "the weekly website report",
  "site-audit": "the site audit",
  "geo-audit": "the AI-answer check",
  "content-radar": "the content radar",
  content: "drafting",
  "content-writer": "drafting",
  "content-interviewer": "the author interview",
  "content-review": "the content review",
  "deep-research": "deep research",
  "social-ops": "social posting",
  "update-check": "the maintenance check",
  "pipeline-pull": "the pipeline pull",
  "paid-media": "paid media",
  wiki: "the market wiki",
  cmo: "the campaign plan",
  comms: "PR",
  outbound: "outbound",
  lifecycle: "lifecycle email",
  enablement: "enablement",
  video: "video",
};

/** A skill's plain name for a reader: "site-ops" -> "the weekly website report". */
export function skillName(id: string): string {
  return SKILL_NAMES[id.replace(/^\//, "")] ?? "a piece of work";
}

/**
 * A skill used as a modifier ("the site-ops report", "geo-audit findings") takes
 * this form, so the phrase reads "the website report", never "the the weekly
 * search report report". A skill missing here uses its name without the article.
 */
const SKILL_MODIFIERS: Record<string, string> = {
  "web-measure": "website",
  campaigns: "campaign plan",
  performance: "performance",
  "site-ops": "website",
  "site-audit": "site audit",
  "geo-audit": "AI-answer",
  "content-writer": "content",
  "website-builder": "website",
  "social-ops": "social",
  "update-check": "maintenance",
  cmo: "campaign plan",
};

/** The nouns after which a skill name is a modifier. */
const MODIFIED = "reports?|findings|output|data|results|digest|briefs?|drafts?|pages?|files?|checks?|baseline|summary|metrics|numbers|[Rr]eviews?|Plan mode|briefings?";

/** A cadence word between a skill and its noun, moved in front: "site-ops weekly report" -> "weekly website report". */
const CADENCE = "weekly|monthly|daily|quarterly";

/** Files a sentence may name, and what the user calls them. Matched on the file name. */
const FILE_NAMES: Array<[RegExp, string]> = [
  [/^company(\.reader)?\.md$/, "the company document"],
  [/(^|\/)competitors\.md$/, "the competitor notes"],
  [/(^|\/)strategy(\.reader)?\.md$/, "the strategy"],
  [/(^|\/)company_specification(\.reader)?\.md$/, "the company specification"],
  [/(^|\/)operating-plan\.md$/, "the marketing plan"],
  [/(^|\/)actions\.md$/, "the action list"],
  [/(^|\/)kpi-targets\.json$/, "the scorecard targets"],
  [/(^|\/)assumption-ledger\.md$/, "the list of assumptions"],
  [/(^|\/)source-ledger\.md$/, "the list of sources"],
  [/(^|\/)roster\.ya?ml$/, "the team settings"],
  [/(^|\/)brand-contract\.md$/, "the brand contract"],
  [/(^|\/)findings\.md$/, "the content radar findings"],
  [/site-ops\/.*weekly\.md$/, "the weekly website report"],
  [/site-ops\/.*monthly\.md$/, "the monthly search report"],
  [/site-audit\//, "the site audit"],
  [/geo-audit\//, "the AI-answer check"],
  [/cmo\/\d{4}-\d{2}-\d{2}\.md$/, "the marketing briefing"],
  [/cmo\/decisions\//, "a recorded decision"],
  [/strategy\/decisions\/?$/, "the strategy's decision records"],
  [/strategy\/decisions\//, "a strategy decision record"],
  [/strategy\/interviews\/?$/, "the interview notes"],
  [/strategy\/interviews\//, "an interview note"],
  [/spec\/decision-log\.md$/, "the decision log"],
  [/cmo\/weeks\//, "the weekly plan"],
  [/(^|\/)budget\.md$/, "the budget"],
  [/research\/content\/.*brief/, "a content brief"],
  [/research\/content\//, "the content folder"],
  [/(^|\/)wiki\//, "the market wiki"],
  [/(^|\/)website\//, "the website"],
];

const PATH_RE = /(?:^|[\s(`'"])((?:\.{0,2}\/)?(?:research|website|control-panel|\.cline|\.claude|wiki|memory|deploy|src|work|cmo|site-ops|site-audit|geo-audit|strategy|authors)\/[\w./{}<>*-]+|[\w-]+\.(?:md|json|jsonl|ya?ml|py|ts|tsx|css|env|sh|toml))(?=$|[\s),.;:`'"])/g;
const TAG_S = /(?:\[S\d+\]){1,}/g;
const TAG_A = /\[(A\d+)\]/g;
const TAG_EVIDENCE = /\s?\[(Inferred|Assumption)(?::\s*([^\]]*))?\]/g;
const CLI = /`?(?:uv run\s+)?(?:\S*\/)?gtm\.py(?:\s+[a-z][\w-]*)?(?:\s+--?[\w-]+(?:\s+[^\s`]+)?)*`?/g;
const UV = /`uv run [^`]+`/g;
const CLASS = /\bClass(?:es)?\s+[ABC](?:(?:,\s*|\s+(?:and|or)\s+|\/)[ABC])*\b/g;
const PLAN_CODE = /\b([OWX])(\d{1,2})\b/g;
const BRANCH = /`?\b(?:team-approved(?:-test)?|team-conflict\/[\w-]+|team\/[a-z-]+\/[\w-]+|engine\/[\w-]+|new-chat)\b`?/g;
const SHA = /`?\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b`?/g;
const RUN_ID = /`?\b(?:req-)?r-[0-9a-f]{8}\b`?|`?\bch-[\w:.-]+\b`?|`?\b[a-z][a-z0-9-]*-now-\d{10,}\b`?|`?\b[a-z][a-z0-9-]+-\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\b`?/g;
const ROUTE = /`?\b[a-z][a-z-]*->[a-z][a-z-]*(?::[a-z][a-z-]*)?`?/g;
const FRONTMATTER = /^---\n[\s\S]*?\n---\n?/;
const JARGON: Array<[RegExp, string]> = [
  [/\bSource Ledger\b/gi, "list of sources"],
  [/\bAssumption Ledger\b/gi, "list of assumptions"],
  [/\bworktree\b/gi, "working copy"],
  [/\bfrontmatter\b/gi, "header"],
  [/\bderived_from\b/g, "source date"],
  [/\b(?:the\s+)?verify gate\b/gi, "the document check"],
  [/\bSKILL\.md\b/g, "the instructions"],
];

/** A word inside backticks that names an agent. Plain words stay plain: "the content of the page". */
function agentRe(ids: string[]): RegExp {
  const alt = ids.map((s) => s.replace(/[-]/g, "\\-")).sort((a, b) => b.length - a.length).join("|");
  return new RegExp(`\`(${alt})\`|\\*(${alt})\\*|@(${alt})\\b|\\b(${alt})(?= agent\\b)`, "g");
}

const DETERMINER = "the|a|an|no|any|each|every|this|that|its|their|our";

function skillRe(): RegExp {
  const keys = Object.keys(SKILL_NAMES).sort((a, b) => b.length - a.length);
  const all = keys.join("|");
  const hyph = keys.filter((s) => s.includes("-")).join("|");
  // Backticked, or bare when hyphenated (a bare "strategy" is an ordinary word),
  // with the article before it and the noun after it, so the phrase stays English.
  return new RegExp(`(?:\\b(${DETERMINER})\\s+)?(?:\`(${all})\`|\\b(${hyph})\\b)(?:\\s+(?:skill|run|sweep|session|mode))?`, "gi");
}

function skillPhrase(det: string | undefined, id: string): string {
  const name = SKILL_NAMES[id.toLowerCase()] ?? id;
  if (!det) return name;
  const d = det.toLowerCase();
  if (d === "the" || d === "a" || d === "an") return /^the /.test(name) ? (det[0] === "T" ? `T${name.slice(1)}` : name) : `${det} ${name}`;
  return `${det} ${name.replace(/^the /, "")}`;
}

function namesOf(ctx: ReaderContext): Record<string, string> {
  return { ...DEFAULT_NAMES, ...(ctx.names ?? {}) };
}

/** Every backend term left in user-bound text. Empty means the text is fit to send. */
export function findLeaks(text: string, ctx: ReaderContext = {}): Leak[] {
  const out: Leak[] = [];
  const add = (kind: string, re: RegExp) => {
    for (const m of text.matchAll(re)) out.push({ kind, text: m[0].trim() });
  };
  if (FRONTMATTER.test(text)) out.push({ kind: "frontmatter", text: text.slice(0, 40) });
  add("path", PATH_RE);
  add("source-tag", TAG_S);
  add("assumption-tag", TAG_A);
  add("command", CLI);
  add("command", UV);
  add("class", CLASS);
  add("branch", BRANCH);
  add("commit", SHA);
  add("run-id", RUN_ID);
  add("route", ROUTE);
  for (const m of text.matchAll(PLAN_CODE)) if (!ctx.keepCodes?.has(m[0])) out.push({ kind: "plan-code", text: m[0] });
  for (const m of text.matchAll(/\b(A\d{1,2})\b(?!\])/g)) if (!ctx.keepCodes?.has(m[0])) out.push({ kind: "assumption-code", text: m[0] });
  add("agent-id", agentRe(Object.keys(namesOf(ctx))));
  add("skill", skillRe());
  for (const [re] of JARGON) add("jargon", re);
  return dedupe(out.filter((l) => !insideUrl(text, l.text)));
}

function dedupe(ls: Leak[]): Leak[] {
  const seen = new Set<string>();
  return ls.filter((l) => {
    const k = `${l.kind}:${l.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** A match that only appears inside a link target is part of a URL, not prose. */
function insideUrl(text: string, s: string): boolean {
  const bare = text.replace(/\]\([^)]*\)|<https?:[^>]*>|https?:\/\/\S+/g, "");
  return !bare.includes(s);
}

/** Fix by rule what has one right answer. What is left goes to the rewrite pass. */
export function fixMechanical(text: string, ctx: ReaderContext = {}): string {
  const names = namesOf(ctx);
  let t = text.replace(FRONTMATTER, "");
  // Protect URLs so nothing below edits a link.
  const urls: string[] = [];
  t = t.replace(/\]\([^)]*\)|<https?:[^>]*>|https?:\/\/[^\s)>]+/g, (m) => `\u0000${urls.push(m) - 1}\u0000`);

  // Evidence tags: sources become named links, assumptions say what they are.
  t = t.replace(TAG_S, (m) => {
    const ids = m.match(/S\d+/g) ?? [];
    const links = ids.map((i) => ctx.sources?.[i]).filter(Boolean) as Array<{ name: string; url: string }>;
    if (!links.length) return "";
    const md = links.map((l) => `[${l.name}\u0000${urls.push(`](${l.url})`) - 1}\u0000`);
    return md.length === 1 ? ` ${md[0]}` : ` (${md.join(", ")})`;
  });
  t = t.replace(TAG_A, (_m, id: string) => (ctx.assumptions?.[id] ? ` (unvalidated assumption: ${ctx.assumptions[id]})` : " (unvalidated assumption)"));
  t = t.replace(TAG_EVIDENCE, (_m, kind: string, note?: string) => {
    if (kind === "Assumption") return note ? ` (unconfirmed: ${note.trim()})` : " (unconfirmed)";
    return note ? ` (our reading: ${note.trim()})` : "";
  });

  // Commands and machine identifiers.
  t = t.replace(/`?(?:uv run\s+)?(?:\S*\/)?gtm\.py\s+verify[^`\n]*`?/g, "the document check");
  t = t.replace(/`?(?:uv run\s+)?(?:\S*\/)?gtm\.py\s+validate[^`\n]*`?/g, "the specification check");
  t = t.replace(CLI, "an internal check");
  t = t.replace(UV, "an internal check");
  t = t.replace(BRANCH, "");
  t = t.replace(RUN_ID, "");
  t = t.replace(ROUTE, "");

  // Paths: a path in brackets is a citation for the reader; drop it. A path in
  // a sentence names a document; say which document.
  t = t.replace(/\s*\((?:`[^`]+`(?:,\s*|\s+and\s+)?)+\)/g, (m) => (/[/.]\w/.test(m) ? "" : m));
  t = t.replace(/`([^`\n]+)`/g, (m, inner: string) => {
    const doc = docName(inner);
    return doc ?? m;
  });
  t = t.replace(PATH_RE, (m, p: string) => {
    const doc = docName(p);
    return doc ? m.replace(p, doc) : m;
  });

  // Plan codes become the plan's own names.
  t = t.replace(PLAN_CODE, (m, kind: string, n: string) => {
    if (ctx.keepCodes?.has(m)) return m;
    const name = ctx.codes?.[`${kind}${n}`];
    if (!name) return m;
    return kind === "O" ? `the "${name}" goal` : kind === "W" ? `the "${name}" work` : `"${name}"`;
  });
  t = t.replace(/\b(?:(?:the\s+)?assumption\s+)?(A\d{1,2})\b(?!\])/g, (m, id: string) =>
    ctx.keepCodes?.has(id) || !ctx.assumptions?.[id] ? m : `the assumption that ${midSentence(ctx.assumptions[id])}`,
  );

  // The planning skill as the one who did something is the Head of Marketing.
  t = t.replace(/\bby\s+`cmo`/g, "by the Head of Marketing");
  // Agents by display name, skills by what they do.
  t = t.replace(agentRe(Object.keys(names)), (_m, a?: string, b?: string, c?: string, d?: string) => {
    const id = a ?? b ?? c ?? d!;
    const n = names[id] ?? id;
    return b ? `*${n}*` : n;
  });
  t = t.replace(new RegExp(`${skillRe().source}(?:\\s+(${CADENCE}))?(?=\\s+(?:${MODIFIED})\\b)`, "gi"), (_m, det?: string, a?: string, b?: string, adj?: string) => {
    const id = (a ?? b!).toLowerCase();
    const mod = SKILL_MODIFIERS[id] ?? SKILL_NAMES[id]?.replace(/^the /, "") ?? id;
    const words = adj ? `${adj} ${mod}` : mod;
    return det ? `${det} ${words}` : words;
  });
  t = t.replace(skillRe(), (_m, det?: string, a?: string, b?: string) => skillPhrase(det, a ?? b!));
  for (const [re, plain] of JARGON) t = t.replace(re, plain);
  t = t.replace(/\s*\(Class(?:es)?\s+[ABC][^)]*\)/g, "");
  t = t.replace(/\bClass\s+C\s+(work|runs?|changes?|actions?)\b/g, (_m, n: string) => `${n} that needs your approval`);
  t = t.replace(/\bClass\s+[AB]\s+(work|runs?|changes?|actions?)\b/g, (_m, n: string) => `routine ${n}`);
  t = t.replace(/(^|[.!?]\s+|\|\s*)?\bClass\s+([ABC])\b/gm, (_m, lead: string | undefined, c: string) => {
    const words = c === "C" ? "needs your approval" : "routine";
    return lead !== undefined ? `${lead}${words[0].toUpperCase()}${words.slice(1)}` : words;
  });

  t = t.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => urls[Number(i)]);
  return tidy(t);
}

/** A sentence's opening word lower-cased to sit inside another: "The audience" -> "the audience", "CTOs" stays. */
function midSentence(s: string): string {
  return /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}

/** A repo path as the document's name for a reader, or null when it is not a path. */
export function docName(p: string): string | null {
  const clean = p.replace(/^\.?\//, "").replace(/[`'"]/g, "");
  if (!/[/.]/.test(clean) || /\s/.test(clean)) return null;
  for (const [re, name] of FILE_NAMES) if (re.test(clean)) return name;
  if (/\.(md|json|jsonl|ya?ml|py|ts|tsx|css|sh|toml|env)$/.test(clean) || /^(research|website|control-panel|\.cline|\.claude|wiki|memory|deploy)\//.test(clean)) return "a working file";
  return null;
}

/** Last resort: delete whatever the rules and the rewrite could not fix. */
export function stripLeaks(text: string, ctx: ReaderContext = {}): string {
  let t = fixMechanical(text, ctx);
  for (const l of findLeaks(t, ctx)) {
    if (l.kind === "plan-code" || l.kind === "assumption-code") continue;
    t = t.split(l.text).join(l.kind === "agent-id" ? l.text.replace(/[`*@]/g, "") : "");
  }
  // A code with no name in the plan is dropped together with a bracket around it.
  t = t.replace(/\s*\((?:[OWXA]\d{1,2}(?:,\s*|\s+and\s+)?)+\)/g, (m) => (ctx.keepCodes && [...m.matchAll(/[OWXA]\d{1,2}/g)].every((c) => ctx.keepCodes!.has(c[0])) ? m : ""));
  return tidy(t);
}

function tidy(t: string): string {
  return t
    .replace(/\(\s*\)/g, "")
    .replace(/\[[\s·,|-]*\]\s*/g, "")
    .replace(/[ \t]+([.,;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]+(?=\S)/gm, (m) => (m.length >= 2 ? m : ""))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The gate, synchronous part: rules, then a verdict on what is left. */
export function gate(text: string, ctx: ReaderContext = {}): { text: string; leaks: Leak[] } {
  const fixed = fixMechanical(text, ctx);
  return { text: fixed, leaks: findLeaks(fixed, ctx) };
}

/**
 * Whether a rewrite is the message rewritten, not the model declining or
 * commenting. A refusal sent in place of the answer reached a card's thread on
 * 2026-11-07; the strip loses less than that does.
 */
export function isRewriteOf(original: string, rewritten: string): boolean {
  if (rewritten.length < Math.min(original.length * 0.4, 200)) return false;
  const meta = /\b(I can(?:no|')t|I'm unable|I am unable|I won't|rewrite|rewritten|the message (?:above|below))\b/i;
  return !(meta.test(rewritten) && !meta.test(original));
}

/**
 * The full gate: rules, then one rewrite pass when something is left, then
 * the strip. `rewrite` is the quality-tier model call the runtime supplies;
 * without one the text goes straight to the strip.
 */
export async function gateText(
  text: string,
  ctx: ReaderContext,
  rewrite?: (text: string, leaks: Leak[]) => Promise<string | null>,
): Promise<string> {
  const first = gate(text, ctx);
  if (!first.leaks.length) return first.text;
  if (rewrite) {
    const again = await rewrite(first.text, first.leaks).catch(() => null);
    if (again && isRewriteOf(first.text, again)) {
      const second = gate(again, ctx);
      if (!second.leaks.length) return second.text;
      return stripLeaks(second.text, ctx);
    }
  }
  return stripLeaks(first.text, ctx);
}

/**
 * Plan codes and their names, read from the operating plan's tables and the
 * action list: the first two cells of every row whose first cell is O#, W# or X#.
 */
export function codesFrom(...docs: Array<string | null | undefined>): Record<string, string> {
  const raw: Record<string, string> = {};
  for (const doc of docs) {
    if (!doc) continue;
    for (const line of doc.split("\n")) {
      const m = line.match(/^\|\s*([OWX]\d{1,2})\s*\|\s*(?:\d{4}-\d{2}-\d{2}\s*\|\s*)?([^|]+)\|/);
      if (!m || raw[m[1]]) continue;
      raw[m[1]] = m[2].trim().split(":")[0].trim();
    }
  }
  // An action's name may cite workstreams by code: name them too, one level deep.
  const codes: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    codes[k] = shortLabel(v.replace(/\b([OWX]\d{1,2})\b/g, (m) => (raw[m] && !/\b[OWX]\d/.test(raw[m]) ? raw[m] : m)));
  }
  return codes;
}

function shortLabel(cell: string): string {
  let s = cell.trim();
  s = s.replace(/`([^`]+)`/g, (_m, inner: string) => SKILL_NAMES[inner] ?? inner);
  const words = s.split(/\s+/);
  return words.length > 14 ? `${words.slice(0, 14).join(" ")}...` : s;
}
