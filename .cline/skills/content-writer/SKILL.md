---
name: content-writer
description: "Write a single publication-ready content piece from a topic or brief the user supplies: whitepaper, blog post, thought-leadership article, answer to a buyer or AEO question, comparison piece. The piece is written for the audience that will actually read it, speaks from strategy.md's message house, cites numbered references that resolve inside the document, keeps every internal proof gap in a not-for-external appendix, and passes gtm.py verify before being filed. Use when the user asks to write an article, post, essay, paper or piece about a specific topic, to turn a buyer question or a content-radar brief into a finished draft, or to revise a content draft. DO NOT USE FOR: a piece published under a person's name, which must read as theirs (content-interviewer), finding what to write or sweeping earned media (content-radar), website page copy (website-builder), positioning or messaging decisions (strategy)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; no API keys, no new engine commands."
metadata:
  author: eusholli
  version: "2.4.0"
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

Two rules follow, and every phase below serves them: the reader has no access to this repo, and
confession is not the same as concession. Both are stated in full in
`.cline/shared/references/external-piece.md`, which this skill shares with `content-interviewer`
and which holds the references, the shape, the appendix and the gate. Load it before Phase 3.

## Phase 0 — Preconditions and routing

1. Hard-require `company_specification.md` at repo root. Missing → stop and point at `company-spec`.
   No MOCK fallback: a piece written without an evidence base is the exact failure mode this repo
   exists to prevent.
2. Require a topic from the user. If the request is "what should we publish" or a media sweep,
   route to `content-radar`. If it is website page copy, route to `website-builder`. If the piece
   will carry a person's byline, route to `content-interviewer`: a model-drafted piece reads as
   machine-written to readers and to AI detectors alike, and a bylined piece has to read as its
   author's own. A piece that will carry a line such as "By <Name>" is bylined, whatever the
   request calls it: route it there too.
3. Grep `research/content/` for existing pieces first. Never draft a duplicate. If a piece
   already carries this `target_query`, propose refreshing it instead of writing a new one. A
   refresh is a real revision of that file where it stands: its `version` goes up by one, and
   its `date` moves only when the content changed. If the topic is covered from a different
   query, say so and propose the sharper follow-on instead.

## Phase 1 — Load context

Read `strategy.md` first, and by section rather than whole:
`spec --sections 5 6 8 --file strategy.md`. §5 positioning and §6 messaging decide what the piece
says, and §8 Buyers decides who it is for (the piece's `serves:`) and which queries it should be
findable for. A claim's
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
the wiki cite the original source its source page records, added to
`research/<slug>/spec/source-ledger.md` with `gtm.py ledger-add` first, never the wiki page. If the piece comes from a `content-radar` brief, read that brief in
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
- Which buyer query does it answer (spec §4, or the queries we must win in `strategy.md`'s Buyers section)? And which buyer does it
serve: `company`, or a buyer id from §8?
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
added with `gtm.py ledger-add <wiki source page | url>` **before** it is cited. That rule does not change with the audience: the ledger is the company's evidence base and
every claim still resolves against it. In chat, never print `[S#]` or `[A#]` to the user: name each source and link it (`gtm.py render-refs [file] --refs S3 S7`).

For an **external** piece, the ledger stays internal and the piece carries its own numbered
reference list, built per `external-piece.md` ("Evidence and references").

Deliver a claims-and-proof table: claim, tag, source, status. A claim with nothing behind it gets
cut, gets stated as a limit in one plain sentence, or moves to the appendix with a cheap validation
path. Where a competitor is genuinely stronger on a point the piece touches, concede it in the body;
a piece that wins on every axis gets laughed out of the room.

## Phase 4 — Draft

Draft in the company voice per `writing-style.md`: `strategy.md`'s Messaging section decides what we say,
`brand-kit.json`'s voice descriptors decide how it sounds, its `voice.lexicon` decides which words,
the craft rules decide how clean the prose is. Person and tense follow `writing-style.md` rule 12's
unsigned row: "we" is the company, the reader is "you", "I" never appears, and a view is marked as
the company's rather than stated as a universal fact. Load `desire-mechanism.md` for the draft: grunt test
on the title and summary, mechanism block per section (never the promise alone), concede-first on
any cost-of-inaction paragraph. Write an owned term as written, character for
character, and prefer the reader's noun from `readers_nouns` in body copy and headings.

Apply the cut rules first, then protect the signs of human writing: odd specific detail, mixed
feelings, sentence-length variety, genuine asides. Run the two-pass edit audit before the gate:
edit, name up to three remaining tells, revise once, then score on directness, rhythm, trust,
authenticity and density.

An external piece takes the shape, and ends with the Appendix A, that `external-piece.md`
specifies: a title and one-line claim, a summary that stands alone, numbered sections with short
declarative headings, the reader addressed as "you", a closing instruction, numbered references, and nothing
internal above the appendix heading.

## Phase 5 — Gate

Write the piece to `research/content/<date>/<slug>.md` from the template in `external-piece.md`,
archive the claims-and-proof table as `<slug>.proof.md` beside it, and update the `latest` symlink.
Then run, per piece:

```bash
uv run $G verify --file research/content/<date>/<slug>.md --links
```

Fix what it reports before presenting anything; do not route around it. What the gate does with
`audience: external` and with numbered sections, and the edit that breaks a document from the
inside (cutting a section), are in `external-piece.md` ("The gate").

## Phase 6 — Handoff

Name where it ships and in what order, from the venues the operating plan's `## Channels` names and the
venue profiles in `.cline/shared/references/distribution.md`: the primary venue, the canonical URL,
and the promotion posts that point at it. A website pillar page goes through `website-builder`.
Flag anything the user should review before publishing, including a venue the operating plan has
not yet opened.

State explicitly that the appendix is cut at publication. The gated file keeps it; the published
copy does not. If the piece becomes a marketing site page, name its tracked claims to the build
session, and note that `.clinerules/02-website.md` governs from that point: the site is the master,
and a request from the user is the approval.

**Publish to the blog.** When the canonical copy goes on the company blog, or a piece that went
out elsewhere first is added to it, hand the gated file's path to `website-builder`, which writes
`website/content/blog/<slug>.md` to `.cline/skills/website-builder/references/blog.md`: Appendix A
and the internal frontmatter cut, `first_published` set for a piece that went out elsewhere first,
and the emphasis pass run (its "Emphasis" section: bold and one pull quote, chosen, never reworded).
Merging that file to `main` publishes it. Record the blog URL in the piece's `metrics.json`.
When the spec declares `site_repo`, nothing is written under `website/`: write the post in that
blog format beside the gated file, as `<slug>.blog.md`, and say in one line that it is ready to copy
into `content/blog/` in the site repository (`.cline/shared/references/site-repo.md`).

**Queue the promotion posts.** Once the canonical URL is live, write its promotion posts into
`research/<slug>/social-ops/<domain>/posts/<date>-<piece slug>.md`, one section per channel the
operating plan names, and run `social_ops.py push`. Each lands in Buffer as a draft the user
approves there (`.cline/skills/social-ops/SKILL.md`, "Post files"). Write no post before the URL
resolves.

---

## Reporting back

Report the audience the piece was written for, the claims-and-proof table compactly, what was cut or
softened for lack of evidence, whether `verify` passed, the file path, and the owning skill for the
next step. Never report a piece as publish-ready that has not passed the gate. The piece stays
uncommitted; `content-review` commits it.
