// The execution half of the control panel. The Next.js app enqueues runs; this
// worker dequeues them (single concurrency), streams events, parses artifacts.
// Run alongside `npm run dev`:  npm run worker
import { eq } from "drizzle-orm";
import { loadEnv } from "../env";

loadEnv();

import { settleAction } from "../state/actions";
import * as runsSvc from "../state/runs";
import { appendRunEvent } from "../state/runEvents";
import { db, schema } from "../db/client";
import { adapters } from "../skills/adapters";

const POLL_MS = 2000;
let stopping = false;
process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));

function adapterFor(skillId: string) {
  const skill = db.select().from(schema.skills).where(eq(schema.skills.id, skillId)).get();
  if (!skill || skill.adapter === "none") return undefined;
  return adapters[skill.adapter];
}

function settleLinkedAction(runId: number, ok: boolean) {
  const linked = db
    .select()
    .from(schema.actionItems)
    .where(eq(schema.actionItems.runId, runId))
    .get();
  if (linked && linked.status === "executing") settleAction(linked.id, ok, { runId });
}

function sweepStale() {
  for (const r of runsSvc.staleRunningRuns()) {
    runsSvc.markFailed(r.id, "worker restarted while run was active");
  }
}

async function tick() {
  if (runsSvc.anyRunning()) return;
  const run = runsSvc.nextQueuedRun();
  if (!run) return;

  const adapter = adapterFor(run.skillId);
  if (!adapter) {
    runsSvc.markBlocked(run.id, `no adapter for skill '${run.skillId}'`);
    settleLinkedAction(run.id, false);
    return;
  }

  runsSvc.markRunning(run.id);
  try {
    const out = await adapter({
      runId: run.id,
      params: (run.params as Record<string, unknown>) ?? {},
    });
    runsSvc.markCompleted(run.id, {
      exitCode: 0,
      digest: out.digest,
      artifacts: out.artifacts ?? [],
    });
    settleLinkedAction(run.id, true);
  } catch (err) {
    const e = err as Error & { exitCode?: number; digest?: string };
    appendRunEvent(run.id, `error: ${e.message}`, "error");
    runsSvc.markFailed(run.id, e.message, e.exitCode, e.digest);
    settleLinkedAction(run.id, false);
  }
}

async function main() {
  console.log(`[worker] polling every ${POLL_MS}ms (repo root: ${process.cwd()}/..)`);
  sweepStale();
  while (!stopping) {
    try {
      await tick();
    } catch (err) {
      console.error("[worker] tick error", err);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  console.log("[worker] stopped");
}

void main();
