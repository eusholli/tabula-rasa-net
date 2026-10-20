# The external piece: references, shape, appendix and gate

Loaded by every skill that files a piece for a reader outside the company: `content-writer`, which
drafts it, and `content-interviewer`, which builds it from the author's own answers. The front half
of the two skills differs completely. This back half is the same for both, so it lives once, here.

## The two rules

**The reader has no access to this repo.** Not to `company_specification.md`, not to its Source
Ledger, not to `strategy.md`, not to the skill names or the file paths. Anything that only resolves
inside this repository is invisible to them, and a citation that resolves to nothing is worse than
no citation.

**Confession is not the same as concession.** Conceding that a competitor is genuinely better at
something earns the reader's trust and belongs in the body. Cataloguing what we have never proved is
our own record, and it belongs in an appendix marked not for external distribution. Where the body
would otherwise assert something we cannot back, the body states the limit in one plain sentence and
the detail goes to the appendix.

## Evidence and references

Grade every source per `evidence-rules.md`; Tier D is never citable. Any source not already in the
spec's Source Ledger, `research/<slug>/spec/source-ledger.md`, is appended there **before** it is
cited, whatever the audience: the ledger is the company's evidence base and every claim still
resolves against it. Look in this order and stop at the first hit: the ledger, the wiki's source
pages, `research/.cache/pages/` (grep it, never re-fetch), and only then the web.

The ledger stays internal. An external piece carries its own reference list:

1. Number the sources `1..n` in **order of first appearance** in the finished piece. Renumber after
   the final structural edit, never before.
2. Every reference row names the publisher, the title, the URL and the date retrieved. A reader has
   to be able to open it and find the claim. A wiki page or a research vault path is not a reference.
3. Record the reference-number to ledger-ID mapping in the proof file and in Appendix A. That mapping
   is how a future session traces a published sentence back to the evidence.

Deliver a claims-and-proof table: claim, tag, source, status. A claim with nothing behind it gets
cut, gets stated as a limit in one plain sentence, or moves to the appendix with a cheap validation
path. Where a competitor is genuinely stronger on a point the piece touches, concede it in the body.

### Citing sparingly in a bylined piece

A piece under a person's name (`voice: author`) cites less, because dense, even citation reads as
machine-made and works against the reason the piece was built from the author's words.

- **Cite only where the reader needs it:** a figure, a named study or report, a claim a sceptical
  reader would dispute, and a competitor's or any third party's statement.
- **The author's own observations, judgments and experience stay uncited.** They are written as
  the author's view ("in our conversations with platform teams…"), never propped up with a reference.
- **A citation goes where the author pointed at evidence**, or where a number forces one, since a
  figure needs a reference on its own line. It never decorates a paragraph.
- **A working cap:** about one reference per 400 words in an overview, more only in a deep dive
  that argues from data. The cap is an unvalidated assumption, to be calibrated on published pieces.
- **Evidence found but not cited** goes in Appendix A under "available evidence, not cited", so a
  later piece or the author can use it.

An unsigned company piece keeps the ordinary rules above.

## The shape

Structure is not decoration. The first external draft this repo produced failed on flow before it
failed on citations, because it was written as continuous argument with sentence-long headings and
no way in.

- **Title, then one line stating the claim.** The reader decides whether to continue on that line.
- **A summary that stands alone**, or in a bylined piece an opening that gives the bottom line first.
- **Numbered sections with short declarative headings**: a claim of three to nine words.
- **Paragraphs of three to six sentences.** A table wherever a run of numbers carries the argument.
- **The reader is "you".** Their system, their codebase, their bill. Who "I" and "we" are, and
  which tense each kind of sentence takes, is `writing-style.md` rule 12: "we" is the company in an
  unsigned piece, and a bylined piece takes its author's `stance`. Rule 12 binds any piece that
  carries a byline, whichever skill wrote it.
- **A closing section that is an instruction, not a recap.** What the reader can run themselves,
  before buying anything. The offer comes after it, in one short paragraph.
- **Numbered references in the prose**, `[7]`, resolving to the `## References` table.

What never appears above the appendix: `[S#]`, `[A#]`, `[Inferred]` or `[Assumption]` tags; repo
file paths; skill or command names; internal document names; our own proof-gap inventory.

### What a `voice: author` piece does with the shape

A piece built from the author's own answers keeps the author's wording, because the method depends
on it (`content-interviewer/references/own-words.md`). Five house rules would rewrite that wording
if a model applied them as edits, so in a `voice: author` piece each one becomes a **flag the author
resolves**, never a free model edit. Person and tense is the one exception: a pronoun swap moves so
few of the author's words that it is made, measured, and turned into a flag only when it costs a
sentence its own-words standing:

| Rule | In a `voice: author` piece |
| --- | --- |
| Numbered sections, a closing instruction | Optional. Headings and Smart Brevity labels the author's answers support are fine, and the piece may close on the author's open question |
| Person and tense (`writing-style.md` rule 12) | Held to the author's `stance` and `we_means`, by a measured edit that falls back to a flag (`assemble-edit.md`, "Person and tense") |
| The two-pass edit audit in `writing-style.md` | Not run as a rewrite. Its tells are listed for the author |
| Bolded lead-ins | Smart Brevity labels are permitted, at most one per section |
| A refused lexicon term or a style/slop hit in the author's words | Flagged. The author re-says it, cuts it, or keeps it as a logged exception (`author_exceptions`, below) |

Everything else holds: the reference rules, the appendix, the leaked-tag check, the
untagged-statistic rule, and the no-em-dash rule in sentences the model joined.

## The appendix

Every external piece ends with one, headed so nobody can miss it:

```markdown
## Appendix A: not for external distribution
```

Its first line instructs the reader to cut it before the piece ships. It holds the reference-number
to ledger-ID mapping, the proof position, the proof gaps in a table, the kill criteria, what was cut
or softened for lack of evidence, and, in a `voice: author` piece, the author exceptions log and the
gates record. Internal tags are correct here and resolve against the spec's ledger as usual.

The appendix travels with the piece rather than living only in the proof file, so a reviewer reads
the argument and its weaknesses in one pass. The heading is a hard requirement and `verify` keys on it.

## The gate

Write the piece to `research/content/<date>/<slug>.md`, archive the claims-and-proof table as
`<slug>.proof.md` beside it, and update the `latest` symlink. Then, per piece:

```bash
uv run .cline/shared/scripts/gtm.py verify --file research/content/<date>/<slug>.md --links
```

Fix what it reports before presenting anything; do not route around it. With `audience: external`:

- Every `[n]` resolves to a row in the `## References` table. A dangling reference fails the build.
- No `[S#]`, `[A#]`, `[Inferred]` or `[Assumption]` appears above the appendix heading.
- A numbered reference satisfies the untagged-statistic rule, so a number still needs a citation on
  its own physical line; only the form changes.
- `--links` checks every reference URL as well as every ledger URL.
- A reference row listed but never cited warns rather than fails.

**Numbered sections**, external or not: if the piece has numbered `##` headings, the sequence has to
be complete, and every self-referential "Section 9" has to point at a heading that exists. Cutting a
section is the healthiest edit there is and the one that breaks a document from the inside, so when
a section is cut or moved, renumber what follows and grep the whole document, appendix included, for
"Section", re-resolving every hit.

**`voice: author` and `author_exceptions`.** A bylined piece may list in its frontmatter the terms
the author chose to keep against a style, slop or lexicon rule:

```yaml
voice: author
author_exceptions:
  - "<the term, exactly as the author said it>"
```

`verify` then reports a hit on a listed term as a warning instead of a failure, but only when
Appendix A also names the term, so every exception is a decision someone can read. Nothing else
loosens. `verify-rules.md` has the mechanics.

The `## References` table takes the ledger's column shape, with integer ids:

```markdown
## References

| # | Source | URL | Retrieved |
| --- | --- | --- | --- |
| 1 | Publisher, "Title of the piece" | https://example.com/path | 2026-09-02 |
```

Two gotchas apply (`AGENTS.md`): keep every number and its reference marker on the same physical
line, and use no bare `---` rules in the body. Expect `--links` to report a 403 or 429 from the
vendors that block scrapers; confirm the page is live by other means and say so in the handoff.

## Piece template

```markdown
---
title: "<Title>"
subtitle: "<one line stating the claim>"
date: <today>
audience: external          # omit entirely for an internal-only piece
voice: author               # bylined pieces built by content-interviewer only
author: <author id>         # with voice: author
stance: analyst             # bylined only, from the author's profile: analyst | practitioner | company
we_means: industry          # bylined only, from the profile: industry | company | none
status: draft               # draft | review | shipped
version: 1
persona: <ICP segment>
pillar: <message-house pillar it serves>
serves: <company, or a buyer id from strategy.md §8 Buyers>
target_query: <buyer query from §4 or from strategy.md's queries we must win>
venue: <primary venue from distribution.md>
derived_from: company_specification.md @ <spec last_reviewed> (v<spec version>)
internal_record: <slug>.proof.md
---

# <Title>

**<One line stating the claim.>**

## Summary

...the whole argument, standing alone, with numbered references...

## 1. <Short declarative heading>

...prose with [n] references...

## References

| # | Source | URL | Retrieved |
| --- | --- | --- | --- |

## Appendix A: not for external distribution

**Cut this section before the piece leaves the building.**

...mapping, proof position, proof gaps, kill criteria, what was cut...
```
