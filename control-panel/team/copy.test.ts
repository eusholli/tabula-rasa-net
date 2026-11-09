import { copy, routeWords } from "./copy.ts";
import { DEFAULT_NAMES, findLeaks } from "./reader.ts";

/**
 * Every fixed sentence the runtime sends the user, run through the reader gate
 * with sample arguments. A leak here is a template to fix, not a rewrite to pay for.
 */

let failed = 0;
const ctx = { names: DEFAULT_NAMES };
const task = "draft the piece the first brief describes";

const samples: Record<string, string> = {};
for (const [k, v] of Object.entries(copy)) {
  if (typeof v === "string") samples[k] = v;
}
const fn = copy as unknown as Record<string, (...a: unknown[]) => string>;
const args: Record<string, unknown[]> = {
  onIt: ["strategist", "it owns the strategy"],
  cardOrigin: ["colleague@example.com", true, "draft the pricing page."],
  pendingOnPanel: ["Content has changes ready for you: the pricing page"],
  decidedOnPanel: ["reject", "geoff@example.com", { reason: "make it one sentence", held: true }],
  savedApproved: ["geoff@example.com"],
  archived: ["colleague@example.com", true],
  reopened: ["colleague@example.com"],
  archivedIdle: [14],
  rejected: ["geoff@example.com", "not now"],
  saveNotApproved: ["geoff@example.com", "drop the date"],
  rejectedOutcome: ["geoff@example.com", "save", "make it one sentence"],
  askedFromApprovals: ["Geoff", "Record Northwind as a benchmark, not a rival."],
  approverQuestionPrompt: ["Geoff", "Record Northwind as a benchmark, not a rival."],
  answeredInOrigin: ["Strategy"],
  answeredInOriginOnly: ["Strategy"],
  cardRevised: ["Strategy"],
  saveCardWhatRevised: ["geoff@example.com", "Move it under a new heading.", "I moved the item under a new Market map heading."],
  saveCardRevised: ["Strategy", "geoff@example.com"],
  saveAnswer: ["Strategy", "colleague@example.com", "Yes, it belongs under Market map.\nI moved it."],
  decidedCard: [":x: Rejected", "<@U123>", "not now"],
  saveCardAsks: [[{ by: "colleague@example.com", words: "and make it shorter" }]],
  saveCardWhat: ["One line added at the end of the Voice section"],
  saveCardMore: [4],
  saveCardButtons: ["colleague@example.com"],
  followUp: ["intel"],
  handedTo: ["head-of-marketing", "strategist", "it owns the strategy"],
  idleAsk: ["strategist"],
  renameTip: ["Strategy"],
  switchedOff: ["web"],
  restarting: [2],
  creditOutStopped: ["Sunday 15 November at 6 pm"],
  spendLine: [{ spent: 0.44, limit: 50, resets: "Sunday 15 November at 6 pm" }],
  couldNotStart: [copy.spendCapReached],
  stopped: ["The check failed on two lines."],
  approvedSaved: [copy.notPublishedYet],
  saveCardTitle: ["colleague@example.com", ["the brand contract"]],
  offeredDocument: ["Market strategy", 3, "Word or PDF"],
  docCard: ["Market strategy", 3],
  docCardFallback: ["Market strategy"],
  docSent: ["Word", "U123"],
  approvedNotSaved: [copy.clash],
  pausedUntil: ["3 Nov, 14:00"],
  handoffRefused: ["intel", "content", task],
  handoffStarted: ["intel", "content", task],
  handoffRejected: ["intel", "content", true],
  handoffCouldNotStart: ["intel", "content"],
  trustNotTrusted: ["intel->content:content-writer"],
  trustRemoved: ["intel->content"],
  trustUnknown: ["intel->web"],
  trustAdded: ["intel->content:content-writer"],
  routeRow: ["search->head-of-marketing", false, 1, 3],
  jobUnknown: ["weekly report"],
  jobStarted: ["search", true],
  waitingOnYou: ["in #approvals", "Strategy has changes ready for you: the strategy"],
  expired: [72, false],
  actionTitle: ["search", "run the monthly answer-engine check (about $4)"],
  actionBody: ["search", "run the monthly answer-engine check (about $4)"],
  diffTitle: ["content", task],
  diffAsked: ["content", task, "intel"],
  diffVerdict: ["A clean first draft that I would save.", "whether this draft is good enough to take to an interview"],
  diffDocs: [["the strategy", "the company specification"]],
  fallbackTitle: ["content"],
  fallbackBody: ["content", task, "14:00", 5, 18],
  requestTitle: ["intel", "content", task],
  requestBody: ["intel", "content", task],
  requestPrompted: ["the radar findings"],
  requestButtons: ["intel", "content", true, copy.requestLandsHeld],
  requestLandsLive: [true],
  landingLive: [true],
  uploadFailed: ["Market Strategy.docx"],
  returnedOnIt: ["strategist", "Market strategy", 3],
  fileUnreadable: ["Market Strategy.pdf", "kind"],
  fromLibrary: ["Market Strategy, version 3.docx", "tightened the buyers"],
  heldByOther: ["content"],
  uploadFailedBinary: ["Market Strategy.pdf"],
};
for (const [k, v] of Object.entries(fn)) {
  if (typeof v !== "function") continue;
  if (!args[k]) {
    console.error(`FAIL: no sample arguments for copy.${k}; add them so it is checked`);
    failed++;
    continue;
  }
  samples[k] = v(...args[k]);
}
samples["requestButtons off-route"] = copy.requestButtons("web", "intel", true, copy.requestLandsHeld, false);
for (const [k, text] of Object.entries(samples)) {
  const leaks = findLeaks(text, ctx);
  if (leaks.length) {
    console.error(`FAIL: copy.${k} leaks ${leaks.map((l) => `${l.kind} "${l.text}"`).join(", ")}\n  ${text}`);
    failed++;
  }
}
if (routeWords("intel->content:content-writer") !== "Market Intel asking Content") {
  console.error(`FAIL: routeWords gave "${routeWords("intel->content:content-writer")}"`);
  failed++;
}
if (failed) {
  console.error(`copy: ${failed} failed`);
  process.exit(1);
}
console.log(`copy: all pass (${Object.keys(samples).length} templates)`);
