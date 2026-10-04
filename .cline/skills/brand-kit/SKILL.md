---
name: brand-kit
description: "Own the company's brand contract: voice, lexicon and visual direction. Use when the user asks for a brand kit, style guide, design system, colour or contrast work, a design they like copied or drawn on, or a brand specification for website-builder to build from. Four modes. `extract` pulls visual identity (logo, palette, typography, voice, live-site structure) off the company's current website into evidence. `init` runs an adversarial interview and writes brand-contract.md and the token contract it decides; re-running it against an existing contract is a conversation over a short ranked agenda, one issue per turn, never a rebuild. `import` does the same from an existing site, given a git URL (the repo becomes website/) or a website URL (read-only). `reference` reads a site the user admires but does not own. DO NOT USE FOR: building or changing the site itself, including routes, sections and copy (website-builder), or positioning and messaging decisions (strategy)."
compatibility: "Requires uv (Python 3.11+) and outbound network access to the target website. `init` and `import` are long adversarial interviews: run them on Opus at high effort. `import <git-url>` additionally requires git and a clean website/ working tree."
metadata:
  author: eusholli
  version: "2.3.0"
---

# brand-kit

Owns one document and one file of code. Everything else this skill produces exists to serve them.

| File | What it decides |
|---|---|
| `research/<slug>/brand-kit/brand-contract.md` | Voice, the lexicon, visual direction: the governing idea, aesthetic, depth and geometry, the signature, motion, texture |
| `website/src/app/globals.css` | Colour, type, spacing, radius: the token contract. Not a transcription of the document — the values live here, and changing one changes every page |

**This skill decides nothing about a page.** Not a route, not a section order, not a heading, not a
button label, not a slug. Those live in the site, which is the company's statement of record
(`.clinerules/02-website.md` rule 2), and `website-builder` changes them at the user's request. A
brand session that finds itself writing a string has crossed a line: say what the string should
*sound like* and hand the string itself to a build session.

Nor does `strategy.md` hold copy. It holds claims and the constraints a rendering must satisfy. If an
interview in this room finds page copy sitting in `strategy.md`, that is drift to be removed in a
`strategy` session, not a decision to distil.

**What the contract holds, and what it does not.** Decisions and open decisions, and nothing else. A
question nobody has answered yet lives in the open-decisions table with the cost of each option. The
argument behind a decision never lives in the contract: each session writes its own record to
`research/<slug>/brand-kit/interviews/<date>.md`, which is where what was recommended, what was
chosen and why is kept, and it is the only place the interview's adversarialism is visible. The
record up to 2026-09-14 is frozen in `brand-kit-archive.md` and `decision-log-archive.md` beside the
contract: unmaintained, and read by nothing.

Supporting artifacts in the same directory:

| File | Written by | Role |
|---|---|---|
| `brand-kit.json` | model, from the finished contract | Projection for machine readers: the control panel reads it, and `gtm.py verify` reads its `voice.lexicon`. Never hand-authored ahead of the contract, never the place a decision is made first |
| `palette.json` | model | Input to `contrast.py`. Every contrast ratio this skill states comes out of that script |
| `extraction.md` | `extract` mode | What was observed on the live site, as opposed to decided |
| `live-site-manifest.json` | `extract --structure` | Every route, heading, CTA string and landmark on the current site |
| `assets/` | `extract_brand.py` | Downloaded logo candidates |

---

## Phase 0 — Preflight (every mode)

**1. Pick the mode.** From what the user asked for:

| The user said | Mode |
|---|---|
| "brand kit", "extract our colours", "what fonts does the site use", "refresh the snapshot" | `extract` |
| "design a brand", "we need a brand spec", "start from scratch", "interview me" | `init` |
| "import `<git url>`", "use this repo as our site", "base it on `<website url>`", "we have a site already" | `import` |
| "I like how this site looks", "copy this design", "make ours feel like `<url>`", "here is a repo whose site I want to borrow from" | `reference` |

If the request is ambiguous, ask which of the four, and say in one line what each does. Do not
guess: `init` on a company that already has a site wastes an hour, and `extract` on a company
expecting a specification delivers a colour list. The `import`/`reference` line is the one that
costs most to get wrong, and it is one question: does this site *become* ours, or does it *inform*
ours? `import` replaces our site with it. `reference` never touches `website/` at all.

**2. For `init` and `import`, state the model requirement before starting.** Say this to the user
verbatim, once:

> This is a long adversarial interview and it needs the strongest model available, at the highest
> reasoning effort — Opus 5 at high effort is the target, and `model-selection.md` records why.
> Switch to it before we start; the command differs by client (Claude Code: `/model opus` then
> `/effort high`). On a smaller model I will agree with you too easily, and an interview I agree
> with produces a brand indistinguishable from every other AI-designed site.

Then wait for their go-ahead. If they decline, proceed anyway and record in this session's interview
record which model ran the interview, so a later reader knows how hard the arguments were pushed.

**3. Read the evidence.**

- `company_specification.md` is **required** for `init`, `import` and `reference`. Without it there is no ICP,
  no differentiation and no proof, and the interview has nothing to argue from. Hard-fail with:
  *"No `company_specification.md`. Run `company-spec` first: the brand argues from the company's
  evidence, and there is none here yet."* `extract` still runs without it, under a slug derived
  from the domain.
- `strategy.md` is expected. If it is missing, warn once: the messaging section will be built from
  the spec alone, which means positioning gets decided here rather than where it belongs. Offer to
  stop and run `strategy` first. If the user chooses to continue, every messaging decision carries
  `[Assumption]` and lands in the open-decisions table.
- Where `brand-contract.md` and `strategy.md` disagree, `strategy.md` wins and this document gets
  corrected. Never the reverse. A brand session has no authority over what the company claims, and
  its own falsifiers firing does not license an exception. When a render exposes a contradiction
  between a committed claim and what a page can honestly say, say it out loud, leave the page alone,
  and name a `strategy` session as the next step. The user decides in a room that has authority over
  the claim.
- **Read what the site says**, with `uv run .cline/shared/scripts/gtm.py site-read --site website`.
  About 3KB, and it is the company's statement of record: the voice this contract describes is the
  voice already shipping. Where the contract and the site disagree on how something sounds, the site
  is the evidence and the contract is what gets corrected.

**3a. Load the design references, for `init`, `import` and `reference`.** Two files, both in
`.cline/shared/references/`, both read before the interview starts rather than looked up during it:

- **`design-floor.md`** is the judgment layer: two reading speeds, geometry before components, gap
  ownership, evidence discipline, restraint, and its §8 is the twenty-five named reflexes that become
  this company's default deny-list, so the contract collects only the delta.
- **`design-system.md`** is the token contract and the primitive vocabulary. It fixes the semantic
  token names every company shares, and this interview's job is to decide what they point at here.
  Phase D writes the type half, Phase I writes the rest.

Precedence is unchanged and worth stating out loud, because it is the one thing an interview gets
backwards: this company's decisions win on every **value**, and `design-floor.md` is a floor on
craft that no brief waives. A brand that wants ugly can have ugly. A brand does not get to want an
uncaptioned table.

**4. Resolve the target URL** (`extract`, and `import <website-url>`). `reference` is excluded:
its target is always the URL the user named, never the `website:` field, which is our own site.

1. A URL or domain in the user's request wins.
2. Otherwise `company_specification.md`'s `website:` frontmatter field.
3. Otherwise hard-fail: *"No target URL: give one explicitly, or add `website:` to
   `company_specification.md`'s frontmatter."*

No mock fallback in any mode. Inventing a placeholder palette is the colour equivalent of inventing
a statistic, and `evidence-rules.md` bans it for the same reason.

---

## Mode `extract` — what the live site actually is

Scripted, no judgment. This is evidence gathering, and it is also the first half of
`import <website-url>`.

```bash
uv run .cline/skills/brand-kit/extract_brand.py \
  --url "<resolved URL>" --slug "<slug>" --out "research/<slug>/brand-kit" \
  [--structure [--max-pages 12]] [--max-stylesheets 5] [--no-fonts] [--no-logo-sample] [--plan-only]
```

Bulk I/O stays in the script per the project's first invariant: HTML, CSS and image bytes never
enter context, only a bounded digest. `--plan-only` prints what it would fetch and exits, which is
worth running first against a slow or bot-defended site.

Every capability degrades independently, each with a one-line stderr `WARN`:

| Capability | Source | Degrades to |
|---|---|---|
| Logo | `<link rel="icon"\|"apple-touch-icon">`, `og:image`, header/nav `<img>` matching `logo` | Empty candidate list plus a warning, never an invented placeholder |
| Colours (declared) | inline `<style>`, linked sheets up to the cap, `<meta name="theme-color">`, CSS custom properties | Empty palette plus a warning |
| Colours (sampled) | Pillow pixel sampling of a raster logo; `fill`/`stroke`/`stop-color` scan of an SVG | Per-format gap noted, not fatal |
| Typography | `font-family` scan across collected CSS | Optional, `--no-fonts` strips it |
| Structure | `--structure`: robots.txt then sitemap.xml then nav links, one fetch per route | Homepage-only outline plus a warning |

`--structure` writes `live-site-manifest.json`: per route the heading outline in document order, the
exact CTA strings and their hrefs, the landmark shape, image alt coverage and word count. That file
is what turns a live site into a sitemap and a set of section lists without a model reading any
HTML. Use it whenever the goal is a specification rather than a palette.

### Voice

Reuse `gtm.py harvest`'s cache rather than fetching again:

- If `research/<slug>/work/harvest-index.json` lists pages for this domain, read the cached text
  from `research/.cache/pages/<hash>.json`.
- If nothing is cached, say so, then either wait for the user to run `gtm.py harvest` or run a
  scoped `--pages 6` covering the homepage and a few on-site pages. Voice needs a sample of the
  company's own writing, not a competitive sweep.

Derive tone descriptors (formality register, sentence rhythm, vocabulary patterns), **each anchored
to at least one verbatim quoted sentence with its source URL**. A descriptor with no quote behind it
does not get written. If the cached text is too thin for a confident read, report that instead of
guessing. Write the descriptors per `.cline/shared/references/writing-style.md`: name the speaker,
not a mood. Quotes stay verbatim, dashes and all. **Choose samples for how they sound, never for
what they claim:** a sample carrying a figure or a product claim gets replaced by another sentence
from the same page. The brand kit is not where a claim lives, and a quoted figure sits in it
unchanged long after `strategy.md` retires it.

### Output

`extract` writes `brand-kit.json`, `assets/`, `live-site-manifest.json` (with `--structure`), and
`extraction.md`: a prose report of logo picks and alternates, the ranked palette with per-colour
provenance and confidence, fonts, voice descriptors with their quotes, the live-site structure, and
a warnings block naming every degraded capability. Report an empty channel as a finding. Zero
discoverable colours is a fact about the site, not a hole to fill.

No `verify` gate here, for the same reason `geo-audit`'s report has none: hex codes, file paths and
font names are structured data, and `verify`'s untagged-statistic and Source Ledger checks are built
for citation-ledger prose. Tested rather than assumed: run against these documents it reports slop
on the CSS word `elevated` and untagged statistics on bare values like `60px` and `12%`, all four
false. Do not re-gate them on the argument that everything else in the repo is gated.

## Mode `init` — design the brand by argument

An adversarial interview producing the contract and the token values it decides. Follow
`references/interview-guide.md` phase by phase. It is the orchestrator for this mode; this
section covers only what surrounds it.

**Before the interview:**

1. Run `extract` if the company has any web presence at all, even a landing page. Something
   observed beats something imagined, and the extraction is the interview's opening position.
2. Pre-fill every answer the repo already holds. `company_specification.md` gives the ICP, the
   differentiation and the proof. `strategy.md` gives the category, the positioning and the message
   house. The user should never be asked a question this repo can answer: asking one wastes the
   attention needed for the questions only they can answer.
3. Copy `references/brand-kit-spec-template.md` into `research/<slug>/brand-kit/brand-contract.md`.

**During:** the interview is adversarial by design and the user decides. Argue first, concede when
they hold. Every decision lands in this session's record at
`research/<slug>/brand-kit/interviews/<date>.md` with what was recommended, what was chosen and why,
and the value it produced lands in the section that carries it. A record where every recommendation
was accepted means the interview was too soft, and saying so at the end is part of the job.

**After:** the closing sequence in the guide. Write the contract in full, delete every remaining
`<!-- guidance -->` comment, run `contrast.py --strict` and paste its output in, then three closing
gates, then generate `brand-kit.json` and show the user this session's interview record and the
open-decisions list before anything else.

**Gate 1, the token contract is complete.** Every required row of `design-system.md` §1 carries a
value in `website/src/app/globals.css`, every advised row is filled or declined in writing, and all
eight type roles are defined. A blank row is a decision `website-builder` will otherwise take by
hand, per file, differently each time. `design-check` fails the build on an undefined contract
token, so a hole found here costs a question and a hole found later costs a rebuild. Write the
values into `globals.css` itself: it is the contract, and a value written only into a document is a
value nothing enforces.

**Gate 2, the lexicon is complete.** §2.3 carries every term `strategy.md`'s Messaging section
"Terms we own" decided, with its variants column filled, and every retired row that is a term rather
than a claim; §2.4 carries the reader's nouns or says in writing that there are none. The owned
terms are carried down from the strategy; **the refused list is decided here**. Both tables project
into `brand-kit.json` `voice.lexicon`, which is what `gtm.py verify` reads: a term missing here is a
term nothing can enforce, and the failure that follows is not a build error but four paraphrases of
the same idea shipping across four pieces over six months.

**Gate 3, the divergence check.** The contract pins the documents it was derived from in its
frontmatter (`strategy_ref`, `spec_ref`), and `gtm.py verify` warns when a pin no longer matches.
Re-pin every ref this session moved past, and name a `strategy` session as the next step for any
committed claim this room found it cannot render. A brand kit that is internally perfect and two
versions behind the strategy is the failure mode.

**Re-running `init` against an existing contract is a revisit, not a rebuild** — the same doctrine
`company-spec` follows: debated forward, never regenerated, over a short ranked agenda instead of a
section-by-section rebuild.

**Build the agenda.** Not every section: two to five live issues, ranked by what it costs to be
wrong about them, drawn from what actually moved since the contract's `last_reviewed` — a
`site-read` drift from what the contract claims the voice sounds like, a `strategy.md` Messaging or
positioning change the lexicon or refused list has not caught up with, an unresolved open-decisions
row, a `contrast.py --strict` failure, a `design-check` warning against a token this contract
defines. A section nothing has disturbed does not appear.

One plain-language line each, most expensive to be wrong about first, then open item 1 and stop:

```
Here is what's live this session, most expensive to be wrong about first:

1. <the issue, in a sentence a stranger would follow>
2. <...>

Starting with the first unless you want a different order.
```

**If nothing is live, say so and close**: tell the user the contract still holds and stop, rather
than manufacturing a debate to justify the session.

**Run the conversation one issue at a time.** Each turn has four parts, then stops and waits:

1. **What's at stake**: what `website-builder` would build to, or what a reader would hear, if this
   claim stays wrong.
2. **What the contract currently says**, stated in full, in plain language. Never by section
   number: "the contract says our tone is confident but never clinical" — never "§2.3 already
   covers this."
3. **The strongest case that it is wrong or stale**: a `site-read` drift, a `strategy.md` change,
   a contrast failure, a competitor's visual move the interview never priced in.
4. **A recommendation and one question.** Then wait.

No turn opens a second issue, and the session ends when the user says it ends, not when the agenda
is exhausted. **Before it closes, sweep the agenda**: anything not reached, or raised but not
settled, becomes or stays an open-decisions row with what would settle it. Bump the version only
for what the session actually decided.

---

## Mode `import` — start from a site that already exists

Two sources, one destination. Both produce the same contract, and both finish with the same
interview, because neither source carries intent.

| Source | Gives you | Does not give you |
|---|---|---|
| `import <git-url>` | Token names and their roles, component structure, exact section order, the copy as written, the dependency set | Why any of it was chosen |
| `import <website-url>` | Rendered values, structure, copy | Token names, component provenance, anything below the surface |

A URL import therefore produces more `[OPEN DECISION]` markers and a longer interview than a git
import. Say so up front so the length is expected.

### `import <website-url>`

Read-only. It writes specifications and **never touches `website/`**. If the user wants that site's
code as the company's site, they need its repository, and that is the git path.

1. `extract --structure --max-pages 12` against the URL.
2. Build the first draft of `brand-contract.md` from the palette, fonts and voice descriptors in
   `extraction.md`. Every extracted colour needs a role assigned before it is a palette, and the
   extraction cannot assign one. Those are interview questions.
3. Keep `live-site-manifest.json` as evidence of how the reference site is organised, and hand it to
   the `website-builder` session that rebuilds ours. It is not a document this skill maintains: this
   skill decides how the site sounds and looks, never what is on a page.
4. Run the interview from `references/interview-guide.md`, skipping what the extraction settled and
   spending the time on what it could not: roles, intent, the motion budget, and the voice.

### `import <git-url>`

Clones the repository into `website/` as the company's site, then specifies it.

**Preflight, in this order, before any clone:**

1. **Hard-stop on a dirty tree.** If `git status --porcelain -- website/` is non-empty, stop:
   *"`website/` has uncommitted changes. Commit or stash them first: importing would destroy work
   that is not in history."* No override.
2. **Public HTTPS only in v1.** No SSH remotes, no credential prompts, no `--branch` or
   subdirectory selection. If the URL is not an HTTPS URL that clones without authentication, say
   so and stop.
3. **If `website/` already exists, get explicit confirmation.** Show what is there (route count,
   last commit touching it) and ask in plain terms: this deletes the current site and replaces it
   with the imported one, and both specifications get rewritten to describe the new site. Proceed
   only on an unambiguous yes. Not "sounds good" to a different question.

**The import:**

```bash
git clone --depth 1 "<https url>" <tmpdir>
rm -rf <tmpdir>/.git                  # the imported code joins this repo's history, not its own

# only after the confirmation above, and only if website/ exists:
git rm -r website || rm -rf website   # tracked: git removes index and tree. untracked: plain rm
mv <tmpdir> website
```

Removing a tracked `website/` through `git rm` is what keeps it recoverable: the deletion becomes a
commit, and the previous site stays in history. An untracked `website/` was never in history and
plain `rm` is all there is, which is worth telling the user before they confirm. Never `git
checkout` to undo any of this: the working tree is shared with the dashboard sync and the operator's
own session.

**Then specify what was imported.** Run `gtm.py site-read --site website` to read what the imported
site says at zero model cost, and build the contract draft from it exactly as the URL path does,
with two additions the code makes possible: token names and roles come from `app/globals.css`'s
`@theme` block rather than being inferred from rendered values, and component provenance comes from
`components.json` and the dependency set. A comment in the code recording what someone once intended
is not a decision to adopt: the code records what was true at the time, and a marker left from a
reversed decision will otherwise be read back in as a requirement. Record the stack as it is, then
compare it against `v0-method.md` §3 and name every divergence as an open decision rather than
silently upgrading it.

**Finally, the interview.** Same guide, same adversarial posture. Inherited decisions get argued
exactly as proposed ones do. A colour that exists because a previous developer liked it is not a
decision, and this is where it either earns a role or leaves the palette.

**On completion**, hand off: the site is in `website/`, the contract describes how it should sound
and look, and `website-builder` takes it from there. Do not run a build, a dev server or a deploy
as part of the import.

---

## Mode `reference` — a site we admire and do not own

`import` means "this becomes my site." `reference` means "this informs my site." The two are one
question apart and the cost of confusing them is the whole site, so the mode says the difference
out loud before it does anything: a reference is read, argued with, and left where it is.

Use it when the user points at a design they like. The output is a document that goes into the
interview, not a palette that goes into the CSS.

**Three constraints, and none of them has an override:**

1. **Never touches `website/`.** No clone is moved into place, at any point, for any reason. If a
   user wants the reference site to become theirs, that is `import` and it has its own confirmation.
2. **Never writes into `research/<slug>/brand-kit/` itself**, only into its `references/`
   subdirectory. Our palette, our contract and `brand-kit.json` describe *our* company, and another
   company's values written there become ours by accident.
3. **Never becomes a Source Ledger row.** A reference is taste, not market evidence. Nothing
   observed here is cited as `[S#]` anywhere, in this document or any other.

### R1 — capture

**A website URL.** The same script `extract` runs, capped lower: we want the vocabulary, not the
sitemap. **`--out` must point inside `references/`.** The script always writes a file called
`brand-kit.json`, so an `--out` of `research/<slug>/brand-kit` would overwrite our own projection
with another company's palette, and the control panel reads that exact path.

```bash
uv run .cline/skills/brand-kit/extract_brand.py \
  --url "<reference url>" --slug "<slug>" --out "research/<slug>/brand-kit/references/<name>" \
  --structure --max-pages 6
```

**A git URL.** Shallow-clone to a temporary directory, read **only the website directory**, and
delete the clone:

```bash
git clone --depth 1 "<https url>" <tmpdir>
uv run .cline/shared/scripts/gtm.py site-read --site <tmpdir>/website
rm -rf <tmpdir>
```

The rest of the repository is never read. A repo can hold anything, and none of it says what the
buttons look like. `site-read` accepts a path outside the repo, which is what makes the temporary
directory usable and keeps the clone out of the working tree. Default to `website/`; if there is no
such directory, ask which one holds the web app rather than guessing or widening the read. Public
HTTPS only, as in `import`.

Both paths keep bulk I/O in the scripts, per the project's first invariant. The digest enters
context; the bytes do not.

### R2 — the analysis

Write `research/<slug>/brand-kit/references/<name>.md`. Three lists, all three mandatory:

| List | Every row states |
|---|---|
| Carry across | the idea, what in the capture evidences it, **the contract token or type role it lands on**, and why it suits our reader |
| Change | what the reference does, what we do instead, and the `strategy.md` or spec line that decides it |
| Cannot extract | the spacing ramp, the type scale, motion, and whatever the fetch missed |

**An empty Change list means the analysis failed, and it is rejected and rerun.** This is the
too-soft-interview rule in another costume: a reference we agree with on every axis was not read,
it was admired. The reference sells a different product to a different reader, and the places that
matters are the finding.

**The contract-token column is what stops this becoming a rename.** Every real site uses its own
variable names, never ours. A row that says "carry `--brand-navy`" carries a foreign name into our
CSS and produces exactly the `ramp-shadowed` and `contract-missing` defects `design-check` exists
to catch. A row that says "the reference leads with a near-black surface behind the claim; that
lands on `--color-surface-contrast`" carries a decision about role, which is the only thing that
survives the move.

**Cannot extract is not an apology.** Under "Known gaps" below, this skill already refuses to
extract type and spacing scales, because real-site CSS is too fragmented across component scopes,
breakpoints and minified bundles for a regex to recover a ramp. That refusal is what structurally
keeps a reference from turning into a clone: the scale is always decided in the interview. Say so
in the document. A reference supplies a vocabulary; it does not supply a copy of somebody's
distinctive product, and the parts of it that are distinctive are theirs.

### R3 — into the interview

Reference documents are pre-filled input to `interview-guide.md` Phase A5, which already handles
competing references and already requires that when two pull in opposite directions, one is named
as losing. No new phase, and no separate approval step: the carry rows are argued in A5 like every
other proposal, and the ones that lose are logged as decisions.

Run this mode on the same model `init` and `import` want. The carry/change split is an argument,
and a cheap model agrees.

---

## Records, and rendering the contract

`brand-contract.md` §2 (voice) and §5 (visual direction) are the two halves this skill argues over,
and from 2026-09-27 they are rendered from decision records rather than edited in place. One file
per decision under `research/<slug>/brand-kit/decisions/<id>.md`, the format in that directory's
`README.md`: `id`, `section` (the `##` number, `2.1` through `5.8`), `status`, `supersedes`, `date`
and `anchor`, a short verbatim phrase the rendered section must contain. A record is never edited
after the session that wrote it; a changed decision is a new record and the old one flips to
`superseded`.

The reason is the one the strategy skill already carries: a document edited in place grows by one
paragraph per session forever, because each session adds its argument and none removes the last
one's. A document rendered from records is the size of its live decisions.

1. **Write or supersede a record for every voice or visual decision the interview settled.** The
   interview record under `brand-kit/interviews/<date>.md` keeps what was recommended and what was
   chosen; the decision record keeps only what now holds.
2. **Render each capped section from its active records.** Write the decision and the rule that
   makes it enforceable. The rationale, the options rejected and the history sit in the record.
3. **Stay inside the section caps.** `uv run .cline/shared/scripts/gtm.py records --doc brand`
   prints prose words against the cap for all twelve capped sections.
   Over a cap, `--demote <id>` moves the least load-bearing decision to `background`, which drops
   it from the render and keeps it on disk; `--promote <id>` is the inverse. Say which one and why.
   Never shave words to fit, and never reword a sentence to say the same thing shorter: that is the
   failure this design retires.
4. **A section with no records stays exactly as it is written.** The directory starts empty and that
   is correct: the caps hold against the existing text from day one, and a section earns a record
   the first time a session argues about it. Nothing backfills records for text nobody is changing.

`verify --file research/<slug>/brand-kit/brand-contract.md` warns on a section over its cap, on an
active record whose anchor is missing from the render, and on a superseded one still present. The
caps are not a judgment about the right length: each was set at that section's own word count on
2026-09-27, rounded up to the next fifty. They are a ratchet against drift, not a target.

A prose cap cannot bind a table, and in the instance that set these caps two of the twelve capped
sections carried more table than prose: §2.3 and §2.4, the lexicon and the register. `records --doc
brand` names each such section with its table word count, and lists every heading no cap watches at
all, which in that instance was `# 8. Open decisions` at 262 prose and 389 table words. The caps are
keyed by the `##` number, so a contract that numbers its sections differently matches none of them
and reports nothing over cap: read that list before trusting a clean run.

## Known gaps (read before running against an unfamiliar site)

- **Scraper-blocking sites.** Some hosts return 403 or redirect-loop `httpx`. Expect zero extraction
  from bot-defended marketing sites, degrade with a warning, and never fabricate a fallback palette.
- **JS-rendered sites.** `httpx` fetches server HTML only, with no headless browser. A client-side
  SPA with CSS-in-JS yields a legitimately empty extraction and an empty structure manifest. This is
  a ceiling of the approach, not a bug. When it happens, say so and fall back to the interview.
- **SVG logos with no explicit fill** (`fill="currentColor"`, external classes) sample zero colours.
- **Ambiguous logo candidates.** Header mark, favicon and `og:image` often disagree, especially with
  a dark-mode variant or a social crop. Every candidate is downloaded and kept; only the top-scored
  is `primary`.
- **Favicon-only fallback.** A site with no header logo and no `og:image` leaves a 32×32 icon as
  primary, too small to sample reliably. Flagged in `logo.warnings`.
- **Type and spacing scales are never extracted.** The typography pass finds `font-family` names and
  nothing else: real-site CSS is too fragmented across component scopes, breakpoints and minified
  bundles for a regex to recover a numeric ramp. A scale is always a decision made in the interview,
  recorded as one, and never described as extracted.
- **Structure crawl is capped** at `--max-pages` (default 12) and skips non-HTML routes. A large
  site's long tail is deliberately out of scope: a specification for 200 blog posts is a template
  decision, not 200 section lists.
- **Voice depends on a harvest cache.** With none for the domain, say so rather than skipping the
  voice section silently.

## Reporting back

For `extract`: logo pick and alternate count, palette size and how many independent sources
corroborate the top entries, fonts or "none found", pages analysed and quote count for voice, route
count for structure. Name every degraded capability. State that the snapshot refreshes in place.

For `reference`: the three list lengths, then the carry rows that have no contract token to land
on, because those are the ones that will get renamed into the CSS if nobody catches them. Say
plainly that `website/` was not touched and no source ledger row was added.

For `init` and `import`: this session's interview record first, with the count of decisions where the
recommendation lost, then the open decisions and which of them block a build, then any claim the
contract found it cannot render honestly, then the file paths. Close with the one thing
that most needs a human: usually a logo that needs a designer and a trademark search, or a claim
with no artifact behind it.
