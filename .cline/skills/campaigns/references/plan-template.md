# Campaign templates

`campaigns` writes from three templates: the campaign plan, one campaign, and a decision-log entry.
Load this file at the start of Plan mode or Campaign mode.

The table column names and frontmatter keys below are a contract. The control panel's Performance
page reads them (`control-panel/server/state/scorecard.ts`), so a key renamed here and nowhere else
drops a row from the page. Add a column or key instead of renaming one.

## The campaign plan

`research/<slug>/campaigns/plan.md`. One file, amended in place, with no date in its name:
exactly one plan is of record at a time, and its Amendment Log is its history.

The objectives are not here. They are `company.md`'s "What we are testing now", with their
measures, baselines, targets and kill criteria, and the plan points at them by ID. A plan that
restates them is a copy that goes stale the day `company.md` changes.

Its sections are unnumbered on purpose. `verify` finds kill criteria and owners by searching for
the literal heading `## Execution Plan`, and a numbered heading would hide the workstreams from
that check.

```markdown
---
company: <Company>
slug: <slug>
document: Campaign plan
status: draft               # draft | approved
version: 1
approved: <date>            # the date of the latest approval
last_reviewed: <date>
horizon: <date> to <date>   # ninety days from approval; the Performance page reads the last date
derived_from: company.md @ <company.md last_reviewed> (v<company.md version>)
next_review: <date>
---

# <Company>: campaign plan

> Agreed with <who> in `campaigns` Plan mode. Executes `company.md` and never revises it. The
> objectives are `company.md`'s "What we are testing now".

## Channels

Where we will be present, and why each one reaches a buyer `company.md`'s Buyers section names.

| Channel | Role | Why it reaches the buyer |
|---|---|---|
| <channel> | <what it does for an objective> | <evidence, tagged> |

Publication venues for bylined content (LinkedIn or X articles, the company blog, contributed
articles, Hacker News, promotion posts) are rows here too, each naming whose byline it carries.
`.cline/shared/references/distribution.md` profiles each venue. A social account that posts
through `social-ops` names its channel key from that skill's `site.json`.

**Not doing in this horizon:** <each channel considered and refused, with the reason>.

## Execution Plan

One row per workstream. Each workstream is a campaign with its own directory.

| ID | Workstream | Objective | Owner | Skill | Cost | Start | End | Kill criterion |
|---|---|---|---|---|---|---|---|---|
| W1 | <...> | O1 | <person> | `content` | <money or time> | <date> | <date> | kill if <result> by <date> |

## Calendar

| Week of | What ships or runs | Workstream |
|---|---|---|
| <date> | <...> | W1 |

## Review cadence and amendment triggers

Review: the `performance` week review every Friday; the plan itself every <cadence>.

Amend in Plan mode, on agreement, when any of these holds:

- an objective sits further from its target than `kpi-targets.json` `watchBand` at two reviews running
- `verify` warns that this plan's `derived_from` pin is stale, because `company.md` moved
- a workstream's kill criterion fires
- the signal report argues the market changed direction

## Risks

<What could make this plan wrong, and the early sign of each.>

## Open actions

| ID | Opened | Action | Owner | Status | Result |
|---|---|---|---|---|---|
| X1 | <date> | <what> | <skill or person> | open | |

## Amendment Log

| Version | Date | What changed | Why | Agreed by |
|---|---|---|---|---|
| 1 | <date> | First approved plan | <...> | <who> |
```

## One campaign

`research/<slug>/campaigns/<id>/campaign.md`. The `id` is the join key: a post's frontmatter
`campaign:`, the `utm_campaign` on every link it carries, and this directory's name are the same
string, lower case with hyphens. Pick it once; renaming it orphans every post already counted.

```markdown
---
id: <id>
workstream: W1                 # the Execution Plan row, if it has one
name: "<the campaign in the user's words, as the Performance page shows it>"
serves: [O1, O3]               # objective IDs from company.md's What we are testing now
owner: "<person>"
from: <date>
to: <date>
status: draft                  # draft | live | ended
channels: ["<channel row from plan.md>"]
schedule: "<where the dates live, or the dates>"
target: "<what counts as working, in plain words>"
stop: "<the kill criterion, in plain words>"
stop_check: <date>             # the day the stop rule is read; the console's Home flags it from a week before
---

# <W1>: <id>

## Theme

<The one thing this campaign says, pointing at the company.md Messaging row it carries.>

## Pieces and channels

| Piece | Writer | Channel | Date | Status |
|---|---|---|---|---|
| <title> | `content` | <channel> | <date> | brief |

One row per piece, the date as YYYY-MM-DD, the status one of `brief`, `drafting`, `approved`,
`scheduled`, `published` or `cut`. The console shows this table on the campaign's page and the
next dated rows on Home, and links a piece to its document in the library when the titles match.

## Results

Filled from the Performance page at each Friday review: posts, reactions, clicks and visitors by
`utm_campaign`, each with its source and dates. Missing data is written as missing.
```

## A decision-log entry

`research/<slug>/campaigns/decision-log.md`, newest last, append-only. An entry is never edited
after the session that wrote it; a changed decision is a new entry naming the one it replaces.

```markdown
### <date> `<id>`

Section: <plan heading it binds>. Status: active.

<What now holds, and why, in a few sentences. The user's agreed words verbatim.>
```
