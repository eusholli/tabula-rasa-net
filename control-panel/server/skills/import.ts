// The panel's only write path besides the seed: re-import repo artifacts into
// the metrics projection. Idempotent (the importer's file-signature gate skips
// unchanged artifacts), local, and free of LLM calls. Used by the CLI below, by
// POST /api/sync and by the Performance page on every read, so the panel is always
// current with whatever the sessions produced. The spec and strategy hygiene
// metrics went in the 2026-11 areas refactor; AI-answer citations, the outbound totals and
// the audience figures of the newest full week remain.
import { importGeoAuditArtifacts, importGrowthArtifacts, importPipelineArtifacts } from "./artifacts";

export function syncArtifacts(): { keys: string[]; skipped: boolean } {
  const geo = importGeoAuditArtifacts();
  const pipeline = importPipelineArtifacts();
  const growth = importGrowthArtifacts();
  return {
    keys: [...geo.keys, ...pipeline.keys, ...growth.keys],
    skipped: geo.skipped && pipeline.skipped && growth.skipped,
  };
}

// CLI: npm run import:artifacts
if (process.argv[1]?.endsWith("import.ts")) {
  const { keys, skipped } = syncArtifacts();
  console.log(
    skipped
      ? "[sync] artifacts unchanged since last import, nothing recorded"
      : keys.length > 0
        ? `[sync] recorded metric snapshots: ${keys.join(", ")}`
        : "[sync] no artifacts found, nothing recorded",
  );
}
