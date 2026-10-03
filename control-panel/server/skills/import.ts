// The panel's only write path besides the seed: re-import repo artifacts into
// the metrics projection. Idempotent (the importer's file-signature gate skips
// unchanged artifacts), local, and free of LLM calls. Used by the CLI below and
// by POST /api/sync; the dashboard route also calls it on every read so the
// panel is always current with whatever the Cline sessions produced.
import {
  importGeoAuditArtifacts,
  importPipelineArtifacts,
  importSpecHealthArtifacts,
} from "./artifacts";

export function syncArtifacts(): { keys: string[]; skipped: boolean } {
  const geo = importGeoAuditArtifacts();
  const spec = importSpecHealthArtifacts();
  const pipeline = importPipelineArtifacts();
  return {
    keys: [...geo.keys, ...spec.keys, ...pipeline.keys],
    skipped: geo.skipped && spec.skipped && pipeline.skipped,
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
