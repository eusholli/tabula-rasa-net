# Project Brief — mkt-agents

## What this repo is

`mkt-agents` is not an application — it is a **host for fourteen Cline skills that share one engine**
(`.cline/shared/scripts/gtm.py`), built permanently around a single focus company. It is a *generic
template repo*, cloned once per managed company; company data never enters this repo's history.

## The fourteen skills (`.cline/skills/`)

1. **company-spec** — maintains `company_specification.md`, the living strategic digital twin,
   debated and revised with the user session over session (never regenerated from scratch).
2. **strategy** — turns the spec's evidence into `strategy.md` at the repo root: the committed
   market strategy (category decision, positioning, message house, website direction), built through
   an iterative interview that challenges the user against the spec's evidence. Decision of record
   for the execution skills below.
3. **content-radar** — sweeps earned media/press/community/competitors against the spec to find
   content gaps and draft category-owning content.
4. **content-writer** — writes one publication-ready, `verify`-gated content piece from a topic
   the user chooses, in brand voice and against the spec's evidence: content-radar names the gap,
   this skill writes the piece.
5. **geo-audit** — runs buyer-query matrices against web-search-enabled LLM APIs (Anthropic,
   OpenAI, Gemini, Perplexity) and logs whether the company's domain gets cited
   (`research/<slug>/geo-audit/citation-report.json`).
6. **brand-kit** — extracts visual identity (logo/palette/typography) and tone of voice from the
   live website into `research/<slug>/brand-kit/`.
7. **website-builder** — scaffolds/iterates the real marketing site: Next.js 16.3 + Keystatic
   (git-native CMS, no DB) in `website/`, from the spec's positioning and brand-kit's look and feel.
8. **update-check** — watches every external dependency for drift; proposes, never auto-upgrades.
9. **cmo** — advises what to do next from the same artifacts the control panel displays.
10. **wiki** — the research knowledge base: an Obsidian vault at `research/<slug>/wiki/`
   (Karpathy LLM-wiki pattern). The user curates sources into `raw/`; the skill ingests them into
   interlinked source/people/company/theme/concept pages ranked against the spec-derived interest
   lens, with a follow-watchlist and theme pages tracking the latest discussions.
11. **website-review** — explains the uncommitted changes under `website/` in plain, non-developer
    language, gets approval, and commits them only on request. The sister to `website-builder`.
12. **content-review** — the pre-commit gate for the writing skills: explains the uncommitted
    changes to `company_specification.md`, `strategy.md`, and `research/` in plain language (with
    verify + proof-gap flags), gets approval, and commits only on request.
13. **client-update** — the client-facing executive summary, in Axios Smart Brevity: where the
    spec's Assumption Ledger stands, what the Decision Log settled, what shipped on the site, and
    what is still unproven. Writes a `verify`-gated `research/<slug>/client-update/<date>.md` and a
    paste-ready `<date>.txt` rendered from it by `render_email.py`. Outward-facing sibling of
    `cmo`, and internal to the engine: never promoted on a managed company's public website.
14. **deep-research** — sends one brief to an external research agent (Manus) and re-fetches
    every URL it returns, checking each quote against our own extraction: only `ok` findings can
    be cited, and they cite the publisher, never the agent. Key-gated on `MANUS_API_KEY`, invoked
    by the user alone, and `gtm.py deep-research` spends nothing without `--go`.

All fourteen are **manually invoked** (via Cline skill matching or `/skill-name`) — no cron automation,
with one scheduled exception that is not a skill run: a per-instance launchd job fires `gtm.py
wiki-scan --notify` at 07:00 local (deterministic preprocessing only; synthesis stays in sessions).

## Core requirements

- `gtm.py verify` is a hard gate on every document a skill produces (untagged statistics, dangling
  citations, slop vocabulary, dead links with `--links`).
- Bulk I/O never enters the model's context — it lives in scripts that print bounded digests.
- Every factual claim carries `[S#]` / `[Inferred]` / `[Assumption]`; citations resolve against a
  Source Ledger.

## History

Created by Claude Code (4 commits). Migrated to Cline on 2026-07-19; the pre-migration state is
preserved at annotated git tag **`final-claude-code`** (= commit `c56b1b3`).
