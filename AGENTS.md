# AGENTS.md, the one always-on file

Every client reads this file and nothing else by default: Cline and Codex directly, Claude Code
through `CLAUDE.md`'s single `@AGENTS.md` import. So every rule lives here, or a client never loads it.

Two rule files are scoped and load on demand. Read `.clinerules/02-website.md` before touching
`website/`, and `.clinerules/04-control-panel.md` before touching `control-panel/`.

## What this repo is

`mkt-agents` is not an application. It hosts **twenty-four manually-invoked skills that share one
engine**, built permanently around a single focus company. Each skill's `SKILL.md` is the canonical
detail; `.cline/skills/README.md` is the roster of what each owns and where its output lands, read
when you need to pick a skill.

The company's website is its **statement of record**: a document that disagrees with the site is the
document that gets corrected. `strategy.md` is the exception. It holds the one story and the buyers
every channel executes, so only a page leaving its claims, pillars, terms or buyers sends a question
back. `.clinerules/02-website.md` holds that rule and the four beside it.

There is no build, test suite or linter, except inside `website/` and `control-panel/`, the two
Next.js/TypeScript codebases. Everywhere else `.cline/shared/scripts/gtm.py` does nearly all the
work; several skills ship scripts of their own, and each names them in its `SKILL.md`.

**One doctrine binds every skill that writes a document or a page: the user decides.** A request is
the approval, and a session raises a concern in one line and carries on rather than gating on it.
`.clinerules/02-website.md` states it in full for the site, and each skill for its own document.
`content-review` and `website-review` report and commit; neither approves.

**What a session finds out of date, it fixes there.** A stale pin, a retired figure, a document
behind the one it derives from: the session that finds it fixes it, loading the owning skill's
`SKILL.md` for the rules over that file, or raises the concern with the user then and there. It
waits for another session only when the user chooses to defer it. Owning a document means its
rules, not a monopoly on edits.

## Architecture: the two invariants

Both exist for a reason. Undoing either quietly destroys the point of the tool.

### 1. Bulk I/O lives in `gtm.py`, never in the model's context

Fetching dozens of competitor pages with a web fetch tool costs 200K+ tokens and runs a
summarisation pass per page. `gtm.py` fetches with `httpx` + `trafilatura`, content-hashes, caches
to `research/.cache/pages/<hash>.json` at zero model-token cost, and prints a bounded digest. The
cache is shared across all skills and runs, keyed by content hash.

> Measured on the first harvest: 76 pages, ~61.7K raw tokens on disk, ~2.6K into context (23.7x).

**Read the digest. Do not re-fetch what is cached;** `grep` the cache for a specific detail, and
`diff` names the pages that changed. Use web search or fetch tools only for what the scripts cannot
reach: a paywalled analyst note, a trade-press account of a customer win, video or audio.

### 2. `verify` is a hard gate, not a lint

It exits non-zero and must not be routed around. Prompting a model to "be rigorous" does not produce
rigour; a failing check does. It fails or warns on an untagged statistic, a dangling citation, a hole
in a numbered section sequence, an Execution Plan with no kill criteria, an unfilled Risks section,
slop vocabulary, style violations (em dashes, gated AI-tell phrases), a refused lexicon term, a
stale cross-document pin, and (with `--links`) a dead source URL. A document declaring
`audience: external` is also held to a reader's terms. Mechanics: `.cline/shared/references/verify-rules.md`.

## Evidence rules (non-negotiable)

Four tags (`[S#]` sourced, `[Inferred]` reasoned, `[Assumption]` unvalidated, `[B#]` a bet judged
by a dated signal), four source tiers A-D (never cite Tier D), bottom-up TAM only, and the
"silence is data" rule for an empty channel.
The full rules are `.cline/shared/references/evidence-rules.md`. An external research agent (the
`deep-research` skill) proposes findings and never writes a Source Ledger row itself: `gtm.py`
re-fetches and quote-checks everything first (`.cline/shared/references/deep-research.md`).
The two ledgers are shared registers: any skill writing a gated document adds the row it cites with
`gtm.py ledger-add`, in its own session, and never parks evidence for a `company-spec` session,
which owns the ledgers' hygiene rather than the right to append.

`.cline/shared/references/data-flow.md` has the artifact tree, what writes each path, and the
precedence order the documents sit in below the website. Load it when you need to know where
something goes.

## Writing a document

Each skill's `SKILL.md` is the phase-by-phase orchestrator; `.cline/shared/references/*.md` load on
demand, and `evidence-rules.md` and `writing-style.md` apply to everything. Four disciplines
separate the work from expensive slop, and an eager writer skips all four: concede where a
competitor is better, name the proof gap behind every claim, say who to refuse, and state the
result that would make you stop (`writing-style.md`, "The four that get skipped").

## Writing style: global prose rules

Applies to all deliverable prose: `company_specification.md`, `strategy.md`, research documents and
drafts, website copy, commit messages. Not casual chat, code or technical terms. The full system is
`.cline/shared/references/writing-style.md`; rules 1 to 10 below match its numbering, and rule 11
here is the reader-citation rule, not that file's rule 11. The short version, always on:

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
8. No recognizable AI patterns: "delve", "tapestry", "unlock", "unleash", "elevate",
   "supercharge", "not just X, but Y", "whether you're", "look no further", "it's important
   to note", "in conclusion", "ever-evolving", rhetorical-question openers, bolded-lead
   bullet walls. **"harness" is qualified, never bare:** write *agent harness*, *test
   harness* or *harness engineering*. The bare noun leaves the reader guessing which is
   meant; the bare verb ("harnessing the power of") stays banned.
9. No AI-slop patterns (vendored from petergyang/no-ai-slop, pinned in
   `.cline/shared/vendor/no-ai-slop/`): no throat-clearing openers, faux-insight setups,
   colon reveals, trailing "-ing" analysis clauses, importance puffery ("marks a pivotal
   moment"), weasel attribution ("experts agree", "studies show"), fake-strong verbs
   ("serves as a hub"), synonym cycling, negative listing, fake-profound kickers,
   summary-recap endings; cut often-empty adverbs and phrases ("it's worth noting", "at the
   end of the day") and the added banned vocabulary ("foster", "facilitate", "streamline", "meticulous",
   "intricate", "paramount", "multifaceted", "beacon", "embark").
10. Name the actor. No inanimate subject doing a human verb: "the data tells us" becomes
    "we read the data and concluded", "the market rewards" becomes "buyers pay". Preserve
    signs of real writing: odd specific detail, mixed feelings, varied sentence length,
    genuine asides. Over-editing is the same failure as slop.
11. **A reader never sees a bare `[S#]`, `[A#]` or `[B#]`.** Those tags are the machine form that
    `verify` resolves. In chat, and in any report or document a person reads (a bespoke
    report included), name the source and link it, as `[HN post](url)`, two or three links
    to a claim at most. Get names and links with `gtm.py render-refs [file] --refs S1 S2`.
    A gated file keeps its tags; `render-refs <file>` writes the reader copy,
    `<name>.reader.md`, beside it. An `[A#]` reads "unvalidated assumption: ...", never as
    a bare fact.

Company voice for public copy: `strategy.md`'s Messaging section decides what we say, the brand-kit
voice descriptors decide how it sounds, these rules decide how clean the prose is. Review every prose
output against these rules before delivering.

Three bounded carve-outs, whose full terms are in `writing-style.md`, "Carve-outs":

- `client-update` writes Axios Smart Brevity, so its fixed signposts (`smart-brevity.md` names
  them) are allowed as bolded lead-ins in `research/<slug>/client-update/` output and nowhere else;
  every other rule still applies, `verify` still gates the file, and decorative bold stays banned.
- A `content-interviewer` piece (`voice: author`) turns a rule that would change the author's
  wording into a flag the author resolves; person and tense are applied as an edit.
- A blog post file under `website/content/blog/` carries skim bold and one verbatim pull quote,
  within the budget in `website-builder/references/blog.md`, "Emphasis".

A new exception is argued here first.

## Chat replies, and one formatting rule

Ignore all "line is too long" errors that are formatting.

Keep chat replies concise: no pleasantries, no restating the request, no recap endings. Plans,
analyses, debates, memory updates and all file contents stay in full professional prose. This never
overrides repo writing rules, brand voice or `verify`, and never shortens anything written to a
file. When the user asks for detail, give it in full.

## Memory

Memory lives in `memory/` at the repo root: one fact per file, `MEMORY.md` as the index. **Read
`memory/MEMORY.md` at the start of every session, and open a file when its one-line hook bears on the
work in hand.** That is the whole loading rule, and every client reaches it because every client
reads this file.

**Memory stores what no command can produce.** Before writing one, ask three questions; any yes
means it is not a memory: can a command produce it; does an artifact already own it
(`company_specification.md`, `strategy.md`, a decision record, the wiki, a dated file under
`research/`); did it change a rule or a skill, in which case the lesson belongs in that file, which
also travels upstream. Company state is never a memory: a company session's continuity is its
artifacts.

The format, the four types and what the gate checks are in
`.cline/shared/references/memory-contract.md`, loaded before writing or changing a memory.
`gtm.py memory-check` enforces it. `memory-archive/` is the frozen Cline memory bank: do not read it.

## Gotchas that have already cost time

1. **`verify`'s untagged-statistic check is per _physical line_, not per sentence.** Keep each
   number and its `[S#]` on the same line; a wrapped one fails. Lines starting with `|`, `>`, `#`
   or a code fence are skipped.
2. **No search API key? Do not use `harvest --urls`**: it lumps every page under one `(explicit)`
   entity and loses the per-competitor digest. Run the queries `discover` prints via a web search
   tool, then hand-write `research/<slug>/work/discover.json`:
   `{"candidates":[{"domain":"…","brand":"…","n":1,"queries":[],"titles":[]}]}`. `harvest
   --competitors N` reads it and keeps entities separate.
3. **The incumbents block scrapers** (HTTP 403, 301 redirects, apex domains that do not resolve
   where `www.` does). Expect zero first-party harvest from the giants, source their dossiers from
   trade press, and **say so in the document**. `fetch_one` records each such fetch in
   `research/<slug>/work/blocked.jsonl`; `gtm.py blocked` prints the queue by host;
   `.cline/shared/references/blocked-surfaces.md` has per-surface detail.
4. **The harvest digest can surface false signals.** It once reported a competitor's "pricing" that
   was a customer's legacy maintenance cost quoted in a case study. Check the cache before repeating
   a number from the digest.
5. **No bare `---` lines in a section body.** `verify` splits its per-section labels at the YAML
   frontmatter boundary and at every bare `---`, so problems get attributed to the wrong heading.

## Keys

Every key lives in the repo-root `.env`. `gtm.py` and `run_audit.py` load it in `main()` with
`override=False`, so a shell export wins and nothing needs sourcing before `uv run`. A new standalone
script copies that five-line loader rather than importing one. `.env.example` is the source of truth
for each key's purpose and degrade behaviour: all keys are optional and all degrade gracefully.

## Setting up a clone, and sending improvements back

This repo is the generic template, cloned once per managed company; its `.gitignore` keeps company
data out of the template's history. Clone steps, upstream merges and conflict handling are in
`README.md`. Two guardrails, both easy to break by accident:

- `CLAUDE.md`, `AGENTS.md`, `.claude/skills/`, `.claude/agents/` and `.agents/skills/` are
  force-added past a template `.gitignore` rule. **Never untrack any of them, and never add an
  ignore rule that would catch them**: a clone would silently lose every skill, or land with no
  rules at all.
- To send a generic improvement back to the template, **cherry-pick or format-patch the specific
  commits. Never merge or push an instance branch into the template**, whose history would then
  contain company data.

## Commands

One CLI shared across the skills. `uv` installs deps from PEP 723 inline metadata: no venv, no
`pip install`. `uv run $G --help` lists every subcommand; the wiki's own are in `wiki/SKILL.md`
(among them `x-list`, the one command that writes to X) and outbound's in its `SKILL.md` and
`.cline/shared/references/gtm-os.md` (among them `score-serve`, the one live endpoint).

```bash
G=".cline/shared/scripts/gtm.py"

uv run $G verify --links                      # THE GATE. exits 1 on failure; default company_specification.md, --file <doc>
uv run $G design-check --site website         # THE SECOND GATE. exits 1 when the build left the vocabulary
uv run $G seo-check --site website            # THE THIRD GATE. exits 1 when a link or index entry leads nowhere
uv run $G memory-check                        # THE FOURTH GATE. exits 1 when memory/ drifts from what reads it
uv run $G validate                            # parse company_specification.md -> work/facts.json, list gaps
uv run $G spec --sections <n> <n>             # print exact sections (--file strategy.md, --frontmatter)
uv run $G site-read --site website            # what the site says in public, ~3KB
uv run $G recall pricing procurement          # lens-ranked search across every artifact, by precedence
uv run $G wiki-find "verification gate"       # lens-ranked search across the wiki
uv run $G harvest --pages 10 --competitors 8  # fetch + extract + cache; prints the digest
uv run $G changes --path website              # bounded digest of uncommitted changes (review skills)
uv run $G ledger-add <wiki-page|url>          # add a Source (or --assumption) Ledger row, deduped
uv run $G render-refs strategy.md             # write the reader copy; --refs S1 S2 names them in chat
uv run $G deep-research "<brief>" --expect 6  # PLAN ONLY, spends nothing; --go dispatches and corroborates
uv run $G keys-check                          # each .env credential ok/missing/invalid; no values printed
uv run $G init                                # scaffold company_specification.md (company-spec bootstrap only)
```

`spec`, `site-read`, `wiki-find` and `recall` exist so a skill pulls the one section, page or digest
it needs instead of reading a whole document: invariant 1 applied to this repo's own files.
`recall`'s ranking and what it skips are `.cline/shared/references/recall.md`.

The site gates are per-company. `design-check` fails where the source reached past the token
contract in `website/src/app/globals.css` or the structural rules in `site-architecture.md`.
`seo-check` fails where what the site publishes leads nowhere (a nav link, sitemap entry or llms.txt
line into a missing page) or reports on our own status. What is in the source ships, so an
unfinished page stays on a branch. The judgment no check can reach is `design-floor.md`.

## Where everything lives

| Path | What is there |
|---|---|
| `.clinerules/*.md` | the two scoped rule files, loaded on demand: `02-website.md` for website work, `04-control-panel.md` for the control panel |
| `.cline/skills/<name>/SKILL.md` | the skills, one directory each, each its own phase-by-phase orchestrator |
| `.cline/skills/README.md` | the roster: what each skill owns and where its output lands |
| `.cline/shared/references/*.md` | reference documents loaded on demand, including `design-floor.md` and `site-architecture.md`, which every website session carries |
| `.cline/shared/scripts/gtm.py` | the shared CLI, invoked with `uv run` |
| `.cline/shared/vendor/` | pinned third-party rules, tracked for drift by `update-check` |
| `.agents/skills/` | symlinks into `.cline/skills/`, so agents.md clients see the same skill files |
| `.claude/skills/` | the same symlinks again, for Claude Code |
| `.cline/agents/` | the agent team's cards, one per role, symlinked into `.claude/agents/` |
| `model-selection.md` | which model and effort level each skill wants |
| `README.md` | the user-facing lifecycle: clone, set up a company, send improvements upstream |
| `QUICKSTART.md` | the user's quick start for the agent team |
| `control-panel/` | the CEO's status pages, document library and Team page, and the agent team's runtime (`agent-team.md`) |
| `.env.example` | every key and environment variable the engine reads, with what each degrades to |

Add a skill under `.cline/skills/` and symlink it into both registries.

Two paths exist only in a company clone, so the table omits them. `website/` is the public site and
master over every spec that describes it (`.clinerules/02-website.md`); a spec declaring `site_repo`
keeps it in its own repository and `website/` read-only here (`.cline/shared/references/site-repo.md`).
`memory/` is project memory, covered above.

## Maintaining this file

**A stale map is the same failure as a missing rule:** an agent that cannot find a file does not
load it. A change that moves, renames, adds or removes something the map names updates this file in
the same commit. Adding a skill needs no map edit. The standing check:

```bash
# every path the map names resolves
grep -o '^| `[^`]*`' AGENTS.md | tr -d '|` ' | sed 's|[*<].*||' \
  | while read -r p; do [ -e "$p" ] || echo "MISSING: $p"; done
```

### The always-on budget

Every session pays for this file's size. Content only one or two skills need, or that is mechanical
rather than a pointer, belongs in a `.cline/shared/references/<name>.md` loaded on demand.

The budget is **28,000 bytes** (`wc -c AGENTS.md`). Codex stops adding instruction files once their
combined size reaches `project_doc_max_bytes`, 32 KiB by default, and truncates in silence; a nested
`website/` or `control-panel/` session adds that directory's own `AGENTS.md` to the total. That is
why the rules sit above the commands and the map: a cut tail loses a pointer before it loses a rule.
`update-check` reports the count each run, and a session that adds detail here extracts something
else in the same change.

This file reaches every clone through `git fetch upstream && git merge upstream/main`. An improvement
to it is an engine improvement: send it upstream by cherry-pick, never by merging an instance branch.
