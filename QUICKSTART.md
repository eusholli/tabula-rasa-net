# Quick start: working with the agent team

This page takes you from a fresh company clone to a team you talk to in Slack, in the order that
works. Each step names the one command or action it needs. The detail sits in three guides, linked
where you need them:

- [`control-panel/docs/team-guide.md`](control-panel/docs/team-guide.md): the agent team, in full
- [`control-panel/docs/console-guide.md`](control-panel/docs/console-guide.md): the panel, page by page
- [`README.md`](README.md): cloning the template, the skills, and taking engine updates

## How it fits together

| Part | What it is | Where you meet it |
|---|---|---|
| The agents | a marketing team, one agent per role, each owning its own documents | Slack: `#hq`, direct messages, each agent's channel |
| Approval cards | how an agent asks before it saves, spends, sends or publishes | Slack: `#approvals` |
| The panel | six pages: Home (the brief and what waits on you), Performance, Campaigns, Documents, Team, Admin | `http://localhost:3100` |
| The record | one line per step, for when you want to see exactly what ran | Slack: `#team-log` (you need not join it) |

You write to the team in plain words in `#hq`, and it sends each message to the agent that owns
the work. Nothing is saved, spent, sent or published until you say so.

## Part 1. Set it up, once per company

You need Node 20 or later, `uv`, `pandoc` and `typst` (`brew install pandoc typst`), and a clone
set up as `README.md`, "Create a company instance", describes.

1. Write `company.md` first. Every agent reads it. In a Claude Code session in the repo, run
   `/company` and answer its interview. Commit the result.
2. Make a Slack workspace for the company. One workspace per company keeps things simple.
3. Make the Slack app. At api.slack.com/apps choose Create New App, From a manifest, and paste
   [`control-panel/team/slack-manifest.yaml`](control-panel/team/slack-manifest.yaml). Install it.
   Copy the Bot User OAuth Token (`xoxb-...`). Under Basic Information, App-Level Tokens, make one
   with the `connections:write` scope (`xapp-...`).
4. Get a Claude token. Run `claude setup-token` and copy what it prints. Runs then bill your
   Claude plan.
5. Put the three tokens in `.env` at the repo root:

   ```
   CLAUDE_CODE_OAUTH_TOKEN=...
   SLACK_BOT_TOKEN=xoxb-...
   SLACK_APP_TOKEN=xapp-...
   ```

   To pay for runs past the plan's limit through OpenRouter rather than `ANTHROPIC_API_KEY`, add
   `OPENROUTER_API_KEY` too (team guide, "When the subscription runs out").

   Then check every key you have, without printing any of them:
   `uv run .cline/shared/scripts/gtm.py keys-check`.

   Every other outside account (site host, email, analytics, CRM), which of them a second company
   can share, and the order to set them up in: `.cline/shared/references/accounts.md`.
6. Install and test:

   ```bash
   cd control-panel && npm install
   cd team && npm install && npm run typecheck && npm test
   ```

7. Make the channels and the roster. From `control-panel/team/`:

   ```bash
   npm run slack-setup
   ```

   It creates `#hq`, `#approvals`, `#team-log` and a channel per agent, and writes the roster to
   `research/<slug>/team/roster.yaml`. It prints the email it made the approver: check it is
   yours, or rerun with `--approver <your email>`. Commit the roster.
8. Prove the safety limits hold: `npm run probe`. It costs about a cent. Every line must say
   PASS.

## Part 2. Start it

Run each in its own terminal. Only one copy of the team may run per company, or every schedule
runs twice.

| What | Command | Needed for |
|---|---|---|
| The team | `cd control-panel/team && npm start` | everything in Slack |
| The panel | `cd control-panel && npm run dev` | `http://localhost:3100`, the Team page included |

The team posts a start line in `#team-log` naming the agents that are on. If a second line says
some skill or agent files "are not on `team-approved`", bring it up to `main` (Part 6, step 5)
and restart.

On a Mac the panel knows you by `PANEL_USER_EMAIL` in `control-panel/.env.local`: set it to the
approver email the roster holds, or the panel's approve buttons stay hidden.

Once it has run cleanly for a few days, make the team a background service and stop the terminal
copy first: `bash control-panel/team/install-launchd.sh install`.

## Part 3. Your first week, in this order

Each step reads what the one before it wrote, so the order matters. Ask for each in `#hq`; the
agent named is the one that will answer.

| Step | Ask in `#hq` | Agent | What you get |
|---|---|---|---|
| 1 | "Let's agree what we are testing" | Company | `company.md`'s "What we are testing now": the objectives, each with a target and a kill criterion |
| 2 | "Set up the brand contract" | Brand | the voice, words and look every piece follows |
| 3 | "Agree the campaign plan" | Campaigns | the plan's channels, workstreams and calendar |
| 4 | "Start a campaign for the first objective" | Campaigns | one campaign bundle: theme, pieces, channels, dates, target and stop rule |
| 5 | nothing: it runs on its own | Intel | the radar of what buyers and competitors say, each weekday |
| 6 | "Draft a post from the top radar finding" | Content | a draft, offered on a card as Word or PDF |

The first three are conversations: the agent asks, you answer, and it writes only what you agree.
They take the longest and are worth the time, because every later piece is built on them. Turn on
more agents only when these run cleanly: uncomment the agent under `enabled` in the roster, run
`npm run slack-setup` again, and commit.

## Part 4. Every day

1. Write in `#hq`, in plain words. You never need to pick an agent. To pick one yourself,
   start with its name: `company: ...`. A direct message to the app works the same as `#hq`.
2. Reply in the thread. A thread is one conversation: the agent remembers it, even days later.
3. Say "yes, save it" when a document is how you want it, or "drop" to throw the changes away.
4. Decide the cards in `#approvals`. Approve, Reject, or Ask to question it first. A card nobody
   decides in 72 hours is rejected.
5. Check the panel's Home page: the brief at the top, then what waits on you and how each campaign
   is doing.

The commands you type in Slack:

| Type | Where | What it does |
|---|---|---|
| `status` | `#hq` or any agent channel | who is working on what, what waits on you, what is next, today's spend |
| `run <job>` | `#hq` | runs a scheduled job now, for example `run radar-daily` |
| `restart` | `#hq` | restarts the team, after an update |

An approver can start a message with `b:` to let that run save without asking; from anyone else
`b:` is ignored. Spending, sending and publishing always ask. `run` and `restart` are for
approvers only.

## Part 5. Every week

| When | What happens | What you do |
|---|---|---|
| Weekdays 07:00 | Intel posts the radar | reply under a finding to act on it |
| Weekdays 07:30, if you switch it on | Performance writes the brief Home opens with (`brief-daily` in the roster, off by default) | read it on Home |
| Weekdays 12:30, if you switch it on | Intel's midday radar pass (optional) | as above |
| Friday afternoon | Performance posts the week in numbers, with the Performance page behind it | read it; ask Campaigns to change the plan if a figure argues for it |
| Monthly, if you switch it on | Web runs the site audit and the AI-answer audit (`site-audit-monthly`, `geo-spine-monthly`) | pick the fixes worth making |
| Quarterly, when you ask | Company reviews what we are testing (no schedule runs it) | agree what stays, what goes, and what replaces it |

On a Mac, approved work waits on the `team-approved` branch. Bring it into `main` when you choose:

1. Read what landed: `git log main..team-approved --oneline`.
2. Merge it: `git checkout main && git merge team-approved`.

Never check out `team-approved` itself.

## Part 6. After a template update

When `git fetch upstream && git merge upstream/main` brings engine changes:

1. Stop the team.
2. Run the installs and tests in Part 1, step 6.
3. Read the team guide's "After a template update" for new Slack permissions, tools or agents.
   New permissions mean pasting the manifest again (App Manifest in the app's settings) and
   choosing Reinstall to Workspace.
4. Compare your roster with `control-panel/team/roster.example.yaml` and run `npm run slack-setup`.
5. Bring `team-approved` up to `main` so the team runs the new files. With the team stopped and
   nothing on `team-approved` that `main` lacks (`git log main..team-approved` prints nothing):
   `git fetch . main:team-approved`.
6. Run `npm run probe`, then start the team again. When the update moved the Agent SDK version
   and `OPENROUTER_API_KEY` is set, run `npm run parity` too (team guide, "When something goes
   wrong").

## When something goes wrong

| What you see | What to do |
|---|---|
| No reply in Slack | check the team is running; `status` in `#hq` |
| A direct message goes unanswered | the app lacks the direct-message permissions: Part 6, step 3 |
| `slack-setup` says `missing_scope` | the app lacks a permission: Part 6, step 3 |
| "... are not on `team-approved`" in `#team-log` | commit the files to `main`, then Part 6, step 5, then `restart` |
| A usage-limit card | choose wait, continue at extra cost (OpenRouter or the API key), or cancel |
| Anything else | the team guide's "When something goes wrong" |
