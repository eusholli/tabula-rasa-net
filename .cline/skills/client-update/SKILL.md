---
name: client-update
description: "Write a client-facing executive summary of where the engagement's assumptions stand and what changed since the last one, in Axios Smart Brevity form. Reads company_specification.md's Assumption Ledger as the spine, adds the Decision Log rows settled since the last report, the visitor-visible website work shipped, and strategy.md's untracked assumptions as a trim-before-sending appendix. Produces a verify-gated dated record plus a paste-ready plain-text copy for email under research/<slug>/client-update/. Accepts free-text instructions for a single run (fold in an out-of-cycle research document, name the recipient, lead on one assumption, change the window). Use when the user asks for a client report, an executive summary, a status update for the client, or an assumptions update. DO NOT USE FOR: internal next-actions briefings and priority debates (cmo), maintaining the assumptions themselves (company-spec), reviewing or committing pending changes (content-review), or writing a publication-ready content piece (content-writer)."
compatibility: "Requires uv (Python 3.11+) and git. Reads local repo artifacts only — no network or API keys needed."
metadata:
  author: eusholli
  version: "1.0.0"
---

# client-update

Manually invoked, like every skill in this repo. It answers one question for the person paying for
the work: what do we believe, what did we prove since last time, and what is still unproven?

`cmo` is the internal sibling. That skill decides what to do next and argues about priorities; this
one reports outward and recommends nothing the client has not already agreed to fund. When a
session starts drifting into "and here is what we should do about it", that is a `cmo` session.

Ground rules:

- **An assumption is not a result.** The report says what is still unproven, in the client's
  language, without dressing it as progress. A ledger row that only got its `Renewed` date bumped
  means we re-confirmed we still believe it, not that we validated it. Say which one happened.
- Never invent numbers. Every figure comes from an artifact named on the same line.
- Emptiness is a finding. A quiet period gets reported as a quiet period, not padded.
- Concede. If an assumption is weakening, or a proof gap has stayed open across three reports, that
  goes in the report rather than into the appendix where it will not be read.
- `strategy.md` is the decision of record; `company_specification.md` is the evidence twin.
- The client never sees evidence tags. They live in the gated `.md` record and are stripped
  deterministically by `render_email.py`, so the sent copy provably matches the gated one.

The company slug comes from the `slug:` frontmatter in `company_specification.md`; paths below use
`<slug>`. Load `references/smart-brevity.md` before drafting in Phase 3.

## Phase 0 — Continuity

Look for previous reports under `research/<slug>/client-update/` (dated `<date>.md` files). If one
exists, read the newest and take two things from it: its internal snapshot table (the full
Assumption Ledger state as of that date) and the claims it made to the client. If none exists, say
so and continue — this is the first report, and Phase 2's deltas are all "new".

The date on that filename is the window boundary for every `git` command in Phase 1. Call it
`<since>`. With no prior report, use the earliest date in the spec's `## Review History`.

## Phase 0.5 — Run instructions

Read whatever free text came with the invocation. **Restate it back in one line before doing
anything else**, so a misread instruction is caught before the work rather than after the draft.

Typical uses: fold in an out-of-cycle research document, name the recipient so the tone lands, lead
on one specific assumption, cover a window other than "since the last report", or skip a section.

Two bounds. Run instructions can change what the report covers, what it leads on and who it is
written for. They never bypass `verify`, the evidence rules, or the approval step in Phase 3. And
if an instruction names a document, read that document and cite it like any other source rather
than repeating what the instruction claims it says.

With no free text, say that the skill is running its default cycle and continue.

## Phase 1 — Load the status (script-first, zero API cost)

Run the bounded digests instead of loading raw artifacts into context:

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G validate                     # refreshes research/<slug>/work/spec-health.json
uv run $G spec --sections "Assumption Ledger" "Decision Log" "Open Questions" "Review History"
```

`spec-health.json` carries the counters worth quoting: `assumption_rows`,
`assumptions_due_renewal`, `assumption_renewal_budget_days`, `decision_log_rows`,
`last_reviewed_days`.

Then, scoped to the window:

```bash
git log --since=<since> --oneline -- company_specification.md strategy.md
git diff <since>..HEAD -- strategy.md          # for the appendix's [new] marks
git log --since=<since> --oneline -- website/  # what shipped
```

For the website section, narrow to what a visitor would notice — `website/content/**` pages and
copy, `website/src/**` layout and components. A dependency bump or a config change is not a shipped
page and must not read to a client as one. Then read
`research/<slug>/website/proof-points.md` for the claims those pages now make and which still have
no artifact behind them. That file is internal and never rendered on the site, but its proof gaps
are exactly what a client should be told about.

Read `research/<slug>/kpi-targets.json` only for `spec.assumptions_due_renewal` and
`spec.last_reviewed_days`. The rest of that file belongs to `cmo`.

Finally, read any document the Phase 0.5 instructions named.

## Phase 2 — Compute the deltas

Compare today's Assumption Ledger against the prior report's snapshot table, per ID:

- **new** — an ID with no row in the prior snapshot
- **renewed** — same status, `Renewed` bumped. We re-confirmed the belief. Not a validation.
- **status changed** — `open` → `validated`, `retired`, `invalidated`. This is the real news.
- **overdue** — `Renewed` plus 180 days is in the past (`STALE_ASSUMPTION_DAYS`, `gtm.py:869`).
  An assumption nobody has revisited in six months is a finding whether or not it still holds.
- **unchanged** — everything else. Counted, not listed.

Then take the `## Decision Log` rows dated after `<since>`. That table is where a resolved Open
Question or a retired ledger row lands with what settled it, so it is the strongest "we proved
something" evidence the report has.

For the appendix, collect `strategy.md`'s bare `[Assumption]` lines and mark each one `[new]` if it
appears in the `git diff` for the window.

## Phase 3 — Draft and debate

Load `references/smart-brevity.md` and draft to it. Present the draft **in chat**, not to a file.

Debate it with the user: what to cut, what to lead on, what is too blunt or not blunt enough. If
Phase 0.5 carried run instructions, state in one line how each was honoured, so an instruction that
got quietly dropped is visible before anything is written.

Write nothing until the user approves.

## Phase 4 — Write, gate, render

On approval, write `research/<slug>/client-update/<date>.md`: the report body with evidence tags,
then the `<!-- internal -->` sentinel, then the snapshot table.

The snapshot table uses **the exact six-column shape of the spec's Assumption Ledger**
(`| ID | Assumption | Validation path | Logged | Renewed | Status |`) and holds every row, so the
next run parses it with `extract_assumption_ledger()` rather than new code, and this document's own
`[A#]` citations resolve against it.

```bash
uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/client-update/<date>.md
uv run .cline/skills/client-update/render_email.py research/<slug>/client-update/<date>.md
```

No `--links`: the report carries no Source Ledger of its own, and the spec's ledger was
link-checked at the spec level. A `verify` failure is the gate working — fix the tags or the prose
and re-run.

Keep every number on the same physical line as its tag; `verify`'s untagged-statistic check is per
line. Table rows and lines starting with `|`, `>`, `#` or a fence are skipped, which is why the
snapshot table can hold dates and counts untagged.

Show the rendered `.txt` in chat for a final read before the user sends it.

## Phase 5 — Handoff

Two routes out:

- An appendix line the user has kept across two or more reports has earned an ID. Name it and route
  it to a `company-spec` session, where it becomes an `[A#]` row with a validation path and a
  renewal date. That is how untracked prose graduates into something that can be diffed.
- The report and its `.txt` are uncommitted artifacts under `research/<slug>/`. Route the commit to
  `content-review`.
