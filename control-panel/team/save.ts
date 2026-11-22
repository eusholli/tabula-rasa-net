import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import * as G from "./git.ts";

/**
 * What save_changes checks before a conversation's changes are saved: verify
 * on every changed document the skills gate (AGENTS.md invariant 2). A failing
 * check goes back to the model to fix, in the same turn, and nothing saves
 * until it passes. The user agreeing in the thread is the approval; the gate
 * is not something their agreement waives.
 */

const exec = promisify(execFile);

/** The documents the skills run `verify --file` on before they call a draft done. */
export function isGated(rel: string): boolean {
  if (!/\.md$/i.test(rel)) return false;
  if (rel === "company.md" || rel === "company_specification.md" || rel === "strategy.md") return true;
  if (/^research\/[^/]+\/(company|intel|strategy|spec|brand-kit|campaigns|cmo|battlecards)\/.+\.md$/.test(rel)) return !/\/work\//.test(rel);
  if (/^research\/content\/[^/]+\/[^/]+\.md$/.test(rel)) return true;
  return false;
}

export type VerifyRunner = (cwd: string, rel: string) => Promise<{ ok: boolean; output: string }>;

// --record writes the advisory notes into the saved document's frontmatter, so the reviewer
// reads them in the diff (verify-rules.md, "Act-now warnings and advisory notes"). A worktree
// cut before gtm.py had the flag gets the plain gate rather than a failure argparse invented.
export const runVerify: VerifyRunner = async (cwd, rel) => {
  const once = async (record: boolean) => {
    try {
      const args = [".cline/shared/scripts/gtm.py", "verify", "--file", rel, ...(record ? ["--record"] : [])];
      const { stdout, stderr } = await exec("uv", ["run", ...args], { cwd, timeout: 180_000, maxBuffer: 8 * 1024 * 1024 });
      return { ok: true, output: `${stdout}${stderr}` };
    } catch (e) {
      const err = e as { stdout?: string; stderr?: string; message: string };
      return { ok: false, output: `${err.stdout ?? ""}${err.stderr ?? ""}`.trim() || err.message };
    }
  };
  const r = await once(true);
  return !r.ok && /unrecognized arguments: --record/.test(r.output) ? once(false) : r;
};

/** Every file this conversation would save: held from earlier turns, plus what this turn has written. */
export async function pendingChanges(repo: string, approved: string, wt: G.Worktree, owned: (rel: string) => boolean): Promise<string[]> {
  const held = await G.changedSince(repo, approved, wt.base);
  const now = await G.changedPaths(wt.dir, wt.linked);
  return [...new Set([...held, ...now])].filter(owned);
}

/** Runs verify on the gated documents among `files`; resolves to the failures, empty when all pass. */
export async function verifyChanged(cwd: string, files: string[], run: VerifyRunner = runVerify): Promise<{ file: string; output: string }[]> {
  const failed: { file: string; output: string }[] = [];
  for (const f of files.filter(isGated)) {
    if (!fs.existsSync(path.join(cwd, f))) continue;
    const r = await run(cwd, f);
    if (!r.ok) failed.push({ file: f, output: r.output.slice(-3000) });
  }
  return failed;
}
