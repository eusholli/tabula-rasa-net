---
name: content-writer
description: "Write a single publication-ready content piece from a topic or brief the user supplies: whitepaper, blog post, thought-leadership article, answer to a buyer or AEO question, comparison piece. The piece is written for the audience that will actually read it, speaks from strategy.md's message house, cites numbered references that resolve inside the document, keeps every internal proof gap in a not-for-external appendix, and passes gtm.py verify before being filed. Use when the user asks to write an article, post, essay, paper or piece about a specific topic, to turn a buyer question or a content-radar brief into a finished draft, or to revise a content draft. DO NOT USE FOR: finding what to write or sweeping earned media (content-radar), website page copy (website-builder), positioning or messaging decisions (strategy)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; no API keys, no new engine commands."
metadata:
  author: eusholli
  version: "2.2.0"
---

# Content writer

Writes one publication-ready content piece from a topic the user picked. `content-radar` answers
"what should we publish" by sweeping press, earned media and competitors for gaps and writing each
one as a brief; this skill answers "here is the piece" for a topic you already chose. The two
compose: a radar brief names the gap and its target query, you pick one (usually the one the
operating plan ranks first), and this skill writes the full piece against the committed message
house, gated by `gtm.py verify`, exactly like every other document this repo produces.

Run everything with `uv run` (deps auto-install; no venv, no setup):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## The failure this skill exists to prevent

A piece that reads like the internal reasoning that produced it. Version 1.0 of this skill wrote one
artifact, tagged it `[S#]` against a ledger only this repo can see, argued our own proof gaps in the
body, and called the result publication-ready. It was a strategy memo wearing a whitepaper's title.

Two rules follow, and every phase below serves them.

**The reader has no access to this repo.** Not to `company_specification.md`, not to its Source
Ledger, not to `strategy.md`, not to the skill names or the file paths. Anything that only resolves
inside this repository is invisible to them, and a citation that resolves to nothing is worse than
no citation.

**Confession is not the same as concession.** Conceding that a competitor is genuinely better at
something earns the reader's trust and belongs in the body. Cataloguing what we have never proved is
our own record, and it belongs in an appendix marked not for external distribution. Where the body
would otherwise assert something we cannot back, the body states the limit in one plain sentence and
the detail goes to the appendix.

## Phase 0 — Preconditions and routing

1. Hard-require `company_specification.md` at repo root. Missing → stop and point at `company-spec`.
   No MOCK fallback: a piece written without an evidence base is the exact failure mode this repo
   exists to prevent.
2. Require a topic from the user. If the request is "what should we publish" or a media sweep,
   route to `content-radar`. If it is website page copy, route to `website-builder`.
3. Grep `research/content/` for existing pieces first. Never draft a duplicate. If a piece
   already carries this `target_query`, propose refreshing it instead of writing a new one. A
   refresh is a real revision of that file where it stands: its `version` goes up by one, and
   its `date` moves only when the content changed. If the topic is covered from a different
   query, say so and propose the sharper follow-on instead.

## Phase 1 — Load context

Read `strategy.md` first, and by section rather than whole:
`spec --sections 5 6 8 --file strategy.md`. §5 positioning and §6 messaging decide what the piece
says, and §8's GEO/SEO targets decide which buyer queries it should be findable for. A claim's
wording and figure come from §6's Terms we own and nowhere else: never from an older piece, the
brand kit or a plan, which are copies. Then, instead of reading
`company_specification.md` whole, print its evidence sections plus the ledger (day-1000 retention
policy — a bounded read of the same evidence base, not a narrower one):

```bash
uv run .cline/shared/scripts/gtm.py spec --sections 3 4 6 7 8 9 "source ledger"
```

A piece's topic is not known in advance, so this excludes only what carries no evidentiary
value for a draft regardless of topic: §1/§2 (company overview and purpose, already covered by
`strategy.md`'s §1/§2), Open Questions, Quarantine and Review History (append-only logs, not
claims to cite). If a topic genuinely needs company-overview facts, pull them explicitly:
`gtm.py spec --sections 1 2`. This is the evidence base and the citation target either way — the
change is in how it reaches context, not what it contains. If a brand-kit exists at
`research/<slug>/brand-kit/brand-kit.json`, load `voice.descriptors` and `voice.lexicon`; the
first decides how the piece sounds, the second decides which words it uses (the company voice
layer in `writing-style.md`). The lexicon is gated: a refused term fails `verify`, so a draft
that reaches for one is caught at the gate rather than in review. Load the shared references
`.cline/shared/references/writing-style.md` and `.cline/shared/references/evidence-rules.md`.

If a research wiki exists at `research/<slug>/wiki/index.md`, read the index and drill into the
theme pages relevant to the topic: they hold the current state of the discussion. Claims drawn from
the wiki cite the original source its source page records, appended to
`research/<slug>/spec/source-ledger.md` first, never the wiki page. If the piece comes from a `content-radar` brief, read that brief in
its `research/content/<date>/findings.md`: it names the gap, the target query, the evidence we
hold and what already answers the query. Otherwise read the newest findings file, so the piece
doesn't duplicate a gap already briefed.

## Phase 2 — Frame the piece

Resolve the topic against the message house before drafting, and present the frame with an outline
to the user for approval. The audience question comes first, because it decides the register, the
citation form and the file's whole shape:

- **Who reads this, and does it leave the building?** A whitepaper, article, blog post, comparison
  page or answer to a buyer question is **external**: it is written for someone outside this
  company, and its frontmatter carries `audience: external`. A briefing written only for the
  founder or the team is internal, carries no `audience` key, and keeps inline `[S#]` tags. If the
  answer is not obvious, ask. Getting this wrong is the failure named at the top of this file.
- Which pillar does the piece serve, and which persona hears it?
- Which buyer query does it answer (spec §4, or the GEO/SEO targets in `strategy.md`'s Website Direction)?
- What answers that query today? Read the rows whose `query_text` matches it in
  `research/<slug>/geo-audit/citation-report.json` (their `extracted_urls` and `answer_excerpt`
  cost nothing to read), then run one web search for the query. Name the format that wins (a
  checklist, a comparison table, a worked example) and the section the top answers carry that
  the outline lacks, and record both in the not-for-external appendix. If the outline cannot
  beat what already answers the query, narrow the piece until it can.
- What is the one claim or decision the piece moves the reader toward?
- Five-sentence scaffold (`desire-mechanism.md`) before the outline is approved: painful reality,
  desired future, cost of staying, mechanism, proof. The cost-of-staying sentence carries its
  tag now, not at draft time, and the session that writes it says what evidence would retire it,
  since `strategy.md` no longer records a falsifier per decision.
- What does the reader do differently after reading it, without buying anything from us? An
  external piece that gives the reader nothing they can run themselves is an advertisement.
- Can the evidence honestly support the piece at all? Never force a piece the evidence cannot back;
  if the topic is not supportable, say so and propose a narrower or adjacent one instead of writing
  filler.

Approval here is this skill's version of `company-spec`'s never-silently-regenerate rule: the user
approves the audience, the frame and the section outline before the piece exists.

## Phase 3 — Evidence pass

Walk the outline claim by claim. Grep `research/.cache/pages/` first: never re-fetch what the cache
already holds. Consult the wiki's source pages. Use web search or fetch tools only for what the
scripts cannot reach (video or audio transcripts, a paywalled analyst note, corroboration of a
material event). Grade every source per `evidence-rules.md`; Tier D SEO mills are never citable.

Any source not already in the spec's Source Ledger, `research/<slug>/spec/source-ledger.md`, is
appended to that file **before** it is cited. That rule does not change with the audience: the ledger is the company's evidence base and
every claim still resolves against it. In chat, never print `[S#]` or `[A#]` to the user: name each source and link it (`gtm.py render-refs [file] --refs S3 S7`).

For an **external** piece, the ledger stays internal and the piece carries its own reference list:

1. Number the sources `1..n` in **order of first appearance** in the finished piece. Renumber after
   the final structural edit, never before.
2. Every reference row names the publisher, the title, the URL and the date retrieved. A reader has
   to be able to open it and find the claim. A reference that resolves only inside this repo, a wiki
   page, or a research vault path, is not a reference.
3. Record the reference-number to ledger-ID mapping in the proof file. That mapping is how a future
   session traces a published sentence back to the evidence.

Deliver a claims-and-proof table: claim, tag, source, status. A claim with nothing behind it gets
cut, gets stated as a limit in one plain sentence, or moves to the appendix with a cheap validation
path. Where a competitor is genuinely stronger on a point the piece touches, concede it in the body;
a piece that wins on every axis gets laughed out of the room.

## Phase 4 — Draft

Draft in the company voice per `writing-style.md`: `strategy.md`'s Messaging section decides what we say,
`brand-kit.json`'s voice descriptors decide how it sounds, its `voice.lexicon` decides which words,
the craft rules decide how clean the prose is. Load `desire-mechanism.md` for the draft: grunt test
on the title and summary, mechanism block per section (never the promise alone), concede-first on
any cost-of-inaction paragraph. Write an owned term as written, character for
character, and prefer the reader's noun from `readers_nouns` in body copy and headings.

Apply the cut rules first, then protect the signs of human writing: odd specific detail, mixed
feelings, sentence-length variety, genuine asides. Run the two-pass edit audit before the gate:
edit, name up to three remaining tells, revise once, then score on directness, rhythm, trust,
authenticity and density.

### The shape of an external piece

Structure is not decoration here. The version-1 draft failed on flow before it failed on citations,
because it was written as continuous argument with sentence-long headings and no way in.

- **Title, then one line stating the claim.** The reader decides whether to continue on that line.
- **A summary that stands alone.** Someone who reads only the summary knows the argument, the
  evidence behind it and what you want them to do.
- **Numbered sections with short declarative headings.** A heading is a claim of three to nine
  words, not a sentence of argument. If a heading needs a comma and a subordinate clause, the
  section is doing two jobs.
- **Paragraphs of three to six sentences.** A table wherever a run of numbers is carrying the
  argument; numbers read badly in prose and well in rows.
- **Second person, addressed to the reader.** Their system, their codebase, their bill.
- **A closing section that is an instruction, not a recap.** What the reader can run themselves,
  this quarter, before buying anything. The offer comes after it, in one short paragraph.
- **Numbered references in the prose**, `[7]`, resolving to the `## References` table.

What never appears above the appendix: `[S#]`, `[A#]`, `[Inferred]` or `[Assumption]` tags; repo
file paths; skill or command names; internal document names; our own proof-gap inventory.

### The appendix

Every external piece ends with one, headed so nobody can miss it:

```markdown
## Appendix A: not for external distribution
```

Its first line instructs the reader to cut it before the piece ships. It holds the reference-number
to ledger-ID mapping, the proof position, the proof gaps in a table, the kill
criteria, and what was cut or softened for lack of evidence. Internal tags are correct here and
resolve against the spec's ledger as usual.

The appendix travels with the piece rather than living only in the proof file, so a reviewer reads
the argument and its weaknesses in one pass. It is also the single thing standing between an honest
internal record and a document that ships with it attached, which is why the heading is a hard
requirement and `verify` keys on it.

## Phase 5 — Gate

Write the piece to `research/content/<date>/<slug>.md`, archive the claims-and-proof table as
`<slug>.proof.md` beside it, and update the `latest` symlink. Then run, per piece:

```bash
uv run $G verify --file research/content/<date>/<slug>.md --links
```

Fix what it reports before presenting anything; do not route around it.

**What the gate does with `audience: external`.** The document declares its audience in frontmatter,
and `verify` then holds it to a reader's terms rather than ours:

- Every `[n]` in the document resolves to a row in its `## References` table. A dangling reference
  fails the build exactly like a dangling `[S#]`.
- No `[S#]`, `[A#]`, `[Inferred]` or `[Assumption]` appears above the not-for-external appendix
  heading. A leaked internal tag fails the build. This is the check that catches the version-1
  failure mechanically instead of trusting a writer to remember.
- A numbered reference satisfies the untagged-statistic rule, so a number still needs a citation on
  its own physical line; only the form changes.
- `--links` checks every reference URL as well as every ledger URL.
- A reference row listed but never cited warns rather than fails.

**What the gate does with numbered sections**, external or not. If the piece has numbered `##`
headings, the sequence has to be complete, and every self-referential "Section 9" in the document
has to point at a heading that exists. Both fail the build. Cross-document references written `§N`
are not matched, so a piece can still cite the spec's §4.

This check exists because of a specific edit that gets made to every good draft. Cutting a section
is the healthiest edit there is, and it is the one edit that breaks a document from the inside:
the heading sequence gains a hole, and every cross-reference to the cut section, in the appendix
tables especially, now points at nothing. Every individual line stays well formed, so no other
check can see it. **So when a section is cut or moved: renumber the sections that follow, then
grep the whole document, appendix included, for "Section" and re-resolve every hit.** A reference
that survives renumbering by luck, pointing at a real heading about the wrong subject, is still
wrong and the gate cannot catch it.

The `## References` table takes the ledger's column shape, with integer ids:

```markdown
## References

| # | Source | URL | Retrieved |
| --- | --- | --- | --- |
| 1 | Publisher, "Title of the piece" | https://example.com/path | 2026-09-02 |
```

Two gotchas apply (`AGENTS.md`): keep every number and its reference marker on the
same physical line, and use no bare `---` rules in the body (frontmatter is fine). Tables are exempt
from the tagging check, so the claims-and-proof table keeps its numbers untagged.

Expect `--links` to report a 403 or 429 from the vendors that block scrapers (gotcha 3). Confirm the
page is live by other means and say so in the handoff rather than dropping a good source.

### Piece template

```markdown
---
title: "<Title>"
subtitle: "<one line stating the claim>"
date: <today>
audience: external          # omit entirely for an internal-only piece
status: draft               # draft | review | shipped
version: 1
persona: <ICP segment>
pillar: <message-house pillar it serves>
target_query: <buyer query from §4 or from strategy.md's Website Direction>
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

**Cut this section before the paper leaves the building.**

...mapping, proof position, proof gaps, kill criteria, what was cut...
```

## Phase 6 — Handoff

Summarize the piece, its claims-and-proof table, its proof gaps, and whether it passed verify. Name
where it ships: the company blog, a website pillar page via `website-builder`, LinkedIn, or a
channel the spec's Ecosystem & Communities section arms. Flag anything the user should review
before publishing.

State explicitly that the appendix is cut at publication. The gated file keeps it; the published
copy does not. If the piece becomes a marketing site page, name its tracked claims to the build
session, and note that `.clinerules/02-website.md` governs from that point: the site is the master,
and a request from the user is the approval.

---

## Reporting back

Report the audience the piece was written for, the claims-and-proof table compactly, what was cut or
softened for lack of evidence, whether `verify` passed, the file path, and the owning skill for the
next step. Never report a piece as publish-ready that has not passed the gate.
