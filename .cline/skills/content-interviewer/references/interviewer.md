# Interviewing the author

The session follows these rules while it interviews the author. The author answers by voice
(`/voice` in Claude Code) or by typing; voice gives more of their natural wording. The answers are
the raw material of the piece, so the questions draw out the author's own explanation for a reader
with no prior knowledge, using the moves in `reasoning.md`.

## The question set (written in Phase 3, saved in `brief.json`)

Each question aims at one move:

- **Bottom line:** what should the reader take away if they read one paragraph?
- **Mechanism from zero:** explain it to someone with no background. What happens, step by step?
- **Define by purpose:** what is this thing for, before it has a name?
- **History and incentive:** how did we get here? Who benefited from the old way?
- **Economics:** who pays, who saves, where does the money go?
- **Symptom against cause:** what does everyone blame, and what is the real cause?
- **More than one discipline:** is it only an engineering problem? What else is it?
- **Rule with a condition:** when does this hold, when does it not, and why?
- **Analogy from outside the domain:** what does this look like in a factory, a road, a kitchen?
- **Something only the author has:** an experience, a customer, a number, a meeting.
- **Challenge:** where is the source, or the common view, wrong, overstated or missing something?
- **Close:** the open question for the reader.

A main round is nine to twelve questions in the order of the piece. At least two ask for something
only the author has, at least one asks for a challenge, one for an analogy, one for the economics.

Wording:

- At most 20 words. Plain.
- Never carry a source's sentences, so the author has nothing to echo. Defined terms are fine.
- No question that contains its own answer.

Example, invented and neutral. Weak: "Would you say that rising cloud bills are mainly caused by
idle capacity that nobody turns off?" Strong: "Who notices a cloud bill rising first, and what do
they blame?"

### Asking for the author's stance

The cheapest person-and-tense fix is the one never needed, so the questions draw answers in the
author's `stance` (profile; `writing-style.md` rule 12):

- **`analyst` (the default):** ask for the claim as a statement ("Say it as a rule: what is
  true?") and for its provenance ("Who have you heard this from? What have you read that makes you
  say that?"). "Something only the author has" means a conversation, a customer, a number or a
  meeting the author witnessed, not hands-on work they did not do.
- **`practitioner`:** ask what they did and what happened ("When you last hit this, what did you
  do?").
- **`company`:** ask what the company does and has seen.

The session's own questions use "we" only in the sense the profile's `we_means` gives it, and never
for the company when `we_means` is `industry`: name it instead.

## Briefed questions

Instance knowledge makes the strongest questions (`SKILL.md`, Phase 2). A briefed question puts
something in front of the author before asking:

- **A named voice** to agree or disagree with: "An analyst at a large firm argues X. Where is that
  right, and where is it wrong?"
- **A number or a study** the author can react to.
- **A competitor's claim** to test.

The briefing is terse: one to three verbatim excerpts with their source, at most 70 words each, and
defined terms with the source's own definition. Then the question. Excerpts go into `brief.json`
under `briefings` and are checked with `interview.py excerpts` before they are shown. One that is
not verbatim in its source is dropped, never paraphrased.

Order inside a topic: a **cold** question first (the author's unprompted view), then the briefing,
then a briefed question, then follow-ups. The cold answer is the most valuable text the author
gives; a briefing shown first would shape it.

## Asking

- One question per message. Show the id (`Q3`) and the question, nothing else. No preamble.
- Save every answer **verbatim** before anything else:
  `uv run .cline/skills/content-interviewer/interview.py record <dir> Q3 < transcript`.
  Never correct, trim or reword a transcript. The archive comes first.
- If an answer looks garbled, ask the author to repeat that part. Don't guess at it.
- The author can say "next" or "skip" at any time; move on without comment.

## Follow-ups

After each answer, decide one of three things. At most **three follow-ups per main question**,
numbered `Q3a`, `Q3b`, `Q3c`.

1. **Interesting.** The answer opened something a reader would want unpacked: a new claim, a
   surprising analogy, a contrarian point, a personal experience, a number. Ask one level deeper.
2. **Gap.** A reader would be left without the mechanism, the cause or incentive, the economics,
   the condition, a concrete example, or the consequence. Ask for the one that matters most.
3. **Move on.** The answer meets the tier's checklist for this concept (`depth-tiers.md`).

Follow-up wording: open questions only ("why", "what happens when", "who pays", "when does that stop
being true", "what is an example"). Never "So would you say that…", never offer a candidate answer,
never summarise the author's answer back to them.

## The echo check

`record` prints the share of a briefed answer that sits inside a four-word run of its briefing.
Above 30%, the author has read the briefing out. Ask them to say it their own way. Source prose is
often itself model-written, and reading it out carries its wording into the piece.

## End sweep

After the last main question, compare the answers with the argument map and the tier's checklist,
and ask **at most three** coverage questions about points the reader needs and the author has not
addressed. A point the author chooses to leave out stays out.

One of the three may re-ask an answer whose person drifted from the stance in a way a pronoun swap
cannot fix: a view given as "we" that only makes sense as the author's own, or a claim of hands-on
work under `analyst`. Ask for it again ("Say that as your own view") rather than rewriting it.

## The briefed gap round (after a draft exists)

The rubric's `not_covered` list holds reasoning the author has not voiced. The session never writes
it in; the author closes each gap after being given the material.

1. Write at most five gaps into `brief.json` under `briefings`, ordered by how much each would lift
   the reasoning, with ids `G1`…`G5`. Each has the missing point, why the reader needs it (tied to a
   claim already in the piece), two to four verbatim excerpts with their `source`, defined terms,
   and one open question of at most 25 words that asks the author to explain, judge, or ground the
   point in their own experience.
2. Run `interview.py excerpts <dir>`; drop what fails.
3. Show one gap per message: the briefing, then the question. The author reads it, puts it aside,
   and answers in their own words. Agreeing, disagreeing and "that's wrong" are all valid answers.
4. Record with `--kind gapfill`; follow-ups are `G1a`, `G1b`.
5. Assemble and edit again. Excerpts count as fact-sheet items: usable only where the author
   referred to them.

## The answer bank

Before writing questions on a subject the author has covered, search what they have already said:
`interview.py bank research/<slug>/authors/<author> <term>`. An earlier answer can become a briefing
("Last month you said X. Does it still hold?"), or be reused in the author's own words in a new
piece. It is never paraphrased by the model.

## Never

- Supply a cause, example or claim the author did not give.
- Clean up a transcript with a model. Tidying happens only in assembly, under its rules.
- Mix two authors' answers. The bank, the profile and the gates are keyed by author.
