/**
 * What an approval card says will happen, worded from the roster's publish mode.
 *
 * Under `publish: none` the approved branch is a holding place, and nothing
 * reaches main until someone merges it on the Mac. Under `publish: main` the
 * same button pushes to GitHub's main, and a site deployed from main goes live
 * from it. The approver decides on this text, so it has to describe the mode
 * the runtime is actually in.
 */

export type PublishMode = { publish: "none" | "main"; publishWebsite: "main" | "branch" };

const touchesSite = (files: string[]) => files.some((f) => f === "website" || f.startsWith("website/"));

/** The diff card's line about what Approve does. */
export function diffLanding(n: number, landsOn: string, files: string[], mode: PublishMode): string {
  if (mode.publish !== "main") {
    return `*Approve* commits ${n} file(s) to \`${landsOn}\`. Nothing is published, posted or sent, and nothing reaches main until you merge that branch. *Reject* discards them.`;
  }
  if (touchesSite(files) && mode.publishWebsite === "branch") {
    return `*Approve* sends ${n} file(s) to GitHub as a review branch, not to main, because they change the website. Nothing is posted or sent. *Reject* discards them.`;
  }
  const site = touchesSite(files) ? " They change the website, which goes live if it deploys from main." : "";
  return `*Approve* merges ${n} file(s) into main on GitHub.${site} Nothing is posted or sent. *Reject* discards them.`;
}

/** The request card's line about what happens to a Class A or B run's changes. */
export function requestLanding(cls: string, mode: PublishMode): string {
  if (cls === "C") return "Its changes come back to you as their own card before anything lands.";
  if (mode.publish !== "main") {
    return `As Class ${cls} its changes land on the approved branch without a further card; nothing is published or sent.`;
  }
  const site = mode.publishWebsite === "branch"
    ? " A website change goes to GitHub as a review branch instead."
    : " A website change goes live if the site deploys from main.";
  return `As Class ${cls} its changes merge into main on GitHub without a further card.${site} Nothing is posted or sent.`;
}
