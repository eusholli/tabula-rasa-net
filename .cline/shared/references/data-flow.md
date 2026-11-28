# The data flow: where every artifact lands, and the coupling that will bite you

Loaded when a session needs to know what writes a path, what reads it, or why two documents
have to agree. Each path's full detail lives in the `SKILL.md` of the skill that owns it; this
is the map, not the specification.

## The shape

```
company.md                   ← company skill: the one company document, root-level, edited in
        │                      place: positioning, messaging and the Terms we own, pricing, ICP,
        │                      buyers, what we are testing now. Replaced company_specification.md
        │                      and strategy.md in the 2026-11 areas refactor
        │  slug: <slug> ────────────────────────► routes every command's output
        ▼
research/<slug>/company/     ← its append-only tail, tracked: source-ledger.md,
                               assumption-ledger.md, decision-log.md, quarantine.md,
                               review-history.md, open-questions.md, decks/, and archive/ (the
                               strategy records frozen 2026-11-09). `verify` resolves against the
                               ledgers and `gtm.py spec --sections "<name>"` prints one
research/<slug>/work/        ← intermediates (gitignored): facts.json, discover.json,
                               harvest-index.json, blocked.jsonl, spec-health.json
research/content/<date>/     ← content pieces (write and interview mode), <slug>.metrics.json
                               once published
research/<slug>/authors/<author>/ ← content interview mode: profile.md, and interviews/<date>-<subject>/
                               (brief.json, map.md, answers.jsonl append-only, draft.md, edit.md,
                               gates.json). Every answers.jsonl under one author is their bank
research/<slug>/intel/       ← Intelligence: competitors.md (the landscape and the differentiator
                               as assessed), market-map.md (every company the wiki follows placed
                               against company.md: rival, benchmark, adjacent, ignore), and
                               battlecards/<competitor>.md, one concede-first dossier each, pinned
                               to company.md with derived_from and citing the Source Ledger, and
                               radar/<date>/findings.md from content-radar, radar/latest the newest
research/<slug>/brand-kit/   ← brand-contract.md, brand-kit.json, references/, compositions/,
                               interviews/<date>.md, and the frozen archives;
                               decisions/<id>.md from 2026-09-27, the records §2 and §5 render
                               from
research/<slug>/geo-audit/   ← web-measure Answers mode: citation-report.json, calibration/<date>/
research/<slug>/site-audit/  ← web-measure Audit mode: reports/<date>-audit.md, requests/
research/<slug>/site-ops/<domain>/  ← web-measure Operate mode, one per live site: site.json, data/<source>/<date>.json
                               from the daily pull, inbox/ for hand exports, reports/<date>-weekly.md
research/<slug>/social-ops/<domain>/  ← social-ops, one per site: site.json, templates/, posts/,
                               data/posts/<date>.json, data/audience/<date>.json (followers and
                               seven-day channel totals), inbox/ (LinkedIn follower exports),
                               state.json (feed entries drafted, Buffer ids, tracked), work/
                               (run.log, ignored)
research/<slug>/website/     ← dated notes and web-measure Claims mode's <date>-site-audit.md. Nothing here
                               describes the site: the site describes itself.
                               decisions/<id>.md from 2026-10-17, written by website-builder:
                               why a page is built as it is (fold, order, ask), one per choice
research/<slug>/deep-research/<date>/  ← findings.{json,md}, every claim re-fetched by us
research/<slug>/campaigns/   ← campaigns: plan.md (the campaign plan, amended in place),
                               <id>/campaign.md (one bundle per campaign; the id is the join key
                               with a post's campaign: and utm_campaign), budget.md,
                               decision-log.md (append-only), plans/ and proposals/ (dated).
                               Replaced cmo/ in the 2026-11 areas refactor
research/<slug>/reports/     ← performance: <date>-week.md, the Friday review, and
                               <date>-brief.md, the lines Home opens with; growth.json (weekly
                               rows and each post's series, derived from the daily pulls by
                               `gtm.py growth --write`, rebuildable)
research/<slug>/gtm-os/       ← outbound: icp-rules.yaml (the ICP as rules) compiled to
                               icp-contract.json, persona-rules.yaml compiled to
                               persona-contract.json (buyer personas by job title, from
                               `gtm.py persona-contract`, read by `lifecycle.py audience`), signals.yaml, enrich.yaml (the questions
                               `gtm.py enrich` asks per field), messaging/<segment>-<channel>.md,
                               pipeline.json (PII-free CRM counts, from `pipeline-pull`),
                               funnel.json (counts by owner from site-ops, social-ops,
                               lifecycle, paid-media and pipeline.json, never summed, from
                               `gtm.py funnel --write`, which the ops agent owns),
                               runs.json (count-only signal, enrich, hiring and warm-path runs, from
                               `accounts --push`), and raw/, gitignored, which holds anything
                               naming a person or a target company: account lists, raw/signals/
                               (signal-run's lists, the CSV enrich reads), enriched CSVs,
                               raw/enrich/ evidence, raw/summaries.json (homepage one-liners),
                               raw/network/ (connectors' LinkedIn exports and positions
                               files, groups.csv, exclude.txt), raw/warm/ (warm-paths
                               output, The Swarm's cached pages, domains.json),
                               and the pull's last-companies, last-deals, last-engagement and
                               last-meta files, which the console's /campaigns/outbound grid reads
research/<slug>/lifecycle/    ← lifecycle: config.json (sender, domain, postal address, segment
                               ids), emails/ and sequences/ (the gated sources), out/ (rendered
                               HTML), data/<date>.json (counts from the daily pull, no addresses),
                               data/audience/<date>.json (subscribers by persona, counts only),
                               pushed.json (Resend ids, tracked), work/ (run.log and
                               audience-state.json, hashed contact ids, ignored)
research/<slug>/paid-media/   ← paid-media: briefs/ (budget and kill criterion per campaign),
                               ads/ (the gated copy), out/<campaign>-<platform>.csv (upload
                               files, every ad paused, tracked), spend.json (campaign totals per
                               period, no people), raw/ (dropped-in platform reports, ignored),
                               work/ (verify probes, ignored)
research/<slug>/enablement/   ← enablement: one-pagers/, talk-tracks/, objections.md, battlecards/
                               (sales summaries of research/<slug>/intel/battlecards/),
                               case-studies/, launch-kits/, decks/, references.md (permission per customer, no contact
                               details); each file pins company.md with derived_from. Parked
                               under campaigns
research/<slug>/comms/        ← comms: list.md (media and analyst list, no contact details),
                               calendar.md (calls for speakers, awards), pitches/, releases/,
                               briefings/, coverage.md (each row's Source Ledger ID); drafts pin
                               company.md with derived_from and are audience: external
research/<slug>/video/<film>/ ← video: notebook.md, script/draft-<n>.md, brief.md, shotlist.md,
                               captions.json, storyboard.html, delivery.md, the HyperFrames
                               source (index.html, compositions/, assets/), blender/<shot>.py;
                               reviews/ and out/ renders ignored
research/<slug>/wiki/        ← Obsidian vault; signal-report.md is THE output, read by
                               company, campaigns and content-radar
<any doc>.reader.md            ← generated by `gtm.py render-refs`: [S#] as named links, untracked,
                               never edited or gated; the source file stays canonical;
                               `render-refs --stale` (the post-merge hook) refreshes them after a pull
research/<slug>/kpi-targets.json  ← performance: the targets the Performance page flags against
        │
        ▼
website/                     ← the company's statement of record. Next.js App Router + Tailwind 4
                               + shadcn/ui, git-native content, no DB. What it says is read out
                               of it with `gtm.py site-read`, never transcribed into a document
control-panel/               ← status dashboard over the artifacts (Next.js, rebuildable SQLite
                               projection) plus the Team page and the agent team's runtime
                               (control-panel/team/), the only thing here that calls a
                               model. See 04-control-panel.md and agent-team.md
```

There is no `work/sections/*.md` + assemble step and no dated `gtm-company.md`/
`competitive-snapshot.md`/`battlecards.md` output. That pattern belonged to the retired one-shot
report pipeline. The per-competitor files under `intel/battlecards/` are living documents edited in
place, split out so a session that reads `company.md` whole does not pay for every dossier. The
`company` skill edits `company.md` **in place**; `content-radar` writes dated findings and briefs
to `intel/radar/<date>/` and `content` writes finished, verify-gated pieces to `research/content/<date>/`, all citing
back into the company ledger.

## The first coupling: every citation resolves against a Source Ledger

The Source Ledger is `research/<slug>/company/source-ledger.md`, and its assumption register is
`research/<slug>/company/assumption-ledger.md`. Both used to sit inside
the old `company_specification.md` and were split out on 2026-09-27, with the Decision Log, the
Quarantine and the Review History, because all five only ever grow and five skills read the
document whole. `verify` reads the document plus that tail as one record, so nothing about
resolution changed: `parse_spec_md` unions the rows in, and `render-refs` still names every
source. The directory is derived from the slug like every other output path, so it follows a
rename: `gtm.py validate` moves it and rewrites the Appendices table when the frontmatter slug
stops matching, which is what the bootstrap does immediately after `init`, and `migrate` does
the same for a repo that has already drifted. A document with its own embedded `## Source Ledger` (a signal report)
still resolves against that table and numbers from S1 independently. A `content-radar` findings
file, a `content` piece or a battlecard has no ledger of its own, so its
citations fall back to the Source Ledger.

**When you discover a new source mid-session, add it to the ledger before citing it
anywhere else.** An `[S#]` with no ledger row is a dangling citation and `verify` fails the
whole document. The command does the bookkeeping, so the model never copies a row by hand:

```bash
uv run .cline/shared/scripts/gtm.py ledger-add research/<slug>/wiki/sources/<page>.md   # url, tier, date from the page
uv run .cline/shared/scripts/gtm.py ledger-add <url> --tier B --kind "trade press"
uv run .cline/shared/scripts/gtm.py ledger-add --assumption "<claim>" --validation "<test>"
```

It dedupes by URL (a source already there prints its existing `S#`), refuses Tier D, assigns
the next ID and prints it. **The two ledgers are shared registers, not documents one skill
owns.** Any skill writing a gated document adds the row it needs in its own session and cites
it there; a missing row is never a reason to hand the evidence to a `company` session.
`company` owns the document's analysis and the ledgers' hygiene: retiring a row, re-fetching a
stale one, settling a disputed tier. A new row moves no `version` and stales no pin.
The append goes to the sidecar file, never back into `company.md`: a ledger row or one of the five headings reappearing in the document
is a `verify` FAIL, and `gtm.py migrate --apply` moves a whole section back out. To read a tail
section without opening the file, ask for it:
`uv run .cline/shared/scripts/gtm.py spec --sections "Source Ledger"`.

## The second coupling: precedence, and which way it runs

`company.md` holds the decisions and the evidence under them, and is the one place claims are
tracked: what the company claims, where, and each claim's proof status, cited to a ledger row
rather than restated. The wording of each claim lives once, in its Terms we own table under
Messaging, with the forms it has retired beside it; `gtm.py claims-sweep` finds any live copy of
a retired figure. `brand-contract.md` decides how that sounds and looks. Information runs one way,
from evidence to decision to expression, and each document is written only under the rules of the
skill that owns it, by whichever session finds the edit. The one exception is that every skill
appends to the ledgers (the first coupling, above).

Nothing flows back up into `company.md` except as a question. Intelligence's `competitors.md`
and market map sit beside it, not above it: they place rivals against its claims, and a claim a
rival now makes too is raised in one line, never edited in. Before the 2026-11 areas refactor the
evidence and the decisions sat in two documents that pinned each other, and each strategy change
produced a spec edit that staled the strategy's own pin. A session that finds a problem in a
neighbouring document raises it with the user before fixing it under that document's own rules,
never quietly under its own. The campaign plan, `campaigns/plan.md`, sits below `company.md` on the same terms: it
executes, and a plan that needs a change of direction says so rather than making the change.
`gtm-os/icp-rules.yaml` sits below `company.md` too: it turns the ICP table into weights, and a
segment it adds or redefines is a `company` decision first.

One arrow runs the other way, and since 2026-09-14 it runs first. `website/` is the master:
rule 2 of `.clinerules/02-website.md` gives it the words and the claims alike. A document that
disagrees with the shipped site is the document that gets corrected, in the session that finds
the disagreement, with no approval cycle and no queue in between. `company.md` is the exception
(`strategy.md` was, from 2026-10-17): the site executes its story and buyers rather than restating them, so a page
corrects it only by leaving its claims, pillars, terms or buyers, and then as a question. Nothing transcribes the site,
so nothing has to be kept in step with it: what the site says is read out of the site, with
`uv run .cline/shared/scripts/gtm.py site-read --site website`, which costs about 3KB and cannot
go stale.

What `verify` contributes is the warning tier: a stale `derived_from` pin (or an older `spec_ref` or
`strategy_ref`) tells you a downstream document was written against a version of an upstream
one that has since moved, which is the cheap mechanical signal that an edit is owed. Pins name a
version, and an upstream session bumps `version` only when something downstream documents rely
on changed: a decision, a figure, what a ledger row says. A reword or a new source row moves
`last_reviewed` alone and stales nothing.

This order is also what `gtm.py recall` groups its results by, rather than by score, so a hit in a
frozen archive can never come back above the live spec. That is the property no similarity ranking
has, and it is why searching these artifacts stayed a grep. The mechanics are
`.cline/shared/references/recall.md`.
