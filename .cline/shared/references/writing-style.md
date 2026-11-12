# Writing style — read this before writing deliverable prose

This file governs every prose deliverable in this repo: `company_specification.md`,
`strategy.md`, research documents, content-radar findings, website copy, claim registers,
brand-kit notes. It does not govern chat replies, code, shell commands, file paths, or
technical vocabulary. Swap in everyday words only where precision survives: never rename a
3GPP term, a protocol, a product name, or a competitor's feature to satisfy a rule below.

`evidence-rules.md` decides what you may claim. This file decides how the prose reads. Both
apply to every deliverable.

## First principles of this system

Every deliverable exists to move one reader toward one decision: believe a fact, trust a
source, approve a direction, buy a product. The reader is a sharp human who can smell
manufactured prose in one sentence. A claim with no verifiable basis and no named actor
is worthless in that exchange. Predictable phrasing marks text as machine-written even
when every claim in it is true.

Two rules of application follow.

1. A rule that names the function outranks a rule that changes form. Naming the actor,
   stating the specific, protecting the odd detail: these change what the reader
   believes or decides. Blacklist additions only make prose less bad. Prefer the
   function side.
2. Before adding a rule or extending a list, ask what it changes in the reader's belief
   or decision. Rules that survive the question stay. Rules that only polish the
   surface stay prompt-level or go. See `.cline/shared/references/first-principles.md`
   for the full method.

### Considered and refused: ASD-STE100

Simplified Technical English has been proposed twice, on 2026-08-13 and again on 2026-09-12,
and refused both times. It is the controlled language aerospace uses for maintenance manuals:
roughly nine hundred approved words, one meaning and one part of speech each, around sixty
rules. The deliverables here are arguments, not procedures, and their load-bearing moves are
the ones a controlled dictionary has no register for: conceding where a competitor is better,
grading confidence, recording what evidence would retire a claim, recording that we disagreed
internally. It also works
directly against the keep-list in rule 9, and `strategy.md`'s Messaging section is quoted into
public copy, so
flattened prose there reaches a buyer. Orwell's rules 2 to 5 already deliver the short words,
the cut words, the active voice and the everyday English. The one rule worth having, one term
with one meaning, is already shipped better aimed as `voice.lexicon`, which is hard-gated
against this company's own category instead of a universal dictionary. What remains open as a
prompt-level discipline: one claim per sentence wherever the sentence carries a number or an
evidence tag, which also keeps the figure and its tag on the same physical line for `verify`.

## The base layer — Orwell, 1946

Six rules from *Politics and the English Language*. They govern all deliverable prose.

1. Never use a metaphor, simile or other figure of speech which you are used to seeing in print.
2. Never use a long word where a short one will do.
3. If it is possible to cut a word out, always cut it out.
4. Never use the passive where you can use the active.
5. Never use a foreign phrase, a scientific word or a jargon word if you can think of an
   everyday English equivalent.
6. Break any of these rules sooner than say anything outright barbarous.

## Rule 7 — no em-dash splices

Do not use the em dash (U+2014) to stitch clauses together. It is the single most
recognizable AI sentence shape. Rewrite as two sentences, a colon, or a comma:

- Bad: "Voice is a utility — priced like one." Good: "Voice is a utility. It is priced like one."
- Bad: "Three pages ship first — the definitional page." Good: "Three pages ship first: the
  definitional page, the managed-service page, the customers fix."

Exempt: a dash used as a symbol rather than a splice (a table cell where a dash means
"none"), and verbatim quoted source text. Numeric ranges keep their en dash (40–60).

## Rule 8 — no recognizable AI patterns

Banned vocabulary in deliverable prose: delve, tapestry, realm, landscape (as metaphor),
unlock, unleash, elevate, supercharge, empower, utilize, robust, comprehensive,
holistic, pivotal, transformative, seamless(ly), leverage (as a verb meaning "use"),
cutting-edge, state-of-the-art, ever-evolving.

**"harness" is qualified, not banned.** The word was on the list above until 2026-09-17,
when the market made it the working noun for the layer above the model and the ban started
firing on every report that covered the subject honestly. Write **agent harness**, **test
harness** or **harness engineering**, always with the qualifier, and never the bare noun:
"the harness" leaves the reader to guess which of the three is meant, and a word that can
mean three things carries no claim. The bare verb stays banned outright ("harnessing the
power of"), which is what the original rule was aimed at. `verify` warns on an unqualified
"harness" and passes the three qualified forms.

Banned constructions:

- "It's not just X, it's Y" and "not just X, but Y"
- "Whether you're a X or a Y"
- "In today's fast-paced world" (already gated as slop)
- "Look no further", "Here's the kicker", "Let's dive in", "In conclusion",
  "It's important to note"
- Rhetorical-question openers and rule-of-three padding ("faster, simpler, cheaper");
  two items beat three
- Bolded-lead bullet walls, "Key takeaways" sections, and paragraphs of uniform rhythm
- Lazy extremes as false authority: "every", "always", "never", "nobody", "everyone".
  Name the actual scope instead
- Stacks of Wh- sentence openers and rhetorical "Why" openers answered in the same
  breath; paragraph openers "So" and "Look,"
- Persuasive authority tropes: "than ever before", "unlike anything on the market",
  "the future of X"
- Sentences that read as pull-quotes. If a line belongs on a poster, say it plainly

`evidence-rules.md` already bans hedge-everything prose and slop vocabulary. This list adds
the patterns that mark text as machine-written even when every claim in it is true.

Relevance beats creativity, but it does not license urgency invention. A plain
fear-grounded headline still needs its evidence tag, what evidence would retire it named in the
session that wrote it, and its voice check per
`desire-mechanism.md`. If the fear cannot be evidenced, the clever jargon headline is not the
alternative; a weaker, honest headline is.

## Rule 9 — no AI-slop patterns (vendored no-ai-slop)

This taxonomy comes from the MIT-licensed `no-ai-slop` skill by Peter Yang, vendored
verbatim at `.cline/shared/vendor/no-ai-slop/` (pinned commit recorded in `PIN.json`
there; the `update-check` skill watches upstream for drift). Where it overlaps rules 7
and 8, the stricter reading wins: our em-dash ban stays absolute, and the upstream
allowance of one or two em dashes in longer drafts does not apply here.

Two editing principles frame every cut below:

- **The portability test.** If a sentence could move unchanged to another person,
  company, country, or product, it is probably filler. Cut it or replace it with a
  fact, example, mechanism, consequence, or judgment specific to this subject.
- **Show, don't tell the reader what to think.** Facts, actions, examples and
  consequences carry the emphasis. Commentary that labels a point important,
  surprising, subtle, or obvious instead of demonstrating why gets cut; if the
  surrounding prose already shows the point, trust the reader and delete the label.

### Words to cut (extending rule 8)

Banned outright: foster, facilitate, streamline, meticulous(ly), intricate, paramount,
multifaceted, beacon, embark, "this is huge", "this changes everything". Upstream also
bans leverage and utilize outright; rule 8 already covers those.

Often-empty adverbs: just, literally, honestly, simply, actually, truly, really,
genuinely, deeply, interestingly, fundamentally, importantly, crucially, inherently,
inevitably. Cut them when they add nothing. Keep them when they carry real emphasis,
uncertainty, contrast, or the writer's spoken rhythm.

Often-empty phrases: "it's worth noting", "at the end of the day", "when it comes to",
"at its core", "in today's world", "in the age of", "the reality is", "the truth is",
"in terms of", "with regard to", "in order to", "going forward", "in this article",
"let's dive in". Cut them when they delay the point.

### Patterns to cut

- **Binary contrasts.** "This is not X. It's Y." / "The question isn't X, it's Y."
  State Y directly.
- **Throat-clearing openers.** "Here's the thing," "Let me be clear," "I'll be honest."
  Cut and state the point.
- **Faux-insight setups.** "What most people get wrong," "Here's what nobody tells
  you." Cut the setup and let the claim stand on its own.
- **Colon reveals.** A noun phrase, a colon, then a dramatic reveal: "The best part:
  it learns." Rewrite as a plain sentence. Colons for lists, labels and quotes stay
  fine.
- **Superficial analysis.** Trailing "-ing" clauses that pretend to explain:
  "highlighting," "underscoring," "showcasing." Say what actually happened instead.
- **Importance puffery.** "Marks a pivotal moment," "plays a vital role," "stands as a
  testament." The sentence-scale form counts too: "And that matters." "Which is exactly
  the point." State the fact and let the reader judge whether it matters.
- **Interpretive metadiscourse.** Lines that step outside the subject to tell the
  reader what to notice or how much weight to give it: "That last part matters more
  than it sounds," "The key point is," "As you can see," "This distinction matters,"
  a redundant "In other words." If the point is clear, delete the aside; otherwise
  replace it with support or facts already in the content.
- **Weasel attribution.** "Experts agree," "studies show," "widely regarded as." Name
  the source or cut the claim. Unsourced, it also violates `evidence-rules.md`.
- **Fake-strong verbs.** "Serves as a centralized hub for X." Prefer "is" and "has",
  or the direct verb.
- **Synonym cycling.** Rotating "the agent", "the assistant", "the tool" for one
  thing. Repeat the clear word.
- **Negative listing.** "Not a X. Not a Y. A Z." Just say Z.
- **Comparisons that never name the shared property.** "Less a hammer, more a
  scalpel." "The Excel of AI agents." Two pictures, no content, and the reader still
  does not know what the thing is or what to do. State the property or the
  instruction directly. An analogy that names the shared property stays.
- **Dramatic fragmentation.** "That's it. That's the whole thing." Two-beat doublets
  ("Fast. Simple." / "No fluff. Just answers.") are the same move. Use complete
  sentences.
- **Robotic rhythm.** Repeated sentence shapes, identical paragraph structures,
  stacked punchy fragments. Vary the shape only when it helps the point.
- **Rhetorical setups.** "What if I told you...", "Plot twist:", self-answered
  "Question? Answer." pairs. Make the point instead.
- **Fake-profound kickers.** The final "deep" line that turns the point into a cute
  metaphor or mic-drop sentence. Delete it and end on the clearest concrete sentence.
- **Summary-recap endings.** "In conclusion," "Ultimately," a final paragraph that
  restates the piece. End on the last concrete point, takeaway, or next action.
- **Formatting slop.** Emoji in headings, decorative bold mid-sentence, bullets where
  two sentences of prose read better, headers over two-sentence sections. (On the
  website, the visual-composition rules in website-builder already enforce this.) Bold a blog
  post's emphasis pass chose is not decorative: it is bounded by the budget in
  `website-builder/references/blog.md`, "Emphasis", and lives in the post file only.

### Signs of human writing: preserve these

Every rule above says what to cut. This guard says what to keep, so an edit does not
flatten the prose into anonymity. These are evidence of a real person writing; leave
them alone:

- Specific, unusual, hard-to-fabricate detail: a real date, an odd quote, the exact
  number. Models round specifics off; humans hoard them.
- Mixed feelings and unresolved tension. "Mostly good, but it bothers me and I cannot
  say why" reads human. Clean takes read manufactured.
- Dated, era-bound references: slang, memes, in-jokes from a specific year.
- Sentence-length variety. Real prose alternates short and long. AI prose runs an even,
  mid-length cadence.
- Genuine asides, parentheticals, self-corrections.
- A first-person choice the writer can defend. If they can explain why they cut a word,
  that is a human signal.

Apply the cut rules first, then this list. If a cut would remove something listed here,
the cut is probably wrong.

### Editing self-check

After drafting or editing prose against this rule, check the result against the
vendored `.cline/shared/vendor/no-ai-slop/eval.md`: voice preserved, minimum effective
edit, no invented claims, concrete facts protected, no robotic symmetry. The company
voice layer below still decides register; rule 9 only removes machine-sounding
patterns.

Then run a two-pass audit before delivering:

1. Read the draft's opening line and ask "What still reads as AI here?" Name up to
   three concrete tells, fix them, read it again.
2. Score the result 1 to 10 on directness (statements, not announcements), rhythm
   (varied, not metronomic), trust (respects the reader's intelligence), authenticity
   (sounds human), and density (nothing cuttable). Any dimension at 5 or below earns
   another pass.

## Rule 10 — name the actor

AI prose gives inanimate things human verbs to avoid naming who acted. "The data tells
us", "the market rewards", "the culture shifts", "the decision emerged". No thing did
those. A person reads and concludes. A buyer pays. A team ships. Name the human.

- Bad: "The data tells us posture matters." Good: "Our audit of 40 sites shows posture
  matters."
- Bad: "The category is moving toward managed service." Good: "Three buyers told us
  they want managed service."
- Bad: "The decision emerged after review." Good: "The founders decided after review."

Rule 4 already bans the passive voice. Rule 10 bans the active voice with the wrong
subject. The sibling failure is the narrator-from-a-distance voice: "Nobody designed
this" / "People tend to". Put the reader in the room. "When you sit down to plan a
quarter" beats "People tend to plan quarters badly."

This rule crosses into `evidence-rules.md`: a claim with no actor is usually
unverifiable, and a claim that names who did it is usually checkable.

## Rule 11 — CTA and link copy states a reason, not a description

A call-to-action or a link teaser names the destination and stops: "The Engagement page
describes the design-partner model." That is a sitemap annotation, not persuasion, and it
reads like an internal note-to-self that leaked into the copy ("this links to page X, which
covers Y"). State the payoff instead: what the reader gets or learns, in the same voice as
the rest of the page, without needing to name the destination page as its own subject.

- Bad: "The Workforce page names the ten roles and the quality gate that keeps every claim
  honest." Good: "Ten named roles keep every claim honest under one quality gate. See how
  they work."
- Bad: "Software ownership shows the specification, the decision archive and the gate's own
  output on this company's marketing." Good: "We run our own dashboard in public: the
  specification, the decision archive and every flag the gate has caught."

Applies to every `cta` block body and any inline link teaser in `website/` content, and to
content-writer drafts that end on a link to related material.

## Rule 12 — person and tense

A pronoun claims something. "I" claims a person stands behind the sentence, "we" claims a group,
and a bare statement claims a fact. A piece that drifts between them leaves the reader unsure who
is speaking and what is being asserted. The failure in practice is "we" carrying three referents in
one piece: the author ("we do not believe"), the industry ("the tooling we still use") and the
company ("join us").

**Person, by piece type.** A bylined piece takes its author's stance from their profile
(`research/<slug>/authors/<author>/profile.md`, keys `stance` and `we_means`) and copies both into
its frontmatter. The house default is `analyst` with `we_means: industry`.

| Piece | I | we | you | The company |
| --- | --- | --- | --- | --- |
| Bylined, `stance: analyst` | provenance and marked judgment only | `we_means`, one referent per piece | the reader | named, third person |
| Bylined, `stance: practitioner` | also for what the author did | `we_means` | the reader | as `we_means` says |
| Bylined, `stance: company` | rare, for an anecdote | the company | the reader | "we" |
| Unsigned article or blog post | never | the company | the reader | "we", and named in a definitional sentence |
| Website page copy (a blog post keeps its source piece's row) | never | the company | the visitor | "we"; About boilerplate and press page in third person |
| Press release (`format: press-release`) | only inside a quote | only inside a quote | never | third person throughout |

An `analyst` writes as someone who studied the subject and talked to the people in it, not as
someone who built it. Three uses of "I" do different jobs, and the analyst keeps two:

- **Provenance I** says where the analysis comes from: "I have been speaking with platform teams
  in banking and telecom." Kept.
- **Judgment I** marks a view as a view: "I do not believe model capability alone closes the gap."
  Kept.
- **Experiential I** claims hands-on work: "When I rewrote the scheduler…". Only for what the
  author lived, which is why it belongs to `practitioner`. A model never adds one.

Facts and mechanisms stay declarative and third person: "X is Y", with the actor named (rule 10).

- Bad: "We do not believe that can ever be true." Good: "I do not believe that can ever be true."
- Bad: "What we are seeing is that outcomes are not changing." Good: "Outcomes are not
  changing." Or, where the observation is the author's own: "In every conversation I have had this
  year, outcomes are not changing."
- Bad, in an unsigned piece: "I think the gap is understanding." Good: "The gap is
  understanding."

Across every type, an opinion is never dressed as a universal fact. It is either backed (declarative
and cited) or marked as someone's view. The unsigned piece marks it as the company's ("we think"),
the bylined piece as the author's ("I think").

**Tense, every type.**

- Present for claims, mechanisms and how things work. A claim in the present is also the sentence
  an answer engine lifts whole.
- Present perfect for a change up to now: "AI has changed how software is built."
- Simple past for a dated event or an anecdote, and one tense from the start of an anecdote to its
  end.
- Future only for a dated commitment, or a prediction marked as a judgment: "I expect…".
- A press release puts its dateline verb in the past ("announced today") and the rest in the
  present.

A piece built from its author's spoken answers (`voice: author`) applies this rule as a measured
edit, never a rewrite: `content-interviewer/references/assemble-edit.md`, "Person and tense".

## Rule 13 — start where the reader is

Assume the reader shares nothing with the writer: not the earlier drafts, not the terms the writer
coined, not the field a word was borrowed from. A reader who meets a term before its meaning has to
guess or go looking, and one sent to another section to finish a sentence often does not come back.

- Define every coined term in plain words where it first appears, in the same sentence or the next.
  A bold term whose meaning arrives later, or only in a glossary, fails this rule.
- A word borrowed from another field ("read set" from databases, "blast radius" from operations)
  counts as coined for a reader outside that field.
- A cross-reference points at more detail. It never supplies the meaning a sentence needs: if the
  sentence cannot be understood without following it, rewrite the sentence.
- Define what is new to the reader; do not argue what they already accept (Orwell 3).

Bad: "Each change carries a footprint and a read set, and drift shortens its horizon."
Good: "Each change has a footprint, everything it alters, and a read set, everything it relies on.
Drift, anything that makes what it relies on wrong before it lands, shortens the time it has."

The test: read the piece from the top as a stranger would, and list every term you would have to
look up or find later in the piece. Each one gets a plain-words definition at that spot. Adopted
2026-10-25 from the Reader's Digest advice on clear writing. Prompt-level only: no gate.

## The company voice layer

Craft rules are the floor. For public-facing copy (website, content drafts) load the company
voice before drafting, in this order:

1. `strategy.md`'s Messaging section: what we say. The decision of record.
2. `research/<slug>/brand-kit/brand-kit.json` `voice.descriptors`: how it sounds. Each
   descriptor is backed by a verbatim quote from the live site. Match the register; do not
   copy the quotes.
3. The same file's `voice.lexicon`: which words. `own` carries the terms this company is
   trying to make its own, with the near-synonyms that must not stand in for them; `refuse`
   carries the terms it has retired, each with what to say instead; `readers_nouns` carries
   the buyer's own word for a thing, which wins over ours in body copy and headings. Write an
   owned term as written, character for character, every time. The variant that reads better
   in one sentence is how a category stops being one.
4. These craft rules: how clean the prose is.

Where they conflict, technical vocabulary stays (rule 5's own carve-out), and a documented
voice trait wins on register: if the brand voice is flat guarantees, write "will", not
"can". Never let a craft rule flatten a voice trait.

## Mechanical enforcement

`gtm.py verify` fails on an em dash or a conservative subset of rule-8 and rule-9
material in prose lines. Table rows, blockquotes, URLs, fenced code and inline
code spans are exempt, as are double-quoted spans (including a quotation that wraps
across one line break) and emphasised spans, same as the slop check. Single quotes are
not exempt: the apostrophe is the same character, so pairing would swallow text. The gated list: delve, tapestry, ever-evolving, "it's
important to note", "look no further", "in conclusion", "not just … but",
supercharge, unleash, "in a world where", "let's dive in", "the reality is"; and from
rule 9: "it's worth noting", "at the end of the day",
"here's the thing", "what nobody tells you", "what most people get wrong", "experts
agree", "studies show", "widely regarded as", "marks a pivotal moment", "plays a
vital role", "stands as a testament", meticulous(ly), intricate, paramount,
multifaceted, embark. Everything else in rules 8, 9, 10 and 11 stays prompt-level on
purpose: a gate that cries wolf gets ignored. Rule 12 is half-gated: `verify` warns on the
person slips it can see (a bylined piece with no `stance`, a judgment in "we" under
`analyst`, "I" in an unsigned piece, "we" outside a quote in a press release), never on tense,
and never fails (`verify-rules.md`, "Person and stance"). Review every prose output against all
thirteen rules before delivering.

The voice layer's third item is gated too, and it is the one place where a vocabulary
list earns a hard failure rather than a prompt. The lists above are universal and
inherited, so a false positive is always possible and the tier is set accordingly. A
lexicon is the opposite: this company wrote it, against this category's real competitor
copy, and logged the argument in `strategy.md`'s Messaging section for the terms it owns
and in `brand-contract.md` §2.3 for the terms it refuses. So a refused term fails the document and
names its replacement, while a variant of an owned term warns and names the canonical
form. Both read the same prose-only surface as the slop check, which is what lets a brand
kit write down the words it bans. Absence is never checked: no warning is ever raised
because a document did not use a term. A company with no `voice.lexicon` marked
`specified` sees none of this.

## Carve-outs

Three bounded exceptions to the house rules, each argued in `AGENTS.md`, which keeps a one-line entry
for each and is where a new exception has to be argued first. The full terms are here.

One carve-out, deliberate and bounded. The `client-update` skill writes in Axios Smart
Brevity, whose signpost lead-ins (`Why it matters:`, `What's next:`, `Bottom line:`) are
exactly the bolded-lead bullets rule 8 bans. That format is the point of the skill: it is
what makes a client report skimmable in fifteen seconds. So bolded signposts are permitted
in `research/<slug>/client-update/` output and nowhere else, and only for the fixed set of
signposts `.cline/skills/client-update/references/smart-brevity.md` names. Every other rule
still applies there, `verify` still gates the file, and decorative bold mid-sentence stays
banned. If another skill wants the exception, it gets argued in `AGENTS.md` first.

A second, argued in `AGENTS.md` 2026-10-14. A `content-interviewer` piece (`voice: author`) is built from
its author's spoken words, and a model rewording them to pass a rule raises the model-written
share readers and AI detectors notice. So in those pieces a rule that would change the author's
wording becomes a flag the author resolves: say it again, cut it, or keep it. Kept terms are
listed in `author_exceptions:` and logged in Appendix A (`verify-rules.md`), and the Smart
Brevity labels are allowed where the author's profile uses them. Every other rule still applies.
One narrowing, argued there 2026-10-20: person and tense (`writing-style.md` rule 12) is applied as
an edit, because a pronoun swap moves few words, and it falls back to a flag whenever `mark` shows
the swap cost the sentence its own-words standing.

A third, argued in `AGENTS.md` 2026-10-20. A blog post on screen is one long column, and readers skim it. So
the post file under `website/content/blog/` carries bold on the statements a skimmer must not miss
and one pull quote, chosen from the piece's own sentences and never reworded. The budget is in
`website-builder/references/blog.md`, "Emphasis"; `seo-check` warns past it, and the gated source
stays plain.

## The four that get skipped

These are not prose rules, they are document rules, and an eager writer skips all four because
each one costs something to write. `AGENTS.md` points here for them.

- **Concede.** Name where each competitor is genuinely better. A battlecard or comparison page
  that wins on every axis gets the rep — or the reader — laughed out of the room.
- **Proof gaps.** For every claim the company makes, what artifact backs it? The ones with nothing
  behind them are usually the most valuable finding in the document.
- **Anti-ICP.** Who to *refuse*, and what to say when they arrive inbound.
- **Kill criteria.** Every experiment states the result that would make you stop. `gtm.py verify`
  fails an Execution Plan that has none.
