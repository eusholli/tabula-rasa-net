import fs from "node:fs";
import { paths } from "../paths";

// The shared targets file is the single definition of "on track": the dashboard
// (seed + flag computation) and the performance skill both read it, so
// advice and display never diverge. A missing file means informational metrics
// only; the seed then falls back to the geo defaults below.
export interface TargetsFile {
  watchBand: number;
  targets: {
    key: string;
    label?: string;
    target: number;
    direction: "gte" | "lte";
    unit?: string;
  }[];
}

const FALLBACK_BANDS = { watchBand: 0.15 };

export function readTargetsFile(): TargetsFile {
  try {
    const raw = JSON.parse(fs.readFileSync(paths.kpiTargets, "utf8")) as Partial<TargetsFile>;
    return {
      watchBand: raw.watchBand ?? FALLBACK_BANDS.watchBand,
      targets: Array.isArray(raw.targets) ? (raw.targets as TargetsFile["targets"]) : [],
    };
  } catch {
    return { ...FALLBACK_BANDS, targets: [] };
  }
}
