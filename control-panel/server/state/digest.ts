import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// The end-of-day digest, as the team runtime wrote it at each reset (control-panel/team/digest.ts).
// Read-only and for the operator's Ops page only: it names people by email and lists repo paths.
// The shape is copied, not imported, because the panel does not build the runtime.

export interface DigestPerson {
  who: string;
  spent: number;
  runs: number;
  saves: number;
  files: string[];
  more: number;
  granted: number;
  refused: boolean;
  expired: boolean;
}

export interface Digest {
  day: string;
  timezone: string;
  from: string;
  to: string;
  spent: number;
  people: DigestPerson[];
}

/** Newest first; empty before the first reset. */
export function readDigests(): Digest[] {
  try {
    const f = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(paths.teamStatus, "digest.json"), "utf8")) as { digests?: Digest[] };
    return Array.isArray(f.digests) ? f.digests : [];
  } catch {
    return [];
  }
}
