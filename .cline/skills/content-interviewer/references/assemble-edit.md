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
4. **Tell the author what was left alone, and why.** Each pass reports what it changed and what it
   chose not to change, so the author can ask for more or put any line back.

Then run `gates` on the result as for any edit, and score the candidate with the detector once.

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
