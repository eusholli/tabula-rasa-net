---
name: brand-kit
description: "Own the company's brand and site-design specifications. Use when the user asks for a brand kit, style guide, design system, colour or contrast work, site structure, a design they like copied or drawn on, or a specification for website-builder to build from. Four modes. `extract` pulls visual identity (logo, palette, typography, voice, live-site structure) off the company's current website into evidence. `init` runs an adversarial interview and writes the two specifications a website is built from: brand-kit.md (positioning, voice, colour, type, visual direction, components) and site-design.md (sitemap, section lists, wireframes, copy, motion budget). `import` does the same from an existing site, given a git URL (the repo becomes website/) or a website URL (read-only). `reference` reads a site the user admires but does not own. DO NOT USE FOR: building or changing the site itself (website-builder), or positioning and messaging decisions (strategy)."
compatibility: "Requires uv (Python 3.11+) and outbound network access to the target website. `init` and `import` are long adversarial interviews: run them on Opus at high effort. `import <git-url>` additionally requires git and a clean website/ working tree."
metadata:
  author: eusholli
  version: "2.2.0"
---

# brand-kit

Owns two documents. Everything else this skill produces exists to serve them.

| File | What it decides |
|---|---|
| `research/<slug>/brand-kit/brand-kit.md` | Positioning and messaging, voice, colour, type, visual direction, component styles, logo directions |
| `research/<slug>/brand-kit/site-design.md` | Sitemap, per-page section lists, wireframes, fold discipline, exact copy, motion budget, build notes |

**`site-design.md` is the only place a page string, a route, a slug, a page title or a navigation
item is written down.** Not `brand-kit.md`, which argues the headline in §1.2 and then points at
`site-design.md` §2.4 for the string itself, and not `strategy.md`, which holds claims and the
constraints a rendering must satisfy and deliberately holds no copy at all. This is narrower than it
sounds and it is load-bearing: a string in two documents gets revised in one of them, and a string in
`strategy.md` turns every later wording change into a positioning question, because `strategy.md`
sits at the top of the precedence chain. If an interview in this room finds page copy sitting in
`strategy.md`, that is drift to be removed in a `strategy` session, not a decision to distil. The
reasoning is `.cline/shared/references/reconcile-queue.md` and `.clinerules/02-website.md` rule 3.

**What the two documents hold, and what they do not.** Decisions and open decisions, and nothing
else. A value lives in the section that carries it. A question nobody has answered yet lives in §8 of
`brand-kit.md` or §9 of `site-design.md` with the cost of each option, and work owed to the engine
lives in the owed-upstream table in the same place. The argument behind a decision never lives in
either document: each session writes its own record to
`research/<slug>/brand-kit/interviews/<date>.md`, which is where what was recommended, what was
chosen and why is kept, and it is the only place the interview's adversarialism is visible. The
record up to 2026-09-14 is frozen verbatim in `decision-log-archive.md` and
`site-design-archive.md` beside the specifications: unmaintained, and read by nothing.

`website-builder` reads both and builds what they say. v0's own guidance is that a generated design
brief must be followed rather than reinterpreted, so these two documents are that brief, authored
deliberately instead of accepted from a generator. See
`.cline/skills/website-builder/references/v0-method.md`.

Supporting artifacts in the same directory:

| File | Written by | Role |
|---|---|---|
| `brand-kit.json` | model, from the finished specs | Projection of the specs for machine readers (the control panel reads it). Never hand-authored ahead of the specs, never the place a decision is made first |
| `palette.json` | model | Input to `contrast.py`. Every ratio in `brand-kit.md` §3 comes out of that script |
| `extraction.md` | `extract` mode | What was observed on the live site, as opposed to decided. Lands in `brand-kit.md` §9 |
| `live-site-manifest.json` | `extract --structure` | Every route, heading, CTA string and landmark on the current site |
| `assets/` | `extract_brand.py` | Downloaded logo candidates |

---

## Phase 0 — Preflight (every mode)

**1. Pick the mode.** From what the user asked for:

| The user said | Mode |
|---|---|
| "brand kit", "extract our colours", "what fonts does the site use", "refresh the snapshot" | `extract` |
| "design a brand", "we need a site spec", "start from scratch", "interview me" | `init` |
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
- Where `brand-kit.md` and `strategy.md` disagree, `strategy.md` wins and this document gets
  corrected. Never the reverse. Until 2026-09-14 this room could reopen a committed strategy
  decision when its own falsifier had fired; that mechanism is gone, because a brand session has no
  authority over what the company claims and a reopen clause is that authority wearing a procedure.
  When a render exposes a contradiction between a committed claim and what the page can actually
  say, do not change the claim and do not patch the page:
  1. Say it out loud before the user chooses, naming the claim and what the render showed.
  2. Leave the page as it is, so nothing ships on a decision the strategy may be about to change.
  3. Write a row in `research/<slug>/reconcile.md` naming `strategy.md` as the document owing the
     edit (`.cline/shared/references/reconcile-queue.md`), and name a `strategy` session as the next
     step. The user decides in a room that has authority over the claim.
- **Read the reconcile queue** before the interview starts, if `research/<slug>/reconcile.md`
  exists. A row naming `brand-kit.md` or `site-design.md` in its "owing" column is an edit these
  documents owe because the strategy or the spec moved. Clear or decline each one with its date
  during the closing sequence.

**3a. Load the design references, for `init`, `import` and `reference`.** Two files, both in
`.cline/shared/references/`, both read before the interview starts rather than looked up during it:

- **`design-craft.md`** is the judgment layer: how to frame a reader's job, choose a composition,
  map geometry before reaching for components, own gaps, and hold evidence to a standard. Its §8 is
  the twenty-five named reflexes that become this company's default deny-list, so §5.3 of the site
  design spec collects only the delta.
- **`design-system.md`** is the token contract and the primitive vocabulary. It fixes the semantic
  token names every company shares, and this interview's job is to decide what they point at here.
  Phase D writes the type half, Phase K writes the rest.

Precedence is unchanged and worth stating out loud, because it is the one thing an interview gets
backwards: this company's decisions win on every **value**, and `design-craft.md` is a floor on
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
not a mood. Quotes stay verbatim, dashes and all.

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

**A legacy `brand-kit.md` from before v2.** Older runs of this skill wrote their extraction report
to `brand-kit.md`, which is now the specification's name. If that file exists and contains an
extraction report rather than a specification (no `document: brand-kit` frontmatter), do not
overwrite it. Rename it to `extraction.md`, tell the user you did, and carry its content into
`brand-kit.md` §9 when `init` or `import` next runs.

---

## Mode `init` — design the brand by argument

An adversarial interview producing both specifications. Follow
`references/interview-guide.md` phase by phase. It is the orchestrator for this mode; this
section covers only what surrounds it.

**Before the interview:**

1. Run `extract` if the company has any web presence at all, even a landing page. Something
   observed beats something imagined, and the extraction is the interview's opening position.
2. Pre-fill every answer the repo already holds. `company_specification.md` gives the ICP, the
   differentiation and the proof. `strategy.md` gives the category, the positioning and the message
   house. The user should never be asked a question this repo can answer: asking one wastes the
   attention needed for the questions only they can answer.
3. Copy `references/brand-kit-spec-template.md` and `references/site-design-spec-template.md` into
   `research/<slug>/brand-kit/` under their final names.

**During:** the interview is adversarial by design and the user decides. Argue first, concede when
they hold. Every decision lands in this session's record at
`research/<slug>/brand-kit/interviews/<date>.md` with what was recommended, what was chosen and why,
and the value it produced lands in the section that carries it. A record where every recommendation
was accepted means the interview was too soft, and saying so at the end is part of the job.

**After:** the closing sequence in the guide. Write both documents in full, delete every remaining
`<!-- guidance -->` comment, run `contrast.py --strict` and paste its output into §3, **check the
token contract is complete**, **check the lexicon is complete**, **run the divergence check**,
generate `brand-kit.json` from the finished specifications, and show the user this session's
interview record and the open-decisions list before anything else.

The divergence check is the interview's third closing gate, beside the contrast run and the two
contract checks, and it is the one this skill went longest without. Both specifications pin the
documents they were derived from in their frontmatter (`strategy_ref`, `spec_ref`,
`brand_kit_ref`), and `gtm.py verify` warns when a pin no longer matches. So: re-pin every ref
this session moved past, open a `research/<slug>/reconcile.md` row for every edit left owing, and
name a `strategy` session as the next step for any committed claim this room found it cannot
render. A brand kit that is internally perfect and two versions behind the strategy is
the failure mode, and until this gate existed nothing could see it.

**This room does not reopen a strategy decision, and the divergence check is where that is
enforced.** Since 2026-09-14 a brand session has no authority over what the company claims: it
cannot amend `strategy.md`, and its own falsifiers firing does not license an exception. A
render that exposes a contradiction between a committed claim and what a page can honestly say is
a finding, and findings become rows, not edits. What the check produces, in order: the re-pins,
then the rows, then the name of the session that owns each claim. Anything else written here about
how a decision changed is history, and history belongs in `research/<slug>/brand-kit/`, not in the
specifications a build reads.

The contract check is the interview's second closing gate and sits beside the contrast run. Every
required row of `brand-kit.md` §6.10 and `site-design.md` §7 carries a value, every advised row is
filled or declined in writing, and §4.2 carries all eight type roles. This is where the interview's
decisions become something the build can read: a blank row here is a decision `website-builder`
will otherwise take by hand, per file, differently each time, which is the failure the contract
exists to close. `design-check` fails the build on an undefined contract token, so a hole found
here costs a question and a hole found later costs a rebuild.

The lexicon check is the same gate applied to language. §2.3 carries every term `strategy.md`'s
Messaging section "Terms we own" decided, with its variants column filled, and every retired row that is a term
rather than a claim; §2.4 carries the reader's nouns or says in writing that there are none. The
owned terms are carried down from the strategy; **the refused list is decided here**, because
`strategy.md` records what we say and no longer narrates the vocabulary it retired (2026-09-14).
Both tables project into `brand-kit.json` `voice.lexicon`, which is what `gtm.py verify` reads: a term
missing here is a term nothing can enforce, and the failure that follows is not a build error but
four paraphrases of the same idea shipping across four pieces over six months. Colour and type have
had a contract for a while. This is language's.

**Re-running `init` against existing specifications is a revisit, not a rebuild.** Read what is
there, argue the sections that have gone stale or that new evidence contradicts, and bump the
version. The same doctrine `company-spec` follows: these documents are debated forward, never
regenerated.

---

## Mode `import` — start from a site that already exists

Two sources, one destination. Both produce the same pair of specifications, and both finish with
the same interview, because neither source carries intent.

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
2. Build the first draft of `site-design.md` from `live-site-manifest.json`: routes become the
   sitemap, heading outlines become section lists, the extracted headings and CTA strings become the
   copy tables verbatim. Where a section's purpose is not obvious from its headings, mark it
   `[OPEN DECISION]` rather than inventing a rationale.
3. Build the first draft of `brand-kit.md` from the palette, fonts and voice descriptors. Every
   extracted colour needs a role assigned before it is a palette, and the extraction cannot assign
   one. Those are interview questions.
4. Run the interview from `references/interview-guide.md`, skipping what the extraction settled and
   spending the time on what it could not: roles, intent, the fold, the motion budget, and every
   claim's proof.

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

**Then specify what was imported.** Run `gtm.py site-audit --site website --inventory` to read the
site's real structure at zero model cost, and build both specification drafts from it exactly as the
URL path does, with three additions the code makes possible: token names and roles come from
`app/globals.css`'s `@theme` block rather than being inferred from rendered values, component
provenance comes from `components.json` and the dependency set, and the inventory's **intent
markers** carry the only rationale a build has. A marker naming a component belongs in
`site-design.md` §5.4 as planned-not-built. A marker that contradicts either specification is a
finding for `research/<slug>/reconcile.md`, never a fact to adopt: the code records what someone
intended at the time, the
specification records what was decided since, and a marker left from a reversed decision will
otherwise be read back in as a requirement. Record the stack as it is, then
compare it against `v0-method.md` §3 and name every divergence as an open decision rather than
silently upgrading it.

**Finally, the interview.** Same guide, same adversarial posture. Inherited decisions get argued
exactly as proposed ones do. A colour that exists because a previous developer liked it is not a
decision, and this is where it either earns a role or leaves the palette.

**On completion**, write the manifest and hand off: the site is in `website/`, both specifications
describe it, and `website-builder` takes it from there. Do not run a build, a dev server or a deploy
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
2. **Never passes `--write` to `site-audit`.** That flag writes
   `research/<slug>/website/site-manifest.json`, which is the baseline recording that our
   specifications describe *our* site. A reference written there tells the next audit that another
   company's site is ours.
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
uv run .cline/shared/scripts/gtm.py site-audit --site <tmpdir>/website --inventory
rm -rf <tmpdir>
```

The rest of the repository is never read. A repo can hold anything, and none of it says what the
buttons look like. `site-audit` accepts a path outside the repo, which is what makes the temporary
directory usable and keeps the clone out of the working tree. Default to `website/`; if there is no such directory, ask which one holds the web
app rather than guessing or widening the read. Public HTTPS only, as in `import`.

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
recommendation lost, then the open decisions and which of them block a build, then the proof gaps
written to `research/<slug>/website/proof-points.md`, then the file paths. Close with the one thing
that most needs a human: usually a logo that needs a designer and a trademark search, or a claim
with no artifact behind it.
