---
document: brand-contract
company: Tabula Rasa
slug: tabula-rasa
version: 1.0
last_reviewed: 2026-11-30
status: specified
source_mode: init
derived_from: company.md @ 9d210db (v2)
---

# Tabula Rasa brand contract

What the site cannot hold in code: how Tabula Rasa sounds, and what the page is trying to look like.

Colour, type, spacing, radius and borders live in `website/src/app/globals.css`, which is the token
contract itself. Positioning, the category and the pillars are `company.md`'s decisions and are read
there. This contract transposes the brand kit designed with the user on 2026-08-10 and the type and
layout decisions of 2026-08-11 into the 2026-11 engine's layout without changing any decision; the
old kit is archived at `research/tabula-rasa/brand-kit/archive/brand-kit-2026-08.md`.

**The site is the truth** (`.clinerules/02-website.md` rule 2). Where a page and this document
disagree, the page is right and this document gets corrected.

# 2. Voice

Declarative, conceding, bounded.

The voice was drawn from the company's own committed message house rather than from site copy,
because no site existed when it was decided.

## 2.1 Do

| Rule | A sentence that obeys it |
|---|---|
| State the claim in a short sentence, then stop | One accountable human. A team of eight marketing agents. One shared memory. |
| Name who does the work | We forward-deploy the marketers, and the marketers are software. |
| Concede a competitor's strength by name before the claim | On any single task a specialist wins today. We win the org chart, not the task. |
| Draw the operating boundary in one clause | Nothing is saved, spent, sent or published until you approve it. |
| Say who we refuse | A buyer who wants zero involvement should hire an agency. We refuse them. |

## 2.2 Don't

| Rule | The sentence it rules out | What to write instead |
|---|---|---|
| No promise of hands-off marketing | Set it up and let the AI run your marketing. | The team does the work; you approve what lands. |
| No claim that we replace a team the buyer has | Replace your marketing team with AI. | Run marketing before you would otherwise hire. |
| No hedged boundary | The agents usually check with you first. | Every save, spend, send and publish waits for your approval. |
| No tool language for ourselves | The best AI marketing tool for startups. | A marketing department, not another tool. |

## 2.3 Lexicon

Owned terms are carried down from `company.md`'s Terms we own.

| Term | What it means | Never say instead | Where it does the most work |
|---|---|---|---|
| Marketing Department of One | one accountable human plus the agent team, doing the work of a marketing department | marketing team of one, one-person marketing team | the Manifesto's title and definition |
| M-FDE | an agent deployed inside the customer's company to run marketing work | AI marketer, marketing bot | the Manifesto; the companion tag beside the wordmark |
| agent team | the eight agents over seven areas that run the work, in Slack, under approval | twelve named roles, AI tool suite | the home page's team section and the team page |
| approval card | the Slack card an agent raises before it saves, spends, sends or publishes | autopilot | the home page's how-it-works strip |
| design partnership | the offer: the agent team plus a Tabula Rasa advisor, priced as an engagement | subscription, seat licence | the early-access page and every call to action |
| market discovery | the standing work of finding and holding a distinct position | marketing automation | the Manifesto and the home page's argument |

Refused terms, decided here:

| Refused | Why | Say instead | Scope | Exempt |
|---|---|---|---|---|
| autonomous marketing | nothing lands without approval, so the phrase is false | the team works; you approve what lands | all | |
| set and forget | the same falsehood, and the anti-ICP's wish | approval card | all | |
| autopilot | the same | approval card | all | |
| replaces your marketing team | we serve the company that has no team | before you would otherwise hire | all | |
| AI does your positioning | positioning stays with the human; we advise | your judgment, our workforce | all | |

## 2.4 The reader's nouns

| Their noun | Our equivalent | Heard where | Which one goes in public copy |
|---|---|---|---|
| marketing team | the agent team | competitor positioning in the 2026-08-10 harvest, not buyers | ours, beside theirs on first use |
| AI marketing agents | M-FDE | the Gartner and G2 category names, unconfirmed (in Quarantine) | theirs in titles and metadata, ours in the argument |

No buyer has been recorded saying any noun yet: the voices run found too little on HN and Reddit,
and no sales calls have happened. The company is still writing partly to itself, and the first five
calls should fill this table.

# 5. Visual direction

## 5.1 Governing idea

An instrument panel for a marketing department: precise, quiet, readable at a glance, with signal
colour only where something needs attention.

## 5.2 Aesthetic

Swedish design and Apple for restraint and generous white space; SpaceX mission control for the
telemetry feel of the accents and the monospace readouts. Refused here beyond the shared deny-list:
gradients, glassmorphism, and any illustration of robots or brains.

## 5.3 Depth and geometry

Flat. Surfaces separate by a hairline (`--color-border-subtle`, Instrument Line) or by a tinted band
(`--color-surface-sunken`, Panel Gray); there are no shadows (`--shadow-panel: none`). Corners are
small: 6px on controls and panels, 4px on chips, 0 where flush. One inverted region per page at
most, on Deep Graphite.

## 5.4 Photography and illustration

None. The only images are real screenshots of the control panel, dated and captioned, and diagrams
drawn in the token colours. A stock photo or a generated illustration never appears.

## 5.5 The signature

The wordmark TABULA RASA in Space Grotesk 500, uppercase, tracked 0.08em, with JetBrains Mono
readouts (dates, figures, source tags, the M-FDE tag at 0.12em) against white. Telemetry Blue
`#2F5CFF` is the signal; Ignition Amber `#FF5A1F` appears once per page at most, on the one
conversion ask or a live marker, with Deep Graphite type on it, never white.

## 5.6 Motion

Two animated elements per page at most: hover and focus transitions on controls (150ms, ease-out)
and the org-chart-to-agents panel on the home page. No parallax, no scroll-triggered reveals.

## 5.7 The board, and the one ruled out

Chosen: white instrument panel with blue signal and rare amber. Ruled out: a dark-first console
look. It would have matched the developer-tool category and read as a tool for engineers, which
argues against "a department, not another tool" and costs legibility for long prose.

## 5.8 Texture

Nothing. No grain, noise or paper.

## Colour and contrast

The values are in `globals.css`. Every ratio below is `contrast.py --strict` output over
`research/tabula-rasa/brand-kit/palette.json`, run 2026-11-30; the full matrix is in
`contrast-report.md` beside this file.

| Foreground | Background | Requirement | Ratio | Result |
|---|---|---|---|---|
| Deep Graphite Ink | Panel White | AAA normal text | 19.32 | pass |
| Readout Gray | Panel White | AA normal text | 5.98 | pass |
| Readout Gray | Panel Gray | AA normal text | 5.53 | pass |
| Telemetry Blue | Panel White | AA normal text | 5.13 | pass |
| White | Telemetry Blue | AA normal text | 5.13 | pass |
| White | Deep Graphite | AA normal text | 19.32 | pass |
| On Graphite Muted | Deep Graphite | non-text contrast | 10.32 | pass |
| Telemetry Blue Light | Deep Graphite | AA normal text | 7.36 | pass |
| Readout Gray | Panel White | non-text contrast | 5.98 | pass |

The trap: Ignition Amber on Panel White is 3.12, legal for large text, icons and borders, never body
copy. Rule Gray `#B7BEC9` on white is 1.87, so it is a decorative hairline only, never a control
border; `--color-border-strong` is Readout Gray.

Status colours: the brand has no green or red. `--color-status-warn` is Ignition Amber,
`--color-status-info` Telemetry Blue and `--color-status-neutral` Readout Gray; `--color-status-ok`
and `--color-status-risk` are declined until a page needs them.

# Open decisions

| # | Question | Options and what each costs | Recommendation | Blocks a build? |
|---|---|---|---|---|
| 1 | A symbol mark beside the wordmark | None: the favicon stays a letterform. A mark: one design session, and a new asset to keep consistent | Stay with the wordmark until the first design partner | no |
| 2 | Status colours for OK and risk | Decline: charts use blue, amber and graphite only. Add a green and a red: two new values to test for contrast | Decline until a page shows a pass or fail state | no |
