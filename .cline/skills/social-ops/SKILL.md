---
name: social-ops
description: "Draft, gate and record a site's social posts through Buffer: turn new feed entries and session-written posts into one post per channel, check each against verify and the network's length limit, UTM-tag the site's own links, and create them in Buffer as drafts a person approves there. Reads back status and post metrics. Works for any site by domain. Use when the user wants to promote a page, a piece or a site change on LinkedIn, X or another Buffer channel, connect social accounts, see what was posted and what it did, or automate promotion. DO NOT USE FOR: writing the piece itself (content), likes, reshares or comments from any account (never automated), outbound prospecting to scored accounts (outbound), site traffic and search data (web-measure)."
compatibility: "Requires uv (Python 3.11+), outbound network access and BUFFER_API_KEY, a personal Buffer API key. Without the key, `draft` still writes post files and `push`, `pull` and `check` stop with a notice. The optional daily job is macOS-only (launchd)."
metadata:
  author: eusholli
  version: "1.0.0"
---

# social-ops

A piece that nobody hears about does not get read, and a post that goes out unread by its author
damages the account it goes out from. This skill does the mechanical part of promotion, every day
if asked, and leaves the decision on every post with a person. It has two modes: **launch**, once
per site, and **operate**, weekly.

All network work happens in `social_ops.py`, which ships with this skill and runs with `uv run`
(invariant 1). The model reads the digest `report` prints.

```bash
S=".cline/skills/social-ops/social_ops.py"
uv run $S init --domain example.org --channel site-linkedin=<Buffer channel name> \
    --channel founder-x=<handle> --feed https://example.org/blog/rss.xml=site-linkedin
uv run $S check --site example.org             # launch gate, exits 1 on any failure
uv run $S draft --site example.org [--backfill 3]
uv run $S push --site example.org [--dry-run]
uv run $S pull --site example.org             # posts, then audience
uv run $S audience --site example.org         # follower counts and 7-day channel totals only
uv run $S report --site example.org [--json] [--score]
uv run $S report --selftest                   # the scoring rules on a fixture
uv run .cline/skills/social-ops/test_social_ops.py --with-verify   # after any change to the script
bash .cline/skills/social-ops/install-schedule.sh install example.org   # daily 07:15: run, then pull
```

Everything for one site lands in `research/<slug>/social-ops/<domain>/`: `site.json` (channels and
feeds), `templates/` (the feed templates), `posts/` (one file per post), `data/posts/<date>.json`
(status and metrics from `pull`, with each post file's `campaign`, `format` and `topic`),
`data/audience/<date>.json` (follower count and 7-day Buffer totals per channel), `inbox/` (the
LinkedIn follower CSVs a person drops in), `state.json` (which feed entries are drafted and which post files
are in Buffer under which ids; tracked, because a team run's worktree is deleted after it lands)
and `work/` (`run.log`, ignored). A site set up before 2026-11-01 kept that record in
`work/state.json`; the script reads it once and writes it forward.

In an agent-team run, `push` and `run` reach Buffer only through `request_external`, and the run
commits `state.json` with its post files. When the user rejects a run after its push was approved,
the drafts exist in Buffer with no record here, so the run's summary says so and the user deletes
them there. Run the 07:15 launchd job or the team's pushes for a site, not both: each keeps its own
record until the run branch is merged, and the second would push the same file again.

## The one rule

**The script creates Buffer drafts and nothing else.** A draft waits in Buffer, on the web or the
phone app, until a person edits it, schedules it, publishes it or deletes it. There is no flag to
publish from here, and adding one would turn a drafting tool into a publishing one. A session that
is asked to post something now writes the post file, pushes it, and tells the user it is waiting in
Buffer.

## What can and cannot be automated

| | Automated here | Stays with a person |
|---|---|---|
| Original posts from a company page or a personal profile | Drafted from feeds or written in a session, gated, pushed to Buffer as drafts | Approving each one in Buffer, and its time |
| Likes, reshares, comments, replies, follows | Never | Always. LinkedIn's terms forbid automating them, and a comment that reads as automated damages the account |
| Tagging a person or company page | Text only; the tag is added in Buffer's editor | Adding the tag before approving |
| Results | `pull` reads status, link, impressions, reactions, comments, reposts and clicks for every post this site pushed | Reading the weekly digest and choosing what to change |
| Followers | X from the X API (`X_API_BEARER_TOKEN`, the handle `init` stored); Buffer has no follower field for any network | LinkedIn: export the follower CSV from LinkedIn analytics each week and drop it in `inbox/`. A week with no file reads `source: missing`, never last week's number |
| Visitors a post sent to the site | Every own-domain link carries `utm_source`, `utm_medium=social`, `utm_campaign`; `web-measure` pulls the Plausible breakdown | none |

## Post files

A session-written post is a Markdown file in `posts/`, named `<YYYY-MM-DD>-<slug>.md`:

```markdown
---
campaign: q1-launch                  # utm_campaign: the campaign's id, so its page counts the visits.
                                     # Left out, it falls back to the file name, which no campaign matches
channels: [site-linkedin, founder-x]  # keys from site.json; default is every channel
when: 2026-11-04T08:30:00Z            # optional; Buffer pre-fills this time on the draft
hold: true                            # optional; push skips the file until removed
format: thread                        # optional; text, link, image, thread, video, article, poll, document
topic: verification                   # optional; one short topic, reused across posts so they group
---

## linkedin

The LinkedIn text, link included.

## twitter

The X text, 280 characters with every link counted as 23.
```

A section heading is a channel key from `site.json` or a service name (`linkedin`, `twitter`, `x`
for short), and a channel key wins over its service. A channel with no section is skipped and
logged. `push` sends each file to each channel once, and records the Buffer post id in
`state.json`; editing a pushed file changes nothing in Buffer, so make further edits there.

Each file passes three gates before it leaves:

1. `gtm.py verify` on the whole file, with links swapped out because `verify` skips any line
   holding one. A file that fails is held and the problems are logged. A number in a post needs
   its tag on the same line, as in any gated file: `[S#]` from the Source Ledger, or
   `[Inferred]` with what it was read from. `push` strips every tag from the text it sends,
   because a reader never sees one, so the post itself names its source in words or by link.
2. The network's limit (`references/channels.md`). A post over it is held.
3. The channel exists in `site.json` and in Buffer.

## Launch mode

1. **Buffer.** The user creates the account, connects each page and profile, and adds
   `BUFFER_API_KEY` to the repo-root `.env` (`references/channels.md`, "Setup"). These need the
   user's logins; a session cannot do them.
2. **Init.** `init --domain <d> --channel <key>=<Buffer channel name> --feed <url>=<key>` writes
   `site.json` and copies the example template. A feed names its channels; there is no default,
   because a template post speaks for the site and belongs on its page, not on a person's
   profile. Choose channel keys that say whose voice the
   account is, such as `site-linkedin` and `founder-x`: the campaign plan's `## Channels` section
   names which accounts post for which site, and the keys should match it.
3. **Templates.** Edit `templates/feed-post.md`, or add one per feed and name it in `site.json`.
   A template is the post text with `{title}`, `{link}`, `{summary}` and `{date}` filled from the
   entry, and an optional `match:` regular expression for entries worth a post. No model writes a
   feed post, so the template decides the quality: a feed whose entries are not worth reading gets
   a narrow `match:` or no template at all.
4. **Gate.** `check` until it exits 0.
5. **First run.** `draft` marks every entry already in a feed as read, so a launch does not flood
   the queue with the backlog; `--backfill N` drafts the newest N instead. Then `push --dry-run`,
   read the result with the user, `push`, and install the daily job.

## Operate mode (weekly)

1. Run `pull`, then `report`. The digest lists post files not yet in Buffer, Buffer status counts,
   each sent post's results, visitors by `utm_campaign` from `web-measure`'s newest Plausible pull,
   and the newest audience snapshot. `--score` adds each post against its channel's median.
2. Ask the user to clear Buffer's drafts: approve, edit or delete. A draft older than two weeks is
   usually stale; say so.
3. When `performance`'s review or the user asks how promotion is doing, report the numbers from the
   digest, by campaign. A post's impressions are Buffer's number and its visitors are Plausible's;
   never add the two.
4. **Scoring.** `report --score` ranks every sent post by engagement rate (reactions, comments,
   reposts or shares, and clicks, over impressions; Buffer's own rate where it gives one) against
   its channel's median over the last 90 days. A post under 24 hours old, or seen by fewer than
   `min_reach` people (`site.json`, default 100), is listed as not scored, with the reason. A
   median from fewer than five posts is printed with "not a norm yet", and a format or topic
   group needs three posts before it gets a median. `gtm.py growth` and `performance` read the
   `--json` form. A post published natively, outside Buffer, is invisible here, not zero.
5. A new canonical piece or page gets its post written in the session that ships it
   (`content` write mode Phase 6, interview mode Phase 7). That post goes into `posts/` and
   `push` sends it; nothing else here writes one.

## Rules

- **Canonical copy first.** A post links to a page that is already live. `distribution.md` sets the
  order and what each venue tolerates.
- **One post per piece or site change, per channel.** No reposting the same link on a timer.
  `marketing-loop.md` records why volume stays rejected.
- **Personal profiles carry their owner's words.** A post from a person's profile is written or
  approved by that person, in first person, and is never a company post copied across.
- **One owner per number.** Buffer metrics are read here; visitor numbers stay with `web-measure`.
- **No social code or keys in a site repo.** The site publishes its feeds; everything else is here.
