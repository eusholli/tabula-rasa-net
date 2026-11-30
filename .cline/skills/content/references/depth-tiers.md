# Depth tiers and the content map

The map is chosen before the interview, because depth sets the questions. It is shown to the author
for approval: the user decides.

## A series by default

For a subject with more than one idea worth a reader's time:

- **One overview.** The thesis, the problem, why now, and two or three concepts named, each in a
  paragraph. It links to the deep dives.
- **One deep dive per concept.** Each runs the full chain: what people see, the mechanism, the root
  cause, the rule, when it fails, the evidence, the author's own example.
- **Each piece stands alone**, with its own opening, and is gated on its own.
- **A promotion post per piece**, built from the piece's highest own-words passage plus one
  question. It carries no new model prose (`distribution.md`).

A single piece is the exception, for a subject with one idea.

## The tiers

| Tier | Typical use | Concepts | Rubric bar | Author words needed |
| --- | --- | --- | --- | --- |
| Post | Teaser, opinion, promotion | 1 | Bottom line plus one mechanism | ~150–300 |
| Overview | Introductory article | 2–3, named, not derived | 4 on `bottom_line_first` and `mechanism_named`; derivation can be light | ~1,500–2,500 |
| Deep dive | One concept, the full chain | 1 | 4 or more on all four criteria | ~1,000–1,500 per concept |

Every figure in the last column is `[Assumption]`, calibrated by the validation runs. The first
overview took about 2,650 author words in a main round plus a sweep and came out at 1,444.

**Depth comes from more answers per concept, not more editing.** Editing to add depth raises the
model's share exactly where the reader needs the author most. A piece that is too short gets another
question round, never model expansion.

## The hidden checklist per tier

The interviewer works from this checklist and never shows it. It decides when a concept has enough.

- **Post:** a bottom line in the author's words; one mechanism; one specific only the author has.
- **Overview:** a bottom line; why now; each named concept defined by purpose in one paragraph; one
  economic consequence; one challenge to the conventional view; a close (an open question or an
  invitation); a reason to read the deep dives.
- **Deep dive:** all nine moves in `reasoning.md` that apply, and specifically the symptom, the
  mechanism, the root cause with its incentive, the rule with its condition, when the rule fails,
  the evidence the author points at, an analogy from outside the domain, and the author's own example.

## What the map is chosen to maximise

Actual reading, not impressions. No reader-behaviour number is stated from memory: ideal length,
dwell time and drop-off are assumptions until they are sourced under `evidence-rules.md` or measured
on the company's own posts. The working hypotheses:

- H1 `[Assumption]`. A series (an overview plus weekly deep dives, linked to each other) earns more
  total reading time than one long piece.
- H2 `[Assumption]`. Single-concept pieces get finished more often than multi-concept ones.
- H3 `[Assumption]`. The title and first line decide whether reading starts. They should be the
  author's own sharpest sentence, not a model-written hook.
- H4 `[Assumption]`. Specifics only the author has (a meeting, a customer, a number) raise both
  reading and the detector's human score.

Each published piece gets a metrics record (`SKILL.md`, Phase 7). `campaigns` reads them; after six to ten
pieces it sets the length and series defaults from the company's own data.

## The map file

`map.md` in the interview directory: the series title, then one row per piece with its tier, the
concepts it covers, its primary venue and promotion posts (`distribution.md`), its target query if
it has one, and its order of publication. Any conflict with the campaign plan's `## Channels` is
stated in one line under the table.
