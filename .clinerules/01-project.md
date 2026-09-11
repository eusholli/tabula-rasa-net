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
- **`strategy`** turns the spec's evidence into `strategy.md` — the committed market strategy
  (category, positioning, message house, website direction) that `cmo` plans against and
  `website-builder`, `content-radar`, `content-writer` and `geo-audit` execute against.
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
uv run $G site-audit --site website           # website-builder: what moved, as material/editorial/cosmetic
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

This repo is the generic template — cloned once per managed company. Its own `.gitignore` keeps
`company_specification.{md,pdf}`, `research/`, `website/` and `memory-bank/` out of *this* repo's
history entirely, so the template stays clean and generic forever.

1. `git clone <this-repo-url> <company-slug> && cd <company-slug>`
2. `git remote rename origin upstream` — this repo is now the upstream source of engine
   improvements, not the company's own origin.
3. `git remote add origin <new-per-company-remote>` (if/when a dedicated remote exists for this
   company).
4. `cp .gitignore.company .gitignore` (cp, NOT mv — the file stays tracked, so upstream
   ignore-rule improvements keep merging into it) — switches this clone from "template mode"
   (ignore all company data) to "instance mode": tracks `company_specification.{md,pdf}` and
   dated `research/` output, while still ignoring `gtm.py`'s regenerable `research/.cache/` and
   `research/*/work/` intermediates.
5. `uv run .cline/shared/scripts/gtm.py init`, fill in the spec, then
   `git add .gitignore company_specification.md && git commit`.

To pull later engine improvements into an existing company clone: `git fetch upstream && git merge
upstream/main`. Upstream's history never touches `company_specification.md`/`research/`, so this
merges cleanly; the two places it can conflict are `.gitignore` (if upstream ever changes the
universal-junk lines — resolve by keeping the instance-mode ignore list with any new universal
lines merged in) and `memory-bank/` (both sides update it — keep the instance's version, port any
template notes by hand).

The entry points (`CLAUDE.md`, `AGENTS.md`) and both symlink registries (`.claude/skills/`,
`.agents/skills/`) arrive through that same merge, because all four are tracked in the template.
`CLAUDE.md` and `AGENTS.md` are ignored by nothing. The registries sit under a template
`.gitignore` rule that ignores `.agents/` and `.claude/` wholesale, and are force-added past it on
purpose: a tracked file beats the ignore rule. Never untrack any of them to tidy up, and never add
an ignore rule that would catch them — a clone would silently lose every skill, or land with no
entry point for two of its three clients.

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
rigour; a failing check does. It fails the build on:

- an **untagged statistic** — a number with no `[S#]`, `[A#]`, `[Inferred]` or `[Assumption]` on
  the line
- a **dangling citation** — `[S#]` that resolves to no Source Ledger row, or `[A#]` that resolves
  to no Assumption Ledger row
- a **hole in a numbered section sequence**, or a self-referential `Section N` pointing at a
  heading the document does not have. Fires only on a document with numbered `##` headings, which
  is the spec, `strategy.md` and most external pieces. Cutting a section is the healthiest edit
  there is and the one that breaks a document from the inside: the sequence gains a hole and every
  cross-reference to the cut section points at nothing, while every individual line stays well
  formed, so nothing else here can see it. Cross-document references are written `§N` and are
  deliberately not matched, so citing the spec's §4 from `strategy.md` stays legal
- an Execution Plan with **no kill criteria** (structural check; `company_specification.md` has no
  such heading, so this can't fire against it — it still applies to anything that does have one)
- a Risks section left at its `_(not generated)_` scaffold placeholder. Note the narrow shape: the
  check catches a section nobody filled in, not a section filled in thinly
- **slop vocabulary**, in two tiers. Nine unambiguous marketing phrases fail the build
  ("leverage synergies", "best-in-class", "game-changing", "paradigm shift", "seamlessly
  integrate", "world-class", "revolutionize", "cutting-edge", "in today's fast-paced"). Three more
  warn rather than fail — unlock, harness, elevate — because each has a real technical sense in a
  software document (a feature flag unlocks, a test harness is a harness, a severity or a z-index
  is elevated), and a check that cries wolf is a check writers learn to skip
- **style violations**: an em dash or gated AI-tell vocabulary (delve, "look no further",
  "not just … but", "experts agree", "marks a pivotal moment", …) in prose lines. The full
  system is `.cline/shared/references/writing-style.md`; its rule 9 is vendored from
  petergyang/no-ai-slop under `.cline/shared/vendor/no-ai-slop/` (pinned; `update-check`
  watches for upstream drift)
- a **refused term** from this company's lexicon, and a **warning** on a near-synonym standing in
  for a term it owns. The register lives in `research/<slug>/brand-kit/brand-kit.json` under
  `voice.lexicon`, decided in `strategy.md` §3 "Terms we own" and "What we stopped saying" and
  distilled in `brand-kit.md` §2.3. It is per-company and opt-in by file existence, exactly like
  `design-check`'s reads: no brand kit, or a `status` that is not `specified`, means none of it
  runs. A row may carry `scope: external`, which fires only against a document declaring
  `audience: external`, and an `exempt` list of case-sensitive proper nouns, which exists because
  a frame we refuse is often also a competitor's product name. Absence is never checked: no
  warning is ever raised because a document failed to use a term. This is the only vocabulary list
  here that fails on a hard tier without being universal, and the reason is that the company wrote
  it against its own category's real copy rather than inheriting it
- a **stale cross-document pin**, as a warning. Four frontmatter fields pin a document to the one
  it was derived from: `derived_from` on `strategy.md`, on a published `content-writer` piece, on
  `cmo`'s operating plan (pinning `strategy.md`) and on each launch or campaign plan (pinning the
  operating plan), `spec_ref` and `strategy_ref` on `brand-kit.md`, `brand_kit_ref` on
  `site-design.md`. `verify`
  resolves each one and compares the pinned date and version against what that file now says. A
  warning rather than a failure, deliberately: a document left pinned to an older decision is a
  session's judgment call, and failing here would force every strategy session to touch four
  documents, which is the coupling the document split exists to prevent. It must simply never be
  invisible, and for a long time it was: in the instance that found this, both brand
  specifications sat pinned to a strategy two versions ahead of them, for two days, with every
  gate green
- with `--links`, a **dead source URL** — meaning an HTTP status of 400 or above, after retrying a
  refused `HEAD` as a `GET`. A connection error or timeout warns instead of failing, since the
  network is not the document's fault

A document that declares `audience: external` in its frontmatter is one we hand to a buyer, and
`verify` holds it to a reader's terms instead of ours. The reader cannot see the spec's Source
Ledger, so `[S26]` resolves to nothing for them. Such a document carries its own `## References`
table with integer ids, and three checks change:

- a **dangling numbered reference** — `[7]` resolving to no References row — fails exactly as a
  dangling `[S#]` does, and a reference listed but never cited warns
- an **internal evidence tag in the published body** fails: `[S#]`, `[A#]`, `[Inferred]` or
  `[Assumption]` appearing anywhere above the `## Appendix …: not for external distribution`
  heading. Below that heading the internal form is correct and resolves against the spec's ledger
  as usual, because the appendix is our record rather than the reader's
- a **numbered reference satisfies the untagged-statistic rule**, so a statistic still needs a
  citation on its own physical line and only the form changes. `--links` covers the reference
  URLs as well as the ledger's
- three **evidence-presentation rules** cross from `design-check`, which enforces them inside
  `website/`, stated in Markdown's terms: more than one top-level `#` heading fails; an
  uncaptioned table and an image with empty alt text warn. They warn rather than fail because no
  external piece exists yet to calibrate against. The reasoning, and the line between what crosses
  the medium boundary and what does not, is `.cline/shared/references/design-craft.md` §10

Nothing above changes for a document with no `audience` key, which is every document in the repo
except a `content-writer` piece written for publication. The gate exists because the prose rule it
replaced was unenforced: `content-writer` v1.0 shipped a whitepaper carrying internal tags and our
own proof gaps in the body, and no check could see it.

Both slop tiers, the style gate and the lexicon read **prose only**. Table rows, blockquotes,
fenced code, any line containing a URL, a leading list marker, `` `inline code` `` spans,
double-quoted spans (including a quotation that wraps across one line break) and `*emphasized*`
spans are all stripped before matching, because quoting or naming a banned phrase is not using it:
a brand kit has to be able to write down the words it bans. Single-quoted spans are deliberately
not stripped, because an apostrophe is the same character and pairing across "don't" and "isn't"
would swallow the text between them.

Further retention gates fire **only against the two living documents a session debates with the
user**, `company_specification.md` and `strategy.md` (a one-off draft under `research/content/`
has no Review History and no budget to enforce). Against the spec: the document is over its
6,000-word **prose** budget; `last_reviewed` is more than 120 days old; a live assumption has
gone more than 180 days without renewal; or a still-cited source was retrieved more than 365
days ago. Against `strategy.md`: the same 6,000-word prose budget, a Decision Log past 24 rows
(`gtm.py migrate --apply` archives the overflow to
`research/<slug>/strategy/decision-log-archive.md`; archive, never delete, because a superseded
row is the record of what evidence moved a decision). The `derived_from` staleness warning that
used to live here is gone, replaced by the cross-document pin check above, which reads the same
field on every document that carries one instead of only on `strategy.md` and only in one
direction.

The word budget counts **prose only** (`prose_words` in `gtm.py`): tables, fenced code,
frontmatter, URLs and `[S#]`/`[A#]`/`[Inferred]`/`[Assumption]` tags are excluded. The budget
exists to keep the *argument* a size a human can debate in one sitting, and a growing ledger or
log must never force an analysis cut, so structure is bounded by row windows and staleness
instead (Review History windows at 12 rows). `gtm.py validate` prints the per-section
prose/table breakdown so an over-budget session trims with the map in hand, and an over-budget
prose section is resolved by an explicit in-session decision about what leaves for the wiki or
the archive, never by silent shaving. All retention hits are downgraded from failures to
warnings while a `retention_grace_until` date in the frontmatter is in the future, which is what
`gtm.py migrate` sets so a pre-day-1000 document can be brought up to the conventions in stages
rather than in one blocking session.

## The data flow, and the coupling that will bite you

```
company_specification.md     ← the living digital twin — permanent, root-level, hand-debated
        │  slug: <slug> ────────────────────────► routes every command's output
        ▼
strategy.md                  ← strategy skill: committed category/positioning/messaging/website
        │                      direction — the decision of record for the execution skills below
        ▼
research/<slug>/work/        ← intermediates (gitignored)
        facts.json           ← from `validate`
        discover.json        ← from `discover`
        harvest-index.json   ← content hashes; `diff` reads this
        blocked.jsonl        ← every fetch that could not complete; `blocked` reads this
        spec-health.json     ← from `verify`: word count vs budget, review and assumption
                               staleness. Read by client-update and by the control panel
research/content/<date>/     ← content-radar's findings.md (gaps + briefs) + content-writer pieces
research/content/latest      ← symlink to the newest dated dir
research/<slug>/brand-kit/brand-kit.md          ← from `brand-kit`: the brand specification
research/<slug>/brand-kit/site-design.md        ← from `brand-kit`: the site specification
research/<slug>/brand-kit/brand-kit.json        ← projection of brand-kit.md for machine readers
research/<slug>/brand-kit/references/<name>.md   ← from `brand-kit reference`: a site we admire and
                                                  do not own, split into carry across / change /
                                                  cannot extract. Never a Source Ledger row
research/<slug>/brand-kit/compositions/<page>-<date>.html  ← from `website-builder` Phase 3: the two
                                                  greyscale compositions the user chose between
research/<slug>/website/site-manifest.json      ← `gtm.py site-audit` baseline: "the specs describe this site"
.cline/skills/website-builder/primitives/       ← the primitive vocabulary, template-owned. Copied
                                                  into website/components/primitives/ and bound to
                                                  the company's tokens; re-copied on later runs, so
                                                  never hand-edited in place
research/<slug>/geo-audit/citation-report.json  ← from `geo-audit` (optional input below)
research/<slug>/geo-audit/calibration/<date>/   ← from `geo-audit --calibrate-*`: the manual
                                                  capture sheet and its scoring. Occasional,
                                                  outside the trend spine, never merged back
research/<slug>/website/proof-points.md         ← from `website-builder` (internal — recorded, never rendered)
research/<slug>/deep-research/<date>/findings.{json,md}  ← from `deep-research`: an external agent's
                                                  claims, each one re-fetched and quote-checked
                                                  by us. Manual, key-gated, never auto-dispatched
research/<slug>/kpi-targets.json                ← shared targets: control-panel seed + `cmo` flags;
                                                  objective targets set in `cmo` Plan mode
research/<slug>/cmo/operating-plan.md           ← from `cmo` Plan mode: the one approved marketing
                                                  operating plan, amended in place, verify-gated
research/<slug>/cmo/plans/<date>-<name>.md      ← from `cmo` Plan mode: launch and campaign plans,
                                                  each serving one operating-plan workstream
research/<slug>/cmo/<date>.md                   ← from `cmo` (dated, verify-gated briefings)
research/<slug>/cmo/actions.md                  ← from `cmo`: the action ledger, opened by one
                                                  review and closed by a later one on evidence
research/<slug>/client-update/<date>.{md,txt}   ← from `client-update`: gated record + the
                                                  paste-ready client copy rendered from it
research/<slug>/wiki/signal-report.md           ← from `wiki`: THE output. what the market is
                                                  saying and whether it changed direction;
                                                  verify-gated; read by cmo/strategy/company-spec/
                                                  content-radar
research/<slug>/wiki/                           ← from `wiki`: Obsidian research vault (raw/
                                                  sources + maintained pages; wiki/work/ ignored)
research/<slug>/strategy/interviews/console/    ← written by the control panel's chat, one file per
                                                  conversation; read by `strategy` Phase 0
research/<slug>/reconcile.md                    ← cross-document edit debt: one row per edit a
                                                  document owes because a neighbouring document
                                                  changed. Opened by the session that deferred it,
                                                  cleared by the session that owns the document.
                                                  Never gated by `verify`; doctrine in
                                                  `.cline/shared/references/reconcile-queue.md`
        │
        ▼
website/                     ← website-builder: Next.js App Router + Tailwind 4 + shadcn/ui,
                               git-native content, no DB (Keystatic optional)
control-panel/               ← status dashboard over the artifacts (Next.js, rebuildable SQLite
                               projection) plus one read-only strategy chat, whose agent process is
                               the only thing here that calls a model. See 04-control-panel.md
```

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

Three tags: `[S#]` sourced · `[Inferred]` reasoned from sourced facts · `[Assumption]` unvalidated,
with a stated way to validate it cheaply.

Source tiers: **A** primary/vendor · **B** reputable trade press · **C** aggregators (Tracxn,
getlatka, PitchBook — *estimates*, never fact) · **D** SEO market-research mills (wiseguyreports,
marketresearchfuture, giiresearch, "Top 10 X in 2026" listicles) — **never cite these; they
fabricate "recent developments" and market sizes.** If a fact appears only in Tier D, it is not a
fact.

Grade customer evidence: customer-confirmed > independent trade press > vendor first-party > a logo
on a wall. No top-down TAM — build bottom-up with every input labelled and the arithmetic visible.

**An external research agent proposes; `gtm.py` verifies.** The `deep-research` skill sends a brief
to a hosted research agent, which returns claims each carrying a URL and a verbatim quote. The
script then fetches every URL itself, through the same path every other command uses, and checks
the quote against the text we extracted. Only a finding whose page fetched and whose quote matched
can become a Source Ledger row, and that row cites the publisher, never the agent. Everything else
is a lead rather than evidence, and no prose the agent writes is copied into a document. The reason
is measured rather than assumed: it is accurate about the world and unreliable about its own work,
so it is used for judgment and never for transport. The evidence is in
`.cline/shared/references/deep-research.md`.

**When a channel turns up nothing, report the emptiness as a finding.** If `voices` says the
community signal is empty, say so, tag buyer-language claims `[Assumption]`, and route the effort to
customer interviews. Never synthesise sentiment from adjacent noise.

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
