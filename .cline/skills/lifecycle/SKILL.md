---
name: lifecycle
description: "Write, gate and stage a company's email through Resend: newsletters built from published pieces, nurture and onboarding sequences per buyer and stage from company.md's Messaging, each checked against verify, subject and preheader limits, an unsubscribe link and the sender's postal address, then created in Resend as an unsent broadcast or unpublished templates a person reviews there. Reads back status, opens, clicks and segment counts. Idle until the campaign plan's Channels table admits email. Use when the user wants a newsletter, a welcome or nurture sequence, waitlist onboarding, or to see how email is doing. DO NOT USE FOR: one-to-one prospecting to scored accounts (outbound), social posts (social-ops), writing the piece a newsletter links to (content), site traffic (web-measure)."
compatibility: "Requires uv (Python 3.11+), outbound network access and RESEND_API_KEY, a Resend API key with a verified sending domain. Without the key, `render` still gates and writes HTML, and `push`, `automation`, `pull` and `check --live` stop with a notice. The optional daily pull is macOS-only (launchd)."
metadata:
  author: eusholli
  version: "1.0.0"
---

# lifecycle

An email list is the one audience a company owns outright, and one careless send can lose a share
of it for good. This skill writes and checks the email and stages it in Resend; a person reads it
there and presses send. It has three modes: **launch**, once per company, **write**, whenever a
newsletter or sequence is due, and **operate**, weekly.

All network work happens in `lifecycle.py`, which ships with this skill and runs with `uv run`
(invariant 1). The model writes email files and reads the digest `report` prints.

```bash
L=".cline/skills/lifecycle/lifecycle.py"
uv run $L init --from "Name <hello@example.org>" --domain example.org \
    --postal-address "1 Main St, Town, ST 00000, US" --segment early-access=<Resend segment id>
uv run $L check [--live]                 # launch gate on the config, exits 1 on any failure
uv run $L render <file>                  # gate one file and write its HTML to out/, exits 1 when held
uv run $L push <file> [--dry-run]        # a broadcast draft, or unpublished templates for a sequence
uv run $L automation <sequence> [--dry-run]   # after a person publishes the templates
uv run $L pull                           # status, metrics and segment counts, no addresses, then audience
uv run $L audience [--dry-run] [--limit N]   # new subscribers enriched, classed by persona, sent to the CRM
uv run $L audience --backfill [--go]     # the list as it stood at the first run: estimate, then spend
uv run $L audience --setup               # create the CRM person attributes, once
uv run $L audience --selftest            # fails if a person field reaches any file written
uv run $L report [--json]
uv run .cline/skills/lifecycle/test_lifecycle.py   # offline tests, after any change to the script
bash .cline/skills/lifecycle/install-schedule.sh install
```

Everything lands in `research/<slug>/lifecycle/`: `config.json` (sender, domain, postal address,
segments), `emails/` (one file per broadcast), `sequences/` (one file per sequence), `out/` (the
rendered HTML and text, for reading before a push), `data/<date>.json` (what `pull` read),
`pushed.json` (which files are in Resend under which ids; tracked, because a team run's worktree is
deleted after it lands), `data/audience/<date>.json` (subscribers by persona and seniority, new in
seven days, target-persona share, credits spent; counts only) and `work/` (`run.log` and
`audience-state.json`, hashed contact ids and statuses, ignored).

## Audience: who subscribes

`audience` answers the question a subscriber count cannot: are the right people signing up. Each new
contact's address goes to the enrichment vendor named in `PERSON_ENRICH_PROVIDER` and nowhere else;
the vendor's title is matched against `research/<slug>/gtm-os/persona-contract.json`, compiled by
`gtm.py persona-contract` from `company.md`'s Buyers. The person is upserted into Attio with
`persona`, `seniority`, `job_title`, `newsletter_status` and `contact_source = newsletter`. The
repo keeps counts. A title the vendor does not return is `unknown`; a title no pattern matches is
`other`; neither is guessed. Without a compiled contract every title counts as `unclassified`.

The first run takes the list as it stands as a backlog and enriches nobody in it. `--backfill`
prints what enriching it would cost and spends only with `--go`, at most the daily cap per run.
`AUDIENCE_ENRICH_DAILY_CAP` (default 25) holds every run on a day together; a contact over the cap
waits for the next day unclassified. A subscriber is never an outbound contact
(`.cline/shared/references/gtm-os.md`).

## The one rule

**The script creates drafts in Resend and nothing else.** A broadcast is created unsent. A
sequence's emails are created as unpublished templates, and its automation, once a person has
published them, is created disabled. Sending a broadcast, publishing a template and enabling an
automation all happen in Resend, by a person. There is no flag to send from here, and the test
fails if the script's code ever names a send, a schedule or a publish. A session asked to send
something now writes the file, pushes it, and tells the user it is waiting in Resend.

In an agent-team run, `push` and `automation` reach Resend only through `request_external`, so
each is a card the user approves before the draft exists. `render`, `check` and `report` run in
the run's sandbox. The run commits `pushed.json` with the rest of its work. When the user
rejects a run after its push was approved, the draft already exists in Resend with no record here,
so the run's summary says so and the user deletes the draft there.

## The plan gate

**This skill is idle unless the campaign plan admits email.** `push` reads the `## Channels`
table in `research/<slug>/campaigns/plan.md` and refuses unless a row's channel name says
email, newsletter, lifecycle or nurture. A plan that holds public content back holds email back
too, because a newsletter is public the moment it reaches an inbox. A session may still write and
`render` files while the gate is shut, so a sequence is ready on the day the plan opens; it says
in one line that nothing will push until a `campaigns` Plan-mode session adds the row. A promise on the
site, such as a privacy page saying the company will send what it publishes, explains why the
skill exists. It is not the plan admitting the channel.

## Email files

A broadcast is a Markdown file in `emails/`, named `<YYYY-MM-DD>-<slug>.md`:

```markdown
---
kind: broadcast
subject: The review queue shipped          # 78 characters at most
preheader: What changed and why            # 120 at most; the inbox preview line
segment: early-access                      # a key from config.json segments
campaign: q1-launch                        # utm_campaign: the campaign's id, so its page counts the visits.
                                           # Left out, it falls back to the file name, which no campaign matches
---

The body, in Markdown. Plain prose, one column, links written out.
```

A sequence is a Markdown file in `sequences/`, named for what it does (`welcome.md`). Each step
is one frontmatter line, `key | delay | subject`, and its body is the `## <key>` section:

```markdown
---
kind: sequence
trigger: waitlist.joined                   # the Resend event that starts it
steps:
  - day0 | 0 | You are on the list
  - day3 | 3 days | What we are building and why
---

## day0

The first email.

## day3

The second email.
```

Each file passes these gates before Resend sees it, and `render` and `push` run the same ones:

1. `gtm.py verify` on the whole file, with links swapped out because `verify` skips any line
   holding one. A number needs its tag on the same line, as in any gated file. The rendered email
   strips every tag, because a reader never sees one, so the email names its source in words or
   by link.
2. Subject present and at most 78 characters; preheader at most 120; a body of at least twenty
   words.
3. The unsubscribe link (`{{{RESEND_UNSUBSCRIBE_URL}}}`, which Resend fills per recipient) and the
   postal address from `config.json` in every email's footer. The script adds both; a file cannot
   leave them out.
4. A broadcast's segment is in `config.json`; a sequence names its trigger.

Links to the company's own domain get `utm_source`, `utm_medium=email` and `utm_campaign`, so
`web-measure` can say which email sent which visitor. Other links go out as written.

`push` sends each file once and records the ids in `pushed.json`. Editing a pushed file
changes nothing in Resend, so make later edits there.

## Launch mode

1. **Resend.** The user creates the account, adds and verifies the sending domain (DNS records),
   creates a segment for each list, and adds `RESEND_API_KEY` to the repo-root `.env`. These need
   the user's logins and DNS; a session cannot do them.
2. **Consent.** Only people who asked for email go into a segment: a waitlist or early-access
   form, a signup, a customer who agreed. A list bought, scraped or exported from outbound is
   never imported. How contacts reach Resend from the site's form is a site change, and the
   privacy page names Resend in the same change (`.clinerules/02-website.md`); raise it with the
   user rather than wiring it from here.
3. **Init.** `init` writes `config.json`. The sender must be on the verified domain; the postal
   address is the one the law in most markets asks every marketing email to carry.
4. **Gate.** `check --live` until it exits 0.
5. **First push.** `render` the file and read `out/<file>.html` with the user, then `push
   --dry-run`, then `push`, and install the daily pull.

## Write mode

1. **Newsletter.** Built from what the company already published: new pieces, site changes and
   the feed. Canonical copy first, as `distribution.md` sets it; an email links to a page that is
   live, and never carries an argument the site does not yet make. One newsletter per period the
   plan names, never a send on a timer for its own sake.
2. **Nurture and onboarding.** One sequence per buyer and stage that `company.md`'s Messaging
   section names, in its words. The first email of an onboarding sequence says what the person
   signed up for and what will follow; each later one earns its place with something the reader
   can use. Three to five steps; a sequence that needs more is two sequences.
3. Load `writing-style.md`. An email is public copy under the brand voice, and the four disciplines
   apply: a claim names its proof, and the email says who it is not for when that saves the reader
   a click.
4. `render` until it passes, then `push` (Class C).

## Operate mode (weekly)

1. Run `pull`, then `report`. The digest lists files not yet in Resend, each broadcast's status and
   metrics, each sequence's automation state, each segment's contact and unsubscribe counts, and
   the audience line: subscribers by persona and the share in a target persona.
2. Ask the user to clear Resend's drafts: send, edit or delete. A draft older than two weeks is
   usually stale; say so.
3. Report results by campaign. Opens are Resend's estimate and undercount where clients block
   tracking pixels, so clicks and replies are the numbers to trust. Visitors an email sent are
   `web-measure`'s number; never add the two.
4. A rise in unsubscribes after a send is a finding about that email, and goes in the report with
   the email named.

## Rules

- **Addresses stay in Resend, the vendor and the CRM.** `pull` and `audience` keep counts, never
  addresses, names or titles. No contact list is written to the repo.
- **Consent before contact.** A person joins a segment by asking to; nothing here adds one.
- **One owner per number.** Email metrics are read here; site visitors stay with `web-measure`;
  pipeline stays with `outbound`.
- **Outbound is not email marketing.** A one-to-one message to a scored account is `outbound`'s
  batch sheet, sent by a person from their own inbox. This skill writes to people who asked.
- **The site adds contacts and nothing else.** A signup form may create a contact in a segment
  through Resend's API, with the key in the host's environment, never in the repo. Writing,
  staging and reading email stay here.
