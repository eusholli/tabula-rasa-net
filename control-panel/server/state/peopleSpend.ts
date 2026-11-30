import fs from "node:fs";
import path from "node:path";
import { paths } from "@/server/paths";

// Spend by person, as the team runtime wrote it (control-panel/team/budget.ts). Read-only and for
// the operator's Ops page only: it names people by email, so no page of the user's reads it. The
// shape is copied, not imported, because the panel does not build the runtime.

export interface PersonSpend {
  /** An email, "slack:<id>", "schedule", or "unknown" for runs logged before the runtime recorded who asked. */
  who: string;
  today: number;
  week: number;
  runsToday: number;
  lastAt: string;
}

export interface PeopleSpend {
  updatedAt: string;
  dayStart: string;
  people: PersonSpend[];
}

/** Null when the runtime has not written the file yet. */
export function readPeopleSpend(): PeopleSpend | null {
  try {
    const f = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(paths.teamStatus, "people-spend.json"), "utf8")) as PeopleSpend;
    return f && Array.isArray(f.people) ? f : null;
  } catch {
    return null;
  }
}
