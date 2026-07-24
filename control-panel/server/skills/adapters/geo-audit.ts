import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, paths } from "../../paths";
import { importGeoAuditArtifacts } from "../artifacts";
import { spawnSkill } from "../runner";
import type { Adapter } from "./types";

// Modes: "plan" (zero API cost, prints the call matrix), "live" (spends LLM API
// budget, gated act_high upstream), "summarize" (trend reader over past runs).
// Sweep modes need --matrix: default is the staged smoke matrix for plan and the
// frozen 40-call spine for live; params.matrix overrides (repo-relative path).
export const geoAuditAdapter: Adapter = async ({ runId, params }) => {
  const mode = (params.mode as string) ?? "plan";
  const maxCalls = Math.min(Math.max(Number(params.maxCalls) || 6, 1), 40);
  const relReport = path.relative(REPO_ROOT, paths.citationReport);

  const args = ["run", ".cline/skills/geo-audit/run_audit.py", "--output", relReport];
  if (mode === "summarize") {
    args.push("--summarize");
  } else {
    const staged = `research/${paths.slug}/work/geo-audit`;
    const fallback = mode === "plan" ? `${staged}/matrix-smoke.json` : `${staged}/matrix.json`;
    const matrix = (params.matrix as string) ?? fallback;
    if (!fs.existsSync(path.join(REPO_ROOT, matrix))) {
      throw new Error(
        `query matrix not found: ${matrix}. Stage one under ${staged}/ first (see the geo-audit SKILL.md).`,
      );
    }
    args.push("--matrix", matrix);
    if (mode === "plan") args.push("--plan-only");
    args.push("--max-calls", String(maxCalls));
  }

  const { exitCode, digest } = await spawnSkill(runId, "uv", args);
  if (exitCode !== 0) {
    throw Object.assign(new Error(`run_audit exited ${exitCode}`), { exitCode, digest });
  }
  if (mode !== "plan") importGeoAuditArtifacts(runId);
  return { digest, artifacts: mode === "plan" ? [] : [relReport] };
};
