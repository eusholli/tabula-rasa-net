---
name: cmo
description: Advise the CMO on what to do next, from the current status across all skills and tools — GEO citation metrics vs targets, spec/strategy freshness, content and brand artifacts, competitor cache changes, and the committed strategy. Produces a prioritized, evidence-tagged next-actions briefing that mirrors the control-panel dashboard (same artifacts, same targets file, same flag rule), debates it with the user, then writes a dated, verify-gated briefing under research/<slug>/cmo/. Use when the user asks what to do next, for a status briefing, for a CMO readout, or to prioritize marketing work. DO NOT USE FOR: a client-facing report or executive summary meant to be sent outside the team (client-update).
compatibility: "Requires uv (Python 3.11+). Reads local repo artifacts only — no network or API keys needed."
metadata:
  author: eusholli
  version: "1.0.0"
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

The company slug comes from the `slug:` frontmatter in `company_specification.md`; artifact
paths below use `<slug>`.

## Phase 0 — Continuity check

Look for previous briefings under `research/<slug>/cmo/` (dated `<date>.md` files). If one
exists, read the newest and open the session by answering two questions with the user: which of
its recommended actions actually happened, and what does the evidence say about the ones that
did? If none exists, say so and continue — this is the first briefing.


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
3. `memory-bank/progress.md` and `memory-bank/activeContext.md` — what is in flight right now.
4. Artifact inventory, by file existence and date only: `research/<slug>/geo-audit/` (citation,
   belief, ai-referral reports), `research/<slug>/brand-kit/brand-kit.json`,
   `research/<slug>/website/proof-points.md`, dated content pieces (`research/content/<date>/`
   with the `latest` symlink, from `content-radar` and `content-writer`), and the research wiki (`research/<slug>/wiki/index.md` plus
   the tail of `wiki/log.md`: research freshness and what got ingested lately). Grep an
   artifact for a specific number only when the briefing needs it; never load whole JSON
   files.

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

## Phase 3 — The briefing

Present, in chat:

1. **Status table** mirroring the dashboard: one row per target (metric, value, target, flag),
   plus freshness rows. Tables are exempt from verify's tagging rules, so keep the numbers here.
2. **What changed** since the last briefing (or since the artifacts' dates): cache diffs, new
   sweeps, strategy/spec edits, shipped website work.
3. **Recommended next actions**, prioritized. Each action gets: the owning skill
   (`geo-audit`, `content-radar`, `content-writer`, `website-builder`, `company-spec`,
   `strategy`, `brand-kit`, `update-check`, or direct `gtm.py` work), the evidence behind it, the expected effect on a
   flagged metric, a cost flag if it spends API budget, and a kill criterion if it is an
   experiment. Tag every prose claim: `[S#]` resolves against the spec's Source Ledger (do NOT
   embed a ledger in the briefing — `verify` falls back to `company_specification.md`'s);
   numbers read from artifacts get `[Inferred]` with the artifact path named on the same
   physical line (verify's tagging check is per line).

Debate the list with the user: challenge priorities against strategy.md, concede uncertainty,
and let the user cut or reorder. Do not write anything yet.

## Phase 4 — Write and gate

Only on the user's approval, write `research/<slug>/cmo/<today>.md` containing the status
table, the what-changed summary, and the final action list. Then run the gate:

```bash
uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/cmo/<today>.md
```

A failure is the gate working: fix tags/citations/slop and re-run. Do not use `--links`
(briefings carry no ledger of their own; the spec's ledger was link-checked at the spec
level). Commit the briefing with the artifacts it cites.

## Phase 5 — Handoff

Close by routing each approved action to its owning skill and asking the user which to start.
Changes to `kpi-targets.json` are never made silently: propose them explicitly, because the
dashboard's flags change the moment the file does. Strategy-level disagreements surfaced by
the briefing go to a strategy session; spec gaps go to a company-spec session.
