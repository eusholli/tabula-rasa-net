# Operating plan templates

`cmo` writes from three templates: the marketing operating plan, the action ledger, and a launch
or campaign sub-plan. Load this file at the start of Plan mode, and at Phase 5 of Review mode
when the ledger is written.

The table column names below are a contract. The control panel will parse these tables by header
name once it displays the plan, so a column renamed here and nowhere else breaks the display. Add
a column at the end of a table instead of renaming one.

## The operating plan

`research/<slug>/cmo/operating-plan.md`. One file, amended in place, with no date in its name:
exactly one plan is of record at a time, and its Amendment Log is its history.

Its sections are unnumbered on purpose. `verify` finds kill criteria and owners by searching for
the literal heading `## Execution Plan`, and a numbered heading would hide the workstreams from
that check. An unnumbered document also stays clear of the numbered-sequence check, which exists
for documents that cross-reference their own sections.

No word budget and no retention gate apply. The ninety-day horizon keeps the plan short; if a
real plan outgrows that, the budget gets argued then.

```markdown
---
company: <Company>
slug: <slug>
document: Marketing operating plan
status: draft               # draft | approved
version: 1
approved: <date>            # the date of the latest approval
last_reviewed: <date>       # the same date; sub-plans pin against it
horizon: <date> to <date>   # ninety days from approval
derived_from: strategy.md @ <strategy.md last_reviewed> (v<strategy.md version>)
---

# <Company>: marketing operating plan

> Agreed with <who> in `cmo` Plan mode. Executes `strategy.md` and never revises it. Citations
> resolve against `company_specification.md`'s Source Ledger.

## Objectives

What the next ninety days must move: three to five objectives, each one measured.

| ID | Objective | Measure | Baseline | Target | By |
|---|---|---|---|---|---|
| O1 | <what changes, for the buyer or for us> | `geo.citation_rate.overall` | <value, date> | <value> | <date> |
| O2 | <...> | manual: <named measure> | <value, date> | <value> | <date> |

A measure in backticks is a `kpi-targets.json` key, and that file holds its target too, with
`"objective": "O1"` on the target. A manual measure has no computed metric; every review reports
it by hand, naming where the number came from.

## Channels

Where we will be present, and why each one reaches the buyer `strategy.md`'s The Stakes section names.

| Channel | Role | Why it reaches the buyer |
|---|---|---|
| <channel> | <what it does for an objective> | <evidence, tagged> |

Publication venues for bylined content (LinkedIn or X articles, the company blog, contributed
articles, Hacker News, promotion posts) are rows here too, each naming whose byline it carries.
`.cline/shared/references/distribution.md` profiles each venue. A social account that posts
through `social-ops` names its channel key from that skill's `site.json`, so the plan and the
script agree on which account speaks for which site.

**Not doing in this horizon:** <each channel considered and refused, with the reason>.

## Execution Plan

| ID | Workstream | Objective | Owner | Skill | Cost | Start | End | Kill criterion |
|---|---|---|---|---|---|---|---|---|
| W1 | <...> | O1 | <person> | `content-writer` | <money or time> | <date> | <date> | kill if <result> by <date> |

## Calendar

| Week of | What ships or runs | Workstream |
|---|---|---|
| <date> | <...> | W1 |

## Review cadence and amendment triggers

Review: `cmo` Review mode every <cadence; monthly by default>, after a `geo-audit` spine run.

Amend in Plan mode, on agreement, when any of these holds:

- an objective sits further from its target than `kpi-targets.json` `watchBand` at two reviews
  running
- `verify` warns that this plan's `derived_from` pin is stale, because `strategy.md` moved
- a workstream's kill criterion fires
- the signal report argues the market changed direction
- <a trigger specific to this plan>

## Risks

<What could make this plan wrong, and the early sign of each.>

## Amendment Log

| Version | Date | What changed | Why | Agreed by |
|---|---|---|---|---|
| 1 | <date> | First approved plan | <...> | <who> |
```

## The action ledger

`research/<slug>/cmo/actions.md`. Every action a briefing recommended and the user approved, one
row each: opened at Review mode Phase 5, closed at a later Phase 0 on evidence. It is a human
process with an artifact: no subcommand, no `verify` gate, no `[S#]` apparatus. A row is a commitment, not a claim.

```markdown
# <Company> action ledger

Opened by a `cmo` review and closed by a later one, on evidence. Doctrine:
`.cline/skills/cmo/references/operating-plan-template.md`.

| ID | Opened | Action | Workstream | Owner skill | Class | Expected effect | Status | Closed | Result |
|---|---|---|---|---|---|---|---|---|---|
| X1 | <date> | <action> | W1 | `content-writer` | C | <the objective or metric it should move> | open | | |
```

- **ID** runs `X1`, `X2` and so on, and is never reused. It is not `A1`, which is an Assumption
  Ledger ID. A Next sessions entry in a briefing names the ID it serves.
- **Workstream** is an Execution Plan ID, or `outside plan: <reason>`. A run of outside-plan rows
  is an amendment signal.
- **Class** is A, B or C, as `.cline/shared/references/marketing-loop.md` defines them.
- **Status** is `open`, `done` or `dropped`. A dropped row carries its reason in Result, because
  deciding not to do something is a result.
- **Result** names the evidence the row closed on: the commit, the artifact, the metric's
  movement. A `done` with no evidence named is still open.
- **Retention.** Once more than 30 closed rows accumulate, move the oldest closed rows to
  `research/<slug>/cmo/actions-archive.md`. Archive, never delete: a dropped action records what
  we chose not to do.

## A launch or campaign sub-plan

`research/<slug>/cmo/plans/<date>-<name>.md`. One per launch or campaign, written in Plan mode
with the same debate and the same gate as the operating plan. It executes one workstream, and
the frontmatter says which. A planning document written before `cmo` owned plans is moved here
and given this frontmatter the first time Plan mode reads it; its body keeps its own structure,
but it gains a `## Execution Plan` section with owners and kill criteria if it lacks one.

```markdown
---
company: <Company>
slug: <slug>
document: <Launch or Campaign> plan, <name>
status: draft               # draft | approved
version: 1
approved: <date>
last_reviewed: <date>
serves: W<n>                # the operating-plan workstream this plan executes
play: <play-slug>           # a campaign: the strategy.md section 10 play it carries; omit for a launch
derived_from: operating-plan.md @ <operating-plan last_reviewed> (v<operating-plan version>)
---

# <Company>: <name>

## Goal

<The objective this moves, by how much, and by when.>

## Execution Plan

| Step | What | Owner | Skill | Cost | Date | Kill criterion |
|---|---|---|---|---|---|---|
| 1 | <...> | <person> | <skill> | <money or time> | <date> | kill if <result> by <date> |

## Calendar

| Week of | What ships or runs | Step |
|---|---|---|

## Pieces and channels

A campaign only. One row per piece: what it is, who makes it, the channels it goes out on, and the
date. A piece Content writes is a next step to Content; a post or pitch is Campaigns' own.

| Piece | Made by | Channels | Date | Status |
|---|---|---|---|---|

## Results

A campaign only. Filled at each review against the objective in Goal: the figure, its date and its
source on the same line. Empty until the first piece ships, and it says so.

## Risks

<What could make this plan wrong, and the early sign of each.>

## Amendment Log

| Version | Date | What changed | Why | Agreed by |
|---|---|---|---|---|
| 1 | <date> | First approved version | <...> | <who> |
```
