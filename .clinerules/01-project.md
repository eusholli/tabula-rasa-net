# Project rules — mkt-agents

These rules guide every agent working in this repository, whichever client it runs in. Cline reads
`.clinerules/` natively; Claude Code arrives through `CLAUDE.md`, and agents.md-convention tools
through `AGENTS.md`. Both entry points are pointers only, so this directory is the source of truth.
The pre-migration Claude Code state is preserved at git tag `final-claude-code`.

## What this repo is

`mkt-agents` is not an application — it is a **host for fourteen skills that share one
engine**, built permanently around a single focus company:

Each skill's `SKILL.md` (`.cline/skills/<name>/SKILL.md`) is the canonical detail — phases,
flags, gates, output shape. This list is only the map: what each skill owns and where its
output lands.

- **`company-spec`** maintains `company_specification.md`, the living strategic digital twin,
  debated with the user session over session and never regenerated from scratch.
- **`strategy`** turns the spec's evidence into `strategy.md`, nine decision sections built on the
  Play Bigger category framework (the disease, the false cures, the category, the cure, positioning,
  messaging, the stakes, website direction, validation) that `cmo` plans against and
  `website-builder`, `content-radar`, `content-writer` and `geo-audit` execute against. It records
  decisions only, never their history; a later session re-opens only what the user names.
- **`content-radar`** sweeps press, earned media and competitor and own-site changes against
  the spec, `strategy.md` and the wiki's signal report, and writes one ranked findings file:
  each gap is a brief for `content-writer` or an earned-media action for `cmo`. It drafts
  nothing, and leaves community and X listening to the `wiki`.
- **`content-writer`** writes one publication-ready piece from a chosen topic, in
  `strategy.md`'s voice and evidenced against the spec's Source Ledger, to
  `research/content/<date>/`.
- **`content-review`** explains uncommitted changes to the spec, strategy and research content
  in plain language, gets approval, and commits on request — the pre-commit gate for the
  writing skills (`company-spec`, `strategy`, `content-radar`, `content-writer`, `wiki`,
  `brand-kit`, `geo-audit`, `cmo`).
- **`geo-audit`** automates the spec's §4 "ten-minute monthly check": runs buyer queries
  against provider search APIs, scores citations and brand/competitor mentions, and logs to
  `research/<slug>/geo-audit/citation-report.json`, with optional belief probes, a Plausible
  referral pull, a trend summarizer, and a manual calibration mode.
- **`brand-kit`** owns `research/<slug>/brand-kit/brand-kit.md` (positioning, voice, visual
  direction) and `site-design.md` (sitemap, wireframes, exact copy) that a website gets built
  from, via `extract` (scrape evidence), `init` (adversarial interview), `import` (start
  from an existing site or repo) and `reference` (read a site we admire and do not own, and
  write what to carry across and what to change) modes.
- **`website-builder`** builds and iterates the real marketing site in `website/` (Next.js App
  Router, Tailwind 4, shadcn/ui). On a new site it follows the two specs; on an existing site
  the site wins — `gtm.py site-audit` reads drift mechanically and reconciles the specs to it.
- **`website-review`** explains uncommitted `website/` changes in plain language, gets
  approval, and commits on request — the sister review skill to `website-builder`.
- **`update-check`** checks every external dependency (vendored writing rules, npm packages,
  PEP 723 floors, the template upstream remote) for drift and reports proposals, never
  auto-upgrading.
- **`cmo`** owns the marketing operating plan and every launch or campaign plan, each agreed
  with the user section by section before it is written to `research/<slug>/cmo/`. It then runs
  the loop against the plan: reviews GEO metrics, spec/strategy freshness, content/brand
  artifacts and competitor changes, writes a dated, verify-gated briefing, keeps an action
  ledger it closes on evidence, and queues the sessions to run next. The loop doctrine is
  `.cline/shared/references/marketing-loop.md`.
- **`client-update`** writes the client-facing executive summary of assumption and decision
  status, in Axios Smart Brevity form, to `research/<slug>/client-update/<date>.{md,txt}`.
  **Internal to the engine — never promoted on a managed company's public website.**
- **`wiki`** maintains the research knowledge base: an Obsidian vault at
  `research/<slug>/wiki/` ingesting curated sources into interlinked pages, and producing the
  one verify-gated output, `research/<slug>/wiki/signal-report.md` — what the market is
  saying and what it implies for `strategy.md` and the spec, read by `cmo`, `strategy`,
  `company-spec` and `content-radar`. The wiki is the loop's one sensing stage and owns the
  community and X channels.
- **`deep-research`** commissions one research brief from an external agent (Manus,
  key-gated) and verifies everything it returns — every claim's URL is fetched and its quote
  checked before it can be cited; the agent is never a Source Ledger row. Two gates sit in
  front of the cost (hundreds of credits, 15-90 minutes): no key means a free fallback, and no
  `--go` means a dry-run prompt preview. See `.cline/shared/references/deep-research.md`.

All fourteen are **manually invoked** — there is no cron automation, because review cadence is a
judgment call that shifts as the company and category mature, and a scripted run can't hold the
"we debate, we update" conversation `company-spec` depends on. Two scheduled jobs exist, and
neither is a skill run:

- `wiki`'s `install-wiki-scan.sh` sets a per-instance launchd job firing
  `gtm.py wiki-scan --notify` at 07:00 local. That command is deterministic preprocessing (hash
  + extract into the ingest queue; zero API calls, zero page writes) — the wiki synthesis itself
  still happens interactively in a `wiki` session.
- the console's transcript collector (`control-panel/agent/collect-chats.ts`) runs hourly on the
  host serving `/chat`. It collapses the per-conversation git refs the console writes into one
  commit and pushes it to a `new-chat` branch only it writes. It qualifies on the same grounds:
  deterministic, zero API calls, zero model calls, no judgment. The reading of those transcripts
  happens interactively, in `strategy` Phase 0. See `.clinerules/04-control-panel.md`.

There is no build, no test suite and no linter — except inside `website/` and `control-panel/`,
the two Next.js/TypeScript codebases this repo hosts (see `website-builder`'s `SKILL.md` and
`.clinerules/04-control-panel.md` for their build/verification steps). Everywhere else the shared
`.cline/shared/scripts/gtm.py` does nearly all the work, and four skills ship a script of their own
beside it: `geo-audit/run_audit.py`, `brand-kit/extract_brand.py`, `brand-kit/contrast.py` and
`client-update/render_email.py`. The only "test" that matters is `gtm.py verify`, which gates every
document a skill produces.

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
uv run $G site-audit --site website           # website-builder: what moved, as material/editorial/cosmetic,
                                              #   plus the home fold against site-design.md's copy table
uv run $G site-audit --site website --write   # record the baseline once the specs match the site
uv run $G design-check --site website         # THE SECOND GATE. exits 1 when the build left the vocabulary
uv run $G deep-research "<brief>" --expect 6  # deep-research: PLAN ONLY. prints the prompt, spends nothing
uv run $G deep-research "<brief>" --go        # deep-research: dispatch, poll, corroborate every URL it returns
uv run $G init                                 # scaffold company_specification.md (company-spec bootstrap only)
uv run $G wiki-scan                            # wiki: hash + extract raw/ into the ingest queue
uv run $G wiki-sweep                           # wiki: propose source candidates (manual; external traffic)
uv run $G wiki-inbox --pick 2 5                # wiki: materialize approved candidates into raw/inbox/
uv run $G wiki-signals                         # wiki: aggregate 7 days of chatter + vault activity (deterministic; Phase 6 input)
uv run $G wiki-signals --promote               # wiki: publish the newest signals/<date>.md as signal-report.md
uv run $G wiki-index                           # wiki: regenerate index.md from page frontmatter (--check exits 1 if stale)
uv run $G wiki-find "verification gate"        # wiki: lens-ranked search across every page
```

That is all twenty subcommands. `spec` and `wiki-find` exist so a skill can pull the one section
or page it needs instead of reading a whole document into context, which is invariant 1 applied to
the repo's own files rather than to the web.

`design-check` is the second gate and stands to design where `verify` stands to prose. It reads a
site's own `globals.css` for the token contract `brand-kit.md` §6.10 and `site-design.md` §7
decided, then fails the build where the source reached past that vocabulary: a framework default
ramp standing in for a brand token, an arbitrary value where a token exists, a container literal
repeated where a primitive belongs, a utility naming a token that resolves to nothing, an
uncaptioned table, more than one `<h1>`. Every failure is this company disagreeing with a decision
this company already took, which is why the check is per-company rather than universal. The rules
and the primitive vocabulary are `.cline/shared/references/design-system.md`; the judgment no check
can reach is `.cline/shared/references/design-craft.md`.

`verify` defaults to checking `company_specification.md`; `verify --file <path>` checks a specific
document instead — e.g. a `content-radar` findings file or `content-writer` piece under
`research/content/<date>/`.

## Setting up a new company clone

This repo is the generic template — cloned once per managed company, its own `.gitignore`
keeping company data out of the template's history entirely. The clone steps (remote rename,
`cp .gitignore.company .gitignore`, `gtm.py init`), the upstream-merge flow for pulling later
engine improvements into an existing clone, and the guardrail on the entry points and symlink
registries arriving through that same merge are one-time-per-clone concerns and are documented
in full in `README.md`, the source of truth for the user-facing lifecycle. The one guardrail
worth restating here because it is easy to violate by accident: `CLAUDE.md`, `AGENTS.md`,
`.claude/skills/` and `.agents/skills/` are force-added past a template `.gitignore` rule that
would otherwise catch them. Never untrack any of them to tidy up, and never add an ignore rule
that would catch them — a clone would silently lose every skill, or land with no entry point
for two of its three clients.

### Keeping the entry points in step

`CLAUDE.md` and `AGENTS.md` are pointers. They hold no rules, and no rule is ever added to them:
a rule that lands in one entry point is a rule the clients reading the other one never see. What
they do hold is a map of where everything lives, and **a stale map is the same failure as a
missing rule** — an agent that cannot find `.cline/shared/references/` does not load it.

So any change to the *shape* of the instructions or the skills updates both entry points in the
same commit:

| When you | Update in both entry points |
|---|---|
| add, remove or rename a file in `.clinerules/` | the rule set in both files — which files are always-on versus scoped (currently 02 and 04) is stated there |
| add or remove a skill | nothing, if `.cline/skills/<name>/` and both symlinks follow the existing pattern; the map points at the directory, not at each skill |
| move or rename anything the map names | the affected row |
| add a top-level directory or document an agent needs | a new row |

Two standing checks on that map: every path it names must exist, and the two files must stay
identical apart from their loading paragraph (Claude Code expands `@` imports; the agents.md
convention does not, so `AGENTS.md` names the three always-on rule files for the reader to
open itself) and the order of the two registry rows. Both are one command each:

```bash
# every path the map names resolves
grep -o '^| `[^`]*`' CLAUDE.md | tr -d '|` ' | sed 's|[*<].*||' \
  | while read -r p; do [ -e "$p" ] || echo "MISSING: $p"; done
# both maps cover the same paths
diff <(grep -o '^| `[^`]*`' CLAUDE.md | sort) <(grep -o '^| `[^`]*`' AGENTS.md | sort)
```

Both files are tracked in the template and are engine files, not instance files: an improvement to
either is a candidate to send back upstream by the cherry-pick route below, and a commit that
changes a rule or a skill without updating them is an incomplete commit.

To send a generic improvement made in a clone back to the template: cherry-pick or format-patch
the specific commits — NEVER merge or push an instance branch into the template (its history
contains company data). The full user-facing lifecycle (setup, both improvement flows, conflict
resolution, guardrails) is documented in `README.md`.

### Keeping this file small

`01-project.md`, `03-writing.md` and `05-custom-instructions.md` are `@`-imported by `CLAUDE.md`
into every session regardless of which skill runs, so their combined size is a tax every session
pays whether or not it needs the content. Content that only one or two skills need, or that is
detailed/mechanical rather than a map-level pointer, belongs in a
`.cline/shared/references/<name>.md` file loaded on demand by the skill(s) that need it — never
inlined here. This file holds the skill map, the two invariants, and the handful of gotchas and
gate categories every session needs to know exist; it does not hold their full mechanics.

`.clinerules/01-project.md` carries a **30,000-byte budget**, checked with
`wc -c .clinerules/01-project.md`. `update-check` reports the count in its digest on every run,
the same report-only posture it already applies to the `memory-bank/` budgets — an overage is
a finding for a human session to act on, not a blocked commit. A session that adds detailed
content here as part of a larger change extracts it to a reference file before that change
lands, rather than leaving the overage for `update-check` to find later.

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
into context (23.7x). Content-hashing is what makes a refresh nearly free: `diff` names the pages
that actually changed, and only those need re-analysis.

Reach for web search/fetch tools (`fetch_web_content`, browser) only for what the scripts genuinely
cannot reach — corroborating an acquisition, a paywalled analyst note, a trade-press account of a
customer win, or (for `content-radar` specifically) video/audio content, since harvest has no
transcript ingestion.

### 2. `verify` is a hard gate, not a lint

It exits non-zero and must not be routed around. Prompting a model to "be rigorous" does not produce
rigour; a failing check does. At a glance, it fails or warns on: an untagged statistic, a dangling
citation, a hole in a numbered section sequence, an Execution Plan with no kill criteria, an
unfilled Risks section, slop vocabulary (two tiers, nine hard-fail phrases plus three warn-only),
style violations (em dashes, gated AI-tell phrases), a refused lexicon term, a stale cross-document
pin, and (with `--links`) a dead source URL. A document declaring `audience: external` is additionally
held to a reader's terms (its own numbered References table, no internal evidence tags in the
published body). The full mechanics of every check — what exactly triggers each one, the
external-audience rules, the prose-only matching exclusions, and the retention/word-budget gates
against the spec and `strategy.md` — are `.cline/shared/references/verify-rules.md`.

## The data flow, and the coupling that will bite you

```
company_specification.md     ← the living digital twin — permanent, root-level, hand-debated
        │  slug: <slug> ────────────────────────► routes every command's output
        ▼
strategy.md                  ← strategy skill: committed category/positioning/messaging/website
        │                      direction — the decision of record for the execution skills below
        ▼
research/<slug>/work/        ← intermediates (gitignored): facts.json, discover.json,
                               harvest-index.json, blocked.jsonl, spec-health.json
research/content/<date>/     ← content-radar findings + content-writer pieces; latest/ symlinks it
research/<slug>/strategy/    ← interviews/<date>.md, the only narrative record of a decision,
                               plus decision-log-archive.md, frozen and read by nothing
research/<slug>/brand-kit/   ← brand-kit.md, site-design.md, brand-kit.json, references/,
                               compositions/, interviews/<date>.md, and the two frozen archives
research/<slug>/geo-audit/   ← citation-report.json, calibration/<date>/
research/<slug>/website/     ← site-manifest.json, proof-points.md (both internal, never rendered)
research/<slug>/deep-research/<date>/  ← findings.{json,md}, every claim re-fetched by us
research/<slug>/cmo/         ← operating-plan.md, plans/<date>-<name>.md, <date>.md, actions.md
research/<slug>/client-update/<date>.{md,txt}    ← the gated record + paste-ready client copy
research/<slug>/wiki/        ← Obsidian vault; signal-report.md is THE output, read by cmo/
                               strategy/company-spec/content-radar
research/<slug>/reconcile.md ← cross-document edit debt queue (doctrine: reconcile-queue.md)
research/<slug>/kpi-targets.json  ← shared targets: control-panel seed + `cmo` flags
        │
        ▼
website/                     ← website-builder: Next.js App Router + Tailwind 4 + shadcn/ui,
                               git-native content, no DB (Keystatic optional)
control-panel/               ← status dashboard over the artifacts (Next.js, rebuildable SQLite
                               projection) plus one read-only strategy chat, whose agent process is
                               the only thing here that calls a model. See 04-control-panel.md
```

Each path's full detail (what writes it, what reads it, its exact shape) lives in the
`SKILL.md` of the skill that owns it — this is the map of where things land, not the
specification of what's in them.

There is no `work/sections/*.md` + assemble step and no dated `gtm-strategy.md`/
`competitive-snapshot.md`/`battlecards.md` output — that pattern belonged to the retired one-shot
report pipeline. `company-spec` edits `company_specification.md` **in place**; `strategy` edits
`strategy.md` **in place** the same way, every section debated with the user first; `content-radar`
writes dated findings and briefs and `content-writer` writes finished, verify-gated pieces to
`research/content/<date>/`, all citing back into the spec's ledger.

**The coupling:** every document's citations resolve against a Source Ledger.
`company_specification.md` carries its own embedded `## Source Ledger` table — `verify` reads it
directly from the file being checked. A `content-radar` findings file, a `content-writer` piece, or `strategy.md` normally has no
embedded ledger of its own, so its citations fall back to resolving against
`company_specification.md`'s ledger. Either
way: **when you discover a new source mid-session, append it to the relevant Source Ledger before
citing it anywhere else** — an `[S#]` with no ledger row is a dangling citation and `verify` fails
the whole document.

**The second coupling, and the queue that carries it:** the four documents above sit in a
precedence order. `company_specification.md` holds the evidence, `strategy.md` decides from it,
`brand-kit.md` decides how that sounds and looks, `site-design.md` decides where it lands on a
page. Each one wins over the next, and each skill writes only the document it owns. That split is
deliberate: it is what stops a brand session from quietly rewriting a strategic position, and it is
why a session that finds a problem in a neighbouring document defers the edit rather than making
it. `cmo`'s operating plan sits below `strategy.md` on the same terms: it executes the strategy,
and a plan that needs a strategic change writes a row rather than making it.

The deferral needs somewhere to go. `research/<slug>/reconcile.md` is a table, one row per edit a
document owes because a neighbouring document changed: what changed and where, which document owes
the edit, what the edit is, and whether it is open, cleared or declined. The session that defers
writes the row. The session that owns the document reads the queue at the start of its run, makes
the edit or declines it in writing, and closes the row. Clearing a row is never automatic assent:
"we looked and we disagree" is a legitimate close, and `declined` records it.

The queue is a human process with an artifact, exactly like `rot-canary.md`. `gtm.py` has no
subcommand for it and `verify` does not gate it. Reading a ten-row table costs nothing worth
automating, and a gate here would turn every deferred sentence into a blocked commit, which is how
a queue becomes a thing people route around. What `verify` does contribute is the warning tier
above: a stale pin tells you a reconcile is owed even when nobody remembered to write the row.
The doctrine, including the four shapes a row usually takes, is
`.cline/shared/references/reconcile-queue.md`.

## Writing sections — the four things that get skipped

Each skill's `SKILL.md` is the phase-by-phase orchestrator; `.cline/shared/references/*.md` are
loaded on demand (`evidence-rules.md` and `writing-style.md` apply to everything). The rest is detail, but these four are
what separate the work from expensive slop, and an eager writer will skip all of them:

- **Concede.** Name where each competitor is genuinely better. A battlecard or comparison page that
  wins on every axis gets the rep — or the reader — laughed out of the room.
- **Proof gaps.** For every claim the company makes, what artifact backs it? The ones with nothing
  behind them are usually the most valuable finding in the document.
- **Anti-ICP.** Who to *refuse*, and what to say when they arrive inbound.
- **Kill criteria.** Every experiment states the result that would make you stop.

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
   it. Every such fetch is now recorded rather than absorbed silently: `fetch_one` appends it to
   `research/<slug>/work/blocked.jsonl` and `uv run $G blocked` prints the queue grouped by host.
   `.cline/shared/references/blocked-surfaces.md` holds the per-surface detail and the reasons the
   browser-automation route was tried and abandoned.
4. **The harvest digest can surface false signals.** It once reported a competitor's "pricing" that
   was actually a customer's legacy maintenance cost quoted in a case study. Check the cache before
   repeating a number from the digest.
5. **A YAML-frontmatter document splits `verify`'s per-section labelling at the frontmatter
   boundary, and again at any bare `---` line in the body.** Harmless for the tagging check itself
   (a mislabelled section still gets scanned), but avoid bare `---` horizontal rules in section
   bodies — they fragment which `##` heading a problem gets attributed to in `verify`'s output,
   making failures harder to locate.

## Keys

Every key lives in the repo-root `.env`, and both Python entry points load it themselves:
`gtm.py` in `main()`, `run_audit.py` in `main()`, each with `override=False` so a variable
exported in the shell beats the file. Nothing needs sourcing before `uv run`, and the 07:00
launchd job inherits the same keys without a secret being written into its plist. A script
that grows a new `os.environ` read needs no further wiring; a *new* script does, and copies
the five-line loader rather than importing one (these are standalone PEP 723 files).

Every key's purpose and degrade behavior is documented in `.env.example`, the source of truth
for this — read it rather than duplicating it here. All keys are optional and all degrade
gracefully: search-provider keys enable `discover`, Reddit credentials keep `voices` and
`wiki-sweep` off fragile unauthenticated fallbacks, the four `geo-audit` LLM-provider keys are
each independently optional, `MANUS_API_KEY` enables `deep-research` and changes no behaviour
on its own, and `GEO_AUDIT_TARGET_DOMAIN`/`CONTROL_DB_PATH` are non-secret behaviour switches
that belong in the same `.env`.
