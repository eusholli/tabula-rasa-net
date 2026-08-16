---
company: Tabula Rasa
slug: tabula-rasa
artifact: website proof-points ledger
derived_from: strategy.md @ 2026-08-15, company_specification.md Source Ledger
status: internal, never rendered
---

# Website Proof-Points Ledger

> Internal record only. Not linked from any page. Every factual or comparative claim made in
> `website/content/pages/*.mdoc` is listed here with its proof source, tier and status. Citations
> resolve against `company_specification.md`'s Source Ledger. Rendered copy carries no `[S#]`
> brackets; this document is where the tagging discipline lives instead.

## Manifesto (`content/pages/manifesto.mdoc`)

| Claim on page | Proof / source | Tier | Status |
|---|---|---|---|
| "One accountable human runs a forward-deployed workforce of twelve named marketing agents" | The platform's skill roster (`.cline/skills/`, twelve skills), this repository [Inferred] | Internal artifact | Verified: roster exists and matches strategy.md §3 roof |
| "OpenAI and Anthropic forward-deploy engineers to make their models work inside customer companies" | The New Stack, FDE trend piece [S12] | B | Verified via ledger |
| "Palantir did the same with human engineers before them" | strategy.md §1, Category POV, drawing the Palantir/AI-lab inversion [Inferred] | Inferred from S12 | Proof gap: no dedicated Palantir source in the ledger; carried as inferred, not sourced, in strategy.md itself |
| "Coined 2026, unclaimed" (M-FDE) | strategy.md §1: exact-phrase search returned no marketing results, one engine, two query shapes, confidence Medium-High [Inferred] | Inferred, single search pass | Proof gap: one engine only, stated in strategy.md; not re-verified for this page |
| "The roster runs this company's own go-to-market today" | This repository is the working prototype (spec §2, strategy.md §1 Category POV) [Inferred] | Internal artifact | Verified: this site was produced by the workforce described |

## Home (`content/pages/home.mdoc`)

| Claim on page | Proof / source | Tier | Status |
|---|---|---|---|
| Three pillars text (whole department / your judgment / playbook compounds) | strategy.md §3, Pillars 1-3, verbatim paraphrase of the committed message house | Internal, committed strategy | Verified: matches strategy.md §3 exactly in substance |
| Twelve-role roster grid | Platform skill roster: company-spec, strategy, content-radar, content-writer, geo-audit, brand-kit, website-builder, cmo, wiki, update-check, content-review, website-review (`.cline/skills/`) [Inferred] | Internal artifact | Verified against repo skill directory; page uses functional names per strategy.md D7. **2026-08-11 correction:** prior grid listed 8 roles (missing wiki, update-check) against copy claiming ten; grid then matched Workforce page exactly (same 10 items, same order). **2026-08-15:** roster extended to twelve per strategy.md D12, adding the content reviewer and website reviewer cards; grid now lists 12 items, still matching the Workforce page exactly (same 12 items, same order) |
| "Priced against the org you would otherwise hire, not per user" | strategy.md §1 Blueprint, economics rule 4; §6 D3 | Internal, committed strategy | Verified; no price number stated, matches Open Question 6 status |

## The Workforce (`content/pages/workforce.mdoc`)

| Claim on page | Proof / source | Tier | Status |
|---|---|---|---|
| Twelve-role feature grid (strategist through website reviewer) | `.cline/skills/` directory: company-spec, strategy, content-radar, content-writer, geo-audit, brand-kit, website-builder, cmo, wiki, update-check, content-review, website-review [Inferred, functional-name mapping] | Internal artifact | Verified: each described function matches its skill's `SKILL.md` purpose. **2026-08-11 correction:** prior grid listed 8 roles (missing cmo, update-check) against copy claiming ten; grid then matched Home page exactly (same 10 items, same order). **2026-08-15:** roster extended to twelve per strategy.md D12, adding the content reviewer and website reviewer cards; grid now lists 12 items, still matching the Home page exactly (same 12 items, same order) |
| "A check runs against the document... fails the build on an untagged claim, a dead link or a banned phrase" | `.cline/shared/scripts/gtm.py verify`, and `.clinerules/01-project.md` §"`verify` is a hard gate" | Internal artifact, inspectable | Verified: this is the literal mechanism gating this ledger and every spec/strategy document |
| "There is no cron job running the workforce" | `.clinerules/01-project.md`: "All twelve are manually invoked... there is no cron automation" | Internal artifact | Verified, with the one documented exception (`wiki-scan`'s launchd job, which is deterministic preprocessing, not synthesis) |

## The Engagement (`content/pages/engagement.mdoc`)

| Claim on page | Proof / source | Tier | Status |
|---|---|---|---|
| "A specific number is still being set with early design partners" | strategy.md §6 Open Question 1 (engagement price number), spec Open Question 6 | Committed as open | Verified: matches strategy.md's own stated open question, not a bluff |
| FAQ: "who fixes it when the agent is wrong" answer | strategy.md §3 Pillar 2 proof artifact: manual invocation is architectural; `.clinerules/01-project.md` verify gate | Internal artifact | Verified |
| "If you want marketing handled with zero involvement, we are not the right fit" | strategy.md §2 Anti-ICP: "buyers wanting human execution as a hiring stopgap... Advisory requires an owner" | Committed strategy | Verified, direct paraphrase |

**Correction, 2026-08-11:** a prior run rendered a "We have no customer quote to put on this page yet..." disclaimer directly on this page. That was a proof-gap caveat rendered as public copy, which violates `website-builder`'s own "no proof-gap caveats are rendered on the public site" rule (SKILL.md, top-of-file). strategy.md §4 already names the intended proof substitute for missing customer evidence: the Running in Public page ("Our proof substitute until design partners exist"), not an apology sentence on the Engagement page. Removed from `engagement.mdoc`; the gap itself stays tracked here, not on the page.

## Running in Public (`content/pages/running-in-public.mdoc`)

| Claim on page | Proof / source | Tier | Status |
|---|---|---|---|
| "0 customer logos on this site" / "We do not pad the site with a customers page" | strategy.md §4: "Deliberately absent: a customers page (none exist; the spec forbids padding)" | Committed strategy | Verified |
| "A monthly run of buyer queries against answer engines" | `.cline/skills/geo-audit/`; strategy.md §5 Measurement loop & cadence | Internal artifact | Verified: geo-audit skill exists and strategy.md commits to the monthly cadence |
| "The specification... tagged by source" | `company_specification.md`'s embedded Source Ledger, this document's own format | Internal artifact | Verified, self-referential and inspectable |

## Alternatives (`content/pages/alternatives.mdoc`)

| Claim on page | Proof / source | Tier | Status |
|---|---|---|---|
| "Jasper at $59 to $69 per month" | Jasper pricing page [S3] | A (vendor primary) | Verified via ledger |
| "An outbound tool brings a larger contact database than we do" / 11x contact database | 11x comparison-page farm [S11] | A/B (vendor primary, comparison content) | Verified via ledger; strategy.md §2 cites this as "400M+ contact database" |
| Comparison table row "Pricing shape... e.g. Jasper at $59 to $69 per month" | Same as above [S3] | A | Verified via ledger |
| "On any single task, a specialist wins today" (concession) | strategy.md §3 Pillar 1 concession line, §2 Unique attributes table | Committed strategy | Verified, direct paraphrase of a concession strategy.md requires |

## Known proof gaps carried forward (not claims to fix, claims to watch)

- The whole-function workforce claim is "true at prototype level" only; strategy.md §2 states no design-partner output portfolio exists yet. The site does not claim otherwise anywhere (checked: no "customers," "results," or "case study" language appears on the Engagement page after the 2026-08-11 correction above, or elsewhere, outside the Running in Public page's own framing of itself as the proof substitute).
- The cross-customer improvement loop (Pillar 3) is a design, not a dataset (strategy.md §3 Pillar 3 concession). The Workforce page describes the quality gate, which is real and inspectable, and does not claim a cross-customer loop exists.
- **The roster is twelve on the site and thirteen in the engine, on purpose (2026-08-16).** The
  template gained a thirteenth skill, `client-update`, which writes the client-facing executive
  summary of where an engagement's assumptions stand. It is internal to the engine and is not sold
  as one of the named agents, so the Home and Workforce grids stay at twelve and `strategy.md` D12
  is unchanged. The twelve-role claim above is therefore accurate rather than stale. Anyone
  reconciling the grid against `.cline/skills/` will find one directory more than the site lists,
  and this is the reason. If the roster claim is ever revisited, decide the publish question here
  first rather than counting directories.
- No page states Tabula Rasa's own price. Verified by grep across `content/pages/*.mdoc`: the only currency figures present belong to competitors, cited to the ledger [S3] [S11] in the Alternatives table above, not to Tabula Rasa.
