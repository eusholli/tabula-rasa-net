# Mode `reference`: the three steps

Loaded by `SKILL.md` when `reference` runs. Its three constraints (never touch `website/`, write
only under `research/<slug>/brand-kit/references/`, never a Source Ledger row) are stated there and
bind every step below.

## R1 — capture

**A website URL.** The same script `extract` runs, capped lower: we want the vocabulary, not the
sitemap. **`--out` must point inside `references/`.** The script always writes a file called
`brand-kit.json`, so an `--out` of `research/<slug>/brand-kit` would overwrite our own projection
with another company's palette, and the control panel reads that exact path.

```bash
uv run .cline/skills/brand-kit/extract_brand.py \
  --url "<reference url>" --slug "<slug>" --out "research/<slug>/brand-kit/references/<name>" \
  --structure --max-pages 6
```

**A git URL.** Shallow-clone to a temporary directory, read **only the website directory**, and
delete the clone:

```bash
git clone --depth 1 "<https url>" <tmpdir>
uv run .cline/shared/scripts/gtm.py site-read --site <tmpdir>/website
rm -rf <tmpdir>
```

The rest of the repository is never read. A repo can hold anything, and none of it says what the
buttons look like. `site-read` accepts a path outside the repo, which is what makes the temporary
directory usable and keeps the clone out of the working tree. Default to `website/`; if there is no
such directory, ask which one holds the web app rather than guessing or widening the read. Public
HTTPS only, as in `import`.

Both paths keep bulk I/O in the scripts, per the project's first invariant. The digest enters
context; the bytes do not.

## R2 — the analysis

Write `research/<slug>/brand-kit/references/<name>.md`. Three lists, all three mandatory:

| List | Every row states |
|---|---|
| Carry across | the idea, what in the capture evidences it, **the contract token or type role it lands on**, and why it suits our reader |
| Change | what the reference does, what we do instead, and the `strategy.md` or spec line that decides it |
| Cannot extract | the spacing ramp, the type scale, motion, and whatever the fetch missed |

**An empty Change list means the analysis failed, and it is rejected and rerun.** This is the
too-soft-interview rule in another costume: a reference we agree with on every axis was not read,
it was admired. The reference sells a different product to a different reader, and the places that
matters are the finding.

**The contract-token column is what stops this becoming a rename.** Every real site uses its own
variable names, never ours. A row that says "carry `--brand-navy`" carries a foreign name into our
CSS and produces exactly the `ramp-shadowed` and `contract-missing` defects `design-check` exists
to catch. A row that says "the reference leads with a near-black surface behind the claim; that
lands on `--color-surface-contrast`" carries a decision about role, which is the only thing that
survives the move.

**Cannot extract is not an apology.** As `.cline/skills/brand-kit/references/known-gaps.md` records, this skill refuses to
extract type and spacing scales, because real-site CSS is too fragmented across component scopes,
breakpoints and minified bundles for a regex to recover a ramp. That refusal is what structurally
keeps a reference from turning into a clone: the scale is always decided in the interview. Say so
in the document. A reference supplies a vocabulary; it does not supply a copy of somebody's
distinctive product, and the parts of it that are distinctive are theirs.

## R3 — into the interview

Reference documents are pre-filled input to `interview-guide.md` Phase A5, which already handles
competing references and already requires that when two pull in opposite directions, one is named
as losing. No new phase, and no separate approval step: the carry rows are argued in A5 like every
other proposal, and the ones that lose are logged as decisions.

Run this mode on the same model `init` and `import` want. The carry/change split is an argument,
and a cheap model agrees.
