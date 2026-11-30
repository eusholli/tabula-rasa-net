import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Approvers listed by email, by Slack member id, or both; how each surface matches them; and the
 * rule that a list which is not empty never opens the gate to everyone.
 *
 *   npm test
 */

process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-approvers-"));
const a = await import("./approvers.ts");
const people = await import("./people.ts");
const { isApprover } = await import("./identity.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const none = () => undefined;

// Nothing resolved yet: an email entry matches a panel login, and nobody on Slack.
const byEmail = ["CEO@Example.com"];
check("email entry: panel login matches, case aside", a.approvesEmail(byEmail, "ceo@example.com", none));
check("email entry: another login does not", !a.approvesEmail(byEmail, "colleague@example.com", none));
check("email entry unresolved: no Slack member approves (fails closed)", !a.approvesSlack(byEmail, "U1", none, none));
check("empty list: anyone, on either surface", a.approvesSlack([], "U9", none, none) && a.approvesEmail([], "x@y.z", none));
check("empty login never matches a list", !a.approvesEmail(byEmail, "  ", none));

// Resolution records the pair, and Slack then matches by id.
const lookups: string[] = [];
const missing = await a.resolveApprovers(["ceo@example.com", "typo@example.com", "U7"], async (email) => {
  lookups.push(email);
  return email === "ceo@example.com" ? "U1" : undefined;
});
check("resolve: only email entries are looked up", lookups.join() === "ceo@example.com,typo@example.com", lookups.join());
check("resolve: the unknown email is reported", missing.join() === "typo@example.com", missing.join());
check("resolve: the pair is cached both ways", people.idOf("CEO@example.com") === "U1" && people.emailOf("U1") === "ceo@example.com");
check("email entry resolved: that Slack member approves", a.approvesSlack(byEmail, "U1"));
check("email entry resolved: another member does not", !a.approvesSlack(byEmail, "U2"));
check("a lookup that throws counts as missing", (await a.resolveApprovers(["x@example.com"], async () => { throw new Error("no scope"); })).join() === "x@example.com");

// Mixed lists, and id entries as before.
const mixed = ["ceo@example.com", "U7"];
check("mixed: id entry approves on Slack", a.approvesSlack(mixed, "U7"));
check("mixed: email entry approves on Slack once resolved", a.approvesSlack(mixed, "U1"));
check("id entry: panel login matches its Slack email", a.approvesEmail(["U1"], "Ceo@example.com"));
check("id entry with no known email matches no login", !a.approvesEmail(["U7"], "ceo@example.com", none));
check("approverIds: ids and resolved emails, no repeats", a.approverIds(["ceo@example.com", "U1", "typo@example.com", "U7"]).join() === "U1,U7");
check("approverEmails: emails and known id emails", a.approverEmails(["CEO@example.com", "U1", "U7"]).join() === "ceo@example.com");

// The identity wrapper agrees with the helper.
check("isApprover: slack member through an email entry", isApprover({ surface: "slack", slackId: "U1" }, byEmail));
check("isApprover: web login through an email entry", isApprover({ surface: "web", email: "ceo@example.com" }, byEmail));
check("isApprover: a schedule never", !isApprover({ surface: "schedule" }, []));

console.log(failed ? `approvers: ${failed} failed` : "approvers: all pass");
process.exit(failed ? 1 : 0);
