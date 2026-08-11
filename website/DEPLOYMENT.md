# Deployment

This site is Next.js 16 (App Router, Turbopack) with Keystatic as a git-native CMS. It has no
database. Local development stores content edits directly as files on disk; production storage
mode reads and writes those same files through the GitHub API instead.

## Required environment variables (production only)

`keystatic.config.tsx` switches `storage.kind` based on `NODE_ENV`:

- `development` (local `npm run dev`): `{ kind: 'local' }`. No credentials needed. Edits made
  in the `/keystatic` admin UI write straight to `content/` on disk.
- `production` (`npm run build`, and any real deploy): `{ kind: 'github', repo: { owner:
  'eusholli', name: 'tabula-rasa-net' } }`. This requires a GitHub App and three secrets:

| Variable | Source |
|---|---|
| `KEYSTATIC_GITHUB_CLIENT_ID` | GitHub App OAuth client ID |
| `KEYSTATIC_GITHUB_CLIENT_SECRET` | GitHub App OAuth client secret |
| `KEYSTATIC_SECRET` | Random session-signing secret (`openssl rand -hex 32`) |

None of these exist yet for this pre-launch project. A production build run without them fails
immediately with `Missing required config in Keystatic API setup when using the 'github' storage
mode`. This is expected and correct: it is the build refusing to ship a CMS with no credentials
wired up, not a bug in the app.

### Creating the GitHub App

Follow Keystatic's GitHub mode setup (`https://keystatic.com/docs/github-model`) against the
`eusholli/tabula-rasa-net` repository:

1. Create a GitHub App scoped to this repository with Contents read/write and Pull requests
   read/write permissions.
2. Set its callback URL to `<production-url>/api/keystatic/github/oauth/callback`.
3. Record the client ID and client secret, generate a signing secret, and set all three as
   environment variables on the hosting platform.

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
