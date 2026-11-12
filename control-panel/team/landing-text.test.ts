import assert from "node:assert/strict";
import { diffLanding } from "./landing-text.ts";

const none = { publish: "none" as const, publishWebsite: "main" as const };
const main = { publish: "main" as const, publishWebsite: "main" as const };
const held = { publish: "main" as const, publishWebsite: "branch" as const };

assert.match(diffLanding(["strategy.md"], none), /Nothing is published, posted or sent/);
assert.match(diffLanding(["strategy.md"], main), /saves these changes\. Nothing is posted/);
assert.doesNotMatch(diffLanding(["strategy.md"], main), /website/);
assert.match(diffLanding(["website/src/app/page.tsx"], main), /go live/);
assert.match(diffLanding(["website/src/app/page.tsx"], held), /second look/);
for (const t of [diffLanding(["strategy.md"], main), diffLanding(["website/x"], held)]) assert.doesNotMatch(t, /branch|main|GitHub|merge/);


console.log("landing-text: all pass");
