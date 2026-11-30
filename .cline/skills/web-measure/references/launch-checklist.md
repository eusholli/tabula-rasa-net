# Launch checklist (web-measure, Operate mode)

`site_ops.py init` prints a short form of this list. Part A needs the user's logins. Part B is code
in the site repo, made under that repo's own `AGENTS.md` and skills. Part C closes the
launch. `site_ops.py check` is the gate over all three.

## A. Accounts and keys (the user, once per site)

1. **Plausible.**
   - Subscribe to the Business plan. The Stats API, which every report depends on, is a Business
     feature.
   - Add the site. The dashboard's site settings, "Review installation", give the snippet: an
     inline `window.plausible` stub and a `pa-<hash>.js` script. Keep the script URL for part B.
   - Settings, Goals: add a custom-event goal named `Engaged`.
   - Where the site collects signups (a newsletter or waitlist form), add a goal for the form's
     success event too, and set its name as `signup_goal` in `site.json`.
   - Account settings, API keys: create a Stats API key and set `PLAUSIBLE_API_KEY` in this repo's
     `.env`. One key reads every site on the account.
2. **Google Search Console.**
   - In Google Cloud, create or pick a project and enable the Google Search Console API.
   - Create a service account, create a JSON key for it, and keep the file outside any repo. Set
     `GSC_SERVICE_ACCOUNT_FILE` in `.env` to its path.
   - In Search Console, Settings, Users and permissions, add the service account's email as a
     **Full** user on the property. A DNS-verified property is a Domain property,
     `sc-domain:<domain>`, which is what `init` writes; a URL-prefix property needs
     `--gsc-property`.
3. **Bing Webmaster Tools.**
   - The site must be verified. Importing from Search Console is the quickest route.
   - Settings, API access: generate an API key and set `BING_WEBMASTER_API_KEY` in `.env`. One key
     covers every site the user has verified.
   - Check that `bing_site_url` in `site.json` matches the site as Bing lists it; `check` prints
     the list when it does not.

## B. Site-side changes (in the site repo)

That repo's own `AGENTS.md` governs these edits, including where a new page must be registered.
For a site in this repo's `website/`, `website-builder` makes them under `.clinerules/02-website.md`
and its `geo-seo-and-analytics.md` reference, which has the full Plausible install rules.

1. **Plausible snippet**, production only, in the root layout. Port both parts as `next/script`
   with `strategy="beforeInteractive"`, the stub first and carrying an `id`. The script URL comes
   from `NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL`, documented in the repo's `.env.example` and set in the
   host's production environment.
2. **The Engaged event.** Copy `templates/engaged.tsx` into the components directory and mount it
   once in the root layout beside the snippet.
3. **Real-user Core Web Vitals.** On Vercel, `@vercel/speed-insights`, mounted in the root layout.
4. **IndexNow key file.** `public/<key>.txt`, containing exactly the key from `site.json`.
5. **IndexNow on deploy.**
   - `templates/indexnow.yml` becomes `.github/workflows/indexnow.yml`.
   - `templates/indexnow.mjs` becomes `scripts/indexnow.mjs`.
   - A new `indexnow.config.json` at the repo root holds the origin, the key and the rules that map
     changed files to public URLs. Map content files to their pages, and any content change to the
     pages that list content (the home page, change logs, feeds, `llms.txt`). Leave code-only
     changes unmapped: a restyle tells search engines nothing. `templates/indexnow.config.json`
     shows the shape; the site's own routes decide the rules.
   - The workflow runs on the commit status the host posts when a deploy finishes, context
     `Vercel` on Vercel; another host needs its own context in the workflow's condition. It does
     not use GitHub Deployments: the first site's Vercel integration posted commit statuses and
     no Deployments, so a `deployment_status` trigger never fired. Only a commit on the
     production branch counts, since the host posts the same context for previews.
6. **Privacy statement.** Say exactly what runs: Plausible, hosted in the EU, sets no cookies,
   writes nothing to the visitor's device and stores no personal data; Speed Insights collects
   anonymous performance timings. Keep it that way: an analytics change that writes to the device
   (a cookie, localStorage, sessionStorage) brings back the consent banner this setup avoids. Name
   too what the site itself keeps in the browser, such as a saved theme or selection: search the
   source for `localStorage` before writing "nothing is stored on your device". A new page goes wherever that repo registers pages (navigation, sitemap, `llms.txt`).
7. **One line in the site repo's `AGENTS.md`**: analytics and the privacy statement change
   together, in one commit, and the IndexNow key file, config and workflow are not removed.

## C. Close the launch

1. `site_ops.py check --site <domain>` until every line passes.
2. `site_ops.py submit-sitemap --site <domain>`.
3. Re-run Plausible's installation check in its dashboard.
4. `site_ops.py pull --site <domain> --since <launch date>` for the baseline.
5. The daily pull: on a server, `remote.sh units HOST` turns on `mkt-site-pull@<slug>`, which commits
   each day's files to `main` (`control-panel/docs/deployment.md`, "The site-ops pull"). With no
   server, `bash .cline/skills/web-measure/install-schedule.sh install <domain>` on the Mac.
6. Push one content change to the site and read the `indexnow` workflow's log: it should list that
   page and the listing pages, and get HTTP 200 or 202. A code-only push should submit nothing.
