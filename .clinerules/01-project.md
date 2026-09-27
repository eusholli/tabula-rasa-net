# Project rules — mkt-agents

These rules guide every agent working in this repository, whichever client it runs in. Cline reads
`.clinerules/` natively; Claude Code arrives through `CLAUDE.md`, and agents.md-convention tools
through `AGENTS.md`. Both entry points are pointers only, so this directory is the source of truth.

## What this repo is

`mkt-agents` is not an application. It is a **host for fourteen manually-invoked skills that share
one engine**, built permanently around a single focus company. Each skill's `SKILL.md` is the
canonical detail; `.cline/skills/README.md` is the roster of what each one owns and where its
output lands, read when you need to pick a skill rather than in every session.

The company's website is its **statement of record**. It is what every reader and every crawler
understands about the company, so it is the thing that gets iterated on, and a document that
disagrees with it is the document that gets corrected. `.clinerules/02-website.md` holds that rule
and the four beside it.

There is no build, no test suite and no linter — except inside `website/` and `control-panel/`,
the two Next.js/TypeScript codebases this repo hosts. Everywhere else `.cline/shared/scripts/gtm.py`
does nearly all the work, and four skills ship a script of their own beside it:
`geo-audit/run_audit.py`, `brand-kit/extract_brand.py`, `brand-kit/contrast.py` and
`client-update/render_email.py`.

**One doctrine binds every skill that writes a document or a page: the user decides.** A request is
the approval, and a session raises a concern in one line and carries on rather than gating on it.
It is stated in full in `.clinerules/02-website.md` for the site and in each skill for its own
document. `content-review` and `website-review` report and commit; neither approves.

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
uv run $G site-read --site website            # what the site says in public, ~3KB (--json, --write-llms)
uv run $G design-check --site website         # THE SECOND GATE. exits 1 when the build left the vocabulary
uv run $G seo-check --site website            # THE THIRD GATE. exits 1 when a wip route is reachable
uv run $G memory-check                        # THE FOURTH GATE. exits 1 when memory/ drifts from what reads it
uv run $G deep-research "<brief>" --expect 6  # deep-research: PLAN ONLY. prints the prompt, spends nothing
uv run $G deep-research "<brief>" --go        # deep-research: dispatch, poll, corroborate every URL it returns
uv run $G init                                # scaffold company_specification.md (company-spec bootstrap only)
uv run $G wiki-find "verification gate"       # wiki: lens-ranked search across every page
```

Six more subcommands belong to the wiki alone and are documented in `wiki/SKILL.md`: `wiki-scan`,
`wiki-sweep`, `wiki-inbox`, `wiki-signals`, `wiki-index`, and `wiki-signals --promote`. That is
twenty-two in all. `spec`, `site-read` and `wiki-find` exist so a skill can pull the one section,
page or digest it needs instead of reading a whole document into context, which is invariant 1
applied to this repo's own files rather than to the web.

`verify` defaults to `company_specification.md`; `verify --file <path>` checks a specific document.

The two site gates are per-company, because each reads what this company already decided.
`design-check` reads the token contract in `website/src/app/globals.css` and the four structural
rules in `site-architecture.md`, and fails where the source reached past them. `seo-check` stands
to what the site *publishes*: an unfinished page a reader or crawler can reach, a nav link into a
404, a rendered sentence reporting on our own status. Both live in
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

- `CLAUDE.md`, `AGENTS.md`, `.claude/skills/` and `.agents/skills/` are force-added past a template
  `.gitignore` rule that would otherwise catch them. **Never untrack any of them to tidy up, and
  never add an ignore rule that would catch them** — a clone would silently lose every skill, or
  land with no entry point for two of its three clients.
- To send a generic improvement made in a clone back to the template: **cherry-pick or format-patch
  the specific commits. Never merge or push an instance branch into the template**, whose history
  contains company data.

### Keeping the entry points in step

`CLAUDE.md` and `AGENTS.md` are pointers. **No rule is ever added to them**: a rule in one entry
point is a rule the clients reading the other never see. What they hold is a map of where things
live, and **a stale map is the same failure as a missing rule** — an agent that cannot find
`.cline/shared/references/` does not load it. So any change to the *shape* of the instructions
updates both in the same commit: a file added, removed or renamed under `.clinerules/`, anything
the map names moving, a new top-level directory an agent needs. Adding a skill needs no map edit;
the map points at `.cline/skills/`, not at each skill. Two standing checks, one command each:

```bash
# every path the map names resolves
grep -o '^| `[^`]*`' CLAUDE.md | tr -d '|` ' | sed 's|[*<].*||' \
  | while read -r p; do [ -e "$p" ] || echo "MISSING: $p"; done
# both maps cover the same paths
diff <(grep -o '^| `[^`]*`' CLAUDE.md | sort) <(grep -o '^| `[^`]*`' AGENTS.md | sort)
```

The two files stay identical apart from their loading paragraph (Claude Code expands `@` imports;
the agents.md convention does not, so `AGENTS.md` names the three always-on rule files for the
reader to open) and the order of the two registry rows.

### Keeping this file small

`01-project.md`, `03-writing.md` and `05-custom-instructions.md` are `@`-imported into every
session, so their combined size is a tax every session pays whether or not it needs the content.
Content that only one or two skills need, or that is mechanical rather than a map-level pointer,
belongs in a `.cline/shared/references/<name>.md` loaded on demand — never inlined here. This file
carries a **12,000-byte budget** (`wc -c .clinerules/01-project.md`), which `update-check` reports
each run as a finding rather than a blocked commit, and a session that adds detail here extracts it
to a reference file in the same change.
