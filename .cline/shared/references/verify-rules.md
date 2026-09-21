# `verify` rules — the mechanics behind the gate

`gtm.py verify` is a hard gate, not a lint: it exits non-zero and must not be routed around.
`.clinerules/01-project.md` states the doctrine (prompting a model to "be rigorous" does not
produce rigour; a failing check does) and the category list at a glance. This file is the
mechanics behind each category — load it when a session needs to know exactly what will fail
a document, not just that `verify` runs.

## What fails or warns, and why

`verify` fails the build on:

- an **untagged statistic** — a number with no `[S#]`, `[A#]`, `[Inferred]` or `[Assumption]` on
  the line
- a **dangling citation** — `[S#]` that resolves to no Source Ledger row, or `[A#]` that resolves
  to no Assumption Ledger row
- a **hole in a numbered section sequence**, or a self-referential `Section N` pointing at a
  heading the document does not have. Fires only on a document with numbered `##` headings, which
  is the spec, `strategy.md` and most external pieces. Cutting a section is the healthiest edit
  there is and the one that breaks a document from the inside: the sequence gains a hole and every
  cross-reference to the cut section points at nothing, while every individual line stays well
  formed, so nothing else here can see it. Cross-document references are written `§N` and are
  deliberately not matched, so citing the spec's §4 from `strategy.md` stays legal
- an Execution Plan with **no kill criteria** (structural check; `company_specification.md` has no
  such heading, so this can't fire against it — it still applies to anything that does have one)
- a Risks section left at its `_(not generated)_` scaffold placeholder. Note the narrow shape: the
  check catches a section nobody filled in, not a section filled in thinly
- **slop vocabulary**, in two tiers. Nine unambiguous marketing phrases fail the build
  ("leverage synergies", "best-in-class", "game-changing", "paradigm shift", "seamlessly
  integrate", "world-class", "revolutionize", "cutting-edge", "in today's fast-paced"). Three more
  warn rather than fail — unlock, harness, elevate — because each has a real technical sense in a
  software document (a feature flag unlocks, a severity or a z-index is elevated), and a check that
  cries wolf is a check writers learn to skip. "harness" is matched only when it is unqualified:
  "agent harness", "test harness" and "harness engineering" pass, and the bare word warns, per
  `writing-style.md` rule 8
- **style violations**: an em dash or gated AI-tell vocabulary (delve, "look no further",
  "not just … but", "experts agree", "marks a pivotal moment", …) in prose lines. The full
  system is `.cline/shared/references/writing-style.md`; its rule 9 is vendored from
  petergyang/no-ai-slop under `.cline/shared/vendor/no-ai-slop/` (pinned; `update-check`
  watches for upstream drift)
- a **refused term** from this company's lexicon, and a **warning** on a near-synonym standing in
  for a term it owns. The register lives in `research/<slug>/brand-kit/brand-kit.json` under
  `voice.lexicon`, owned by `brand-contract.md` §2.3: the owned terms are carried down from
  `strategy.md`'s Messaging section, while the refused list is a voice decision made in
  `brand-kit` and recorded there rather than in the strategy (changed 2026-09-14, when the
  strategy stopped narrating its retired vocabulary). It is per-company and opt-in by file
  existence, exactly like
  `design-check`'s reads: no brand kit, or a `status` that is not `specified`, means none of it
  runs. A row may carry `scope: external`, which fires only against a document declaring
  `audience: external`, and an `exempt` list of case-sensitive proper nouns, which exists because
  a frame we refuse is often also a competitor's product name. Absence is never checked: no
  warning is ever raised because a document failed to use a term. This is the only vocabulary list
  here that fails on a hard tier without being universal, and the reason is that the company wrote
  it against its own category's real copy rather than inheriting it
- a **stale cross-document pin**, as a warning. Four frontmatter fields pin a document to the one
  it was derived from: `derived_from` on `strategy.md`, on a published `content-writer` piece, on
  `cmo`'s operating plan (pinning `strategy.md`) and on each launch or campaign plan (pinning the
  operating plan), and `spec_ref` plus `strategy_ref` on `brand-contract.md`. No document pins
  the site: the site is the statement of record and answers to nothing, so what these fields track
  is the chain of documents behind it, not a loop. A stale pin is the cheap mechanical signal that
  a downstream document was decided against a version of an upstream one that has since moved, and
  the session that owns the pinning document is the one that has to clear it. `verify`
  resolves each one and compares the pinned date and version against what that file now says. A
  warning rather than a failure, deliberately: a document left pinned to an older decision is a
  session's judgment call, and failing here would force every strategy session to touch four
  documents, which is the coupling the document split exists to prevent. It must simply never be
  invisible, and for a long time it was: in the instance that found this, both brand
  specifications sat pinned to a strategy two versions ahead of them, for two days, with every
  gate green
- with `--links`, a **dead source URL** — meaning an HTTP status of 400 or above, after retrying a
  refused `HEAD` as a `GET`. A connection error or timeout warns instead of failing, since the
  network is not the document's fault, and so does a 429: a host that throttles or refuses the
  checker's user agent has said nothing about whether the page exists. The warning names the URL,
  and the checker never disguises its user agent to get past one

## Reader legibility of the tags (warnings, internal documents)

Two warnings, neither blocking, because no document has been calibrated against them yet. Both
skip an `audience: external` document, which keeps its numbered References.

- **Three or more tags stacked in one run**, `[S1][S2][S3]`, warn: rendered, that is three links
  in one place. Cite the two that carry the claim, or split the sentence. Table rows, headings,
  blockquotes and fences are not counted.
- **A cited ledger row with a blank `Short` cell** warns, but only in a ledger that already has
  the `Short` column, so a document that has not adopted it stays quiet.

`gtm.py migrate` brings a ledger to the column. Run on the spec it adds a trailing `Short`
column with empty cells (content-detected, so it runs on a policy-current spec too) and lists the
rows to name; `migrate --file <doc>` does the same for a document's embedded ledger and touches
nothing else. It never writes a name itself: what a reader recognises is a judgment, so a
session fills the cells.

## External-audience documents hold to a reader's terms

A document that declares `audience: external` in its frontmatter is one we hand to a buyer, and
`verify` holds it to a reader's terms instead of ours. The reader cannot see the spec's Source
Ledger, so `[S26]` resolves to nothing for them. Such a document carries its own `## References`
table with integer ids, and three checks change:

- a **dangling numbered reference** — `[7]` resolving to no References row — fails exactly as a
  dangling `[S#]` does, and a reference listed but never cited warns
- an **internal evidence tag in the published body** fails: `[S#]`, `[A#]`, `[Inferred]` or
  `[Assumption]` appearing anywhere above the `## Appendix …: not for external distribution`
  heading. Below that heading the internal form is correct and resolves against the spec's ledger
  as usual, because the appendix is our record rather than the reader's
- a **numbered reference satisfies the untagged-statistic rule**, so a statistic still needs a
  citation on its own physical line and only the form changes. `--links` covers the reference
  URLs as well as the ledger's
- three **evidence-presentation rules** cross from `design-check`, which enforces them inside
  `website/`, stated in Markdown's terms: more than one top-level `#` heading fails; an
  uncaptioned table and an image with empty alt text warn. They warn rather than fail because no
  external piece exists yet to calibrate against. The reasoning, and the line between what crosses
  the medium boundary and what does not, is `.cline/shared/references/design-floor.md` §6

Nothing above changes for a document with no `audience` key, which is every document in the repo
except a `content-writer` piece written for publication. The gate exists because the prose rule it
replaced was unenforced: `content-writer` v1.0 shipped a whitepaper carrying internal tags and our
own proof gaps in the body, and no check could see it.

## What "prose only" excludes from matching

Both slop tiers, the style gate and the lexicon read **prose only**. Table rows, blockquotes,
fenced code, any line containing a URL, a leading list marker, `` `inline code` `` spans,
double-quoted spans (including a quotation that wraps across one line break) and `*emphasized*`
spans are all stripped before matching, because quoting or naming a banned phrase is not using it:
a brand kit has to be able to write down the words it bans. Single-quoted spans are deliberately
not stripped, because an apostrophe is the same character and pairing across "don't" and "isn't"
would swallow the text between them.

## Retention gates

Further retention gates fire **only against the two living documents a session debates with the
user**, `company_specification.md` and `strategy.md` (a one-off draft under `research/content/`
has no Review History and no budget to enforce). Against the spec: the document is over its
6,000-word **prose** budget; `last_reviewed` is more than 120 days old; a live assumption has
gone more than 180 days without renewal; or a still-cited source was retrieved more than 365
days ago. Against `strategy.md`, one gate, and it **warns rather than fails**: the document is
over a 4,000-word prose budget. That asymmetry is deliberate (2026-09-14). The spec is the
evidence twin, so an over-budget spec means unread evidence and the check has to bite; the
strategy is a decision sheet a human reads, so an overage is a readability signal, and failing a
commit over it pushes a session into shaving prose to pass, which is the failure the spec's own
budget message warns against. `strategy.decision_log_rows` and the 24-row Decision Log window
that used to be checked here were retired in the same change: `strategy.md` records decisions,
never its own history, and the old rows are frozen in
`research/<slug>/strategy/decision-log-archive.md` with nothing reading them. The `derived_from`
staleness warning that
used to live here is gone, replaced by the cross-document pin check above, which reads the same
field on every document that carries one instead of only on `strategy.md` and only in one
direction.

The word budget counts **prose only** (`prose_words` in `gtm.py`): tables, fenced code,
frontmatter, URLs and `[S#]`/`[A#]`/`[Inferred]`/`[Assumption]` tags are excluded. The budget
exists to keep the *argument* a size a human can debate in one sitting, and a growing ledger or
log must never force an analysis cut, so structure is bounded by row windows and staleness
instead (Review History windows at 12 rows). `gtm.py validate` prints the per-section
prose/table breakdown so an over-budget session trims with the map in hand, and an over-budget
prose section is resolved by an explicit in-session decision about what leaves for the wiki or
the archive, never by silent shaving. All retention hits are downgraded from failures to
warnings while a `retention_grace_until` date in the frontmatter is in the future, which is what
`gtm.py migrate` sets so a pre-day-1000 document can be brought up to the conventions in stages
rather than in one blocking session.
