import path from "node:path";
import { COMPANY_WEBSITE, REPO_ROOT, SLUG, paths } from "../../paths";
import { spawnSkill } from "../runner";
import type { Adapter } from "./types";

// Re-extracts the brand kit from a live URL into research/<slug>/brand-kit/.
export const brandKitAdapter: Adapter = async ({ runId, params }) => {
  const url = String(params.url ?? COMPANY_WEBSITE);
  const relOut = path.relative(REPO_ROOT, paths.brandKit);
  const args = [
    "run",
    ".cline/skills/brand-kit/extract_brand.py",
    "--url",
    url,
    "--slug",
    SLUG,
    "--out",
    relOut,
  ];
  if (params.planOnly) args.push("--plan-only");

  const { exitCode, digest } = await spawnSkill(runId, "uv", args);
  if (exitCode !== 0) {
    throw Object.assign(new Error(`extract_brand exited ${exitCode}`), { exitCode, digest });
  }
  return { digest, artifacts: [relOut] };
};
