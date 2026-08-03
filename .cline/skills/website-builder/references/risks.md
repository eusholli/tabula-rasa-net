# website-builder — Open risks / tradeoffs

Moved out of SKILL.md to keep the body under the progressive-disclosure budget. Numbering is
stable: SKILL.md and Phase 6 refer to these by number (e.g. "Open risk #4").

1. **Keystatic API/config currency.** A smaller, newer project than most prior art here; verify the
   exact current config shape against live docs at implementation time (see header note) rather than
   trusting this file's API sketches.
2. **GitHub App creation is a manual, one-time human step** the skill cannot automate — document it
   clearly in `DEPLOYMENT.md`; local dev must never depend on it (Phase 4's `NODE_ENV`-conditional
   `storage.kind`).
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
