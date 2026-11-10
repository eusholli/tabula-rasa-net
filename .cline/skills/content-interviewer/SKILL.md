---
name: content-interviewer
description: "EXPERIMENTAL. Build a piece published under a person's name from that person's own spoken answers, so it reads as theirs to readers and to AI detectors alike. Starts from a source paper, a topic to research, or the author's draft; maps the subject to a series (an overview plus deep dives) and a depth tier; interviews the author question by question, briefed from the company's own knowledge; assembles and edits the answers under a measured model-word budget; evidences the piece sparingly from the Source Ledger; gates it with own-words, trace and gtm.py verify; and places it on the venues the operating plan names. Use when the user asks for a bylined article, a founder or executive post, a LinkedIn or X article, a contributed article for another publication, or a series in someone's voice, or wants a draft made to read as its author's own. DO NOT USE FOR: unsigned company copy (content-writer), finding what to write (content-radar), website page copy (website-builder)."
compatibility: "Requires uv (Python 3.11+). interview.py is deterministic and needs no key; PANGRAM_API_KEY is optional (without it the author scores the finished piece in the Pangram web UI). Voice answers need a client with dictation, such as /voice in Claude Code; typed answers work."
metadata:
  author: eusholli
  version: "0.3.0"
---

# Content interviewer

Builds a bylined piece from the author's own words. `content-writer` drafts with the model, which is
right for unsigned company copy and wrong for anything under a person's name: model-drafted prose
reads as model-drafted, to readers and to AI detectors, whatever the instructions behind it. Here the
author talks, the session asks, records and arranges, and the model writes almost nothing.

**Experimental.** The method has passed a detector on two pieces from one author, before and after
copy-editing (`references/own-words.md`). It stays
labelled experimental until the definition of done at the end of this file is met.

```bash
G=".cline/shared/scripts/gtm.py"
I=".cline/skills/content-interviewer/interview.py"
```

## The rule this skill exists to keep

**The author's wording carries the piece. The model never rewords it to satisfy a rule.** Every
sentence the model writes is measured, marked `[AI]` for the author, and must trace to something the
author said. Where a house rule would change the author's wording (a refused lexicon term, the
numbered-section shape, the two-pass edit audit, bolded labels), it becomes a flag the author
resolves: say it again in their own words, keep it as a logged exception, or cut it.
`.cline/shared/references/external-piece.md` has the table. Person and tense is the one rule made
as an edit, because a pronoun swap moves few words, and it reverts to a flag when `mark` shows it
cost the sentence (`references/assemble-edit.md`, "Person and tense").

The user decides throughout. A request is the approval; a concern is raised in one line and the
work carries on.

## Where things live

| Path | What |
| --- | --- |
| `research/<slug>/authors/<author>/profile.md` | The author's voice: spelling convention, words they never use, formats they use (labels, headings), exemplars from their archive. Read every run |
| `research/<slug>/authors/<author>/interviews/<date>-<subject>/` | One interview: `brief.json`, `map.md`, `answers.jsonl`, `draft.md`, `edit.md`, `edit_marked.md`, `dropped.md`, `gates.json`, and `gates-<run>.json` with `edit-<run>_marked.md` for each earlier candidate |
| `research/content/<date>/<slug>.md` and `.proof.md` | The finished piece and its claims-and-proof table, as for `content-writer` |
| `research/content/<date>/<slug>.metrics.json` | Published-piece metrics, Phase 7 |

The answer bank is every `answers.jsonl` under one author's directory. Two authors never share one.

## Phase 0 — Preconditions and intake

1. Hard-require `company_specification.md` (missing → `company-spec`) and `strategy.md`.
2. **Who is the author?** Their id keys everything. No profile yet: create
   `research/<slug>/authors/<author>/profile.md` with them in five minutes (spelling, which should
   match what their dictation transcribes, banned words,
   formats, two or three pieces of theirs they think are their best). Their own published writing
   is the best exemplar; a model's summary of their style is not. The profile's frontmatter records
   `stance` (`analyst`, `practitioner` or `company`) and `we_means` (`industry`, `company` or
   `none`), which decide who "I" and "we" are in their pieces (`writing-style.md` rule 12). If either
   is missing, ask the author once, offering `analyst` and `industry` as the default, and write the
   answer into the profile.
3. **What is the starting point?**
   - **A source paper or document:** it is the briefing source. Its prose is never the piece's.
   - **A topic only:** research mode. Phase 2 builds the briefing from the instance's knowledge,
     then the web.
   - **The author's own draft:** score it first (`interview.py ownwords` against the draft as the
     answer). A light copy-edit of a draft the author wrote passed the detector in the first
     experiments; interview only for what the draft lacks.
4. Grep `research/content/` for pieces on the subject, as `content-writer` does. Never duplicate;
   propose a deep dive or a follow-on instead.
5. Unsigned company copy routes to `content-writer`.

## Phase 1 — Load context

Read the author's profile, then `references/own-words.md`. Then the company, by section:

```bash
uv run $G spec --sections 5 6 8 --file strategy.md     # positioning, messaging, findability
uv run $G spec --sections 4 5 "source ledger"          # buyer, ecosystem, evidence
```

Read the operating plan's `## Channels` (`research/<slug>/cmo/operating-plan.md`) for the venues the
company has opened, and `brand-kit.json`'s `voice.lexicon` for refused terms, which become flags
rather than edits.

## Phase 2 — Research brief

The brief is what the interview is built from. The instance's knowledge comes first, because it is
graded, current and the company's own; the web only fills what it lacks.

| Source | What it gives the interview |
| --- | --- |
| `uv run $G wiki-find "<subject>"` and `recall <terms>` | The current state of each discussion, people and company pages |
| The wiki's `signal-report.md` | What the market is saying now |
| `strategy.md` §5, §6, §8 | Where the piece should land, the owned terms, and the buyer it serves |
| The Source Ledger and `research/.cache/pages/` | Proof the company has already graded |
| Battlecards and earlier pieces in `research/content/` | What has been said, so the piece does not repeat it |
| `interview.py bank <author dir> <term>` | What this author has already said on the subject |

New pages: `uv run $G harvest` for named URLs. `deep-research` only when the user asks for it, with
`--go`. Every excerpt that may be shown to the author is quoted verbatim with its `source` (a file
path or a cached URL) and checked with `interview.py excerpts`.

Write `brief.json` in the interview directory:

```json
{"source": "<path or topic>", "brief": "<piece or series>",
 "fact_sheet": [{"id": "F1", "text": "<number, name, defined term or quote, verbatim>", "where": "<source>"}],
 "argument_map": [{"section": "...", "symptom": "...", "mechanism": "...", "root_cause": "...", "rule": "..."}],
 "questions": [{"id": "Q1", "move": "<move>", "text": "<question>"}],
 "briefings": [{"id": "Q4", "excerpts": [{"quote": "...", "where": "...", "source": "..."}], "terms": [], "question": "..."}]}
```

The fact sheet holds facts only, never arguments. The argument map uses `null` for any link the
sources do not state: those nulls are what the interview asks about.

## Phase 3 — Content map and placement

Choose the shape before the interview, because depth sets the questions (`references/depth-tiers.md`):
a series by default (an overview plus one deep dive per concept), a tier per piece, and for each
piece a primary venue and its promotion posts (`.cline/shared/references/distribution.md`) from the
venues the operating plan names. Write `map.md` and the question set into `brief.json`
(`references/interviewer.md`, "The question set").

Show the map and the questions to the author. If the operating plan has not opened a venue the map
needs, or refuses bylined content for now, say so in one line and carry on: the piece can be made now
and held, or the plan amended through `cmo`. The user decides.

## Phase 4 — Interview

Follow `references/interviewer.md`. One question per message, cold before briefed, at most three
follow-ups per question, an end sweep of at most three coverage questions. Every answer is archived
verbatim before anything else:

```bash
uv run $I record <dir> Q3 [--kind interesting|gap|sweep|gapfill] <<'EOF'
<the author's answer, exactly as given>
EOF
uv run $I status <dir>
```

Watch the echo line on briefed answers. An interview can stop and resume across sessions; `status`
shows where it stands.

## Phase 5 — Assemble and edit

Follow `references/assemble-edit.md`. Assemble to `draft.md`, score the rubric
(`references/reasoning.md`), edit once to `edit.md` if the rubric is below the tier's bar, then:

```bash
uv run $I gates <dir> <dir>/edit.md
```

`gates` checks own-words coverage (overall and worst window), the `[AI]`-marked share against the
budget, and `trace` (every model sentence traces to an answer, a fact or a briefing excerpt), writes
`gates.json` and `edit_marked.md`, and exits 1 on any failure. The rubric drives the gap round; it
never decides a pass.

- **A gate fails:** one tighter retry, then a question to the author.
- **The rubric is below the tier's bar:** the briefed gap round (`interviewer.md`), then assemble
  and edit again.
- **The piece is too short:** another question round, never model expansion.

Once the gates pass, copy-edit (`assemble-edit.md`, "Copy-edit"): read, fix with the fewest of the
author's words, measure, and re-read until a reading finds nothing worth its cost.

## Phase 6 — Evidence, gate and author pass

Resolve `[CITE: …]` placeholders and figures sparingly, from the ledger first
(`external-piece.md`, "Citing sparingly in a bylined piece"). Write the piece to
`research/content/<date>/<slug>.md` from the template in `external-piece.md`, with `voice: author`,
`author: <id>`, `venue:`, and `stance:` and `we_means:` copied from the profile. Appendix A carries the gates record, the dropped points, the flags the
author resolved, any `author_exceptions` log, and the evidence available but not cited. Put the
gates numbers in a table: `verify` reads a figure on a prose line as an untagged statistic. Then:

```bash
uv run $I gates <dir> research/content/<date>/<slug>.md
uv run $G verify --file research/content/<date>/<slug>.md --links
```

Give the author `edit_marked.md` and the flags. In a team run the one document offered, in every
phase, is `edit.md`, with `publish_document` under the piece's title each time it changes: it is the
file an edited copy the author sends back is merged into, and `gates` rebuilds the marked copy from
it. Name the `[AI]` sentences and the flags in the message instead of offering `edit_marked.md`, and
offer nothing else from the interview directory (`draft.md`, `dropped.md` unless asked, the archived
`edit-<run>_marked.md` copies). The library numbers the versions, so never put one in the title. Their pass is the last edit: they rework each `[AI]`
sentence in their own words or accept it, resolve each flag, and may change anything. If they ask
for another copy-edit instead, run it as in Phase 5. Re-run both gates on the new version, first
copying `gates.json` and `edit_marked.md` to `gates-<run>.json` and `edit-<run>_marked.md`:
`gates` overwrites both, and the earlier candidate's record is what the next one is compared with. Then score each candidate once:

```bash
uv run $I pangram research/content/<date>/<slug>.md        # dry run; --go spends one call
```

Without `PANGRAM_API_KEY`, the author pastes the published body into the Pangram web UI and the
result is recorded in Appendix A. A detector score below 80% human is a finding to bring back to
Phase 5, not a reason to edit toward the detector.

## Phase 7 — Publish and measure

Hand over the piece, its promotion posts and the publication order from `distribution.md`: which
venue carries the canonical copy, which republish and when. Each promotion post is the piece's
highest own-words passage plus one question, held to the same stance and run through `gates` like
any piece. State that Appendix
A is cut at publication. `content-review` commits.

**Publish to the blog.** When the canonical copy goes on the company blog, or a piece that went
out elsewhere first is added to it, hand the gated file's path to `website-builder`, which writes
`website/content/blog/<slug>.md` to `.cline/skills/website-builder/references/blog.md`: Appendix A
and the internal frontmatter cut, `first_published` set for a piece that went out elsewhere first,
and the emphasis pass run (its "Emphasis" section: bold and one pull quote, chosen, never reworded).
Merging that file to `main` publishes it. Record the blog URL in the piece's `metrics.json`.
When the spec declares `site_repo`, nothing is written under `website/`: write the post in that
blog format beside the gated file, as `<slug>.blog.md`, and say in one line that it is ready to copy
into `content/blog/` in the site repository (`.cline/shared/references/site-repo.md`).

**Queue the promotion posts.** Once the canonical URL is live, put the gated promotion posts into
`research/<slug>/social-ops/<domain>/posts/<date>-<piece slug>.md`, one section per channel, and
run `social_ops.py push`. Each lands in Buffer as a draft the author approves there. The post text
is the author's words as `gates` passed them; `push` adds UTM tags to the link and changes nothing
else.

After publication, the author or `cmo` records what each venue reports in
`research/content/<date>/<slug>.metrics.json`:

```json
{"slug": "...", "venue": "...", "url": "...", "published": "<date>", "tier": "overview",
 "words": 0, "own_words": 0.0, "ai_marked_share": 0.0, "detector_human": 0.0,
 "checked": "<date>", "views": null, "reads": null, "reactions": null, "comments": null, "profile_visits": null}
```

`cmo` review mode reads these against `kpi-targets.json`. After six to ten pieces, the length and
series defaults in `depth-tiers.md` are replaced with the company's own numbers.

## Reporting back

Report the series map, the piece's tier and venue, the gates line (words, own words, worst window,
AI share, untraced), the rubric, `verify`'s result, the flags the author still has to resolve, and
the detector result if scored. Name sources and link them; never print `[S#]`. Never report a piece
as publish-ready before its author has passed it.

## Definition of done (the experimental label comes off)

Three pieces score 80% human or better on Pangram. At least one is a deep dive and one is built in
research mode (no source paper). All are at their tier's rubric bar, with `trace` clean and `verify`
green. Until then every run reports its numbers so the thresholds in `own-words.md` can be revised.
