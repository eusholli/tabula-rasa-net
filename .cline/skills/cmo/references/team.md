# cmo in the agent team: the budget and the week

Loaded when `cmo` runs as the `head-of-marketing` agent (`.cline/agents/head-of-marketing.md`), or
when a session writes `budget.md` by hand. The roster, the run classes and the
runtime are `.cline/shared/references/agent-team.md`; this file holds what `cmo` writes for the
team. The task queue, `cmo/queue.json`, was retired on 2026-11-22.

## The budget, `cmo/budget.md`

One ledger for money the plan spends, across workstreams. `paid-media`'s `spend.json` and a
`comms` entry fee are the sources; neither skill writes here. Their agent names the line in a run
summary, and `cmo` adds it in its next run.

```markdown
---
document: budget
currency: USD
period: 2026-Q4
last_reviewed: 2026-11-01
---

# Budget

| Workstream | Line | Approved | Approved on | Spent | Source | Left |
|---|---|---|---|---|---|---|
| W3 paid test | li-vpe-2026-11 | 500 | 2026-11-03, the user in #approvals | 220.50 | paid-media/spend.json 2026-11 | 279.50 |
| W5 events | ELC 2027 entry | 0 | not asked | 0 | comms/calendar.md | 0 |
```

`Approved` is the user's number, never a proposal: a line with no approval stays at 0 and the
proposal goes in the briefing's action list with a Cost flag. `Spent` comes from a named file and
date, never from memory or a platform's dashboard read in chat. A line whose spend passes its
approval is the first item in the next briefing and the next Friday review.

## Week mode

Short dated files, Class B in a team run, so each lands on `team-approved` without a card.
Neither changes the operating plan, the action ledger's open rows or `kpi-targets.json`; anything
that would is a next step for the user.

The Monday plan of the week was retired on 2026-11-22 with the task queue (`agent-team.md`,
"Hand-offs").

**Friday, `cmo/weeks/<date>-review.md`.** The runtime puts the week's numbers in the prompt (runs
by outcome, cost by credential, cards by type, stopped runs). Write: what landed this week, with the
file each run changed; what waits on the user, oldest card first; the runs that stopped and why;
cost against the caps in `roster.yaml`; and the card counts against `agent-team.md`'s kill criteria.
A milestone the week missed gets one line naming it and the action row behind it.

Both files are gated: `gtm.py verify --file` until they pass. Numbers read from the run log carry
`[Inferred]` with the source named on the same line.
