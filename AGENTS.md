# AGENTS.md, the one always-on file

Every client reads this file and nothing else by default. Cline reads it natively, Claude Code
through `CLAUDE.md`, which is a single `@AGENTS.md` import, and Codex because it is the only
instruction file Codex reads at all. The rules are here rather than behind a pointer: a rule a
client never loads is not a rule, and Codex loaded none of them while they sat in `.clinerules/`.

Two rule files stay scoped and load on demand. Read `.clinerules/02-website.md` before touching
`website/`, and `.clinerules/04-control-panel.md` before touching `control-panel/`. The website
rules bind only site work, the control-panel rules only that app, and paying their context cost in
every session buys nothing.

## What this repo is

`mkt-agents` is not an application. It is a **host for twenty-four manually-invoked skills that share
one engine**, built permanently around a single focus company. Each skill's `SKILL.md` is the
canonical detail; `.cline/skills/README.md` is the roster of what each one owns and where its
output lands, read when you need to pick a skill rather than in every session.

The company's website is its **statement of record**. It is what every reader and every crawler
understands about the company, so it is the thing that gets iterated on, and a document that
disagrees with what it says is the document that gets corrected. `strategy.md` is not one of those:
it holds the one story and the buyers that every channel executes, and the site is one execution, so
only a page leaving its claims, pillars, terms or buyers sends a question back.
`.clinerules/02-website.md` holds that rule and the four beside it.

There is no build, no test suite and no linter — except inside `website/` and `control-panel/`,
the two Next.js/TypeScript codebases this repo hosts. Everywhere else `.cline/shared/scripts/gtm.py`
does nearly all the work, and nine skills ship scripts of their own beside it:
`content-interviewer/interview.py`, `geo-audit/run_audit.py`, `brand-kit/extract_brand.py`, `brand-kit/contrast.py`,
`client-update/render_email.py`, `video/review_film.py`, `video/final_render.py` and
`video/blender_kit.py`, which runs inside Blender, `site-ops/site_ops.py`, `social-ops/social_ops.py`, `lifecycle/lifecycle.py` and `paid-media/paid_media.py`.

**One doctrine binds every skill that writes a document or a page: the user decides.** A request is
the approval, and a session raises a concern in one line and carries on rather than gating on it.
It is stated in full in `.clinerules/02-website.md` for the site and in each skill for its own
document. `content-review` and `website-review` report and commit; neither approves.

**What a session finds out of date, it fixes there.** A stale pin, a retired figure, a document
behind the one it derives from: the session that finds it fixes it, loading the owning skill's
`SKILL.md` for the rules over that file, or raises the concern with the user then and there. It
waits for another session only when the user chooses to defer it. Owning a document means its
rules, not a monopoly on edits.

## Commands

Everything runs through one CLI, shared across the skills. `uv` auto-installs deps from PEP 723
inline metadata — no venv, no `pip install`, no `requirements.txt`.

```bash
G=".cline/shared/scripts/gtm.py"

uv run $G validate                            # parse company_specification.md -> work/facts.json, list gaps
uv run $G spec --sections 4 7                 # print exact spec sections instead of reading the whole file
uv run $G discover --limit 20                 # rank competitor domains (needs a search key)
uv run $G harvest --pages 10 --competitors 8  # fetch + extract + cache; prints the digest
uv run $G voices                              # mine HN (no key) + Reddit for buyer language
uv run $G verify --links                      # THE GATE. exits 1 on failure. --links checks every URL
uv run $G migrate                             # idempotent housekeeping for a pre-day-1000 spec (dry-run; --apply writes)
uv run $G diff                                # which cached pages changed since the last harvest
uv run $G blocked                             # URLs no fetch could complete, grouped by host
uv run $G changes --path website              # bounded digest of uncommitted changes (review skills)
uv run $G records --doc brand                 # the records tier for brand and cmo: caps, new, demote
uv run $G market-map --check                  # every followed company placed against strategy.md
uv run $G recall pricing procurement          # lens-ranked search across every artifact, by precedence
uv run $G funnel --write                      # counts by owner: site, social, email, paid, pipeline
uv run $G claims-sweep                        # live lines still carrying a figure strategy.md retired
uv run $G render-refs strategy.md             # write the reader copy; --refs S1 S2 names them in chat
uv run $G site-read --site website            # what the site says in public, ~3KB (--json, --write-llms)
uv run $G site-sync                           # clone or update a site_repo site into website/, read-only
uv run $G design-check --site website         # THE SECOND GATE. exits 1 when the build left the vocabulary
uv run $G seo-check --site website            # THE THIRD GATE. exits 1 when a link or index entry leads nowhere
uv run $G memory-check                        # THE FOURTH GATE. exits 1 when memory/ drifts from what reads it
uv run $G keys-check                          # each .env credential ok/missing/invalid; free calls, no values
uv run $G site-audit --domain example.org     # any live site, by URL: page rules, AI crawlers, schema, thin pages
uv run $G keywords --from strategy            # volume and difficulty (DataForSEO keys; n/a without, never guessed)
uv run $G deep-research "<brief>" --expect 6  # deep-research: PLAN ONLY. prints the prompt, spends nothing
uv run $G deep-research "<brief>" --go        # deep-research: dispatch, poll, corroborate every URL it returns
uv run $G ledger-add <wiki-page|url>          # add a Source (or --assumption) Ledger row, deduped; prints the ID
uv run $G init                                # scaffold company_specification.md (company-spec bootstrap only)
uv run $G wiki-find "verification gate"       # wiki: lens-ranked search across every page
```

Nine more subcommands belong to the wiki alone and are listed in `wiki/SKILL.md`, among them
`x-list`, the one command that writes to X. Nine belong to `outbound` and are listed there and in
`.cline/shared/references/gtm-os.md`, among them `score-serve`, the one live endpoint. That is
forty-six in all, plus `strategy-records`, retired with strategy's records on 2026-11-09.
`spec`, `site-read`, `wiki-find` and `recall` exist so a skill can pull the one section, page or
digest it needs instead of reading a whole document into context, which is invariant 1 applied to
this repo's own files rather than to the web. `spec --sections` takes `--file <doc>`, so it prints
`strategy.md`'s sections too, and `--frontmatter` carries the slug a skill keys its output on. `recall`'s ranking and what it skips are
`.cline/shared/references/recall.md`.

`verify` defaults to `company_specification.md`; `verify --file <path>` checks a specific document.

The two site gates are per-company, because each reads what this company already decided.
`design-check` reads the token contract in `website/src/app/globals.css` and the four structural
rules in `site-architecture.md`, and fails where the source reached past them. `seo-check` stands
to what the site *publishes*: a nav link, sitemap entry or llms.txt line into a page that does not
exist, a rendered sentence reporting on our own status. What is in the source ships; an unfinished
page stays on a branch. Both live in
`.cline/shared/references/`, beside the judgment no check can reach (`design-floor.md`).

## Architecture — the two invariants

Both exist for a reason. Undoing either quietly destroys the point of the tool.

### 1. Bulk I/O lives in `gtm.py`, never in the model's context

Fetching dozens of competitor pages with a web fetch tool costs 200K+ tokens *and* runs a
summarisation model pass per page. `gtm.py` fetches with `httpx` + `trafilatura`, content-hashes,
and caches to `research/.cache/pages/<hash>.json` at **zero model-token cost**, then prints a
bounded digest. This cache is shared across all skills and across every future run — it is keyed by
content hash, not by which skill triggered the fetch.

**Read the digest. Do not re-fetch what is already cached** — `grep` the cache when a section needs
a specific detail. Measured on the first harvest run: 76 pages, ~61.7K raw tokens on disk, ~2.6K
into context (23.7x). Content-hashing makes a refresh nearly free: `diff` names the pages that
actually changed. Reach for web search or fetch tools only for what the scripts cannot reach — a
paywalled analyst note, a trade-press account of a customer win, or video and audio, which harvest
cannot ingest.

### 2. `verify` is a hard gate, not a lint

It exits non-zero and must not be routed around. Prompting a model to "be rigorous" does not produce
rigour; a failing check does. At a glance, it fails or warns on: an untagged statistic, a dangling
citation, a hole in a numbered section sequence, an Execution Plan with no kill criteria, an
unfilled Risks section, slop vocabulary, style violations (em dashes, gated AI-tell phrases), a
refused lexicon term, a stale cross-document pin, and (with `--links`) a dead source URL. A document
declaring `audience: external` is additionally held to a reader's terms. The full mechanics are
`.cline/shared/references/verify-rules.md`.

## Where the artifacts land

`.cline/shared/references/data-flow.md` has the tree, what writes each path, and the two couplings
that will bite you: every citation resolves against a Source Ledger, and the documents sit in a
precedence order that the website now sits above. Load it when you need to know where something
goes; it is not needed to do the work in front of you.

## Writing a document

Each skill's `SKILL.md` is the phase-by-phase orchestrator; `.cline/shared/references/*.md` are
loaded on demand, and `evidence-rules.md` and `writing-style.md` apply to everything. Four
disciplines separate the work from expensive slop and an eager writer skips all four — concede
where a competitor is better, name the proof gap behind every claim, say who to refuse, and state
the result that would make you stop. They are `writing-style.md`, "The four that get skipped".

## Evidence rules (non-negotiable)

Three tags (`[S#]` sourced, `[Inferred]` reasoned, `[Assumption]` unvalidated), four source
tiers A-D (never cite Tier D), bottom-up TAM only, and the "silence is data" rule for an empty
channel — the full rules, non-negotiable and not restated here, are
`.cline/shared/references/evidence-rules.md`. An external research agent (the `deep-research`
skill) proposes findings; it never writes a Source Ledger row itself — `gtm.py` re-fetches and
quote-checks everything first, per `.cline/shared/references/deep-research.md`.
The two ledgers are shared registers: any skill writing a gated document adds the row it cites
with `gtm.py ledger-add`, in its own session, and never parks evidence for a `company-spec`
session, which owns the ledgers' hygiene rather than the right to append.

## Gotchas that have already cost time

1. **`verify`'s untagged-statistic check is per _physical line_, not per sentence.** A wrapped
   paragraph whose number lands on one line and whose `[S#]` lands on the next **fails**. Keep each
   number and its tag on the same line. Lines starting with `|`, `>`, `#` or ``` ``` ``` are skipped.
2. **No search API key? Do not use `harvest --urls`** — it lumps every page under a single
   `(explicit)` entity and you lose the per-competitor digest. Instead run the queries `discover`
   prints via a web search tool, then hand-write `research/<slug>/work/discover.json`:
   `{"candidates":[{"domain":"…","brand":"…","n":1,"queries":[],"titles":[]}]}`. `harvest
   --competitors N` reads it and keeps entities separate.
3. **The incumbents block scrapers.** Some vendors return HTTP 403, others 301-redirect, and apex
   domains may not resolve where `www.` does. Expect zero first-party harvest from the giants,
   source their dossiers from trade press, and **say so in the document** rather than papering over
   it. Every such fetch is recorded: `fetch_one` appends it to
   `research/<slug>/work/blocked.jsonl` and `uv run $G blocked` prints the queue grouped by host.
   `.cline/shared/references/blocked-surfaces.md` holds the per-surface detail.
4. **The harvest digest can surface false signals.** It once reported a competitor's "pricing" that
   was actually a customer's legacy maintenance cost quoted in a case study. Check the cache before
   repeating a number from the digest.
5. **A YAML-frontmatter document splits `verify`'s per-section labelling at the frontmatter
   boundary, and again at any bare `---` line in the body.** Harmless for the tagging check itself,
   but avoid bare `---` horizontal rules in section bodies — they fragment which `##` heading a
   problem gets attributed to in `verify`'s output.

## Keys

Every key lives in the repo-root `.env`. `gtm.py` and `run_audit.py` each load it in `main()` with
`override=False`, so a shell export beats the file and nothing needs sourcing before `uv run`. A
*new* standalone script copies that five-line loader rather than importing one. Every key's purpose
and its degrade behaviour are in `.env.example`, the source of truth: all keys are optional and all
degrade gracefully.

## Setting up a clone, and sending improvements back

This repo is the generic template, cloned once per managed company, its own `.gitignore` keeping
company data out of the template's history. The clone steps, the upstream-merge flow and the
conflict handling are in `README.md`, the source of truth for the lifecycle. Two guardrails are
restated here because both are easy to violate by accident:

- `CLAUDE.md`, `AGENTS.md`, `.claude/skills/`, `.claude/agents/` and `.agents/skills/` are force-added past a template
  `.gitignore` rule that would otherwise catch them. **Never untrack any of them to tidy up, and
  never add an ignore rule that would catch them** — a clone would silently lose every skill, or
  land with no rules at all, since `AGENTS.md` is where every client now reads them.
- To send a generic improvement made in a clone back to the template: **cherry-pick or format-patch
  the specific commits. Never merge or push an instance branch into the template**, whose history
  contains company data.

## Writing style — global prose rules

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

A second, argued here 2026-10-14. A `content-interviewer` piece (`voice: author`) is built from
its author's spoken words, and a model rewording them to pass a rule raises the model-written
share readers and AI detectors notice. So in those pieces a rule that would change the author's
wording becomes a flag the author resolves: say it again, cut it, or keep it. Kept terms are
listed in `author_exceptions:` and logged in Appendix A (`verify-rules.md`), and the Smart
Brevity labels are allowed where the author's profile uses them. Every other rule still applies.
One narrowing, argued here 2026-10-20: person and tense (`writing-style.md` rule 12) is applied as
an edit, because a pronoun swap moves few words, and it falls back to a flag whenever `mark` shows
the swap cost the sentence its own-words standing.

A third, argued here 2026-10-20. A blog post on screen is one long column, and readers skim it. So
the post file under `website/content/blog/` carries bold on the statements a skimmer must not miss
and one pull quote, chosen from the piece's own sentences and never reworded. The budget is in
`website-builder/references/blog.md`, "Emphasis"; `seo-check` warns past it, and the gated source
stays plain.

## Chat replies, and one formatting rule

Ignore all "line is too long" errors that are formatting.

Keep chat replies concise: no pleasantries, no restating the request, no recap endings. Plans,
analyses, debates, memory updates, and all file contents stay in full professional prose. This
instruction never overrides repo writing rules, brand voice, or `verify` requirements, and never
shortens anything written to a file. When the user asks for detail, give it in full.

These behaviours were Cline machine-global custom instructions until 2026-07-26 and moved into the
repo so a fresh clone on any machine reproduces the working system with no per-machine setup. They
no longer apply to other repos on this machine.

## Memory

Memory lives in `memory/` at the repo root: one fact per file, `MEMORY.md` as the index. **Read
`memory/MEMORY.md` at the start of every session, and open a file when its one-line hook bears on the
work in hand.** That is the whole loading rule. The index is small enough to carry always, and a fact
file costs nothing until something makes it relevant.

Every client reaches this rule, because every client reads this file.

**Memory stores what no command can produce.** Before writing one, three questions, and any yes
means it is not a memory: can a command produce it; does an artifact already own it
(`company_specification.md`, `strategy.md`, a decision record, the wiki, a dated file under
`research/`); did it change a rule or a skill, in which case the lesson belongs in that file, which
is also what travels upstream. Company state is never a memory: a company session's continuity is
its artifacts.

The file format, the four types, how to add one, and what the gate checks are in
`.cline/shared/references/memory-contract.md`, loaded when a session is about to write or change a
memory. `uv run .cline/shared/scripts/gtm.py memory-check` enforces all of it and exits non-zero.

The Cline memory bank stood here until 2026-09-27 and is frozen in `memory-archive/`, unread. It was
retired because it was wrong rather than because it was large: two of its files disagreed with each
other and with git about the branch state and the last upstream PR, and one entry appeared twice
verbatim. Six size fixes had each dropped its byte count once and it regrew every time. There are no
byte budgets here; the admission test is what holds the size down, because a budget only ever moved
text from one file to another. Do not start reading `memory-archive/` again: put a fact from it
through the admission test and write it forward if it still earns a place.

## Where everything lives

| Path | What is there |
|---|---|
| `.clinerules/*.md` | the two scoped rule files, loaded on demand: `02-website.md` for website work, `04-control-panel.md` for the control panel. The always-on rules are in this file |
| `.cline/skills/<name>/SKILL.md` | the skills, one directory each, each its own phase-by-phase orchestrator |
| `.cline/skills/README.md` | the roster: what each of the twenty-four skills owns and where its output lands |
| `.cline/shared/references/*.md` | reference documents the skills load on demand, including `design-floor.md` and `site-architecture.md`, which every website session carries |
| `.cline/shared/scripts/gtm.py` | the shared CLI, forty-six subcommands, invoked with `uv run`; nine skills also ship scripts of their own |
| `.cline/shared/vendor/` | pinned third-party rules, tracked for drift by the `update-check` skill |
| `.agents/skills/` | symlinks into `.cline/skills/`, so agents.md clients see the same skill files |
| `.claude/skills/` | the same symlinks again, for Claude Code |
| `.cline/agents/` | the agent team's cards, one per role, symlinked into `.claude/agents/` |
| `model-selection.md` | which model and effort level each skill wants |
| `README.md` | the user-facing lifecycle: clone, set up a company, send improvements upstream |
| `QUICKSTART.md` | the user's quick start for the agent team: setup, first week, daily and weekly use |
| `control-panel/` | the CEO's status pages, document library and Team page, and the agent team's runtime (`agent-team.md`); rules in `.clinerules/04-control-panel.md` |
| `.env.example` | every key and environment variable the engine reads, with what each one degrades to |

Add a skill by creating it under `.cline/skills/` and symlinking it into both registries.

Two paths the table deliberately omits, both because they exist in a company clone and not in
the template, so neither is a row the standing check can resolve.

`website/` is the company's public marketing site. It is the master over every specification that
describes it, and the rule that says so is `.clinerules/02-website.md`. A spec declaring
`site_repo` keeps the site in its own repository and `website/` read-only here:
`.cline/shared/references/site-repo.md`.

`memory/` is project memory: one fact per file behind `MEMORY.md`, which is read at the start of
every session per the loading rule above. The contract for writing one is
`.cline/shared/references/memory-contract.md`, and `gtm.py memory-check` gates both.
The retired Cline memory bank is frozen in `memory-archive/`, unread.

## Maintaining this file

**The map above is not optional, and a stale map is the same failure as a missing rule.** An agent
that cannot find `.cline/shared/references/` does not load it. So whenever a change to the
instructions or the skills moves, renames, adds or removes something the map names, this file is
updated in the same commit, and a commit that changes a rule or a skill without it is incomplete.
Adding a skill needs no map edit: the map points at `.cline/skills/`, not at each skill. One
standing check:

```bash
# every path the map names resolves
grep -o '^| `[^`]*`' AGENTS.md | tr -d '|` ' | sed 's|[*<].*||' \
  | while read -r p; do [ -e "$p" ] || echo "MISSING: $p"; done
```

Until 2026-09-27 there were two entry points holding the same map, a rule against putting a rule in
either of them, and a second check that they stayed identical. All three are gone. `CLAUDE.md` is
one `@AGENTS.md` import, so there is one file and nothing to keep in step.

### The always-on budget

This file is the whole always-on load, so its size is a tax every session pays whether or not it
needs the content. Content that only one or two skills need, or that is mechanical rather than a
map-level pointer, belongs in a `.cline/shared/references/<name>.md` loaded on demand, never inlined
here.

The budget is **28,000 bytes** (`wc -c AGENTS.md`), and the number comes from Codex rather than from
taste. Codex reads instruction files root to leaf and stops adding them once their combined size
reaches `project_doc_max_bytes`, 32 KiB by default, with nothing in the TUI to say it happened. A
file that crosses that line loses its tail in silence, which is the worst way to lose a rule. The
budget leaves roughly 4 KiB of headroom. `update-check` reports the count each run as a finding
rather than a blocked commit, and a session that adds detail here extracts something else to a
reference file in the same change. Raising `project_doc_max_bytes` in `~/.codex/config.toml` is
per-machine and does not travel with a clone, so it is the fallback, not the plan.

This file is tracked in the template repo, ignored by nothing, and reaches every clone through
`git fetch upstream && git merge upstream/main`. An improvement to it is an engine improvement: send
it back upstream by cherry-pick, never by merging an instance branch.
