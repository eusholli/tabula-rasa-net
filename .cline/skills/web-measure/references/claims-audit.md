# Claims mode

Loaded by `web-measure`'s `SKILL.md` when the user asks how strong or weak the site is. It moved
here from the retired `cmo` skill on 2026-11-22.

The site is the company's statement of record, so this is the one report that measures it. It is
dated, written once, and never kept in step with anything: a later audit is a new file, and the
old one stays as the record of what the site said then.

1. **Read the site.** `uv run .cline/shared/scripts/gtm.py site-read --site website`, about 3KB.
   That is the claim list: every heading, every body claim, every call to action, per live route.
2. **Read what we intend.** `company.md`'s Positioning, Messaging and Buyers sections, and the
   `serves` field of each route in `website/src/lib/routes.ts`. How a page says it is the site's
   choice and owes no edit anywhere; what the audit looks for is a buyer `company.md`'s Buyers section holds that no route
   serves, and a page whose claims leave the story.
3. **Read what the ground looks like.** `research/<slug>/intel/competitors.md`, and the harvest cache for
   what competitors say on the same claims. `uv run .cline/shared/scripts/gtm.py diff` names the
   competitor pages that moved since the last harvest; grep the cache rather than re-fetching.
4. **Write `research/<slug>/website/<date>-site-audit.md`**, four sections and nothing else:

   - **What the site claims.** One row per claim, with the route it is made on.
   - **What backs each claim.** The artifact, or `[Assumption]` when there is none. A claim with
     no artifact is the most valuable row in the table and is never softened into a maybe.
   - **What competitors say on the same ground.** Where they are genuinely better, say so. A
     comparison we win on every axis is not an audit.
   - **Where we are weak against what we intend.** An argument `company.md` commits to that the
     site never makes; an argument the site makes that `company.md` does not support; a claim an
     answer engine cannot repeat because nothing on the page states it plainly.

5. **Gate it.** `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/website/<date>-site-audit.md`.
6. **Report the weaknesses first**, then the claim table. Each weakness names the session that
   would fix it: a website session for the page, a `company` session for a claim or buyer the story lacks, a
   `content` session for the proof that does not exist yet.

Nothing in this mode edits the site, `company.md` or any other document. It measures.
