# The agent team: roles, autonomy, and the rules that stop agents fighting

Loaded by the team runtime (`control-panel/team/`) and by anyone adding an agent card under `.cline/agents/`. `marketing-loop.md` is the cycle; this file is
who runs which part of it without a person starting the session, and what they must stop and ask.

## Why this exists, and what it reverses

Until 2026-10-31 no skill ran unless a person started a session. On 2026-10-31 the user adopted a
team of agents that run Class A and Class B work on a schedule and bring Class C work to Slack for
approval. That reverses the no-cron doctrine in `.cline/skills/README.md` and the 2026-08-08
decision against scheduled report generation, for runs made by the team runtime only. Both texts
stay where they are as history, each with a dated note pointing here.

The doctrine that a person decides is unchanged. What moved is who starts the session: a schedule or
a person can now start one, and the decision of record still waits for the user.

## The roster

The user is the CEO of the team. They set what we are testing, which `company` writes into
`company.md`'s "What we are testing now", and they approve every Class C action. Each agent below has a card in
`.cline/agents/<role>.md` naming the skills it may load, the artifacts it owns, what it does at each class, and its KPIs, on
the skeleton in `.cline/agents/README.md`. Since the 2026-11 areas refactor there is one agent per area, and no two own a path that
nests inside the other's (`roster.test.ts` fails on any overlap).

| Agent | Skills it runs | Owns (single writer) |
|---|---|---|
| `company` | `company` | `company.md`, `company/` (the ledgers' hygiene, the decision log, decks) |
| `intel` | `wiki`, `content-radar`, `deep-research` | `wiki/`, `intel/` (market map, competitors, battlecards, `radar/`), `deep-research/` |
| `brand` | `brand-kit` | `brand-kit/`, `website/src/app/globals.css` (a change request under `site_repo`) |
| `web` | `website-builder`, `web-measure` | the repo-root `website/` (less `globals.css`); `research/{slug}/website/` (decision records and briefs), `site-ops/`, `geo-audit/`, `site-audit/` |
| `campaigns` | `campaigns`, `social-ops`, `comms`, `lifecycle`, `outbound` | `campaigns/`, `social-ops/`, `comms/`, `lifecycle/`, `gtm-os/`, `paid-media/`, `enablement/` |
| `content` | `content`, `video` | `research/content/`, `authors/`, `video/` |
| `performance` | `performance` | `kpi-targets.json`, `reports/` |
| `ops` | `review`, `update-check` | nothing |

`enablement` is the one parked card: it keeps its file, owns nothing at run time, is never
enabled, and its work reaches `campaigns`. The cards the areas refactor retired are gone from disk:
`strategist` (now `company`), `search` (now `web`), and `head-of-marketing`, `social`, `comms` and
`demand` (now `campaigns`). A scheduled job, thread, roster line or Slack channel that names one
reaches its successor (`RETIRED` and `activeAgent` in `control-panel/team/roster.ts`), so the old
channels keep working. Un-parking `enablement` is a card edit and a roster line, on the user's word.

On 2026-11-22, in the areas refactor, the user also retired the coordination layer: the task
queue (`cmo/queue.json`) and the agent-to-agent suggestions are gone, and a run's next steps are
recommendations the user reads. Campaigns own the schedule; the Friday review and the daily brief
are the `performance` agent's jobs.

Paths are under `research/<slug>/` unless they name a repo-root file. The Source and Assumption
Ledgers stay shared registers: any agent appends with `gtm.py ledger-add`, and only `company`
edits existing rows. Two runs that start together both see the same highest ID, so both write the
next one. At landing the runtime gives the later run's new rows the next free IDs after what
landed first, moves that run's own tags to match, and maps a row whose source already landed onto
the existing row (`control-panel/team/registers.ts`). The landed note names every ID it moved.

## Autonomy: the three classes, mapped to Slack

The classes are the ones `marketing-loop.md` already defines. The team runtime adds only where each
one lands.

| Class | Runs when | What reaches Slack |
|---|---|---|
| A, mechanical | on its schedule, or when the user starts it | its report, and one line in `#team-log`. A competitor harvest is free and needs no card; a paid search, deep research or the geo-audit spine is offered and needs an approval card first (runtime-contract.md, "Search: free first") |
| B, delegable | on its schedule, or when the user starts it | its report, and a line in `#team-log` with the full summary in its thread. It lands on `team-approved` without a card, never on `main`, except under `publish: main`, where it is pushed to `main` like any landing |
| C, human-gated | only after the user presses Approve | its report, and an approval card in `#approvals` with a short check (verify, and what changed by document) and a card per changed document in its thread, offering Word, PDF or both. A reply in the card's thread goes to the agent that made the change |

On 2026-11-18 the user chose free-first search. The run logs from 15 to 17 November showed 23 of
142 runs asking for a paid harvest, and 21 of those declined, though only the search API queries
in `discover` cost money; fetching pages is free. A run now takes the free pass first (its own web
search, then `harvest` in the shell) and offers the paid search only when that pass is thin.

No run is silent. On 2026-11-01 the user chose to see what a scheduled job finds as if they had
asked for it, so every run's closing message, and every stop, failure, conflict or rejection, goes to
a place the user reads: the thread they asked in, and for a scheduled job a new post in `#hq`
headed by the agent and the job. A reply under that post goes to the same agent. A card waits in
`#approvals`, and the conversation links to it. A run that found nothing new says so in one line.

A question or a direction typed under a Class C card goes to the agent that made the change, not
to a read-only answerer (decided 2026-11-09, after an approver was told to "pass the instruction to
the strategist"). The runtime resumes that run's session in its still-open worktree, posts the
question, attributed, in the conversation the work came from (Slack or the panel), and posts the
agent's answer there and in the card's thread. Whoever started the flow, a colleague for example, sees
it continue where they are. The approver's words are the decision, so a change they ask for is made
then. The agent commits it, the check runs again, and the card says it holds a revision. Approve
lands the latest. A save card, raised when someone who cannot approve says "save it", works the same
way: the question becomes a turn of that conversation, with its session and tools. On both cards a
revision rewrites the parts that describe the change (the check's verdict and documents, or what
changes and its lines), adds a line naming what caused it, and keeps one note that the card shows
the change as it stands, so a card never shows one change while Approve does another. A save card
follows any turn that changes its own files while it waits, or a protected file it did not show,
the requester's own edits included; a routine edit to another file leaves it alone. The
revision is verified and checked against what is approved first; one that fails verify leaves the
card on the earlier version, and the conversation is told so. The check beside the card reports verify and lists what changed, by
document. It never restates the agent's position, so the agent's own summary is the one account of
the substance.

A reply in the conversation itself, while its change waits on a Class C card, takes the same path
(decided 2026-11-24, after a user asked for a deeper search under a finished report and the reply was
turned away until they approved a version they meant to replace). The agent is told it is the next
step of the same work, revises in the same run, and the card holds the latest, so one Approve saves
the finished piece and no throwaway version lands. An approver's "save it" or "approve" there, as the
whole message, is the card's Approve; anyone else's is told only an approver can save it. While the
card waits the panel shows it waiting, not the agent at work.

While a reply or a question revises it, a card cannot be decided anywhere (decided 2026-11-24, after a
user could press Approve on a version the agent was still changing). Its buttons go in #approvals and on
the panel, a press or a "save it" is told a new card follows, and the panel shows the agent at work.
When the work is done the card comes back with its buttons, as a new line below the agent's answer,
and the panel draws each card on its latest line, so what was said after it reads below it. A revision
that cannot reach the agent tells the person and queues their reply as an ordinary turn; it is never
only logged. A reply that arrives while a turn is
running is never turned away: it is queued, and the replies are taken together as the next turn once
the thread is free (`team/inbound.ts`).
`#team-log` stays the ordered record, one line per step.

### Two layers: what the machine keeps and what the user reads

From 2026-11-02 the user, the CEO, works only through Slack and the panel and never sees the system
behind them. Their rule, verbatim: "The design rule is that the user does not understand anything
about the backend system and does not have direct access to anything generated there." So every
run keeps two layers apart. The machine layer is unchanged: gated markdown, `[S#]` tags, plan codes,
ledgers, `verify`. The reader layer is every word and file that leaves the box, and it names no
path, command, branch, run id, class, plan code, source tag or agent id.

- A run closes with the `report` tool (headline, summary, decisions to confirm, next steps,
  documents), and the runtime renders it. Free text is the fallback for a run that does not call it.
- A run sends a document with `publish_document`: the runtime writes a reader copy
  (`gtm.py render-refs --export`), converts it to Word and PDF with pandoc and typst, records the
  version in `control-panel/data/documents/`, and posts a card in the thread with a button per
  format, each showing its size. Only the format the user taps is uploaded, so a reader on a phone
  pays for what they need. A finished PDF a run built itself goes into the library as it is, one
  file per version and no reader pass, hashed by its bytes (`isFinishedPdf` in `team/documents.ts`);
  any other non-markdown file is held in the outbox, which prunes after 30 days, and never reaches
  the library. The card reads the library when tapped, so it works after a restart; it
  has no expiry and no approver check, and a version the user rejected is never sent. A model
  never rewords a document. The same words under the same title keep their version number, and a
  version already on a card in the conversation is not sent there again; on the Team page an
  earlier card for a document folds into one line once a newer one arrives. An offer of a generated
  `X.reader.md` is recorded as `X.md`, the saved document it came from (decided 2026-11-24, after
  an approved report's reader copy was never saved, so every version of it was rejected and its
  cards answered "not found").
- A library version stays a draft only while the work that made it is undecided: its run is live,
  or a thread it was made or offered in holds unsaved changes. When that work ends it is settled
  (`control-panel/team/drafts.ts`): agreed if its source as saved on the approved branch matches,
  rejected and hidden otherwise. The run's end, a drop, a Delete and an hourly sweep all settle;
  `npm run docs:reconcile -- --dry-run` prints what the sweep would change. A trial exports to its
  own eval directory, so its drafts never reach the library.
- Every message to the user passes the reader gate (`control-panel/team/reader.ts`): fixed rules
  first, then one quality-tier rewrite if a leak survives, then stripping. It never blocks a message.
  The runtime's own sentences live in `control-panel/team/copy.ts`, and `copy.test.ts` fails on any
  template that leaks.
- A card says what changes in the world. The exact command an action card runs, and the run id,
  cost, branch and file list of a diff card, go to `#team-log` beside it; Approve still runs exactly
  that command.

What a run is told about all this is `runtime-contract.md`, which the runtime appends to every run in
place of this file.

### Tools a run has

Beside the skill's own tools, the runtime gives every run these (`control-panel/team/external.ts`,
and `harness/strands.ts` for the Strands harness); `runtime-contract.md` tells the run how to use
each.

| Tool | Where | What it does |
|---|---|---|
| `report` | every run | closes the run: headline, summary, decisions to confirm, next steps, documents |
| `publish_document` | every run | offers a document on a card as Word or PDF, and keeps the version in the library (`show_file` is its old name) |
| `request_external` | every run | asks an approver to run one command that spends, sends, posts or creates in a vendor tool |
| `save_changes` | conversations | saves the held changes, on the user's words in that turn |
| `hand_off` | a turn the user started | passes the thread to the card that owns the work, before anything changes |
| `AskUserQuestion` | conversations | posts one message: a button per answer for one question, or a form (ticks for `multiSelect`, one Send) for several answers or questions |

The locks a run works under live in `control-panel/team/policy.ts`. It writes only its card's
`owns` paths, the two ledgers and the shared caches; it cannot read credentials; the repository's git store is
read-only to it (`sandbox.ts`), and hosts that cost money or post are blocked in its shell. `EXTERNAL` in the same file lists the command forms
that must go through `request_external`, so the run learns that at once instead of from a failed
connection.

Publishing, sending, enabling spend, committing to `main`, and any edit to a protected file (the
list under "Conversations", below) made outside a conversation are Class C without exception. A Class C card names what the action changes outside the repo, and nothing changes there
until the user approves it.

### Conversations: the user approves in the thread

On 2026-11-03 the user chose to work on documents the way they did in a local Claude Code session:
in a live Slack thread with one agent, turn by turn, and to approve a change by saying so in that
thread rather than on a card. The runtime (`control-panel/team/thread-session.ts`) makes this hold:

- Every thread is one SDK session. A reply resumes it, with everything the agent read and said,
  across restarts and days of quiet. The router picks the agent, its skill, and a mode: `answer`
  (a question, no document changes), `co-create` (a document shaped with the user), or `task` (a
  self-contained job, saved by its class as above). A reply to a finished task continues as a
  conversation.
- In a conversation the agent asks as its skill does, in plain words or with `AskUserQuestion`,
  which posts one message in the thread. One question with one answer gets a button per option, and
  a tap is the reply. A question that takes several answers, or several questions asked together,
  get a form sent once, and the reply names each answer's question on its own line (`team/ask.ts`).
  A tap on a question a newer one replaced says so and starts nothing.
  It holds no locks while it talks.
- Its changes are held on `team-thread/<key>` between turns and saved only through `save_changes`,
  which only a turn the user's own message started may call, and only on their words in that
  message: the runtime refuses it when that message does not ask for a save at all (`asksToSave`),
  so "yes, run the deeper search" never lands work. `verify` runs on every changed gated document first, and a failure goes back to the
  agent to fix: the user's agreement does not waive the gate. The save takes the locks, lands on
  `team-approved` like any run, and sends as agreed versions the documents already offered in that
  conversation, in the order first offered, plus any its report lists; working files the agent never
  offered are saved and not sent, and one whose words the user already has gets no new card. `#team-log`
  records the user's words beside the save.
- "drop" in the thread discards the held changes. A conversation holding changes for 14 days gets
  one message asking whether to save or drop them.
- Spending, publishing and sending keep their cards inside a conversation: agreement in a thread
  approves a document change, nothing that leaves the repo. One Approve on the usage-limit card
  covers the rest of that conversation, inside the caps: later turns continue on the paid route with no
  new card and a `#team-log` line each. A new thread asks again, and so does a thread that changes
  hands. The user chose this on 2026-11-03 because a card on every reply was the approval fatigue
  described below. With budgets on (below) there is no usage-limit card at all.
- A request in `#hq` goes to the agent whose card owns the work. The router reads each card's
  `owns:` paths beside its skills, so a message about a document reaches its owner however it is
  worded. An agent that still receives work another card owns hands the conversation over with
  `hand_off`, which does what the user's own "Company: ..." prefix does: the thread changes owner,
  a new session starts there with the user's message, and the thread says who has it. Only a turn
  the user's own message started may hand off, only before it changes anything, and a received
  hand-off cannot be handed on. The user asked on 2026-11-03 that any request work from `#hq`.
- Only an approver lands work by agreement. The runtime judges the author of the message that
  started the turn, against `slack.approvers`, emails or member ids (an empty list means everyone, as before; an email
  Slack cannot find approves nothing in Slack, never everyone). **The save gate** applies the
  exception list (`team/exceptions.ts`), and this is the list's one home in the docs:
  `company.md`; everything under `website/` (blog posts included); `research/<slug>/brand-kit/`;
  the campaign plan, `research/<slug>/campaigns/plan.md`; and `research/<slug>/kpi-targets.json`;
  each with its `.reader.md` copy. A clone not yet migrated to `company.md` keeps `strategy.md` and
  `company_specification.md` protected too. A non-approver's "save it" saves everything else at once (`Approved-by: none (within
  budget)`); ledger rows and drafts under `research/content/` are free. When the held work
  touches the list, the routine part lands first and only the protected part stays held (`git.ts`
  `splitHeld`, after the ledger catch-up); the thread hears which part waits, and a save card goes
  to `#approvals`. The card covers its own files and pins their content (`git.ts` `contentPin`), not
  the conversation's commit. Approve saves those files only, if they have not changed since, and
  leaves any other held edit for the person to save; the thread hears the outcome either way,
  naming who decided. While the card waits, "save it" saves everything the card does not cover (a
  colleague's protected edit joins the card instead), and a save the card covers whole gets one
  line saying so. The card quotes the requests
  that made the held change (kept in the thread's session as `asks`), never the "save it", and
  shows the changed lines; Reject with reason carries a reason to the thread, to the agent's next
  turn as an outcome and to the audit log. A non-approver's `b:` runs as Class C. The user chose
  approval on every save on 2026-11-06, when colleagues other than the CEO began asking the team for
  work, and narrowed it to the exception list on 2026-11-18, the second step towards per-person daily
  budgets. On the same day Approve narrowed to the card's own files, so a routine edit made while a
  card waits no longer joins it or blocks it.
- Each person is an email. In Slack, `users.info` resolves the member id (`team/people.ts`, cached
  in `data/team/people.json`, scopes `users:read` and `users:read.email`); on the panel, the login.
  A panel author counts as an approver when the login equals an approver email, or an id entry's
  resolved Slack email.
  Every request, card raised, card decided, save requested and landing appends a line to
  `data/team/audit.jsonl`, and every landing commit carries `Requested-by:` and `Approved-by:`
  trailers (`Approved-by: none (class B)` where no approval applies). Attribution follows hand-offs
  back to the person who asked; a schedule is `schedule`.

### Budgets

Decided 2026-11-18 (D1 to D11), in place of a card on routine work. Each person has a daily budget
of model cost, at each run's logged `costUsd` whoever pays (`team/budget.ts`). The payer is the
author of the message that started the turn, hand-offs included; a
schedule, or work nobody asked for, draws on the team's own budget. Settings live in
`data/team/budgets.json`, written only by the runtime: $10 a day for anyone without a line of their
own and $10 for the team, an approver without a line unlimited, and a line per email that sets an
amount or no limit. The day ends at midnight in the roster's `timezone:` (America/Los_Angeles by
default), where grants end. Budgets are on once `slack.approvers` names someone; an empty list
gates nothing, as before.

- The gate runs before a turn starts, never during one (`team.ts`, `execute`), so a turn that
  starts under budget finishes and the next one stops. The worst overshoot is the per-run cap times
  the person's concurrent turns. A re-queue of work already let through (a busy lock, the plan's
  limit, a key out of credit), an approved save, and a message that is only "save it" or "drop"
  pass without a check.
- Over budget, the message is kept (one per conversation, the newest) and one budget card per
  person per day goes to `#approvals`: who, today's spend against the budget, the agent and their
  words, and +$5, +$10, double today's budget, Custom amount, Refuse and Refuse with reason. Any
  approver decides, except the person asking while another approver exists (D7). A grant adds to
  today's budget and runs every kept message; a refusal holds for the day, and later messages get
  one line and no new card. Nobody deciding by midnight closes the card ("Expired at reset") and the
  conversation is told. Requests, grants, refusals and expiries are audit lines (`budget-*`).
- Open requests and kept messages live in `data/team/budget-state.json`, so a restart raises the
  same card again (D8). Known gap: the old Slack message keeps its buttons after a restart, because
  its timestamp is not saved; a tap on either decides the same request, once. A person past 80%
  hears it once a day under an answer.
- A day whose reset timer fired late (a Mac asleep at midnight) is closed by the first turn, Admin
  change or five-minute tick after it, before the new day is written.
- With budgets on and a paid key set, the plan's usage limit asks nobody: runs go on with the paid
  key, inside each payer's budget. A paid key out of credit still stops work for everyone, and the
  conversation hears that this is not their budget.
- Scheduled jobs over the team's budget wait for midnight, with one `#team-log` line a day.
- `data/team/status/budget.json` carries the numbers. The Admin page's "Daily budgets" section shows
  them and lets an approver set the default, the team's budget and a line per email, or grant a
  person more for today; each change is a `budget` message in the web inbox, applied only after the
  runtime checks the sender approves (`budgetFromPanel`). A grant there decides an open request and
  closes its Slack card. The header's chip shows each viewer their own figure and nobody else's.
- At each midnight reset the runtime writes the closed day's digest (D6, `team/digest.ts`): per
  person, spend, saves and the files they changed, grants, refusals and unanswered requests. It
  goes to `#team-log` and to the Admin page ("End-of-day digest", the last fourteen days in
  `data/team/status/digest.json`). It informs and gates nothing.
- A non-approver's `b:` runs as Class C, because a Class B run lands without the exception check.

### The panel's Team page works like `#hq`

On 2026-11-06 the panel's read-only strategy chat was replaced by a Team page that reaches the team
the way `#hq` does: the same router, thread sessions, hand-offs, question buttons, document offers
and files. The runtime's web surface (`control-panel/team/web.ts`) reads messages the panel drops in
`data/team/web/inbox/` and writes each conversation, through the reader gate, to
`data/team/web/threads/`; `team/surfaces.ts` sends every reply to the surface that owns the thread.
Web conversations stay on the web and Slack conversations in Slack, and scheduled posts stay in
Slack. Every web conversation is visible to everyone with panel access. Only `status` works from
the web. A card raised from the web goes to Slack `#approvals`: it says it came from the
panel, names the requester's email and quotes the request, and its Ask thread stays in Slack. The
web thread shows a pending notice with no link, then the decision (approved, rejected, expired or
cancelled). Since 2026-11-18 an approver who opens that conversation on the panel also sees the
card's own choices beside it (Approve, Reject, Reject with reason, or a fallback card's three) and
can decide there. The panel drops a `decide` message; the runtime checks the login approves, that
the card waits in that conversation and offers that choice, and settles it through the same path
as a Slack tap (`slack.ts` `decideFromPanel`). The first decision wins on both surfaces: the Slack
card reads "by <email> on the panel", and a later tap on either finds it decided. A budget card has
no conversation; it is decided in Slack or by a grant on the Admin page. A document uploaded on the panel opens a web thread with its owner.

A web conversation can be archived from the panel, and reopened by anyone, by Reopen or by a reply.
The runtime decides, not the panel: it refuses while a turn runs or a card on the thread waits, and
when the thread's work branch holds changes the person's choice goes in as their own words ("save
it" or "drop") through the ordinary path, so the save gate and the card still apply. A save before
archiving archives only once the branch is gone; a rejected or expired card leaves it open, held.
The runtime archives a conversation idle for 14 days (`ARCHIVE_IDLE_DAYS` in `team/web.ts`) when
nothing runs, waits or is held, and keeps `data/team/web/index.json`, so the panel reads one file
for its list. Each conversation's summary carries `drafts`, the titles of library drafts made or
offered in it and not yet settled, and the panel labels it Working, Waiting for a decision, Unsaved
changes or Done from that and `working`, `pending` and `held`. When the last open thing ends, the
runtime posts one closing line (`copy.allDone`), saying whether anything was saved. Delete removes
an archived conversation for its starter or an approver: the transcript, its files in the inbox (a
library upload and its sidecar in `inbox/done/` too) and outbox, its session, its work branch and
its unsaved drafts, which leave the library. It keeps the id in the index's `deleted` list, so a page
still open on it says it was deleted, and writes a `deleted` audit line; the audit log and the commit trailers are never deleted, and nothing is
deleted automatically. The panel offers Delete from `data/team/web/approvers.json`, which the
runtime writes, and the runtime checks again.

A card nobody decides within 72 hours (`card_expiry_hours` in the roster) is rejected, the
usage-limit card cancelled, and `#team-log` says so; a budget card ends at midnight instead. The user chose this on 2026-11-01, so a
forgotten card frees its run and its locks rather than holding them indefinitely; silence is a no.

Approval fatigue is the risk in this design: a user who sees forty cards a day approves them
unread. So the runtime batches a run's changes into one card, B work never raises a card, and a
card type that appears more than five times a week goes into the Friday review as a candidate to
move into a hook or a lower class, on the user's decision. The review's task carries `{week_stats}`,
which the runtime fills with the week's runs by outcome, stopped runs, cards by type and spend.

## Rules that keep agents from fighting

1. One writer per artifact. The roster's last column is the whole list. An agent that needs a change
   in another's artifact names its owner in a next step rather than making the edit.
2. One run per artifact at a time. The runtime takes a lock on each owned path before the run
   starts, and a second run waits.
3. Every run works in its own git worktree on a `team/<agent>/<run-id>` branch. Nothing is checked
   out in the shared tree. Finished work lands with plumbing on `team-approved`, a branch only the
   runtime writes: A and B work when the run ends, C work after Approve. The user merges
   `team-approved` into `main`, so nothing an agent does reaches `main` without the user. On a
   server the roster's `publish: main` (or `TEAM_PUBLISH=main`) has the runtime push each landing
   to GitHub's `main` at once. The user's decision is then the schedule and the class for A and B
   work, and the Approve for C; a clash with `main` is pushed as `team-conflict/<run-id>` for the
   user to merge. `docs/deployment.md` in `control-panel/` has the flow.
4. A failure stops the run. A `verify` failure, a failing gate, or a tool error goes to `#team-log`
   and to the run's conversation with the output, and the agent does not retry or guess past it. The user decides what
   happens next.
5. A run never acts on a stale decision. If `verify` reports a stale `derived_from` pin on the plan
   or on `company.md`, execution runs wait until the user settles the stale decision.

## Hand-offs

Agents do not message each other or start each other's work. The user starts every run that is not
on the schedule. Work passes between agents two ways:

- The artifacts themselves, with their `derived_from: company.md @ <sha> (vN)` pins, are the
  contract between stages. A downstream agent reads the upstream file; it never receives a summary
  of it from the upstream agent.
- A run's report lists `next_steps`, each naming `to`, `action`, `why`, optionally `skill`, and
  optionally `source`, the repo path of a file it owns that says what is needed. A next step is a
  recommendation shown in the report; it starts nothing. Within a conversation, an agent may hand
  the thread to another with the `hand_off` tool, which the user sees happen.

From 2026-11-01 to 2026-11-22 an agent could suggest a run to another on a trusted route, waiting in
the receiver's inbox for Start or Delete, and `head-of-marketing` kept a task queue. Nearly every
run in that time was started by the user directly, so the user cut both. An older roster's
`requests:` block is read and ignored, and a `team-request` block in a report is stripped from what
the user reads.

## Cadence

This is the cadence's one home. The template's jobs are the entries in
`control-panel/team/roster.example.yaml`; an instance copies them into
`research/<slug>/team/roster.yaml`, which holds the times, the Slack channel IDs, which agents are
enabled and the spend caps, is company data and never goes upstream. `schedule: []` there pauses
every job.

| Job (`id`) | When | Who | Class | What | Default |
|---|---|---|---|---|---|
| `radar-daily` | weekdays 07:00 | `intel` | B | content-radar findings and the ranked briefs | on |
| `brief-daily` | weekdays 07:30 | `performance` | B | the brief the console's Home page opens with | commented out |
| `radar-midday` | weekdays 12:30 | `intel` | B | live threads worth answering, scripts only | commented out |
| `hygiene-weekly` | Monday 07:30 | `ops` | A | `update-check` | on |
| `site-ops-weekly` | Monday 07:15 | `web` | B | `web-measure` Search mode | commented out |
| `signal-weekly` | Thursday 09:00 | `intel` | B | the market-signals report from the wiki | commented out |
| `review-weekly` | Friday 16:00 | `performance` | B | the week review, with `{week_stats}` | on |
| `site-audit-monthly` | 1st, 07:45 | `web` | B | `web-measure` Audit mode | commented out |
| `geo-spine-monthly` | 2nd, 08:00 | `web` | C | the Answers spine, which spends | commented out |
| none | quarterly | `company` | C | the `company.md` revisit, started by the user | manual |

Jobs that run outside the team runtime, so no card or budget applies:

| Job | When | Where | What |
|---|---|---|---|
| `mkt-sync@` | every 15 minutes | server (systemd) | pulls the company repo and restarts what changed (`sync-company.sh`) |
| `mkt-pipeline-pull@` | daily 06:30 | server (systemd) | `gtm.py pipeline-pull --publish`, writing `gtm-os/pipeline.json` |
| `mkt-outbound-refresh@` | hourly | server (systemd) | `gtm.py pipeline-pull --raw-only` for the scorer |
| `wiki-scan` | daily 07:00 | Mac (launchd, optional) or server (`mkt-wiki-scan@`, with `--team`) | fills the wiki's ingest queue |
| site-ops and social-ops pulls | daily | Mac only (launchd, optional) | the pulls the Performance page reads |

## Cost and credentials

Models come in two tiers, set in `control-panel/team/tiers.ts`. Quality, Opus 5.5 at medium effort,
runs every step whose output the user reads or decides on, so a team run matches a local Claude Code
session. Mechanical, Haiku 5.5 at low effort, runs only steps with no judgment in them: routing, the
dependency check and wiki lint. When a step could be either, it is quality. A trial may raise a run
to quality and never lower it. This is the user's rule of 2026-11-03.

Runs use the user's Claude subscription through `CLAUDE_CODE_OAUTH_TOKEN` (made with
`claude setup-token`). When a run hits the plan's usage limit, the runtime holds new runs and posts
a card offering to wait for the reset or to continue on the paid route: `OPENROUTER_API_KEY` when
it is set, `ANTHROPIC_API_KEY` otherwise (`control-panel/team/auth.ts`). Continuing approves
that conversation's later turns too, until the thread ends or changes hands (above); a run outside
a conversation asks each time. With budgets on, none of this asks: the paid key carries on
("Budgets", above). Each run on the paid route is held to the per-task cap in `roster.yaml`; spending over time is held by each key's limit at its provider.

The Admin page carries the agent harness switch (`control-panel/team/harness-setting.ts`). Only an
approver may change it. Switched to Strands, the public-web research skills (`STRANDS_SKILLS` in
`team/tiers.ts`) run on the OpenRouter model the approver picks; every other run, and any run while
the OpenRouter key is missing or out of credit, stays on Claude Code. A conversation keeps the
harness it started on.

With both paid keys set, the Anthropic key is a backup rather than an alternative
(`control-panel/team/credit.ts`, the one owner of paid-route money). The runtime reads the OpenRouter
key's credit (`GET /api/v1/key`, free) at start, every five minutes and after each paid run. Once
under $1 is left, or once OpenRouter refuses a run for credit, new paid runs bill `ANTHROPIC_API_KEY`
until the key's period resets, within the spend limit set on the Anthropic workspace. A run
OpenRouter refuses partway starts again once on the backup; with no backup, the user hears when the
money resets. A run's provider is fixed when it starts, so its environment and model names never
disagree. Each paid run's log row names its provider and whether the backup paid. The runtime
writes the figures to `data/team/status/spend.json`, numbers and times only, and the panel's header
badge shows them to every user in fixed words, naming who pays (Subscription, OpenRouter or
Anthropic) from its own list.

The router and the roster read skills from the approved branch, as runs do, so the router never
offers a skill a run cannot load. At start-up the runtime brings `main` into the approved branch, as
each run does, and names in `#team-log` any `.cline/skills/` or `.cline/agents/` file the checked-out
tree changes that is not on `main` yet. Every run's cost and tokens are written to the run log
and summed in the Friday review.

## Drift and evals

Three things hold a skill's output steady today. `verify` gates every document a run writes, and a
failure stops the run. `ops` explains each diff on its card before the user decides. The skills with
scripts carry offline tests beside them (`test_lifecycle.py`, `test_paid_media.py`,
`test_social_ops.py`), and the runtime's own are `npm test` in `control-panel/team/`.

The scorer exists; the fixed cases do not yet. `gtm.py eval <baseline> <candidate> --labels opus
sonnet` scores two outputs of one task without a model call. It runs `verify` on each, resolves every
`[S#]` and numbered reference, and checks every quoted span and every cited figure against the
page it cites, fetching uncached pages into the shared cache first (`--offline` skips that). It
then lists the figures one output asserts and the other does not. An output passes the truth bar
when `verify` passes, no citation dangles, and every quote and cited figure is on its page; a page
that could not be fetched leaves the result UNCHECKED, never PASS. The user reads only the failures
and the figure diff. The 2026-11-12 model trial used it and kept
every quality step on Opus (`model-selection.md`). `npm run trial -- <agent> "<task>" --model <id> --name <task>` in
`control-panel/team/` produces those outputs. It runs the production run as Class C, copies what
the run committed into `research/<slug>/work/eval/<task>/<label>/`, then rejects, so nothing lands.
It records in `trials.jsonl` which model each run id used, and runs `eval` once a second label wrote
the same file. It takes Anthropic ids only; non-Anthropic models are trialled through OpenCode. The planned 5 to 10 fixed cases per skill in `.cline/skills/<name>/evals/` would let the
runtime score a skill after any change to its `SKILL.md`. Running them spends, so they wait for the
user's word. Until then a change to a `SKILL.md` reaches agent runs unchecked except by `verify`
and the card.

## Kill criteria

Stop scheduled runs and return to manual sessions if any of these holds after the first eight
weeks: the user approves more than a third of cards without opening the diff, as the card logs
show; two agents edit the same artifact in a week despite the locks; or the weekly API spend exceeds
the cap twice in a month. Each is a sign the design is costing more attention or money than it saves.


