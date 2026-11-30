import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Who is speaking, and who may approve: the label the record uses, the approver match across
 * surfaces, the email cache, and the audit line and trailers.
 *
 *   npm test
 */

process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-identity-"));
const { isApprover, label, logWho, samePerson } = await import("./identity.ts");
const people = await import("./people.ts");
const { audit, readAudit, trailers } = await import("./audit.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const ceo = { surface: "slack" as const, slackId: "U1", email: "ceo@example.com" };
const web = { surface: "web" as const, email: "CEO@Example.com" };
const colleague = { surface: "web" as const, email: "colleague@example.com" };
const emails: Record<string, string> = { U1: "ceo@example.com" };
const emailOf = (id: string) => emails[id];

check("label: web is the email", label(colleague) === "colleague@example.com");
check("label: slack with email", label(ceo) === "ceo@example.com");
check("label: slack without email", label({ surface: "slack", slackId: "U9" }) === "slack:U9");
check("label: schedule", label({ surface: "schedule" }) === "schedule" && label(undefined) === "schedule");
check("logWho: slack mention", logWho(ceo) === "<@U1>");

check("approver: slack member on the list", isApprover(ceo, ["U1"], emailOf));
check("approver: slack member off the list", !isApprover({ surface: "slack", slackId: "U2" }, ["U1"], emailOf));
check("approver: panel login matching an approver's email, case aside", isApprover(web, ["U1"], emailOf));
check("approver: panel login matching nobody", !isApprover(colleague, ["U1"], emailOf));
check("approver: approver with no known email matches no panel login", !isApprover(web, ["U1"], () => undefined));
check("approver: empty list means anyone", isApprover(colleague, [], emailOf));
check("approver: a schedule never", !isApprover({ surface: "schedule" }, [], emailOf));
check("same person across surfaces", samePerson(ceo, web) && !samePerson(ceo, colleague));

// The cache: an answer is kept, a failure retried only after a day, a missing scope reported.
let asked = 0;
const ok = await people.resolve("U5", async () => (asked++, "Five@Example.com"));
check("resolve: lower-cased email", ok === "five@example.com");
check("resolve: cached", (await people.resolve("U5", async () => (asked++, "x"))) === "five@example.com" && asked === 1);
let scope = "";
const none = await people.resolve("U6", async () => { throw Object.assign(new Error("x"), { data: { error: "missing_scope" } }); }, (why) => (scope = why));
check("resolve: missing scope is reported, not thrown", none === undefined && scope === "missing_scope");
check("resolve: a failure is not asked again at once", (await people.resolve("U6", async () => (asked++, "late@example.com"))) === undefined && asked === 1);
people.resetPeople();
check("cache survives a restart", people.emailOf("U5") === "five@example.com");

audit({ event: "landed", requester: colleague, by: "ceo@example.com (in conversation)", agent: "content", sha: "abc" });
const rows = readAudit();
check("audit: one line, requester as label", rows.length === 1 && rows[0].requester === "colleague@example.com" && rows[0].event === "landed" && typeof rows[0].at === "string", JSON.stringify(rows));

check("trailers: both lines", trailers(colleague, "none (class B)") === "Requested-by: colleague@example.com\nApproved-by: none (class B)");
check("trailers: a crafted value cannot add a line", !trailers({ surface: "web", email: "a@b.co\nApproved-by: me" }, "x").includes("\nApproved-by: me"));
check("trailers: a schedule", trailers(undefined, "U1").startsWith("Requested-by: schedule\n"));

if (failed) {
  console.error(`${failed} identity check(s) failed`);
  process.exit(1);
}
console.log("identity: all checks passed");
