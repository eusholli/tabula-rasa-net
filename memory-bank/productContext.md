# Product Context — mkt-agents

## Why this exists

Marketing/GTM work for a single focus company needs **continuity**, not one-shot reports. Strategy
docs go stale, competitor moves go unnoticed, AI-search visibility goes unmeasured, and generated
copy drifts off-brand and off-evidence. This repo is the permanent home for that company's
go-to-market brain.

## Problems it solves

- **Stale strategy** → `company-spec` keeps `company_specification.md` alive through structured
  debate with the user, with a Review History and Open Questions, never a silent regeneration.
- **Expensive re-research** → `gtm.py` content-hashes and caches every fetched page; `diff` names
  what changed so re-analysis costs ~zero tokens (measured 23.7x context reduction on first harvest).
- **Unsupported claims / slop** → `verify` is a hard gate: untagged statistics, dangling citations,
  slop vocabulary and dead links fail the build. Tier-D SEO-mill sources are never citable.
- **AI-search invisibility** → `geo-audit` turns the manual "ask ChatGPT and eyeball it" check into
  a repeatable, append-only citation time series.
- **Inconsistent brand** → `brand-kit` snapshots the real visual identity + verbatim-quote-backed
  voice so downstream content/website work stays on-brand.
- **Vaporware websites** → `website-builder` builds and runs the actual Next.js site locally,
  iterated live with the user.

## How it should work (UX goals)

- The agent **debates, never dictates**: `company-spec` sessions end by asking the user whether to
  finalize or continue the interview/research loop.
- Emptiness is a finding: when a channel (e.g. community signal) turns up nothing, say so plainly
  instead of synthesizing sentiment from noise.
- Reporting back is concrete: measured token savings (not estimates), which engines ran vs. were
  skipped, which claims trace to proof gaps, and exact file paths.
