# Writing style — global prose rules

Applies to all deliverable prose this repo produces: `company_specification.md`,
`strategy.md`, research documents and drafts, website copy, commit messages. Not casual chat
replies, not code, not technical terms. The full system is
`.cline/shared/references/writing-style.md`; prose-producing skills load it on demand. The
short version, always on:

Base layer (Orwell, 1946):

1. Never use a metaphor, simile or other figure of speech which you are used to seeing in print.
2. Never use a long word where a short one will do.
3. If it is possible to cut a word out, always cut it out.
4. Never use the passive where you can use the active.
5. Never use a foreign phrase, a scientific word or a jargon word if you can think of an
   everyday English equivalent.
6. Break any of these rules sooner than say anything outright barbarous.

House rules:

7. No em-dash splices (U+2014 joining clauses). Use two sentences, a colon, or a comma.
   Symbol uses (a dash meaning "none" in a table cell) and verbatim quotes are exempt.
8. No recognizable AI patterns: delve, tapestry, unlock, unleash, elevate,
   supercharge, "not just X, but Y", "whether you're", "look no further", "it's important
   to note", "in conclusion", "ever-evolving", rhetorical-question openers, bolded-lead
   bullet walls. **"harness" is qualified, never bare:** write *agent harness*, *test
   harness* or *harness engineering*. The bare noun leaves the reader guessing which one
   is meant; the bare verb ("harnessing the power of") stays banned.
9. No AI-slop patterns (vendored from petergyang/no-ai-slop, pinned in
   `.cline/shared/vendor/no-ai-slop/`): no throat-clearing openers, faux-insight
   setups, colon reveals, trailing "-ing" analysis clauses, importance puffery
   ("marks a pivotal moment"), weasel attribution ("experts agree", "studies show"),
   fake-strong verbs ("serves as a hub"), synonym cycling, negative listing,
   fake-profound kickers, summary-recap endings; cut often-empty adverbs and phrases
   ("it's worth noting", "at the end of the day") and the added banned vocabulary
   (foster, facilitate, streamline, meticulous, intricate, paramount, multifaceted,
   beacon, embark).
10. Name the actor. No inanimate subject doing a human verb: "the data tells us" →
    "we read the data and concluded". "The market rewards" → "buyers pay". Preserve
    signs of real writing: odd specific detail, mixed feelings, varied sentence
    length, genuine asides. Over-editing is the same failure as slop.

11. **A reader never sees a bare `[S#]` or `[A#]`.** Those tags are the machine form: `verify`
    resolves them, and a person cannot. In chat, and in any report or document a person reads
    (including a bespoke report written on request), name the source and link it, as
    `[HN post](url)`, two or three links to a claim at most. Get names and links with
    `uv run .cline/shared/scripts/gtm.py render-refs [file] --refs S1 S2`. A file the gate
    checks keeps its tags; `render-refs <file>` writes the reader copy, `<name>.reader.md`,
    beside it. An `[A#]` reads "unvalidated assumption: ...", never as a bare fact.

Company voice for public copy: `strategy.md`'s Messaging section decides what we say, the brand-kit voice
descriptors decide how it sounds, these rules decide how clean the prose is. `gtm.py verify`
fails on em dashes and the clear AI tells. Review every prose output against these rules
before delivering.

One carve-out, deliberate and bounded. The `client-update` skill writes in Axios Smart
Brevity, whose signpost lead-ins (`Why it matters:`, `What's next:`, `Bottom line:`) are
exactly the bolded-lead bullets rule 8 bans. That format is the point of the skill: it is
what makes a client report skimmable in fifteen seconds. So bolded signposts are permitted
in `research/<slug>/client-update/` output and nowhere else, and only for the fixed set of
signposts `.cline/skills/client-update/references/smart-brevity.md` names. Every other rule
still applies there, `verify` still gates the file, and decorative bold mid-sentence stays
banned. If another skill wants the exception, it gets argued here first.
