---
name: company-spec
description: "Bootstrap or revisit company_specification.md, the living strategic digital twin of the focus company. Use when the user wants to create, review, update, or debate the company specification — positioning, ICP, competitive set, messaging — or asks to \"revisit the spec\", \"update the company spec\", \"review our positioning\", etc. DO NOT USE FOR: committing positioning or messaging decisions (use the strategy skill), status or next-actions briefings (cmo), finding content gaps (content-radar), building the website (website-builder)."
compatibility: "Requires uv (Python 3.11+), outbound network access for harvest/discover, and a web search/fetch tool for gap-fill; a search API key is optional."
metadata:
  author: eusholli
  version: "1.2.0"
---

# Company specification maintainer

Maintains `company_specification.md` at the repo root — the living strategic digital twin of the
one company this repo is built around. Not a one-shot report: a document you **debate and revise
with the user**, session over session, as understanding matures. Cadence is manual and flexible
(weekly early on, quarterly once the category settles) — never invoke this on a timer, and never
run it unattended.

**The one rule that matters.** Never silently regenerate a section. Every change to
`company_specification.md` happens because you and the user discussed it *this session*. If you're
not sure what changed or why, ask — don't guess, and don't overwrite quietly.

**Relationship to the `strategy` skill.** This document is the *evidence twin* — what is true.
`strategy.md` (owned by the `strategy` skill) is the *decision document* — what the company says
and does, derived from this evidence. Keep §6's analysis honest and current, but positioning and
messaging *decisions* are committed there, not here. When a strategy session contradicts §6 or §8,
note the divergence and let the strategy skill's reconcile step propose the edit with the user.
That deferral has a destination: `research/<slug>/reconcile.md`, the cross-document edit queue
(`.cline/shared/references/reconcile-queue.md`). Rows naming this document are cleared here, in
Revisit step 2a, and rows this session opens against `strategy.md` or a brand document are
written here before the session summary.

**How to cite the strategy, which changed shape on 2026-09-14.** `strategy.md` is nine numbered
sections on the Play Bigger framework: The Disease, The False Cures, The Category, The Cure,
Positioning, Messaging, The Stakes, Website Direction, and Validation & Measurement. It records
decisions only, which means it holds no Decision Log, no Open Questions, no falsifiers and no dates
inside a section: the argument behind a decision lives in
`research/<slug>/strategy/interviews/<date>.md`, and the rows its retired log carried are frozen in
`research/<slug>/strategy/decision-log-archive.md`, which nothing reads.

Three rules follow, and they are rules rather than preferences because each one has already cost a
sweep:

1. **Name a strategy section, never its number.** `§6` in this document means *this* document's
   section 6, and a numbered strategy reference breaks every time the strategy is renumbered. Write
   "`strategy.md`'s Messaging section", never "`strategy.md` §3".
2. **Never cite a strategy Decision Log.** It does not exist. When a row in this document's own
   `## Decision Log` records a resolution that came from a strategy session, its Evidence cell
   names the strategy section that now holds the decision and, where one exists, the dated session
   archive that argued it.
3. **The section list above is the checkable half.** A reference naming a section that is not on it
   has drifted, and so has a strategy claim quoted here in the present tense that its section no
   longer carries.

Run everything with `uv run` (deps auto-install; no venv, no setup):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## Phase 0 — Locate, then branch

Check whether `company_specification.md` exists at the repo root. What you do next depends entirely
on that.

### Bootstrap (file doesn't exist — first run)

There is no `company.md` to seed silently from. Interview the user directly for:
- **identity** — company name, website, HQ, founded, category
- **an initial competitor seed list** — tiered, if they already have a view
- **rough ICP hypotheses** — segments they believe they win, even unvalidated

Then:
1. `uv run $G init` — scaffolds the 9-section template plus trailing Open Questions / Quarantine /
   Source Ledger / Review History.
2. Fill in the interview answers directly (§1 Overview, §7 Competitor Seed List, §3 ICP Hypotheses).
3. `uv run $G validate` — confirms the frontmatter parses and lists gaps. Tell the user what each
   gap will cost the document before proceeding — a missing category makes discovery guess, an
   empty ledger means every claim starts as an assumption.
4. `uv run $G discover --limit 20` — ranks competitor domains. Flag anything **NEW** vs. the seed
   list explicitly; finding a competitor the user didn't name is one of the most valuable things
   this tool does. No search key? The command prints the query pack — run it via whatever web
   search/fetch tool the client provides (Cline: `fetch_web_content`; Claude Code: `WebFetch`;
   other clients: their equivalent, whatever it is named), then hand-write
   `work/discover.json` (`harvest --urls` lumps everything under one `(explicit)` entity and
   loses the per-competitor digest — don't use it here).
5. `uv run $G harvest --pages 10 --competitors 8` — read the digest; it's the only thing that
   should enter your context. Don't re-fetch what's already cached in `research/.cache/pages/`.
6. `uv run $G voices` — mines HN (no key needed) and Reddit. If it comes back empty, that's a
   finding, not a failure — say so in §5, and mark every buyer-language claim `[Assumption]` until
   customer interviews validate it.
7. Targeted web search/fetch (whatever web fetch/search and browser tools the client provides —
   Cline: `fetch_web_content`; Claude Code: `WebFetch`; other clients: their equivalent, whatever
   it is named) only for what the scripts genuinely can't reach — a paywalled analyst note, a
   trade-press account of a win, an acquisition.
   When a gap is bigger than that, name it and offer the user `/deep-research` rather than
   grinding at it: one brief, an external agent, every URL re-fetched and quote-checked here.
   Offer it, never dispatch it. Each run costs the user real money.
8. Draft all 9 sections plus the trailing sections. Load `.cline/shared/references/evidence-rules.md`
   and `.cline/shared/references/writing-style.md` before writing a single line: every claim
   is `[S#]`, `[Inferred]`, or `[Assumption]`, and the prose follows the style rules, no
   exceptions. For §7 also load `.cline/shared/references/competitive-analysis.md`: it tiers the
   field, and the tiers most analyses miss are the ones that win deals (DIY/open source, and the
   status quo of doing nothing). It also carries the concede-first rule — name where each
   competitor is genuinely better — without which a dossier reads as marketing.

### Revisit (file exists — every later run)

1. Read `company_specification.md` in full. If a research wiki exists, read
   `research/<slug>/wiki/signal-report.md` too, in full: its `## What this means for us`
   names the Assumption Ledger IDs the latest research bears on, which is the cheapest way
   to find a ledger row that is fresh by date and wrong by evidence. Adopt or decline each
   proposal on the record in this session; a proposal left unapplied is the drift `cmo`
   will flag. Then read `research/<slug>/wiki/index.md` and drill into pages relevant to
   the session's topic: the wiki's entity and theme pages are pre-digested research that
   can save a harvest's worth of re-derivation.
2. **Ask the user what's being investigated this session** — a new competitor, a positioning
   debate, a quarterly refresh, a single customer win, a new objection sales is hearing. Never
   silently pick a scope.
2a. **Read the reconcile queue.** `research/<slug>/reconcile.md`, if it exists, holds the edits
   earlier sessions deferred to this one. A row naming `company_specification.md` in its "owing"
   column is an edit this document owes because `strategy.md` or a brand document moved, and it
   is usually a small factual correction rather than a debate: a retired label still stated in
   the present tense, an ICP floor the strategy revised, a claim the message house dropped. Put
   the open rows in front of the user with this session's scope, act on the ones the scope
   covers, and mark each `cleared <date>` or `declined <date>` at step 8. A row the scope does
   not cover stays open. Clearing is not automatic assent: a row proposes an edit and this
   session decides, per the one rule above. If a row's edit is what the user actually wants to
   spend the session on, that is a legitimate answer to step 2.

   **Two housekeeping checks belong in this step, and both are cheap.** Read `strategy.md`'s `##`
   heading list, which costs a line per section rather than the document, and confirm that every
   `strategy.md` reference in `company_specification.md` names a section on it, that no cell cites
   a strategy Decision Log or a strategy Open Question, and that no strategy claim quoted here in
   the present tense has left the section it is attributed to. A reference that fails any of the
   three is a factual correction, not a debate.
3. `uv run $G harvest --pages 10` then `uv run $G diff` — re-analyse only what changed. Nothing
   changed means nothing needs rewriting, and the refresh costs approximately zero tokens.
4. Depending on the topic, optionally re-`discover`. For the community read, use the wiki when a
   vault exists: the signal report from step 1, or `uv run $G wiki-find "<topic>"`. Re-run
   `voices` only when no vault exists, because the wiki owns that channel and a second sweep of
   it produces a second account nobody reconciles. If the session touches §7,
   load `.cline/shared/references/competitive-analysis.md` before editing a dossier: it holds the
   tiering, the concede-first rule and the win/loss discipline the section is graded on.
5. Draft a short "what changed / what's up for debate" briefing scoped to the implicated `##`
   sections only.
6. **Hold the conversation live — this is the point of the skill.** Debate, don't dictate. Surface
   disagreement rather than resolving it silently in the vendor's favor.
7. Apply **precision edits** confined to the sections actually discussed. If a new source is cited
   mid-conversation, append it to the Source Ledger **before** citing it anywhere else in the
   document — an `[S#]` with no ledger row is a dangling citation and `verify` fails the whole file.
   Edits follow `.cline/shared/references/writing-style.md`: never reintroduce an em-dash splice
   or AI-tell vocabulary the style gate would catch. Run the two-pass edit audit before
    writing: edit, name up to three remaining tells, revise once (rule 10 and the
    Editing self-check).
8. Update `last_reviewed` in the frontmatter and append one row to `## Review History`
   (`Date | Investigated | Sections Touched | Notes`). Then settle the reconcile queue: mark the
   rows step 2a acted on `cleared <date>` or `declined <date>` with the reason, and open a row
   for anything this session changed that `strategy.md` or a brand document repeats. Moving
   `last_reviewed` is itself a trigger, because `gtm.py verify` warns on every document whose
   `derived_from` or `spec_ref` still pins the old date.
9. **Retire** (day-1000 retention policy, step 6): before running `verify`, resolve anything the
   retention gate would fail on rather than letting it surprise you at the gate. For each
   `## Assumption Ledger` row touched this session — or overdue regardless of topic — either renew
   it (bump `Renewed` to today, still holds), retire it (`Status: retired`/`invalidated`, no longer
   relevant or now settled by real evidence), or replace it with a sourced `[S#]` claim now that
   evidence exists. For a Source Ledger row `verify` flags as stale-and-cited, re-fetch and confirm
   it still holds, or soften the citing claim. If the spec is over its prose budget, the trim is a
   decision, not a shave: name aloud which content leaves for `research/<slug>/wiki/` or the
   archive, state what left and why in the session summary, and only then edit. `uv run $G
   validate` prints the per-section prose/table breakdown so the decision is sighted rather than
   blind. Tables, URLs and citation tags never count against the budget, so a growing Source
   Ledger is not a reason to cut analysis. Fold duplicate sections, or archive superseded
   Review History rows rather than leaving everything to accumulate forever. This step is what keeps
   the retention gate from becoming an ambush — do it as routine housekeeping, every revisit.
   When an `## Open Questions` entry gets answered this session, move it to `## Decision Log`
   (`Date | Resolved | Resolution | Evidence`) instead of deleting it — state, episode and decision
   stay separate (day-1000 plan step 7), and a later session should see a question was already
   settled rather than re-asking it. `gtm.py validate`'s health report flags `## Review History`
   once it passes 12 rows; `gtm.py migrate` (when run) archives the older rows, this step doesn't
   need to do that by hand. Rule 2 above applies to every row you move: the Evidence cell names a
   strategy section or a dated session archive, never a strategy decision log.
10. **Rot canary** (day-1000 plan step 9, human process, not a gate): if
    `research/<slug>/canary/questions.md` exists and this Revisit's cadence lines up with the last
    canary run (see `.cline/shared/references/rot-canary.md`), run it now, right after this
    session's edits land — a fresh session, no prior context, answers the fixed questions from
    `company_specification.md` and `strategy.md` alone, and the verdicts (held / drifted /
    improved) get logged to `research/<slug>/canary/log.md`. This is never scripted and never part
    of `verify`: judging whether an answer's meaning eroded is a human call, not a diff. No
    `questions.md` yet means the canary hasn't been set up for this company yet: worth doing once the
    spec has stabilized enough that the anti-ICP, concessions and kill criteria aren't still
    actively being rewritten every session.

## Generate / Update

Always a direct in-place edit to the single file. There is no `work/sections/*.md` + assemble
step — that pattern belonged to the retired one-shot report pipeline. A continuously-current
document doesn't need to be stitched together from parts.

## Verify — the hard gate, every session

```bash
uv run $G verify --file company_specification.md --links
```

Fails on: an untagged statistic, a dangling `[S#]` or `[A#]` citation, slop vocabulary, style
violations (em dash, gated AI-tell vocabulary per `writing-style.md`), and (with `--links`) a dead
source URL. **Fix what it reports. Do not route around it, and do not skip `--links` just to get a
pass** — a dead link in a living document is a real problem, since it will be cited from memory in
a future session long after this one ends.

**Retention gate (day-1000 plan step 6, spec-only).** `verify` also fails when the spec itself has
gone stale: `last_reviewed` older than 120 days, a cited Source Ledger row older than 365 days, an
`## Assumption Ledger` row not renewed in 180 days, or the document over its ~6000-word prose
budget (tables, URLs and citation tags excluded). This
is designed to fail sessions that would otherwise pass silently — that's the point, not a bug. Run
the Retire step above before `verify` so these are resolved as routine housekeeping, not a surprise
at the gate.

**Gotcha:** the untagged-statistic check is per physical *line*, not per sentence. Keep a number and
its `[S#]`/`[Inferred]`/`[Assumption]` tag on the same line — a wrapped paragraph that splits them
across two lines fails. Table rows (`|`), blockquotes (`>`) and headings (`#`) are exempt.

## Review & Prompt

Summarize what changed this session in plain sentences — which sections moved, what's now
better- or worse-evidenced, any new open questions. Then end every session, verbatim:

> "Are you happy to finalize this version, or would you like to continue the interview and research
> loop to refine it further?"

---

## Reporting back

Tell the user, concretely: what changed and why, any new `[Assumption]`s that need validating and
how cheaply, which reconcile-queue rows were cleared, declined or opened, whether `verify` passed
(naming any cross-document freshness warning it raised and which document owes the edit), and the
measured token saving from the harvest stderr if a harvest ran — not an estimate.
