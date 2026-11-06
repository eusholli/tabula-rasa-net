import { displayName } from "./reader-context.ts";

/**
 * Every fixed sentence the runtime says to the user, in one place.
 *
 * The user is the CEO and never sees the backend (their rule of 2026-11-02), so
 * nothing here names a file, a branch, a run id, a class, a route or a command.
 * copy.test.ts runs each one through the reader gate and fails on any leak, so a
 * template that leaks is a failing test rather than a model rewrite on every send.
 *
 * Agent text interpolated into these still goes through the gate at the Slack
 * exit (slack.ts); these functions only keep their own words clean.
 */

export const dn = (agent: string): string => displayName(agent);

/** "intel->content:content-writer" in words: who asks whom. */
export function routeWords(route: string): string {
  const m = route.match(/^([a-z0-9-]+)->([a-z0-9-]+)/);
  return m ? `${dn(m[1])} asking ${dn(m[2])}` : "this hand-off";
}

/** A task as a clause inside a sentence: no trailing stop, so the sentence's own stop is the only one. */
const clause = (task: string): string => task.trim().replace(/[.!\s]+$/, "");

export const copy = {
  // ---- acknowledgements in #hq and agent channels ----
  onIt: (agent: string, why?: string) => `*${dn(agent)}* is on it${why ? ` (${why})` : ""}. The answer comes back in this thread.`,
  followUp: (agent: string) => `*${dn(agent)}* has this thread and is on it.`,
  handedTo: (from: string, to: string, why: string) => `*${dn(from)}* handed this thread to *${dn(to)}*, because ${clause(why)}. The answer comes back here.`,
  askBeforeSaving: "If this changes a document, you will be asked before anything is saved.",
  renameTip: (example: string) => `To send a message to someone else on the team, start it with their name, for example "${example}: ...".`,
  switchedOff: (agent: string) => `${dn(agent)} is switched off at the moment, so nothing was started.`,
  restartNotAllowed: "Only the people allowed to approve work can restart the team.",
  restarting: (open: number) =>
    `Restarting now.${open ? ` ${open} piece${open === 1 ? "" : "s"} of work in progress stop${open === 1 ? "s" : ""} with it and save nothing. Ask again for anything you still want.` : ""}`,

  // ---- a run's own conversation ----
  working: "_Working on it._",
  // ---- a conversation in a thread (thread-session.ts) ----
  heldNotSaved: "These changes are held in this conversation and not saved yet. Say so here when you want them saved.",
  savedAgreed: "Saved, as you agreed.",
  saveWaiting: "Other work is being saved at this moment, so these changes are still held here. Say \"save\" again in a minute.",
  dropped: "Dropped. The changes from this conversation are gone, and nothing was saved.",
  nothingToDrop: "There is nothing unsaved in this conversation to drop.",
  returnedOnIt: (agent: string, title: string, v: number) =>
    `*${dn(agent)}* has your edited copy of "${title}" (version ${v}) and is reading your changes. The answer comes back in this thread.`,
  fileUnreadable: (name: string, why: "kind" | "converter" | "size" | "failed") =>
    why === "kind"
      ? `I can read Word files and plain text, but not "${name}". Send it as a Word file, or paste the text here.`
      : why === "size"
        ? `"${name}" is too large for me to read. Send a smaller file, or paste the part you changed.`
        : why === "converter"
          ? `I cannot open Word files here yet; the person who runs the team has been told. Paste the text here for now.`
          : `I could not open "${name}". Save it again as a Word file and send it once more.`,
  fromLibrary: (name: string, note?: string) => `You sent "${name}" from the document library${note ? `, with this note: "${note}"` : ""}.`,
  heldByOther: (agent: string) =>
    `*${dn(agent)}* is holding unsaved changes in this conversation. Say "save" or "drop" here first, or send the file as a new message.`,
  oneFileAtATime: "I read the first file only; send the others one at a time.",
  stillWorking: "It is still working on your last message, or waiting for your decision on its card. Say this again once that is done; to ask about the card, use its Ask button.",
  idleAsk: (agent: string) =>
    `The changes ${dn(agent)} made in this conversation two weeks ago are still not saved. Reply "save" to keep them or "drop" to throw them away.`,
  couldNotStart: (why: string) => `I could not start this: ${why}.`,
  notSetUp: "this part of the team is not set up for that yet",
  spendCapReached: "today's limit on extra spending is used up",
  usageLimit: "The team has used its plan allowance for now, so this paused. A message in #approvals asks whether to wait or to continue at extra cost.",
  stopped: (said: string) => `I stopped before finishing, and nothing was saved.${said ? `\n\n${said}` : ""}`,
  failed: "Something went wrong and nothing was saved. The details are in the team's log.",
  rejected: "Not saved, as you decided.",
  approvedSaved: (note?: string) => `Approved and saved.${note ? ` ${note}` : ""}`,
  approvedNotSaved: (why: string) => `Approved, but ${why}`,
  saved: "Saved.",
  savedForReview: "Saved for a second look before it goes live on the website.",
  clash: "it clashes with other work saved since it started, so nothing was saved. Ask again and it will start from the latest version.",
  notPublishedYet: "Saved. It goes live with the next approval.",
  clashOnPublish: "Saved, but it clashes with other recent changes, so it needs combining by hand before it goes live. The team carries on meanwhile.",
  reportHeadingDecisions: "*For you to confirm*",
  reportHeadingNext: "*Recommended next steps*",
  offeredDocument: (title: string, v: number, formats: string) => `Offered to the user on a card as ${formats}: "${title}", version ${v}. They download the format they want.`,
  couldNotSave: "it could not be saved.",
  nothingNew: "Nothing new to report.",

  // ---- the usage-limit pause ----
  pausedUntil: (when: string) => `:hourglass: Paused until ${when}. This picks up again then.`,
  cancelledAtLimit: "Cancelled. Nothing was saved.",

  // ---- hand-offs between agents ----
  handoffRefused: (from: string, to: string, task: string) =>
    `:no_entry: *${dn(from)}* suggested work for *${dn(to)}*: ${clause(task)}. It was not started: the team's limits on hand-offs stopped it.`,
  handoffStarted: (from: string, to: string, task: string) =>
    `:incoming_envelope: *${dn(from)}* passed work to *${dn(to)}*: ${clause(task)}. You have let ${dn(to)} take these without asking, so it has started. The answer comes here.`,
  handoffRejected: (from: string, to: string, expired: boolean) =>
    expired
      ? `:x: *${dn(from)}*'s suggestion for *${dn(to)}* was dropped: nobody decided within the time allowed. Nothing runs.`
      : `:hourglass: *${dn(from)}*'s suggestion for *${dn(to)}* is put off. Nothing runs now; the Head of Marketing raises it again in Monday's plan.`,
  handoffCouldNotStart: (from: string, to: string) => `:warning: *${dn(from)}*'s suggestion for *${dn(to)}* could not start. The details are in the team's log.`,

  // ---- trust, in words ----
  trustNotAllowed: "Only the people allowed to approve work can change this.",
  trustClearedAll: "Done. Every hand-off between agents asks you first again.",
  trustBadName: "I did not recognise that hand-off. Ask for the list with `routes`.",
  trustNotTrusted: (route: string) => `${routeWords(route)} already asks you first.`,
  trustRemoved: (route: string) => `Done. ${routeWords(route)} asks you first again.`,
  trustUnknown: (route: string) => `The team has no hand-off for ${routeWords(route)}, so there is nothing to change.`,
  trustAdded: (route: string) => `Done. ${routeWords(route)} now starts without asking you. Anything that publishes, sends or spends still comes to you.`,
  routesNone: "There are no hand-offs between agents set up.",
  routeRow: (route: string, trusted: boolean, today: number, cap: number) =>
    `${routeWords(route)}: ${trusted ? "starts without asking" : "asks you each time"}, ${today} of ${cap} today`,

  // ---- firing a scheduled job by hand ----
  jobUnknown: (name: string) => `There is no regular job called "${name}".`,
  jobNotAllowed: "Only the people allowed to approve work can start a regular job by hand.",
  jobStarted: (agent: string, inThread: boolean) => `Started *${dn(agent)}*. ${inThread ? "The result comes back in this thread." : "The result is posted in #hq."}`,

  // ---- cards ----
  onlyApprovers: "Only the people allowed to approve work can decide this.",
  restartedCard: "This stopped when the team restarted. Ask again if you still want it.",
  restartedCardNote: "Expired: the team restarted while this was open.",
  askHere: "Reply in this thread with your question. This stays open until you decide.",
  waitingOnYou: (where: string, what: string) => `:raised_hand: Waiting on your decision ${where}: ${what}`,
  /** A card's opening line: whose request it is, and on a card from the panel what they asked, since there is no thread to open. */
  cardOrigin: (who: string, onPanel: boolean, words?: string) =>
    `*Asked by* ${who}${onPanel ? " on the panel" : ""}${words?.trim() ? `: "${clause(words).slice(0, 400)}"` : ""}`,

  // ---- a conversation on the panel's Team page ----
  pendingOnPanel: (what: string) => `:raised_hand: Waiting for an approver to decide in Slack: ${what}. The answer comes back here.`,
  decidedOnPanel: (value: string) =>
    value === "expired"
      ? ":hourglass: Nobody decided in time, so it was turned down."
      : `:white_check_mark: An approver decided in Slack: ${value === "approve" || value === "trust" ? "go ahead" : value === "wait" ? "wait for the allowance to reset" : value === "api" ? "continue at extra cost" : value === "cancel" ? "cancel it" : "not now"}.`,
  pendingLostOnRestart: "The team restarted while this waited for a decision, so that decision will not come. Ask again if you still want it.",
  sentForApproval: "Only an approver can save these. I have asked one, and the changes stay held here until they decide.",
  saveCardTitle: (agent: string) => `${dn(agent)} was asked to save a conversation's changes`,
  saveCardBody: (summary: string, files: number) =>
    `${summary.trim().replace(/[.\s]*$/, ".")} ${files === 1 ? "One document changed" : `${files} documents changed`}. Approve saves exactly what the conversation held when they asked. Reject leaves the changes held there, unsaved.`,
  saveChangedSince: "The conversation changed after the save was asked for, so nothing was saved. Say save again to have what it holds now approved.",
  saveGone: "The changes this save was for are no longer held in the conversation, so nothing was saved.",
  saveNotApproved: "The save was turned down. The changes are still held here, unsaved.",
  slackOnlyCommand: "That is done in Slack, in #hq. Here you can ask the team anything, or ask for its status.",
  expired: (hours: number, cancelled: boolean) => `:hourglass: ${cancelled ? "Cancelled" : "Turned down"}: no decision within ${hours} hours.`,

  actionTitle: (agent: string, why: string) => `${dn(agent)} wants to: ${why}`,
  actionBody: (agent: string, why: string) =>
    `*${why}*\n_${dn(agent)}_ needs your go-ahead, because this spends money, sends, or posts outside the company. The work is paused until you decide.`,

  diffTitle: (agent: string, task: string) => `${dn(agent)} has changes ready for you: ${task}`,
  diffAsked: (agent: string, task: string, from?: string) => (from ? `*${dn(from)}* asked *${dn(agent)}* for this: ${task}` : `*${dn(agent)}* was asked: ${task}`),
  diffVerdict: (verdict: string, deciding: string) => [deciding && `*You are deciding:* ${deciding}`, verdict && `*Our check:* ${verdict}`].filter(Boolean).join("\n"),
  diffDocs: (names: string[]) => (names.length ? `*What changes:* ${names.join(", ")}` : ""),
  diffThread: ":thread: *Open the thread* for the full check, the summary and the documents. Reply there with any question and you get an answer from the changes; this stays open.",
  diffCheckHeading: "*What the check found*",
  diffSummaryHeading: "*Summary*",
  diffAskPrompt: 'Ask anything about this change by replying here, for example "what would a reader object to?" or "show me the claim with the weakest source". This waits for you.',

  fallbackTitle: (agent: string) => `${dn(agent)}: the plan's usage allowance is used up`,
  fallbackBody: (agent: string, task: string, when: string, runCap: number, dayLeft: number) =>
    `*The team has used its plan allowance for now*, so work is paused.\n_${dn(agent)}_ was on: ${task}\nThe allowance resets at ${when}.\nContinuing now costs extra: at most $${runCap.toFixed(2)} for this piece, with $${dayLeft.toFixed(2)} of today's limit left.`,

  requestTitle: (from: string, to: string, task: string) => `${dn(from)} suggests work for ${dn(to)}: ${task}`,
  requestBody: (from: string, to: string, task: string) => `*${dn(from)}* suggests that *${dn(to)}* does this:\n${task}`,
  requestPrompted: (doc: string) => `*Prompted by:* ${doc}`,
  requestButtons: (from: string, to: string, needsCard: boolean, landing: string, trustable = true) =>
    `*Do it* starts it. ${needsCard ? "Anything it changes comes back to you before it is saved." : landing} ` +
    (trustable
      ? `*Do it, and stop asking* also lets ${dn(to)} take ${dn(from)}'s suggestions without asking you from now on; anything that publishes, sends or spends still comes to you. `
      : "") +
    `*Not now* keeps it for the Head of Marketing to raise again in Monday's plan.`,

  // ---- what Approve does, by publish mode ----
  landingHeld: "*Approve* saves these changes. Nothing is published, posted or sent. *Reject* throws them away.",
  landingReview: "*Approve* sends these website changes for a second look before they go live. Nothing is posted or sent. *Reject* throws them away.",
  landingLive: (site: boolean) => `*Approve* saves these changes${site ? ", and the website changes go live" : ""}. Nothing is posted or sent. *Reject* throws them away.`,
  requestLandsHeld: "Its findings are saved without asking you again; nothing is published or sent.",
  requestLandsLive: (review: boolean) =>
    `Its findings are saved without asking you again${review ? "; a website change goes for a second look first" : "; a website change goes live"}. Nothing is posted or sent.`,

  // ---- files ----
  docCard: (title: string, v?: number) => `:page_facing_up: *${title}*${v ? `, version ${v}` : ""}`,
  docCardHint: "Tap the format you want and it is sent here. Nothing downloads until you do.",
  docCardFallback: (title: string) => `"${title}" is ready.`,
  docSent: (formats: string, user: string) => `${formats} sent to <@${user}>`,
  docNotKept: "That version was not kept, so it cannot be sent. The latest kept version is in your document library.",
  docGone: "That file is no longer available here. Ask for the document again and it will be offered afresh.",
  uploadFailed: (name: string) => `I could not attach "${name}", so here it is as text:`,
  uploadFailedBinary: (name: string) => `I could not attach "${name}". It is in the document library.`,
};
