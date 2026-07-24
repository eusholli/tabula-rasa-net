// CLI: npm run import:artifacts
// Imports existing research artifacts into the metrics table without executing
// anything. Safe to re-run: metrics is append-only, latest-per-key wins.
import { importGeoAuditArtifacts } from "./artifacts";

const { keys } = importGeoAuditArtifacts(null);
console.log(
  keys.length > 0
    ? `[import] recorded metric snapshots: ${keys.join(", ")}`
    : "[import] no geo-audit artifacts found, nothing recorded",
);
