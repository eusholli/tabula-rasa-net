import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The end-of-day digest (digest.ts): who spent what, what saved, grants and refusals. npm test. */

process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-digest-"));

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

async function main(): Promise<void> {
  const D = await import("./digest.ts");
  const B = await import("./budget.ts");
  const LA = "America/Los_Angeles";
  B.setTimezone(LA);
  // 18 November 2026 in Los Angeles: 08:00Z to 08:00Z the next day.
  check("a day's key names its start", D.startOfKey("2026-11-18", LA) === Date.UTC(2026, 10, 18, 8), new Date(D.startOfKey("2026-11-18", LA)).toISOString());
  check("in Tokyo too", D.startOfKey("2026-11-18", "Asia/Tokyo") === Date.UTC(2026, 10, 17, 15));
  check("and across the clock change", D.startOfKey("2026-03-08", LA) === Date.UTC(2026, 2, 8, 8));

  const at = (h: number) => new Date(Date.UTC(2026, 10, 18, 8 + h)).toISOString();
  const run = (runId: string, requester: string, costUsd: number, h: number) => ({ runId, agent: "content", class: "C" as const, task: "", credential: "subscription" as const, status: "finished" as const, costUsd, requester, at: at(h) });
  const runs = [
    run("r1", "cy@x.com", 4, 1),
    run("r1", "cy@x.com", 6, 1.1), // the same run's later line: its cost counts once, at the highest
    run("r2", "Cy@x.com", 5, 3), // a mixed-case profile email is the same person
    run("r3", "schedule", 2, 2),
    run("r4", "dee@x.com", 1, 26), // the next day
    run("r5", "dee@x.com", 1.5, -1), // the day before
  ];
  const audit = [
    { at: at(2), event: "landed", requester: "cy@x.com", sha: "aaa" },
    { at: at(4), event: "landed", requester: "cy@x.com", sha: "bbb" },
    { at: at(5), event: "landed", requester: "schedule", sha: "ccc" },
    { at: at(30), event: "landed", requester: "dee@x.com", sha: "ddd" },
    { at: at(3), event: "saved", requester: "cy@x.com" },
  ];
  const files: Record<string, string[]> = { aaa: ["research/a.md", "research/b.md"], bbb: ["research/b.md", "research/c.md"], ccc: ["research/radar.md"] };
  const state = {
    day: "2026-11-18",
    grants: { "cy@x.com": 10 },
    asks: {
      "dee@x.com": { id: "q1", status: "refused" as const, at: at(5), spent: 11, limit: 10, kept: [] },
      "eve@x.com": { id: "q2", status: "open" as const, at: at(6), spent: 10, limit: 10, kept: [] },
    },
    warned: [],
  };
  const d = await D.buildDigest(state, runs, audit, async (sha) => files[sha] ?? [], LA);
  const cy = d.people.find((p) => p.who === "cy@x.com");
  check("spend counts the day only, each run once", cy?.spent === 11 && cy.runs === 2, JSON.stringify(cy));
  check("saves and the files they changed", cy?.saves === 2 && cy.files.join() === "research/a.md,research/b.md,research/c.md", JSON.stringify(cy));
  check("grants come from the day's state", cy?.granted === 10);
  check("a refusal and an unanswered request", d.people.find((p) => p.who === "dee@x.com")?.refused === true && d.people.find((p) => p.who === "eve@x.com")?.expired === true);
  check("dee's runs on other days are left out", d.people.find((p) => p.who === "dee@x.com")?.spent === 0);
  check("scheduled jobs come last", d.people.at(-1)?.who === "schedule" && d.people.at(-1)?.saves === 1);
  check("the total", d.spent === 13, String(d.spent));
  const text = D.digestText(d);
  check("the post names the day and the place", text.startsWith(":ledger: The team's day, 2026-11-18 (Los Angeles): $13.00, 3 people."), text);
  check("a person's line", text.includes("• cy@x.com: $11.00 over 2 runs; 2 saves: `research/a.md`, `research/b.md`, `research/c.md`; granted $10.00"), text);
  check("the schedule's line", text.includes("• scheduled jobs: $2.00 over 1 run; 1 save: `research/radar.md`"), text);
  check("no em dash", !text.includes("—"));

  const many = Object.fromEntries([["zzz", Array.from({ length: 11 }, (_, i) => `f${String(i).padStart(2, "0")}.md`)]]);
  const big = await D.buildDigest({ ...state, grants: {}, asks: {} }, [], [{ at: at(1), event: "landed", requester: "cy@x.com", sha: "zzz" }], async (s) => many[s] ?? [], LA);
  check("a long file list is cut, and counted", big.people[0].files.length === 8 && big.people[0].more === 3 && D.digestText(big).includes("and 3 more"));
  const empty = await D.buildDigest({ day: "2026-11-18", grants: {}, asks: {}, warned: [] }, [], [], async () => [], LA);
  check("a quiet day says so", D.digestText(empty).endsWith("No runs and no saves."), D.digestText(empty));

  check("a day is kept once", D.keepDigest(d) && !D.keepDigest(d));
  check("the file holds it", D.readDigests().digests[0]?.day === "2026-11-18");

  fs.rmSync(process.env.TEAM_DATA_DIR!, { recursive: true, force: true });
  if (failed) {
    console.error(`${failed} digest check(s) failed`);
    process.exit(1);
  }
  console.log("digest: all checks passed");
}

void main();
