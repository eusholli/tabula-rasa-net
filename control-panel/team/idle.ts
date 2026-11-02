import { liveRunIds } from "./state.ts";

/**
 * Exit 0 when no run is live, 1 when one is, so the server's sync script restarts
 * the team only between runs. A run waiting on a card counts as live.
 *
 *   npm run --silent idle
 */
const live = liveRunIds();
console.log(live.size ? `${live.size} live: ${[...live].join(", ")}` : "idle");
process.exit(live.size ? 1 : 0);
