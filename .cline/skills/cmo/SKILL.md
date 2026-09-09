---
name: cmo
description: "Advise the CMO on what to do next, from the current status across all skills and tools — GEO citation metrics vs targets, spec/strategy freshness, content and brand artifacts, competitor cache changes, and the committed strategy. Use when the user asks what to do next, for a status briefing, for a CMO readout, or to prioritize marketing work. Opens with a state-of-belief read (what we believe, what is open, what the standing concerns are) from the spec's Assumption Ledger, both decision logs and the newest research verdicts, so a belief contradicted by evidence nobody has applied yet gets caught. Produces a prioritized, evidence-tagged next-actions briefing mirroring the control-panel dashboard, debates it with the user, then writes a dated, verify-gated briefing under research/<slug>/cmo/. DO NOT USE FOR: a client-facing report or executive summary meant to be sent outside the team (client-update)."
compatibility: "Requires uv (Python 3.11+). Reads local repo artifacts only — no network or API keys needed."
metadata:
  author: eusholli
  version: "1.2.0"
---

# cmo

Manually invoked, like every skill in this repo. This skill is the conversational successor to
the retired control-panel chat agent: the panel is now a read-only status dashboard, and all
judgment work happens here, in the open, with the user.

**The one rule that makes the advice trustworthy: read repo artifacts, never the control-panel
database.** `control-panel/data/control.db` is a rebuildable projection of the artifacts; the
dashboard and this skill describe the same world precisely because both read
`research/<slug>/...` and `research/<slug>/kpi-targets.json`, nothing else. Reading the DB from
here would couple the skill to gitignored runtime state.

Ground rules (carried over from the retired panel agent):

- `strategy.md` is the decision of record; `company_specification.md` is the evidence twin.
  Recommend against them, never from vibes.
- Never invent numbers. If a metric is missing, say so and name the run that would produce it.
- Trend claims about GEO citation rates need at least 3 runs of the frozen verbatim query
  spine. A single-run shift is sampling noise; say so.
- Concede where competitors are genuinely stronger. Name the proof gaps behind claims.
- Emptiness is a finding: when a channel has no data, report the emptiness; do not synthesize
  sentiment from noise.
- Every paid action (live geo sweep, harvest) carries an explicit cost flag in the briefing.
- Every recommended experiment carries a kill criterion: the result that would make us stop.
- Every belief reported traces to a register row, a decision log entry or a research verdict,
  with the file named. This skill reports the state of what we believe; it never edits the
  registers that hold it.

The company slug comes from the `slug:` frontmatter in `company_specification.md`; artifact
paths below use `<slug>`.

## Phase 0 — Continuity check

Look for previous briefings under `research/<slug>/cmo/` (dated `<date>.md` files). If one
exists, read the newest and open the session by answering three questions with the user: which
of its recommended actions actually happened, what does the evidence say about the ones that did,
and which of its recorded beliefs have moved since. Carry its state-of-belief section into Phase 3
as the baseline to diff against. If none exists, say so and continue — this is the first briefing,
so Phase 3 establishes the baseline rather than comparing to one.


## Phase 1 — Load the status (script-first, zero API cost)

Run the bounded digests instead of loading raw artifacts into context. In order:

```bash
uv run .cline/shared/scripts/gtm.py validate                 # spec parse + gap list
uv run .cline/shared/scripts/gtm.py diff                     # competitor cache changes
uv run .cline/skills/geo-audit/run_audit.py \
  --output research/<slug>/geo-audit/citation-report.json --summarize   # trend read, no keys needed
```

Then read, in this order (all cheap):

1. `research/<slug>/kpi-targets.json` — the shared targets and flag rule. If it is missing,
   say so and treat every metric as informational (no flags) until the user creates it.
2. `strategy.md` — what we committed to; the briefing recommends *within* it or explicitly
   proposes revisiting it (that is the strategy skill's job, not this one's).
3. The belief registers, for Phase 3: `company_specification.md`'s `## Assumption Ledger`,
   `## Open Questions` and `## Decision Log`; `strategy.md` §6's decision log and open questions;
   and the verdict section of the newest dated research under `research/<slug>/` that grades
   those registers (a `strategy` synthesis, a `wiki` page in `questions/` marked answered). Read
   the verdict section only, never the whole report.
4. What is in flight right now: `uv run .cline/shared/scripts/gtm.py changes` (the bounded
   digest of uncommitted work — started-but-uncommitted effort) and a recent `git log
   --oneline` for what landed lately. Do not read `memory-bank/` here: it is engine memory
   under the loading-scope rule in `.clinerules/05-custom-instructions.md`, not company
   state, and this skill reads company state only.
5. Artifact inventory, by file existence and date only: `research/<slug>/geo-audit/` (citation,
   belief, ai-referral reports), `research/<slug>/brand-kit/brand-kit.json`,
   `research/<slug>/website/proof-points.md`, dated content pieces (`research/content/<date>/`
   with the `latest` symlink, from `content-radar` and `content-writer`), and the research wiki (`research/<slug>/wiki/index.md` plus
   the tail of `wiki/log.md`: research freshness and what got ingested lately — including
   any X-derived sources from the user's curated X Lists, a leading indicator of where
   tracked voices are moving). Grep an
   artifact for a specific number only when the briefing needs it; never load whole JSON
   files.
6. `research/<slug>/wiki/signal-report.md` **in full**, when it exists — the wiki's one
   output, and the closest thing the repo has to an outside read on the category. Its
   `## What changed` says whether the market moved since the last report and its
   `## What this means for us` proposes changes to `strategy.md` and the spec's Assumption
   Ledger. Those proposals are exactly the deferred-application case this skill's sharpest
   check hunts: a report proposing a ledger change that no `company-spec` session has
   applied is a row fresh by date and wrong by evidence. Check the report's own freshness
   too — one older than 14 days, or a `signals/` page newer than the promoted copy, is a
   finding worth a line in the briefing.

   Two things about that file that change how it is used here. **Its `## Check these`
   section is the report telling you where to distrust it**: auto-accepted sources that
   were marginal, a theme that moved on one source alone, a stale interest lens. A signal
   whose only support is flagged there is not evidence for an action, and a lens flagged
   stale makes the whole report provisional — the action is a `wiki` session to refresh
   the lens, before anything is built on what the report says. **And its `[S#]` tags
   resolve against its own embedded Source Ledger, not the spec's.** Citing one straight
   through would silently point at a different source with the same number. To use a
   signal-report claim here, either add its original source to the spec's Source Ledger in
   a `company-spec` session and cite the new row, or tag it `[Inferred]` and name
   `research/<slug>/wiki/signal-report.md` on the same physical line.

If a channel turns up nothing (no belief report, no content sweep yet, empty cache diff),
record the emptiness as a finding and move on.

## Phase 2 — Compute the flags (same rule as the dashboard)

For every target in `kpi-targets.json`, compute the flag exactly as the control panel does:

- **target_met** when the latest value meets the target in the given direction
- **watch** when the relative gap to target is at most `watchBand` (0.15)
- **alert** otherwise
- **no_target** when a metric exists but `kpi-targets.json` defines no target for it. Report it
  as a definition gap and propose a target; never read it as "on track", and never propose work
  to move a number that nothing has agreed a goal for.

The latest values come from the same artifacts the panel imports (`citation-report.json` rates
per engine and overall, brand mention rate). Spec/strategy freshness uses the shared band:
`on_track` at `freshDays.onTrack` (30) days or newer, `watch` to `freshDays.watch` (90),
`alert` beyond. Where the summarize output flags a trend across 3+ frozen-spine runs, state
it; where there are fewer than 3 runs, say "no trend claim possible yet".

## Phase 3 — State of belief

The status table says whether the numbers are moving. This says whether what we believe is still
true, and it runs first because an action list built on a belief that has already been contradicted
is confident work in the wrong direction.

Report, never repair. The registers below belong to `company-spec` and `strategy`; the output here
is the finding that one of those sessions needs to run.

**1. What we believe is true.** Assemble from the registers read in Phase 1, never from memory.
Group by evidence strength rather than by document:

- *Well evidenced*: rows carrying `[S#]` citations or a research verdict that renewed them, and
  decisions in either decision log that a later document has not disturbed.
- *Believed on evidence, recently corrected*: anything a research document changed since the last
  briefing. Say what it used to say, because a reader who acted on the old version needs to know.
- *Believed and unproven*: every claim whose proof today is `[Assumption]` with no artifact. A
  claim goes here however confidently `strategy.md` states it. This group is usually the largest
  one early in an engagement, and saying so out loud is the honest read of where the company is.

**2. Open questions.** Merge `company_specification.md`'s `## Open Questions` with `strategy.md`
§6's list, drop the duplicates, and group by *what would close each one* instead of by which
document holds it. Buyer questions close with buyer calls; competitor questions close with
research; pricing questions close with a pricing test. The regrouping is the value: it turns two
overlapping lists into a short list of things to go and do, and those things feed Phase 4.

**3. Standing concerns.** The register nothing else in this repo keeps, which is why this skill
derives it every time rather than reading it from a file. Build each concern from recorded
evidence and name what would retire it. The places to look:

- Proof gaps: every `strategy.md` pillar whose proof artifact is still `[Assumption]`, and every
  claim in `research/<slug>/website/proof-points.md` with no artifact behind it.
- Falsifiers that have fired or are close. Every decision log row records one; check each against
  what the artifacts now say. A fired falsifier nobody has acted on is the sharpest concern
  available, because the strategy itself already agreed it would matter.
- Competitors named in a decision document with no Source Ledger row. A position argued against a
  rival nobody has researched is an intention, not a plan.
- Channels that came back empty, and metrics flagged `alert` or `no_target`.
- Anything the previous briefing recommended that did not happen, carried from Phase 0.

Rank concerns by damage if real, not by how likely they are to come up. Do not soften one to keep
the briefing balanced, and do not invent one to fill the section: an engagement with three real
concerns has three.

### The staleness check that matters

`spec.assumptions_due_renewal` already flags a row nobody has looked at in 180 days, and the
dashboard shows the same flag. The failure that target cannot see is a row that is **fresh by date
and wrong by evidence**: newer research reaches a verdict against it and the ledger still reads
`open`, because applying the verdict was correctly deferred to a `company-spec` session that has
not run yet.

So ask both questions of every Assumption Ledger row:

1. Is it past its renewal date? The dashboard answers this one.
2. Does any research document dated after the row's `Renewed` date reach a verdict on it? The
   newest signal report is the most common such document and the easiest to miss, because
   `wiki` deliberately never edits the spec: everything it concluded about the category is
   sitting in `## What this means for us` waiting for a session that has not run. If so,
   put the row's recorded status and the verdict side by side and name the file that holds the
   verdict. Everything reading the spec until that session runs — this briefing, the control
   panel, a `client-update` — is reading the stale side, so say which consumers are affected.

Report a disagreement between `strategy.md` and `company_specification.md` the same way. The
strategy is the decision of record and the spec is the evidence twin; a contradiction between them
tells you which session needs to run and is not something to settle here.

Two places record such a disagreement rather than leaving it to be rediscovered, and both are
cheap to read. `research/<slug>/reconcile.md` holds the cross-document edits earlier sessions
deferred: every `open` row is a document owing an edit and names the session that clears it, so
a queue of five or six rows is itself the finding that a `company-spec` or `strategy` session is
overdue. And `gtm.py verify` warns when a document's `derived_from`, `spec_ref`, `strategy_ref`
or `brand_kit_ref` no longer matches what those files say, which catches the disagreement nobody
wrote a row for. Run it across the four documents that carry pins and report what it says: an
unqueued stale pin is worse than a queued one, because nobody has decided anything about it yet.

Present all three reads in chat before moving on, and let the user challenge them.

## Phase 4 — The briefing

Present, in chat:

1. **The `<today>` sweep and the category**: pull the newest `research/<slug>/wiki/signal-report.md`
   (its `## What this means for us` and any signals bearing on the committed category) into a
   short read of what this run's sweep implies for the category and for named competitors —
   validation, erosion, or both. If no signal report is newer than the last briefing, say so in
   one line instead of re-summarizing the same one twice.
2. **Status table** mirroring the dashboard: one row per target (metric, value, target, flag),
   plus freshness rows. Tables are exempt from verify's tagging rules, so keep the numbers here.
3. **What changed** since the last briefing (or since the artifacts' dates): cache diffs, new
   sweeps, strategy/spec edits, shipped website work.
4. **Recommended next actions**, prioritized. Each action gets: the owning skill
   (`geo-audit`, `content-radar`, `content-writer`, `website-builder`, `company-spec`,
   `strategy`, `brand-kit`, `wiki`, `update-check`, or direct `gtm.py` work), the evidence behind it, the expected effect on a
   flagged metric, a cost flag if it spends API budget, and a kill criterion if it is an
   experiment. Tag every prose claim: `[S#]` resolves against the spec's Source Ledger (do NOT
   embed a ledger in the briefing — `verify` falls back to `company_specification.md`'s);
   numbers read from artifacts get `[Inferred]` with the artifact path named on the same
   physical line (verify's tagging check is per line).

Every standing concern from Phase 3 gets one of two things in this list: an action that
retires it, or an explicit note that it stays open and why. A concern raised and then dropped
silently is worse than one never raised, because the briefing implies it was handled. Where a
concern is retired by a session rather than a task (a contradicted ledger row needs
`company-spec`, a fired falsifier needs `strategy`), the session is the action.

Debate the list with the user: challenge priorities against strategy.md, concede uncertainty,
and let the user cut or reorder. Do not write anything yet.

Last, draft the **Executive Summary**: two to four sentences, the elevator pitch of the latest
status. It is compression only, drawn from the sections above once they exist — the sweep and
category read, the state of belief from Phase 3, and the headline of the action list — never a
new claim. Tag it the same as everything else.

## Phase 5 — Write and gate

Only on the user's approval, write `research/<slug>/cmo/<today>.md` in this order: the
Executive Summary, then the `<today>` sweep and category read, then the state of belief from
Phase 3 (the three reads, plus any stale-by-evidence rows the staleness check found), the status
table, the what-changed summary, and the final action list. The Executive Summary goes first: it
is the part a reader who opens the file and reads one paragraph should still see. The sweep and
category section follows it, ahead of the supporting detail, because it is this run's freshest
read; state of belief comes next and is still what the next briefing's Phase 0 compares against.
Then run the gate:

```bash
uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/cmo/<today>.md
```

A failure is the gate working: fix tags/citations/slop and re-run. Do not use `--links`
(briefings carry no ledger of their own; the spec's ledger was link-checked at the spec
level). Commit the briefing with the artifacts it cites.

## Phase 6 — Handoff

Close by routing each approved action to its owning skill and asking the user which to start.
Changes to `kpi-targets.json` are never made silently: propose them explicitly, because the
dashboard's flags change the moment the file does. Strategy-level disagreements surfaced by
the briefing go to a strategy session; spec gaps go to a company-spec session.
