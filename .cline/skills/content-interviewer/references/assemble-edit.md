# Assembling and editing the author's answers

The session does this itself; there is no editor API call. It is the step that decides whether the
piece reads as the author's, so it runs under a measured budget and the script gates check it.

## Assemble: the answers are the piece

The session is an editor of transcribed speech, not a writer.

**Allowed:**

- Order sentences and paragraphs into an argument: bottom line first, then mechanism, cause,
  consequence, close.
- Trim speech filler, repetition, false starts and answers to other questions.
- Join fragments, adding **at most five connecting words per join**.
- Correct grammar and the spelling of fact-sheet terms. Keep the author's words, and spell as the
  transcript does: the gates match words exactly, so converting the transcript to another
  convention breaks the author's own runs and pushes their sentences toward `[AI]`. If the
  profile's convention differs from the transcript's, say so in one line and follow the transcript.
- Insert a fact-sheet item (a number, a name, a defined term) **only where the author referred to it**.
- A title, and headings or Smart Brevity labels where the author's profile allows them, at most one
  label per section.
- Fix person and tense to the author's stance, under "Person and tense" below.

**Forbidden:** any new sentence of argument, explanation, example, cause or claim; synonyms for the
author's words; smoothing the author's phrasing into something more polished. Where the piece needs a
link the author did not give, write `[GAP: <what is missing>]`. Where the author pointed at evidence
("the papers on this show…"), write `[CITE: <what>]`.

**Say each point once.** The author repeats themselves across answers. Keep the clearest telling, in
their words, and trim the repeats. Stay within 15% of the tier's word target by leaving out the least
essential points (never the bottom line, the core mechanism, the strongest objection the author
answers, or the close). List each one in `dropped.md` (answer id and the point) so the author can
restore it.

The close comes from the author's closing answers: an open question, an invitation.

## Edit: to the reasoning standard

After assembly, score the rubric (`reasoning.md`). If it is below the tier's bar, edit once:

1. **Bottom line first:** open with the conclusion in two or three short sentences, built from the
   author's own words.
2. **Derive, don't assert:** each section runs symptom, mechanism, root cause, rule. Make the links
   explicit ("because", "so", "which means"), and turn conclusions into rules with their condition
   where the author gave one.
3. **Keep symptom and cause apart.**
4. **Cut** repetition, filler and spoken padding; split run-on sentences; one point per paragraph.
5. **Remove the author's own banned words** (their profile) and obvious tells. A house rule that
   would change the author's wording is **flagged, not applied** (`external-piece.md`, "What a
   `voice: author` piece does with the shape").

**Hard limits.** Substance comes only from the answers and the fact-sheet items the author referred
to. Add no claim, cause, example, number or mechanism the author did not give; a source's ideas the
author did not voice stay out. Prefer cutting and reordering the author's sentences to writing new
ones. Write a new sentence only for the bottom line, a derivation link, a rule statement or a label,
and only from substance in the answers.

## Copy-edit: the author's sentences, made to read cleanly

Assembled speech keeps its spoken grammar. The gates can pass while the piece still reads as
someone thinking aloud. The copy-edit fixes that without moving the wording off the author. It runs
once the gates pass on the edit, and again whenever the author asks for another pass. Everything
under "Forbidden" and "Hard limits" still holds: the copy-edit repairs sentences, it adds nothing.

1. **Read and fix, sentence by sentence.** Read as an editor would and mark whatever a reader would
   trip on: grammar, an unclear reference, a sentence that says something other than what the
   author meant, a term used before it is set up, a step in the argument left implied. Find these in
   the piece in hand rather than from a list of expected faults; each author and each piece has its
   own. For each, take the fix that changes the fewest of the author's words (`own-words.md`, "What
   an edit costs"). Where the fix needs a link, a definition or a rule, search the answers first
   (`interview.py bank`, or `answers.jsonl` directly): the author has often said it in another
   answer, and their sentence costs nothing. Search the same way before writing any `[GAP: …]`.
2. **Measure on a scratch copy.** `ownwords`, `mark` and `trace` only print, so they can run on every
   attempt without touching the record. Compare the `[AI]`-marked sentences with the last version
   that passed the detector. A newly marked sentence is a fix that drifted from the author: move it
   back toward their words or take a smaller fix. Steer by the numbers of the last version that
   passed the detector, not by the gate floors.
3. **Re-read the revised text from the top** and repeat until a reading finds nothing worth its cost.
   One reading does not catch everything: a fix changes how its neighbours read, and quieter faults
   show only once the louder ones are gone.
4. **Check person and tense** against the author's stance, as "Person and tense" below sets out.
   One pass, at the end, so an earlier fix does not reintroduce a drift.
5. **Tell the author what was left alone, and why.** Each pass reports what it changed and what it
   chose not to change, so the author can ask for more or put any line back.

Then run `gates` on the result as for any edit, and score the candidate with the detector once.

## Person and tense

Spoken answers drift. The author says "we" for themselves, for the industry and for the company in
one breath, and slips tense mid-story. `writing-style.md` rule 12 sets the target, and the author's
profile sets the stance (`stance`, `we_means`). A pronoun swap moves one or two of the author's words,
so it is the one house rule applied as an edit rather than a flag, under three limits.

**What gets fixed:**

- A judgment in "we" that is the author's own view becomes "I": "We do not believe" → "I do not
  believe".
- Under `we_means: industry`, a "we" or "our" meaning the company becomes the company's name, and
  under `we_means: company`, a "we" meaning the industry becomes the industry's name ("software
  teams", "the industry").
- A "we" that already means what `we_means` says stays.
- Tense agreement is grammar: one tense from the start of an anecdote to its end, present for a
  claim the author states as standing.

**The three limits:**

1. **Measure each fix.** Run `mark` on a scratch copy. A fix that tips a sentence to `[AI]` is
   undone and becomes a flag. How many words change decides the cost (`own-words.md`, "What an
   edit costs"). On the first two pieces, "We do not believe" → "I do not believe" changed one word
   and cost nothing. "We are seeing" → "I am seeing" changed two adjacent words and tipped a
   thirteen-word sentence, and "join us" → the company's name rebuilt a sentence and tipped
   it. Expect most fixes beyond a one-word swap to come back as flags: the questions
   (`interviewer.md`, "Asking for the author's stance") do more of the work than the edit can.
2. **Never add an experiential "I".** A claim of hands-on work the author did not make stays out.
   One the author made is theirs and stays in. Under `analyst` it is flagged for the author to
   confirm, never removed by the model.
3. **A drift a swap cannot fix is a flag or a question**, never a rewrite: a "we" whose referent the
   session cannot tell, or a view stated as fact that the author may have meant as a judgment. The
   end sweep can re-ask it (`interviewer.md`).

List every fix made and every flag raised in the copy-edit report, so the author can put any line
back.

## The budget

The share of words in `[AI]`-marked sentences starts at **15%** (`own-words.md`). Write the edit to
`edit.md`, then:

```bash
I=.cline/skills/content-interviewer/interview.py
uv run $I gates <dir> <dir>/edit.md     # writes edit_marked.md and gates.json; exits 1 on failure
```

If a gate fails, retry the edit **once**, tighter: put back the author's sentence wherever an `[AI]`
sentence replaced one, and cut the rest. If it still fails, the fix is a question to the author, not
another edit. Rubric still below the bar after one edit: run the briefed gap round
(`interviewer.md`). More editing is never the fix for missing reasoning.

## Evidence in the piece

`[CITE: …]` placeholders and figures the author used resolve against the Source Ledger, then the
wiki's source pages, then the page cache, and the web last, under the sparing-citation rule in
`external-piece.md`: cite only figures, named studies, disputed claims and third-party statements;
leave the author's own observations uncited; about one reference per 400 words in an overview.
A `[GAP: …]` that survives the gap round is cut along with its sentence, never filled by the model.
