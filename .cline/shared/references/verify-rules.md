# `verify` rules — the mechanics behind the gate

`gtm.py verify` is a hard gate, not a lint: it exits non-zero and must not be routed around.
`AGENTS.md` states the doctrine (prompting a model to "be rigorous" does not
produce rigour; a failing check does) and the category list at a glance. This file is the
mechanics behind each category — load it when a session needs to know exactly what will fail
a document, not just that `verify` runs.

## What fails or warns, and why

`verify` fails the build on:

- an **untagged statistic** — a number with no `[S#]`, `[A#]`, `[B#]`, `[Inferred]` or `[Assumption]` on
  the line
  (`AGENTS.md` gotcha 1). The check runs per physical line, not per sentence: a wrapped paragraph
  whose number lands on one line and whose tag lands on the next fails, so keep each number and its
  tag on the same line. Lines starting with `|`, `>`, `#` or a code fence are skipped. Section
  labels in the output split at a YAML frontmatter boundary and again at any bare `---` line in the
  body (`AGENTS.md` gotcha 5): harmless for tagging, but a bare `---` rule in a section body makes
  `verify` attribute a problem to the wrong `##` heading, so leave them out
- a **dangling citation** — `[S#]` that resolves to no Source Ledger row, or `[A#]` that resolves
  to no Assumption Ledger row, or `[B#]` that resolves to no row of the document's own bets table
- an **incomplete bet** — a bets-table row missing its signal to watch or what changes if it never
  appears, or whose `By` is not a `YYYY-MM-DD` date. A bet past its date warns rather than fails:
  it is due a decision, not wrong (`evidence-rules.md`, "A bet is judged by a signal")
- a **hole in a numbered section sequence**, or a self-referential `Section N` pointing at a
  heading the document does not have. Fires only on a document with numbered `##` headings, which
  is the spec, `strategy.md` and most external pieces. Cutting a section is the healthiest edit
  there is and the one that breaks a document from the inside: the sequence gains a hole and every
  cross-reference to the cut section points at nothing, while every individual line stays well
  formed, so nothing else here can see it. Cross-document references are written `§N` and are
  deliberately not matched, so citing the spec's §4 from `strategy.md` stays legal
- **the spec's append-only tail back in the document.** The Source Ledger, Assumption Ledger,
  Decision Log, Quarantine and Review History were split out of `company_specification.md` on
  2026-09-27 into `research/<slug>/spec/` (`SPEC_TAIL_SECTIONS` in `gtm.py`; the tree is in
  `data-flow.md`). `verify` fails when one of those five `##` headings reappears in the document,
  or when a `| S# |` or `| A# |` row does anywhere in it. This is a FAIL and the retention grace
  window does not soften it, because nothing else can see the regrowth: all five sections are
  tables or lists, and the prose budget excludes both by design, so a ledger appended to the wrong
  file grows unchecked. The retired Cline memory bank took six size fixes that each worked once for
  exactly this reason. `gtm.py migrate --apply` moves a whole section back out; a single row moves
  by hand, since merging two ledgers risks a duplicated ID. Nothing else about the gate moved:
  `verify` reads the document plus its tail as one record, so `[S#]` and `[A#]` resolve exactly
  as they did before the split, `--links` checks the same URLs (it prints the count, so it can
  never pass on an empty ledger), and the untagged-statistic, style, slop and lexicon checks still
  read the Quarantine's bullets and the Decision Log's prose intro. A smaller file does not buy a
  weaker gate. Three checks read the document alone, each because it is about this file rather than
  about the record: the prose budget, the numbered-section sequence, and the guard itself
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
  the session that sees the warning clears it, under the rules of the skill that owns the pinning
  document, or raises it with the user there. `verify`
  resolves each one. A pin that names a version, `company_specification.md @ 2026-09-08 (v3)`,
  is compared on the version alone; a date-only pin is compared on the date. The version is the
  better signal because the owning session moves it only when content a downstream document
  relies on changes, while `last_reviewed` moves on every edit: comparing dates made each trim of
  the spec stale `strategy.md`, which then needed an edit of its own, and that is how a one-way
  chain started to behave like a loop. `gtm.py migrate --apply` adds the version to every
  date-only pin that is still current. The spec pins nothing, and must not. A
  warning rather than a failure, deliberately: whether to reconcile now or defer is the user's
  call, and concerns are flagged, never enforced. The default is to reconcile in the session that
  sees it; a session that sees the warning and only names another session to clear it has left
  the drift where it was. It must never be invisible, and for a long time it was: in the instance
  that found this, both brand specifications sat pinned to a strategy two versions ahead of them,
  for two days, with every gate green
- a **retired figure still in a live artifact**, as a warning, checked only when the target is
  `strategy.md`. Every near-synonym in its Terms we own table that carries a number is a retired
  figure, and `verify` sweeps the spec, `research/` and the site for it, skipping history
  (decision records, interviews, dated runs, archives, the spec's ledgers) and any spec line that
  cites an `[S#]`, where the spec records what a source published. `gtm.py claims-sweep` prints
  the full list; `--strict` exits 1. A warning because the user may choose to keep a copy; the
  session that sees a hit fixes it under the owning skill's rules or raises it there. A figure without a number in it is the lexicon's concern (check 4c), not this one's
- with `--links`, a **dead source URL** — meaning an HTTP status of 400 or above, after retrying a
  refused `HEAD` as a `GET`. A connection error or timeout warns instead of failing, since the
  network is not the document's fault, and so does a 403 or 429: a host that throttles or refuses the
  checker's user agent has said nothing about whether the page exists. The warning names the URL,
  and the checker never disguises its user agent to get past one

## Act-now warnings and advisory notes (`--record`)

A pass with warnings prints them in two groups, because a warning is one of two things.

- **Act now.** Work the session that sees it does: a stale pin, a retired figure, a bet past its
  date, a stacked-tag run, a blank `Short` cell, a missing caption or alt text. These print as
  `~` lines, as they always have.
- **Advisory.** A reading a person judges: a soft slop word (`unlock`, bare `harness`,
  `elevate`), a lexicon near-synonym, person and stance, a term the author kept. These print as
  `·` lines under "no edit needed". A writer leaves the wording unless it judges it wrong, and
  never rewords in a loop to clear one: a word that names a company (Harness, the company) cannot
  be reworded away.

A tracked company's name is exempt from the word lists: an exact, case-sensitive use of a title
from `research/<slug>/wiki/companies/*.md` raises no hit, so Harness, the company, passes where
bare "harness" still warns. The engine names no company; each instance's wiki supplies the list.
The exemption covers the name in its own capitalization only, so "Harness the power of" at the
start of a sentence also passes, which is the price of reading the name exactly.

`verify --record` writes the advisory notes into the document's frontmatter as
`verify_warnings`, a list of strings, rewritten on each run and removed when none remain. A
document with no frontmatter gets one holding only that key. The edit is textual, so every
other key keeps its form, and `verify` ignores the block when it checks, so a recorded snippet
never raises a hit of its own. The team's save step (`control-panel/team/save.ts`) runs it on
every gated document it saves, so the reviewer reading the diff reads the notes too.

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

## A bylined piece keeps its author's words (`voice: author`)

A piece written by `content-interviewer` is built from its author's spoken answers, and it declares
`voice: author` in its frontmatter. Rewording the author to pass a house rule is the one edit such a
piece cannot take, because it raises the model-written share the piece exists to keep low, and a
detector reads whose wording carries a text. So the author may keep a term a rule bans, listed under
`author_exceptions:` in the frontmatter:

```yaml
voice: author
author_exceptions:
  - "<the term, exactly as the author said it>"
```

Each listed term must also be named in the `## Appendix A` section, which makes the exception a
decision a reviewer can read rather than a silent pass. Where both hold, a style, slop or refused
lexicon hit whose matched text is that term becomes a warning marked "kept by the author". A term
listed but not logged changes nothing and adds a warning saying so. Every other check is untouched:
citations, dangling references, internal tags in the body, untagged statistics, the References table.
A document without `voice: author` is unaffected, whatever its frontmatter lists.

The exception is a loosening of invariant 2 for these three checks only, and it is deliberately
narrow: a term, not a rule, and only where the author chose it. If it starts carrying model prose
past the gate, delete it; the fallback is that the author says the line again or cuts it.

## Person and stance (warnings, external pieces)

`writing-style.md` rule 12 decides who "I" and "we" are. `verify` checks the half a pattern can
see, on an `audience: external` document only, above the Appendix A heading, and never fails on
it. It reads prose with headings, tables, blockquotes, fenced and inline code, link text, the
byline line and quoted spans removed (straight or curly quotes, across one line break), so a
quotation never counts as the writer's voice.

| The piece | What warns |
| --- | --- |
| `format: press-release` | "I", "my", "me", "we", "our" or "us" outside a quote |
| Unsigned (no `voice: author`, no `By <Name>` line) | "I", "my" or "me" |
| Bylined (`voice: author`, or a `By <Name>` line) | no `stance:` among `analyst`, `practitioner`, `company`; a `we_means:` outside `industry`, `company`, `none` |
| Bylined, `stance: analyst` | a judgment in "we": "we believe", "we think", "we argue", "we expect", "we feel", "we are seeing", "we see that", "in our view/opinion/experience" |
| Bylined, `we_means: industry` | "our product", "our platform", "our customers", "our team", "our company", "join us" |
| Bylined, `we_means: none` | any "we", "our" or "us" |

Each kind reports its first three lines and a count of the rest. Tense is not checked: no pattern
tells a dated anecdote from a slipped claim. They stay warnings because a referent is a reading,
not a match. "We are seeing" can be the industry, and only the writer knows which.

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
over a 4,150-word prose budget. That asymmetry is deliberate (2026-09-14). The spec is the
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

## The records tier: caps, anchors and one row window

Two documents are rendered from decision records rather than edited in place:
`research/<slug>/brand-kit/brand-contract.md` and `research/<slug>/cmo/operating-plan.md`, since
2026-09-27. `strategy.md` was the first, from 2026-09-21, and left the tier on 2026-11-09: it is
edited in place, git is its history, and its records are frozen under `strategy/archive/`. One record per decision under that document's `decisions/` directory, and the
document is what the `active` ones render to, so its size follows the number of live decisions rather
than the number of sessions. `gtm.py records --doc brand|cmo` is the whole interface:
`--new`, `--supersedes`, `--demote`, `--promote`, `--section`.

Two warnings per document, both advisory for the reason the strategy budget is advisory: these are
decision sheets a human reads, so an overage costs readability, and a failure here would push a
session into shaving prose to pass.

- **a section over its prose-word cap.** The caps are `BRAND_SECTION_CAPS` and `CMO_SECTION_CAPS`
  in `gtm.py`, set 2026-09-27 at each section's own count that day
  rounded up to the next fifty, floor 150. That is a ratchet, not a judgment about the right length:
  a section that needs more room raises its own cap in a commit rather than drifting. The fix for an
  overage is never to shave words — it is `records --demote <id>`, which takes a decision out of the
  render and keeps it on disk.
- **a record whose rendered state disagrees with its status**: an `active` record whose `anchor`
  phrase is missing from the document, or a `background` or `superseded` one whose anchor is still
  there. This check is what makes demotion real. `--demote` flips a status on disk and cannot edit
  the document, so without it a demoted record stays rendered, the section never comes under its cap,
  and the mechanism has no effect — which is exactly what happened for the six days after the
  strategy caps were set, when three sections sat over cap and not one record had ever been demoted.

One row window, on the operating plan alone: **the Amendment Log over twelve rows** warns, the same
window and the same reason as the spec's Review History. The log is append-only by name and two of
its words are prose, so no prose cap will ever see it grow. Moving the older rows to
`research/<slug>/cmo/amendment-log-archive.md` is a hand edit: `migrate` owns the spec's retention
policy and not this document's.

A subtlety worth knowing before trusting a cap. The records path measures a section with
`record_word_breakdown`, which closes a section at the next heading of **either** level, not
`section_word_breakdown`, which closes only at the next `## `. `brand-contract.md` groups its
`## 2.1`–`## 5.8` sections under three `# ` parts and `# 8. Open decisions` is the file's last
heading, so the `## `-only split folded every open decision into §5.8: 770 words where the next
largest capped section held 409. A cap set on that number would have told a session to demote a
texture decision to make room for growth in the open questions list. The real figure is 507. The
spec and `strategy.md` carry no mid-document `# ` heading, so `section_word_breakdown` keeps its own
behaviour and `validate`'s trim map is unchanged.

Caps cannot bind a table, and in the instance that set them the tables were most of two of the
three documents: `operating-plan.md` measured 59% table by word count and `strategy.md` 60%, against
`brand-contract.md`'s 27%. Where that holds, the action ledger, the calendar and the message house
grow unwatched by this mechanism. So does any heading no cap names, which `records` now lists with
its word count rather than dropping in silence.
`records` prints each such section's table word count beside its prose count rather than leaving the
gap silent, because a cap that appears to cover a section it cannot is worse than no cap.
