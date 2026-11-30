---
name: paid-media
description: "Plan, write and gate a company's paid advertising on LinkedIn and Google Search: a campaign brief per test tied to the campaign plan, with budget and the result that stops it; ad copy variants checked against verify and each platform's length limits; upload files with every ad paused and the landing page UTM-tagged; and a spend record read from the platforms' campaign reports, with each brief's kill criterion checked. Audiences come from outbound's scored company list. Idle until the campaign plan's Channels table admits paid media. Creates nothing in a platform and spends nothing: a person uploads, sets the budget and turns a campaign on. Use when the user wants a paid campaign, ad copy, a LinkedIn or Google Ads test, an ads budget, or to see what ads cost and returned. DO NOT USE FOR: the target account list itself (outbound), organic social posts (social-ops), email (lifecycle), the landing page (website-builder), site traffic (performance), deciding whether to buy ads at all (campaigns)."
compatibility: "Requires uv (Python 3.11+). No key, no network and no .env: paid_media.py only reads and writes files, so it runs the same in a sandbox."
metadata:
  author: eusholli
  version: "1.0.0"
---

# paid-media

> Parked in the 2026-11 areas refactor, under the `campaigns` area. Nothing schedules it; a campaign
> that needs it raises that as a decision for the user.

Paid media is the one channel where a mistake costs money by the hour, and where two hands on the
same campaign undo each other. This skill writes everything a campaign needs and checks it; a person
uploads it, sets the budget in the platform and turns it on. One agent owns it, so no second agent
pauses or restarts what this one built.

All file work happens in `paid_media.py`, which ships with this skill and runs with `uv run`
(invariant 1). It has no network code, so it cannot create, start or change a campaign, and its
test fails if that ever changes. Connecting it to a platform API would be a different tool,
argued first in `AGENTS.md`.

```bash
P=".cline/skills/paid-media/paid_media.py"
uv run $P check research/<slug>/paid-media/ads/<campaign>.md     # gate one ad file and its brief; exits 1
uv run $P export research/<slug>/paid-media/ads/<campaign>.md    # upload CSV, every ad paused; exits 1 when held
uv run $P import <report.csv> --campaign <id> --platform linkedin --period 2026-11
uv run $P report [--json]                                        # budget, spend, results, kill criteria
uv run .cline/skills/paid-media/test_paid_media.py --with-verify # after any change to the script
```

Everything lands in `research/<slug>/paid-media/`: `briefs/<campaign>.md` (one per campaign),
`ads/<campaign>.md` (the gated copy), `out/<campaign>-<platform>.csv` (the upload file, tracked,
so a team run's export survives its worktree), `spend.json` (campaign totals per period, tracked),
`raw/` (the platform reports a person drops in for `import`, ignored) and `work/` (verify probes,
ignored).

## The plan gate

**This skill is idle unless the campaign plan admits paid media.** `export` reads the `## Channels`
table in `research/<slug>/campaigns/plan.md` and refuses unless a row's channel name says paid,
ads, advertising, sponsored, PPC or search ads. A row that says only "LinkedIn" is organic posting
and admits nothing here. A session may still write briefs and ad files and run `check` while the
gate is shut, and says in one line that nothing exports until a `campaigns` Plan-mode session adds the row.

## The brief

Every campaign starts from a brief, and `check` and `export` hold an ad file whose brief is missing
or incomplete. A brief is a test with a stop condition, never an open budget:

```markdown
---
campaign: li-vpe-2026-11              # the file name, and utm_campaign
platform: linkedin                    # linkedin or google
objective: early-access signups from VP Engineering at scored accounts
audience: research/<slug>/gtm-os/raw/audiences/2026-11-01-platform.csv
budget_total: 500
currency: USD
kill_metric: cost_per_conversion      # cpc, cpm, cost_per_conversion or ctr_below
kill_above: 80                        # for ctr_below, the CTR in percent it must stay above
kill_after_spend: 300                 # judge only after this much is spent
derived_from: company.md @ <last_reviewed> (v<version>)
---

Why this campaign, which plan workstream it serves, what result would make us run it again.
```

The audience line names a file; it never holds the list. LinkedIn takes a company list from
`outbound`'s Audience mode, which writes it under the ignored `gtm-os/raw/audiences/` because a
target list is commercially sensitive. Google Search targets by keyword, so a Google brief names its
keyword themes here instead. Google Customer Match needs emails, so neither skill builds it.

## Ad files

A LinkedIn file holds one variant per section, so a test compares two or three:

```markdown
---
campaign: li-vpe-2026-11
platform: linkedin
final_url: https://example.org/early-access
cta: Sign up
---

## a

headline: Your agents open more pull requests than your team can read
intro: One review queue for every change an agent makes.

## b

headline: Review agent code before it merges
intro: One queue for every pull request an agent opens.
```

A Google file holds one responsive search ad: three to fifteen headlines, two to four descriptions.

```markdown
---
campaign: g-review-queue
platform: google
final_url: https://example.org/early-access
path1: review
path2: queue
---

## headlines

- Review every agent change
- One queue for agent PRs

## descriptions

- Agents open pull requests faster than people review them. Read what changed first.
```

Each file passes these gates before it exports, and `check` runs the same ones:

1. `gtm.py verify` on the whole file, with links swapped out. Ad copy is public copy: no slop, no
   em dashes, and a number carries its tag on the same line. The exported text strips every tag,
   so a figure an ad cannot attribute in words does not belong in the ad.
2. The platform's limits, counted after tags are stripped. Google: headlines 30 characters,
   descriptions 90, paths 15, no duplicate headline. LinkedIn: headline 200, with a warning past 70
   and an intro warning past 150, where the feed cuts the text. The sources and the date checked
   are in the script's constants block; refresh them when a platform changes its specs.
3. A brief with budget, currency, kill criterion and a `derived_from` pin, for the same platform.

`export` writes the upload file with every ad's status `Paused` and the landing page tagged
`utm_source=<platform>`, `utm_medium=paid`, `utm_campaign=<campaign>`, so `web-measure` can say which
campaign sent which visitor. The Google file uses Google Ads Editor's CSV columns; check them
against a fresh Editor export before the first upload, because Google has renamed them before. The
LinkedIn file lists each variant's fields for entry in Campaign Manager.

## Modes

### Plan (once per campaign)

1. Read the plan's Channels row and the workstream it serves, and `company.md`'s Buyers and
   Messaging, by section (`gtm.py spec --file company.md --sections 2 7 --frontmatter`).
2. For LinkedIn, ask `outbound` for the audience file if it is not there. LinkedIn will not serve a list that
   matches too few members; when it says so, tell the user rather than widening the list.
3. Write the brief. The budget and the kill criterion are the user's numbers: propose them with a
   reason and let the user set them.

### Write

1. Load `writing-style.md`. Write two or three variants that differ in one thing (the problem
   named, the proof, the ask), so the test can say which one worked.
2. Use `company.md`'s words for the buyer and the problem. No claim `company.md` or a
   battlecard does not support, and no competitor named in an ad.
3. `check` until it passes, then `export` once the plan admits paid media.
4. Tell the user what to upload, where, at what budget, and what the kill criterion is.

### Operate (weekly while a campaign runs)

1. The user exports each platform's campaign report (campaign totals, the period's dates) into
   `research/<slug>/paid-media/raw/`, where a team run can read it, and `import` reads it. It keeps spend, impressions, clicks and conversions, and refuses a report
   broken down by company, member or job title, because those rows stay in the platform.
2. `report`. It lists spend against budget, CTR, CPC, cost per conversion, and flags any campaign
   over budget or past its kill criterion.
3. A flagged kill criterion goes to the user as a recommendation to pause, with the numbers. The
   user pauses it in the platform; this skill changes nothing there.
4. Conversions the platform reports are its own count. Signups the site recorded are `web-measure`'s
   number, and pipeline is `outbound`'s. Report each by its owner and never add them.

## Rules

- **Nothing reaches a platform from here.** Uploading, setting a budget, turning a campaign on,
  pausing it: each is a person's act in the platform, and in an agent-team run each is Class C.
- **One owner.** Only this skill writes `paid-media/`. Another agent that wants a campaign changed
  names it as a next step for the owner, so two agents never fight over one budget.
- **Every campaign stops on a number.** No brief without a kill criterion and a spend floor to
  judge it at.
- **Spend reaches `campaigns/budget.md` through `campaigns`.** After each `import`, the run
  summary names the campaign, the period and the total from `spend.json`, and `campaigns` adds the line
  (`campaigns/references/budget.md`). This skill never writes `campaigns/`.
- **No people in the repo.** Audience files stay under `gtm-os/raw/`, reports keep campaign totals,
  and nothing here holds a name, email or job title.
- **Earned and paid stay apart.** A sponsored article or paid award entry is `comms`' call to raise
  and the user's to make, never a line slipped into an ads budget.
