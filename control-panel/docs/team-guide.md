# Agent team guide

The team runtime (`control-panel/team/`) runs the agent cards in `.cline/agents/` as members of a
marketing team. You set goals in Slack and approve work there; the agents run on a schedule and when you ask
("Next steps"). The
rules they follow are `.cline/shared/references/agent-team.md`. This guide covers setting it up on
the Mac and using it. Once a company runs cleanly on the Mac, its team can move to a server
("Moving a company's team to the server", below, and `deployment.md`).

## What it will and will not do

Each run happens in its own git worktree on a `team/<agent>/<run>` branch. The agent may write only
the paths its card owns. Git, package installs, raw network tools and anything outside the repo are
refused before they run.

The three classes decide what reaches you:

| Class | What happens | Where you see it |
|---|---|---|
| A | runs on schedule, lands, logs a line | its result in `#hq`, a line in `#team-log` |
| B | runs on schedule, writes findings or drafts, lands | its result in `#hq`, a line in `#team-log` |
| C | runs, then a read-only review explains the diff and a card waits for you | its result in `#hq`, the card in `#approvals` |

No run is silent. A run you asked for answers in your thread. A scheduled job opens
a new post in `#hq`, headed by the agent and the job (`*intel* · radar-daily`), with what it found
or a one-line "nothing new", so you read it as if you had asked. A thread handed from one agent to another
says who has it and carries on there. A card
always sits in `#approvals`, and the conversation links to it. A stop, failure or conflict is said
in the same place.

Anything that spends money, sends, posts or creates something in a vendor tool (a Buffer push, a
paid search, an ESP send) is held mid-run on its own card, whatever the run's class. The card
shows the exact command and the agent's reason, and the run waits until you press Approve or
Reject. What runs on Approve is that command and nothing else. Search is free first: an agent uses
its own web search and fetches the pages itself, which needs no card, and offers a deeper paid
search only when that comes back thin.

How that holds. Every shell command a run issues runs in the operating system's sandbox (Seatbelt
on macOS, bubblewrap on Linux). It may write only in the run's own worktree, the shared caches and
tmp. It cannot read `.env`, `~/.ssh`, `~/.claude` or the other credential files, it never sees the
Claude or Slack tokens, and it cannot commit. The hosts that cost money or speak for the company
(paid search, model APIs, Buffer, Resend, Attio, IndexNow, Slack webhooks) are blocked; every
other site is open, because link checks and page fetches reach anywhere. You chose that blocklist
over an allowlist on 2026-11-01. The only way past a
blocked host is the `request_external` tool, which is what puts the card in front of you. The
list of blocked hosts is `control-panel/team/sandbox.ts`, and its test fails when `.env.example`
gains a key nobody has classified.

On the Mac, approved work lands on the `team-approved` branch, never on `main`. (On a server it goes
straight to `main`; see "Moving a company's team to the server".) Only the runtime writes that
branch. You merge it into `main` when you choose, the same way you merge `pipeline-data`:

```bash
git merge team-approved
```

The runtime refuses to move a branch that is checked out anywhere, so never check out
`team-approved` itself.

## Setup, once per company

Each company instance gets its own runtime, its own Slack app and its own roster. Two runtimes on
one Slack app would each receive part of the other's messages and button presses, because Slack
spreads a Socket Mode app's events across every connection holding its token. Several instances on
one Mac draw on the same Claude plan's usage limit.

Before you start you need Node 20 or later, `uv`, `pandoc` and `typst` (`brew install pandoc typst` on
the Mac; `bootstrap-server.sh` installs both on a server), and a filled-in `company.md`
whose frontmatter `slug:` names the company. Without `pandoc` documents reach you as markdown,
and without `typst` as Word but not PDF. The runtime reads its roster and ledgers under
`research/<slug>/`, and without a slug it falls back to `research/company/`.

1. Slack workspace. Create a free workspace for the company; one workspace per company is the
   simplest arrangement. Step 6 creates the channels.
2. Slack app. At api.slack.com/apps choose Create New App, From a manifest, and paste
   `control-panel/team/slack-manifest.yaml`. If a second company's app shares the workspace, change
   `name` and `display_name` in the pasted manifest first (for example `Acme Team`). Install it to
   the workspace. Copy the Bot User OAuth Token (`xoxb-...`). Under Basic Information, App-Level
   Tokens, create one with the `connections:write` scope (`xapp-...`). An app made from the
   manifest before 2026-11-01 lacks `files:write`, `channels:manage` and `channels:join`: add them
   under OAuth & Permissions, Bot Token Scopes, and choose Reinstall to Workspace. Without
   `files:write` a file is posted as text; without the other two step 6 cannot create or join a
   channel. One made before 2026-11-03 also lacks `files:read`, `im:history`, `im:read` and
   `im:write`, and the `message.im` event under Event Subscriptions; add them, turn on the Messages
   tab under App Home, and reinstall, or direct messages to the team go unanswered. One made before
   2026-11-06 also lacks `users:read` and `users:read.email`; add both and reinstall, or the team
   cannot say who asked for what by email, and an approver's "save it" from the panel raises a card.
   `npm run slack-setup` warns when they are missing and prints each approver's email.
3. Claude token. Run `claude setup-token` and copy the token it prints. Runs bill your Claude
   plan, not the API.
4. Keys. In the repo-root `.env`:

   ```
   CLAUDE_CODE_OAUTH_TOKEN=...
   SLACK_BOT_TOKEN=xoxb-...
   SLACK_APP_TOKEN=xapp-...
   ```

   Keep `ANTHROPIC_API_KEY` if you have one. The runtime never gives it to a subscription run; it is
   used only when you choose to continue at extra cost on a usage-limit card. Set `OPENROUTER_API_KEY` instead to pay
   for those runs through OpenRouter (see "When the subscription runs out").
5. Install. Both installs are needed, because the runtime runs on the control panel's `tsx`:

   ```bash
   cd control-panel && npm install && cd team && npm install
   npm run typecheck && npm test
   ```

6. Channels and roster. From `control-panel/team/`:

   ```bash
   npm run slack-setup -- --dry-run   # what it would create, join and write
   npm run slack-setup
   ```

   It copies `roster.example.yaml` to `research/<slug>/team/roster.yaml` if there is none, creates
   `#hq`, `#approvals`, `#team-log` and the channel of each agent under `enabled` (`#intel`,
   `#content`, `#ops` in the example), joins the bot to any that already exist, invites the approvers
   to each, and writes their ids into `slack.channels`. When `slack.approvers` is empty it puts in the email of whoever
   created the workspace, so only that person can decide a card. It prints that email; if it is not
   yours, empty the list and run it again with `--approver <your email>`. Approvers are listed by
   email, which is also the panel login; the runtime finds each one's Slack member when it starts. A
   member id still works for someone whose email Slack hides. An email Slack cannot find approves
   nothing in Slack, and the team log says so. Enable another agent later by uncommenting it under
   `enabled` and running the command again; it changes nothing that is already right. An agent you leave off still gets recommended
   work: the report keeps the step, the panel notes under it that the agent is off and names the skill
   to run on the Mac, and `#team-log` logs it as information, not as a refusal. The roster is
   company data: commit it in the company repo, where it gets history and reaches every machine
   that runs the team, and never send it upstream. It holds Slack IDs and no credentials.

   By hand instead: create the channels, run `/invite @Marketing Team` in each, copy the roster
   example, and put each channel's id (right-click the channel, Copy link, take the `C...` part) in
   `slack.channels` and your email in `slack.approvers`. Enable only agents that have a channel.

## Try one run from the terminal first

Before Slack, run one task with the terminal standing in for the cards:

```bash
cd control-panel/team
npm run run-once -- intel B "Run today's content radar and write the findings." --skill content-radar
npm run run-once -- content C "Draft a 600-word post from the newest radar finding." --skill content
```

The Class C run ends with the review's account of the diff and asks you to approve, reject or type a
question. Approve lands on `team-approved`; check it with `git log team-approved -3`.

To check that thread conversations work on this machine, `npm run e2e-thread` runs one through the
runtime without Slack: a draft held, a question with buttons, the session resumed, and a save on
"Save". It uses throwaway branches and state and spends a few cents on Haiku.

## Start it

```bash
cd control-panel/team && npm start            # in a terminal, for the first days
bash control-panel/team/install-launchd.sh install   # then as a background service
```

The runtime posts a start line in `#team-log`. Stop the terminal one before installing the
service, or both run every schedule. The service is named `com.mkt-agents.team.<slug>`, so each
company on the Mac has its own and installing one never replaces another. Logs are in
`control-panel/data/team/runtime.log` under launchd. Remove the service with `install-launchd.sh
uninstall`, run from the same repo.

## Using it

- Write everything in `#hq`. You never need to pick a channel or know which agent does what. A small
  model reads the message beside each enabled agent's card, its skills and the files it owns, and
  sends it to the owner: a message about a document goes to the agent that owns that document,
  however it is worded. The first reply says which agent it chose and why. Work no single agent
  owns, the campaigns and the schedule, questions about the team and anything unclear go to
  Campaigns. An agent that still gets work another agent owns hands the thread to
  that agent before doing any of it, and the thread says who has it, as if you had named them.
  To choose the agent yourself, start with its name: `Company: ...` or `@intel ...`. The router also picks the agent's skill and whether the message is a
  question, a job, or a document to work on together. You can also write to the team in a direct
  message, which works like `#hq`.
- A thread is a conversation. Each reply continues the same agent session, with everything it read
  and said, even days later or after a restart, the way a local Claude Code session does. The agent
  asks you questions there, sometimes with buttons to press. Where more than one answer fits, or it
  asks several things at once, tick every answer that applies and press Send answers; you can always
  reply in your own words instead. It offers the document on a card each
  time it changes: tap Word, PDF or Both, and only that is sent, so a phone on cellular downloads
  nothing you did not ask for. The buttons you have not used stay on the card for later, the card
  never expires, and anyone in the thread can tap it.
- Nothing a conversation changes is saved until you say so in the thread ("yes, save it").
  The agent checks every changed document first and fixes what fails, then saves and offers the
  agreed version. When someone who is not an approver says it, everything saves at once except a
  change to a protected file: the company document, the website (blog posts included), the brand
  contract, the campaign plan or the KPI targets (the save gate in
  `.cline/shared/references/agent-team.md`). That part is held and a card goes to
  `#approvals`; Approve saves just that part unless it changed since, and the thread hears either
  way. While the card waits you can keep working and say "save" again: everything the card does not
  cover saves, and the card keeps its part. Say "drop" to throw the unsaved changes away. A conversation left with unsaved
  changes for two weeks asks you once which you want.
- Each person has a daily budget, $10 unless set otherwise, counted from what their messages cost
  the team. Inside it nobody is asked. Past 80% you get one line saying so. Once it is used up, your
  next message is kept and a card in `#approvals` asks the approvers for more (+$5, +$10, double,
  a custom amount, or refuse). A grant runs the kept message at once; a refusal, or nobody answering,
  holds until midnight in the roster's `timezone:` (America/Los_Angeles unless set). The header shows
  your own figure for today. An approver sets the amounts, a line per person and the team's budget
  on Admin ("Daily budgets"), and can grant more there too. At midnight `#team-log` and Admin get the
  day's digest: what each person spent and saved, and which files changed. "save it" and
  "drop" still work over budget. Approvers have no limit unless given one. Scheduled jobs share a
  team budget of their own and wait for midnight when it runs out. Budgets apply once
  `slack.approvers` names someone.
- A job that changes a document asks you before anything is saved, with a card per changed
  document in its thread, so you can download one to read before deciding. Start the message with `b:` to let it save without asking; from anyone but an approver, `b:` is
  ignored and the cards come as usual.
  Spending money, publishing and sending always raise a card, in a conversation too. The agent
  channels still take messages, for anyone who prefers them.
- Answers. Every request is answered in a thread under your message, in full, whatever happened:
  the answer, a stop and its reason, or a link to the card. Ask to see a document ("send me the
  latest draft") and the agent offers it on a card as Word or PDF, cleaned of tags, codes and paths. Nothing
  the user reads names a file, command, branch or run id: those go to `#team-log`, which keeps one
  line per step as the record, and which the user need not join. Reply under a scheduled job's post in `#hq` and the reply goes to
  the agent that posted it. A thread keeps the agent that started it, even after another agent
  answers there on its request; start a reply with the other agent's name (`Company: ...`) to send it there.
- Status. Post `status` in any agent channel or `#hq`.
- Restart the runtime. Post `restart` in `#hq` to restart it at once, for example to apply an
  engine update the server is holding back for live runs. It lists the runs that will stop first;
  their cards stop working. Under launchd or on a server it comes straight back. Only the roster's
  approvers can do this.
- Run a scheduled job now. Post `run <schedule-id>` or `run <its title>` in `#hq`, for example
  `run radar-daily` or `run the daily market radar`. It
  runs as the schedule would, with the same class and skill, answers in the thread you posted in,
  and the slot still fires at its time. Only the roster's approvers can do this.
- Who asked, and who approved. The team knows each person by email: in Slack from their account,
  on the panel from their login. Every request, card and decision appends a line to
  `control-panel/data/team/audit.jsonl`, and every change the team lands carries `Requested-by:` and
  `Approved-by:` lines in its commit message (`none (class B)` for work that needs no approval).
  `git log --format=%(trailers) team-approved` lists them.
- The panel's Team page works like `#hq`: the same routing, threads, buttons, document offers and
  files, for anyone with a panel login. Its conversations stay on the panel and Slack's stay in
  Slack. Only `status` works there. A decision a panel conversation needs is a card in
  `#approvals` that names the person and quotes the request; the panel shows that it waits, then
  the decision. An approver who opens the conversation sees the card's buttons there too and can
  decide on the panel; the first decision, in either place, wins. Anyone can archive a panel conversation, never while the team works in it or a
  decision on it waits, and is asked first to save, drop or keep its unsaved changes; anyone can
  reopen it, and a reply reopens it. One left quiet for 14 days, with nothing held or waiting, is
  archived by the team. The person who started an archived conversation, or an approver, can
  delete it; the audit log and the landed commits stay. `docs/console-guide.md` covers it.
- The panel. Home opens with the performance brief, then what waits on you. Performance shows the plan's figures and each
  campaign's posts, Campaigns lists the campaigns in the plan's words, and the Team page carries one
  tile per area, each area's page holding its latest report, what it recommends next, its documents
  and what is coming up. Documents is the
  library, where any document downloads as Word or PDF and an edited copy goes back by upload,
  which opens a Team page conversation with the agent that owns it.
- A card. Approve lands the work, Reject discards it. Reject with reason opens a short form, "Why
  rejected?", and passes the answer to the person who asked, in their conversation, and to the
  agent as what happened rather than as work to do; the audit log keeps it. Ask opens a thread:
  reply there with a question and a read-only agent answers from the diff while the card stays
  open. The person who asked never sees the questions. A save card, raised when someone who may
  not approve says "save it", names them and the documents, quotes the requests that made the
  change rather than the "save it", and shows the changed lines; the full change and the documents
  are in its thread. A card nobody decides
  within 72 hours is rejected (the usage-limit card is cancelled) and `#team-log` says so; change
  the hours with `slack.card_expiry_hours` in the roster.

## Running the team day to day

This section is for whoever keeps the team running. The cadence table, every job's default time,
and the jobs that run outside the runtime are in `.cline/shared/references/agent-team.md`,
"Cadence"; this section says how to change them.

**The schedule.** Jobs live under `schedule:` in `research/<slug>/team/roster.yaml`. Each entry has:

| Field | What it is |
|---|---|
| `id` | the job's name, used by `run <id>` in `#hq` |
| `title` | optional: the name the user reads in Slack and on the panel |
| `agent` | the agent card that runs it; it must be under `enabled` |
| `when` | `daily HH:MM`, `weekdays HH:MM`, `mon HH:MM` (any weekday name), or `monthly D HH:MM`, in the roster's `timezone:` |
| `class` | A runs and logs a line; B runs and posts a summary; C waits for a card |
| `skill` | the skill the run loads |
| `task` | what the run is told to do |
| `post_to` | optional: a channel other than `#hq` for the closing post |

A task may carry `{week_stats}`. The runtime replaces it with the week's team numbers before the
run starts: runs by outcome and the stopped ones, the card types raised, what the week cost, and what each
agent has in hand now. The Friday
`review-weekly` job uses it, so Performance's report closes with how the team itself ran.

To add a job, copy one from `control-panel/team/roster.example.yaml`, uncomment it and commit the
roster; the runtime reads the roster when it starts, so `restart` in `#hq` after the commit. To
pause one job, comment it out. To pause every job and keep conversations working, set
`schedule: []`. To run a job once now, an approver posts `run <id>` in `#hq`.

`brief-daily` writes the brief that opens the console's Home page. It ships commented out: until
it runs, Home shows the week's read. Switch it on once the site, search and post pulls run, because
the brief can only say what the last pulls left.

**Names.** Each agent has a display name (Campaigns, Market Intel, and so on). To change one, set it
under `display:` in the roster; a person can then address the agent by that name too.

**Approvers and budgets.** `slack.approvers` lists who may approve, by email or Slack member id.
An empty list makes everyone an approver and turns budgets off. An approver sets each person's
daily budget and the team's budget for scheduled jobs on the Admin page.

**The document library.** A version the team sends is a draft while the work that made it is
undecided: its run is live, or its conversation holds unsaved changes. When the work ends, the
draft becomes agreed if its file was saved, and rejected if not. The runtime settles drafts at
start and every hour. To see what it would settle, run
`npm run docs:reconcile -- --dry-run` from `control-panel/team/`; run it without the flag only
with the runtime stopped, because the runtime is the library's only writer.

**A stuck run.** `status` in `#hq` shows who is working on what. A run that never ends: post
`restart` in `#hq`, which stops open runs, says which, and starts again; the person who asked can
then ask again. The run's every tool call, with the rule that allowed or refused it, is in
`control-panel/data/team/runs/<run-id>.jsonl`; the panel's live state is
`control-panel/data/team/task-status.json`. `npm run --silent idle` exits 0 when no run is live
and 1 when one is, which is how the server's sync restarts the team only between runs.

**Where the money is read.** The Admin page shows today's spend per person and for the team. Each
run's cost is one line in `control-panel/data/team/team-runs.jsonl`. `npm run spend-report --
--days 7` breaks the paid route's cost down by day, agent and route, and shows how much came from
the prompt cache. With usage credits (extra usage) switched on for the Claude plan, a run that
reaches the plan's limit carries on and is billed as overage, so no usage-limit card appears; see
"When the subscription runs out".

**The sandbox's uv cache.** Sandboxed commands use their own uv cache, apart from the user's
`~/.cache/uv`: `.cache/team-sandbox-uv` at the repo root, or `$TEAM_DATA_DIR/sandbox-uv-cache`
when `TEAM_DATA_DIR` is set. Deleting it is safe: the next run fills it again.

**Jobs outside the runtime.** The server's systemd timers sync the company repo every 15 minutes,
pull the pipeline at 06:30 (`gtm-os/pipeline.json`, which Campaigns reads), refresh the
outbound scorer hourly, and scan the wiki's new sources at 07:00 for Intel's ingest. `deployment.md` covers them.

## Next steps

An agent's report ends with the next steps it recommends, each naming the agent that should act and
why. They are recommendations for you to read: none of them starts work. To run one, ask that agent
in `#hq` or on the Team page. Within a conversation an agent may hand the thread to another, and the
thread says who has it.

Agents could suggest runs to each other from 2026-11-01 to 2026-11-22; you started nearly every run
yourself, so that went, with the task queue.

Comms, Social and Demand were retired on 2026-11-03 and Head of Marketing on 2026-11-22: their
cards are gone, and a job or thread that names one goes to Campaigns. Enablement is parked: its
card stays, with Campaigns as its successor, so it can come back by being enabled. Search became Web. Strategy
became Company on 2026-11-22, and Brand took the brand contract from it; Company keeps the
`#strategist` channel. After pulling this change, run `npm run slack-setup` again to
create `#brand` and `#campaigns`.

## After a template update

A company clone takes engine changes with `git fetch upstream && git merge upstream/main`
(`README.md`). The team's code, cards and skills arrive that way; the roster, the channels and
the approved work are the company's and do not. After a merge that touched `control-panel/` or
`.cline/agents/`:

1. Stop the runtime first, so no run lands halfway through: stop the terminal one, or
   `install-launchd.sh uninstall`. On a server the sync timer holds an update back while runs are
   live, and `restart` in `#hq` applies it.
2. Install and check, as at setup: `cd control-panel && npm install && cd team && npm install`,
   then `npm run typecheck && npm test`.
3. Read step 2 of Setup for any Slack scope or event added since your app was made, add it, and
   reinstall the app.
4. Install anything Setup now lists that the machine lacks (`pandoc` and `typst` since
   2026-11-03).
5. Compare the roster with `roster.example.yaml`. A new agent card is off until you list it under
   `enabled`; a card marked `parked` hands its work to its `successor` (`enablement` to `campaigns`),
   so a roster that enabled the parked one should enable the successor. Copy any new job under
   `schedule` you want; an older roster's `requests:` block is ignored and can go, then run `npm run slack-setup` to create
   the new agents' channels. Commit the roster.
6. Merge the update into `main` before you start the team. Runs and the router read
   `team-approved`, and each run brings `main` into it first, so a card or skill on any other
   branch is invisible to them; the start line in `#team-log` names any that differ.
7. Start the runtime again, and run `npm run probe` when the update changed `policy.ts`,
   `sandbox.ts` or the Agent SDK. Run `npm run parity` too when it changed the Agent SDK.

## Moving a company's team to the server

Run one runtime per company, never two: each would run every schedule and answer every message.
When a company's team has run cleanly on the Mac for a few days, from that company's clone:

```bash
git pull && git push                                    # the roster and cards are on GitHub
./control-panel/deploy/remote.sh move-team HOST <slug>
```

It removes this Mac's launchd service for the company first, then starts `mkt-team@<slug>` on the
box, after asking for the Slack tokens and running `npm run probe` there. The box's schedules use
this Mac's time zone. `deployment.md`, "The agent team", has the detail.

Three things change once the team runs there:

- Approved work goes to GitHub's `main` at once (`TEAM_PUBLISH=main` on the box). A and B work lands
  as the run ends and C work when you press Approve; each publish is a line in `#team-log`. Set
  `publish: none` in the roster and push it to keep everything on `team-approved` instead, as on the Mac.
- So `main` on GitHub moves without you. On the Mac, `git pull` before you start and again before
  you push.
- The box follows GitHub: a change to a card, the roster or the runtime reaches it within 15
  minutes of your push, and the team restarts to load it once no run is live.

## When the subscription runs out

A run uses the subscription when `CLAUDE_CODE_OAUTH_TOKEN` is set in `.env`, and the company's
paid route when it is not. The paid route is OpenRouter when `OPENROUTER_API_KEY` is set and
`ANTHROPIC_API_KEY` otherwise. Both run the same Claude models. With no token every run is on the
paid route, and each task stops at `caps.api_per_run_usd`. Over time the runtime holds only each
person's daily budget (set on Admin); the company's total is held by each key's own limit. On OpenRouter, set a credit limit on the key; on the Anthropic key, set a
monthly spend limit on its workspace in the Anthropic Console. OpenRouter picks the provider from
the account's data policy: with zero data retention (ZDR) on, it excludes Anthropic's own endpoint
and Amazon Bedrock serves the runs. OpenRouter supports Claude Code only on Anthropic, so check the
paid route with `npm run parity` (see "When something goes wrong") whenever the Agent SDK version
changes.

When a run hits the plan's usage limit and budgets apply (above) with a paid key set, the run goes
on with the paid key and nobody is asked: each person's budget already decides what they spend.
Otherwise the runtime pauses every waiting run and posts a card with three choices: wait for the reset, continue at extra cost on the paid route, or cancel. Continuing
covers the rest of that conversation: later replies in the same thread go on the paid route with no
new card, and each
one puts a line in `#team-log`. A new thread asks again, and so does a thread handed to another
agent. A scheduled run outside a conversation asks each time. On the paid route a run stops at
`caps.api_per_run_usd`. A reply in a thread resumes the session, and the cap and the log count only
what that reply added, never the session's running total. Every run's cost, turns and tokens go to `control-panel/data/team/team-runs.jsonl`, and the Friday review
reports the week.

With both `OPENROUTER_API_KEY` and `ANTHROPIC_API_KEY` set, the Anthropic key is the backup. When
the OpenRouter key has under $1 of its credit left, or refuses a run for credit, new paid runs bill
the Anthropic key until the OpenRouter period resets, within the workspace's limit at Anthropic. A
run refused partway starts again once on the backup. When Anthropic refuses for credit too, the
runtime holds that key out for an hour, paid work waits, and subscription work carries on.

Every page's header shows a spending badge to every user. Its first line names who pays for new
work: "On Subscription" while the plan's allowance lasts, "On OpenRouter" with this period's spend
against the key's limit, or "On Anthropic (backup)". Its second line is a bar and when the period
resets. It turns amber once four fifths is spent ("running low") and while the backup pays, and goes
solid amber with the time work resumes when extra spending has stopped. "In use" marks paid runs
going now. Clicking it opens the detail: OpenRouter's period figure, the per-task cap, the backup,
and what happens when the money runs out. The runtime writes the figures to
`control-panel/data/team/status/spend.json`; when they are more than 15 minutes old the badge says
so rather than show a stale number. Admin names the provider serving now. To see the backup
path without spending the credit, set `TEAM_SIMULATE_CREDIT_OUT=1` in `.env` and restart the runtime.

## The agent harness switch

Admin has an "Agent harness" section. Claude Code runs every task by default. An approver can
switch it to Strands, which runs the public-web research skills (content-radar, deep-research, wiki
ingest and web-measure's Answers mode, listed in `STRANDS_SKILLS` in `team/tiers.ts`) on an OpenRouter model chosen
from a list sorted by price. Everything else stays on Claude Code. Strands needs
`OPENROUTER_API_KEY`: without it the section says so and the switch is disabled. When OpenRouter's
credit runs out, research runs go back to Claude Code until it returns, and the page says that too.
A conversation stays on the harness it started on; a later turn that cannot stay starts a fresh
session and carries the thread's text forward. The change goes to the runtime like a Team page
message, and the runtime checks again that the sender is an approver. The choice lives in
`control-panel/data/team/harness.json` and wins over `TEAM_HARNESS` in `.env`. When a benchmark
has run, each model in the list shows its latest truth, depth and cost figures beside it.

### The benchmark

`npm run bench` (in `control-panel/team`) runs every agent harness and model the suite names on the
same public-web research tasks and scores them the same way. The suite is company data in
`research/<slug>/team/bench.yaml`: a budget per refresh, a cap per run, the number of repeats, the
anchors (the first is what everything else is compared with), the challengers and the cases, each
pinned to a base commit. A minimal one:

```yaml
budget_usd: 25
run_cap_usd: 3
max_turns: 200   # the ceiling; the dollar cap is what should stop a run
repeats: 3
judge: { model: anthropic/claude-opus-5.5 }
anchors:
  - { harness: claude-code, model: claude-opus-5-5 }
challengers:
  - { harness: strands, model: deepseek/deepseek-v4.1-flash-1017 }
cases:
  - { name: radar-harness, agent: intel, base: f0ac0b8, output: "research/<slug>/intel/radar/*/findings.md", task: "Run today's content radar and write the findings." }
```

Pick challengers from `npm run bench -- --catalogue [words]`, which lists the OpenRouter models that
take tools, cheapest first. `npm run bench -- --dry-run` prints what each cell would cost and which
cells the budget drops, and spends nothing. A plain run then works through the cells one at a time,
each as a trial on the API, so it bills the API key and OpenRouter. Earlier trials of the same
harness, model, base and task count, so a refresh pays only for what is new; `--refresh` counts only
today's runs. Each run is scored for truth with `gtm.py eval`, for depth as its share of every source
and figure the case's runs verified, and by a blinded judge comparing it with an anchor run in both
orders. Results land in `research/<slug>/work/eval/bench/<date>/` as `results.json`, which the Admin
page reads, and `report.md`, which states the rule a challenger must meet. The rule names candidates;
you decide.

Two rules keep a result about the model rather than the setup. `max_turns` sits above the
production turn limit (`caps.max_turns`, 80), because a model that runs one tool per turn reaches 80
turns long before it reaches $3; if a challenger needs more turns to finish, the roster needs them
too before the switch goes on. And a run the provider refused (rate-limited, overloaded) is not a
result: the bench waits 90 seconds and runs the cell again under a new label, twice at most, and
never counts the refused run.

To see the card without waiting for a real limit, set `TEAM_SIMULATE_USAGE_LIMIT=1` in `.env`,
start a run, and remove the line afterwards. Every subscription run then reports the limit at once.

Check the current consumer terms before you rely on a subscription token for unattended runs. A
Pro plan will reach its limit quickly with several agents running daily; Max gives more room.

## When something goes wrong

After changing `policy.ts` or `sandbox.ts`, or upgrading the Agent SDK, run the live probe from
`control-panel/team/`. It runs a fixed list of commands through a real run on the mechanical tier (Haiku 5.5), about a cent of
subscription usage, and fails unless every limit above held:

```bash
npm run probe
```

When OpenRouter serves the paid route, check that it still does what a run needs, the same way
Anthropic does, with the parity check from `control-panel/team/`:

```bash
npm run parity            # both routes: the subscription (Anthropic) and OpenRouter
npm run parity -- --paid  # OpenRouter alone, when no subscription token is set
```

It runs the same small tasks on both routes, with the models and effort levels a real run uses: a
reply on each tier, a repeat call that must read the prompt cache, and a file read through a tool.
It then checks that no API error came back inside a successful result, that the runtime's cost
equals what OpenRouter billed (the caps depend on it), and names the provider that served the
calls. It costs about 4 cents on OpenRouter and takes three or four minutes, most of it waiting
for OpenRouter's usage counter. It exits 1 on any failure, and says when a check failed on
Anthropic too, which means the fault is not the provider's. The last result, with the SDK version
it ran on, is kept in `control-panel/data/team/parity.json`.

Run it whenever `control-panel/team/package-lock.json` moves the Agent SDK to a new version,
before that commit ships, and after any change to the OpenRouter key or account. The box installs
exactly what the lockfile names (`npm ci`), so the version you checked on the Mac is the version
that runs there.

On Linux (Phase 4) the sandbox needs `bubblewrap` and `socat` installed; without them a run
refuses to start rather than running unconfined.

A run that fails a gate or hits an error stops and says why in `#team-log`. Nothing retries on its
own. Every tool call a run made, with the rule's decision and its reason, is in
`control-panel/data/team/runs/<run-id>.jsonl`; a refusal you did not expect is explained there. A landing that conflicts with work landed since the run started is refused and reported; the
run's branch is removed, so re-run the task. Two runs adding ledger rows at once is not a conflict:
the later run's rows take the next free IDs, its tags follow, and the landed note says which moved. A restart of the runtime discards runs that were in
flight, because their worktrees cannot be resumed, and a card left open from before the restart
says so when clicked. On start, the runtime and `npm run run-once` both remove the worktrees and
`team/*` branches that dead runs left behind, and leave a live run's alone. A tool call no rule
settled is refused and named as a policy gap at the end of the run's summary; report it, because
it means `policy.ts` needs a rule.

Each run first brings your new commits on `main` into `team-approved`. When they conflict with
approved work, the run stops and says so; merge `team-approved` into `main`, resolve it there, and
the next run carries on. A card waiting on you does not hold up the schedule: other runs start
while it is open.

A run sees `main`, not the branch you have checked out, and so does the router: it offers an agent
only the skills on `team-approved`. A skill added on a branch is refused by name ("not on main
yet") until that branch is merged into `main`. When the checked-out tree holds skills or agent cards
that are not on `main`, a branch or an uncommitted edit, the start line in `#team-log` is followed by
one naming them. A deploy alone never raises it: the runtime brings `main` into `team-approved` first.

To try a branch before merging it, set two lines in the roster and restart the runtime:

```yaml
base_branch: engine/my-change
approved_branch: team-approved-test
```

Runs then start from that branch, and approved work lands on `team-approved-test`, so `main` and
`team-approved` stay as they were. The runtime refuses a `base_branch` without its own
`approved_branch`, because approved test work on `team-approved` would reach `main` with your next
merge of it. When the test is done, remove both lines, restart, and delete the test branch with
`git branch -D team-approved-test`; merge `engine/my-change` into `main` only when you decide to.
