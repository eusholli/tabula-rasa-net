---
name: company-spec
description: "Bootstrap or revisit company_specification.md, the living strategic digital twin of the focus company. Use when the user wants to create, review, update, or debate the company specification — positioning, ICP, competitive set, messaging — or asks to \"revisit the spec\", \"update the company spec\", \"review our positioning\", etc. Bootstrap interviews the user directly; every later run is a conversation over a short ranked agenda, one issue per turn, built from this session's scope, the spec's open questions, and what changed since the last review. DO NOT USE FOR: committing positioning or messaging decisions (use the strategy skill), status or next-actions briefings (cmo), finding content gaps (content-radar), building the website (website-builder)."
compatibility: "Requires uv (Python 3.11+), outbound network access for harvest/discover, and a web search/fetch tool for gap-fill; a search API key is optional."
metadata:
  author: eusholli
  version: "1.3.0"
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
messaging *decisions* are committed there, not here. **Claims are tracked in one place, and it is
`strategy.md`:** which claims the company makes, where, and how well each is proven. This document
keeps no claim inventory, no proof-status table and no summary of the site. It keeps the evidence a
claim cites, the Assumption Ledger and the Source Ledger, and a claim's proof status is the status
of the row it cites. **The spec never restates a strategy decision**, not even to summarise it:
where §6 or §8 touches one, it carries a one-line pointer to the `strategy.md` section that holds
it ("decided in `strategy.md` §6, Terms we own"). A restated decision is a second copy that has to
be edited every time the strategy moves, and before 2026-10-04 that edit staled the strategy's own
pin and sent it round again. Information runs from this document to the strategy and never back.
One bounded exception: a `strategy` session closes the mechanical drift it leaves here itself, in
its Phase H spec sync (a restated decision cut to a pointer, a broken pointer fixed, a figure
swapped for one a source it ledgered reports) and logs it in `review-history.md` as "strategy
sync". Read those rows as done work. What still comes here is the analysis a new fact changes.
A session that finds an edit a neighbouring document owes says so in one line, naming the
document and the edit, and offers to make it now: on the user's go, load the owning skill's
`SKILL.md` and make it in this session under that skill's rules. It is reported as owed only when
the user defers it.

**How to cite the strategy, which changed shape on 2026-09-14.** `strategy.md` is nine numbered
sections on the Play Bigger framework: The Disease, The False Cures, The Category, The Cure,
Positioning, Messaging, The Stakes, Buyers (Website Direction until 2026-10-17), and Validation &
Measurement. It records
decisions only, which means it holds no Decision Log, no Open Questions, no falsifiers and no dates
inside a section: the argument behind a decision lives in
`research/<slug>/strategy/interviews/<date>.md`, and the rows its retired log carried are frozen in
`research/<slug>/strategy/decision-log-archive.md`, which nothing reads.

Three rules follow, and they are rules rather than preferences because each one has already cost a
sweep:

1. **Name a strategy section, never its number.** `§6` in this document means *this* document's
   section 6, and a numbered strategy reference breaks every time the strategy is renumbered. Write
   "`strategy.md`'s Messaging section", never "`strategy.md` §3".
2. **Never cite a strategy Decision Log.** It does not exist. When a row in this spec's own
   Decision Log (`research/<slug>/spec/decision-log.md`) records a resolution that came from a
   strategy session, its Evidence cell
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
1. `uv run $G init` — scaffolds the 9-section template, trailing Open Questions, and the five
   append-only sections as separate files under `research/<slug>/spec/` (see **Where the
   append-only tail lives** below).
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
   A challenger that earns a full dossier gets its own file, `research/<slug>/battlecards/<competitor>.md`,
   and §7 keeps the tiering, the comparison table and a one-paragraph summary linking to it. The
   card's frontmatter carries `spec_ref: company_specification.md <last_reviewed> (v<version>)`, its `[S#]`
   citations resolve against the spec's Source Ledger, and it runs through `verify --file` in every
   session that edits it. The split is what keeps the spec inside its prose budget and keeps the
   dossiers out of every session that reads the spec whole.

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
2a. **Two housekeeping checks, and both are cheap.** Read `strategy.md`'s `##`
   heading list, which costs a line per section rather than the document, and confirm that every
   `strategy.md` reference in `company_specification.md` names a section on it and that no cell
   cites a strategy Decision Log or a strategy Open Question. A reference that fails either is a
   factual correction, not a debate. A strategy decision restated here in full is the same
   correction: cut it to a pointer.
3. `uv run $G harvest --pages 10` then `uv run $G diff` — re-analyse only what changed. Nothing
   changed means nothing needs rewriting, and the refresh costs approximately zero tokens.
4. Depending on the topic, optionally re-`discover`. For the community read, use the wiki when a
   vault exists: the signal report from step 1, or `uv run $G wiki-find "<topic>"`. Re-run
   `voices` only when no vault exists, because the wiki owns that channel and a second sweep of
   it produces a second account nobody reconciles. If the session touches §7,
   load `.cline/shared/references/competitive-analysis.md` before editing a dossier, and open only
   the battlecards under `research/<slug>/battlecards/` the session is about: the reference holds the
   tiering, the concede-first rule and the win/loss discipline the section is graded on.
5. **Build the agenda.** Not a menu of all nine sections: two to five live issues, ranked by what
   it costs to be wrong about them, drawn from what steps 1 to 4 actually raised — the user's
   stated scope (step 2), a signal-report proposal not yet adopted or declined (step 1), an
   unresolved `## Open Questions` row, a housekeeping failure from step 2a, a harvest, diff or
   discover finding (steps 3 to 4). A section nothing has disturbed does not appear, because
   putting it on the agenda invites work that has no reason to happen.

   One plain-language line each, no section numbers, then open item 1 and stop:

   ```
   Here is what's live this session, most expensive to be wrong about first:

   1. <the issue, in a sentence a stranger would follow>
   2. <...>

   Starting with the first unless you want a different order.
   ```

   **If nothing is live, say so and close**: run steps 8 and 9 below and end the session.
   Manufacturing a debate to justify the session is the failure this rule exists to prevent.
6. **Run the conversation one issue at a time — this is the point of the skill.** Each turn has
   four parts, then stops and waits for the user:
   1. **What's at stake**, in a sentence: what a wrong or stale claim here costs — a mispositioned
      deal, a wasted test, a strategy session arguing from bad evidence.
   2. **What the spec currently says**, stated in full, in plain language. Never by section
      number: "the spec says our ICP is mid-market fintech ops teams, sourced from three win
      interviews" — never "§3 already covers this". Section numbers stay machine vocabulary for
      `verify`'s numbering check and for cross-document pins; in conversation they make the point
      unreadable. The same goes for `[S#]` and `[A#]`: name each source and link it
      (`gtm.py render-refs [file] --refs S3 S7`), never print the tag.
   3. **The strongest case that it is wrong or stale**: a contradiction against this session's
      harvest or diff, a signal-report proposal, a competitor move, the evidence gap behind an
      `## Open Questions` row, or, for a competitor dossier row, the concede-first check in
      `competitive-analysis.md`. This is the whole value of the session. A turn that agrees with
      the current claim and stops has wasted the user's time; if the claim genuinely still holds,
      say what evidence would change it.
   4. **A recommendation and one question.** Then wait.

   No turn opens a second issue. Each finding belongs to exactly one agenda item and is argued in
   that item's turn, which is what makes restating it structurally impossible rather than merely
   discouraged. The session ends when the user says it ends, not when the agenda is exhausted.
7. Apply **precision edits** as each turn's decision lands, confined to the section that turn
   discussed. If a new source is cited mid-conversation, add it with
   `gtm.py ledger-add <wiki source page | url>` **before** citing it anywhere else in the document —
   an `[S#]` with no ledger row is a dangling citation and `verify` fails the whole file. Other
   skills append to the ledgers too (`data-flow.md`); this skill owns their hygiene. The row
   goes in `research/<slug>/spec/source-ledger.md`, never back into `company_specification.md`; `verify` FAILs on a ledger row
   that reappears in the document.
   Edits follow `.cline/shared/references/writing-style.md`: never reintroduce an em-dash splice
   or AI-tell vocabulary the style gate would catch. Run the two-pass edit audit before
   writing: edit, name up to three remaining tells, revise once (rule 10 and the
   Editing self-check).
8. Update `last_reviewed` in the frontmatter and append one row to
   `research/<slug>/spec/review-history.md` (`Date | Investigated | Sections Touched | Notes`).
   **Bump `version` only when evidence a downstream document cites changed**: what a ledger row
   says, a figure, a competitor fact, an assumption's status. A trim, a reword, a pointer fix or a
   new source row moves `last_reviewed` alone. `gtm.py verify` compares every `derived_from` and
   `spec_ref` pin against `version`, so a bump is the trigger that tells `strategy.md` and the
   battlecards to look again, and an edit that changed no cited evidence stales none of them.
   When you bump it, name in the report what moved, so the user can decide which session to open.
9. **Retire** (day-1000 retention policy, step 6): before running `verify`, resolve anything the
   retention gate would fail on rather than letting it surprise you at the gate. For each
   `research/<slug>/spec/assumption-ledger.md` row touched this session — or overdue regardless
   of topic — either renew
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
   When an `## Open Questions` entry gets answered this session, move it out of the document into
   `research/<slug>/spec/decision-log.md` (`Date | Resolved | Resolution | Evidence`) instead of
   deleting it — state, episode and decision
   stay separate (day-1000 plan step 7), and a later session should see a question was already
   settled rather than re-asking it. `gtm.py validate`'s health report flags Review History
   once it passes 12 rows; `gtm.py migrate` (when run) archives the older rows, this step doesn't
   need to do that by hand. Rule 2 above applies to every row you move: the Evidence cell names a
   strategy section or a dated session archive, never a strategy decision log.

   **Before the session closes, sweep the agenda.** Anything not reached and anything a turn
   raised but did not argue becomes, or stays, an `## Open Questions` row: date raised, what would
   settle it. Nothing this session surfaced gets silently dropped, and the next revisit's step 5
   reads `## Open Questions` first when it builds its agenda.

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

The conversation already carried the per-issue analysis; this summary states outcomes once, not
the arguments again. Tell the user, concretely: what changed and why, any new `[Assumption]`s that
need validating and how cheaply, which neighbouring edits this session made and which the user
deferred, whether `verify` passed (naming any cross-document freshness warning it raised and
whether it was reconciled here or deferred),
and the measured token saving from the harvest stderr if a harvest ran — not an estimate. The
changes stay uncommitted; `content-review` explains and commits them.
