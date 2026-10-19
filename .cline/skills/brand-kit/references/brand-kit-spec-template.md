<!--
TEMPLATE. Copy to research/<slug>/brand-contract.md and fill it in.

Three conventions hold throughout:

  [SELECT ONE]     alternatives listed one after another. Pick one, delete the rest.
  [OPEN DECISION]  unresolved, with a recommendation attached and the cost of each option stated.
  <!-- ... -->     guidance for whoever is filling the section in. DELETE IT as you complete the
                   section. A comment left behind means an unfinished section, which is the only
                   completeness check this document has.

The section numbers are 2 and 5, not 1 and 2, and that is deliberate: they are the numbers the
pre-2026-09-14 brand kit used for Voice and Visual direction, kept so that the provenance comments
in a site's globals.css and components keep resolving.

What is NOT in this document, and must not be added to it:

  Colour, type, spacing, radius values   website/src/app/globals.css IS the contract. Write the
                                         values there. A value written only here is a value
                                         nothing enforces, and design-check reads the CSS.
  Positioning, category, pillars         strategy.md decides those. Point at it, never restate it.
  Routes, sections, headings, copy       the site decides those, and website-builder changes them
                                         at the user's request (.clinerules/02-website.md rule 2).
-->
---
document: brand-contract
company: <Company Name>
slug: <slug>
version: 0.1
last_reviewed: <YYYY-MM-DD>
status: <draft | specified>
source_mode: <init | import-git | import-url>
strategy_ref: strategy.md <YYYY-MM-DD> (v<strategy version>)
spec_ref: company_specification.md <YYYY-MM-DD> (v<spec version>)
---

# <Company> brand contract

What the site cannot hold in code: how <Company> sounds, and what the page is trying to look like.

Everything a build can express is already expressed. Colour, type, spacing, radius, borders and the
component vocabulary live in `website/src/app/globals.css`, which is the token contract itself
rather than a transcription of one, and `uv run .cline/shared/scripts/gtm.py design-check --site
website` fails a build that reaches past it. Positioning, the category and the messaging pillars are
`strategy.md`'s decisions and are read there. This document adds the two things neither can carry.

**The site is the truth** (`.clinerules/02-website.md` rule 2). Where a page and this document
disagree, the page is right and this document gets corrected, in the session that finds it, without
an approval cycle. What survives here is a standing preference, not a page blueprint.

---

# 2. Voice

<!-- Three or four descriptors, each one a word a reader could disagree with. "Professional" and
     "modern" are not descriptors; they are the absence of one. Then prove each with a sentence
     this company would write and a sentence it would not. -->

<descriptor>, <descriptor>, <descriptor>.

## 2.1 Do

<!-- One row per rule, each with a real sentence beside it. A rule with no example is a rule
     nobody can apply. -->

| Rule | A sentence that obeys it |
|---|---|
| <the rule, stated as an instruction> | <the sentence> |

## 2.2 Don't

| Rule | The sentence it rules out | What to write instead |
|---|---|---|
| <the rule> | <the sentence> | <the replacement> |

## 2.3 Lexicon

<!-- 2.1 and 2.2 decide how this company sounds. This decides which words it uses, and it is the
     one part of the voice section a script can check. Colour has a token contract and type has
     eight named roles; before this table, language was the only axis with nothing behind the
     prose. -->

**The owned terms are carried down from `strategy.md`'s Messaging section "Terms we own", never invented here.** A
term is a positioning decision, argued against evidence in a `strategy` session and recorded there.
If a term seems to be missing, the fix is a strategy session, not a row added here. Copy the term,
the meaning and the variants verbatim; this section adds only the last column, which is about copy
rather than position.

| Term | What it means | Never say instead | Where it does the most work |
|---|---|---|---|
| <the canonical string, exactly as it should appear> | <one sentence> | <the near-synonyms that must not stand in for it> | <the page, the section, the first-viewport claim> |

**Refused terms are decided here.** Until 2026-09-14 they were carried down from the strategy's
"What we stopped saying" table; the strategy now records only what we say, so the retired vocabulary
belongs to this document, filtered to the rows that are terms rather than claims:

| Refused | Why | Say instead | Scope | Exempt |
|---|---|---|---|---|
| <the string> | <a competitor holds it / it is unproven / it argues for them> | <what replaces it, or "nothing, cut the sentence"> | <`all`, or `external` where the term is legitimate internally> | <a competitor's product name that contains the string, matched case-sensitively; usually empty> |

<!-- Scope `external` exists for material that is honest in a battlecard or an investor
     conversation and wrong on a public page. Marking such a row `all` bans it from the documents
     that are supposed to hold it, and the register stops being trusted.

     Exempt exists for one recurring case: a frame we refuse is often also somebody's registered
     product name, and naming a competitor's product is not adopting their frame. The list is
     matched case-sensitively, which is what separates the two uses. Keep it to proper nouns.
     Anything else belongs in a quote, and quoted spans are already exempt everywhere. -->

## 2.4 The reader's nouns

<!-- 2.3 is our vocabulary. This is theirs, and it is the half that gets skipped, because it is the
     half that costs the company something: it means writing the buyer's word for a thing rather
     than the word invented in the positioning session. -->

The words the buyer already uses for the problem, taken from real evidence rather than from what we
imagine they say: `gtm.py voices` output, the harvest cache, sales calls, support threads, the
research wiki. Each row states where it was heard, because a noun nobody has been recorded saying
is a guess and belongs in the interview instead.

| Their noun | Our equivalent | Heard where | Which one goes in public copy |
|---|---|---|---|
| <the buyer's word> | <the internal word, if there is one> | <the source> | <usually theirs; name the exception and why> |

An empty table here means the company is writing to itself. That is worth saying out loud in the
closing report rather than leaving as a blank.

---

# 5. Visual direction

## 5.1 Governing idea

<!-- One sentence naming what the design is trying to make a reader feel or understand before they
     read a word. Everything below has to serve it or it comes out. -->

## 5.2 Aesthetic

<!-- The named reference points, and what each contributes. Then the deny-list delta: the twenty-
     five reflexes in design-floor.md §8 are already refused for every company, so this section
     collects only what is refused HERE and why. -->

## 5.3 Depth and geometry

<!-- Flat, layered, or something specific. Corner treatment, border weight, how a surface separates
     from the one behind it. Each answer states the value it landed on in globals.css. -->

## 5.4 Photography and illustration

<!-- What kind, what never. A company that will not have photography for a year says so here
     rather than describing an imaginary library. -->

## 5.5 The signature

<!-- The one thing a reader would recognise across two pages with the logo removed. Every brand
     that has one decided it; the ones without one accumulated a style instead. -->

## 5.6 Motion

<!-- The budget, in whole numbers: how many animated elements per page, what each may do, what
     duration and easing. design-check does not enforce this, so it is a standing agreement
     rather than a gate, and it is what stops a page acquiring a fourth parallax. -->

## 5.7 The board, and the one ruled out

<!-- The direction chosen and at least one direction seriously considered and rejected, with what
     it would have cost. A board with one option on it was not a choice. -->

## 5.8 Texture

<!-- Grain, noise, paper, nothing. If it is nothing, say so: a blank section reads as unfinished
     and gets filled in by whoever builds the next page. -->

---

# Open decisions

| # | Question | Options and what each costs | Recommendation | Blocks a build? |
|---|---|---|---|---|
| 1 | <the question> | <option A: cost. option B: cost> | <the recommendation> | <yes / no> |

An empty table is a legitimate state and worth saying so explicitly. A table nobody has read in
three months is not.
