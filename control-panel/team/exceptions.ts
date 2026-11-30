import { SLUG } from "./config.ts";

/**
 * The exception list: the files that set the company's position, whose changes wait for an
 * approver's card whoever asks to save them. Everything else a conversation writes (reports, briefs,
 * blog drafts under research/content/, ledger rows) saves on the user's word. Decided 2026-11-18
 * (agent-team.md, "The save gate"). A reader copy (`<name>.reader.md`) follows its source.
 *
 * Outward actions stay gated in policy.ts and external.ts, not here: this list is about files.
 */

interface Protected {
  /** True when a repo-relative path belongs to this entry. */
  match: (rel: string) => boolean;
  /** How the user reads it: "the strategy". */
  name: string;
}

const exact = (p: () => string) => (rel: string) => rel === p();
const under = (p: () => string) => (rel: string) => rel.startsWith(`${p()}/`);

const PROTECTED: Protected[] = [
  { match: exact(() => "company.md"), name: "the company document" },
  // Legacy: the two files company.md replaced on 2026-11-22. A clone that has not migrated yet
  // still keeps them behind the gate.
  { match: exact(() => "strategy.md"), name: "the strategy" },
  { match: exact(() => "company_specification.md"), name: "the company specification" },
  // The site, its design tokens and every blog post: a post put here is published.
  { match: under(() => "website"), name: "the website" },
  { match: under(() => `research/${SLUG}/brand-kit`), name: "the brand contract" },
  { match: exact(() => `research/${SLUG}/campaigns/plan.md`), name: "the campaign plan" },
  { match: exact(() => `research/${SLUG}/kpi-targets.json`), name: "the marketing goals" },
];

const source = (rel: string) => rel.replace(/\.reader\.md$/, ".md");

/** The protected entry a path belongs to, if any. */
function entryOf(rel: string): Protected | undefined {
  const r = source(rel.replace(/^\.\//, ""));
  return PROTECTED.find((p) => p.match(r));
}

export const isException = (rel: string): boolean => entryOf(rel) !== undefined;

/** Splits changed files into the part that saves at once and the part that waits for an approver. */
export function splitFiles(files: string[]): { free: string[]; held: string[] } {
  const free: string[] = [];
  const held: string[] = [];
  for (const f of files) (isException(f) ? held : free).push(f);
  return { free, held };
}

/** The protected documents among `files`, as a reader names them: "the strategy and the website". */
export function namesOf(files: string[]): string {
  const names = [...new Set(files.map((f) => entryOf(f)?.name).filter((n): n is string => !!n))];
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * The files a "save it" lands now. With a card waiting, the card keeps what it shows and the save
 * takes the rest: all of it for an approver, the routine part for anyone else. Without one, an
 * approver saves everything and anyone else the routine part, the protected part going to a card.
 */
export function savesNow(pending: string[], approves: boolean, onCard?: string[]): string[] {
  return pending.filter((f) => !onCard?.includes(f) && (approves || !isException(f)));
}
