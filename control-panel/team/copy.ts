import { displayName } from "./reader-context.ts";

/** "a", "a and b", "a, b and c". */
function list(xs: string[]): string {
  return xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
}

/** A reason an approver gave, as its own sentence. */
function because(reason?: string): string {
  return reason?.trim() ? ` Reason: "${reason.trim().slice(0, 500)}".` : "";
}

/** Dollars as a person says them: "$10", "$8.10". */
export function money(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? `$${r}` : `$${r.toFixed(2)}`;
}

/** A timezone as a place: "America/Los_Angeles" is "Los Angeles". */
export function placeOf(tz: string): string {
  return (tz.split("/").at(-1) ?? tz).replace(/_/g, " ");
}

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
  /** A save someone else approved: the requester is told who. */
  savedApproved: (by: string) => `Saved: approved by ${by}.`,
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
  stillWorking: "It is still working on your last message. Say this again once it has finished.",
  /** A reply that arrived while a turn runs: kept and taken next, never dropped. */
  queuedReply: "It is still working on your last message. Yours is queued, and it takes it up as soon as that is done.",
  /** A reply to work whose card waits: it goes to the agent as a change, and the card follows. */
  revisingOnCard: (agent: string) => `${dn(agent)} is on it. The card is withdrawn while the changes are revised, and a new card follows here when the work is done.`,
  /** A reply meant to revise the waiting changes could not reach the agent: it is queued as an ordinary message instead. */
  reviseFailed: "That did not reach the agent as a change to the waiting card. Your message is queued and will be taken up as soon as the agent is free. The card stays as it was until then.",
  /** "Save it" while the agent is still revising: there is nothing final to approve yet. */
  waitForRevision: (agent: string) => `${dn(agent)} is still revising these changes. A new card follows when the work is done; approve that one.`,
  /** A Slack button pressed on a card that is being revised. */
  cardBeingRevised: "This change is being revised. A new version of the card follows when the work is done, and that is the one to decide.",
  /** On the card in #approvals while the agent revises it: the buttons are gone until the new version is up. */
  cardRevising: (by: string) => `:hourglass_flowing_sand: Being revised after a request from ${by}. The buttons come back on the new version once the work is done.`,
  /** An approver's "save it" decided the waiting card. */
  approvedInThread: "Approved. Saving it now.",
  /** Someone who is not an approver said "save it" while a card waits. */
  onlyApproverSaves: "Only an approver can save these changes. They wait for an approver's decision; anything you want changed first, say here and the team will revise them.",
  idleAsk: (agent: string) =>
    `The changes ${dn(agent)} made in this conversation two weeks ago are still not saved. Reply "save" to keep them or "drop" to throw them away.`,
  couldNotStart: (why: string) => `I could not start this: ${why}.`,
  notSetUp: "this part of the team is not set up for that yet",
  extraSpendingOut: "the money set aside for extra work is used up until it resets",
  creditOutStopped: (when: string) =>
    `I stopped before finishing, and nothing was saved: the money set aside for extra work ran out partway. It resets ${when}; ask again then, or ask the person who runs the team to raise the limit.`,
  spendLine: (o: { spent: number; limit: number | null; resets: string; backup?: boolean }) =>
    o.backup
      ? `Extra spending: OpenRouter's credit for this period is used up, so the Anthropic key pays as backup. OpenRouter resets ${o.resets}.`
      : `Extra spending this period: $${o.spent.toFixed(2)}${o.limit !== null ? ` of $${o.limit}` : ""}, resets ${o.resets}.`,
  usageLimit: "The team has used its plan allowance for now, so this paused. A message in #approvals asks whether to wait or to continue at extra cost.",
  stopped: (said: string) => `I stopped before finishing, and nothing was saved.${said ? `\n\n${said}` : ""}`,
  failed: "Something went wrong and nothing was saved. The details are in the team's log.",
  rejected: (by: string, reason?: string) => (by === "expiry" ? "Not saved: nobody decided in time." : `Not saved: turned down by ${by}.${because(reason)}`),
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
  alreadyOffered: (title: string, v: number) => `"${title}", version ${v}, is already on a card earlier in this conversation and its text has not changed, so no new card was sent. Point the user to that card if they ask for it.`,
  couldNotSave: "it could not be saved.",
  nothingNew: "Nothing new to report.",

  // ---- the usage-limit pause ----
  pausedUntil: (when: string) => `:hourglass: Paused until ${when}. This picks up again then.`,
  cancelledAtLimit: "Cancelled. Nothing was saved.",

  // ---- hand-offs between agents ----
  handoffCouldNotStart: (from: string, to: string) => `:warning: *${dn(from)}* could not hand this thread to *${dn(to)}*. The details are in the team's log.`,

  // ---- firing a scheduled job by hand ----
  jobUnknown: (name: string) => `There is no regular job called "${name}".`,
  jobNotAllowed: "Only the people allowed to approve work can start a regular job by hand.",
  jobStarted: (agent: string, inThread: boolean) => `Started *${dn(agent)}*. ${inThread ? "The result comes back in this thread." : "The result is posted in #hq."}`,

  // ---- daily budgets (agent-team.md, "Budgets"); the conversation lines are the agreed wording of 2026-11-18 ----
  /** Row 2: once a day, under the answer that crossed 80% of the budget. */
  budgetNear: (spent: number, limit: number) =>
    `You have used most of today's budget (${money(spent)} of ${money(limit)}). Work stops for the day at ${money(limit)} unless an approver adds more.`,
  /** Row 7: the turn that found the budget used up. */
  budgetReached: (limit: number) =>
    `You have used today's budget (${money(limit)}). I have asked an approver for more. Your message is kept and runs as soon as they agree. Your held changes are safe; you can still say save it or drop.`,
  /** Row 8. */
  budgetGranted: (by: string, amount: number) => `${by} added ${money(amount)} for today.`,
  /** Row 9: the place is the roster's timezone. */
  budgetRefused: (by: string, place: string, reason?: string) =>
    `${by} did not add budget today. You can carry on tomorrow from 00:00 (${place}). Your conversation and held changes are kept.${because(reason)}`,
  /** Row 10. */
  budgetAsking: "Today's budget is used up and an approver is already deciding.",
  budgetSaidNo: "Today's budget is used up and an approver said no more today.",
  /** Row 11. */
  budgetExpired: "Nobody answered the request for more budget today. Your budget is back from 00:00.",
  /** Row 12: the paid key's own credit, which no budget can raise. */
  teamMoneyOut: "The team's spending is used up for now, for everyone. This is not your budget.",
  budgetCardTitle: (who: string) => `${who} has used today's budget and asks for more`,
  budgetCardBody: (agent: string, spent: number, limit: number) =>
    `Spent today: *${money(spent)}* of ${money(limit)}, working with *${dn(agent)}*. A grant lasts until midnight, and the message waiting runs as soon as you add more.`,
  budgetButtons: { grant5: "+$5", grant10: "+$10", double: "Double today's budget", custom: "Custom amount…", refuse: "Refuse", reason: "Refuse with reason…" },
  budgetGrantedCard: (amount: number) => `:white_check_mark: Granted ${money(amount)}`,
  budgetExpiredCard: "Expired at reset.",
  budgetGrantedOnPanel: (by: string, amount: number) => `:white_check_mark: Granted ${money(amount)} by ${by} on the panel`,
  budgetNotYourOwn: "Another approver decides your own request for more budget.",
  budgetRefuseTitle: "Refuse",
  budgetRefuseLabel: "Why no more today?",
  budgetAmountTitle: "Custom amount",
  budgetAmountSubmit: "Grant",
  budgetAmountLabel: "Dollars to add for today",
  budgetAmountHint: "Lasts until midnight. For example 15 or 7.50.",
  budgetAmountBad: (max: number) => `A number of dollars above 0 and up to ${max}, such as 15 or 7.50.`,
  /** #team-log, once a day, when scheduled jobs reach the team's own budget. */
  teamBudgetOut: (spent: number, limit: number, place: string) =>
    `:hourglass: Scheduled jobs have used the team's budget for today (${money(spent)} of ${money(limit)}). The rest wait for midnight (${place}); an approver can add more on the Admin page.`,

  // ---- cards ----
  onlyApprovers: "Only the people allowed to approve work can decide this.",
  restartedCard: "This stopped when the team restarted. Ask again if you still want it.",
  restartedCardNote: "Expired: the team restarted while this was open.",
  /** Under a question the team asked: the person need not pick one of the answers offered. */
  askOwnWords: "Or reply in this thread in your own words.",
  /** Under a question that takes several answers. */
  askChooseAny: "Choose all that apply.",
  /** The button that sends every answer in a form of questions. */
  askSend: "Send answers",
  /** A Send pressed with a question still unanswered, shown only to the person who pressed it. */
  askAnswerEvery: (missing: string[]) => (missing.length ? `Choose an answer for ${missing.map((m) => `"${m}"`).join(", ")}, then press Send answers again.` : "Choose your answers, then press Send answers again."),
  /** A tap on a question the team has since replaced with a newer one. */
  askClosed: "This question was replaced by a newer one below. Answer that one, or reply in the thread in your own words.",
  askHere: 'Reply in this thread with your question, for example "what would a reader object to?" or "does this change anything else?". This stays open until you decide.',
  waitingOnYou: (where: string, what: string) => `:raised_hand: Waiting on your decision ${where}: ${what}`,
  /** A card's opening line: whose request it is, and on a card from the panel what they asked, since there is no thread to open. */
  cardOrigin: (who: string, onPanel: boolean, words?: string) =>
    `*Asked by* ${who}${onPanel ? " on the panel" : ""}${words?.trim() ? `: "${clause(words).slice(0, 400)}"` : ""}`,
  reasonButton: "Reject with reason…",
  reasonTitle: "Reject",
  reasonLabel: "Why rejected?",
  reasonHint: "Optional. It is passed to the person who asked, in their conversation.",
  reasonSubmit: "Reject",
  /** The card after a decision, in #approvals. */
  decidedCard: (label: string, who: string, reason?: string) => `${label} by ${who}${reason?.trim() ? `. Reason: "${reason.trim().slice(0, 500)}"` : ""}`,

  // ---- a conversation on the panel's Team page ----
  /** Row 5. An approver decides here or in Slack, whichever comes first. */
  pendingOnPanel: (what: string) => `Waiting for an approver: ${what.trim().replace(/[.:]$/, "")}.`,
  /** Row 6: what was decided, by whom, and, for a held save, where the changes are. */
  decidedOnPanel: (value: string, by: string, o: { reason?: string; hours?: number; held?: boolean } = {}) => {
    const held = o.held ? " It is still held here; say drop to discard it." : "";
    if (value === "expired") return `:hourglass: Nobody decided within ${o.hours ?? 72} hours, so it was turned down.${o.held ? " The changes are still held here." : ""}`;
    if (value === "approve") return `:white_check_mark: Approved by ${by}.`;
    if (value === "wait") return `:hourglass: ${by} chose to wait for the allowance to reset.`;
    if (value === "api") return `:credit_card: ${by} chose to continue at extra cost.`;
    if (value === "cancel") return `:x: Cancelled by ${by}.`;
    const why = o.reason?.trim() ? `: ${o.reason.trim().slice(0, 500).replace(/[.]$/, "")}` : "";
    return `:x: ${by} did not approve this change${why}.${held}`;
  },
  /** The Slack card's line for a decision made on the panel: "Approved by ana@x.com on the panel". */
  decidedOnThePanel: (email: string) => `${email} on the panel`,
  archived: (by: string, held: boolean) =>
    held
      ? `Archived by ${by}, with its changes still held and not saved. Anyone can reopen it, and a reply here reopens it too.`
      : `Archived by ${by}. Anyone can reopen it, and a reply here reopens it too.`,
  reopened: (by: string) => `Reopened by ${by}.`,
  /** The closing line when a conversation has nothing left open: no change held, no draft, no decision waiting. */
  allDone: (saved: boolean, gone: string[] = []) =>
    saved
      ? "All done. What this conversation made is saved, and nothing here waits on you."
      : `All done. Nothing from this conversation was saved, and nothing here waits on you.${gone.length ? ` ${gone.length === 1 ? "The draft" : "The drafts"} it offered left the library: ${gone.join(", ")}.` : ""}`,
  archivedIdle: (days: number) => `Archived after ${days} days with nothing said and nothing waiting. Anyone can reopen it, and a reply here reopens it too.`,
  cardWithdrawn: (email: string) => `Withdrawn: ${email} deleted the panel conversation this card came from, so the change it asked for was not saved.`,
  deleteNotAllowed: "Only the person who started this conversation, or an approver, can delete it.",
  deleteBusy: "The team is working here, so this conversation cannot be deleted now.",
  archiveBusy: "The team is still working here, so this conversation stays open. Archive it once the answer is in.",
  archiveWaiting: "This conversation waits for an approver's decision, so it stays open until that decision comes.",
  archiveAfterSave: "Saving the changes first. The conversation is archived once they are saved, which may wait for an approver.",
  archiveNotSaved: "The changes were not saved, so this conversation stays open with them held.",
  pendingLostOnRestart: "The team restarted while this waited for a decision, so that decision will not come. Ask again if you still want it.",
  sentForApproval: "Only an approver can save this change, so I have asked one. The changes stay held here until they decide.",
  saveWaitingApproved: "other work kept being saved, so the change is still held here. Say \"save\" to send it to an approver again.",
  approvedRetrying: "Approved. Other work is being saved at this moment, so this change saves by itself in a minute.",
  approvedPartNotSplit: "the approved change could not be saved apart from the other changes held here, so nothing was saved. Say \"save\" to save everything held, or ask for the card again.",
  heldBesideCard: "These changes are held here and not saved. The save card waiting in #approvals does not cover them: say \"save\" to save them.",
  othersStillHeld: "Your other changes here are still held. Say \"save\" to save them.",
  cardCoversIt: "Everything held here is already on the save card waiting for an approver. Nothing more is needed.",
  saveBesideCardFailed: "These changes could not be saved apart from the ones waiting on the save card, so everything is still held here. Say \"save\" again, or wait for the approver.",
  savedCardWaits: (names: string) => `Saved everything except the change to ${names}, which still waits for an approver on the save card.`,
  savedPartHeld: (names: string) => `Saved everything except the change to ${names}. That change needs an approver, so it is held here until one decides.`,
  /** The save card's title: who asks, and what they want saved. */
  saveCardTitle: (who: string, docs: string[]) =>
    `${who} asks to save ${docs.length === 1 ? `a change to ${docs[0]}` : docs.length ? `changes to ${list(docs)}` : "a conversation's changes"}`,
  /** The requests after the first that changed what is held; the first is the card's opening line. */
  saveCardAsks: (later: { by: string; words: string }[]) =>
    later.length ? `*Then asked:*\n${later.map((a) => `• ${a.by}: "${clause(a.words).slice(0, 300)}"`).join("\n")}` : "",
  saveCardWhat: (summary: string) => `*What changes:* ${summary.trim().replace(/[.\s]*$/, ".")}`,
  saveCardMore: (n: number) => `…and ${n} more changed line${n === 1 ? "" : "s"}, in the thread.`,
  saveCardButtons: (who: string) =>
    `*Approve* saves exactly this. *Reject* saves nothing; the change stays held in ${who}'s conversation. *Ask* answers your questions in the thread first.`,
  saveDiffHeading: "*The full change:*",
  saveNoLines: "_No changed lines are left to show._",
  revisedBy: (by: string) => `*Revised in ${by}'s conversation.*`,
  revisedAfter: (by: string, words: string) => `*Revised after ${by} asked:* "${clause(words).slice(0, 300)}"`,
  heldOnCard: "These changes wait on the save card in #approvals, which now shows them. Nothing more is needed here.",
  revisionNotOnCard: (why: string) =>
    `This change did not pass its checks (${why}), so the save card in #approvals still holds the earlier version. Fix it here and the card follows.`,
  compacted: "This conversation had grown long, so I condensed what came before into a summary. Earlier detail may need repeating if you refer back to it.",
  saveWaitingNote:
    "A save of this conversation's changes already waits on an approver's card. Any change you make now updates that card, so never ask the user to say save again; say the card shows the change.",
  revisionNoBranch: "the conversation holds no changes",
  saveChangedSince: "The conversation changed after the save was asked for, so nothing was saved. Say save again to have what it holds now approved.",
  saveGone: "The changes this save was for are no longer held in the conversation, so nothing was saved.",
  saveNotApproved: (by: string, reason?: string) =>
    `${by === "expiry" ? "Nobody decided on the save in time, so it was turned down." : `The save was turned down by ${by}.${because(reason)}`} The changes are still held here, unsaved.`,
  slackOnlyCommand: "That is done in Slack, in #hq. Here you can ask the team anything, or ask for its status.",
  expired: (hours: number, cancelled: boolean) => `:hourglass: ${cancelled ? "Cancelled" : "Turned down"}: no decision within ${hours} hours.`,
  /** What the agent is told when its work is turned down: an outcome, never an instruction. */
  rejectedOutcome: (by: string, what: "save" | "changes", reason?: string) =>
    `${by === "expiry" ? "Nobody decided in time, so the approval card" : by} turned down ${what === "save" ? "the save, so the changes are still held and unsaved" : "your changes, so nothing was saved"}.${reason?.trim() ? ` The reason they gave: "${reason.trim().slice(0, 500)}". Do not act on it unless the user asks you to.` : ""}`,

  actionTitle: (agent: string, why: string) => `${dn(agent)} wants to: ${why}`,
  actionBody: (agent: string, why: string) =>
    `*${why}*\n_${dn(agent)}_ needs your go-ahead, because this spends money, sends, or posts outside the company. The work is paused until you decide.`,

  diffTitle: (agent: string, task: string) => `${dn(agent)} has changes ready for you: ${task}`,
  diffAsked: (agent: string, task: string) => `*${dn(agent)}* was asked: ${task}`,
  diffVerdict: (verdict: string, deciding: string) => [deciding && `*You are deciding:* ${deciding}`, verdict && `*Our check:* ${verdict}`].filter(Boolean).join("\n"),
  diffDocs: (names: string[]) => (names.length ? `*What changes:* ${names.join(", ")}` : ""),
  diffThread: ":thread: *Open the thread* for the check, the summary and the documents. Reply there with a question or a change you want: it goes to the agent that made this, in the conversation it came from, and the card holds the latest.",
  diffCheckHeading: "*What the check found*",
  /** An approver's question from a card's thread, shown in the conversation the work came from. */
  askedFromApprovals: (who: string, question: string) => `_${who} asked about this change from #approvals:_\n> ${question.trim().replace(/\n/g, "\n> ")}`,
  /** What the agent that made a change is told when an approver asks about it from the card. */
  approverQuestionPrompt: (who: string, question: string) =>
    [
      `${who}, who decides the change you made in this run, asked this from the approval card: "${question.trim()}"`,
      "Answer them directly, in plain words. If they asked for a change, or stated a direction, make it in the files now: their words are the decision, and you may raise one line of concern, not a debate.",
      "Keep their agreed wording verbatim. Your reply is posted in the conversation the work came from and in the card's thread, and the card then decides the latest version.",
    ].join("\n"),
  /** In the card's thread, when a reply in the conversation the work came from revised it. */
  repliedInOrigin: (who: string, words: string) => `_${who} replied in the conversation this came from:_\n> ${words.trim().replace(/\n/g, "\n> ")}`,
  /** What the agent is told when the person replies in the conversation while its changes wait on a card. */
  threadRevisionPrompt: (who: string, words: string) =>
    [
      `${who} replied in the conversation while your changes wait for a decision on their approval card: "${words.trim()}"`,
      "Treat this as the next step of the same piece of work, not a new task. If they asked for more work or a change, do it now in the same files, so the card they approve holds the finished version; if it needs a paid search or deep research, offer it with request_external as you would anyway. If they asked a question, answer it.",
      "Do not call save_changes: Approve on the card saves the latest version. Keep their agreed wording verbatim. Reply in plain words; your reply is posted in the conversation.",
    ].join("\n"),
  /** In the card's thread, above the agent's answer, when the answer also went to the originating conversation. */
  answeredInOrigin: (agent: string) => `_${agent} answered in the conversation this came from, so whoever started it sees it too:_`,
  answeredInOriginOnly: (agent: string) => `_${agent} answered in the conversation this came from, so whoever started it sees the question and the answer there._`,
  askFailed: "The agent could not answer that just now. Ask again, or decide on the card as it stands.",
  /** On the card itself, above the buttons, once the change was revised after a question. */
  cardRevised: (agent: string) => `:pencil2: ${agent} revised this change. The card shows it as it stands now, and Approve saves that.`,
  diffSummaryHeading: "*Summary*",

  fallbackTitle: (agent: string) => `${dn(agent)}: the plan's usage allowance is used up`,
  fallbackBody: (agent: string, task: string, when: string, runCap: number) =>
    `*The team has used its plan allowance for now*, so work is paused.\n_${dn(agent)}_ was on: ${task}\nThe allowance resets at ${when}.\nContinuing now costs extra: at most $${runCap.toFixed(2)} for this piece.`,

  // ---- what Approve does, by publish mode ----
  landingHeld: "*Approve* saves these changes. Nothing is published, posted or sent. *Reject* throws them away.",
  landingReview: "*Approve* sends these website changes for a second look before they go live. Nothing is posted or sent. *Reject* throws them away.",
  landingLive: (site: boolean) => `*Approve* saves these changes${site ? ", and the website changes go live" : ""}. Nothing is posted or sent. *Reject* throws them away.`,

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
