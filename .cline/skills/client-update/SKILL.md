---
name: client-update
description: "Write a client-facing executive summary of where the engagement's assumptions stand and what changed since the last one, in Axios Smart Brevity form. Use when the user asks for a client report, an executive summary, a status update for the client, an assumptions update, or to see the last report that went out. Built from the spec's Assumption Ledger, the spec's Decision Log rows since the last report, the website work shipped, and the wiki's signal report, so a belief the market has contradicted is flagged contested, not renewed. Writes a verify-gated dated record plus a paste-ready plain-text email copy under research/<slug>/client-update/. Takes free-text instructions for one run, reads a past report back in chat, and rebuilds today's in place. DO NOT USE FOR: internal next-actions briefings and priority debates (cmo), maintaining the assumptions themselves (company-spec), reviewing or committing pending changes (content-review), or writing a publication-ready content piece (content-writer)."
compatibility: "Requires uv (Python 3.11+) and git. Reads local repo artifacts only — no network or API keys needed."
metadata:
  author: eusholli
  version: "1.1.0"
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
- **Never report a belief the market has already contradicted.** The spec's ledger is the spine,
  and it lags on purpose: `wiki` reaches verdicts about the category and writes them into the
  signal report, and only `company-spec`'s rules apply them. So the ledger can be fresh by
  date and wrong by evidence, and this report is one of the consumers that would carry the stale
  side outward, to the one reader who cannot check it. Phase 2's market check exists to catch that.
- Never invent numbers. Every figure comes from an artifact named on the same line.
- Emptiness is a finding. A quiet period gets reported as a quiet period, not padded.
- Concede. If an assumption is weakening, or a proof gap has stayed open across three reports, that
  goes in the report rather than into the appendix where it will not be read.
- `strategy.md` is the decision of record; `company_specification.md` is the evidence twin.
- The client never sees evidence tags. They live in the gated `.md` record and are stripped
  deterministically by `render_email.py`, so the sent copy provably matches the gated one.
- **The `.md` is the record; the `.txt` is derived.** Never hand-edit the `.txt`, and never let the
  user leave a session believing it is safe to: the next render discards it, and an edited copy
  breaks the guarantee that what was sent matches what was gated. Wording changes go into the `.md`,
  then re-run `verify` and the renderer.

The company slug comes from the `slug:` frontmatter in `company_specification.md`; paths below use
`<slug>`. Load `references/smart-brevity.md` before drafting in Phase 3.

## Read mode — show a report without regenerating it

Some invocations are a read, not a write: "show me the last client update", "what did we send in
July", "read the current one back to me". Detect that first, because running the full pipeline to
answer it would burn a session and, worse, could overwrite the file the user only wanted to look at.

On a read, print the `.txt` in chat and stop. Nothing else runs: no `validate`, no `git log`, no
`verify`, no writes, no debate loop.

```bash
ls research/<slug>/client-update/*.txt        # newest by date is the last one sent
```

Show the newest unless the user named a date. If only the `.md` exists (the render was never run,
or someone edited the record afterwards), say so and offer to render it. That is a one-command fix,
and the only case where read mode writes anything, with the user's say-so:

```bash
uv run .cline/skills/client-update/render_email.py research/<slug>/client-update/<date>.md
```

Reading the last report before writing a new one is worth doing anyway. Phase 0 does it for
continuity, but the claims it made to the client are the thing a new report must not quietly
contradict.

## Phase 0 — Continuity

Look for previous reports under `research/<slug>/client-update/` (dated `<date>.md` files). If one
exists, read the newest and take two things from it: its internal snapshot table (the full
Assumption Ledger state as of that date) and the claims it made to the client. If none exists, say
so and continue — this is the first report, and Phase 2's deltas are all "new".

The date on that filename is the window boundary for every `git` command in Phase 1. Call it
`<since>`. With no prior report, use the earliest date in the spec's `## Review History`.

**A report dated today is not the prior report. It is this run's output.** When the newest file is
today's, the user is asking for the same report rebuilt with different instructions, so skip it and
read the one before it for continuity and for `<since>`. Diffing today's report against itself
produces empty deltas and an empty `git log` window, which would report a quiet period when what
actually happened is a re-run. Say in one line that today's file will be replaced, then continue.

Rebuild in place under the same filename. Never write `<date>-v2.md` or `<date>-b.md`: the date is
the report's identity, the snapshot tables chain through it, and a directory of near-duplicates
makes the next run's continuity read ambiguous. The `.md` is the record and git holds any committed
version, so the overwrite is recoverable. If today's report is uncommitted and the user wants the
old draft kept, that is a `content-review` commit before this run, not a second filename.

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

When the spec declares `site_repo`, `website/` is a clone of the site's own repository, so read
what shipped with `git -C website log --since=<since> --oneline` instead.

For the website section, narrow to what a visitor would notice — `website/content/**` pages and
copy, `website/src/**` layout and components. A dependency bump or a config change is not a shipped
page and must not read to a client as one. Then run
`uv run .cline/shared/scripts/gtm.py site-read --site website` for the claims those pages now make,
and check each against `strategy.md`'s pillars for the ones with no artifact behind them yet. Those
proof gaps are exactly what a client should be told about.

Read `research/<slug>/kpi-targets.json` only for `spec.assumptions_due_renewal` and
`spec.last_reviewed_days`. The rest of that file belongs to `cmo`.

Then, when `research/<slug>/wiki/signal-report.md` exists, read two sections of it and no
others: `## What changed` and `## What this means for us`. That is the outside read on the
category, and those two sections are the only parts written as conclusions rather than as
evidence. Two bounds, both about scope. This is not a market newsletter: a signal reaches the
client's report only when it moves a ledger row, and everything else in that file stays inside
the team. And the report's `[S#]` tags resolve against its own embedded Source Ledger, not the
spec's. Never carry an `[S#]` across by number. Either re-cite the original source through this
report's own embedded ledger (Phase 4 decides whether there is one), or tag the claim `[Inferred]`
with the signal-report path named on the same physical line.

In chat, never print `[S#]` or `[A#]`: name each source and link it (`gtm.py render-refs [file] --refs S3 S7`). The client copy is external prose and follows its own citation form.

Note the report's date. One older than the window, or none at all, means there is no outside
read behind this report and the market check below cannot run. Say so in a line rather than
implying the category was quiet.

Finally, read any document the Phase 0.5 instructions named.

## Phase 2 — Compute the deltas

Compare today's Assumption Ledger against the prior report's snapshot table, per ID:

- **new** — an ID with no row in the prior snapshot
- **renewed** — same status, `Renewed` bumped. We re-confirmed the belief. Not a validation.
- **status changed** — `open` → `validated`, `retired`, `invalidated`. This is the real news.
- **overdue** — `Renewed` plus 180 days is in the past (`STALE_ASSUMPTION_DAYS` in `gtm.py`).
  An assumption nobody has revisited in six months is a finding whether or not it still holds.
- **contested** — the signal report reached a verdict against the row and no `company-spec`
  session has applied it. The ledger still reads `open`; the evidence says otherwise. Report it as
  contested rather than as renewed and name the signal report as what contradicts it. Before the
  report goes out, offer to close the gap now, in this session under `company-spec`'s rules; if
  the user defers it, put closing it in `What's next:`. Never quietly downgrade the row's wording
  to split the difference: under this skill's rules the report reads the registers and edits
  nothing.
- **unchanged** — everything else. Counted, not listed.

Then take the `## Decision Log` rows dated after `<since>`. That table is where a resolved Open
Question or a retired ledger row lands with what settled it, so it is the strongest "we proved
something" evidence the report has.

For the appendix, collect `strategy.md`'s bare `[Assumption]` lines and mark each one `[new]` if it
appears in the `git diff` for the window.

`strategy.md` keeps no decision log since 2026-09-14, so a change to it reaches this report one of
two ways: the `git diff` above, when a committed decision moved and a client should hear it from
you rather than from the site, or the Assumption Ledger, when the decision rests on a belief the
report already tracks. Never reconstruct a strategy decision from memory of a session.

## Phase 3 — Draft and debate

Load `references/smart-brevity.md` and draft to it. Present the draft **in chat**, not to a file.

Also load `research/<slug>/brand-kit/brand-kit.json` `voice.lexicon` if it exists, and write to it.
This is the most client-facing prose the engine produces, and it is the one place where a term the
company retired months ago survives, because a status report is written fast and read by the person
whose opinion of the category the company is trying to change. `voice.descriptors` do not apply here
(Smart Brevity is the register, by the carve-out in `AGENTS.md`), but the lexicon
does: the words are the same words whatever the format, and `verify` gates them in Phase 4.

Debate it with the user: what to cut, what to lead on, what is too blunt or not blunt enough. If
Phase 0.5 carried run instructions, state in one line how each was honoured, so an instruction that
got quietly dropped is visible before anything is written.

Write nothing until the user approves.

## Phase 4 — Write, gate, render

On approval, write `research/<slug>/client-update/<date>.md`: the report body with evidence tags,
then the `<!-- internal -->` sentinel, then the snapshot table. On a same-day rebuild this replaces
the existing file, and the render below replaces its `.txt`, so the pair stays consistent. Rewrite
the whole file rather than patching the old one: a rebuilt report that keeps a stale paragraph from
the version it replaced is the failure this path exists to avoid.

The snapshot table uses **the exact six-column shape of the spec's Assumption Ledger**
(`| ID | Assumption | Validation path | Logged | Renewed | Status |`) and holds every row, so the
next run parses it with `extract_assumption_ledger()` rather than new code, and this document's own
`[A#]` citations resolve against it.

**Whether this report needs its own Source Ledger, and the trap either way.** `verify` resolves
`[S#]` against an embedded Source Ledger when the document has one, and falls back to the spec's
only when it does not. That is all-or-nothing: there is no merging the two. So decide once, before
drafting.

- Every `[S#]` comes from `company_specification.md`'s ledger: embed nothing, and the fallback
  resolves them. Skip `--links`; the spec's ledger was link-checked at the spec level.
- Any `[S#]` comes from anywhere else — a category analysis, the wiki signal report, a document
  the Phase 0.5 instructions named — the numbering is local to that document and does not match
  the spec's. **Citing it straight through resolves silently to a different source, which is worse
  than a dangling citation because `verify` passes.** Embed a full Source Ledger under the
  `<!-- internal -->` sentinel covering every `[S#]` the report uses, including the ones that also
  live in the spec, renumbered locally. Say in one line above the table why it is there. Then run
  `verify --links`, because these rows were not link-checked anywhere else.

The embedded ledger is **`| ID | Source | URL | Retrieved |`, URL third**, with an optional
trailing `Short` cell (see `evidence-rules.md`). That is the row shape `extract_ledger()` parses.
An extra column *before* the URL (a tier, a note) makes the whole table parse as empty, `verify` falls back to the spec's ledger without a word, and every local `[S#]`
resolves to a stranger. Tier goes inside the Source cell.

```bash
uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/client-update/<date>.md
uv run .cline/skills/client-update/render_email.py research/<slug>/client-update/<date>.md
```

`verify` prints `ledger entries: N` — check it. `N` equal to the spec's row count when you embedded
a ledger means the table did not parse and the fallback fired. A `verify` failure is the gate
working: fix the tags or the prose and re-run.

Keep every number on the same physical line as its tag; `verify`'s untagged-statistic check is per
line. Table rows and lines starting with `|`, `>`, `#` or a fence are skipped, which is why the
snapshot table can hold dates and counts untagged.

Show the rendered `.txt` in chat for a final read before the user sends it.

## Phase 5 — Handoff

Two routes out:

- An appendix line the user has kept across two or more reports has earned an ID. Name it and
  offer to add it now with `gtm.py ledger-add --assumption`, under `company-spec`'s rules, as an
  `[A#]` row with a validation path and a renewal date. That is how untracked prose graduates into something that can be diffed.
- The report and its `.txt` are uncommitted artifacts under `research/<slug>/`. Route the commit to
  `content-review`.
