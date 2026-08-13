# Deployment

This site is Next.js 16 (App Router, Turbopack) with Keystatic as a git-native CMS. It has no
database. Local development stores content edits directly as files on disk; production storage
mode reads and writes those same files through the GitHub API instead.

## Required environment variables (production only)

`keystatic.config.tsx` switches `storage.kind` based on `NEXT_PUBLIC_KEYSTATIC_GITHUB_MODE`, a
public flag, not on `NODE_ENV` and not on whether the private secrets happen to be set. This
matters because `keystatic.config.tsx` is imported by both the server route handler and the
`/keystatic` admin's client bundle: the three private secrets below are never visible client-side,
so branching the storage-kind decision on their presence (an earlier version of this file did)
makes the client and server disagree about which mode they're in — the client keeps calling the
local-mode API contract (`GET /api/keystatic/tree`) against a server that's actually running in
GitHub mode and has no such route, producing a 404 and a generic "Unable to load collection" error
in the admin UI.

- `NEXT_PUBLIC_KEYSTATIC_GITHUB_MODE` unset or not `"true"` (including a fresh `npm run dev`):
  `{ kind: 'local' }`. No credentials needed. Locally, edits made in the `/keystatic` admin UI
  write straight to `content/` on disk. In a deployed environment in this mode, pages still render
  normally (they read the committed `content/` files at request time); only `/keystatic` admin
  writes are affected, and on a serverless platform like Vercel those writes hit an ephemeral
  filesystem and won't persist across deploys.
- `NEXT_PUBLIC_KEYSTATIC_GITHUB_MODE=true`: `{ kind: 'github', repo: { owner: 'eusholli', name:
  'tabula-rasa-net' } }`. This requires a GitHub App and three additional secrets, all four set
  together:

| Variable | Source |
|---|---|
| `NEXT_PUBLIC_KEYSTATIC_GITHUB_MODE` | Literal `true` — enables GitHub storage mode |
| `KEYSTATIC_GITHUB_CLIENT_ID` | GitHub App OAuth client ID |
| `KEYSTATIC_GITHUB_CLIENT_SECRET` | GitHub App OAuth client secret |
| `KEYSTATIC_SECRET` | Random session-signing secret (`openssl rand -hex 32`) |

Setting only the three private secrets without the public flag silently keeps the site in local
mode; setting the public flag without the three private secrets makes the server throw on the
Keystatic API routes. All four must be set, or none.

`NEXT_PUBLIC_*` variables are inlined into the JS bundle at build time, so changing this flag
requires a fresh deploy/build to take effect, not just an env var change on an existing deployment.

### Creating the GitHub App

Follow Keystatic's GitHub mode setup (`https://keystatic.com/docs/github-model`) against the
`eusholli/tabula-rasa-net` repository:

1. Create a GitHub App scoped to this repository with Contents read/write and Pull requests
   read/write permissions.
2. Set its callback URL to `<production-url>/api/keystatic/github/oauth/callback`.
3. Record the client ID and client secret, generate a signing secret, and set all four variables
   above as environment variables on the hosting platform.

Until this is done, the live site still builds and serves every page (Keystatic's admin route is
the only thing gated); editing content in production requires the app to exist.

## Analytics

No analytics provider is wired in. `src/lib/seo.ts` and the root layout carry no tracking script.
Adding one (Plausible, GA) is a separate decision, not a blocker for shipping the site itself.

## Deploy target

`vercel.json` in this directory sets the build command and framework preset for a Vercel
deployment. It intentionally contains no secrets: the three `KEYSTATIC_*` variables above must be
set in the hosting platform's own environment variable settings, never committed to this repo.

No deploy has been run from this session. Running `vercel deploy` (or an equivalent push-to-prod
action) is a separate, explicit decision for the project owner to make once the GitHub App exists.
