# website-builder — open risks and tradeoffs

Read before scaffold decisions. Four risks survive the 2026-09-14 cut; the rest belonged to the
Keystatic CMS layer and the specification write-back, and both are gone.

1. **Claim quality rests on the user, by design.** There is no mechanical honesty gate on rendered
   content and there is not meant to be one: the site asserts what the company decided, so a check
   that measured a claim against evidence would replace the user's judgment with a script's. What
   the engine does instead is make the claims visible and the failure modes enforceable. `seo-check`
   fails a rendered sentence reporting on our own status, and the floor (no invented third party, no
   measurement presented as run, legal pages literally true) is `.clinerules/02-website.md` rule 4.
   `gtm.py site-read --site website` prints every claim the site makes, in about 3KB, which is what
   makes "look at what we are asserting" a cheap thing to do rather than an annual exercise. Do it
   whenever a run moves a claim, and put the thin ones in the report rather than waiting to be asked.

2. **Logo and font auto-trust.** Both the logo top-score pick and the top entry in
   `brand-kit.json`'s `typography.font_families` carry documented false-positive risk: a
   customer-logo-wall scrape can outrank the real logo, and the top font is often a platform
   default rather than a real brand typeface. The human-confirmation checkpoint before either is
   written into source exists for this and is not optional.

3. **Images committed to git.** A large or growing media library bloats the repo over time.
   Acceptable for a marketing site at this stage; Git LFS is the future option if it becomes a
   problem, out of scope now.

4. **The mechanical checks read structure, never meaning.** `design-check` reads vocabulary and
   architecture; `seo-check` reads what is published. Neither can see that a paragraph now says
   something the company no longer believes, that an image was swapped for a worse one, or that a
   page simply reads badly. A clean run means the site is built the way this company decided to
   build, not that the site is good. `references/verification.md` §5 is where the rest gets caught,
   and skipping it verifies nothing about how the page reads.
