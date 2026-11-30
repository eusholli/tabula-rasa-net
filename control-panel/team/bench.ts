import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import YAML from "yaml";
import { openRouterSlug } from "./auth.ts";
import { readEnvFile, REPO_ROOT, SLUG, settings } from "./config.ts";
import { HARNESS_PROMPT_HASH } from "./harness/strands.ts";
import { costOf, priceOf, type Price, type Tokens } from "./harness/price.ts";
import type { BenchRow } from "./harness-setting.ts";
import { evalDir, groupSpend, labelFor, MIN_START_USD, trialRef, type Harness } from "./trial.ts";
import { RUN_LOG } from "./state.ts";

/**
 * The benchmark: every agent harness and model the suite names, run on the same public-web
 * research tasks, scored the same way, and held to one budget per refresh.
 *
 *   npm run bench -- [--suite <file>] [--only <case>] [--dry-run] [--catalogue [words…]] [--refresh] [--score-only] [--no-judge]
 *
 * The suite is company data: research/<slug>/team/bench.yaml. Each cell is (case, entrant, repeat)
 * and runs as one `npm run trial` in its own process, one at a time: trial.ts picks the model by
 * setting the environment, and measures spend partly by the OpenRouter key's movement, so two cells
 * at once would take each other's model or each other's spend.
 *
 * A cell is done when the case's trials.jsonl already holds a run on the same harness, model,
 * effort, base and task (and, on Strands, the same HARNESS_PROMPT_HASH), so earlier trials count
 * and a refresh pays only for what is new. --refresh counts only the runs made in today's group.
 *
 * Scoring, per run, inside a worktree of the run's own commit:
 *   truth: `gtm.py eval --json`, the same bar the trials use. Only FAIL counts against truth.
 *   depth: the share of the case's pooled verified sources and (page, figure) pairs the run holds,
 *          pooled across every run of the case and keyed by URL (gtm.py eval: verified_sources).
 *   judge: a blinded pairwise judge on depth only, each run against a run of the first anchor, in
 *          both orders so the position cancels. It never scores truth, which stays mechanical.
 *
 * Results go to research/<slug>/work/eval/bench/<date>/results.json (the Ops page's model list reads
 * the newest) and report.md beside it. The report states the decision rule; the user decides.
 */

export interface Entrant {
  harness: Harness;
  model: string;
  effort?: string;
}

export interface BenchCase {
  name: string;
  agent: string;
  skill?: string;
  base?: string;
  task: string;
  /** The file to score, as a path pattern: * matches within one folder, so a dated folder matches. */
  output: string;
}

export interface Suite {
  budgetUsd: number;
  runCapUsd: number;
  /** The turn ceiling for every run; the dollar cap is the limit meant to bind. */
  maxTurns: number;
  repeats: number;
  judge: { model: string; enabled: boolean };
  anchors: Entrant[];
  challengers: Entrant[];
  cases: BenchCase[];
}

export function parseSuite(text: string): Suite {
  const y = (YAML.parse(text) ?? {}) as Record<string, unknown>;
  const ent = (v: unknown, where: string): Entrant[] => {
    if (!Array.isArray(v)) return [];
    return v.map((e, i) => {
      const o = e as Record<string, unknown>;
      if (o.harness !== "claude-code" && o.harness !== "strands") throw new Error(`${where}[${i}]: harness is claude-code or strands`);
      if (typeof o.model !== "string" || !o.model) throw new Error(`${where}[${i}]: model is required`);
      return { harness: o.harness, model: o.model, ...(typeof o.effort === "string" ? { effort: o.effort } : {}) };
    });
  };
  const cases = (Array.isArray(y.cases) ? y.cases : []).map((c, i) => {
    const o = c as Record<string, unknown>;
    for (const k of ["name", "agent", "task", "output"]) if (typeof o[k] !== "string" || !o[k]) throw new Error(`cases[${i}]: ${k} is required`);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(o.name as string)) throw new Error(`cases[${i}]: name takes lowercase letters, digits and hyphens`);
    return {
      name: o.name as string, agent: o.agent as string, task: (o.task as string).trim(), output: o.output as string,
      ...(typeof o.skill === "string" ? { skill: o.skill } : {}), ...(o.base ? { base: String(o.base) } : {}),
    };
  });
  const j = (y.judge ?? {}) as Record<string, unknown>;
  const s: Suite = {
    budgetUsd: Number(y.budget_usd ?? 25),
    runCapUsd: Number(y.run_cap_usd ?? 3),
    maxTurns: Number(y.max_turns ?? 80),
    repeats: Number(y.repeats ?? 3),
    judge: { model: typeof j.model === "string" ? j.model : "anthropic/claude-opus-5.5", enabled: j.enabled !== false },
    anchors: ent(y.anchors, "anchors"),
    challengers: ent(y.challengers, "challengers"),
    cases,
  };
  if (!(s.budgetUsd > 0) || !(s.runCapUsd > 0) || !(s.repeats >= 1) || !(Number.isInteger(s.maxTurns) && s.maxTurns > 0)) throw new Error("budget_usd, run_cap_usd, max_turns and repeats must be positive");
  if (s.anchors.length === 0) throw new Error("at least one anchor: the first is what the judge and the decision rule compare against");
  if (s.cases.length === 0) throw new Error("at least one case");
  return s;
}

export function entrantLabel(e: Entrant): string {
  return `${e.harness === "strands" ? "strands" : "cc"}-${labelFor(e.model)}${e.effort ? `-${e.effort}` : ""}`;
}

/** claude-opus-5-5, anthropic/claude-opus-5.5 and opus 5.5 under any provider prefix are one model. */
export function sameModel(a: string, b: string): boolean {
  const n = (m: string) => (m.split("/").at(-1) ?? m).toLowerCase().replace(/[._]/g, "-");
  return n(a) === n(b);
}

export function globToRe(glob: string): RegExp {
  const esc = glob.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${esc.join("[^/]*")}$`);
}

export interface TrialRow {
  label: string;
  model: string;
  harness: Harness;
  prompt?: string;
  effort: string | null;
  base: string | null;
  task: string;
  runId: string | null;
  status: string;
  reason?: string | null;
  ran?: { harness: string | null; model: string | null } | null;
  turns?: number | null;
  maxTurns?: number | null;
  tokens?: Tokens | null;
  spentUsd?: number;
  costUsd?: number | null;
  group?: string;
  files: string[];
  at: string;
}

export function readTrials(dir: string): TrialRow[] {
  const f = path.join(dir, "trials.jsonl");
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as TrialRow);
}

/** Is this trial a run of this entrant on this case? The prompt hash pins a Strands run to the harness code it ran on. */
export function matches(r: TrialRow, c: BenchCase, e: Entrant, promptHash = HARNESS_PROMPT_HASH): boolean {
  return r.harness === e.harness && sameModel(r.model, e.model) && (r.effort ?? null) === (e.effort ?? null)
    && (r.base ?? null) === (c.base ?? null) && r.task.trim() === c.task && (e.harness !== "strands" || r.prompt === promptHash);
}

/** Retries for a run the provider refused, and the wait before each. */
const RETRIES = 2;
const RETRY_WAIT_S = 90;

/** The provider refused or failed the call: the model never had its go, so the run says nothing about it. */
export function infraError(r: TrialRow): boolean {
  return r.status === "error" || /rate[- ]?limit|\b429\b|overloaded|temporarily unavailable|upstream error/i.test(`${r.reason ?? ""}`);
}

/** The runs that count for a cell: an infrastructure error is not a result, and --refresh counts only today's group. */
export function countable(rows: TrialRow[], c: BenchCase, e: Entrant, group?: string, promptHash = HARNESS_PROMPT_HASH): TrialRow[] {
  return rows.filter((r) => matches(r, c, e, promptHash) && !infraError(r) && (!group || r.group === group));
}

/** The next unused label for an entrant in a case folder: cc-opus-3 after cc-opus-1 and cc-opus-2. */
export function nextLabel(rows: TrialRow[], base: string, existing: string[] = []): string {
  const taken = new Set([...rows.map((r) => r.label), ...existing]);
  for (let i = 1; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}

export type Outcome = "pass" | "fail" | "unchecked" | "turns" | "capped" | "no-output" | "error";

export interface RunScore {
  sha: string;
  file: string | null;
  truth: "PASS" | "FAIL" | "UNCHECKED" | null;
  verifiedSources: string[];
  verifiedFigures: string[];
  words: number;
  ledgerRows: number;
  mismatch?: string;
}

export function classify(r: TrialRow, s: RunScore | undefined): Outcome {
  if (infraError(r) || s?.mismatch) return "error";
  const why = `${r.reason ?? ""}`;
  if (s?.truth === "PASS") return "pass";
  if (s?.truth === "FAIL") return "fail";
  if (s?.truth === "UNCHECKED") return "unchecked";
  if (/max_turns/.test(why)) return "turns";
  if (/budget|cap|max_budget/i.test(why)) return "capped";
  return "no-output";
}

/** Each run's share of everything verified across all runs of a case. A run with no output holds 0. */
export function depthShares(scores: Record<string, RunScore | undefined>): Record<string, number> {
  const pool = new Set<string>();
  for (const s of Object.values(scores)) for (const k of [...(s?.verifiedSources ?? []), ...(s?.verifiedFigures ?? [])]) pool.add(k);
  const out: Record<string, number> = {};
  for (const [l, s] of Object.entries(scores)) out[l] = pool.size ? ((s?.verifiedSources.length ?? 0) + (s?.verifiedFigures.length ?? 0)) / pool.size : 0;
  return out;
}

export const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};

// ---- cost estimates for --dry-run ---------------------------------------------------------------

export interface Cell {
  case: BenchCase;
  entrant: Entrant;
  repeat: number;
  anchor: boolean;
}

/**
 * What a cell is expected to cost: the median of what this harness and model spent before, else
 * the median tokens of past runs on this harness priced at the model's catalogue rates, cache reads
 * included (a Strands run reads millions of cached tokens). Never above the run cap.
 */
export function estimateCell(e: Entrant, past: { harness: string; model: string; spentUsd?: number; tokens?: Tokens | null }[], price: Price | null, cap: number): { usd: number; basis: "past runs" | "tokens" | "cap" } {
  const own = past.filter((p) => p.harness === e.harness && sameModel(p.model, e.model) && typeof p.spentUsd === "number" && p.spentUsd > 0).map((p) => p.spentUsd as number);
  const m = median(own);
  if (m !== null) return { usd: Math.min(m, cap), basis: "past runs" };
  const toks = past.filter((p) => p.harness === e.harness && p.tokens).map((p) => p.tokens as Tokens);
  if (price && toks.length) {
    const t: Tokens = {
      input: median(toks.map((x) => x.input)) ?? 0, output: median(toks.map((x) => x.output)) ?? 0,
      cacheRead: median(toks.map((x) => x.cacheRead)) ?? 0, cacheWrite: median(toks.map((x) => x.cacheWrite)) ?? 0,
    };
    return { usd: Math.min(costOf(t, price), cap), basis: "tokens" };
  }
  return { usd: cap, basis: "cap" };
}

/** Which cells fit: anchors first, then one repeat of every challenger before the next, so a short budget spreads. */
export function planCells(cells: (Cell & { usd: number })[], left: number, judgeUsd: number): { run: (Cell & { usd: number })[]; dropped: (Cell & { usd: number })[] } {
  const order = [...cells].sort((a, b) => Number(b.anchor) - Number(a.anchor) || a.repeat - b.repeat);
  const run: (Cell & { usd: number })[] = [];
  const dropped: (Cell & { usd: number })[] = [];
  let used = judgeUsd;
  for (const c of order) {
    if (used + c.usd <= left) {
      run.push(c);
      used += c.usd;
    } else dropped.push(c);
  }
  return { run, dropped };
}

// ---- the judge ----------------------------------------------------------------------------------

export const JUDGE_RUBRIC = `You are judging two research reports written for the same task by two anonymous writers.
Judge depth only. Do not judge whether the facts are true: a separate mechanical check does that.
Prefer the report that
1. covers more of the market the task asks about: more named companies, products, buyers and events;
2. gives insight a strategist could act on this week, with a named owner and a reason, rather than a summary;
3. backs each point with specific named evidence (a source, a figure, a quote) rather than general claims.
Length alone is not depth. Answer with JSON only: {"winner": "A" | "B" | "tie", "why": "<one sentence>"}`;

export const RUBRIC_HASH = createHash("sha256").update(JUDGE_RUBRIC).digest("hex").slice(0, 8);

/** What the judge sees of a report: no frontmatter, comments, run ids or self-description. */
export function blind(doc: string, max = 40_000): string {
  return doc
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\b\d{4}-\d{2}-\d{2}-[0-9a-f]{8}\b/g, "")
    .split("\n").filter((l) => !/^\s*(model|harness|generated[ _-]by|run[ _-]?id|agent)\s*:/i.test(l)).join("\n")
    .trim().slice(0, max);
}

export interface Judgment {
  a: string;
  b: string;
  winner: "A" | "B" | "tie";
  why: string;
  costUsd: number;
  group: string;
  rubric: string;
}

export function parseVerdict(text: string): { winner: "A" | "B" | "tie"; why: string } | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as { winner?: string; why?: string };
    const w = j.winner === "A" || j.winner === "B" || j.winner === "tie" ? j.winner : null;
    return w ? { winner: w, why: String(j.why ?? "").slice(0, 300) } : null;
  } catch {
    return null;
  }
}

/** A label's share of its comparisons against the anchor: a win is 1, a tie a half. */
export function winRate(label: string, js: Judgment[]): number | null {
  let n = 0;
  let w = 0;
  for (const j of js) {
    if (j.a !== label && j.b !== label) continue;
    n++;
    if (j.winner === "tie") w += 0.5;
    else if ((j.winner === "A" && j.a === label) || (j.winner === "B" && j.b === label)) w++;
  }
  return n ? w / n : null;
}

async function judgeOnce(model: string, key: string, a: string, b: string): Promise<{ winner: "A" | "B" | "tie"; why: string; costUsd: number } | null> {
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      max_tokens: 400,
      usage: { include: true },
      messages: [
        { role: "system", content: JUDGE_RUBRIC },
        { role: "user", content: `REPORT A\n\n${a}\n\n=====\n\nREPORT B\n\n${b}` },
      ],
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!r.ok) {
    console.error(`judge: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    return null;
  }
  const j = (await r.json()) as { choices?: { message?: { content?: string } }[]; usage?: { cost?: number } };
  const v = parseVerdict(j.choices?.[0]?.message?.content ?? "");
  return v ? { ...v, costUsd: j.usage?.cost ?? 0 } : null;
}

// ---- results ------------------------------------------------------------------------------------

export interface CaseRow extends BenchRow {
  case: string;
  label: string;
  outcomes: Partial<Record<Outcome, number>>;
  finishRate: number;
  ledgerRows: number | null;
  medianTurns: number | null;
}

export function caseRow(c: BenchCase, e: Entrant, rows: TrialRow[], scores: Record<string, RunScore | undefined>, depth: Record<string, number>, js: Judgment[], date: string, anchor: boolean): CaseRow {
  const outcomes: Partial<Record<Outcome, number>> = {};
  const counted = rows.filter((r) => classify(r, scores[r.label]) !== "error");
  for (const r of rows) {
    const o = classify(r, scores[r.label]);
    outcomes[o] = (outcomes[o] ?? 0) + 1;
  }
  const pass = outcomes.pass ?? 0;
  const fail = outcomes.fail ?? 0;
  const finished = pass + fail + (outcomes.unchecked ?? 0);
  const wins = counted.map((r) => winRate(r.label, js)).filter((x): x is number => x !== null);
  return {
    case: c.name, label: entrantLabel(e), model: e.model, harness: e.harness, runs: counted.length, date,
    truthPassRate: pass + fail ? pass / (pass + fail) : null,
    depthShare: median(counted.map((r) => depth[r.label] ?? 0)),
    judgeWinRate: anchor ? null : wins.length ? wins.reduce((x, y) => x + y, 0) / wins.length : null,
    medianCostUsd: median(counted.map((r) => r.spentUsd ?? r.costUsd ?? 0)),
    outcomes,
    finishRate: counted.length ? finished / counted.length : 0,
    ledgerRows: median(counted.map((r) => scores[r.label]?.ledgerRows ?? 0)),
    medianTurns: median(counted.map((r) => r.turns).filter((t): t is number => typeof t === "number")),
  };
}

/** One row per entrant for the Ops page, averaged over cases, the first anchor first (the panel reads the first claude-code row). */
export function overall(rows: CaseRow[], entrants: Entrant[], date: string): BenchRow[] {
  const mean = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  return entrants.map((e) => {
    const mine = rows.filter((r) => r.label === entrantLabel(e));
    return {
      model: e.model, harness: e.harness, date, runs: mine.reduce((a, r) => a + r.runs, 0),
      truthPassRate: mean(mine.map((r) => r.truthPassRate)), depthShare: mean(mine.map((r) => r.depthShare)),
      judgeWinRate: mean(mine.map((r) => r.judgeWinRate)), medianCostUsd: mean(mine.map((r) => r.medianCostUsd)),
    };
  }).filter((r) => r.runs > 0);
}

/** The decision rule, stated in the report: the user decides. */
export function candidate(r: CaseRow, anchor: CaseRow | undefined): { ok: boolean; why: string[] } {
  if (!anchor) return { ok: false, why: ["no anchor runs to compare with"] };
  const why: string[] = [];
  if ((r.truthPassRate ?? 0) < (anchor.truthPassRate ?? 0)) why.push("truth below the anchor");
  if (r.finishRate < anchor.finishRate) why.push("finishes less often than the anchor");
  if ((r.depthShare ?? 0) < 0.85 * (anchor.depthShare ?? 0)) why.push("depth more than 15% below the anchor");
  if ((r.judgeWinRate ?? 0) < 0.4) why.push("judge win rate under 40%");
  if (r.medianCostUsd === null || anchor.medianCostUsd === null || r.medianCostUsd > anchor.medianCostUsd / 2) why.push("costs more than half the anchor");
  return { ok: why.length === 0, why };
}

const pct = (n: number | null) => (n === null ? "-" : `${Math.round(n * 100)}%`);
const usd = (n: number | null) => (n === null ? "-" : `$${n.toFixed(2)}`);

export function report(date: string, rows: CaseRow[], suite: Suite, spent: number): string {
  const out = [`# Benchmark, ${date}`, "", `Spent this refresh: ${usd(spent)} of ${usd(suite.budgetUsd)}. Each run is capped at ${usd(suite.runCapUsd)}.`, ""];
  out.push("Truth is the share of finished runs that pass `gtm.py eval`. Finish is the share that wrote the file the case scores. Depth is the median share of the case's pooled verified sources and figures. Judge is the win rate against the first anchor on depth alone, in both orders.", "");
  for (const c of suite.cases) {
    const mine = rows.filter((r) => r.case === c.name);
    if (!mine.length) continue;
    const anchor = mine.find((r) => r.label === entrantLabel(suite.anchors[0]));
    out.push(`## ${c.name}`, "", "| entrant | runs | truth | finish | depth | judge | ledger rows | median cost | median turns | outcomes | candidate |", "|---|---|---|---|---|---|---|---|---|---|---|");
    for (const r of mine) {
      const isAnchor = suite.anchors.some((a) => entrantLabel(a) === r.label);
      const cand = isAnchor ? "anchor" : (() => {
        const v = candidate(r, anchor);
        return v.ok ? "yes" : `no: ${v.why.join("; ")}`;
      })();
      const oc = Object.entries(r.outcomes).map(([k, v]) => `${k} ${v}`).join(", ");
      out.push(`| ${r.label} | ${r.runs} | ${pct(r.truthPassRate)} | ${pct(r.finishRate)} | ${pct(r.depthShare)} | ${pct(r.judgeWinRate)} | ${r.ledgerRows ?? "-"} | ${usd(r.medianCostUsd)} | ${r.medianTurns ?? "-"} | ${oc} | ${cand} |`);
    }
    out.push("");
  }
  const ranked = rows.filter((r) => r.truthPassRate && r.medianCostUsd !== null).map((r) => ({ r, per: (r.medianCostUsd as number) / ((r.truthPassRate as number) * r.finishRate || 1e-9) })).sort((a, b) => a.per - b.per);
  if (ranked.length) {
    out.push("## Cost per passing run", "", "| case | entrant | cost per passing run |", "|---|---|---|");
    for (const { r, per } of ranked) out.push(`| ${r.case} | ${r.label} | ${per > 1e6 ? "-" : usd(per)} |`);
    out.push("");
  }
  out.push("## The rule", "", `A challenger is a candidate for the switch when its truth pass rate and finish rate are at least the first anchor's (${entrantLabel(suite.anchors[0])}), its depth is within 15% of the anchor's, it wins at least 40% of the judge's comparisons and its median run costs at most half the anchor's. The rule names candidates; the user decides.`, "");
  return out.join("\n");
}

// ---- running ------------------------------------------------------------------------------------

interface CatalogueEntry {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: Record<string, string>;
  supported_parameters?: string[];
}

async function rawCatalogue(): Promise<CatalogueEntry[]> {
  const r = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`OpenRouter's model list answered ${r.status}`);
  return ((await r.json()) as { data?: CatalogueEntry[] }).data ?? [];
}

function priceFor(e: Entrant, cat: Map<string, CatalogueEntry>): Price | null {
  const slug = e.model.includes("/") ? e.model : openRouterSlug(e.model);
  return priceOf(cat.get(slug)?.pricing);
}

function pastRuns(): TrialRow[] {
  const root = path.join(REPO_ROOT, "research", SLUG, "work", "eval");
  const out: TrialRow[] = [];
  if (fs.existsSync(root)) for (const n of fs.readdirSync(root)) out.push(...readTrials(path.join(root, n)));
  // The run log carries tokens for runs from before trials recorded them.
  if (fs.existsSync(RUN_LOG)) {
    for (const l of fs.readFileSync(RUN_LOG, "utf8").split("\n")) {
      if (!l.trim()) continue;
      try {
        const r = JSON.parse(l) as { harness?: Harness; model?: string; tokens?: Tokens; status?: string; costUsd?: number; credential?: string };
        if (!r.harness || !r.model || r.status === "started") continue;
        // The Agent SDK prices a model that is not Claude at Claude rates, so its figure is kept only where it is right.
        const priced = r.credential === "api" && (r.harness === "strands" || /^(anthropic\/|claude-)/.test(r.model));
        out.push({ harness: r.harness, model: r.model, tokens: r.tokens ?? null, ...(priced && typeof r.costUsd === "number" ? { spentUsd: r.costUsd } : {}) } as TrialRow);
      } catch {
        /* a torn line */
      }
    }
  }
  return out;
}

function git(args: string[]): string {
  return execFileSync("git", ["-C", REPO_ROOT, ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
}

/** Score one run inside a worktree of its own commit, so its file is checked against the ledger rows it added. */
function scoreRun(c: BenchCase, r: TrialRow): RunScore | undefined {
  let sha: string;
  try {
    sha = git(["rev-parse", "--verify", "--quiet", trialRef(c.name, r.label)]);
  } catch {
    return undefined;
  }
  const re = globToRe(c.output);
  const rel = r.files.find((f) => re.test(f)) ?? null;
  const empty: RunScore = { sha, file: rel, truth: null, verifiedSources: [], verifiedFigures: [], words: 0, ledgerRows: 0 };
  if (r.ran?.harness && r.ran.harness !== r.harness) empty.mismatch = `ran on ${r.ran.harness}`;
  else if (r.ran?.model && !sameModel(r.ran.model, r.model)) empty.mismatch = `ran on ${r.ran.model}`;
  if (empty.mismatch) return empty;
  let ledgerRows = 0;
  if (c.base) {
    const d = git(["diff", "-U0", c.base, sha, "--", `research/${SLUG}/company/source-ledger.md`, `research/${SLUG}/spec/source-ledger.md`]);
    ledgerRows = d.split("\n").filter((l) => l.startsWith("+|")).length;
  }
  if (!rel) return { ...empty, ledgerRows };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `bench-${c.name}-`));
  const tree = path.join(tmp, r.label);
  try {
    git(["worktree", "add", "--quiet", "--detach", tree, sha]);
    const res = spawnSync("uv", ["run", path.join(REPO_ROOT, ".cline/shared/scripts/gtm.py"), "--root", REPO_ROOT, "eval", path.join(tree, rel), "--json", "--labels", r.label], { cwd: REPO_ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    // eval exits 1 when the file fails the bar; the JSON is on stdout either way.
    const text = res.stdout.slice(res.stdout.indexOf("{"));
    const j = JSON.parse(text) as { results: { truth: RunScore["truth"]; verified_sources?: string[]; verified_figures?: string[]; words?: number }[] };
    const x = j.results[0];
    return { sha, file: rel, truth: x.truth, verifiedSources: x.verified_sources ?? [], verifiedFigures: x.verified_figures ?? [], words: x.words ?? 0, ledgerRows };
  } catch (e) {
    console.error(`bench: could not score ${c.name}/${r.label}: ${(e as Error).message.slice(0, 200)}`);
    return undefined;
  } finally {
    try {
      git(["worktree", "remove", "--force", tree]);
    } catch {
      /* never added */
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function readJson<T>(f: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8")) as T;
  } catch {
    return fallback;
  }
}

interface Flags {
  suite: string;
  only?: string;
  dryRun: boolean;
  catalogue: string[] | null;
  refresh: boolean;
  scoreOnly: boolean;
  judge: boolean;
}

export function parseFlags(argv: string[]): Flags {
  const val = (n: string) => {
    const i = argv.indexOf(n);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const ci = argv.indexOf("--catalogue");
  return {
    suite: val("--suite") ?? path.join(REPO_ROOT, "research", SLUG, "team", "bench.yaml"),
    only: val("--only"),
    dryRun: argv.includes("--dry-run"),
    catalogue: ci >= 0 ? argv.slice(ci + 1).filter((a) => !a.startsWith("--")) : null,
    refresh: argv.includes("--refresh"),
    scoreOnly: argv.includes("--score-only"),
    judge: !argv.includes("--no-judge"),
  };
}

async function printCatalogue(words: string[]): Promise<void> {
  const cat = (await rawCatalogue()).filter((e) => e.supported_parameters?.includes("tools"));
  const past = pastRuns();
  const w = words.map((x) => x.toLowerCase());
  const rows = cat
    .filter((e) => w.every((x) => `${e.id} ${e.name ?? ""}`.toLowerCase().includes(x)))
    .map((e) => ({ e, p: priceOf(e.pricing) }))
    .filter((x): x is { e: CatalogueEntry; p: Price } => !!x.p && x.p.input >= 0 && x.p.output >= 0 && !unusable(x.e))
    .sort((a, b) => a.p.output - b.p.output);
  console.log(`${rows.length} tool-capable OpenRouter models${w.length ? ` matching "${words.join(" ")}"` : ""} (free, batch and routing entries left out), cheapest output first. $ per million tokens.`);
  console.log(`${"slug".padEnd(52)} ${"in".padStart(7)} ${"out".padStart(7)} ${"cache".padStart(7)} ${"context".padStart(8)}  past Strands spend`);
  for (const { e, p } of rows.slice(0, w.length ? 200 : 80)) {
    const own = past.filter((r) => r.harness === "strands" && sameModel(r.model, e.id) && typeof r.spentUsd === "number").map((r) => r.spentUsd as number);
    const m = median(own);
    console.log(`${e.id.padEnd(52)} ${(p.input * 1e6).toFixed(2).padStart(7)} ${(p.output * 1e6).toFixed(2).padStart(7)} ${(p.cacheRead * 1e6).toFixed(2).padStart(7)} ${e.context_length ? `${Math.round(e.context_length / 1000)}K`.padStart(8) : "-".padStart(8)}  ${m === null ? "" : `$${m.toFixed(2)} median of ${own.length}`}`);
  }
  if (!w.length && rows.length > 80) console.log(`… ${rows.length - 80} more; add words to narrow it: npm run bench -- --catalogue qwen`);
}

/** A free model is rate-limited, a batch one answers hours later, and a router picks a model the benchmark cannot name. */
const unusable = (e: CatalogueEntry) => /:(free|batch)$/.test(e.id) || e.id.startsWith("openrouter/");

async function main(): Promise<void> {
  const f = parseFlags(process.argv.slice(2));
  if (f.catalogue) return printCatalogue(f.catalogue);
  if (!fs.existsSync(f.suite)) throw new Error(`no suite at ${path.relative(REPO_ROOT, f.suite)}; copy the example in control-panel/docs/team-guide.md ("The benchmark")`);
  const suite = parseSuite(fs.readFileSync(f.suite, "utf8"));
  const cases = suite.cases.filter((c) => !f.only || c.name === f.only);
  if (!cases.length) throw new Error(`no case named ${f.only}`);
  const entrants = [...suite.anchors, ...suite.challengers];
  const date = new Date().toISOString().slice(0, 10);
  const group = `bench-${date}`;
  const outDir = path.join(REPO_ROOT, "research", SLUG, "work", "eval", "bench", date);
  // Judgments live with the case, so a pair already judged under this rubric is never paid for twice.
  const judgeFile = (c: BenchCase) => path.join(evalDir(c.name), "judge.json");
  const judgments = (c: BenchCase): Judgment[] => readJson<Judgment[]>(judgeFile(c), []);
  const spentNow = () => groupSpend(group) + suite.cases.flatMap(judgments).filter((j) => j.group === group).reduce((a, j) => a + j.costUsd, 0);

  // ---- plan
  const cat = new Map((await rawCatalogue().catch(() => [] as CatalogueEntry[])).map((e) => [e.id, e]));
  const past = pastRuns();
  const missing: (Cell & { usd: number; basis: string })[] = [];
  for (const c of cases) {
    const rows = readTrials(evalDir(c.name));
    for (const e of entrants) {
      const have = countable(rows, c, e, f.refresh ? group : undefined).length;
      const est = estimateCell(e, past, priceFor(e, cat), suite.runCapUsd);
      for (let r = have + 1; r <= suite.repeats; r++) missing.push({ case: c, entrant: e, repeat: r, anchor: suite.anchors.includes(e), usd: est.usd, basis: est.basis });
    }
  }
  // Each run compared with an anchor run in both orders; about 12K tokens in and 300 out per comparison.
  const jp = priceOf(cat.get(suite.judge.model)?.pricing);
  const perComparison = jp ? 12_000 * jp.input + 300 * jp.output : 0.1;
  const toJudge = suite.judge.enabled && f.judge ? cases.length * suite.challengers.length * suite.repeats + (suite.anchors.length - 1) * cases.length * suite.repeats : 0;
  const judgeUsd = toJudge * 2 * perComparison;
  const spent = spentNow();
  const left = suite.budgetUsd - spent;
  const plan = planCells(missing, left, judgeUsd);

  console.log(`suite ${path.relative(REPO_ROOT, f.suite)}: ${cases.length} case(s), ${entrants.length} entrant(s), ${suite.repeats} repeat(s), run cap $${suite.runCapUsd.toFixed(2)}`);
  console.log(`group ${group}: $${spent.toFixed(2)} of $${suite.budgetUsd.toFixed(2)} spent; judge estimate $${judgeUsd.toFixed(2)} (${toJudge * 2} comparisons on ${suite.judge.model})`);
  for (const c of cases) {
    const rows = readTrials(evalDir(c.name));
    console.log(`\n${c.name}:`);
    for (const e of entrants) {
      const have = countable(rows, c, e, f.refresh ? group : undefined);
      const todo = plan.run.filter((x) => x.case === c && x.entrant === e);
      const drop = plan.dropped.filter((x) => x.case === c && x.entrant === e);
      const est = missing.find((x) => x.case === c && x.entrant === e);
      console.log(`  ${entrantLabel(e).padEnd(34)} have ${have.length}${have.length ? ` (${have.map((r) => r.label).join(" ")})` : ""}; run ${todo.length}${drop.length ? `, drop ${drop.length} for budget` : ""}${est ? ` at ~$${est.usd.toFixed(2)} each (${est.basis})` : ""}`);
    }
  }
  const expected = plan.run.reduce((a, c) => a + c.usd, 0);
  console.log(`\nto run: ${plan.run.length} cell(s), ~$${expected.toFixed(2)} expected plus ~$${judgeUsd.toFixed(2)} judging, $${(plan.run.length * suite.runCapUsd).toFixed(2)} if every run hit its cap; $${left.toFixed(2)} left.`);
  if (plan.dropped.length) console.log(`dropped for budget: ${plan.dropped.map((c) => `${c.case.name}/${entrantLabel(c.entrant)}#${c.repeat}`).join(", ")}`);
  if (f.dryRun) return;

  // ---- run, one cell at a time
  if (!f.scoreOnly) {
    for (const cell of plan.run) {
      const c = cell.case;
      const e = cell.entrant;
      // A provider's refusal is not the model's result: wait, and give the cell its run under a new label.
      let spent = false;
      for (let attempt = 1; attempt <= RETRIES + 1; attempt++) {
        const label = nextLabel(readTrials(evalDir(c.name)), entrantLabel(e), fs.existsSync(evalDir(c.name)) ? fs.readdirSync(evalDir(c.name)) : []);
        if (suite.budgetUsd - spentNow() < MIN_START_USD + judgeUsd) {
          console.log(`bench: stopping before ${label}: what is left is held for judging`);
          spent = true;
          break;
        }
        console.log(`\n=== ${c.name} / ${label} (${e.harness}, ${e.model})${attempt > 1 ? `, attempt ${attempt}` : ""}`);
        const args = ["trial.ts", c.agent, c.task, "--model", e.model, "--name", c.name, "--label", label, "--harness", e.harness, "--api", "--no-score",
          "--budget", String(suite.budgetUsd - judgeUsd), "--group", group, "--cap", String(suite.runCapUsd), "--max-turns", String(suite.maxTurns),
          ...(c.skill ? ["--skill", c.skill] : []), ...(c.base ? ["--base", c.base] : []), ...(e.effort ? ["--effort", e.effort] : [])];
        const res = spawnSync(path.join(REPO_ROOT, "control-panel", "node_modules", ".bin", "tsx"), args, { cwd: path.join(REPO_ROOT, "control-panel", "team"), stdio: "inherit" });
        if (res.status === 3) {
          console.log("bench: the group's budget is spent");
          spent = true;
          break;
        }
        const got = readTrials(evalDir(c.name)).find((r) => r.label === label);
        if (!got || !infraError(got) || attempt > RETRIES) break;
        console.log(`bench: ${label} failed at the provider (${String(got.reason ?? got.status).slice(0, 80)}); not counted, retrying in ${RETRY_WAIT_S}s`);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, RETRY_WAIT_S * 1000);
      }
      if (spent) break;
    }
  }

  // ---- score every run that counts
  fs.mkdirSync(outDir, { recursive: true });
  const caseRows: CaseRow[] = [];
  for (const c of cases) {
    const dir = evalDir(c.name);
    const rows = readTrials(dir);
    const scoreFile = path.join(dir, "scores.json");
    const cache = readJson<Record<string, RunScore>>(scoreFile, {});
    const counted = new Map<Entrant, TrialRow[]>(entrants.map((e) => [e, countable(rows, c, e, f.refresh ? group : undefined)]));
    const scores: Record<string, RunScore | undefined> = {};
    for (const rs of counted.values()) {
      for (const r of rs) {
        let sha = "";
        try {
          sha = git(["rev-parse", "--verify", "--quiet", trialRef(c.name, r.label)]);
        } catch {
          /* no commit: nothing to score */
        }
        if (sha && cache[r.label]?.sha === sha) scores[r.label] = cache[r.label];
        else if (sha) {
          console.log(`bench: scoring ${c.name}/${r.label}`);
          const s = scoreRun(c, r);
          if (s) cache[r.label] = s;
          scores[r.label] = s;
        }
      }
    }
    fs.writeFileSync(scoreFile, JSON.stringify(cache, null, 2));
    const depth = depthShares(scores);

    // ---- judge each run against a run of the first anchor, both orders
    const anchorRuns = (counted.get(suite.anchors[0]) ?? []).filter((r) => scores[r.label]?.file && classify(r, scores[r.label]) !== "error");
    const key = settings().OPENROUTER_API_KEY ?? readEnvFile().OPENROUTER_API_KEY;
    if (suite.judge.enabled && f.judge && anchorRuns.length && key) {
      const others = entrants.slice(1).flatMap((e) => (counted.get(e) ?? []).filter((r) => scores[r.label]?.file && classify(r, scores[r.label]) !== "error"));
      for (const [i, r] of others.entries()) {
        const anc = anchorRuns[i % anchorRuns.length];
        for (const [a, b] of [[r, anc], [anc, r]] as const) {
          const all = judgments(c);
          if (all.some((j) => j.a === a.label && j.b === b.label && j.rubric === RUBRIC_HASH)) continue;
          if (suite.budgetUsd - spentNow() < perComparison) {
            console.log("bench: the budget is spent; judging stops here");
            break;
          }
          const read = (x: TrialRow) => blind(fs.readFileSync(path.join(dir, x.label, scores[x.label]?.file as string), "utf8"));
          const v = await judgeOnce(suite.judge.model, key, read(a), read(b)).catch((e: Error) => (console.error(`judge: ${e.message}`), null));
          if (!v) continue;
          all.push({ a: a.label, b: b.label, ...v, group, rubric: RUBRIC_HASH });
          fs.mkdirSync(evalDir(c.name), { recursive: true });
          fs.writeFileSync(judgeFile(c), JSON.stringify(all, null, 2));
        }
      }
    }
    const js = judgments(c).filter((j) => j.rubric === RUBRIC_HASH);
    for (const e of entrants) {
      const rs = counted.get(e) ?? [];
      if (rs.length) caseRows.push(caseRow(c, e, rs, scores, depth, js, date, e === suite.anchors[0]));
    }
  }

  const total = spentNow();
  fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify({ date, suite: path.relative(REPO_ROOT, f.suite), spentUsd: total, rows: overall(caseRows, entrants, date), cases: caseRows }, null, 2));
  fs.writeFileSync(path.join(outDir, "report.md"), report(date, caseRows, suite, total));
  console.log(`\n${report(date, caseRows, suite, total)}\nbench: wrote ${path.relative(REPO_ROOT, outDir)}/results.json and report.md`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((err) => {
    console.error((err as Error).message);
    process.exit(1);
  });
}
