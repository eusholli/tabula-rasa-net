# Distribution: where a piece is published, and in what order

Loaded by `content` (interview mode) (Phase 3 and Phase 7), `content` (Phase 6) and `campaigns` (plan
mode, Channels). The engine knows the venues; **the instance chooses which ones it uses**, in the
campaign plan's `## Channels` (`research/<slug>/campaigns/plan.md`), with whose byline each
carries. A piece is placed only on venues that plan has opened. Where the plan refuses a venue or
says not yet, the session states the conflict in one line and carries on: the piece can be made
now and held, or the plan amended through `campaigns`. The user decides.

Every venue rule below is quoted from the venue's own page, retrieved on the date shown, or marked
`[Assumption]`. Venues change their rules; re-fetch before relying on one that matters to a decision.

## Choosing a primary venue

Each piece has **one canonical copy** and any number of pointers to it. Pick the canonical first,
because it decides the order of everything else:

| The piece is | Canonical copy | Why |
| --- | --- | --- |
| A contributed article accepted by another publication | That publication | It usually wants first publication, and its audience is the reason to place it there `[Assumption]` |
| A bylined argument for the company's buyers | The company blog | The company keeps the URL, the search history and any answer-engine citations |
| A personal view building the author's audience | LinkedIn or X article, under the author's name | The audience follows the person, not the domain |
| A short opinion or promotion | A LinkedIn or X post | Not a canonical piece; it points at one |

Republish after the canonical copy is live, never before. A copy elsewhere carries a line naming
where it first appeared, with a link. Google's syndication advice has moved from cross-domain
canonical tags towards asking the partner to keep its copy out of the index, per secondary
coverage ([Search Engine Land](https://searchengineland.com/google-no-longer-recommends-canonical-tags-for-syndicated-content-406491));
Google's own canonicalization pages (retrieved 2026-10-14) do not address syndication. So: the
canonical copy goes on the domain that should rank, first. `[Assumption]` that this ordering is
what decides which copy ranks; check it on the company's own pieces.

Every promotion post named below goes out through `social-ops`. The session that ships the
canonical copy writes the post into `research/<slug>/social-ops/<domain>/posts/`, `push` sends it
to Buffer as a draft, and a person approves it there. A reshare, a like or a comment is that
person's own act and is never automated.

## Venue profiles

### Company blog

- **Format:** the full piece, from `external-piece.md`'s template, with Appendix A cut. Built
  through `website-builder` where the blog is part of the company site, to the contract in
  `.cline/skills/website-builder/references/blog.md`; `.clinerules/02-website.md` governs from
  there.
- **Use for:** the canonical copy of anything aimed at the company's buyers or target queries.
- **Promotion:** a LinkedIn and an X post from the author linking to it; the company page reshares.

### LinkedIn article (and newsletter)

- **Format:** long-form article under the author's name. LinkedIn's own creator guide suggests
  500 to 1,000 words for an article
  ([LinkedIn, Articles and newsletters](https://members.linkedin.com/content/dam/me/members/en-us/pdf/articlesnewsletters.pdf),
  retrieved 2026-10-14). A deep dive longer than that is a choice to make on purpose, and a
  series of shorter pieces is the alternative (`depth-tiers.md`, H1 and H2).
- **Newsletter:** a newsletter is started from an article and notifies subscribers by email and in
  the app (same source). A series suits it.
- **Promotion:** a LinkedIn post of the piece's strongest passage plus one question, linking to it.

### LinkedIn post

- **Format:** short, in the author's words: the piece's highest own-words passage plus one
  question, gated with `interview.py gates` like any piece. No new model prose.
- **Use for:** promotion of a canonical piece, or a post-tier piece in its own right.

### X article and post

- **Format:** X Articles are long-form posts written from the Articles tab; X's help page limits
  publishing to paid subscription tiers and organisations
  ([X Help, About Articles](https://help.x.com/en/using-x/articles), retrieved 2026-10-14), and
  secondary reports say access widened to all Premium subscribers in 2026. Check the author's
  account before mapping a piece here.
- **Post:** a short extract plus one question, linking to the canonical copy.

### Contributed article in another publication

- **Format:** whatever the publication's editor asks for; a pitch usually comes before a draft.
- **Example, LeadDev:** writes for "senior engineering leaders", pays "a $250 honorarium", works
  with authors through its editorial team, and states: "we run every submission through an AI
  detection tool. If your piece appears to be mostly AI-generated, we won't be able to publish it"
  ([LeadDev, Become a published author](https://leaddev.com/get-involved/become-a-published-author-with-leaddev),
  retrieved 2026-10-14). That is the plainest statement yet of why a bylined piece is built from
  the author's own words.
- **Order:** pitch and publish there first; republish on the company blog or LinkedIn only after,
  and only as the publication's terms allow. The terms were not on LeadDev's page; ask the editor.
- **Use for:** reaching an audience the company does not have yet, with the publication's
  credibility behind the author.

### Hacker News

- **Format:** a link to the canonical copy, under its original title. The guidelines say "Please
  submit the original source", "please use the original title, unless it is misleading or
  linkbait; don't editorialize", "Please don't use HN primarily for promotion", "It's ok to post
  your own stuff part of the time" and "Don't solicit upvotes, comments, or submissions"
  ([HN guidelines](https://news.ycombinator.com/newsguidelines.html), retrieved 2026-10-14).
- **Not Show HN:** "blog posts, sign-up pages, newsletters, lists, and other reading material" are
  off topic for Show HN ([Show HN](https://news.ycombinator.com/showhn.html), retrieved 2026-10-14).
- **Use for:** a piece a technical reader would find interesting on its own merits, submitted
  once, with the author in the comments to answer questions. Never asked for votes.

## The publication record

Each piece's frontmatter names its `venue:`. `content` writes `<slug>.metrics.json` beside the
piece once it is live (Phase 6 in write mode, Phase 7 in interview mode), and `performance` reads
those records in `review-week`, with each promotion post scored against its channel's normal.
After six to ten pieces, the company's own numbers replace the `[Assumption]` lines above.
