# The agent team: roles, autonomy, and the rules that stop agents fighting

Loaded by the team runtime (`control-panel/team/`), by `cmo` when it writes the task queue, and by
anyone adding an agent card under `.cline/agents/`. `marketing-loop.md` is the cycle; this file is
who runs which part of it without a person starting the session, and what they must stop and ask.

## Why this exists, and what it reverses

Until 2026-10-31 no skill ran unless a person started a session. On 2026-10-31 the user adopted a
team of agents that run Class A and Class B work on a schedule and bring Class C work to Slack for
approval. That reverses the no-cron doctrine in `.cline/skills/README.md` and the 2026-08-08
decision against scheduled report generation, for runs made by the team runtime only. Both texts
stay where they are as history, each with a dated note pointing here.

The doctrine that a person decides is unchanged. What moved is who starts the session: a schedule or
another agent can now start one, and the decision of record still waits for the user.

## The roster

The user is the CEO of the team. They set goals, which `cmo` turns into operating-plan objectives in
Plan mode, and they approve every Class C action. Each agent below has a card in
`.cline/agents/<role>.md` naming the skills it may load, the artifacts it owns, its KPIs and its
model.

| Agent | Skills it runs | Owns (single writer) |
|---|---|---|
| `head-of-marketing` | `cmo`, `client-update` | `cmo/` (plan, briefings, `actions.md`, `queue.json`, `budget.md`), `kpi-targets.json`, `client-update/` |
| `intel` | `wiki`, `content-radar`, `deep-research`, `company-spec` harvest and diff | `wiki/`, content-radar findings, `deep-research/` |
| `strategist` | `strategy`, `company-spec`, `brand-kit` | `strategy.md`, `company_specification.md`, the ledgers' hygiene, `brand-kit/` |
| `content` | `content-writer`, `content-interviewer`, `video` | `research/content/`, `authors/`, `video/` |
| `web` | `website-builder` | `website/`, the site's decision records |
| `search` | `site-ops`, `geo-audit`, `site-audit` | `site-ops/`, `geo-audit/`, `site-audit/` |
| `social` | `social-ops` | `social-ops/` |
| `demand` | `outbound`, `lifecycle`, `paid-media` | `gtm-os/`, `lifecycle/`, `paid-media/` |
| `comms` | `comms` | `comms/` |
| `enablement` | `enablement` | `enablement/`, `battlecards/` packaging (content stays with `strategist`) |
| `ops` | `content-review`, `website-review`, `update-check`, `pipeline-pull`, `gtm.py funnel` | the run log, the landing of approved work on `team-approved` |

Paths are under `research/<slug>/` unless they name a repo-root file. The Source and Assumption
Ledgers stay shared registers: any agent appends with `gtm.py ledger-add`, and only `strategist`
edits existing rows. Two runs that start together both see the same highest ID, so both write the
next one. At landing the runtime gives the later run's new rows the next free IDs after what
landed first, moves that run's own tags to match, and maps a row whose source already landed onto
the existing row (`control-panel/team/registers.ts`). The landed note names every ID it moved.

## Autonomy: the three classes, mapped to Slack

The classes are the ones `marketing-loop.md` already defines. The team runtime adds only where each
one lands.

| Class | Runs when | What reaches Slack |
|---|---|---|
| A, mechanical | on its schedule, or when another agent queues it | its closing message, and one line in `#team-log`. A paid A run (`harvest`, the geo-audit spine) needs an approval card first |
| B, delegable | on its schedule, or when `cmo` queues it | its closing message, and a line in `#team-log` with the full summary in its thread. It lands on `team-approved` without a card, never on `main`, except under `publish: main`, where it is pushed to `main` like any landing |
| C, human-gated | only after the user presses Approve | its closing message, and an approval card in `#approvals` with the review skill's plain-language account of the diff |

No run is silent. On 2026-11-01 the user chose to see what a scheduled job finds as if they had
asked for it, so every run's closing message, and every stop, failure, conflict or rejection, goes to
a place the user reads: the thread they asked in; for a run another agent requested, the thread its
chain started in, labelled with who asked; and for a schedule or queue row, a new post in `#hq`
headed by the agent and the job. A reply under that post goes to the same agent. A card waits in
`#approvals`, and the conversation links to it. A run that found nothing new says so in one line.
`#team-log` stays the ordered record, one line per step.

Publishing, sending, enabling spend, committing to `main`, and any edit to `strategy.md`,
`company_specification.md` or `brand-contract.md` are Class C without exception. A Class C card names
what the action changes outside the repo, and nothing changes there until the user approves it.
A card nobody decides within 72 hours (`card_expiry_hours` in the roster) is rejected, the
usage-limit card cancelled, and `#team-log` says so. The user chose this on 2026-11-01, so a
forgotten card frees its run and its locks rather than holding them indefinitely; silence is a no.

Approval fatigue is the risk in this design: a user who sees forty cards a day approves them
unread. So the runtime batches a run's changes into one card, B work never raises a card, and a
card type that appears more than five times a week goes into the Friday review as a candidate to
move into a hook or a lower class, on the user's decision.

## Rules that keep agents from fighting

1. One writer per artifact. The roster's last column is the whole list. An agent that needs a change
   in another's artifact queues a task for its owner rather than making the edit.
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
   and to the run's conversation with the output, and the agent does not retry or guess past it. The user or `cmo` decides what
   happens next.
5. A run never acts on a stale decision. If `verify` reports a stale `derived_from` pin on the plan
   or on `strategy.md`, execution runs wait and `cmo` queues the Plan or strategy session first.

## Hand-offs

Until 2026-11-01 agents did not message each other. On 2026-11-01 the user chose to let an agent ask
another to run, through requests the runtime records, so that a radar finding or a GEO gap reaches
the agent that acts on it the same day rather than at the next weekly plan. A request is a proposed
run, never a conversation: the files below are still the contract, and the request only points at
one. Agents hand off three ways:

- `cmo/queue.json` is the task board. Each row has `id`, `agent`, `skill`, `mode`, `action`
  (the `actions.md` id it serves), `class`, `depends_on`, `status` and `run_id`. `cmo` writes it in
  the same step as a briefing; the runtime reads it and moves `status`.
- The artifacts themselves, with their `derived_from`, `spec_ref` and `strategy_ref` pins, are the
  contract between stages. A downstream agent reads the upstream file; it never receives a summary
  of it from the upstream agent.
- A direct request in an agent's Slack channel becomes a queue row with `action: adhoc` and the
  class of the work it asks for.
- An agent request. A run ends its closing message with a `team-request` block naming `to`,
  `skill`, `class`, `task` and `source`, the repo path of the file that prompted it. The runtime
  (`control-panel/team/requests.ts`) records it in `control-panel/data/team/requests.jsonl`, so the
  single-writer rule holds and `queue.json` stays `head-of-marketing`'s. Only the routes in
  `roster.yaml` `requests.routes` are allowed. A request on an untrusted route raises a card in
  `#approvals`: Approve, Approve and trust route, or Reject. A trusted route starts the run at once.
  Trust only skips that card: Class C work inside the requested run still raises its own, so a
  trusted route can never publish, send, spend or change a decision of record. `untrust <route>` or
  `untrust all` in `#hq` takes trust away at once; trust is runtime state in
  `control-panel/data/team/trusted-routes.json`, never company data. Guards: `max_hops` (2) hand-offs per chain, no
  request to an agent already in the chain, `route_daily_cap` (3) per route per day, and every
  requested run counts against the API caps. Each request, decision, start and finish is a line in
  `#team-log`, tagged with its chain id so a cascade reads in order.

## Cadence

| When | Who | What |
|---|---|---|
| Daily | `intel`, `search`, `social`, `ops` | the existing launchd pulls, plus a wiki ingest of the day's queue and a `gtm.py diff` (Class A and B) |
| Monday | `head-of-marketing` | plan of the week in `#hq`: what the queue holds and which cards to expect |
| Friday | `head-of-marketing`, `ops` | weekly review in `#hq`: what shipped, what is waiting on the user, run cost, card counts |
| Monthly | `search`, then `head-of-marketing` | site-audit and the geo-audit spine, then `cmo` Review mode and a fresh queue |
| Quarterly | `strategist`, `head-of-marketing` | the full spec and strategy revisit, then `cmo` Plan mode, all Class C |

The instance's `research/<slug>/team/roster.yaml` holds the times, the Slack channel IDs, which
agents are enabled and the spend caps. It is company data and never goes upstream.

## Cost and credentials

Runs use the user's Claude subscription through `CLAUDE_CODE_OAUTH_TOKEN` (made with
`claude setup-token`). When a run hits the plan's usage limit, the runtime pauses the queue and posts
a card offering to wait for the reset or to continue on `ANTHROPIC_API_KEY`. API runs are held to
the daily and per-run caps in `roster.yaml`. Every run's cost and tokens are written to the run log
and summed in the Friday review.

## Drift and evals

Three things hold a skill's output steady today. `verify` gates every document a run writes, and a
failure stops the run. `ops` explains each diff on its card before the user decides. The skills with
scripts carry offline tests beside them (`test_lifecycle.py`, `test_paid_media.py`,
`test_social_ops.py`), and the runtime's own are `npm test` in `control-panel/team/`.

Evals are not built. The plan was 5 to 10 fixed cases per skill in `.cline/skills/<name>/evals/`,
scored by a `gtm.py eval` that the runtime would run after any change to that skill's `SKILL.md`,
pausing a skill that fails. Scoring a skill rather than its gate means running the model on each
case, which spends, so it waits for the user's word after the local smoke test. Until then a change
to a `SKILL.md` reaches agent runs unchecked except by `verify` and the card.

## Kill criteria

Stop scheduled runs and return to manual sessions if any of these holds after the first eight
weeks: the user approves more than a third of cards without opening the diff, as the card logs
show; two agents edit the same artifact in a week despite the locks; or the weekly API spend exceeds
the cap twice in a month. Each is a sign the design is costing more attention or money than it saves.

One for agent requests, checked weekly from the Friday review's request counts: a trusted route
whose requested runs end in two rejected Class C cards in a week is untrusted, and a route that is
refused at its daily cap three days in a week has its sender's card narrowed before the cap is
raised.
