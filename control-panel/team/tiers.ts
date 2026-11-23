import { settings } from "./config.ts";

/**
 * Which model a step runs on. Two tiers, set here and nowhere else.
 *
 * The user's rule (2026-11-03): a step whose output the user reads, decides on,
 * or that carries judgment runs on the quality tier, so a team run matches a
 * local Claude Code session. A step with no judgment in it runs on the cheap
 * tier to save money. When it is unclear which a step is, it is quality.
 *
 * Cards and skills name no model. The runtime picks the tier from the skill and
 * mode. Only a trial (trial.ts) sets a model, and it may raise a run to quality but never lower it. .env can
 * move a tier to another model id (TEAM_MODEL_QUALITY, TEAM_EFFORT_QUALITY,
 * TEAM_MODEL_MECHANICAL, TEAM_EFFORT_MECHANICAL) without a code change.
 */

export type Tier = "quality" | "mechanical";

export interface ModelChoice {
  tier: Tier;
  model: string;
  effort: string;
}

const DEFAULTS: Record<Tier, { model: string; effort: string }> = {
  quality: { model: "claude-opus-5-5", effort: "medium" },
  mechanical: { model: "claude-haiku-5-5", effort: "low" },
};

/**
 * Skill runs with no judgment in them, as "skill" (every mode) or "skill:mode".
 * Everything not listed here is quality. Add to this list only when nothing the
 * step writes reaches the user as words or a decision.
 */
export const MECHANICAL_SKILLS = new Set<string>([
  "update-check", // dependency and drift digest; nothing user-facing
  "wiki:lint", // link and structure sweep over the wiki
]);

/**
 * Skill runs the Strands harness may take when the Admin page switches it on (harness-setting.ts), as
 * "skill" or "skill:mode". Public-web research only, chosen by the user on 2026-11-17: these read the
 * open web and write findings, where a cheaper model's depth can be measured (npm run bench) before
 * the list grows. Every other run stays on Claude Code.
 */
export const STRANDS_SKILLS = new Set<string>([
  "content-radar",
  "deep-research",
  "wiki:ingest",
  "web-measure:answers",
]);

export function modelFor(tier: Tier, env: Record<string, string> = settings()): ModelChoice {
  const key = tier.toUpperCase();
  return {
    tier,
    model: env[`TEAM_MODEL_${key}`] || DEFAULTS[tier].model,
    effort: env[`TEAM_EFFORT_${key}`] || DEFAULTS[tier].effort,
  };
}

/**
 * The tier for one run. `requested` is the model a trial asked
 * for (trial.ts): it may only raise a run to quality. A request for a cheaper model on
 * judgment work is ignored, because the quality floor is the user's rule.
 */
export function tierFor(skill: string | undefined, mode: string | undefined, requested?: string): Tier {
  if (requested && isQualityRequest(requested)) return "quality";
  if (!skill) return "quality";
  const m = mode?.trim().toLowerCase();
  if (MECHANICAL_SKILLS.has(skill)) return "mechanical";
  if (m && MECHANICAL_SKILLS.has(`${skill}:${m}`)) return "mechanical";
  return "quality";
}

function isQualityRequest(v: string): boolean {
  return /^(quality|opus|claude-opus|high|xhigh|max)/i.test(v.trim());
}

/** The model for a run of `skill` in `mode`, after the tier rule. */
export function modelForRun(skill: string | undefined, mode: string | undefined, requested?: string, env?: Record<string, string>): ModelChoice {
  return modelFor(tierFor(skill, mode, requested), env);
}
