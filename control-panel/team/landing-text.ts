import { copy } from "./copy.ts";

/**
 * What an approval card says will happen, worded from the roster's publish mode.
 *
 * Under `publish: none` approved work is held in the team's own copy, and
 * nothing reaches GitHub's main until someone merges it on the Mac. Under
 * `publish: main` the same button pushes to main, and a site deployed from main
 * goes live from it. The approver decides on this text, so it describes the
 * mode the runtime is actually in, in the user's words (copy.ts).
 */

export type PublishMode = { publish: "none" | "main"; publishWebsite: "main" | "branch" };

const touchesSite = (files: string[]) => files.some((f) => f === "website" || f.startsWith("website/"));

/** The diff card's line about what Approve does. */
export function diffLanding(files: string[], mode: PublishMode): string {
  if (mode.publish !== "main") return copy.landingHeld;
  if (touchesSite(files) && mode.publishWebsite === "branch") return copy.landingReview;
  return copy.landingLive(touchesSite(files));
}

/** The request card's line about what happens to a findings-only run's changes. */
export function requestLanding(cls: string, mode: PublishMode): string {
  if (cls === "C") return "";
  if (mode.publish !== "main") return copy.requestLandsHeld;
  return copy.requestLandsLive(mode.publishWebsite === "branch");
}
