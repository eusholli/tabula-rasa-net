# The company blog: one contract between the content skills and the site

Loaded when a session adds the blog to a site, publishes a post to it, or changes how posts render.
The content skills (`content-writer`, `content-interviewer`) write and gate a piece under
`research/content/<date>/`; this file is how that piece becomes a page, and it is the same in every
clone so the gates and the content skills can rely on it. The visual shape stays the company's: the
sections are composed from the existing primitives, and nothing here adds one.

## Why the blog lives in the repo

Each post is a Markdown file committed to `main`, and the deploy that ships any site change ships
it. No CMS. The pieces are already written, gated by `verify` and reviewed here, and a CMS would
copy each one out of the place that checks it. `.clinerules/02-website.md` rule 5 holds too: what
is in the source ships, and with a CMS the gates could not see what readers see. Git gives history,
review and `git revert`. A CMS earns its cost when non-technical writers publish several times a
week, which is rarely a founder-led company's situation.

## The contract

| What | Where |
|---|---|
| One post | `website/content/blog/<slug>.md`. The file name is the URL: `/blog/<slug>` |
| Its cover | `website/public/blog/<slug>/cover.<ext>`, 1200x630 or wider at that ratio |
| Its other media | `website/public/blog/<slug>/`, beside the cover, referenced from the body as `/blog/<slug>/<file>` (see "Media") |
| Its gated source | the piece under `research/content/<date>/`, which keeps its frontmatter and Appendix A |
| The authors | `website/src/lib/authors.ts`, one record per person who writes, each with an anchor on the About page |

Frontmatter, every field read by the site and none by a human alone:

```yaml
---
title: "The headline, as the piece has it"
subtitle: "The standfirst. Also the meta description and the answer nugget under the H1"
author: jane-doe         # an id in lib/authors.ts
published: 2026-10-18    # the date it first went out anywhere
updated: 2026-10-20      # optional; dateModified, and shown when it differs from published
cover: /blog/<slug>/cover.png
first_published:         # optional, for a piece that went out elsewhere first
  venue: LinkedIn
  url: https://www.linkedin.com/pulse/...
serves: company          # a buyer id from strategy.md section 8, or company
source: research/content/<date>/<slug>.md
---
```

The body is the external piece from `external-piece.md`'s template with three things cut: the
internal frontmatter, Appendix A, and the H1 and byline lines, which the page renders from the
frontmatter. Numbered references stay in the body as the piece has them.

There is no `draft`, `status` or future date that hides a post. A field that decides whether a
reader sees a page is a release status in the source, which rule 5 rules out. A file in the
directory is published. Merging is the scheduling: an unfinished post stays on a branch.

## The build

Read the Next.js guides in `website/node_modules/next/dist/docs/` for `generateStaticParams`,
`dynamicParams` and route handlers before writing these; the pinned version differs from most
training data.

| File | Does |
|---|---|
| `src/lib/blog.ts` | reads the content directory at build time with `gray-matter`: `allPosts()` newest first, `getPost(slug)` |
| `src/lib/authors.ts` | id, name, role, About anchor, `sameAs` profile URLs. The About team section reads it, so the byline and the About entry cannot drift |
| `src/app/blog/page.tsx` | the index. One `/blog` entry in `lib/routes.ts`; posts never go in the manifest |
| `src/app/blog/[slug]/page.tsx` | `generateStaticParams` over `allPosts()`, `dynamicParams = false` so an unknown slug is a 404, `generateMetadata` from the post, the `BlogPosting` JSON-LD script. Composes sections; no markup of its own (`page-raw-markup`) |
| `src/components/sections/blog/*.tsx` | the post list, the post header (title, subtitle, byline, date, "First published on <venue>" line), the body, the ask |
| `src/components/site/post-media.tsx` | the body's media: one renderer for every `![alt](src "caption")`, and the rehype step that lifts a media-only paragraph out of its `<p>` (see "Media") |
| `src/app/blog/rss.xml/route.ts` | RSS 2.0 from `allPosts()`, `export const dynamic = "force-static"` |
| `src/lib/metadata.ts` | an article helper beside the page one: canonical, `og:type` article, the cover as share image, published and modified times |

The body renders through `react-markdown` with `remark-gfm`, inside the `Prose` primitive, which
styles headings, lists, links, bold as a highlight band, a blockquote as the pull quote, and media
at the column's width. It does not style tables yet. No MDX: a post is prose, and plain
Markdown stays portable to LinkedIn and X.

A minimal loader, which is all most sites need:

```ts
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const dir = path.join(process.cwd(), "content", "blog");

export function allPosts(): Post[] {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".md"))
    .map((f) => toPost(f.replace(/\.md$/, ""), fs.readFileSync(path.join(dir, f), "utf8")))
    .sort((a, b) => b.published.localeCompare(a.published));
}
```

Synchronous reads keep every post prerendered. gray-matter hands a YAML date back as a `Date`, so
`toPost` normalises `published` and `updated` to `YYYY-MM-DD` strings.

## Media

A post carries images, video and embedded players in one Markdown form, on a line of its own:

```markdown
![What the chart shows, for a reader who cannot see it](/blog/<slug>/chart.png "Optional caption")
```

The source decides what renders, and every kind sits in a `Figure` with the title as its caption:

| Source | Renders as | Why |
|---|---|---|
| `/blog/<slug>/<file>` image | `next/image`, `sizes` set to the reading column | Next.js serves each reader a resized WebP from its own optimiser, holds the image's space so nothing below it jumps, and loads it lazily. Width and height are read from the file at build time (`image-size`), so the author writes neither |
| `/blog/<slug>/<file>.mp4` or `.webm` | `<video controls preload="metadata" playsInline>` | Next.js does no video processing. Only the first frame loads until the reader presses play. Keep self-hosted clips short: a large file served from the site is the expensive path on Vercel |
| A YouTube or Vimeo link | the platform's player in a lazy `<iframe>`, `youtube-nocookie.com` or Vimeo's `dnt=1` | anything longer than a clip goes to a host built for video, and neither player sets tracking cookies |
| Any other remote URL | a link to it | hotlinking skips the optimiser and depends on someone else's server; LinkedIn's image URLs, for one, expire within weeks |

An image inside a sentence also renders as a link: Markdown puts it in a `<p>`, and a figure in a
paragraph is invalid HTML. A missing local file fails the build, because shipping a hole is worse
than not shipping. The cover goes through the same `dimensions()` read, so it is not held to one
aspect ratio.

`next.config.ts` carries `images: { qualities: [75] }`. Next.js 16 requires the allowlist, and one
value keeps each image to one set of resized variants, which is what the Vercel plan counts.

A minimal renderer, the part every site needs:

```tsx
<ReactMarkdown
  remarkPlugins={[remarkGfm]}
  rehypePlugins={[rehypeBlockMedia]}  // lifts a media-only <p>, marks its images dataBlock
  components={{
    img: ({ node, src, alt, title }) => (
      <PostMedia src={src} alt={alt} title={title} block={Boolean(node?.properties.dataBlock)} />
    ),
  }}
>
```

## Emphasis: what a skimmer reads

A post on screen is a long column of one weight, and most readers skim it. So when `website-builder`
writes the post file it reads the piece and marks what a skimmer should not miss. A reader who reads
only the bold should still come away with the argument. The pass marks two things:

- **Bold spans.** The thesis in the opening, then per section the claim that section exists to
  make, and any line a buyer would repeat to a colleague. One to three per `##` or `###` section, and no more than
  about a tenth of the body's words. A span is a whole clause or sentence on word boundaries: never
  a lone word, a heading, a link, a bare figure or a reference.
- **One pull quote at most.** The sentence that best stands alone becomes its own `>` paragraph
  where it already sits, unbolded. It is never repeated elsewhere in the post.

The pass selects; it never rewords. It may split a paragraph at a sentence boundary so a marked
line stands alone, and it never adds, changes or cuts a word, which keeps it within the rules for a
`voice: author` piece. Where the author already marked emphasis, in a piece that went out elsewhere
first or in bold in the gated source, that emphasis is carried over as it is and the pass adds
nothing. The emphasis lives in the post file only: the gated source keeps the form `verify` checks.

The user decides. The session lists the spans it chose in chat, one line each, and carries on; the
author strikes or adds any. `seo-check` warns (`post-emphasis`) on a post over 600 words with no
bold, on bold over a fifth of its words (an author's own emphasis runs above the pass's tenth), on a one-word span, and on more than one pull quote.

## What every post carries

- **A visible byline that leads to the author.** The name links to the author's anchor on the About
  page, and the `BlogPosting` `author.url` is that anchor. The rule and its source are
  `geo-seo-and-analytics.md`, "An article names its author"; the markup is its `BlogPosting` row.
- **The site's one ask** at the end, the same component the other pages close on. A blog adds no
  second ask.
- **A "First published on" line** when `first_published` is set, linking to that copy, so a reader
  and a crawler both see which copy came first.

## Canonical order

`.cline/shared/references/distribution.md` decides which copy is canonical. In short: a bylined
argument for the company's buyers goes on the blog first and LinkedIn and X posts point at it; a
piece that went out on LinkedIn first is added with `first_published` set. While the site is in
stealth the blog copy can be shared by link and earns no search history.

## What the gates read

Posts are data, not routes, so `gtm.py` reads the content directory directly whenever the manifest
carries `/blog`:

- `site-read` lists every post in its digest, and `--write-llms` adds a `## Blog` block to
  `llms.txt` and each post's text to `llms-full.txt`.
- `seo-check` runs its status-sentence scan over each post file, and with `--serve` fetches every
  `/blog/<slug>` beside the manifest routes, so a post is held to the H1, answer-nugget, canonical
  and OpenGraph checks and, out of stealth, must be in the served sitemap.
- `seo-check` also warns (`post-emphasis`) when a post's bold and pull quote leave the budget in
  "Emphasis" above. A warning only: the author decides what to stress.
- `seo-check` fails (`post-media-missing`) on a local media path with no file in `public/`, and
  warns (`post-media`) on media outside the post's own folder, a remote image, an image inside a
  sentence and an image with no alt text, per "Media" above.
- `design-check` ignores the dynamic segment's URL (`_sc_app_route` drops it) and holds
  `[slug]/page.tsx` to the same composition rules as every page.

Out of stealth, `sitemap.ts` lists the routes from `lib/routes.ts` and each post from
`allPosts()`. It passes `route-list-duplicated` because it reads the manifest and builds post URLs
from data rather than naming paths.

## Subscriptions

At launch, RSS and the site's one ask. An author's LinkedIn newsletter carries email notification.
An owned email list waits until the blog has kept a cadence, about two posts a month for two
months, because a list with nothing to send goes stale.
