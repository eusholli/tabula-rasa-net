# website-builder — Open risks / tradeoffs

Moved out of SKILL.md to keep the body under the progressive-disclosure budget. Numbering is
stable: SKILL.md and Phase 6 refer to these by number (e.g. "Open risk #4").

1. **Keystatic API/config currency.** A smaller, newer project than most prior art here; verify the
   exact current config shape against live docs at implementation time (see header note) rather than
   trusting this file's API sketches.
2. **GitHub App creation is a manual, one-time human step** the skill cannot automate — document it
   clearly in `DEPLOYMENT.md`; neither local dev nor a production build/deploy may depend on it
   existing (Phase 4's credential-presence-conditional `storage.kind`, never an `NODE_ENV` check —
   the latter hard-fails every deploy made before the GitHub App exists).
3. **Images committed to git.** `fields.image()` stores images as real files in the repo; a
   large/growing media library will bloat repo size over time. Acceptable for a marketing site at
   this stage; Git LFS is a future option if it becomes a problem, out of scope now.
4. **No mechanical honesty gate on rendered content.** The proof ledger IS `verify`-gated
   (Phase 6), but the rendered copy itself is not. Mitigate procedurally: every rendered claim
   must trace to a ledger row, and Reporting back must list every rendered claim whose ledger
   row is a flagged proof-gap, for human review before publish.
5. **Seed-script idempotency.** Both scaffold and iterate paths write content; must upsert by slug
   (never duplicate) and track skill-generated vs. hand-edited entries (`.seed-manifest.json`) so a
   re-run never silently overwrites a page a human edited via `/keystatic`.
6. **First JS/Node precedent in this repo** — no existing lint/format/CI convention to inherit;
   scaffold ESLint/Prettier by default (standard for a Next.js app).
7. **Logo/font auto-trust risk** — both the logo top-score pick and the top font in
   `brand-kit.json`'s `typography.font_families` carry documented false-positive/uncertainty risk;
   Phase 4's human-confirmation checkpoint exists specifically to catch this.
8. **Output File Tracing can silently drop `content/` from a deployed route's function bundle.**
   Keystatic's reader resolves file paths at runtime from the config object, not through a literal
   `import`/`require`/`fs` call Next's tracer (`@vercel/nft`) can statically follow, so a build can
   succeed locally and on the deploy platform while the *deployed* function for a dynamic route
   (the `/keystatic` admin routes, or any `[[...slug]]` path outside `generateStaticParams`) still
   throws a missing-content error at request time. Mitigate with the `outputFileTracingIncludes`
   entry in Phase 4's `next.config.ts` snippet; this shipped as a real production incident once
   already (a live "siteSettings singleton is missing" error), not a hypothetical.
9. **The audit reads structure, not meaning.** `gtm.py site-audit` compares routes, tokens, fonts,
   components, section order and spec-quoted strings. It cannot see that a paragraph now says
   something the company no longer believes, that an image was swapped for a worse one, or that a
   page reads badly. A clean audit means the specifications are structurally accurate, not that the
   site is good. The change interview (Phase 7) is where the rest gets caught, and its warnings
   list names any area that could not be read mechanically at all.
10. **The editorial bucket patches the specification without asking.** A change 90% or more similar
   to the recorded string is treated as a typo fix and copied in verbatim. A deliberate one-word
   change that reverses a claim ("supports" to "supported") lands in that bucket too. Cheapness is
   the point of the bucket, and the tradeoff is real: skim the editorial list rather than accepting
   it blind, and any patch that changes the meaning gets raised with the user.
11. **Specification write-back is procedural, not gated.** Nothing forces Phase 7's write-back to
   happen, and a run that skips it leaves specifications describing a site that has moved on.
   Verification item 12 (`site-audit --check`) is the mechanical catch, and it only fires on
   material drift. Two or three skipped runs are how a design brief becomes fiction.
