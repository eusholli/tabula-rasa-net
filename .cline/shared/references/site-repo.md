# A site managed in its own repository

Most companies build their site here, in `website/`, and every rule in `.clinerules/02-website.md`
applies to that tree. Some sites cannot live here. A community project, a site with its own
contributors, or a site whose repository is public while this one is private, keeps its own
repository, CI and review. For those sites this repo reads the site and never writes it. All code,
copy, design and publishing happen in the site's repository, under that repository's own rules.
This repo runs the marketing operations and content production around the site.

## The declaration

One line in the frontmatter of `company_specification.md`:

```yaml
site_repo: https://github.com/<owner>/<site>.git
```

Absent, the site is built in this repo and nothing below applies. Present, `website/` is a
read-only copy of that repository, and the instance `.gitignore` carries `/website` (no trailing
slash, so it also catches a symlink). `gtm.py site-sync` refuses to run until it does.

## Getting the copy

- **On a laptop with the site already cloned beside this repo:** `ln -s ../<site> website`. The
  symlink is ignored, and the site's own checkout stays the place you work on it.
- **On a server, or anywhere without that clone:** `uv run .cline/shared/scripts/gtm.py site-sync`.
  It clones the repository into `website/` over public https if it is absent. Otherwise it checks
  that `origin` matches the declaration, fetches, and fast-forwards a clean default branch. It
  never pushes, never needs a key, and prints the commit it read. `add-company.sh` and
  `update-company.sh` run it on the box.

## What still runs here

`site-read`, `seo-check` (as a report: its fixes go to the site repository), `recall`,
`claims-sweep`, `geo-audit`, `site-ops` and `social-ops` all read `website/` as before.
`site-audit` needs no checkout at all: it reads the live domain, and its fixes reach the site
repository as change-request files under `research/<slug>/site-audit/requests/`.
`design-check` stands down, because the site keeps its own design contract. `site-read
--write-llms` refuses, because the site generates its own `llms.txt`. `changes --path website`
says that site changes live in the other repository.

## What moves to the site repository

Every change to a file under `website/`: pages, components, copy, the design tokens in
`globals.css`, blog posts, and the IndexNow key file `site-ops init` asks for under `public/`. `website-builder` and `website-review` stand down here. `brand-kit`
still extracts and documents the brand but does not write `globals.css`. Rule 2 of
`02-website.md` still holds: the live site is the truth about what the company says, read with
`site-read`.

Nothing from this repo is ever written under `website/`: no memory, no `work/` files, no research,
no draft. The agent team's policy denies every write there when `site_repo` is set, whatever the
agent's card owns.

## Blog posts: draft here, publish there

`content-writer` and `content-interviewer` finish a post in the site's blog format (frontmatter and
body exactly as `website-builder/references/blog.md` describes, or as the site repository's own
blog guide says when it differs) as `<slug>.blog.md`, beside the piece's gated file. The user, or a session opened in
the site repository, copies it into that repository's `content/blog/` and ships it through that
repository's workflow. The session that finishes the post says so in one line and names the file.

## The agent team

Leave `web` out of `enabled:` in `research/<slug>/team/roster.yaml`. Its card exists to change the
site. Enable `search`: it measures and audits the live site and never edits it, so it runs here
unchanged, and leave its `search->web` route commented. `strategist` and `content` stay enabled: the policy stops their site writes and they work on
their own paths.
