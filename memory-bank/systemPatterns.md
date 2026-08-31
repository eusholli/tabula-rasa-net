# System Patterns — mkt-agents

## The two invariants (do not undo)

1. **Bulk I/O lives in `gtm.py` (and skill scripts), never in the model's context.** Fetching with
   `httpx` + `trafilatura`, content-hashing, caching to `research/.cache/pages/<hash>.json`, and
   printing a bounded digest keeps model-token cost near zero. Read the digest; grep the cache for
   details; never re-fetch what's cached. Web search/fetch tools (`fetch_web_content`, browser) are
   only for what scripts can't reach (paywalled notes, video/audio, corroboration).
2. **`verify` is a hard gate, not a lint.** It exits non-zero and must not be routed around — no
   skipping `--links` to get a pass.

## Data flow (keyed off the spec's `slug:` frontmatter)

```
company_specification.md  →  research/<slug>/work/ (gitignored intermediates)
                          →  research/content/<date>/ (+ latest symlink)     [content-radar, content-writer]
                          →  research/<slug>/brand-kit/brand-kit.json        [brand-kit]
                          →  research/<slug>/geo-audit/citation-report.json  [geo-audit, append-only]
                          →  research/<slug>/deep-research/<date>/          [deep-research: findings,
                             each one re-fetched and quote-checked; raw/ payload gitignored]
                          →  research/<slug>/wiki/                           [wiki: Obsidian vault;
                             raw/ sources + maintained pages; wiki/work/ gitignored]
                          →  website/                                        [website-builder]
```

`content-radar` and `content-writer` share the `research/content/<date>/` tree and its `latest`
symlink: the radar runs the sweep and finds the gaps, the writer turns a chosen gap into a full
verify-gated piece. The wiki inverts the usual direction for research: sources flow IN from the user's raw/ drops
(and an approval-gated sweep inbox), the skill maintains the pages, and the other skills read it
index-first. Its conventions live in `.cline/shared/references/wiki-schema.md`; its bulk I/O in
`gtm.py wiki-scan`/`wiki-sweep`/`wiki-inbox`/`wiki-digest`. A per-instance launchd job runs
`wiki-scan` at 0700 local — deterministic preprocessing only, the repo's one scheduled
exception; synthesis stays interactive (`.cline/skills/wiki/install-wiki-scan.sh`).
`wiki-digest` (deterministic: log.md + page frontmatter, never raw/) feeds Phase 6, the
interactive weekly digest filed under `digests/`; open questions are first-class `questions/`
pages, with `overview.md` as their ranked view (the watchlist.md-vs-entity-pages pattern).

**A model is for judgment, not for transport.** The rule the deleted browser engine left
behind, and the rule `deep-research` is built on. An external research agent proposes
claims, each with a URL and a verbatim quote; `gtm.py` fetches every URL itself through the
same `fetch_one` path and matches the quote against the text we extracted. Only a finding
that fetched and matched can become a Source Ledger row, and the row cites the publisher,
never the agent. Nothing the agent returns is written into `research/.cache/pages/` or
counted as a fetch. Manus is accurate about the world and unreliable about its own work:
the measurements are in `.cline/shared/references/deep-research.md`.

**Source Ledger coupling:** every document's `[S#]` citations resolve against a ledger —
`company_specification.md` embeds its own; drafts fall back to it. New sources are appended to the
ledger *before* being cited, or `verify` fails the document.

## Skill structure pattern

- Each skill = `.cline/skills/<name>/SKILL.md` (YAML frontmatter `name` == directory, `description`
  drives Cline's auto-matching) + optional bundled scripts (`extract_brand.py`, `run_audit.py`).
- SKILL.md files are phase-by-phase orchestrators; `.cline/shared/references/*.md` are loaded on
  demand (`evidence-rules.md` applies to everything).
- `company-spec` branches bootstrap-vs-revisit; the others are fresh sweeps that refresh in place
  (brand-kit) or append (geo-audit). Scripts never cross-import `gtm.py`.
- The two review skills (`website-review`, `content-review`) form a shared pre-commit pattern:
  read `gtm.py changes` as a bounded digest of uncommitted changes, explain them in plain language
  grouped by theme or area, run an approve-or-change loop, and commit only the reviewed paths on
  request. They read the working tree, never the model's memory.

## Template/instance repo model

- Template mode (this repo): `.gitignore` excludes `company_specification.{md,pdf}`, `research/`,
  `website/`. Instance mode (company clone): `cp .gitignore.company .gitignore` tracks them
  (`cp`, not `mv`, so `.gitignore.company` stays tracked and upstream ignore improvements keep
  merging into clones). Full lifecycle: root `README.md`.
- Engine improvements flow template → clones via `git fetch upstream && git merge upstream/main`.

## Cline layout (post-migration)

- `.clinerules/01-project.md` — always-on project rules (the former `CLAUDE.md`).
- `.clinerules/02-website.md` — conditional rule (`paths: ["website/**"]`) with the Next.js warning.
- `.cline/skills/`, `.cline/shared/` — skills + engine (Cline-recommended locations, versioned).
- `memory-bank/` — this memory bank (per the user's global Cline instructions).
