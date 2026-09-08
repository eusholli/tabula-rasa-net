# Keystatic — the opt-in CMS layer

Load this only when Keystatic is actually being installed. A site without it never reads
this file, which is why the detail lives here rather than in `SKILL.md`. `SKILL.md`'s
Phase 4 "Directory layout" and the `Strategy/spec/brand-kit → website mapping` table stay
in the body, because they apply on the no-CMS path too.

Everything below is verified against the Keystatic docs at implementation time, per the
header note in `SKILL.md`: this is a smaller, newer project than the rest of the stack and
its API moves.

## Storage configuration and Output File Tracing

Configure `keystatic.config.ts` so **neither local dev nor a production build ever depends on the
GitHub App existing**. Switch `storage.kind` on whether the three GitHub App secrets are actually
present in the environment, never on `NODE_ENV`:

```ts
const hasKeystaticGithubCreds =
  !!process.env.KEYSTATIC_GITHUB_CLIENT_ID &&
  !!process.env.KEYSTATIC_GITHUB_CLIENT_SECRET &&
  !!process.env.KEYSTATIC_SECRET;

storage: hasKeystaticGithubCreds
  ? { kind: 'github', repo: { owner: '<owner>', name: '<repo>' } }
  : { kind: 'local' },
```

(Verify this shape against current Keystatic docs — see header note.) An `NODE_ENV === 'production'
? 'github' : 'local'` conditional is a defect, not a stricter default: it makes a production build
hard-fail with `Missing required config in Keystatic API setup when using the 'github' storage
mode` on every deploy made before the GitHub App exists, including the first one. The GitHub App
is genuinely optional — it only backs the deployed `/keystatic` admin UI's *write* path (Phase 9);
public pages read `website/content/**` straight off the filesystem at build/request time
regardless of storage kind, so the site builds and serves correctly with zero Keystatic env vars
set. Document this in `DEPLOYMENT.md`'s "Required environment variables" section explicitly: which
vars, that all three are needed together for `github` mode, and that their absence degrades only
the admin UI's persistence, never the live site.

**Output File Tracing must be told about `content/` explicitly, or production reads it can still
break even with `storage.kind` fixed.** Keystatic's reader (`createReader(process.cwd(),
keystaticConfig)`) builds its file paths from the config object at runtime rather than through a
statically analyzable `import`/`require`/literal-path `fs` call, which is exactly the case Next's
own Output File Tracing docs (`@vercel/nft`, used to decide which files ship inside each route's
deployed serverless function) flag as one tracing "might fail to include." Any route that is not
fully static — the `/keystatic` admin routes always are dynamic, and so is any `[[...slug]]` request
outside `generateStaticParams`'s known set, via Next's default on-demand fallback — can then throw
a "singleton is missing" / entry-not-found error in production even though the build itself
succeeded and the content file is committed. Preempt it in `next.config.ts`:

```ts
const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/*': ['content/**/*'],
  },
};
```

`content/**/*` resolves from the Next.js project root (`website/`), so this one entry covers the
`siteSettings` singleton, every `pages` entry, and anything else Keystatic manages, without
enumerating files. Verify it worked by grepping the build output's trace files for a known content
path, e.g. `find .next -iname '*.nft.json' | xargs grep -l siteSettings` should list every route
including `/keystatic/[[...params]]` and the slug catch-all.

## Schema (concrete fields)

- **`pages` collection** — `title` (text), `slug` (from entry path), `seo` (object: `title`,
  `description`, `canonicalURL`, `ogImage` → `fields.image()`), `content` (`fields.document()` with
  all ten block schemas below registered as `componentBlocks` — Keystatic's equivalent of Payload's
  blocks-array field, the closest match available).
- **`siteSettings` singleton** — `organization` (object → schema.org Organization: `legalName`,
  `url`, `logo` → `fields.image()`, `sameAs` array, `foundingDate`, `address`), `brand` (object:
  `primaryColor`/`secondaryColor`/`accentColor` text, `fontHeading`/`fontBody` text,
  `logoLight`/`logoDark` → `fields.image()` — seeded from `brand-kit.json`, editable afterward via
  `/keystatic`), `header` (nav array, CTA), `footer` (columns, legal/social links).
- **No `Media`/`Users` collections.** Images are inline `fields.image()` values stored as files
  under a configured directory (e.g. `public/brand/`, referenced by relative path). Auth is
  GitHub-account-based via the GitHub App in production, filesystem-only (no auth) in local dev — no
  separate auth schema needed.
- **GEO component blocks** (verbatim from the original technical brief):
  - `TechSpecBlock` — `functionName`, `protocolStandard`, `displayAs: definitionList|table`,
    `specs[]`. Renders `<dl>/<dt>/<dd>` or a table.
  - `StatHighlightBlock` — `primaryMetric`, `descriptor`, `context`, `sourceLabel`. Renders
    `<figure><data>…</data><figcaption>…</figcaption></figure>`.
  - `AnswerSnippetBlock` — `userQuery`, `directAnswer`. **Validate 40–60 words in the block's
    `schema` validation function** and self-count before writing rather than relying on the editor
    to catch it. Feeds `SchemaInjector`'s FAQPage JSON-LD.
- **Baseline marketing blocks** (needed beyond the 3 GEO blocks for a real site): `Hero`,
  `FeatureGrid`, `Pillars`, `ComparisonTable` (losing-axis-first row order, with visible copy
  framing the concession), `CTA`, `Testimonial`, `FAQ`. **No proof-apparatus fields** — no
  proof-gap `note` fields, no `evidenceTier`: proof points, evidence tiers and gaps live in the
  proof ledger (Phase 6), never in rendered content. **No label fields either** — no
  `eyebrow`/`kicker`/`overline` text fields on any block schema: annotation labels restating
  internal framing are never rendered (`SKILL.md`'s no-annotation-labels doctrine), and the schema
  is where that is enforced structurally.
