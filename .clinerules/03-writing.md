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
8. No recognizable AI patterns: delve, tapestry, unlock, unleash, harness, elevate,
   supercharge, "not just X, but Y", "whether you're", "look no further", "it's important
   to note", "in conclusion", "ever-evolving", rhetorical-question openers, bolded-lead
   bullet walls.

Company voice for public copy: `strategy.md` §3 decides what we say, the brand-kit voice
descriptors decide how it sounds, these rules decide how clean the prose is. `gtm.py verify`
fails on em dashes and the clear AI tells. Review every prose output against these rules
before delivering.
