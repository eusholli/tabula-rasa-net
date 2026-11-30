# Deploying tabula-rasa.net

This site is Next.js 16 (App Router, Turbopack). Every page is a TSX route under `src/app/`, listed
once in `src/lib/routes.ts`; there is no CMS and no content directory. What is in the source ships
(`.clinerules/02-website.md` rule 5): an unfinished page stays on a branch and is reviewed on that
branch's preview deployment.

## Environment variables

| Variable | Purpose | Without it |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | canonical origin for metadata, the sitemap and JSON-LD | defaults to `https://tabula-rasa.net` |
| `NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL` | the Plausible script, loaded in production only | no analytics script loads |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CTA_EMAIL_ADDR` | `/api/apply` emails each early-access application to `CTA_EMAIL_ADDR` | all three are needed; without them the form returns an error |

Set them in the hosting platform's environment settings, never in this repo.

## Before a deploy

```bash
npm run build && npm run lint
uv run .cline/shared/scripts/gtm.py design-check --site website
uv run .cline/shared/scripts/gtm.py seo-check --site website
uv run .cline/shared/scripts/gtm.py site-read --site website --write-llms   # regenerates public/llms.txt
```

## Deploy target

`vercel.json` sets the build command and framework preset for Vercel and holds no secrets. Running
`vercel deploy`, or pushing a branch that deploys to production, is the project owner's decision.
