import { spawnSkill } from "../runner";
import type { Adapter } from "./types";

const ALLOWED = new Set(["validate", "diff", "voices", "verify", "discover", "harvest"]);

// Wraps .cline/shared/scripts/gtm.py. A nonzero exit (e.g. the verify gate doing
// its job) marks the run failed with the digest preserved, never a silent pass.
export const gtmAdapter: Adapter = async ({ runId, params }) => {
  const command = String(params.command ?? "validate");
  if (!ALLOWED.has(command)) throw new Error(`gtm command not allowed: ${command}`);

  const args = ["run", ".cline/shared/scripts/gtm.py", command];
  if (command === "verify") {
    if (params.file) args.push("--file", String(params.file));
    if (params.links) args.push("--links");
  }
  if (command === "harvest") {
    args.push("--pages", String(params.pages ?? 5));
    args.push("--competitors", String(params.competitors ?? 4));
  }
  if (command === "discover") {
    args.push("--limit", String(params.limit ?? 10));
  }

  const { exitCode, digest } = await spawnSkill(runId, "uv", args);
  if (exitCode !== 0) {
    throw Object.assign(new Error(`gtm ${command} exited ${exitCode}`), { exitCode, digest });
  }
  return { digest, artifacts: [] };
};
