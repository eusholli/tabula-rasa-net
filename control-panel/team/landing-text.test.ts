import assert from "node:assert/strict";
import { diffLanding, requestLanding } from "./landing-text.ts";

const none = { publish: "none" as const, publishWebsite: "main" as const };
const main = { publish: "main" as const, publishWebsite: "main" as const };
const held = { publish: "main" as const, publishWebsite: "branch" as const };

assert.match(diffLanding(2, "team-approved", ["strategy.md"], none), /nothing reaches main until you merge/);
assert.match(diffLanding(2, "team-approved", ["strategy.md"], main), /merges 2 file\(s\) into main on GitHub/);
assert.doesNotMatch(diffLanding(2, "team-approved", ["strategy.md"], main), /nothing reaches main|website/);
assert.match(diffLanding(1, "team-approved", ["website/src/app/page.tsx"], main), /goes live/);
assert.match(diffLanding(1, "team-approved", ["website/src/app/page.tsx"], held), /review branch, not to main/);

assert.match(requestLanding("C", main), /their own card/);
assert.match(requestLanding("B", none), /nothing is published/);
assert.match(requestLanding("B", main), /merge into main on GitHub/);
assert.doesNotMatch(requestLanding("B", main), /nothing is published/);
assert.match(requestLanding("A", held), /review branch/);

console.log("landing-text: all pass");
