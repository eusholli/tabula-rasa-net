# Own words: the mechanism and the evidence

Why a bylined piece is built from the author's answers rather than drafted by a model, and what the
numbers `interview.py` prints mean. Loaded at the start of every run.

## The mechanism

An AI detector reads **whose wording carries a text, not whose ideas it holds**. A piece made of a
model's sentences scores as AI however good the instructions behind it were, and however faithfully
it carries the author's thinking. A piece made of the author's sentences scores as human even after
heavy restructuring, provided the model's own sentences stay a small share and are spread thin.

Readers do the same thing less precisely. A piece that sounds like every other model-drafted post is
skimmed or skipped, and the byline loses the trust it was supposed to carry. So the detector score is
a cheap, repeatable proxy for the thing that matters: the piece reads as the person who signed it.

## The evidence (first experiments, one author, 2026-10)

Own-words coverage is the share of a piece's words that sit inside a four-word run the author said
or wrote. The worst window is the lowest coverage over any 150-word stretch, stepped every 25 words.

| What the author supplied | What the model did | Words | Own words | Worst window | Detector |
| --- | --- | --- | --- | --- | --- |
| A finished article | Light copy-edit | 945 | 78% | 51% | Human |
| Eight rough bullet notes | Turned them into prose | 448 | 59% | 32% | Human |
| A finished article, as a claims checklist | Rebuilt the structure | 1,101 | 48% | 11% | Human |
| A finished article | Restyled it | 969 | 44% | 20% | Human |
| A draft | Reshaped it | 1,126 | 24% | 0% | AI 0.81 |
| A draft | Expanded it | 1,243 | 22% | 0% | AI 0.90 |
| Notes | Wrote from them freely | 458 | 9% | 3% | AI 0.85 |
| A source paper only | Wrote the piece | 574 | 0% | 0% | AI 1.00 |
| **Spoken interview answers** | **Assembled, then edited to a reasoning standard** | **1,444** | **77%** | **59%** | **Human 100%** |

Model-written versions of the same subject failed seven times out of seven (AI 0.81 to 1.00), across
every instruction set tried. Fine-tuned models trained on the author's archive passed once and then
flipped on re-runs, so they are not a route.

In the interview-built piece, 12% of words sat in sentences the model wrote, and every one of those
sentences traced to something the author had said (`trace` reproduces that check). The model
reworded; it added no ideas.

## What this does and does not show

- **n = 1 for the interview route.** Every threshold below is provisional and marked so. The
  skill stays experimental until three pieces pass, including a deep dive and one built from
  research rather than a source paper (`SKILL.md`, "Definition of done").
- **The gates are a floor, not a target.** Passing `ownwords` and `trace` says the piece is the
  author's; it does not say the piece is good. The reasoning rubric does that.
- **Detectors drift.** Re-score a fixed set of passed pieces when a detector ships a new model.
- **Never edit toward the detector.** Pangram runs once per finished candidate, last. A loop
  that edits, scores and edits again teaches the edit to the detector rather than to the reader.

## The thresholds `interview.py` applies

| Gate | Line | Why |
| --- | --- | --- |
| Own words, overall | at least 40% | Every scored piece at or above both lines passed; every piece below failed |
| Worst 150-word window | at least 10% | A single model-written stretch is enough to flip the whole piece |
| `[AI]`-marked share | at most 15% | The passing piece carried 12%. Where the real line sits is what the dose test (E2) measures |
| `trace` | 0 untraced model sentences | One source must hold 60% of a model sentence's content words, all sources together 85% |

A sentence is marked `[AI]` when less than half its words sit inside a four-word run of the
author's answers. Headings and sentences under four words are exempt.

The `trace` bar was set by two controls on the passing piece. Its seven model sentences scored 91 to
100% on both measures. Two sentences carrying the source paper's mechanisms, which the author never
voiced, scored 20% and 31% against their best source and 53% and 69% against all sources. Both
sat under the AI-share budget, so `trace` is the only gate that caught them.
