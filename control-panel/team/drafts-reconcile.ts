import { reconcileDrafts } from "./drafts.ts";

/**
 * Settles every library draft whose work has ended, as the runtime does at start and hourly.
 *
 *   npm run docs:reconcile -- --dry-run    print what would change, change nothing
 *   npm run docs:reconcile                 apply it
 *
 * The runtime is the library's only writer, so run the apply form with the runtime stopped, or
 * let the runtime's own start do it.
 */
const dryRun = process.argv.includes("--dry-run");
const out = await reconcileDrafts(dryRun);
if (!out.length) console.log("No draft has outlived its work.");
for (const x of out) console.log(`${dryRun ? "would mark" : "marked"} ${x.status.padEnd(8)} ${x.title} (${x.id} v${x.v})`);
