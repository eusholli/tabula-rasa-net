# The budget

Loaded by `campaigns` when a campaign spends money or a session writes `budget.md` by hand. It
moved from the retired `cmo` skill on 2026-11-22.

## The ledger, `campaigns/budget.md`

One ledger for money the plan spends, across workstreams. `paid-media`'s `spend.json` and a
`comms` entry fee are the sources; neither skill writes here. Their run names the line in its
summary, and `campaigns` adds it in its next run.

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
proposal goes in the plan's Open actions with a Cost flag. `Spent` comes from a named file and
date, never from memory or a platform's dashboard read in chat. A line whose spend passes its
approval is the first item in the next Friday review.
