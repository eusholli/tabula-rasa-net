# Rot canary — day-1000 plan step 9

`verify` and the retention gate (`.cline/shared/scripts/gtm.py`) catch structural
decay: dangling citations, an over-budget spec, a stale ledger row. They cannot
catch semantic decay: a spec that still parses cleanly and still passes every
gate, but has quietly lost the thing that made it useful. A word gets softened
across a dozen small edits until the position it states is no longer the
position the company actually holds. A concession gets trimmed for length until
the battlecard wins on every axis again. An anti-ICP paragraph gets folded into
a shorter one and the specific refusal reason disappears. None of this trips a
script, because nothing is malformed. The document just rotted.

**This step is deliberately not automated, and should not be.** Judging whether
an answer has drifted for the worse is a judgment call about meaning, not a
diff. A script that tried would either fire on every rewording, which is
useless noise, or miss the rewordings that matter, which is false confidence.
The canary works because a human reads the answer and decides whether it still
says the true, specific thing. That decision has to stay human.

## What a canary question is

A small, fixed set of questions whose answers should be **stable and
specific** as long as the spec and strategy remain sound, and whose answers a
fresh reader, someone with no memory of past sessions, working from
`company_specification.md` and `strategy.md` alone, should be able to give
correctly. Good canary questions:

- Have a real, checkable answer grounded in the documents, not a matter of
  opinion.
- Cover the sections most likely to get quietly softened over time: the
  anti-ICP, the competitive concessions, the kill criteria, the one thing that
  would change the strategy.
- Stay fixed release over release. The point is a stable yardstick: swapping
  questions every run defeats the comparison.

Bad canary questions ask for something the documents were never meant to
contain (trivia, a number that will naturally change every quarter), or have
no wrong answer to give (anything a rewrite could satisfy no matter how it's
worded).

Five to eight questions is enough. More than that turns the check into a chore
nobody keeps up, which is worse than not having one.

## Where it lives

`research/<slug>/canary/questions.md` holds the fixed question set, each with a
short anchor note (in the maintainer's own words, not quoted from the spec) of
what a correct answer must contain. Written once, revised rarely, and only
when the company's actual position changes, never to make a recent answer
look better.

`research/<slug>/canary/log.md` holds one dated entry per run: the question,
the answer a fresh reader gave, and a verdict (**held** / **drifted** /
**improved**) against the anchor and against the previous entry for that
question. "Improved" exists because not every change is decay. Sharpening a
vague answer into a specific one is the system working as intended. The log is
a plain append. It is never gated by `verify` and never gets a `[S#]`/`[A#]`
citation apparatus of its own, because a verdict is a judgment, not a claim to
source.

## How to run it

Same cadence as `company-spec`'s Revisit phase (weekly early on, quarterly once
the category settles). Run the canary right after a Revisit session, since
that is when the documents just changed and drift, if any was introduced, is
freshest and easiest to trace to a specific edit.

1. Start a session with no prior context beyond `company_specification.md`
   and `strategy.md`: a fresh Cline session with nothing else loaded.
2. Ask each canary question in turn. Write down the answer as given, unedited.
3. Compare each answer against its anchor and against the last logged answer
   for that question. Decide: held, drifted, or improved.
4. Append the dated entry to `log.md`.
5. Treat any "drifted" verdict as a finding, not a failure to fix in the same
   sitting: trace it to the edit that introduced it (`git log -p` on the
   relevant section), decide with the user whether the drift was intentional
   (the position genuinely changed) or accidental (the position eroded while
   editing for something else), and only then decide whether to revert,
   rewrite, or accept it as the new stated position.

## What this is not

Not a second `verify` gate. Not a score. Not a thing `gtm.py` runs. A canary
that starts producing a number invites optimizing the number instead of the
document. Keep the verdict in words, keep it in a log a human reads, and keep
the judgment where it belongs.
