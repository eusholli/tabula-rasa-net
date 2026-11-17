import fs from "node:fs";
import path from "node:path";
import { openRouterSlug } from "./auth.ts";
import { DATA_DIR, settings } from "./config.ts";
import type { PaidProvider } from "./credit.ts";
import type { HarnessName } from "./harness/strands.ts";
import { STATUS_DIR, writeJson } from "./status.ts";
import { modelFor, STRANDS_SKILLS } from "./tiers.ts";

/**
 * Which agent harness a run takes, and the switch the Ops page turns.
 *
 * The setting is one file, data/team/harness.json, written by the runtime when an approver changes
 * it on the panel. Until anyone has, .env decides (TEAM_HARNESS, TEAM_OPENROUTER_MODEL_QUALITY), so a
 * fresh install behaves as before. The panel's file, once written, wins over .env.
 *
 * Switched on, Strands takes only the runs whose skill is in STRANDS_SKILLS (tiers.ts), and only
 * while the OpenRouter key is set and OpenRouter is the paid route. Anything else runs on Claude
 * Code, as before: a run never stops for want of the switch's conditions, and never changes harness
 * partway. Routing, the reader gate, diff explanations, the review step and compaction call the
 * Agent SDK directly and always stay on Claude Code.
 */

export interface HarnessSetting {
  harness: HarnessName;
  /** The OpenRouter slug Strands runs on. */
  model: string;
  /** Who set it on the panel; absent when .env decides. */
  by?: string;
  at?: string;
}

export type HarnessEffective = "on" | "off" | "nokey" | "nocredit";
export type ChangeResult = "ok" | "not-approver" | "unknown-model" | "no-key" | "bad-request";

export const SETTING_FILE = () => path.join(DATA_DIR, "harness.json");
export const HARNESS_STATUS = () => path.join(STATUS_DIR, "harness.json");

/** The model Strands runs on when nobody chose one: .env's OpenRouter quality model, or the quality tier's slug. */
export function defaultStrandsModel(s: Record<string, string> = settings()): string {
  return s.TEAM_OPENROUTER_MODEL_QUALITY || openRouterSlug(modelFor("quality", s).model);
}

/** The setting in force, and whether the panel or .env set it. */
export function readSetting(s: Record<string, string> = settings()): HarnessSetting & { source: "panel" | "env" } {
  try {
    const f = JSON.parse(fs.readFileSync(SETTING_FILE(), "utf8")) as Partial<HarnessSetting>;
    if ((f.harness === "strands" || f.harness === "claude-code") && typeof f.model === "string" && f.model) {
      return { harness: f.harness, model: f.model, by: f.by, at: f.at, source: "panel" };
    }
  } catch {
    /* no panel setting yet: .env decides */
  }
  return { harness: s.TEAM_HARNESS === "strands" ? "strands" : "claude-code", model: defaultStrandsModel(s), source: "env" };
}

export function writeSetting(v: HarnessSetting): void {
  fs.mkdirSync(path.dirname(SETTING_FILE()), { recursive: true });
  const tmp = `${SETTING_FILE()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  fs.renameSync(tmp, SETTING_FILE());
}

/** Is this skill (and mode) one Strands may take? */
export function inScope(skill: string | undefined, mode?: string): boolean {
  if (!skill) return false;
  const m = mode?.trim().toLowerCase();
  return STRANDS_SKILLS.has(skill) || (!!m && STRANDS_SKILLS.has(`${skill}:${m}`));
}

/** What the switch amounts to now, whatever skill asks. */
export function effective(setting: Pick<HarnessSetting, "harness">, hasKey: boolean, route: { provider: PaidProvider | null; backup?: boolean }): HarnessEffective {
  if (setting.harness !== "strands") return "off";
  if (!hasKey) return "nokey";
  if (route.provider !== "openrouter" || route.backup) return "nocredit";
  return "on";
}

export interface HarnessChoice {
  harness: HarnessName;
  /** The OpenRouter slug, when the choice is Strands from the setting. */
  model?: string;
  /** Why a run the switch would have taken stays on Claude Code. */
  why?: "out-of-scope" | "nokey" | "nocredit" | "subscription" | "pinned";
}

/**
 * The harness for one run.
 *   pinned: the harness of the thread session this turn resumes, so a conversation stays on the
 *   harness it started on (sessions cannot resume across harnesses). A conversation that started
 *   on Claude Code stays there; one that started on Strands leaves it only when Strands is no longer
 *   available, and then starts a fresh session on Claude Code.
 *   credential: what the task itself asked for; a run asked to use the subscription stays on Claude Code.
 */
export function chooseHarness(i: {
  skill?: string;
  mode?: string;
  setting: HarnessSetting;
  hasKey: boolean;
  route: { provider: PaidProvider | null; backup?: boolean };
  credential?: "subscription" | "api";
  pinned?: HarnessName;
}): HarnessChoice {
  if (i.setting.harness !== "strands") return { harness: "claude-code" };
  if (!inScope(i.skill, i.mode)) return { harness: "claude-code", why: "out-of-scope" };
  if (i.credential === "subscription") return { harness: "claude-code", why: "subscription" };
  const e = effective(i.setting, i.hasKey, i.route);
  if (e === "nokey" || e === "nocredit") return { harness: "claude-code", why: e };
  if (i.pinned === "claude-code") return { harness: "claude-code", why: "pinned" };
  return { harness: "strands", model: i.setting.model };
}

// ---- the status file the Ops page reads -------------------------------------------------------

export interface CatalogueModel {
  id: string;
  name: string;
  /** USD per million tokens. */
  inPerM: number;
  outPerM: number;
  context: number | null;
}

export interface BenchRow {
  model: string;
  harness: HarnessName;
  truthPassRate: number | null;
  depthShare: number | null;
  judgeWinRate: number | null;
  medianCostUsd: number | null;
  runs: number;
  date: string;
}

export interface HarnessStatus {
  updatedAt: string;
  setting: { harness: HarnessName; model: string; source: "panel" | "env"; at: string | null };
  effective: HarnessEffective;
  openrouterKey: boolean;
  skills: string[];
  /** id: the inbox message the change came in, so the panel knows its own change has been read. */
  lastChange: { at: string; result: ChangeResult; id?: string } | null;
  models: CatalogueModel[];
  bench: BenchRow[];
}

interface CatalogueEntry {
  id: string;
  name?: string;
  context_length?: number;
  pricing?: { prompt?: string; completion?: string };
  supported_parameters?: string[];
}

/** The catalogue's models that take tools, cheapest output first. Pure, for the tests. */
export function toolModels(data: CatalogueEntry[]): CatalogueModel[] {
  const out: CatalogueModel[] = [];
  for (const e of data) {
    if (!e?.id || !e.supported_parameters?.includes("tools")) continue;
    const inPerM = Number(e.pricing?.prompt) * 1e6;
    const outPerM = Number(e.pricing?.completion) * 1e6;
    if (!Number.isFinite(inPerM) || !Number.isFinite(outPerM) || inPerM < 0 || outPerM < 0) continue;
    out.push({ id: e.id, name: (e.name ?? e.id).slice(0, 120), inPerM: round(inPerM), outPerM: round(outPerM), context: typeof e.context_length === "number" ? e.context_length : null });
  }
  return out.sort((a, b) => a.outPerM - b.outPerM || a.inPerM - b.inPerM || a.id.localeCompare(b.id));
}

const round = (n: number) => Math.round(n * 1000) / 1000;

let models: CatalogueModel[] = [];
let modelsAt = 0;

/** The tool-capable catalogue, fetched at most hourly; the last good list survives a failed fetch. */
export async function catalogue(get: typeof fetch = fetch, now = Date.now()): Promise<CatalogueModel[]> {
  if (models.length && now - modelsAt < 3_600_000) return models;
  try {
    const r = await get("https://openrouter.ai/api/v1/models");
    if (r.ok) {
      const next = toolModels(((await r.json()) as { data?: CatalogueEntry[] }).data ?? []);
      if (next.length) {
        models = next;
        modelsAt = now;
      }
    }
  } catch {
    /* keep the last list */
  }
  return models;
}

/** For tests. */
export function setCatalogue(m: CatalogueModel[], at = Date.now()): void {
  models = m;
  modelsAt = at;
}

let lastChange: HarnessStatus["lastChange"] = null;

/** The newest benchmark's rows, from research/<slug>/work/eval/bench/<date>/results.json (bench.ts). */
export function latestBench(dir: string): BenchRow[] {
  try {
    const dates = fs.readdirSync(dir).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    for (const d of dates.reverse()) {
      const f = path.join(dir, d, "results.json");
      if (!fs.existsSync(f)) continue;
      const j = JSON.parse(fs.readFileSync(f, "utf8")) as { rows?: BenchRow[] };
      return (j.rows ?? []).map((r) => ({ ...r, date: d }));
    }
  } catch {
    /* no benchmark yet */
  }
  return [];
}

export function writeHarnessStatus(o: { route: { provider: PaidProvider | null; backup?: boolean }; benchDir?: string; s?: Record<string, string> }): HarnessStatus {
  const s = o.s ?? settings();
  const setting = readSetting(s);
  const hasKey = !!s.OPENROUTER_API_KEY;
  const st: HarnessStatus = {
    updatedAt: new Date().toISOString(),
    setting: { harness: setting.harness, model: setting.model, source: setting.source, at: setting.at ?? null },
    effective: effective(setting, hasKey, o.route),
    openrouterKey: hasKey,
    skills: [...STRANDS_SKILLS].sort(),
    lastChange,
    models,
    bench: o.benchDir ? latestBench(o.benchDir) : [],
  };
  fs.mkdirSync(STATUS_DIR, { recursive: true });
  writeJson(HARNESS_STATUS(), st);
  return st;
}

/**
 * An approver's change from the panel. `approves` is the approver test for the sender's email
 * (approvers.ts). The model must be one the catalogue lists as taking tools. Returns the result,
 * which the status file carries so the panel can say what happened.
 */
export function applyChange(
  req: { harness?: unknown; model?: unknown },
  by: string,
  approves: (email: string) => boolean,
  s: Record<string, string> = settings(),
  id?: string,
): ChangeResult {
  const result = ((): ChangeResult => {
    if (!approves(by)) return "not-approver";
    if (req.harness !== "strands" && req.harness !== "claude-code") return "bad-request";
    const current = readSetting(s);
    const model = typeof req.model === "string" && req.model.trim() ? req.model.trim() : current.model;
    if (req.harness === "strands" && !s.OPENROUTER_API_KEY) return "no-key";
    if (model !== current.model && !models.some((m) => m.id === model)) return "unknown-model";
    writeSetting({ harness: req.harness, model, by, at: new Date().toISOString() });
    return "ok";
  })();
  lastChange = { at: new Date().toISOString(), result, ...(id ? { id } : {}) };
  return result;
}
