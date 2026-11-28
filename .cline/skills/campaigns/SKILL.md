---
name: campaigns
description: "Plan and run the company's campaigns. Plan mode agrees the campaign plan (channels, workstreams, calendar, review cadence, risks, open actions) with the user section by section, and amends it only the same way. Campaign mode writes or updates one campaign as a bundle: its theme, the pieces it needs, the channels, the schedule, the objectives in company.md's What we are testing now it serves, its target and its stop rule. Keeps the budget and the campaign decision log. Use when the user asks for a marketing or campaign plan, a launch plan, a new campaign, what a campaign needs, or to change the plan. DO NOT USE FOR: how the week went in numbers (performance), writing a piece (content), changing what we are testing or why (company)."
compatibility: "Requires uv (Python 3.11+). Reads local repo files only and needs no network or API keys."
metadata:
  author: eusholli
  version: "1.0.0"
---

# campaigns

Manually invoked, or run by the `campaigns` agent. This skill owns the campaign plan and each
campaign under `research/<slug>/campaigns/`. It replaced the `cmo` skill's Plan mode in the
2026-11 areas refactor; `cmo`'s Review and Week modes became the `performance` skill, and its
site audit became `web-measure`'s Claims mode.

Ground rules:

- `company.md` is the decision of record. Section 9, "What we are testing now", holds the
  objectives, their measures and their kill criteria. The plan and every campaign point at an
  objective by ID and never restate it. When a campaign needs a decision `company.md` does not
  hold, or contradicts one it does, say so in one line and leave that part waiting for a
  `company` session.
- Never restate a claim's wording or figure as a rule of the plan. Point at the Terms we own row
  in `company.md` that holds it. A plan that spells the figure out goes stale the day the figure
  changes.
- Never invent numbers. A campaign's results come from the Performance page's sources, named with
  their dates, or are written as missing.
- Every workstream and every campaign carries a kill criterion: the result that would make us
  stop. Concede where a competitor is stronger. Name the proof gap behind each claim a campaign
  carries.
- Every paid action carries an explicit cost flag and runs only on the user's go. A line with no
  approval stays at zero in `budget.md`.
- The user decides. A request is the approval: write what they asked for in that session, raise
  any concern in one line, and carry on.

The company slug comes from `company.md`'s frontmatter; paths below use `<slug>`.

## Phase 0: Which mode

Read the frontmatter of `research/<slug>/campaigns/plan.md`, if it exists.

- **Plan mode** when no approved plan exists, when its `horizon` has ended, when the user asks
  for a plan or to change it, or when a Friday review's proposed amendment has been agreed.
- **Campaign mode** when the user asks for a campaign, a launch, or what one campaign needs, and
  an approved plan exists. With no plan, agree the plan first; the campaign is one of its workstreams.

Load `references/plan-template.md` for either mode.

## Plan mode

The plan is agreed with the user, not written for them. Run it on the model and effort
`model-selection.md` names: every later review is measured against it.

**Load, all cheap:**

1. `uv run .cline/shared/scripts/gtm.py spec --sections 2 7 9 --file company.md`: the messaging,
   the buyers and what we are testing now. Read a further section when a channel turns on it.
2. `research/<slug>/intel/radar/latest` and `research/<slug>/wiki/signal-report.md` when they
   exist, for what the market is saying.
3. The Performance page's sources for the baselines: `uv run .cline/skills/web-measure/site_ops.py
   report` and `uv run .cline/skills/social-ops/social_ops.py report`.
4. The existing plan, its Amendment Log, `decision-log.md`, `budget.md` and every
   `campaigns/*/campaign.md`.

**Debate, section by section.** Propose Channels, then the Execution Plan, the Calendar, the
review cadence and amendment triggers, Risks and Open actions. For each, give the evidence,
concede what it cannot know, and let the user cut, reorder or rewrite:

- A channel earns its row by reaching a buyer `company.md` names, with evidence. Record the
  channels considered and refused; a plan that says yes to everything decides nothing.
- Name the publication venues for bylined content as channels in their own right, under whose
  name, and in what order a piece moves between them (`.cline/shared/references/distribution.md`).
- A workstream the evidence cannot support at this company's size is cut, not softened.

**Approve and write.** When the user agrees the plan:

1. Write `plan.md` from the template: `status: approved`, `version` one higher for each
   amendment, `approved` and `last_reviewed` today, `horizon` ninety days on a new plan,
   `derived_from` pinned to `company.md`'s current `last_reviewed` and version, and one
   Amendment Log row saying what changed, why and who agreed.
2. Write or update one `campaigns/<id>/campaign.md` per workstream (Campaign mode, step 2).
3. Append a `decision-log.md` entry for each decision the approval settled.
4. Gate: `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/campaigns/plan.md`.
   The check is structural, so read every Execution Plan row yourself: an empty owner or
   kill-criterion cell is the failure the gate cannot see.
5. Hand the commit to the `review` skill.

**Amending** runs the same debate over the sections it touches, then the same steps. An
amendment makes each campaign pinned to the old version stale: check each in the same session.

## Campaign mode

A campaign is one bundle, so it is written once and updated in place.

1. **Agree the bundle.** The theme (the `company.md` Messaging row it carries), the objectives it
   serves, the channels from the plan's Channels table, the dates, the target and the stop rule.
   Pick the `id` once: it is the join key between posts, links and results.
2. **Write `campaigns/<id>/campaign.md`** from the template. The frontmatter is what the
   console's Campaigns pages show, in the user's words, and `stop_check` names the date the stop
   rule is read, which Home flags from a week before. `status: live` only once its first piece is
   scheduled; `ended` when its `to` date passes or its stop rule fires.
3. **Name the pieces.** One row per piece in Pieces and channels, kept current as each piece
   moves, because the campaign's console page and Home read the table. Each piece `content` writes is
   a next step to `content` naming this file as its `source`; each post `social-ops` drafts
   carries `campaign: <id>` in its frontmatter and `utm_campaign=<id>` on its link, and a
   `format` and `topic` chosen from `gtm.py growth --working` where it has three or more posts
   behind a choice, so the Friday review can score what worked.
4. **Results.** After each Friday review, when `performance` names the update as a next step or the
   user asks, write what the campaign earned under Results, from the
   Performance page's sources with their dates, and whether its stop rule fired. A campaign whose
   `stop_check` has passed with no Results shows on Home as overdue. With no figure in, Results
   opens "Not counted." and says what is missing; the console reads that as no result, and keeps an
   ended campaign on Home until its Results count something.
5. **Money.** A campaign that spends adds a line to `budget.md` (`references/budget.md`) with
   `Approved` at zero until the user names a number.
6. Gate the file with `verify --file`, and hand the commit to `review`.

## Channels this area works

The campaigns agent runs each channel with its own skill: `social-ops` (Buffer drafts),
`comms` (press, analysts, events), `lifecycle` (email to the early-access list) and `outbound`
(account sourcing and scoring). `paid-media` and `enablement` are parked: a campaign that needs
one raises it as a decision for the user.

## What this skill never does

It never edits `company.md`, a piece of content or the site, never sends or publishes, and
never changes `kpi-targets.json`: that is `performance`'s, on the user's word.
