# cmo in the agent team: the queue, the budget and the week

Loaded when `cmo` runs as the `head-of-marketing` agent (`.cline/agents/head-of-marketing.md`), or
when a session writes `queue.json` or `budget.md` by hand. The roster, the run classes and the
runtime are `.cline/shared/references/agent-team.md`; this file holds only the three things `cmo`
writes for the team.

## The queue, `cmo/queue.json`

The Next sessions queue as data. The runtime (`control-panel/team/team.ts`, `tickQueue`) reads it
from the approved branch and starts each row whose dependencies are done and whose agent is
enabled. Write it in the same step as the briefing's action ledger (Phase 5) and in Week mode's
Monday plan, and nowhere else.

```json
{
  "written": "2026-11-02",
  "from": "research/acme/cmo/2026-11-02.md",
  "tasks": [
    {"id": "2026-11-02-1", "agent": "comms", "skill": "comms", "mode": "Draft", "action": "X4",
     "class": "C", "depends_on": [], "status": "queued", "run_id": null,
     "task": "Draft the analyst briefing pack for the W5 list, held to the January embargo."},
    {"id": "2026-11-02-2", "agent": "social", "skill": "social-ops", "mode": null, "action": "X4",
     "class": "B", "depends_on": ["2026-11-02-1"], "status": "queued", "run_id": null,
     "task": "Draft a LinkedIn post that points to the pack's public summary once it lands."}
  ]
}
```

The rules:

1. **One row per run, in dependency order.** `agent` is a card name, and the row names only work
   that card's `owns` covers; work in another agent's artifact is a row for that agent. When two
   rows would write the same file, the later one depends on the earlier.
2. **`id` is new for every row ever written.** The runtime keeps each row's status under its id in
   its own state, outside git, so a reused id is read as already done. Use `<date>-<n>`.
3. **`class` is the class of the work, not of the agent.** A row with no class runs as C. A row
   that would spend, send or publish is C whatever its skill does by default.
4. **`action` names the `actions.md` row it serves**, or `adhoc` for a direct request in an agent's
   channel. `task` is one or two sentences the agent can act on without this briefing: what, for
   which plan workstream, and the file it should produce.
5. **The runtime moves status; you never do.** Write every new row as `queued` with `run_id: null`.
   When you rewrite the file, keep the rows still queued that the new briefing still wants, drop the
   rest, and carry no row that ran: its record is in the run log and in git.
6. **The queue is not a plan.** A row for work outside the operating plan carries the same
   `outside plan: <reason>` its action row does, and Plan mode, a launch plan or a strategy change
   is a C row for `head-of-marketing` or `strategist` that every dependent row waits on.

## The budget, `cmo/budget.md`

One ledger for money the plan spends, across workstreams. `paid-media`'s `spend.json` and a
`comms` entry fee are the sources; neither skill writes here. Their agent asks through a queue row
or a run summary, and `cmo` adds the line in its next run.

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

Two short dated files, Class B in a team run, so each lands on `team-approved` without a card.
Neither changes the operating plan, the action ledger's open rows or `kpi-targets.json`; anything
that would is a C row in the queue.

**Monday, `cmo/weeks/<date>-plan.md`.** Read the open rows of `actions.md`, the operating plan's
milestones due inside 14 days, and the queue. Write: the milestones due and which rows serve them,
the queue rows to run this week and which of them will come to the user as cards, and anything
overdue with the reason it slipped. Add queue rows only for work an approved briefing already
listed or a put-off suggestion below. Post the file's first section as the plan of the week.

The prompt also carries the suggestions the user put off with Not now in the last four weeks,
each with the agent it was for and the file that prompted it. Weigh each against this week's
milestones: queue the ones that now serve one, and give each of the rest one line saying why it
still waits. A suggestion that has waited four weeks drops out of the prompt; say so in the plan
when one does, so it is not lost without a word.

**Friday, `cmo/weeks/<date>-review.md`.** The runtime puts the week's numbers in the prompt (runs
by outcome, cost by credential, cards by type, stopped runs). Write: what landed this week, with the
file each run changed; what waits on the user, oldest card first; the runs that stopped and why;
cost against the caps in `roster.yaml`; and the card counts against `agent-team.md`'s kill criteria.
A milestone the week missed gets one line naming it and the action row behind it.

Both files are gated: `gtm.py verify --file` until they pass. Numbers read from the run log carry
`[Inferred]` with the source named on the same line.
