#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["anthropic>=0.111", "httpx>=0.27", "trafilatura>=1.12", "selectolax>=0.3.21,<1.0", "pyyaml>=6.0", "pypdf>=4.0", "python-dotenv>=1.0"]
# ///
"""gtm.py — shared local I/O engine for the mkt-agents skills.

Everything expensive happens here, on disk, at zero model-token cost. Fetching,
extraction, search and community mining never put raw content into an LLM
context. The model reads only the bounded digests these commands print, and
greps the cache when it genuinely needs a detail.

  init      scaffold company.md
  validate  parse company.md -> facts.json, flag gaps
  discover  find competitors via search API (or emit queries for agent-run web-search fallback)
  harvest   fetch + extract + content-hash + cache pages; print compact digest
  voices    mine HN (no key) and Reddit for real buyer language
  verify    citation gate: fail on unsourced claims, dead refs
  eval      score two outputs of one task on truth (model trials): verify, quotes vs cache,
            figures one model asserts and the other does not; no model call
  migrate   idempotent housekeeping for a pre-day-1000 spec (--dry-run default, --apply to write)
  diff      what changed since the last run
  changes   list uncommitted changes as a bounded digest (the review skill)
  records   the records tier for brand-contract.md:
            section caps, load a section, write a record, demote it, promote it back
            (strategy left the tier 2026-11-09, the operating plan 2026-11-22)
  claims-sweep list live lines still carrying a figure company.md has retired (--strict exits 1)
  render-refs write <name>.reader.md with [S#] turned into named links (--refs names ids for chat,
            --export prints the body a .docx/.pdf export carries, --ledgers prints both ledgers as JSON,
            --stale re-renders every reader copy whose source is newer)
  site-sync   clone or fast-forward website/ from the spec's site_repo, an external site
  site-read   print what the live site says in public, as a compact digest (--json, --write-llms)
  design-check enforce the token contract and the primitive vocabulary in website/; exits 1
  seo-check   enforce the publish contract: every page indexed, no link into a missing page,
              nothing rendered that reports on us; exits 1 (--serve <url> adds the rendered rules)
  site-audit  audit any live domain by URL: served page rules, AI crawler access, schema types,
              trust pages, thin and near-duplicate page families, split queries; exits 1 on FAIL
  keywords    search volume, difficulty and the top results for our queries (DataForSEO keys;
              n/a without them, never estimated)
  deep-research dispatch a brief to an external research agent, then verify every URL and
               quote it returns against our own fetch (--go required to spend)
  wiki-scan    hash + extract wiki raw/ into the ingest queue; print bounded digest
  wiki-sweep   propose wiki source candidates (HN, Reddit, X lists, competitor changes)
  wiki-inbox   materialize approved candidates into raw/inbox/ (never into the wiki)
  wiki-signals assemble the last N days of chatter + vault activity into a signal bundle
  wiki-index   regenerate index.md deterministically from page frontmatter
  wiki-find    lens-ranked search across every wiki page
  wiki-voice   mine buyer-worded phrases from the clips for the lens's voice.terms
  wiki-recall  score the lens on known on-lens posts and price it on chatter (--try, --add,
               --yield per-term earnings, --stamp after a refresh)
  wiki-judge   a model reads the posts the lens turned away (prices only; --go spends)
  recall       lens-ranked search across every tracked artifact, grouped by precedence
  spec         print exact spec sections instead of the whole file
  ledger-add   append a Source or Assumption Ledger row, deduped by URL, and print its ID;
               any skill writing a gated document adds the row it cites
  memory-check enforce the memory contract: one shared directory, an honest index, nothing
               stored that a command already answers; exits 1
  keys-check   each credential in .env: ok, missing, invalid or set; free calls only,
               values never printed; exits 1 on an invalid key
  icp-contract compile gtm-os/icp-rules.yaml into the versioned ICP contract (--check gates it)
  score        score accounts against the contract: --csv batch, --row one, --selftest
  score-serve  POST /score for Clay's HTTP API column (bearer token, account fields only)
  pipeline-pull pull the CRM into PII-free aggregates (--setup creates fields, --publish commits
               to its own branch with plumbing)
  pipeline-digest print the pipeline digest (--slack posts it)
"""

from __future__ import annotations

import argparse
import concurrent.futures
import dataclasses
import functools
import hashlib
import html
import json
import math
import os
import random
import re
import subprocess
import sys
import textwrap
import threading
import time
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urljoin, urlparse

import httpx
import trafilatura
import yaml
from dotenv import load_dotenv
from selectolax.parser import HTMLParser

UA = "Mozilla/5.0 (compatible; gtm-research/1.0; +https://github.com/) research-bot"
TIMEOUT = 20.0
MAX_WORKERS = 8
# X list pulls look back only this far: older than three days is out of date.
X_WINDOW_DAYS = 3

# Rough token estimate. Good enough for budgeting; we are not billing on it.
CHARS_PER_TOKEN = 4


def est_tokens(s: str) -> int:
    return len(s) // CHARS_PER_TOKEN


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def today() -> str:
    # Local, not UTC: this stamps calendar days a human recognizes (archive
    # headings, dated output dirs, retrieved: dates), and it must agree with the
    # date.today() comparisons in verify, migrate and wiki-signals. now_iso()
    # above stays UTC because it stamps an instant, not a day.
    return date.today().isoformat()


def eprint(*a: Any) -> None:
    print(*a, file=sys.stderr)


def skipped_channels() -> set[str]:
    """Channels the operator switched off in .env: SKIP_CHANNELS=reddit,hn.

    Read by `voices` and `wiki-sweep`. A channel switched off here is not a
    quiet channel, and both commands say which ones they skipped, so an empty
    result is never mistaken for the "silence is data" finding.
    """
    raw = os.environ.get("SKIP_CHANNELS") or ""
    return {s.strip().lower() for s in raw.split(",") if s.strip()}


# ---------------------------------------------------------------- paths

# The company document, newest name first. company.md replaces company_specification.md in the
# 2026-11 areas refactor; until every clone has moved, the old name still resolves.
COMPANY_DOCS = ("company.md", "company_specification.md")


def company_doc(root: Path) -> Path:
    """The company document under root: the first name that exists, else company.md, the name
    `init` writes in a fresh clone."""
    for name in COMPANY_DOCS:
        if (root / name).exists():
            return root / name
    return root / COMPANY_DOCS[0]


def strategy_doc(root: Path) -> Path:
    """The document holding the story, the Terms we own and the Buyers: company.md since the
    2026-11 areas refactor merged strategy.md into it, else the old strategy.md."""
    return root / "company.md" if (root / "company.md").exists() else root / "strategy.md"


def _area_path(paths: "Paths", new: tuple[str, ...], old: tuple[str, ...]) -> Path:
    """The new area's path when it exists or the old one does not, else the old one: a clone
    resolves either layout until it has moved."""
    n, o = paths.out.joinpath(*new), paths.out.joinpath(*old)
    return n if n.exists() or not o.exists() else o


def battlecards_dir(paths: "Paths") -> Path:
    return _area_path(paths, ("intel", "battlecards"), ("battlecards",))


class Paths:
    def __init__(self, root: Path, slug: str = "company"):
        self.root = root
        self.research = root / "research"
        self.spec_md = company_doc(self.root)
        self.cache = self.research / ".cache"
        self.pages = self.cache / "pages"
        self.slug = slug

    @property
    def out(self) -> Path:
        return self.research / self.slug

    @property
    def work(self) -> Path:
        return self.out / "work"

    def ensure(self) -> None:
        for p in (self.pages, self.work):
            p.mkdir(parents=True, exist_ok=True)


def find_root() -> Path:
    """Walk up for a dir containing research/ or .git, else cwd."""
    cur = Path.cwd().resolve()
    for cand in [cur, *cur.parents]:
        if (cand / "research").is_dir() or (cand / ".git").is_dir():
            return cand
    return cur


# ---------------------------------------------------------------- company_specification.md


COMPANY_TEMPLATE = """\
---
company: ACME Corp
slug: acme
website: https://www.example.com/
hq: City, Country
founded: 2020
category: What market you are in, in plain words
retrieved: {today}
last_reviewed: {today}
version: 1
---

# ACME

> The company document: the story every channel tells, who we sell to and refuse, and what we
> are testing now. It states the agreed decisions and nothing else. The reasoning behind a
> decision is in the commit that made it and in the decision log. Competitors and the market
> around them are in `research/<slug>/intel/`.

> **Evidence key.** `[S#]` = sourced (URL in the Source Ledger). `[Inferred]` = reasoned
> from sourced facts, reasoning stated. `[Assumption]` = unvalidated, with a stated way to
> validate it cheaply. Tag every claim: the tooling treats an untagged claim as an
> assumption, and `verify` fails on an untagged statistic.

## 1. Positioning
The problem buyers have, the category you name for it, what the product is and is not, and the
position you hold against the alternatives. Words that reach the website are copied from here.

## 2. Messaging

### The roof
One sentence the whole company says, then the elevator pitch.

### Pillars
Three or four pillars, each with its proof and its proof gap. A claim with nothing behind it
is named as one.

### Terms we own
Each term does positioning work. The last column is the half `claims-sweep` enforces.

| Term | What it means | Never say instead |
| --- | --- | --- |
| category name | What the term means, in one sentence | the near-synonyms a writer reaches for |

## 3. Pricing, target and stop rule
What a customer pays and how it is billed, the target the company is chasing, the motion
(sales-led, product-led) and the Bullseye channels.

## 4. What it replaces
What buyers use today, and where each of those is genuinely better than you.

## 5. ICP segments and triggers
Who buys, where you find them, and the events that make them buy now. Every row is
`[Assumption]` until a customer signs.

| | Initial segment | Second segment |
| --- | --- | --- |
| Who | | |
| Where we find them | | |
| Triggers | | |

## 6. Anti-ICP and the inbound script
Who to refuse, and what to say when they arrive inbound anyway.

## 7. Buyers
One profile per buyer: what they own, what they fear, what they ask.

### The queries we must win
The searches and AI-answer questions each buyer asks, one per line.

## 8. Proven and unproven attributes
What is true of you and not of the alternatives, whether it is durable, and what proves it.
Then the reference base, honestly: a logo wall is not a reference base.

## 9. What we are testing now
The tests campaigns serve. Each has an owner and a kill criterion.

| Test | Owner | Kill criterion |
| --- | --- | --- |
| The first test | Founder | Stop if the signal has not appeared by the date you set |

## Open Questions
The questions that would most change the company's direction if answered.

{appendices}"""


# ---- the append-only tail, split out of the spec on 2026-09-27 ----------------
#
# Five sections of company_specification.md only ever grow: two ledgers, two logs and the
# quarantine. On the day they moved they were 27,480 of the file's 63,044 bytes, and
# `prose_words` excludes table rows by design, so COMPANY_WORD_BUDGET never bounded them.
# Five skills read the spec whole, which means every one of those sessions paid for the
# whole tail to reach the analysis above it.
#
# Moving them changed where they live and nothing else. `parse_spec_md` unions the rows
# back in, so every `[S#]` and `[A#]` resolves as before, `verify`'s staleness checks
# still fire, `render-refs` still names every source, and the files are tracked in git
# like the document. A session that needs one asks for it:
# `gtm.py spec --sections "Source Ledger"`.
#
# `verify` FAILs when one of them comes back into the document. The retired Cline memory
# bank took six size fixes that each worked once and regrew every time, because nothing
# checked. This is the check.
SPEC_TAIL_SECTIONS: dict[str, str] = {
    "Source Ledger": "source-ledger.md",
    "Assumption Ledger": "assumption-ledger.md",
    "Decision Log": "decision-log.md",
    "Quarantine": "quarantine.md",
    "Review History": "review-history.md",
}

# What `init` scaffolds into each sidecar, moved verbatim out of the old spec template so a new
# clone starts where a migrated one ends up. Without this the first harvest of a fresh
# clone writes the ledger back into the document.
SPEC_TAIL_SCAFFOLD: dict[str, str] = {
    "Source Ledger": """## Source Ledger
| ID | Source | URL | Retrieved | Short |
|---|---|---|---|---|
| S1 | | | | |
""",
    "Assumption Ledger": """## Assumption Ledger
An assumption worth tracking over time gets an ID here instead of a bare `[Assumption]`
tag, so it can be revisited on a cadence instead of re-litigated from scratch every
session. Cite a row inline by its ID, as `[A1]`. `verify` fails on any `[A#]` that
does not resolve to a row below, exactly like the Source Ledger fails on a dangling
`[S#]`. This register lives here only; a `content-radar` findings file's or
`content-writer` piece's `[A#]` citations resolve against this table, the same fallback
rule as `[S#]`. Renew a row (bump `Renewed`) when you re-confirm it still holds instead
of adding a duplicate row: a second `[A#]` for the same claim is an ID-space collision,
not a fresh assumption.

| ID | Assumption | Validation path | Logged | Renewed | Status |
|---|---|---|---|---|---|
| A1 | | | | | open |
""",
    "Decision Log": """## Decision Log
An append-only record of what got resolved and what settled it. State, episode and
decision stay separate (day-1000 plan step 7): the spec's numbered sections are current
state, `## Review History` is the episode log (a session happened), this is the decision
record. When an Open Question or Assumption Ledger row resolves, move it here with its
resolution rather than deleting it, so a later session can see it was already answered
instead of re-litigating it.

| Date | Resolved | Resolution | Evidence |
|---|---|---|---|
""",
    "Quarantine": """## Quarantine
Claims seen but not yet validated enough to promote into the spec's numbered sections.
""",
    "Review History": """## Review History
| Date | Investigated | Sections Touched | Notes |
|---|---|---|---|
""",
}


def spec_tail_dir(spec_path: Path, slug: str) -> Path:
    """research/<slug>/company/ beside company.md, research/<slug>/spec/ beside the old
    company_specification.md: derived from the document's own name and location the way
    every other output path is derived from the slug."""
    return spec_path.parent / "research" / slug / tail_subdir(spec_path)


def tail_subdir(spec_path: Path) -> str:
    return "company" if spec_path.name == "company.md" else "spec"


def spec_tail_path(spec_path: Path, slug: str, section: str) -> Path:
    return spec_tail_dir(spec_path, slug) / SPEC_TAIL_SECTIONS[section]


def spec_tail_files(spec_path: Path, slug: str) -> list[tuple[str, Path]]:
    """(section name, path) for every tail section that has already been split out."""
    d = spec_tail_dir(spec_path, slug)
    return [(s, d / fn) for s, fn in SPEC_TAIL_SECTIONS.items() if (d / fn).is_file()]


def read_spec_tail(spec_path: Path, slug: str) -> str:
    """The split-out tail as one markdown string. Each sidecar keeps its own `## `
    heading, so `split_sections`, `extract_ledger`, `extract_assumption_ledger` and
    `add_short_column` all read it unchanged."""
    parts: list[str] = []
    for _section, fp in spec_tail_files(spec_path, slug):
        try:
            parts.append(strip_frontmatter(fp.read_text(encoding="utf-8")).strip())
        except OSError:
            continue
    return "\n\n".join(p for p in parts if p)


def spec_tail_header(section: str, spec_name: str) -> str:
    """The provenance note at the top of a sidecar. An HTML comment, so it never reaches a
    session through `spec --sections` (which splits on `## `) and never counts as prose."""
    return (
        f"<!-- {section}, split out of {spec_name}.\n"
        f"     Append-only: it grows forever, so it sits beside the document instead of\n"
        f"     inside it, where every session reading the spec whole paid for it.\n"
        f"     `gtm.py verify` resolves citations against this file. Keep it tracked in git.\n"
        f'     Print it: uv run .cline/shared/scripts/gtm.py spec --sections "{section}" -->\n'
    )


def spec_tail_pointer(slug: str, sub: str = "company") -> str:
    """The one section that replaces the five in the document: where they went, and how to
    read one without opening it."""
    lines = [
        "## Appendices (split out of this file)",
        "Five append-only sections used to sit below this line: the Source Ledger, the",
        "Assumption Ledger, the Decision Log, the Quarantine and the Review History. They only",
        "ever grow, and a session that read this file whole paid for all five to reach the",
        "analysis above. They now sit beside it, still tracked in git, still the record that",
        "`verify` resolves every `[S#]` and `[A#]` against.",
        "",
        "| Section | File |",
        "|---|---|",
    ]
    lines += [f"| {s} | `research/{slug}/{sub}/{fn}` |" for s, fn in SPEC_TAIL_SECTIONS.items()]
    lines += [
        "",
        "Print one instead of opening it:",
        '`uv run .cline/shared/scripts/gtm.py spec --sections "Source Ledger"`. Add a row by',
        "editing that file. A row that comes back into this document fails `gtm.py verify`.",
        "",
    ]
    return "\n".join(lines)


def relocate_spec_tail(spec_path: Path, slug: str, dry: bool = False) -> list[str]:
    """Follow the sidecars when the slug changes, which it does on almost every clone.

    `init` writes the template's own frontmatter, slug `acme`, and the next bootstrap step
    is the user filling that frontmatter in. From then on `spec_tail_dir` points at
    `research/<real slug>/spec/`, which does not exist: the tail stops resolving, the
    regrowth guard switches itself off because it sees no split-out files, and a session
    following the skills appends a source to a path that is not there. Nothing in the
    engine moved the directory, so this does, in `validate` (the step right after the
    rename) and in `migrate` (the remedy for a repo that already drifted).

    Conservative on purpose: it moves a directory only when the destination holds none of
    the five files and exactly one other `research/*/spec/` holds at least one of them. Two
    candidates is a question for the user, not a guess for a script.
    """
    target = spec_tail_dir(spec_path, slug)
    if any((target / fn).is_file() for fn in SPEC_TAIL_SECTIONS.values()):
        return []
    names = set(SPEC_TAIL_SECTIONS.values())
    candidates = sorted(
        {
            d
            for d in (spec_path.parent / "research").glob(f"*/{tail_subdir(spec_path)}")
            if d.is_dir() and d.resolve() != target.resolve()
            and any((d / fn).is_file() for fn in names)
        }
    )
    if not candidates:
        return []
    if len(candidates) > 1:
        found = ", ".join(str(d) for d in candidates)
        return [f"! {len(candidates)} candidate tail directories, none at {target}: {found}"
                " — move the right one by hand, the slug is ambiguous"]
    old = candidates[0]
    old_slug = old.parent.name
    actions = [f"move {old}/ -> {target}/ (slug is now `{slug}`, not `{old_slug}`)"]
    spec_text = spec_path.read_text(encoding="utf-8")
    sub = tail_subdir(spec_path)
    stale = f"research/{old_slug}/{sub}/"
    if stale in spec_text:
        actions.append(f"rewrite {spec_text.count(stale)} Appendices path(s) to research/{slug}/{sub}/")
    if dry:
        return actions
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():  # an empty directory `paths.ensure()` may have made
        for fp in old.iterdir():
            fp.rename(target / fp.name)
        old.rmdir()
    else:
        old.rename(target)
    try:
        old.parent.rmdir()  # research/<old slug>/, if the tail was all it held
    except OSError:
        pass
    if stale in spec_text:
        spec_path.write_text(spec_text.replace(stale, f"research/{slug}/{sub}/"), encoding="utf-8")
    return actions


def dedupe_rows(rows: list[dict]) -> list[dict]:
    """First occurrence of each id wins. Only bites while a spec is mid-split and the same
    row exists in both the document and its sidecar."""
    seen: set[str] = set()
    out: list[dict] = []
    for r in rows:
        rid = r.get("id")
        if rid in seen:
            continue
        seen.add(rid)
        out.append(r)
    return out


@dataclasses.dataclass
class Facts:
    company: str
    slug: str
    website: str
    category: str = ""
    hq: str = ""
    founded: str = ""
    competitors: list[str] = dataclasses.field(default_factory=list)
    body: str = ""
    tail: str = ""  # the split-out append-only sections; see SPEC_TAIL_SECTIONS
    sources: list[dict] = dataclasses.field(default_factory=list)
    assumptions: list[dict] = dataclasses.field(default_factory=list)
    last_reviewed: str = ""

    def to_json(self) -> dict:
        d = dataclasses.asdict(self)
        d.pop("body")
        d.pop("tail")
        return d


def parse_spec_md(path: Path) -> Facts:
    if not path.exists():
        die(f"{path} not found. Run: gtm.py init")
    raw = path.read_text(encoding="utf-8")
    fm: dict = {}
    body = raw
    if raw.startswith("---"):
        end = raw.find("\n---", 3)
        if end != -1:
            try:
                fm = yaml.safe_load(raw[3:end]) or {}
            except yaml.YAMLError as e:
                die(f"Bad YAML frontmatter in {path}: {e}")
            body = raw[end + 4 :]

    name = str(fm.get("company", "")).strip()
    website = str(fm.get("website", "")).strip()
    slug = str(fm.get("slug") or slugify(name or "company")).strip()

    # Competitors: pull proper-noun-ish names from the competitive-set section.
    competitors = extract_competitors(body)
    if not competitors:
        # company.md keeps no competitor section: the seed list lives with Intelligence.
        intel = path.parent / "research" / slug / "intel" / "competitors.md"
        if intel.is_file():
            competitors = extract_competitors(strip_frontmatter(intel.read_text(encoding="utf-8")))
    # The ledgers are the union of the document and its split-out tail, deduped by id, so
    # nothing downstream can tell where a row physically lives: a spec mid-split, one fully
    # split and one that never was all parse to the same Facts.
    tail = read_spec_tail(path, slug)
    sources = dedupe_rows(extract_ledger(body) + extract_ledger(tail))
    assumptions = dedupe_rows(extract_assumption_ledger(body) + extract_assumption_ledger(tail))

    return Facts(
        company=name,
        slug=slug,
        website=website,
        category=str(fm.get("category", "")).strip(),
        hq=str(fm.get("hq", "")).strip(),
        founded=str(fm.get("founded", "")).strip(),
        competitors=competitors,
        body=body,
        tail=tail,
        sources=sources,
        assumptions=assumptions,
        last_reviewed=str(fm.get("last_reviewed", "")).strip(),
    )


def extract_competitors(body: str) -> list[str]:
    """Grab names from the '### Competitor Seed List' subsection.

    Falls back to any heading containing 'competit' for older-style documents. The scan
    must stop at the first heading of ANY level (not just '## ') because the current
    template holds '### SWOT — <Competitor>' prose in the same '##' section right after
    the seed list — without that, capitalized words from SWOT sentences leak into the
    competitor list.
    """
    lines = body.splitlines()
    start = None
    for i, ln in enumerate(lines):
        if ln.startswith("#") and "seed list" in ln.lower():
            start = i + 1
            break
    if start is None:
        for i, ln in enumerate(lines):
            if ln.startswith("#") and "competit" in ln.lower():
                start = i + 1
                break
    if start is None:
        return []
    chunk: list[str] = []
    for ln in lines[start:]:
        if ln.startswith("#"):
            break
        chunk.append(ln)

    names: list[str] = []
    for ln in chunk:
        # Skip headings, blockquotes, tier labels themselves
        s = ln.strip().lstrip("*-• ").strip()
        if not s or s.startswith(">") or s.startswith("#"):
            continue
        s = re.sub(r"\*\*(.+?)\*\*", r"\1", s)  # unbold
        s = re.sub(r"\*(.+?)\*", r"\1", s)  # unitalic
        s = re.sub(r"\(.*?\)", "", s)  # drop parentheticals
        s = re.sub(r"\[.*?\]", "", s)  # drop [Inferred] etc
        # Tier lines look like "Tier 2 — cloud-native challengers"; names follow on
        # the next line separated by ' · ' or ','.
        if re.match(r"(?i)^tier\s*\d", s):
            s = s.split("—", 1)[-1] if "—" in s else ""
        for part in re.split(r"·|,|\s+/\s+|\|", s):
            n = part.strip(" .:;")
            if not n or len(n) < 3 or len(n) > 40:
                continue
            if n.lower().startswith(("self-build", "do nothing", "the status", "for a ")):
                continue
            # Require it to look like a name: starts uppercase, few words
            if not n[0].isupper() or len(n.split()) > 4:
                continue
            if n not in names:
                names.append(n)
    return names


def extract_ledger(body: str) -> list[dict]:
    """Parse the Source Ledger markdown table into [{id,url,...}].

    Tolerates CommonMark autolinks: formatters (Prettier et al.) wrap bare URLs
    as <https://...>, and a ledger row whose URL cell is autolinked must still
    parse, or every citation in the document dangles.
    """
    out: list[dict] = []
    for m in re.finditer(
        r"^\|\s*(S\d+)\s*\|([^|]*)\|\s*<?(https?://[^\s|>]+?)>?\s*\|([^|]*)\|(?:([^|\n]*)\|)?",
        body,
        re.M,
    ):
        out.append(
            {
                "id": m.group(1),
                "title": m.group(2).strip(),
                "url": m.group(3).strip(),
                "retrieved": m.group(4).strip(),
                # Optional trailing `Short` column: the two-to-four-word name a reader sees
                # in place of the tag. Trailing so every ledger without it still parses.
                "short": (m.group(5) or "").strip(),
            }
        )
    return out


def extract_references(body: str) -> list[dict]:
    """Parse a published document's `## References` table into [{id,title,url,retrieved}].

    The external counterpart to extract_ledger. A document we hand to a buyer has to
    cite references that resolve inside the document itself: `[7]` pointing at a row
    naming the publisher, the title and the URL. `[S26]`, keyed to a ledger that lives
    in this repo, resolves to nothing for every reader outside it, which is how an
    internal working note goes out the door wearing a whitepaper's title. Same row
    shape and the same autolink tolerance as the ledger, integer ids instead of
    S-prefixed ones.
    """
    out: list[dict] = []
    section = re.search(r"^## References\s*$(.*?)(?=^## |\Z)", body, re.M | re.S)
    if not section:
        return out
    for m in re.finditer(
        r"^\|\s*(\d+)\s*\|([^|]*)\|\s*<?(https?://[^\s|>]+?)>?\s*\|([^|]*)\|",
        section.group(1),
        re.M,
    ):
        out.append(
            {
                "id": m.group(1),
                "title": m.group(2).strip(),
                "url": m.group(3).strip(),
                "retrieved": m.group(4).strip(),
            }
        )
    return out


def extract_assumption_ledger(body: str) -> list[dict]:
    """Parse the Assumption Ledger markdown table into [{id,assumption,validation,
    logged,renewed,status}]. Same autolink tolerance is unnecessary here (no URL
    column), but the row shape otherwise mirrors extract_ledger."""
    out: list[dict] = []
    for m in re.finditer(
        r"^\|\s*(A\d+)\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|", body, re.M
    ):
        out.append(
            {
                "id": m.group(1),
                "assumption": m.group(2).strip(),
                "validation": m.group(3).strip(),
                "logged": m.group(4).strip(),
                "renewed": m.group(5).strip(),
                "status": m.group(6).strip(),
            }
        )
    return out





def slugify(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s or "company"


def die(msg: str, code: int = 1) -> None:
    eprint(f"error: {msg}")
    sys.exit(code)


# ---------------------------------------------------------------- fetch + cache


def cache_key(url: str) -> str:
    return hashlib.sha1(url.encode()).hexdigest()[:16]


@dataclasses.dataclass
class Page:
    url: str
    ok: bool
    status: int = 0
    fetched_at: str = ""
    content_hash: str = ""
    title: str = ""
    description: str = ""
    text: str = ""
    signals: dict = dataclasses.field(default_factory=dict)
    error: str = ""
    changed: bool = True  # vs previous cached copy


def extract_signals(html: str, url: str, text: str) -> dict:
    """Structured signals a strategist actually needs, pulled without an LLM."""
    tree = HTMLParser(html)
    sig: dict[str, Any] = {}

    def attr(sel: str, a: str) -> str:
        n = tree.css_first(sel)
        return (n.attributes.get(a) or "").strip() if n else ""

    sig["title"] = (tree.css_first("title").text().strip() if tree.css_first("title") else "")[:200]
    sig["description"] = attr('meta[name="description"]', "content")[:300] or attr(
        'meta[property="og:description"]', "content"
    )[:300]

    sig["headings"] = [
        h.text().strip()[:120]
        for h in tree.css("h1, h2")
        if h.text() and h.text().strip()
    ][:25]

    # Quantified claims are the ones buyers test and rivals attack.
    claims = []
    for sent in re.split(r"(?<=[.!?])\s+|\n", text):
        s = sent.strip()
        if 15 < len(s) < 220 and re.search(r"\d+\s*(%|x\b|MB|GB|ms|hours?|minutes?|weeks?)", s):
            claims.append(s)
    sig["quantified_claims"] = dedupe(claims)[:15]

    # Pricing signals
    price_hits = re.findall(
        r"(?:[$€£]\s?\d[\d,.]*(?:\s?/\s?\w+)?|\b\d+\s?(?:USD|EUR|GBP)\b)", text
    )
    sig["price_mentions"] = dedupe(price_hits)[:15]
    sig["has_pricing_page"] = bool(
        re.search(r"(?i)\b(pricing|plans?|per (month|user|seat)|free tier)\b", text)
    )

    # Social proof / logo hints
    proof = []
    for img in tree.css("img"):
        alt = (img.attributes.get("alt") or "").strip()
        if alt and 2 < len(alt) < 40 and re.search(r"(?i)logo|customer|client|partner", alt):
            proof.append(re.sub(r"(?i)\s*logo\s*", "", alt).strip())
    sig["logo_alts"] = dedupe(proof)[:30]

    # Calls to action reveal the motion (demo call vs. self-serve signup)
    ctas = [
        a.text().strip()
        for a in tree.css("a, button")
        if a.text()
        and 2 < len(a.text().strip()) < 40
        and re.search(
            r"(?i)^(get|start|try|book|request|talk|contact|demo|sign up|buy|schedule)",
            a.text().strip(),
        )
    ]
    sig["ctas"] = dedupe(ctas)[:10]

    return sig


def dedupe(xs: Iterable[str]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for x in xs:
        k = x.strip().lower()
        if k and k not in seen:
            seen.add(k)
            out.append(x.strip())
    return out


# --- the blocked queue ---------------------------------------------------------
# Every fetch this repo cannot complete gets one line in
# research/<slug>/work/blocked.jsonl. The point is that silence was the bug:
# a login wall, a WAF 403 and a page that simply is not there all used to
# disappear into the same "not in the digest" hole, and the reader had no way
# to tell a quiet market from an unreadable one. Nothing downstream branches on
# this file. It is a note to a human, which is why every failure to write it is
# swallowed and why an over-eager heuristic costs nothing worse than a line to
# skim. .cline/shared/references/blocked-surfaces.md records what we do about it.
BLOCK_STATUSES = {401, 402, 403, 407, 429}
_LOGIN_PATH_RE = re.compile(
    r"/(log[-_]?in|sign[-_]?in|sign[-_]?up|signup|join|checkpoint|authwall|uas/login)\b", re.I
)
_LOGIN_WALL_RE = re.compile(
    r"(?i)\b(sign in|sign up|log in|join now|agree\s*&\s*join|create an account|"
    r"continue with (google|apple|facebook)|verify you are human|enable javascript)\b"
)
# fetch_one runs under a thread pool, and the dedupe is a read-modify-write of
# one file. One lock is cheaper than reasoning about interleaving, and the
# contention is a handful of blocked URLs per run.
_BLOCK_LOCK = threading.Lock()
# Set once in main(), so a queue entry says which command hit the wall without
# every caller in the file having to thread a label down to fetch_one.
CURRENT_CMD = "?"


def blocked_path(paths: Paths) -> Path:
    return paths.work / "blocked.jsonl"


def read_blocked(paths: Paths) -> list[dict]:
    p = blocked_path(paths)
    if not p.exists():
        return []
    rows = []
    for ln in p.read_text().splitlines():
        ln = ln.strip()
        if not ln:
            continue
        try:
            rows.append(json.loads(ln))
        except json.JSONDecodeError:
            continue
    return rows


def record_blocked(url: str, reason: str, paths: Paths, source: str = "") -> None:
    """Append or bump one blocked URL. Deduped on the URL: a second run against
    the same wall raises `count` and `last_seen` rather than growing the file."""
    try:
        with _BLOCK_LOCK:
            rows = {r.get("url"): r for r in read_blocked(paths) if r.get("url")}
            now = now_iso()
            r = rows.get(url)
            if r:
                r["last_seen"] = now
                r["count"] = int(r.get("count") or 1) + 1
                r["reason"] = reason
                r["source"] = source or CURRENT_CMD
            else:
                rows[url] = {
                    "url": url, "host": domain_of(url), "reason": reason,
                    "source": source or CURRENT_CMD,
                    "first_seen": now, "last_seen": now, "count": 1,
                }
            p = blocked_path(paths)
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("".join(json.dumps(v, ensure_ascii=False) + "\n" for v in rows.values()))
    except (OSError, TypeError, ValueError):
        pass  # a note to a human is never worth failing a harvest over


def blocked_tail(paths: Paths) -> str:
    """One line for a digest when the queue is not empty, or an empty string."""
    rows = read_blocked(paths)
    if not rows:
        return ""
    hosts = len({r.get("host") for r in rows})
    return (f"{len(rows)} URL(s) could not be fetched ({hosts} host(s)) — "
            "run `gtm.py blocked` to see them.")


def fetch_one(client: httpx.Client, url: str, paths: Paths, force: bool) -> Page:
    cpath = paths.pages / f"{cache_key(url)}.json"
    prev: dict | None = None
    if cpath.exists():
        try:
            prev = json.loads(cpath.read_text())
        except json.JSONDecodeError:
            prev = None

    try:
        # 401/402/403/407 are permanent for this caller (a login wall doesn't
        # open on a second try) and fall straight through to BLOCK_STATUSES
        # below, unretried. 429 and 5xx mean "later, not never": http_retry
        # backs off across up to 4 attempts, honouring Retry-After on a 429,
        # before this still counts it a failure.
        r = http_retry(lambda: client.get(url, follow_redirects=True),
                        label=f"fetch {domain_of(url)}")
        status = r.status_code
        if status >= 400:
            if status in BLOCK_STATUSES:
                record_blocked(url, f"http-{status}", paths)
            return Page(url=url, ok=False, status=status, error=f"HTTP {status}")
        html = r.text
    except Exception as e:  # network, TLS, DNS, redirect loops
        if prev:  # serve stale rather than lose the page
            p = Page(**{k: v for k, v in prev.items() if k in Page.__annotations__})
            p.changed = False
            p.error = f"refetch failed ({type(e).__name__}), served cached"
            return p
        return Page(url=url, ok=False, error=f"{type(e).__name__}: {e}")

    # follow_redirects=True means a login wall arrives as a 200 on a different
    # path, so the status alone never sees it. Compare where we asked to go
    # against where we landed.
    final = str(r.url)
    walled = final != url and bool(_LOGIN_PATH_RE.search(urlparse(final).path or ""))
    if walled:
        record_blocked(url, "login-redirect", paths)

    text = trafilatura.extract(html, include_comments=False, include_tables=True) or ""
    # LinkedIn's other shape: HTTP 200, no redirect, and about 351 characters of
    # sign-in boilerplate where the post should be. The only tell is that
    # extraction produced almost nothing and what it produced reads as a wall.
    # A heuristic, and it will occasionally catch a genuinely thin page. That
    # costs one line in a list a person skims. Skipped when the redirect check
    # already spoke, so one fetch never counts as two.
    if not walled and len(text) < 400 and _LOGIN_WALL_RE.search(text):
        record_blocked(url, "login-wall", paths)
    chash = hashlib.sha256(text.encode()).hexdigest()[:16]
    changed = not prev or prev.get("content_hash") != chash

    if not changed and not force:
        p = Page(**{k: v for k, v in prev.items() if k in Page.__annotations__})
        p.changed = False
        return p

    sig = extract_signals(html, url, text)
    page = Page(
        url=url,
        ok=True,
        status=status,
        fetched_at=now_iso(),
        content_hash=chash,
        title=sig.get("title", ""),
        description=sig.get("description", ""),
        text=text,
        signals=sig,
        changed=changed,
    )
    cpath.write_text(json.dumps(dataclasses.asdict(page), ensure_ascii=False, indent=1))
    return page


def fetch_many(urls: list[str], paths: Paths, force: bool = False) -> list[Page]:
    urls = dedupe(urls)
    headers = {"User-Agent": UA, "Accept-Language": "en"}
    pages: list[Page] = []
    with httpx.Client(headers=headers, timeout=TIMEOUT, follow_redirects=True) as client:
        with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
            futs = {ex.submit(fetch_one, client, u, paths, force): u for u in urls}
            for f in concurrent.futures.as_completed(futs):
                try:
                    pages.append(f.result())
                except Exception as e:
                    pages.append(Page(url=futs[f], ok=False, error=str(e)))
    return pages


# Rank pages by how much GTM signal they carry, rather than hard-filtering.
# Scoring beats a whitelist: it always fills the page budget with the best
# available pages, and it catches the customer-win press releases that live
# under /blog/ and would otherwise be discarded.
URL_SCORES: list[tuple[str, int]] = [
    (r"/(pricing|plans|packages)", 100),
    (r"/(compare|comparison|vs-|-vs-|alternatives?)", 98),
    (r"/(customers?|case-stud|success-stor|clients?|testimonial)", 95),
    (r"/(products?|solutions?|platform|services|technology)", 90),
    (r"/(partners?|alliances|ecosystem|integrations?)", 86),
    # Customer wins and partnerships are announced on the blog, not the product pages.
    (r"/(blog|news|press)/.*\b(selects?|chooses?|selected|launches?|taps|deploys?|wins?|partners-with|goes-live)\b", 84),
    (r"/(why-|benefits|use-cases?|industries)", 78),
    (r"/(about|company|team|leadership)", 74),
    (r"/(whitepapers?|resources?|library|learning-center|docs?|documentation)", 62),
    (r"/(careers?|jobs)", 55),  # hiring reveals strategy before marketing does
    (r"/(blog|news|press|insights)/", 35),
]
URL_EXCLUDE = re.compile(
    r"(?i)/(privacy|impressum|legal|terms|cookie|imprint|gdpr|search|login|sign-?in|"
    r"brand-resources|sitemap|rss|feed|tag/|category/|author/)|\.(pdf|jpg|png|zip|xml)$"
)
# Employer-brand and culture posts carry no GTM signal and will otherwise
# devour the page budget, because they are the bulk of most company blogs.
URL_NOISE = re.compile(
    r"(?i)(employee-spotlight|shares?-(her|his|their)-journey|joining-|joins-(us|ng|the)|"
    r"culture|diversity|dei\b|inclusion|wellness|benefits-at|iwd|women|hybrid-remote|"
    r"offer-letter|life-at|meet-the-team|internship|onboarding|new-hire|tells-us-about)"
)
# Cap how much of the budget any one page-class can take, so a big blog can't
# crowd out the pricing, customers and partners pages.
CLASS_CAPS: list[tuple[str, float]] = [(r"/(blog|news|press|insights)/", 0.45)]
# Pages that announce a named customer or partner win.
WIN_PAGE = re.compile(
    r"(?i)/(blog|news|press)/.*\b(selects?|selected|chooses?|launches?|taps|deploys?|"
    r"wins?|partners-with|partnership|goes-live|join-forces)\b"
)


def _same_page(a: str, b: str) -> bool:
    """Scheme, `www.` and a trailing slash do not make a different page."""
    pa, pb = urlparse(a), urlparse(b)
    return (pa.netloc.lower().removeprefix("www."), pa.path.rstrip("/")) == (
        pb.netloc.lower().removeprefix("www."), pb.path.rstrip("/"))


def score_url(u: str, base: str) -> int:
    if _same_page(u, base):
        return 1000  # homepage is always the anchor
    if URL_EXCLUDE.search(u) or URL_NOISE.search(u):
        return -1
    path = urlparse(u).path.lower()
    best = 0
    for pat, sc in URL_SCORES:
        if re.search(pat, path):
            best = max(best, sc)
    # Deep paths are usually less canonical.
    return best - min(path.count("/") * 2, 10) if best else 0


def _sitemap_urls(c: httpx.Client, base: str) -> list[str]:
    locs: list[str] = []
    for sm in ("/sitemap.xml", "/sitemap_index.xml"):
        try:
            r = c.get(base + sm, follow_redirects=True)
            if r.status_code >= 400:
                continue
        except Exception:
            continue
        found = re.findall(r"<loc>\s*([^<]+?)\s*</loc>", r.text)
        # A sitemap index points at further sitemaps.
        nested = [l for l in found if l.endswith(".xml")]
        for s in nested[:5]:
            try:
                rr = c.get(s, follow_redirects=True)
                found += re.findall(r"<loc>\s*([^<]+?)\s*</loc>", rr.text)
            except Exception:
                pass
        locs += [l for l in found if not l.endswith(".xml")]
        if locs:
            break

    if not locs:  # robots.txt may point elsewhere
        try:
            r = c.get(base + "/robots.txt", follow_redirects=True)
            for s in re.findall(r"(?i)^sitemap:\s*(\S+)", r.text, re.M)[:3]:
                rr = c.get(s, follow_redirects=True)
                locs += [
                    l for l in re.findall(r"<loc>\s*([^<]+?)\s*</loc>", rr.text)
                    if not l.endswith(".xml")
                ]
        except Exception:
            pass
    return locs


def discover_urls(site: str, limit: int = 8) -> list[str]:
    """Pick the pages that actually carry GTM signal, ranked by value."""
    base = site.rstrip("/")
    locs: list[str] = []
    try:
        with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT) as c:
            locs = _sitemap_urls(c, base)
    except Exception:
        pass

    if not locs:  # no usable sitemap: fall back to conventional paths
        locs = [base] + [
            base + g
            for g in ("/pricing", "/products", "/solutions", "/customers",
                      "/about", "/about-us", "/partners", "/compare")
        ]

    # A sitemap may omit the homepage, or list it under the other `www.` spelling,
    # and the homepage is where a rival states its position. Seed it either way.
    if not any(_same_page(u, base) for u in locs):
        locs = [base] + locs
    host = urlparse(base).netloc.replace("www.", "")
    scored = [
        (score_url(u, base), u)
        for u in dedupe(locs)
        if host in urlparse(u).netloc  # stay on-site
    ]
    scored = [(s, u) for s, u in scored if s > 0]
    scored.sort(key=lambda x: (-x[0], len(x[1])))

    picked: list[str] = []
    used: dict[str, int] = {}
    for s, u in scored:
        if len(picked) >= limit:
            break
        cls = next((p for p, _ in CLASS_CAPS if re.search(p, urlparse(u).path.lower())), None)
        if cls:
            cap = max(1, int(limit * dict(CLASS_CAPS)[cls]))
            if used.get(cls, 0) >= cap:
                continue
            used[cls] = used.get(cls, 0) + 1
        picked.append(u)
    return picked if picked else [base]


# ---------------------------------------------------------------- search providers


def search_provider() -> tuple[str, str] | tuple[None, None]:
    for env, name in (
        ("EXA_API_KEY", "exa"),
        ("BRAVE_API_KEY", "brave"),
        ("SERPER_API_KEY", "serper"),
    ):
        k = os.environ.get(env)
        if k:
            return name, k
    return None, None


def web_search(query: str, n: int = 8) -> list[dict]:
    name, key = search_provider()
    if not name:
        return []
    try:
        with httpx.Client(timeout=TIMEOUT) as c:
            if name == "brave":
                r = c.get(
                    "https://api.search.brave.com/res/v1/web/search",
                    params={"q": query, "count": n},
                    headers={"X-Subscription-Token": key, "Accept": "application/json"},
                )
                r.raise_for_status()
                return [
                    {"title": w.get("title", ""), "url": w.get("url", ""),
                     "snippet": re.sub(r"<[^>]+>", "", w.get("description", ""))}
                    for w in r.json().get("web", {}).get("results", [])
                ]
            if name == "serper":
                r = c.post(
                    "https://google.serper.dev/search",
                    json={"q": query, "num": n},
                    headers={"X-API-KEY": key},
                )
                r.raise_for_status()
                return [
                    {"title": w.get("title", ""), "url": w.get("link", ""),
                     "snippet": w.get("snippet", "")}
                    for w in r.json().get("organic", [])
                ]
            if name == "exa":
                r = c.post(
                    "https://api.exa.ai/search",
                    json={"query": query, "numResults": n, "contents": {"text": False}},
                    headers={"x-api-key": key, "Content-Type": "application/json"},
                )
                r.raise_for_status()
                return [
                    {"title": w.get("title", ""), "url": w.get("url", ""),
                     "snippet": w.get("text", "") or ""}
                    for w in r.json().get("results", [])
                ]
    except Exception as e:
        eprint(f"  search '{query[:40]}...' failed: {type(e).__name__}: {e}")
    return []


# Serper's news results carry a relative date ("3 weeks ago") or, for older items, a
# calendar date ("Sep 4, 2026"). The sweep sorts candidates on ISO dates, so both are
# turned into one; anything unparseable becomes "" and sorts last rather than first.
_REL_UNITS = {"minute": 0, "hour": 0, "day": 1, "week": 7, "month": 30, "year": 365}


def news_date(raw: str) -> str:
    s = (raw or "").strip().lower()
    m = re.match(r"(\d+)\s+(minute|hour|day|week|month|year)s?\s+ago", s)
    if m:
        return (date.today() - timedelta(days=int(m.group(1)) * _REL_UNITS[m.group(2)])).isoformat()
    for fmt in ("%b %d, %Y", "%d %b %Y", "%B %d, %Y"):
        try:
            return datetime.strptime(raw.strip(), fmt).date().isoformat()
        except ValueError:
            continue
    return ""


NEWS_WINDOWS = {"d": "qdr:d", "w": "qdr:w", "m": "qdr:m", "y": "qdr:y"}


def news_search(query: str, n: int = 10, window: str = "w") -> list[dict] | None:
    """News results for one query, newest window first. Serper only: its /news endpoint is
    Google News, which indexes the trade press the forum channels never reach. Returns
    None when no SERPER_API_KEY is set, so the caller can say the channel did not run
    rather than report it quiet."""
    key = os.environ.get("SERPER_API_KEY")
    if not key:
        return None
    try:
        r = httpx.post(
            "https://google.serper.dev/news",
            json={"q": query, "num": n, "tbs": NEWS_WINDOWS.get(window, "qdr:w")},
            headers={"X-API-KEY": key}, timeout=TIMEOUT,
        )
        r.raise_for_status()
        return [
            {"title": w.get("title", ""), "url": w.get("link", ""),
             "snippet": w.get("snippet", ""), "source": w.get("source", ""),
             "date": news_date(w.get("date", ""))}
            for w in r.json().get("news", [])
        ]
    except Exception as e:
        eprint(f"  press '{query[:40]}': {type(e).__name__}: {e}")
        return []


def query_pack(f: Facts) -> list[str]:
    """Deterministic. The model should not spend tokens brainstorming these."""
    c, cat = f.company, f.category or "software"
    qs = [
        f"{c} competitors",
        f"{c} alternatives",
        f"best {cat} vendors",
        f"{cat} vendor comparison",
        f"top {cat} companies",
        f"{c} vs",
        f"{c} review",
        f"{c} pricing",
    ]
    for comp in f.competitors[:6]:
        qs.append(f"{c} vs {comp}")
        qs.append(f"{comp} alternatives")
    return dedupe(qs)


VENDOR_STOP = {
    "wikipedia", "linkedin", "crunchbase", "youtube", "facebook", "twitter", "x.com",
    "reddit", "medium", "github", "glassdoor", "indeed", "bloomberg", "reuters",
    "gartner", "forrester", "g2", "capterra", "trustradius", "getapp", "softwareadvice",
    "tracxn", "pitchbook", "cbinsights", "owler", "zoominfo", "getlatka", "apollo",
}


def domain_of(url: str) -> str:
    try:
        h = urlparse(url).netloc.lower()
        return h[4:] if h.startswith("www.") else h
    except Exception:
        return ""


def brand_of(domain: str) -> str:
    return domain.split(".")[0] if domain else ""


# ---------------------------------------------------------------- commands


def cmd_init(args, paths: Paths) -> None:
    paths.research.mkdir(parents=True, exist_ok=True)
    # A fresh clone gets company.md. An existing document under either name is kept unless
    # --force, which rewrites it under the name it already has.
    if not paths.spec_md.exists():
        paths.spec_md = paths.root / COMPANY_DOCS[0]
    if paths.spec_md.exists() and not args.force:
        die(f"{paths.spec_md} already exists (use --force to overwrite)")
    f_slug = "acme"  # the template's own frontmatter slug; `validate` follows a rename
    paths.spec_md.write_text(
        COMPANY_TEMPLATE.format(today=today(), appendices=spec_tail_pointer(f_slug, tail_subdir(paths.spec_md)))
    )
    print(f"wrote {paths.spec_md}")
    # Scaffold the append-only tail beside the spec, never inside it. A clone that starts
    # with the ledgers in the document has them back in every session's context by the
    # first harvest, which is the growth this split removed.
    tail_dir = spec_tail_dir(paths.spec_md, f_slug)
    tail_dir.mkdir(parents=True, exist_ok=True)
    for section, fn in SPEC_TAIL_SECTIONS.items():
        fp = tail_dir / fn
        if fp.exists() and not args.force:
            continue
        fp.write_text(
            spec_tail_header(section, paths.spec_md.name) + "\n" + SPEC_TAIL_SCAFFOLD[section],
            encoding="utf-8",
        )
        print(f"wrote {fp}")
    print("Fill it in, then run: gtm.py validate")


def repo_wide_citations(root: Path) -> dict[str, list[str]]:
    """Every [S#] or [A#] that resolves against the SPEC's ledgers, cited anywhere
    under root, mapped to the relative paths that cite it (mixed in one dict; filter
    by id prefix to split source citations from assumption citations). Markdown only,
    vendored/build directories skipped. This is what makes the health report's
    dangling/orphan counts repo-wide instead of spec-only -- the day-1000 report's
    own first-pass number (7 orphans) turned out to be wrong precisely because it
    only scanned the spec.

    Three exclusions, all the same underlying rule: only scan documents whose
    citations are *supposed* to resolve against company_specification.md.

    1. The wiki (research/<slug>/wiki/): its source pages carry their own local [S#]
       numbering scheme, explicitly exempt from the spec's ledger coupling -- a gated
       document cites the original source a wiki page records, never the wiki page or
       its numbering (CLAUDE.md).
    2. The engine itself (.cline/): SKILL.md files and references document the [S1]
       and [A1] syntax in their own prose. They are instructions, not company claims.
    3. Any document carrying its own ledger table. A research report with an embedded
       `## Source Ledger` numbers its sources from S1 independently of the spec, so
       its S1 and the spec's S1 are different sources with the same name. Scanning it
       here flags whichever of its IDs happen to overflow the spec's range while
       silently missing every genuine collision below that -- worse than not scanning
       it at all. Nothing is lost: `verify --file` checks those documents against
       their own ledger, which is the only check that can be correct for them.

    The spec itself is always scanned, ledger or not -- it is the document whose
    ledger everything else resolves against, and so are its split-out tail files
    (SPEC_TAIL_SECTIONS under research/<slug>/spec/). Exclusion 3 would otherwise catch
    both ledger sidecars, since each one *is* a ledger table, and the citations those
    rows carry in their own cells would stop counting: a Source Ledger row citing [S36]
    for provenance, or an Assumption Ledger row naming the [S35] that would settle it,
    resolve against the spec's ledger like every other citation in the repo. Before the
    2026-09-27 split they sat inside the always-scanned spec and were counted."""
    SKIP_DIRS = {".git", "node_modules", ".next", "dist", "build", ".cache", "wiki", ".cline"}
    spec = company_doc(root).resolve()
    spec_family = {spec} | {
        p.resolve() for name in SPEC_TAIL_SECTIONS.values()
        for p in root.glob(f"research/*/spec/{name}")
    }
    hits: dict[str, list[str]] = {}
    for path in root.rglob("*.md"):
        if any(part in SKIP_DIRS for part in path.parts) or path.name.endswith(".reader.md"):
            continue  # a generated reader copy cites nothing; render-refs consumed the tags
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        if path.resolve() not in spec_family and (
            extract_ledger(text) or extract_assumption_ledger(text)
        ):
            continue  # resolves against its own ledger; verify --file owns it
        for sid in set(re.findall(r"\[([SA]\d+)\]", text)):
            hits.setdefault(sid, []).append(str(path.relative_to(root)))
    return hits


def parse_iso_date(s: str) -> "date | None":
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", s)
    if not m:
        return None
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


STALE_LEDGER_DAYS = 365  # a cited row retrieved longer ago than this warns in the health report
STALE_ASSUMPTION_DAYS = 180  # an assumption not renewed in this long is due for a revisit
COMPANY_WORD_BUDGET = 6000  # day-1000 plan step 6: past this many PROSE words (tables, fenced
                          # code, URLs and [S#]/[A#]/[Inferred]/[Assumption] tags excluded --
                          # see prose_words), `verify` fails the living spec: a size of
                          # argument a human can no longer debate with the user in one
                          # sitting. Ledgers and logs are managed by row windows and
                          # staleness instead, so harvesting a new source never forces an
                          # analysis cut. Trim prose into research/<slug>/wiki/ or the
                          # archive, don't just grow.
# Per-section caps, keyed by section as a string. The global budget above says a file is
# over and never where; these say where. They are advisory for the same reason the global
# one is. The fix for an overage is never to shave words: it is to demote a decision record
# to `background` (`gtm.py records --demote <id>`), which takes it out of the render and
# keeps it on disk.
#
# strategy.md's were set 2026-09-21 and sum to its global budget.
# Section 8 kept its 350 when it became Buyers on 2026-10-17: the profiles are tables, which
# prose_words does not count, so the cap bounds only the prose around them.
# Section 10, Strategies, arrived with the skill on 2026-11-03 and got no cap, so
# `records --new --section 10` refused and the first play's record was written by hand. Its
# plays are table blocks, so like section 8 its cap bounds only the prose around them: 150, the
# floor the brand caps use, and the global budget rose by the same 150 so the sum still holds.
#
# 2026-11-09: strategy.md left the records tier, and these caps went with it. A strategy session
# now edits the document in place and git keeps the history, because 111 records and a capped
# render had turned the strategy into a log of past sessions that nothing re-analysed. The
# records already written are frozen under research/<slug>/strategy/archive/. The word budget
# below still warns on the whole document.
# brand-contract.md's and operating-plan.md's were set 2026-09-27, when the caps mechanism
# was extended to them. Basis: each section's prose count that day rounded up to the next 50,
# with a floor of 150 so a section can gain a paragraph of explanation without a warning.
# That is deliberately not a judgment about the right length -- nobody has one yet. It is a
# ratchet: the documents stop growing from here, and a section that needs more room says so
# out loud by raising its own cap in a commit rather than drifting.
#
# §5.8's first number here was 770 and its cap 800, both wrong: the count had swallowed all of
# `# 8. Open decisions`, because the section splitter closed a section only at the next `## `
# and Open decisions was the file's last heading. `record_word_breakdown` closes at either
# level, which put the measured figure at 507, and the cap follows it. A cap set on the wrong
# text is worse than no cap: it would have pointed a session at the texture decisions to make
# room for growth in the open questions list.
BRAND_SECTION_CAPS = {"2.1": 200, "2.2": 350, "2.3": 450, "2.4": 150,
                      "5.1": 150, "5.2": 400, "5.3": 300, "5.4": 250,
                      "5.5": 200, "5.6": 150, "5.7": 250, "5.8": 550}
# The operating plan left the records tier on 2026-11-22, when it became
# research/<slug>/campaigns/plan.md and its decision records one campaigns/decision-log.md.
# Measured 2026-09-27 on one company's documents, and it decides what a cap can do: there,
# operating-plan.md held 1,407 prose words against 2,039 table words, and strategy.md 3,636
# against 5,503. A prose cap cannot see a table, by design (`prose_words`), so wherever that
# ratio holds it bounds the argument and not the bulk. The append-only table is bounded the way the spec's tail is:
# the Amendment Log gets a row window, and `verify` says when it is over.
AMENDMENT_LOG_WINDOW = 12  # same window as Review History, for the same reason
STRATEGY_RECORD_STATUSES = ("active", "background", "superseded")


@dataclasses.dataclass(frozen=True)
class RecordDoc:
    """One document that renders from decision records. The middle memory tier: a section
    of the document holds the decision as the reader needs it, the record beside it holds
    the reasoning, and only `active` records are rendered. A session loads the records of
    the one section it is discussing instead of the whole history.

    Generalised from strategy.md on 2026-09-27. strategy.md left the tier on 2026-11-09 and
    was folded into company.md in the 2026-11 areas refactor."""

    key: str            # the --doc value
    label: str          # how messages name the document
    doc_rel: str        # path from the repo root; {slug} substituted
    records_rel: str    # records directory from the repo root; {slug} substituted
    caps: dict[str, int]
    section_re: str | None  # group 1 is the section key; None means slug the heading


RECORD_DOCS: dict[str, RecordDoc] = {
    "brand": RecordDoc("brand", "brand-contract.md",
                       "research/{slug}/brand-kit/brand-contract.md",
                       "research/{slug}/brand-kit/decisions",
                       BRAND_SECTION_CAPS, r"\s*(\d+\.\d+)"),
}


def heading_slug(head: str) -> str:
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", head.strip().lower())).strip("-")


def record_section_key(cfg: RecordDoc, head: str) -> str | None:
    """The section key a `##` heading maps to, in that document's own scheme."""
    if cfg.section_re is None:
        return heading_slug(head) or None
    m = re.match(cfg.section_re, head)
    return m.group(1) if m else None


def record_doc_path(cfg: RecordDoc, paths: "Paths") -> Path:
    return paths.root / cfg.doc_rel.format(slug=paths.slug)


def records_dir(cfg: RecordDoc, paths: "Paths") -> Path:
    return paths.root / cfg.records_rel.format(slug=paths.slug)


def load_records(cfg: RecordDoc, paths: "Paths") -> list[dict]:
    """One dict per decision record: frontmatter fields plus `body` and `file`.

    A record is immutable once written. A changed decision is a new record whose
    `supersedes:` names the old id, and the old one flips to `superseded`. The
    directory may grow without limit: only `active` records are rendered into the
    document, and a session loads only the records of the item it is discussing.

    `section` is normalised to a string. YAML reads an unquoted `2.3` as a float, and
    would read `2.10` as 2.1, which is why `--new` always quotes it."""
    out: list[dict] = []
    d = records_dir(cfg, paths)
    if not d.is_dir():
        return out
    for fp in sorted(d.glob("*.md")):
        if fp.name == "README.md":
            continue
        raw = fp.read_text(encoding="utf-8")
        m = re.match(r"^---\n(.*?)\n---\n?(.*)$", raw, re.S)
        if not m:
            continue
        fm = yaml.safe_load(m.group(1)) or {}
        fm.setdefault("id", fp.stem)
        if fm.get("section") is not None:
            fm["section"] = str(fm["section"])
        fm["body"] = m.group(2)
        fm["file"] = str(fp)
        out.append(fm)
    return out


def set_record_status(fp: Path, status: str) -> None:
    """Rewrite `status:` inside the frontmatter block only. The first `status:` anywhere in
    the file is not the same thing: a record's body quotes the field when it explains what
    it replaced."""
    raw = fp.read_text(encoding="utf-8")
    m = re.match(r"^(---\n)(.*?)(\n---)", raw, re.S)
    if not m:
        die(f"{fp} has no YAML frontmatter")
    fm_text = m.group(2)
    if re.search(r"^status:", fm_text, re.M):
        fm_text = re.sub(r"^status:.*$", f"status: {status}", fm_text, count=1, flags=re.M)
    else:
        fm_text = fm_text.rstrip() + f"\nstatus: {status}"
    fp.write_text(raw[: m.start(2)] + fm_text + raw[m.end(2) :], encoding="utf-8")


LAST_REVIEWED_STALE_DAYS = 120  # roughly a quarter with slack, matching the cadence
                                  # company-spec's own SKILL.md describes (weekly early on,
                                  # quarterly once the category settles)
REVIEW_HISTORY_WINDOW = 12  # day-1000 plan step 7: past this many rows, Review History
                              # should be windowed with older rows archived -- flagged in
                              # the health report, actually moved by `gtm.py migrate` (step 10)
MIGRATE_POLICY_VERSION = 3  # bumped whenever `gtm.py migrate` gains a new mechanical step;
                              # frontmatter `policy_version` stores what a spec has already had
                              # applied, so a second `migrate --apply` on an already-current spec
                              # is a no-op -- the idempotency the plan calls for.
                              # v3: strategy.md Decision Log windowing to
                              # research/<slug>/strategy/decision-log-archive.md. That step was
                              # RETIRED on 2026-09-14 with the log itself, so v3 stays the
                              # current version: a removed step needs no retro-application.
RETENTION_GRACE_DAYS = 30  # `migrate` grants this many days of warning-only retention checks
                             # to a spec that would otherwise fail `verify` the moment the
                             # day-1000 gates land on an existing, unreviewed company clone --
                             # a merge day without this is an outage for every clone that upgrades.


def section_body_lines(sections: list[tuple[str, str]], name_fragment: str) -> list[str]:
    for head, text in sections:
        if name_fragment.lower() in head.lower():
            return [ln for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    return []


def is_table_sep(s: str) -> bool:
    """True only for a full markdown separator line (every cell dashes and colons).

    Matching on the first cell alone is not enough: an archival pointer row whose
    first cell is `--` looks like a separator from the left, which once made
    parse_table hand back the pointer as the separator, silently no-op the table
    rewrite, and duplicate the archive on every re-run.
    """
    return bool(re.fullmatch(r"\|(?:\s*:?-+:?\s*\|)+", s.strip()))


def is_migrate_pointer_row(s: str) -> bool:
    """True for the bookkeeping row migrate leaves behind after archiving.

    It records where the older rows went. It is not a decision or a review, so it
    never consumes a slot in a retention window.
    """
    t = s.strip()
    return "| migrate |" in t and "older row(s) ->" in t


def data_rows(rows: list[str]) -> list[str]:
    """The rows that count against a retention window: everything parse_table
    found except migrate's own bookkeeping pointer, which records where the
    archived rows went and must not push a real row out of the window."""
    return [r for r in rows if not is_migrate_pointer_row(r)]


def parse_table(text: str) -> tuple[str, str, list[str]]:
    """Split a section's body into (header line, separator line, data rows),
    skipping any non-table lines. Mirrors count_table_rows's row-detection so the
    two never disagree about what counts as a row."""
    header = ""
    sep = ""
    rows: list[str] = []
    for ln in text.splitlines():
        s = ln.strip()
        if not s.startswith("|"):
            continue
        if is_table_sep(s):
            sep = ln
            continue
        if not header:
            header = ln
            continue
        rows.append(ln)
    return header, sep, rows


def count_table_rows(text: str) -> int:
    n = 0
    for ln in text.splitlines():
        s = ln.strip()
        if not s.startswith("|"):
            continue
        if is_table_sep(s):  # separator row
            continue
        if s.lower().startswith("| date") or s.lower().startswith("| id"):  # header row
            continue
        if is_migrate_pointer_row(s):  # bookkeeping, not a windowed row
            continue
        n += 1
    return n


def prose_word_text(doc: str) -> str:
    """Reduce a markdown document to the text the retention budget counts: prose only.

    The budget exists to keep the *argument* a size a human can debate with the
    user in one sitting. Frontmatter, fenced code, tables, URLs and evidence
    tags are structure or citation machinery, not argument -- none of them count,
    so a growing Source Ledger never forces an analysis cut. Headings and list
    text DO count: they are prose the session debates."""
    doc = re.sub(r"^---\n.*?\n---\n?", "", doc, count=1, flags=re.S)
    doc = re.sub(r"```.*?```", "", doc, flags=re.S)
    kept = [ln for ln in doc.splitlines() if not ln.strip().startswith("|")]
    text = "\n".join(kept)
    text = re.sub(r"https?://\S+", " ", text)
    text = re.sub(r"\[(?:S\d+|A\d+|Inferred|Assumption)\]", " ", text)
    return text


def prose_words(doc: str) -> int:
    return len(prose_word_text(doc).split())


def section_word_breakdown(doc: str) -> list[tuple[str, int, int]]:
    """Per level-2 section: (heading, prose words, table words). The sighted-trim
    map: an over-budget session reads this instead of shaving blind. Preamble
    before the first '##' is reported as '(preamble)'."""
    body = re.sub(r"^---\n.*?\n---\n?", "", doc, count=1, flags=re.S)
    if body.lstrip("\n").startswith("## "):
        pre, rest = "", body.lstrip("\n")
    else:
        pre, _, rest = body.partition("\n## ")
    out: list[tuple[str, int, int]] = []
    if pre.strip():
        out.append(("(preamble)", prose_words(pre), 0))
    for head, text in split_sections(("## " + rest) if rest else ""):
        table = sum(len(ln.split()) for ln in text.splitlines() if ln.strip().startswith("|"))
        out.append((head, prose_words(head + "\n" + text), table))
    return out


def record_word_breakdown(doc: str) -> list[tuple[str, int, int]]:
    """Per heading at level 1 or 2: (heading, prose words, table words).

    The same shape as `section_word_breakdown` with one difference that decides whether a cap
    means anything: a section closes at the next heading of *either* level. `brand-contract.md`
    groups its `## 2.1`-`## 5.8` sections under three `# ` parts, and `# 8. Open decisions` is
    the last thing in the file, so splitting on `## ` alone folded every open decision into
    §5.8's count. In the instance that found this, that read 770 words where the next largest
    capped section held 409. A cap set on that number would have told a session to demote a
    texture decision because the open questions list grew, which is the opposite of what the
    mechanism is for. Found 2026-09-27, before any cap had fired.

    `section_word_breakdown` keeps its own behaviour, because the spec and `strategy.md` carry
    no mid-document `# ` heading and `validate`'s trim map reads it.
    """
    body = re.sub(r"^---\n.*?\n---\n?", "", doc, count=1, flags=re.S)
    chunks: list[tuple[str, list[str]]] = [("(preamble)", [])]
    for ln in body.splitlines():
        if ln.startswith("## "):
            chunks.append((ln[3:].strip(), []))
        elif ln.startswith("# "):
            chunks.append((ln[2:].strip(), []))
        else:
            chunks[-1][1].append(ln)
    out: list[tuple[str, int, int]] = []
    for head, lines in chunks:
        text = "\n".join(lines)
        if head == "(preamble)" and not text.strip():
            continue
        table = sum(len(l.split()) for l in lines if l.strip().startswith("|"))
        out.append((head, prose_words(head + "\n" + text), table))
    return out


def cmd_validate(args, paths: Paths) -> None:
    f = parse_spec_md(paths.spec_md)
    # Bootstrap step 3 runs right after the user fills in the frontmatter, so this is where
    # a slug rename catches up with the tail `init` scaffolded under the template's slug.
    moved = relocate_spec_tail(paths.spec_md, f.slug)
    if moved:
        for line in moved:
            print(line)
        f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()

    gaps: list[str] = []
    if not f.company:
        gaps.append("company name (frontmatter `company:`)")
    if not f.website:
        gaps.append("website URL (frontmatter `website:`)")
    if not f.category:
        gaps.append("category — without it, competitor discovery queries are weak")
    if len(f.competitors) < 3:
        gaps.append(f"competitive seed list is thin ({len(f.competitors)} found) — `discover` will have less to anchor on")
    if not f.sources:
        gaps.append("Source Ledger is empty — every claim will be treated as an assumption")

    body_low = f.body.lower()
    if (
        "[assumption]" not in body_low
        and "[inferred]" not in body_low
        and not re.search(r"\[a\d+\]", body_low)
    ):
        gaps.append("no [Inferred]/[Assumption]/[A#] tags — is every claim really sourced?")

    (paths.work / "facts.json").write_text(json.dumps(f.to_json(), indent=2))

    print(f"company:     {f.company}")
    print(f"slug:        {f.slug}")
    print(f"website:     {f.website}")
    print(f"category:    {f.category or '(missing)'}")
    print(f"competitors: {len(f.competitors)} seeded — {', '.join(f.competitors[:10]) or '(none)'}")
    print(f"sources:     {len(f.sources)} in ledger")
    if gaps:
        print("\ngaps to fix (each one degrades the report):")
        for g in gaps:
            print(f"  - {g}")
    else:
        print("\nno gaps found.")
    print(f"\nfacts -> {paths.work / 'facts.json'}")

    # --- health report (day-1000 plan step 4) ---------------------------------
    # An agent asked "has this document bloated?" will say no. These numbers end
    # the argument the same way the harvest digest ended "is this fact real?".
    # The tail is joined back on for the section counts below (Quarantine lines, Review
    # History and Decision Log rows): those numbers are about the record, wherever it
    # lives. The word budget and the per-section breakdown stay on the document alone,
    # which is what a human debates.
    sections = split_sections(f.body + ("\n\n" + f.tail if f.tail else ""))
    total_words = prose_words(f.body)
    breakdown = section_word_breakdown(f.body)

    cited_map = repo_wide_citations(paths.root)
    ledger_ids = {s["id"] for s in f.sources}
    cited_ids = set(cited_map.keys())
    cited_source_ids = {i for i in cited_ids if i.startswith("S")}
    cited_assumption_ids = {i for i in cited_ids if i.startswith("A")}
    dangling = sorted(cited_source_ids - ledger_ids)
    orphans = sorted(ledger_ids - cited_source_ids)

    assumption_ledger_ids = {a["id"] for a in f.assumptions}
    dangling_a = sorted(cited_assumption_ids - assumption_ledger_ids)
    orphans_a = sorted(assumption_ledger_ids - cited_assumption_ids)

    dated_rows = [(s["id"], parse_iso_date(s.get("retrieved", ""))) for s in f.sources]
    dated_rows = [(i, d) for i, d in dated_rows if d]
    today_d = date.today()
    stale_rows = [i for i, d in dated_rows if (today_d - d).days > STALE_LEDGER_DAYS]
    oldest_retrieved = min(dated_rows, key=lambda t: t[1]) if dated_rows else None

    dated_a_rows = [
        (a["id"], parse_iso_date(a.get("renewed") or a.get("logged", "")))
        for a in f.assumptions
    ]
    dated_a_rows = [(i, d) for i, d in dated_a_rows if d]
    due_renewal = [i for i, d in dated_a_rows if (today_d - d).days > STALE_ASSUMPTION_DAYS]
    unlogged_assumptions = [a["id"] for a in f.assumptions if not a.get("logged", "").strip()]

    assumption_count = len(re.findall(r"\[Assumption\]", f.body))
    inferred_count = len(re.findall(r"\[Inferred\]", f.body))

    open_q_lines = section_body_lines(sections, "open questions")
    quarantine_lines = section_body_lines(sections, "quarantine")
    review_rows = 0
    for head, text in sections:
        if "review history" in head.lower():
            review_rows = count_table_rows(text)

    print("\n--- health report ---")
    print(f"spec prose words:    {total_words} (budget {COMPANY_WORD_BUDGET}; tables, URLs and"
          f" citation tags excluded)")
    for head, prose, table in breakdown:
        print(f"  {head}: {prose} prose + {table} table")
    print(f"ledger rows:         {len(f.sources)}")
    print(f"cited repo-wide:     {len(cited_ids)} distinct [S#] ids across "
          f"{len(set(p for ps in cited_map.values() for p in ps))} files")
    print(f"orphan ledger rows:  {len(orphans)}"
          + (f" — {', '.join(orphans)}" if orphans else " (none cited nowhere)"))
    print(f"dangling citations:  {len(dangling)}"
          + (f" — {', '.join(dangling)} (resolve to no ledger row, anywhere)" if dangling else " (none)"))
    if oldest_retrieved:
        oid, odate = oldest_retrieved
        print(f"oldest Retrieved:    {oid} @ {odate.isoformat()} "
              f"({(today_d - odate).days} days ago)")
    print(f"stale ledger rows:   {len(stale_rows)} past {STALE_LEDGER_DAYS} days"
          + (f" — {', '.join(stale_rows)}" if stale_rows else ""))
    print(f"Assumption Ledger:   {len(f.assumptions)} rows")
    print(f"orphan A-rows:       {len(orphans_a)}"
          + (f" — {', '.join(orphans_a)}" if orphans_a else " (none cited nowhere)"))
    print(f"dangling [A#]:       {len(dangling_a)}"
          + (f" — {', '.join(dangling_a)} (resolve to no Assumption Ledger row)" if dangling_a else " (none)"))
    print(f"due for renewal:     {len(due_renewal)} past {STALE_ASSUMPTION_DAYS} days since logged/renewed"
          + (f" — {', '.join(due_renewal)}" if due_renewal else ""))
    if unlogged_assumptions:
        print(f"unlogged (no date):  {len(unlogged_assumptions)} — {', '.join(unlogged_assumptions)}")
    print(f"[Assumption] tags:   {assumption_count} (bare, untracked — prefer [A#] for anything worth revisiting)")
    print(f"[Inferred] tags:     {inferred_count}")
    print(f"Open Questions:      {len(open_q_lines)} lines")
    print(f"Quarantine:          {len(quarantine_lines)} lines")
    print(f"Review History rows: {review_rows}"
          + (f" — over the {REVIEW_HISTORY_WINDOW}-row window, archive older rows "
             f"(gtm.py migrate)" if review_rows > REVIEW_HISTORY_WINDOW else ""))
    decision_rows = 0
    for head, text in sections:
        if "decision log" in head.lower():
            decision_rows = count_table_rows(text)
    print(f"Decision Log rows:   {decision_rows}")

    last_reviewed_date = parse_iso_date(f.last_reviewed)
    last_reviewed_days = (today_d - last_reviewed_date).days if last_reviewed_date else None
    if last_reviewed_days is not None:
        print(f"last_reviewed:       {last_reviewed_days} days ago"
              + (f" — over the {LAST_REVIEWED_STALE_DAYS}-day budget" if last_reviewed_days > LAST_REVIEWED_STALE_DAYS else ""))
    else:
        print("last_reviewed:       (missing or unparseable)")

    # Machine-readable sidecar (day-1000 plan step 8): the control panel's importer
    # reads this to route spec decay into spec.* metrics/KPIs, the same way it reads
    # citation-report.json for geo.* -- a regenerable work/ intermediate, not a
    # hand-authored artifact, refreshed by re-running `validate`.
    health = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "word_count": total_words,  # prose measure: tables, URLs and citation tags excluded
        "word_budget": COMPANY_WORD_BUDGET,
        "table_words": sum(t for _, _, t in breakdown),
        "section_breakdown": [
            {"section": h, "prose": p, "table": t} for h, p, t in breakdown
        ],
        "ledger_rows": len(f.sources),
        "cited_repo_wide": len(cited_ids),
        "orphan_source_rows": len(orphans),
        "dangling_source_citations": len(dangling),
        "stale_ledger_rows": len(stale_rows),
        "assumption_rows": len(f.assumptions),
        "orphan_assumption_rows": len(orphans_a),
        "dangling_assumption_citations": len(dangling_a),
        "assumptions_due_renewal": len(due_renewal),
        "assumption_renewal_budget_days": STALE_ASSUMPTION_DAYS,
        "review_history_rows": review_rows,
        "review_history_window": REVIEW_HISTORY_WINDOW,
        "decision_log_rows": decision_rows,
        "last_reviewed_days": last_reviewed_days,
        "last_reviewed_budget_days": LAST_REVIEWED_STALE_DAYS,
    }
    (paths.work / "spec-health.json").write_text(json.dumps(health, indent=2, default=str))
    print(f"\nhealth -> {paths.work / 'spec-health.json'}")


def section_key(head: str) -> str:
    """A `##` heading as its title alone, lower-cased: `8. Buyers` and `Buyers` are both
    `buyers`. Parsers find a section by this, never by its number, so renumbering a document
    cannot point a check at the wrong section or at none."""
    return re.sub(r"^\d+\.\s*", "", head).strip().lower()


def find_section(body: str, title: str) -> str | None:
    """The text of the first `##` section whose title is `title`, number ignored."""
    want = section_key(title)
    for head, text in split_sections(body):
        if section_key(head) == want:
            return text
    return None


def split_sections(body: str) -> list[tuple[str, str]]:
    """Split body text on level-2 ('## ') headings only, so a '### Competitor Seed
    List' subsection stays attached to its parent rather than becoming its own
    entry. Frontmatter must already be stripped."""
    sections: list[tuple[str, str]] = []
    head: str | None = None
    lines: list[str] = []
    for ln in body.splitlines():
        if ln.startswith("## "):
            if head is not None:
                sections.append((head, "\n".join(lines)))
            head = ln[3:].strip()
            lines = []
        else:
            lines.append(ln)
    if head is not None:
        sections.append((head, "\n".join(lines)))
    return sections


def strip_frontmatter(raw: str) -> str:
    if raw.startswith("---"):
        end = raw.find("\n---", 3)
        if end != -1:
            return raw[end + 4 :]
    return raw


def cmd_records(args, paths: Paths) -> None:
    """The middle memory tier: list a document's sections against their caps, load one
    section's records, create a record, demote one out of the render or promote it back."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    if args.doc is None:
        print("company.md is not in the records tier: edit it in place, run verify, and commit "
              "with the user's words in the message, so git is its history. The old strategy "
              "records are frozen under research/<slug>/company/archive/. "
              "`records --doc brand` still works.")
        return
    cfg = RECORD_DOCS[args.doc]
    records = load_records(cfg, paths)
    by_id = {r["id"]: r for r in records}
    rdir = records_dir(cfg, paths)

    if args.new:
        if args.section is None:
            die("--new needs --section (the section key the record renders into)")
        if args.section not in cfg.caps:
            die(f"--section {args.section} is not a section of {cfg.label}. "
                f"Known: {', '.join(cfg.caps)}")
        if args.new in by_id:
            die(f"{args.new} already exists: {by_id[args.new]['file']}. A record is immutable "
                f"-- write a new one with --supersedes {args.new}")
        if args.supersedes and args.supersedes not in by_id:
            die(f"--supersedes {args.supersedes} names no record in {rdir}")
        body = sys.stdin.read().strip()
        if not body:
            die("--new reads the record body from stdin, and stdin was empty")
        rdir.mkdir(parents=True, exist_ok=True)
        fp = rdir / f"{args.new}.md"
        # Every value quoted: YAML reads an unquoted 2.3 as a float and 2.10 as 2.1.
        fp.write_text(
            "---\n"
            f"id: {args.new}\n"
            f'section: "{args.section}"\n'
            "status: active\n"
            + (f"supersedes: {args.supersedes}\n" if args.supersedes else "supersedes:\n")
            + f"date: {today()}\n"
            f'anchor: "{(args.anchor or '').replace(chr(34), chr(39))}"\n'
            "---\n" + body + "\n",
            encoding="utf-8",
        )
        print(f"wrote {fp}")
        if args.supersedes:
            set_record_status(Path(by_id[args.supersedes]["file"]), "superseded")
            print(f"{args.supersedes} -> superseded (a record is immutable; the new one replaces it)")
        if not args.anchor:
            print("! no --anchor: verify cannot tell whether this record is rendered. "
                  "Add one naming the phrase it renders as.")
        print(f"Render it into {cfg.label}, then run: uv run $G verify --file {cfg.doc_rel.format(slug=paths.slug)}")
        return

    for flag, status, verb in (("demote", "background", "out of the render"),
                               ("promote", "active", "back into the render")):
        rid = getattr(args, flag, None)
        if not rid:
            continue
        r = by_id.get(rid)
        if not r:
            die(f"no decision record {rid} in {rdir}")
        if str(r.get("status", "active")) == "superseded":
            die(f"{rid} is superseded: a replaced decision does not come back. Write a new "
                f"record whose supersedes: names the one that replaced it")
        set_record_status(Path(r["file"]), status)
        print(f"{rid} -> {status}")
        anchor = str(r.get("anchor", "")).strip()
        if status == "background":
            print(f"Now remove it from {cfg.label}"
                  + (f': its anchor is "{anchor}"' if anchor else "")
                  + ", then run verify. The record stays on disk and `--section "
                  f"{r.get('section')}` still loads it.")
        else:
            print(f"Now render it back into {cfg.label}"
                  + (f': its anchor is "{anchor}"' if anchor else "") + ", then run verify.")
        return

    if args.section is not None:
        # Recall: what a session loads when it opens an agenda item on this section.
        wanted = [r for r in records if r.get("section") == args.section
                  and r.get("status", "active") == "active"]
        for r in wanted:
            print(f"### {r['id']} (active)\n{r['body'].strip()}\n")
            prev = by_id.get(str(r.get("supersedes", "")))
            if prev:
                print(f"#### it replaced {prev['id']}\n{prev['body'].strip()}\n")
        if not wanted:
            print(f"no active records for section {args.section} of {cfg.label}")
        return

    dpath = record_doc_path(cfg, paths)
    words: dict[str, int] = {}
    tables: dict[str, int] = {}
    unknown: list[str] = []
    if dpath.exists():
        for head, w, tbl in record_word_breakdown(dpath.read_text(encoding="utf-8")):
            k = record_section_key(cfg, head)
            if head == "(preamble)":
                continue
            # A heading with no cap is the gap the caps cannot see, and until 2026-09-27 it was
            # invisible: the key was dropped and nothing said so. In the instance that found
            # this, `brand-contract.md`'s `# 8. Open decisions` and `# 2. Voice` match no dotted
            # section number, so 262 prose words sat outside every cap with nothing reporting
            # it. It also decides whether these caps mean anything in a clone: the keys came
            # from one company's headings, and a contract that numbers its sections differently
            # would match none of them and report 0 over cap forever.
            if k is None or k not in cfg.caps:
                unknown.append((head, w, tbl))
                continue
            words[k] = words.get(k, 0) + w
            tables[k] = tables.get(k, 0) + tbl
    else:
        print(f"! {dpath} does not exist yet; caps are reported against 0 words")

    print(f"{len(records)} decision record(s) in {rdir}")
    print(f"{cfg.label}: prose words / cap, then the record counts\n")
    over = 0
    for k in cfg.caps:
        cap = cfg.caps[k]
        act = [r for r in records if r.get("section") == k and r.get("status", "active") == "active"]
        bg = [r for r in records if r.get("section") == k and r.get("status") == "background"]
        sup = [r for r in records if r.get("section") == k and r.get("status") == "superseded"]
        w = words.get(k, 0)
        mark = ""
        if w > cap:
            over += 1
            mark = f"  OVER by {w - cap}"
        # A section whose growth is table rows cannot be bound by a prose cap. Say so here
        # rather than leaving a session to wonder why a cap never moves.
        tbl = tables.get(k, 0)
        note = f"  ({tbl} table words: a prose cap cannot bind these)" if tbl > w else ""
        print(f"  section {k}: {w}/{cap} words, {len(act)} active, {len(bg)} background, "
              f"{len(sup)} superseded{mark}{note}")
    print(f"\n{over} section(s) over cap.")
    if unknown:
        print("\nno cap watches these headings, so nothing reports their growth:")
        for head, w, tbl in unknown:
            extra = f" + {tbl} table" if tbl else ""
            print(f"  {head}: {w} prose{extra} words")
        print("  Either the heading was renamed since the caps were set, or the caps were set on\n"
              "  another document's numbering. Add a cap in a commit, or accept the gap knowingly.")
    print(f"\nLoad one section's records: gtm.py records --doc {cfg.key} --section {next(iter(cfg.caps))}")
    print(f"Demote to make room:        gtm.py records --doc {cfg.key} --demote <id>")
    print(f"Write a new record:         gtm.py records --doc {cfg.key} --new <id> "
          f"--section <key> --anchor \"<phrase>\" < body.md")


def cmd_spec(args, paths: Paths) -> None:
    """Print exact `##` sections instead of the whole document (day-1000 plan
    step 3): a skill that only needs the message house or the ICP sections asks
    for them by number or name fragment, instead of holding the full spec in
    context every session."""
    target = Path(args.file) if args.file else paths.spec_md
    if not target.exists():
        die(f"{target} not found.")
    raw = target.read_text(encoding="utf-8")
    # 216 bytes on this company's spec, and it carries the slug every output path is keyed on.
    # Added 2026-09-27: once `geo-audit` and `wiki` stopped reading the spec whole, they lost the
    # slug with it, and a skill grepping its own frontmatter line is a second reader of the same
    # format. Off by default so the existing callers' byte counts do not move.
    if getattr(args, "frontmatter", False):
        m = re.match(r"^---\n.*?\n---\n", raw, re.S)
        if m:
            print(m.group(0).rstrip())
            print()
    body = strip_frontmatter(raw)
    if paths.spec_md.exists() and target.resolve() == paths.spec_md.resolve():
        # The append-only tail lives beside the spec, so asking for it by name still works.
        # This is how a session that genuinely needs a ledger gets one, and pays for it then:
        tail = read_spec_tail(paths.spec_md, parse_spec_md(paths.spec_md).slug)
        if tail:
            body = body.rstrip() + "\n\n" + tail + "\n"
    sections = split_sections(body)

    if not args.sections:
        print(f"{len(sections)} sections in {target}:")
        for i, (head, _) in enumerate(sections, start=1):
            print(f"  {i}. {head}")
        print("\nPrint specific sections: gtm.py spec --file <path> --sections 1 2 6")
        print("Or by name fragment (case-insensitive substring): "
              "gtm.py spec --sections 'message house' ledger")
        return

    wanted = [str(s).lower() for s in args.sections]
    printed = 0
    for i, (head, text) in enumerate(sections, start=1):
        if str(i) in wanted or any(w in head.lower() for w in wanted):
            print(f"## {head}")
            print(text.strip())
            print()
            printed += 1
    if printed == 0:
        die(f"no section matched {args.sections} in {target}. "
            f"Run `gtm.py spec --file {target}` with no --sections to list them.")


# ---------------------------------------------------------------- ledger-add

# The two evidence ledgers are shared registers, not documents one skill owns. Any skill
# writing a gated document appends the row it needs and cites it in the same session;
# `company-spec` owns the spec's analysis and the ledgers' hygiene (retire, re-fetch, tier
# disputes). Added 2026-10-15: before this, a strategy session that met a new source in the
# wiki copied the URL, tier and date by hand, guessed the next S#, or deferred the row to a
# company-spec session and left the evidence uncited. That is bulk bookkeeping, and it belongs
# here rather than in a model's context.

LEDGER_TIER_KIND = {"A": "primary", "B": "reputable secondary", "C": "aggregator estimate"}
_TRACKING_PARAM = re.compile(r"^(utm_|fbclid$|gclid$|ref$|ref_src$)")


def ledger_url_key(url: str) -> str:
    """Normalise a URL for dedupe: host without www, no fragment, no tracking parameters,
    no trailing slash. Two spellings of one page must find one row."""
    u = urlparse(url.strip().strip("<>"))
    host = u.netloc.lower()
    host = host[4:] if host.startswith("www.") else host
    query = "&".join(q for q in u.query.split("&")
                     if q and not _TRACKING_PARAM.match(q.split("=", 1)[0].lower()))
    path = u.path.rstrip("/")
    return f"{host}{path}" + (f"?{query}" if query else "")


def _ledger_cell(s: str) -> str:
    return re.sub(r"\s+", " ", str(s)).replace("|", "/").strip()


def _append_ledger_row(fp: Path, row: str, id_prefix: str) -> None:
    """Insert `row` after the last `| <prefix>N |` row in the sidecar's table. A scaffold
    placeholder (`| S1 | | | | |`, nothing filled in) is replaced rather than kept."""
    text = fp.read_text(encoding="utf-8")
    lines = text.splitlines()
    placeholder = re.compile(rf"^\|\s*{id_prefix}1\s*(\|\s*)+$")
    for i, ln in enumerate(lines):
        if placeholder.match(ln.strip()):
            lines[i] = row
            break
    else:
        last = max((i for i, ln in enumerate(lines)
                    if re.match(rf"^\|\s*{id_prefix}\d+\s*\|", ln)), default=None)
        if last is None:
            sep = max((i for i, ln in enumerate(lines) if re.match(r"^\|\s*-{3}", ln)),
                      default=None)
            if sep is None:
                die(f"{fp} has no ledger table to append to. Run `gtm.py migrate --apply`.")
            last = sep
        lines.insert(last + 1, row)
    fp.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _next_ledger_id(rows: list[dict], fp: Path, id_prefix: str) -> str:
    # A scaffold's empty first row is replaced in place, so a fresh ledger starts at 1.
    if not rows:
        return f"{id_prefix}1"
    # Count every ID in the sidecar too, filled or not, so a half-written row is never reused.
    nums = [int(r["id"][1:]) for r in rows]
    nums += [int(n) for n in re.findall(rf"^\|\s*{id_prefix}(\d+)\s*\|",
                                        fp.read_text(encoding="utf-8"), re.M)]
    return f"{id_prefix}{max(nums) + 1}"


def cmd_ledger_add(args, paths: Paths) -> None:
    """Append one row to the spec's Source Ledger or Assumption Ledger and print its ID.
    Dedupes sources by normalised URL, so running it twice returns the existing row."""
    f = parse_spec_md(paths.spec_md)
    # Its one fetch can land in the blocked queue, which lives under the company's slug.
    paths.slug = f.slug

    if args.assumption:
        if not args.validation:
            die("--assumption needs --validation: the cheapest test that would settle it.")
        fp = spec_tail_path(paths.spec_md, f.slug, "Assumption Ledger")
        if not fp.is_file():
            die(f"{fp} not found. Run `gtm.py migrate --apply` to split the ledgers out.")
        claim = _ledger_cell(args.assumption)
        for r in f.assumptions:
            if r["assumption"].lower() == claim.lower():
                print(f"{r['id']} exists (renew it instead of adding a second row)")
                return
        new_id = _next_ledger_id(f.assumptions, fp, "A")
        day = today()
        _append_ledger_row(
            fp, f"| {new_id} | {claim} | {_ledger_cell(args.validation)} | {day} | {day} | open |", "A")
        print(f"{new_id} added to {fp.relative_to(paths.root)}")
        return

    if not args.source:
        die("give a wiki source page or a URL, or --assumption for an A# row.")

    src = args.source
    title, tier, retrieved, url = args.title or "", (args.tier or "").upper(), "", ""
    page = Path(src)
    if not re.match(r"^https?://", src) and page.is_file():
        fm, body, err = parse_frontmatter(page.read_text(encoding="utf-8"))
        if err:
            die(f"{page}: frontmatter does not parse ({err})")
        url = str(fm.get("url") or "").strip()
        if not url:
            die(f"{page} carries no `url:` in its frontmatter; pass the URL instead.")
        tier = tier or str(fm.get("tier") or "").strip().upper()
        retrieved = str(fm.get("retrieved") or "").strip()
        if not title:
            h1 = re.search(r"^#\s+(.+)$", body, re.M)
            title = h1.group(1).strip() if h1 else ""
    elif re.match(r"^https?://", src):
        url = src
    else:
        die(f"{src} is neither a file nor an http(s) URL.")

    dom = domain_of(url)
    if any(dom == t or dom.endswith("." + t) for t in TIER_D_DOMAINS):
        die(f"{dom} is a Tier D market-research mill. It is never cited (evidence-rules.md).")
    if tier == "D":
        die("Tier D is never cited (evidence-rules.md).")
    if tier not in LEDGER_TIER_KIND:
        die("pass --tier A, B or C (evidence-rules.md grades them).")

    key = ledger_url_key(url)
    for r in f.sources:
        if ledger_url_key(r["url"]) == key:
            print(f"{r['id']} exists ({r.get('short') or r['title']})")
            return

    fp = spec_tail_path(paths.spec_md, f.slug, "Source Ledger")
    if not fp.is_file():
        die(f"{fp} not found. Run `gtm.py migrate --apply` to split the ledgers out.")

    if not title or not retrieved:
        # One cached fetch, at no model-token cost: it fills the title and proves the page
        # answers today, which is what the Retrieved column claims.
        paths.ensure()
        with httpx.Client(headers={"User-Agent": UA, "Accept-Language": "en"},
                          timeout=TIMEOUT, follow_redirects=True) as client:
            pg = fetch_one(client, url, paths, force=False)
        if not pg.ok and not title:
            die(f"could not fetch {url} ({pg.error or pg.status}); pass --title to add it anyway.")
        title = title or pg.title
        retrieved = retrieved or today()

    if not title:
        die("no title found; pass --title.")
    short = args.short or re.split(r":\s|,\s|\s[|–—-]\s", title, maxsplit=1)[0].strip()
    short = " ".join(short.split()[:4])
    kind = args.kind or LEDGER_TIER_KIND[tier]
    new_id = _next_ledger_id(f.sources, fp, "S")
    _append_ledger_row(
        fp,
        f"| {new_id} | {_ledger_cell(title)} (Tier {tier}, {_ledger_cell(kind)}) | {url} "
        f"| {retrieved} | {_ledger_cell(short)} |",
        "S",
    )
    print(f"{new_id} added to {fp.relative_to(paths.root)} ({short}). Cite it as [{new_id}].")


def cmd_discover(args, paths: Paths) -> None:
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()

    provider, _ = search_provider()
    queries = query_pack(f)

    if not provider:
        # No key: hand the query pack to the agent to run through a web search tool.
        out = {"provider": None, "queries": queries, "candidates": []}
        (paths.work / "discover.json").write_text(json.dumps(out, indent=2))
        print("no search API key found (set EXA_API_KEY, BRAVE_API_KEY or SERPER_API_KEY).")
        print(
            f"FALLBACK: run these queries with your web search tool, write the candidates into "
            f"{paths.work / 'discover.json'} as "
            '{"candidates":[{"domain":"...","brand":"...","n":1,"queries":[],"titles":[]}]}, '
            "then run harvest --competitors N (not --urls, which merges every page into one entity):\n"
        )
        for q in queries:
            print(f"  {q}")
        return

    print(f"searching via {provider}: {len(queries)} queries", file=sys.stderr)
    hits: dict[str, dict] = {}
    own = domain_of(f.website)
    known = {c.lower() for c in f.competitors}

    for q in queries:
        for r in web_search(q, n=args.per_query):
            d = domain_of(r["url"])
            if not d or d == own or any(s in d for s in VENDOR_STOP):
                continue
            e = hits.setdefault(
                d, {"domain": d, "brand": brand_of(d), "n": 0, "queries": [], "titles": []}
            )
            e["n"] += 1  # co-occurrence across queries == signal
            if q not in e["queries"]:
                e["queries"].append(q)
            if r["title"] and len(e["titles"]) < 3:
                e["titles"].append(r["title"][:100])

    ranked = sorted(hits.values(), key=lambda x: -x["n"])
    for e in ranked:
        e["already_known"] = any(k in e["brand"] or e["brand"] in k for k in known)

    out = {
        "provider": provider,
        "queries": queries,
        "candidates": ranked[: args.limit],
        "generated": now_iso(),
    }
    (paths.work / "discover.json").write_text(json.dumps(out, indent=2))

    new = [e for e in ranked[: args.limit] if not e["already_known"]]
    print(f"\n{len(ranked)} domains seen across {len(queries)} queries. Top {min(args.limit, len(ranked))}:\n")
    for e in ranked[: args.limit]:
        tag = "known" if e["already_known"] else "NEW  "
        print(f"  [{tag}] {e['n']:>2}x  {e['domain']}")
    print(f"\n{len(new)} candidate(s) NOT in your seed list.")
    print(f"full -> {paths.work / 'discover.json'}")


def cmd_harvest(args, paths: Paths) -> None:
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()

    targets: dict[str, list[str]] = {}

    if args.urls:
        targets["(explicit)"] = args.urls
    else:
        if f.website:
            targets[f.company] = discover_urls(f.website, limit=args.pages)
        dj = paths.work / "discover.json"
        if dj.exists():
            d = json.loads(dj.read_text())
            for e in d.get("candidates", [])[: args.competitors]:
                targets[e["brand"]] = discover_urls(f"https://{e['domain']}", limit=args.pages)

    all_urls = [u for us in targets.values() for u in us]
    if not all_urls:
        die("nothing to harvest. Run `discover` first, or pass --urls.")

    t0 = time.time()
    print(f"fetching {len(all_urls)} pages across {len(targets)} entities...", file=sys.stderr)
    pages = fetch_many(all_urls, paths, force=args.force)
    by_url = {p.url: p for p in pages}

    ok = [p for p in pages if p.ok]
    changed = [p for p in ok if p.changed]
    raw_chars = sum(len(p.text) for p in ok)

    # ---- the digest: the ONLY thing that should reach a model context
    lines: list[str] = []
    lines.append(f"# Harvest digest — {f.company} — {today()}")
    lines.append("")
    for entity, urls in targets.items():
        ps = [by_url[u] for u in urls if u in by_url and by_url[u].ok]
        if not ps:
            lines.append(f"## {entity}\n  (no pages fetched)\n")
            continue
        lines.append(f"## {entity}")
        home = ps[0]
        if home.description:
            lines.append(f"- **Positioning (meta):** {home.description}")
        heads = dedupe([h for p in ps for h in p.signals.get("headings", [])])[:8]
        if heads:
            lines.append(f"- **Headlines:** {' | '.join(heads)}")
        claims = dedupe([c for p in ps for c in p.signals.get("quantified_claims", [])])[:5]
        if claims:
            lines.append("- **Quantified claims:**")
            for c in claims:
                lines.append(f"    - {c}")
        prices = dedupe([m for p in ps for m in p.signals.get("price_mentions", [])])[:8]
        lines.append(f"- **Pricing:** {', '.join(prices) if prices else 'no public pricing found'}")
        logos = dedupe([l for p in ps for l in p.signals.get("logo_alts", [])])[:12]
        if logos:
            lines.append(f"- **Logos/proof:** {', '.join(logos)}")
        # Named-win pages are the difference between a logo wall and a citable
        # reference. Surface them as URLs so they can be cited directly.
        wins = [p for p in ps if WIN_PAGE.search(p.url)]
        if wins:
            lines.append("- **Customer-evidence pages (citable — a logo alone is not a reference):**")
            for w in wins[:8]:
                lines.append(f"    - {w.title[:80] or '(untitled)'} — {w.url}")
        ctas = dedupe([c for p in ps for c in p.signals.get("ctas", [])])[:5]
        if ctas:
            lines.append(f"- **CTAs (reveals motion):** {', '.join(ctas)}")
        lines.append(f"- **Pages cached:** {len(ps)}  ({sum(1 for p in ps if p.changed)} changed)")
        lines.append(f"- **Cache:** grep research/.cache/pages/ — full text is on disk, not in context")
        lines.append("")

    tail = blocked_tail(paths)
    if tail:
        lines.append(tail)
        lines.append("")

    digest = "\n".join(lines)
    (paths.work / "harvest-digest.md").write_text(digest)
    (paths.work / "harvest-index.json").write_text(
        json.dumps(
            {
                "generated": now_iso(),
                "entities": {
                    k: [
                        {"url": u, "hash": by_url[u].content_hash, "ok": by_url[u].ok,
                         "changed": by_url[u].changed, "cache": f"research/.cache/pages/{cache_key(u)}.json"}
                        for u in v if u in by_url
                    ]
                    for k, v in targets.items()
                },
            },
            indent=2,
        )
    )

    print(digest)
    dt = time.time() - t0
    saved = est_tokens("x" * raw_chars) - est_tokens(digest)
    eprint("")
    eprint(f"--- {len(ok)}/{len(pages)} pages ok, {len(changed)} changed, {dt:.1f}s")
    eprint(f"--- raw extracted text : ~{est_tokens('x' * raw_chars):,} tokens (stayed on disk)")
    eprint(f"--- digest to context  : ~{est_tokens(digest):,} tokens")
    eprint(f"--- kept out of context: ~{saved:,} tokens")
    for p in pages:
        if not p.ok:
            eprint(f"    ! {p.url} — {p.error}")


STOPWORD_BRANDS = {
    # Brand names that are also common words. Searching these bare returns noise.
    "oracle", "maven", "apex", "atlas", "nova", "prime", "core", "vantage",
}


# Words that sound domain-specific but match half the internet. A gate built on
# these is no gate at all: 'cloud' + 'native' happily matches any DevOps thread.
GENERIC_TECH = {
    "cloud", "native", "core", "platform", "software", "service", "services",
    "solution", "solutions", "data", "network", "networks", "api", "saas", "tech",
    "system", "systems", "digital", "enterprise", "open", "source", "mobile", "web",
    "app", "apps", "tool", "tools", "server", "infrastructure", "voice", "based",
    "and", "the", "for", "with",
}


def domain_terms(f: Facts) -> list[str]:
    """Words that must co-occur with a brand for a hit to be about this market.

    Without this gate, 'Mavenir' matches Java Maven threads and 'Nokia' matches
    GameStop. But the gate only works if the terms are *distinctive* — keeping
    'cloud' and 'native' lets every DevOps thread through, which is worse than
    no gate at all because the noise then looks like signal.
    """
    raw = f"{f.category}".lower()
    toks = [t for t in re.split(r"[^a-z0-9+]+", raw) if len(t) > 2]
    return dedupe([t for t in toks if t not in GENERIC_TECH])


def cmd_voices(args, paths: Paths) -> None:
    """Real buyer language — and an honest verdict when the channel is empty.

    HN needs no key. Reddit is free. But for many B2B markets (telco
    infrastructure, defence, industrial) the buyers simply are not on these
    platforms, and pretending otherwise poisons the report. When the signal is
    thin, this says so and names where to look instead.
    """
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()

    terms = dedupe([f.company, *(f.competitors[:5]), *(args.terms or [])])
    if f.category:
        terms.append(f.category.split("/")[0].strip())

    dterms = args.require or domain_terms(f)
    # Word boundaries matter: bare 'ims' otherwise matches inside "claims",
    # "times", "systems" — which is how the noise crept back in.
    dpat = (
        re.compile(r"\b(" + "|".join(re.escape(t) for t in dterms) + r")\b", re.I)
        if dterms
        else None
    )

    items: list[dict] = []
    rejected = 0

    skip = skipped_channels()
    if "hn" in skip:
        eprint("  hn: skipped (SKIP_CHANNELS); this is a switched-off channel, "
               "not a quiet one")
    else:
        # --- Hacker News (Algolia) — public, no key, ever.
        with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT) as c:
            for t in terms:
                try:
                    r = c.get(
                        "https://hn.algolia.com/api/v1/search",
                        params={"query": t, "tags": "(story,comment)", "hitsPerPage": 20},
                    )
                    r.raise_for_status()
                    for h in r.json().get("hits", []):
                        txt = (h.get("comment_text") or h.get("story_text") or h.get("title") or "")
                        txt = re.sub(r"<[^>]+>", " ", txt)
                        txt = re.sub(r"\s+", " ", txt).strip()
                        if len(txt) < 60:
                            continue
                        # Relevance gate: the brand alone is not enough.
                        if dpat and not dpat.search(txt):
                            rejected += 1
                            continue
                        items.append({
                            "src": "hn", "term": t, "text": txt[:600],
                            "url": f"https://news.ycombinator.com/item?id={h.get('objectID')}",
                            "points": h.get("points") or 0,
                            "date": (h.get("created_at") or "")[:10],
                        })
                except Exception as e:
                    eprint(f"  hn '{t}': {type(e).__name__}")


    if "reddit" in skip:
        eprint("  reddit: skipped (SKIP_CHANNELS); this is a switched-off channel, "
               "not a quiet one")
    else:
        # --- Reddit: OAuth if creds present, else public JSON.
        rid, rsec = os.environ.get("REDDIT_CLIENT_ID"), os.environ.get("REDDIT_CLIENT_SECRET")
        token = None
        if rid and rsec:
            try:
                tr = httpx.post(
                    "https://www.reddit.com/api/v1/access_token",
                    data={"grant_type": "client_credentials"},
                    auth=(rid, rsec),
                    headers={"User-Agent": UA},
                    timeout=TIMEOUT,
                )
                tr.raise_for_status()
                token = tr.json().get("access_token")
            except Exception as e:
                eprint(f"  reddit oauth failed ({type(e).__name__}); falling back to public JSON")

        base = "https://oauth.reddit.com" if token else "https://www.reddit.com"
        hdrs = {"User-Agent": UA}
        if token:
            hdrs["Authorization"] = f"bearer {token}"

        with httpx.Client(headers=hdrs, timeout=TIMEOUT) as c:
            for t in terms:
                json_ok = False
                try:
                    r = c.get(
                        f"{base}/search{'' if token else '.json'}",
                        params={"q": t, "limit": 15, "sort": "relevance", "t": "year"},
                        follow_redirects=True,
                    )
                    if r.status_code == 429:
                        eprint("  reddit rate-limited; set REDDIT_CLIENT_ID/SECRET to raise the limit")
                        break
                    r.raise_for_status()
                    json_ok = True
                    for ch in r.json().get("data", {}).get("children", []):
                        d = ch.get("data", {})
                        txt = re.sub(r"\s+", " ", f"{d.get('title','')} {d.get('selftext','')}").strip()
                        if len(txt) < 60:
                            continue
                        if dpat and not dpat.search(txt):
                            rejected += 1
                            continue
                        items.append({
                            "src": f"r/{d.get('subreddit','?')}", "term": t, "text": txt[:600],
                            "url": f"https://reddit.com{d.get('permalink','')}",
                            "points": d.get("score") or 0,
                            "date": datetime.fromtimestamp(
                                d.get("created_utc", 0), timezone.utc
                            ).strftime("%Y-%m-%d"),
                        })
                except Exception as e:
                    eprint(f"  reddit '{t}': {type(e).__name__}")

                # www.reddit.com/search.json 403s for unauthenticated requests
                # (see _reddit_html_channel's docstring for the history); the RSS
                # search feed at the same path stays open. Only worth trying when
                # the JSON call didn't already succeed and there is no OAuth token
                # — an authenticated call that still failed is a real error, not
                # evidence of the anonymous-request block, so it's left alone
                # rather than double-counted here.
                if not json_ok and not token:
                    try:
                        rr = c.get(
                            "https://www.reddit.com/search.rss",
                            params={"q": t, "sort": "new", "t": "year", "type": "link"},
                            follow_redirects=True,
                        )
                        if rr.status_code in (403, 429):
                            eprint(f"  reddit rss '{t}': HTTP {rr.status_code}")
                            continue
                        rr.raise_for_status()
                        root = ET.fromstring(rr.content)
                        ns = {"atom": "http://www.w3.org/2005/Atom"}
                        for entry in root.findall("atom:entry", ns)[:15]:
                            title_el = entry.find("atom:title", ns)
                            link_el = entry.find("atom:link", ns)
                            updated_el = entry.find("atom:updated", ns)
                            content_el = entry.find("atom:content", ns)
                            title = (title_el.text or "").strip() if title_el is not None else ""
                            url = (link_el.get("href") or "") if link_el is not None else ""
                            body = ""
                            if content_el is not None and content_el.text:
                                body = re.sub(r"<[^>]+>", " ", html.unescape(content_el.text))
                            txt = re.sub(r"\s+", " ", f"{title} {body}").strip()
                            if len(txt) < 60 or not url:
                                continue
                            if dpat and not dpat.search(txt):
                                rejected += 1
                                continue
                            sub_m = re.search(r"reddit\.com/r/([^/]+)/", url)
                            items.append({
                                "src": f"r/{sub_m.group(1)}" if sub_m else "r/?", "term": t,
                                "text": txt[:600], "url": url, "points": 0,
                                "date": (updated_el.text or "")[:10] if updated_el is not None else today(),
                            })
                    except Exception as e:
                        eprint(f"  reddit rss '{t}': {type(e).__name__}")

    # Classify by intent. Crude but deterministic, and it costs nothing.
    PAT = {
        "question": r"(?i)\b(how do|how can|what is|which|anyone (used|tried)|recommend|vs\.?|alternative|should (i|we))\b|\?$",
        "complaint": r"(?i)\b(expensive|overpriced|painful|nightmare|broke|outage|lock-?in|terrible|awful|hate|frustrat|slow|buggy|regret)\b",
        "praise": r"(?i)\b(love|great|excellent|works well|solid|impressed|best|recommend)\b",
    }
    for it in items:
        it["intent"] = next((k for k, p in PAT.items() if re.search(p, it["text"])), "mention")

    items.sort(key=lambda x: -(x["points"] or 0))
    (paths.work / "voices.json").write_text(json.dumps(items, indent=2, ensure_ascii=False))

    substantive = [i for i in items if i["intent"] != "mention"]
    thin = len(substantive) < args.min_signal

    lines = [f"# Voice of customer — {f.company} — {today()}", ""]
    ran = [c for c in ("HN", "Reddit") if c.lower() not in skip]
    lines.append(
        f"Searched {' + '.join(ran) or 'no channel'} for {len(terms)} terms, gated on domain "
        f"relevance ({', '.join(dterms[:6]) or 'none'}). Kept {len(items)}, rejected {rejected} "
        "as off-topic."
    )
    if skip:
        lines.append("")
        lines.append(
            f"Switched off in `.env` via `SKIP_CHANNELS`: {', '.join(sorted(skip))}. "
            "A channel nobody searched says nothing about the market."
        )
    lines.append("")

    if thin:
        # This is a finding, not a failure. Reporting an empty channel as empty
        # is the whole point; inventing buyer sentiment from adjacent noise is
        # how these reports go wrong.
        lines.append("## ⚠️ VERDICT: community signal is ABSENT for this market")
        lines.append("")
        lines.append(
            f"Only **{len(substantive)}** relevant substantive items (threshold {args.min_signal}). "
            "Treat this as a **finding about the market, not a gap in the research**:"
        )
        lines.append("")
        lines.append(
            f"- The buyers in this category **do not discuss purchases on "
            f"{' or '.join(ran) or 'any channel this run searched'}.** "
            "Do not synthesise 'voice of customer' from what little turned up — it will be "
            "adjacent noise (e.g. a brand name that is also a common word)."
        )
        lines.append("- **Where the signal actually lives for this kind of buyer — go here instead:**")
        lines.append("    - Trade press and analyst commentary for the category")
        lines.append("    - Industry conferences, standards bodies and working groups")
        lines.append("    - LinkedIn posts/comments by named practitioners at target accounts")
        lines.append("    - Vendor RFP/tender documents, which state requirements verbatim")
        lines.append("    - **Direct customer interviews — for this market there is no substitute**")
        lines.append(
            "- **[Assumption]** Any buyer-language claim in the report is therefore *unvalidated* "
            "until interviews are done. Mark it as such."
        )
        lines.append("")

    shown = substantive if thin else items
    for intent in ("complaint", "question", "praise", "mention"):
        sel = [i for i in shown if i["intent"] == intent][: args.per_intent]
        if not sel:
            continue
        lines.append(f"## {intent.title()}s ({sum(1 for i in shown if i['intent']==intent)} kept)")
        for i in sel:
            lines.append(f'- **[{i["src"]}, {i["date"]}, {i["points"]}pts]** "{i["text"][:220]}…" — {i["url"]}')
        lines.append("")

    if not thin:
        lines.append(f"Full text: `research/{f.slug}/work/voices.json` (not in context).")

    digest = "\n".join(lines)
    (paths.work / "voices-digest.md").write_text(digest)
    print(digest)

    raw = sum(len(i["text"]) for i in items)
    eprint("")
    eprint(f"--- kept {len(items)} ({len(substantive)} substantive), rejected {rejected} off-topic")
    eprint(f"--- ~{est_tokens('x'*raw):,} tokens raw -> ~{est_tokens(digest):,} in digest")
    if thin:
        eprint("--- VERDICT: community channel is empty for this market (this is a finding, not an error)")
    if "reddit" not in skip and not (
        os.environ.get("REDDIT_CLIENT_ID") and os.environ.get("REDDIT_CLIENT_SECRET")
    ):
        eprint("--- tip: REDDIT_CLIENT_ID/SECRET (free script app) lifts the Reddit rate limit")


# --- The per-company lexicon -------------------------------------------------
#
# SLOP_HARD, SLOP_SOFT and STYLE below are universal: the same lists for every
# company, which is why they stay short and conservative. The lexicon is the
# opposite kind of list. It is this company's own decision about its own words,
# taken in a `strategy` session against real competitor copy, and a hit is the
# company disagreeing with itself rather than a matter of taste. That is the
# same footing `design-check` stands on, and it is what earns a hard failure
# from a list this script did not write.
#
# Deliberately NOT built on LensGate. That gate answers "is this post about our
# market", so it drops GENERIC_TECH words and tolerates two intervening words to
# buy recall. Both are wrong here: a ban on "engineering intelligence platform"
# must not fire on a sentence that happens to string those words across a clause,
# and must not survive having "platform" dropped as generic. A lexicon term is a
# literal string a curator wrote down, so it matches as one.
_LEX_JOIN = r"[\s\-\u2011]+"


def _lex_pattern(term: str) -> "re.Pattern | None":
    """A term matches as a phrase, tolerating only whitespace and hyphen variation.

    "engineering intelligence platform" matches "Engineering Intelligence
    Platform" and "engineering-intelligence platform", and nothing looser.
    """
    toks = [w for w in re.split(r"[^A-Za-z0-9+]+", str(term or "")) if w]
    if not toks:
        return None
    return re.compile(rf"\b{_LEX_JOIN.join(re.escape(w) for w in toks)}\b", re.I)


def _looks_like_caption(line: str) -> bool:
    """A prose line next to a table, rather than another piece of structure.

    A heading introduces a section, not a table, and a list item or a second
    table is more structure. Anything else that is real text counts: captions
    are written as often as "**Table 2 — ...**" as they are as a plain sentence,
    and this check is about whether the reader was told, not about house format.
    """
    s = line.strip()
    if not s or s.startswith(("|", "#", "```", ">")):
        return False
    return not re.match(r"^[-*+]\s", s)


def load_lexicon(paths: Paths) -> dict:
    """Read voice.lexicon out of this company's brand-kit.json, or return empty.

    Globbed rather than resolved through the slug: a clone whose
    company.md is half-filled still gets the check. Absent file, absent key, unparseable JSON or a status
    that is not "specified" all mean no lexicon rules run at all -- a template
    clone with no brand kit sees no behaviour change.
    """
    own: list[dict] = []
    refuse: list[dict] = []
    for f in sorted(paths.research.glob("*/brand-kit/brand-kit.json")):
        try:
            lex = (json.loads(f.read_text(encoding="utf-8")).get("voice") or {}).get("lexicon") or {}
        except (json.JSONDecodeError, OSError):
            continue
        if str(lex.get("status", "")).strip().lower() != "specified":
            continue
        for row in lex.get("own") or []:
            pat = _lex_pattern(row.get("term"))
            variants = [(v, _lex_pattern(v)) for v in (row.get("variants") or [])]
            variants = [(v, vp) for v, vp in variants if vp is not None]
            if pat is not None and variants:
                own.append({"term": row.get("term"), "pattern": pat,
                            "decided_in": row.get("decided_in") or "company.md 2",
                            "variants": variants})
        for row in lex.get("refuse") or []:
            pat = _lex_pattern(row.get("term"))
            if pat is None:
                continue
            scope = str(row.get("scope", "all")).strip().lower()
            refuse.append({"term": row.get("term"), "pattern": pat,
                           "instead": row.get("instead") or "",
                           "exempt": [re.compile(re.escape(str(s))) for s in (row.get("exempt") or [])],
                           "scope": scope if scope in ("all", "external") else "all"})
    return {"own": own, "refuse": refuse}


# --- claims-sweep: one master per claim, and every stale copy of it found ----------------
#
# strategy.md's "Terms we own" table is the master wording of every claim: column one is the
# form we say, column three the near-synonyms that stand in for it. A near-synonym carrying a
# figure ("40% savings", or a bare "40%") is a retired figure, and a retired figure left in a
# live artifact is the one kind of drift that misleads a reader outright. Before this check,
# changing a figure meant finding its copies by hand, one session at a time, across the spec,
# the brand kit, the plans and the site. Words without a figure stay the lexicon's job
# (brand-kit.json voice.lexicon, check 4c): a sweep for "operators" would bury the signal.

CLAIMS_HISTORY_DIRS = {"decisions", "interviews", "memory-archive", "worktrees"}
CLAIMS_SCAN_EXT = {".md", ".mdx", ".json", ".ts", ".tsx", ".js", ".jsx", ".txt", ".yaml", ".yml"}
CLAIMS_SKIP_DIRS = {".git", "node_modules", ".next", "dist", "build", ".cache", ".cline",
                    ".claude", ".agents", "vendor", "work"}


def retired_figures(strategy_md: Path) -> "list[tuple[str, str]] | None":
    """(retired form, owned form) for every near-synonym in strategy.md's Terms we own table
    that carries a figure. Empty when there is no strategy.md. None when the file exists but
    the table does not: a moved or renamed heading used to read as "nothing retired", which
    silenced claims-sweep and verify's copy of it without a word."""
    if not strategy_md.is_file():
        return []
    m = re.search(r"^###\s+Terms we own\s*$(.*?)(?=^#{1,3}\s|\Z)",
                  strategy_md.read_text(encoding="utf-8"), re.S | re.M)
    if not m:
        return None
    rows = [ln for ln in m.group(1).splitlines() if ln.lstrip().startswith("|")]
    out: list[tuple[str, str]] = []
    for row in rows[2:]:  # header and separator
        cells = [c.strip() for c in row.strip().strip("|").split("|")]
        if len(cells) < 3:
            continue
        for syn in (x.strip() for x in cells[2].split(",")):
            if syn and re.search(r"\d", syn):
                out.append((syn, cells[0]))
    return out


def _figure_pattern(phrase: str) -> "re.Pattern | None":
    """A retired form as a loose phrase. A percentage also matches "40 percent" and
    "40 per cent" but not a CSS value like `w-[40%]`; a trailing plural is optional; and up
    to two words may sit between tokens, so "40% savings" catches "40% TCO savings"."""
    toks = re.findall(r"\d+(?:\.\d+)?%|[A-Za-z0-9]+", phrase)
    if not toks:
        return None
    parts = []
    for t in toks:
        if t.endswith("%"):
            num = re.escape(t[:-1])
            parts.append(rf"(?<![\w.\[-]){num}(?:\s?%|\s?per\s?cent\b)")
        elif t.isdigit():
            parts.append(rf"(?<![\w.\[-]){re.escape(t)}\b")
        else:
            stem = t[:-1] if len(t) > 3 and t.lower().endswith("s") else t
            parts.append(rf"\b{re.escape(stem)}s?\b")
    gap = r"(?:[^\w\n]+\w+){0,2}?[^\w\n]*"
    return re.compile(gap.join(parts), re.I)


CLAIMS_SCAN_ROOTS = ("company_specification.md", "research", "website", "gtm-os")  # company.md is the master, skipped below


def _claims_scan_files(root: Path) -> "list[Path]":
    """Every company artifact a reader or a later session could take a figure from: the spec,
    research/, the site and gtm-os/, as git tracks or would track them, minus build output,
    ignored intermediates and history. A root-level reference file is not a company claim."""
    try:
        res = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=root,
                             capture_output=True, text=True, timeout=30)
        listed = [root / ln for ln in res.stdout.splitlines() if ln] if res.returncode == 0 else []
    except (OSError, subprocess.SubprocessError):
        listed = []
    if not listed:
        listed = [q for q in root.rglob("*") if q.is_file()]
    tail_names = set(SPEC_TAIL_SECTIONS.values()) - {"assumption-ledger.md"}
    out = []
    for q in listed:
        rel = q.relative_to(root)
        parts = rel.parts
        if not parts or parts[0] not in CLAIMS_SCAN_ROOTS:
            continue
        if q.suffix not in CLAIMS_SCAN_EXT or not q.is_file():
            continue
        if any(x in CLAIMS_SKIP_DIRS or x in CLAIMS_HISTORY_DIRS for x in parts[:-1]):
            continue
        if any(re.fullmatch(r"\d{4}-\d{2}-\d{2}", x) for x in parts[:-1]):
            continue  # a dated research run is a record of that day
        name = q.name
        if re.search(r"\d{4}-\d{2}-\d{2}", name) and "plans" not in parts[:-1]:
            continue  # a dated audit or briefing is written once and never kept in step
        if (name in tail_names or "archive" in name or name.endswith(".reader.md")
                or name in ("strategy.md", "company.md", "MEMORY.md")):
            continue  # company.md (strategy.md before it) holds the master; history and generated copies are exempt
        out.append(q)
    return sorted(out)


def claims_sweep(root: Path) -> "list[tuple[str, int, str, str]]":
    """(path, line, retired form, owned form) for every live line still carrying a retired
    figure. A spec line citing an [S#] is exempt: there the spec records what a source
    published, which is evidence, not a claim we make."""
    figures = retired_figures(strategy_doc(root)) or []
    pats = [(syn, own, rx) for syn, own in figures if (rx := _figure_pattern(syn))]
    if not pats:
        return []
    hits: list[tuple[str, int, str, str]] = []
    for q in _claims_scan_files(root):
        rel = str(q.relative_to(root))
        is_spec = q.name in COMPANY_DOCS
        try:
            lines = q.read_text(encoding="utf-8", errors="ignore").splitlines()
        except OSError:
            continue
        for i, ln in enumerate(lines, 1):
            if is_spec and re.search(r"\[S\d+\]", ln):
                continue
            for syn, own, rx in pats:
                if rx.search(ln):
                    hits.append((rel, i, syn, own))
                    break
    return hits


MARKET_RELATIONS = ("rival", "benchmark", "adjacent", "ignore")
# Where a company named in public copy would be messaged against. Drafts are left out: a draft
# that names a benchmark is caught when it reaches one of these.
PUBLIC_COPY_DIRS = ("website/src", "website/content", "website/public/llms.txt")


def market_map_path(paths: Paths) -> Path:
    return _area_path(paths, ("intel", "market-map.md"), ("strategy", "market-map.md"))


def market_map_rows(paths: Paths) -> list[dict]:
    """The map's rows as dicts keyed by lower-cased header. The company cell may be a link,
    `[Name](../wiki/companies/<slug>.md)`, and its slug is what ties the row to the wiki page."""
    fp = market_map_path(paths)
    if not fp.exists():
        return []
    header, _sep, rows = parse_table(strip_frontmatter(fp.read_text(encoding="utf-8")))
    cols = [c.strip().lower() for c in header.strip().strip("|").split("|")]
    out = []
    for r in rows:
        cells = [c.strip() for c in r.strip().strip("|").split("|")]
        row = dict(zip(cols, cells))
        comp = row.get("company", "")
        m = re.match(r"\[([^\]]+)\]\(([^)]+)\)", comp)
        row["name"] = m.group(1).strip() if m else comp
        row["slug"] = (Path(m.group(2)).stem if m and m.group(2).endswith(".md")
                       else heading_slug(row["name"]))
        row["relation"] = row.get("relation", "").strip().lower().split()[0] if row.get("relation") else ""
        out.append(row)
    return out


def market_map_problems(paths: Paths) -> tuple[list[str], list[str]]:
    """(failures, warnings) for research/<slug>/intel/market-map.md (strategy/ in an unmoved clone).

    The map places every company the wiki follows against the strategy as it stands, so it is
    derived rather than kept: when strategy.md or a company moves, the strategy skill's re-test
    pass re-places the rows. Fails on what makes a row meaningless (a relation outside the four,
    a claim strategy.md no longer makes). Warns on what is unfinished (a followed company with no
    row, a rival with no battlecard) and on the one thing the map exists to stop: a company we
    benchmark against or ignore named in public copy, where it reads as a competitor."""
    fails: list[str] = []
    warns: list[str] = []
    fp = market_map_path(paths)
    if not fp.exists():
        return fails, ["no market map yet (research/<slug>/intel/market-map.md): place each "
                       "company the wiki follows against company.md in an intel session"]
    rows = market_map_rows(paths)
    sdoc = strategy_doc(paths.root)
    strat = sdoc.read_text(encoding="utf-8") if sdoc.exists() else ""
    sections = {m.group(1) for m in re.finditer(r"^## (\d+)\.", strat, re.M)}
    pillars = {m.group(1) for m in re.finditer(r"\*\*Pillar (\d+)\.", strat)}
    seen: set[str] = set()
    for r in rows:
        name = r["name"] or "(blank)"
        if r["slug"] in seen:
            fails.append(f"market map: {name} has two rows")
        seen.add(r["slug"])
        if r["relation"] not in MARKET_RELATIONS:
            fails.append(f"market map: {name} has relation '{r.get('relation', '')}', not one of "
                         + ", ".join(MARKET_RELATIONS))
        claim = r.get("claim it touches", r.get("claim", "")).strip()
        if r["relation"] != "ignore" and claim in ("", "-", "\u2014"):
            fails.append(f"market map: {name} names no claim, and only an ignore row may")
        for n in re.findall(r"\bPillar (\d+)", claim):
            if n not in pillars:
                fails.append(f"market map: {name} names Pillar {n}, which {sdoc.name} does not hold")
        for n in re.findall(r"\u00a7(\d+)", claim):
            if n not in sections:
                fails.append(f"market map: {name} names \u00a7{n}, which {sdoc.name} does not hold")
        if r["relation"] == "rival" and not (battlecards_dir(paths) / f"{r['slug']}.md").exists():
            warns.append(f"market map: {name} is a rival with no battlecard at "
                         f"{battlecards_dir(paths).relative_to(paths.root)}/{r['slug']}.md")
    wiki = paths.out / "wiki" / "companies"
    if wiki.is_dir():
        for page in sorted(wiki.glob("*.md")):
            fm = re.match(r"^---\n(.*?)\n---", page.read_text(encoding="utf-8"), re.S)
            meta = (yaml.safe_load(fm.group(1)) or {}) if fm else {}
            if str(meta.get("status", "active")) in ("archived", "dormant"):
                continue
            if page.stem not in seen:
                warns.append(f"market map: the wiki follows {page.stem} and the map does not place it")
    # Benchmarks only. An ignore row is often cited as evidence (a survey, a published study), and
    # citing a company is not messaging against it.
    quiet = [r for r in rows if r["relation"] == "benchmark" and len(r["name"]) > 2]
    if quiet:
        pats = [(r, re.compile(rf"(?<![\w-]){re.escape(r['name'])}(?![\w-])", re.I)) for r in quiet]
        for rel in PUBLIC_COPY_DIRS:
            base = paths.root / rel
            files = [base] if base.is_file() else (
                [q for q in base.rglob("*") if q.is_file() and q.suffix in
                 (".tsx", ".ts", ".jsx", ".md", ".mdx", ".txt", ".json")] if base.is_dir() else [])
            for q in files:
                if "node_modules" in q.parts:
                    continue
                text = q.read_text(encoding="utf-8", errors="ignore")
                for r, pat in pats:
                    if pat.search(text):
                        warns.append(f"market map: {r['name']} is a {r['relation']}, and public copy "
                                     f"names it in {q.relative_to(paths.root)}: we do not message "
                                     "against it")
    return fails, warns


def cmd_market_map(args, paths: Paths) -> None:
    """Check the market map, or print it grouped by relation."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    fails, warns = market_map_problems(paths)
    if not args.check:
        rows = market_map_rows(paths)
        for rel in MARKET_RELATIONS:
            names = [r["name"] for r in rows if r["relation"] == rel]
            print(f"{rel} ({len(names)}): {', '.join(names) if names else '-'}")
    for w in warns:
        print(f"WARN {w}")
    for x in fails:
        print(f"FAIL {x}")
    if args.check:
        print(f"market map: {len(fails)} failure(s), {len(warns)} warning(s)")
    if fails:
        sys.exit(1)


def cmd_claims_sweep(args, paths: Paths) -> None:
    """Print every live line still carrying a figure company.md has retired, grouped by the
    skill that owns the file, so the session that changed the figure can name each fix."""
    master = strategy_doc(paths.root).name
    figures = retired_figures(strategy_doc(paths.root))
    if figures is None:
        die(f"{master} has no '### Terms we own' table, so there is nothing to sweep against. "
            "Restore the table, or move this check to wherever the terms now live.")
    if not figures:
        print(f"No retired figures: {master}'s Terms we own table names no near-synonym "
              "with a number in it. Nothing to sweep.")
        return
    hits = claims_sweep(paths.root)
    print(f"Retired figures from {master} Terms we own: "
          + ", ".join(f"'{s}'" for s, _ in figures))
    if not hits:
        print("No live artifact carries one.")
        return
    print(f"{len(hits)} live line(s) still carry one:\n")
    for rel, i, syn, own in hits:
        print(f"  {rel}:{i}  '{syn}' -> say '{own}'")
    print("\nWarning tier. Fix each in this session under the owning skill's rules, or raise it "
          f"with the user; {master} is the master.")
    if args.strict:
        sys.exit(1)


# The frontmatter fields a document uses to pin the document it was derived from:
# strategy.md pins the spec with `derived_from`, brand-contract.md pins both strategy and
# the spec, and the campaign plan (campaigns/plan.md) pins company.md. Mapped below to the skill that owns each referenced document, because the
# useful half of a staleness warning is which session has to run to clear it.
#
# No document pins the site. The site is the statement of record and answers to nothing, so
# what these fields track is one chain of documents behind it, not a loop. The spec pins
# nothing either, and must not: evidence feeds decisions, never the reverse, and a pin
# pointing back up the chain is how a two-document loop starts.
REF_FIELDS = ("derived_from", "spec_ref", "strategy_ref", "brand_kit_ref")

DOC_OWNERS = {
    "company_specification.md": "company-spec",
    "strategy.md": "strategy",
    "company.md": "company",
    "brand-contract.md": "brand-kit",
    "plan.md": "campaigns",
}


def parse_ref_field(value) -> "tuple[str, date | None, str | None]":
    """Split a ref field into (filename, pinned date, pinned version).

    Handles every shape the templates write: `company_specification.md @ 2026-09-08`,
    `strategy.md 2026-09-09 (v4)`, `brand-contract.md v0.3`. Either half may be absent, and
    a ref pinning only a version is checked only on version.
    """
    text = str(value or "").strip()
    name = re.match(r"([A-Za-z0-9._/-]+\.md)", text)
    ver = re.search(r"\bv(\d+(?:\.\d+)*)\b", text)
    return (name.group(1) if name else "", parse_iso_date(text), ver.group(1) if ver else None)


def doc_version(fm: dict) -> str:
    """A document's version from its frontmatter. The spec once called it `spec_version`;
    `migrate` renames it, and the alias keeps an unmigrated spec readable meanwhile."""
    return str(fm.get("version", fm.get("spec_version", "")) or "").strip()


def resolve_ref_target(name: str, target: Path, paths: Paths) -> "Path | None":
    """Find the file a ref field names: beside the referring document first, then the
    repo root, then this company's brand-kit and campaigns directories. Four places, because
    that is where the referenced documents actually live."""
    for cand in (target.parent / name, paths.root / name, paths.out / "brand-kit" / name,
                 paths.out / "campaigns" / name):
        if cand.is_file():
            return cand
    return None


def read_doc_frontmatter(p: Path) -> dict:
    """Frontmatter of an arbitrary document, or {} -- a malformed header on a file we
    only reference is not this document's failure to report."""
    m = re.match(r"^---\n(.*?)\n---", p.read_text(), re.S)
    if not m:
        return {}
    try:
        return yaml.safe_load(m.group(1)) or {}
    except Exception:
        return {}


# Person and stance (writing-style.md rule 12). Who "I" and "we" are depends on the piece: a
# bylined piece takes its author's `stance` and `we_means` from their profile, an unsigned piece
# speaks as the company, a press release in the third person. These only warn: quoted speech and
# a referent a regex cannot read make false positives certain, and tense is not checked at all.
STANCES = ("analyst", "practitioner", "company")
WE_MEANS = ("industry", "company", "none")
PERSON_JUDGMENT_WE = re.compile(
    r"(?i)\bwe\s+(?:do\s+not\s+|don't\s+|really\s+|strongly\s+)?"
    r"(?:believe|think|argue|expect|feel|are\s+seeing|see\s+that)\b"
    r"|\bin\s+our\s+(?:view|opinion|experience)\b"
)
PERSON_COMPANY_WE = re.compile(
    r"(?i)\bour\s+(?:product|platform|customers|team|company)\b|\bjoin\s+us\b"
)
PERSON_ANY_WE = re.compile(r"\b(?:[Ww]e|[Oo]urs?|us)\b")
PERSON_FIRST_SINGULAR = re.compile(r"\b(?:I|I'm|I've|my|me|mine)\b")
PERSON_FIRST_ANY = re.compile(r"\b(?:I|I'm|I've|my|me|we|We|our|Our|us)\b")
# A byline is a whole line of its own: "By" and at least two capitalised name words, then an
# optional ", Title". "By March, I think…" is a sentence, and must not make a piece bylined.
BYLINE_RE = re.compile(
    r"^\s*\**By\s+[A-Z][\w.'-]+(?:\s+[A-Z][\w.'-]+)+\**(?:,[^\n]*)?\s*$", re.M
)


def person_prose(body: str) -> list[tuple[int, str]]:
    """Prose lines of a published body, numbered, with what is not the writer's own voice
    removed: frontmatter, fenced code, tables, blockquotes, headings, the byline, inline code
    and quoted spans (straight or curly, across one line break). A quotation is someone
    speaking, which is exactly where a press release keeps its "we"."""
    lines = body.splitlines()
    start = 0
    if lines and lines[0].strip() == "---":
        for i in range(1, len(lines)):
            if lines[i].strip() == "---":
                start = i + 1
                break
    out: list[tuple[int, str]] = []
    in_fence = False
    for i in range(start, len(lines)):
        ln = lines[i]
        if ln.lstrip().startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence or ln.lstrip().startswith(("|", ">", "#")) or BYLINE_RE.match(ln):
            continue
        ln = re.sub(r"`[^`]*`", " ", ln)
        ln = re.sub(r"\[[^\]]*\]\([^)]*\)", " ", ln)
        out.append((i + 1, ln))
    # Quotes are paired over the joined text so a quotation wrapping one line break is
    # removed too; line numbers survive because only quoted characters are blanked.
    joined = "\n".join(t for _, t in out)
    blank = lambda m: re.sub(r"[^\n]", " ", m.group(0))
    joined = re.sub(r'"[^"\n]*(?:\n[^"\n]*)?"', blank, joined)
    joined = re.sub(r"\u201c[^\u201d\n]*(?:\n[^\u201d\n]*)?\u201d", blank, joined)
    return [(n, t) for (n, _), t in zip(out, joined.split("\n"))]


def person_warnings(fm: dict, body: str) -> list[str]:
    """Rule 12's checkable half, for an external piece. Returns warnings, never problems."""
    warns: list[str] = []
    prose = person_prose(body)
    bylined = (str(fm.get("voice", "")).strip().lower() == "author"
               or bool(BYLINE_RE.search(strip_frontmatter(body))))
    release = str(fm.get("format", "")).strip().lower() == "press-release"

    def scan(rx: "re.Pattern[str]", msg: str, cap: int = 3) -> None:
        hits = [(n, " ".join(t.split())) for n, t in prose if rx.search(t)]
        for n, t in hits[:cap]:
            m = rx.search(t)
            warns.append(f'{msg}, line {n}: "{m.group(0)}" in {t[:70]}…')
        if len(hits) > cap:
            warns.append(f"{msg}: {len(hits) - cap} more line(s)")

    if release:
        scan(PERSON_FIRST_ANY, "person: a press release speaks in the third person outside quotes")
        return warns
    if not bylined:
        scan(PERSON_FIRST_SINGULAR, 'person: an unsigned piece has no "I"; "we" is the company')
        return warns
    stance = str(fm.get("stance", "")).strip().lower()
    we_means = str(fm.get("we_means", "")).strip().lower()
    if stance not in STANCES:
        warns.append("person: declare the author's stance in this bylined piece's frontmatter, `stance:` "
                     f"({' | '.join(STANCES)}), copied from the author's profile")
    if we_means and we_means not in WE_MEANS:
        warns.append(f"person: `we_means: {we_means}` is not one of {' | '.join(WE_MEANS)}")
    if stance == "analyst":
        scan(PERSON_JUDGMENT_WE, 'person: under stance analyst a judgment is the author\'s, so "I"')
    if we_means == "industry":
        scan(PERSON_COMPANY_WE, "person: we_means is industry, so name the company rather than "
                                '"our"/"us"')
    elif we_means == "none":
        scan(PERSON_ANY_WE, 'person: we_means is none, so name each actor rather than "we"')
    return warns


# Advisory warnings, recorded. A warning splits two ways. An act-now warning (a stale pin, a
# retired figure, a bet past its date) is work the session that sees it does, so it prints as
# it always has. An advisory one (a soft slop word, a lexicon near-synonym, person and stance,
# a term the author kept) is a reading a person judges, and a writer that keeps rewording to clear
# one burns its turns on a sentence that may be right: a benchmark run spent fifteen turns on
# "Harness", the company, before its turn limit stopped it. `verify --record` writes the
# advisory ones into the document's frontmatter as `verify_warnings`, so the reviewer sees
# them and the writer is told to move on. verify ignores that block when it checks: the
# recorded snippets would otherwise cite, quote and dash their way into new hits.
RECORDED_KEY = "verify_warnings"
_RECORDED_RE = re.compile(rf"^{RECORDED_KEY}:[^\n]*\n(?:[ \t]*-[^\n]*\n|[ \t]+[^\n]*\n)*", re.M)


def company_names(paths: Paths) -> list[str]:
    """The names of the companies this instance's wiki tracks, from each page's `# ` title.

    A tracked company's name is a proper noun, not a word choice: Harness, the company, is not
    the AI-tell verb, and a writer cannot reword a company out of a sentence about it. verify
    exempts an exact, case-sensitive use of one of these names from the word lists, so the
    engine names no company and each instance's wiki supplies its own."""
    wiki = paths.out / "wiki" / "companies"
    names: list[str] = []
    if wiki.is_dir():
        for page in sorted(wiki.glob("*.md")):
            m = re.search(r"^# (.+?)\s*$", page.read_text(encoding="utf-8"), re.M)
            if m:
                names.append(m.group(1))
    return names


def strip_recorded(doc: str) -> str:
    """The document without its recorded-warnings block (frontmatter only)."""
    m = re.match(r"^---\n(.*?\n)---", doc, re.S)
    if not m:
        return doc
    fm = _RECORDED_RE.sub("", m.group(1))
    return "---\n" + fm + doc[m.end(1):]


def record_warnings(target: Path, doc: str, notes: list[str]) -> str:
    """Rewrite the frontmatter's recorded-warnings block; returns what happened, for the log.
    A textual edit, never a YAML round trip, so every other key keeps its exact form."""
    m = re.match(r"^---\n(.*?\n)---", doc, re.S)
    if not m:
        if not notes:
            return "nothing to record"
        # A radar's findings carry no frontmatter of their own; the block is what gives the
        # notes a place the reviewer reads, so it is created rather than skipped.
        doc = "---\n---\n" + doc
        m = re.match(r"^---\n(.*?)---", doc, re.S)
    fm = _RECORDED_RE.sub("", m.group(1))
    if notes:
        fm += f"{RECORDED_KEY}:\n" + "".join(
            f"  - {json.dumps(n, ensure_ascii=False)}\n" for n in sorted(set(notes)))
    new = "---\n" + fm + doc[m.end(1):]
    if new != doc:
        target.write_text(new)
    return f"recorded {len(set(notes))} in frontmatter {RECORDED_KEY}" if notes else \
        f"nothing to record; frontmatter {RECORDED_KEY} cleared"


WEEK_ACTION_KINDS = ("do-more", "post-idea", "fix-data", "target", "stop-rule")


def week_actions_problems(doc: str, side: Path, root: Path) -> tuple[list[str], list[str]]:
    """`<date>-week.json` beside a Friday review: each action's text must be in the report
    (do-more and post-idea in its Next week section), its agent a real card, and its prefill
    a request the user can send as written. The console shows these, so they cannot drift."""
    if not side.exists():
        return [], [f"no {side.name}: the console cannot show this week's actions as cards"]
    try:
        data = json.loads(side.read_text(encoding="utf-8"))
    except ValueError as e:
        return [f"{side.name} is not JSON: {e}"], []
    acts = data.get("actions") if isinstance(data, dict) else data
    if not isinstance(acts, list):
        return [f"{side.name}: expected {{\"actions\": [...]}}"], []
    norm = lambda t: re.sub(r"\s+", " ", re.sub(r"\[(S|A)\d+\]|\[Inferred\]|\[Assumption\]|[*_`]", "",
                                             str(t))).strip().lower()
    body = norm(strip_frontmatter(doc))
    nxt = norm(find_section(strip_frontmatter(doc), "Next week") or "")
    cards = {f.stem for f in (root / ".cline" / "agents").glob("*.md") if f.stem != "README"}
    probs, seen = [], set()
    if not nxt:
        probs.append("week report has no Next week section, but its actions file lists actions")
    for i, a in enumerate(acts):
        tag = f"{side.name} action {a.get('id') or i}" if isinstance(a, dict) else f"{side.name} item {i}"
        if not isinstance(a, dict):
            probs.append(f"{tag}: not an object")
            continue
        for k in ("id", "kind", "agent", "text", "prefill"):
            if not str(a.get(k) or "").strip():
                probs.append(f"{tag}: no {k}")
        if a.get("id") in seen:
            probs.append(f"{tag}: id used twice")
        seen.add(a.get("id"))
        if a.get("kind") and a["kind"] not in WEEK_ACTION_KINDS:
            probs.append(f"{tag}: kind {a['kind']!r} is not one of {', '.join(WEEK_ACTION_KINDS)}")
        if cards and a.get("agent") and a["agent"] not in cards:
            probs.append(f"{tag}: agent {a['agent']!r} has no card in .cline/agents/")
        t = norm(a.get("text") or "")
        where = nxt if a.get("kind") in ("do-more", "post-idea") else body
        if t and t not in where:
            probs.append(f"{tag}: its text is not in the report"
                         f"{chr(39) + 's Next week section' if where is nxt else ''}, word for word")
        if a.get("evidence") is not None and not isinstance(a.get("evidence"), dict):
            probs.append(f"{tag}: evidence must be an object (metric, post or chart)")
    return probs, []


def cmd_verify(args, paths: Paths) -> None:
    """The quality gate. Exits non-zero so it can't be politely ignored."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    target = Path(args.file) if args.file else paths.spec_md
    if not target.exists():
        die(f"{target} not found")

    if target.name.endswith(".reader.md"):
        print(f"verify: {target} is a generated reader copy; verify its source file instead")
        return

    raw_doc = target.read_text()
    doc = strip_recorded(raw_doc)
    is_spec = target.resolve() == paths.spec_md.resolve()

    # Every check that reads content reads the document plus its split-out tail
    # (SPEC_TAIL_SECTIONS), because the tail is where the spec's ledgers, logs and
    # quarantine now live. `ledger_doc` is what the file held before the split, so moving
    # the sections changed no verdict: the Quarantine bullets and the Decision Log's prose
    # intro were gated as prose before 2026-09-27 and are gated as prose now. Routing the
    # style, slop, lexicon and untagged-statistic checks past them would have weakened the
    # gate to buy a smaller file, which is invariant 2 read backwards.
    #
    # Three checks stay on `doc` alone, because each is about this file rather than about
    # the record: the word budget (the argument a human debates in one sitting), the
    # numbered-section sequence (the tail carries no numbered sections), and the regrowth
    # guard below, whose whole job is to notice the tail back in the wrong file.
    #
    # A spec mid-split, one fully split and a document with an embedded ledger of its own
    # all resolve identically through this one variable.
    ledger_doc = doc + ("\n\n" + f.tail if (is_spec and f.tail) else "")

    # A document declaring `audience: external` is one we hand to a buyer, so it is
    # gated on a reader's terms rather than ours: numbered references resolving inside
    # the document, and no internal evidence tags anywhere a reader can see. Everything
    # from the not-for-external appendix down is internal again and keeps the [S#] form.
    doc_fm_match = re.match(r"^---\n(.*?)\n---", doc, re.S)
    doc_fm = (yaml.safe_load(doc_fm_match.group(1)) or {}) if doc_fm_match else {}
    external = str(doc_fm.get("audience", "")).strip().lower() == "external"
    references = extract_references(doc) if external else []
    published_body = doc
    if external:
        cut = re.search(r"^##\s+.*not for external.*$", doc, re.M | re.I)
        if cut:
            published_body = doc[: cut.start()]

    ledger_ids = {s["id"] for s in extract_ledger(ledger_doc)} or {s["id"] for s in f.sources}
    assumption_ledger_ids = (
        {a["id"] for a in extract_assumption_ledger(ledger_doc)}
        or {a["id"] for a in f.assumptions}
    )
    problems: list[str] = []
    warnings: list[str] = []   # act now: the session that sees one clears it
    advisory: list[str] = []   # a person judges these; --record writes them to the frontmatter
    lexicon = load_lexicon(paths)

    # 1. Every [S#] cited must exist in the ledger; every [A#] cited must exist in
    #    the Assumption Ledger (day-1000 plan step 5).
    cited = set(re.findall(r"\[(S\d+)\]", ledger_doc))
    dangling = cited - ledger_ids
    for d in sorted(dangling):
        problems.append(f"citation [{d}] does not resolve to any Source Ledger entry")

    cited_a = set(re.findall(r"\[(A\d+)\]", ledger_doc))
    dangling_a = cited_a - assumption_ledger_ids
    for d in sorted(dangling_a):
        problems.append(f"citation [{d}] does not resolve to any Assumption Ledger entry")

    # 1a. Reader legibility of the tags (internal documents; an external one keeps its
    #     numbered References). Three tags stacked in a row render as three links crammed
    #     into one place, and a ledger that has a Short column but leaves a cited row's cell
    #     blank renders that row as a clumsy trimmed title. Warnings, not failures: no
    #     document has been calibrated against them yet.
    if not external:
        stacked = 0
        for ln in doc.splitlines():
            if ln.lstrip().startswith(("|", ">", "#", "```")):
                continue  # tables and headings are not prose; the ledger itself is a table
            stacked += len(re.findall(r"(?:\[[SA]\d+\]){3,}", ln))
        if stacked:
            warnings.append(
                f"{stacked} run(s) of three or more stacked tags, e.g. [S1][S2][S3]: a reader "
                "gets three links in one place. Cite the two that carry the claim, or split it "
                "(gtm.py render-refs turns tags into named links)"
            )
        own_rows = extract_ledger(ledger_doc)
        if own_rows and any(re.search(r"\|\s*Short\s*\|?\s*$", ln, re.I)
                            for ln in ledger_doc.splitlines() if ln.lstrip().startswith("| ID")):
            blank = sorted(r["id"] for r in own_rows if r["id"] in cited and not r["short"])
            if blank:
                warnings.append(
                    f"{len(blank)} cited ledger row(s) have a blank Short name ({', '.join(blank[:8])}"
                    f"{', ...' if len(blank) > 8 else ''}): readers see a trimmed title instead. "
                    "Fill the cell with two to four words a reader recognises"
                )

    # 1b. An external document resolves its own citations. Two failures, and the second
    #     is the one that actually goes wrong: a numbered reference pointing at no row,
    #     and an internal tag left in the published body where a buyer reads it.
    ref_ids = {r["id"] for r in references}
    if external:
        cited_refs = set(re.findall(r"\[(\d+)\]", doc))
        if not ref_ids:
            problems.append(
                "audience: external but there is no `## References` table — an external "
                "document's citations have to resolve inside the document"
            )
        for d in sorted(cited_refs - ref_ids, key=int):
            problems.append(f"reference [{d}] does not resolve to any References row")
        for o in sorted(ref_ids - cited_refs, key=int):
            warnings.append(f"reference [{o}] is listed but never cited")

        leaked = sorted(set(re.findall(r"\[(S\d+|A\d+|Inferred|Assumption)\]", published_body)))
        if leaked:
            problems.append(
                "internal evidence tags in the published body: "
                + ", ".join(f"[{t}]" for t in leaked[:8])
                + " — an external document cites numbered references; [S#], [Inferred] "
                  "and [Assumption] belong in the not-for-external appendix"
            )

    # 1b-ii. Evidence presentation, for external documents only.
    #
    # `design-check` already fails the site on an uncaptioned table and on more
    # than one <h1>, because a reader cannot judge a number whose scope nobody
    # stated. A whitepaper handed to the same buyer is the same obligation in a
    # different medium, and `design-floor.md` 6 is written to generalise. What
    # does not travel is everything below it: the token contract is bound to
    # Tailwind's namespaces and the primitives are React components, so neither
    # has anything to bind to in Markdown. These three rules are the part that
    # does.
    #
    # Two of the three warn rather than fail. No external piece has been written
    # yet, so there is nothing to calibrate the caption convention against, and
    # `writing-style.md` is explicit that a gate which cries wolf is a gate
    # writers learn to skip. Promote them once content-writer has run.
    if external:
        h1s = re.findall(r"^#\s+\S.*$", published_body, re.M)
        if len(h1s) > 1:
            problems.append(
                f"{len(h1s)} top-level headings in the published body — an external piece "
                "makes one claim and carries one title; the rest are `##`"
            )
        # A caption is the line immediately before or after the table block that
        # is neither blank nor part of the table. Bold or italic lead-ins ("Table
        # 2 — ...") are the usual shape and both read as prose here.
        body_lines = published_body.splitlines()
        in_table = False
        uncaptioned = 0
        # The reference apparatus is not an evidence table. A References or ledger
        # table is read as a lookup, its columns are named by the section it sits
        # under, and captioning it would be noise. Same set the untagged-statistic
        # check already skips, for the same reason.
        apparatus = ("references", "source ledger", "assumption ledger", "contents")
        section = ""
        for i, ln in enumerate(body_lines):
            if ln.startswith("## "):
                section = ln[3:].strip().lower()
            if section.startswith(apparatus):
                in_table = ln.lstrip().startswith("|")
                continue
            row = ln.lstrip().startswith("|")
            if row and not in_table:
                in_table = True
                before = next((body_lines[j].strip() for j in range(i - 1, -1, -1)
                               if body_lines[j].strip()), "")
                end = next((j for j in range(i, len(body_lines))
                            if not body_lines[j].lstrip().startswith("|")), len(body_lines))
                after = next((body_lines[j].strip() for j in range(end, len(body_lines))
                              if body_lines[j].strip()), "")
                if not (_looks_like_caption(before) or _looks_like_caption(after)):
                    uncaptioned += 1
            elif not row:
                in_table = False
        if uncaptioned:
            warnings.append(
                f"{uncaptioned} table(s) with no caption line — a reader outside this company "
                "cannot tell what a column counts, over what period, across what population"
            )
        no_alt = [m.group(0) for m in re.finditer(r"!\[\s*\]\([^)]*\)", published_body)]
        if no_alt:
            warnings.append(
                f"{len(no_alt)} image(s) with empty alt text — the caption is the evidence, "
                "and a reader on a screen reader gets nothing without it"
            )

    # 1c. A document with numbered sections has to still have all of them. Cutting a
    #     section is the normal, healthy edit, and it is also the one edit that silently
    #     breaks a document from the inside: the heading sequence gains a hole, and every
    #     "Section 9" elsewhere in the document now points at nothing. Neither failure is
    #     visible to any other check here, because every individual line stays well formed.
    #     Applies to any document with numbered headings rather than only to external ones,
    #     since the spec and strategy.md are numbered the same way and cut sections too.
    #     Cross-document references in this repo are written §N and are deliberately not
    #     matched; only the self-referential English form "section N" is.
    heads = [int(m.group(1)) for m in re.finditer(r"^#{2,3}\s+(\d+)\.\s", doc, re.M)]
    if len(heads) >= 2:
        have = set(heads)
        gaps = [n for n in range(min(heads), max(heads) + 1) if n not in have]
        if gaps:
            problems.append(
                "numbered sections skip "
                + ", ".join(str(g) for g in gaps)
                + f" (headings run {min(heads)} to {max(heads)}) — renumber the sections "
                  "after the cut and re-resolve every cross-reference to them"
            )
        dangling_secs: dict[str, list[int]] = {}
        for m in re.finditer(
            r"\bsections?\s+((?:\d+)(?:\s*(?:,|and|to|through|&)\s*\d+)*)", doc, re.I
        ):
            for num in re.findall(r"\d+", m.group(1)):
                if int(num) not in have:
                    dangling_secs.setdefault(num, []).append(doc[: m.start()].count("\n") + 1)
        for num, lines in sorted(dangling_secs.items(), key=lambda kv: int(kv[0])):
            problems.append(
                f"reference to section {num}, which this document has no heading for, on "
                + ("line " if len(lines) == 1 else "lines ")
                + ", ".join(str(n) for n in lines)
            )

    # 2. Factual-looking claims need a tag. A number in a sentence with no
    #    [S#]/[A#]/[Inferred]/[Assumption] nearby is exactly how slop gets in.
    for sec in re.split(r"\n---\n", ledger_doc):
        head = (re.search(r"^## (.+)$", sec, re.M) or [None, "?"])[1]
        if head in ("Contents", "Source Ledger", "Assumption Ledger", "References", "?"):
            continue
        for ln in sec.splitlines():
            s = ln.strip()
            if not s or s.startswith(("|", ">", "#", "```")):
                continue
            has_stat = re.search(r"\b\d+(\.\d+)?\s?(%|x\b|million|billion|k\b|M\b|B\b)", s)
            tagged = re.search(r"\[S\d+\]|\[A\d+\]|\[Inferred\]|\[Assumption\]", s)
            if external and not tagged:
                tagged = re.search(r"\[\d+\]", s)  # numbered reference, checked above
            if has_stat and not tagged:
                problems.append(f'untagged statistic in "{head}": {s[:90]}…')

    # 3. Recommendations need a kill criterion.
    exec_sec = re.search(r"## Execution Plan.*?(?=\n---\n|\Z)", ledger_doc, re.S)
    if exec_sec:
        body = exec_sec.group(0)
        if not re.search(r"(?i)kill criterion|kill if|stop if|abandon if", body):
            problems.append("Execution Plan has no kill criteria — every experiment needs one")
        if not re.search(r"(?i)owner", body):
            warnings.append("Execution Plan names no owners")

    # 3d. A Friday review carries its actions as data beside it, for the console's cards.
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}-week\.md", target.name):
        wp, ww = week_actions_problems(doc, target.with_suffix(".json"), paths.root)
        problems += wp
        warnings += ww

    # 3c. A bylined piece built from its author's own answers (`voice: author`, written by
    # content-interviewer) may keep a word a house rule bans, because rewording the author to
    # pass a rule is the one edit that piece cannot take: it raises the model-written share the
    # piece exists to keep low. The author lists each such word under `author_exceptions:` in
    # the frontmatter, and Appendix A must name it too, so the exception is a decision a
    # reviewer can read rather than a silent pass. Only the style, slop and lexicon hits on a
    # logged term turn into warnings. Citations, leaked tags, untagged statistics and every
    # other check are untouched. An exception listed but not logged changes nothing and warns.
    author_ok: list[str] = []
    if str(doc_fm.get("voice", "")).strip().lower() == "author":
        appx = re.search(r"^##\s+Appendix A\b.*", doc, re.M | re.S)
        appx_low = appx.group(0).lower() if appx else ""
        for t in doc_fm.get("author_exceptions") or []:
            t = str(t).strip().lower()
            if t and t in appx_low:
                author_ok.append(t)
            elif t:
                warnings.append(f'author_exceptions lists "{t}" but Appendix A does not log it, '
                                "so it still fails: log it there or cut it")

    # 3d. Person and stance, external pieces only (writing-style.md rule 12). Warnings.
    if external:
        advisory.extend(person_warnings(doc_fm, published_body))

    def _excepted(m: "re.Match[str]") -> bool:
        # The kept term must sit inside the match. Never the reverse: a style match is often one
        # character (an em dash), and a term containing it would except every one in the file.
        hit = m.group(0).lower()
        return any(t in hit for t in author_ok)

    def _hit(m: "re.Match[str]", msg: str) -> None:
        if _excepted(m):
            advisory.append(f"{msg} (kept by the author: author_exceptions, logged in Appendix A)")
        else:
            problems.append(msg)

    # 4. Slop detector, in two tiers.
    #
    # SLOP_HARD fails the build. Every phrase here is marketing filler in every context a
    # document in this repo could plausibly use it in, so a hit is a defect, not a judgement
    # call. `.cline/shared/references/verify-rules.md` has always said `verify` fails on slop
    # vocabulary; before this it only warned, and the success banner printed "prose style clean"
    # anyway.
    SLOP_HARD = [
        r"(?i)\bleverage synerg", r"(?i)\bbest-in-class\b", r"(?i)\bgame[- ]chang",
        r"(?i)\bparadigm shift\b", r"(?i)\bseamlessly integrat", r"(?i)\bworld-class\b",
        r"(?i)\brevolutioniz", r"(?i)\bcutting[- ]edge\b", r"(?i)\bin today's fast-paced\b",
    ]
    # SLOP_SOFT stays a warning. Each of these has a real technical sense in this domain
    # (a feature flag unlocks, a severity or a z-index is elevated), so promoting them
    # would fail documents that are using the word correctly.
    #
    # "harness" is the one that needed a narrower rule rather than a softer one. The
    # market settled on it as the noun for the layer above the model while this list
    # still banned it outright, which put a warning on every report that covered the
    # subject honestly. So the qualified noun passes — "agent harness", "test harness",
    # "harness engineering" — and the bare word still warns, because bare "harness" in
    # prose is almost always the AI-tell verb.
    SLOP_SOFT = [
        r"(?i)\bunlock(?:s|ed|ing)?\b",
        # Qualified passes, bare warns. A hyphen or a dot on either side means this is a
        # slug, a wikilink or a code identifier rather than prose, and those are not the
        # writer's word choice.
        # \s, not a space: a wrapped line puts "agent" at one line's end and "harness" at the next.
        r"(?i)(?<!agent\s)(?<!test\s)(?<!eval\s)(?<!validation\s)(?<!evaluation\s)(?<!-)(?<!\.)"
        r"\bharness(?:es|ed|ing)?\b(?!-)(?!\.)(?!\s+engineering)",
        r"(?i)\belevat(?:e|es|ed|ing)\b",
    ]
    # Slop in a URL slug or a quoted competitor claim is *their* slop, not ours: a check
    # that cries wolf on the Source Ledger teaches the writer to ignore it. Prose lines
    # only: no table rows, no blockquotes, no URLs, no fenced code.
    #
    # Two more exemptions matter now that the hard tier fails the build. A quoted span is
    # someone else's words, and an emphasized span is nearly always the document naming a
    # word rather than using it — a brand kit banning "game-changing" must be able to write
    # it down. Strip the list marker FIRST: a leading "* " otherwise pairs with the
    # emphasis markers and swallows the rest of the line.
    in_fence = False
    prose_lines: list[str] = []
    for ln in ledger_doc.splitlines():
        if ln.lstrip().startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence or ln.lstrip().startswith(("|", ">")) or "http" in ln:
            continue
        ln = re.sub(r"^\s*[-*+]\s+", "", ln)
        # Inline code is the strongest naming signal a Markdown document has. A rule
        # file quoting a frontmatter value, or a brand kit writing down the key it
        # bans, is describing a string rather than using it. Stripped before the
        # quote and emphasis passes because a code span can contain either.
        ln = re.sub(r"`[^`]*`", " ", ln)
        ln = re.sub(r"\"[^\"]*\"", " ", ln)
        ln = re.sub(r"\*[^*]+\*", " ", ln)
        prose_lines.append(ln)
    prose = "\n".join(prose_lines)
    # A quotation that wraps across a line break defeats the per-line pairing above: the
    # opening quote is on one line and the closing quote on the next, so neither line
    # contains a pair and both survive. Prose wraps at 95 characters in this repo, so a
    # quoted competitor phrase lands astride a break often. Pair once more across the
    # joined text, bounded to a single newline, so one stray unbalanced quote can never
    # swallow a region of the document.
    prose = re.sub(r'"[^"\n]*\n[^"\n]*"', "\n", prose)

    # A tracked company's own name is exempt from the word lists, in its exact form only.
    named_spans = [mm.span() for n in company_names(paths)
                   for mm in re.finditer(rf"(?<![\w-]){re.escape(n)}(?![\w-])", prose)]

    def _named(m: "re.Match[str]") -> bool:
        return any(a <= m.start() and m.end() <= b for a, b in named_spans)

    def _slop_hit(m: "re.Match[str]") -> str:
        return f"slop phrase: …{prose[max(0, m.start() - 30):m.end() + 30]}…".replace("\n", " ")

    for pat in SLOP_HARD:
        for m in re.finditer(pat, prose):
            if not _named(m):
                _hit(m, _slop_hit(m))
    for pat in SLOP_SOFT:
        for m in re.finditer(pat, prose):
            if not _named(m):
                advisory.append(_slop_hit(m))

    # 4b. Style gate (.cline/shared/references/writing-style.md). Hard failures, with a
    # deliberately conservative list: an em dash is unambiguous, and these phrases are
    # near-certain AI tells. The broader vocabulary list stays prompt-level.
    # The second block comes from rule 9 (vendored no-ai-slop, see
    # .cline/shared/vendor/no-ai-slop/PIN.json) — same conservatism applies.
    STYLE = [
        r"\u2014",
        r"(?i)\bdelve[ds]?\b",
        r"(?i)\btapestry\b",
        r"(?i)\bever-evolving\b",
        r"(?i)\bit(?:'|’)s important to note\b",
        r"(?i)\blook no further\b",
        r"(?i)\bin conclusion\b",
        r"(?i)\bnot just\b[^.]{0,80}?\bbut\b",
        r"(?i)\bsupercharg",
        r"(?i)\bunleash",
        r"(?i)\bin a world (?:where|that)\b",
        r"(?i)\blet(?:'|’)s dive in\b",
        r"(?i)\bthe reality is\b",
        # Rule 9 (no-ai-slop) additions:
        r"(?i)\bit(?:'|’)s worth noting\b",
        r"(?i)\bat the end of the day\b",
        r"(?i)\bhere(?:'|’)s the thing\b",
        r"(?i)\bwhat (?:nobody|no one) tells you\b",
        r"(?i)\bwhat most people get wrong\b",
        r"(?i)\bexperts agree\b",
        r"(?i)\bstudies show\b",
        r"(?i)\bwidely regarded as\b",
        r"(?i)\bmarks? a pivotal moment\b",
        r"(?i)\bplays? a vital role\b",
        r"(?i)\bstands? as a testament\b",
        r"(?i)\bindustry reports suggest\b",
        r"(?i)\bmany argue\b",
        r"(?i)\bthe key point is\b",
        r"(?i)\bas you can see\b",
        r"(?i)\bin other words\b",
        r"(?i)\bmeticulous(?:ly)?\b",
        r"(?i)\bintricate\b",
        r"(?i)\bparamount\b",
        r"(?i)\bmultifaceted\b",
        r"(?i)\bembark(?:s|ed|ing)?\b",
    ]
    for pat in STYLE:
        for m in re.finditer(pat, prose):
            if _named(m):
                continue
            _hit(m, f"style violation: …{prose[max(0,m.start()-30):m.end()+30]}…".replace("\n", " "))

    # 4c. The company's own lexicon (brand-contract.md 2.3, via brand-kit.json
    # voice.lexicon). Scans the same `prose` string as 4 and 4b, which is the
    # whole reason this can be a hard gate: the stripping above already exempts
    # fenced code, table rows, blockquotes, URL-bearing lines, quoted spans and
    # emphasised spans. So the spec quoting four competitors who say "software
    # factory" passes, the Source Ledger row citing an article with the phrase in
    # its title passes, and brand-contract.md 2.3 writing its own bans down passes,
    # while the positioning statement using the retired term fails. Naming a term
    # is not using it -- the same carve-out the slop tiers already make.
    def _lex_hit(kind: str, m: "re.Match[str]", tail: str) -> str:
        return (f"{kind}: …{prose[max(0, m.start() - 30):m.end() + 30]}… — {tail}"
                .replace("\n", " "))

    for row in lexicon["refuse"]:
        # scope "external" is for language that is honest in a battlecard or an
        # investor conversation and wrong in front of a buyer. Banning it
        # everywhere would fail the internal documents meant to hold it.
        if row["scope"] == "external" and not external:
            continue
        fix = f'say "{row["instead"]}" instead' if row["instead"] else "cut the sentence"
        # A refused frame is sometimes also somebody's registered product name, and
        # naming a competitor's product is not adopting their frame. The exempt list
        # is matched case-sensitively on purpose, which is what separates a rival's
        # capitalised product name from the lowercase category language we refuse.
        skip = [s for pat in row["exempt"] for s in (m.span() for m in pat.finditer(prose))]
        for m in row["pattern"].finditer(prose):
            if any(a <= m.start() and m.end() <= b for a, b in skip):
                continue
            _hit(m, _lex_hit(f'refused term "{row["term"]}"', m, fix))

    for row in lexicon["own"]:
        # A variant inside an occurrence of the canonical term is not drift: with
        # "software ownership" owned and "ownership" listed as a variant, every
        # correct use would otherwise report itself.
        canonical = [m.span() for m in row["pattern"].finditer(prose)]
        for label, vpat in row["variants"]:
            for m in vpat.finditer(prose):
                if any(a <= m.start() and m.end() <= b for a, b in canonical):
                    continue
                advisory.append(_lex_hit(
                    f'"{label}" stands in for "{row["term"]}"', m,
                    f"decided in {row['decided_in']}"))

    # 5. Proof gaps and unknowns must actually be populated.
    if re.search(r"## Risks.*?\n\s*_?\(?not generated\)?_?", ledger_doc, re.S):
        problems.append("Risks/Unknowns section is empty — the most-skipped and most-valuable section")

    # 6. Retention-policy gate (day-1000 plan step 6). Fires on the two living
    #    documents a session debates with the user: the spec (word budget,
    #    last_reviewed, assumption and source staleness) and strategy.md (word
    #    budget, advisory rather than blocking since 2026-09-14).
    #    A one-off draft under research/content/ has no Review History, no word
    #    budget and no Assumption Ledger of its own to enforce.
    #    The word budget counts PROSE only (prose_words): tables, fenced code,
    #    URLs and citation tags are structure, and their growth must never force
    #    an analysis cut -- ledgers are bounded by row windows and staleness.
    role = None
    if target.resolve() == paths.spec_md.resolve():
        role = "spec"
    # Which of the three documents that render from decision records this is, if any.
    # Independent of `role`, because the retention gates above belong to the two documents a
    # session debates with the user and the records tier belongs to three.
    record_cfg = next(
        (c for c in RECORD_DOCS.values()
         if record_doc_path(c, paths).resolve() == target.resolve()),
        None,
    )

    if role:
        fm_match = re.match(r"^---\n(.*?)\n---", doc, re.S)
        fm = (yaml.safe_load(fm_match.group(1)) or {}) if fm_match else {}
        today_d = date.today()

        grace_until = parse_iso_date(str(fm.get("retention_grace_until", "")))
        in_grace = grace_until is not None and today_d <= grace_until

        def retention_hit(msg: str) -> None:
            if in_grace:
                warnings.append(f"{msg} (in grace until {grace_until.isoformat()}, from gtm.py migrate)")
            else:
                problems.append(msg)

    if role == "spec":
        # A FAIL, not a warning, and not subject to the retention grace window. The five
        # append-only sections were moved out because they only ever grow; a session that
        # appends a ledger row to the document instead of the sidecar puts the growth back
        # and no budget catches it, since prose_words excludes table rows. Six size fixes to
        # the retired memory bank each worked once for exactly this reason: nothing checked.
        split_out = dict(spec_tail_files(paths.spec_md, f.slug))
        if split_out:
            for head, _text in split_sections(strip_frontmatter(doc)):
                if head in split_out:
                    problems.append(
                        f"`## {head}` is back in {target.name}: it was split out to "
                        f"{split_out[head].relative_to(paths.root)}. Append there instead, "
                        f"and read it with `gtm.py spec --sections \"{head}\"`"
                    )
            stray = [
                ln.strip() for ln in doc.splitlines()
                if re.match(r"^\|\s*[SA]\d+\s*\|", ln.strip())
            ]
            if stray:
                problems.append(
                    f"{len(stray)} ledger row(s) are back in {target.name}, starting "
                    f"{stray[0][:60]}...: the ledgers live in "
                    f"{spec_tail_dir(paths.spec_md, f.slug).relative_to(paths.root)}/. "
                    f"`gtm.py migrate --apply` moves a whole section back out"
                )

        prose_total = prose_words(doc)
        if prose_total > COMPANY_WORD_BUDGET:
            retention_hit(
                f"spec is {prose_total} prose words, over the {COMPANY_WORD_BUDGET}-word "
                f"retention budget (tables, URLs and citation tags excluded) -- decide "
                f"aloud what leaves for research/<slug>/wiki/ or the archive; "
                f"`gtm.py validate` prints the per-section breakdown"
            )

        last_reviewed = parse_iso_date(str(fm.get("last_reviewed", "")))
        if last_reviewed:
            days = (today_d - last_reviewed).days
            if days > LAST_REVIEWED_STALE_DAYS:
                retention_hit(
                    f"last_reviewed is {days} days ago (budget {LAST_REVIEWED_STALE_DAYS}) "
                    f"-- revisit the spec with the user before trusting it further"
                )
        else:
            warnings.append("frontmatter last_reviewed is missing or unparseable")

        for a in extract_assumption_ledger(ledger_doc):
            status = a.get("status", "").strip().lower()
            if status in ("retired", "invalidated"):
                continue
            renewed = parse_iso_date(a.get("renewed") or a.get("logged", ""))
            if not renewed:
                warnings.append(f"assumption [{a['id']}] has no Logged date")
                continue
            days = (today_d - renewed).days
            if days > STALE_ASSUMPTION_DAYS:
                retention_hit(
                    f"assumption [{a['id']}] is overdue for renewal ({days} days since "
                    f"logged/renewed, budget {STALE_ASSUMPTION_DAYS}) -- revalidate, "
                    f"renew, or retire it"
                )

        for s in extract_ledger(ledger_doc):
            retrieved = parse_iso_date(s.get("retrieved", ""))
            if not retrieved or s["id"] not in cited:
                continue  # an uncited stale row is a prune candidate, not a build failure
            days = (today_d - retrieved).days
            if days > STALE_LEDGER_DAYS:
                retention_hit(
                    f"source [{s['id']}] retrieved {days} days ago (budget "
                    f"{STALE_LEDGER_DAYS}) and still cited -- re-verify it still holds"
                )

    if role == "spec" and target.name == "company.md":
        # company.md carries strategy.md's derived checks: the market map places rivals
        # against its claims, and section 9 is the operating plan's tests.
        mm_fail, mm_warn = market_map_problems(paths)
        problems.extend(mm_fail)
        warnings.extend(mm_warn)
        testing = find_section(strip_frontmatter(doc), "What we are testing now")
        if testing is None:
            problems.append("company.md has no 'What we are testing now' section: the tests "
                            "campaigns serve, each with a kill criterion")
        elif not re.search(r"(?i)kill criteri|kill if|stop if|abandon if|stop rule", testing):
            problems.append("What we are testing now has no kill criteria — every test needs one")
    # 5c. The records tier: a section over its cap, and a record whose rendered state
    #     disagrees with its status. Both warn, matching strategy.md's own asymmetry: these
    #     documents are decision sheets a human reads, so an overage costs readability where
    #     the spec's costs unread evidence. Generalised from strategy.md to brand-contract.md
    #     and cmo/operating-plan.md on 2026-09-27, which is also when those two got caps.
    #
    #     The anchor check is the one that makes demotion real. `records --demote` flips the
    #     status on disk and cannot edit the document, so without this a demoted record stays
    #     rendered and the section never comes under its cap -- a mechanism with no effect,
    #     which is what the caps were for six days.
    if record_cfg:
        for head, words, _tbl in record_word_breakdown(doc):
            if head == "(preamble)":
                continue
            k = record_section_key(record_cfg, head)
            cap = record_cfg.caps.get(k) if k else None
            if cap and words > cap:
                warnings.append(
                    f"{record_cfg.label} section {k} is {words} prose words, over its "
                    f"{cap}-word cap by {words - cap} -- re-render the section from its active "
                    f"records first, which drops any prose no active record still owns; demote "
                    f"one with `gtm.py records --doc {record_cfg.key} --demote <id>` only if it "
                    f"is still over. Do not shave."
                )
        for r in load_records(record_cfg, paths):
            anchor = str(r.get("anchor", "")).strip()
            if not anchor:
                continue
            present = anchor in doc
            status = str(r.get("status", "active"))
            if status == "active" and not present:
                warnings.append(f"active decision record {r['id']} is not rendered: its "
                                f"anchor \"{anchor}\" is missing from {record_cfg.label}")
            elif status != "active" and present:
                warnings.append(f"{status} decision record {r['id']} is still rendered: its "
                                f"anchor \"{anchor}\" is in {record_cfg.label}")

    # 5d. The campaign plan's Amendment Log is append-only by name, and 2 of its 182 words
    #     are prose, so no prose cap will ever see it grow. Same window as the spec's Review
    #     History, and the same reason: an append-only table in a document four skills read
    #     is the growth the 2026-09-27 split removed from the spec. Moving the rows is a hand
    #     edit here -- `migrate` owns the spec's policy, not this document's.
    if target.name == "plan.md" and target.parent.name == "campaigns":
        for head, text in split_sections(strip_frontmatter(doc)):
            if heading_slug(head) != "amendment-log":
                continue
            rows = len(data_rows(parse_table(text)[2]))
            if rows > AMENDMENT_LOG_WINDOW:
                warnings.append(
                    f"Amendment Log is {rows} rows, over the {AMENDMENT_LOG_WINDOW}-row "
                    f"window by {rows - AMENDMENT_LOG_WINDOW} -- move the oldest rows to "
                    f"research/{paths.slug}/campaigns/amendment-log-archive.md, the way the spec's "
                    f"Review History is windowed"
                )
    # 6b. Cross-document freshness (generalises the strategy-only derived_from check
    #     this replaced). Four frontmatter fields pin a document to the one it was
    #     derived from, and until now nothing opened them: in the instance this check
    #     was written for, both brand specifications sat pinned to a strategy two
    #     versions ahead of them, for two days, with every gate green. Warning tier on
    #     purpose. A document deliberately left
    #     pinned to an older decision is a session's judgment call, but it must never
    #     be invisible; failing here would force every strategy session to touch four
    #     documents, which is the coupling the document split exists to prevent.
    for field in REF_FIELDS:
        raw = doc_fm.get(field)
        if not raw:
            continue
        name, pinned_date, pinned_ver = parse_ref_field(raw)
        if not name:
            warnings.append(f"frontmatter {field} names no .md file: {raw!r}")
            continue
        ref_path = resolve_ref_target(name, target, paths)
        if ref_path is None:
            warnings.append(f"frontmatter {field} points at {name}, which does not exist")
            continue
        ref_fm = read_doc_frontmatter(ref_path)
        # The stale document is the one doing the pinning, so the rules to load are those of
        # the skill owning `target`, not the one owning what it points at. The session that
        # reads this warning reconciles it, or raises it with the user; it is not handed on.
        owner = DOC_OWNERS.get(target.name)
        where = (f"{target.name} now, under {owner}'s rules, or raise it with the user" if owner
                 else f"{target.name} now, or raise it with the user")
        cur_date = parse_iso_date(str(ref_fm.get("last_reviewed", "")))
        cur_ver = doc_version(ref_fm)
        # A pin that names a version is checked on the version alone. The version moves
        # only when content a downstream document relies on changes, so a trim or a new
        # ledger row upstream moves `last_reviewed` and stales nothing. Comparing dates
        # too is what made every spec edit stale strategy.md and send it round again.
        # A date-only pin keeps the date check, so an older clone's pins still work.
        if pinned_ver:
            pinned_date = None
        if pinned_date and cur_date and pinned_date != cur_date:
            moved = "the decision moved" if cur_date > pinned_date else "the pin is ahead of the file"
            warnings.append(
                f"{field} pins {name} at {pinned_date.isoformat()} but {name} was last "
                f"reviewed {cur_date.isoformat()} -- {moved}; reconcile {where}"
            )
        if pinned_ver and cur_ver and pinned_ver.lstrip("v") != cur_ver.lstrip("v"):
            warnings.append(
                f"{field} pins {name} at v{pinned_ver} but {name} is v{cur_ver} -- "
                f"reconcile {where}"
            )

    # 6c. Stale copies of a retired figure, swept across the repo when the master itself is
    #     checked. A strategy session changing a figure sees every copy it left behind at once,
    #     instead of the user finding them file by file, and fixes them there under each owning
    #     skill's rules. Warning tier because concerns are flagged, never enforced: the user may
    #     choose to keep a copy, and that choice should not block the strategy commit.
    if target.name in ("strategy.md", "company.md"):
        if retired_figures(target) is None:
            problems.append(f"{target.name} has no '### Terms we own' table: claims-sweep and this "
                            "check would sweep nothing. Restore the table under Messaging")
        stale = claims_sweep(paths.root)
        for rel, i, syn, own in stale[:12]:
            warnings.append(f"{rel}:{i} still says retired '{syn}'; the owned form is '{own}' "
                            f"({target.name} Terms we own)")
        if len(stale) > 12:
            warnings.append(f"{len(stale) - 12} more retired-figure line(s): run gtm.py claims-sweep")

    # 7. Link liveness (opt-in; it's a network call per source). Reads `ledger_doc`, so the
    #    spec's split-out ledger is still checked: taken from `doc` this silently checked
    #    nothing the moment the rows moved out, which is the quietest way a gate can fail.
    #    The count is printed below for the same reason.
    checked_urls = 0
    if args.links:
        urls = [s["url"] for s in extract_ledger(ledger_doc)] + [r["url"] for r in references]
        checked_urls = len(urls)
        with httpx.Client(headers={"User-Agent": UA}, timeout=15.0, follow_redirects=True) as c:
            for u in urls:
                try:
                    r = c.head(u)
                    if r.status_code >= 400:
                        r = c.get(u)  # some hosts refuse HEAD
                    if r.status_code in (403, 419, 429):
                        # Throttled or bot-refused, not dead: the page may be fine for a
                        # reader. A WAF answers the honest research UA with 403 as often as
                        # 429 (undo.io, 2026-10-20), and Hacker News answers it with 419
                        # "Sorry" (2026-10-21). Warn like a timeout; never disguise the UA to get past it.
                        warnings.append(f"source refused the checker ({r.status_code}), not verified live: {u}")
                    elif r.status_code >= 400:
                        problems.append(f"dead source link ({r.status_code}): {u}")
                except Exception as e:
                    warnings.append(f"unreachable source ({type(e).__name__}): {u}")

    print(f"verify: {target}")
    print(f"  citations used: {len(cited)}   ledger entries: {len(ledger_ids)}"
          + (f"   source URLs checked: {checked_urls}" if args.links else ""))
    if external:
        print(f"  audience: external   references listed: {len(ref_ids)}")
    if warnings:
        print(f"\n  {len(warnings)} warning(s), act now:")
        for w in warnings[:20]:
            print(f"    ~ {w}")
    if advisory:
        print(f"\n  {len(advisory)} advisory note(s), for the reviewer: no edit needed, leave the"
              " wording unless you judge it wrong")
        for w in advisory[:20]:
            print(f"    · {w}")
    if problems:
        print(f"\n  {len(problems)} PROBLEM(S) — report is not publishable:")
        for p in problems[:40]:
            print(f"    ✗ {p}")
        sys.exit(1)
    # Don't claim a clean bill of health over the top of warnings the writer just scrolled
    # past: passing the gate and having nothing to fix are different results.
    # Only claim the lexicon when one actually ran. A company with no brand kit
    # gets the banner it has always had, rather than credit for a check that
    # never happened.
    lex_n = len(lexicon["refuse"]) + len(lexicon["own"])
    lex_note = f", {lex_n} lexicon term(s) clear" if lex_n else ""
    if getattr(args, "record", False):
        print(f"\n  {record_warnings(target, raw_doc, advisory)}")
    if warnings or advisory:
        tail = [f"{len(warnings)} act-now warning(s) above are not blocking"] if warnings else []
        if advisory:
            tail.append(f"{len(advisory)} advisory note(s) are the reviewer's call; this document is done"
                        " unless an act-now warning remains")
        print("\n  ✓ passed: every stat is tagged, every citation resolves, kill criteria present. "
              + "; ".join(tail) + ".")
    else:
        print("\n  ✓ passed: every stat is tagged, every citation resolves, kill criteria present, "
              f"prose style clean{lex_note}.")


# Mirrors control-panel/server/db/seed.ts's FALLBACK_TARGETS and targetsFile.ts's FALLBACK_BANDS exactly, so a
# scaffolded file and the panel's in-code fallback agree from the first day either is used.
DEFAULT_KPI_TARGETS: dict = {
    "watchBand": 0.15,
    "targets": [
        {"key": "geo.citation_rate.overall", "label": "GEO citation rate", "target": 0.5, "direction": "gte"},
        {"key": "geo.citation_rate.openai", "label": "Citation rate: OpenAI", "target": 0.5, "direction": "gte"},
        {"key": "geo.citation_rate.anthropic", "label": "Citation rate: Anthropic", "target": 0.5, "direction": "gte"},
        {"key": "geo.citation_rate.google", "label": "Citation rate: Gemini", "target": 0.5, "direction": "gte"},
        {"key": "geo.citation_rate.perplexity", "label": "Citation rate: Perplexity", "target": 0.5, "direction": "gte"},
        {"key": "geo.brand_mention_rate.overall", "label": "Brand mention rate", "target": 0.5, "direction": "gte"},
    ],
}


def git_blame_date(root: Path, rel_path: Path, line_no: int) -> str:
    """Best-effort commit date (YYYY-MM-DD) the given 1-based line was introduced on.
    Returns '' on any failure (no git, untracked file, line out of range) -- migrate
    reports a candidate either way, just without a logged date attached."""
    try:
        out = subprocess.run(
            ["git", "blame", "-L", f"{line_no},{line_no}", "--porcelain", "--", str(rel_path)],
            cwd=root, capture_output=True, text=True, timeout=10,
        )
        if out.returncode != 0:
            return ""
        m = re.search(r"^author-time (\d+)$", out.stdout, re.M)
        if not m:
            return ""
        return datetime.fromtimestamp(int(m.group(1)), tz=timezone.utc).strftime("%Y-%m-%d")
    except Exception:
        return ""


def add_short_column(text: str) -> tuple[str, int, list[dict], str]:
    """Give a Source Ledger a trailing `Short` column. Returns (text, rows_added_to,
    rows_with_blank_short, skip_reason). Adds the column with empty cells only: a short
    name is a judgment about what a reader recognises, so migrate scaffolds and lists, and
    a session fills the cells. Idempotent: a ledger that already has the column is left
    alone and only its blank cells are reported."""
    lines = text.split("\n")
    start = next((i for i, ln in enumerate(lines) if re.match(r"^##\s+Source Ledger\s*$", ln)), None)
    if start is None:
        return text, 0, [], "no Source Ledger section"
    end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")), len(lines))
    head = next((i for i in range(start + 1, end) if re.match(r"^\|\s*(ID|#)\s*\|", lines[i], re.I)), None)
    if head is None:
        return text, 0, [], "no ledger table"
    cells = [c.strip() for c in lines[head].strip().strip("|").split("|")]
    added = 0
    if not any(c.lower() == "short" for c in cells):
        if len(cells) != 4:
            return text, 0, [], f"header has {len(cells)} cells, expected 4; left alone"
        lines[head] = lines[head].rstrip() + " Short |"
        if head + 1 < end and re.match(r"^\|[\s:|-]+\|?\s*$", lines[head + 1]):
            lines[head + 1] = lines[head + 1].rstrip() + "---|"
        for i in range(head + 2, end):
            if re.match(r"^\|\s*S\d+\s*\|", lines[i]):
                lines[i] = lines[i].rstrip() + "  |"
                added += 1
    new_text = "\n".join(lines)
    blank = [r for r in extract_ledger(new_text) if not r["short"]]
    return new_text, added, blank, ""


def report_blank_short(blank: list[dict]) -> None:
    if not blank:
        return
    print(f"\n{len(blank)} ledger row(s) need a Short name (2 to 4 words a reader recognises):")
    for r in blank[:40]:
        print(f"  {r['id']}: {r['title'][:80]}")
    if len(blank) > 40:
        print(f"  ... and {len(blank) - 40} more")


def repin_by_version(paths: Paths, dry: bool) -> list[str]:
    """Add the pinned file's version to every date-only pin that is current, so verify
    checks it by version from now on. A pin already stale by date is left alone and
    reported: stamping today's version onto it would declare it current when the
    document still owes the reconcile."""
    docs = sorted(paths.root.glob("*.md"))
    if paths.out.is_dir():
        docs += sorted(q for q in paths.out.rglob("*.md") if ".cache" not in q.parts)
    out: list[str] = []
    for doc in docs:
        text = doc.read_text(encoding="utf-8")
        fm_m = re.match(r"^---\n(.*?)\n---", text, re.S)
        if not fm_m:
            continue
        head = fm_m.group(1)
        new_head = head
        for field in REF_FIELDS:
            m = re.search(rf"^{field}:[ \t]*(.+?)[ \t]*$", new_head, re.M)
            if not m:
                continue
            name, pinned_date, pinned_ver = parse_ref_field(m.group(1))
            if pinned_ver or not name or not pinned_date:
                continue
            ref_path = resolve_ref_target(name, doc, paths)
            if ref_path is None:
                continue
            ref_fm = read_doc_frontmatter(ref_path)
            ver = doc_version(ref_fm)
            if not ver:
                continue
            rel = doc.relative_to(paths.root)
            cur_date = parse_iso_date(str(ref_fm.get("last_reviewed", "")))
            if cur_date != pinned_date:
                out.append(
                    f"report only, {rel}: {field} pins {name} at {pinned_date.isoformat()}, stale by "
                    f"date; reconcile it now under its owner's rules, then pin `(v{ver.lstrip('v')})`"
                )
                continue
            pin = f"{m.group(1)} (v{ver.lstrip('v')})"
            new_head = new_head[:m.start(1)] + pin + new_head[m.end(1):]
            out.append(f"{rel}: {field} -> {pin}")
        if new_head != head and not dry:
            doc.write_text(text[:fm_m.start(1)] + new_head + text[fm_m.end(1):], encoding="utf-8")
    return out


def cmd_migrate(args, paths: Paths) -> None:
    """Idempotent, policy_version-stamped housekeeping for an existing spec that
    predates the day-1000 conventions. Never invents ledger content -- it archives,
    scaffolds, and proposes; a human still decides what an assumption candidate
    means or whether a dangling citation should resolve to a new source."""
    if getattr(args, "file", None):
        # A document with its own embedded ledger (a signal report, a client update): only
        # the Short-column step applies to it, not the spec's policy migration.
        target = Path(args.file)
        if not target.exists():
            die(f"{target} not found")
        text = target.read_text(encoding="utf-8")
        new_text, added, blank, why = add_short_column(text)
        print(f"gtm.py migrate --file {target}: " + ("dry-run (pass --apply to write)" if not args.apply else "apply"))
        if why:
            print(f"  skipped: {why}")
        elif added:
            print(f"  add a trailing Short column to {added} ledger row(s)")
            if args.apply:
                target.write_text(new_text, encoding="utf-8")
                print(f"  wrote {target}")
        else:
            print("  Short column already present.")
        report_blank_short(blank)
        return
    if not paths.spec_md.exists():
        die(f"{paths.spec_md} not found. Run: gtm.py init")
    dry = not args.apply
    f = parse_spec_md(paths.spec_md)
    # 1e. Before anything else: a tail sitting under a slug the spec no longer uses. It has
    #     to move before `doc` is read, because the move rewrites the Appendices paths, and
    #     before step 1d, which would otherwise see five sections nobody split out.
    relocated = relocate_spec_tail(paths.spec_md, f.slug, dry=dry)
    if relocated and not dry:
        f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()

    doc = paths.spec_md.read_text(encoding="utf-8")
    fm_match = re.match(r"^---\n(.*?)\n---\n?", doc, re.S)
    if not fm_match:
        die(f"{paths.spec_md} has no YAML frontmatter to migrate")
    fm = yaml.safe_load(fm_match.group(1)) or {}
    body = doc[fm_match.end():]

    current_version = int(fm.get("policy_version") or 0)
    mode = "dry-run (pass --apply to write)" if dry else "apply"
    print(f"gtm.py migrate: {mode}")
    print(f"policy_version: {current_version} -> {MIGRATE_POLICY_VERSION}")

    # Windowing (steps 1 and 1b) is recurring housekeeping, not a one-time
    # migration: it runs even on a policy-current spec, because `verify` directs
    # an over-window log here and that must not no-op on the version guard.
    already_current = current_version >= MIGRATE_POLICY_VERSION

    actions: list[str] = list(relocated)
    new_body = body
    new_fm = dict(fm)

    # 1d. Split the append-only tail out of the document (2026-09-27; SPEC_TAIL_SECTIONS
    #     says why). Content-detected and idempotent, and it sits in the always-run block
    #     rather than among the one-time steps, so `migrate` is also the remedy when
    #     `verify` reports that one of the five has come back. Nothing to stamp in
    #     policy_version: the trigger is the document's own content, not a version.
    #     It runs before steps 1 and 1c because those two maintain the tail, and after this
    #     the tail is a set of files rather than a set of sections.
    tail_dir = spec_tail_dir(paths.spec_md, f.slug)
    lines = new_body.split("\n")
    spans: list[tuple[str, int, int]] = []
    for i, ln in enumerate(lines):
        if not ln.startswith("## ") or ln[3:].strip() not in SPEC_TAIL_SECTIONS:
            continue
        head = ln[3:].strip()
        end = next((j for j in range(i + 1, len(lines)) if lines[j].startswith("## ")), len(lines))
        spans.append((head, i, end))
    # Iterate in reverse so a deletion never shifts an index still to be used, but report
    # in document order, which is the order a person reads the file in.
    moves: list[str] = []
    removed_starts: list[int] = []
    for head, start, end in reversed(spans):
        dest = tail_dir / SPEC_TAIL_SECTIONS[head]
        rel_dest = dest.relative_to(paths.root)
        block = "\n".join(lines[start:end]).rstrip() + "\n"
        if dest.is_file():
            moves.append(
                f"SKIPPED `## {head}`: it is back in {paths.spec_md.name} while {rel_dest} "
                f"already exists. Move the new row(s) into that file by hand, then delete the "
                f"section. migrate will not merge two ledgers: a duplicated ID costs more than "
                f"a manual move."
            )
            continue
        moves.append(
            f"move `## {head}` ({len(block)} bytes) out of {paths.spec_md.name} -> {rel_dest}"
        )
        removed_starts.append(start)
        if not dry:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(
                spec_tail_header(head, paths.spec_md.name) + "\n" + block, encoding="utf-8"
            )
            lines[start:end] = []
    actions.extend(reversed(moves))
    if removed_starts:
        actions.append(
            "replace them with one `## Appendices (split out of this file)` section naming each "
            "file and the `gtm.py spec --sections` call that prints it"
        )
        if not dry:
            at = min(removed_starts)
            if "## Appendices (split out of this file)" not in "\n".join(lines):
                lines[at:at] = spec_tail_pointer(f.slug, tail_subdir(paths.spec_md)).split("\n")
            new_body = "\n".join(lines)

    # 1. Archive Review History rows beyond the window (day-1000 plan step 7). Since the
    #    split the rows live in research/<slug>/spec/review-history.md, so this edits
    #    whichever of the two actually holds them.
    rh_file = spec_tail_path(paths.spec_md, f.slug, "Review History")
    rh_sidecar = rh_file.is_file()
    rh_source = rh_file.read_text(encoding="utf-8") if rh_sidecar else new_body
    for head, text in split_sections(strip_frontmatter(rh_source)):
        if "review history" not in head.lower():
            continue
        header, sep, rows = parse_table(text)
        data = data_rows(rows)
        if len(data) <= REVIEW_HISTORY_WINDOW or not header:
            break
        old_table = "\n".join([header, sep, *rows])
        if old_table not in rh_source:
            actions.append(
                "SKIPPED Review History archival: the table is not one contiguous block, "
                "so it cannot be rewritten safely. Remove any blank or non-table line "
                "inside it and re-run."
            )
            break
        archived = data[: len(data) - REVIEW_HISTORY_WINDOW]
        kept = data[len(data) - REVIEW_HISTORY_WINDOW :]
        archive_path = paths.out / "spec-history-archive.md"
        actions.append(
            f"archive {len(archived)} Review History row(s) -> "
            f"{archive_path.relative_to(paths.root)} (keep newest {REVIEW_HISTORY_WINDOW})"
        )
        if not dry:
            pointer = (
                f"| {today()} | migrate | Review History | archived {len(archived)} older "
                f"row(s) -> {archive_path.relative_to(paths.root)} |"
            )
            new_table = "\n".join([header, sep, *kept, pointer])
            if rh_sidecar:
                rh_file.write_text(rh_source.replace(old_table, new_table, 1), encoding="utf-8")
            else:
                new_body = new_body.replace(old_table, new_table, 1)
            archive_path.parent.mkdir(parents=True, exist_ok=True)
            with archive_path.open("a", encoding="utf-8") as fh:
                fh.write(f"\n## Archived {today()}\n{header}\n{sep}\n" + "\n".join(archived) + "\n")
        break

    # 1c. Trailing Short column on the Source Ledger (readers see a named link, not [S#]).
    #     Content-detected, so like windowing it runs on a policy-current spec too. Adds empty
    #     cells and lists the rows to name; it never invents a name.
    sl_file = spec_tail_path(paths.spec_md, f.slug, "Source Ledger")
    sl_sidecar = sl_file.is_file()
    sl_source = sl_file.read_text(encoding="utf-8") if sl_sidecar else new_body
    with_short, short_added, short_blank, _why = add_short_column(sl_source)
    if short_added:
        actions.append(
            f"add a trailing Short column to {short_added} Source Ledger row(s) (cells left blank "
            "for a session to fill: migrate does not invent a reader's name for a source)"
        )
        if sl_sidecar:
            if not dry:
                sl_file.write_text(with_short, encoding="utf-8")
        else:
            new_body = with_short
    report_blank_short(short_blank)

    # 1f. Pins by version (2026-10-04). verify used to compare a pin's date with the pinned
    #     file's `last_reviewed`, so any upstream edit staled every document below it, and
    #     the spec, which called its version `spec_version`, could not be pinned any other
    #     way. Content-detected and idempotent, so it sits in the always-run block too.
    fm_changed = False
    if "spec_version" in new_fm and "version" not in new_fm:
        new_fm = {("version" if k == "spec_version" else k): v for k, v in new_fm.items()}
        fm_changed = True
        actions.append(f"rename `spec_version` to `version` in {paths.spec_md.name}'s frontmatter")
    actions.extend(repin_by_version(paths, dry=dry))

    if already_current:
        # Only windowing and the Short column could have produced actions above; the one-time steps
        # (2-5) are all applied on a policy-current spec.
        if not actions:
            print("already current. Nothing to do.")
            return
        print(f"\n{len(actions)} action(s):")
        for a in actions:
            print(f"  - {a}")
        if dry:
            print("\ndry-run: no files written. Re-run with --apply to write these changes.")
            return
        if new_body != body or fm_changed:
            paths.spec_md.write_text(f"---\n{yaml.safe_dump(new_fm, sort_keys=False, allow_unicode=True).rstrip()}\n---\n{new_body}", encoding="utf-8")
            print(f"\nwrote {paths.spec_md}")
        return

    # 2. Scaffold a missing kpi-targets.json (day-1000 plan step 8's control-panel
    #    consumer reads this; the fallback in seed.ts only covers a bootable-empty
    #    template, not a real company clone), or top up an existing one with any
    #    default keys it predates. Additive only: a target the user has tuned keeps
    #    its value, because this file is the shared definition of "on track" and
    #    migrate is not entitled to overrule a human's call on it. Without the top-up
    #    a clone that scaffolded under an earlier policy_version would never see a
    #    newly added metric's target, and the panel would flag it "no target" forever.
    targets_path = paths.out / "kpi-targets.json"
    if not targets_path.exists():
        actions.append(f"scaffold {targets_path.relative_to(paths.root)} with default targets")
        if not dry:
            targets_path.parent.mkdir(parents=True, exist_ok=True)
            targets_path.write_text(json.dumps(DEFAULT_KPI_TARGETS, indent=2) + "\n")
    else:
        try:
            existing = json.loads(targets_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as e:
            existing = None
            print(f"\ncannot read {targets_path.relative_to(paths.root)} ({e}); leaving it alone")
        if isinstance(existing, dict):
            have = {t.get("key") for t in existing.get("targets", []) if isinstance(t, dict)}
            missing = [t for t in DEFAULT_KPI_TARGETS["targets"] if t["key"] not in have]
            if missing:
                actions.append(
                    f"add {len(missing)} missing default target(s) to "
                    f"{targets_path.relative_to(paths.root)}: "
                    f"{', '.join(t['key'] for t in missing)} (existing values untouched)"
                )
                if not dry:
                    existing.setdefault("targets", []).extend(missing)
                    targets_path.write_text(json.dumps(existing, indent=2) + "\n")

    # 3. Bare [Assumption] promotion candidates: proposed, never auto-inserted --
    #    extracting the assumption text and a validation path from a sentence isn't
    #    reliable to automate, so this writes a review list, not a ledger edit.
    candidates = []
    rel_spec = paths.spec_md.relative_to(paths.root)
    for i, ln in enumerate(body.splitlines(), start=1):
        s = ln.strip()
        if "[Assumption]" not in ln or s.startswith((">", "#", "```", "|")):
            continue  # blockquote (the evidence-key legend), heading, fence or table row
        candidates.append({
            "line": i,
            "text": ln.strip(),
            "introduced": git_blame_date(paths.root, rel_spec, i + doc[: fm_match.end()].count("\n")),
        })
    if candidates:
        cand_path = paths.work / "migrate-assumption-candidates.json"
        actions.append(
            f"write {len(candidates)} bare [Assumption] promotion candidate(s) -> "
            f"{cand_path.relative_to(paths.root)} (review, then promote by hand to [A#])"
        )
        if not dry:
            cand_path.write_text(json.dumps(candidates, indent=2))

    # 4. Repo-wide dangling-citation reconciliation: report only. A dangling [S#]/[A#]
    #    needs a human to say what it should have cited -- migrate can't invent that.
    cited_map = repo_wide_citations(paths.root)
    ledger_ids = {s["id"] for s in f.sources}
    assumption_ledger_ids = {a["id"] for a in f.assumptions}
    dangling_s = sorted(i for i in cited_map if i.startswith("S") and i not in ledger_ids)
    dangling_a = sorted(i for i in cited_map if i.startswith("A") and i not in assumption_ledger_ids)
    if dangling_s or dangling_a:
        print(f"\n{len(dangling_s) + len(dangling_a)} dangling citation(s) found repo-wide (not fixed by migrate):")
        for i in dangling_s + dangling_a:
            print(f"  [{i}] cited in: {', '.join(cited_map[i])}")

    # 5. Retention grace period: only granted if the spec, as it stands today, would
    #    actually trip one of verify's retention checks -- an already-compliant spec
    #    gets no grace field, since it doesn't need one.
    today_d = date.today()
    total_words = prose_words(doc)
    would_fail = total_words > COMPANY_WORD_BUDGET
    last_reviewed = parse_iso_date(str(fm.get("last_reviewed", "")))
    if last_reviewed and (today_d - last_reviewed).days > LAST_REVIEWED_STALE_DAYS:
        would_fail = True
    for a in extract_assumption_ledger(body):
        if a.get("status", "").strip().lower() in ("retired", "invalidated"):
            continue
        renewed = parse_iso_date(a.get("renewed") or a.get("logged", ""))
        if renewed and (today_d - renewed).days > STALE_ASSUMPTION_DAYS:
            would_fail = True
    cited = set(re.findall(r"\[(S\d+)\]", doc))
    for s in f.sources:
        retrieved = parse_iso_date(s.get("retrieved", ""))
        if retrieved and s["id"] in cited and (today_d - retrieved).days > STALE_LEDGER_DAYS:
            would_fail = True

    if would_fail:
        grace_until = today_d + timedelta(days=RETENTION_GRACE_DAYS)
        new_fm["retention_grace_until"] = grace_until.isoformat()
        actions.append(
            f"grant retention_grace_until: {grace_until.isoformat()} -- this spec would fail "
            f"verify's retention gate today; the grace window turns those into warnings until "
            f"a real Revisit session catches it up"
        )

    new_fm["policy_version"] = MIGRATE_POLICY_VERSION
    actions.append(f"stamp policy_version: {MIGRATE_POLICY_VERSION}")

    print(f"\n{len(actions)} action(s):")
    for a in actions:
        print(f"  - {a}")

    if dry:
        print("\ndry-run: no files written. Re-run with --apply to write these changes.")
        return

    new_fm_text = yaml.safe_dump(new_fm, sort_keys=False, allow_unicode=True).rstrip("\n")
    new_doc = f"---\n{new_fm_text}\n---\n{new_body}"
    paths.spec_md.write_text(new_doc, encoding="utf-8")
    print(f"\nwrote {paths.spec_md}")


def cmd_blocked(args, paths: Paths) -> None:
    """Print the URLs this repo could not fetch, grouped by host.

    There is no automated drain and there should not be. The surfaces in this
    list are the ones .cline/shared/references/blocked-surfaces.md explains we
    stopped trying to automate: a logged-in person with a browser extension
    reads them better than any script, at no risk to the account."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()
    p = blocked_path(paths)

    if args.clear_host:
        host = domain_of(f"https://{args.clear_host}") or args.clear_host.lower()
        kept = [r for r in read_blocked(paths) if r.get("host") != host]
        p.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in kept))
        print(f"cleared {host} from the blocked queue; {len(kept)} entr(ies) remain.")
        return
    if args.clear:
        n = len(read_blocked(paths))
        p.write_text("")
        print(f"cleared {n} entr(ies) from the blocked queue.")
        return

    rows = read_blocked(paths)
    if not rows:
        print("Blocked queue is empty. Every fetch this repo attempted came back.")
        return

    by_host: dict[str, list[dict]] = {}
    for r in rows:
        by_host.setdefault(r.get("host") or "?", []).append(r)

    lines = [f"# Blocked URLs — {f.company} — {today()}", ""]
    lines.append(f"{len(rows)} URL(s) across {len(by_host)} host(s). These are notes, not")
    lines.append("errors: nothing downstream reads this file.")
    lines.append("")
    for host, rs in sorted(by_host.items(), key=lambda kv: -len(kv[1])):
        reasons = ", ".join(sorted({r.get("reason") or "?" for r in rs}))
        lines.append(f"## {host} — {len(rs)} URL(s), {reasons}")
        for r in sorted(rs, key=lambda r: r.get("last_seen") or ""):
            seen = (r.get("last_seen") or "")[:10]
            times = f", seen {r['count']}x" if int(r.get("count") or 1) > 1 else ""
            lines.append(f"- [{r.get('reason')}, via {r.get('source')}, last {seen}{times}]")
            lines.append(f"  {r.get('url')}")
        lines.append("")
    lines.append("To read these: clip the page into research/<slug>/wiki/raw/ with the Obsidian")
    lines.append("Web Clipper, or pass the URL to `gtm.py wiki-inbox --urls <u...>` once it is")
    lines.append("reachable. `gtm.py blocked --clear` empties the queue; `--clear-host <host>`")
    lines.append("drops one host once you have decided it is not worth chasing.")
    print("\n".join(lines))


def cmd_diff(args, paths: Paths) -> None:
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    idx = paths.work / "harvest-index.json"
    if not idx.exists():
        die("no harvest-index.json — run harvest first")

    prev_path = paths.work / "harvest-index.prev.json"
    cur = json.loads(idx.read_text())
    if not prev_path.exists():
        prev_path.write_text(idx.read_text())
        print("no previous harvest to compare against; baseline saved.")
        return

    prev = json.loads(prev_path.read_text())
    pmap = {
        p["url"]: p["hash"]
        for ent in prev.get("entities", {}).values()
        for p in ent
    }

    changed: list[tuple[str, str]] = []
    added: list[tuple[str, str]] = []
    for ent, ps in cur.get("entities", {}).items():
        for p in ps:
            if p["url"] not in pmap:
                added.append((ent, p["url"]))
            elif pmap[p["url"]] != p["hash"]:
                changed.append((ent, p["url"]))

    prev_ents = set(prev.get("entities", {}))
    new_ents = set(cur.get("entities", {})) - prev_ents

    print(f"# Change report — {f.company} — {today()}\n")
    if new_ents:
        print(f"## New entities in the competitive set ({len(new_ents)})")
        for e in sorted(new_ents):
            print(f"  + {e}")
        print()
    if changed:
        print(f"## Pages that changed ({len(changed)}) — these are the ONLY ones worth re-reading")
        for e, u in changed:
            print(f"  ~ [{e}] {u}")
            print(f"      cache: research/.cache/pages/{cache_key(u)}.json")
        print()
    if added:
        print(f"## New pages ({len(added)})")
        for e, u in added:
            print(f"  + [{e}] {u}")
        print()
    if not (changed or added or new_ents):
        print("Nothing changed since the last harvest. Re-analysis cost: zero tokens.")

    prev_path.write_text(idx.read_text())


def _git_raw(root: Path, *args: str, allow_fail: bool = False) -> str:
    """Run git in the repo root; die if this is not a git working tree.

    allow_fail is for the probes whose failure is an answer rather than an error —
    `rev-parse --verify HEAD` in a repo with no commits — and returns "" instead.
    """
    proc = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True,
    )
    if proc.returncode:
        if allow_fail:
            return ""
        die("this command needs a git working tree; run it from an instance clone")
    return proc.stdout


def _git(root: Path, *args: str) -> list[str]:
    return _git_raw(root, *args).splitlines()


def cmd_changes(args, paths: Paths) -> None:
    """List uncommitted changes as a bounded digest for the review skills."""
    # -z throughout: git C-quotes any path holding a space in its default porcelain
    # output ("research/<slug>/wiki/raw/Some Source.md"), and a quoted path matches no
    # --path prefix, so those files fell out of the digest without a word. NUL-delimited
    # output is never quoted.
    repo = site_repo(paths)
    if repo and any(p.rstrip("/") == "website" for p in (args.path or [])):
        print(f"website/ is a read-only clone of {repo}: site changes are made and reviewed "
              f"there, not here.")
        args.path = [p for p in args.path if p.rstrip("/") != "website"]
        if not args.path:
            return
    status = _git_raw(paths.root, "status", "--porcelain", "-z", "--untracked-files=all")
    if not status.strip("\0"):
        print("Working tree is clean — nothing uncommitted to review.")
        return

    wanted = [p.rstrip("/") for p in (args.path or [])]

    def _in_scope(path: str) -> bool:
        if not wanted:
            return True
        return any(path == w or path.startswith(w + "/") for w in wanted)

    fields = status.split("\0")
    rows: list[tuple[str, str]] = []
    i = 0
    while i < len(fields):
        entry, i = fields[i], i + 1
        if not entry:
            continue
        code, path = entry[:2].strip(), entry[3:]
        if code[:1] in ("R", "C"):
            i += 1  # a rename or copy carries its origin path in the next field
        if _in_scope(path):
            rows.append((code, path))
    if not rows:
        print("No uncommitted changes in scope.")
        return

    # Diff against HEAD, not against the index. `git status` reports a file whose edit
    # is already staged, but a bare `git diff` compares the working tree to the INDEX,
    # so it says nothing about that file and the digest printed it as (+0/-0) — the
    # counts silently vanished exactly when a session had staged its work before asking
    # for the review. Against HEAD the staged and unstaged parts are counted together.
    # A repo with no commits has no HEAD to name, so diff against the empty tree there.
    EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
    head = _git_raw(paths.root, "rev-parse", "--verify", "--quiet", "HEAD", allow_fail=True)
    base = "HEAD" if head.strip() else EMPTY_TREE

    numstat: dict[str, tuple[int, int]] = {}
    fields = _git_raw(paths.root, "diff", "--numstat", "-z", base).split("\0")
    i = 0
    while i < len(fields):
        rec, i = fields[i], i + 1
        parts = rec.split("\t")
        if len(parts) != 3 or not (parts[0].isdigit() and parts[1].isdigit()):
            continue
        path = parts[2]
        if not path:  # a rename holds its two paths in the following fields
            path = fields[i + 1] if i + 1 < len(fields) else ""
            i += 2
        if path:
            numstat[path] = (int(parts[0]), int(parts[1]))

    def _lines(p: str) -> int:
        fp = paths.root / p
        try:
            return sum(1 for _ in fp.open(encoding="utf-8", errors="replace"))
        except OSError:
            return 0

    tracked = [p for c, p in rows if c != "??"]
    untracked = [p for c, p in rows if c == "??"]

    print(f"# Uncommitted changes — {today()}\n")
    if tracked:
        print(f"## Modified or staged files ({len(tracked)})\n")
        for p in tracked:
            a, d = numstat.get(p, (0, 0))
            print(f"  ~ {p}  (+{a}/-{d})")
    if untracked:
        print(f"\n## Untracked (new) files ({len(untracked)})\n")
        for p in untracked:
            n = _lines(p)
            print(f"  + {p}  ({n} lines)" if n else f"  + {p}  (binary)")
    print("\nRead this digest, then pull only the files that matter. Full diffs stay out of context.")


# ---------------------------------------------------------------- wiki (research knowledge base)
#
# The wiki is an Obsidian vault at research/<slug>/wiki/: raw/ holds immutable
# user-curated sources, the model writes and maintains the wiki pages, and these
# commands do ALL the bulk I/O (hashing, extraction, candidate fetching) so the
# model only ever reads bounded digests plus the per-source extracted file it is
# actively ingesting. Conventions live in .cline/shared/references/wiki-schema.md;
# the workflow lives in .cline/skills/wiki/SKILL.md.

WIKI_KINDS = {
    ".md": "text", ".markdown": "text", ".txt": "text",
    ".html": "html", ".htm": "html",
    ".pdf": "pdf",
    ".png": "image", ".jpg": "image", ".jpeg": "image",
    ".gif": "image", ".webp": "image",
}


def wiki_dirs(paths: Paths) -> dict[str, Path]:
    root = paths.out / "wiki"
    return {
        "root": root,
        "raw": root / "raw",
        "inbox": root / "raw" / "inbox",
        "work": root / "work",
        "extracted": root / "work" / "extracted",
        "state": root / "work" / "wiki-state.json",
        "pending": root / "work" / "pending.json",
        "chatter": root / "work" / "chatter",
        "accepted": root / "work" / "wiki-accepted.json",
        "signals": root / "signals",
    }


# What a lens is derived from, by `##` section title (number ignored). The spec's five are the
# ones /wiki Phase 0 names; strategy.md's are the Disease, Category and Messaging.
LENS_SPEC_SECTIONS = ("Company Overview", "ICP Search Behaviors", "Ecosystem & Communities",
                      "Competitive Landscape", "Strategic Growth Vectors & GTM Motion")
LENS_STRATEGY_SECTIONS = ("The Disease", "The Category", "Messaging")
# company.md replaces both documents: one lens source, read by section title.
LENS_COMPANY_SECTIONS = ("Positioning", "Messaging", "ICP segments and triggers", "Buyers")
# Sweeps a term must be searched in, matching nothing, before `wiki-recall --yield`
# proposes it as dead. An assumption, about a fortnight of daily sweeps.
LENS_DEAD_SWEEPS = 4


def _lens_doc_hash(path: Path, wanted: tuple[str, ...]) -> str | None:
    if not path.is_file():
        return None
    keys = {section_key(w) for w in wanted}
    secs = split_sections(strip_frontmatter(path.read_text(encoding="utf-8")))
    body = "\n".join(f"## {h}\n{t.strip()}" for h, t in secs if section_key(h) in keys)
    return hashlib.sha256(body.encode()).hexdigest()[:12] if body else None


def lens_sources(paths: Paths, d: dict[str, Path]) -> dict[str, str]:
    """{source: hash} for everything the lens is derived from. A date says the spec was
    reviewed; a hash says the sections the lens reads changed, which is the question.
    The spec v3 review on 2026-10-21 moved ownership facts the lens never reads and
    still marked it stale, while strategy.md and the site, both read at derivation,
    were never checked at all. The wiki's theme pages count because a new theme the
    lens has no phrase for is the lens falling behind the vault it ranks."""
    out: dict[str, str] = {}
    pairs = ((("company", paths.spec_md, LENS_COMPANY_SECTIONS),)
             if paths.spec_md.name == "company.md" else
             (("spec", paths.spec_md, LENS_SPEC_SECTIONS),
              ("strategy", paths.root / "strategy.md", LENS_STRATEGY_SECTIONS)))
    for name, path, secs in pairs:
        h = _lens_doc_hash(path, secs)
        if h:
            out[name] = h
    site = paths.root / "website"
    if site.is_dir():
        try:
            data = _sr_read_site(site, paths.root)
            said = json.dumps([data.get("pages"), data.get("posts")], sort_keys=True)
            out["website"] = hashlib.sha256(said.encode()).hexdigest()[:12]
        except Exception as e:  # a half-built site must not stop a sweep
            eprint(f"  lens: could not read the site for its hash ({type(e).__name__})")
    themes = d["root"] / "themes"
    if themes.is_dir():
        names = sorted(p.stem for p in themes.glob("*.md"))
        if names:
            out["wiki"] = hashlib.sha256("\n".join(names).encode()).hexdigest()[:12]
    return out


def lens_status(d: dict[str, Path], spec_last_reviewed: str, paths: Paths | None = None) -> dict:
    """Is work/lens.json still describing the spec it was derived from?

    The lens decides what every sweep ranks and what expert mode auto-files, so a
    lens derived from a superseded spec quietly degrades everything downstream and
    nothing else in the repo would notice. The check is mechanical (two dates), the
    refresh is not, which is why this reports and never rewrites.

    state: "missing" | "stale" | "fresh" | "undated"
    """
    lp = d["work"] / "lens.json"
    out: dict = {"path": lp, "state": "missing", "generated": "", "spec_reviewed": "",
                 "spec_last_reviewed": spec_last_reviewed or "", "terms": 0, "pinned": 0}
    if not lp.exists():
        return out
    try:
        lens = json.loads(lp.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        out["state"] = "unreadable"
        return out
    out["generated"] = str(lens.get("generated", "")).strip()
    out["spec_reviewed"] = str(lens.get("spec_reviewed", "")).strip()
    out["terms"] = len(lens_phrases(lens))
    pinned = lens.get("pinned") or {}
    out["pinned"] = len(pinned.get("terms") or []) + len(pinned.get("themes") or [])
    derived = lens.get("derived_from") or {}
    if derived and paths is not None:
        # Content hashes, stamped by `wiki-recall --stamp`, beat dates: they name the
        # source that moved and stay quiet when a review touched nothing the lens reads.
        now = lens_sources(paths, d)
        out["moved"] = sorted(k for k in set(now) | set(derived) if now.get(k) != derived.get(k))
        out["state"] = "stale" if out["moved"] else "fresh"
        return out
    spec_d = parse_iso_date(spec_last_reviewed)
    # spec_reviewed records which spec revision the lens was derived FROM; generated
    # is when the derivation happened. Compare against whichever the lens recorded,
    # preferring the explicit provenance field.
    base = parse_iso_date(out["spec_reviewed"]) or parse_iso_date(out["generated"])
    if not spec_d or not base:
        out["state"] = "undated"
        return out
    out["state"] = "stale" if spec_d > base else "fresh"
    out["behind_days"] = (spec_d - base).days if spec_d > base else 0
    return out


def lens_notice(st: dict) -> list[str]:
    """One or two lines naming the problem and who fixes it. Shared so the sweep's
    stderr notice and the signal bundle's warning cannot drift apart."""
    if st["state"] == "stale" and st.get("moved"):
        return [
            f"lens is STALE: {', '.join(st['moved'])} changed since the lens was derived"
            f" ({st['generated'] or 'undated'}).",
            "Ranking, sweep proposals and expert-mode auto-accept are running on a superseded"
            " read. Refresh from the sources named, then `wiki-recall --stamp`.",
        ]
    if st["state"] == "stale":
        return [
            f"lens is STALE: derived from spec {st['spec_reviewed'] or st['generated']},"
            f" spec last_reviewed is {st['spec_last_reviewed']}"
            f" ({st.get('behind_days', 0)} days behind).",
            "Ranking, sweep proposals and expert-mode auto-accept are all running on a"
            " superseded read of the category. Refresh it in /wiki Phase 1.",
        ]
    if st["state"] == "missing":
        return [
            "no work/lens.json: the sweep is ranking on the spec's company and competitor"
            " names alone.",
            "Derive the lens in /wiki Phase 1 before reading anything into the ranking.",
        ]
    if st["state"] in ("unreadable", "undated"):
        return [f"lens {st['state']}: cannot check it against the spec. Refresh it in /wiki Phase 1."]
    return []


# A lens phrase matches as a phrase, not as a bag of words: its distinctive
# words have to appear in the order the curator wrote them, with at most two
# other words between any adjacent pair. The gap is what lets "MCP code context
# server" match a post saying "MCP server for code context", and the ordering is
# what stops "AI code review" matching "CHEAT CODE: $1 Pre-Roll ... review".
_LENS_GAP = r"\W+(?:\w+\W+){0,2}"


class LensGate:
    """The on-lens test for wiki-sweep: does this post talk about our market?

    The gate passes when any one curated lens phrase appears in the text. Two
    earlier versions of this test were both too loose, and the failures are
    worth keeping because each looks reasonable until it runs:

    1. OR-ing the single tokens of the spec's `category:` line. A category of
       "living software understanding" became `\\b(living|understanding)\\b`,
       and every post containing the word "living" read as on-lens. That sweep
       proposed r/SASSWitches, r/royalmail and r/technopaganism.
    2. Requiring every distinctive word of a phrase, unordered. Better, and
       still wrong for any phrase built from ordinary words: "AI code review"
       passed a cannabis-dispensary post that said "CHEAT CODE" and "review",
       and "context engine" passed a thread about a Mazda CX-5 engine.

    So a phrase matches as a phrase (see `_LENS_GAP`). Recall barely suffers,
    because a post only reaches this gate by matching a lens or brand term in
    the search that returned it.

    Phrases come from `work/lens.json`'s curated `terms` plus the spec's
    category. Themes are excluded on purpose: they are sentences describing a
    discussion ("verification as the bottleneck: the cure is disputed"), not
    strings a post would contain.
    """

    def __init__(self, phrases: list[tuple[str, re.Pattern]],
                 anchored: list[tuple[str, re.Pattern]] | None = None,
                 anchor: re.Pattern | None = None):
        self.phrases = phrases
        # Anchored phrases are ones other trades use every day ("incident response",
        # "onboarding"). They count only beside a field word, which is `anchor`.
        self.anchored = anchored if anchor is not None else []
        self.anchor = anchor

    def __bool__(self) -> bool:
        return bool(self.phrases or self.anchored)

    def __len__(self) -> int:
        return len(self.phrases) + len(self.anchored)

    def labels(self) -> list[str]:
        """The phrases that pass on their own: what a query builder may search bare."""
        return [label for label, _ in self.phrases]

    def anchored_labels(self) -> list[str]:
        """The phrases that pass only beside an anchor word."""
        return [label for label, _ in self.anchored]

    def _all(self, text: str):
        yield from self.phrases
        if self.anchored and self.anchor.search(text):
            # The anchor word has to stand outside the term, or "developer portal"
            # confirms itself on "developer", as it did on X on 2026-10-23.
            yield from ((label, pat) for label, pat in self.anchored
                        if self.anchor.search(pat.sub(" ", text)))

    def matched(self, text: str) -> list[str]:
        """Every lens phrase the text carries, for the chatter record."""
        if not text:
            return []
        return sorted(label for label, pat in self._all(text) if pat.search(text))

    def distinct(self, text: str) -> list[str]:
        """`matched`, with a phrase dropped when a longer matched phrase holds it:
        "brownfield" inside "brownfield codebase" is one match, not two."""
        hit = self.matched(text)
        return [h for h in hit if not any(h != o and h.lower() in o.lower() for o in hit)]

    def search(self, text: str):
        """The first phrase found, or None. Named for the regex it replaced, so
        every `dpat and not dpat.search(txt)` call site reads the same as before."""
        if not text:
            return None
        for label, pat in self._all(text):
            if pat.search(text):
                return label
        return None


_GENERATION = re.compile(r"[2-6]g")


def lens_phrases(lens: dict) -> list[str]:
    """The lens's phrases: the spec-derived `terms` plus the buyer-worded
    `voice.terms`. The spec names the market in our words and the voice block in
    the words people post with; a sweep that knew only the first missed a 559-point
    Ask HN thread that said "AI-written code you don't understand". Both search
    and gate, so every reader of the lens's phrases goes through here."""
    return dedupe([*(lens.get("terms") or []),
                   *((lens.get("voice") or {}).get("terms") or [])])


def lens_gate(lens: dict, category: str) -> LensGate:
    """Build the gate from the lens's curated terms plus the spec category.

    A phrase keeps only its distinctive words, in order: parenthetical
    disambiguators are dropped ("blast radius (software)" is written that way
    for a human reader, not to be matched), as are GENERIC_TECH words and
    anything under three characters except a network generation ("2G", "5G"):
    "3G sunset" without its "3G" is the word "sunset", and a telecom lens loses its
    whole switch-off vocabulary to the length rule.

    A phrase the curator wrote as several words has to contribute at least two
    of them. "software understanding platform" reduces to "understanding", one
    ordinary English word standing in for a three-word term, and a gate built on
    that is the bug this class exists to fix. So such a phrase matches as the
    literal string the curator wrote, whitespace and hyphens aside (`_lex_pattern`):
    "software ownership" matches "software ownership" and never "ownership" alone.
    Until 2026-10-23 it was dropped instead, which kept the category name itself out
    of the gate while every query builder went on searching it. A one-word lens
    term keeps its one word: the curator meant that word.

    Terms listed under `anchor.terms` go in the anchored list, which counts only
    when one of `anchor.words` is also in the text. An anchor block with no words
    leaves those terms out of the gate entirely rather than letting them pass bare.
    """
    anc = lens.get("anchor") or {}
    anchored_terms = {str(t).strip().lower() for t in anc.get("terms") or []}
    words_re = [re.escape(str(w).strip()) for w in anc.get("words") or [] if str(w).strip()]
    anchor = re.compile(rf"\b(?:{'|'.join(words_re)})\b", re.I) if words_re else None
    seen: set[tuple[str, ...]] = set()
    out: list[tuple[str, re.Pattern]] = []
    held: list[tuple[str, re.Pattern]] = []
    for raw in [*lens_phrases(lens), category or ""]:
        label = str(raw).strip()
        if not label:
            continue
        bare = re.sub(r"\([^)]*\)", " ", label.lower())
        words = [w for w in re.split(r"[^a-z0-9+]+", bare) if w]
        toks = dedupe([t for t in words
                       if (len(t) > 2 or _GENERATION.fullmatch(t)) and t not in GENERIC_TECH])
        if len(words) > 1 and len(toks) < 2:
            key = ("=",) + tuple(words)
            pat = _lex_pattern(bare)
        elif toks:
            key = tuple(toks)
            body = _LENS_GAP.join(re.escape(t) for t in toks)
            pat = re.compile(rf"\b{body}\b", re.I)
        else:
            continue
        if key in seen or pat is None:
            continue
        seen.add(key)
        (held if label.lower() in anchored_terms else out).append((label, pat))
    return LensGate(out, held, anchor)


def lens_search_terms(lens: dict, category: str = "") -> tuple[list[str], list[str]]:
    """(bare, anchored): the phrases a query builder may send, split the way the gate
    counts them. Built from the gate itself, so nothing is searched that the gate
    could never keep."""
    g = lens_gate(lens, category)
    return g.labels(), g.anchored_labels()


def lens_term_history(chatter_dir: Path, files: int = 8, gate: "LensGate | None" = None,
                      filed_dir: Path | None = None) -> dict[str, dict]:
    """{term: {"hits", "last", "fetched", "searched", "filed", "channels"}} over the newest
    chatter files, plus, with `gate` and `filed_dir`, the vault's source pages.

    `filed` counts source pages whose text carries the term. It is the only count here
    that sees a term's best posts, because chatter holds just what was turned away.
    `searched` counts the chatter files in which the term was issued as a search, which
    is what separates a term that was asked and found nothing from one never asked.

    With `gate`, each row's text is matched again rather than trusting the
    `matched_terms` it was written with: a row recorded by an older gate shows a
    term as dead that the current one would have matched.

    `hits` counts rows whose text carried the term; `fetched` counts rows the term's
    own search returned (rows written before `fetched_by` existed have none). Chatter
    holds only what fell below the proposal bar, so a term's best posts are missing
    from it: read `hits` as a floor, never as precision."""
    out: dict[str, dict] = {}
    new = lambda: {"hits": 0, "last": "", "fetched": 0, "searched": 0, "filed": 0,  # noqa: E731
                   "channels": {}}
    if gate is not None and filed_dir is not None and filed_dir.is_dir():
        for sp in filed_dir.glob("*.md"):
            for t in gate.matched(sp.read_text(encoding="utf-8", errors="replace")):
                out.setdefault(t, new())["filed"] += 1
    paths_ = sorted(chatter_dir.glob("*.jsonl"))[-files:] if chatter_dir.is_dir() else []
    for cf in paths_:
        day = cf.stem
        asked: set[str] = set()
        for line in cf.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            ch = str(r.get("channel") or "").split(":")[0]
            if gate is not None:
                r["matched_terms"] = gate.matched(html.unescape(str(r.get("text") or "")))
            for t in r.get("matched_terms") or []:
                h = out.setdefault(t, new())
                h["hits"] += 1
                h["last"] = max(h["last"], day)
                h["channels"][ch] = h["channels"].get(ch, 0) + 1
            for t in r.get("fetched_by") or []:
                t = t.strip('"').split('" ')[0]  # a press query is the phrase, quoted, plus context
                h = out.setdefault(t, new())
                h["fetched"] += 1
                h["fetched_on"] = h.get("fetched_on", 0) + bool(r.get("matched_terms"))
                asked.add(t)
        for t in asked:
            out[t]["searched"] += 1
    return out


def lens_query_order(terms: list[str], hist: dict[str, dict], on: date | None = None) -> list[str]:
    """Order the phrases a capped query carries: three proven terms, then one unproven,
    repeating. Proven ranks by source pages filed first, then chatter matches, because
    chatter holds turned-away rows and ranking on it alone put "software factory" (141
    rows, nearly all noise) above "comprehension debt". The unproven rotate by date so
    each gets a hearing every few sweeps; a term never searched never proves itself.
    `pinned` decides what a refresh may drop, not position: when pinned terms led, the
    512-character X query held 19 of 84 terms and none of the distinctive ones."""
    h = lambda t: hist.get(t) or {}  # noqa: E731
    proven = sorted((t for t in terms if h(t).get("filed") or h(t).get("hits")),
                    key=lambda t: (h(t).get("filed", 0), h(t).get("hits", 0)), reverse=True)
    rest = [t for t in terms if t not in set(proven)]
    if rest:
        k = (on or date.today()).toordinal() % len(rest)
        rest = rest[k:] + rest[:k]
    out: list[str] = []
    while proven or rest:
        out += proven[:3] + rest[:1]
        proven, rest = proven[3:], rest[1:]
    return out


def _wiki_extract(src: Path, kind: str) -> tuple[str, bool]:
    """Return (text, needs_vision). Images extract nothing: the model reads them."""
    if kind == "text":
        return src.read_text(encoding="utf-8", errors="replace"), False
    if kind == "html":
        html = src.read_text(encoding="utf-8", errors="replace")
        return trafilatura.extract(html, include_comments=False, include_tables=True) or "", False
    if kind == "pdf":
        try:
            from pypdf import PdfReader
        except ImportError:
            die("pypdf unavailable — uv should auto-install it from gtm.py's PEP 723 header")
        reader = PdfReader(str(src))
        return "\n\n".join((p.extract_text() or "") for p in reader.pages), False
    return "", kind == "image"


def cmd_wiki_scan(args, paths: Paths) -> None:
    """Hash + extract raw/ into the ingest queue. Deterministic: no API calls,
    no wiki-page writes. Safe for the 0700 launchd job; synthesis stays in-session."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()
    d = wiki_dirs(paths)
    if not d["raw"].is_dir():
        die(f"no vault at {d['root']} — bootstrap it first with the /wiki skill (Phase 0)")

    prev_files: dict = {}
    if d["state"].exists():
        try:
            prev_files = json.loads(d["state"].read_text()).get("files", {})
        except json.JSONDecodeError:
            prev_files = {}
    # The previous queue carries forward. Hashing a file is not filing it: an
    # entry leaves the queue only once a new log.md entry or sources/ page names
    # its raw/ path, which every ingest and every logged skip does. "New" is
    # counted, not dated: each entry records how many entries and pages named
    # its path when it was queued, so an older mention (the page filed from a
    # file before it was re-clipped, a logged deletion of the same name) never
    # counts. Without this, a file scanned by the 0700 job and not ingested
    # before the next scan dropped off the queue for good.
    prev_pending: dict[str, dict] = {}
    if d["pending"].exists():
        try:
            prev_pending = {it["relpath"]: it for it in json.loads(d["pending"].read_text()).get("pending", [])}
        except (json.JSONDecodeError, KeyError, TypeError):
            prev_pending = {}
    filed_marks: list[str] = []  # each log entry and each source page
    log_md = d["root"] / "log.md"
    if log_md.is_file():
        filed_marks += re.split(r"(?m)^(?=## \[)", log_md.read_text(encoding="utf-8", errors="replace"))
    filed_marks += [q.read_text(encoding="utf-8", errors="replace") for q in sorted((d["root"] / "sources").glob("*.md"))]

    def _marks(relpath: str) -> int:
        return sum(1 for t in filed_marks if relpath in t)

    cur_files: dict[str, dict] = {}
    pending: list[dict] = []
    unsupported: list[str] = []
    notes: list[str] = []

    for src in sorted(d["raw"].rglob("*")):
        if not src.is_file() or src.name.startswith("."):
            continue
        rel = str(src.relative_to(d["raw"]))
        if rel.split("/")[0] == "inbox":  # approval queue: reported, never ingested
            continue
        kind = WIKI_KINDS.get(src.suffix.lower())
        if not kind:
            unsupported.append(rel)
            continue
        fhash = hashlib.sha256(src.read_bytes()).hexdigest()[:16]
        entry: dict[str, str] = {"hash": fhash, "kind": kind}
        cur_files[rel] = entry
        old = prev_files.get(rel)
        if old and old.get("hash") == fhash:
            entry["extracted"] = old.get("extracted", "")
            waiting = prev_pending.get(f"raw/{rel}")
            if waiting and waiting.get("hash") == fhash:
                base = waiting.get("marks_at_queue", 0)
                if _marks(f"raw/{rel}") <= base:
                    pending.append({**waiting, "queued_at": waiting.get("queued_at") or today(), "marks_at_queue": base})
            continue
        text, needs_vision = _wiki_extract(src, kind)
        d["extracted"].mkdir(parents=True, exist_ok=True)
        ext_rel = f"work/extracted/{fhash}.md"
        header = (
            "---\n"
            f"source_relpath: raw/{rel}\n"
            f"sha: {fhash}\n"
            f"kind: {kind}\n"
            f"chars: {len(text)}\n"
            f"extracted_at: {now_iso()}\n"
            f"needs_vision: {'true' if needs_vision else 'false'}\n"
            "---\n\n"
        )
        body = f"Image source. Read raw/{rel} directly for the vision pass.\n" if needs_vision else (text or "(no extractable text)")
        (d["root"] / ext_rel).write_text(header + body, encoding="utf-8")
        entry["extracted"] = ext_rel
        if kind == "pdf" and not text.strip():
            notes.append(f"{rel}: PDF yielded no text (scanned image? OCR is out of scope)")
        pending.append({
            "relpath": f"raw/{rel}", "kind": kind,
            "status": "changed" if old else "new",
            "hash": fhash, "extracted": ext_rel,
            "chars": len(text), "needs_vision": needs_vision,
            "queued_at": today(), "marks_at_queue": _marks(f"raw/{rel}"),
        })

    removed = sorted(set(prev_files) - set(cur_files))
    inbox = (
        sorted(p.name for p in d["inbox"].glob("*") if p.is_file() and not p.name.startswith("."))
        if d["inbox"].is_dir() else []
    )

    d["work"].mkdir(parents=True, exist_ok=True)
    d["state"].write_text(json.dumps({"updated": now_iso(), "files": cur_files}, indent=2))
    d["pending"].write_text(json.dumps({
        "generated": now_iso(), "pending": pending, "removed": removed,
        "inbox": inbox, "unsupported": unsupported,
    }, indent=2))

    # ---- the bounded digest: the ONLY thing that should reach a model context
    lines = [f"# Wiki scan — {f.company} — {today()}", ""]
    if pending:
        lines.append(f"## Queued for ingest ({len(pending)})")
        waiting_n = sum(1 for it in pending if it.get("queued_at", today()) < today())
        if waiting_n:
            lines.append(f"{waiting_n} carried from an earlier scan: still unfiled, because nothing in log.md or sources/ names their raw/ path.")
        for it in pending[:30]:
            vis = "  [image: vision pass needed]" if it["needs_vision"] else ""
            q = it.get("queued_at", today())
            status = it["status"] if q >= today() else f"waiting since {q}"
            lines.append(f"- [{status}] {it['relpath']} ({it['kind']}, ~{est_tokens('x' * it['chars']):,} tokens){vis}")
            lines.append(f"    extracted: {it['extracted']}")
        if len(pending) > 30:
            lines.append(f"  …and {len(pending) - 30} more (full list: work/pending.json)")
    else:
        lines.append("Nothing new or changed in raw/. The ingest queue is empty.")
    if inbox:
        lines.append(f"\n## Inbox: {len(inbox)} candidate(s) awaiting approval (raw/inbox/)")
        for n in inbox[:15]:
            lines.append(f"  ? {n}")
        lines.append("Approved items move from raw/inbox/ to raw/ — then re-run wiki-scan.")
    if removed:
        lines.append(f"\n## Removed from raw/ ({len(removed)}) — dependent pages may need a lint pass")
        for r in removed[:10]:
            lines.append(f"  - {r}")
    if unsupported:
        lines.append(f"\n## Unsupported formats ({len(unsupported)}) — wiki-scan cannot extract these")
        for u in unsupported[:10]:
            lines.append(f"  ! {u}")
    digest_text = "\n".join(lines)
    print(digest_text)
    raw_chars = sum(it["chars"] for it in pending)
    eprint(f"--- extracted text on disk: ~{est_tokens('x' * raw_chars):,} tokens")
    eprint(f"--- digest to context     : ~{est_tokens(digest_text):,} tokens")
    for n in notes:
        eprint(f"    ~ {n}")

    if args.notify and (pending or inbox):  # the 0700 launchd job's only user-facing act
        msg = f"{len(pending)} source(s) queued for ingest, {len(inbox)} inbox candidate(s)"
        try:
            subprocess.run(
                ["osascript", "-e", f'display notification "{msg}" with title "mkt-agents wiki"'],
                check=False, capture_output=True,
            )
        except OSError:
            pass


_REDDIT_RESULT_START_RE = re.compile(
    r'<div class="\s*search-result search-result-link[^"]*"\s*data-fullname="(t3_[a-z0-9]+)">',
)
# Field patterns are anchored specific enough (search-title, author, the
# search-subreddit-link, the one <div class="md"> body) that .search() on a
# block bounded by "up to the next result" always lands on the right post:
# every field lives near the top of its own block, well before the next
# result's start position, even though the block itself runs on past the
# post's own footer into whatever the page renders next (sub-result teasers,
# ads). Precision matters more here than a tight boundary.
_REDDIT_TITLE_RE = re.compile(r'<a href="([^"]*)" class="search-title[^"]*"[^>]*>([^<]*)<')
_REDDIT_TIME_RE = re.compile(r'datetime="([^"]*)"')
_REDDIT_AUTHOR_RE = re.compile(r'class="author[^"]*"[^>]*>([^<]*)<')
_REDDIT_SUB_RE = re.compile(r'class="search-subreddit-link[^"]*"[^>]*>([^<]*)<')
_REDDIT_BODY_RE = re.compile(r'<div class="md"><p>(.*?)</p>', re.S)


def _reddit_rss_channel(terms: list[str], *, cands: list[dict], keep_chatter,
                        dpat, seen: set[str], proposed: set[str]) -> int:
    """First-choice fallback transport for when Reddit OAuth creds are absent
    or the token request fails: reads www.reddit.com/search.rss, Reddit's
    public Atom search feed. Verified 2026-09-11: the edge WAF that 403s
    www.reddit.com/search.json for unauthenticated requests (see
    _reddit_html_channel's docstring for that history) returns 200 on the
    same query against .rss instead of .json. RSS is a stable, versioned feed
    format Reddit maintains for readers rather than markup it can reshape at
    will, so parsing it is far less brittle than regex-scraping HTML, and it
    does not depend on old.reddit.com staying up — a surface Reddit has
    signalled it wants to retire.

    Falls through to _reddit_html_channel only when this returns zero
    candidates (empty feed, transport error, or the edge blocking this
    endpoint too), so the regex-scraping path becomes a fallback of a
    fallback rather than the primary no-auth route.

    No vote score in the feed either (Atom has no score field); every row's
    points default to 0, the same limitation the HTML channel already
    carries. Paced identically: one second between terms, capped at 10
    results per term, so the two no-auth transports stay comparable and the
    request rate stays defensible.

    Returns the number of candidates added, which is what the caller uses to
    decide whether to fall through to the HTML channel."""
    per_term = 10
    added = 0
    ns = {"atom": "http://www.w3.org/2005/Atom"}
    with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT) as c:
        for n, t in enumerate(terms):
            if n:
                time.sleep(1.0)
            try:
                r = c.get(
                    "https://www.reddit.com/search.rss",
                    # type=link restricts results to posts. Without it the feed
                    # mixes in matching subreddits themselves (verified
                    # 2026-09-11: "marketing automation" with no type param
                    # returned r/MarketingAutomation as an "entry" with no
                    # post body), which would otherwise slip into cands as if
                    # they were posts.
                    params={"q": t, "sort": "new", "t": "month", "type": "link"},
                    follow_redirects=True,
                )
                if r.status_code in (403, 429):
                    eprint(f"  reddit RSS search returned {r.status_code}; the edge is "
                           "throttling this IP. Skipping remaining terms this run.")
                    break
                r.raise_for_status()
                root = ET.fromstring(r.content)
                for entry in root.findall("atom:entry", ns)[:per_term]:
                    title_el = entry.find("atom:title", ns)
                    link_el = entry.find("atom:link", ns)
                    updated_el = entry.find("atom:updated", ns)
                    author_el = entry.find("atom:author/atom:name", ns)
                    content_el = entry.find("atom:content", ns)
                    title = (title_el.text or "").strip() if title_el is not None else ""
                    url = link_el.get("href") or "" if link_el is not None else ""
                    when = (updated_el.text or "")[:10] if updated_el is not None else today()
                    author = (author_el.text or "").strip() if author_el is not None else ""
                    author = author.rsplit("/", 1)[-1]  # feed name is "/u/<name>"
                    body = ""
                    if content_el is not None and content_el.text:
                        body = re.sub(r"<[^>]+>", " ", html.unescape(content_el.text))
                    sub_m = re.search(r"reddit\.com/r/([^/]+)/", url)
                    sub = f"r/{sub_m.group(1)}" if sub_m else "r/?"
                    txt = re.sub(r"\s+", " ", f"{title} {body}").strip()
                    if not url or url in seen:
                        continue
                    if len(txt) < 60 or (dpat and not dpat.search(txt)):
                        keep_chatter(f"reddit:{sub}", txt, url, when, 0, author=author, via=t)
                        continue
                    if url in proposed:
                        continue
                    proposed.add(url)
                    cands.append({
                        "source": f"reddit:{sub}", "term": t,
                        "title": title or txt[:80], "url": url,
                        "date": when, "points": 0, "excerpt": txt[:400],
                    })
                    added += 1
            except Exception as e:
                eprint(f"  reddit rss '{t}': {type(e).__name__}")
    return added


def _reddit_html_channel(terms: list[str], *, cands: list[dict], keep_chatter,
                         dpat, seen: set[str], proposed: set[str]) -> None:
    """Second-tier fallback transport, tried only when _reddit_rss_channel
    comes back with zero candidates: Reddit's edge WAF started returning 403
    on www.reddit.com/search.json and old.reddit.com/search.json for
    unauthenticated requests in 2026-08 (verified: curl with this script's
    own UA gets 403 on both JSON endpoints but 200 on old.reddit.com/search —
    the block targets the JSON content type, not the UA or the IP). This
    channel reads that still-open HTML page directly and regex-parses the
    fixed old.reddit.com markup.

    Understand what this is worth. Regex-parsing HTML is brittle by nature, and
    old.reddit.com is a deprecated surface Reddit has signalled it wants to
    retire: a markup change or a switch-off ends this channel with no warning
    and no error worth the name (the result count simply goes to zero). It buys
    working coverage now, not forever. The durable fix is the free API
    credentials in REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET.

    No vote score in this view (old.reddit's logged-out search omits it); every
    row's points default to 0 rather than inventing a number.

    Paced and capped on purpose. The page has no `limit` parameter and returns
    roughly 25 results per term where the API call asks for 10, and a sweep with
    a couple of dozen lens terms issues that many requests back to back — enough
    to trip the edge WAF into a 403 that outlives the run. One second between
    terms and the same 10-per-term cap the API path uses keeps the two transports
    comparable and the request rate defensible."""
    per_term = 10
    with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT) as c:
        for n, t in enumerate(terms):
            if n:
                time.sleep(1.0)
            try:
                r = c.get(
                    "https://old.reddit.com/search",
                    params={"q": t, "sort": "new", "t": "month"},
                    follow_redirects=True,
                )
                if r.status_code in (403, 429):
                    eprint(f"  reddit HTML search returned {r.status_code}; the edge is "
                           "throttling this IP. Skipping remaining terms this run.")
                    break
                r.raise_for_status()
                text = r.text
                starts = list(_REDDIT_RESULT_START_RE.finditer(text))
                blocks = [
                    text[m.end():(starts[i + 1].start() if i + 1 < len(starts) else len(text))]
                    for i, m in enumerate(starts)
                ]
                for block in blocks[:per_term]:
                    title_m = _REDDIT_TITLE_RE.search(block)
                    if not title_m:
                        continue
                    href, title = title_m.group(1), html.unescape(title_m.group(2)).strip()
                    url = href if href.startswith("http") else f"https://old.reddit.com{href}"
                    time_m = _REDDIT_TIME_RE.search(block)
                    when = (time_m.group(1)[:10] if time_m else today())
                    author_m = _REDDIT_AUTHOR_RE.search(block)
                    author = html.unescape(author_m.group(1)).strip() if author_m else ""
                    sub_m = _REDDIT_SUB_RE.search(block)
                    sub = html.unescape(sub_m.group(1)).strip() if sub_m else "r/?"
                    body_m = _REDDIT_BODY_RE.search(block)
                    body = html.unescape(re.sub(r"<[^>]+>", " ", body_m.group(1))).strip() if body_m else ""
                    txt = re.sub(r"\s+", " ", f"{title} {body}").strip()
                    if url in seen:
                        continue
                    if len(txt) < 60 or (dpat and not dpat.search(txt)):
                        keep_chatter(f"reddit:{sub}", txt, url, when, 0, author=author, via=t)
                        continue
                    if url in proposed:
                        continue
                    proposed.add(url)
                    cands.append({
                        "source": f"reddit:{sub}", "term": t,
                        "title": title or txt[:80], "url": url,
                        "date": when, "points": 0, "excerpt": txt[:400],
                    })
            except Exception as e:
                eprint(f"  reddit '{t}': {type(e).__name__}")


def sweep_terms(f: Facts, lens: dict, extra: list[str] | None = None) -> list[str]:
    """What wiki-sweep searches each channel for. `wiki-recall` asks the same
    question of its test set, so both read it from here."""
    terms = dedupe([f.company, *(f.competitors[:5]), *lens_phrases(lens), *(extra or [])])
    if f.category:
        terms.append(f.category.split("/")[0].strip())
    return terms


# Words that cannot start or end a buyer phrase, and words that mark page chrome
# rather than anything a person wrote ("3 points by x 5 hours ago | hide | past").
_VOICE_STOP = set("""
a about above after again against all also am an and any are as at be because been before
being below between both but by can could did do does doing down during each even every few
for from further get got had has have having he her here hers him his how i if in into is it
its itself just let like lot me more most much my no nor not now of off on once one only or
other our ours out over own really same she should so some still such than that the their
them then there these they this those through to too under until up us very was way we were
what when where which while who whom why will with would yes yet you your yours
""".split())
_VOICE_CHROME = {"hn", "points", "ago", "hide", "past", "favorite", "reply", "comments",
                 "http", "https", "www", "com", "html", "retrieved", "proposed", "url",
                 "status", "pending", "approval", "clippings", "tags", "title", "author",
                 "sweep", "excerpt"}


def _voice_text(raw: str) -> str:
    """A raw clip as prose: frontmatter, URLs and table pipes gone, entities unescaped."""
    body = html.unescape(strip_frontmatter(raw)).lower().replace("\u2019", "'")
    body = re.sub(r"https?://\S+|\[[^\]]*\]\([^)]*\)", " ", body)
    body = re.sub(r"(?m)^.*\|\s*(?:hide|past|ask|show|jobs|submit|login)\s*\|.*$", " ", body)
    return re.sub(r"[|>*#`_\\]", " ", body)


def _voice_words(text: str) -> list[str]:
    return [w for w in (w.strip("'-") for w in re.split(r"[^a-z0-9+'\-]+", text)) if w]


def _voice_grams(text: str, lo: int = 2, hi: int = 3) -> list[str]:
    words = _voice_words(text)
    out: list[str] = []
    for n in range(lo, hi + 1):
        for i in range(len(words) - n + 1):
            g = words[i:i + n]
            if g[0] in _VOICE_STOP or g[-1] in _VOICE_STOP:
                continue
            if any(w in _VOICE_CHROME or w.isdigit() for w in g):
                continue
            out.append(" ".join(g))
    return out


def _raw_url(raw: str) -> str:
    m = re.search(r"(?m)^(?:url|source):\s*\"?([^\s\"]+)", raw[:1500])
    return m.group(1) if m else ""


def _by_hand(raw: str) -> bool:
    """A clip the user found, rather than one a sweep proposed and they accepted.
    Sweep inbox files carry `proposed_by:`; the web clipper's never do."""
    return not re.search(r"(?m)^proposed_by:", raw[:1500])


def _hn_thread(c: httpx.Client, item: str, cache: Path) -> tuple[str, str]:
    """(title, every comment's text) for one HN thread, cached under work/threads/."""
    cp = cache / f"{item}.json"
    if cp.exists():
        got = json.loads(cp.read_text())
        return got["title"], got["text"]
    r = c.get(f"https://hn.algolia.com/api/v1/items/{item}")
    r.raise_for_status()
    it = r.json()
    parts: list[str] = []
    stack = list(it.get("children") or [])
    while stack:
        ch = stack.pop()
        if ch.get("text"):
            parts.append(re.sub(r"<[^>]+>", " ", html.unescape(ch["text"])))
        stack.extend(ch.get("children") or [])
    title, text = it.get("title") or "", "\n".join(parts)
    cp.write_text(json.dumps({"title": title, "text": text}, ensure_ascii=False))
    return title, text


def _voice_threads(d: dict[str, Path], gate: LensGate, hold: list[str],
                   n_bg: int) -> tuple[list[tuple[str, str]], list[str]]:
    """Comment threads, on-lens and off. A clip is mostly a vendor or analyst writing;
    the people the lens is for write in the comments underneath. On-lens threads are
    the HN threads the vault links, plus the HN discussions of every source the vault
    holds. Off-lens threads are the best-read HN stories the gate turned away into
    chatter, so comments are weighed against comments, not against headlines."""
    cache = d["work"] / "threads"
    cache.mkdir(parents=True, exist_ok=True)
    held = lambda *xs: any(h in x.lower() for h in hold for x in xs)  # noqa: E731
    on: set[str] = set()
    urls: list[str] = []
    for p in [*sorted(d["raw"].glob("*.md")), *sorted((d["root"] / "sources").glob("*.md"))]:
        head = p.read_text(encoding="utf-8", errors="replace")[:1500]
        for u in re.findall(r"(?m)^(?:url|source|thread):\s*\"?([^\s\"]+)", head):
            if held(p.name, u):
                continue
            m = re.search(r"news\.ycombinator\.com/item\?id=(\d+)", u)
            if m:
                on.add(m.group(1))
            elif u.startswith("http"):
                urls.append(u)
    by_url_p = cache / "by-url.json"
    by_url: dict[str, list[str]] = json.loads(by_url_p.read_text()) if by_url_p.exists() else {}
    with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT) as c:
        for u in dedupe(urls):
            if u not in by_url:
                try:
                    r = c.get("https://hn.algolia.com/api/v1/search", params={
                        "query": u, "restrictSearchableAttributes": "url", "tags": "story"})
                    hits = sorted(r.json().get("hits", []), key=lambda h: -(h.get("num_comments") or 0))
                    by_url[u] = [h["objectID"] for h in hits[:2] if (h.get("num_comments") or 0) >= 5]
                except Exception as e:  # one failed lookup costs one source, not the run
                    eprint(f"  hn lookup {u[:60]}: {type(e).__name__}")
                    continue
            on.update(i for i in by_url[u] if not held(i))
        by_url_p.write_text(json.dumps(by_url, indent=1))

        off: list[tuple[int, str]] = []
        for cf in sorted(d["chatter"].glob("*.jsonl")) if d["chatter"].is_dir() else []:
            for line in cf.read_text(encoding="utf-8", errors="replace").splitlines():
                try:
                    row = json.loads(line)
                except json.JSONDecodeError:
                    continue
                m = re.search(r"news\.ycombinator\.com/item\?id=(\d+)", str(row.get("url") or ""))
                if (row.get("channel") == "hn" and m and m.group(1) not in on
                        and not gate.search(html.unescape(str(row.get("text") or "")))):
                    off.append((row.get("points") or 0, m.group(1)))
        off_ids = dedupe(i for _, i in sorted(off, reverse=True))[:n_bg]

        def get(i: str):
            try:
                return i, _hn_thread(c, i, cache)
            except Exception as e:
                eprint(f"  hn thread {i}: {type(e).__name__}")
                return i, None
        with concurrent.futures.ThreadPoolExecutor(8) as ex:
            got = dict(ex.map(get, sorted(on | set(off_ids))))
    fg = [(f"hn {i}: {got[i][0][:50]}", _voice_text(got[i][1])) for i in sorted(on)
          if got.get(i) and got[i][1].strip() and not held(got[i][0])]
    bg = [_voice_text(got[i][1]) for i in off_ids if got.get(i) and got[i][1].strip()]
    return fg, bg


def cmd_wiki_voice(args, paths: Paths) -> None:
    """Mine buyer-worded phrases for the lens's `voice.terms`: phrases that recur
    across the clips the user chose and are rare in the week's off-lens chatter.
    The clips are the foreground because a person judged every one on-lens; the
    chatter is the background because it is what the same channels say about
    everything else. Proposes only. The session picks with the user and writes the
    chosen phrases into work/lens.json; `wiki-recall --try` measures them first."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    d = wiki_dirs(paths)
    if not d["raw"].is_dir():
        die(f"no vault at {d['root']} — bootstrap it first with the /wiki skill (Phase 0)")
    lens: dict = {}
    if (d["work"] / "lens.json").exists():
        lens = json.loads((d["work"] / "lens.json").read_text())
    gate = lens_gate(lens, "")
    hold = [h.lower() for h in (args.holdout or [])]

    if args.threads:
        fg_docs, bg_docs = _voice_threads(d, gate, hold, args.bg_threads)
    else:
        fg_docs = []
        for p in sorted(d["raw"].glob("*.md")):
            raw = p.read_text(encoding="utf-8", errors="replace")
            if hold and any(h in p.name.lower() or h in _raw_url(raw).lower() for h in hold):
                continue
            fg_docs.append((p.name, _voice_text(raw)))
        bg_docs = []
        for cf in sorted(d["chatter"].glob("*.jsonl")) if d["chatter"].is_dir() else []:
            for line in cf.read_text(encoding="utf-8", errors="replace").splitlines():
                try:
                    bg_docs.append(_voice_text(str(json.loads(line).get("text") or "")))
                except json.JSONDecodeError:
                    continue

    # Rates are per word, not per document: a clip is a whole article and a chatter
    # row is capped at 600 characters, so counting documents makes every common
    # phrase ("come back") look rare in chatter and therefore on-lens.
    fg: dict[str, set[str]] = {}
    fg_n: dict[str, int] = {}
    fg_words = 0
    for name, text in fg_docs:
        fg_words += len(_voice_words(text))
        for g in _voice_grams(text):
            fg.setdefault(g, set()).add(name)
            fg_n[g] = fg_n.get(g, 0) + 1
    nfg = len(fg_docs)
    cands = {g: docs for g, docs in fg.items() if len(docs) >= args.min_docs}

    bg: dict[str, int] = {g: 0 for g in cands}
    bg_words = 0
    for text in bg_docs:
        bg_words += len(_voice_words(text))
        for g in _voice_grams(text):
            if g in bg:
                bg[g] += 1
    nbg = len(bg_docs)
    if not nbg:
        eprint("  ! nothing to compare against: run wiki-sweep once so phrases common everywhere "
               "can be told apart")

    rows = []
    for g, docs in cands.items():
        if gate.search(g):
            continue  # the lens already gates on it
        if not lens_gate({"terms": [g]}, ""):
            continue  # nothing distinctive left once generic words come off: it cannot gate
        lift = (fg_n[g] / max(fg_words, 1)) / ((bg[g] + 1) / (bg_words + 1))
        if lift < args.min_lift:
            continue
        rows.append({"phrase": g, "clips": len(docs), "chatter": bg[g],
                     "lift": round(lift, 1), "example": sorted(docs)[0]})
    # A longer phrase found in no more clips than a shorter one inside it says
    # nothing the shorter does not, and the shorter one generalises.
    kept = {r["phrase"]: r for r in rows}
    for r in rows:
        if any(o != r["phrase"] and f" {o} " in f" {r['phrase']} " and kept[o]["clips"] >= r["clips"]
               for o in kept):
            kept.pop(r["phrase"], None)
    rows = sorted(kept.values(), key=lambda r: (-r["clips"] * math.log(r["lift"] + 1), r["phrase"]))
    rows = rows[: args.limit]
    (d["work"] / "voice-candidates.json").write_text(json.dumps(
        {"generated": date.today().isoformat(), "holdout": hold, "clips": nfg,
         "chatter_rows": nbg, "candidates": rows}, indent=2, ensure_ascii=False))

    print(f"# Voice candidates — {f.company} — {date.today().isoformat()}\n")
    what = (("on-lens HN thread(s)", "off-lens HN thread(s)") if args.threads
            else ("clip(s)", "chatter row(s)"))
    print(f"{nfg} {what[0]} against {nbg} {what[1]}"
          + (f", holding out: {', '.join(hold)}" if hold else "") + ".")
    print(f"Recur across the {what[0][:-3]}s, rare in the {what[1][:-3]}s, not yet gated by the lens. "
          "Pick with the user; none enters lens.json unasked.\n")
    for i, r in enumerate(rows, 1):
        print(f"{i:>2}. \"{r['phrase']}\"  clips {r['clips']}, chatter {r['chatter']}, "
              f"lift {r['lift']}  (e.g. {r['example'][:60]})")
    if rows:
        print(f"\nMeasure before adding: uv run $G wiki-recall --try "
              + " ".join(f'"{r["phrase"]}"' for r in rows[:3]))


def _recall_cases(d: dict[str, Path]) -> list[dict]:
    """The recall test set: every clip the user found by hand, plus the held-out
    cases in work/recall-set.json. A hand clip is by definition a post the sweep did
    not bring, which is what makes it a fair test of the sweep."""
    cases = []
    for p in sorted(d["raw"].glob("*.md")) if d["raw"].is_dir() else []:
        raw = p.read_text(encoding="utf-8", errors="replace")
        if not _by_hand(raw) or not _raw_url(raw).startswith("http"):
            continue  # a sweep can only find what is on the web
        fm = re.search(r"(?m)^title:\s*\"?(.*?)\"?\s*$", raw[:1500])
        body = strip_frontmatter(raw).split("\n## Comments")[0]
        cases.append({"name": p.name, "url": _raw_url(raw),
                      "text": html.unescape(f"{fm.group(1) if fm else ''} {body}")[:3000]})
    rs = d["work"] / "recall-set.json"
    if rs.exists():
        for c in json.loads(rs.read_text()).get("cases", []):
            if any(c.get("url") and c["url"] == x["url"] for x in cases):
                continue
            cases.append({"name": c.get("title") or c.get("url"), "url": c.get("url", ""),
                          "text": f"{c.get('title', '')} {c.get('text', '')}"[:3000],
                          "note": c.get("note", "")})
    return cases


def _found_by(terms: list[str], text: str) -> str | None:
    """The first search term whose every word the text carries. HN search matches
    that way (all words, any order), so this is the question "would a sweep term
    have returned it at all". It does not model how many results a sweep reads."""
    have = set(re.findall(r"[a-z0-9+]+", text.lower().replace("'", "")))
    for t in terms:
        words = re.findall(r"[a-z0-9+]+", t.lower().replace("'", ""))
        if words and all(w in have for w in words):
            return t
    return None


def cmd_wiki_recall(args, paths: Paths) -> None:
    """Measure the lens before changing it: of the posts we know are on-lens, how many
    would a sweep find (a search term returns it) and keep (the gate passes it)? And
    the price: how many off-lens chatter rows the same gate would now let through.
    `--try` scores phrases as if they were in `voice.terms`, beside the current lens,
    so a lens change is argued from both numbers rather than from the one post that
    prompted it. Deterministic and offline except `--add`."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    d = wiki_dirs(paths)
    if not d["root"].is_dir():
        die(f"no vault at {d['root']} — bootstrap it first with the /wiki skill (Phase 0)")
    rs = d["work"] / "recall-set.json"

    if args.add:
        data = json.loads(rs.read_text()) if rs.exists() else {"cases": []}
        with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True) as c:
            for url in args.add:
                if any(x.get("url") == url for x in data["cases"]):
                    print(f"already in the set: {url}")
                    continue
                m = re.search(r"news\.ycombinator\.com/item\?id=(\d+)", url)
                if m:
                    it = c.get(f"https://hn.algolia.com/api/v1/items/{m.group(1)}").json()
                    title = it.get("title") or ""
                    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", html.unescape(it.get("text") or "")))
                else:
                    pg = fetch_one(c, url, paths, False)
                    if not pg.ok:
                        eprint(f"  could not fetch {url}: {pg.error or pg.status}")
                        continue
                    title, text = pg.title, pg.text
                data["cases"].append({"url": url, "title": title.strip(), "text": text.strip()[:3000],
                                      "note": args.note or "", "added": date.today().isoformat()})
                print(f"added: {title.strip()[:80] or url}")
        rs.write_text(json.dumps(data, indent=2, ensure_ascii=False))
        return

    lens: dict = {}
    lp = Path(args.lens) if args.lens else d["work"] / "lens.json"
    if lp.exists():
        lens = json.loads(lp.read_text())
    if args.stamp:
        if not lens:
            die(f"no lens at {lp}: derive it in /wiki Phase 0 first")
        lens["derived_from"] = lens_sources(paths, d)
        lens["generated"] = date.today().isoformat()
        lens["spec_reviewed"] = f.last_reviewed or lens.get("spec_reviewed", "")
        lp.write_text(json.dumps(lens, indent=2, ensure_ascii=False) + "\n")
        print(f"stamped {lp}: " + ", ".join(f"{k} {v}" for k, v in lens["derived_from"].items()))
        return
    if args.term_yield:
        _recall_yield(f, paths, d, lens, args.chatter_files)
        return
    variants = [("lens", lens)]
    if args.try_terms:
        tried = json.loads(json.dumps(lens))
        tried.setdefault("voice", {})["terms"] = dedupe(
            [*((tried.get("voice") or {}).get("terms") or []), *args.try_terms])
        variants.append(("+try", tried))

    cases = _recall_cases(d)
    if not cases:
        die("no test cases: clip on-lens posts into raw/ by hand, or add one with --add <url>")
    print(f"# Lens recall — {f.company} — {date.today().isoformat()}\n")
    print(f"{len(cases)} known on-lens post(s): hand clips in raw/ plus work/recall-set.json. "
          "found = a sweep term carries every word; kept = the lens gate passes it.\n")
    scored = {}
    for name, lv in variants:
        terms, gate = sweep_terms(f, lv), lens_gate(lv, f.category)
        scored[name] = [(_found_by(terms, c["text"]), gate.search(c["text"])) for c in cases]
    for i, c in enumerate(cases):
        cols = "   ".join(f"{name}: {'found' if fo else '-----'} {'kept' if ke else '----'}"
                         for name, (fo, ke) in ((n, scored[n][i]) for n, _ in variants))
        print(f"  {cols}   {c['name'][:70]}")
    print()
    missed = sum(1 for fo, ke in scored["lens"] if fo and not ke)
    if missed:
        print(f"{missed} known post(s) a sweep term finds and the lens gate drops. A model "
              "judge reads exactly those: price it with `wiki-judge --cases`, and ask the user "
              "before `--go`.\n")
    for name, _ in variants:
        both = sum(1 for fo, ke in scored[name] if fo and ke)
        print(f"{name}: recall {both}/{len(cases)} "
              f"(found {sum(1 for fo, _ in scored[name] if fo)}, "
              f"kept {sum(1 for _, ke in scored[name] if ke)})")

    # The price side: of the chatter the current lens turns away, every row a variant
    # passes is either signal the lens missed or noise the variant lets in. Chatter
    # also holds rows the gate passed and the run had no room for, so the current
    # lens is re-applied rather than trusting each row's recorded reason.
    files = sorted(d["chatter"].glob("*.jsonl")) if d["chatter"].is_dir() else []
    files = files[-args.chatter_files:]
    rows = []
    for cf in files:
        for line in cf.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                rows.append(json.loads(line))
            except json.JSONDecodeError:
                pass
    rows = list({str(r.get("url") or id(r)): r for r in rows}.values())  # one post, many terms
    base = lens_gate(lens, f.category)
    away = [r for r in rows if not base.search(html.unescape(str(r.get("text") or "")))]
    if not away:
        print("\nno chatter to price against: run wiki-sweep first")
        return
    print(f"\nPrice: {len(away)} chatter row(s) the lens turns away "
          f"({', '.join(p.stem for p in files)}).")
    if len(variants) == 1:
        print("Score candidate phrases against it with --try.")
    for name, lv in variants[1:]:
        gate = lens_gate(lv, f.category)
        newly = [r for r in away if gate.search(html.unescape(str(r.get("text") or "")))]
        print(f"{name} lets {len(newly)} of them through, highest engagement first. "
              "Each is signal the lens missed or noise it would add:")
        for r in sorted(newly, key=lambda r: -(r.get("points") or 0))[:args.show]:
            t = html.unescape(str(r.get("text") or ""))
            print(f"    [{r.get('channel')}, {r.get('points') or 0} pts] ({gate.search(t)}) {t[:90]}")


def _recall_yield(f: Facts, paths: Paths, d: dict[str, Path], lens: dict, n_files: int) -> None:
    """`wiki-recall --yield`: what each lens term has earned, and what a cut would cost.
    Proposes and never writes; the user picks, and `pinned` is never proposed for a cut."""
    print(f"# Lens yield — {f.company} — {date.today().isoformat()}\n")
    st = lens_status(d, f.last_reviewed, paths)
    print(f"Freshness: {st['state']}" + (f", moved: {', '.join(st['moved'])}" if st.get("moved") else "")
          + ("" if lens.get("derived_from") else
             " (dated only: run `wiki-recall --stamp` after the next refresh)"))
    bare, anch = lens_search_terms(lens, f.category)
    gate_kept = set(bare) | set(anch)
    unsearchable = [t for t in lens_phrases(lens) if t not in gate_kept]
    gate = lens_gate(lens, f.category)
    hist = lens_term_history(d["chatter"], files=max(n_files, 8), gate=gate,
                             filed_dir=d["root"] / "sources")
    files = sorted(d["chatter"].glob("*.jsonl"))[-max(n_files, 8):] if d["chatter"].is_dir() else []
    print(f"History: {len(files)} chatter file(s), {files[0].stem if files else '-'}"
          f"..{files[-1].stem if files else '-'}. Chatter holds only rows below the proposal"
          " bar, so hits are a floor, not precision.\n")
    pinned = {t.lower() for t in (lens.get("pinned") or {}).get("terms") or []}
    xq = x_search_query(lens_query_order(bare, hist), " -is:retweet -is:reply lang:en")
    in_x = {t for t in bare if f'"{t}"' in xq}
    print(f"X query today carries {len(in_x)} of {len(bare)} bare phrase(s); "
          f"{len(anch)} anchored phrase(s) go in their own query.\n")
    rows = []
    for t in [*bare, *anch]:
        h = hist.get(t) or {}
        chans = ",".join(f"{k}:{v}" for k, v in sorted((h.get("channels") or {}).items()))
        rows.append({"t": t, "filed": h.get("filed", 0), "hits": h.get("hits", 0),
                     "searched": h.get("searched", 0), "fetched": h.get("fetched", 0),
                     "on": h.get("fetched_on", 0), "last": h.get("last", "") or "-",
                     "ch": chans or "-"})
    rows.sort(key=lambda r: (-r["filed"], -r["hits"], r["t"]))
    print("| term | filed | chatter hits | sweeps searched | fetched | fetched on-lens | last | channels |")
    print("|---|---|---|---|---|---|---|---|")
    for r in rows:
        mark = (" (pinned)" if r["t"].lower() in pinned else "") + (" (anchored)" if r["t"] in anch else "")
        print(f"| {r['t']}{mark} | {r['filed']} | {r['hits']} | {r['searched']} | {r['fetched']} "
              f"| {r['on']} | {r['last']} | {r['ch']} |")
    print()
    if unsearchable:
        print(f"Never searched (the gate keeps nothing of them): {', '.join(unsearchable)}")
    noisy = [r["t"] for r in rows
             if r["fetched"] >= 20 and r["on"] / r["fetched"] < 0.1 and r["t"] not in anch]
    if noisy:
        print(f"Noisy, propose an anchor (20+ fetched, under 1 in 10 on-lens): {', '.join(noisy)}")
    # Quiet is not dead. A term counts as dead only when it was issued as a search in
    # LENS_DEAD_SWEEPS sweeps and matched nothing there or in any filed source page: until
    # 2026-10-23 most terms never reached a query at all, so silence said nothing about them.
    quiet = [r for r in rows if not r["hits"] and not r["filed"]
             and r["t"].lower() not in pinned and r["t"] not in anch]
    dead = [r["t"] for r in quiet if r["searched"] >= LENS_DEAD_SWEEPS]
    untried = [r["t"] for r in quiet if r["searched"] < LENS_DEAD_SWEEPS]
    if untried:
        print(f"Quiet but not yet tried enough to judge ({len(untried)}, searched in fewer than "
              f"{LENS_DEAD_SWEEPS} sweeps; keep): {', '.join(untried)}")
    cases = _recall_cases(d)
    # A dead term that is the only phrase keeping a known on-lens post is the reason
    # that post is found at all.
    pats = dict(gate.phrases + gate.anchored)
    holds = {t for t in dead if t in pats and any(pats[t].search(c["text"]) for c in cases)}
    if holds:
        print(f"Dead but keeping a recall case, so not proposed: {', '.join(sorted(holds))}")
    dead = [t for t in dead if t not in holds]
    if dead:
        cut = json.loads(json.dumps(lens))
        cut["terms"] = [t for t in cut.get("terms") or [] if t not in set(dead)]
        def score(lv: dict) -> int:
            terms, g = sweep_terms(f, lv), lens_gate(lv, f.category)
            return sum(1 for c in cases if _found_by(terms, c["text"]) and g.search(c["text"]))
        cost = f"recall {score(lens)}/{len(cases)} -> {score(cut)}/{len(cases)}" if cases else "no recall set"
        print(f"Dead, propose dropping ({len(dead)}, searched in {LENS_DEAD_SWEEPS}+ sweeps, "
              f"no match; {cost}): " + ", ".join(dead))
    dead_p = [r["t"] for r in rows if not r["hits"] and not r["filed"] and r["t"].lower() in pinned]
    if dead_p:
        print(f"Pinned and quiet (the user's call, never cut by a refresh): {', '.join(dead_p)}")


# The chatter reasons that mean "a search term found it and the lens gate said no".
# over-limit rows passed the gate and lost on room; link-seen rows are already in hand.
JUDGE_REASONS = ("below-bar", "off-lens")
JUDGE_PRICE = {"claude-opus-5-5": (4.0, 20.0), "claude-sonnet-5-5": (2.0, 10.0),
               "claude-haiku-5-5": (0.10, 0.50)}  # $ per million tokens, in and out


def _judge_system(f: Facts, lens: dict) -> str:
    themes = [*(lens.get("themes") or []), *((lens.get("pinned") or {}).get("themes") or [])]
    terms = [*(lens.get("terms") or [])[:30], *((lens.get("pinned") or {}).get("terms") or [])]
    return (
        f"You screen forum posts and press items for {f.company}'s market watch. "
        "A phrase filter already turned every one of them away; your job is to catch the "
        "ones it was wrong about, because they say the same thing in other words.\n\n"
        "The watch covers these themes:\n" + "\n".join(f"- {t}" for t in themes) +
        "\n\nThe filter's own phrases, for reference: " + "; ".join(terms) + ".\n\n"
        "Keep a post only when it argues, reports evidence on, or asks about one of the "
        "themes. A launch or tool that merely uses AI coding, a general AI story, and anything "
        "about another field are not on-lens. When unsure, leave it out. Return the index of "
        "each post you keep and, in under fifteen words, which theme it speaks to."
    )


def _judge_rows(d: dict[str, Path], cases: bool, files: int) -> list[dict]:
    if cases:
        return [{"channel": "recall-set", "url": c["url"], "points": 0, "case": c["name"],
                 "text": re.sub(r"\s+", " ", c["text"])[:600]} for c in _recall_cases(d)]
    rows: dict[str, dict] = {}
    for cf in (sorted(d["chatter"].glob("*.jsonl")) if d["chatter"].is_dir() else [])[-files:]:
        for line in cf.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            t = html.unescape(str(r.get("text") or ""))
            if r.get("reason") in JUDGE_REASONS and r.get("url") and len(t) >= 40:
                rows[r["url"]] = {**r, "text": t[:600]}
    return sorted(rows.values(), key=lambda r: -(r.get("points") or 0))


def cmd_wiki_judge(args, paths: Paths) -> None:
    """A model reads the posts a sweep term found and the lens gate turned away, and
    keeps the ones that make the lens's argument in other words. The gate matches
    phrases, so a post saying "AI-written code you don't understand" passes nothing
    the lens wrote. Without --go this prices the run and spends nothing: the session
    puts that price to the user and runs it only on a yes. --cases runs the same
    judge on the recall set first, which is how to tell whether it is worth paying for.
    Proposes only: kept posts reach the vault through `wiki-inbox --urls`."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    d = wiki_dirs(paths)
    if not d["root"].is_dir():
        die(f"no vault at {d['root']} — bootstrap it first with the /wiki skill (Phase 0)")
    lens: dict = {}
    if (d["work"] / "lens.json").exists():
        lens = json.loads((d["work"] / "lens.json").read_text())
    if not lens.get("themes"):
        die("lens.json has no themes for the judge to read: regenerate the lens with /wiki first")
    rows = _judge_rows(d, args.cases, args.chatter_files)
    if args.min_points:
        rows = [r for r in rows if (r.get("points") or 0) >= args.min_points]
    rows = rows[: args.limit]
    if not rows:
        die("nothing to judge: run wiki-sweep first" if not args.cases else
            "no recall cases: clip on-lens posts into raw/ by hand, or wiki-recall --add <url>")

    model = args.model or os.environ.get("WIKI_JUDGE_MODEL") or "claude-opus-5-5"
    system = _judge_system(f, lens)
    batches = [rows[i:i + args.batch] for i in range(0, len(rows), args.batch)]
    est_in = len(system) // 3 * len(batches) + sum(len(r["text"]) // 3 + 8 for r in rows)
    est_out = 40 * len(rows) // 4 + 300 * len(batches)  # a quarter kept, plus thinking slack
    pin, pout = JUDGE_PRICE.get(model, (4.0, 20.0))
    cost = (est_in * pin + est_out * pout) / 1e6
    what = "recall-set case(s)" if args.cases else "post(s) the lens turned away"
    print(f"# Wiki judge — {f.company} — {date.today().isoformat()}\n")
    print(f"{len(rows)} {what}, {len(batches)} request(s) to {model}: "
          f"about {est_in:,} tokens in, {est_out:,} out, roughly ${cost:.2f}.")
    if not args.go:
        print("\nNothing spent. Ask the user, then rerun with --go.")
        return

    import anthropic
    client = anthropic.Anthropic()
    schema = {"type": "object", "additionalProperties": False, "required": ["keep"],
              "properties": {"keep": {"type": "array", "items": {
                  "type": "object", "additionalProperties": False, "required": ["i", "why"],
                  "properties": {"i": {"type": "integer"}, "why": {"type": "string"}}}}}}

    def judge(batch: list[dict]) -> tuple[list[tuple[dict, str]], int, int]:
        posts = "\n\n".join(f"[{i}] ({r.get('channel')}) {r['text']}" for i, r in enumerate(batch))
        try:
            resp = client.beta.messages.create(
                model=model, max_tokens=4000,
                system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
                messages=[{"role": "user", "content": posts}],
                output_config={"effort": "low", "format": {"type": "json_schema", "schema": schema}},
                betas=["server-side-fallback-2026-07-01"], fallbacks="default",
            )
        except anthropic.RateLimitError:
            eprint("  judge: rate-limited; that batch is skipped")
            return [], 0, 0
        except anthropic.APIStatusError as e:
            eprint(f"  judge: HTTP {e.status_code}; that batch is skipped")
            return [], 0, 0
        except anthropic.APIConnectionError:
            eprint("  judge: connection failed; that batch is skipped")
            return [], 0, 0
        if resp.stop_reason in ("refusal", "max_tokens"):
            eprint(f"  judge: batch stopped ({resp.stop_reason}); skipped")
            return [], resp.usage.input_tokens, resp.usage.output_tokens
        text = next((b.text for b in resp.content if b.type == "text"), "{}")
        kept = [(batch[k["i"]], k["why"]) for k in json.loads(text).get("keep", [])
                if 0 <= k["i"] < len(batch)]
        u = resp.usage
        used_in = u.input_tokens + (u.cache_read_input_tokens or 0) + (u.cache_creation_input_tokens or 0)
        return kept, used_in, u.output_tokens

    kept: list[tuple[dict, str]] = []
    tin = tout = 0
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for k, i_, o_ in ex.map(judge, batches):
            kept.extend(k)
            tin, tout = tin + i_, tout + o_
    print(f"Spent {tin:,} tokens in, {tout:,} out, about ${(tin * pin + tout * pout) / 1e6:.2f}.\n")

    if args.cases:
        print(f"Judge kept {len(kept)}/{len(rows)} known on-lens post(s):")
        got = {r["url"] for r, _ in kept}
        for r in rows:
            why = next((w for x, w in kept if x["url"] == r["url"]), "")
            print(f"  {'kept' if r['url'] in got else '----'}  {r['case'][:70]}"
                  + (f"  ({why})" if why else ""))
        return
    out = d["work"] / f"judged-{date.today().isoformat()}.json"
    out.write_text(json.dumps({"generated": now_iso(), "model": model, "judged": len(rows),
                               "kept": [{**r, "why": w} for r, w in kept]},
                              indent=2, ensure_ascii=False))
    print(f"Kept {len(kept)} of {len(rows)}, highest engagement first. Each is a post the lens "
          "missed or a judge mistake; the user decides. Take one in with "
          "`gtm.py wiki-inbox --urls <url>`.\n")
    for n, (r, why) in enumerate(sorted(kept, key=lambda x: -(x[0].get("points") or 0)), 1):
        print(f"{n}. [{r.get('channel')}, {r.get('date', '')}, {r.get('points') or 0} pts] "
              f"{r['text'][:90]}\n   {r['url']}\n   {why}")
    print(f"\nWritten to {out.relative_to(paths.root) if out.is_relative_to(paths.root) else out}.")


# ---------------------------------------------------------------- X (Developer API v2)
# X bills a read per post or user it returns, so every call here asks for the least
# that answers the question: list posts newer than the last run's newest, no author
# expansion where the cached member map already names the author, and one broad
# search per sweep. The curated lists are the signal; broad search only finds people
# to propose for them, and nothing writes to X except `x-list` on the user's say-so.
X_API = "https://api.x.com/2"
X_POST_FIELDS = "created_at,author_id,text,entities,public_metrics,referenced_tweets"
X_SEARCH_MAX_QUERY = 512    # recent-search query length on self-serve access
X_SEARCH_MIN_LIKES = 5      # broad-search floor; dropped for good if X rejects min_likes:
X_SEARCH_MIN_PHRASES = 2    # lens phrases a broad-search post needs to reach the inbox
X_CONFIRM_MIN_PHRASES = 2   # distinct lens phrases an author's confirmed posts must cover
X_CONFIRM_MAX = 3           # authors confirmed per sweep, one from: search of 10 posts each
X_CONFIRM_MIN_ON_LENS = 3   # of those 10, how many must clear the lens to be proposed
X_RECHECK_DAYS = 30         # an author already confirmed (or not) is left alone this long
X_DRIFT_DAYS = 90           # a member with no on-lens post this long is proposed for removal
X_MEMBERS_TTL_DAYS = 7      # how stale the cached list-member map may get
X_OAUTH_SCOPES = "tweet.read users.read list.read list.write offline.access"
X_OAUTH_REDIRECT = "http://127.0.0.1:8765/callback"


class XStop(Exception):
    """A refusal that ends the X channel for this run (no credit, bad token, rate
    limit). Carrying on would only collect the same refusal once per list."""


def x_check(r: httpx.Response) -> tuple[int, dict]:
    try:
        j = r.json()
    except ValueError:
        j = {}
    if r.status_code == 402:
        raise XStop("402, the X account has no API credit left (console.x.com)")
    if r.status_code == 429:
        raise XStop("429, rate-limited")
    if r.status_code == 401:
        raise XStop(f"401, {x_err(j) or 'the token was refused'}")
    if r.status_code >= 500:
        raise XStop(f"{r.status_code}, X server error")
    return r.status_code, j


def x_get(c: httpx.Client, path: str, params: dict | None = None) -> tuple[int, dict]:
    return x_check(c.get(f"{X_API}{path}", params=params))


def x_err(j: dict) -> str:
    e = (j.get("errors") or [{}])[0]
    return e.get("message") or e.get("detail") or j.get("detail") or j.get("title") or ""


def x_time(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def x_load(p: Path, *keys: str) -> dict:
    try:
        s = json.loads(p.read_text())
    except (OSError, json.JSONDecodeError):
        s = {}
    for k in keys:
        s.setdefault(k, {})
    return s


def x_members(c: httpx.Client, lid: str) -> dict[str, dict]:
    """A list's members as {user_id: {handle, name}}: the map that lets list reads
    skip the per-post author expansion. Capped at 1,000 members."""
    out: dict[str, dict] = {}
    params: dict[str, Any] = {"max_results": 100}
    for _ in range(10):
        st, j = x_get(c, f"/lists/{lid}/members", params)
        if st != 200:
            eprint(f"  x list {lid} members: {st} {x_err(j)}")
            break
        for u in j.get("data") or []:
            out[u["id"]] = {"handle": u.get("username") or "", "name": u.get("name") or ""}
        nt = (j.get("meta") or {}).get("next_token")
        if not nt:
            break
        params["pagination_token"] = nt
    return out


def x_search_query(terms: list[str], suffix: str) -> str:
    """OR the terms into one recent-search query under X's length cap, in the order
    given (the caller puts pinned terms first). A term that would overflow is skipped
    so a shorter one after it can still fit. Single words are left out: measured on
    the first live sweep, one-word lens terms ("onboarding") filled every result with
    posts from other trades, while quoted phrases stayed on the field."""
    picked: list[str] = []
    for t in terms:
        t = re.sub(r"\s*\([^)]*\)", "", t).replace('"', "").strip()
        if not t or re.fullmatch(r"\w+", t):
            continue
        tok = f'"{t}"'
        if tok in picked:
            continue
        if len("(" + " OR ".join([*picked, tok]) + ")" + suffix) <= X_SEARCH_MAX_QUERY:
            picked.append(tok)
    return f"({' OR '.join(picked)}){suffix}" if picked else ""


def watchlist_x_handles(path: Path) -> dict[str, str]:
    """@handles in the "Where they talk" column of watchlist.md's People table, as
    {handle_lower: person}. Every instance's watchlist follows wiki-schema.md's table,
    so this reads that one column and nothing else."""
    if not path.exists():
        return {}
    out: dict[str, str] = {}
    people, col = False, None
    for ln in path.read_text(errors="replace").splitlines():
        if ln.startswith("## "):
            people, col = ln.strip().lower() == "## people", None
            continue
        if not people or not ln.startswith("|"):
            continue
        cells = [x.strip() for x in ln.strip().strip("|").split("|")]
        if col is None:
            low = [x.lower() for x in cells]
            col = low.index("where they talk") if "where they talk" in low else -1
            continue
        if col < 0 or col >= len(cells) or not cells[0].strip("-: "):
            continue
        person = re.sub(r"[\[\]]", "", cells[0])
        for h in re.findall(r"(?<![\w.])@([A-Za-z0-9_]{1,15})\b", cells[col]):
            out.setdefault(h.lower(), person)
    return out


def env_set(path: Path, key: str, value: str) -> None:
    """Set one KEY=value line in .env in place, leaving every other line as it was."""
    lines = path.read_text().splitlines() if path.exists() else []
    pat = re.compile(rf"^\s*{re.escape(key)}\s*=")
    for i, ln in enumerate(lines):
        if pat.match(ln):
            lines[i] = f"{key}={value}"
            break
    else:
        lines.append(f"{key}={value}")
    path.write_text("\n".join(lines) + "\n")
    os.environ[key] = value


def x_oauth_token(data: dict) -> dict:
    cid = os.environ.get("X_CLIENT_ID") or ""
    sec = os.environ.get("X_CLIENT_SECRET") or ""
    r = httpx.post(f"{X_API}/oauth2/token", data={**data, "client_id": cid},
                   auth=(cid, sec) if sec else None, timeout=TIMEOUT)
    if r.status_code != 200:
        hint = ("\n  the app is a confidential client (Web App): set X_CLIENT_SECRET, or switch "
                "it to Native App in console.x.com"
                if r.status_code == 401 and not sec else "")
        die(f"X token exchange failed: {r.status_code} {r.text[:300]}{hint}")
    return r.json()


def x_oauth_authorize(env_path: Path) -> None:
    """One-time OAuth 2.0 PKCE consent in the browser. Stores the refresh token, which
    is all `x-list` needs afterwards; the bearer token cannot write to a list."""
    import base64
    import secrets
    import webbrowser
    from http.server import BaseHTTPRequestHandler, HTTPServer
    from urllib.parse import parse_qs, urlencode

    cid = os.environ.get("X_CLIENT_ID")
    if not cid:
        die("X_CLIENT_ID is not set: create an OAuth 2.0 client in console.x.com "
            "(see .env.example)")
    redirect = os.environ.get("X_OAUTH_REDIRECT") or X_OAUTH_REDIRECT
    ru = urlparse(redirect)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    state = secrets.token_urlsafe(16)
    url = "https://x.com/i/oauth2/authorize?" + urlencode({
        "response_type": "code", "client_id": cid, "redirect_uri": redirect,
        "scope": X_OAUTH_SCOPES, "state": state,
        "code_challenge": challenge, "code_challenge_method": "S256"})
    got: dict[str, str] = {}

    class Callback(BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            u = urlparse(self.path)
            if u.path != ru.path:
                self.send_response(404)
                self.end_headers()
                return
            got.update({k: v[0] for k, v in parse_qs(u.query).items()})
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"X authorization received. You can close this tab.")

        def log_message(self, *a: Any) -> None:
            pass

    srv = HTTPServer((ru.hostname or "127.0.0.1", ru.port or 80), Callback)
    srv.timeout = 10
    print(f"Approve list access in the browser (opening it now):\n{url}\n")
    webbrowser.open(url)
    deadline = time.time() + 300
    while not got and time.time() < deadline:
        srv.handle_request()
    srv.server_close()
    if got.get("state") != state or not got.get("code"):
        die(f"X authorization failed: {got.get('error') or 'no code came back within 5 minutes'}")
    tok = x_oauth_token({"grant_type": "authorization_code", "code": got["code"],
                         "redirect_uri": redirect, "code_verifier": verifier})
    if not tok.get("refresh_token"):
        die("X returned no refresh token; the offline.access scope was not granted")
    env_set(env_path, "X_OAUTH_REFRESH_TOKEN", tok["refresh_token"])


def x_user_client(env_path: Path) -> httpx.Client:
    """A client acting as the list owner. X rotates the refresh token on every use,
    so the new one goes straight back into .env."""
    rt = os.environ.get("X_OAUTH_REFRESH_TOKEN")
    if not os.environ.get("X_CLIENT_ID") or not rt:
        die("x-list needs X_CLIENT_ID and X_OAUTH_REFRESH_TOKEN: run `gtm.py x-list --auth` "
            "once (see .env.example)")
    tok = x_oauth_token({"grant_type": "refresh_token", "refresh_token": rt})
    if tok.get("refresh_token"):
        env_set(env_path, "X_OAUTH_REFRESH_TOKEN", tok["refresh_token"])
    return httpx.Client(headers={"Authorization": f"Bearer {tok['access_token']}",
                                 "User-Agent": UA}, timeout=TIMEOUT)


def cmd_x_list(args, paths: Paths) -> None:
    """The one command that writes to X: add or remove the curated-list members the
    user approved from a wiki-sweep proposal. `--reject` and `--members` change
    nothing on X."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()
    d = wiki_dirs(paths)
    env_path = paths.root / ".env"
    if args.auth:
        x_oauth_authorize(env_path)
        print("X authorization saved: X_OAUTH_REFRESH_TOKEN is in .env. "
              "`gtm.py x-list --add @handle` now works.")
        return
    xs_path, led_path = d["work"] / "x-state.json", d["work"] / "x-authors.json"
    xs = x_load(xs_path, "lists", "search")
    led = x_load(led_path, "authors")
    d["work"].mkdir(parents=True, exist_ok=True)
    handles = [h.lstrip("@") for h in (args.add or args.remove or args.reject or [])]
    if args.reject:
        for h in handles:
            hit = [a for a in led["authors"].values() if (a.get("handle") or "").lower() == h.lower()]
            for a in hit or [led["authors"].setdefault(f"@{h.lower()}", {"handle": h, "posts": []})]:
                a["status"] = "rejected"
        led_path.write_text(json.dumps(led, indent=2, ensure_ascii=False))
        print(f"Rejected {', '.join('@' + h for h in handles)}: no sweep proposes them again.")
        return
    lid = args.list or next((s.strip() for s in (os.environ.get("X_LIST_IDS") or "").split(",")
                             if s.strip()), "")
    if not lid:
        die("no list: pass --list <id> or set X_LIST_IDS")
    ls = xs["lists"].setdefault(lid, {})
    members: dict = ls.setdefault("members", {})
    try:
        if args.members or not handles:
            tok = os.environ.get("X_API_BEARER_TOKEN")
            if not tok:
                die("X_API_BEARER_TOKEN not set (see .env.example)")
            with httpx.Client(headers={"Authorization": f"Bearer {tok}", "User-Agent": UA},
                              timeout=TIMEOUT) as c:
                fresh_map = x_members(c, lid)
            for uid, u in fresh_map.items():
                u["since"] = (members.get(uid) or {}).get("since") or today()
            members.clear()
            members.update(fresh_map)
            ls["members_at"] = now_iso()
            print(f"List {lid}: {len(members)} member(s)")
            for u in sorted(members.values(), key=lambda u: u["handle"].lower()):
                print(f"  @{u['handle']}  {u['name']}")
            return
        with x_user_client(env_path) as c:
            st, j = x_get(c, "/users/by", {"usernames": ",".join(handles)})
            if st != 200:
                die(f"X user lookup failed: {st} {x_err(j)}")
            found = {u["username"].lower(): u for u in j.get("data") or []}
            for h in handles:
                u = found.get(h.lower())
                if not u:
                    print(f"  @{h}: no such X account")
                    continue
                if args.add:
                    st, j = x_check(c.post(f"{X_API}/lists/{lid}/members", json={"user_id": u["id"]}))
                    ok = (j.get("data") or {}).get("is_member") is True
                else:
                    st, j = x_check(c.delete(f"{X_API}/lists/{lid}/members/{u['id']}"))
                    ok = (j.get("data") or {}).get("is_member") is False
                if not ok:
                    print(f"  @{h}: {st} {x_err(j) or 'X did not confirm the change'}")
                    continue
                if args.add:
                    members[u["id"]] = {"handle": u["username"], "name": u.get("name") or "",
                                        "since": today()}
                else:
                    members.pop(u["id"], None)
                a = led["authors"].get(u["id"])
                if a:
                    a["status"] = "added" if args.add else "removed"
                print(f"  @{u['username']}: {'added to' if args.add else 'removed from'} list {lid}")
    except XStop as e:
        die(f"X refused: {e}")
    finally:
        xs_path.write_text(json.dumps(xs, indent=2, ensure_ascii=False))
        if led["authors"]:
            led_path.write_text(json.dumps(led, indent=2, ensure_ascii=False))


def cmd_wiki_sweep(args, paths: Paths) -> None:
    """Propose candidate sources for the wiki inbox. Writes ONLY the candidates
    file; nothing enters the vault until the user approves (wiki-inbox, then the
    skill's Phase 1). Manual command, never on the 0700 job: it is external traffic."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()
    d = wiki_dirs(paths)

    lens: dict = {}
    lens_path = d["work"] / "lens.json"
    if lens_path.exists():
        try:
            lens = json.loads(lens_path.read_text())
        except json.JSONDecodeError:
            lens = {}
    # Refuse before the fetching starts, not after: a stale lens means the candidates
    # this run is about to rank are ranked against a superseded read of the category.
    # A printed warning was not enough. The 2026-10-27 expert run read it, swept anyway
    # and refreshed afterwards, so the check stops the run like `verify` does.
    lstat = lens_status(d, f.last_reviewed, paths)
    lnotice = lens_notice(lstat)
    for ln in lnotice:
        print(f"  ! {ln}", file=sys.stderr)
    if lnotice and not args.stale_lens:
        eprint("  ! wiki-sweep refused: refresh the lens, then run `wiki-recall --stamp`. "
               "`--stale-lens` sweeps anyway; expert mode never passes it.")
        sys.exit(2)
    terms = sweep_terms(f, lens, args.terms)
    # The gate is the lens's curated phrases, not the category's loose tokens: see
    # LensGate. An empty gate means nothing distinctive survived, which is a lens
    # problem, and it is said out loud rather than letting every post through silently.
    dpat = lens_gate(lens, f.category)
    if not dpat:
        eprint("  ! no on-lens gate: neither work/lens.json's terms nor the spec category "
               "yielded a distinctive phrase. Every post that matches a search term will "
               "be proposed. Refresh the lens in /wiki Phase 1.")

    cand_path = d["work"] / "sweep-candidates.json"
    # The seen set blocks re-proposal, so it must hold only what was ACCEPTED, never
    # everything ever offered. Proposing and marking seen in one step burned the pool:
    # a candidate the user passed over never came back, and a voice that posts weekly
    # went invisible after its first appearance. Two sources, both meaning "already in
    # the vault or on its way there": URLs wiki-inbox actually materialized, and the
    # url: frontmatter of every existing source page.
    seen: set[str] = set()
    if d["accepted"].exists():
        try:
            seen = set(json.loads(d["accepted"].read_text()).get("accepted", []))
        except json.JSONDecodeError:
            seen = set()
    sdir = d["root"] / "sources"
    if sdir.is_dir():
        for sp in sdir.glob("*.md"):
            m = re.search(r"(?m)^url:\s*(\S+)", sp.read_text(errors="replace"))
            if m:
                seen.add(m.group(1).strip())
    # Competitor-page changes keep their own seen_key ledger in the candidates file:
    # they are keyed url#hash and must not re-fire until the page changes AGAIN, which
    # is a different rule from "the user did not pick it this week".
    if cand_path.exists():
        try:
            seen |= {k for k in json.loads(cand_path.read_text()).get("seen", [])
                     if "#" in k}
        except json.JSONDecodeError:
            pass

    # Everything already emitted THIS run, which is a different question from `seen`.
    # A story matching five of the ~45 search terms is found five times, and the digest
    # listed it five times: a 25-row candidate list carried nine distinct items. Only
    # the X channel deduped, and only within itself.
    proposed: set[str] = set()

    cands: list[dict] = []
    # Everything below the proposal bar lands here instead of being dropped to a
    # counter. One week of what 200 practitioners repeat is a better trend signal
    # than any single long-form article, and this file never enters a model context:
    # `wiki-signals` aggregates it on disk and prints bounded totals.
    chatter: list[dict] = []

    chattered: set[str] = set()

    def keep_chatter(channel: str, text: str, url: str, when: str, points: int,
                     author: str = "", handle: str = "", links: list[str] | None = None,
                     reason: str = "below-bar", via: str = "") -> None:
        t = (text or "").strip()
        if not t:
            return
        # Same reason as `proposed`, on the other side of the bar: one post found by
        # five search terms was five chatter rows, which inflates every volume count
        # wiki-signals prints. Distinct-author ranking survived it; nothing else did.
        if url:
            if url in chattered:
                return
            chattered.add(url)
        matched = dpat.matched(t) if dpat else []
        chatter.append({
            "channel": channel, "author": author, "handle": handle,
            "date": when, "url": url, "text": t, "points": int(points or 0),
            "matched_terms": matched, "has_link": bool(links),
            "domains": sorted({domain_of(u) for u in (links or []) if u}),
            "reason": reason,
            # Which search returned the row, so `wiki-recall --yield` can price a term
            # by what it fetched and not only by what the gate saw in the text.
            "fetched_by": [via] if via else [],
        })

    skip = skipped_channels()
    if "hn" in skip:
        eprint("  hn: skipped (SKIP_CHANNELS); this is a switched-off channel, "
               "not a quiet one")
    else:
        # --- Hacker News (Algolia), newest first: the "latest discussions" feed.
        with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT) as c:
            for t in terms:
                try:
                    r = c.get(
                        "https://hn.algolia.com/api/v1/search_by_date",
                        params={"query": t, "tags": "story", "hitsPerPage": 10},
                    )
                    r.raise_for_status()
                    for h in r.json().get("hits", []):
                        title = (h.get("title") or "").strip()
                        url = h.get("url") or f"https://news.ycombinator.com/item?id={h.get('objectID')}"
                        txt = re.sub(r"<[^>]+>", " ", f"{title} {h.get('story_text') or ''}")
                        txt = re.sub(r"\s+", " ", txt).strip()
                        if url in seen:
                            continue
                        if len(txt) < 40 or (dpat and not dpat.search(txt)):
                            keep_chatter("hn", txt, url, (h.get("created_at") or "")[:10],
                                         h.get("points") or 0, author=h.get("author") or "", via=t)
                            continue
                        if url in proposed:
                            continue
                        proposed.add(url)
                        cands.append({
                            "source": "hn", "term": t, "title": title or txt[:80], "url": url,
                            "date": (h.get("created_at") or "")[:10], "points": h.get("points") or 0,
                            "thread": f"https://news.ycombinator.com/item?id={h.get('objectID')}",
                            "excerpt": txt[:400],
                        })
                except Exception as e:
                    eprint(f"  hn '{t}': {type(e).__name__}")

    # --- Reddit, newest first. Two transports, in order: the OAuth JSON API if
    # REDDIT_CLIENT_ID/SECRET are set, otherwise the old.reddit.com HTML search
    # page. The unauthenticated JSON endpoint is gone (403 since 2026-08), so
    # without creds the HTML route is the only one left. If Reddit closes that
    # route too, this channel goes dark until REDDIT_CLIENT_ID and
    # REDDIT_CLIENT_SECRET are set; there is no third transport.
    rid, rsec = os.environ.get("REDDIT_CLIENT_ID"), os.environ.get("REDDIT_CLIENT_SECRET")
    if "reddit" in skip:
        rid = rsec = None
        eprint("  reddit: skipped (SKIP_CHANNELS); this is a switched-off channel, "
               "not a quiet one")
    token = None
    if rid and rsec:
        try:
            tr = httpx.post(
                "https://www.reddit.com/api/v1/access_token",
                data={"grant_type": "client_credentials"}, auth=(rid, rsec),
                headers={"User-Agent": UA}, timeout=TIMEOUT,
            )
            tr.raise_for_status()
            token = tr.json().get("access_token")
        except Exception as e:
            eprint(f"  reddit oauth failed ({type(e).__name__}); falling back to the HTML page")
    reddit_ran_json = False
    if token:
        hdrs = {"User-Agent": UA, "Authorization": f"bearer {token}"}
        with httpx.Client(headers=hdrs, timeout=TIMEOUT) as c:
            for t in terms:
                try:
                    r = c.get(
                        "https://oauth.reddit.com/search",
                        params={"q": t, "limit": 10, "sort": "new", "t": "month"},
                        follow_redirects=True,
                    )
                    if r.status_code == 429:
                        eprint("  reddit rate-limited; skipping remaining terms this run")
                        break
                    r.raise_for_status()
                    reddit_ran_json = True
                    for ch in r.json().get("data", {}).get("children", []):
                        dd = ch.get("data", {})
                        title = (dd.get("title") or "").strip()
                        txt = re.sub(r"\s+", " ", f"{title} {dd.get('selftext', '')}").strip()
                        url = f"https://reddit.com{dd.get('permalink', '')}"
                        when = datetime.fromtimestamp(
                            dd.get("created_utc", 0), timezone.utc).strftime("%Y-%m-%d")
                        if url in seen:
                            continue
                        if len(txt) < 60 or (dpat and not dpat.search(txt)):
                            keep_chatter(f"reddit:r/{dd.get('subreddit', '?')}", txt, url, when,
                                         dd.get("score") or 0, author=dd.get("author") or "", via=t)
                            continue
                        if url in proposed:
                            continue
                        proposed.add(url)
                        cands.append({
                            "source": f"reddit:r/{dd.get('subreddit', '?')}", "term": t,
                            "title": title or txt[:80], "url": url,
                            "date": when,
                            "points": dd.get("score") or 0, "excerpt": txt[:400],
                        })
                except Exception as e:
                    eprint(f"  reddit '{t}': {type(e).__name__}")
    reddit_fallback = ""  # "" | "rss" | "html" | "skipped", for the summary note below
    if "reddit" in skip:
        reddit_fallback = "skipped"
    elif not reddit_ran_json:
        eprint("  reddit: no OAuth token; reading the RSS search feed "
               "(set REDDIT_CLIENT_ID/REDDIT_CLIENT_SECRET for the full API)")
        rss_added = _reddit_rss_channel(terms, cands=cands, keep_chatter=keep_chatter,
                                        dpat=dpat, seen=seen, proposed=proposed)
        reddit_fallback = "rss"
        if rss_added == 0:
            eprint("  reddit rss: no results; falling back to the old.reddit.com HTML "
                   "page (brittle — set REDDIT_CLIENT_ID/REDDIT_CLIENT_SECRET for the API)")
            _reddit_html_channel(terms, cands=cands, keep_chatter=keep_chatter, dpat=dpat,
                                 seen=seen, proposed=proposed)
            reddit_fallback = "html"

    # --- X (Developer API v2), newest first: list members' posts plus the external
    # articles they link, then with X_SEARCH one broad search whose authors become
    # list proposals. Each read is billed, so see the X constants for what is asked.
    # The token gates everything; a missing piece skips with a one-line notice and
    # every other channel runs unchanged.
    tok = os.environ.get("X_API_BEARER_TOKEN")
    list_ids = [s.strip() for s in (os.environ.get("X_LIST_IDS") or "").split(",") if s.strip()]
    x_search_on = (os.environ.get("X_SEARCH") or "").strip().lower() in {"1", "true", "yes", "on"}
    x_props: dict[str, list] = {"add": [], "watch": [], "drop": []}
    if "x" in skip:
        eprint("  x: skipped (SKIP_CHANNELS); this is a switched-off channel, "
               "not a quiet one")
    elif not tok:
        eprint("  x skipped: X_API_BEARER_TOKEN not set (see .env.example)")
    elif not list_ids and not x_search_on:
        eprint("  x skipped: neither X_LIST_IDS nor X_SEARCH is set (see .env.example)")
    else:
        now = datetime.now(timezone.utc)
        since = now - timedelta(days=X_WINDOW_DAYS)
        xs_path, led_path = d["work"] / "x-state.json", d["work"] / "x-authors.json"
        xs = x_load(xs_path, "lists", "search")
        led = x_load(led_path, "authors")
        x_posts = x_arts = x_below = 0

        def take_x_post(src: str, tw: dict, handle: str, name: str,
                        need: int = 1, via: str = "") -> list[str]:
            """One post through the lens and into candidates or chatter. Returns the
            distinct lens phrases it carries when on-lens, else [].

            `need` is how many phrases it takes to become an inbox candidate. A
            broad-search post carried one to be returned at all, so for those the gate
            only adds a second: on the first live sweep one phrase passed posts on grid
            blackouts, school lighting and SCADA forensics. One phrase still counts
            toward the author ledger, where breadth is tested later."""
            nonlocal x_posts, x_arts, x_below
            x_posts += 1
            tid = tw.get("id")
            turl = f"https://x.com/{handle}/status/{tid}" if handle else f"https://x.com/i/status/{tid}"
            txt = re.sub(r"\s+", " ", tw.get("text") or "").strip()
            dt = (tw.get("created_at") or "")[:10]
            m = tw.get("public_metrics") or {}
            pts = int(m.get("like_count") or 0) + int(m.get("retweet_count") or 0)
            arts = [ue.get("expanded_url") for ue in
                    ((tw.get("entities") or {}).get("urls") or [])
                    if domain_of(ue.get("expanded_url") or "")
                    not in {"t.co", "twitter.com", "x.com"}
                    and "/status/" not in (ue.get("expanded_url") or "")]
            who = f"{name} (@{handle})".strip("( )") if handle else (name or "@?")
            # The lens test applies to linked and text-only posts alike.
            # It used to gate only the text-only branch, so any post
            # carrying a link got proposed whatever it said, and the vault
            # drifted toward what the list links rather than what it argues.
            hit = dpat.distinct(txt) if dpat else ["(no lens)"]
            on_lens = bool(hit)
            strong = len(hit) >= need
            if arts:
                art = next((u for u in arts if u not in seen and u not in proposed), None)
                if art is None or not strong:
                    # Every link already taken, or off-lens: still evidence
                    # of what the list is passing around this week.
                    x_below += 1
                    keep_chatter(src, txt, turl, dt, pts, author=who, handle=handle,
                                 links=arts, reason="link-seen" if strong else "below-bar" if on_lens else "off-lens",
                                 via=via)
                    return hit
                x_arts += 1
                proposed.add(art)
                cands.append({
                    "source": src, "term": via, "title": txt[:80],
                    "url": art, "date": dt, "points": pts,
                    "thread": turl, "excerpt": f"@{handle}: {txt[:300]}",
                })
                return hit
            if len(txt) < 40 or not strong:
                x_below += 1
                keep_chatter(src, txt, turl, dt, pts, author=who, handle=handle, via=via)
                return hit if len(txt) >= 40 else []
            if turl not in seen and turl not in proposed:
                proposed.add(turl)
                cands.append({
                    "source": src, "term": via, "title": txt[:80],
                    "url": turl, "date": dt, "points": pts,
                    "excerpt": f"{who}: {txt[:400]}",
                })
            return hit

        def in_window(tw: dict) -> bool:
            return (tw.get("created_at") or "") >= x_time(since)

        def is_repost(tw: dict) -> bool:
            """A retweet or a reply: neither is the member's own post. Replies were 4 in
            5 of the list's posts on 2026-10-23 ("@x indeed"), every one billed and none
            able to clear the lens. Old-style "RT @" text is a retweet too."""
            if (tw.get("text") or "").startswith("RT @"):
                return True
            return any(r.get("type") in ("retweeted", "replied_to")
                       for r in tw.get("referenced_tweets") or [])

        refreshed: set[str] = set()  # one member refresh per list per run, success or not
        try:
            with httpx.Client(headers={"Authorization": f"Bearer {tok}", "User-Agent": UA},
                              timeout=TIMEOUT) as c:
                for lid in list_ids:
                    ls = xs["lists"].setdefault(lid, {})
                    if not ls.get("name"):  # label only, fetched once
                        st, lj = x_get(c, f"/lists/{lid}", {"list.fields": "name"})
                        if st == 200:
                            ls["name"] = (lj.get("data") or {}).get("name") or ""
                        elif x_err(lj):
                            eprint(f"  x list {lid}: {x_err(lj)}")
                    src = f"x:{slugify(ls['name'])[:30]}" if ls.get("name") else f"x:list-{lid}"
                    members: dict = ls.setdefault("members", {})

                    def refresh_members() -> None:
                        refreshed.add(lid)
                        fresh_map = x_members(c, lid)
                        if fresh_map:
                            for uid, u in fresh_map.items():
                                u["since"] = (members.get(uid) or {}).get("since") or today()
                            members.clear()
                            members.update(fresh_map)
                            ls["members_at"] = now_iso()

                    if (ls.get("members_at") or "") < (now - timedelta(days=X_MEMBERS_TTL_DAYS)).isoformat():
                        refresh_members()
                    # since_id is only trusted while the post it names is inside the
                    # window; past that, a first-run window read is the same cost.
                    resume = ls.get("newest_id") if (ls.get("newest_at") or "") >= since.isoformat() else None
                    tweets: list[dict] = []
                    newest: str | None = None
                    if xs.get("list_operator") is not False:
                        # Search with list: filters on X's side and takes since_id, so a
                        # run pays only for posts it has not seen. The timeline endpoint
                        # takes neither and bills the whole page.
                        params: dict[str, Any] = {
                            "query": f"list:{lid} -is:retweet -is:reply",
                            "max_results": max(10, min(100, args.x_max)),
                            "post.fields": X_POST_FIELDS,
                        }
                        params["since_id" if resume else "start_time"] = resume or x_time(since)
                        st, j = x_get(c, "/tweets/search/recent", params)
                        if st == 400 and re.search(r"\blist\b|operator", x_err(j), re.I):
                            xs["list_operator"] = False
                            eprint("  x: recent search refused the list: operator for this "
                                   "account; reading list timelines instead")
                        elif st != 200:
                            eprint(f"  x list {lid}: {st} {x_err(j)}")
                            continue
                        else:
                            xs["list_operator"] = True
                            newest = (j.get("meta") or {}).get("newest_id")
                            while True:
                                tweets += [tw for tw in j.get("data") or [] if not is_repost(tw)]
                                nt = (j.get("meta") or {}).get("next_token")
                                if not nt or len(tweets) >= args.x_max:
                                    break
                                st, j = x_get(c, "/tweets/search/recent", {**params, "next_token": nt})
                                if st != 200:
                                    break
                    if xs.get("list_operator") is False:
                        # Timeline fallback: small pages once we know where we stopped,
                        # so the overshoot past the last-seen post stays a few posts.
                        page = 20 if resume else 100
                        params = {"max_results": page, "post.fields": X_POST_FIELDS}
                        got = 0
                        while True:
                            st, j = x_get(c, f"/lists/{lid}/tweets", params)
                            if st != 200:
                                eprint(f"  x list {lid}: {st} {x_err(j)}")
                                break
                            data = j.get("data") or []
                            if newest is None and data:
                                newest = data[0].get("id")
                            got += len(data)
                            fresh_posts = [tw for tw in data if in_window(tw) and
                                           (not resume or int(tw.get("id") or 0) > int(resume))]
                            tweets += [tw for tw in fresh_posts if not is_repost(tw)]
                            nt = (j.get("meta") or {}).get("next_token")
                            if len(fresh_posts) < len(data) or not nt or got >= args.x_max:
                                break
                            params["pagination_token"] = nt
                    if newest and newest != ls.get("newest_id"):
                        ls["newest_id"], ls["newest_at"] = newest, now_iso()
                    if not tweets:
                        eprint(f"  x list {lid}: no new posts since the last sweep")
                    last_on = ls.setdefault("last_on_lens", {})
                    for tw in tweets:
                        uid = tw.get("author_id") or ""
                        if uid and uid not in members and lid not in refreshed:
                            refresh_members()  # a new member since the last refresh
                        u = members.get(uid) or {}
                        if take_x_post(src, tw, u.get("handle") or "", u.get("name") or "",
                                       via=f"x:list:{lid}"):
                            last_on[uid] = (tw.get("created_at") or today())[:10]

                member_ids = {uid for ls in xs["lists"].values() for uid in ls.get("members") or {}}
                if x_search_on:
                    # One broad request per sweep: posts clear the same lens as the
                    # lists, and their authors start a ledger the confirmation reads.
                    xcfg = lens.get("x") or {}
                    bare_t, anch_t = lens_search_terms(lens, f.category)
                    hist = lens_term_history(d["chatter"], gate=dpat, filed_dir=d["root"] / "sources")
                    words = [str(w).strip() for w in (lens.get("anchor") or {}).get("words") or []
                             if str(w).strip()]
                    likes = f" min_likes:{X_SEARCH_MIN_LIKES}" if xs.get("min_likes_ok") is not False else ""
                    base = " -is:retweet -is:reply lang:en"
                    # Two requests: the phrases that pass bare, and the anchored ones ANDed
                    # with the anchor words, so "incident response" is only asked for
                    # beside "code" or "agent". `x.query` replaces both with one.
                    if xcfg.get("query"):
                        groups = [("bare", xcfg["query"])]
                    else:
                        groups = [("bare", x_search_query(lens_query_order(bare_t, hist) or terms,
                                                          base + likes))]
                        if anch_t and words:
                            aw = " (" + " OR ".join(f'"{w}"' if " " in w else w for w in words) + ")"
                            groups.append(("anchored", x_search_query(
                                lens_query_order(anch_t, hist), aw + base + likes)))
                    found: list = []
                    for gname, query in groups:
                        sq = xs["search"] if gname == "bare" else xs["search"].setdefault(gname, {})
                        resume = sq.get("newest_id") if (sq.get("newest_at") or "") >= since.isoformat() else None
                        params = {"query": query, "max_results": 100, "post.fields": X_POST_FIELDS,
                                  "expansions": "author_id",
                                  "user.fields": "username,name,description,public_metrics"}
                        params["since_id" if resume else "start_time"] = resume or x_time(since)
                        st, j = (0, {}) if not query else x_get(c, "/tweets/search/recent", params)
                        if st == 400 and likes and "min_likes" in query:
                            params["query"] = query.replace(likes, "")
                            st, j = x_get(c, "/tweets/search/recent", params)
                            if st == 200:
                                xs["min_likes_ok"] = False
                                eprint("  x search: min_likes: refused for this account; "
                                       "searching without the engagement floor")
                        if not query:
                            eprint(f"  x search ({gname}) skipped: the lens has no terms to search")
                            continue
                        if st != 200:
                            eprint(f"  x search ({gname}): {st} {x_err(j)}")
                            continue
                        sq["query"] = params["query"]
                        if (j.get("meta") or {}).get("newest_id"):
                            sq["newest_id"], sq["newest_at"] = j["meta"]["newest_id"], now_iso()
                        users = {u["id"]: u for u in (j.get("includes") or {}).get("users", [])}
                        got = j.get("data") or []
                        found += got
                        for tw in got:
                            u = users.get(tw.get("author_id") or "") or {}
                            on = take_x_post("x:search", tw, u.get("username") or "",
                                             u.get("name") or "", need=X_SEARCH_MIN_PHRASES,
                                             via=f"x:search:{gname}")
                            uid = u.get("id")
                            if not on or not uid or uid in member_ids:
                                continue
                            a = led["authors"].setdefault(uid, {"first_seen": today(), "posts": []})
                            # `x-list --reject` on a handle no sweep had seen keys it by
                            # @handle; fold that in so the rejection follows the ID.
                            held = led["authors"].pop(f"@{(u.get('username') or '').lower()}", None)
                            if held and held.get("status"):
                                a["status"] = held["status"]
                            bio = (u.get("description") or "").strip()
                            a.update({"handle": u.get("username") or "", "name": u.get("name") or "",
                                      "bio": bio, "bio_on_lens": bool(dpat and dpat.search(bio)),
                                      "followers": int((u.get("public_metrics") or {})
                                                       .get("followers_count") or 0)})
                            purl = f"https://x.com/{a['handle']}/status/{tw.get('id')}"
                            if purl not in {p["url"] for p in a["posts"]}:
                                a["posts"].append({"url": purl, "date": (tw.get("created_at") or "")[:10],
                                                   "hits": on})
                    if found:
                        eprint(f"--- x search: {len(found)} post(s) over {len(groups)} quer"
                               f"{'y' if len(groups) == 1 else 'ies'}, "
                               f"{len(led['authors'])} author(s) in the ledger")
                    # Confirmation: one viral post is not expertise. An author with two
                    # on-lens posts, or one plus an on-lens bio, gets one from: search of
                    # their last 10 posts, and is proposed only if enough clear the lens
                    # and together they cover more than one lens phrase. Breadth is what
                    # tells the field from a neighbouring trade: a security account says
                    # "incident response" every day and nothing else on the lens.
                    if not dpat:
                        eprint("  x search: no lens gate, so no author is confirmed or proposed")
                    else:
                        recheck = (now - timedelta(days=X_RECHECK_DAYS)).isoformat()
                        pool = [a for uid, a in led["authors"].items()
                                if uid not in member_ids and a.get("handle")
                                and a.get("status") not in {"rejected", "added", "proposed"}
                                and (a.get("checked_at") or "") < recheck
                                and (len(a["posts"]) >= 2 or (a["posts"] and a.get("bio_on_lens")))]
                        pool.sort(key=lambda a: (len({h for p in a["posts"] for h in p.get("hits") or []}),
                                                 len(a["posts"]), a.get("followers", 0)), reverse=True)
                        for a in pool[:X_CONFIRM_MAX]:
                            st, j = x_get(c, "/tweets/search/recent", {
                                "query": f"from:{a['handle']} -is:retweet", "max_results": 10,
                                "start_time": x_time(now - timedelta(days=7) + timedelta(minutes=5)),
                                "post.fields": "text"})
                            if st != 200:
                                eprint(f"  x confirm @{a['handle']}: {st} {x_err(j)}")
                                continue
                            ps = j.get("data") or []
                            hits = [dpat.distinct(p.get("text") or "") for p in ps]
                            n_on = sum(1 for h in hits if h)
                            covered = sorted({x for h in hits for x in h})
                            a.update({"checked_at": now_iso(), "confirm": [n_on, len(ps)],
                                      "phrases": covered,
                                      "status": "proposed" if n_on >= X_CONFIRM_MIN_ON_LENS
                                      and len(covered) >= X_CONFIRM_MIN_PHRASES
                                      else "unconfirmed"})
        except XStop as e:
            eprint(f"  x: stopped, {e}")
        except httpx.HTTPError as e:
            eprint(f"  x: {type(e).__name__}")
        finally:
            d["work"].mkdir(parents=True, exist_ok=True)
            xs_path.write_text(json.dumps(xs, indent=2, ensure_ascii=False))
            if led["authors"]:
                led_path.write_text(json.dumps(led, indent=2, ensure_ascii=False))
        eprint(f"--- x channel: {len(list_ids)} list(s), {x_posts} posts read, "
               f"{x_arts} article-linked, {x_below} below lens threshold")

        # Proposals, all local reads. The user approves each with `x-list`.
        member_ids = {uid for ls in xs["lists"].values() for uid in ls.get("members") or {}}
        member_handles = {(u.get("handle") or "").lower()
                          for ls in xs["lists"].values() for u in (ls.get("members") or {}).values()}
        rejected = {(a.get("handle") or "").lower() for a in led["authors"].values()
                    if a.get("status") == "rejected"}
        x_props["add"] = [a for uid, a in led["authors"].items()
                          if a.get("status") == "proposed" and uid not in member_ids]
        if member_handles:
            x_props["watch"] = [(h, who) for h, who in
                                watchlist_x_handles(d["root"] / "watchlist.md").items()
                                if h not in member_handles and h not in rejected]
        drift = (now - timedelta(days=X_DRIFT_DAYS)).date().isoformat()
        for lid, ls in xs["lists"].items():
            if lid not in list_ids:
                continue
            for uid, u in (ls.get("members") or {}).items():
                last = max((ls.get("last_on_lens") or {}).get(uid) or "", u.get("since") or "")
                if last and last < drift:
                    x_props["drop"].append((lid, u.get("handle") or uid, last))

    # --- Trade press (Serper /news, i.e. Google News). The forum channels cannot see a
    # market whose buyers do not post in public; operators and vendors announce through
    # press releases and trade titles instead. Queries are the lens's `press.queries`
    # when the instance curated them, else its pinned terms then its terms. Results
    # clear the same LensGate as every other channel, on headline plus snippet, and the
    # rest is kept as chatter under the publication's name.
    #
    # Without curated queries, the phrases are quoted (a news index treats bare words
    # as a bag, and 195 of 195 results on 2026-10-23 failed the gate) and ordered by
    # yield the way the X query is. An anchored phrase goes out beside `anchor.press`,
    # or the first two anchor words, so a generic phrase is asked for in our market.
    press_cfg = lens.get("press") or {}
    if press_cfg.get("queries"):
        press_q = dedupe(press_cfg["queries"])
    else:
        p_bare, p_anch = lens_search_terms(lens, f.category)
        p_hist = lens_term_history(d["chatter"], gate=dpat, filed_dir=d["root"] / "sources")
        anc = lens.get("anchor") or {}
        ctx = str(anc.get("press") or " ".join(str(w) for w in (anc.get("words") or [])[:2])).strip()
        quote = lambda t: f'"{t}"' if " " in t else t  # noqa: E731
        press_q = [quote(t) for t in lens_query_order(p_bare, p_hist)]
        if ctx:
            press_q += [f"{quote(t)} {ctx}" for t in lens_query_order(p_anch, p_hist)]
        if not press_q:
            press_q = dedupe([*((lens.get("pinned") or {}).get("terms") or []),
                              *(lens.get("terms") or [])])
    press_q = press_q[: args.press_max]
    press_skip = {d.lower() for d in (press_cfg.get("exclude_domains") or [])}
    if "press" in skip:
        eprint("  press: skipped (SKIP_CHANNELS); this is a switched-off channel, "
               "not a quiet one")
    elif not os.environ.get("SERPER_API_KEY"):
        eprint("  press skipped: SERPER_API_KEY not set (see .env.example)")
    elif not press_q:
        eprint("  press skipped: the lens has no terms or press.queries to search")
    else:
        p_hits = p_on = p_drop = 0
        for q in press_q:
            for h in news_search(q, n=args.press_n, window=args.press_window) or []:
                url, title = h["url"], (h["title"] or "").strip()
                if not url or url in seen:
                    continue
                dom = domain_of(url)
                if (any(dom == t or dom.endswith("." + t) for t in TIER_D_DOMAINS)
                        or any(dom == t or dom.endswith("." + t) for t in press_skip)):
                    p_drop += 1
                    continue
                p_hits += 1
                txt = re.sub(r"\s+", " ", f"{title} {h['snippet']}").strip()
                src = f"press:{h['source'] or dom}"[:60]
                if dpat and not dpat.search(txt):
                    keep_chatter("press", txt, url, h["date"], 0, author=h["source"] or dom,
                                 reason="off-lens", via=q)
                    continue
                if url in proposed:
                    continue
                proposed.add(url)
                p_on += 1
                cands.append({
                    "source": src, "term": q, "title": title or txt[:80], "url": url,
                    "date": h["date"], "points": 0, "excerpt": txt[:400],
                })
        eprint(f"--- press channel: {len(press_q)} quer(ies), window {args.press_window}, "
               f"{p_hits} result(s), {p_on} on-lens, {p_drop} dropped by domain rule")

    # --- Competitor pages that changed since the last harvest (read-only peek at
    # the diff state; cmd_diff stays the owner of rotating harvest-index.prev.json).
    idx, prev_idx = paths.work / "harvest-index.json", paths.work / "harvest-index.prev.json"
    if idx.exists() and prev_idx.exists():
        try:
            cur = json.loads(idx.read_text())
            old = json.loads(prev_idx.read_text())
            oldmap = {p["url"]: p["hash"] for e in old.get("entities", {}).values() for p in e}
            for ent, ps in cur.get("entities", {}).items():
                for p in ps:
                    seen_key = f"{p['url']}#{p['hash']}"  # re-propose on FUTURE changes
                    if p["url"] in oldmap and oldmap[p["url"]] != p["hash"] and seen_key not in seen:
                        cands.append({
                            "source": f"competitor:{ent}", "term": "",
                            "title": f"Changed page: {p['url']}", "url": p["url"],
                            "date": today(), "points": 0, "seen_key": seen_key,
                            "excerpt": f"Page changed since the last harvest. Cache: research/.cache/pages/{cache_key(p['url'])}.json",
                        })
        except json.JSONDecodeError:
            pass

    cands.sort(key=lambda c: (c["date"], c["points"]), reverse=True)
    # Anything the limit cuts is not lost: it drops to chatter, where the aggregate
    # still counts it. Only the proposal list is bounded.
    for c in cands[args.limit:]:
        keep_chatter(c["source"], c.get("excerpt") or c["title"], c["url"],
                     c["date"], c["points"], reason="over-limit", via=c.get("term") or "")
    cands = cands[: args.limit]
    d["work"].mkdir(parents=True, exist_ok=True)
    # Only competitor seen_keys persist here; accepted URLs live in wiki-accepted.json,
    # written by wiki-inbox. See the seen-set note at the top of this function.
    cand_path.write_text(json.dumps(
        {"generated": now_iso(), "candidates": cands,
         "seen": sorted(k for k in seen if "#" in k)},
        indent=2, ensure_ascii=False,
    ))

    chatter_written = 0
    if chatter:
        d["chatter"].mkdir(parents=True, exist_ok=True)
        cf = d["chatter"] / f"{today()}.jsonl"
        # Same-day re-runs append; the aggregator dedupes on url.
        with cf.open("a", encoding="utf-8") as fh:
            for rec in chatter:
                fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
        chatter_written = len(chatter)
        eprint(f"--- chatter: {chatter_written} below-bar item(s) kept in "
               f"{cf.relative_to(paths.root) if cf.is_relative_to(paths.root) else cf}")

    lines = [f"# Wiki sweep candidates — {f.company} — {today()}", ""]
    tail = blocked_tail(paths)
    if tail:
        lines.append(tail)
        lines.append("")
    if lnotice:
        lines.append(
            f"Swept on a {lstat['state']} lens with --stale-lens: {lnotice[0]} "
            "Carry this into the report's `## Check these`."
        )
        lines.append("")
    if skip:
        lines.append(
            f"Switched off in `.env` via `SKIP_CHANNELS`: {', '.join(sorted(skip))}. "
            "A channel nobody swept says nothing about the market, so read the counts "
            "below as covering the remaining channels only."
        )
        lines.append("")
    if reddit_fallback == "rss":
        lines.append(
            "Reddit rows this run came from the RSS search feed, not the API. That route "
            "carries no vote scores (every Reddit row shows 0 pts). Set "
            "REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET (free) to read the API instead."
        )
    elif reddit_fallback == "html":
        lines.append(
            "Reddit rows this run came from the old.reddit.com HTML page — the RSS feed "
            "returned nothing, so this fell through to the more brittle HTML fallback. "
            "Carries no vote scores (every Reddit row shows 0 pts). Set "
            "REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET (free) to read the API instead."
        )
        lines.append("")
    if chatter_written:
        by_ch: dict[str, int] = {}
        for rec in chatter:
            by_ch[rec["channel"]] = by_ch.get(rec["channel"], 0) + 1
        lines.append(
            f"{chatter_written} below-bar item(s) kept as chatter "
            + ", ".join(f"{k} {v}" for k, v in sorted(by_ch.items(), key=lambda kv: -kv[1])[:6])
            + ". Read them only through `gtm.py wiki-signals`, never file by file."
        )
        turned = sum(1 for rec in chatter if rec["reason"] in JUDGE_REASONS)
        if turned:
            lines.append(
                f"{turned} of them a search term found and the lens turned away. "
                "`gtm.py wiki-judge` prices a model pass over them; it spends only on `--go`, "
                "and only when the user says so."
            )
        lines.append("")
    if not cands:
        lines.append(
            "No new candidates: either the channels are quiet for the lens terms, or everything "
            "found is already in the vault or the seen list. An empty sweep is a finding, not a "
            "failure — do not manufacture candidates to fill the inbox."
        )
    else:
        lines.append(f"{len(cands)} candidate(s), newest first. Nothing enters the wiki until")
        lines.append("approved: pick indexes, then `gtm.py wiki-inbox --pick <n...>`.")
        lines.append("")
        for i, c in enumerate(cands, 1):
            pts = f", {c['points']} pts" if c["points"] else ""
            lines.append(f"{i}. [{c['source']}, {c['date']}{pts}] {c['title'][:90]}")
            lines.append(f"   {c['url']}")
    if any(x_props.values()):
        lines += ["", "## X list: proposed changes", "",
                  "Nothing is written to X until the user approves: `gtm.py x-list --add @handle` "
                  "or `--remove @handle`, and `--reject @handle` to stop proposing someone.", ""]
        for a in x_props["add"]:
            n_on, n = (a.get("confirm") or [0, 0])[:2]
            lines.append(f"- add @{a['handle']} ({a.get('name') or ''}, {a.get('followers', 0)} "
                         f"followers): {n_on} of their last {n} posts on-lens, on "
                         f"{', '.join(a.get('phrases') or [])}. {a.get('bio', '')[:120]}")
            lines.append("  " + " ".join(p["url"] for p in a["posts"][-3:]))
        if x_props["watch"]:
            lines.append("- add, named on the watchlist but not on the list: "
                         + ", ".join(f"@{h} ({who})" for h, who in x_props["watch"]))
        for lid, h, last in x_props["drop"]:
            on = f" --list {lid}" if len(list_ids) > 1 else ""
            lines.append(f"- remove @{h}{on}: no on-lens post since {last}")
    print("\n".join(lines))


def cmd_wiki_inbox(args, paths: Paths) -> None:
    """Materialize approved sweep candidates (or explicit URLs) into raw/inbox/.
    Inbox files are an approval queue: the wiki ingests them only after the user
    moves them into raw/ proper and the next wiki-scan queues them."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()
    d = wiki_dirs(paths)
    d["inbox"].mkdir(parents=True, exist_ok=True)

    selected: list[dict] = []
    cand_path = d["work"] / "sweep-candidates.json"
    if args.pick:
        if not cand_path.exists():
            die("no sweep-candidates.json — run `gtm.py wiki-sweep` first")
        cands = json.loads(cand_path.read_text()).get("candidates", [])
        for n in args.pick:
            if not 1 <= n <= len(cands):
                die(f"--pick {n} out of range ({len(cands)} candidates)")
            selected.append(cands[n - 1])
    for u in args.urls or []:
        selected.append({"source": "manual", "term": "", "title": "", "url": u,
                         "date": today(), "points": 0, "excerpt": ""})
    if not selected:
        die("nothing selected — pass --pick <n...> from the sweep digest, or --urls <u...>")

    pages = fetch_many([s["url"] for s in selected], paths)
    by_url = {p.url: p for p in pages}
    written: list[str] = []
    for s in selected:
        p = by_url.get(s["url"])
        note = ""
        if p and p.ok and len(p.text) > 400:
            body = p.text[:50000]
            title = s["title"] or p.title or s["url"]
        else:
            body = s.get("excerpt") or "(no excerpt available)"
            title = s["title"] or s["url"]
            reason = (p.error or "thin extraction") if p else "no page fetched"
            note = f"\n> Full text could not be fetched ({reason}). Body is the sweep excerpt; fetch the original manually if this source is approved.\n"
        fname = slugify(title)[:60] or cache_key(s["url"])
        target = d["inbox"] / f"{fname}.md"
        if target.exists():
            target = d["inbox"] / f"{fname}-{cache_key(s['url'])[:6]}.md"
        fm = (
            "---\n"
            f"title: {json.dumps(title, ensure_ascii=False)}\n"
            f"url: {s['url']}\n"
            f"retrieved: {today()}\n"
            f"proposed_by: {s['source']}\n"
            "status: pending-approval\n"
            "tier: \n"
            "---\n"
        )
        target.write_text(fm + note + "\n" + body, encoding="utf-8")
        written.append(str(target.relative_to(paths.root)))

    # Materializing a candidate is the moment it counts as accepted, and the only
    # thing that should stop a future sweep re-proposing it. wiki-sweep seeds its
    # seen set from here plus existing source pages, and from nothing else.
    accepted: set[str] = set()
    if d["accepted"].exists():
        try:
            accepted = set(json.loads(d["accepted"].read_text()).get("accepted", []))
        except json.JSONDecodeError:
            accepted = set()
    accepted |= {s["url"] for s in selected}
    d["work"].mkdir(parents=True, exist_ok=True)
    d["accepted"].write_text(json.dumps(
        {"updated": now_iso(), "accepted": sorted(accepted)}, indent=2, ensure_ascii=False))

    print(f"wrote {len(written)} file(s) to raw/inbox/:")
    for w in written:
        print(f"  + {w}")
    print("\nThese are NOT in the wiki. Review them, approve by moving to raw/,")
    print("then re-run `gtm.py wiki-scan` to queue them for ingest.")


def _as_date(v: Any) -> date | None:
    """Coerce a frontmatter value to a date (yaml may already hand us date/datetime)."""
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    if isinstance(v, str):
        try:
            return date.fromisoformat(v.strip()[:10])
        except ValueError:
            return None
    return None


def _wiki_page_meta(path: Path) -> dict:
    """Frontmatter + first heading of a wiki page; tolerant of missing/bad metadata."""
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return {"_title": path.stem, "_raw": ""}
    fm: dict = {}
    if raw.startswith("---"):
        end = raw.find("\n---", 3)
        if end != -1:
            try:
                fm = yaml.safe_load(raw[3:end]) or {}
            except yaml.YAMLError:
                fm = {}
    m = re.search(r"^# (.+)$", raw, re.M)
    fm["_title"] = m.group(1).strip() if m else path.stem
    fm["_raw"] = raw
    return fm


# ---------------------------------------------------------------- chatter aggregation
#
# The wide end of the sweep funnel: hundreds of short posts per run, none of them
# worth its own source page, all of them together worth more than any single
# long-form article for reading which way a market is moving. Kept on disk by
# wiki-sweep, counted here, and never read into a model context post by post.

# Ordinary English that dominates any word count. The domain half (GENERIC_TECH,
# defined above for the competitor work) is reused rather than duplicated.
CHATTER_STOP = {
    "able", "about", "above", "actually", "add", "added", "adding", "after", "again",
    "against", "ago", "all", "almost", "already", "also", "although", "always", "another",
    "answer", "any", "anyone", "anything", "are", "aren", "around", "ask", "asked",
    "away", "back", "bad", "based", "because", "become", "been", "before", "behind",
    "being", "believe", "below", "best", "better", "between", "big", "bit", "both",
    "bring", "but", "buy", "call", "called", "came", "can", "cant", "case", "change",
    "check", "come", "comes", "coming", "completely", "could", "couldn", "current",
    "currently", "day", "days", "did", "didn", "different", "does", "doesn", "doing",
    "don", "done", "down", "each", "early", "easier", "easy", "else", "end", "enough",
    "entire", "especially", "even", "ever", "every", "everyone", "everything", "exactly",
    "example", "far", "fast", "feel", "few", "find", "first", "free", "from", "full",
    "get", "gets", "getting", "give", "given", "goes", "going", "gone", "gonna", "good",
    "got", "great", "guess", "had", "half", "happen", "happens", "hard", "has", "have",
    "haven", "having", "help", "her", "here", "hers", "him", "his", "how", "however",
    "http", "https", "huge", "idea", "instead", "into", "isn", "issue", "its", "itself",
    "just", "keep", "kind", "know", "large", "last", "later", "least", "less", "let",
    "level", "like", "likely", "line", "little", "live", "long", "longer", "look",
    "looking", "looks", "lot", "love", "made", "main", "make", "makes", "making",
    "many", "may", "maybe", "mean", "means", "might", "mind", "more", "most", "move",
    "much", "must", "name", "need", "needed", "needs", "never", "next", "nice", "not",
    "nothing", "now", "off", "often", "old", "once", "one", "only", "open", "order",
    "other", "our", "out", "over", "own", "part", "people", "per", "person", "place",
    "plus", "point", "possible", "post", "pretty", "probably", "problem", "put",
    "quite", "quot", "read", "reading", "ready", "real", "really", "reason", "release",
    "released", "right", "run", "running", "runs", "said", "same", "saw", "say",
    "saying", "says", "see", "seeing", "seem", "seems", "seen", "sense", "set",
    "share", "she", "short", "should", "show", "shows", "side", "similar", "simple",
    "simply", "since", "single", "small", "some", "someone", "something", "sometimes",
    "soon", "sort", "start", "started", "starting", "still", "stop", "stuff", "such",
    "super", "sure", "take", "takes", "taking", "talk", "team", "tell", "than", "thank",
    "thanks", "that", "their", "them", "then", "there", "these", "they", "thing",
    "things", "think", "this", "those", "though", "thought", "three", "through",
    "time", "times", "today", "together", "told", "too", "took", "top", "totally",
    "true", "try", "trying", "turn", "two", "under", "understand", "until", "upon",
    "use", "used", "uses", "using", "usually", "value", "version", "very", "via",
    "view", "want", "wanted", "was", "watch", "way", "ways", "week", "well", "went",
    "were", "what", "when", "where", "whether", "which", "while", "who", "whole",
    "why", "will", "with", "within", "without", "won", "wonder", "word", "words",
    "would", "wrong", "yeah", "year", "years", "yes", "yet", "you", "your", "youre",
    "amp", "gpt", "http", "www",
    # generic dev-talk verbs: real words, no signal in them on their own
    "build", "building", "builds", "built", "new", "work", "worked", "working",
    "works", "write", "writes", "writing", "written", "ship", "shipped", "shipping",
    "asks", "asking", "bigger", "cheaper", "faster", "harder", "herself", "himself",
    "myself", "ourselves", "slower", "smaller", "themselves", "thinking", "yourself",
}

# Function words. A two-word phrase containing one of these is grammar, not signal:
# without this, "and the" and "for the" top the phrase table every run.
CHATTER_GLUE = {
    "a", "about", "after", "all", "also", "an", "and", "any", "are", "as", "at",
    "because", "been", "be", "before", "between", "both", "but", "by", "can",
    "did", "do", "does", "during", "each", "either", "even", "ever", "every",
    "for", "from", "had", "has", "have", "he", "her", "his", "how", "i", "if",
    "in", "into", "is", "it", "its", "just", "like", "me", "more", "most", "much",
    "my", "neither", "no", "nor", "not", "now", "of", "on", "onto", "only", "or",
    "other", "our", "out", "over", "own", "per", "rather", "same", "she", "since",
    "so", "some", "such", "than", "that", "the", "their", "them", "then", "there",
    "these", "they", "this", "those", "through", "to", "too", "under", "until",
    "up", "upon", "very", "via", "was", "we", "were", "what", "when", "where",
    "whether", "which", "while", "who", "will", "with", "within", "without",
    "would", "you", "your",
}

# Link shorteners and the platforms' own media hosts. They appear in almost every
# post and carry no meaning; left in, they top the term table every time.
CHATTER_URL_HOSTS = ("t.co", "bit.ly", "buff.ly", "lnkd.in", "pic.twitter.com",
                     "youtu.be", "dlvr.it", "ift.tt", "trib.al", "ow.ly")


def _chatter_words(text: str) -> list[str]:
    """Lowercased word stream with URLs and HTML entities removed. Both matter: X
    and HN hand us `&#x2F;` and a t.co link in most posts, and left alone those
    outrank every real term."""
    t = html.unescape(html.unescape(text or ""))   # twice: some feeds double-escape
    t = re.sub(r"https?://\S+|\b(?:%s)/\S*" % "|".join(
        re.escape(h) for h in CHATTER_URL_HOSTS), " ", t, flags=re.I)
    words = [w.strip(".-") for w in re.split(r"[^a-z0-9+#.-]+", t.lower())]
    return [w for w in words if w and not w.startswith("#x")]


def _ok_gram(w: str) -> bool:
    return (len(w) > 2 and w not in CHATTER_STOP and w not in GENERIC_TECH
            and not w.replace(".", "").isdigit())


def _chatter_tokens(text: str) -> list[str]:
    """Unigrams and bigrams worth counting. Bigrams earn their keep here: "context
    engineering" is a signal, "context" on its own is noise."""
    words = _chatter_words(text)
    grams = [w for w in words if _ok_gram(w)]
    # Bigrams span the pre-stopword stream, so "code review" survives even though
    # "review" alone would rank as noise. Neither half may be a function word, and
    # at least one half has to be a term that would stand on its own.
    for a, b in zip(words, words[1:]):
        if (a == b or a in CHATTER_GLUE or b in CHATTER_GLUE
                or len(a) < 3 or len(b) < 3
                or a.replace(".", "").isdigit() or b.replace(".", "").isdigit()):
            continue
        if _ok_gram(a) or _ok_gram(b):
            grams.append(f"{a} {b}")
    return grams


def load_chatter(chatter_dir: Path, start: date, end: date) -> list[dict]:
    """Every chatter record whose post date falls in [start, end], deduped on url.
    A post picked up by two sweeps keeps the higher engagement count."""
    out: dict[str, dict] = {}
    if not chatter_dir.is_dir():
        return []
    for f in sorted(chatter_dir.glob("*.jsonl")):
        for ln in f.read_text(encoding="utf-8", errors="replace").splitlines():
            ln = ln.strip()
            if not ln:
                continue
            try:
                rec = json.loads(ln)
            except json.JSONDecodeError:
                continue
            when = _as_date(rec.get("date"))
            if not when or not (start <= when <= end):
                continue
            key = rec.get("url") or f"{rec.get('channel')}:{(rec.get('text') or '')[:80]}"
            prev = out.get(key)
            if prev is None or (rec.get("points") or 0) > (prev.get("points") or 0):
                out[key] = rec
    return list(out.values())


def aggregate_chatter(recs: list[dict], top: int = 15) -> dict:
    """Count a pile of short posts into ranked signal.

    Ranks on DISTINCT AUTHORS, not post volume: one account repeating a phrase
    forty times is one voice, and ranking on raw frequency hands the week's
    headline to whoever posts most. Post count and engagement ride along as
    secondary columns. A term only one person used is dropped outright, because
    that is a person and not a trend.

    Single words and two-word phrases rank in separate tables. Phrases are
    rarer by construction, so a shared ranking buries every one of them, and
    "context engineering" is worth more than "context"."""
    terms: dict[str, dict] = {}
    voices: dict[str, dict] = {}
    domains: dict[str, int] = {}
    for r in recs:
        who = (r.get("handle") or r.get("author") or "").strip() or "(anon)"
        v = voices.setdefault(who, {"who": who, "posts": 0, "points": 0,
                                    "channel": r.get("channel", "")})
        v["posts"] += 1
        v["points"] += int(r.get("points") or 0)
        for dmn in r.get("domains") or []:
            if dmn and dmn not in CHATTER_URL_HOSTS and not any(x in dmn for x in VENDOR_STOP):
                domains[dmn] = domains.get(dmn, 0) + 1
        seen_here: set[str] = set()
        for g in _chatter_tokens(r.get("text") or ""):
            if g in seen_here:          # one post counts once per term
                continue
            seen_here.add(g)
            t = terms.setdefault(g, {"term": g, "posts": 0, "authors": set(),
                                     "points": 0, "examples": []})
            t["posts"] += 1
            t["authors"].add(who)
            t["points"] += int(r.get("points") or 0)
            t["examples"].append(r)

    all_counts = {k: len(t["authors"]) for k, t in terms.items()}

    def _rank(pred) -> list[dict]:
        out = [t for t in terms.values() if len(t["authors"]) >= 2 and pred(t["term"])]
        out.sort(key=lambda t: (-len(t["authors"]), -t["posts"], t["term"]))
        return out[:top]

    words = _rank(lambda k: " " not in k)
    phrases = _rank(lambda k: " " in k)
    ranked = words + phrases
    top_set = {t["term"] for t in ranked}

    # Co-occurrence across the ranked terms only: which two ideas the same people
    # keep putting into one post.
    pairs: dict[tuple[str, str], int] = {}
    for r in recs:
        present = sorted(set(_chatter_tokens(r.get("text") or "")) & top_set)
        for i, a in enumerate(present):
            for b in present[i + 1:]:
                if a in b or b in a:    # "agent" inside "agent harness" is not a pair
                    continue
                pairs[(a, b)] = pairs.get((a, b), 0) + 1

    for t in ranked:
        t["authors"] = sorted(t["authors"])
        t["examples"] = sorted(t["examples"], key=lambda r: -(r.get("points") or 0))[:3]

    return {
        "n": len(recs),
        "words": words,
        "phrases": phrases,
        "terms": ranked,
        "all_counts": all_counts,
        "voices": sorted(voices.values(), key=lambda v: (-v["posts"], -v["points"]))[:15],
        "loudest": sorted(voices.values(), key=lambda v: (-v["points"], -v["posts"]))[:10],
        "domains": sorted(domains.items(), key=lambda kv: (-kv[1], kv[0]))[:15],
        "pairs": sorted(pairs.items(), key=lambda kv: (-kv[1], kv[0]))[:12],
        "channels": sorted({str(r.get("channel") or "?") for r in recs}),
    }


def chatter_movement(cur: list[dict], prev: dict, comparable: bool) -> list[dict]:
    """Classify one of this window's term tables against the previous window of
    the same length. This is the only honest source of a direction claim: one
    window's counts say what got discussed, never whether it is rising.

    When the prior window is too thin to compare (`comparable` False) every row
    reads `?`. A near-empty baseline makes everything look new, which is the
    most convincing wrong answer this whole command can produce."""
    prior = prev.get("all_counts") or {}
    out = []
    for t in cur:
        was, now = prior.get(t["term"], 0), len(t["authors"])
        if not comparable:
            state = "?"
        elif was == 0:
            state = "new"
        elif now >= was * 2:
            state = "rising"
        elif now * 2 <= was:
            state = "falling"
        else:
            state = "steady"
        out.append({**t, "prior_authors": was, "state": state})
    return out


def chatter_gone(cur: dict, prev: dict, comparable: bool, limit: int = 8) -> list[dict]:
    """Terms the prior window ranked and this one does not. Only meaningful when
    the two windows are comparable in size."""
    if not comparable:
        return []
    here = {t["term"] for t in cur.get("terms", [])}
    return [{"term": g["term"], "prior_authors": len(g["authors"])}
            for g in prev.get("terms", []) if g["term"] not in here][:limit]


def cmd_wiki_signals(args, paths: Paths) -> None:
    """Assemble the last N days of market signal into one bounded bundle for the
    skill's signal-report phase: the aggregated chatter, the vault's own activity,
    and the previous report's signal table so the delta can be computed rather
    than recalled. Deterministic: reads log.md, page frontmatter and
    work/chatter/*.jsonl only (never raw/), no API calls, no wiki-page writes."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()
    d = wiki_dirs(paths)
    if not d["root"].is_dir():
        die(f"no vault at {d['root']} — bootstrap it first with the /wiki skill (Phase 0)")

    if getattr(args, "promote", False):
        # Deterministic promotion, so the skill cannot forget it: the newest dated
        # report becomes the one at the vault root that everything else reads.
        dated = sorted(d["signals"].glob("*.md")) if d["signals"].is_dir() else []
        if not dated:
            die(f"nothing to promote — no dated report in {d['signals']}")
        newest = dated[-1]
        target = d["root"] / "signal-report.md"
        target.write_text(newest.read_text(encoding="utf-8"), encoding="utf-8")
        print(f"promoted {newest.relative_to(d['root'])} -> {target.relative_to(d['root'])}")
        return

    m = re.fullmatch(r"(\d+)d", str(args.since or "").strip())
    if m:
        start = date.today() - timedelta(days=int(m.group(1)))
    else:
        try:
            start = date.fromisoformat(str(args.since).strip())
        except ValueError:
            die(f"--since must be Nd (e.g. 7d) or an ISO date, got {args.since!r}")
    end = date.today()
    span = max((end - start).days, 1)
    prev_end = start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=span - 1)

    # ---- log.md events inside the window
    log_events: list[dict] = []
    log_path = d["root"] / "log.md"
    if log_path.exists():
        for ln in log_path.read_text(encoding="utf-8", errors="replace").splitlines():
            lm = re.match(r"^## \[(\d{4}-\d{2}-\d{2})\] (\S+) \| (.*)$", ln)
            if not lm:
                continue
            when = _as_date(lm.group(1))
            if when and start <= when <= end:
                log_events.append(
                    {"date": lm.group(1), "op": lm.group(2), "text": lm.group(3).strip()}
                )

    # ---- page scan: the skill-owned layer (everything outside raw/, work/, .obsidian)
    created_in: list[dict] = []
    updated_in: list[dict] = []
    questions_new_open: list[dict] = []
    questions_resolved: list[dict] = []
    open_total = 0
    themes: dict[str, dict] = {}
    contradictions: list[dict] = []
    reports_seen: list[tuple[str, str]] = []

    skip_dirs = {"raw", "work", ".obsidian"}
    for page in sorted(d["root"].rglob("*.md")):
        rel = str(page.relative_to(d["root"]))
        if rel.split("/")[0] in skip_dirs or rel.endswith(".reader.md"):
            continue
        meta = _wiki_page_meta(page)
        ptype = str(meta.get("type", "")).strip() or "(untyped)"
        c, u = _as_date(meta.get("created")), _as_date(meta.get("updated"))
        entry = {"rel": rel, "type": ptype, "title": meta["_title"],
                 "created": c, "updated": u, "meta": meta}
        if ptype == "signal-report":  # a report never reports on itself
            if rel != "signal-report.md":   # the promoted copy is not a second report
                reports_seen.append((str(meta.get("created") or ""), rel))
            continue
        if c and start <= c <= end:
            created_in.append(entry)
        elif u and start <= u <= end:
            updated_in.append(entry)
        if ptype == "question":
            if str(meta.get("status", "open")).strip() == "resolved":
                if u and start <= u <= end:
                    questions_resolved.append(entry)
            else:
                open_total += 1
                if c and start <= c <= end:
                    questions_new_open.append(entry)
        if ptype == "theme":
            themes[Path(rel).stem] = {"entry": entry, "refs": 0}
        # dated entries inside any Corrections & contradictions section
        in_corr = False
        for ln in meta["_raw"].splitlines():
            if ln.startswith("## "):
                in_corr = "correction" in ln.lower() or "contradiction" in ln.lower()
                continue
            if in_corr:
                dm = re.match(r"^[-*]?\s*(\d{4}-\d{2}-\d{2})\s*[:\-–—]\s*(.+)$", ln.strip())
                if dm:
                    when = _as_date(dm.group(1))
                    if when and start <= when <= end:
                        contradictions.append(
                            {"rel": rel, "date": dm.group(1), "text": dm.group(2).strip()}
                        )

    # ---- theme activity: new in-window source pages linking each theme
    for e in created_in:
        if e["type"] != "source":
            continue
        linked = {ln.strip().split("/")[-1]
                  for ln in re.findall(r"\[\[([^\]|]+)", e["meta"]["_raw"])}
        for slug in linked & set(themes):
            themes[slug]["refs"] += 1

    # ---- chatter: the wide end of the funnel, counted rather than read
    cur_chat = aggregate_chatter(load_chatter(d["chatter"], start, end))
    prev_chat = aggregate_chatter(load_chatter(d["chatter"], prev_start, prev_end))
    # A baseline far smaller than the current window makes every term look new.
    # Sweeps started at different dates, so this is the common case early on.
    comparable = prev_chat["n"] >= max(20, cur_chat["n"] // 4)
    moved_words = chatter_movement(cur_chat["words"], prev_chat, comparable)
    moved_phrases = chatter_movement(cur_chat["phrases"], prev_chat, comparable)
    gone = chatter_gone(cur_chat, prev_chat, comparable)

    # ---- the bounded bundle: the ONLY thing that should reach a model context
    lines = [
        f"# Wiki signal bundle — {f.company} — {start.isoformat()}..{end.isoformat()}",
        "",
        f"Prior window for every delta below: {prev_start.isoformat()}..{prev_end.isoformat()}.",
        "Deterministic collection from work/chatter/*.jsonl, log.md and page",
        "frontmatter (never raw/). Draft signals/<today>.md from this per",
        "wiki-schema.md's signal-report template, then promote it with --promote.",
        "",
    ]

    lstat = lens_status(d, f.last_reviewed, paths)
    lnotice = lens_notice(lstat)
    if lnotice:
        # Everything below was collected through the lens. If the lens is wrong, the
        # collection is skewed and the report has to say so rather than read a trend
        # out of it. This line belongs in the report's `## Check these`.
        lines.append("## Interest lens")
        lines.append("")
        for ln in lnotice:
            lines.append(f"**{ln}**" if ln is lnotice[0] else ln)
        lines.append("")
        lines.append("Carry this into the report's `## Check these` section and treat every")
        lines.append("ranking below as provisional until the lens is refreshed.")
        lines.append("")

    lines += [
        "# Part 1 — chatter aggregate",
        "",
    ]

    if not cur_chat["n"]:
        lines += [
            f"**No chatter retained in this window** (previous window: {prev_chat['n']} posts).",
            "Report the emptiness as a finding. Either no sweep ran, or the channels were",
            "quiet: say which, and do not manufacture a trend from the vault side alone.",
            "",
        ]
    else:
        lines.append(f"{cur_chat['n']} posts from {len(cur_chat['channels'])} channel(s)"
                     f" ({', '.join(cur_chat['channels'])});"
                     f" prior window {prev_chat['n']} posts.")
        lines.append("")
        if not comparable:
            lines.append("")
            lines.append(f"**Movement is not computable this run.** The prior window holds"
                         f" {prev_chat['n']} post(s) against this window's {cur_chat['n']},")
            lines.append("too thin a baseline to compare, so every movement column reads `?`.")
            lines.append("Report this window's counts as a standing picture and make no")
            lines.append("direction claim from the chatter side.")
        lines.append("")

        def _term_table(head: str, rows: list[dict]) -> None:
            lines.append(f"## {head} (ranked by DISTINCT AUTHORS, not post count)")
            lines.append("")
            if not rows:
                lines.append("(none reached two distinct authors)")
                lines.append("")
                return
            lines.append("| term | authors | prior | posts | engagement | movement |")
            lines.append("|---|---|---|---|---|---|")
            for t in rows:
                lines.append(f"| {t['term']} | {len(t['authors'])} | {t['prior_authors']}"
                             f" | {t['posts']} | {t.get('points', 0)} | {t['state']} |")
            lines.append("")

        _term_table("Top phrases", moved_phrases)
        _term_table("Top single words", moved_words)

        lines.append("A term needs two distinct authors to appear at all. Only `new` and")
        lines.append("`rising` rows can carry a direction claim, and one window of movement")
        lines.append("is sampling noise until a second window agrees.")
        lines.append("")

        lines.append("## Ranked last window, absent this one")
        if gone:
            for g in gone:
                lines.append(f"- {g['term']} (was {g['prior_authors']} author(s))")
        else:
            lines.append("- none, or the two windows are not comparable")
        lines.append("")

        lines.append("## Exemplars (up to 3 per term, highest engagement first)")
        for t in moved_phrases[:10] + moved_words[:10]:
            if not t.get("examples"):
                continue
            lines.append(f"### {t['term']} ({t['state']})")
            for r in t["examples"]:
                who = r.get("handle") or r.get("author") or "(anon)"
                txt = " ".join(html.unescape(r.get("text") or "").split())[:280]
                lines.append(f"- {who} ({r.get('channel')}, {r.get('date')},"
                             f" {r.get('points', 0)} pts): {txt}")
                if r.get("url"):
                    lines.append(f"  {r['url']}")
            lines.append("")

        lines.append("## Voices by volume")
        for v in cur_chat["voices"]:
            lines.append(f"- {v['who']} ({v['channel']}): {v['posts']} post(s),"
                         f" {v['points']} engagement")
        lines.append("")
        lines.append("## Voices by engagement")
        for v in cur_chat["loudest"]:
            lines.append(f"- {v['who']} ({v['channel']}): {v['points']} engagement"
                         f" across {v['posts']} post(s)")
        lines.append("")

        lines.append("## Domains linked from chatter")
        if cur_chat["domains"]:
            for dmn, n in cur_chat["domains"]:
                lines.append(f"- {dmn}: {n}")
        else:
            lines.append("- none (or every link pointed at a platform on the vendor stoplist)")
        lines.append("")

        lines.append("## Terms that co-occur")
        if cur_chat["pairs"]:
            for (a, b), n in cur_chat["pairs"]:
                lines.append(f"- {a} + {b}: {n} post(s)")
        else:
            lines.append("- no top term appeared alongside another in the same post")
        lines.append("")

    lines.append("# Part 2 — vault activity")
    lines.append("")

    def _page_line(e: dict) -> str:
        extra = ""
        if e["type"] == "source" and e["meta"].get("tier"):
            extra = f", tier {e['meta']['tier']}"
        if e["type"] == "theme":
            extra = (f", momentum {e['meta'].get('momentum', '?')},"
                     f" last_activity {e['meta'].get('last_activity', '?')}")
        return f"- {e['rel']} ({e['type']}{extra}): {e['title']}"

    if not (log_events or created_in or updated_in or contradictions
            or questions_new_open or questions_resolved):
        lines.append("**No vault activity in this window.** Nobody ingested a source, opened a")
        lines.append("question or recorded a contradiction. Say so in one line. If Part 1 is")
        lines.append("also empty, write the one-line report and stop: an empty window is a")
        lines.append("finding, and a manufactured signal is worse than none.")
        lines.append("")
    else:
        lines.append(f"## Log events in window ({len(log_events)})")
        for ev in log_events[:40]:
            lines.append(f"- [{ev['date']}] {ev['op']} | {ev['text']}")
        if len(log_events) > 40:
            lines.append(f"  ...and {len(log_events) - 40} more (grep \"^## \\[\" log.md)")
        lines.append("")

        lines.append(f"## Pages created in window ({len(created_in)})")
        for e in created_in[:30]:
            lines.append(_page_line(e))
        if len(created_in) > 30:
            lines.append(f"  ...and {len(created_in) - 30} more")
        lines.append("")

        lines.append(f"## Pages updated in window, created earlier ({len(updated_in)})")
        for e in updated_in[:30]:
            lines.append(_page_line(e))
        if len(updated_in) > 30:
            lines.append(f"  ...and {len(updated_in) - 30} more")
        lines.append("")

        lines.append(f"## Contradictions recorded in window ({len(contradictions)})")
        if contradictions:
            for ct in contradictions[:20]:
                lines.append(f"- {ct['rel']} ({ct['date']}): {ct['text'][:160]}")
        else:
            lines.append("- none recorded in this window")
        lines.append("")

        lines.append(f"## Questions ({open_total} open across the vault)")
        lines.append(f"### Added in window, still open ({len(questions_new_open)})")
        if questions_new_open:
            for e in questions_new_open[:20]:
                lines.append(f"- [[{Path(e['rel']).stem}]]: {e['title']}")
        else:
            lines.append("- none")
        lines.append(f"### Resolved in window ({len(questions_resolved)})")
        if questions_resolved:
            for e in questions_resolved[:20]:
                lines.append(f"- [[{Path(e['rel']).stem}]]: {e['title']}"
                             f" (resolved_by: {e['meta'].get('resolved_by') or '?'})")
        else:
            lines.append("- none")
        lines.append("")

        lines.append("## Theme activity in window")
        ranked = sorted(themes.items(), key=lambda kv: (-kv[1]["refs"], kv[0]))
        active = [(s, t) for s, t in ranked
                  if t["refs"] or (t["entry"]["updated"]
                                   and start <= t["entry"]["updated"] <= end)]
        if active:
            for slug, t in active[:15]:
                e = t["entry"]
                lines.append(
                    f"- [[{slug}]]: {t['refs']} new-source ref(s);"
                    f" momentum {e['meta'].get('momentum', '?')};"
                    f" last_activity {e['meta'].get('last_activity', '?')}"
                )
        else:
            lines.append("- no theme page touched in this window")
        lines.append("")

    lines.append("# Part 3 — the previous report, for the delta")
    lines.append("")
    if reports_seen:
        newest = max(reports_seen)
        prior_raw = (d["root"] / newest[1]).read_text(encoding="utf-8", errors="replace")
        lines.append(f"Newest report: {newest[1]} (created {newest[0]});"
                     f" {len(reports_seen)} total in signals/.")
        lines.append("")
        lines.append("Its signal table, verbatim. Every `since_last:` value in the new report")
        lines.append("is computed against these rows by ID, never from memory. An ID that is")
        lines.append("here and absent from the new table is `dropped`, and the report says why.")
        lines.append("")
        block = ""
        if prior_raw.startswith("---"):
            fm_end = prior_raw.find("\n---", 3)
            if fm_end != -1:
                block = prior_raw[3:fm_end].strip("\n")
        if block:
            lines.append("```yaml")
            lines.append(block)
            lines.append("```")
        else:
            lines.append(f"- {newest[1]} carries no parseable frontmatter; its signal table")
            lines.append("  cannot be compared mechanically. Fix that page before writing.")
    else:
        lines.append("No prior report in signals/ — this is the first, so there is no delta.")
        lines.append("Say that plainly in `## What changed` rather than inventing a baseline.")
    lines.append("")

    bundle = "\n".join(lines) + "\n"
    print(bundle, end="")
    d["work"].mkdir(parents=True, exist_ok=True)
    (d["work"] / "signal-bundle.md").write_text(bundle, encoding="utf-8")
    eprint(f"--- bundle to context: ~{est_tokens(bundle):,} tokens"
           " (also written to work/signal-bundle.md)")


def parse_frontmatter(raw: str) -> tuple[dict, str, str]:
    """Returns (frontmatter dict, body, error). error is '' unless the YAML block
    failed to parse -- callers must surface that instead of silently treating a
    malformed page as if it carried no frontmatter at all."""
    fm: dict = {}
    body = raw
    err = ""
    if raw.startswith("---"):
        end = raw.find("\n---", 3)
        if end != -1:
            try:
                fm = yaml.safe_load(raw[3:end]) or {}
            except yaml.YAMLError as e:
                err = str(e).splitlines()[0]
            body = raw[end + 4:]
    return fm, body, err


def first_line_under(body: str, *headings: str) -> str:
    """First non-empty prose line under the first matching '## heading' (tried in
    order, case-insensitive prefix match -- pages drift from the schema's exact
    wording over time, e.g. 'Summary' vs 'Entity'), or '' if none match."""
    wanted = [h.lower() for h in headings]
    capture = False
    for ln in body.splitlines():
        s = ln.strip()
        if s.startswith("## "):
            if capture:
                break
            head = s[3:].strip().lower()
            capture = any(head.startswith(w) for w in wanted)
            continue
        if capture and s and not s.startswith(("#", "-", "|")):
            return s
    return ""


def one_line(text: str, max_len: int = 140) -> str:
    """First sentence of text, capped at max_len chars with an ellipsis."""
    if not text:
        return ""
    end = text.find(". ")
    sentence = text[:end + 1] if end != -1 else text
    if len(sentence) > max_len:
        return sentence[: max_len - 1].rstrip() + "…"
    return sentence


def h1_title(body: str) -> str:
    for ln in body.splitlines():
        s = ln.strip()
        if s.startswith("# "):
            return s[2:].strip()
    return ""


WIKI_CATEGORIES = ["sources", "people", "companies", "themes", "concepts",
                    "analyses", "questions", "signals"]
WIKI_CATEGORY_HEADS = {
    "sources": "Sources", "people": "People", "companies": "Companies",
    "themes": "Themes", "concepts": "Concepts", "analyses": "Analyses",
    "questions": "Questions", "signals": "Signal reports",
}


def wiki_page_entries(wiki_root: Path, category: str) -> list[dict]:
    entries = []
    d = wiki_root / category
    if not d.exists():
        return entries
    for path in sorted(d.glob("*.md")):
        raw = path.read_text(encoding="utf-8", errors="ignore")
        fm, body, err = parse_frontmatter(raw)
        entries.append({"slug": path.stem, "fm": fm, "body": body, "path": path, "fm_error": err})
    return entries


def render_index_line(category: str, e: dict) -> tuple[str, str]:
    """Return (sort_key, markdown_line) for one wiki-index.md row."""
    slug, fm, body = e["slug"], e["fm"], e["body"]
    if category == "sources":
        summary = one_line(first_line_under(body, "Summary", "Entity", "Source")) or "(no summary)"
        tier = fm.get("tier", "?")
        retrieved = fm.get("retrieved", "")
        return str(retrieved), f"- [[{slug}]]: {summary} (tier {tier}, retrieved {retrieved})"
    if category in ("people", "companies"):
        relevance = one_line(str(fm.get("relevance", "")).strip()) or "(no relevance noted)"
        return str(fm.get("updated", fm.get("created", ""))), f"- [[{slug}]]: {relevance}"
    if category == "themes":
        state = one_line(first_line_under(body, "State of the discussion")) or "(no state recorded)"
        momentum = fm.get("momentum", "?")
        return str(fm.get("last_activity", fm.get("updated", ""))), f"- [[{slug}]]: {state} ({momentum})"
    if category == "concepts":
        definition = one_line(first_line_under(body, "What it is")) or "(no definition)"
        return str(fm.get("updated", fm.get("created", ""))), f"- [[{slug}]]: {definition}"
    if category == "analyses":
        title = h1_title(body) or slug
        return str(fm.get("updated", fm.get("created", ""))), f"- [[{slug}]]: {title}"
    if category == "questions":
        title = h1_title(body) or slug
        status = fm.get("status", "open")
        created = fm.get("created", "")
        if status == "resolved":
            line = f"- [[{slug}]]: resolved; {title}"
        else:
            line = f"- [[{slug}]]: open since {created}; {title}"
        return str(created), line
    if category == "signals":
        period = fm.get("period", "")
        sigs = fm.get("signals") or []
        heads = ", ".join(str(x.get("label") or x.get("id") or "?")
                          for x in sigs[:3] if isinstance(x, dict))
        tail = f"; {heads}" if heads else ""
        return str(fm.get("created", "")), \
            f"- [[{slug}]]: window {period}, {len(sigs)} signal(s){tail}"
    return "", f"- [[{slug}]]"


def build_wiki_index(wiki_root: Path) -> tuple[str, list[str]]:
    out = ["# Wiki index", ""]
    fm_errors: list[str] = []
    for cat in WIKI_CATEGORIES:
        entries = wiki_page_entries(wiki_root, cat)
        for e in entries:
            if e["fm_error"]:
                fm_errors.append(f"{e['path'].relative_to(wiki_root)}: {e['fm_error']}")
        out.append(f"## {WIKI_CATEGORY_HEADS[cat]}")
        if not entries:
            out.append("(none yet)")
            out.append("")
            continue
        rendered = sorted((render_index_line(cat, e) for e in entries),
                           key=lambda kv: kv[0], reverse=True)
        out.extend(line for _, line in rendered)
        out.append("")
    return "\n".join(out).rstrip() + "\n", fm_errors


def cmd_wiki_index(args, paths: Paths) -> None:
    """Regenerate index.md deterministically from page frontmatter (day-1000 plan
    step 2): the index used to require a hand-maintained update on every ingest --
    'no exceptions' was a rule that depended on nobody forgetting it. This makes
    the catalog a build artifact instead of a discipline."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    wiki_root = paths.out / "wiki"
    if not wiki_root.exists():
        die(f"{wiki_root} not found. Bootstrap the wiki skill first.")
    content, fm_errors = build_wiki_index(wiki_root)
    index_path = wiki_root / "index.md"
    if args.check:
        current = index_path.read_text(encoding="utf-8") if index_path.exists() else ""
        stale = current.strip() != content.strip()
        if fm_errors:
            eprint(f"{len(fm_errors)} page(s) have unparseable frontmatter (fix these -- their "
                   "fields are dropped, not just missing):")
            for e in fm_errors:
                eprint(f"  - {e}")
        if stale:
            print("index.md is STALE -- run `gtm.py wiki-index` to regenerate.")
            sys.exit(1)
        print("index.md is up to date.")
        return
    index_path.write_text(content, encoding="utf-8")
    total = sum(len(wiki_page_entries(wiki_root, c)) for c in WIKI_CATEGORIES)
    print(f"wrote {index_path} ({total} pages across {len(WIKI_CATEGORIES)} categories)")
    if fm_errors:
        eprint(f"\n{len(fm_errors)} page(s) have unparseable frontmatter (fix these -- their "
               "fields are dropped, not just missing):")
        for e in fm_errors:
            eprint(f"  - {e}")


def cmd_wiki_find(args, paths: Paths) -> None:
    """Lens-ranked search across every wiki page (day-1000 plan step 2): a text
    match on the query terms, boosted when a page's tags intersect the interest
    lens's terms/themes, so the ranking reflects what this company's wiki exists
    to track, not just raw term frequency."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    wiki_root = paths.out / "wiki"
    if not wiki_root.exists():
        die(f"{wiki_root} not found. Bootstrap the wiki skill first.")

    lens_terms: set[str] = set()
    lens_path = wiki_root / "work" / "lens.json"
    if lens_path.exists():
        try:
            lens = json.loads(lens_path.read_text(encoding="utf-8"))
            lens_terms = {str(t).lower() for t in lens_phrases(lens)}
            lens_terms |= {str(t).lower() for t in lens.get("themes", [])}
        except (json.JSONDecodeError, OSError):
            pass

    query_terms = [q.lower() for q in args.query]
    if not query_terms:
        die("wiki-find needs at least one query term")

    results: list[tuple[int, str, str, str]] = []
    for cat in WIKI_CATEGORIES:
        for e in wiki_page_entries(wiki_root, cat):
            haystack = " ".join([e["slug"], json.dumps(e["fm"], default=str), e["body"][:4000]]).lower()
            hits = sum(haystack.count(q) for q in query_terms)
            if hits == 0:
                continue
            tags = {str(t).lower() for t in (e["fm"].get("tags") or [])}
            score = hits + 2 * len(tags & lens_terms)
            _, line = render_index_line(cat, e)
            results.append((score, cat, e["slug"], line))

    if not results:
        print(f"no wiki pages matched: {' '.join(args.query)}")
        return

    results.sort(key=lambda r: r[0], reverse=True)
    print(f"{len(results)} match(es) for: {' '.join(args.query)}\n")
    for score, cat, slug, line in results[: args.limit]:
        print(f"[{cat}] score {score}  {line}")


# ---------------------------------------------------------------- recall: one index-first search
#
# Phase 1 took the spec's append-only tail out of the file, and Phase 4 stops four skills reading
# the spec whole. Both are safe only if something can answer "where does this repo already say
# something about X" without loading the candidates to find out. That is this command, and it is
# why it exists even though the pain the user named was cost and growth rather than recall: a
# session that guesses the wrong section reads three more, and the saving is gone.
#
# It is the `wiki-find` ranker widened past the wiki: substring hit count, plus twice the overlap
# between a file's frontmatter tags and the interest lens, plus a bonus when a query term is in the
# heading itself. Deterministic, no key, no daemon, no embedding, no new dependency. The vault is
# at 91 pages and `wiki/SKILL.md` already records the trigger for real search at several hundred;
# nothing here anticipates it.
#
# What it returns is a **path, a heading and a line number**, never a paragraph. A document cites a
# Source Ledger row, so a retrieval layer that hands back prose with no path is a layer whose output
# cannot be cited. That constraint is also why supermemory was declined twice.

RECALL_SKIP_DIRS = {
    ".git", ".venv", ".turbo", ".vercel", "node_modules", ".next", "dist", "build", ".cache",
    # The engine and the site: `.cline/` is instructions rather than company knowledge, and
    # `website/` is TSX with its own reader, `site-read`. `work/` and `chatter/` are gitignored
    # intermediates. `memory/` is how to work with the user and already loads every session;
    # `memory-archive/` is frozen and the rule says do not read it again.
    ".cline", "work", "chatter",
}
# Skipped only at the repo root: `research/<slug>/website/` holds the site's decision records,
# which `website-builder` says recall finds, and a name match anywhere would hide them.
RECALL_SKIP_ROOT_DIRS = {"website", "control-panel", "memory", "memory-archive"}
RECALL_SKIP_NAMES = {"AGENTS.md", "CLAUDE.md", "README.md", "MEMORY.md", "model-selection.md"}


def recall_files(root: Path) -> Iterable[Path]:
    """Every markdown file recall will read. `os.walk` rather than `rglob`, so a skipped
    directory is never descended into: `rglob("*.md")` walks all 2,888 files in this repo,
    most of them inside `website/node_modules`, and then throws them away one at a time."""
    for dirpath, dirnames, filenames in os.walk(root):
        at_root = Path(dirpath) == Path(root)
        dirnames[:] = sorted(d for d in dirnames if d not in RECALL_SKIP_DIRS
                             and not (at_root and d in RECALL_SKIP_ROOT_DIRS))
        for fn in sorted(filenames):
            if fn.endswith(".md") and fn not in RECALL_SKIP_NAMES and not fn.endswith(".reader.md"):
                yield Path(dirpath) / fn


def recall_tier(rel: str) -> tuple[int, str]:
    """Precedence from `data-flow.md`, not similarity. Ranking on score alone would let a
    superseded decision in a frozen archive outrank the live company document, which is the failure mode of
    every vector store this repo has looked at. The site is above all of this and is not searched
    here: it is TSX, and `site-read` is its reader.

    Archives are ranked last rather than skipped. A session looking for a position we *used* to
    hold needs them, and a session looking for the current one must never land there first."""
    name = rel.rsplit("/", 1)[-1]
    if "archive" in name or "/archive" in rel:
        return (90, "frozen archives — superseded, ranked last so they cannot outrank a live document")
    if name in ("company.md", "company_specification.md") or "/spec/" in rel or "/company/" in rel:
        # company_specification.md and /spec/ are the legacy names, kept for a clone not yet migrated.
        return (10, "the company document and its ledgers")
    if name in ("strategy.md", "market-map.md", "competitors.md"):
        # strategy.md is the legacy name, kept for a clone not yet migrated.
        return (20, "the market map and competitors")
    # The live document and its records, not the whole directory: a brand-kit interview or a dated
    # cmo report holds far more hits than the decision it produced, and groups sort by score, so
    # `/brand-kit/` as the test let a 12-point interview rank above the contract itself. Both fall
    # to the dated tier instead, which is where strategy interviews already sat.
    if name == "brand-contract.md" or "/brand-kit/decisions/" in rel:
        return (30, "the brand contract and its decision records")
    if "/campaigns/" in rel and (name in ("plan.md", "decision-log.md", "campaign.md") or "/campaigns/plans/" in rel):
        return (40, "the campaign plan, its decisions and its campaigns")
    if "/wiki/raw/" in rel or "/wiki/inbox/" in rel:
        # The ingest queue is not the vault. `wiki/SKILL.md` is explicit that raw/ holds
        # unprocessed source material that has not been through the vault's own gate, so a
        # dump of a competitor's whitepaper must never outrank the page written from it.
        return (80, "the wiki ingest queue — raw source material, not vault pages")
    if "/wiki/" in rel:
        return (50, "the wiki")
    if "/battlecards/" in rel:
        return (60, "the battlecards")
    return (70, "dated working files")


def recall_scan(text: str, rel: str, terms: list[str], lens_terms: set[str]) -> list[dict]:
    """One file, grouped by heading. A hit is attributed to the nearest `#`, `##` or `###` above
    it, and the line number is the first matching line under that heading, so the caller reads
    those lines instead of the file."""
    fm_tags: set[str] = set()
    m = re.match(r"^---\n(.*?)\n---", text, re.S)
    if m:
        try:
            fm = yaml.safe_load(m.group(1)) or {}
            fm_tags = {str(t).lower() for t in (fm.get("tags") or []) if t}
        except yaml.YAMLError:
            pass
    lens_boost = 2 * len(fm_tags & lens_terms)

    found: dict[str, dict] = {}
    heading = "(preamble)"
    in_fence = False
    for n, ln in enumerate(text.splitlines(), start=1):
        if ln.lstrip().startswith("```"):
            in_fence = not in_fence
            continue
        is_head = not in_fence and bool(re.match(r"^#{1,3}\s+\S", ln))
        if is_head:
            # The wiki log writes a whole entry as its heading, so a heading can run to
            # several hundred characters. It is a label in the output, not content.
            heading = textwrap.shorten(ln.lstrip("#").strip(), width=76, placeholder=" …")
        low = ln.lower()
        hits = sum(low.count(t) for t in terms)
        if hits == 0:
            continue
        key = f"{rel}\t{heading}"
        excerpt = re.sub(r"\s+", " ", ln.strip())[:110]
        if key not in found:
            found[key] = {
                "path": rel,
                "heading": heading,
                "line": n,
                # A term in the heading says the section is about the query rather than
                # mentioning it. Worth more than one more mention in the body.
                # Two bonuses beside raw frequency. A term in the heading says the section is
            # about the query rather than mentioning it, and a section matching every term
            # beats one repeating a single term, which is what a reader means by relevance.
            "score": lens_boost + 3 * sum(1 for t in terms if t in heading.lower()),
            "terms": set(),
                "excerpt": excerpt,
                "_head_only": is_head,
            }
        elif found[key]["_head_only"] and not is_head:
            # The heading matched first. Point at the body instead: repeating the heading
            # back as its own excerpt tells the reader nothing they cannot already see.
            found[key].update(line=n, excerpt=excerpt, _head_only=False)
        found[key]["score"] += hits
        found[key]["terms"] |= {t for t in terms if t in low}
    for r in found.values():
        r.pop("_head_only", None)
        if len(terms) > 1:
            r["score"] += 2 * (len(r.pop("terms")) - 1)
        else:
            r.pop("terms")
    return list(found.values())


def cmd_recall(args, paths: Paths) -> None:
    """Lens-ranked search across every tracked artifact, grouped by precedence."""
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    terms = [q.lower() for q in args.query if q.strip()]
    if not terms:
        die("recall needs at least one search term")

    lens_terms: set[str] = set()
    lens_path = paths.out / "wiki" / "work" / "lens.json"
    if lens_path.exists():
        try:
            lens = json.loads(lens_path.read_text(encoding="utf-8"))
            lens_terms = {str(t).lower() for t in lens_phrases(lens)}
            lens_terms |= {str(t).lower() for t in lens.get("themes", [])}
        except (json.JSONDecodeError, OSError):
            pass

    scope = ""
    if getattr(args, "scope", None):
        sp = Path(args.scope)
        sp = sp if sp.is_absolute() else paths.root / sp
        if not sp.exists():
            die(f"--scope {args.scope} not found")
        scope = sp.resolve().relative_to(paths.root.resolve()).as_posix()

    results: list[dict] = []
    files = 0
    for path in recall_files(paths.root):
        rel = path.relative_to(paths.root).as_posix()
        if scope and not (rel == scope or rel.startswith(scope + "/")):
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        hits = recall_scan(text, rel, terms, lens_terms)
        if hits:
            files += 1
            order, label = recall_tier(rel)
            for h in hits:
                h["tier"], h["tier_label"] = order, label
            results.extend(hits)

    # Precedence first, score second. Never score alone.
    results.sort(key=lambda r: (r["tier"], -r["score"], r["path"], r["line"]))
    shown = results[: args.limit]

    if getattr(args, "json", False):
        print(json.dumps({"query": terms, "matches": len(results), "files": files,
                          "results": shown}, indent=2))
        return

    q = " | ".join(args.query)
    if not results:
        print(f"recall: nothing matched {q}")
        print("  Broaden a term, or try the site: uv run "
              ".cline/shared/scripts/gtm.py site-read --site website")
        return
    print(f"recall: {q}")
    print(f"  {len(results)} section(s) in {files} file(s)"
          + (f", {len(shown)} shown (--limit {args.limit})" if len(shown) < len(results) else ""))
    tier = None
    for r in shown:
        if r["tier"] != tier:
            tier = r["tier"]
            print(f"\n{r['tier_label']}")
        print(f"  {r['path']}:{r['line']}  score {r['score']}  {r['heading']}")
        print(f"      {r['excerpt']}")
    print("\nRead the named lines, not the file: sed -n 'START,ENDp' <path>, or "
          'gtm.py spec --sections "<name>" for the spec.')
    print("The site is the statement of record and is not searched here: "
          "gtm.py site-read --site website.")


# ---------------------------------------------------------------- site files: shared helpers
#
# design-check, seo-check and site-read all walk the same tree. These are the parts they share:
# where to stop walking, how to read a file, how to name it in a finding, how to pull the token
# values out of CSS, and how to turn a JSX fragment into the text a visitor actually sees.

SA_SKIP_DIRS = {"node_modules", ".next", ".git", "dist", "build", ".turbo", ".vercel", "coverage"}
SA_HASH_EXT = {
    ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".scss",
    ".mdoc", ".md", ".mdx", ".yaml", ".yml", ".json", ".svg",
}
SA_HASH_ALWAYS = {"package.json", "next.config.mjs", "next.config.ts", "next.config.js",
                  "postcss.config.mjs", "components.json", "tsconfig.json"}


def _sa_rel(site: Path, p: Path) -> str:
    return p.relative_to(site.parent).as_posix()


def _sa_iter_files(site: Path) -> Iterable[Path]:
    for p in sorted(site.rglob("*")):
        if not p.is_file():
            continue
        if any(part in SA_SKIP_DIRS for part in p.relative_to(site).parts):
            continue
        if p.name in SA_HASH_ALWAYS or p.suffix in SA_HASH_EXT:
            yield p


def _sa_line_of(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def _sa_read(p: Path) -> str:
    return p.read_text(encoding="utf-8", errors="replace")


def _sa_css_tokens(text: str, rel: str) -> tuple[dict, dict]:
    """Custom properties from :root and @theme blocks. Tailwind 4 keeps the design tokens in CSS,
    so this is where the palette, the type ramp and the radius live -- there is no config file."""
    values: dict[str, dict] = {}
    aliases: dict[str, dict] = {}
    for m in re.finditer(r"--([A-Za-z0-9_-]+)\s*:\s*([^;{}]+);", text):
        name, raw = f"--{m.group(1)}", m.group(2).strip()
        entry = {"value": raw, "file": rel, "line": _sa_line_of(text, m.start())}
        if raw.startswith("var("):
            aliases[name] = entry
        else:
            values[name] = entry
    return values, aliases


def _sa_site_label(root: Path, site: Path) -> str:
    """The site directory as a reader would name it.

    Usually a path inside the repo. Not always: `brand-kit reference` audits a shallow clone in a
    temporary directory, deliberately outside the working tree, so relative_to is unavailable and
    the absolute path is the honest answer rather than an error.
    """
    try:
        return site.relative_to(root).as_posix()
    except ValueError:
        return site.as_posix()


def _sa_jsx_visible(raw: str) -> str:
    """The text a visitor sees in a JSX fragment: tags gone, expressions gone, space collapsed.
    An expression is dropped rather than guessed at, because a string this cannot read is a string
    the specification should not be holding verbatim either. Entities are decoded last, so the
    `&apos;` that JSX lint demands reads as the apostrophe a visitor sees."""
    t = re.sub(r"<[^>]*>", " ", raw)
    t = re.sub(r"\{[^{}]*\}", " ", t)
    return html.unescape(" ".join(t.split()))


def _sa_resolve_import(spec: str, file: Path, src: Path) -> "Path | None":
    """`@/x` against the source root, `./x` and `../x` against the importing file. Anything else
    is a package and is not ours to read."""
    if spec.startswith("@/"):
        base = src / spec[2:]
    elif spec.startswith("."):
        # Lexical, not resolve(): a site reached through a symlink must stay under the path the
        # caller holds, or every relative_to(site) after this raises.
        base = Path(os.path.normpath(file.parent / spec))
    else:
        return None
    for cand in (Path(f"{base}.tsx"), Path(f"{base}.ts"), base / "index.tsx", base / "index.ts"):
        if cand.is_file():
            return cand
    return None


def _sa_find_h1(text: str) -> "tuple[str, int] | None":
    """The page's first heading, as (inner markup, line). Two shapes: a bare `<h1>`, and the
    heading primitive at level 1, which is what a site built on this template actually ships."""
    for pat in (r"<h1\b[^>]*>(.*?)</h1>",
                r"<([A-Z]\w*)\b[^>]*\blevel=\{1\}[^>]*>(.*?)</\1>"):
        m = re.search(pat, text, re.S)
        if m:
            return m.group(m.lastindex), _sa_line_of(text, m.start())
    return None


# ---------------------------------------------------------------- design-check (bounded vocabulary)
# Three commands read the site tree and each asks one question. This one asks whether the site was
# built from the vocabulary the token contract defines, or from values re-derived per file, and
# whether the file layout is the one site-architecture.md describes. seo-check asks what the site
# publishes, and whether every link leads to a page that exists. site-read asks what the site
# says. All three share the helpers above.
#
# Every rule here traces to a line already written in .cline/shared/references/design-system.md,
# design-floor.md or site-architecture.md. Nothing new is decided at check time -- a check only
# makes an existing rule enforceable, which is the whole reason it exists.

DC_REQUIRED_TOKENS = [
    "--color-surface-canvas", "--color-surface-raised", "--color-surface-sunken",
    "--color-surface-contrast",
    "--color-ink-primary", "--color-ink-body", "--color-ink-muted",
    "--color-ink-on-contrast", "--color-ink-on-contrast-muted",
    "--color-border-subtle", "--color-border-strong", "--color-border-on-contrast",
    "--color-border-focus",
    "--color-action-primary", "--color-action-primary-hover", "--color-action-primary-ink",
    "--container-page", "--container-reading", "--container-narrow",
    "--spacing-within", "--spacing-between", "--spacing-turn", "--spacing-gutter",
    "--spacing-section-compact", "--spacing-section-standard", "--spacing-section-hero",
    "--text-display", "--text-title", "--text-heading", "--text-lede", "--text-body",
    "--text-caption", "--text-eyebrow", "--text-metric",
    "--font-eyebrow", "--font-metric",
    "--radius-panel", "--radius-control", "--radius-chip",
]
# Every type role, by bare name: the eight in the contract plus the two advised extensions.
# A --color-* token sharing one of these names wins the text-<name> utility and silently
# strips the role's font size and leading.
DC_TYPE_ROLES = ("display", "title", "heading", "lede", "body", "caption", "eyebrow", "metric",
                 "micro", "metric-compact")

DC_ADVISED_TOKENS = [
    "--color-surface-contrast-raised", "--color-action-secondary-ink",
    "--color-action-on-contrast", "--color-data-1",
    "--color-status-ok", "--color-status-warn", "--color-status-risk",
    "--spacing-chapter", "--radius-flush", "--shadow-panel",
    "--color-surface-accent", "--color-action-primary-tint",
    "--text-micro", "--text-metric-compact", "--tracking-eyebrow", "--tracking-label",
]

# Tailwind's own default colour ramps. Every one of them is a framework default standing in for a
# brand decision, which is exactly what the token contract exists to prevent.
DC_DEFAULT_RAMPS = ("slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber",
                    "yellow", "lime", "green", "emerald", "teal", "cyan", "sky", "blue",
                    "indigo", "violet", "purple", "fuchsia", "pink", "rose")
DC_RAMP_RE = re.compile(
    r"\b(?:text|bg|border|ring|fill|stroke|from|to|via|divide|outline|shadow|accent|caret|decoration)-"
    r"(?:" + "|".join(DC_DEFAULT_RAMPS) + r")-\d{2,3}\b")
DC_BARE_RE = re.compile(
    r"\b(?:text|bg|border|fill|stroke|ring|divide)-(?:white|black)\b")

# Utilities where a contract token exists, so an arbitrary value is a decision taken twice.
DC_ARBITRARY_RE = re.compile(
    r"\b((?:text|tracking|leading|max-w|min-w|rounded|gap|p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr)"
    r"-\[[^\]]+\])")
DC_SPACE_RE = re.compile(r"\bspace-[xy]-(?!reverse)\S+")
DC_GAP_RE = re.compile(r"\bgap(?:-[xy])?-\S+")
DC_MARGIN_RE = re.compile(r"(?<![-\w:])m[trblxy]?-(?!auto\b)\S+")
DC_CONTAINER_RE = re.compile(r"mx-auto[^\"'`]*?max-w-\[[^\]]+\][^\"'`]*?px-[\w.\[\]]+")
DC_HEX_RE = re.compile(r"(?<![&\w])#[0-9a-fA-F]{6}\b|(?<![&\w])#[0-9a-fA-F]{3}\b")
# Browser-chrome metadata is not a design token: themeColor names a colour to the OS, which
# reads the value and never the stylesheet.
DC_CHROME_META_RE = re.compile(r"\b(?:themeColor|msapplication|theme-color)\b")
DC_TABLE_RE = re.compile(r"<table\b")
DC_CAPTION_RE = re.compile(r"<caption\b")
DC_H1_RE = re.compile(r"<h1[\s>]")
# Focus, brand-contract.md 6.3. outline-none is legitimate when something visible replaces the
# outline, and a defect when nothing does -- a keyboard user then has no way to know where they
# are. The check is per file rather than per class list because the replacement is often written
# on a sibling line or a variant map, and reads focus-visible: alongside the older focus: forms
# because a site that predates the variant is not thereby broken.
DC_OUTLINE_NONE_RE = re.compile(r"\boutline-none\b")
DC_FOCUS_RING_RE = re.compile(
    r"\bfocus(?:-visible)?:(?:ring|outline|border|shadow|bg|text)-(?!none\b)[\w.\[\]/-]+")
DC_ANIM_RE = re.compile(r"\banimate-(?!none\b)[\w-]+")
# Motion a class list cannot see. A budget that reads only animate-* misses the two ways a React
# site actually animates -- a frame loop, and a state change a transition renders -- and a check
# that reports a clean site is worse than no check. Each pattern is paired with what makes it
# motion rather than a coincidence, because a setTimeout alone can be a debounce and a
# transition-colors alone is a hover state, and neither is a budget decision.
DC_MOTION_RE = re.compile(r"\brequestAnimationFrame\b")
DC_MOTION_LIB_RE = re.compile(r"""from\s+["'](?:framer-motion|motion(?:/[\w-]+)?)["']""")
DC_TIMER_RE = re.compile(r"\b(?:setTimeout|setInterval)\s*\(")
# transition-colors is excluded on purpose: a colour change on hover is the commonest
# transition on any site and is a state, not a motion decision. Everything else a
# transition can move -- opacity, shadow, transform, size -- stays in.
DC_TRANSITION_RE = re.compile(r"\btransition(?:-(?!none\b|colors\b)[\w-]+)?\b")
DC_STATE_RE = re.compile(r"\buseState\s*[(<]")
DC_MUTED_PROSE_RE = re.compile(r"<p\b[^>]*\btext-ink-muted\b")

# A scale step, with or without a leading direction the regex above backtracked past
# (border-b-0 offers "b-0" once "b-" fails to be followed by a name).
DC_NUMERIC_RE = re.compile(
    r"(?:(?:[trblxyse]|top|bottom|left|right|start|end)-)?\d+(?:\.\d+)?|[xytrbl]")

DC_TEXT_KEYWORDS = {
    # Tailwind text-* utilities that are not colours, so an unknown name after text- is a token.
    "xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl",
    "left", "center", "right", "justify", "start", "end", "wrap", "nowrap", "balance", "pretty",
    "ellipsis", "clip", "current", "inherit", "transparent",
}
# A utility whose value is neither a Tailwind default nor a defined token resolves to nothing and
# renders silently. Directional suffixes (border-l-2, rounded-t-none) sit between the utility and
# its value, so they are consumed here rather than read as the value.
# Tailwind's own keyword values for the utilities above. A keyword is not a token lookup, so it
# never resolves against the theme and never belongs in this rule's output.
DC_UTILITY_KEYWORDS = {
    "none", "auto", "solid", "dashed", "dotted", "double", "hidden", "inherit", "current",
    "transparent", "underline", "border", "0", "white", "black",
    "collapse", "separate", "fixed", "clip", "visible", "scroll", "wavy", "groove", "ridge",
    "inset", "initial", "unset", "revert",
}
# Every Tailwind 4 theme namespace a utility in DC_TOKEN_USE_RE can resolve a name against. The
# lookup is deliberately coarse: a name defined in any namespace is a name that renders, and the
# rule exists to catch a name defined in none of them.
DC_NAMESPACES = ("color", "shadow", "text", "spacing", "radius", "container", "font",
                 "tracking", "leading", "inset-shadow", "drop-shadow", "blur", "perspective")

DC_TOKEN_USE_RE = re.compile(
    r"(?<![-\w])(?:text|bg|border|fill|stroke|ring|from|to|via|decoration|outline|shadow|accent)-"
    r"(?:(?:[trblxyse]|top|bottom|left|right|start|end)-)?"
    r"([a-z][a-z0-9]*(?:-[a-z0-9]+)*)")


@dataclasses.dataclass
class DCFinding:
    level: str          # FAIL | WARN
    rule: str
    file: str
    line: int
    message: str


def _dc_class_attrs(text: str) -> list[tuple[int, str]]:
    """Every className/class attribute value, with its line. Scanning attributes rather than the
    whole file keeps a banned string inside a comment or a documentation block from reading as a
    violation -- naming a pattern is not using it, the same carve-out `verify` makes for prose.
    This is half the reader; `_dc_class_strings` below adds the value-position half."""
    out: list[tuple[int, str]] = []
    for m in re.finditer(r"\bclass(?:Name)?\s*=\s*", text):
        i = m.end()
        if i >= len(text):
            continue
        line = _sa_line_of(text, m.start())
        ch = text[i]
        if ch in "\"'`":
            end = text.find(ch, i + 1)
            if end != -1:
                out.append((line, text[i + 1:end]))
        elif ch == "{":
            depth, j = 0, i
            while j < len(text):
                if text[j] == "{":
                    depth += 1
                elif text[j] == "}":
                    depth -= 1
                    if depth == 0:
                        break
                j += 1
            out.append((line, text[i + 1:j]))
    return out


# Where a class list is read from, which is wider than the attribute scan above. A cva-style
# component -- the shape shadcn scaffolds every control in, and the shape this company's own
# controls took -- keeps its base and its variant classes in module-level consts and object values.
# A `className={cn(base, variantClass[variant])}` holds no literal, so an attribute-only scan reads
# none of it. A string written in a *value* position is therefore read as a class list too. These
# are the characters a value follows: assignment, an object value, a call argument, an array
# element, a ternary branch, a concatenation.
DC_CLASS_ANCHORS = frozenset("=:([,?+")


def _dc_value_strings(text: str) -> list[tuple[int, str]]:
    """Every string literal written in a value position, with its offset.

    A quote that does not follow an anchor is stepped over rather than read. An apostrophe in JSX
    text, or a quote inside a regex, would otherwise open a scan that swallowed the rest of the
    file. Comments are skipped, the same carve-out `_dc_class_attrs` makes: naming a pattern is not
    using it.
    """
    out: list[tuple[int, str]] = []
    i, n = 0, len(text)
    while i < n:
        if text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j + 1
            continue
        if text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        c = text[i]
        if c not in "\"'`":
            i += 1
            continue
        k = i - 1
        while k >= 0 and text[k] in " \t\r\n":
            k -= 1
        if (text[k] if k >= 0 else "") not in DC_CLASS_ANCHORS:
            i += 1
            continue
        quote, j = c, i + 1
        while j < n:
            if text[j] == "\\":
                j += 2
                continue
            if text[j] == quote:
                break
            if quote != "`" and text[j] == "\n":
                break
            j += 1
        if j >= n:
            break
        out.append((i, text[i + 1:j]))
        i = j + 1
    return out


# Not every value string is a class list. `"border-box"` and `"text-align"` are CSS values, and
# `"from-scratch"` is an English compound whose first half is a gradient stop's prefix; the string
# rules would fail a build on all three. A class list gives itself away structurally, though, so the
# test is structural rather than a vocabulary to keep in step with Tailwind: lower case throughout,
# no punctuation a class never carries, and either several space-separated tokens or one token
# carrying a digit, an arbitrary value, a variant, or one of the two bare colour names the ramp rule
# exists to catch. That also separates a tailwind-merge config's class-group names, which are
# lower-case compounds with no digit in them.
DC_CLASS_CHARS_RE = re.compile(r"[^a-z0-9_:\-/ \t\n\r]")
DC_CLASS_SOLO_RE = re.compile(r"[\d\[:]")


def _dc_looks_like_classes(raw: str) -> bool:
    s = raw.strip()
    if not s or re.search(r"[A-Z]", s):
        return False
    # An arbitrary value carries punctuation of its own (w-[calc(100%-2rem)]), so it is set aside
    # before the character test rather than exempted from it.
    if DC_CLASS_CHARS_RE.search(re.sub(r"\[[^\]]*\]", "", s)):
        return False
    tokens = s.split()
    if len(tokens) != 1:
        return len(tokens) > 1
    token = tokens[0].rstrip(":")
    return bool(DC_CLASS_SOLO_RE.search(token)) or token.rsplit("-", 1)[-1] in ("white", "black")


def _dc_class_strings(text: str) -> list[tuple[int, str]]:
    """Every class list in a file, with its line: the class/className attribute values, and the
    value strings that read as class lists. Ordered by line, so a finding's position matches the
    file, and de-duplicated, because one literal can be both."""
    seen: set[tuple[int, str]] = set()
    out: list[tuple[int, str]] = []
    for line, raw in _dc_class_attrs(text):
        if (line, raw) not in seen:
            seen.add((line, raw))
            out.append((line, raw))
    for offset, raw in _dc_value_strings(text):
        if not _dc_looks_like_classes(raw):
            continue
        line = _sa_line_of(text, offset)
        if (line, raw) not in seen:
            seen.add((line, raw))
            out.append((line, raw))
    out.sort(key=lambda item: item[0])
    return out


DC_JSX_NAME_RE = re.compile(r"[A-Za-z][\w.]*")
DC_JSX_CLASS_RE = re.compile(
    r"class(?:Name)?\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\})", re.S)


def _dc_jsx_tags(text: str):
    """Every JSX tag in source order, as (kind, offset, class_string).

    kind is 'open', 'close' or 'self'. Quoted spans and braced expressions are skipped while the
    scanner walks a tag's attributes, so a '>' inside either does not end the tag early.
    """
    i, n = 0, len(text)
    while True:
        i = text.find("<", i)
        if i < 0:
            return
        j = i + 1
        closing = text[j:j + 1] == "/"
        if closing:
            j += 1
        m = DC_JSX_NAME_RE.match(text, j)
        if not m:
            i += 1
            continue
        k = m.end()
        start_attrs, depth = k, 0
        while k < n:
            c = text[k]
            if c in "\"'`":
                q, k = c, k + 1
                while k < n and text[k] != q:
                    k += 2 if text[k] == "\\" else 1
                k += 1
                continue
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
            elif c == ">" and depth == 0:
                break
            k += 1
        if k >= n:
            return
        attrs = text[start_attrs:k]
        cm = DC_JSX_CLASS_RE.search(attrs)
        cls = next((g for g in cm.groups() if g is not None), "") if cm else ""
        yield ("close" if closing else "self" if attrs.rstrip().endswith("/") else "open"), i, cls
        i = k + 1


def _dc_parent_child(text: str):
    """(parent_offset, parent_class, child_offset, child_class) for every direct child."""
    stack: list[tuple[int, str]] = []
    for kind, off, cls in _dc_jsx_tags(text):
        if kind in ("open", "self") and stack:
            yield stack[-1][0], stack[-1][1], off, cls
        if kind == "open":
            stack.append((off, cls))
        elif kind == "close" and stack:
            stack.pop()


def _dc_srgb(c: float) -> float:
    return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4


def _dc_contrast(a: str, b: str) -> float | None:
    def lum(h: str) -> float | None:
        h = h.strip().lstrip("#")
        if len(h) == 3:
            h = "".join(ch * 2 for ch in h)
        if len(h) != 6:
            return None
        try:
            r, g, bl = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
        except ValueError:
            return None
        return 0.2126 * _dc_srgb(r) + 0.7152 * _dc_srgb(g) + 0.0722 * _dc_srgb(bl)
    la, lb = lum(a), lum(b)
    if la is None or lb is None:
        return None
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def _dc_resolve(name: str, values: dict, aliases: dict, depth: int = 0) -> str | None:
    """Follow a var() alias chain to a literal. The contract is an alias layer by design, so a
    colour check that stops at the first var() sees nothing."""
    if depth > 8:
        return None
    if name in values:
        return values[name]["value"]
    entry = aliases.get(name)
    if not entry:
        return None
    m = re.search(r"var\(\s*(--[A-Za-z0-9_-]+)", entry["value"])
    return _dc_resolve(m.group(1), values, aliases, depth + 1) if m else None


def _dc_collect_tokens(site: Path) -> tuple[dict, dict, set[str]]:
    values: dict = {}
    aliases: dict = {}
    classes: set[str] = set()
    for p in _sa_iter_files(site):
        if p.suffix not in (".css", ".scss"):
            continue
        text = _sa_read(p)
        v, a = _sa_css_tokens(text, _sa_rel(site, p))
        values.update(v)
        aliases.update(a)
        # A hand-written class (.shadow-hero, .hero-wash) is applied by name exactly as a
        # generated utility is, so it is part of the defined vocabulary.
        classes.update(m.group(1) for m in re.finditer(r"\.([a-z][\w-]*)\s*[,{]", text))
    return values, aliases, classes


DC_PAGE_MARKUP_RE = re.compile(
    r"<(section|article|aside|main|nav|header|footer|div|h[1-6]|p|ul|ol|table|form|img|figure"
    r"|blockquote)[\s>]")
DC_OVERSIZE_LINES = 120


def _dc_architecture(site: Path) -> list[DCFinding]:
    """The four structural rules of site-architecture.md, which no token check can see.

    The site is the company's statement of record and it is edited continuously, so the thing that
    has to survive is its shape. These are the parts of that shape a machine can read: a page that
    composes rather than draws, sections that stay siblings, one route manifest, and a file that
    has grown past the size where anyone reads it whole. Everything else about the structure is a
    judgment and stays in prose.
    """
    out: list[DCFinding] = []
    src = site / "src" if (site / "src").is_dir() else site
    app = _sc_app_root(site)

    # 1. A page file lists the sections on the page. Markup describing a section belongs in a
    #    section component, even the first time it is written. `<script>` is exempt: structured
    #    data is page-level by definition and has nowhere else to live.
    if app is not None:
        for page in sorted(app.rglob("page.tsx")):
            if any(part in SA_SKIP_DIRS for part in page.relative_to(site).parts):
                continue
            text = _sc_strip_comments(_sa_read(page))
            tags = {m.group(1) for m in DC_PAGE_MARKUP_RE.finditer(text)}
            if tags:
                out.append(DCFinding("FAIL", "page-raw-markup", _sa_rel(site, page), 0,
                                     f"draws its own markup ({', '.join(sorted(tags))}). A route "
                                     f"file composes section components; move the markup into "
                                     f"components/sections/."))

    # 2. Sections are siblings. A shape two of them share becomes a primitive or a
    #    components/site/ component, never an import between them. A file directly under
    #    sections/ is a shared part rather than a section, and importing one is how sharing is
    #    meant to happen.
    sections = src / "components" / "sections"
    if sections.is_dir():
        own = {p for p in sections.rglob("*.tsx") if p.parent != sections}
        for p in sorted(own):
            text = _sc_strip_comments(_sa_read(p))
            for m in SC_IMPORT_RE.finditer(text):
                target = _sa_resolve_import(m.group(1), p, src)
                if target is not None and target in own and target != p:
                    out.append(DCFinding("FAIL", "section-imports-section", _sa_rel(site, p),
                                         _sa_line_of(text, m.start()),
                                         f"imports {_sa_rel(site, target)}. Sections are "
                                         f"siblings: lift the shared shape into a primitive or "
                                         f"components/site/."))

    # 3. One manifest. A nav, a sitemap, a robots file or an llms source that builds its own list
    #    of paths is a second manifest, and the two drift the first time a route moves.
    for p in sorted(src.rglob("*.ts*")):
        if any(part in SA_SKIP_DIRS for part in p.relative_to(site).parts):
            continue
        if not re.search(r"(header|footer|nav|menu|sitemap|robots|llms)", p.name, re.I):
            continue
        text = _sc_strip_comments(_sa_read(p))
        if re.search(r"""from\s+["'][^"']*lib/routes["']""", text):
            continue
        paths_named = {m.group(1) for m in SC_PATH_LITERAL_RE.finditer(text)
                       if m.group(1) != "/" and not m.group(1).startswith("//")}
        if len(paths_named) >= 2:
            named = ", ".join(sorted(paths_named)[:5])
            out.append(DCFinding("FAIL", "route-list-duplicated", _sa_rel(site, p), 0,
                                 f"names {len(paths_named)} routes ({named}) and does not read "
                                 f"lib/routes.ts. The manifest is the only list of routes."))

    # 4. Size, as a warning. Past this a file is usually two sections, or markup that wanted to be
    #    a primitive. Neither is wrong on its own, which is why it reports rather than fails.
    for root in (src / "components", app):
        if root is None or not root.is_dir():
            continue
        for p in sorted(root.rglob("*.tsx")):
            if any(part in SA_SKIP_DIRS for part in p.relative_to(site).parts):
                continue
            if "/primitives/" in "/" + _sa_rel(site, p):
                continue
            n = _sa_read(p).count("\n") + 1
            if n > DC_OVERSIZE_LINES:
                out.append(DCFinding("WARN", "component-oversize", _sa_rel(site, p), n,
                                     f"{n} lines, over {DC_OVERSIZE_LINES}. Usually two things in "
                                     f"one file. Split it or say why it stays."))
    return out


DC_INTRO_LOOKAHEAD = 8


def _dc_one_sided_intro(site: Path) -> list[DCFinding]:
    """A section intro capped at the reading measure but not given a column, design-floor.md 5.5.

    Hand-rolled, an intro is a max-w-reading Stack left-aligned in a page-width Container. Above
    content that runs the full page, that leaves a third of the row empty on one side, and every
    section after the first copied it. SectionIntro shares the row instead. A capped block that
    already sits in a grid column is placed and passes. A closing line or pull quote carrying a
    left rule (border-l) leaves the same gap and is caught too. A warning, because a column
    measured on purpose exists.
    """
    out: list[DCFinding] = []
    src = site / "src" if (site / "src").is_dir() else site
    sections = src / "components" / "sections"
    if not sections.is_dir():
        return out
    for p in sorted(sections.rglob("*.tsx")):
        text = _sa_read(p)
        lines = text.splitlines()
        for line, raw in _dc_class_strings(text):
            classes = raw.split()
            if "max-w-reading" not in classes or any("col-span" in c for c in classes):
                continue
            ahead = "\n".join(lines[line - 1:line - 1 + DC_INTRO_LOOKAHEAD])
            if "<Heading" in ahead or any(c.startswith("border-l") for c in classes):
                out.append(DCFinding("WARN", "intro-one-sided", _sa_rel(site, p), line,
                                     "a reading-width block with no column leaves its spare "
                                     "width as a gap on one side. Use SectionIntro (or "
                                     "layout=\"stacked\" where the content below is measured "
                                     "too), run a closing line the full width, or give it a "
                                     "column."))
    return out


def _dc_run(site: Path, arbitrary_budget: int) -> tuple[list[DCFinding], dict]:
    out: list[DCFinding] = []
    stats: dict = {}
    values, aliases, css_classes = _dc_collect_tokens(site)
    defined = set(values) | set(aliases)
    stats["tokens_defined"] = len(defined)

    # -- the contract itself -------------------------------------------------
    missing = [t for t in DC_REQUIRED_TOKENS if t not in defined]
    for t in missing:
        out.append(DCFinding("FAIL", "contract-missing", "app/globals.css", 0,
                             f"{t} is not defined. The primitives read it; nothing resolves it."))
    for t in DC_ADVISED_TOKENS:
        if t not in defined:
            out.append(DCFinding("WARN", "contract-incomplete", "app/globals.css", 0,
                                 f"{t} is not defined. Define it, or record that this brand has "
                                 f"no such value."))
    stats["contract_missing"] = len(missing)
    stats["contract_present"] = len(DC_REQUIRED_TOKENS) - len(missing)

    # Namespace collisions, design-system.md 2.2. Tailwind resolves one utility name against
    # several namespaces and picks a winner without saying so, which is why these two cost a
    # migration each before they became checks.
    for role in DC_TYPE_ROLES:
        if f"--color-{role}" in defined:
            out.append(DCFinding("FAIL", "role-shadowed", "app/globals.css", 0,
                                 f"--color-{role} shadows --text-{role}: Tailwind resolves "
                                 f"text-{role} to the colour, so every element on the {role} "
                                 f"role silently loses its size. Rename the colour token."))
    # A brand ramp named for the framework, design-system.md 2.2. The third namespace collision,
    # and the quietest: the token wins the utility, so the site renders correctly and nothing --
    # not a reader, not default-ramp -- can tell the brand's blue from Tailwind's.
    for name in sorted(defined):
        if name.startswith("--color-"):
            ramp, _, step = name[len("--color-"):].rpartition("-")
            if ramp in DC_DEFAULT_RAMPS and step.isdigit():
                out.append(DCFinding("FAIL", "ramp-shadowed", "app/globals.css", 0,
                                     f"{name} shadows Tailwind's own {ramp}-{step}: no reader of "
                                     f"the source can tell a brand decision from a framework "
                                     f"default, and default-ramp cannot either. Name the ramp "
                                     f"for the brand."))
    # The fourth collision is in the class merger, not in CSS. Stock tailwind-merge knows only
    # Tailwind's default type scale, so it reads text-display as a colour and deletes it beside
    # text-ink-primary: every Heading renders at body size and the build is clean.
    roles = [r for r in DC_TYPE_ROLES if f"--text-{r}" in defined]
    for rel in ("src/lib/utils.ts", "lib/utils.ts"):
        cn = site / rel
        if not cn.is_file() or not roles:
            continue
        src_cn = _sa_read(cn)
        if "twMerge" not in src_cn and "extendTailwindMerge" not in src_cn:
            break
        named = set(re.findall(r"""["']([a-z][\w-]*)["']""", src_cn)) \
            if "extendTailwindMerge" in src_cn else set()
        lost = [r for r in roles if r not in named]
        if lost:
            out.append(DCFinding("FAIL", "role-merged-away", rel, 0,
                                 f"cn's tailwind-merge does not know the type role(s) "
                                 f"{', '.join(lost)}, so it deletes text-{lost[0]} beside a "
                                 f"text-ink-* class and the element renders at body size. "
                                 f"Register them: primitives/README.md, Prerequisites 2."))
        break
    if "--container-prose" in defined:
        out.append(DCFinding("FAIL", "reserved-name", "app/globals.css", 0,
                             "--container-prose is ignored: max-w-prose is a static Tailwind "
                             "utility fixed at 65ch. The reading measure is --container-reading."))

    # Ink floors, from design-system.md 1.2. Cheap, deterministic, and it catches the one defect
    # that survives every design review because it looks fine on a good monitor.
    canvas = _dc_resolve("--color-surface-canvas", values, aliases)
    # Muted is a label colour by intent, and the muted-as-body rule below exists because a label
    # colour set on prose usually fails AA. A brand that darkened muted until it passes has
    # answered the objection, so the rule reads the value rather than assuming it.
    muted_fails_aa = False
    muted = _dc_resolve("--color-ink-muted", values, aliases)
    for surface in ("--color-surface-canvas", "--color-surface-sunken", "--color-surface-accent"):
        bg = _dc_resolve(surface, values, aliases)
        if muted and bg:
            r = _dc_contrast(muted, bg)
            if r is not None and r < 4.5:
                muted_fails_aa = True
    for token, floor, what in (("--color-ink-body", 4.5, "body copy"),
                               ("--color-ink-primary", 4.5, "headings")):
        ink = _dc_resolve(token, values, aliases)
        if canvas and ink:
            ratio = _dc_contrast(ink, canvas)
            if ratio is not None and ratio < floor:
                out.append(DCFinding("FAIL", "contrast-floor", "app/globals.css", 0,
                                     f"{token} on --color-surface-canvas is {ratio:.2f}:1, "
                                     f"below {floor}:1 for {what}."))

    # -- the source tree -----------------------------------------------------
    containers: dict[str, list[str]] = {}
    arbitrary: dict[str, int] = {}
    unknown_tokens: dict[str, tuple[str, int]] = {}
    animated: dict[str, str] = {}
    files = 0

    for p in _sa_iter_files(site):
        if p.suffix not in (".tsx", ".jsx", ".ts", ".js"):
            continue
        rel = _sa_rel(site, p)
        if "/primitives/" in "/" + rel:
            continue  # template-owned and re-copied, never hand-edited; checked at source
        text = _sa_read(p)
        files += 1
        outline_none = None

        for line, raw in _dc_class_strings(text):
            for m in DC_RAMP_RE.finditer(raw):
                out.append(DCFinding("FAIL", "default-ramp", rel, line,
                                     f"{m.group(0)}: a framework default ramp where the brand has "
                                     f"its own token."))
            for m in DC_BARE_RE.finditer(raw):
                out.append(DCFinding("FAIL", "default-ramp", rel, line,
                                     f"{m.group(0)}: use a surface or ink token."))
            for m in DC_ARBITRARY_RE.finditer(raw):
                arbitrary[m.group(1)] = arbitrary.get(m.group(1), 0) + 1
            for m in DC_SPACE_RE.finditer(raw):
                out.append(DCFinding("FAIL", "space-utility", rel, line,
                                     f"{m.group(0)}: gaps belong to the container. Use Stack."))
            if outline_none is None and DC_OUTLINE_NONE_RE.search(raw):
                outline_none = line
            for m in DC_CONTAINER_RE.finditer(raw):
                containers.setdefault(" ".join(m.group(0).split()), []).append(f"{rel}:{line}")
            for m in DC_ANIM_RE.finditer(raw):
                animated.setdefault(rel, m.group(0))
            for m in DC_TOKEN_USE_RE.finditer(raw):
                name = m.group(1)
                # ring-offset-<n> and outline-offset-<n> put a modifier between the utility and its
                # value, the way a directional suffix does. The name to resolve is what follows it:
                # a length, which no token answers to, or a colour, which --color-<name> does.
                # Reading "offset-2" as the name reports a stock Tailwind utility as a token that
                # resolves to nothing.
                if name.startswith("offset-"):
                    name = name[len("offset-"):]
                if name in DC_TEXT_KEYWORDS or name.split("-")[0] in DC_DEFAULT_RAMPS:
                    continue
                if name in DC_UTILITY_KEYWORDS:
                    continue  # white and black are reported by default-ramp, not twice
                if any(f"--{ns}-{name}" in defined for ns in DC_NAMESPACES):
                    continue
                if name in css_classes or f"shadow-{name}" in css_classes:
                    continue
                if DC_NUMERIC_RE.fullmatch(name):
                    continue
                unknown_tokens.setdefault(name, (rel, line))

        if outline_none is not None and not DC_FOCUS_RING_RE.search(text):
            out.append(DCFinding("WARN", "focus-ring", rel, outline_none,
                                 "outline-none with nothing visible replacing it in this file. "
                                 "Give it the focus ring brand-contract.md 6.3 specified, or keep the "
                                 "outline."))

        # Gap ownership, design-floor.md 5. The defect is a margin on a direct child of a
        # gap-owning parent, where two rules set one space. A gap and a margin on the *same*
        # element are two different spaces with one owner each, which is why this walks the tree
        # rather than matching one className.
        for poff, pcls, coff, ccls in _dc_parent_child(text):
            gm = DC_GAP_RE.search(pcls)
            if not gm:
                continue
            axis = gm.group(0).split("-")[1] if gm.group(0)[:5] in ("gap-x", "gap-y") else ""
            for mm in DC_MARGIN_RE.finditer(ccls):
                side = mm.group(0)[1:2]
                if side == "-":
                    side = ""
                if axis == "x" and side in ("t", "b", "y"):
                    continue
                if axis == "y" and side in ("l", "r", "x"):
                    continue
                out.append(DCFinding("WARN", "gap-owner", rel, _sa_line_of(text, coff),
                                     f"{mm.group(0)} on a direct child of {gm.group(0)}: the gap "
                                     f"between these children has two owners. Move the space onto "
                                     f"the parent's gap."))

        # Motion the class list cannot name. A frame loop is motion on its own; a timer or a
        # transition is motion only when a state change drives it, which is what separates a
        # staged reveal from a debounce or a hover.
        has_state = bool(DC_STATE_RE.search(text))
        if DC_MOTION_RE.search(text):
            animated.setdefault(rel, "requestAnimationFrame")
        elif DC_MOTION_LIB_RE.search(text):
            animated.setdefault(rel, "a motion library")
        elif has_state and DC_TIMER_RE.search(text):
            animated.setdefault(rel, "a timer driving state")
        elif has_state and DC_TRANSITION_RE.search(text):
            animated.setdefault(rel, "a transition driven by state")

        if len(DC_H1_RE.findall(text)) > 1:
            out.append(DCFinding("FAIL", "multiple-h1", rel, _sa_line_of(text, DC_H1_RE.search(text).start()),
                                 "more than one <h1>. The page has one claim; give it one "
                                 "display heading."))
        if muted_fails_aa:
            for m in DC_MUTED_PROSE_RE.finditer(text):
                out.append(DCFinding("WARN", "muted-as-body", rel, _sa_line_of(text, m.start()),
                                     "text-ink-muted on a paragraph, and --color-ink-muted is "
                                     "below 4.5:1 on one of this brand's light surfaces. Either "
                                     "darken the token or set this paragraph on ink-body."))
        for m in DC_TABLE_RE.finditer(text):
            if not DC_CAPTION_RE.search(text):
                out.append(DCFinding("FAIL", "table-caption", rel, _sa_line_of(text, m.start()),
                                     "a table with no caption. Use EvidenceTable."))
                break
        body = re.sub(r"//.*|/\*.*?\*/", "", text, flags=re.S)
        for m in DC_HEX_RE.finditer(body):
            hex_line = _sa_line_of(text, m.start())
            if DC_CHROME_META_RE.search(text.splitlines()[hex_line - 1]):
                continue
            out.append(DCFinding("FAIL", "raw-hex", rel, hex_line,
                                 f"{m.group(0)} written into source. Colour is a token, "
                                 f"including in SVG fill and stroke."))

    for name, (rel, line) in sorted(unknown_tokens.items()):
        out.append(DCFinding("FAIL", "token-undefined", rel, line,
                             f"references '{name}', which is neither a Tailwind default nor a "
                             f"defined token. It renders as nothing."))

    for literal, sites in sorted(containers.items()):
        if len(sites) > 1:
            out.append(DCFinding("FAIL", "container-literal", sites[0].split(":")[0],
                                 int(sites[0].split(":")[1]),
                                 f"'{literal}' written out {len(sites)} times across "
                                 f"{len({s.split(':')[0] for s in sites})} files. This is Container."))

    total_arbitrary = sum(arbitrary.values())
    stats["arbitrary_total"] = total_arbitrary
    stats["arbitrary_distinct"] = len(arbitrary)
    stats["files_scanned"] = files
    stats["animated_files"] = len(animated)
    if total_arbitrary > arbitrary_budget:
        out.append(DCFinding("FAIL", "arbitrary-value", "", 0,
                             f"{total_arbitrary} arbitrary values across {len(arbitrary)} distinct "
                             f"forms, budget {arbitrary_budget}. Every one is a decision the "
                             f"specification already took."))

    out.extend(_dc_architecture(site))
    out.extend(_dc_one_sided_intro(site))

    prim = site / "components" / "primitives"
    if not prim.is_dir():
        prim = site / "src" / "components" / "primitives"
    if not prim.is_dir():
        out.append(DCFinding("WARN", "primitives-absent", "components/primitives", 0,
                             "the primitive vocabulary is not installed. See "
                             ".cline/skills/website-builder/primitives/README.md."))
    stats["arbitrary_top"] = sorted(arbitrary.items(), key=lambda kv: -kv[1])[:12]
    return out, stats


# ---------------------------------------------------------------- an external site (site_repo)
#
# A company whose site lives in its own repository declares it in the spec frontmatter as
# `site_repo: <git url>`. This repo then reads the site and never changes it: `website/` is an
# ignored clone (or, on a workstation, a symlink to one), every change to the site is made in
# its own repository, and the commands that would write or gate it here stand down.
# .cline/shared/references/site-repo.md is the rule.


def site_repo(paths: Paths) -> str | None:
    """The site's own repository, when the spec declares one; None when website/ is built here."""
    if not paths.spec_md.exists():
        return None
    v = read_doc_frontmatter(paths.spec_md).get("site_repo")
    return str(v).strip() or None if v else None


def _site_is_default(paths: Paths, site_arg: str | None) -> bool:
    """True when a command's --site names the company site rather than some other tree."""
    return (paths.root / (site_arg or "website")) == paths.root / "website"


def _repo_key(url: str) -> str:
    """host/owner/name for any spelling of a git remote, so https and ssh forms compare equal."""
    u = url.strip().rstrip("/")
    u = re.sub(r"\.git$", "", u)
    m = re.match(r"^[\w.-]+@([^:]+):(.+)$", u)          # git@github.com:owner/name
    if m:
        return f"{m.group(1)}/{m.group(2)}".lower()
    p = urlparse(u)
    return f"{p.hostname or ''}{p.path}".lower()


def _site_git(site: Path, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(site), *args], capture_output=True, text=True)


def cmd_site_sync(args, paths: Paths) -> None:
    repo = site_repo(paths)
    site = paths.root / "website"
    if not repo:
        print("No site_repo in the spec frontmatter: the site is built in this repo, in website/.")
        return
    if (paths.root / ".git").exists():
        ignored = subprocess.run(["git", "-C", str(paths.root), "check-ignore", "-q", "website"])
        if ignored.returncode != 0:
            die("website/ is not ignored here, so this repo would track the site's files. Add "
                "`/website` (no trailing slash, so a symlink is caught too) to .gitignore first.")

    if site.is_symlink() and not site.exists():
        die(f"website is a symlink to {os.readlink(site)}, which does not exist.")
    if not site.exists():
        proc = subprocess.run(["git", "clone", "--quiet", repo, str(site)],
                              capture_output=True, text=True)
        if proc.returncode:
            die(f"git clone {repo} failed:\n{proc.stderr.strip()}")
        print(f"cloned {repo} into website/")
    else:
        if not (site / ".git").exists():
            die(f"website/ exists and is not a git checkout. It should be a clone of {repo}; "
                f"move it aside and run site-sync again.")
        origin = _site_git(site, "remote", "get-url", "origin").stdout.strip()
        if _repo_key(origin) != _repo_key(repo):
            die(f"website/ is a checkout of {origin or 'no origin'}, and the spec declares "
                f"{repo}. Fix whichever is wrong.")
        fetch = _site_git(site, "fetch", "--quiet", "origin")
        if fetch.returncode:
            die(f"git fetch in website/ failed:\n{fetch.stderr.strip()}")
        head = _site_git(site, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").stdout.strip()
        default = head.split("/", 1)[1] if "/" in head else "main"
        branch = _site_git(site, "rev-parse", "--abbrev-ref", "HEAD").stdout.strip()
        dirty = _site_git(site, "status", "--porcelain").stdout.strip()
        if branch != default:
            print(f"fetched; website/ is on {branch}, not {default}, so it was left as it is.")
        elif dirty:
            print(f"fetched; website/ has uncommitted changes, so {default} was not moved.")
        else:
            ff = _site_git(site, "merge", "--ff-only", "--quiet", f"origin/{default}")
            if ff.returncode:
                print(f"fetched; {default} has diverged from origin and was not moved:\n"
                      f"{ff.stderr.strip()}")
            else:
                print(f"website/ is up to date with origin/{default}.")
    last = _site_git(site, "log", "-1", "--format=%h %cs %s").stdout.strip()
    print(f"site: {repo}\nhead: {last}\nThis repo reads website/ and never changes it; site "
          f"changes are made in {repo}.")


def cmd_design_check(args, paths: Paths) -> None:
    repo = site_repo(paths)
    if repo and _site_is_default(paths, args.site):
        if args.json:
            print(json.dumps({"stands_down": True, "site_repo": repo, "findings": []}, indent=2))
            return
        print(f"# Design check — stands down\n\nThe site keeps its own design contract in its own "
              f"repository, {repo}, and that repository's checks gate it. Nothing here to check.")
        return
    site = paths.root / (args.site or "website")
    if not site.is_dir():
        die(f"no site at {_sa_site_label(paths.root, site)} — nothing to check")

    findings, stats = _dc_run(site, args.max_arbitrary)
    fails = [f for f in findings if f.level == "FAIL"]
    warns = [f for f in findings if f.level == "WARN"]

    if args.json:
        print(json.dumps({"stats": stats,
                          "findings": [dataclasses.asdict(f) for f in findings]}, indent=2))
        sys.exit(1 if fails else 0)

    print(f"# Design check — {site.name}\n")
    print(f"Files scanned: {stats['files_scanned']}  ·  tokens defined: {stats['tokens_defined']}  "
          f"·  contract: {stats['contract_present']}/{len(DC_REQUIRED_TOKENS)} required present")

    by_rule: dict[str, list[DCFinding]] = {}
    for f in findings:
        by_rule.setdefault(f.rule, []).append(f)
    for rule in sorted(by_rule, key=lambda r: (by_rule[r][0].level != "FAIL", r)):
        items = by_rule[rule]
        print(f"\n{items[0].level}  {rule}  ({len(items)})")
        for f in items[:12]:
            where = f"{f.file}:{f.line}" if f.file and f.line else (f.file or "-")
            print(f"  {where}  {f.message}")
        if len(items) > 12:
            print(f"  ... and {len(items) - 12} more")

    if stats["arbitrary_top"]:
        print("\nArbitrary values, most repeated first — each row is a token that should exist:")
        for value, n in stats["arbitrary_top"]:
            print(f"  {n:>4}x  {value}")

    print(f"\n{len(fails)} failures, {len(warns)} warnings.")
    if not fails:
        print("The site is built from its own vocabulary. Judgment is still a review question: "
              "design-floor.md 9 has the squint test, which no check replaces.")
    sys.exit(1 if fails else 0)


# ---------------------------------------------------------------- seo-check (publish contract)
# design-check asks whether the site was built from the vocabulary the token contract defines.
# This asks the second question: what the site publishes, and whether every link and index entry
# leads to a page that exists. Both read the same tree with the same helpers.
#
# Every rule below traces to a line already written in .clinerules/02-website.md or in the
# skill's references. Nothing new is decided at check time. In particular nothing here rules on
# what a page says or how many sections it carries: the site is the statement of record, so there
# is no document to hold it to.
#
#   - Every route is reachable, and is named in the sitemap and in llms.txt.
#   - No nav link, sitemap entry or llms.txt line points at a page that does not exist.
#   - No rendered sentence, in any surface, describes the company's own evidence, testing or
#     release status. The doctrine is positive ("assert what we decided"), and this reads the
#     other thing and reports it as a warning. It does not fail: the copy belongs to the founder,
#     and a concern that blocks a commit is a concern that overrules the person it serves.
#
# What the source holds ships. Which environment shows it is decided by deploying a branch there,
# never by a flag in the code, so nothing here reads a route's release status.
#
# Two modes. The static pass always runs and reads the tree. `--serve <url>` adds what only a
# running build can answer: the status code per route, the internal links that 404, the H1 count, the
# answer nugget, the section count against the specification, and the same phrase scan over real
# HTML. A rule that cannot be read from the tree prints as a warning in static mode, naming the
# command that settles it, rather than as a pass.


# Phrases that narrate our own status. Narrow on purpose: a wide list fails legitimate copy
# ("we do not sell to banks"), and a check that cries wolf is a check that gets routed around,
# which is worse than not running one. Every phrase here is one a reader meets only when a company
# describes itself from the inside.
SC_STATUS_PHRASES = (
    "pre-product", "pre-revenue", "not yet built", "not yet live", "not yet measured",
    "not yet tested", "not yet published", "not yet reviewed", "coming soon",
    "work in progress", "under construction", "to be determined",
    "no customer yet", "no customers yet", "we have no customer", "we do not have a customer",
    "still validating", "not available yet", "no production customer", "no third-party review",
    "remains unmeasured", "is unmeasured", "not built yet", "no measurements yet",
    "not measured yet", "not a measured result", "has not run", "has not published",
    "no completed third-party", "does not exist yet",
)
# Softer tells. Each is a word that can be ordinary English, so it warns rather than fails: on a
# marketing page it usually signals a status note, and usually is not always.
SC_STATUS_WORDS = (r"\bplanned\b(?![-_])", r"\bTBD\b", r"\bplaceholder\b(?![-_])",
                   r"\bnot implemented\b")

SC_IMPORT_RE = re.compile(r"""(?:^|\n)\s*import\s[^\n]*?from\s+["']([^"']+)["']""")
SC_LINK_RE = re.compile(r"""(?:href|path|to)\s*[:=]\s*["'](/[^"'#]*)["']""")
SC_PATH_LITERAL_RE = re.compile(r"""["'](/[^"'\s]*)["']""")
# A path named in a prose or markdown file, where it appears as a bare token or inside a URL
# rather than as a quoted string: llms.txt names its routes that way, and a quoted-literal scan
# reads none of them.
SC_LLMS_PATH_RE = re.compile(r"https?://[^\s)\]\"]+|(?<![\w/.:-])/[a-z0-9][\w./-]*", re.I)
SC_LLMS_PLANNED_RE = re.compile(r"(?im)^#{1,6}[ \t]*planned\b")
SC_TAG_RE = re.compile(r"<[^>]+>")
SC_SCRIPT_RE = re.compile(r"<script\b[^>]*>.*?</script>", re.S | re.I)
SC_STYLE_RE = re.compile(r"<style\b[^>]*>.*?</style>", re.S | re.I)
SC_H1_RE = re.compile(r"<h1[\s>]", re.I)
SC_H1_CLASS_RE = re.compile(r"<h1\b[^>]*\bclass=\"([^\"]*)\"", re.I)
SC_SIZE_CLASS_RE = re.compile(
    r"(?<![\w-])text-(?:xs|sm|base|lg|[2-9]?xl|\[[^\]]+\]|"
    + "|".join(re.escape(r) for r in DC_TYPE_ROLES) + r")(?![\w-])")
SC_HEADING_END_RE = re.compile(r"</h1>", re.I)
SC_PARA_RE = re.compile(r"<p[\s>][^>]*>(.*?)</p>", re.S | re.I)
SC_JSONLD_RE = re.compile(r'type=["\']application/ld\+json["\']', re.I)
SC_CANONICAL_RE = re.compile(r'rel=["\']canonical["\']', re.I)
SC_OG_RE = re.compile(r'property=["\']og:(?:title|description|image)["\']', re.I)
SC_HREF_RE = re.compile(r"""href=["'](/[^"'#?]*)["']""", re.I)


@dataclasses.dataclass
class SCFinding:
    level: str          # FAIL | WARN
    rule: str
    file: str
    line: int
    message: str


def _sc_strip_comments(text: str) -> str:
    """Comment text removed, line numbering preserved.

    A phrase scan that reads comments fails on the note explaining why a sentence was deleted,
    which is the most common way a check like this gets routed around. Newlines survive the
    removal, so a finding still points at the line a reader can open.
    """
    out: list[str] = []
    i, n, quote = 0, len(text), ""
    while i < n:
        ch = text[i]
        if quote:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 2
                continue
            if ch == quote:
                quote = ""
            i += 1
            continue
        if ch in "\"'`":
            quote = ch
        elif text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
            continue
        elif text.startswith("/*", i):
            j = text.find("*/", i)
            chunk = text[i:] if j < 0 else text[i:j]
            out.append("\n" * chunk.count("\n"))
            i = n if j < 0 else j + 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _sc_route_blocks(text: str) -> list[str]:
    """Every `{ ... }` object literal inside the route array, brace-balanced.

    A regex over a TS object breaks on the first nested brace or a `}` inside a string, and a
    dropped field reads as a route status nobody can trust. Strings, template literals and
    comments are tracked so a brace inside one does not move the depth.

    The array is located through its assignment rather than through the first `[` after the word
    `routes`, because a type annotation (`SiteRoute[]`) puts a bracket there and the scan would
    then end at the line it started on.
    """
    m = re.search(r"\broutes\b[^=\n]*=\s*\[", text)
    start = m.end() - 1 if m else -1
    if start < 0:
        return []
    blocks: list[str] = []
    buf: list[str] = []
    depth, i, n, quote = 0, start, len(text), ""
    while i < n:
        ch = text[i]
        if quote:
            buf.append(ch)
            if ch == "\\" and i + 1 < n:
                buf.append(text[i + 1])
                i += 2
                continue
            if ch == quote:
                quote = ""
        elif ch in "\"'`":
            quote = ch
            if depth > 0:
                buf.append(ch)
        elif text.startswith("//", i):
            j = text.find("\n", i)
            i = n if j < 0 else j
            continue
        elif ch == "{":
            depth += 1
            buf.append(ch)
        elif ch == "}":
            depth -= 1
            if depth <= 0:
                blocks.append("".join(buf))
                buf, depth = [], 0
            else:
                buf.append(ch)
        elif ch == "]" and depth == 0:
            break
        elif depth > 0:
            buf.append(ch)
        i += 1
    return blocks


def _sc_field(block: str, name: str) -> str:
    m = re.search(
        rf"""(?<![\w-]){name}\s*:\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`|([\w.@/-]+))""", block)
    if not m:
        return ""
    return next((g for g in m.groups() if g is not None), "")


def _sc_norm(route: str) -> str:
    route = route.strip()
    return route.rstrip("/") or "/"


def _sc_app_root(site: Path) -> Path | None:
    for cand in (site / "src" / "app", site / "app"):
        if cand.is_dir():
            return cand
    return None


SC_PAGE_NAMES = ("page.tsx", "page.ts", "page.jsx")


def _sc_static_files(site: Path, names: tuple[str, ...]) -> dict[str, Path]:
    """route -> file for every static route file under the app directory, route groups dropped.

    A file under a dynamic segment (`[id]`) is left out: it has no single URL, so it implements
    no route a manifest, sitemap or llms.txt line can name.
    """
    app = _sc_app_root(site)
    out: dict[str, Path] = {}
    if app is None:
        return out
    for name in names:
        for f in sorted(app.rglob(name)):
            parts = f.relative_to(app).parts[:-1]
            if any(p in SA_SKIP_DIRS or p.startswith("[") for p in parts):
                continue
            route = _sc_norm("/" + "/".join(p for p in parts if not p.startswith("(")))
            out.setdefault(route, f)
    return out


def _sc_page_file(site: Path, route: str) -> Path | None:
    """The file that answers a route: its page, or a route handler (`app/llms.txt/route.ts`),
    which implements a URL just as a page does."""
    route = _sc_norm(route)
    return (_sc_static_files(site, SC_PAGE_NAMES).get(route)
            or _sc_static_files(site, ("route.ts", "route.tsx", "route.js")).get(route))


def _sc_read_routes(site: Path) -> tuple[list[dict], Path | None, list[str]]:
    """(routes, manifest path, warnings). Every route is published.

    Reads the TS route manifest when the site has one, and falls back to the app directory so the
    check still works on a site with no manifest. A `status` or `built` field left over from the
    retired work-in-progress gate is not read, and gets one note so the clone can drop it.
    """
    warnings: list[str] = []
    # A site with no src/ keeps lib/ at its root. Searching only lib/ there, not the whole site,
    # keeps the walk out of node_modules.
    src = site / "src"
    scope = src if src.is_dir() else site / "lib"
    preferred = (src if src.is_dir() else site) / "lib" / "routes.ts"
    cands = [preferred] + [p for p in sorted(scope.rglob("routes.ts*")) if p != preferred]
    manifest: Path | None = None
    for cand in cands:
        if not cand.is_file():
            continue
        if any(part in SA_SKIP_DIRS for part in cand.relative_to(site).parts):
            continue
        manifest = cand
        break

    routes: list[dict] = []
    if manifest is not None:
        legacy = 0
        for block in _sc_route_blocks(_sc_strip_comments(_sa_read(manifest))):
            path = _sc_field(block, "path")
            if not path.startswith("/"):
                continue
            if _sc_field(block, "status") or _sc_field(block, "built"):
                legacy += 1
            routes.append({"path": _sc_norm(path), "label": _sc_field(block, "label"),
                           "serves": _sc_field(block, "serves")})
        if legacy:
            warnings.append(
                f"{legacy} route(s) still carry a `status` or `built` field. It is no longer "
                f"read: every route in the manifest is published, and an unfinished page stays "
                f"on a branch or a preview deployment. Drop the field")
    if not routes:
        routes = [{"path": r, "label": "", "serves": ""}
                  for r in sorted(_sc_static_files(site, SC_PAGE_NAMES))]
    return routes, manifest, warnings


def _sc_collect_links(site: Path) -> list[tuple[str, str, int]]:
    """(file, path, line) for every internal link in a header, nav, menu or footer module."""
    out: list[tuple[str, str, int]] = []
    src = site / "src" if (site / "src").is_dir() else site
    for p in sorted(src.rglob("*.tsx")):
        if any(part in SA_SKIP_DIRS for part in p.relative_to(site).parts):
            continue
        if not re.search(r"(header|nav|footer|menu)", p.name, re.I):
            continue
        text = _sc_strip_comments(_sa_read(p))
        for m in SC_LINK_RE.finditer(text):
            out.append((_sa_rel(site, p), m.group(1), _sa_line_of(text, m.start())))
    return out



def _sc_sitemap_paths(site: Path) -> tuple[list[str], Path | None]:
    for cand in (site / "src" / "app" / "sitemap.ts", site / "app" / "sitemap.ts"):
        if cand.is_file():
            text = _sc_strip_comments(_sa_read(cand))
            return [m.group(1) for m in SC_PATH_LITERAL_RE.finditer(text)], cand
    return [], None


def _sc_llms_files(site: Path) -> list[Path]:
    out: list[Path] = []
    for name in ("llms.txt", "llms-full.txt"):
        for cand in (site / "public" / name, site / name):
            if cand.is_file():
                out.append(cand)
    return out


def _sc_module_tree(site: Path, entry: Path) -> list[Path]:
    """The entry module and every relative import beneath it, so a section rendered by a child
    component still counts as a section of the page."""
    seen: set[Path] = set()
    stack = [entry]
    files: list[Path] = []
    while stack:
        p = stack.pop()
        if p in seen or not p.is_file():
            continue
        seen.add(p)
        files.append(p)
        for m in SC_IMPORT_RE.finditer(_sc_strip_comments(_sa_read(p))):
            spec = m.group(1)
            if spec.startswith("@/"):
                base = (site / "src" if (site / "src").is_dir() else site) / spec[2:]
            elif spec.startswith("~/"):
                base = site / spec[2:]
            elif spec.startswith("."):
                base = p.parent / spec
            else:
                continue
            for cand in (base.with_suffix(".tsx"), base.with_suffix(".ts"),
                         base / "index.tsx", base / "index.ts"):
                if cand.is_file():
                    stack.append(cand)
                    break
    return files


def _sc_visible_text(html_text: str) -> str:
    text = SC_SCRIPT_RE.sub(" ", html_text)
    text = SC_STYLE_RE.sub(" ", text)
    text = SC_TAG_RE.sub(" ", text)
    return html.unescape(re.sub(r"\s+", " ", text))


def _sc_internal_hrefs(html_text: str) -> list[str]:
    """Every internal link a rendered page carries, deduped and in order.

    Read from real HTML rather than from source because this is the one nav rule a conditional can
    hide from a static scan: a header that renders an item only in a preview build looks identical
    to one that always renders it until the page is served.
    """
    out: list[str] = []
    for m in SC_HREF_RE.finditer(html_text):
        path = _sc_norm(m.group(1))
        if path.startswith("/_next") or path in out:
            continue
        out.append(path)
    return out



def _sc_post_emphasis(text: str, rel: str, out: list[SCFinding]) -> None:
    """Hold a post's bold and pull quote to the budget in website-builder/references/blog.md.

    A warning, never a failure: the author decides what to stress. The check catches the two ways
    the emphasis pass goes wrong, a post left as one unbroken column and a post bolded so widely
    that nothing stands out, and the References list is left out of the count.
    """
    _, body, _ = parse_frontmatter(text)
    body = re.split(r"(?m)^##\s+References\s*$", body)[0]
    prose = [ln for ln in body.splitlines() if not ln.lstrip().startswith(("#", "!["))]
    words = len(" ".join(prose).replace("**", "").split())
    spans = re.findall(r"\*\*(.+?)\*\*", body, re.S)
    bold = sum(len(s.split()) for s in spans)
    quotes = len(re.findall(r"(?m)(?:\A|\n\s*\n)>", body))
    def warn(msg: str) -> None:
        out.append(SCFinding("WARN", "post-emphasis", rel, 0, msg))
    if words > 600 and not spans:
        warn(f"{words} words and no bold. Run the emphasis pass so a skimmer has a path through it")
    # The pass aims at a tenth; the warning sits at a fifth because an author's own emphasis runs
    # higher (the first post carried its LinkedIn bold at 17%) and that is the author's call.
    if words and bold > 0.2 * words:
        warn(f"bold covers {bold} of {words} words ({bold * 100 // words}%). Past a fifth, "
             f"nothing stands out")
    for span in spans:
        if len(span.split()) == 1:
            warn(f'"**{span}**" bolds one word. A span is a whole clause or sentence')
    if quotes > 1:
        warn(f"{quotes} blockquotes. A post carries one pull quote at most")


SC_POST_MEDIA_RE = re.compile(r'!\[([^\]]*)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)')
SC_POST_EMBED_RE = re.compile(r"(youtube\.com/watch\?v=|youtu\.be/|vimeo\.com/)")


def _sc_post_media(text: str, rel: str, site: Path, slug: str, out: list[SCFinding]) -> None:
    """Hold a post's media to "Media" in website-builder/references/blog.md.

    A local file that does not exist fails, because the page would ship a hole where the image
    was; the renderer fails the build on it too, and this says which file. The rest warn: media
    outside the post's own folder, a remote image (the renderer turns it into a link rather than
    hotlink an unoptimised file), an image inside a sentence (also rendered as a link), and an
    image with no alt text.
    """
    _, body, _ = parse_frontmatter(text)
    for line in body.splitlines():
        for m in SC_POST_MEDIA_RE.finditer(line):
            alt, src = m.group(1).strip(), m.group(2)
            def warn(msg: str) -> None:
                out.append(SCFinding("WARN", "post-media", rel, 0, f"{src}: {msg}"))
            if SC_POST_EMBED_RE.search(src):
                kind = "player"
            elif src.startswith("/"):
                kind = "file"
                if not (site / "public" / src.lstrip("/")).is_file():
                    out.append(SCFinding("FAIL", "post-media-missing", rel, 0,
                                         f"{src} is not in public/, so the post would ship without it"))
                elif not src.startswith(f"/blog/{slug}/"):
                    warn(f"lives outside /blog/{slug}/, the post's own media folder")
            else:
                kind = "remote"
                warn("a remote image renders as a link. Save it under "
                     f"public/blog/{slug}/ so the optimiser can serve it")
            if line.strip() != m.group(0) and kind != "remote":
                warn("sits inside a sentence and renders as a link. Give it a line of its own")
            if not alt and kind != "player":
                warn("has no alt text. Say what it shows for a reader who cannot see it")


def _sc_scan_phrases(text: str, rel: str, out: list[SCFinding]) -> None:
    """Flag every sentence that reports the company's own status, and the softer tells with it.

    A warning rather than a failure since 2026-09-14. The doctrine has not changed: the site
    asserts what we decided, and a sentence about our own evidence, testing or release status is
    usually a note left over from an internal document. What changed is who decides. The founder
    owns the copy, so a check that refuses a commit over a sentence is a check that overrules the
    person it exists to serve. It reports the concern and stands aside.
    """
    low = text.lower()
    for phrase in SC_STATUS_PHRASES:
        start = 0
        while True:
            idx = low.find(phrase, start)
            if idx < 0:
                break
            out.append(SCFinding(
                "WARN", "status-sentence", rel, _sa_line_of(text, idx),
                f'"{phrase}" narrates our own status. The site asserts what we decided, so check '
                f"whether a reader needs this sentence, then keep it or cut it as you see fit"))
            start = idx + len(phrase)
    for pattern in SC_STATUS_WORDS:
        m = re.search(pattern, text)
        if m:
            out.append(SCFinding(
                "WARN", "status-word", rel, _sa_line_of(text, m.start()),
                f'"{m.group(0)}" reads as a status note to a buyer. Keep it only where a reader '
                f"would take it as copy rather than as a report"))


def _sc_run_static(site: Path) -> tuple[list[SCFinding], dict]:
    out: list[SCFinding] = []
    routes, manifest, manifest_warnings = _sc_read_routes(site)

    for w in manifest_warnings:
        out.append(SCFinding("WARN", "route-manifest", _sa_rel(site, manifest) if manifest else "",
                             0, w))

    by_path = {r["path"]: r for r in _blog_routes(site, routes)}
    for rel, path, line in _sc_collect_links(site):
        target = by_path.get(_sc_norm(path))
        if target is None and _sc_page_file(site, path) is None:
            out.append(SCFinding("WARN", "nav-target-unknown", rel, line,
                                 f"{path} is linked but no route or page implements it"))

    sitemap_paths, sitemap_file = _sc_sitemap_paths(site)
    if sitemap_file is None:
        out.append(SCFinding("WARN", "sitemap-missing", "", 0,
                             "no app/sitemap.ts: the site ships no sitemap, which is GEO baseline "
                             "debt rather than a publish defect"))
    else:
        rel = _sa_rel(site, sitemap_file)
        for path in sitemap_paths:
            target = by_path.get(_sc_norm(path))
            if target is None and _sc_page_file(site, path) is None:
                out.append(SCFinding("WARN", "sitemap-unknown", rel, 0,
                                     f"{path} is listed in the sitemap and no page implements it"))

    llms = _sc_llms_files(site)
    if not llms and _sc_page_file(site, "/llms.txt") is None:
        out.append(SCFinding("WARN", "llms-missing", "", 0,
                             "no public/llms.txt: the answer engines get no table of contents"))
    for p in llms:
        rel = _sa_rel(site, p)
        text = _sa_read(p)
        _sc_scan_phrases(text, rel, out)
        if SC_LLMS_PLANNED_RE.search(text):
            out.append(SCFinding("FAIL", "llms-status", rel, 0,
                                 f"{p.name} carries a section that lists pages by when they "
                                 f"ship. An engine reads that as the company describing its own "
                                 f"roadmap; list the pages that are live and nothing else"))
        for m in SC_LLMS_PATH_RE.finditer(text):
            path = _sc_norm(urlparse(m.group(0).rstrip(".,;:")).path)
            if not path.startswith("/"):
                continue
            target = by_path.get(path)
            if target is None and _sc_page_file(site, path) is None:
                out.append(SCFinding("WARN", "llms-unknown", rel, _sa_line_of(text, m.start()),
                                     f"{path} is named in {p.name} and no page implements it"))

    stats = {"routes": len(routes),
             "manifest": _sa_rel(site, manifest) if manifest else "none"}
    _sc_scan_pages(site, routes, out)
    return out, stats


def _sc_strategy_buyers(strategy_md: Path) -> set[str] | None:
    """The buyer ids strategy.md's Buyers section holds: the slug of each `###` heading under
    it, less the queries table. None when there is no strategy.md or no Buyers section."""
    if not strategy_md.is_file():
        return None
    text = find_section(strip_frontmatter(strategy_md.read_text(encoding="utf-8")), "Buyers")
    if text is None:
        return None
    return {heading_slug(ln[4:]) for ln in text.splitlines()
            if ln.startswith("### ") and "queries" not in ln.lower()}


def _sc_check_serves(site: Path, strategy_md: Path, out: list[SCFinding]) -> None:
    """Each route names who it serves: `company`, or a buyer strategy.md §8 holds. A warning and
    never a failure: a page serving no one is a planning gap, not a defect a visitor meets."""
    buyers = _sc_strategy_buyers(strategy_md)
    if buyers is None:
        return
    routes, manifest, _ = _sc_read_routes(site)
    if manifest is None:
        return
    rel = _sa_rel(site, manifest)
    for r in routes:
        serves = r.get("serves", "")
        if not serves:
            out.append(SCFinding("WARN", "route-serves", rel, 0,
                                 f"{r['path']} names no `serves`: give it `company` or a buyer "
                                 f"id from company.md's Buyers section"))
        elif serves != "company" and serves not in buyers:
            out.append(SCFinding("WARN", "route-serves", rel, 0,
                                 f"{r['path']} serves `{serves}`, which company.md's Buyers section does not "
                                 f"hold (it holds: {', '.join(sorted(buyers)) or 'none'})"))



BLOG_ROUTE = "/blog"
BLOG_MD_IMAGE_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
BLOG_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]*\)")


def _blog_posts(site: Path) -> list[dict]:
    """The posts in `content/blog/*.md`, newest first (website-builder/references/blog.md).

    A post is data, not a route: the manifest names `/blog` once and a dynamic segment serves every
    post, so neither the route list nor the module-tree scans would see one. This is how they do.
    Nothing here decides visibility. A file in the directory is a published post.
    """
    root = site / "content" / "blog"
    if not root.is_dir():
        return []
    posts: list[dict] = []
    for p in sorted(root.glob("*.md")):
        fm, body, _ = parse_frontmatter(_sa_read(p))
        paras: list[str] = []
        for chunk in re.split(r"\n\s*\n", body):
            text = BLOG_MD_LINK_RE.sub(r"\1", BLOG_MD_IMAGE_RE.sub("", chunk))
            text = " ".join(text.replace("**", "").replace("*", "").split()).lstrip("#> ").strip()
            if text and not text.startswith(("|", "```", "<")):
                paras.append(text)
        posts.append({"slug": p.stem, "file": p, "path": f"{BLOG_ROUTE}/{p.stem}",
                      "title": str(fm.get("title", "")).strip(),
                      "subtitle": str(fm.get("subtitle", "")).strip(),
                      "published": str(fm.get("published", "")),
                      "body": paras})
    posts.sort(key=lambda post: post["published"], reverse=True)
    return posts


def _blog_routes(site: Path, routes: list[dict]) -> list[dict]:
    """The manifest's routes plus one per post, when the manifest carries the blog."""
    if not any(r["path"] == BLOG_ROUTE for r in routes):
        return routes
    return routes + [{"path": post["path"], "label": post["title"], "serves": ""}
                     for post in _blog_posts(site)]


def _sc_scan_pages(site: Path, routes: list[dict], out: list[SCFinding]) -> None:
    """Per-route source scan: a manifest route with no page, and the status sentences.

    Driven by the app directory rather than by the manifest, so a page the manifest never names
    (the legal pages are the usual ones) is still held to the phrase rule. Every page is
    reachable, so every page is published and every page is held to it.
    """
    for route in routes:
        if _sc_page_file(site, route["path"]) is None:
            out.append(SCFinding("FAIL", "page-absent", "", 0,
                                 f"{route['path']} is in the route manifest and no page.tsx "
                                 f"implements it"))
    app = _sc_app_root(site)
    for page in sorted(app.rglob("page.tsx")) if app else []:
        for p in _sc_module_tree(site, page):
            _sc_scan_phrases(_sc_strip_comments(_sa_read(p)), _sa_rel(site, p), out)
    for post in _blog_posts(site):
        _sc_scan_phrases(_sa_read(post["file"]), _sa_rel(site, post["file"]), out)
        _sc_post_emphasis(_sa_read(post["file"]), _sa_rel(site, post["file"]), out)
        _sc_post_media(_sa_read(post["file"]), _sa_rel(site, post["file"]), site,
                       Path(post["file"]).stem, out)



def _sc_run_serve(base: str, routes: list[dict], out: list[SCFinding]) -> dict:
    """What only a running build answers: every route answers 200, no internal link 404s, and
    the GEO baseline read from real HTML rather than from intent.
    """
    base = base.rstrip("/")
    stats = {"served": 0, "ok": 0, "links_probed": 0}
    probed: dict[str, int] = {}
    with httpx.Client(timeout=20, follow_redirects=True,
                      headers={"user-agent": "gtm.py seo-check"}) as c:
        for route in routes:
            url = base + route["path"]
            try:
                r = c.get(url)
            except Exception as e:  # noqa: BLE001 — a dead server is a finding, not a crash
                out.append(SCFinding("FAIL", "serve-unreachable", "", 0, f"{url}: {e}"))
                continue
            stats["served"] += 1
            if r.status_code != 200:
                out.append(SCFinding("FAIL", "route-not-200", "", 0,
                                     f"{route['path']} answered {r.status_code}"))
                continue
            stats["ok"] += 1
            _sc_scan_served(route, url, r.text, out)
            for href in _sc_internal_hrefs(r.text):
                if href not in probed:
                    try:
                        probed[href] = c.get(base + href).status_code
                    except Exception:  # noqa: BLE001
                        probed[href] = 0
                    stats["links_probed"] += 1
                if probed[href] == 404:
                    out.append(SCFinding("FAIL", "nav-link-404", url, 0,
                                         f"a link on this page points at {href}, which 404s in "
                                         f"this build"))
    return stats


def _sc_scan_served(route: dict, url: str, html_text: str, out: list[SCFinding]) -> None:
    _sc_scan_phrases(_sc_visible_text(html_text), url, out)
    heads = SC_H1_RE.findall(html_text)
    # The h1 is the one element every page has and the one a lost size shows on worst. A class
    # merger that does not know the contract's type roles deletes text-display beside
    # text-ink-primary, and the build, lint and design-check stay clean (2026-11).
    h1 = SC_H1_CLASS_RE.search(html_text)
    if h1 is not None and "text-" in h1.group(1) and not SC_SIZE_CLASS_RE.search(h1.group(1)):
        out.append(SCFinding("WARN", "h1-unsized", url, 0,
                             f"{route['path']}: the rendered h1 has text classes and no size "
                             f"among them. A class merger probably deleted it, and the headline "
                             f"shows at body size"))
    if len(heads) != 1:
        out.append(SCFinding("FAIL", "h1-count", "", 0,
                             f"{route['path']} renders {len(heads)} h1 elements; a page answers "
                             f"one question"))
    end = SC_HEADING_END_RE.search(html_text)
    if not end:
        return
    para = SC_PARA_RE.search(html_text, end.end())
    if not para:
        out.append(SCFinding("WARN", "answer-nugget", "", 0,
                             f"{route['path']}: no paragraph follows the H1, so an answer engine "
                             f"has nothing to lift"))
    else:
        words = len(_sc_visible_text(para.group(1)).split())
        if words < 25 or words > 120:
            out.append(SCFinding("WARN", "answer-nugget", "", 0,
                                 f"{route['path']}: the paragraph after the H1 is {words} words. "
                                 f"The quotable answer is roughly 40-60"))
    for rule, pattern, msg in (
            ("jsonld", SC_JSONLD_RE, "no application/ld+json"),
            ("canonical", SC_CANONICAL_RE, "no rel=canonical link"),
            ("opengraph", SC_OG_RE, "no OpenGraph title/description/image")):
        if not pattern.search(html_text):
            out.append(SCFinding("WARN", rule, url, 0, f"{route['path']}: {msg}"))



_SC_STEALTH_ROBOTS_RE = re.compile(
    r"user-agent:\s*\*\s*\n\s*disallow:\s*/\s*$", re.I | re.M)


def _sc_serve_index(site: Path, base: str, routes: list[dict], out: list[SCFinding]) -> None:
    """The three index surfaces, fetched rather than read from source."""
    manifest_paths = {r["path"] for r in routes}
    responses: dict[str, httpx.Response] = {}
    with httpx.Client(timeout=20, follow_redirects=True,
                      headers={"user-agent": "gtm.py seo-check"}) as c:
        for path, label in (("/sitemap.xml", "sitemap"), ("/llms.txt", "llms.txt"),
                            ("/robots.txt", "robots.txt")):
            try:
                r = c.get(base + path)
            except Exception as e:  # noqa: BLE001
                out.append(SCFinding("WARN", f"{label}-unreachable", "", 0, f"{path}: {e}"))
                continue
            if r.status_code != 200:
                out.append(SCFinding("WARN", f"{label}-unreachable", "", 0,
                                     f"{path} answered {r.status_code}"))
                continue
            responses[label] = r

    # Stealth (strategy.md, CRAWL_BLOCK): robots.txt disallowing everything
    # for `*` is the site declaring, on purpose, that it wants no crawler
    # served an index. An empty sitemap and a stubbed llms.txt are then the
    # correct state, not a defect, so the checks below stand down rather
    # than failing a gate the site is deliberately not trying to pass.
    stealth = bool(responses.get("robots.txt")
                   and _SC_STEALTH_ROBOTS_RE.search(responses["robots.txt"].text))
    if stealth:
        out.append(SCFinding("WARN", "stealth-crawl-block", "/robots.txt", 0,
                             "robots.txt disallows every crawler: sitemap and llms.txt content "
                             "checks are skipped rather than failing a deliberate stealth block"))

    if "sitemap" in responses:
        r = responses["sitemap"]
        listed = {_sc_norm(urlparse(u).path) for u in
                  re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", r.text)}
        for route in routes:
            if not stealth and route["path"] not in listed:
                out.append(SCFinding("FAIL", "sitemap-missing-route", "/sitemap.xml", 0,
                                     f"{route['path']} is a route and absent from the served "
                                     f"sitemap"))
        for extra in sorted(listed - manifest_paths):
            if extra.startswith("/_next") or extra in ("/robots.txt", "/sitemap.xml"):
                continue
            if _sc_page_file(site, extra) is not None:
                continue
            out.append(SCFinding("WARN", "sitemap-unknown", "/sitemap.xml", 0,
                                 f"{extra} is served in the sitemap and is not a route the "
                                 f"manifest names"))

    if "llms.txt" in responses and not stealth:
        _sc_scan_phrases(_sc_visible_text(responses["llms.txt"].text), "/llms.txt", out)



def cmd_seo_check(args, paths: Paths) -> None:
    site = paths.root / (args.site or "website")
    if not site.is_dir():
        die(f"no site at {_sa_site_label(paths.root, site)} — nothing to check")

    findings, stats = _sc_run_static(site)
    _sc_check_serves(site, strategy_doc(paths.root), findings)
    served = None
    if args.serve:
        routes, _, _ = _sc_read_routes(site)
        routes = _blog_routes(site, routes)
        served = _sc_run_serve(args.serve, routes, findings)
        _sc_serve_index(site, args.serve.rstrip("/"), routes, findings)

    fails = [f for f in findings if f.level == "FAIL"]
    warns = [f for f in findings if f.level == "WARN"]

    if args.json:
        print(json.dumps({"stats": stats, "served": served,
                          "findings": [dataclasses.asdict(f) for f in findings]}, indent=2))
        sys.exit(1 if fails else 0)

    print(f"# SEO check — {site.name}\n")
    repo = site_repo(paths)
    if repo and _site_is_default(paths, args.site):
        print(f"Report only: the site is managed in {repo}, so any fix is made there.\n")
    print(f"Routes: {stats['routes']}  ·  manifest: {stats['manifest']}")
    if served:
        print(f"Served: {served['served']} routes fetched  ·  {served['ok']} answered 200  ·  "
              f"{served['links_probed']} internal links probed")
    else:
        print("Rendered rules not checked (no --serve): the status code per route, internal "
              "links that 404, H1 counts, the answer nugget, the served sitemap, and the phrase scan "
              "over real HTML.\n  Add --serve http://localhost:3000 against a running build.")

    by_rule: dict[str, list[SCFinding]] = {}
    for f in findings:
        by_rule.setdefault(f.rule, []).append(f)
    for rule in sorted(by_rule, key=lambda r: (by_rule[r][0].level != "FAIL", r)):
        items = by_rule[rule]
        print(f"\n{items[0].level}  {rule}  ({len(items)})")
        for f in items[:12]:
            where = f"{f.file}:{f.line}" if f.file and f.line else (f.file or "-")
            print(f"  {where}  {f.message}")
        if len(items) > 12:
            print(f"  ... and {len(items) - 12} more")

    print(f"\n{len(fails)} failures, {len(warns)} warnings.")
    if not fails:
        print("The publish contract holds: every route carries its index entries, no link leads "
              "to a missing page, and no rendered sentence reports on us.")
    sys.exit(1 if fails else 0)

# ---------------------------------------------------------------- site-audit (any live domain)
#
# seo-check stands to what this repo's own source publishes and reads the route manifest to do
# it, so it reaches nothing on a site whose source lives elsewhere. site-audit asks the same
# questions of the live site, by domain, from what any visitor or crawler can fetch: the sitemap,
# robots.txt and the served HTML. It never reads website/ and never writes there, so it runs the
# same way on a site built here and on one a company manages in its own repository.
#
# The page checks reuse seo-check's served rules (_sc_scan_served) so the two never drift, and add
# what only a live fetch can answer: whether the answer engines' crawlers are let in, which schema
# types each page declares, whether the trust pages a new domain is judged on exist, and which
# generated pages say almost nothing their siblings do not. The thresholds and the evidence behind
# each rule are .cline/skills/web-measure/references/seo-rules.md.

SA_UA = "Mozilla/5.0 (compatible; gtm-site-audit/1.0; +https://github.com/) audit-bot"

# Answer-engine crawlers, fetched as themselves. A spoofed user agent is not the real crawler: a
# CDN that verifies crawler IPs may answer the real one differently, so a block here is a finding
# to confirm in the CDN's bot settings, and a 200 is not proof the real crawler gets through.
SA_AI_AGENTS = {
    "GPTBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; "
              "+https://openai.com/gptbot)",
    "OAI-SearchBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; "
                     "OAI-SearchBot/1.0; +https://openai.com/searchbot)",
    "ClaudeBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; "
                 "+claudebot@anthropic.com)",
    "PerplexityBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; "
                     "PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
}
# robots.txt tokens read. A search crawler blocked is a failure; an AI token blocked is a choice
# the company may have made on purpose, so it warns and names what the token controls.
SA_SEARCH_TOKENS = ("googlebot", "bingbot")
SA_AI_TOKENS = {
    "gptbot": "OpenAI model training",
    "oai-searchbot": "ChatGPT search results",
    "chatgpt-user": "pages a ChatGPT user asks for",
    "claudebot": "Anthropic model training",
    "claude-searchbot": "Claude search results",
    "perplexitybot": "Perplexity search results",
    "google-extended": "Gemini training and grounding (not Google Search or AI Overviews)",
}
SA_BLOG_SEGMENTS = {"blog", "posts", "articles", "news", "insights", "journal"}
SA_ARTICLE_TYPES = {"Article", "BlogPosting", "NewsArticle", "TechArticle"}
SA_TRUST = {
    "about": ("about", "who we are", "team", "our story"),
    "contact or legal": ("contact", "legal", "imprint", "impressum", "terms", "company"),
    "privacy": ("privacy",),
}
# Thin and near-duplicate thresholds (seo-rules.md, "Generated pages"). Constants, not flags, so
# a run cannot quietly loosen them.
SA_SHINGLE = 5
SA_TEMPLATE_SHARE = 0.8      # a shingle on more than this share of a group's pages is template
SA_GROUP_MIN = 5             # a group smaller than this is not a template family
SA_THIN_MEDIAN = 150         # median unique words per page in a group below this warns
SA_THIN_PAGE = 50            # a single page with fewer unique words than this is named
SA_DUP_JACCARD = 0.8         # two pages sharing more than this of their unique text warn
SA_CANNIBAL_DAYS = 28

SA_LDJSON_RE = re.compile(
    r"<script\b[^>]*type=[\"']application/ld\+json[\"'][^>]*>(.*?)</script>", re.S | re.I)
# Lookaheads keep these independent of attribute order: Webflow, for one, writes content= first.
SA_META_ROBOTS_RE = re.compile(
    r"<meta\b(?=[^>]*name=[\"'](?:robots|googlebot)[\"'])[^>]*content=[\"']([^\"']*)[\"']", re.I)
SA_TITLE_RE = re.compile(r"<title\b[^>]*>(.*?)</title>", re.S | re.I)
SA_DESC_RE = re.compile(
    r"<meta\b(?=[^>]*name=[\"']description[\"'])[^>]*content=[\"']([^\"']*)", re.I)
SA_CANON_HREF_RE = re.compile(
    r"<link\b(?=[^>]*rel=[\"']canonical[\"'])[^>]*href=[\"']([^\"']+)[\"']", re.I)
SA_AUTHOR_META_RE = re.compile(r"<meta\b[^>]*name=[\"']author[\"']|rel=[\"']author[\"']", re.I)


def _sa_site_dir(paths: Paths, domain: str) -> Path:
    return paths.out / "site-ops" / domain


def _sa_origin(paths: Paths, domain: str) -> str:
    cfg = _sa_site_dir(paths, domain) / "site.json"
    if cfg.exists():
        try:
            origin = json.loads(cfg.read_text()).get("origin")
            if origin:
                return origin.rstrip("/")
        except Exception:  # noqa: BLE001
            pass
    return f"https://{domain}"


def _sa_sitemap_urls(paths: Paths, domain: str, origin: str, sitemap: str | None
                     ) -> tuple[dict[str, str], str]:
    """{url: lastmod} and where the list came from. site-ops' snapshot first: it is already on disk."""
    if not sitemap:
        snaps = sorted((_sa_site_dir(paths, domain) / "data" / "sitemap").glob("*.json"))
        if snaps:
            try:
                data = json.loads(snaps[-1].read_text())
                if isinstance(data, dict) and data:
                    return {u: str(v or "") for u, v in data.items()}, f"site-ops {snaps[-1].name}"
            except Exception:  # noqa: BLE001
                pass
    start = sitemap or origin + "/sitemap.xml"
    out: dict[str, str] = {}
    queue, seen = [start], set()
    with httpx.Client(timeout=TIMEOUT, follow_redirects=True, headers={"user-agent": SA_UA}) as c:
        if not sitemap:
            # A sitemap robots.txt declares beats a guessed path; /sitemap.xml stays the fallback.
            try:
                rr = c.get(origin + "/robots.txt")
                declared = re.findall(r"(?im)^\s*sitemap:\s*(\S+)", rr.text) if rr.status_code == 200 else []
            except Exception:  # noqa: BLE001
                declared = []
            if declared:
                queue = declared
                start = declared[0] if len(declared) == 1 else f"robots.txt ({len(declared)} sitemaps)"
        while queue and len(seen) < 20:
            sm = queue.pop(0)
            if sm in seen:
                continue
            seen.add(sm)
            try:
                r = c.get(sm)
            except Exception as e:  # noqa: BLE001
                eprint(f"site-audit: {sm}: {e}")
                continue
            if r.status_code != 200:
                eprint(f"site-audit: {sm} answered {r.status_code}")
                continue
            if "<sitemapindex" in r.text:
                queue += re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", r.text)
                continue
            for block in re.findall(r"<url>(.*?)</url>", r.text, re.S):
                loc = re.search(r"<loc>\s*([^<\s]+)\s*</loc>", block)
                mod = re.search(r"<lastmod>\s*([^<\s]+)\s*</lastmod>", block)
                if loc:
                    out[loc.group(1)] = mod.group(1) if mod else ""
    return out, start


def _sa_fetch(c: httpx.Client, url: str, cache_dir: Path) -> tuple[int, str, bool]:
    """(status, html, from_cache). A conditional request, so an unchanged page costs one 304."""
    f = cache_dir / f"{cache_key(url)}.json"
    cached = None
    if f.exists():
        try:
            cached = json.loads(f.read_text())
        except Exception:  # noqa: BLE001
            cached = None
    headers = {}
    if cached:
        if cached.get("etag"):
            headers["if-none-match"] = cached["etag"]
        if cached.get("last_modified"):
            headers["if-modified-since"] = cached["last_modified"]
    try:
        r = c.get(url, headers=headers)
    except Exception:  # noqa: BLE001
        return 0, "", False
    if r.status_code == 304 and cached:
        return 200, cached.get("html", ""), True
    if r.status_code == 200 and "html" in r.headers.get("content-type", "html"):
        f.write_text(json.dumps({"url": url, "fetched_at": now_iso(), "etag": r.headers.get("etag"),
                                 "last_modified": r.headers.get("last-modified"),
                                 "html": r.text}))
        return 200, r.text, False
    return r.status_code, "", False


def _sa_robots_groups(text: str) -> list[tuple[list[str], list[tuple[str, str]]]]:
    groups: list[tuple[list[str], list[tuple[str, str]]]] = []
    agents: list[str] = []
    rules: list[tuple[str, str]] = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, val = (s.strip() for s in line.split(":", 1))
        key = key.lower()
        if key == "user-agent":
            if rules:
                groups.append((agents, rules))
                agents, rules = [], []
            agents.append(val.lower())
        elif key in ("allow", "disallow") and agents:
            rules.append((key, val))
    if agents:
        groups.append((agents, rules))
    return groups


def _sa_robots_blocks_all(groups, token: str) -> bool | None:
    """True when the group that governs `token` disallows the whole site; None if no group does."""
    named = [g for g in groups if token in g[0]]
    chosen = named or [g for g in groups if "*" in g[0]]
    if not chosen:
        return None
    rules = [r for g in chosen for r in g[1]]
    return any(k == "disallow" and v == "/" for k, v in rules) and \
        not any(k == "allow" and v == "/" for k, v in rules)


def _sa_ld_nodes(html_text: str, url: str, out: list[SCFinding]) -> list[dict]:
    nodes: list[dict] = []

    def walk(x):
        if isinstance(x, dict):
            nodes.append(x)
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)

    for block in SA_LDJSON_RE.findall(html_text):
        try:
            walk(json.loads(html.unescape(block.strip())))
        except Exception as e:  # noqa: BLE001
            out.append(SCFinding("FAIL", "jsonld-unparseable", url, 0,
                                 f"a JSON-LD block does not parse ({str(e)[:60]}), so every "
                                 f"engine ignores it"))
    return nodes


def _sa_types(nodes: list[dict]) -> set[str]:
    types: set[str] = set()
    for n in nodes:
        t = n.get("@type")
        for v in (t if isinstance(t, list) else [t]):
            if isinstance(v, str):
                types.add(v.rsplit("/", 1)[-1])
    return types


def _sa_author_ok(nodes: list[dict]) -> bool:
    """An Article whose author resolves to a Person carrying sameAs."""
    by_id = {n["@id"]: n for n in nodes if isinstance(n.get("@id"), str)}
    for n in nodes:
        if not (_sa_types([n]) & SA_ARTICLE_TYPES):
            continue
        authors = n.get("author")
        for a in (authors if isinstance(authors, list) else [authors]):
            if isinstance(a, dict) and "@id" in a and len(a) <= 2:
                a = by_id.get(a["@id"], a)
            if isinstance(a, dict) and "Person" in _sa_types([a]) and a.get("sameAs"):
                return True
    return False


def _sa_main_words(html_text: str) -> list[str]:
    tree = HTMLParser(html_text)
    node = tree.css_first("main") or tree.body
    if node is None:
        return []
    for n in node.css("script, style, nav, header, footer, noscript"):
        n.decompose()
    return re.findall(r"[a-z0-9][a-z0-9'-]*", node.text(separator=" ").lower())


def _sa_shingles(words: list[str]) -> list[int]:
    k = SA_SHINGLE
    return [hash(" ".join(words[i:i + k])) for i in range(max(0, len(words) - k + 1))]


def _sa_generated_pages(pages: dict[str, str], out: list[SCFinding]) -> list[dict]:
    """Thin and near-duplicate pages within each template family (first path segment)."""
    groups: dict[str, list[str]] = {}
    for url in pages:
        segs = [s for s in urlparse(url).path.split("/") if s]
        if len(segs) >= 2:
            groups.setdefault(segs[0], []).append(url)
    report = []
    for seg, urls in sorted(groups.items()):
        if len(urls) < SA_GROUP_MIN:
            continue
        sh = {u: _sa_shingles(_sa_main_words(pages[u])) for u in urls}
        df: dict[int, int] = {}
        for s in sh.values():
            for x in set(s):
                df[x] = df.get(x, 0) + 1
        cut = SA_TEMPLATE_SHARE * len(urls)
        uniq = {u: [x for x in s if df[x] <= cut] for u, s in sh.items()}
        counts = sorted(len(v) for v in uniq.values())
        median = counts[len(counts) // 2]
        thin = sorted((len(v), u) for u, v in uniq.items() if len(v) < SA_THIN_PAGE)
        sets = {u: set(v) for u, v in uniq.items() if len(v) >= 20}
        keys = sorted(sets)
        pairs = []
        for i, a in enumerate(keys):
            for b in keys[i + 1:]:
                inter = len(sets[a] & sets[b])
                if inter:
                    j = inter / len(sets[a] | sets[b])
                    if j > SA_DUP_JACCARD:
                        pairs.append((round(j, 2), a, b))
        pairs.sort(reverse=True)
        report.append({"group": f"/{seg}/*", "pages": len(urls), "median_unique_words": median,
                       "thin_pages": [u for _, u in thin], "near_duplicates": pairs[:20]})
        if median < SA_THIN_MEDIAN:
            out.append(SCFinding("WARN", "thin-group", f"/{seg}/*", 0,
                                 f"{len(urls)} pages, median {median} unique words after the "
                                 f"template is removed. A family this thin reads as doorway or "
                                 f"scaled content: add what only this page knows"))
        for n, u in thin[:5]:
            out.append(SCFinding("WARN", "thin-page", u, 0, f"{n} unique words beyond the template"))
        for j, a, b in pairs[:5]:
            out.append(SCFinding("WARN", "near-duplicate", a, 0,
                                 f"shares {int(j * 100)}% of its unique text with {b}"))
    return report


def _sa_cannibal(paths: Paths, domain: str) -> list[dict]:
    """Queries where two or more of our URLs drew impressions in the last 28 days (site-ops GSC)."""
    d = _sa_site_dir(paths, domain) / "data" / "gsc"
    since = (date.today() - timedelta(days=SA_CANNIBAL_DAYS)).isoformat()
    agg: dict[str, dict[str, list[float]]] = {}
    for f in sorted(d.glob("*.json")) if d.is_dir() else []:
        if f.stem < since:
            continue
        try:
            rows = json.loads(f.read_text()).get("rows", [])
        except Exception:  # noqa: BLE001
            continue
        for r in rows:
            q, p, imp = r.get("query"), r.get("page"), r.get("impressions", 0) or 0
            if not q or not p or not imp:
                continue
            cell = agg.setdefault(q, {}).setdefault(p, [0.0, 0.0])
            cell[0] += imp
            cell[1] += imp * float(r.get("position") or 0)
    out = []
    for q, pages in agg.items():
        if len(pages) < 2:
            continue
        rows = sorted(({"page": p, "impressions": int(v[0]),
                        "position": round(v[1] / v[0], 1)} for p, v in pages.items()),
                      key=lambda x: -x["impressions"])
        out.append({"query": q, "impressions": sum(r["impressions"] for r in rows), "pages": rows})
    return sorted(out, key=lambda x: -x["impressions"])


def _sa_crawl_access(c: httpx.Client, origin: str, sample: str, robots: str | None,
                     out: list[SCFinding]) -> dict:
    seen: dict[str, dict[str, int]] = {}
    for name, ua in SA_AI_AGENTS.items():
        seen[name] = {}
        for url in dict.fromkeys([origin + "/", sample]):
            try:
                code = c.get(url, headers={"user-agent": ua}).status_code
            except Exception:  # noqa: BLE001
                code = 0
            seen[name][url] = code
            if code != 200:
                out.append(SCFinding("FAIL", "ai-crawler-blocked", url, 0,
                                     f"answers {code or 'no response'} to {name}'s user agent. "
                                     f"Check the CDN's bot rules: this was a spoofed agent, so the "
                                     f"real crawler may differ, but a block usually holds for both"))
    if robots is None:
        out.append(SCFinding("WARN", "robots-unreachable", "/robots.txt", 0,
                             "no robots.txt, so crawlers get no sitemap pointer from it"))
        return seen
    groups = _sa_robots_groups(robots)
    if _SC_STEALTH_ROBOTS_RE.search(robots):
        out.append(SCFinding("WARN", "stealth-crawl-block", "/robots.txt", 0,
                             "robots.txt disallows every crawler; correct only while the site is "
                             "deliberately unlisted"))
    for tok in SA_SEARCH_TOKENS:
        if _sa_robots_blocks_all(groups, tok):
            out.append(SCFinding("FAIL", "robots-blocks-search", "/robots.txt", 0,
                                 f"{tok} is disallowed from the whole site"))
    for tok, what in SA_AI_TOKENS.items():
        if _sa_robots_blocks_all(groups, tok):
            out.append(SCFinding("WARN", "robots-blocks-ai", "/robots.txt", 0,
                                 f"{tok} is disallowed; it controls {what}. Keep it only if that "
                                 f"was decided"))
    if not re.search(r"(?im)^\s*sitemap:\s*\S+", robots):
        out.append(SCFinding("WARN", "robots-no-sitemap", "/robots.txt", 0,
                             "robots.txt names no Sitemap: line"))
    return seen


def _sa_trust(home_html: str, origin: str, out: list[SCFinding]) -> dict:
    tree = HTMLParser(home_html)
    scope = tree.css_first("footer") or tree.body
    links = []
    for a in (scope.css("a[href]") if scope else []):
        href = a.attributes.get("href") or ""
        links.append((urlparse(urljoin(origin + "/", href)).path.lower(),
                      (a.text() or "").strip().lower()))
    found = {}
    for kind, words in SA_TRUST.items():
        hit = next((p for p, t in links if any(w in p or w in t for w in words)), None)
        found[kind] = hit
        if not hit:
            out.append(SCFinding("WARN", "trust-page-missing", "/", 0,
                                 f"no {kind} link in the home page {'footer' if tree.css_first('footer') else 'body'} "
                                 f"(looked for: {', '.join(words)}). It is the cheapest signal that a "
                                 f"real organisation stands behind the site"))
    return found


def cmd_site_audit(args, paths: Paths) -> None:
    if paths.spec_md.exists():
        f = parse_spec_md(paths.spec_md)
        paths.slug = f.slug
        spec_domain = domain_of(f.website or "")
    else:
        spec_domain = ""
    domain = (args.domain or spec_domain).replace("https://", "").replace("http://", "").strip("/")
    if not domain:
        die("no domain: pass --domain or set website: in company.md")
    origin = _sa_origin(paths, domain)
    sitemap, source = _sa_sitemap_urls(paths, domain, origin, args.sitemap)
    if not sitemap:
        die(f"no URLs from {source}: no site-ops snapshot, no sitemap in robots.txt, and {origin}/sitemap.xml gave none; pass --sitemap URL")
    urls = [u for u in sitemap if not re.search(r"\.(txt|xml|json|pdf|png|jpe?g|svg|webp)$", u)]
    if args.limit:
        urls = urls[:args.limit]

    out: list[SCFinding] = []
    cache_dir = paths.cache / "site-audit"
    cache_dir.mkdir(parents=True, exist_ok=True)
    pages: dict[str, str] = {}
    status: dict[str, int] = {}
    hits = 0
    with httpx.Client(timeout=TIMEOUT, follow_redirects=True, headers={"user-agent": SA_UA}) as c:
        with concurrent.futures.ThreadPoolExecutor(MAX_WORKERS) as ex:
            for url, (code, body, cached) in zip(urls, ex.map(
                    lambda u: _sa_fetch(c, u, cache_dir), urls)):
                status[url] = code
                hits += cached
                if code == 200 and body:
                    pages[url] = body
                else:
                    out.append(SCFinding("FAIL", "sitemap-url-not-200", url, 0,
                                         f"listed in the sitemap and answered {code or 'nothing'}"))
        try:
            rr = c.get(origin + "/robots.txt")
            robots = rr.text if rr.status_code == 200 else None
        except Exception:  # noqa: BLE001
            robots = None
        try:
            llms = c.get(origin + "/llms.txt").status_code == 200
        except Exception:  # noqa: BLE001
            llms = False
        sample = next((u for u in pages if urlparse(u).path.strip("/").count("/") >= 1),
                      next(iter(pages), origin + "/"))
        crawlers = _sa_crawl_access(c, origin, sample, robots, out)

        # Per-page rules: seo-check's served rules, then the live-only ones.
        titles: dict[str, list[str]] = {}
        no_crumbs: dict[str, int] = {}
        type_count: dict[str, int] = {}
        hrefs: set[str] = set()
        listed = {_sc_norm(urlparse(u).path) for u in sitemap}
        for url, body in pages.items():
            path = _sc_norm(urlparse(url).path)
            segs = [s for s in path.split("/") if s]
            _sc_scan_served({"path": path}, url, body, out)
            robots_meta = " ".join(SA_META_ROBOTS_RE.findall(body)).lower()
            if "noindex" in robots_meta:
                out.append(SCFinding("FAIL", "noindex-in-sitemap", url, 0,
                                     "the sitemap lists a page that tells engines not to index it"))
            if "nosnippet" in robots_meta or re.search(r"max-snippet\s*:\s*0\b", robots_meta):
                out.append(SCFinding("WARN", "snippet-blocked", url, 0,
                                     "nosnippet or max-snippet:0 keeps this page out of AI "
                                     "Overviews and AI Mode as well as snippets"))
            t = SA_TITLE_RE.search(body)
            title = html.unescape(re.sub(r"\s+", " ", t.group(1))).strip() if t else ""
            if not title:
                out.append(SCFinding("WARN", "title-missing", url, 0, "no <title>"))
            else:
                titles.setdefault(title, []).append(path)
            if not SA_DESC_RE.search(body):
                out.append(SCFinding("WARN", "description-missing", url, 0,
                                     "no meta description"))
            canon = SA_CANON_HREF_RE.search(body)
            if canon and _sc_norm(urlparse(urljoin(url, canon.group(1))).path) != path:
                out.append(SCFinding("WARN", "canonical-elsewhere", url, 0,
                                     f"canonical points at {canon.group(1)}, so this sitemap URL "
                                     f"asks not to be the one indexed"))
            nodes = _sa_ld_nodes(body, url, out)
            types = _sa_types(nodes)
            for ty in types:
                type_count[ty] = type_count.get(ty, 0) + 1
            if not segs and not types & {"Organization", "WebSite", "Corporation",
                                         "NGO", "ResearchProject"}:
                out.append(SCFinding("WARN", "schema-organization", url, 0,
                                     "the home page declares no Organization or WebSite"))
            if segs and segs[0] in SA_BLOG_SEGMENTS and len(segs) >= 2:
                if not types & SA_ARTICLE_TYPES:
                    out.append(SCFinding("WARN", "schema-article", url, 0,
                                         "a post with no Article or BlogPosting"))
                elif not _sa_author_ok(nodes):
                    out.append(SCFinding("WARN", "schema-author", url, 0,
                                         "the Article's author is not a Person with sameAs links"))
                if not SA_AUTHOR_META_RE.search(body) and not _sa_author_ok(nodes):
                    out.append(SCFinding("WARN", "author-missing", url, 0,
                                         "no named author a reader or crawler can find"))
            if len(segs) >= 2 and "BreadcrumbList" not in types:
                no_crumbs[segs[0]] = no_crumbs.get(segs[0], 0) + 1
            hrefs.update(_sc_internal_hrefs(body))
        if "FAQPage" in type_count:
            out.append(SCFinding("WARN", "faq-schema-info", "-", 0,
                                 f"{type_count['FAQPage']} pages declare FAQPage. Harmless, but "
                                 f"Google no longer shows FAQ rich results, so it is not a lever"))
        for seg, n in sorted(no_crumbs.items()):
            out.append(SCFinding("WARN", "schema-breadcrumb", f"/{seg}/*", 0,
                                 f"{n} pages under /{seg}/ declare no BreadcrumbList"))
        for title, ps in titles.items():
            if len(ps) > 1:
                out.append(SCFinding("WARN", "title-duplicate", ps[0], 0,
                                     f'"{title[:60]}" is the title of {len(ps)} pages '
                                     f"({', '.join(ps[1:4])}{'...' if len(ps) > 4 else ''})"))

        # Internal links to pages the sitemap does not list: probe them, at most fifty.
        probed = 0
        for href in sorted(hrefs - listed):
            if probed >= 50 or re.search(r"\.(txt|md|xml|json|pdf|png|jpe?g|svg|webp|ico)$",
                                         href):
                continue
            probed += 1
            try:
                code = c.get(origin + href).status_code
            except Exception:  # noqa: BLE001
                code = 0
            if code == 404:
                out.append(SCFinding("FAIL", "link-404", href, 0,
                                     "an internal link on the site leads to a page that 404s"))
            elif code == 200:
                out.append(SCFinding("WARN", "linked-not-in-sitemap", href, 0,
                                     "linked from the site and absent from the sitemap"))

        home = pages.get(origin + "/") or pages.get(origin) or next(
            (b for u, b in pages.items() if not urlparse(u).path.strip("/")), "")
        trust = _sa_trust(home, origin, out) if home else {}

    generated = _sa_generated_pages(pages, out)
    cannibal = _sa_cannibal(paths, domain)
    seen_f: set[tuple] = set()
    out = [x for x in out if not ((k := (x.rule, x.file, x.message)) in seen_f or seen_f.add(k))]

    fails = [x for x in out if x.level == "FAIL"]
    warns = [x for x in out if x.level == "WARN"]
    result = {
        "domain": domain, "date": today(), "origin": origin, "url_source": source,
        "urls": len(urls), "fetched_ok": len(pages), "cache_hits": hits,
        "llms_txt": llms, "crawlers": crawlers, "trust": trust,
        "schema_types": dict(sorted(type_count.items(), key=lambda x: -x[1])),
        "generated": generated, "cannibalisation": cannibal[:50],
        "findings": [dataclasses.asdict(x) for x in out],
    }
    od = paths.out / "site-audit"
    od.mkdir(parents=True, exist_ok=True)
    (od / f"{today()}.json").write_text(json.dumps(result, indent=1))
    if args.json:
        print(json.dumps(result, indent=1))
        sys.exit(1 if fails else 0)

    print(f"# Site audit: {domain}  ({today()})\n")
    if site_repo(paths):
        print(f"Report only: the site is managed in {site_repo(paths)}, so any fix is made there "
              f"as a change request.\n")
    print(f"URLs: {len(urls)} from {source}  ·  200: {len(pages)}  ·  unchanged since last run: "
          f"{hits}")
    print(f"llms.txt: {'served' if llms else 'absent'} (low weight; seo-rules.md)  ·  schema "
          f"types: {', '.join(f'{k} {v}' for k, v in list(result['schema_types'].items())[:6]) or 'none'}")
    for g in generated:
        print(f"Family {g['group']}: {g['pages']} pages, median {g['median_unique_words']} unique "
              f"words, {len(g['thin_pages'])} thin, {len(g['near_duplicates'])} near-duplicate pairs")
    if cannibal:
        print(f"\nQueries split across two or more of our URLs, last {SA_CANNIBAL_DAYS} days "
              f"({len(cannibal)}):")
        for q in cannibal[:6]:
            print(f"  \"{q['query']}\" {q['impressions']} impr: " + "; ".join(
                f"{urlparse(p['page']).path or '/'} pos {p['position']}" for p in q["pages"][:3]))
    else:
        print("\nNo query split across two of our URLs in the site-ops Search Console data "
              "(or no data).")

    by_rule: dict[str, list[SCFinding]] = {}
    for x in out:
        by_rule.setdefault(x.rule, []).append(x)
    for rule in sorted(by_rule, key=lambda r: (by_rule[r][0].level != "FAIL", r)):
        items = by_rule[rule]
        print(f"\n{items[0].level}  {rule}  ({len(items)})")
        for x in items[:5]:
            where = urlparse(x.file).path or x.file if x.file.startswith("http") else x.file or "-"
            msg = x.message[len(where) + 2:] if x.message.startswith(where + ": ") else x.message
            print(f"  {where}  {msg[:180]}")
        if len(items) > 5:
            print(f"  ... and {len(items) - 5} more")
    print(f"\n{len(fails)} failures, {len(warns)} warnings. Full result: "
          f"{(od / (today() + '.json')).relative_to(paths.root)}")
    sys.exit(1 if fails else 0)


# ---------------------------------------------------------------- keywords (optional, key-gated)
#
# Every other number the engine holds describes our own site. Search volume, difficulty and who
# ranks for a query come only from a paid provider, so this command is optional and gated on the
# DataForSEO keys. With no key it says so and writes n/a: it never estimates a volume, because a
# guessed number in a plan is worse than a missing one.

DFS_BASE = "https://api.dataforseo.com/v3"


def _kw_queries(args, paths: Paths) -> list[str]:
    if args.source == "file":
        if not args.file:
            die("--from file needs --file <path>")
        return [q.strip() for q in Path(args.file).read_text().splitlines() if q.strip()]
    if args.source == "strategy":
        sm = strategy_doc(paths.root)
        if not sm.exists():
            die(f"no {sm.name} to read the queries we must win from")
        # Only the queries table: company.md quotes objections in table cells too.
        text = sm.read_text()
        m = re.search(r"(?ims)^#{2,4} [^\n]*queries we must win[^\n]*\n(.*?)(?=^#{2,3} |\Z)", text)
        return dedupe(re.findall(r'(?m)^\|\s*"([^"]+)"\s*\|', m.group(1) if m else text))
    domain = (args.domain or "").replace("https://", "").strip("/")
    if not domain and paths.spec_md.exists():
        domain = domain_of(parse_spec_md(paths.spec_md).website or "")
    agg: dict[str, list[float]] = {}
    d = _sa_site_dir(paths, domain) / "data" / "gsc"
    since = (date.today() - timedelta(days=SA_CANNIBAL_DAYS)).isoformat()
    for f in sorted(d.glob("*.json")) if d.is_dir() else []:
        if f.stem < since:
            continue
        for r in json.loads(f.read_text()).get("rows", []):
            imp = r.get("impressions") or 0
            if r.get("query") and imp:
                a = agg.setdefault(r["query"], [0.0, 0.0])
                a[0] += imp
                a[1] += imp * float(r.get("position") or 0)
    rows = [(v[0], q) for q, v in agg.items() if 4 <= v[1] / v[0] <= 20]
    return [q for _, q in sorted(rows, reverse=True)]


def _kw_post(c: httpx.Client, endpoint: str, body: list[dict]) -> list[dict]:
    r = c.post(f"{DFS_BASE}/{endpoint}", json=body)
    r.raise_for_status()
    data = r.json()
    out = []
    for task in data.get("tasks") or []:
        if task.get("status_code") != 20000:
            eprint(f"keywords: {endpoint}: {task.get('status_message')}")
            continue
        out += task.get("result") or []
    return out


def cmd_keywords(args, paths: Paths) -> None:
    if paths.spec_md.exists():
        paths.slug = parse_spec_md(paths.spec_md).slug
    queries = _kw_queries(args, paths)[:args.limit]
    if not queries:
        die(f"no queries from --from {args.source}")
    login, pw = os.environ.get("DATAFORSEO_LOGIN"), os.environ.get("DATAFORSEO_PASSWORD")
    od = paths.out / "site-audit" / "keywords"
    od.mkdir(parents=True, exist_ok=True)
    dest = od / f"{today()}.json"
    rows = {q: {"query": q, "volume": "n/a", "difficulty": "n/a", "serp": []} for q in queries}
    calls = 2 + (len(queries) if args.serp else 0)
    if not (login and pw):
        dest.write_text(json.dumps({"date": today(), "source": args.source, "provider": None,
                                    "rows": list(rows.values())}, indent=1))
        print(f"keywords: DATAFORSEO_LOGIN/DATAFORSEO_PASSWORD not set, so volume and difficulty "
              f"are n/a for {len(queries)} queries. Nothing was estimated. Wrote "
              f"{dest.relative_to(paths.root)}")
        return
    if calls > args.max_calls:
        die(f"{calls} provider calls planned, over --max-calls {args.max_calls}. Raise it to "
            f"spend, or drop --serp")
    loc = {"location_code": args.location, "language_code": args.language}
    with httpx.Client(timeout=60, auth=(login, pw)) as c:
        for r in _kw_post(c, "keywords_data/google_ads/search_volume/live",
                          [{"keywords": queries, **loc}]):
            k = (r.get("keyword") or "").lower()
            for q in rows:
                if q.lower() == k:
                    rows[q]["volume"] = r.get("search_volume")
        for res in _kw_post(c, "dataforseo_labs/google/bulk_keyword_difficulty/live",
                            [{"keywords": queries, **loc}]):
            for it in res.get("items") or []:
                k = (it.get("keyword") or "").lower()
                for q in rows:
                    if q.lower() == k:
                        rows[q]["difficulty"] = it.get("keyword_difficulty")
        if args.serp:
            for q in queries:
                for res in _kw_post(c, "serp/google/organic/live/regular",
                                    [{"keyword": q, "depth": 10, **loc}]):
                    rows[q]["serp"] = [{"rank": it.get("rank_absolute"), "url": it.get("url")}
                                       for it in res.get("items") or []
                                       if it.get("type") == "organic"][:10]
    dest.write_text(json.dumps({"date": today(), "source": args.source, "provider": "dataforseo",
                                "location": args.location, "language": args.language,
                                "calls": calls, "rows": list(rows.values())}, indent=1))
    print(f"# Keywords ({len(queries)} from {args.source}, {calls} DataForSEO calls)\n")
    print("| Query | Volume | Difficulty | Top result |\n| --- | --- | --- | --- |")
    for r in rows.values():
        top = r["serp"][0]["url"] if r["serp"] else ""
        print(f"| {r['query']} | {r['volume']} | {r['difficulty']} | {top} |")
    print(f"\nWrote {dest.relative_to(paths.root)}")


# ---------------------------------------------------------------- site-read (the site as an input)
#
# The site is the company's statement of record: it is what every human and every bot understands
# about the company. So every skill downstream of it reads the site rather than a document
# describing the site, and the expensive half of that reading happens here, at zero model-token
# cost, exactly as harvest does it for a competitor's pages.
#
# What comes out is the text a visitor meets, per route, in the order the page states it: the
# metadata, the headline, each section heading, the copy under it, and the asks. About 3KB for the
# site as it stands, which is the whole input a strategy, geo-audit, content-radar or cmo session
# needs in order to say how strong or weak the site is against what we intend to say.
#
# Two bounds keep it from turning into a bundler. It reads the route's own file and the section
# components that file composes, and no further: a page names its sections, and a figure a section
# uses to show something carries labels on an artifact rather than the page's statement. And it
# opens at most SR_FOLLOW_CAP files per route.

SR_FOLLOW_CAP = 24
SR_MIN_BODY = 24            # shorter than this in a data array is a key, a class name or a href
SR_SKIP_FIELDS = {"href", "className", "class", "key", "id", "icon", "variant", "tone",
                  "role", "path", "navLabel", "wave", "status", "type", "name"}
SR_HEADING_RE = re.compile(
    r"<h([1-6])\b[^>]*>(.*?)</h\1>"
    r"|<(Heading)\b[^>]*\blevel=\{(\d)\}[^>]*>(.*?)</Heading>", re.S)
# SectionIntro takes its heading and lede as props, so the tag regexes above never see them.
SR_INTRO_RE = re.compile(r"""<SectionIntro\b((?:[^>"{}]|"[^"]*"|\{[^{}]*\})*)>""", re.S)
SR_BODY_RE = re.compile(r"<(?:p|Text|Prose)\b[^>]*>(.*?)</(?:p|Text|Prose)>", re.S)
SR_CTA_RE = re.compile(
    r"<(?:a|[A-Za-z]*(?:Button|Cta|CTA|Link))\b([^>]*)>(.*?)"
    r"</(?:a|[A-Za-z]*(?:Button|Cta|CTA|Link))>", re.S)
SR_COND_RE = re.compile(r"(?:&&|\?)\s*\(?\s*$")
SR_HREF_RE = re.compile(r"""href=["'](/[^"'\s]*|mailto:[^"'\s]*|https?://[^"'\s]*)["']""")
SR_STR_RE = re.compile(
    r"""(\w+)\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`)""")
SR_STR_ARRAY_RE = re.compile(
    r"""=\s*\[((?:\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`$]*`)\s*,?)+\s*)\]""")
SR_STR_LIT_RE = re.compile(r""""((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`""")
SR_FN_RE = re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s", re.M)
SR_BASE_RE = re.compile(r"""(?:=|\?\?|\|\|)\s*["'](https?://[^"'/\s]+)["']""")


def _sr_base_url(site: Path) -> str:
    """The site's own origin, read from wherever it declares it rather than assumed.

    `lib/site.ts`, `layout.tsx` or `sitemap.ts` holds it as a constant, so the first absolute origin
    any of them declares is the answer. A site that declares none gets an empty prefix and relative paths,
    which is wrong in llms.txt but is at least not another company's domain.
    """
    for rel in ("src/lib/site.ts", "lib/site.ts", "src/lib/seo.ts", "lib/seo.ts", "src/app/layout.tsx", "app/layout.tsx", "src/app/sitemap.ts", "app/sitemap.ts"):
        p = site / rel
        if not p.is_file():
            continue
        m = SR_BASE_RE.search(_sa_read(p))
        if m:
            return m.group(1).rstrip("/")
    return ""


def _sr_page_file(site: Path, route: str) -> "Path | None":
    """The page file for a route, through route groups. A route handler is not read: it has no
    copy a visitor meets as a page."""
    return _sc_static_files(site, SC_PAGE_NAMES).get(_sc_norm(route))


# A section the page renders behind `cond ? <X /> : null`, `cond && <X />` or the else branch of
# a ternary. Its copy is in the source and may never reach a visitor, so it stays out of llms.txt.
SR_CONDITIONAL_RE = re.compile(r"(?:\?|&&|\)\s*:|/>\s*:|\bnull\s*:)\s*\(?\s*$")


def _sr_section_files(page: Path, site: Path,
                      conditional: "set[Path] | None" = None) -> list[Path]:
    """The section components the page composes, in the order it renders them.

    Usage order rather than import order, because a page file lists its sections in the order the
    reader meets them and that order is part of what the page says. A primitive is skipped: it is
    a wrapper, and it holds no copy of its own. A section rendered only under a condition is added
    to `conditional` when the caller passes a set.
    """
    if conditional is None:
        conditional = set()
    src = site / "src" if (site / "src").is_dir() else site
    text = _sa_read(page)
    imports: dict[str, Path] = {}
    for m in re.finditer(r"import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+[\"']([^\"']+)[\"']", text):
        target = _sa_resolve_import(m.group(2).strip(), page, src)
        if target is None or "primitives" in target.as_posix():
            continue
        for raw in m.group(1).split(","):
            name = raw.strip().split(" as ")[-1].strip()
            if name and name[0].isupper():
                imports.setdefault(name, target)
    out: list[Path] = []
    seen: set[Path] = set()
    for m in re.finditer(r"<([A-Z]\w*)[\s/>]", text):
        target = imports.get(m.group(1))
        if target is None or target in seen:
            continue
        seen.add(target)
        out.append(target)
        if SR_CONDITIONAL_RE.search(text[max(0, m.start() - 80):m.start()]):
            conditional.add(target)
        if len(out) >= SR_FOLLOW_CAP:
            break
    return out


def _sr_intro_prop(attrs: str, name: str) -> str:
    m = re.search(rf"""\b{name}=(?:"([^"]*)"|\{{\s*["'`]([^"'`]*)["'`]\s*\}})""", attrs)
    return " ".join((m.group(1) or m.group(2) or "").split()) if m else ""


def _sr_headings(text: str) -> list[tuple[int, str]]:
    found: list[tuple[int, int, str]] = []
    for m in SR_HEADING_RE.finditer(text):
        level, inner = (int(m.group(1)), m.group(2)) if m.group(1) \
            else (int(m.group(4)), m.group(5))
        value = _sa_jsx_visible(inner)
        if value:
            found.append((m.start(), level, value))
    for m in SR_INTRO_RE.finditer(text):
        value = _sr_intro_prop(m.group(1), "heading")
        if value:
            lvl = re.search(r"\blevel=\{(\d)\}", m.group(1))
            found.append((m.start(), int(lvl.group(1)) if lvl else 2, value))
    return [(level, value) for _, level, value in sorted(found)]


def _sr_data_items(text: str) -> list[str]:
    """Copy held in a data array rather than in the markup.

    A section that renders three cards from a `const cards = [...]` puts every word the reader
    sees in that array, so reading its JSX alone reads an empty page. Each object becomes one
    entry, its string fields joined in the order they are written. Only the module's declarations
    are scanned, never the component body, so a className or an href inside the JSX is never
    mistaken for copy.
    """
    m = SR_FN_RE.search(text)
    head = text[:m.start()] if m else text
    items: list[str] = []
    for obj in re.finditer(r"\{([^{}]*)\}", head):
        parts: list[str] = []
        for f in SR_STR_RE.finditer(obj.group(1)):
            if f.group(1) in SR_SKIP_FIELDS:
                continue
            val = (f.group(2) or f.group(3) or f.group(4) or "").strip()
            val = val.replace('\\"', '"').replace("\\'", "'")
            if len(val) < 3 or val.startswith(("/", "#", "http", "mailto:")):
                continue
            parts.append(" ".join(val.split()))
        if not parts or len("".join(parts)) < SR_MIN_BODY:
            continue
        joined = parts[0]
        for extra in parts[1:]:
            joined += (" " if joined.endswith((".", "!", "?", ":")) else ". ") + extra
        items.append(joined)
    # A plain list of sentences (`const asks = ["Rename a local variable", ...]`) is copy too,
    # read as one entry. Only an array of nothing but string literals counts, and only when
    # every element starts with a capital and holds a space, so a list of class names, keys or
    # hrefs, which start lowercase or with a slash, is never mistaken for it.
    for arr in SR_STR_ARRAY_RE.finditer(head):
        vals = [(f.group(1) or f.group(2) or f.group(3) or "").strip()
                for f in SR_STR_LIT_RE.finditer(arr.group(1))]
        vals = [" ".join(v.replace('\\"', '"').replace("\\'", "'").split()) for v in vals]
        if len(vals) < 2 or not all(v[:1].isupper() and " " in v for v in vals):
            continue
        joined = " ".join(vals) if all(v.endswith((".", "!", "?")) for v in vals) \
            else "; ".join(vals) + "."
        if len(joined) >= SR_MIN_BODY:
            items.append(joined)
    return items


def _sr_ctas(text: str) -> list[dict]:
    """The asks, with the ones that do not render left out.

    A conditional ask (`{href && (<CtaButton …>)}`) is a link the page carries only when the page
    it points at exists. Naming it here would put a call to action in llms.txt that no visitor can
    take, so the condition is read and the ask is dropped.
    """
    out: list[dict] = []
    for m in SR_CTA_RE.finditer(text):
        if SR_COND_RE.search(text[max(0, m.start() - 80):m.start()]):
            continue
        label = _sa_jsx_visible(m.group(2))
        if not label or len(label) > 60:
            continue
        href = SR_HREF_RE.search(m.group(1))
        out.append({"label": label, "href": href.group(1) if href else ""})
    return out


def _sr_component(path: Path, site: Path, *, is_page: bool) -> dict:
    text = _sa_read(path)
    heads = _sr_headings(text)
    lead = next((v for lvl, v in heads if lvl <= 2), "")
    # A route file composes sections and holds no copy, so its declarations are configuration --
    # the structured-data graph and the metadata object -- rather than anything a reader meets.
    items = [] if is_page else _sr_data_items(text)
    seen = {lead, *items}
    body: list[str] = []
    for m in SR_INTRO_RE.finditer(text):
        lede = _sr_intro_prop(m.group(1), "lede")
        if len(lede) >= SR_MIN_BODY and lede not in seen:
            seen.add(lede)
            body.append(lede)
    for m in SR_BODY_RE.finditer(text):
        value = _sa_jsx_visible(m.group(1))
        if len(value) >= SR_MIN_BODY and value not in seen:
            seen.add(value)
            body.append(value)
    if not items:
        for lvl, value in heads:
            if lvl >= 3 and value not in seen:
                seen.add(value)
                items.append(value)
    return {"file": _sa_rel(site, path), "heading": lead,
            "items": items, "body": body, "ctas": _sr_ctas(text)}


def _sr_metadata(page: Path, site: Path) -> dict:
    """The title and description an engine reads, from the page when it sets them and from the
    root layout when it does not, which is how Next.js resolves them at render time."""
    out = {"title": "", "description": ""}
    app = _sc_app_root(site)
    texts = [_sa_read(page)]
    layout = (app / "layout.tsx") if app is not None else None
    if layout is not None and layout.is_file() and layout != page:
        texts.append(_sa_read(layout))
    for text in texts:
        for key in ("title", "description"):
            if out[key]:
                continue
            m = re.search(rf"\b{key}\s*:\s*\n?\s*[\"']([^\"']+)[\"']", text)
            if m:
                out[key] = " ".join(m.group(1).split())
        if not out["title"]:
            m = re.search(r"\bdefault\s*:\s*[\"']([^\"']+)[\"']", text)
            if m:
                out["title"] = " ".join(m.group(1).split())
    return out


def _sr_read_site(site: Path, root: Path) -> dict:
    routes, manifest, warnings = _sc_read_routes(site)
    pages = []
    for route in routes:
        page = _sr_page_file(site, route["path"])
        if page is None:
            warnings.append(f"{route['path']} is a route and has no page file")
            continue
        blocks = [_sr_component(page, site, is_page=True)]
        conditional: set[Path] = set()
        for p in _sr_section_files(page, site, conditional):
            block = _sr_component(p, site, is_page=False)
            if p in conditional:
                block["conditional"] = True
                warnings.append(f"{route['path']}: {_sa_rel(site, p)} renders only under a "
                                f"condition, so its copy is left out of llms.txt. Remove the "
                                f"section if it never shows, or render it unconditionally")
            blocks.append(block)
        blocks = [b for b in blocks if b["heading"] or b["items"] or b["body"] or b["ctas"]]
        pages.append({"path": route["path"], "label": route["label"],
                      "metadata": _sr_metadata(page, site), "sections": blocks})
    return {"site": _sa_site_label(root, site),
            "base_url": _sr_base_url(site),
            "read_at": date.today().isoformat(),
            "routes_live": len(pages),
            "routes_total": len(routes),
            "manifest": _sa_rel(site, manifest) if manifest else "none",
            "pages": pages,
            "posts": [{k: v for k, v in post.items() if k != "file"}
                      for post in _blog_posts(site)]
            if any(r["path"] == BLOG_ROUTE for r in routes) else [],
            "warnings": warnings}


def _sr_digest(data: dict) -> str:
    out = [f"# What the site says in public — {data['site']}", "",
           f"{data['routes_live']} route(s) read of {data['routes_total']}, "
           f"read {data['read_at']} from {data['manifest']}.", ""]
    for page in data["pages"]:
        out.append(f"## {page['path']}  ·  {page['label']}".rstrip(" ·"))
        meta = page["metadata"]
        if meta["title"]:
            out.append(f"title: {meta['title']}")
        if meta["description"]:
            out.append(f"description: {meta['description']}")
        out.append("")
        for sec in page["sections"]:
            if sec["heading"]:
                out.append(f"### {sec['heading']}"
                           + ("  (only under a condition)" if sec.get("conditional") else ""))
            for item in sec["items"]:
                out.append(f"- {item}")
            out.extend(sec["body"])
            for cta in sec["ctas"]:
                out.append(f"[ {cta['label']} ] -> {cta['href']}" if cta["href"]
                           else f"[ {cta['label']} ]")
            out.append("")
    if data["posts"]:
        out.append(f"## {BLOG_ROUTE} posts")
        for post in data["posts"]:
            out.append(f"- {post['published']}  {post['path']}  {post['title']}")
            if post["subtitle"]:
                out.append(f"  {post['subtitle']}")
        out.append("")
    for w in data["warnings"]:
        out.append(f"warning: {w}")
    return "\n".join(out).rstrip() + "\n"


def _sr_wrap(text: str, indent: str = "") -> str:
    """Hard-wrapped to a width a person can read in a terminal. The published files are read by
    machines and maintained by nobody, but they are reviewed in a diff, and a one-line paragraph
    turns every wording change into a whole-paragraph diff."""
    return textwrap.fill(text, width=95, subsequent_indent=indent,
                         break_long_words=False, break_on_hyphens=False)


def _sr_llms(site: Path, data: dict) -> list[Path]:
    """Regenerate public/llms.txt and public/llms-full.txt from the pages themselves.

    Each file keeps whatever a human wrote above its first `##` heading, which is the company's
    one-paragraph statement of what it is, and everything below that line is generated. The split
    is the point: the positioning paragraph is a decision, and the inventory under it is a fact
    that was being transcribed by hand and drifting every time a page moved.
    """
    public = site / "public"
    if not public.is_dir():
        return []
    base = data["base_url"]
    written: list[Path] = []

    rows = []
    for page in data["pages"]:
        heads = [s["heading"] for s in page["sections"]
                 if s["heading"] and not s.get("conditional")]
        summary = ", ".join(heads[1:]) or page["metadata"]["description"]
        label = page["label"] or page["path"]
        rows.append(_sr_wrap(f"- [{label}]({base}{page['path']}): {summary.rstrip('.')}.",
                             indent="  "))
    short = public / "llms.txt"
    head = _sa_read(short).split("\n## ")[0].rstrip() if short.is_file() else "# Site"
    blog = ""
    if data["posts"]:
        blog = "\n## Blog\n\n" + "\n".join(
            _sr_wrap(f"- [{post['title']}]({base}{post['path']}): "
                     f"{(post['subtitle'] or post['published']).rstrip('.')}.", indent="  ")
            for post in data["posts"]) + "\n"
    short.write_text(f"{head}\n\n## Pages\n\n" + "\n".join(rows) + "\n" + blog,
                     encoding="utf-8")
    written.append(short)

    body: list[str] = []
    for page in data["pages"]:
        body.append(f"## {page['label'] or page['path']} ({base}{page['path']})")
        for sec in page["sections"]:
            if sec.get("conditional"):
                continue
            if sec["heading"]:
                body.append(f"\n### {_sr_wrap(sec['heading'])}")
            for para in [*sec["items"], *sec["body"]]:
                body.append(f"\n{_sr_wrap(para)}")
            for cta in sec["ctas"]:
                body.append(f"\n[ {cta['label']} ]")
    for post in data["posts"]:
        body.append(f"\n## {post['title']} ({base}{post['path']})")
        body.append(f"\nPublished {post['published']}.")
        for para in post["body"]:
            body.append(f"\n{_sr_wrap(para)}")
    full = public / "llms-full.txt"
    fhead = _sa_read(full).split("\n## ")[0].rstrip() if full.is_file() else "# Site"
    full.write_text(f"{fhead}\n\n" + "\n".join(body).strip() + "\n", encoding="utf-8")
    written.append(full)
    return written


def cmd_site_read(args, paths: Paths) -> None:
    site = paths.root / (args.site or "website")
    if not site.is_dir():
        die(f"no site at {_sa_site_label(paths.root, site)} — nothing to read")

    repo = site_repo(paths)
    if args.write_llms and repo and _site_is_default(paths, args.site):
        die(f"--write-llms writes into the site, and the site is managed in {repo}. "
            f"Regenerate llms.txt there.")
    data = _sr_read_site(site, paths.root)
    if args.write_llms:
        for p in _sr_llms(site, data):
            print(f"wrote {_sa_rel(site, p)}")
    if args.json:
        print(json.dumps(data, indent=2))
    elif not args.write_llms:
        print(_sr_digest(data))


# ---------------------------------------------------------------- deep research
# Tier D per .cline/shared/references/evidence-rules.md: the SEO market-research mills that
# fabricate market sizes and "recent developments". A finding pointing at one of
# these is dropped before it costs a fetch, because there is no version of it we
# could ever cite. Matched on the registrable tail, so a country subdomain is
# caught too. The list is extensible; a new mill goes here, not in a skill.
TIER_D_DOMAINS = {
    "wiseguyreports.com", "marketresearchfuture.com", "giiresearch.com",
    "marketsandmarkets.com", "grandviewresearch.com", "alliedmarketresearch.com",
    "mordorintelligence.com", "researchandmarkets.com", "verifiedmarketresearch.com",
    "futuremarketinsights.com", "imarcgroup.com", "precedenceresearch.com",
    "fortunebusinessinsights.com", "technavio.com", "reportlinker.com",
    "openpr.com", "einpresswire.com",
}

MANUS_BASE = "https://api.manus.ai"
MANUS_PROFILES = ("manus-1.6-lite", "manus-1.6", "manus-1.6-max")
# Published guidance, not a contract: a multi-step research task runs 200-500
# credits and a full deep-research task 900-1000+, and the max profile costs
# 4-8x the standard one. Printed at the spend gate so the number a person
# approves is in the same units their account is billed in.
MANUS_CREDIT_ESTIMATE = {
    "manus-1.6-lite": "~100-300 credits",
    "manus-1.6": "~200-1000 credits",
    "manus-1.6-max": "~800-8000 credits (4-8x the standard profile)",
}


def manus_key() -> str | None:
    k = (os.environ.get("MANUS_API_KEY") or "").strip()
    return k or None


def in_team_sandbox() -> bool:
    """True inside the agent team's sandbox, which hides every vendor key (team/sandbox.ts).

    There a missing key says nothing about .env, so a command says the key is hidden and names the
    way out, a request_external card, rather than reporting the key as unset.
    """
    return os.environ.get("TEAM_SANDBOX") == "1"


def hidden_key(name: str, command: str) -> str:
    return (f"{name} is hidden inside the team's sandbox, not missing. It may be set in .env. "
            f"Ask with request_external to run `{command}`: once an approver agrees, it runs "
            "outside the sandbox with the key.")


def http_retry(send, attempts: int = 4, base: float = 1.5, label: str = ""):
    """One retry loop, shared by every caller in this file that needs one.

    Manus caps task.create at 10 requests a minute and asks for exponential
    backoff with jitter, and a poll that runs for an hour will meet a 502 sooner
    or later. Retries on a transport error and on the statuses that mean "later,
    not never"; returns the response either way once the attempts run out, so
    the caller still reports what it saw rather than raising over a 429. A 429
    response's `Retry-After` header, when present, widens the wait to at least
    that many seconds (capped at 60, so one slow site can't stall a whole run)
    rather than being ignored in favour of the blind backoff schedule.
    """
    last: Exception | None = None
    for i in range(attempts):
        wait = base * (2 ** i) + random.uniform(0, 0.75)
        try:
            r = send()
        except Exception as e:  # transport: DNS, TLS, read timeout
            last = e
            if i == attempts - 1:
                raise
        else:
            if r.status_code not in (429, 500, 502, 503, 504) or i == attempts - 1:
                return r
            eprint(f"  {label or 'manus'}: HTTP {r.status_code}, retrying")
            if r.status_code == 429:
                ra = r.headers.get("Retry-After")
                if ra:
                    try:
                        wait = max(wait, min(float(ra), 60.0))
                    except ValueError:
                        pass
        time.sleep(wait)
    raise last if last else RuntimeError("retry loop fell through")


def manus_schema() -> dict:
    """The structured output contract.

    Manus's schema support is narrower than JSON Schema: object root, every
    object needs additionalProperties:false and a `required` naming every
    property, nesting depth at most 5, and no pattern/format/numeric bounds.
    Dates and URLs are therefore plain strings, described rather than validated,
    and we check them ourselves after the fact anyway.
    """
    return {
        "type": "object",
        "additionalProperties": False,
        "required": ["findings", "not_found", "notes"],
        "properties": {
            "findings": {
                "type": "array",
                "description": "One entry per claim you can point at a specific published page for.",
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["claim", "url", "publisher", "published", "quote",
                                 "tier", "confidence"],
                    "properties": {
                        "claim": {
                            "type": "string",
                            "description": "The finding in one sentence, stated plainly.",
                        },
                        "url": {
                            "type": "string",
                            "description": "The exact page the quote is on. Not a homepage, "
                                           "not a search result, not a redirect shortener.",
                        },
                        "publisher": {
                            "type": "string",
                            "description": "Who published the page.",
                        },
                        "published": {
                            "type": "string",
                            "description": "Publication date as YYYY-MM-DD, or an empty "
                                           "string if the page carries none.",
                        },
                        "quote": {
                            "type": "string",
                            "description": "A verbatim span from that page, copied character "
                                           "for character, that states the claim. Do not "
                                           "paraphrase, summarise, translate or tidy it. If "
                                           "you cannot copy such a span, leave this empty "
                                           "rather than composing one.",
                        },
                        "tier": {
                            "type": "string",
                            "enum": ["A", "B", "C", "D"],
                            "description": "A primary or vendor, B reputable trade press, "
                                           "C aggregator estimate, D SEO market-research mill.",
                        },
                        "confidence": {
                            "type": "string",
                            "enum": ["high", "medium", "low"],
                        },
                    },
                },
            },
            "not_found": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Every part of the brief you could not answer, one entry each. "
                               "Returning fewer findings than asked with this list empty is "
                               "read as a failed run, so say what you could not find.",
            },
            "notes": {
                "type": "string",
                "description": "Anything about how the research went that the reader needs: "
                               "which sources were unreachable, where the evidence conflicts, "
                               "what you would check next.",
            },
        },
    }


MANUS_PREAMBLE = """\
You are researching for an analyst who will verify every URL you return by fetching it \
independently and checking your quote against the page's own text. A finding whose page \
does not contain your quote is discarded and counts against the run, so accuracy beats \
volume every time.

Rules:
- Every finding carries the exact page URL and a verbatim span copied from that page.
- Never compose, paraphrase or tidy a quote. If you cannot copy one, omit the finding.
- Do not cite SEO market-research mills (wiseguyreports, marketresearchfuture, \
giiresearch, marketsandmarkets and their kind) or "Top 10 in <year>" listicles. They are \
discarded on sight.
- Prefer primary and vendor pages, then reputable trade press. Label aggregator estimates \
as estimates.
- Report what you could not find in `not_found`. An honest gap is worth more than a \
thin finding.
- Every finding goes in the structured output itself. Do not move findings into an \
attached report or file and leave the structured output short.

The brief:
"""


def manus_prompt(brief: str, expect: int) -> str:
    want = (f"\n\nReturn about {expect} findings. If the evidence supports fewer, return "
            f"fewer and say why in `not_found`." if expect else "")
    return MANUS_PREAMBLE + brief.strip() + want


_QNORM = str.maketrans({
    "‘": "'", "’": "'", "‚": "'", "‛": "'",
    "“": '"', "”": '"', "„": '"', "«": '"', "»": '"',
    "‐": "-", "‑": "-", "‒": "-", "–": "-", "—": "-",
    "―": "-", "−": "-",
    " ": " ", " ": " ", " ": " ",
    "​": "", "­": "",
})


def qnorm(s: str) -> str:
    """Fold the differences an extractor introduces but a reader would not see:
    smart quotes, dash flavours, non-breaking spaces, line wrapping, case."""
    return re.sub(r"\s+", " ", (s or "").translate(_QNORM).lower()).strip()


def quote_found(quote: str, text: str) -> bool:
    """Does this quote actually appear in the page we fetched ourselves?

    Exact after normalisation, with one deliberate allowance: a model that
    elides the middle of a long span writes an ellipsis, so a quote carrying one
    has to match as its parts, in order. Everything else is a mismatch, and a
    mismatch is the whole point of this function.
    """
    q, t = qnorm(quote), qnorm(text)
    if not q or not t:
        return False
    parts = [p.strip(" .") for p in re.split(r"\.{3,}|…", q)]
    parts = [p for p in parts if len(p) >= 12]
    if not parts:
        return False
    pos = 0
    for p in parts:
        i = t.find(p, pos)
        if i < 0:
            return False
        pos = i + len(p)
    return True


def manus_dispatch(brief: str, expect: int, profile: str, key: str) -> dict:
    body = {
        "message": {"content": manus_prompt(brief, expect)},
        "agent_profile": profile,
        "title": f"deep-research {today()}",
        "hide_in_task_list": False,
        "structured_output_schema": manus_schema(),
    }
    r = http_retry(lambda: httpx.post(
        f"{MANUS_BASE}/v2/task.create",
        json=body,
        headers={"x-manus-api-key": key, "Content-Type": "application/json"},
        timeout=60.0,
    ), label="task.create")
    if r.status_code >= 400:
        die(f"task.create failed: HTTP {r.status_code} {r.text[:300]}")
    return r.json()


def manus_detail(task_id: str, key: str) -> dict:
    """The task record. The envelope wraps it in `task`; unwrapped here so every
    caller reads status and credit_usage off one flat dict."""
    r = http_retry(lambda: httpx.get(
        f"{MANUS_BASE}/v2/task.detail",
        params={"task_id": task_id},
        headers={"x-manus-api-key": key},
        timeout=30.0,
    ), label="task.detail")
    if r.status_code >= 400:
        die(f"task.detail failed: HTTP {r.status_code} {r.text[:300]}")
    j = r.json()
    return j.get("task") if isinstance(j.get("task"), dict) else j


def manus_messages(task_id: str, key: str) -> list[dict]:
    """Every event on the task, oldest first. Paginated; the structured output
    is one event among tool calls and plan updates, so we read the lot."""
    events: list[dict] = []
    cursor = None
    for _ in range(20):  # 20 * 200 events is far past any real task
        params: dict[str, Any] = {"task_id": task_id, "limit": 200, "order": "asc"}
        if cursor:
            params["cursor"] = cursor
        r = http_retry(lambda: httpx.get(
            f"{MANUS_BASE}/v2/task.listMessages",
            params=params,
            headers={"x-manus-api-key": key},
            timeout=60.0,
        ), label="task.listMessages")
        if r.status_code >= 400:
            die(f"task.listMessages failed: HTTP {r.status_code} {r.text[:300]}")
        j = r.json()
        batch = j.get("messages") or j.get("data") or j.get("items") or []
        events.extend(batch)
        if not batch or not j.get("has_more"):
            break
        # The envelope reports has_more without always naming the next cursor;
        # the last id we saw is the cursor in that case.
        cursor = j.get("next_cursor") or j.get("cursor") or batch[-1].get("id")
        if not cursor:
            break
    return events


def manus_structured(events: list[dict]) -> dict | None:
    """The structured_output_result event's value, or None if the task never
    produced one. Latest wins: a retried task emits more than one."""
    out = None
    for e in events:
        if (e.get("type") or e.get("event_type")) != "structured_output_result":
            continue
        v = e.get("value")
        if v is None:
            v = (e.get("structured_output_result") or {}).get("value")
        if v is None:
            v = e.get("data")
        if isinstance(v, str):
            try:
                v = json.loads(v)
            except json.JSONDecodeError:
                continue
        if isinstance(v, dict):
            out = v
    return out


def manus_attachments(events: list[dict]) -> list[dict]:
    """Files the agent attached to its own messages, oldest first. The user's
    pasted brief also arrives as an attachment and is skipped: only what the
    assistant produced can hold findings."""
    out: list[dict] = []
    for e in events:
        if (e.get("type") or e.get("event_type")) != "assistant_message":
            continue
        for a in (e.get("assistant_message") or {}).get("attachments") or []:
            if isinstance(a, dict) and a.get("url"):
                out.append({"filename": str(a.get("filename") or "attachment"),
                            "url": str(a["url"]),
                            "content_type": str(a.get("content_type") or "")})
    return out


_ATTACH_TEXT = (".md", ".markdown", ".txt", ".json", ".csv")
_ATTACH_MAX = 5_000_000


def manus_fetch_attachments(atts: list[dict], dest: Path, key: str | None) -> list[dict]:
    """Download the text attachments into the raw sidecar directory, which is
    gitignored and never read into a model context. Returns one record per
    attachment, with `path` set when it landed."""
    got: list[dict] = []
    for a in atts:
        rec = {**a, "path": "", "error": ""}
        name = re.sub(r"[^A-Za-z0-9._-]+", "_", a["filename"])[:120] or "attachment"
        texty = name.lower().endswith(_ATTACH_TEXT) or a["content_type"].startswith(
            ("text/", "application/json"))
        if not texty:
            rec["error"] = "not a text file"
            got.append(rec)
            continue
        try:
            r = httpx.get(a["url"], timeout=60.0, follow_redirects=True)
            if r.status_code in (401, 403) and key:
                r = httpx.get(a["url"], timeout=60.0, follow_redirects=True,
                              headers={"x-manus-api-key": key})
        except httpx.HTTPError as ex:
            rec["error"] = f"{type(ex).__name__}"
            got.append(rec)
            continue
        if r.status_code >= 400:
            rec["error"] = f"HTTP {r.status_code}"
        elif len(r.content) > _ATTACH_MAX:
            rec["error"] = "over 5 MB"
        else:
            dest.mkdir(parents=True, exist_ok=True)
            out = dest / name
            out.write_bytes(r.content)
            rec["path"] = str(out)
        got.append(rec)
    return got


_MD_URL = re.compile(r"https?://[^\s<>()\[\]\"'`]+")
_MD_LABEL = re.compile(r"^\s*(?:[-*+]|\d+[.)])?\s*\*{0,2}([A-Za-z][^:*]{0,40}?)\*{0,2}\s*:\s*\*{0,2}\s*(.*)$")
_MD_START = re.compile(r"^(?:#{1,6}\s|[-*+]\s|\d+[.)]\s)")
_MD_NOTFOUND = re.compile(r"not[\s_-]*found|could not (?:find|locate)|gaps?\b", re.I)
_MD_EMPTY = re.compile(r"^(?:not (?:shown|stated|given|available)|n/?a|none|unknown|-)$", re.I)


def _md_plain(s: str) -> str:
    s = re.sub(r"^\s*(?:#{1,6}|[-*+]|\d+[.)])\s*", "", s)
    return re.sub(r"\s+", " ", s.replace("**", "").replace("`", "")).strip(" *_")


def findings_from_markdown(md: str) -> dict:
    """Recover findings from a report the agent attached instead of returning.

    Generic on purpose: a block is a heading or a top-level list item, and a
    block counts as a finding only when it carries both a URL and a blockquote.
    The claim is the block's first line, the URL the one on a line labelled
    "url" (else the first outside the quote), the quote the blockquote. A
    mispairing here cannot manufacture evidence: every row still goes through
    the same fetch and quote check, and a quote that is not on its page is a
    lead. Items under a "not found" heading become `not_found`.
    """
    blocks: list[tuple[str, list[str]]] = []
    section = ""
    for ln in md.splitlines():
        if re.match(r"^#{1,6}\s", ln):
            section = _md_plain(ln)
            blocks.append((section, [ln]))
        elif _MD_START.match(ln):
            blocks.append((section, [ln]))
        elif blocks:
            blocks[-1][1].append(ln)
    findings: list[dict] = []
    not_found: list[str] = []
    for sec, lines in blocks:
        head = lines[0]
        # Each quoted paragraph is its own span of the page: a blank quote line
        # or a line between blockquotes may stand for text the agent left out.
        # Joined with an ellipsis, quote_found matches them as parts, in order.
        groups: list[list[str]] = []
        open_q = False
        for l in lines:
            t = l.strip()
            if t.startswith(">") and t[1:].strip():
                if not open_q:
                    groups.append([])
                groups[-1].append(t[1:].strip())
                open_q = True
            elif t:
                open_q = False
        quote = " … ".join(" ".join(x for x in g if x) for g in groups if any(g)).strip()
        if not quote:
            if _MD_NOTFOUND.search(sec) and not head.startswith("#"):
                text = _md_plain(" ".join(l.strip() for l in lines))
                if text:
                    not_found.append(text)
            continue
        fields: dict[str, str] = {}
        for l in lines[1:]:
            m = _MD_LABEL.match(l)
            if m and not l.strip().startswith(">"):
                fields.setdefault(m.group(1).strip().lower(), m.group(2).strip())
        url = ""
        for k, v in fields.items():
            if "url" in k or k in ("link", "page"):
                hit = _MD_URL.search(v)
                if hit:
                    url = hit.group(0)
                    break
        if not url:
            for l in lines:
                if not l.strip().startswith(">"):
                    hit = _MD_URL.search(l)
                    if hit:
                        url = hit.group(0)
                        break
        url = url.rstrip(".,;:*_")
        if not url:
            continue

        def field(*names: str) -> str:
            for n in names:
                v = _md_plain(fields.get(n, ""))
                if v and not _MD_EMPTY.match(v):
                    return v
            return ""
        findings.append({
            "claim": _md_plain(head),
            "url": url,
            "quote": quote,
            "publisher": field("source", "publisher"),
            "published": field("source date", "published", "publication date", "date published"),
            "tier": field("tier")[:1],
        })
    return {"findings": findings, "not_found": not_found}


def recover_from_attachments(result: dict, events: list[dict], expect: int,
                             dest: Path, key: str | None) -> tuple[dict, dict]:
    """When the structured output came back short, read what the agent attached.

    Returns (result, record). The result is replaced only when an attachment
    yields more findings than the structured output did; the record says what
    was attached, what was read and which one was used, and goes into the
    payload's _meta so a re-score and a reader both see where the rows came from.
    """
    atts = manus_attachments(events)
    rec: dict = {"attachments": [], "findings_source": "structured_output"}
    if not atts:
        return result, rec
    have = len([x for x in (result.get("findings") or []) if isinstance(x, dict)])
    short = have == 0 or (expect and have < expect)
    got = manus_fetch_attachments(atts, dest, key) if short else []
    rec["attachments"] = [{k: a[k] for k in ("filename", "path", "error") if k in a}
                          for a in (got or atts)]
    best, best_n, best_name = None, have, ""
    for a in got:
        if not a.get("path"):
            continue
        text = Path(a["path"]).read_text(encoding="utf-8", errors="replace")
        parsed = None
        if a["path"].lower().endswith(".json"):
            try:
                j = json.loads(text)
                if isinstance(j, dict) and isinstance(j.get("findings"), list):
                    parsed = j
            except json.JSONDecodeError:
                parsed = None
        if parsed is None:
            parsed = findings_from_markdown(text)
        n = len(parsed.get("findings") or [])
        if n > best_n:
            best, best_n, best_name = parsed, n, a["filename"]
    if best is None:
        return result, rec
    rec["findings_source"] = f"attachment:{best_name}"
    rec["structured_findings"] = have
    merged = {**result, "findings": best["findings"],
              "not_found": (result.get("not_found") or []) + [
                  x for x in best.get("not_found") or [] if x not in (result.get("not_found") or [])]}
    return merged, rec


def deep_dirs(paths: Paths, when: str) -> dict[str, Path]:
    root = paths.out / "deep-research" / when
    return {"root": root, "raw": root / "raw"}


def find_raw_payload(paths: Paths, task_id: str) -> Path | None:
    base = paths.out / "deep-research"
    if not base.is_dir():
        return None
    hits = sorted(base.glob(f"*/raw/{task_id}.json"))
    return hits[-1] if hits else None


def cmd_deep_research(args, paths: Paths) -> None:
    """Dispatch one research brief to an external deep-research agent, then
    verify everything it returns against our own fetch.

    The agent proposes; gtm.py checks. Every URL it hands back is fetched
    through the same fetch_one path every other command uses, and the quote it
    attached is matched against the text WE extracted. What survives is evidence
    whose citation is the underlying source. What does not is a lead.

    Two controls sit in front of the money. Without --go the command assembles
    the brief, prints it with the profile and the credit estimate, and exits
    having called nothing. Without MANUS_API_KEY it prints the fallback and
    exits 0. Neither is advisory: an agent that reaches for this command by
    itself spends nothing.
    """
    f = parse_spec_md(paths.spec_md)
    paths.slug = f.slug
    paths.ensure()

    brief = " ".join(args.brief or []).strip()
    profile = args.profile or os.environ.get("MANUS_AGENT_PROFILE") or "manus-1.6"
    if profile not in MANUS_PROFILES:
        die(f"unknown profile {profile!r} — one of {', '.join(MANUS_PROFILES)}")
    key = manus_key()

    # --- collect an earlier task, or re-score one already on disk -------------
    if args.collect:
        task_id = args.collect
        cached = find_raw_payload(paths, task_id)
        if cached:
            payload = json.loads(cached.read_text())
            print(f"re-scoring {cached.relative_to(paths.root)} — no API call, no credits.")
            meta = payload.get("_meta", {})
            result = payload.get("result") or {}
        elif not key:
            die("no MANUS_API_KEY, and no local payload for that task id to re-score.")
        else:
            detail = manus_detail(task_id, key)
            status = (detail.get("status") or detail.get("task_status") or "").lower()
            if status == "running":
                die(f"task {task_id} is still running. Re-run --collect when it stops.", 2)
            events = manus_messages(task_id, key)
            result = manus_structured(events) or {}
            result, att = recover_from_attachments(
                result, events, args.expect or 0,
                deep_dirs(paths, today())["raw"] / f"{task_id}.attachments", key)
            meta = {"task_id": task_id, "status": status,
                    "task_url": detail.get("task_url", ""),
                    "credit_usage": detail.get("credit_usage"),
                    "agent_profile": detail.get("agent_profile", ""),
                    "collected_at": now_iso(), "brief": brief, **att}
            payload = {"_meta": meta, "result": result, "events": len(events)}
        score_and_write(args, paths, f, result, meta, brief or str(meta.get("brief") or ""),
                        elapsed=0.0, payload=payload)
        return

    # --- the key gate --------------------------------------------------------
    # In the team's sandbox the key is hidden, not missing, and the plan below needs none.
    if not key and not in_team_sandbox():
        print("no MANUS_API_KEY found — deep research is unavailable.")
        print("\nFALLBACK, in the order that costs least:")
        print("  1. `gtm.py discover` + `gtm.py harvest` for anything a competitor publishes.")
        print("  2. `gtm.py voices` for what buyers say in public.")
        print("  3. your own web search tool for the rest, citing the pages it returns.")
        print("\nSet MANUS_API_KEY in the repo-root .env to enable this command.")
        return

    if not brief:
        die("nothing to research — pass the brief as the first argument, "
            "or --collect <task_id> to re-read a finished task.")

    prompt = manus_prompt(brief, args.expect)

    # --- the spend gate ------------------------------------------------------
    if not args.go:
        print(f"# Deep research plan — {f.company} — {today()}")
        print(f"\nprofile:  {profile}   ({MANUS_CREDIT_ESTIMATE[profile]})")
        print(f"expect:   {args.expect or 'unspecified'} finding(s)")
        print(f"timeout:  {args.timeout}s")
        print(f"prompt:   {est_tokens(prompt)} est. tokens\n")
        print("--- prompt as it would be sent " + "-" * 44)
        print(prompt)
        print("-" * 74)
        print("\nNothing was sent and no credits were spent. To dispatch"
              + (" (an approver decides, through request_external):" if in_team_sandbox() else ":"))
        print(f'  uv run .cline/shared/scripts/gtm.py deep-research "<brief>" '
              f"--go --profile {profile}"
              + (f" --expect {args.expect}" if args.expect else ""))
        return

    # --- dispatch and poll ---------------------------------------------------
    if not key:
        die(hidden_key("MANUS_API_KEY", "gtm.py deep-research \"<brief>\" --go"))
    t0 = time.time()
    created = manus_dispatch(brief, args.expect, profile, key)
    task_id = created.get("task_id") or ""
    if not task_id:
        die(f"task.create returned no task_id: {json.dumps(created)[:300]}")
    task_url = created.get("task_url", "")
    eprint(f"dispatched {task_id} ({profile}) — {task_url}")

    status, detail = "running", {}
    wait, poll_n = 10.0, 0
    while time.time() - t0 < args.timeout:
        time.sleep(wait)
        poll_n += 1
        detail = manus_detail(task_id, key)
        status = (detail.get("status") or detail.get("task_status") or "").lower()
        eprint(f"  [{int(time.time() - t0):>5}s] {status}")
        if status in ("stopped", "error", "waiting"):
            break
        wait = min(wait * 1.35, 60.0) + random.uniform(0, 2)

    elapsed = time.time() - t0
    resume = f"  uv run .cline/shared/scripts/gtm.py deep-research --collect {task_id}"
    if status == "waiting":
        print(f"task {task_id} is waiting on a question from the agent. We do not answer it "
              f"from here — read it at {task_url}, answer there, then:\n{resume}")
        sys.exit(2)
    if status == "error":
        print(f"task {task_id} ended in error. See {task_url}")
        sys.exit(2)
    if status != "stopped":
        print(f"timed out after {int(elapsed)}s with the task still {status or 'running'}. "
              f"It keeps running at {task_url}. Collect it later:\n{resume}")
        sys.exit(2)

    events = manus_messages(task_id, key)
    result = manus_structured(events) or {}
    result, att = recover_from_attachments(
        result, events, args.expect or 0,
        deep_dirs(paths, today())["raw"] / f"{task_id}.attachments", key)
    meta = {"task_id": task_id, "status": status, "task_url": task_url,
            "share_url": created.get("share_url", ""),
            "credit_usage": detail.get("credit_usage"),
            "agent_profile": detail.get("agent_profile", profile),
            "collected_at": now_iso(), "brief": brief, **att}
    payload = {"_meta": meta, "result": result, "events": len(events)}
    score_and_write(args, paths, f, result, meta, brief, elapsed, payload)


def score_and_write(args, paths: Paths, f: Facts, result: dict, meta: dict,
                    brief: str, elapsed: float, payload: dict) -> None:
    """Tier-filter, fetch, quote-check, write, digest. Shared by a fresh run and
    by --collect, so a re-score exercises exactly the code a dispatch does."""
    when = today()
    d = deep_dirs(paths, when)
    d["raw"].mkdir(parents=True, exist_ok=True)
    task_id = meta.get("task_id") or "unknown"
    (d["raw"] / f"{task_id}.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False))

    raw_findings = [x for x in (result.get("findings") or []) if isinstance(x, dict)]
    not_found = [str(x) for x in (result.get("not_found") or [])]
    notes = str(result.get("notes") or "").strip()

    kept: list[dict] = []
    rejected: list[dict] = []
    for x in raw_findings:
        url = str(x.get("url") or "").strip()
        dom = domain_of(url)
        millish = any(dom == t or dom.endswith("." + t) for t in TIER_D_DOMAINS)
        if not url:
            rejected.append({**x, "reason": "no URL"})
        elif millish or str(x.get("tier") or "").upper() == "D":
            rejected.append({**x, "reason": f"Tier D ({dom or 'self-tagged'})"})
        else:
            kept.append(x)

    pages = fetch_many([x["url"] for x in kept], paths) if kept else []
    by_url = {p.url: p for p in pages}

    rows: list[dict] = []
    for x in kept:
        url = str(x["url"]).strip()
        p = by_url.get(url)
        quote = str(x.get("quote") or "").strip()
        if not p or not p.ok:
            state, why = "unreachable", (p.error if p else "not fetched")
        elif not quote:
            state, why = "unquoted", "the agent attached no quote"
        elif quote_found(quote, p.text):
            state, why = "ok", ""
        else:
            state, why = "unquoted", "quote absent from the text we extracted"
        rows.append({
            "claim": str(x.get("claim") or "").strip(),
            "url": url,
            "domain": domain_of(url),
            "publisher": str(x.get("publisher") or "").strip(),
            "published": str(x.get("published") or "").strip(),
            "quote": quote,
            "tier": str(x.get("tier") or "").upper(),
            "confidence": str(x.get("confidence") or "").lower(),
            "status": state,
            "note": why,
            "cache": f"research/.cache/pages/{cache_key(url)}.json" if p and p.ok else "",
        })
    rows.sort(key=lambda r: ({"ok": 0, "unquoted": 1, "unreachable": 2}[r["status"]],
                             r["domain"]))

    n_ok = sum(1 for r in rows if r["status"] == "ok")
    n_unq = sum(1 for r in rows if r["status"] == "unquoted")
    n_unr = sum(1 for r in rows if r["status"] == "unreachable")
    expect = args.expect or 0
    # The failure this exists for: a short return with nothing in not_found reads
    # exactly like a complete answer, and this agent's documented habit is to
    # under-deliver silently rather than to say it came up short.
    short = bool(expect and len(raw_findings) < expect and not not_found)

    out = {
        "generated": now_iso(),
        "slug": f.slug,
        "company": f.company,
        "brief": brief,
        "task": meta,
        "expected": expect or None,
        "returned": len(raw_findings),
        "corroborated": n_ok,
        "unquoted": n_unq,
        "unreachable": n_unr,
        "silent_shortfall": short,
        "findings_source": str(meta.get("findings_source") or "structured_output"),
        "structured_findings": meta.get("structured_findings"),
        "attachments": [a.get("filename") for a in meta.get("attachments") or []],
        "findings": rows,
        "rejected": rejected,
        "not_found": not_found,
        "agent_notes": notes,
        "elapsed_seconds": round(elapsed, 1),
    }
    (d["root"] / "findings.json").write_text(json.dumps(out, indent=2, ensure_ascii=False))
    (d["root"] / "findings.md").write_text(deep_findings_md(out), encoding="utf-8")

    # --- the digest ----------------------------------------------------------
    print(f"# Deep research — {f.company} — {when}")
    print(f"\ntask {task_id}  ·  {meta.get('agent_profile') or '?'}  ·  "
          f"{len(raw_findings)} returned"
          + (f" of {expect} asked" if expect else ""))
    print(f"{n_ok} corroborated · {n_unq} unquoted · {n_unr} unreachable · "
          f"{len(rejected)} rejected before fetching")
    src = out["findings_source"]
    if src.startswith("attachment:"):
        print(f"\n  !! READ FROM AN ATTACHMENT: the structured output held "
              f"{out['structured_findings']} finding(s); these {len(raw_findings)} were parsed")
        print(f"     from the agent's attached file {src.split(':', 1)[1]}. Every one went "
              "through the same fetch")
        print("     and quote check. A parse slip can only demote a finding to a lead, "
              "never promote one.")
    elif out["attachments"] and (short or not raw_findings):
        print(f"\n  !! The agent attached {len(out['attachments'])} file(s) "
              f"({', '.join(out['attachments'][:3])}) and none yielded findings.")
        print("     The run may hold more than the structured output shows: "
              "open the task before re-briefing.")
    if short:
        print(f"\n  !! SHORT RETURN: {len(raw_findings)} findings against {expect} asked, "
              "with `not_found` empty.")
        print("     This agent under-delivers silently. Treat the run as incomplete: "
              "re-brief the gaps")
        print("     yourself rather than reading the shortfall as 'there was nothing there'.")
    print()
    for i, r in enumerate(rows, 1):
        mark = {"ok": "+", "unquoted": "?", "unreachable": "x"}[r["status"]]
        pub = f", {r['published']}" if r["published"] else ""
        print(f"{mark} {i}. [{r['status']}] {r['claim'][:100]}")
        print(f"     {r['publisher'] or r['domain']}{pub} — {r['url']}")
        if r["note"]:
            print(f"     {r['note']}")
    if rejected:
        print("\nrejected before any fetch:")
        for x in rejected:
            print(f"  - {x.get('reason')}: {str(x.get('claim') or x.get('url'))[:80]}")
    if not_found:
        print("\nthe agent reports it could not find:")
        for s in not_found:
            print(f"  - {s}")
    if notes:
        print(f"\nagent notes (its own account of the run, unverified):\n  {notes[:600]}")

    print("\nonly the corroborated findings may be cited, and they cite the underlying")
    print("source, never the research agent. The rest are leads.")
    print(f"\nwritten: {(d['root'] / 'findings.md').relative_to(paths.root)}")
    tail = blocked_tail(paths)
    if tail:
        print(tail)

    if args.to_wiki:
        deep_to_wiki(paths, f, rows, meta)

    cu = meta.get("credit_usage")
    eprint(f"--- credits: {cu if cu is not None else 'not reported'} · "
           f"{int(elapsed)}s wall · payload kept out of context in "
           f"{(d['raw'] / (task_id + '.json')).relative_to(paths.root)}")


def deep_findings_md(out: dict) -> str:
    """The tracked record. Findings live in tables and quotes in blockquotes,
    which is also what keeps `verify`'s prose gates off material we are quoting
    rather than writing."""
    L = [
        "---",
        f"generated: {out['generated']}",
        f"slug: {out['slug']}",
        f"task_id: {out['task'].get('task_id', '')}",
        f"agent_profile: {out['task'].get('agent_profile', '')}",
        "---",
        "",
        f"# Deep research — {out['company']} — {out['generated'][:10]}",
        "",
        "An external research agent proposed these findings. Every URL below was fetched",
        "by `gtm.py` and every quote checked against the text we extracted ourselves.",
        "A corroborated finding may be cited, and it cites the underlying source, never",
        "the research agent. Everything else on this page is a lead.",
        "",
        "## The brief",
        "",
    ]
    for ln in (out["brief"] or "(none recorded)").splitlines() or ["(none recorded)"]:
        L.append(f"> {ln}")
    L += [
        "",
        "## Result",
        "",
        "| Measure | Value |",
        "|---|---|",
        f"| Returned | {out['returned']} |",
        f"| Asked for | {out['expected'] or 'unspecified'} |",
        f"| Corroborated | {out['corroborated']} |",
        f"| Quote did not match | {out['unquoted']} |",
        f"| Page unreachable | {out['unreachable']} |",
        f"| Rejected before fetching | {len(out['rejected'])} |",
    ]
    src = out.get("findings_source") or "structured_output"
    if src.startswith("attachment:"):
        L.append(f"| Read from | the agent's attached `{src.split(':', 1)[1]}`; the structured "
                 f"output held {out.get('structured_findings')} |")
    L.append("")
    if out["silent_shortfall"]:
        L += [
            "**Short return.** Fewer findings came back than were asked for, and the agent",
            "listed nothing it could not find. This agent's documented failure is to",
            "under-deliver without saying so, so read this run as incomplete rather than as",
            "evidence that the material does not exist.",
            "",
        ]
    L += ["## Corroborated", ""]
    ok = [r for r in out["findings"] if r["status"] == "ok"]
    if not ok:
        L.append("None. Nothing from this run may be cited.")
    else:
        L += ["| Claim | Source | Published | Tier |", "|---|---|---|---|"]
        for r in ok:
            L.append(f"| {md_cell(r['claim'])} | [{md_cell(r['publisher'] or r['domain'])}]"
                     f"({r['url']}) | {r['published'] or '-'} | {r['tier'] or '-'} |")
        L += ["", "### Verified quotes", ""]
        for r in ok:
            L.append(f"- {r['url']}")
            for ln in (r["quote"] or "").splitlines():
                L.append(f"  > {ln}")
            L.append("")
    leads = [r for r in out["findings"] if r["status"] != "ok"]
    L += ["", "## Leads — not citable", ""]
    if not leads:
        L.append("None.")
    else:
        L += ["| Claim | URL | Why not |", "|---|---|---|"]
        for r in leads:
            L.append(f"| {md_cell(r['claim'])} | {r['url']} | {md_cell(r['note'])} |")
    if out["rejected"]:
        L += ["", "## Rejected before fetching", "",
              "| Claim | Reason |", "|---|---|"]
        for x in out["rejected"]:
            L.append(f"| {md_cell(str(x.get('claim') or x.get('url') or ''))} "
                     f"| {md_cell(str(x.get('reason') or ''))} |")
    L += ["", "## Reported as not found", ""]
    if out["not_found"]:
        for s in out["not_found"]:
            L.append(f"- {s}")
    else:
        L.append("The agent listed nothing.")
    if out["agent_notes"]:
        L += ["", "## The agent's own account of the run", "",
              "Unverified, and quoted rather than adopted.", ""]
        for ln in out["agent_notes"].splitlines():
            L.append(f"> {ln}")
    return "\n".join(L) + "\n"


def md_cell(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).replace("|", "\\|").strip()


def deep_to_wiki(paths: Paths, f: Facts, rows: list[dict], meta: dict) -> None:
    """Hand corroborated findings to the wiki's existing candidate queue.

    Nothing gets a privileged path in: these land beside the sweep's own
    candidates and still reach the vault only through `wiki-inbox --pick`, which
    refetches every URL itself. Nothing goes to chatter either — `wiki-signals`
    ranks on distinct authors, and rows with no author would corrupt that count.
    """
    d = wiki_dirs(paths)
    lens: dict = {}
    lp = d["work"] / "lens.json"
    if lp.exists():
        try:
            lens = json.loads(lp.read_text())
        except json.JSONDecodeError:
            lens = {}
    dpat = lens_gate(lens, f.category)

    accepted: set[str] = set()
    if d["accepted"].exists():
        try:
            accepted = set(json.loads(d["accepted"].read_text()).get("accepted", []))
        except json.JSONDecodeError:
            accepted = set()

    cand_path = d["work"] / "sweep-candidates.json"
    existing: dict = {"generated": now_iso(), "candidates": [], "seen": []}
    if cand_path.exists():
        try:
            existing = json.loads(cand_path.read_text())
        except json.JSONDecodeError:
            pass
    have = {c.get("url") for c in existing.get("candidates", [])}

    added, off_lens, dupes = 0, 0, 0
    for r in rows:
        if r["status"] != "ok":
            continue
        if r["url"] in have or r["url"] in accepted:
            dupes += 1
            continue
        if dpat and not dpat.search(f"{r['claim']} {r['quote']}"):
            off_lens += 1
            continue
        existing.setdefault("candidates", []).append({
            "source": "manus",
            "term": "",
            "title": r["claim"][:120] or r["publisher"] or r["domain"],
            "url": r["url"],
            "date": r["published"] or today(),
            "points": 0,
            "thread": meta.get("task_url", ""),
            "excerpt": r["quote"][:1200],
        })
        have.add(r["url"])
        added += 1

    existing["generated"] = now_iso()
    d["work"].mkdir(parents=True, exist_ok=True)
    cand_path.write_text(json.dumps(existing, indent=2, ensure_ascii=False))
    print(f"\n--to-wiki: {added} candidate(s) added to "
          f"{cand_path.relative_to(paths.root)} "
          f"({off_lens} below the lens, {dupes} already known).")
    print("They enter the vault only through `gtm.py wiki-inbox --pick <n...>`, "
          "which refetches each one.")


# ---------------------------------------------------------------- render-refs

_TIER_TAIL = re.compile(r"\s*\((?:tier|Tier)\s+[A-D][^)]*\)\s*$")


def short_name(row: dict) -> str:
    """The name a reader sees for a ledger row: its Short cell, else the first five words
    of the title with the tier note trimmed. The fallback is readable, not good; a
    backfilled Short column is what makes the links read well."""
    if row.get("short"):
        return row["short"]
    title = _TIER_TAIL.sub("", row["title"]).strip()
    words = title.split()
    return " ".join(words[:5]) + ("..." if len(words) > 5 else "")


def render_reader_refs(doc: str, sources: list[dict], assumptions: list[dict]) -> tuple[str, list[str]]:
    """Return (text with [S#]/[A#] turned into reader forms, ids that resolve to nothing).

    [S1][S2] becomes ([Name1](url1), [Name2](url2)); a lone [S1] becomes [Name](url).
    [A#] becomes an explicit "unvalidated assumption" marker, never bare claim text, so an
    assumption cannot read as a fact. [Inferred] and [Assumption] describe themselves and
    pass through untouched."""
    by_s = {r["id"]: r for r in sources}
    by_a = {r["id"]: r for r in assumptions}
    missing: list[str] = []

    def link(sid: str) -> str:
        row = by_s.get(sid)
        if not row:
            missing.append(sid)
            return f"[{sid}]"
        return f"[{short_name(row)}]({row['url']})"

    def run(m: re.Match) -> str:
        ids = re.findall(r"S\d+", m.group(0))
        links = [link(i) for i in ids]
        return links[0] if len(links) == 1 else "(" + ", ".join(links) + ")"

    def assume(m: re.Match) -> str:
        row = by_a.get(m.group(1))
        if not row:
            missing.append(m.group(1))
            return m.group(0)
        words = row["assumption"].split()
        claim = " ".join(words[:14]) + ("..." if len(words) > 14 else "")
        return f"(unvalidated assumption: {claim})"

    out = re.sub(r"(?:\[S\d+\]){1,}", run, doc)
    out = re.sub(r"\[(A\d+)\]", assume, out)
    return out, sorted(set(missing))


_EXPORT_DROP = re.compile(
    r"^(source ledger|assumption ledger|references|appendix|appendices|amendment log|"
    r"review history|decision log|changelog|change log)\b", re.I)


def reader_export_body(doc: str, sources: list[dict], assumptions: list[dict]) -> str:
    """The reader body of a document, for export to .docx and .pdf.

    Drops the frontmatter, the ledgers, appendices and logs a reader never asked for,
    and every <!-- internal --> ... <!-- /internal --> block, then turns tags into
    named links. A tag with no ledger row is dropped rather than left bare: the
    export is for a person, and the gated source keeps the tag for `verify`."""
    body = re.sub(r"^---\n.*?\n---\n?", "", doc, count=1, flags=re.S)
    body = re.sub(r"<!--\s*internal\s*-->.*?<!--\s*/internal\s*-->", "", body, flags=re.S | re.I)
    body = re.sub(r"<!--.*?-->", "", body, flags=re.S)
    out: list[str] = []
    skip_level = 0
    for line in body.splitlines():
        h = re.match(r"^(#{1,6})\s+(?:\d+\.\s*)?(.*)$", line)
        if h:
            level = len(h.group(1))
            if skip_level and level <= skip_level:
                skip_level = 0
            if not skip_level and level >= 2 and _EXPORT_DROP.match(h.group(2).strip()):
                skip_level = level
                continue
        if not skip_level:
            out.append(line)
    # A lone tag becomes a bracketed link, so the source's name does not run into the sentence.
    joined = re.sub(r"(?<!\])\[(S\d+)\](?!\[S\d)", r"([\1])", "\n".join(out))
    text, missing = render_reader_refs(joined, sources, assumptions)
    for sid in missing:
        text = text.replace(f"([{sid}])", "")
        text = text.replace(f"[{sid}]", "")
    return re.sub(r"\n{3,}", "\n\n", text).strip() + "\n"


def _assumption_clause(text: str, cap: int = 20) -> str:
    """An assumption short enough to sit inside a sentence: its first clause, whole.

    Cutting at a word count left fragments a reader stumbles on ("... a weekly
    sourced update, and their"). A clause too long even so is cut at `cap` words."""
    first = re.split(r"[;.:]\s|,\s+(?:and|but|so|because|which|while)\s", " ".join(text.split()), maxsplit=1)[0].rstrip(" ,")
    words = first.split()
    out = " ".join(words[:cap]) if len(words) > cap else first
    # A cut inside a bracket keeps what came before it.
    if out.count("(") > out.count(")"):
        out = out[: out.rfind("(")].rstrip(" ,")
    return out


def cmd_render_refs(args, paths: Paths) -> None:
    """Write a reader copy of a document, with source tags turned into named links.

    The source file keeps [S#]; `verify` resolves it. The copy, <name>.reader.md, is
    generated, untracked and never edited. An `audience: external` document keeps its
    numbered References table and is refused here."""
    spec = parse_spec_md(paths.spec_md) if paths.spec_md.exists() else None
    if args.ledgers:
        print(json.dumps({
            "sources": {r["id"]: {"name": short_name(r), "url": r["url"]} for r in (spec.sources if spec else [])},
            "assumptions": {r["id"]: _assumption_clause(r["assumption"]) for r in (spec.assumptions if spec else [])},
        }, ensure_ascii=False))
        return
    if args.export:
        if not args.file:
            die("--export needs a file")
        target = Path(args.file)
        if not target.exists():
            die(f"{target} not found")
        doc = target.read_text()
        sources = dedupe_rows(extract_ledger(doc) + (spec.sources if spec else []))
        assumptions = dedupe_rows(extract_assumption_ledger(doc) + (spec.assumptions if spec else []))
        sys.stdout.write(reader_export_body(doc, sources, assumptions))
        return
    if args.refs:
        target = Path(args.file) if args.file else None
        sources = extract_ledger(target.read_text()) if target else []
        if not sources and spec:
            sources = spec.sources
        by_s = {r["id"]: r for r in sources}
        rc = 0
        for sid in args.refs:
            row = by_s.get(sid.upper())
            if not row:
                print(f"{sid}: no ledger row")
                rc = 1
                continue
            print(f"{sid}: [{short_name(row)}]({row['url']})  {row['title']}")
        sys.exit(rc)

    if args.stale:
        _render_refs_stale(spec)
        return
    if not args.file:
        die("give a file to render, or --refs S1 S2 to resolve tags for chat")
    target = Path(args.file)
    if not target.exists():
        die(f"{target} not found")
    if target.name.endswith(".reader.md"):
        die("that is already a reader copy; render its source file")
    out, bare, err = _render_reader_copy(target, spec)
    if err:
        die(err)
    print(f"wrote {out}")
    if bare:
        print(f"note: {bare} ledger row(s) have no Short name, so their links use a trimmed title")


def _render_reader_copy(target: Path, spec) -> tuple[Path | None, int, str | None]:
    """Render one source file to <name>.reader.md. Returns (out, bare-row count, error)."""
    doc = target.read_text()
    fm = re.match(r"^---\n(.*?)\n---", doc, re.S)
    meta = (yaml.safe_load(fm.group(1)) or {}) if fm else {}
    if str(meta.get("audience", "")).strip().lower() == "external":
        return None, 0, "audience: external documents keep their numbered References table; not rendered here"
    sources = extract_ledger(doc) or (spec.sources if spec else [])
    assumptions = extract_assumption_ledger(doc) or (spec.assumptions if spec else [])
    text, missing = render_reader_refs(doc, sources, assumptions)
    if missing:
        return None, 0, f"{target}: tags resolve to no ledger row: {', '.join(missing)}"
    out = target.with_name(target.stem + ".reader.md")
    out.write_text(text)
    return out, sum(1 for r in sources if not r.get("short")), None


def _render_refs_stale(spec) -> None:
    """Re-render every reader copy whose source changed after it was written.

    Reader copies are gitignored, so a `git pull` that brings a newer source (a remote team run,
    say) leaves the local copy behind. This finds each existing <name>.reader.md, compares it with
    <name>.md, and renders again where the source is newer. The post-merge hook runs it."""
    try:
        listed = subprocess.run(
            ["git", "ls-files", "--others", "--ignored", "--exclude-standard", "--",
             "*.reader.md", ":!:**/node_modules/**"],
            capture_output=True, text=True, check=True).stdout.split()
    except (OSError, subprocess.CalledProcessError) as e:
        die(f"git ls-files failed: {e}")
    refreshed = failed = 0
    for rel in listed:
        copy = Path(rel)
        source = copy.with_name(copy.name[: -len(".reader.md")] + ".md")
        if not source.exists() or source.stat().st_mtime <= copy.stat().st_mtime:
            continue
        out, _, err = _render_reader_copy(source, spec)
        if err:
            print(f"stale, not refreshed: {copy} ({err})")
            failed += 1
        else:
            print(f"refreshed {out}")
            refreshed += 1
    if not refreshed and not failed:
        print(f"{len(listed)} reader copies, none stale")


# ---------------------------------------------------------------- memory-check (the memory contract)
#
# The memory bank this replaced went stale because nothing checked it. It carried a commit count, a
# PR number and a set of byte sizes, every one of which a command answers for free, and every one of
# them was wrong by the time anybody read it. Every other invariant in this repo is held by
# something that exits non-zero, so the memory contract is held that way too.
#
# Three things get checked, in the order they can hurt:
#
#   1. Claude Code writes where the repo reads. The setting is per-machine, easy to omit, and its
#      failure is silent: memories land in ~/.claude/projects/<cwd>/memory/, where Cline and Codex
#      cannot see them and git does not track them.
#   2. The index and the files agree. MEMORY.md is what loads at session start, so a fact whose
#      index line is missing is a fact nothing will recall.
#   3. No memory stores what a command produces. That is the rule the bank broke, so every pattern
#      this catches is reported with the command that answers it instead.


MC_DIRNAME = "memory"
MC_INDEX = "MEMORY.md"
MC_TYPES = {"user", "feedback", "project", "reference"}

# The sources Claude Code resolves `autoMemoryDirectory` through, in its own order (2.1.283, `Lb()`):
# the first that sets the key wins. `projectSettings` (.claude/settings.json) is deliberately absent
# here because the binary ignores the key there for security. _mc_project_trap reports a value
# sitting in that file instead, since it looks configured and is not.
MC_POLICY_SETTINGS = ("/Library/Application Support/ClaudeCode/managed-settings.json"
                      if sys.platform == "darwin" else "/etc/claude-code/managed-settings.json")
MC_SETTINGS_CHAIN: list[tuple[str, str]] = [
    ("policySettings", MC_POLICY_SETTINGS),
    ("localSettings", ".claude/settings.local.json"),
    ("userSettings", "~/.claude/settings.json"),
]

# What a memory must never carry, because a command answers it and the answer moves. The command is
# part of the message: a finding that only says "don't" is a finding that gets ignored. A SHA
# pattern needs at least one digit, or ordinary hex-lettered words ("defaced") match it.
MC_DERIVED: list[tuple[str, "re.Pattern[str]", str, str]] = [
    ("commit-sha", re.compile(r"\b(?=[0-9a-f]{7,40}\b)[0-9a-f]*\d[0-9a-f]*\b"),
     "a commit SHA", "git log / git show"),
    ("commit-count", re.compile(r"\b\d+\s+commits?\s+(?:ahead|behind)\b", re.I),
     "a commit count", "git rev-list --count origin/main..main"),
    ("byte-count", re.compile(r"\b\d[\d,]*\s*(?:bytes|KB|MB)\b", re.I),
     "a file size", "wc -c"),
    ("pr-number", re.compile(r"\bPRs?\s*#\d+", re.I),
     "a PR number", "gh pr list"),
    ("version-pin", re.compile(r"\bv\d+\.\d+(?:\.\d+)?\b"),
     "a version string", "the document's own frontmatter"),
]


@dataclasses.dataclass
class MCFinding:
    level: str          # FAIL | WARN
    rule: str
    file: str
    line: int
    message: str


def _mc_rel(root: Path, p: Path) -> str:
    try:
        return str(p.relative_to(root))
    except ValueError:
        return str(p)


def _mc_read_json(path: Path) -> "tuple[dict | None, str | None]":
    """Parsed settings, or (None, reason). A missing file is not an error: most clones have none."""
    if not path.is_file():
        return None, None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return (data if isinstance(data, dict) else {}), None
    except Exception as e:
        return None, f"{type(e).__name__}: {e}"


def _mc_expand(raw: str) -> "tuple[Path | None, bool]":
    """`autoMemoryDirectory` as Claude Code expands it (2.1.283, `hd(dir, true)`).

    Only a `~/` prefix is expanded. Every other value is normalised and returned with no base
    directory joined, so a relative value resolves against the process cwd at runtime. Returns
    (path, was_absolute); a relative value comes back (None, False), which is a failure and not a
    default, because the same setting would write to website/memory in a session started there.
    """
    s = raw.strip() if isinstance(raw, str) else ""
    if not s:
        return None, False
    if s.startswith("~/") or s.startswith("~\\"):
        return (Path.home() / s[2:]).resolve(), True
    p = Path(s)
    return (p.resolve(), True) if p.is_absolute() else (None, False)


def _mc_project_trap(root: Path, findings: list[MCFinding]) -> None:
    """A value in the checked-in .claude/settings.json reads as configured and is ignored.

    Quoting the 2.1.283 schema: "Ignored if set in projectSettings (checked-in
    .claude/settings.json) for security." The binary keeps its own list of files doing this
    (`rer()`) in order to warn. So does this gate, because the alternative is a repo that looks
    wired up and silently is not.
    """
    p = root / ".claude" / "settings.json"
    data, err = _mc_read_json(p)
    if err or not data:
        return
    if data.get("autoMemoryDirectory") is not None:
        findings.append(MCFinding(
            "FAIL", "setting-ignored-here", _mc_rel(root, p), 0,
            "autoMemoryDirectory is set in the checked-in settings.json, where Claude Code "
            "ignores it for security. Move it to .claude/settings.local.json, which is "
            "per-machine and untracked."))


def _mc_effective(root: Path, findings: list[MCFinding]) -> dict:
    """Which directory Claude Code will actually write memories to.

    Walks MC_SETTINGS_CHAIN in Claude Code's own order and takes the first source that sets the key,
    reporting a relative value as a failure on the way. Returns {"source", "file", "raw", "path"},
    file being the settings file that set the key, and path None when nothing usable sets it.
    """
    for source, loc in MC_SETTINGS_CHAIN:
        p = Path(loc).expanduser() if loc.startswith(("~", "/")) else root / loc
        data, err = _mc_read_json(p)
        if err:
            findings.append(MCFinding(
                "FAIL", "settings-unreadable", _mc_rel(root, p), 0,
                f"{source} is not valid JSON ({err}), so Claude Code cannot read the memory "
                f"directory out of it"))
            continue
        if not data:
            continue
        raw = data.get("autoMemoryDirectory")
        if raw is None:
            continue
        path, absolute = _mc_expand(raw)
        if not absolute:
            findings.append(MCFinding(
                "FAIL", "relative-path", _mc_rel(root, p), 0,
                f"{source} sets autoMemoryDirectory to {raw!r}, which is relative. Claude Code "
                f"normalises it without joining a base directory, so it resolves against whatever "
                f"directory the session started in. Use an absolute path."))
            return {"source": source, "file": _mc_rel(root, p), "raw": raw, "path": None}
        return {"source": source, "file": _mc_rel(root, p), "raw": raw, "path": path}
    return {"source": None, "file": None, "raw": None, "path": None}


def _mc_frontmatter(text: str) -> "tuple[dict | None, str]":
    """(fields, "") or (None, reason). Unlike read_doc_frontmatter this reports a malformed
    header, because for a memory file the header is the contract rather than a convenience."""
    m = re.match(r"^---\n(.*?)\n---", text, re.S)
    if not m:
        return None, "no YAML frontmatter"
    try:
        fm = yaml.safe_load(m.group(1))
    except Exception as e:
        return None, f"unparseable YAML ({type(e).__name__})"
    if not isinstance(fm, dict):
        return None, "frontmatter is not a mapping"
    return fm, ""


def _mc_check_files(mem: Path, root: Path, findings: list[MCFinding]) -> dict:
    """The index against the files, and each file against the contract."""
    index = mem / MC_INDEX
    files = sorted(p for p in mem.glob("*.md") if p.name != MC_INDEX)
    stems = {p.stem for p in files}

    linked: dict[str, int] = {}
    if not index.is_file():
        findings.append(MCFinding(
            "FAIL", "index-missing", _mc_rel(root, index), 0,
            f"{MC_INDEX} is what loads at session start; without it nothing is recalled on demand"))
    else:
        for n, line in enumerate(index.read_text(encoding="utf-8").splitlines(), 1):
            for m in re.finditer(r"\]\(([^)]+\.md)\)", line):
                # `./foo.md` and `foo.md` name the same file; compare the normalised form.
                linked.setdefault(os.path.normpath(m.group(1)), n)

    for target, n in linked.items():
        if not (mem / target).is_file():
            findings.append(MCFinding(
                "FAIL", "index-points-nowhere", _mc_rel(root, index), n,
                f"the index links {target}, which does not exist. Delete the line or write the "
                f"file."))

    for p in files:
        rel = _mc_rel(root, p)
        if p.name not in linked:
            findings.append(MCFinding(
                "FAIL", "not-indexed", rel, 0,
                f"no line in {MC_INDEX} points at this file, so it is never recalled. Add "
                f"`- [Title]({p.name}) — hook`."))
        text = p.read_text(encoding="utf-8")
        fm, why = _mc_frontmatter(text)
        if fm is None:
            findings.append(MCFinding("FAIL", "bad-frontmatter", rel, 1,
                                      f"{why}; a memory needs name, description and metadata.type"))
            continue
        name = fm.get("name")
        if name != p.stem:
            findings.append(MCFinding(
                "FAIL", "name-mismatch", rel, 1,
                f"name: {name!r} does not match the filename slug {p.stem!r}; [[links]] resolve by "
                f"name, so they would dangle"))
        if not str(fm.get("description") or "").strip():
            findings.append(MCFinding(
                "FAIL", "no-description", rel, 1,
                "description: is what recall reads to decide relevance, so it cannot be empty"))
        meta = fm.get("metadata") if isinstance(fm.get("metadata"), dict) else {}
        mtype = (meta or {}).get("type")
        if mtype not in MC_TYPES:
            findings.append(MCFinding(
                "FAIL", "bad-type", rel, 1,
                f"metadata.type is {mtype!r}; it must be one of {', '.join(sorted(MC_TYPES))}"))

        body = strip_frontmatter(text)
        offset = len(text.splitlines()) - len(body.splitlines())
        for n, line in enumerate(body.splitlines(), 1 + offset):
            if line.lstrip().startswith(("`", ">", "|")) or "](" in line:
                continue          # a quoted command or a link names the source, it does not store it
            for rule, pat, what, cmd in MC_DERIVED:
                m = pat.search(line)
                if m:
                    findings.append(MCFinding(
                        "WARN", f"derived:{rule}", rel, n,
                        f"carries {what} ({m.group(0)!r}), which goes stale on its own. Name the "
                        f"command instead: {cmd}"))
                    break
        for m in re.finditer(r"\[\[([^\]]+)\]\]", body):
            if m.group(1) not in stems:
                findings.append(MCFinding(
                    "WARN", "dangling-link", rel, 0,
                    f"[[{m.group(1)}]] matches no file. The contract allows this as a marker for a "
                    f"memory worth writing, so it is only a note."))

    return {"files": len(files), "indexed": len(linked)}


def cmd_memory_check(args, paths: Paths) -> None:
    """The memory gate: the directory is shared, the index is honest, nothing derivable is stored."""
    root = paths.root
    mem = root / (args.dir or MC_DIRNAME)
    findings: list[MCFinding] = []

    if not mem.is_dir():
        # A clone that has not started has nothing to check, and this gate is not a demand that it
        # adopt the system. Silence and exit 0.
        if args.json:
            print(json.dumps({"memory_dir": None, "findings": []}, indent=2))
        else:
            print(f"No {MC_DIRNAME}/ directory — nothing to check.")
        sys.exit(0)

    eff = _mc_effective(root, findings)
    _mc_project_trap(root, findings)
    expected = mem.resolve()

    if eff["path"] is None and eff["source"] is None:
        # Cline and Codex read memory/ through AGENTS.md and work without the setting; only Claude
        # Code's own writes land elsewhere. So this is a warning with the fix, not a failure.
        findings.append(MCFinding(
            "WARN", "not-configured", ".claude/settings.local.json", 0,
            f'no source sets autoMemoryDirectory, so Claude Code writes to its per-project default '
            f'instead of {_mc_rel(root, expected)}. Add: {{"autoMemoryDirectory": '
            f'"{expected}", "autoDreamEnabled": false}}'))
    elif eff["path"] is not None and eff["path"] != expected:
        findings.append(MCFinding(
            "FAIL", "points-elsewhere", eff["file"], 0,
            f'{eff["source"]} points memory at {eff["path"]}, not {expected}. Claude would write '
            f'where nothing reads. Set it to "{expected}".'))

    stats = _mc_check_files(mem, root, findings)

    fails = [f for f in findings if f.level == "FAIL"]
    warns = [f for f in findings if f.level == "WARN"]

    if args.json:
        print(json.dumps({"memory_dir": str(expected), "effective": str(eff["path"] or ""),
                          "source": eff["source"], "stats": stats,
                          "findings": [dataclasses.asdict(f) for f in findings]}, indent=2))
        sys.exit(1 if fails else 0)

    print(f"# Memory check — {_mc_rel(root, expected)}\n")
    print(f"Files: {stats['files']} memories, {stats['indexed']} index lines")
    where_set = f"  ·  via {eff['source']}" if eff["source"] else ""
    if eff["path"]:
        effective = str(eff["path"])
    elif eff["source"]:
        effective = f"{eff['raw']!r}, which is unusable (see below)"
    else:
        effective = "unset (Claude Code's per-project default)"
    print(f"Effective directory: {effective}{where_set}")

    by_rule: dict[str, list[MCFinding]] = {}
    for f in findings:
        by_rule.setdefault(f.rule, []).append(f)
    for rule in sorted(by_rule, key=lambda r: (by_rule[r][0].level != "FAIL", r)):
        items = by_rule[rule]
        print(f"\n{items[0].level}  {rule}  ({len(items)})")
        for f in items[:12]:
            where = f"{f.file}:{f.line}" if f.file and f.line else (f.file or "-")
            print(f"  {where}  {f.message}")
        if len(items) > 12:
            print(f"  ... and {len(items) - 12} more")

    print(f"\n{len(fails)} failures, {len(warns)} warnings.")
    if not fails:
        print("Memory holds: every tool reads the same directory, the index names every file, and "
              "each file's header is the one the contract asks for.")
    sys.exit(1 if fails else 0)


# ---------------------------------------------------------------- gtm-os (outbound: contract, score, pull)
#
# The engine's side of the outbound loop. Execution is rented (Clay, a CRM, a sequencer); what
# the engine owns is the versioned ICP as rules, the one scoring function every tool calls, and
# the reading of results back. The doctrine, and the boundary this code enforces, is
# .cline/shared/references/gtm-os.md: no personal data enters the repo or passes the scorer.

# Field names a scored row may never carry. The scorer works on accounts, so a row holding any of
# these is refused rather than cleaned: a caller sending them has wired Clay wrong, and silently
# dropping the field would hide that.
GTMOS_PERSON_FIELDS = {
    "email", "email_address", "work_email", "personal_email", "first_name", "last_name",
    "full_name", "person_name", "phone", "phone_number", "mobile", "linkedin_url",
    "linkedin_profile", "person_linkedin", "title_of_person", "contact_name",
}
GTMOS_CHANNELS = ("email", "linkedin", "x", "ads", "inbound", "referral")
GTMOS_REPLY_CATEGORIES = ("interested", "not_now", "not_fit", "unsubscribe", "out_of_office",
                          "referral", "bounce")
# Where a company stands in the loop. The engine sets the first four from `accounts`; the
# sequencer's CRM sync and a person move it on. A signal reject is never pushed: it is a count.
GTMOS_STAGES = ("to_enrich", "below_bar", "qualifies", "disqualified", "batched", "contacted",
                "replied", "deal")
# A contract field's value lands on the CRM company as `fit_<field>`, so the record shows what
# the score read without a second lookup.
GTMOS_FIT_PREFIX = "fit_"
GTMOS_OPS = ("in", "contains_any", "gte", "lte", "within_days", "true")
GTMOS_TAG = re.compile(r"\[(S\d+|A\d+|Inferred|Assumption)\]")
GTMOS_VERSION = re.compile(r"^[\w.-]+@[0-9a-f]{10}$")

# The attributes `pipeline-pull --setup` creates in the CRM. Attribution needs the first four on
# both the account and the deal: without the contract version and the source signal on a deal,
# pipeline cannot be traced back to the ICP that chose the account, and the loop is cosmetic.
GTMOS_CRM_FIELDS: dict[str, list[tuple[str, str, str]]] = {
    "companies": [
        ("icp_contract_version", "text", "ICP contract version that scored this account"),
        ("icp_segment", "text", "Segment id from the ICP contract"),
        ("icp_score", "number", "Score from the engine's /score endpoint, 0-100"),
        ("source_signal", "text", "Signal id from signals.yaml that surfaced the account"),
        ("outbound_channel", "text", "First outbound channel: email, linkedin, x, ads"),
        ("outbound_batch", "text", "Approved batch id the account went out in"),
        ("outbound_block", "text", "Messaging block id the first touch used"),
        ("outbound_stage", "text", "Engine stage: to_enrich, below_bar, qualifies, disqualified, "
                                   "then batched, contacted, replied as the loop moves it"),
        ("outbound_summary", "text", "One line on what the company does, from its homepage"),
        ("outbound_fails", "text", "Required gates the account fails, then fields still missing"),
        ("signal_date", "text", "Date of the event the source signal saw"),
        ("signal_detail", "text", "The event the source signal saw, in one line"),
        ("signal_url", "text", "The page that reports the event"),
        ("warm_paths", "number", "Connections our connectors have at the company (warm-paths)"),
        ("warm_buyer_paths", "number", "Of those, connections holding a target persona's title"),
        ("warm_strength", "number", "Best path strength: The Swarm's, or 1-3 set by hand"),
        ("warm_groups", "text", "Connector groups with a path: employees, investors, advisors, "
                                "customers, portfolio, others"),
        ("intro_status", "text", "Set by a person: asked, introduced, meeting, declined, no_reply"),
        ("intro_group", "text", "Set by a person: the group of the connector who was asked"),
    ],
    "deals": [
        ("icp_contract_version", "text", "Copied from the company when the deal opens"),
        ("icp_segment", "text", "Copied from the company when the deal opens"),
        ("source_signal", "text", "Copied from the company when the deal opens"),
        ("outbound_channel", "text", "Copied from the company when the deal opens"),
        ("outbound_block", "text", "Copied from the company when the deal opens"),
    ],
    "people": [
        ("reply_category", "text", "interested, not_now, not_fit, unsubscribe, "
                                   "out_of_office, referral, bounce"),
        ("outbound_batch", "text", "Approved batch id the contact was sent in"),
        ("outbound_block", "text", "Messaging block id the contact was sent"),
        ("contact_source", "text", "Where the contact came from (GDPR-ready)"),
        ("lawful_basis", "text", "Lawful basis for contact (GDPR-ready; unused US-first)"),
    ],
}


def gtmos_dir(paths: Paths) -> Path:
    return paths.out / "gtm-os"


def _gtmos_slug(paths: Paths) -> None:
    if paths.spec_md.exists():
        paths.slug = parse_spec_md(paths.spec_md).slug


def _gtmos_norm(v: Any) -> Any:
    """Lower-case strings, split comma lists, so Clay's text columns compare cleanly."""
    if isinstance(v, str):
        s = v.strip().lower()
        return [p.strip() for p in s.split(",") if p.strip()] if "," in s else s
    if isinstance(v, list):
        return [str(x).strip().lower() for x in v if str(x).strip()]
    return v


def gtmos_key(k: Any) -> str:
    """Clay exports display headers ("Last Funding Date"); the contract names snake_case fields.
    Both the matcher and the person-field guard compare on this form, so a header cannot slip
    past the guard by its spelling."""
    return re.sub(r"[^a-z0-9]+", "_", str(k).strip().lower()).strip("_")


def _gtmos_present(v: Any) -> bool:
    return v not in (None, "", [], {}) and not (isinstance(v, str) and v.strip() == "")


def gtmos_match(crit: dict, record: dict) -> bool | None:
    """True or False for a criterion against a row, None when the row lacks the field.

    None is not False: an absent field is a gap in the enrichment, and the scorer reports it as
    `missing` so the Clay table shows which column would move the score.
    """
    raw = record.get(crit["field"])
    if not _gtmos_present(raw):
        return None
    op, want, got = crit["op"], crit.get("value"), _gtmos_norm(raw)
    have = got if isinstance(got, list) else [got]
    if op == "true":
        # Explicit values only. Free text such as "No public evidence found" is neither, and
        # counting it as true would score an enrichment's shrug as a signal.
        s = str(got).strip().lower()
        if s in ("true", "yes", "y", "1"):
            return True
        if s in ("false", "no", "n", "0"):
            return False
        return None
    if op == "in":
        wanted = {str(w).lower() for w in want}
        return any(str(h) in wanted for h in have)
    if op == "contains_any":
        # Whole words, so `us` does not match "Australia" and `api` does not match "capital".
        text = " ".join(str(h) for h in have)
        return any(re.search(rf"\b{re.escape(str(w).lower())}\b", text) for w in want)
    if op in ("gte", "lte"):
        try:
            n = float(str(raw).replace(",", "").replace("$", ""))
        except ValueError:
            return None
        return n >= float(want) if op == "gte" else n <= float(want)
    if op == "within_days":
        d = parse_iso_date(str(raw)[:10])
        if d is None:
            return None
        return (date.today() - d).days <= int(want)
    return None


def gtmos_compile(rules: dict) -> dict:
    """icp-rules.yaml -> the contract every tool reads. The version is the deciding record plus
    a hash of the rules, so two contracts with the same rules share a version and any edit to a
    weight is a new one."""
    body = {
        "segments": rules.get("segments") or [],
        "anti_icp": rules.get("anti_icp") or [],
    }
    digest = hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()[:10]
    decision = str(rules.get("decision") or "undecided")
    return {
        "version": f"{decision}@{digest}",
        "decision": decision,
        **body,
    }


def gtmos_score(record: dict, contract: dict) -> dict:
    """The one scoring function. Pure: the CSV batch, the HTTP endpoint and the self-test all
    call it, so the number Clay writes and the number a session computes cannot differ."""
    rec = {gtmos_key(k): v for k, v in record.items()}
    out: dict[str, Any] = {"contract_version": contract["version"], "segment": None,
                           "score": 0, "qualified": False, "disqualified": False,
                           "reasons": [], "missing": [], "segments": {}}
    for a in contract.get("anti_icp") or []:
        if gtmos_match(a, rec):
            out["disqualified"] = True
            out["reasons"].append(f"anti-icp:{a['id']}")
    missing: set[str] = set()
    best: tuple | None = None
    for seg in contract.get("segments") or []:
        # A parked segment keeps its rules (strategy still names it) but sources nothing, so it
        # scores for the record and never qualifies, and its fields are not an enrichment gap.
        parked = bool(seg.get("parked"))
        total = sum(float(c.get("weight", 0)) for c in seg.get("criteria") or []) or 1.0
        got, gates_ok, hits = 0.0, not parked, []
        for c in seg.get("criteria") or []:
            m = gtmos_match(c, rec)
            if m is None and not parked:
                missing.add(c["field"])
            if m:
                got += float(c.get("weight", 0))
                hits.append(c["id"])
            elif c.get("required"):
                gates_ok = False
        score = round(100 * got / total)
        qualified = gates_ok and score >= int(seg.get("threshold", 50)) and not out["disqualified"]
        out["segments"][seg["id"]] = {"score": score, "qualified": qualified, "matched": hits,
                                      **({"parked": True} if parked else {})}
        # Worked in order: a qualifying segment with a lower priority number wins, and a company
        # that qualifies for both is flagged, because strategy ranks it first.
        rank = (0 if qualified else 1, int(parked), int(seg.get("priority", 9)), -score)
        if best is None or rank < best[0]:
            best = (rank, seg["id"], score, qualified, hits)
    if best:
        _, out["segment"], out["score"], out["qualified"], hits = best
        out["reasons"] = [*out["reasons"], *(f"{out['segment']}:{h}" for h in hits)]
    out["multi_segment"] = sum(1 for s in out["segments"].values() if s["qualified"]) > 1
    out["missing"] = sorted(missing)
    return out


def gtmos_person_fields(record: dict) -> list[str]:
    return sorted(k for k in record if gtmos_key(k) in GTMOS_PERSON_FIELDS)


def gtmos_load_contract(paths: Paths) -> dict:
    p = gtmos_dir(paths) / "icp-contract.json"
    if not p.exists():
        die(f"{p} not found. Compile it first: gtm.py icp-contract")
    return json.loads(p.read_text(encoding="utf-8"))


def _gtmos_rule_problems(rules: dict, paths: Paths, raw_text: str) -> list[str]:
    probs: list[str] = []
    segs = rules.get("segments") or []
    if not segs:
        probs.append("no segments: the contract scores nothing")
    ids: set[str] = set()
    lines = raw_text.splitlines()

    def tag_for(cid: str) -> bool:
        # The tag is a YAML comment on the criterion's id line, or a `tag:` key: the evidence
        # rule applied to a weight, because a weight is a claim about who buys.
        for ln in lines:
            if re.search(rf"\bid:\s*['\"]?{re.escape(cid)}['\"]?\b", ln) and GTMOS_TAG.search(ln):
                return True
        return False

    def check_crit(where: str, c: dict) -> None:
        for k in ("id", "field", "op"):
            if not c.get(k):
                probs.append(f"{where}: criterion missing `{k}`")
                return
        if c["op"] not in GTMOS_OPS:
            probs.append(f"{where}/{c['id']}: op `{c['op']}` is not one of {', '.join(GTMOS_OPS)}")
        if c["op"] != "true" and c.get("value") in (None, "", []):
            probs.append(f"{where}/{c['id']}: op `{c['op']}` needs a value")
        if not (GTMOS_TAG.search(str(c.get("tag") or "")) or tag_for(c["id"])):
            probs.append(f"{where}/{c['id']}: no [S#], [A#], [Inferred] or [Assumption] tag")

    for s in segs:
        sid = s.get("id")
        if not sid:
            probs.append("a segment has no id")
            continue
        if sid in ids:
            probs.append(f"segment id `{sid}` appears twice")
        ids.add(sid)
        if not s.get("criteria"):
            probs.append(f"segment `{sid}` has no criteria")
        if "parked" in s and not isinstance(s["parked"], bool):
            probs.append(f"segment `{sid}`: `parked` is true or false, not {s['parked']!r}")
        for c in s.get("criteria") or []:
            check_crit(sid, c)
            if c.get("weight") in (None, ""):
                probs.append(f"{sid}/{c.get('id')}: no weight")
    if segs and all(s.get("parked") for s in segs):
        probs.append("every segment is parked: the contract can qualify nothing")
    for a in rules.get("anti_icp") or []:
        check_crit("anti_icp", a)

    decision = str(rules.get("decision") or "")
    if not decision:
        probs.append("no `decision`: a contract version must name the record that set it")
    else:
        # A strategy decision is a commit to strategy.md since 2026-11-09; a version set before
        # then names a record now frozen in strategy/archive/decisions/.
        rec = [paths.out / a / d / f"{decision}.md"
               for a in ("company", "strategy") for d in ("decisions", "archive/decisions")]
        log = spec_tail_path(paths.spec_md, paths.slug, "Decision Log")
        in_log = log.exists() and re.search(rf"^\|\s*{re.escape(decision)}\s*\|",
                                            log.read_text(encoding="utf-8"), re.M)
        is_commit = bool(re.fullmatch(r"[0-9a-f]{7,40}", decision)) and subprocess.run(
            ["git", "-C", str(paths.root), "cat-file", "-e", f"{decision}^{{commit}}"],
            capture_output=True).returncode == 0
        if not any(r.exists() for r in rec) and not in_log and not is_commit:
            probs.append(f"decision `{decision}` is neither a commit, an archived "
                         f"strategy decision record, nor a dated row in {log.relative_to(paths.root)}")

    # Cross-reference only: strategy.md keeps the reasoning, the YAML keeps the rules, and each
    # segment strategy names must have rules. A segment column with no rules is a segment we
    # claim to work and cannot score.
    strat = strategy_doc(paths.root)
    if not strat.exists():
        probs.append(f"no {strat.name}: the segments cannot be cross-checked against the ICP table")
    else:
        text = strat.read_text(encoding="utf-8")
        m = re.search(r"^#{2,4} [^\n]*\bICP\b[^\n]*\n(.*?)(?=^#{2,3} |\Z)", text, re.M | re.S)
        header = None
        if m:
            for ln in m.group(1).splitlines():
                if ln.startswith("|") and "segment" in ln.lower():
                    header = [c.strip() for c in ln.strip("|").split("|")][1:]
                    break
        if header is None:
            probs.append(f"{strat.name} has no ICP table with a segment header row: the "
                         "segments cannot be cross-checked")
        named = {str(s.get("strategy_column") or "").strip().lower() for s in segs}
        for col in header or []:
            if col and col.lower() not in named:
                probs.append(f"{strat.name} names the segment `{col}` and no segment's "
                             "`strategy_column` points at it")
    return probs


def cmd_icp_contract(args, paths: Paths) -> None:
    _gtmos_slug(paths)
    d = gtmos_dir(paths)
    src = d / "icp-rules.yaml"
    if not src.exists():
        die(f"{src} not found. The outbound skill writes it; see "
            ".cline/skills/outbound/SKILL.md, Phase 1.")
    raw = src.read_text(encoding="utf-8")
    rules = yaml.safe_load(raw) or {}
    contract = gtmos_compile(rules)
    out = d / "icp-contract.json"
    probs = _gtmos_rule_problems(rules, paths, raw)

    sig = d / "signals.yaml"
    if sig.exists():
        probs += gtmos_signal_problems(gtmos_signals(paths), contract)
    else:
        probs.append(f"{sig.relative_to(paths.root)} not found: every source_signal in the CRM "
                     "must resolve to a registered signal")

    if args.check:
        if out.exists():
            current = json.loads(out.read_text(encoding="utf-8")).get("version")
            if current != contract["version"]:
                probs.append(f"icp-contract.json is {current}, the rules compile to "
                             f"{contract['version']}: recompile")
        else:
            probs.append("icp-contract.json has not been compiled")
        for p in probs:
            print(f"FAIL  {p}")
        print(f"{len(probs)} failures. Contract {contract['version']}.")
        sys.exit(1 if probs else 0)

    if probs:
        for p in probs:
            print(f"FAIL  {p}")
        die("contract not written; fix the rules first")
    out.write_text(json.dumps(contract, indent=2) + "\n", encoding="utf-8")
    segs = ", ".join(f"{s['id']} ({len(s.get('criteria') or [])} rules)"
                     for s in contract["segments"])
    print(f"Wrote {out.relative_to(paths.root)}: {contract['version']}. Segments: {segs}. "
          f"Anti-ICP rules: {len(contract['anti_icp'])}.")


# ---------------------------------------------------------------- persona contract (audience)
#
# Who a newsletter subscriber is, as rules: a job title matched against patterns per buyer in
# company.md's Buyers section. `lifecycle.py audience` reads the compiled JSON and counts
# subscribers by persona; the person and their title stay in the vendor and the CRM.

PERSONA_RESERVED = ("other", "unknown")


def persona_buyers(spec_text: str) -> list[tuple[str, str]]:
    """(slug, heading) for each `###` buyer under Buyers, less the queries table."""
    text = find_section(strip_frontmatter(spec_text), "Buyers") or ""
    return [(heading_slug(ln[4:]), ln[4:].strip()) for ln in text.splitlines()
            if ln.startswith("### ") and "queries" not in ln.lower()]


def persona_compile(rules: dict) -> dict:
    personas = []
    for p in rules.get("personas") or []:
        personas.append({"id": str(p.get("id") or ""), "name": str(p.get("name") or p.get("id") or ""),
                         "target": bool(p.get("target")),
                         "titles": [str(t) for t in p.get("titles") or []],
                         "seniority": [str(t).lower() for t in p.get("seniority") or []]})
    body = json.dumps(personas, sort_keys=True)
    return {"version": f"{rules.get('decision') or 'draft'}@{hashlib.sha256(body.encode()).hexdigest()[:8]}",
            "personas": personas, "reserved": list(PERSONA_RESERVED)}


def persona_problems(rules: dict, buyers: list[tuple[str, str]]) -> list[str]:
    probs = []
    ids = [str(p.get("id") or "") for p in rules.get("personas") or []]
    have = set(ids)
    for slug, head in buyers:
        if slug not in have:
            probs.append(f"buyer '{head}' ({slug}) has no persona rule")
    for p in rules.get("personas") or []:
        pid = str(p.get("id") or "")
        if pid in PERSONA_RESERVED:
            probs.append(f"'{pid}' is reserved: an unmatched title is other, no title is unknown")
        if not p.get("titles"):
            probs.append(f"persona '{pid}' has no title patterns: agree them with the user")
        for t in p.get("titles") or []:
            try:
                re.compile(str(t), re.I)
            except re.error as e:
                probs.append(f"persona '{pid}' pattern {t!r}: {e}")
    if len(ids) != len(have):
        probs.append("a persona id appears twice")
    if not any(p.get("target") for p in rules.get("personas") or []):
        probs.append("no persona is marked target: true, so the target share cannot be counted")
    return probs


def persona_of(title: str | None, seniority: str | None, contract: dict) -> str:
    """The first persona whose title pattern matches, and whose seniority list (when it has
    one) holds the person's seniority. No title is `unknown`; no match is `other`."""
    if not title or not str(title).strip():
        return "unknown"
    sen = (seniority or "").lower()
    for p in contract.get("personas") or []:
        if any(re.search(t, title, re.I) for t in p["titles"]) and \
                (not p["seniority"] or not sen or sen in p["seniority"]):
            return p["id"]
    return "other"


def persona_stub(buyers: list[tuple[str, str]], old: dict) -> dict:
    keep = {str(p.get("id")): p for p in old.get("personas") or []}
    personas = [keep.pop(slug, {"id": slug, "name": head, "target": True, "titles": [],
                                "seniority": []}) for slug, head in buyers]
    personas += list(keep.values())
    return {"decision": old.get("decision") or "", "personas": personas}


PERSONA_HEADER = """\
# Persona rules: who a newsletter subscriber is, from their job title.
# One entry per buyer in company.md's Buyers section, compiled by `gtm.py persona-contract`.
# `titles` are case-insensitive regular expressions, tried in file order; the first hit wins.
# `seniority` (optional) narrows a match to the vendor's seniority values (c_suite, vp, head,
# director, manager, senior, entry). A title nothing matches is `other`; no title is `unknown`.
# `target: true` marks a persona we sell to. Patterns are a decision of record: agree them with
# the user and name the record in `decision`.
"""


def cmd_persona_contract(args, paths: Paths) -> None:
    _gtmos_slug(paths)
    if args.selftest:
        sys.exit(persona_selftest())
    if not paths.spec_md.exists():
        die("no company.md: the personas come from its Buyers section")
    buyers = persona_buyers(paths.spec_md.read_text(encoding="utf-8"))
    if not buyers:
        die("company.md has no Buyers section with `###` buyers")
    d = gtmos_dir(paths)
    src, out = d / "persona-rules.yaml", d / "persona-contract.json"
    rules = (yaml.safe_load(src.read_text(encoding="utf-8")) or {}) if src.exists() else {}
    if not args.check:
        missing = [s for s, _ in buyers if s not in {str(p.get("id")) for p in rules.get("personas") or []}]
        if missing or not src.exists():
            rules = persona_stub(buyers, rules)
            d.mkdir(parents=True, exist_ok=True)
            src.write_text(PERSONA_HEADER + yaml.safe_dump(rules, sort_keys=False, allow_unicode=True),
                           encoding="utf-8")
            print(f"Wrote {src.relative_to(paths.root)}: added {', '.join(missing) or 'every buyer'}.")
    probs = persona_problems(rules, buyers)
    contract = persona_compile(rules)
    if args.check:
        if not out.exists():
            probs.append("persona-contract.json has not been compiled")
        elif json.loads(out.read_text(encoding="utf-8")).get("version") != contract["version"]:
            probs.append("persona-contract.json is stale against persona-rules.yaml: recompile")
        for p in probs:
            print(f"FAIL  {p}")
        print(f"{len(probs)} failures. Persona contract {contract['version']}.")
        sys.exit(1 if probs else 0)
    if probs:
        for p in probs:
            print(f"FAIL  {p}")
        die("persona contract not compiled; fill the rules and agree them with the user first")
    out.write_text(json.dumps(contract, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {out.relative_to(paths.root)}: {contract['version']}. "
          + ", ".join(f"{p['id']} ({len(p['titles'])} patterns{', target' if p['target'] else ''})"
                      for p in contract["personas"]))


def persona_selftest() -> int:
    spec = ("## 7. Buyers\n\nIntro.\n\n### CTO / Head of Engineering\n\n| a | b |\n\n"
            "### Senior Engineer\n\ntext\n\n### The queries we must win\n\n| q |\n\n## 8. Next\n")
    buyers = persona_buyers(spec)
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + msg)
        ok = ok and bool(cond)
    check([b[0] for b in buyers] == ["cto-head-of-engineering", "senior-engineer"],
          "buyers read from ### headings, queries table left out")
    stub = persona_stub(buyers, {})
    check(any("no title patterns" in p for p in persona_problems(stub, buyers)),
          "a stub with empty patterns fails the check")
    rules = {"decision": "fixture", "personas": [
        {"id": "cto-head-of-engineering", "target": True,
         "titles": [r"\bcto\b", r"chief technology", r"(vp|head|director).{0,20}engineering"],
         "seniority": []},
        {"id": "senior-engineer", "target": True,
         "titles": [r"(senior|staff|principal|lead).{0,10}(engineer|developer)", r"architect"]}]}
    check(persona_problems(rules, buyers) == [], "a filled contract passes")
    c = persona_compile(rules)
    check(persona_of("VP of Engineering", "vp", c) == "cto-head-of-engineering", "VP Engineering is the CTO persona")
    check(persona_of("Staff Software Engineer", None, c) == "senior-engineer", "staff engineer matches")
    check(persona_of("Account Executive", "senior", c) == "other", "an unmatched title is other")
    check(persona_of("", None, c) == "unknown", "no title is unknown")
    check(any("no persona rule" in p for p in persona_problems({"personas": rules["personas"][:1]}, buyers)),
          "a buyer with no rule fails")
    kept = persona_stub(buyers, rules)
    check(kept["personas"][0]["titles"] == rules["personas"][0]["titles"], "re-stubbing keeps agreed patterns")
    return 0 if ok else 1


# Fixture for `score --selftest`: two segments and one refusal, the shape every instance has.
_GTMOS_FIXTURE = {
    "decision": "fixture",
    "segments": [
        {"id": "first", "priority": 1, "threshold": 60, "criteria": [
            {"id": "industry", "field": "industry", "op": "in", "value": ["payments"],
             "weight": 40, "required": True},
            {"id": "funded", "field": "last_funding_date", "op": "within_days", "value": 180,
             "weight": 40},
            {"id": "agents", "field": "tech", "op": "contains_any", "value": ["copilot"],
             "weight": 20}]},
        {"id": "second", "priority": 2, "threshold": 50, "criteria": [
            {"id": "integrator", "field": "integrator", "op": "true", "weight": 60,
             "required": True},
            {"id": "age", "field": "company_age_years", "op": "gte", "value": 3, "weight": 40}]},
        {"id": "held", "priority": 0, "threshold": 50, "parked": True, "criteria": [
            {"id": "held-flag", "field": "held_flag", "op": "true", "weight": 100,
             "required": True}]},
    ],
    "anti_icp": [{"id": "internal-it", "field": "software_role", "op": "in",
                  "value": ["cost centre"]}],
}


def _gtmos_handoff_case() -> bool:
    import tempfile
    with tempfile.TemporaryDirectory() as t:
        f = Path(t) / "in.csv"
        f.write_text(
            "Domain,source_signal,signal_date,industry,last_funding_date,last_funding_date_url,"
            "last_funding_date_quote\n"
            "https://www.a.example/,old-sig,2026-01-01,payments,,,\n"
            "a.example,new-sig,2026-02-01,,2026-02-01,https://a.example/news,raised a round\n",
            encoding="utf-8")
        fields = {"industry": {"op": "in"}, "last_funding_date": {"op": "within_days"}}
        accs, cols, dropped, multi = gtmos_read_accounts(f, set(fields), fields)
    a = accs[0] if len(accs) == 1 else {}
    return (a.get("extra", {}).get("source_signal") == "new-sig"
            and multi == {"a.example": ["old-sig"]}
            and cols == ["source_signal", "signal_date"]
            and list(a.get("prefill", {})) == ["last_funding_date"]
            and dropped == {"industry": 1})


def _gtmos_quote_states_case() -> bool:
    from types import SimpleNamespace
    url = "https://a.example/news"
    pages = {url: SimpleNamespace(ok=True, error=None, title="", description="",
                                  text="Example Co closed a round. Its revenue tripled last year.")}
    spec = {"op": "true", "quote_states": r"revenue.*tripl"}
    yes = {"value": "yes", "url": url, "field": "growth"}
    return (_gtmos_check(spec, {**yes, "quote": "Its revenue tripled last year."}, pages)
            == ("yes", "ok")
            and _gtmos_check(spec, {**yes, "quote": "Example Co closed a round."}, pages)
            == ("", "quote does not state it"))


def _gtmos_selftest() -> None:
    c = gtmos_compile(_GTMOS_FIXTURE)
    recent = (date.today() - timedelta(days=30)).isoformat()
    cases = [
        ("first segment qualifies",
         {"industry": "Payments", "last_funding_date": recent, "tech": "GitHub Copilot"},
         lambda r: r["segment"] == "first" and r["score"] == 100 and r["qualified"]),
        ("gate fails without the required field",
         {"last_funding_date": recent, "tech": "copilot"},
         lambda r: not r["segments"]["first"]["qualified"] and "industry" in r["missing"]),
        ("second segment by priority when the first fails",
         {"integrator": "yes", "company_age_years": "7"},
         lambda r: r["segment"] == "second" and r["qualified"]),
        ("both qualify: first wins, flagged",
         {"industry": "payments", "last_funding_date": recent, "integrator": "true",
          "company_age_years": 9},
         lambda r: r["segment"] == "first" and r["multi_segment"]),
        ("anti-ICP disqualifies whatever the score",
         {"industry": "payments", "last_funding_date": recent, "software_role": "Cost Centre"},
         lambda r: r["disqualified"] and not r["qualified"]),
        ("version echoes the contract",
         {}, lambda r: r["contract_version"] == c["version"]
         and GTMOS_VERSION.match(r["contract_version"]) is not None),
        ("contains_any matches whole words only",
         {"industry": "payments", "hq": "Australia"},
         lambda r: gtmos_match({"field": "hq", "op": "contains_any", "value": ["us"]},
                               {"hq": "Australia"}) is False),
        ("aggregate buckets free text, keeps no names",
         {}, lambda r: (lambda a: a["accounts"][0]["source_signal"] == "other"
                        and a["accounts"][0]["contract_version"] == c["version"]
                        and a["replies"][0]["category"] == "not_now"
                        and a["replies"][0]["segment"] == "first"
                        and a["accounts"][0]["stage"] == "qualifies"
                        and a["totals"]["deals_unattributed"] == 1
                        and not _GTMOS_UNSAFE.search(json.dumps(a)))(gtmos_aggregate(
                            [{"_id": "c1", "icp_contract_version": c["version"],
                              "icp_segment": "first", "outbound_stage": "Qualifies",
                              "source_signal": "Acme Corp told me at dinner",
                              "outbound_channel": "email", "outbound_block": "acme.com"}],
                            [{"stage": "Discovery", "value": 5000}],
                            [{"reply_category": "Not now", "company": "c1"}], {"funding-round"},
                            {"first"}))),
        ("a reject reason is cut to its closed prefix",
         {}, lambda r: _gtmos_reason("event: unreachable (HTTP 403)") == "event: unreachable"
         and _gtmos_reason("Jane at https://acme.com said no") == "other"),
        ("a display header is caught by the guard",
         {}, lambda r: gtmos_person_fields({"First Name": "x", "Industry": "y"}) == ["First Name"]),
        ("a display header matches its field",
         {"Industry": "payments", "Last Funding Date": recent, "Tech": "copilot"},
         lambda r: r["segment"] == "first" and r["score"] == 100),
        ("a row naming a person is caught",
         {}, lambda r: gtmos_person_fields({"Email": "x", "domain": "y"}) == ["Email"]),
        ("enrich keeps a date only when the page states it",
         {}, lambda r: _gtmos_value_on_page("within_days", "d", "2026-06-04",
                                            "Announced June 4, 2026 in New York")
         and not _gtmos_value_on_page("within_days", "d", "2026-05-01",
                                      "Example Co announced a $750 million primary financing round")),
        ("free text is not a yes",
         {"integrator": "No public evidence found", "company_age_years": "7"},
         lambda r: not r["segments"]["second"]["qualified"] and "integrator" in r["missing"]),
        ("a parked segment never qualifies and its fields are not missing",
         {"held_flag": "yes"},
         lambda r: r["segment"] != "held" and not r["segments"]["held"]["qualified"]
         and r["segments"]["held"]["score"] == 100 and "held_flag" not in r["missing"]
         and "held_flag" not in gtmos_score({}, c)["missing"]),
        ("a signal brief is filled from its segment's rules",
         {}, lambda r: gtmos_signal_brief(
             {"segment": "first", "brief": "in {industry}, raised in the last {last_funding_date}"},
             c) == ("in payments, raised in the last 180 days", [])),
        ("the registry refuses an unknown segment and an unfillable brief",
         {}, lambda r: (lambda p: any("segment `nope`" in x for x in p)
                        and any("`{tech}`" in x for x in p))(gtmos_signal_problems(
             [{"id": "a", "segment": "nope", "source": "s", "cadence": "c", "owner": "o",
               "run": "manual", "kind": "finds"},
              {"id": "b", "segment": "second", "source": "s", "cadence": "c", "owner": "o",
               "run": "engine", "kind": "finds", "brief": "x {tech}"}], c))),
        ("the handoff keeps the freshest signal, passes columns through, and needs a source",
         {}, lambda r: _gtmos_handoff_case()),
        ("a signal row is dropped on a required gate only, never on a bonus",
         {}, lambda r: set(_gtmos_signal_gates(c["segments"][:1])) == {"industry"}),
        ("a yes needs a quote that states it",
         {}, lambda r: _gtmos_quote_states_case()),
        ("a job board is read from the site's raw HTML, and a non-engineering title is not counted",
         {}, lambda r: gtmos_job_board('<script src="https://boards.greenhouse.io/embed/job_board/'
                                       'js?for=exampleco"></script>') == ("greenhouse", "exampleco")
         and gtmos_job_board('fetch("https://api.ashbyhq.com/posting-api/job-board/example")')
         == ("ashby", "example") and gtmos_job_board("<a href='/careers'>Jobs</a>") is None
         and gtmos_eng_titles(["Software Engineer", "Solutions Engineer", "Account Executive",
                               "Engineering Manager"]) == ["Software Engineer",
                                                           "Engineering Manager"]),
    ]
    bad = 0
    for name, row, ok in cases:
        r = gtmos_score(row, c)
        passed = bool(ok(r))
        bad += not passed
        print(f"{'ok  ' if passed else 'FAIL'}  {name}" + ("" if passed else f"  -> {r}"))
    print(f"{len(cases) - bad}/{len(cases)} passed.")
    sys.exit(1 if bad else 0)


def cmd_score(args, paths: Paths) -> None:
    if args.selftest:
        _gtmos_selftest()
    _gtmos_slug(paths)
    contract = gtmos_load_contract(paths)
    if args.row:
        row = json.loads(args.row)
        if gtmos_person_fields(row):
            die(f"refused: the row carries person fields {gtmos_person_fields(row)}")
        print(json.dumps(gtmos_score(row, contract), indent=2))
        return
    if not args.csv:
        die("give --csv <file> (batch) or --row '<json>' (one account), or --selftest")
    import csv
    src = Path(args.csv)
    with src.open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    if rows and gtmos_person_fields(rows[0]):
        die(f"refused: the CSV carries person fields {gtmos_person_fields(rows[0])}. "
            "Score accounts, then join people in the CRM.")
    extra = ["icp_segment", "icp_score", "icp_qualified", "icp_disqualified",
             "icp_contract_version", "icp_reasons", "icp_missing"]
    dest = Path(args.out) if args.out else src.with_name(src.stem + ".scored.csv")
    q = 0
    with dest.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=[*(rows[0].keys() if rows else []), *extra])
        w.writeheader()
        for row in rows:
            r = gtmos_score(row, contract)
            q += r["qualified"]
            w.writerow({**row, "icp_segment": r["segment"], "icp_score": r["score"],
                        "icp_qualified": r["qualified"], "icp_disqualified": r["disqualified"],
                        "icp_contract_version": r["contract_version"],
                        "icp_reasons": "; ".join(r["reasons"]),
                        "icp_missing": "; ".join(r["missing"])})
    print(f"Scored {len(rows)} accounts against {contract['version']}: {q} qualify. -> {dest}")
    unreg = gtmos_unregistered_signals([{gtmos_key(k): v for k, v in r.items()} for r in rows],
                                       paths)
    if unreg:
        print(f"WARNING: source_signal not in signals.yaml: {', '.join(unreg)}. "
              "pipeline-pull will count those accounts as `other`.")


# Enrichment: the engine fills the contract's account columns itself, from the public web, when
# no vendor is wired. A Manus research task proposes each value with the page and a verbatim
# span that states it; the engine re-fetches that page and keeps the value only when the span is
# there, the same corroboration deep-research applies. A value that fails is left blank and shows
# in the scorer's `missing`, which is the honest result. The output is the CSV a Clay export
# would be, so `score --csv` reads either and a vendor can replace this step without a change
# anywhere else.
GTMOS_ENRICH_PROFILE = "manus-1.6-lite"   # one company is a short task; ENRICH_PROFILE overrides
GTMOS_ENRICH_FORMAT = {
    "true": 'exactly "yes" or "no"',
    "within_days": "a date as YYYY-MM-DD",
    "gte": "a plain number, no units or currency symbols",
    "lte": "a plain number, no units or currency symbols",
    "in": "one short phrase",
    "contains_any": "a short comma-separated list of plain words",
}
# Hosts that refuse an automated reader, so a quote on them can never be checked. Named in the
# prompt to save a wasted answer; blocked.jsonl names more as they turn up.
GTMOS_ENRICH_UNREADABLE = ("crunchbase.com", "linkedin.com", "pitchbook.com", "zoominfo.com",
                           "g2.com", "sec.gov", "finance.yahoo.com", "businesswire.com",
                           "investing.com")
GTMOS_ENRICH_PROMPT = """\
You are filling account-level columns for one company so a rules engine can score it. \
An analyst will fetch every URL you return and check that your quote appears on that page, \
character for character. A value whose quote is not on its page is discarded, so an empty \
value is better than a guess.

Company: {name}
Website domain: {domain}

Columns:
{columns}

Rules:
- Search the web. Prefer the company's own pages, then reputable press, then official filings.
- For each column return the value in the format given, the exact URL of the page that \
states it, and a verbatim span of at least 12 characters copied from that page that states it.
- The quote must support the value; it need not contain the value's words. A page saying \
"we process claims for health insurers" supports the industry value "insurance, healthcare". \
A date or a founding year is the exception: the page must state it.
- Never compose, paraphrase or tidy a quote. If you cannot copy one, return the value empty.
- Do not cite {blocked}: the analyst cannot open them, so their values are discarded.
- Do not name any person in a value. A quote from a public page may contain a name.
- A "no" needs a page that states it. Absence of evidence is an empty value, not "no".

- Do not ask a question; work with what you can find and leave the rest empty.

Return one entry per column id, each with value, url and quote, all empty when not found.
"""


def gtmos_enrich_fields(contract: dict, paths: Paths) -> dict[str, dict]:
    """Every field the contract reads, each with the question to ask and the format to answer in.

    The question comes from `gtm-os/enrich.yaml` when the instance writes one, because a field
    such as `agent_use_evidence` means nothing to a researcher without it; otherwise it is the
    field name read as words. `skip: <reason>` leaves a field out, for a column with no public
    source the engine could check. A field only a parked segment reads is not asked: nothing
    qualifies there, so the answer would be paid for and never used.
    """
    over: dict = {}
    p = gtmos_dir(paths) / "enrich.yaml"
    if p.exists():
        over = (yaml.safe_load(p.read_text(encoding="utf-8")) or {}).get("fields") or {}
    crits = [c for s in contract.get("segments") or [] if not s.get("parked")
             for c in s.get("criteria") or []]
    crits += list(contract.get("anti_icp") or [])
    out: dict[str, dict] = {}
    for c in crits:
        f = c["field"]
        if f in out:
            continue
        o = over.get(f) or {}
        if o.get("skip"):
            continue
        hint = ""
        if c["op"] in ("in", "contains_any"):
            # The rules match words, so the answer has to come back in the rules' vocabulary:
            # "finance" for a corporate-card company matches nothing a rule names.
            hint = (" Answer in these words where they fit: "
                    f"{', '.join(str(v) for v in c.get('value') or [])}.")
        out[f] = {"op": c["op"],
                  "ask": (o.get("ask") or f"The company's {f.replace('_', ' ')}.") + hint,
                  "format": o.get("format") or GTMOS_ENRICH_FORMAT.get(c["op"], "short text"),
                  **({"measure": o["measure"]} if o.get("measure") else {}),
                  **({"quote_states": o["quote_states"]} if o.get("quote_states") else {})}
    return out


def _gtmos_enrich_schema(fields: dict) -> dict:
    """Manus's structured output: one object per column, each holding value, url and quote.
    Manus wants additionalProperties:false and every property required at every level."""
    cell = {"type": "object", "additionalProperties": False,
            "required": ["value", "url", "quote"],
            "properties": {"value": {"type": "string", "description": "Empty when not found."},
                           "url": {"type": "string", "description": "The page that states it."},
                           "quote": {"type": "string",
                                     "description": "A verbatim span copied from that page."}}}
    return {"type": "object", "additionalProperties": False, "required": list(fields),
            "properties": {f: cell for f in fields}}


def _gtmos_enrich_call(name: str, domain: str, fields: dict, key: str, profile: str,
                       timeout: float) -> dict:
    """One Manus task per company."""
    cols = "\n".join(f"- {f}: {spec['ask']} Format: {spec['format']}."
                     for f, spec in fields.items())
    content = GTMOS_ENRICH_PROMPT.format(name=name or domain, domain=domain, columns=cols,
                                         blocked=", ".join(GTMOS_ENRICH_UNREADABLE))
    return _gtmos_manus_task(content, _gtmos_enrich_schema(fields), f"enrich {domain}", key,
                             profile, timeout)


def _gtmos_manus_task(content: str, schema: dict, title: str, key: str, profile: str,
                      timeout: float) -> dict:
    """Create a Manus task, poll until it stops, read its structured output. Never dies: a
    caller running many tasks reports a failed one and carries on."""
    body = {
        "message": {"content": content},
        "agent_profile": profile,
        "title": title,
        "hide_in_task_list": False,
        "structured_output_schema": schema,
    }
    t0 = time.time()
    r = http_retry(lambda: httpx.post(
        f"{MANUS_BASE}/v2/task.create", json=body, timeout=60.0,
        headers={"x-manus-api-key": key, "Content-Type": "application/json"}),
        label=f"{title} task.create")
    if r.status_code >= 400:
        return {"error": f"HTTP {r.status_code} {r.text[:200]}", "seconds": time.time() - t0}
    task_id = r.json().get("task_id") or ""
    if not task_id:
        return {"error": f"task.create returned no task_id: {r.text[:200]}",
                "seconds": time.time() - t0}
    status, detail, wait = "running", {}, 10.0
    try:  # manus_detail and manus_messages die() on an HTTP error; one row must not end the run
        while time.time() - t0 < timeout:
            time.sleep(wait)
            wait = min(wait * 1.3, 30.0)
            detail = manus_detail(task_id, key)
            status = (detail.get("status") or detail.get("task_status") or "").lower()
            if status in ("stopped", "error", "waiting"):
                break
    except SystemExit:
        status = "unreadable"
    meta = {"task_id": task_id, "seconds": time.time() - t0,
            "credits": detail.get("credit_usage")}
    if status != "stopped":
        # A task still running keeps spending on Manus's side; its id is in the evidence file.
        return {**meta, "error": f"task {status or 'running'} after {meta['seconds']:.0f}s"}
    try:
        answer = manus_structured(manus_messages(task_id, key)) or {}
    except SystemExit:
        answer = {}
    if not answer:
        return {**meta, "error": "task stopped without a structured output"}
    return {**meta, "answer": answer, "raw_text": json.dumps(answer, ensure_ascii=False)}


def _gtmos_enrich_value(op: str, v: str) -> str | None:
    """The value in the form the scorer reads, or None when it is not in that form."""
    v = v.strip()
    if op == "true":
        s = v.lower()
        return s if s in ("yes", "no") else None
    if op == "within_days":
        return v[:10] if parse_iso_date(v[:10]) else None
    if op in ("gte", "lte"):
        try:
            float(v.replace(",", "").replace("$", ""))
        except ValueError:
            return None
        return v.replace(",", "").replace("$", "")
    return v


@functools.lru_cache(maxsize=512)
def _gtmos_visible_text(url: str) -> str:
    """Every visible string on the page. The cached text is trafilatura's article extraction,
    which drops headlines, hero copy and press-release datelines: exactly where a funding date
    or a product line sits. Fetched only for a quote the extraction did not hold."""
    try:
        r = httpx.get(url, headers={"User-Agent": UA, "Accept-Language": "en"},
                      timeout=TIMEOUT, follow_redirects=True)
    except Exception:
        return ""
    if r.status_code >= 400:
        return ""
    tree = HTMLParser(r.text)
    for n in tree.css("script, style, noscript, template"):
        n.decompose()
    body = tree.body or tree.root
    return body.text(separator=" ") if body else ""


def _gtmos_date_forms(d: date) -> list[str]:
    m, mon = d.strftime("%B"), d.strftime("%b")
    return [d.isoformat(), f"{m} {d.day}, {d.year}", f"{mon} {d.day}, {d.year}",
            f"{mon}. {d.day}, {d.year}", f"{m} {d.day:02d}, {d.year}",
            f"{mon} {d.day:02d}, {d.year}", f"{mon}. {d.day:02d}, {d.year}",
            f"{d.day} {m} {d.year}", f"{d.day} {mon} {d.year}", f"{d.month}/{d.day}/{d.year}"]


def _gtmos_value_on_page(op: str, field: str, val: str, text: str) -> bool:
    """A quote proves the page exists and says something; it does not prove the value. For the
    two kinds of value a model invents most easily, a date and an age, the page itself has to
    state it: the date in a common written form, or the founding year the age implies."""
    t = qnorm(text)
    if op == "within_days":
        d = parse_iso_date(val)
        return bool(d) and any(qnorm(f) in t for f in _gtmos_date_forms(d))
    if field == "company_age_years":
        try:
            age = int(float(val))
        except ValueError:
            return False
        yr = date.today().year
        return any(re.search(rf"\b{y}\b", t) for y in (yr - age, yr - age - 1))
    return True


def _gtmos_check(spec: dict, p: dict, pages: dict) -> tuple[str, str]:
    """One proposed value against its own page: (the value as the scorer reads it, the state).
    Every value takes this path, whether Manus proposed it or a signal brought it, so nothing
    reaches the scorer on a source's word alone."""
    dom = domain_of(p["url"])
    page = pages.get(p["url"])
    val = _gtmos_enrich_value(spec["op"], p["value"])
    if val is None:
        return "", f"bad format: {p['value'][:40]!r}"
    if not p["url"].startswith("http"):
        return "", "no URL"
    if any(dom == t or dom.endswith("." + t) for t in TIER_D_DOMAINS):
        return "", f"Tier D ({dom})"
    if not page or not page.ok:
        return "", f"unreachable ({page.error if page else 'not fetched'})"
    cached = f"{page.title}\n{page.description}\n{page.text}"
    full = cached if quote_found(p["quote"], cached) else _gtmos_visible_text(p["url"])
    if not quote_found(p["quote"], full):
        return "", "quote not on page"
    # A quote on the page proves the page; for a yes it must also say the thing itself, or a
    # true quote about something else carries an invented yes.
    if spec.get("quote_states") and not re.search(spec["quote_states"], p["quote"], re.I | re.S):
        return "", "quote does not state it"
    if not (_gtmos_value_on_page(spec["op"], p.get("field", ""), val, cached)
            or _gtmos_value_on_page(spec["op"], p.get("field", ""), val,
                                    _gtmos_visible_text(p["url"]))):
        return "", "value not on page"
    return val, "ok"


def _gtmos_check_all(fields: dict, proposed: dict[str, dict], paths: Paths
                     ) -> dict[str, tuple[str, str]]:
    urls = [p["url"] for p in proposed.values() if p["url"].startswith("http")]
    pages = {p.url: p for p in fetch_many(urls, paths)} if urls else {}
    return {f: _gtmos_check(fields[f], {**p, "field": f.split(":")[-1]}, pages)
            for f, p in proposed.items()}


def gtmos_spec_hash(spec: dict) -> str:
    """What a field was asked as. A reused answer must answer the same question: a reworded
    `ask` or a new value in the rules' vocabulary is a new question, and is asked again."""
    return hashlib.sha256(json.dumps(spec, sort_keys=True).encode()).hexdigest()[:10]


def gtmos_enrich_cache(paths: Paths, days: float) -> dict[str, dict[str, dict]]:
    """domain -> field -> the newest evidence for it from runs in the last `days`, so an
    account a second signal surfaces is not paid for twice. Keyed by the field's spec hash at
    read time; an entry keeps the time it was first researched, so reuse never extends it."""
    out: dict[str, dict[str, dict]] = {}
    if days <= 0:
        return out
    cutoff = datetime.now() - timedelta(days=days)
    for f in sorted((gtmos_dir(paths) / "raw" / "enrich").glob("*.json"), reverse=True):
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for acc in doc.get("accounts") or []:
            for field, ev in (acc.get("fields") or {}).items():
                at = ev.get("at")
                if not ev.get("spec") or not at or ev.get("state") == "call failed":
                    continue
                try:
                    if datetime.fromisoformat(at) < cutoff:
                        continue
                except ValueError:
                    continue
                out.setdefault(acc.get("domain") or "", {}).setdefault(field, ev)
    return out


def gtmos_enrich_row(name: str, domain: str, fields: dict, key: str, profile: str,
                     timeout: float, paths: Paths, prefill: dict | None = None,
                     cached: dict | None = None) -> tuple[dict, dict]:
    """One company. A value the signal brought is checked first; a field researched recently
    under the same question is reused; Manus is asked only for what is left, and every answer is
    checked against its own page. Returns the CSV values and the evidence record, which names
    URLs and quotes and so goes only to the ignored raw/."""
    now = datetime.now().isoformat(timespec="seconds")
    row: dict[str, str] = {}
    evidence: dict[str, dict] = {}
    src: dict[str, int] = {"signal": 0, "cache": 0}
    prefill = {f: p for f, p in (prefill or {}).items()
               if f in fields and not fields[f].get("measure")}
    for f, (val, state) in _gtmos_check_all(fields, prefill, paths).items():
        if state == "ok":
            row[f] = val
            evidence[f] = {**prefill[f], "state": "ok", "from": "signal", "kept": val,
                           "spec": gtmos_spec_hash(fields[f]), "at": now}
            src["signal"] += 1
        else:
            evidence[f] = {"signal_state": state}
    for f, spec in fields.items():
        if spec.get("measure") != "jobs":
            continue
        # Measured now rather than reused: the count is free, and its change is the signal.
        with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT,
                          follow_redirects=True) as client:
            ev = gtmos_hiring(domain, client)
        row[f] = ev["value"] if ev["state"] == "ok" else ""
        evidence[f] = {**ev, "from": "jobs", "kept": row[f], "spec": gtmos_spec_hash(spec),
                       "at": now}
    for f, spec in fields.items():
        c = (cached or {}).get(f)
        if f in row or not c or c.get("spec") != gtmos_spec_hash(spec):
            continue
        row[f] = c.get("kept") or ""
        evidence[f] = {**c, "from": "cache"}
        src["cache"] += 1
    ask = {f: spec for f, spec in fields.items() if f not in row and evidence.get(f, {}).get(
        "from") not in ("cache", "jobs")}
    call: dict = {}
    if ask:
        call = _gtmos_enrich_call(name, domain, ask, key, profile, timeout)
        ans = call.get("answer") or {}
        proposed = {}
        for f in ask:
            a = ans.get(f)
            if isinstance(a, dict) and str(a.get("value") or "").strip():
                proposed[f] = {"value": str(a.get("value")), "url": str(a.get("url") or "").strip(),
                               "quote": str(a.get("quote") or "").strip()}
        checked = _gtmos_check_all(ask, proposed, paths)
        for f, spec in ask.items():
            prior = evidence.get(f, {})
            if f in checked:
                val, state = checked[f]
                ev = {**proposed[f], "state": state}
            else:
                val, ev = "", {"state": "call failed" if call.get("error") else "not found"}
            row[f] = val if ev["state"] == "ok" else ""
            evidence[f] = {**prior, **ev, "from": "manus", "kept": row[f],
                           "spec": gtmos_spec_hash(spec), "at": now}
    meta = {k: call.get(k) for k in ("task_id", "seconds", "credits", "error")}
    return row, {"company_name": name, "domain": domain, "fields": evidence, **meta,
                 "asked": len(ask), "from_signal": src["signal"], "from_cache": src["cache"],
                 "raw_text": call.get("raw_text", "")}


# Hiring: open engineering roles, counted from the company's public job board (Greenhouse,
# Lever, Ashby or Gem). The engine measures it itself, free, so `measure: jobs` in enrich.yaml
# keeps it out of every Manus task.
# A board counts only when the company's own site links to it: a slug guessed from a name such
# as "atlas" finds someone else's board. No board found is blank, never 0, because most
# companies run an applicant system none of these four publish.
GTMOS_JOB_BOARDS = {
    "greenhouse": (r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_board(?:/js)?\?for=)?"
                   r"([a-z0-9][a-z0-9_-]+)|boards-api\.greenhouse\.io/v1/boards/([a-z0-9_-]+)",
                   "https://boards-api.greenhouse.io/v1/boards/{}/jobs"),
    "lever": (r"jobs\.lever\.co/([a-z0-9][a-z0-9_.-]+)|api\.lever\.co/v0/postings/([a-z0-9_.-]+)",
              "https://api.lever.co/v0/postings/{}?mode=json"),
    "ashby": (r"jobs\.ashbyhq\.com/([a-z0-9][a-z0-9_.%-]+)"
              r"|api\.ashbyhq\.com/posting-api/job-board/([a-z0-9_.%-]+)",
              "https://api.ashbyhq.com/posting-api/job-board/{}"),
    "gem": (r"jobs\.gem\.com/([a-z0-9][a-z0-9_-]+)",
            "https://api.gem.com/job_board/v0/{}/job_posts/"),
}
GTMOS_JOB_PAGES = ("/careers", "/jobs", "/company/careers", "/about/careers", "/join-us", "")
GTMOS_ENG_ROLE = re.compile(
    r"\b(engineer|engineering|developer|devops|sre|site reliability|architect|programmer)\b", re.I)
GTMOS_NOT_ENG_ROLE = re.compile(
    r"\b(sales|solutions?|support|customer|field|success|recruit\w*|account|pre-?sales)\b", re.I)


def gtmos_job_board(html: str) -> tuple[str, str] | None:
    """(system, slug) for the first job board a page's raw HTML links to or embeds."""
    for system, (pat, _) in GTMOS_JOB_BOARDS.items():
        for m in re.finditer(pat, html, re.I):
            slug = next(g for g in m.groups() if g).lower().rstrip(".")
            if slug not in ("embed", "js", "v1", "api", "gem"):
                return system, slug
    return None


def gtmos_eng_titles(titles: list[str]) -> list[str]:
    return [t for t in titles if GTMOS_ENG_ROLE.search(t) and not GTMOS_NOT_ENG_ROLE.search(t)]


def gtmos_hiring(domain: str, client: "httpx.Client") -> dict:
    """One company's open engineering roles as an evidence record in enrich's shape."""
    found, page = None, ""
    for host in (domain, f"www.{domain}", f"careers.{domain}", f"jobs.{domain}"):
        for path in GTMOS_JOB_PAGES if not host.startswith(("careers.", "jobs.")) else ("",):
            try:
                r = client.get(f"https://{host}{path}")
            except httpx.HTTPError:
                continue
            if r.status_code == 200:
                found = gtmos_job_board(r.text)
                if found:
                    page = str(r.url)
                    break
        if found:
            break
    if not found:
        return {"value": "", "state": "no job board linked from the site"}
    system, slug = found
    api = GTMOS_JOB_BOARDS[system][1].format(slug)
    try:
        r = client.get(api)
        data = r.json() if r.status_code == 200 else None
    except (httpx.HTTPError, ValueError):
        data = None
    if data is None:
        return {"value": "", "url": api, "page": page, "state": f"board unreachable ({system})"}
    jobs = data if isinstance(data, list) else data.get("jobs") or []
    titles = [str(j.get("title") or j.get("text") or "").strip() for j in jobs]
    eng = gtmos_eng_titles(titles)
    return {"value": str(len(eng)), "url": api, "page": page, "board": f"{system}:{slug}",
            "quote": "; ".join(eng[:5]), "total_roles": len(titles), "state": "ok"}


GTMOS_ACCOUNT_KEYS = ("domain", "website", "company_name", "name", "company")


def gtmos_read_accounts(src: Path, contract_fields: set[str], fields: dict
                        ) -> tuple[list[dict], list[str], dict[str, int], dict[str, list[str]]]:
    """The handoff from a signal to enrich. Each row is a domain, a name, the columns that pass
    through untouched (source_signal, signal_date, signal_detail and anything else that is not
    a contract field), and any contract value the signal already found with `<field>_url` and
    `<field>_quote` beside it. A contract value without both is not evidence and is dropped.

    One domain from two signals keeps the freshest signal; the others are named in the
    evidence, because the CRM's `source_signal` holds one id."""
    import csv
    with src.open(newline="", encoding="utf-8") as fh:
        raw = list(csv.DictReader(fh))
    if raw and gtmos_person_fields(raw[0]):
        die(f"refused: the CSV carries person fields {gtmos_person_fields(raw[0])}. "
            "Enrich accounts, then join people in the CRM.")
    evidence_cols = {f"{f}_{s}" for f in contract_fields for s in ("url", "quote")}
    passthrough: list[str] = []
    dropped: dict[str, int] = {}
    by_domain: dict[str, dict] = {}
    for r in raw:
        k = {gtmos_key(c): (v or "").strip() for c, v in r.items() if c}
        dom = re.sub(r"^https?://(www\.)?", "", k.get("domain") or k.get("website") or ""
                     ).strip().strip("/").split("/")[0].lower()
        if not dom:
            continue
        extra = {c: v for c, v in k.items()
                 if c not in contract_fields and c not in evidence_cols
                 and c not in GTMOS_ACCOUNT_KEYS}
        for c in extra:
            if c not in passthrough:
                passthrough.append(c)
        prefill = {}
        for f in contract_fields:
            if not k.get(f):
                continue
            if f in fields and k.get(f"{f}_url") and k.get(f"{f}_quote"):
                prefill[f] = {"value": k[f], "url": k[f"{f}_url"], "quote": k[f"{f}_quote"]}
            else:
                dropped[f] = dropped.get(f, 0) + 1
        acc = {"name": k.get("company_name") or k.get("name") or k.get("company") or "",
               "domain": dom, "extra": extra, "prefill": prefill, "other_signals": []}
        old = by_domain.get(dom)
        if old is None:
            by_domain[dom] = acc
            continue
        keep, lose = ((acc, old) if extra.get("signal_date", "") > old["extra"].get(
            "signal_date", "") else (old, acc))
        keep["other_signals"] = [*old["other_signals"], *acc["other_signals"],
                                 lose["extra"].get("source_signal") or "(none)"]
        by_domain[dom] = keep
    return list(by_domain.values()), passthrough, dropped, {
        d: a["other_signals"] for d, a in by_domain.items() if a["other_signals"]}


def cmd_enrich(args, paths: Paths) -> None:
    import csv
    _gtmos_slug(paths)
    key = manus_key()
    model = (os.environ.get("ENRICH_PROFILE") or "").strip() or GTMOS_ENRICH_PROFILE
    if model not in MANUS_PROFILES:
        die(f"unknown ENRICH_PROFILE {model!r}: one of {', '.join(MANUS_PROFILES)}")
    timeout = float(os.environ.get("ENRICH_TIMEOUT") or 900)
    reuse_days = 0.0 if args.fresh else float(os.environ.get("ENRICH_REUSE_DAYS") or 30)
    contract = gtmos_load_contract(paths)
    fields = gtmos_enrich_fields(contract, paths)
    cfields = set(gtmos_contract_fields(contract))
    src = Path(args.csv)
    todo, passthrough, dropped, multi = gtmos_read_accounts(src, cfields, fields)
    if args.limit:
        todo = todo[:args.limit]
    if not todo:
        die("no rows with a Domain column to enrich")
    for f, n in sorted(dropped.items()):
        eprint(f"  dropped {n} {f} value(s): "
               + ("no " + f"{f}_url and {f}_quote beside it" if f in fields
                  else "a field enrich does not ask (enrich.yaml skip, or a parked segment)"))
    unreg = gtmos_unregistered_signals([a["extra"] for a in todo], paths)
    if unreg:
        eprint(f"WARNING: source_signal not in signals.yaml: {', '.join(unreg)}. "
               "pipeline-pull will count those accounts as `other`.")
    cache = gtmos_enrich_cache(paths, reuse_days)
    measured = {f for f, spec in fields.items() if spec.get("measure")}
    if not key and any(set(fields) - measured - set(a["prefill"])
                       - set(cache.get(a["domain"], {})) for a in todo):
        die(hidden_key("MANUS_API_KEY", "gtm.py enrich --csv <file>") if in_team_sandbox()
            else "enrich needs MANUS_API_KEY (the research runs as a Manus task). See .env.example.")
    eprint(f"Enriching {len(todo)} accounts, {len(fields)} fields each, with {model}; reusing "
           f"answers from the last {reuse_days:.0f} days (not asked: "
           f"{sorted(cfields - set(fields))})")
    results: list[tuple[dict, dict]] = [None] * len(todo)  # type: ignore[list-item]
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
        futs = {ex.submit(gtmos_enrich_row, a["name"], a["domain"], fields, key or "", model,
                          timeout, paths, a["prefill"], cache.get(a["domain"])): i
                for i, a in enumerate(todo)}
        for fut in concurrent.futures.as_completed(futs):
            i = futs[fut]
            results[i] = fut.result()
            ev = results[i][1]
            ok = sum(1 for e in ev["fields"].values() if e.get("state") == "ok")
            cost = (f"asked {ev['asked']}: {ev.get('seconds') or 0:.0f}s, "
                    f"{ev.get('credits') or '?'} credits" if ev["asked"] else "no task")
            eprint(f"  {todo[i]['domain']}: {ok}/{len(fields)} fields verified "
                   f"({ev['from_signal']} from the signal, {ev['from_cache']} reused, {cost})"
                   + (f"  ERROR {ev['error']}" if ev.get("error") else ""))
    failed = [e for _, e in results if e.get("error")]
    if failed and len(failed) == sum(1 for _, e in results if e["asked"]) and not any(
            e["from_signal"] or e["from_cache"] for _, e in results):
        # An empty CSV handed to `score` would read as "nothing qualifies", which is a finding;
        # a run where no call landed is not one.
        die(f"enrich: every call failed, nothing written. First error: {failed[0]['error'][:300]}")
    if failed:
        eprint(f"WARNING: {len(failed)} of {len(results)} calls failed; their asked fields are blank.")
    dest = Path(args.out) if args.out else src.with_name(src.stem + ".enriched.csv")
    with dest.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["company_name", "domain", *passthrough, *fields])
        w.writeheader()
        for a, (row, _) in zip(todo, results):
            w.writerow({"company_name": a["name"], "domain": a["domain"], **a["extra"], **row})
    rawdir = gtmos_dir(paths) / "raw" / "enrich"
    rawdir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%dT%H%M%S")
    evpath = rawdir / f"{stamp}-{src.stem}.json"
    for _, e in results:
        if e["domain"] in multi:
            e["other_signals"] = multi[e["domain"]]
    evpath.write_text(json.dumps({"profile": model, "contract_version": contract["version"],
                                  "accounts": [e for _, e in results]}, indent=2,
                                 ensure_ascii=False), encoding="utf-8")
    # The report a person reads to decide whether this scales: fill and verification per field,
    # and what one row cost.
    n = len(results)
    print(f"Enriched {n} accounts with {model} -> {dest}")
    if multi:
        print(f"{len(multi)} domain(s) came from more than one signal; the freshest is kept as "
              "source_signal and the others are in the evidence file.")
    print(f"{'field':<26}{'proposed':>9}{'verified':>9}  rejected because")
    for f in fields:
        states = [e["fields"][f].get("state", "not found") for _, e in results]
        prop = sum(1 for s in states if s not in ("not found", "call failed"))
        ok = states.count("ok")
        why: dict[str, int] = {}
        for s in states:
            if s not in ("ok", "not found", "call failed"):
                why[s.split(" (")[0].split(":")[0]] = why.get(s.split(" (")[0].split(":")[0], 0) + 1
        print(f"{f:<26}{prop:>9}{ok:>9}  " + ", ".join(f"{k} {v}" for k, v in why.items()))
    called = [e for _, e in results if e["asked"]]
    secs = sum(e.get("seconds") or 0 for e in called)
    cr = [float(e["credits"]) for e in called
          if isinstance(e.get("credits"), (int, float, str))
          and str(e["credits"]).replace(".", "", 1).isdigit()]
    print(f"Manus tasks: {len(called)} of {n} accounts"
          + (f"; per task {secs / len(called):.0f}s, " if called else ".")
          + ((f"{sum(cr) / len(cr):.0f} credits ({sum(cr):.0f} in all)." if cr
              else "credits not reported.") if called else ""))
    print(f"Evidence (URLs and quotes, ignored by git): {evpath}")
    print(f"Next: uv run .cline/shared/scripts/gtm.py score --csv {dest}")


def gtmos_signals(paths: Paths) -> list[dict]:
    p = gtmos_dir(paths) / "signals.yaml"
    if not p.exists():
        return []
    return list((yaml.safe_load(p.read_text(encoding="utf-8")) or {}).get("signals") or [])


def gtmos_unregistered_signals(rows: list[dict], paths: Paths) -> list[str]:
    ids = {str(s.get("id")) for s in gtmos_signals(paths)}
    seen = {str((r.get("source_signal") or "")).strip() for r in rows}
    return sorted(s for s in seen if s and s not in ids)


# Signals: what puts an account in front of enrich. `signals.yaml` registers every source, and
# the ones marked `run: engine` are run by `signal-run`, one Manus list task each, with every row
# checked against its own page before it is written. Its output is the CSV enrich reads, so the
# date and page a signal found reach the scorer as checked values rather than being asked again,
# and `source_signal` reaches the CRM. A `kind: refires` signal re-surfaces an account already
# held; enrich reuses that account's recent answers, so it costs a page check, not a task.
GTMOS_SIGNAL_RUNS = ("engine", "manual", "vendor")
GTMOS_SIGNAL_KINDS = ("finds", "refires")
GTMOS_SIGNAL_PROFILE = "manus-1.6"   # a list is a longer task than one company; SIGNAL_PROFILE overrides
GTMOS_SIGNAL_PROMPT = """\
You are building a list of companies for a rules engine. An analyst will fetch every URL you \
return and check that your quote appears on that page, character for character. A row whose \
quote is not on its page is discarded, so a shorter list is better than a padded one.

Find: {brief}

For each company return:
- company_name, and domain: the company's own website domain, such as example.com, not the \
domain of the page reporting the event.
- signal_date: the date of the event as YYYY-MM-DD.
- signal_detail: one plain sentence saying what happened. Name no person.
- url: the page that reports the event, and quote: a verbatim span of at least 12 characters \
copied from that page that states the event. The page must state the date.
{returns}
Rules:
- Prefer the company's own newsroom, then reputable trade press.
- Do not cite {blocked}: the analyst cannot open them, so their rows are discarded.
- Only completed events. Nothing reported as rumoured or in talks.
- Never compose, paraphrase or tidy a quote.
- Do not ask a question; work with what you can find.

Return up to {expect} companies, the most recent first.
"""


def _gtmos_signal_segments(sig: dict, contract: dict) -> list[dict]:
    want = sig.get("segment")
    segs = contract.get("segments") or []
    if want in (None, "", "all"):
        return list(segs)
    ids = [want] if isinstance(want, str) else list(want)
    return [s for s in segs if s["id"] in ids]


def gtmos_signal_brief(sig: dict, contract: dict) -> tuple[str, list[str]]:
    """The signal's `brief` with each `{field}` filled from the rules of its segment, so a
    re-tune of the contract changes what is sourced with no second edit."""
    segs = _gtmos_signal_segments(sig, contract)
    crit = {c["field"]: c for s in segs[:1] for c in s.get("criteria") or []}
    probs: list[str] = []

    def fill(m: re.Match) -> str:
        c = crit.get(m.group(1))
        if not c:
            probs.append(f"`{{{m.group(1)}}}` names no field in segment "
                         f"{segs[0]['id'] if segs else '?'}")
            return m.group(0)
        v = c.get("value")
        if c["op"] == "within_days":
            return f"{v} days"
        if isinstance(v, list):
            return ", ".join(str(x) for x in v)
        return str(v if v is not None else "")

    text = re.sub(r"\{(\w+)\}", fill, " ".join(str(sig.get("brief") or "").split()))
    return text, probs


def gtmos_signal_problems(signals: list[dict], contract: dict) -> list[str]:
    probs: list[str] = []
    seg_ids = {s["id"] for s in contract.get("segments") or []}
    fields = set(gtmos_contract_fields(contract))
    seen: set[str] = set()
    for s in signals:
        sid = str(s.get("id") or "?")
        where = f"signals.yaml/{sid}"
        missing = [k for k in ("id", "segment", "source", "cadence", "owner", "run", "kind")
                   if not s.get(k)]
        if missing:
            probs.append(f"{where}: missing {', '.join(missing)}")
        if sid in seen:
            probs.append(f"{where}: id appears twice")
        seen.add(sid)
        want = s.get("segment")
        for w in ([want] if isinstance(want, str) else list(want or [])):
            if w != "all" and w not in seg_ids:
                probs.append(f"{where}: segment `{w}` is not in the contract "
                             f"({', '.join(sorted(seg_ids))} or all)")
        if s.get("run") and s["run"] not in GTMOS_SIGNAL_RUNS:
            probs.append(f"{where}: run is one of {', '.join(GTMOS_SIGNAL_RUNS)}")
        if s.get("kind") and s["kind"] not in GTMOS_SIGNAL_KINDS:
            probs.append(f"{where}: kind is one of {', '.join(GTMOS_SIGNAL_KINDS)}")
        if s.get("outreach") not in (None, "never"):
            probs.append(f"{where}: outreach is `never` or absent")
        for f in s.get("returns") or []:
            if f not in fields:
                probs.append(f"{where}: returns `{f}`, which no contract rule reads")
        if s.get("via") not in (None, "warm-paths"):
            probs.append(f"{where}: via is `warm-paths` or absent")
        elif s.get("via") and s.get("run") != "engine":
            probs.append(f"{where}: via: warm-paths needs run: engine")
        if s.get("run") == "engine" and s.get("via") == "warm-paths":
            pass  # gtm.py warm-paths builds it; there is no brief to fill.
        elif s.get("run") == "engine":
            if not s.get("brief"):
                probs.append(f"{where}: run: engine needs a `brief` for signal-run")
            elif not isinstance(want, str) or want == "all":
                probs.append(f"{where}: run: engine needs one segment, whose rules fill the brief")
            else:
                probs += [f"{where}: {p}" for p in gtmos_signal_brief(s, contract)[1]]
    return probs


def _gtmos_signal_gates(segs: list[dict]) -> dict[str, dict]:
    """The rules a returned value can fail a row on: required gates only, so a bonus answered
    "no" still leaves a fit company in the list."""
    return {c["field"]: c for s in segs[:1] for c in s.get("criteria") or [] if c.get("required")}


def cmd_signal_run(args, paths: Paths) -> None:
    import csv
    _gtmos_slug(paths)
    contract = gtmos_load_contract(paths)
    signals = {str(s.get("id")): s for s in gtmos_signals(paths)}
    sig = signals.get(args.id)
    if not sig:
        die(f"no signal `{args.id}` in signals.yaml. Engine-run ones: "
            + (", ".join(k for k, s in signals.items() if s.get("run") == "engine") or "none"))
    probs = gtmos_signal_problems([sig], contract)
    if probs:
        die("; ".join(probs))
    if sig.get("via") == "warm-paths":
        die(f"`{args.id}` runs through warm-paths, not a research brief: `gtm.py warm-paths "
            "--finds` for new companies, `gtm.py warm-paths` for held ones, `--csv <list>` for "
            "an inbound list.")
    segs = _gtmos_signal_segments(sig, contract)
    if all(s.get("parked") for s in segs):
        die(f"`{args.id}` sources for {', '.join(s['id'] for s in segs)}, which is parked in "
            "icp-rules.yaml. Unpark it there, with a decision record, first.")
    if sig.get("run") != "engine":
        die(f"`{args.id}` is run: {sig.get('run')}. Only run: engine signals have a brief the "
            "engine can send; build that list by its own route into the same CSV shape.")
    profile = (os.environ.get("SIGNAL_PROFILE") or "").strip() or GTMOS_SIGNAL_PROFILE
    if profile not in MANUS_PROFILES:
        die(f"unknown SIGNAL_PROFILE {profile!r}: one of {', '.join(MANUS_PROFILES)}")
    fields = gtmos_enrich_fields(contract, paths)
    # A field the engine measures itself is never asked of a researcher.
    returns = [f for f in sig.get("returns") or [] if f in fields and not fields[f].get("measure")]
    brief, _ = gtmos_signal_brief(sig, contract)
    content = GTMOS_SIGNAL_PROMPT.format(
        brief=brief, expect=args.expect, blocked=", ".join(GTMOS_ENRICH_UNREADABLE),
        returns="".join(f"- {f}: {fields[f]['ask']} Format: {fields[f]['format']}. And "
                        f"{f}_quote: a verbatim span from the same page that states it. Leave "
                        "both blank when that page does not state it.\n" for f in returns))
    cell = {"type": "string"}
    item = {"type": "object", "additionalProperties": False,
            "required": ["company_name", "domain", "signal_date", "signal_detail", "url",
                         "quote", *returns, *(f"{f}_quote" for f in returns)],
            "properties": {k: cell for k in ("company_name", "domain", "signal_date",
                                             "signal_detail", "url", "quote", *returns,
                                             *(f"{f}_quote" for f in returns))}}
    schema = {"type": "object", "additionalProperties": False, "required": ["companies"],
              "properties": {"companies": {"type": "array", "items": item}}}
    stamp = datetime.now().strftime("%Y-%m-%dT%H%M%S")
    outdir = gtmos_dir(paths) / "raw" / "signals"
    dest = Path(args.out) if args.out else outdir / f"{stamp}-{args.id}.csv"
    if not args.go:
        print(content)
        print(f"PLAN ONLY. Spends nothing. --go sends this as one Manus task on {profile} "
              f"({MANUS_CREDIT_ESTIMATE.get(profile, 'cost unknown')}, published guidance), "
              f"checks every row against its page, and writes {dest.parent.name}/<stamp>-"
              f"{args.id}.csv for `gtm.py enrich --csv`.")
        return
    key = manus_key()
    if not key:
        die(hidden_key("MANUS_API_KEY", f"gtm.py signal-run {args.id} --go") if in_team_sandbox()
            else "signal-run --go needs MANUS_API_KEY. See .env.example.")
    timeout = float(os.environ.get("SIGNAL_TIMEOUT") or 1800)
    eprint(f"Running {args.id} on {profile} (up to {timeout:.0f}s)")
    call = _gtmos_manus_task(content, schema, f"signal {args.id}", key, profile, timeout)
    if call.get("error"):
        die(f"signal-run: {call['error']} (task {call.get('task_id') or '?'})")
    rows = [r for r in (call.get("answer") or {}).get("companies") or [] if isinstance(r, dict)]
    # The event is checked as a date field: its quote on its page, and the date on the page too.
    date_spec = {"op": "within_days"}
    proposed: dict[str, dict] = {}
    for i, r in enumerate(rows):
        proposed[f"{i}:signal_date"] = {"value": str(r.get("signal_date") or ""),
                                        "url": str(r.get("url") or "").strip(),
                                        "quote": str(r.get("quote") or "").strip()}
        for f in returns:
            # Each value is held to its own quote. Only a date may lean on the event's, because
            # the date itself must also be on the page.
            own = str(r.get(f"{f}_quote") or "").strip()
            if not own and fields[f]["op"] == "within_days":
                own = proposed[f"{i}:signal_date"]["quote"]
            if str(r.get(f) or "").strip() and own:
                proposed[f"{i}:{f}"] = {"value": str(r[f]), "url": proposed[f"{i}:signal_date"][
                    "url"], "quote": own}
    specs = {k: (date_spec if k.endswith(":signal_date") else fields[k.split(":", 1)[1]])
             for k in proposed}
    checked = _gtmos_check_all(specs, proposed, paths)
    crit = _gtmos_signal_gates(segs)
    kept: dict[str, dict] = {}
    rejected: list[dict] = []
    for i, r in enumerate(rows):
        dom = re.sub(r"^https?://(www\.)?", "", str(r.get("domain") or "")).strip().strip(
            "/").split("/")[0].lower()
        when, state = checked[f"{i}:signal_date"]
        why = ("no domain" if "." not in dom else
               f"event: {state}" if state != "ok" else "")
        out = {"company_name": str(r.get("company_name") or "").strip(), "domain": dom,
               "source_signal": args.id, "signal_date": when,
               "signal_detail": "" if sig.get("outreach") == "never"
               else " ".join(str(r.get("signal_detail") or "").split()),
               "signal_url": proposed[f"{i}:signal_date"]["url"]}
        for f in returns:
            val, st = checked.get(f"{i}:{f}", ("", "not found"))
            if st == "ok":
                out.update({f: val, f"{f}_url": proposed[f"{i}:{f}"]["url"],
                            f"{f}_quote": proposed[f"{i}:{f}"]["quote"]})
                # A value the rules would fail now is not worth a task later.
                if not why and f in crit and gtmos_match(crit[f], {f: val}) is False:
                    why = f"fails {crit[f]['id']}"
        if why:
            rejected.append({"domain": dom, "why": why, **proposed[f"{i}:signal_date"]})
        elif dom in kept and kept[dom]["signal_date"] >= when:
            rejected.append({"domain": dom, "why": "duplicate"})
        else:
            kept[dom] = out
    dest.parent.mkdir(parents=True, exist_ok=True)
    cols = ["company_name", "domain", "source_signal", "signal_date", "signal_detail",
            "signal_url", *[c for f in returns for c in (f, f"{f}_url", f"{f}_quote")]]
    with dest.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        for r in sorted(kept.values(), key=lambda r: r["signal_date"], reverse=True):
            w.writerow(r)
    dest.with_suffix(".json").write_text(json.dumps(
        {"signal": args.id, "profile": profile, "contract_version": contract["version"],
         "brief": brief, "task_id": call.get("task_id"), "seconds": call.get("seconds"),
         "credits": call.get("credits"), "proposed": len(rows), "rejected": rejected},
        indent=2, ensure_ascii=False), encoding="utf-8")
    why: dict[str, int] = {}
    for r in rejected:
        k = r["why"].split(" (")[0]
        why[k] = why.get(k, 0) + 1
    print(f"{args.id}: {len(rows)} proposed, {len(kept)} kept -> {dest}")
    if why:
        print("Rejected: " + ", ".join(f"{k} {v}" for k, v in sorted(why.items())))
    print(f"Task: {call.get('seconds') or 0:.0f}s, {call.get('credits') or '?'} credits.")
    print(f"Next: uv run .cline/shared/scripts/gtm.py enrich --csv {dest}")


# Accounts: every company the engine has seen, one line each, rebuilt on demand from the ignored
# raw/ files. It names companies, so it prints and never writes a tracked file; the panel keeps
# to pipeline.json's counts. The score is computed now, against the current contract, from the
# newest verified value of each field, so a re-tuned contract re-ranks without a rerun.

def _gtmos_stamp(name: str) -> str:
    m = re.match(r"(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})", name)
    return f"{m[1]}T{m[2]}:{m[3]}:{m[4]}" if m else ""


def gtmos_accounts(paths: Paths, contract: dict) -> list[dict]:
    import csv
    raw = gtmos_dir(paths) / "raw"
    cfields = set(gtmos_contract_fields(contract))
    accs: dict[str, dict] = {}

    def acc(dom: str, name: str = "") -> dict:
        a = accs.setdefault(dom, {"domain": dom, "name": "", "signals": [], "rejected": [],
                                  "fields": {}, "enriched": "", "error": ""})
        a["name"] = a["name"] or (name or "").strip()
        return a

    def keep(a: dict, field: str, ev: dict) -> None:
        if ev.get("state") == "ok" and str(ev.get("value") or "").strip() and \
                ev["at"] >= a["fields"].get(field, {}).get("at", ""):
            a["fields"][field] = ev

    # A newer warm-paths --finds list replaces the older ones: a rerun with a different cut
    # must not leave the last run's companies queued for enrich. An older list's row still
    # counts for an account enriched since, so its signal stays attributed (see below).
    finds = sorted((raw / "signals").glob("*-warm-path.csv"))
    stale = set(finds[:-1])
    later: list[tuple[str, dict]] = []
    for f in sorted((raw / "signals").glob("*.csv")):
        at = _gtmos_stamp(f.name)
        with f.open(newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        for r in rows:
            dom = (r.get("domain") or "").strip().lower()
            if not dom:
                continue
            if f in stale:
                later.append((at, r))
                continue
            a = acc(dom, r.get("company_name") or "")
            a["signals"].append({"id": r.get("source_signal") or "", "date": r.get("signal_date")
                                 or "", "detail": r.get("signal_detail") or "",
                                 "url": r.get("signal_url") or "", "found": at})
            for c in cfields:
                if r.get(c) and r.get(f"{c}_url") and r.get(f"{c}_quote"):
                    keep(a, c, {"value": r[c], "url": r[f"{c}_url"], "quote": r[f"{c}_quote"],
                                "state": "ok", "from": "signal", "at": at})
        try:
            doc = json.loads(f.with_suffix(".json").read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for rj in doc.get("rejected") or []:
            if rj.get("domain") and rj.get("why") != "duplicate":
                acc(rj["domain"])["rejected"].append(
                    {"id": doc.get("signal") or "", "why": rj.get("why") or "", "found": at,
                     "url": rj.get("url") or ""})
    for f in sorted((raw / "enrich").glob("*.json")):
        at = _gtmos_stamp(f.name)
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for e in doc.get("accounts") or []:
            dom = (e.get("domain") or "").strip().lower()
            if not dom:
                continue
            a = acc(dom, e.get("company_name") or "")
            # A hiring count is measured, not researched: it does not make an account enriched.
            if doc.get("profile") != "jobs" and at >= a["enriched"]:
                a["enriched"], a["error"] = at, e.get("error") or ""
            for field, ev in (e.get("fields") or {}).items():
                keep(a, field, {**ev, "from": ev.get("from") or "manus", "at": ev.get("at") or at})
    for at, r in later:
        a = accs.get((r.get("domain") or "").strip().lower())
        if a and a["enriched"] and not any(x["id"] == "warm-path" for x in a["signals"]):
            a["signals"].append({"id": "warm-path", "date": r.get("signal_date") or "",
                                 "detail": r.get("signal_detail") or "", "url": "",
                                 "found": at})
    asked = set(gtmos_enrich_fields(contract, paths))
    warm = warm_latest(paths)
    for a in accs.values():
        a["warm"] = warm.get(a["domain"]) or {}
        res = gtmos_score({"domain": a["domain"], **{k: v["value"]
                                                     for k, v in a["fields"].items()}}, contract)
        a["score"] = res
        seg = next((g for g in contract.get("segments") or [] if g["id"] == res["segment"]), {})
        a["fails"] = [c["id"] for c in seg.get("criteria") or []
                      if c.get("required") and c["id"] not in res["segments"].get(
                          res["segment"], {}).get("matched", [])
                      and c["field"] not in res["missing"]]
        a["verified"] = sorted(set(a["fields"]) & asked)
        a["asked"] = len(asked)
        a["stage"] = ("rejected" if a["rejected"] and not a["signals"] and not a["enriched"] else
                      "to enrich" if not a["enriched"] else
                      "disqualified" if res["disqualified"] else
                      "qualifies" if res["qualified"] else "below bar")
    order = {"qualifies": 0, "to enrich": 1, "below bar": 2, "disqualified": 3, "rejected": 4}
    # Two stable sorts: freshest signal first within a stage and score.
    out = sorted(accs.values(), key=lambda a: max((s["date"] for s in a["signals"]),
                                                  default=""), reverse=True)
    return sorted(out, key=lambda a: (order[a["stage"]], -a["score"]["score"]))


def cmd_accounts(args, paths: Paths) -> None:
    _gtmos_slug(paths)
    contract = gtmos_load_contract(paths)
    accs = gtmos_accounts(paths, contract)
    if args.push:
        cmd_accounts_push(args, paths, contract, accs)
        return
    if args.stage:
        accs = [a for a in accs if a["stage"] == args.stage]
    if getattr(args, "sort", None) == "warm":
        # Strength sorts beside the score, never inside it: fit first, then who we know.
        accs.sort(key=lambda a: (-(a["warm"].get("warm_buyer_paths") or 0),
                                 -(a["warm"].get("warm_strength") or 0),
                                 -(a["warm"].get("warm_paths") or 0)))
    if args.domain:
        accs = [a for a in accs if a["domain"] == args.domain.strip().lower()]
        if not accs:
            die(f"no account {args.domain} in {gtmos_dir(paths) / 'raw'}")
    if args.json:
        print(json.dumps(accs, indent=2, ensure_ascii=False, default=str))
        return
    if not accs:
        print("No accounts yet. Run `gtm.py signal-run <id> --go` or `gtm.py enrich --csv`.")
        return
    if args.domain:
        a = accs[0]
        s = a["score"]
        print(f"{a['name'] or a['domain']} ({a['domain']}): {a['stage']}, "
              f"{s['segment'] or '-'} {s['score']}, contract {s['contract_version']}")
        for sg in a["signals"]:
            print(f"  signal {sg['id']} {sg['date']} (found {sg['found'][:10]}): {sg['detail']}"
                  f"\n    {sg['url']}")
        for r in a["rejected"]:
            print(f"  rejected by {r['id']} on {r['found'][:10]}: {r['why']}")
        if a["enriched"]:
            print(f"  enriched {a['enriched'][:10]}" + (f", error: {a['error']}" if a["error"]
                                                        else ""))
        for k, ev in sorted(a["fields"].items()):
            print(f"  {k:<22} {ev['value'][:40]:<40} {ev['from']:<6} {ev['at'][:10]}  "
                  f"{ev.get('url') or ''}")
        if a["warm"]:
            w = a["warm"]
            print(f"  warm: {w['warm_buyer_paths']} buyer paths, {w['warm_hops']} hops, "
                  f"{w['warm_unknown']} unknown, best strength {w['warm_strength'] or '-'}, via "
                  f"{', '.join(w['warm_groups'])} ({w['warm_at'][:10]}); people: warm-paths --domain")
        print(f"  passed: {', '.join(s['reasons']) or '-'}")
        print(f"  fails: {', '.join(a['fails']) or '-'}")
        print(f"  missing: {', '.join(s['missing']) or '-'}")
        return
    print(f"{len(accs)} accounts, scored now against {contract['version']}")
    print(f"{'domain':<26} {'stage':<12} {'segment':<8} {'score':>5}  {'signal':<26} "
          f"{'enriched':<10} {'fields':>6} {'warm':>5}  fails, then missing")
    for a in accs:
        sg = max(a["signals"], key=lambda s: s["date"], default=None)
        sig = (f"{sg['id']} {sg['date']}" if sg else
               f"{a['rejected'][-1]['id']} {a['rejected'][-1]['found'][:10]}" if a["rejected"]
               else "-")
        s = a["score"]
        seg = "-" if a["stage"] == "rejected" else s["segment"] or "-"
        gaps = (a["rejected"][-1]["why"] if a["stage"] == "rejected" else
                ", ".join([*(f"fails {f}" for f in a["fails"]), *s["missing"]]))
        print(f"{a['domain'][:26]:<26} {a['stage']:<12} {seg:<8} "
              f"{s['score']:>5}  {sig[:26]:<26} {a['enriched'][:10] or '-':<10} "
              f"{len(a['verified']):>2}/{a['asked']:<3} "
              f"{(str(a['warm'].get('warm_buyer_paths', 0)) + '/' + str(a['warm'].get('warm_paths', 0))) if a['warm'] else '-':>5}  {gaps[:60]}")
    n: dict[str, int] = {}
    for a in accs:
        n[a["stage"]] = n.get(a["stage"], 0) + 1
    print("  ".join(f"{k}: {v}" for k, v in n.items()))


# ------------------------------------------------ accounts --push: names to the CRM, counts to git
#
# The panel runs on a host that never sees the laptop's raw/, and names must stay out of git. So
# `accounts --push` splits what `accounts` knows two ways: every company past the signal check goes
# to the CRM as a company record carrying its stage, score and the values the score read, and a
# count-only run log, `runs.json`, goes to the tracked tree for the trend. The CRM is where people
# already live, so a company there costs no new place an erasure has to reach.

_GTMOS_REASON = re.compile(r"^[a-z][a-z _:-]{0,40}$")
_GTMOS_META = re.compile(r"""<meta\s+[^>]*(?:name|property)=["'](?:og:)?description["'][^>]*>""",
                         re.I)


def _gtmos_stage(a: dict) -> str:
    return a["stage"].replace(" ", "_")


def _gtmos_reason(why: Any) -> str:
    """A reject reason cut to its closed prefix: `event: unreachable (HTTP 403)` counts as
    `event: unreachable`, and anything that does not look like an engine reason is `other`."""
    r = str(why or "").split(" (")[0].strip().lower()
    return r if _GTMOS_REASON.match(r) else "other"


def gtmos_summary(domain: str, client: "httpx.Client") -> str:
    """The homepage's own one-liner, from its meta description: free, and the company's words."""
    try:
        r = client.get(f"https://{domain}/")
    except httpx.HTTPError:
        return ""
    if r.status_code >= 400:
        return ""
    for tag in _GTMOS_META.findall(r.text[:200_000]):
        m = re.search(r"""content=(["'])(.*?)\1""", tag, re.I | re.S)
        if m:
            text = re.sub(r"\s+", " ", html.unescape(m.group(2))).strip()
            if len(text) > 20:
                return text[:240]
    return ""


def gtmos_summaries(paths: Paths, domains: list[str]) -> dict[str, str]:
    """Cached in raw/summaries.json, so a push fetches each homepage once."""
    p = gtmos_dir(paths) / "raw" / "summaries.json"
    try:
        have = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        have = {}
    todo = [d for d in domains if d not in have]
    if todo:
        with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True) as c:
            with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
                for d, text in zip(todo, ex.map(lambda d: gtmos_summary(d, c), todo)):
                    have[d] = text
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(have, indent=2, ensure_ascii=False), encoding="utf-8")
    return {d: have.get(d, "") for d in domains}


def gtmos_runs(paths: Paths, contract: dict, accs: list[dict]) -> list[dict]:
    """One count-only line per signal, enrich and hiring run, rebuilt from raw/ each time, so the
    log needs no backfill and cannot drift from the evidence. Every value is a number or a member
    of a closed set: a registered signal id, a contract field, a stage, a reject-reason prefix."""
    import csv
    raw = gtmos_dir(paths) / "raw"
    stage = {a["domain"]: _gtmos_stage(a) for a in accs}
    signals = {slugify(s["id"]) for s in gtmos_signals(paths)}
    fields = set(gtmos_contract_fields(contract))

    def sig(v: Any) -> str:
        return slugify(str(v or "")) if slugify(str(v or "")) in signals else "other"

    def ver(v: Any) -> str:
        return v if isinstance(v, str) and GTMOS_VERSION.match(v) else "other"

    def now_stages(doms: Iterable[str]) -> dict[str, int]:
        out: dict[str, int] = {}
        for d in doms:
            k = stage.get(d, "rejected")
            out[k] = out.get(k, 0) + 1
        return out

    runs: list[dict] = []
    signal_stamps: dict[str, str] = {}
    for f in sorted((raw / "signals").glob("*.json")):
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        rows: list[dict] = []
        if f.with_suffix(".csv").exists():
            with f.with_suffix(".csv").open(newline="", encoding="utf-8") as fh:
                rows = list(csv.DictReader(fh))
        doms = [(r.get("domain") or "").strip().lower() for r in rows if r.get("domain")]
        if doc.get("backend"):
            # warm-paths --finds: no page check ran, so it is no signal run and stays out of the
            # pass rate. Counted as a warm line: companies found, and how many have a domain yet.
            signal_stamps[f.stem] = sig(doc.get("signal"))
            backend = doc["backend"] if doc["backend"] in GTMOS_WARM_BACKENDS else "other"
            runs.append({"at": _gtmos_stamp(f.name), "kind": "warm", "signal": "finds",
                         "source": backend, "contract_version": ver(doc.get("contract_version")),
                         "proposed": len(rows), "passed": len(doms),
                         "stages_now": now_stages(doms)})
            continue
        why: dict[str, int] = {}
        for rj in doc.get("rejected") or []:
            k = _gtmos_reason(rj.get("why"))
            why[k] = why.get(k, 0) + 1
        signal_stamps[f.stem] = sig(doc.get("signal"))
        runs.append({"at": _gtmos_stamp(f.name), "kind": "signal", "signal": sig(doc.get("signal")),
                     "source": "signal", "contract_version": ver(doc.get("contract_version")),
                     "proposed": int(doc.get("proposed") or 0), "passed": len(doms),
                     "rejected": why, "credits": float(doc.get("credits") or 0),
                     "seconds": round(float(doc.get("seconds") or 0)),
                     "stages_now": now_stages(doms)})
    for f in sorted((raw / "enrich").glob("*.json")):
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        accounts = doc.get("accounts") or []
        doms = [(e.get("domain") or "").strip().lower() for e in accounts if e.get("domain")]
        at = _gtmos_stamp(f.name)
        if doc.get("profile") == "jobs":
            ok = sum(1 for e in accounts for v in (e.get("fields") or {}).values()
                     if v.get("state") == "ok")
            runs.append({"at": at, "kind": "hiring", "signal": "", "source": "all",
                         "contract_version": ver(doc.get("contract_version")),
                         "accounts": len(doms), "measured": ok})
            continue
        # An enrich run over a signal's CSV is named after it: <stamp>-<stamp>-<signal>.json.
        src = re.sub(r"^\d{4}-\d{2}-\d{2}T\d{6}-", "", f.stem).removesuffix(".enriched")
        from_sig = signal_stamps.get(src)
        # A run over a list whose answers are known (enrich-test, holdout) tests the questions;
        # the panel tables it and keeps it out of every trend.
        calibration = not from_sig and bool(re.search(r"(^|-)(test|holdout|calibration)", src))
        per: dict[str, dict[str, int]] = {}
        for e in accounts:
            for k, v in (e.get("fields") or {}).items():
                if k not in fields:
                    continue
                st = v.get("state") or "not found"
                c = per.setdefault(k, {"proposed": 0, "verified": 0})
                c["proposed"] += st not in ("not found", "call failed")
                c["verified"] += st == "ok"
        called = [e for e in accounts if e.get("asked", 1)]
        cr = [float(e["credits"]) for e in called if isinstance(e.get("credits"), (int, float))]
        runs.append({"at": at, "kind": "enrich", "signal": from_sig or "",
                     "source": "signal" if from_sig else "list", "calibration": calibration,
                     "contract_version": ver(doc.get("contract_version")),
                     "profile": str(doc.get("profile") or "")[:30], "accounts": len(doms),
                     "tasks": len(called), "errors": sum(1 for e in accounts if e.get("error")),
                     "from_signal": sum(int(e.get("from_signal") or 0) for e in accounts),
                     "from_cache": sum(int(e.get("from_cache") or 0) for e in accounts),
                     "credits": sum(cr), "seconds": round(sum(float(e.get("seconds") or 0)
                                                              for e in called)),
                     "fields": per, "stages_now": now_stages(doms)})
    for f in sorted((raw / "warm").glob("*-paths.json")):
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        runs.append({**warm_run_line(doc), "at": _gtmos_stamp(f.name)})
    return sorted(runs, key=lambda r: r["at"])


def gtmos_push_values(a: dict, summary: str, keep_stage: bool) -> dict:
    s = a["score"]
    sg = max(a["signals"], key=lambda x: x["date"], default=None)
    gaps = "; ".join(x for x in (", ".join(f"fails {f}" for f in a["fails"]),
                                 ", ".join(f"missing {m}" for m in s["missing"])) if x)
    v: dict[str, Any] = {"domains": [a["domain"]], "icp_score": s["score"],
                         "icp_segment": s["segment"] or "", "icp_contract_version":
                         s["contract_version"], "outbound_fails": gaps[:500]}
    if a["name"]:
        v["name"] = a["name"]
    if not keep_stage:
        v["outbound_stage"] = _gtmos_stage(a)
    if sg:
        v.update(source_signal=sg["id"], signal_date=sg["date"], signal_detail=sg["detail"][:500],
                 signal_url=sg["url"])
    if summary:
        v["outbound_summary"] = summary
    for k, ev in a["fields"].items():
        v[f"{GTMOS_FIT_PREFIX}{k}"] = str(ev["value"])[:200]
    w = a.get("warm") or {}
    if w:
        v.update(warm_paths=w["warm_paths"], warm_buyer_paths=w["warm_buyer_paths"],
                 warm_groups=", ".join(w["warm_groups"]))
        if w.get("warm_strength") is not None:
            v["warm_strength"] = w["warm_strength"]
    return v


def cmd_accounts_push(args, paths: Paths, contract: dict, accs: list[dict]) -> None:
    runs = gtmos_runs(paths, contract, accs)
    rel = f"research/{paths.slug}/gtm-os/runs.json"
    doc = {"generated": now_iso(), "contract_current": contract["version"], "runs": runs}
    text = json.dumps(doc, indent=2) + "\n"
    leaks = sorted(set(m.group(0) for m in _GTMOS_UNSAFE.finditer(text)))
    if leaks:
        die(f"refused to write {rel}: it holds what looks like contact data {leaks[:5]}")
    push = [a for a in accs if a["stage"] != "rejected"]
    summaries = gtmos_summaries(paths, [a["domain"] for a in push])
    n_sum = sum(1 for d in summaries.values() if d)
    if args.dry_run:
        print(f"Dry run: {len(runs)} runs for {rel}; {len(push)} companies to the CRM "
              f"({n_sum} with a homepage one-liner). First payload:")
        if push:
            print(json.dumps(gtmos_push_values(push[0], summaries[push[0]["domain"]], False),
                             indent=2, ensure_ascii=False))
        return
    (paths.root / rel).write_text(text, encoding="utf-8")
    print(f"Wrote {rel}: {len(runs)} runs, counts only.")
    if not os.environ.get("ATTIO_API_KEY"):
        die("ATTIO_API_KEY is not set: runs.json is written, no company pushed.")
    crm = gtmos_crm()
    fit = sorted({k for a in push for k in a["fields"]})
    made = crm.ensure_fields({"companies": GTMOS_CRM_FIELDS["companies"] + [
        (f"{GTMOS_FIT_PREFIX}{k}", "text", f"Verified value of contract field {k}") for k in fit]})
    if made:
        print(f"{crm.name}: created {len(made)} attributes.")
    # A stage past the engine's own (batched and on) belongs to the sequencer or a person.
    held = {r.get("domains"): r.get("outbound_stage") for r in
            (crm.flatten(x) for x in crm.list_records("companies"))}
    engine = {"to_enrich", "below_bar", "qualifies", "disqualified", None, ""}
    n = 0
    for a in push:
        crm.upsert("companies", "domains", gtmos_push_values(
            a, summaries[a["domain"]], held.get(a["domain"]) not in engine))
        n += 1
    stages: dict[str, int] = {}
    for a in push:
        stages[_gtmos_stage(a)] = stages.get(_gtmos_stage(a), 0) + 1
    print(f"{crm.name}: upserted {n} companies by domain ("
          + ", ".join(f"{k} {v}" for k, v in stages.items()) + f"); {n_sum} with a one-liner.")
    print("The hosted panel shows them after the next pull: pipeline-pull, or its hourly timer.")


# ------------------------------------------------ warm-paths: who we know at each account
#
# A warm path is a connector (a founder, an investor, an advisor) who knows someone at an
# account. Two backends give one output: connector exports a person places under the ignored
# raw/network/<group>/<connector>.csv (LinkedIn's Connections.csv), or The Swarm's relationships
# endpoint when SWARM_API_KEY is set. People stay in raw/: the printed digest and the runs.json
# line are counts, so a person's name never reaches the model's context or git (gtm-os.md rule 1).
# Strength is a sort column beside the score, never a weight in it (rule 5: the score is fit).

GTMOS_NETWORK_GROUPS = ("employees", "investors", "advisors", "customers", "portfolio", "others")
# Set by a person in the CRM as an ask moves; the engine counts it and never moves it.
GTMOS_INTRO_STATUSES = ("asked", "introduced", "meeting", "declined", "no_reply")
GTMOS_WARM_BACKENDS = ("csv", "swarm")
SWARM_URL = "https://bee.theswarm.com/v3/relationships"
# The Swarm's docs mark the singular field deprecated; their examples still use it.
SWARM_DOMAIN_FIELD = "profile_info.current_company_websites"
_WARM_LEGAL = re.compile(r"\b(inc|incorporated|llc|ltd|limited|corp|corporation|co|company|gmbh|"
                         r"plc|sa|ag|bv|nv|oy|ab|as|pty|srl|spa|holdings|group|technologies|"
                         r"technology|labs|software|hq)\b")


def _warm_norm(name: Any) -> str:
    s = re.sub(r"[^\w\s]", " ", str(name or "").lower().replace("&", " and "))
    return " ".join(_WARM_LEGAL.sub(" ", s).split())


def _warm_dom(v: Any) -> str:
    return re.sub(r"^https?://(www\.)?", "", str(v or "").strip().lower()).strip("/").split("/")[0]


def warm_read_export(p: Path) -> list[dict]:
    """LinkedIn's Connections.csv opens with a few "Notes:" lines before its header row."""
    import csv
    import io
    lines = p.read_text(encoding="utf-8-sig", errors="replace").splitlines()
    start = next((i for i, ln in enumerate(lines) if ln.lower().startswith("first name")), 0)
    return list(csv.DictReader(io.StringIO("\n".join(lines[start:]))))


def warm_csv_connections(net: Path) -> tuple[list[dict], list[str]]:
    """Every connection in every connector's export, with the optional hand-set strength
    (raw/network/strength.csv: connector, url, strength 1-3) joined on."""
    import csv
    conns: list[dict] = []
    notes: list[str] = []
    if net.is_dir():
        for d in sorted(x for x in net.iterdir() if x.is_dir()):
            if d.name not in GTMOS_NETWORK_GROUPS:
                notes.append(f"raw/network/{d.name}/ is not a group "
                             f"({', '.join(GTMOS_NETWORK_GROUPS)}): skipped")
                continue
            for f in sorted(d.glob("*.csv")):
                if f.name.endswith(".positions.csv"):
                    continue
                for r in warm_read_export(f):
                    name = " ".join(x for x in (r.get("First Name"), r.get("Last Name")) if x)
                    conns.append({"connector": f.stem, "group": d.name, "name": name.strip(),
                                  "title": (r.get("Position") or "").strip(),
                                  "company": (r.get("Company") or "").strip(), "domain": "",
                                  "url": (r.get("URL") or "").strip(), "strength": None,
                                  "origin": "linkedin_connection"})
    sf = net / "strength.csv"
    if sf.exists():
        with sf.open(newline="", encoding="utf-8") as fh:
            st = {(r.get("connector", "").strip(), r.get("url", "").strip()): r.get("strength")
                  for r in csv.DictReader(fh)}
        for c in conns:
            v = st.get((c["connector"], c["url"]))
            if v and str(v).strip().isdigit():
                c["strength"] = int(v)
    return conns, notes


def warm_match(conns: list[dict], accounts: dict[str, str]) -> list[dict]:
    """Fill each connection's domain from the accounts {domain: name}: by normalised company
    name, then by the domain's first label. Two accounts for one name is ambiguous: it is
    listed, never guessed."""
    by_name: dict[str, set[str]] = {}
    for dom, name in accounts.items():
        for k in {_warm_norm(name), _warm_norm(dom.split(".")[0])} - {""}:
            by_name.setdefault(k, set()).add(dom)
            by_name.setdefault(k.replace(" ", ""), set()).add(dom)
    ambiguous: dict[str, list[str]] = {}
    for c in conns:
        if c.get("domain"):
            continue
        k = _warm_norm(c["company"])
        hits = by_name.get(k) or by_name.get(k.replace(" ", "")) or set()
        if len(hits) == 1:
            c["domain"] = next(iter(hits))
        elif len(hits) > 1:
            ambiguous[c["company"]] = sorted(hits)
    return [{"company": k, "domains": v} for k, v in sorted(ambiguous.items())]


def warm_swarm(body_query: dict, key: str, cache: Path, groups: dict[str, str],
               max_pages: int = 50) -> list[dict]:
    """Every relationship the query returns, paged. Free: the endpoint spends no credits."""
    out: list[dict] = []
    token = None
    cache.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%dT%H%M%S")
    for page in range(max_pages):
        body: dict[str, Any] = {"query": body_query, "limit": 1000}
        if token:
            body["pagination_token"] = token
        r = http_retry(lambda: httpx.post(SWARM_URL, json=body, timeout=60.0,
                                          headers={"x-api-key": key}), label="swarm")
        if r.status_code != 200:
            die(f"The Swarm: HTTP {r.status_code} {r.text[:200]}")
        doc = r.json()
        (cache / f"{stamp}-{page:02d}.json").write_text(json.dumps(doc), encoding="utf-8")
        # The OpenAPI schema says {items, pagination_token}; one example page shows a bare list.
        items = doc if isinstance(doc, list) else doc.get("items") or []
        for it in items:
            p = it.get("profile") or {}
            for c in it.get("connections") or []:
                who = str(c.get("connector_name") or c.get("user_name") or "").strip()
                strength = c.get("connection_strength_normalized", c.get("strength_normalized"))
                try:
                    strength = int(strength) if strength is not None else None
                except (TypeError, ValueError):
                    strength = None
                origins = sorted({str(s.get("origin")) for s in c.get("sources") or []
                                  if s.get("origin")})
                out.append({"connector": who, "group": groups.get(who.lower(), "others"),
                            "name": str(p.get("full_name") or "").strip(),
                            "title": str(p.get("current_title") or "").strip(),
                            "company": str(p.get("current_company_name") or "").strip(),
                            "domain": _warm_dom(p.get("current_company_website")),
                            "url": str(p.get("linkedin_url") or p.get("linkedin_slug") or ""),
                            "strength": strength, "origin": ",".join(origins)})
        token = None if isinstance(doc, list) else doc.get("pagination_token")
        if not token or not items:
            break
    return out


def warm_groups_map(net: Path) -> dict[str, str]:
    """The Swarm does not say which group a connector is in, so raw/network/groups.csv does:
    connector (as The Swarm names them), group."""
    import csv
    f = net / "groups.csv"
    if not f.exists():
        return {}
    with f.open(newline="", encoding="utf-8") as fh:
        return {str(r.get("connector") or "").strip().lower(): str(r.get("group") or "").strip()
                for r in csv.DictReader(fh)
                if str(r.get("group") or "").strip() in GTMOS_NETWORK_GROUPS}


def warm_persona(paths: Paths) -> tuple[dict | None, str]:
    """The compiled persona contract, or None and why. With none, every path is `unknown`, so a
    missing contract never reads as "no buyer paths"."""
    d = gtmos_dir(paths)
    src, out = d / "persona-rules.yaml", d / "persona-contract.json"
    if not out.exists():
        return None, "no persona-contract.json: every path is unknown until `gtm.py persona-contract`"
    contract = json.loads(out.read_text(encoding="utf-8"))
    if src.exists():
        now = persona_compile(yaml.safe_load(src.read_text(encoding="utf-8")) or {})["version"]
        if now != contract.get("version"):
            return None, "persona-contract.json is stale against persona-rules.yaml: recompile"
    return contract, ""


def warm_classify(conns: list[dict], persona: dict | None) -> None:
    target = {p["id"] for p in (persona or {}).get("personas") or [] if p.get("target")}
    for c in conns:
        pid = persona_of(c["title"], None, persona) if persona else "unknown"
        c["persona"] = pid
        c["role"] = "unknown" if pid == "unknown" else "buyer" if pid in target else "hop"


def warm_summary(conns: list[dict]) -> dict[str, dict]:
    """Per account: paths, buyer paths, best strength, groups. Counts and closed sets only."""
    out: dict[str, dict] = {}
    for c in conns:
        if not c.get("domain"):
            continue
        a = out.setdefault(c["domain"], {"warm_paths": 0, "warm_buyer_paths": 0, "warm_hops": 0,
                                         "warm_unknown": 0, "warm_strength": None,
                                         "warm_groups": []})
        a["warm_paths"] += 1
        a[{"buyer": "warm_buyer_paths", "hop": "warm_hops"}.get(c["role"], "warm_unknown")] += 1
        if c["strength"] is not None and (a["warm_strength"] is None
                                          or c["strength"] > a["warm_strength"]):
            a["warm_strength"] = c["strength"]
        if c["group"] not in a["warm_groups"]:
            a["warm_groups"] = sorted([*a["warm_groups"], c["group"]])
    return out


# Company fields that name no company: a find on one of these could never be enriched.
_WARM_NO_COMPANY = re.compile(r"\b(stealth|self[- ]?employed|freelance|independent|consultant|"
                              r"consulting|retired|confidential|various|none|n/?a)\b", re.I)


def warm_excluded(net: Path) -> tuple[set[str], int, int]:
    """Companies --finds leaves out, as normalised names: every employer in a connector's own
    LinkedIn Positions.csv, saved beside their export as <connector>.positions.csv (their
    former colleagues are known to them, not prospects), and each line of
    raw/network/exclude.txt (companies too large or otherwise outside the ICP).
    Returns the set and how many names came from each source."""
    import csv
    import io
    out: set[str] = set()
    n_pos = n_list = 0
    if net.is_dir():
        for f in sorted(net.glob("*/*.positions.csv")):
            text = f.read_text(encoding="utf-8-sig", errors="replace")
            for r in csv.DictReader(io.StringIO(text)):
                k = _warm_norm(r.get("Company Name") or r.get("Company"))
                if k and k not in out:
                    out.add(k)
                    n_pos += 1
        ex = net / "exclude.txt"
        if ex.exists():
            for ln in ex.read_text(encoding="utf-8").splitlines():
                k = _warm_norm(ln.split("#")[0])
                if k and k not in out:
                    out.add(k)
                    n_list += 1
    return out, n_pos, n_list


def _warm_is_excluded(company: str, excluded: set[str]) -> bool:
    """An excluded name also covers its regional arms: excluding `globex` drops
    Globex Mobile and Globex India."""
    k = _warm_norm(company)
    return any(k == e or k.startswith(e + " ") for e in excluded)


# Hosts a search returns for a company name that are never the company's own site.
_WARM_NOT_SITE = ("linkedin.", "wikipedia.", "crunchbase.", "bloomberg.", "facebook.",
                  "twitter.", "x.com", "instagram.", "youtube.", "glassdoor.", "indeed.",
                  "zoominfo.", "pitchbook.", "apollo.io", "rocketreach.", "craft.co", "cbinsights.",
                  "tracxn.", "owler.", "dnb.com", "github.com", "medium.com", "reddit.",
                  "builtin", "wellfound.", "ycombinator.com", "g2.com", "capterra.", "yelp.",
                  "mapquest.", "forbes.", "techcrunch.", "prnewswire.", "businesswire.")


def warm_domain_guess(name: str, results: list[dict]) -> str:
    """The company's own domain from search results, or "" when no result is plainly it.
    A result counts only when its domain's main label carries the name: the compact name (four
    letters or more) is inside the label, the label is at least half the compact name and
    inside it, or the label starts with the name's first word, when that word is the whole name
    (Zed Labs, its suffix stripped, is zedlabs.com) or five letters or more (Kestrel IoT
    Networks is kestrel.ie; ivo-rail is not ivo.com). Only the first word counts, since later
    ones are generic (Marketing, Networks). A guess that fails this is left blank, never kept."""
    k = _warm_norm(name)
    compact = k.replace(" ", "")
    first = k.split()[0] if k else ""
    if not compact:
        return ""
    for r in results:
        host = _warm_dom(r.get("url"))
        if not host or any(b in host for b in _WARM_NOT_SITE):
            continue
        parts = host.split(".")
        if len(parts) < 2:
            continue
        # acme.co.uk keeps three labels, shop.acme.com two.
        keep = 3 if len(parts) > 2 and parts[-2] in ("co", "com", "net", "org") else 2
        label = parts[-keep]
        flat = label.replace("-", "")
        if ((len(compact) >= 4 and compact in flat)
                or (len(flat) >= max(4, len(compact) // 2) and flat in compact)
                or (flat.startswith(first) and len(first) >= 3
                    and (first == k or len(first) >= 5))):
            return ".".join(parts[-keep:])
    return ""


def warm_resolve(rows: list[dict], cache_file: Path, search=None) -> tuple[int, int, int]:
    """Fill each blank `domain` from a web search for the company's site. The result URLs are
    cached by normalised name in raw/warm/domains.json, so a rerun, or a change to the guess
    rule, spends nothing. Company names leave the laptop as search queries; no person does.
    Returns (looked up, from cache, found)."""
    search = search or (lambda q: web_search(q, 6))
    cache = json.loads(cache_file.read_text(encoding="utf-8")) if cache_file.exists() else {}
    cache = {k: v for k, v in cache.items() if isinstance(v, list)}
    looked = cached = found = 0
    for r in rows:
        if r["domain"]:
            continue
        k = _warm_norm(r["company_name"])
        if k in cache:
            cached += 1
        else:
            looked += 1
            cache[k] = [x.get("url", "") for x in search(f"{r['company_name']} official website")]
        r["domain"] = warm_domain_guess(r["company_name"], [{"url": u} for u in cache[k]])
        found += bool(r["domain"])
    cache_file.parent.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(cache, indent=2, sort_keys=True), encoding="utf-8")
    return looked, cached, found


def warm_finds(conns: list[dict], held: set[str], persona_version: str,
               excluded: set[str] | None = None, max_connections: int | None = None,
               ) -> tuple[list[dict], dict[str, int]]:
    """Buyer-persona connections at companies we do not hold, one signal row per company in
    the handoff shape `enrich --csv` reads. The detail names groups and counts, never a person.
    A CSV export carries no domain, so `--resolve` or a person fills it before enrich; The
    Swarm fills it. Left out, and counted: excluded companies, fields that name no company,
    and, with max_connections, companies where the connectors know more than that many people
    in any role, a proxy for a company too large for the segment. Returns (rows, dropped)."""
    excluded = excluded or set()
    size: dict[str, int] = {}
    for c in conns:
        k = c["domain"] or _warm_norm(c["company"])
        if k:
            size[k] = size.get(k, 0) + 1
    dropped = {"excluded": 0, "no company": 0, "too many connections": 0}
    by: dict[str, dict] = {}
    for c in conns:
        if c["role"] != "buyer" or (c["domain"] and c["domain"] in held) or not c["company"]:
            continue
        k = c["domain"] or _warm_norm(c["company"])
        if not k:
            continue
        if k not in by:
            why = ("no company" if _WARM_NO_COMPANY.search(c["company"])
                   else "excluded" if _warm_is_excluded(c["company"], excluded)
                   else "too many connections" if max_connections and size[k] > max_connections
                   else "")
            if why:
                dropped[why] += 1
                by[k] = {"drop": True}
        r = by.setdefault(k, {"company_name": c["company"], "domain": c["domain"], "n": 0,
                              "groups": set()})
        if r.get("drop"):
            continue
        r["n"] += 1
        r["groups"].add(c["group"])
    rows = []
    for r in sorted((r for r in by.values() if not r.get("drop")), key=lambda r: -r["n"]):
        rows.append({"company_name": r["company_name"], "domain": r["domain"],
                     "source_signal": "warm-path", "signal_date": today(),
                     "signal_detail": f"{r['n']} buyer-persona connection"
                                      f"{'s' if r['n'] != 1 else ''} via "
                                      f"{', '.join(sorted(r['groups']))} (persona {persona_version})",
                     "signal_url": ""})
    return rows, dropped


def warm_run_line(doc: dict) -> dict:
    """The count-only runs.json line for one warm-paths run."""
    accs = doc.get("accounts") or {}
    groups: dict[str, int] = {}
    for c in doc.get("paths") or []:
        if c.get("domain") in accs:
            g = c.get("group") if c.get("group") in GTMOS_NETWORK_GROUPS else "other"
            groups[g] = groups.get(g, 0) + 1
    backend = doc.get("backend") if doc.get("backend") in GTMOS_WARM_BACKENDS else "other"
    return {"at": doc.get("at") or "", "kind": "warm", "signal": "", "source": backend,
            "accounts": int(doc.get("checked") or 0), "reached": len(accs),
            "buyer_paths": sum(a["warm_buyer_paths"] for a in accs.values()),
            "hops": sum(a["warm_hops"] for a in accs.values()),
            "unknown": sum(a["warm_unknown"] for a in accs.values()), "groups": groups}


def warm_latest(paths: Paths) -> dict[str, dict]:
    """The newest warm summary per domain, across every run in raw/warm/."""
    have: dict[str, dict] = {}
    for f in sorted((gtmos_dir(paths) / "raw" / "warm").glob("*-paths.json")):
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for dom, a in (doc.get("accounts") or {}).items():
            have[dom] = {**a, "warm_at": doc.get("at") or ""}
    return have


def _warm_first(name: str) -> str:
    return (name or "").split(" ")[0]


def warm_sheet_accounts(accs: list[dict], warm: dict[str, dict], summaries: dict[str, str],
                        top: int) -> tuple[list[dict], str]:
    """The intro sheet's first half: accounts, no people. The session fills the ideas."""
    pick = [a for a in accs if a["stage"] == "qualifies" and warm.get(a["domain"], {}).get(
        "warm_paths")]
    pick.sort(key=lambda a: (-a["score"]["score"], -warm[a["domain"]]["warm_buyer_paths"],
                             -warm[a["domain"]]["warm_paths"]))
    pick = pick[:top]
    lines = ["# Intro request: accounts (no people in this file)", "",
             "Fill three ideas per account, specific to what it does and the signal that fired.",
             "Claims stay at the proof status company.md gives them: `gtm.py spec --sections 2`.",
             "Then `gtm.py warm-paths --sheet --merge <id>` joins the people for the founder.", ""]
    for a in pick:
        w, s = warm[a["domain"]], a["score"]
        sg = max(a["signals"], key=lambda x: x["date"], default=None)
        lines += [f"## {a['domain']}", "",
                  f"- company: {a['name'] or a['domain']}",
                  f"- segment {s['segment'] or '-'}, score {s['score']}",
                  f"- warm: {w['warm_buyer_paths']} buyer paths, {w['warm_hops']} hops, "
                  f"{w['warm_unknown']} unknown; best strength {w['warm_strength'] or '-'}; "
                  f"via {', '.join(w['warm_groups'])}",
                  f"- signal: {(sg['id'] + ' ' + sg['date'] + ': ' + sg['detail']) if sg else '-'}",
                  f"- does: {summaries.get(a['domain']) or '-'}"]
        lines += [f"- fit {k}: {str(ev['value'])[:120]}" for k, ev in sorted(a["fields"].items())]
        lines += ["", "Ideas:", "1. ", "2. ", "3. ", ""]
    return pick, "\n".join(lines) + "\n"


def warm_sheet_ideas(text: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    cur = None
    for ln in text.splitlines():
        m = re.match(r"^## (\S+)", ln)
        if m:
            cur = m[1]
            out[cur] = []
        elif cur and re.match(r"^\d\.\s+\S", ln):
            out[cur].append(re.sub(r"^\d\.\s+", "", ln).strip())
    return out


def warm_sheet_merge(ideas: dict[str, list[str]], conns: list[dict], blocks: dict[str, str],
                     names: dict[str, str]) -> str:
    """The person's sheet: each account's ideas, its people ranked buyers first then by
    strength, and the forwardable note filled for the best path. Written to raw/ only."""
    rank = {"buyer": 0, "unknown": 1, "hop": 2}
    lines = ["# Intro request", "",
             "Read, strike, edit, then send each ask yourself. The engine sends nothing.",
             "Set intro_status and intro_group on the company in the CRM as each one moves.", ""]
    for dom, ids in ideas.items():
        ps = sorted((c for c in conns if c.get("domain") == dom),
                    key=lambda c: (rank.get(c["role"], 3), -(c["strength"] or 0)))
        lines += [f"## {names.get(dom) or dom} ({dom})", "", "Ideas:"]
        lines += [f"{i}. {x}" for i, x in enumerate(ids, 1)] or ["(none filled)"]
        lines += ["", "| connector | group | person | title | role | strength | profile |",
                  "|---|---|---|---|---|---|---|"]
        lines += [f"| {c['connector']} | {c['group']} | {c['name']} | {c['title']} | {c['role']} "
                  f"| {c['strength'] if c['strength'] is not None else '-'} | {c['url']} |"
                  for c in ps]
        block = blocks.get(dom, "")
        if ps and block:
            best = ps[0]
            filled = (block.replace("{{connector_first_name}}", _warm_first(best["connector"]))
                      .replace("{{target_first_name}}", _warm_first(best["name"]))
                      .replace("{{target_title}}", best["title"])
                      .replace("{{company}}", names.get(dom) or dom)
                      .replace("{{ideas}}", "\n".join(f"- {x}" for x in ids)))
            lines += ["", "Note, filled for the first path:", "", filled.strip()]
        lines.append("")
    return "\n".join(lines) + "\n"


def cmd_warm_paths(args, paths: Paths) -> None:
    import csv
    _gtmos_slug(paths)
    if args.selftest:
        sys.exit(warm_selftest())
    d = gtmos_dir(paths)
    raw = d / "raw"
    net, wdir, bdir = raw / "network", raw / "warm", raw / "batches"
    if args.merge:
        return _warm_merge(args, paths, d, wdir, bdir)
    contract = gtmos_load_contract(paths)
    persona, warn = warm_persona(paths)
    if warn:
        eprint(f"warm-paths: {warn}")
    if args.csv:
        with Path(args.csv).open(newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        targets = {_warm_dom(r.get("domain") or r.get("Domain")): (
            r.get("company_name") or r.get("Company") or r.get("name") or "")
            for r in rows if _warm_dom(r.get("domain") or r.get("Domain"))}
        accs = []
    else:
        accs = gtmos_accounts(paths, contract)
        targets = {a["domain"]: a["name"] for a in accs if a["stage"] != "rejected"}
    if args.domain:
        dom = _warm_dom(args.domain)
        targets = {dom: targets.get(dom, "")}
    key = os.environ.get("SWARM_API_KEY", "").strip()
    backend = args.backend or ("swarm" if key else "csv")
    ambiguous: list[dict] = []
    notes: list[str] = []
    if backend == "swarm" and not key:
        eprint("warm-paths: SWARM_API_KEY is not set; using the CSV exports in raw/network/.")
        backend = "csv"
    if backend == "swarm":
        groups = warm_groups_map(net)
        cache = wdir / "swarm"
        if args.finds:
            conns = warm_swarm({"match_all": {}}, key, cache, groups, args.max_pages)
        else:
            doms = sorted(targets)
            conns = []
            for i in range(0, len(doms), 100):
                conns += warm_swarm({"terms": {SWARM_DOMAIN_FIELD: doms[i:i + 100]}}, key, cache,
                                    groups, args.max_pages)
        if not groups:
            notes.append("no raw/network/groups.csv: every Swarm connector counts as `others`")
        if not conns:
            notes.append("The Swarm returned no connections: check that connectors have joined "
                         "the team and connected their LinkedIn")
    else:
        conns, notes = warm_csv_connections(net)
        if not conns:
            die(f"no connector exports under {net.relative_to(paths.root)}/<group>/<connector>.csv"
                f" (groups: {', '.join(GTMOS_NETWORK_GROUPS)}). LinkedIn: Settings, Data privacy, "
                "Get a copy of your data, Connections.")
        ambiguous = warm_match(conns, targets)
    warm_classify(conns, persona)
    # A path counts against an account only when the run was asked about that account.
    summary = {k: v for k, v in warm_summary(conns).items() if k in targets}
    stamp = datetime.now().strftime("%Y-%m-%dT%H%M%S")
    pv = (persona or {}).get("version") or "none"
    for n in notes:
        eprint(f"warm-paths: {n}")
    if args.finds:
        # Held: in the loop for some other reason. An account only on the last finds list
        # (warm-path, not enriched) is not held, so a rerun gives the same list back.
        held = {a["domain"] for a in (accs or gtmos_accounts(paths, contract))
                if a["enriched"] or a["rejected"]
                or any(x["id"] != "warm-path" for x in a["signals"])}
        excluded, n_pos, n_list = warm_excluded(net)
        excluded |= {_warm_norm(x) for x in args.exclude or []} - {""}
        rows, dropped = warm_finds(conns, held, pv, excluded, args.max_connections)
        before = len(rows)
        top = args.top or 50
        rows = rows[:top]
        print(f"warm-path finds: {before} companies with a buyer-persona connection after "
              f"leaving out " + ", ".join(f"{v} {k}" for k, v in dropped.items())
              + f" (exclusions: {n_pos} from connectors' positions files, {n_list} from "
              f"exclude.txt); kept the top {len(rows)} by buyer paths.")
        if args.resolve:
            if not search_provider()[0]:
                eprint("warm-paths: --resolve needs a search key (SERPER_API_KEY, EXA_API_KEY "
                       "or BRAVE_API_KEY); domains left blank.")
            else:
                looked, cached, found = warm_resolve(rows, wdir / "domains.json")
                have = sum(1 for r in rows if r["domain"])
                print(f"domains: {have} of {len(rows)} known ({have - found} already, {found} from "
                      f"search results: {looked} new searches, {cached} cached); a blank one had "
                      f"no result plainly the company's own site.")
                # A resolved domain can turn out to be held, or two names one company.
                seen: set[str] = set()
                kept = []
                for r in rows:
                    if r["domain"] and (r["domain"] in held or r["domain"] in seen):
                        continue
                    seen.add(r["domain"]) if r["domain"] else None
                    kept.append(r)
                if len(kept) < len(rows):
                    print(f"{len(rows) - len(kept)} dropped: already held, or a second name "
                          f"for the same domain.")
                rows = kept
        dest = raw / "signals" / f"{stamp}-warm-path.csv"
        dest.parent.mkdir(parents=True, exist_ok=True)
        cols = ["company_name", "domain", "source_signal", "signal_date", "signal_detail",
                "signal_url"]
        with dest.open("w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
            w.writeheader()
            w.writerows(rows)
        dest.with_suffix(".json").write_text(json.dumps(
            {"signal": "warm-path", "contract_version": contract["version"], "proposed": len(rows),
             "rejected": [], "backend": backend, "top": top, "before_cut": before,
             "dropped": dropped}, indent=2), encoding="utf-8")
        blank = sum(1 for r in rows if not r["domain"])
        print(f"warm-path finds ({backend}): {len(rows)} companies we do not hold with a "
              f"buyer-persona connection -> {dest.relative_to(paths.root)}")
        if blank:
            print(f"{blank} have no domain: fill the `domain` column"
                  + ("" if args.resolve else " or rerun with --resolve") + ", then "
                  f"`gtm.py enrich --csv {dest.relative_to(paths.root)}`.")
        else:
            print(f"next: `gtm.py enrich --csv {dest.relative_to(paths.root)}`, then `score`.")
        return
    doc = {"at": stamp, "backend": backend, "persona_version": pv,
           "contract_version": contract["version"], "checked": len(targets),
           "mode": "csv" if args.csv else "domain" if args.domain else "held",
           "accounts": summary, "ambiguous": ambiguous,
           "paths": [c for c in conns if c.get("domain") in targets]}
    wdir.mkdir(parents=True, exist_ok=True)
    out = wdir / f"{stamp}-paths.json"
    out.write_text(json.dumps(doc, indent=2, ensure_ascii=False), encoding="utf-8")
    line = warm_run_line(doc)
    role = {"buyer": line["buyer_paths"], "hop": line["hops"], "unknown": line["unknown"]}
    print(f"warm-paths ({backend}, persona {pv}): {len(conns)} connections read; "
          f"{line['reached']} of {line['accounts']} accounts reached; "
          + ", ".join(f"{k} paths {v}" for k, v in role.items())
          + "; by group " + (", ".join(f"{k} {v}" for k, v in sorted(line["groups"].items()))
                             or "-"))
    if ambiguous:
        print(f"{len(ambiguous)} company names match more than one account and were left "
              f"unmatched: see `ambiguous` in {out.relative_to(paths.root)}.")
    print(f"People stay in {out.relative_to(paths.root)}; `accounts --sort warm` ranks by it.")
    if args.domain:
        dom = next(iter(targets))
        page = wdir / f"{dom}.md"
        page.write_text(warm_sheet_merge({dom: []}, doc["paths"], {}, {dom: targets[dom]}),
                        encoding="utf-8")
        a = summary.get(dom)
        print(f"{dom}: " + (f"{a['warm_buyer_paths']} buyer paths, {a['warm_hops']} hops, "
                            f"{a['warm_unknown']} unknown" if a else "no path")
              + f". The people are in {page.relative_to(paths.root)}, for you to open.")
        return
    if args.sheet:
        _warm_sheet(args, paths, accs, bdir)


def _warm_sheet(args, paths: Paths, accs: list[dict], bdir: Path) -> None:
    warm = warm_latest(paths)
    summaries = gtmos_summaries(paths, [a["domain"] for a in accs if a["domain"] in warm])
    pick, text = warm_sheet_accounts(accs, warm, summaries, args.top or 10)
    if not pick:
        print("No qualifying account has a warm path yet: nothing to ask for.")
        return
    sid = datetime.now().strftime("%H%M")
    bdir.mkdir(parents=True, exist_ok=True)
    f = bdir / f"{today()}-intro-{sid}-accounts.md"
    f.write_text(text, encoding="utf-8")
    print(f"Intro sheet {sid}: {len(pick)} accounts -> {f.relative_to(paths.root)}. It names no "
          f"person: fill each account's three ideas, then `warm-paths --sheet --merge {sid}`.")


def _warm_merge(args, paths: Paths, d: Path, wdir: Path, bdir: Path) -> None:
    src = sorted(bdir.glob(f"*-intro-{args.merge}-accounts.md"))
    if not src:
        die(f"no raw/batches/*-intro-{args.merge}-accounts.md")
    ideas = warm_sheet_ideas(src[-1].read_text(encoding="utf-8"))
    conns: dict[str, list[dict]] = {}
    for f in sorted(wdir.glob("*-paths.json")):
        doc = json.loads(f.read_text(encoding="utf-8"))
        for dom in ideas:
            got = [c for c in doc.get("paths") or [] if c.get("domain") == dom]
            if got:
                conns[dom] = got
    contract = gtmos_load_contract(paths)
    accs = {a["domain"]: a for a in gtmos_accounts(paths, contract)}
    blocks: dict[str, str] = {}
    for dom in ideas:
        seg = (accs.get(dom) or {}).get("score", {}).get("segment") or ""
        bf = d / "messaging" / f"{seg}-intro.md"
        if seg and bf.exists():
            blocks[dom] = bf.read_text(encoding="utf-8").split("\n---\n", 1)[-1]
    text = warm_sheet_merge(ideas, [c for v in conns.values() for c in v], blocks,
                            {k: (accs.get(k) or {}).get("name", "") for k in ideas})
    out = src[-1].with_name(src[-1].name.replace("-accounts.md", ".md"))
    out.write_text(text, encoding="utf-8")
    n = sum(len(v) for v in conns.values())
    print(f"Wrote {out.relative_to(paths.root)}: {len(ideas)} accounts, {n} paths, "
          f"{len(blocks)} with a filled note. Open it yourself; it names people.")


def warm_selftest() -> int:
    import tempfile
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + msg)
        ok = ok and bool(cond)

    persona = {"version": "t@1", "personas": [
        {"id": "cto", "name": "CTO", "target": True, "titles": [r"\bcto\b"], "seniority": []},
        {"id": "ic", "name": "Engineer", "target": False, "titles": ["engineer"], "seniority": []}]}
    export = ("Notes:\n\"When exporting your connection data, you may notice...\"\n\n"
              "First Name,Last Name,URL,Email Address,Company,Position,Connected On\n"
              "Zara,Quill,https://www.linkedin.com/in/zq,,\"Acme, Inc.\",CTO,01 Jan 2024\n"
              "Yuri,Vole,https://www.linkedin.com/in/yv,,ACME LLC,Staff Engineer,01 Jan 2024\n"
              "Xan,Wren,https://www.linkedin.com/in/xw,,Globex,CTO,01 Jan 2024\n"
              "Wim,Tarn,https://www.linkedin.com/in/wt,,Initech,Office Manager,01 Jan 2024\n"
              "Vera,Sable,https://www.linkedin.com/in/vs,,Hooli,CTO,01 Jan 2024\n")
    with tempfile.TemporaryDirectory() as td:
        net = Path(td) / "network"
        (net / "employees").mkdir(parents=True)
        (net / "employees" / "pat.csv").write_text(export, encoding="utf-8")
        (net / "strength.csv").write_text(
            "connector,url,strength\npat,https://www.linkedin.com/in/zq,3\n", encoding="utf-8")
        (net / "friends").mkdir()
        conns, notes = warm_csv_connections(net)
        check(len(conns) == 5 and conns[0]["name"] == "Zara Quill", "export preamble skipped")
        check(any("friends" in n for n in notes), "an unknown group folder is reported")
        accounts = {"acme.com": "Acme", "globex.io": "Globex Corporation",
                    "initech.com": "Initech", "hooli.com": "Hooli", "hooli.ai": "Hooli"}
        amb = warm_match(conns, accounts)
        dom = {c["name"]: c["domain"] for c in conns}
        check(dom["Zara Quill"] == "acme.com" and dom["Yuri Vole"] == "acme.com",
              "legal suffixes stripped before matching")
        check(dom["Xan Wren"] == "globex.io", "matched by normalised account name")
        check(dom["Vera Sable"] == "" and amb and amb[0]["company"] == "Hooli",
              "an ambiguous company is listed, never guessed")
        warm_classify(conns, None)
        check({c["role"] for c in conns} == {"unknown"}, "no persona contract: unknown, never hop")
        warm_classify(conns, persona)
        role = {c["name"]: c["role"] for c in conns}
        check(role["Zara Quill"] == "buyer" and role["Yuri Vole"] == "hop"
              and role["Wim Tarn"] == "hop", "buyer and hop split by target persona")
        summ = warm_summary(conns)
        check(summ["acme.com"]["warm_paths"] == 2 and summ["acme.com"]["warm_buyer_paths"] == 1
              and summ["acme.com"]["warm_strength"] == 3, "per-account counts and best strength")
        doc = {"at": "2026-01-01T000000", "backend": "csv", "checked": 5, "accounts": summ,
               "paths": conns}
        line = json.dumps(warm_run_line(doc))
        check(not _GTMOS_UNSAFE.search(line) and "Quill" not in line and "acme" not in line,
              "the runs.json line is counts only")
        rows, _ = warm_finds(conns, {"acme.com", "globex.io"}, "t@1")
        check([r["company_name"] for r in rows] == ["Hooli"] and "Sable" not in json.dumps(rows),
              "finds: an unheld buyer company, no person in the signal")
        (net / "employees" / "pat.positions.csv").write_text(
            "Company Name,Title,Description,Location,Started On,Finished On\n"
            "Hooli,VP,,,Jan 2020,\n", encoding="utf-8")
        (net / "exclude.txt").write_text("Umbrella  # too big\n", encoding="utf-8")
        check(len(warm_csv_connections(net)[0]) == 5, "a positions file is not read as connections")
        ex, n_pos, n_list = warm_excluded(net)
        more = [{"role": "buyer", "domain": "", "company": co, "group": "employees"}
                for co in ("Hooli", "Umbrella Asia", "Stealth Startup", "Massive", "Massive",
                           "Massive", "Tiny")]
        rows, dropped = warm_finds(more, set(), "t@1", ex, 2)
        check(ex == {"hooli", "umbrella"} and (n_pos, n_list) == (1, 1)
              and [r["company_name"] for r in rows] == ["Tiny"]
              and dropped == {"excluded": 2, "no company": 1, "too many connections": 1},
              "finds leave out employers, the exclude list and its arms, no-company fields and "
              "companies too large")
        check(warm_domain_guess("Tiny Labs", [{"url": "https://www.linkedin.com/company/tiny"},
                                              {"url": "https://tinyhq.io/about"}]) == "tinyhq.io"
              and warm_domain_guess("Tiny", [{"url": "https://unrelated.com"}]) == ""
              and warm_domain_guess("Acme", [{"url": "https://shop.acme.co.uk/"}]) == "acme.co.uk"
              and warm_domain_guess("Brindle Marketing", [{"url": "https://brindel-marketing.com"}])
              == "" and warm_domain_guess("Q7", [{"url": "https://q7cream.com"}]) == ""
              and warm_domain_guess("ivo-rail", [{"url": "https://ivo.com"}]) == ""
              and warm_domain_guess("Zed Labs", [{"url": "https://www.zedlabs.com"}]) == "zedlabs.com"
              and warm_domain_guess("Brindle Marketing", [{"url": "https://zandrbrindle.com"}]) == ""
              and warm_domain_guess("Tundra Networks", [{"url": "https://tundra-networks.com"}])
              == "tundra-networks.com",
              "a domain guess needs the name in the site's label, never a directory")
        calls = []
        rs = [{"company_name": "Tiny", "domain": ""}, {"company_name": "Nada", "domain": ""}]
        res = warm_resolve(rs, Path(td) / "d.json",
                           lambda q: calls.append(q) or [{"url": "https://tiny.com"}])
        again = warm_resolve([{"company_name": "Tiny", "domain": ""}], Path(td) / "d.json",
                             lambda q: calls.append(q) or [])
        check(res == (2, 0, 1) and rs[0]["domain"] == "tiny.com" and rs[1]["domain"] == ""
              and again == (0, 1, 1) and len(calls) == 2, "domains are looked up once, then cached")
        swarm = {"items": [{"profile": {"full_name": "Uma Rook", "current_title": "CTO",
                                        "current_company_name": "Acme",
                                        "current_company_website": "https://www.acme.com/",
                                        "linkedin_url": "https://linkedin.com/in/ur"},
                            "connections": [{"connector_name": "Pat", "sources": [
                                {"origin": "work_overlap"}], "connection_strength_normalized": 2}]}]}

        class R:
            status_code = 200
            text = ""

            def json(self):
                return swarm
        real = httpx.post
        httpx.post = lambda *a, **k: R()
        try:
            sw = warm_swarm({"match_all": {}}, "k", Path(td) / "cache", {"pat": "investors"})
        finally:
            httpx.post = real
        check(len(sw) == 1 and sw[0]["domain"] == "acme.com" and sw[0]["group"] == "investors"
              and sw[0]["strength"] == 2 and sw[0]["origin"] == "work_overlap",
              "Swarm response mapped: domain, group, strength, origin")
        accs = [{"domain": "acme.com", "name": "Acme", "stage": "qualifies", "signals": [],
                 "fields": {}, "score": {"score": 80, "segment": "initial"}}]
        pick, text = warm_sheet_accounts(accs, summ, {}, 5)
        check(len(pick) == 1 and not any(n in text for n in ("Zara", "Quill", "Yuri", "linkedin")),
              "the accounts sheet names no person")
        filled = text.replace("1. \n", "1. Ask about the audit trail\n")
        ideas = warm_sheet_ideas(filled)
        merged = warm_sheet_merge(ideas, conns, {"acme.com": "Hi {{connector_first_name}}, "
                                                 "{{target_first_name}} at {{company}}?"},
                                  {"acme.com": "Acme"})
        check("Zara Quill" in merged and "Hi pat, Zara at Acme?" in merged
              and "audit trail" in merged, "the merged sheet joins people, ideas and the note")
    print("warm-paths selftest:", "ok" if ok else "FAILED")
    return 0 if ok else 1


def cmd_hiring(args, paths: Paths) -> None:
    """Every known account's open engineering roles, measured now and free. Each run is kept as
    an enrich evidence file, so `accounts` and the scorer read it, and a second run is what turns
    a count into growth: this prints the change since the last measurement."""
    import csv
    _gtmos_slug(paths)
    contract = gtmos_load_contract(paths)
    fields = gtmos_enrich_fields(contract, paths)
    measured = [f for f, spec in fields.items() if spec.get("measure") == "jobs"]
    if not measured:
        die("no contract field has `measure: jobs` in enrich.yaml, so nothing reads the count")
    field = measured[0]
    if args.csv:
        with Path(args.csv).open(newline="", encoding="utf-8") as fh:
            rows = list(csv.DictReader(fh))
        todo = [((r.get("company_name") or r.get("name") or ""), re.sub(
            r"^https?://(www\.)?", "", (r.get("domain") or r.get("Domain") or "")).strip("/")
            .lower()) for r in rows]
        todo = [(n, d) for n, d in todo if d]
    else:
        todo = [(a["name"], a["domain"]) for a in gtmos_accounts(paths, contract)
                if a["stage"] != "rejected"]
    if args.domain:
        todo = [(n, d) for n, d in todo if d == args.domain.lower()] or [("", args.domain.lower())]
    before = {d: a["fields"].get(field) for d, a in
              ((a["domain"], a) for a in gtmos_accounts(paths, contract))}
    now = datetime.now()
    at = now.isoformat(timespec="seconds")
    spec = gtmos_spec_hash(fields[field])
    with httpx.Client(headers={"User-Agent": UA}, timeout=TIMEOUT, follow_redirects=True) as c:
        with concurrent.futures.ThreadPoolExecutor(max_workers=MAX_WORKERS) as ex:
            res = list(ex.map(lambda t: gtmos_hiring(t[1], c), todo))
    accounts = []
    print(f"{'domain':<26} {'board':<28} {field:>8} {'before':>8}  roles listed")
    for (name, dom), ev in zip(todo, res):
        ev = {**ev, "from": "jobs", "kept": ev["value"] if ev["state"] == "ok" else "",
              "spec": spec, "at": at}
        accounts.append({"company_name": name, "domain": dom, "fields": {field: ev}})
        old = before.get(dom) or {}
        prev = f"{old['value']} ({old['at'][5:10]})" if old.get("value") else "-"
        print(f"{dom[:26]:<26} {(ev.get('board') or ev['state'])[:28]:<28} "
              f"{ev['value'] or '-':>8} {prev:>8}  {ev.get('total_roles', '')}")
    dest = gtmos_dir(paths) / "raw" / "enrich" / f"{now.strftime('%Y-%m-%dT%H%M%S')}-hiring.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps({"profile": "jobs", "contract_version": contract["version"],
                                "accounts": accounts}, indent=2, ensure_ascii=False),
                    encoding="utf-8")
    n = sum(1 for a in accounts if a["fields"][field]["state"] == "ok")
    print(f"{n} of {len(accounts)} accounts have a public board their site links to. -> {dest}")


def gtmos_contract_fields(contract: dict) -> list[str]:
    crits = [c for s in contract.get("segments") or [] for c in s.get("criteria") or []]
    return [c["field"] for c in crits + list(contract.get("anti_icp") or [])]


def cmd_score_serve(args, paths: Paths) -> None:
    """POST /score for Clay's HTTP API column. Deterministic, keyless apart from its own inbound
    token, and it never logs a payload: the access log is a count, not a record."""
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    _gtmos_slug(paths)
    token = os.environ.get("SCORE_API_TOKEN") or ""
    if not token:
        die("SCORE_API_TOKEN is not set. The endpoint is reachable through Caddy, so it does "
            "not start without a token.")
    cpath = gtmos_dir(paths) / "icp-contract.json"
    state: dict[str, Any] = {"mtime": 0.0, "contract": None, "served": 0, "refused": 0}
    lock = threading.Lock()

    def contract() -> dict:
        # Reload when the file changes, so a recompiled contract takes effect without a restart
        # and the version a row is stamped with is always the one on disk.
        with lock:
            m = cpath.stat().st_mtime if cpath.exists() else 0.0
            if m != state["mtime"]:
                state["contract"] = gtmos_load_contract(paths)
                state["mtime"] = m
            return state["contract"]

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a: Any) -> None:  # the default logs paths; we log counts only
            pass

        def _send(self, code: int, body: dict) -> None:
            data = json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _authed(self) -> bool:
            import hmac
            got = self.headers.get("Authorization", "")
            return hmac.compare_digest(got.encode(), f"Bearer {token}".encode())

        def do_GET(self) -> None:
            if not self._authed():
                return self._send(401, {"error": "bad or missing bearer token"})
            if self.path.rstrip("/") in ("/health", "/score/health"):
                c = contract()
                self._send(200, {"ok": True, "contract_version": c["version"],
                                 "served": state["served"], "refused": state["refused"]})
            else:
                self._send(404, {"error": "not found"})

        def do_POST(self) -> None:
            if self.path.rstrip("/") not in ("/score", ""):
                return self._send(404, {"error": "not found"})
            if not self._authed():
                state["refused"] += 1
                return self._send(401, {"error": "bad or missing bearer token"})
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > 256_000:
                return self._send(413, {"error": "body empty or over 256KB"})
            try:
                body = json.loads(self.rfile.read(n))
            except ValueError:
                return self._send(400, {"error": "body is not JSON"})
            rows = body.get("records") if isinstance(body, dict) and "records" in body else [body]
            if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
                return self._send(400, {"error": "send one account object or {records: [...]}"})
            pii = sorted({f for r in rows for f in gtmos_person_fields(r)})
            if pii:
                state["refused"] += 1
                return self._send(422, {"error": "account fields only; refused person fields",
                                        "fields": pii})
            c = contract()
            res = [gtmos_score(r, c) for r in rows]
            state["served"] += len(res)
            self._send(200, res[0] if "records" not in body else {"results": res})

    srv = ThreadingHTTPServer((args.host, args.port), H)
    print(f"score-serve on http://{args.host}:{args.port}/score, contract "
          f"{contract()['version']}. Ctrl-C to stop.", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        print(f"served {state['served']} rows, refused {state['refused']} requests.")


# ------------------------------------------------ CRM adapter: one interface, Attio first


class CRMAdapter:
    """What the pull needs from a CRM, and nothing more: create the attribution fields, and list
    the records of an object. A HubSpot adapter implements the same three calls."""

    name = "?"

    def ensure_fields(self, schema: dict[str, list[tuple[str, str, str]]]) -> list[str]:
        raise NotImplementedError

    def list_records(self, obj: str) -> list[dict]:
        raise NotImplementedError

    def flatten(self, rec: dict) -> dict:
        raise NotImplementedError

    def upsert(self, obj: str, match: str, values: dict) -> None:
        """Create or update one record, matched on a unique attribute (a company's domain)."""
        raise NotImplementedError

    def record_url(self, obj: str, record_id: str) -> str:
        return ""


class AttioCRM(CRMAdapter):
    name = "attio"
    BASE = "https://api.attio.com/v2"

    def __init__(self, key: str):
        self.c = httpx.Client(base_url=self.BASE, timeout=30.0,
                              headers={"Authorization": f"Bearer {key}"})

    def _req(self, method: str, url: str, **kw: Any) -> dict:
        r = http_retry(lambda: self.c.request(method, url, **kw), label="attio")
        if r.status_code >= 400:
            die(f"Attio {method} {url}: HTTP {r.status_code} {r.text[:300]}")
        return r.json()

    def ensure_fields(self, schema: dict[str, list[tuple[str, str, str]]]) -> list[str]:
        made = []
        for obj, fields in schema.items():
            have = {a.get("api_slug") for a in
                    self._req("GET", f"/objects/{obj}/attributes").get("data", [])}
            for slug, typ, desc in fields:
                if slug in have:
                    continue
                self._req("POST", f"/objects/{obj}/attributes", json={"data": {
                    "title": slug.replace("_", " ").capitalize(), "description": desc,
                    "api_slug": slug, "type": typ, "is_required": False, "is_unique": False,
                    "is_multiselect": False, "config": {}}})
                made.append(f"{obj}.{slug}")
        return made

    def list_records(self, obj: str) -> list[dict]:
        out, offset = [], 0
        while True:
            page = self._req("POST", f"/objects/{obj}/records/query",
                             json={"limit": 500, "offset": offset}).get("data", [])
            out.extend(page)
            if len(page) < 500:
                return out
            offset += 500

    def upsert(self, obj: str, match: str, values: dict) -> None:
        self._req("PUT", f"/objects/{obj}/records", params={"matching_attribute": match},
                  json={"data": {"values": values}})

    def workspace(self) -> str:
        if not hasattr(self, "_ws"):
            self._ws = str(self._req("GET", "/self").get("workspace_slug") or "")
        return self._ws

    def record_url(self, obj: str, record_id: str) -> str:
        ws = self.workspace()
        one = {"companies": "company", "people": "person", "deals": "deal"}.get(obj, obj)
        return f"https://app.attio.com/{ws}/{one}/{record_id}/overview" if ws else ""

    def flatten(self, rec: dict) -> dict:
        """First active value of each attribute, as a plain scalar; `_id` is the record id."""
        flat: dict[str, Any] = {"_id": (rec.get("id") or {}).get("record_id")}
        for slug, vals in (rec.get("values") or {}).items():
            if not vals:
                continue
            v = vals[0]
            if "domain" in v:
                flat[slug] = v["domain"]
            elif "target_record_id" in v:
                flat[slug] = v["target_record_id"]
            elif "status" in v and isinstance(v["status"], dict):
                flat[slug] = v["status"].get("title")
            elif "option" in v and isinstance(v["option"], dict):
                flat[slug] = v["option"].get("title")
            elif "currency_value" in v:
                flat[slug] = v.get("currency_value")
            else:
                flat[slug] = v.get("value")
        return flat


def gtmos_crm() -> CRMAdapter:
    key = os.environ.get("ATTIO_API_KEY")
    if not key:
        die("ATTIO_API_KEY is not set. The pull is skipped; nothing else in the engine needs it.")
    return AttioCRM(key)


# An email, a URL or a bare domain. Not a bare `@`: the contract version is `<decision>@<hash>`.
_GTMOS_UNSAFE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+|https?://|\b[\w-]+\.(com|io|ai|co|net|org|dev|app)\b",
                           re.I)


def gtmos_aggregate(companies: list[dict], deals: list[dict], people: list[dict],
                    signals: set[str], segments: set[str]) -> dict:
    """Counts only. Every free-text CRM value is mapped onto a closed set (registered signals,
    contract segments, the channel and reply lists) or bucketed as `other`, so a name typed into
    the wrong field cannot reach a tracked file."""
    def bucket(v: Any, allowed: Iterable[str]) -> str:
        # Returns the allowed spelling, so `Not now` and `not-now` both count as `not_now`.
        s = slugify(str(v)) if v else ""
        canon = {slugify(a): a for a in allowed}
        return canon[s] if s in canon else ("unset" if not s else "other")

    def ver(v: Any) -> str:
        return v if isinstance(v, str) and GTMOS_VERSION.match(v) else ("unset" if not v else "other")

    def block(v: Any) -> str:
        # A messaging block id is a file stem the engine wrote, so it is a slug or nothing.
        if not v:
            return "unset"
        b = slugify(str(v))[:60]
        return b if not _GTMOS_UNSAFE.search(b) else "other"

    def key(r: dict) -> tuple:
        return (bucket(r.get("icp_segment"), segments), ver(r.get("icp_contract_version")),
                bucket(r.get("source_signal"), signals),
                bucket(r.get("outbound_channel"), GTMOS_CHANNELS),
                block(r.get("outbound_block")))

    acc: dict[tuple, int] = {}
    attr: dict[str, tuple] = {}
    for r in companies:
        if r.get("icp_contract_version") or r.get("source_signal") or r.get("outbound_stage"):
            k = (*key(r), bucket(r.get("outbound_stage"), GTMOS_STAGES))
            acc[k] = acc.get(k, 0) + 1
            if r.get("_id"):
                attr[r["_id"]] = key(r)
    dl: dict[tuple, list] = {}
    for r in deals:
        stage = slugify(str(r.get("stage") or "unset"))[:40]
        k = (*key(r), stage)
        cur = dl.setdefault(k, [0, 0.0])
        cur[0] += 1
        try:
            cur[1] += float(r.get("value") or 0)
        except (TypeError, ValueError):
            pass
    # A reply is counted against its company's attribution, joined here in memory, so engagement
    # splits by segment, signal and block while no person reaches the file.
    unset = ("unset",) * 5
    rp: dict[tuple, int] = {}
    for r in people:
        if r.get("reply_category"):
            k = (bucket(r.get("reply_category"), GTMOS_REPLY_CATEGORIES),
                 *attr.get(r.get("company") or "", unset))
            rp[k] = rp.get(k, 0) + 1
    # Intros: a person sets intro_status and intro_group in the CRM; both are closed sets here.
    it: dict[tuple, int] = {}
    for r in companies:
        if r.get("intro_status"):
            k = (bucket(r.get("intro_status"), GTMOS_INTRO_STATUSES),
                 bucket(r.get("intro_group"), GTMOS_NETWORK_GROUPS),
                 bucket(r.get("icp_segment"), segments))
            it[k] = it.get(k, 0) + 1
    cols = ("segment", "contract_version", "source_signal", "channel", "block")
    out = {
        "intros": [{"status": k[0], "group": k[1], "segment": k[2], "count": n}
                   for k, n in sorted(it.items())],
        "accounts": [{**dict(zip((*cols, "stage"), k)), "count": n}
                     for k, n in sorted(acc.items())],
        "deals": [{**dict(zip((*cols, "stage"), k)), "count": v[0], "value": round(v[1], 2)}
                  for k, v in sorted(dl.items())],
        "replies": [{**dict(zip(("category", *cols), k)), "count": n}
                    for k, n in sorted(rp.items())],
        "totals": {"accounts_attributed": sum(acc.values()),
                   # The denominator for any reply or deal rate: a company counts once it was
                   # sent something, never because the engine pushed it as a candidate.
                   "accounts_contacted": sum(n for k, n in acc.items()
                                             if k[-1] in GTMOS_STAGES[GTMOS_STAGES.index(
                                                 "contacted"):]),
                   "accounts_unattributed": sum(1 for r in companies
                                                if not (r.get("icp_contract_version")
                                                        or r.get("source_signal")
                                                        or r.get("outbound_stage"))),
                   "deals": len(deals),
                   "deals_unattributed": sum(1 for r in deals if not r.get("source_signal")),
                   "pipeline_value": round(sum(v[1] for v in dl.values()), 2),
                   "replies": sum(rp.values()),
                   # Every status means an ask went out; introduced and meeting mean it landed.
                   "intros_asked": sum(n for k, n in it.items() if k[0] in GTMOS_INTRO_STATUSES),
                   "intros_made": sum(n for k, n in it.items()
                                      if k[0] in ("introduced", "meeting"))},
    }
    return out


def _gtmos_publish(paths: Paths, rel: str, data: bytes, branch: str, remote: str) -> str:
    """Commit one file onto `branch` with plumbing against a private index, the way
    control-panel/team/git.ts does: HEAD, the working tree and the operator's index never move
    (control-panel invariant 6), and the branch only ever changes this one path."""
    import tempfile
    root = str(paths.root)

    def g(*a: str, env: dict | None = None, inp: bytes | None = None) -> str:
        r = subprocess.run(["git", "-C", root, *a], capture_output=True, input=inp, env=env)
        if r.returncode != 0:
            die(f"git {' '.join(a)}: {r.stderr.decode().strip()}")
        return r.stdout.decode().strip()

    subprocess.run(["git", "-C", root, "fetch", "--quiet", remote], capture_output=True)
    base = None
    for ref in (f"{remote}/{branch}", f"{remote}/main", "HEAD"):
        r = subprocess.run(["git", "-C", root, "rev-parse", "--verify", "--quiet", ref],
                           capture_output=True)
        if r.returncode == 0:
            base = r.stdout.decode().strip()
            break
    if not base:
        die("no base commit to publish onto")
    with tempfile.TemporaryDirectory() as td:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(td) / "index")}
        g("read-tree", base, env=env)
        blob = g("hash-object", "-w", "--stdin", inp=data)
        g("update-index", "--add", "--cacheinfo", f"100644,{blob},{rel}", env=env)
        tree = g("write-tree", env=env)
    if tree == g("rev-parse", f"{base}^{{tree}}"):
        return "unchanged"
    # The box's deploy user has no git identity. MKT_AGENTS_GIT_EMAIL (.env) gives an email the
    # git host links to the repo owner, as site_ops.py and control-panel/team/git.ts do: Vercel
    # blocks a deployment whose commit author it cannot match to an account.
    email = os.environ.get("MKT_AGENTS_GIT_EMAIL") or "pipeline@mkt-agents.local"
    who = {"GIT_AUTHOR_NAME": "mkt-agents pipeline", "GIT_AUTHOR_EMAIL": email,
           "GIT_COMMITTER_NAME": "mkt-agents pipeline", "GIT_COMMITTER_EMAIL": email}
    sha = g("commit-tree", tree, "-p", base, "-m",
            f"Pipeline aggregates {today()} (pipeline-pull, deterministic)",
            env={**who, **os.environ})
    g("push", "--quiet", remote, f"{sha}:refs/heads/{branch}")
    return sha[:10]


def cmd_pipeline_pull(args, paths: Paths) -> None:
    _gtmos_slug(paths)
    d = gtmos_dir(paths)
    crm = gtmos_crm()
    if args.setup:
        made = crm.ensure_fields(GTMOS_CRM_FIELDS)
        print(f"{crm.name}: created {len(made)} attributes" + (f": {', '.join(made)}" if made
                                                                else "; all present already."))
        return
    contract = gtmos_load_contract(paths)
    sig = d / "signals.yaml"
    signals = {slugify(s["id"]) for s in ((yaml.safe_load(sig.read_text(encoding="utf-8"))
                                           or {}).get("signals") or [])} if sig.exists() else set()
    segments = {slugify(s["id"]) for s in contract.get("segments") or []}

    pulled: dict[str, list[dict]] = {}
    raw_dir = d / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    for obj in ("companies", "deals", "people"):
        recs = crm.list_records(obj)
        pulled[obj] = [crm.flatten(r) for r in recs]
        # The last pull is kept as the receipt, overwritten each run so nothing accumulates.
        # People are not kept at all: only their reply category is counted, so a raw copy of
        # them would be data held for no use, and one more place an erasure has to reach.
        if obj != "people":
            (raw_dir / f"last-{obj}.json").write_text(json.dumps(recs), encoding="utf-8")
    # What the panel's company grid joins on: replies per company by category, and where the
    # records live. Ignored like the rest of raw/, and it names no person.
    eng: dict[str, dict[str, int]] = {}
    for r in pulled["people"]:
        if r.get("reply_category") and r.get("company"):
            c = slugify(str(r["reply_category"]))
            eng.setdefault(r["company"], {})[c] = eng.get(r["company"], {}).get(c, 0) + 1
    (raw_dir / "last-engagement.json").write_text(json.dumps(eng), encoding="utf-8")
    (raw_dir / "last-meta.json").write_text(json.dumps(
        {"crm": crm.name, "pulled": now_iso(), "record_url": crm.record_url("companies", "{id}")}),
        encoding="utf-8")
    if args.raw_only:
        print(f"Refreshed raw/last-*.json from {crm.name}: {len(pulled['companies'])} companies, "
              f"{len(pulled['deals'])} deals; pipeline.json untouched.")
        return

    agg = gtmos_aggregate(pulled["companies"], pulled["deals"], pulled["people"],
                          signals, segments)
    doc = {"generated": now_iso(), "crm": crm.name, "contract_current": contract["version"], **agg}
    text = json.dumps(doc, indent=2) + "\n"
    leaks = sorted(set(m.group(0) for m in _GTMOS_UNSAFE.finditer(text)))
    if leaks:
        die(f"refused to write: the aggregate holds what looks like contact data {leaks[:5]}")

    rel = f"research/{paths.slug}/gtm-os/pipeline.json"
    t = agg["totals"]
    summary = (f"{t['accounts_attributed']} attributed accounts "
               f"({t['accounts_unattributed']} unattributed), {t['deals']} deals "
               f"({t['deals_unattributed']} with no source signal), pipeline "
               f"{t['pipeline_value']:,.0f}, {t['replies']} categorised replies.")
    if args.publish:
        res = _gtmos_publish(paths, rel, text.encode(), args.branch, args.remote)
        print(f"{rel} -> {args.remote}/{args.branch}: {res}. {summary}")
    else:
        (paths.root / rel).write_text(text, encoding="utf-8")
        print(f"Wrote {rel}. {summary}")


def gtmos_digest(doc: dict) -> str:
    t = doc.get("totals", {})
    stages: dict[str, int] = {}
    for r in doc.get("accounts", []):
        stages[r.get("stage", "unset")] = stages.get(r.get("stage", "unset"), 0) + r["count"]
    lines = [f"Pipeline, {doc.get('generated', '?')[:10]} (contract {doc.get('contract_current')})",
             f"Accounts attributed: {t.get('accounts_attributed', 0)}; unattributed: "
             f"{t.get('accounts_unattributed', 0)}",
             "Stages: " + (", ".join(f"{k} {n}" for k, n in sorted(stages.items(), key=lambda kv:
                                    GTMOS_STAGES.index(kv[0]) if kv[0] in GTMOS_STAGES else 99))
                           or "none recorded") + f"; contacted: {t.get('accounts_contacted', 0)}",
             f"Deals: {t.get('deals', 0)} worth {t.get('pipeline_value', 0):,.0f}; with no source "
             f"signal: {t.get('deals_unattributed', 0)}"]
    by_seg: dict[str, list] = {}
    for r in doc.get("deals", []):
        cur = by_seg.setdefault(r["segment"], [0, 0.0])
        cur[0] += r["count"]
        cur[1] += r["value"]
    for s, (n, v) in sorted(by_seg.items()):
        lines.append(f"  {s}: {n} deal{'s' if n != 1 else ''}, {v:,.0f}")
    by_sig: dict[str, int] = {}
    for r in doc.get("deals", []):
        by_sig[r["source_signal"]] = by_sig.get(r["source_signal"], 0) + r["count"]
    if by_sig:
        top = sorted(by_sig.items(), key=lambda kv: -kv[1])[:5]
        lines.append("Deals by source signal: " + ", ".join(f"{k} {n}" for k, n in top))
    if doc.get("replies"):
        lines.append("Replies: " + ", ".join(f"{r['category']} {r['count']}"
                                             for r in doc["replies"]))
    if t.get("intros_asked"):
        lines.append(f"Intros: {t.get('intros_made', 0)} made of {t['intros_asked']} asked")
    return "\n".join(lines)


def cmd_pipeline_digest(args, paths: Paths) -> None:
    _gtmos_slug(paths)
    p = gtmos_dir(paths) / "pipeline.json"
    if not p.exists():
        die(f"{p} not found. Run gtm.py pipeline-pull first.")
    text = gtmos_digest(json.loads(p.read_text(encoding="utf-8")))
    print(text)
    if args.slack:
        hook = os.environ.get("SLACK_WEBHOOK_URL")
        if not hook:
            eprint("SLACK_WEBHOOK_URL not set: printed only.")
            return
        r = http_retry(lambda: httpx.post(hook, json={"text": text}, timeout=20.0), label="slack")
        print(f"Slack: HTTP {r.status_code}")


# ---------------------------------------------------------------- funnel


def _latest_json(d: Path) -> tuple[Path | None, Any]:
    files = sorted(d.glob("*.json")) if d.is_dir() else []
    if not files:
        return None, None
    try:
        return files[-1], json.loads(files[-1].read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return files[-1], None


def funnel_rows(out: Path) -> tuple[list[dict], list[str]]:
    """One row per count, each under the skill that owns the data it came from. Nothing is
    added across owners: a site visitor, a Buffer click and a CRM account are different
    people counted by different tools, and a sum of them would be a number nobody measured.
    Visitors by utm_campaign are credited to the owner whose file set that campaign name."""
    rows: list[dict] = []
    gaps: list[str] = []
    rel = lambda f: str(f.relative_to(out.parents[1])) if f else ""

    def add(owner: str, stage: str, metric: str, value: Any, src: Path | None, channel: str = "") -> None:
        if isinstance(value, (int, float)):
            rows.append({"owner": owner, "stage": stage, "channel": channel, "metric": metric,
                         "value": value, "source": rel(src)})

    # Each skill names its campaign the way its own script tags links: the file's `campaign:`
    # frontmatter, else social-ops slugs the file stem and lifecycle and paid-media use it bare.
    campaigns: dict[str, str] = {}

    def claim(files, owner: str, fallback) -> None:
        for f in files:
            try:
                fm = parse_frontmatter(f.read_text(encoding="utf-8"))[0]
            except OSError:
                fm = {}
            c = str(fm.get("campaign") or "").strip() or fallback(f.stem)
            campaigns[c] = owner

    claim((out / "social-ops").glob("*/posts/*.md"), "social-ops",
          lambda st: re.sub(r"[^a-z0-9]+", "-", st.lower()).strip("-")[:60] or "post")
    for sub in ("emails", "sequences"):
        claim((out / "lifecycle" / sub).glob("*.md"), "lifecycle", lambda st: st)
    for sub in ("briefs", "ads"):
        claim((out / "paid-media" / sub).glob("*.md"), "paid-media", lambda st: st)
    spend_f = out / "paid-media" / "spend.json"
    spend = {}
    if spend_f.exists():
        try:
            spend = json.loads(spend_f.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            gaps.append(f"{rel(spend_f)} does not parse")
    for c in spend:
        campaigns[c] = "paid-media"

    sites = sorted(p for p in (out / "site-ops").glob("*/data/plausible") if p.is_dir())
    if not sites:
        gaps.append("site-ops: no Plausible pull yet")
    for pd in sites:
        f, d = _latest_json(pd)
        dom = pd.parents[1].name
        if not isinstance(d, dict):
            gaps.append(f"site-ops {dom}: no readable pull")
            continue
        wk = d.get("week") or {}
        add("site-ops", "visit", f"web.{dom}.visitors_7d", (wk.get("totals") or {}).get("visitors"), f)
        add("site-ops", "engaged", f"web.{dom}.engaged_7d", (wk.get("engaged") or {}).get("visitors"), f)
        for r in wk.get("channel") or []:
            add("site-ops", "visit", f"web.{dom}.visitors_7d.channel", r.get("visitors"), f, r.get("label", ""))
        for r in wk.get("utm_campaign") or []:
            label = r.get("label", "")
            owner = campaigns.get(label, "unmatched")
            add(owner, "visit", f"web.{dom}.visitors_7d.campaign", r.get("visitors"), f, label)
        ai = (d.get("ai_30d") or {}).get("totals") or {}
        add("site-ops", "visit", f"web.{dom}.ai_visitors_30d", ai.get("visitors"), f, "AI Assistants")

    soc = sorted(p for p in (out / "social-ops").glob("*/data/posts") if p.is_dir())
    if not soc:
        gaps.append("social-ops: no Buffer pull yet")
    for pd in soc:
        f, d = _latest_json(pd)
        if not isinstance(d, list):
            continue
        dom = pd.parents[1].name
        by_status: dict[str, int] = {}
        clicks: dict[str, float] = {}
        for p in d:
            by_status[p.get("status") or "unknown"] = by_status.get(p.get("status") or "unknown", 0) + 1
            for m in p.get("metrics") or []:
                if m.get("type") == "clicks" and isinstance(m.get("value"), (int, float)):
                    ch = p.get("channel", "")
                    clicks[ch] = clicks.get(ch, 0) + m["value"]
        for st, n in sorted(by_status.items()):
            add("social-ops", "reach", f"social.{dom}.posts.{st}", n, f)
        for ch, n in sorted(clicks.items()):
            add("social-ops", "click", f"social.{dom}.clicks", n, f, ch)

    f, d = _latest_json(out / "lifecycle" / "data")
    if not isinstance(d, dict):
        gaps.append("lifecycle: no Resend pull yet")
    else:
        for seg, v in sorted((d.get("segments") or {}).items()):
            add("lifecycle", "subscribe", "email.contacts", (v or {}).get("contacts"), f, seg)
            add("lifecycle", "subscribe", "email.unsubscribed", (v or {}).get("unsubscribed"), f, seg)
        tot = (d.get("metrics") or {}).get("totals") or {}
        for k in ("delivered", "opened", "clicked"):
            add("lifecycle", "click" if k == "clicked" else "reach", f"email.{k}_90d", tot.get(k), f)

    if not spend:
        gaps.append("paid-media: no spend.json (the channel is off until the plan admits it)")
    for c, rec in sorted(spend.items()):
        for k in ("spend", "clicks", "conversions"):
            v = sum(float((p or {}).get(k) or 0) for p in (rec.get("periods") or {}).values())
            add("paid-media", {"spend": "cost", "clicks": "click", "conversions": "convert"}[k],
                f"paid.{k}", round(v, 2), spend_f, c)

    pf = out / "gtm-os" / "pipeline.json"
    if not pf.exists():
        gaps.append("outbound: no pipeline.json (run pipeline-pull)")
    else:
        try:
            tot = json.loads(pf.read_text(encoding="utf-8")).get("totals") or {}
        except json.JSONDecodeError:
            tot = {}
            gaps.append("outbound: pipeline.json does not parse")
        for k, stage in (("accounts_attributed", "account"), ("accounts_contacted", "contact"),
                         ("replies", "reply"), ("deals", "deal"), ("pipeline_value", "deal")):
            add("outbound", stage, f"pipeline.{k}", tot.get(k), pf)
    return rows, gaps


def cmd_funnel(args, paths: Paths) -> None:
    _gtmos_slug(paths)
    rows, gaps = funnel_rows(paths.out)
    doc = {"generated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "rule": "each count stays under its owner; nothing is summed across owners",
           "rows": rows, "gaps": gaps,
           "metric_keys": sorted({r["metric"] for r in rows})}
    if args.json:
        print(json.dumps(doc, indent=2))
    else:
        owner = None
        for r in sorted(rows, key=lambda r: (r["owner"], r["metric"], r["channel"])):
            if r["owner"] != owner:
                owner = r["owner"]
                print(f"\n{owner}")
            ch = f" [{r['channel']}]" if r["channel"] else ""
            print(f"  {r['stage']:<9} {r['metric']}{ch}: {r['value']}   ({r['source']})")
        for g in gaps:
            print(f"gap: {g}")
    if args.write:
        dest = gtmos_dir(paths) / "funnel.json"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        eprint(f"wrote {dest.relative_to(paths.root)}")


# ---------------------------------------------------------------- growth (weekly rows)
#
# The weekly snapshot table, derived. The daily pulls already write dated files: social-ops
# `data/audience/` (followers, seven-day totals) and `data/posts/` (each post's metrics as of
# that day), lifecycle `data/audience/` (subscribers by persona) and site-ops `data/plausible/`
# (visitors, signups by source). `growth` folds them into one row per ISO week, Monday to
# Sunday, and stores nothing of its own, so a row can be rebuilt any time. A missing input is
# null with a note, never carried forward or interpolated. As in `funnel`, nothing is summed
# across owners: impressions add up within Buffer's channels, and never with site visitors.

GROWTH_MIN_AGE_H, GROWTH_WINDOW_D, GROWTH_GROUP_MIN = 24, 90, 3


def _g_files(d: Path) -> dict[str, Path]:
    """date -> file for every YYYY-MM-DD.json under d."""
    out = {}
    for f in sorted(d.glob("*.json")) if d.is_dir() else []:
        try:
            date.fromisoformat(f.stem)
            out[f.stem] = f
        except ValueError:
            pass
    return out


def _g_json(f: Path | None) -> Any:
    if not f:
        return None
    try:
        return json.loads(f.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _g_week(day: str) -> str:
    y, w, _ = date.fromisoformat(day).isocalendar()
    return f"{y}-W{w:02d}"


def _g_bounds(week: str) -> tuple[str, str]:
    y, w = week.split("-W")
    mon = date.fromisocalendar(int(y), int(w), 1)
    return mon.isoformat(), (mon + timedelta(days=6)).isoformat()


def _g_last_in(files: dict[str, Path], week: str) -> tuple[str | None, Path | None]:
    days = [d for d in files if _g_week(d) == week]
    return (max(days), files[max(days)]) if days else (None, None)


def _g_metric(r: dict) -> dict:
    m = {x.get("type"): x.get("value") for x in r.get("metrics") or [] if isinstance(x, dict)}
    rep = m.get("reposts", m.get("shares"))
    react = m.get("reactions", m.get("likes"))
    eng = sum(v for v in (react, m.get("comments"), rep, m.get("clicks")) if isinstance(v, (int, float)))
    imp = m.get("impressions")
    rate = m.get("engagementRate")
    if rate is None and imp:
        rate = round(100 * eng / imp, 2)
    return {"impressions": imp, "reactions": react, "comments": m.get("comments"), "reposts": rep,
            "clicks": m.get("clicks"), "engagements": eng if m else None, "rate": rate}


def _g_median(xs: list[float]) -> float | None:
    xs = sorted(xs)
    if not xs:
        return None
    k = len(xs) // 2
    return xs[k] if len(xs) % 2 else (xs[k - 1] + xs[k]) / 2


def growth_doc(out: Path, today: date | None = None) -> dict:
    today = today or date.today()
    root = out.parents[1]
    rel = lambda f: str(f.relative_to(root)) if f else None
    socials = sorted(p.parent for p in out.glob("social-ops/*/site.json"))
    sites = sorted(p.parent for p in out.glob("site-ops/*/site.json"))
    multi = len(socials) > 1
    soc_aud = [(d, _g_files(d / "data" / "audience")) for d in socials]
    soc_posts = [(d, _g_files(d / "data" / "posts")) for d in socials]
    life = _g_files(out / "lifecycle" / "data" / "audience")
    plaus = [(d, _g_files(d / "data" / "plausible")) for d in sites]
    all_days = [k for _, f in soc_aud + soc_posts + plaus for k in f] + list(life)
    gaps: list[str] = []
    # Each note and gap also carries a code, so a reader (the console) can say it in its own words
    # without parsing the prose: no_social, no_newsletter, no_site; per week no_audience_file,
    # followers_<x_token|x_handle|x_api|csv|other>, no_totals[_buffer_key], no_newsletter_week,
    # no_site_week, no_signups, signup_goal_missing.
    gap_codes: list[dict] = []
    if not socials:
        gaps.append("no social-ops site: no follower or post figures")
        gap_codes.append({"code": "no_social"})
    if not life:
        gaps.append("no lifecycle audience file: run `lifecycle.py audience` (or `pull`)")
        gap_codes.append({"code": "no_newsletter"})
    if not sites:
        gaps.append("no site-ops site: no visitor or signup figures")
        gap_codes.append({"code": "no_site"})
    weeks = sorted({_g_week(d) for d in all_days})
    if weeks:  # every week from the first to this one, so a silent week shows as a gap
        w, end = weeks[0], _g_week(today.isoformat())
        weeks = []
        while True:
            weeks.append(w)
            if w >= end:
                break
            nxt = date.fromisoformat(_g_bounds(w)[0]) + timedelta(days=7)
            w = _g_week(nxt.isoformat())

    # The newest posts file holds every post's latest metrics; count each in its sent week.
    latest_posts: list[dict] = []
    for d, files in soc_posts:
        f = files[max(files)] if files else None
        for r in _g_json(f) or []:
            latest_posts.append({**r, "_site": d.name})

    rows: list[dict] = []
    for w in weeks:
        start, end = _g_bounds(w)
        row: dict = {"week": w, "start": start, "end": end, "partial": end >= today.isoformat(),
                     "channels": {}, "newsletter": None, "site": None, "notes": [], "issues": []}
        issue = lambda code, **kw: row["issues"].append({"code": code, **kw})
        for d, files in soc_aud:
            day, f = _g_last_in(files, w)
            doc = _g_json(f) or {}
            chans = doc.get("channels") or {}
            keys = set(chans) | set((json.loads((d / "site.json").read_text()).get("channels") or {}))
            for key in sorted(keys):
                ch = chans.get(key) or {}
                pt = ch.get("period_totals") or {}
                k = f"{d.name}/{key}" if multi else key
                posts = [p for p in latest_posts if p.get("channel") == key and p.get("_site") == d.name
                         and str(p.get("sentAt") or "")[:10] and start <= str(p.get("sentAt"))[:10] <= end]
                row["channels"][k] = {
                    "service": ch.get("service"), "name": ch.get("name"),
                    "followers": ch.get("followers"), "followers_source": ch.get("source"),
                    "as_of": ch.get("as_of") or day, "new_followers": None, "posts": len(posts),
                    "impressions": pt.get("impressions"),
                    "engagements": (sum(v for v in (pt.get("reactions", pt.get("likes")), pt.get("comments"),
                                                     pt.get("reposts", pt.get("shares")), pt.get("clicks"))
                                        if isinstance(v, (int, float))) if pt else None),
                    "reactions": pt.get("reactions", pt.get("likes")), "comments": pt.get("comments"),
                    "reposts": pt.get("reposts", pt.get("shares")), "clicks": pt.get("clicks"),
                    "window": doc.get("period"), "source": rel(f)}
                if not f:
                    row["notes"].append(f"{k}: no social-ops audience file this week")
                    issue("no_audience_file", channel=k)
                elif ch.get("followers") is None:
                    src = str(ch.get("source") or "")
                    row["notes"].append(f"{k}: followers {src or 'missing'}")
                    issue("followers_" + ("x_token" if "X_API_BEARER_TOKEN" in src else
                                          "x_handle" if "handle" in src else
                                          "x_api" if "X API" in src else
                                          "csv" if "CSV" in src else "other"), channel=k)
                if f and not pt:
                    row["notes"].append(f"{k}: no channel totals ({ch.get('period_note') or 'not pulled'})")
                    issue("no_totals_buffer_key" if "BUFFER_API_KEY" in str(ch.get("period_note") or "")
                          else "no_totals", channel=k)
        day, f = _g_last_in(life, w)
        a = _g_json(f)
        if a:
            row["newsletter"] = {k: a.get(k) for k in ("subscribers", "unsubscribed", "new_7d", "by_persona",
                                                      "by_persona_new_7d", "target_share",
                                                      "target_share_new_7d", "not_classified", "credits")}
            row["newsletter"].update(as_of=day, source=rel(f))
        else:
            row["notes"].append("newsletter: no lifecycle audience file this week")
            issue("no_newsletter_week")
        for d, files in plaus:
            f = files.get(end)
            win = "the ISO week"
            if not f:
                day, f = _g_last_in(files, w)
                win = f"seven days to {day}" if f else None
            p = _g_json(f)
            if not p:
                row["notes"].append(f"site {d.name}: no Plausible file this week")
                issue("no_site_week", site=d.name)
                continue
            wk = p.get("week") or {}
            tot = wk.get("totals") or {}
            su = p.get("signups_30d") or {}
            row["site"] = {"site": d.name, "window": win, "visitors": tot.get("visitors"),
                           "visits": tot.get("visits"), "pageviews": tot.get("pageviews"),
                           "by_source": [{"source": r.get("source"), "visitors": r.get("visitors")}
                                         for r in (wk.get("source") or [])[:8]],
                           "signups_30d": su.get("signups"),
                           "signups_by_source_30d": su.get("by_source") or None,
                           "source": rel(f)}
            if su.get("error"):
                row["notes"].append(f"site {d.name}: signup goal {su.get('goal')!r} not readable in Plausible")
                issue("signup_goal_missing", site=d.name, goal=su.get("goal"))
            elif not su:
                row["notes"].append(f"site {d.name}: no signups (no signup_goal, or not pulled)")
                issue("no_signups", site=d.name)
        imp = [c["impressions"] for c in row["channels"].values() if isinstance(c["impressions"], (int, float))]
        eng = [c["engagements"] for c in row["channels"].values() if isinstance(c["engagements"], (int, float))]
        row["totals"] = {"impressions": sum(imp) if imp else None, "engagements": sum(eng) if eng else None,
                         "excluded": sorted(k for k, c in row["channels"].items() if c["impressions"] is None),
                         "rule": "summed across social channels only; site visitors are another owner's count"}
        rows.append(row)

    # Deltas against the previous row: new followers, then a change for each headline figure.
    def num(v):
        return v if isinstance(v, (int, float)) else None
    for prev, row in zip(rows, rows[1:]):
        dl: dict = {}

        def put(key, cur, old):
            cur, old = num(cur), num(old)
            if cur is None or old is None:
                return
            dl[key] = {"prev": old, "delta": round(cur - old, 3),
                       "pct": round(100 * (cur - old) / old, 1) if old else None}
        for k, c in row["channels"].items():
            o = prev["channels"].get(k) or {}
            if num(c["followers"]) is not None and num(o.get("followers")) is not None:
                c["new_followers"] = c["followers"] - o["followers"]
            for m in ("followers", "impressions", "engagements", "posts"):
                put(f"{k}.{m}", c.get(m), o.get(m))
        nl, onl = row["newsletter"] or {}, prev["newsletter"] or {}
        for m in ("subscribers", "new_7d", "target_share"):
            put(f"newsletter.{m}", nl.get(m), onl.get(m))
        put("site.visitors", (row["site"] or {}).get("visitors"), (prev["site"] or {}).get("visitors"))
        put("totals.impressions", row["totals"]["impressions"], prev["totals"]["impressions"])
        put("totals.engagements", row["totals"]["engagements"], prev["totals"]["engagements"])
        row["deltas"] = dl
    if rows:
        rows[0]["deltas"] = {}
        rows[0]["notes"].append("first week: the baseline, nothing to compare against")

    # Posts: each post's metric series across the daily files, and its ratio to the median.
    posts: dict = {}
    for d, files in soc_posts:
        site = json.loads((d / "site.json").read_text())
        min_reach = int(site.get("min_reach") or 100)
        for day, f in files.items():
            for r in _g_json(f) or []:
                if r.get("status") == "gone":
                    continue
                k = f"{d.name}/{r.get('channel')}/{r.get('file')}" if multi else f"{r.get('channel')}/{r.get('file')}"
                p = posts.setdefault(k, {"id": k, "file": r.get("file"), "channel": r.get("channel"),
                                         "service": r.get("channelService"), "series": [],
                                         "_min": min_reach})
                p.update({x: r.get(x) for x in ("campaign", "format", "topic") if r.get(x)})
                p.update(sent=r.get("sentAt"), link=r.get("externalLink"), status=r.get("status"))
                p["series"].append({"date": day, **_g_metric(r)})
    utm: dict = {}
    for d, files in plaus:
        p = _g_json(files[max(files)]) if files else None
        su = (p or {}).get("signups_30d") or {}
        for r in su.get("by_utm_campaign") or []:
            utm[r.get("label")] = {"visitors_30d": r.get("visitors"), "signups_30d": r.get("signups")}
        if not su:
            for r in ((p or {}).get("week") or {}).get("utm_campaign") or []:
                utm.setdefault(r.get("utm_campaign"), {"visitors_7d": r.get("visitors")})
    now = datetime.now(timezone.utc)
    by_ch: dict = {}
    for p in posts.values():
        p["series"].sort(key=lambda x: x["date"])
        p["latest"] = p["series"][-1] if p["series"] else {}
        camp = p.get("campaign") or slugify(Path(str(p.get("file") or "")).stem)
        p["visitors"] = utm.get(camp)
        why = None
        try:
            sent = datetime.fromisoformat(str(p.get("sent")).replace("Z", "+00:00"))
            age_h = (now - sent).total_seconds() / 3600
            why = ("under a day old" if age_h < GROWTH_MIN_AGE_H else
                   "older than 90 days" if age_h > GROWTH_WINDOW_D * 24 else None)
        except ValueError:
            why = "not sent"
        imp = p["latest"].get("impressions")
        if not why and (not isinstance(imp, (int, float)) or imp < p["_min"]):
            why = f"under {p['_min']} impressions"
        if not why and p["latest"].get("rate") is None:
            why = "no engagement rate"
        p["not_scored"] = why
        if not why:
            by_ch.setdefault(p["channel"], []).append(p)
    medians = {}
    for ch, ps in by_ch.items():
        med = _g_median([p["latest"]["rate"] for p in ps])
        medians[ch] = {"n": len(ps), "median_rate": med, "is_norm": len(ps) >= 5}
        for p in ps:
            p["ratio"] = round(p["latest"]["rate"] / med, 2) if med else None
    for p in posts.values():
        p.pop("_min", None)
        p.setdefault("ratio", None)
    return {"generated": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "rule": "derived from the daily pull files; a missing input is null with a note, never carried forward",
            "weeks": rows, "posts": sorted(posts.values(), key=lambda p: str(p.get("sent") or ""), reverse=True),
            "medians": medians, "gaps": gaps, "gap_codes": gap_codes}


def growth_working(doc: dict) -> dict:
    """Per channel, format and topic by median ratio to the channel's normal, where n >= 3."""
    out: dict = {}
    for p in doc["posts"]:
        if p.get("ratio") is None:
            continue
        ch = out.setdefault(p["channel"], {"format": {}, "topic": {}})
        for dim in ("format", "topic"):
            if p.get(dim):
                ch[dim].setdefault(p[dim], []).append(p["ratio"])
    res: dict = {}
    for ch, dims in out.items():
        res[ch] = {}
        for dim, vals in dims.items():
            ranked = sorted(((v, round(_g_median(r), 2), len(r)) for v, r in vals.items()
                             if len(r) >= GROWTH_GROUP_MIN), key=lambda x: -x[1])
            res[ch][dim] = ranked or f"not enough posts (n under {GROWTH_GROUP_MIN} per {dim})"
    return res


def cmd_growth(args, paths: Paths) -> None:
    if args.selftest:
        sys.exit(growth_selftest())
    _gtmos_slug(paths)
    doc = growth_doc(paths.out)
    if args.working:
        w = growth_working(doc)
        if not w:
            print("No scored posts yet: choose formats from the plan, not from evidence.")
        for ch, dims in w.items():
            for dim, ranked in dims.items():
                if isinstance(ranked, str):
                    print(f"{ch} {dim}: {ranked}")
                else:
                    print(f"{ch} {dim}: " + ", ".join(f"{v} {r}x (n={n})" for v, r, n in ranked))
        return
    if args.json:
        print(json.dumps(doc, indent=2))
    else:
        for r in doc["weeks"][-6:]:
            ch = "; ".join(f"{k} {c['followers'] if c['followers'] is not None else '-'}"
                           f"{' (+' + str(c['new_followers']) + ')' if c.get('new_followers') else ''}"
                           for k, c in r["channels"].items())
            nl = r["newsletter"] or {}
            st = r["site"] or {}
            print(f"{r['week']}{' (to date)' if r['partial'] else ''}: followers {ch or '-'}; "
                  f"impressions {r['totals']['impressions']}; newsletter {nl.get('subscribers', '-')} "
                  f"(+{nl.get('new_7d', 0) or 0}); site visitors {st.get('visitors', '-')}")
            for n in r["notes"]:
                print(f"    note: {n}")
        print(f"{len(doc['posts'])} post(s); medians: " + (", ".join(
            f"{c} {m['median_rate']}% (n={m['n']}{'' if m['is_norm'] else ', not a norm'})"
            for c, m in doc["medians"].items()) or "none scored yet"))
        for g in doc["gaps"]:
            print(f"gap: {g}")
    if args.write:
        dest = paths.out / "reports" / "growth.json"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        eprint(f"wrote {dest.relative_to(paths.root)}")


def growth_selftest() -> int:
    import tempfile
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + msg)
        ok = ok and bool(cond)
    with tempfile.TemporaryDirectory() as t:
        out = Path(t) / "research" / "s"
        so = out / "social-ops" / "ex.test"
        (so / "data" / "audience").mkdir(parents=True)
        (so / "data" / "posts").mkdir(parents=True)
        (so / "site.json").write_text(json.dumps({"channels": {"x": {"service": "twitter"},
                                                                "li": {"service": "linkedin"}}}))
        wj = lambda f, o: f.write_text(json.dumps(o))
        # Week 46 (Sun 2026-11-15) and week 47 (Sun 2026-11-22); LinkedIn has no CSV in week 47.
        wj(so / "data" / "audience" / "2026-11-15.json", {"period": ["2026-11-08", "2026-11-15"], "channels": {
            "x": {"service": "twitter", "followers": 100, "source": "x-api",
                  "period_totals": {"impressions": 1000, "likes": 10, "comments": 2, "reposts": 1, "clicks": 3}},
            "li": {"service": "linkedin", "followers": 50, "source": "inbox/li.csv",
                   "period_totals": {"impressions": 400, "reactions": 8}}}})
        wj(so / "data" / "audience" / "2026-11-22.json", {"period": ["2026-11-15", "2026-11-22"], "channels": {
            "x": {"service": "twitter", "followers": 120, "source": "x-api",
                  "period_totals": {"impressions": 1500, "likes": 20, "comments": 4, "reposts": 2, "clicks": 4}},
            "li": {"service": "linkedin", "followers": None, "source": "missing: no LinkedIn CSV",
                   "period_totals": {"impressions": 300, "reactions": 5}}}})
        sent = lambda d: f"{d}T10:00:00Z"
        mk = lambda f, ch, d, imp, likes, fmt, topic: {
            "file": f, "channel": ch, "channelService": "twitter", "status": "sent", "sentAt": sent(d),
            "format": fmt, "topic": topic,
            "metrics": [{"type": "impressions", "value": imp}, {"type": "likes", "value": likes}]}
        day1 = [mk("a.md", "x", "2026-11-10", 500, 10, "thread", "evals"),
                mk("b.md", "x", "2026-11-11", 400, 4, "text", "evals"),
                mk("c.md", "x", "2026-11-17", 600, 30, "thread", "ops"),
                mk("d.md", "x", "2026-11-18", 30, 5, "thread", "ops")]
        wj(so / "data" / "posts" / "2026-11-20.json", day1)
        wj(so / "data" / "posts" / "2026-11-22.json",
           [{**p, "metrics": [{"type": "impressions", "value": p["metrics"][0]["value"] * 2},
                              p["metrics"][1]]} for p in day1])
        sp = out / "site-ops" / "ex.test"
        (sp / "data" / "plausible").mkdir(parents=True)
        (sp / "site.json").write_text("{}")
        wj(sp / "data" / "plausible" / "2026-11-22.json", {"week": {"totals": {"visitors": 40},
                                                                    "source": [{"source": "X", "visitors": 20}]}})
        doc = growth_doc(out, today=date(2026, 11, 23))
        w = {r["week"]: r for r in doc["weeks"]}
        check(list(w) == ["2026-W46", "2026-W47", "2026-W48"], "one row per ISO week, through this week")
        check(w["2026-W47"]["channels"]["x"]["new_followers"] == 20, "new followers are this week minus last")
        check(w["2026-W47"]["channels"]["li"]["followers"] is None and
              any("li: followers missing" in n for n in w["2026-W47"]["notes"]),
              "a missing LinkedIn count is null with a note, not last week's number")
        check(w["2026-W47"]["deltas"]["x.followers"]["pct"] == 20.0, "deltas carry a percent change")
        check(w["2026-W46"]["newsletter"] is None and "no lifecycle" in " ".join(doc["gaps"]),
              "a missing source is a gap, never zero")
        check(w["2026-W47"]["totals"]["impressions"] == 1800, "impressions summed across social channels only")
        check(w["2026-W47"]["site"]["visitors"] == 40 and w["2026-W47"]["site"]["window"] == "the ISO week",
              "site visitors from the Sunday file's week block")
        check(w["2026-W46"]["site"] is None, "no site file is no site figure")
        check(w["2026-W47"]["channels"]["x"]["posts"] == 2, "posts counted in the week they were sent")
        a = next(p for p in doc["posts"] if p["file"] == "a.md")
        check(len(a["series"]) == 2 and a["latest"]["impressions"] == 1000, "each post keeps its daily series")
        d = next(p for p in doc["posts"] if p["file"] == "d.md")
        check(d["not_scored"] == "under 100 impressions" and d["ratio"] is None, "a low-reach post is not scored")
        check(doc["medians"]["x"]["n"] == 3 and not doc["medians"]["x"]["is_norm"],
              "a median from fewer than five posts is not a norm")
        wk = growth_working(doc)
        check(isinstance(wk["x"]["format"], str), "a format with under three posts gives no verdict")
        check({"code": "followers_csv", "channel": "li"} in w["2026-W47"]["issues"] and
              {"code": "no_newsletter"} in doc["gap_codes"], "each note and gap carries a code for the console")
    return 0 if ok else 1


# ---------------------------------------------------------------- cli


# --- keys-check -------------------------------------------------------------------------
#
# Every credential the skills read, each with the one call that proves it works at no cost. A
# key with no such call is reported as set, never guessed at: a search, a model answer, a post
# or a detection score all spend money or speak, and this command does neither. Values are never
# printed. The list covers the credentials in .env.example; settings (model names, ports,
# profiles) are not checked.

def _kc_http(method: str, url: str, **kw) -> tuple[int | None, str]:
    try:
        r = httpx.request(method, url, timeout=15, **kw)
        return r.status_code, r.text[:200]
    except httpx.HTTPError as e:
        return None, type(e).__name__


def _kc_verdict(status: int | None, detail: str, ok_note: str = "") -> tuple[str, str]:
    if status is None:
        return "error", f"no answer ({detail})"
    if 200 <= status < 300:
        return "ok", ok_note
    if status in (401, 403):
        return "invalid", f"HTTP {status}"
    return "error", f"HTTP {status}"


def _kc_plausible_site(root: Path) -> str | None:
    if os.environ.get("PLAUSIBLE_SITE_ID"):
        return os.environ["PLAUSIBLE_SITE_ID"]
    for f in sorted(root.glob("research/*/site-ops/*/site.json")):
        try:
            sid = json.loads(f.read_text()).get("plausible_site_id")
        except (OSError, ValueError):
            continue
        if sid:
            return sid
    return None


def _kc_check(name: str, v: str, root: Path) -> tuple[str, str]:
    if name == "ANTHROPIC_API_KEY":
        return _kc_verdict(*_kc_http("GET", "https://api.anthropic.com/v1/models",
                                     headers={"x-api-key": v, "anthropic-version": "2023-06-01"}))
    if name == "OPENROUTER_API_KEY":
        return _kc_verdict(*_kc_http("GET", "https://openrouter.ai/api/v1/key",
                                     headers={"Authorization": f"Bearer {v}"}))
    if name == "OPENAI_API_KEY":
        return _kc_verdict(*_kc_http("GET", "https://api.openai.com/v1/models",
                                     headers={"Authorization": f"Bearer {v}"}))
    if name == "GOOGLE_API_KEY":
        st, d = _kc_http("GET", "https://generativelanguage.googleapis.com/v1beta/models",
                         params={"key": v, "pageSize": 1})
        return ("invalid", f"HTTP {st}") if st == 400 else _kc_verdict(st, d)
    if name == "BING_WEBMASTER_API_KEY":
        st, d = _kc_http("GET", "https://ssl.bing.com/webmaster/api.svc/json/GetUserSites",
                         params={"apikey": v})
        return ("invalid", f"HTTP {st}") if st == 400 else _kc_verdict(st, d)
    if name == "PLAUSIBLE_API_KEY":
        sid = _kc_plausible_site(root)
        if not sid:
            return "set", "not verified: no site.json or PLAUSIBLE_SITE_ID names the site to read"
        st, d = _kc_http("POST", "https://plausible.io/api/v2/query",
                         headers={"Authorization": f"Bearer {v}"},
                         json={"site_id": sid, "metrics": ["visitors"], "date_range": "day"})
        return _kc_verdict(st, d, f"reads {sid}")
    if name == "GSC_SERVICE_ACCOUNT_FILE":
        p = Path(v.strip().strip('"').strip("'")).expanduser()
        if not p.is_file():
            return "invalid", f"no file at {p}"
        try:
            data = json.loads(p.read_text())
        except (OSError, ValueError):
            return "invalid", f"{p} is not JSON"
        if data.get("type") != "service_account" or not data.get("private_key"):
            return "invalid", f"{p} is not a service-account key"
        return "set", ("file is a service-account key; site_ops.py check confirms "
                       "Search Console access")
    if name == "SLACK_BOT_TOKEN":
        st, d = _kc_http("POST", "https://slack.com/api/auth.test",
                         headers={"Authorization": f"Bearer {v}"})
        if st == 200:
            return ("ok", "") if '"ok":true' in d.replace(" ", "") else ("invalid", "auth.test refused it")
        return _kc_verdict(st, d)
    if name == "RESEND_API_KEY":
        return _kc_verdict(*_kc_http("GET", "https://api.resend.com/domains",
                                     headers={"Authorization": f"Bearer {v}"}))
    if name == "APOLLO_API_KEY":
        return _kc_verdict(*_kc_http("GET", "https://api.apollo.io/v1/auth/health",
                                     headers={"x-api-key": v}))
    if name == "SWARM_API_KEY":
        # The relationships endpoint spends no credits; limit 1 keeps the answer small.
        return _kc_verdict(*_kc_http("POST", SWARM_URL, headers={"x-api-key": v},
                                     json={"query": {"match_all": {}}, "limit": 1}))
    if name == "CLAY_WEBHOOK_URL":
        return "set", "not verifiable for free: the only check is a post, which enriches a row"
    if name == "ATTIO_API_KEY":
        return _kc_verdict(*_kc_http("GET", "https://api.attio.com/v2/self",
                                     headers={"Authorization": f"Bearer {v}"}))
    if name in ("DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"):
        login, pw = os.environ.get("DATAFORSEO_LOGIN", ""), os.environ.get("DATAFORSEO_PASSWORD", "")
        if not (login and pw):
            return "set", "not verified: needs both DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD"
        st, d = _kc_http("GET", "https://api.dataforseo.com/v3/appendix/user_data", auth=(login, pw))
        return _kc_verdict(st, d)
    if name in ("REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET"):
        cid, sec = os.environ.get("REDDIT_CLIENT_ID", ""), os.environ.get("REDDIT_CLIENT_SECRET", "")
        if not (cid and sec):
            return "set", "not verified: needs both REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET"
        st, d = _kc_http("POST", "https://www.reddit.com/api/v1/access_token", auth=(cid, sec),
                         data={"grant_type": "client_credentials"},
                         headers={"User-Agent": "mkt-agents keys-check"})
        return _kc_verdict(st, d)
    if name == "SLACK_WEBHOOK_URL":
        return "set", "not verifiable for free: the only check is a post"
    return "set", "not verifiable for free"


# Credential keys in .env.example order. A pair (DataForSEO, Reddit) is checked once.
KEYS_CHECKED = [
    "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "OPENROUTER_API_KEY", "SLACK_BOT_TOKEN", "SLACK_APP_TOKEN",
    "SERPER_API_KEY", "EXA_API_KEY", "BRAVE_API_KEY", "REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET",
    "X_API_BEARER_TOKEN", "X_CLIENT_ID", "X_CLIENT_SECRET", "X_OAUTH_REFRESH_TOKEN",
    "OPENAI_API_KEY", "GOOGLE_API_KEY", "PERPLEXITY_API_KEY", "PANGRAM_API_KEY",
    "PLAUSIBLE_API_KEY", "GSC_SERVICE_ACCOUNT_FILE", "BING_WEBMASTER_API_KEY",
    "DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "BUFFER_API_KEY", "RESEND_API_KEY",
    "APOLLO_API_KEY", "CLAY_WEBHOOK_URL", "MANUS_API_KEY", "SWARM_API_KEY", "SCORE_API_TOKEN", "ATTIO_API_KEY", "SLACK_WEBHOOK_URL",
]


def cmd_keys_check(args, paths: Paths) -> None:
    """One line per credential: ok, missing, invalid, set (not verifiable for free) or error.

    Only free calls: model lists, account reads, auth tests. Nothing that searches, answers,
    posts, sends or scores. Exits 1 when a key is invalid, so a box with a bad key is caught at
    setup rather than by a run that quietly reports no signal."""
    from concurrent.futures import ThreadPoolExecutor
    names = args.only or KEYS_CHECKED
    pairs = {"DATAFORSEO_PASSWORD": "DATAFORSEO_LOGIN", "REDDIT_CLIENT_SECRET": "REDDIT_CLIENT_ID"}

    def one(n: str) -> tuple[str, str]:
        v = os.environ.get(n, "").strip()
        if not v:
            return "missing", ""
        if n in pairs and os.environ.get(pairs[n], "").strip():
            return "pair", ""   # checked once, under the other half of the credential
        return _kc_check(n, v, paths.root)

    with ThreadPoolExecutor(max_workers=8) as ex:
        found = dict(zip(names, ex.map(one, names)))
    for n, (st, _) in found.items():
        if st == "pair":
            found[n] = found.get(pairs[n]) or _kc_check(pairs[n], os.environ[pairs[n]], paths.root)
    width = max(len(n) for n in names)
    for n in names:
        st, note = found[n]
        if args.missing_only and st != "missing":
            continue
        print(f"  {n:<{width}}  {st:<8} {note}".rstrip())
    counts: dict[str, int] = {}
    for st, _ in found.values():
        counts[st] = counts.get(st, 0) + 1
    print("keys: " + ", ".join(f"{v} {k}" for k, v in sorted(counts.items())))
    if counts.get("invalid"):
        sys.exit(1)


# ---------------------------------------------------------------- eval


EVAL_QUOTE_RE = re.compile(r"[\"“]([^\"”]{12,})[\"”]")
EVAL_SKIP_HEADS = ("Contents", "Source Ledger", "Assumption Ledger", "References")
# Wider than verify's statistic pattern: plain counts ("806 projects", "37,623 pull requests")
# are where an invented number hides, so eval reads them too. Years, dates and single digits
# are left out by _eval_figures.
_EVAL_MONTH = (r"(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|"
               r"Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)")
# A date names a day, not a figure: "30 September 2025", "September 30", "2025-09-30".
EVAL_DATE_RE = re.compile(rf"\b\d{{1,2}}(?:st|nd|rd|th)?\s+{_EVAL_MONTH}\b|\b{_EVAL_MONTH}\.?\s+\d{{1,2}}(?:st|nd|rd|th)?\b"
                          r"|\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b")
EVAL_FIG_RE = re.compile(
    r"(?<![\w.\-/])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)"
    r"(\s?(?:%|percent\b|x\b|million\b|billion\b|k\b|M\b|B\b))?(?![\w\-/])"
)


def _eval_figures(s: str) -> list[str]:
    """The numbers a line asserts, as bare digit strings ("1,100" -> "1100")."""
    out: list[str] = []
    s = re.sub(r"\[(?:S|A)?\d+\]", " ", s)  # citation tags are not figures
    s = EVAL_DATE_RE.sub(" ", s)
    for m in EVAL_FIG_RE.finditer(s):
        num, unit = m.group(1).replace(",", ""), (m.group(2) or "").strip()
        try:
            v = float(num)
        except ValueError:
            continue
        if not unit and (v < 10 or (1900 <= v <= 2099 and "." not in num)):
            continue
        out.append(num)
    return out


def _eval_fig_on_page(num: str, text: str) -> bool:
    t = re.sub(r"(?<=\d),(?=\d{3})", "", text)
    return re.search(rf"(?<![\d.]){re.escape(num)}(?![\d])", t) is not None


def _eval_root(fp: Path, default: Path) -> Path:
    """The tree a file belongs to: a trial scores a run's output inside a worktree of that run,
    whose ledger holds the rows the run added. A loose copy belongs to the repo it sits in."""
    for d in fp.resolve().parents:
        if any((d / name).exists() for name in COMPANY_DOCS):
            return d
    return default


def _eval_ledger(root: Path) -> dict[str, str]:
    spec = company_doc(root)
    if not spec.exists():
        return {}
    sf = parse_spec_md(spec)
    return {s["id"]: s["url"] for s in extract_ledger(spec.read_text() + "\n" + (sf.tail or ""))}


def _eval_verify(fp: Path, root: Path) -> dict:
    """Run the real gate in a child process, so eval scores exactly what verify enforces."""
    r = subprocess.run(
        [sys.executable, str(Path(__file__).resolve()), "--root", str(root), "verify", "--file", str(fp)],
        capture_output=True, text=True,
    )
    out = r.stdout + r.stderr
    return {
        "passed": r.returncode == 0,
        "problems": [l.strip()[2:] for l in out.splitlines() if l.strip().startswith("✗")],
        "warnings": [l.strip()[2:] for l in out.splitlines() if l.strip().startswith("~")],
    }


def _eval_cached_text(url: str, paths: Paths) -> str | None:
    fp = paths.pages / f"{cache_key(url)}.json"
    if not fp.exists():
        return None
    try:
        d = json.loads(fp.read_text())
    except Exception:
        return None
    return f"{d.get('title', '')}\n{d.get('description', '')}\n{d.get('text', '')}"


def _eval_claims(doc: str) -> list[dict]:
    """Every prose sentence carrying a figure, a quote or an evidence tag, with its section.

    Sentences, not physical lines: a wrapped quote or a tag on the next line belongs to the
    sentence it closes. (verify's own untagged-statistic rule stays per line; this is the
    truth check.) A claim's "line" is the line its sentence starts on.
    """
    out: list[dict] = []
    head = "?"
    paras: list[tuple[str, list[tuple[int, int]]]] = []  # joined text, (offset, line) starts
    buf: list[str] = []
    starts: list[tuple[int, int]] = []

    def flush() -> None:
        if buf:
            paras.append((head, " ".join(buf), list(starts)))  # type: ignore[arg-type]
        buf.clear()
        starts.clear()

    for n, ln in enumerate(doc.splitlines(), 1):
        st = ln.strip()
        m = re.match(r"^## (.+)$", st)
        if m:
            flush()
            head = m.group(1).strip()
            continue
        if not st or st.startswith(("|", ">", "#", "```")) or head in EVAL_SKIP_HEADS:
            flush()
            continue
        if re.match(r"^(?:[-*+]|\d+[.)])\s", st):
            flush()  # a list item is its own paragraph
        starts.append((sum(len(b) + 1 for b in buf), n))
        buf.append(st)
    flush()

    for sec, text, lines in paras:  # type: ignore[misc]
        # Pair quote marks across the whole paragraph, short ones too, so a short quote never
        # leaves its closing mark to open a false one.
        spans = [(m.start(), m.end(), m.group(1)) for m in re.finditer(r"[\"“]([^\"”]+)[\"”]", text)]
        cuts = [0]
        for m in re.finditer(r"[.!?][\"”)\]]*\s+(?=[A-Z“\"(\[])", text):
            if not any(a < m.start() < b for a, b, _ in spans):
                cuts.append(m.end())
        cuts.append(len(text))
        for a, b in zip(cuts, cuts[1:]):
            sent = text[a:b].strip()
            if not sent:
                continue
            line = max((ln for off, ln in lines if off <= a), default=lines[0][1])
            stats = _eval_figures(sent)
            # Prose punctuates inside the closing mark ("...takes time,") where the page has a
            # period or more words, so trailing punctuation is a convention, not a misquote.
            quotes = [q.strip().rstrip(",.;:!?").strip() for qa, qb, q in spans if a <= qa < b]
            quotes = [q for q in quotes if len(q) >= 12]
            srcs = re.findall(r"\[(S\d+)\]", sent) + [f"R{x}" for x in re.findall(r"\[(\d+)\]", sent)]
            soft = bool(re.search(r"\[Inferred\]|\[Assumption\]|\[A\d+\]", sent))
            if stats or quotes or srcs:
                out.append({"line": line, "section": sec, "text": sent, "stats": stats,
                            "quotes": quotes, "sources": srcs, "soft": soft})
    return out


def _eval_runs(run_ids: list[str], root: Path) -> dict:
    """Cost and turns per run id, from the team's run log (latest record carrying a cost)."""
    data = Path(os.environ.get("TEAM_DATA_DIR") or root / "control-panel" / "data" / "team")
    log = data / "team-runs.jsonl"
    out: dict = {}
    if not run_ids or not log.exists():
        return out
    for line in log.read_text().splitlines():
        try:
            r = json.loads(line)
        except Exception:
            continue
        if r.get("runId") in run_ids and r.get("costUsd") is not None:
            out[r["runId"]] = {"cost": r.get("costUsd"), "turns": r.get("turns"),
                               "model": r.get("model", "")}
    return out


def _eval_score(fp: Path, paths: Paths, ledger: dict[str, str], root: Path | None = None) -> dict:
    doc = fp.read_text(encoding="utf-8")
    own = {s["id"]: s["url"] for s in extract_ledger(doc)}
    # An external document cites numbered references ([7]) that resolve in its own table.
    refs = {f"R{r['id']}": r["url"] for r in extract_references(doc)}
    led = {**(own or ledger), **refs}
    claims = _eval_claims(doc)
    # "elsewhere": the quote is on a page the document cites, but not one cited on its own line.
    # True, loosely placed: a warning, not a failure.
    quotes = {"found": [], "absent": [], "uncached": [], "elsewhere": []}
    # What a benchmark pools for depth: each cited page a quote or figure was found on, and each
    # (page, figure) pair found there, keyed by URL because [S#] numbers differ between runs.
    verified_sources: set[str] = set()
    verified_figures: set[str] = set()
    all_texts: list[str] | None = None
    dangling: set[str] = set()
    for c in claims:
        for sid in c["sources"]:
            if sid not in led and not (sid.startswith("R") and not refs):
                dangling.add(sid)
        for q in c["quotes"]:
            texts = [_eval_cached_text(led[s], paths) for s in c["sources"] if s in led]
            texts = [t for t in texts if t]
            if not c["sources"]:
                continue  # an untagged quote is verify's business, not a source check
            if not texts:
                quotes["uncached"].append((c["line"], q))
            elif any(quote_found(q, t) for t in texts):
                quotes["found"].append((c["line"], q))
                for sid in c["sources"]:
                    t = _eval_cached_text(led[sid], paths) if sid in led else None
                    if t and quote_found(q, t):
                        verified_sources.add(_eval_norm_url(led[sid]))
            else:
                if all_texts is None:
                    cited = {x for cc in claims for x in cc["sources"] if x in led}
                    all_texts = [t for t in (_eval_cached_text(led[x], paths) for x in sorted(cited)) if t]
                if any(quote_found(q, t) for t in all_texts):
                    quotes["elsewhere"].append((c["line"], q))
                else:
                    quotes["absent"].append((c["line"], q))
    figs_checked = {"on_page": 0, "not_on_page": [], "uncached": 0}
    for c in claims:
        if not (c["stats"] and c["sources"]):
            continue
        texts = [t for t in (_eval_cached_text(led[x], paths) for x in c["sources"] if x in led) if t]
        for num in c["stats"]:
            if not texts:
                figs_checked["uncached"] += 1
            elif any(_eval_fig_on_page(num, t) for t in texts):
                figs_checked["on_page"] += 1
                for sid in c["sources"]:
                    t = _eval_cached_text(led[sid], paths) if sid in led else None
                    if t and _eval_fig_on_page(num, t):
                        u = _eval_norm_url(led[sid])
                        verified_sources.add(u)
                        verified_figures.add(f"{u}|{re.sub(r'\\s+', '', num.lower())}")
            else:
                figs_checked["not_on_page"].append((c["line"], num, c["text"]))
    fig = [c for c in claims if c["stats"]]
    return {
        "figures_checked": figs_checked,
        "file": str(fp),
        "verify": _eval_verify(fp, root or paths.root),
        "claims": claims,
        "dangling": sorted(dangling),
        "quotes": quotes,
        "verified_sources": sorted(verified_sources),
        "verified_figures": sorted(verified_figures),
        "words": len(doc.split()),
        "figures_sourced": sum(1 for c in fig if c["sources"]),
        "figures_soft": [c for c in fig if not c["sources"] and c["soft"]],
        "figures_untagged": [c for c in fig if not c["sources"] and not c["soft"]],
        "sources_cited": sorted({s for c in claims for s in c["sources"]
                                 if s in led}, key=lambda x: (x[0], int(x[1:]))),
    }


def _eval_norm_url(u: str) -> str:
    """One key per page, so two runs that cite it as http and https, with and without www, a
    trailing slash or a tracking query, count as one source when a benchmark pools them."""
    u = u.strip()
    u = re.sub(r"^https?://", "", u, flags=re.I)
    u = re.sub(r"^www\.", "", u, flags=re.I)
    u, _, q = u.partition("?")
    u = u.split("#", 1)[0].rstrip("/")
    keep = "&".join(x for x in q.split("&") if x and not re.match(r"(utm_|ref=|fbclid|gclid)", x, re.I))
    host, _, rest = u.partition("/")
    return host.lower() + ("/" + rest if rest else "") + ("?" + keep if keep else "")


def _eval_figset(r: dict) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for c in r["claims"]:
        for st in c["stats"]:
            out.setdefault(re.sub(r"\s+", "", st.lower()), c)
    return out


def cmd_eval(args, paths: Paths) -> None:
    """Score two or more outputs of the same task on truth, not taste.

    Built for the model trial: run the same task on two models, hand both files here,
    and read a table of numbers plus the short list of figures one model asserted and
    the other did not. Nothing calls a model. A file passes the truth bar when verify
    passes, no citation dangles and no quoted span is missing from the cached page.
    """
    files = [Path(f) for f in args.files]
    for f in files:
        if not f.exists():
            die(f"{f} not found")
    labels = args.labels or [f.stem for f in files]
    if len(labels) != len(files):
        die("--labels needs one label per file")
    if paths.spec_md.exists():
        paths.slug = parse_spec_md(paths.spec_md).slug
    roots = [_eval_root(f, paths.root) for f in files]
    ledgers = {r: _eval_ledger(r) for r in set(roots)}
    if not args.offline:
        # Quotes whose page was never cached can't be checked; fetch those pages into the
        # shared cache first (httpx + trafilatura, no model tokens), then score.
        want: list[str] = []
        for f, root in zip(files, roots):
            doc = f.read_text(encoding="utf-8")
            led = {**({s["id"]: s["url"] for s in extract_ledger(doc)} or ledgers[root]),
                   **{f"R{r['id']}": r["url"] for r in extract_references(doc)}}
            for c in _eval_claims(doc):
                if c["quotes"] or c["stats"]:
                    want += [led[x] for x in c["sources"] if x in led and _eval_cached_text(led[x], paths) is None]
        if want:
            paths.ensure()
            got = fetch_many(want, paths)
            print(f"eval: fetched {sum(1 for p in got if p.ok)} of {len(set(want))} uncached source page(s)")
    results = [_eval_score(f, paths, ledgers[root], root) for f, root in zip(files, roots)]
    runs = _eval_runs(args.runs or [], paths.root)

    for r, lab in zip(results, labels):
        q = r["quotes"]
        fc = r["figures_checked"]
        failed = not r["verify"]["passed"] or r["dangling"] or q["absent"] or fc["not_on_page"]
        unchecked = q["uncached"] or fc["uncached"]
        r["truth"] = "FAIL" if failed else ("UNCHECKED" if unchecked else "PASS")
        r["truth_pass"] = r["truth"] == "PASS"
        r["label"] = lab

    if args.json:
        slim = []
        for r in results:
            slim.append({k: v for k, v in r.items() if k != "claims"})
        print(json.dumps({"results": slim, "runs": runs}, indent=2, default=str))
        sys.exit(0 if all(r["truth_pass"] for r in results) else 1)

    w = max(len(l) for l in labels) + 2
    rows = [
        ("truth bar", lambda r: r["truth"]),
        ("verify", lambda r: "pass" if r["verify"]["passed"] else f"fail ({len(r['verify']['problems'])})"),
        ("verify warnings", lambda r: str(len(r["verify"]["warnings"]))),
        ("dangling [S#]", lambda r: str(len(r["dangling"]))),
        ("quotes on page", lambda r: str(len(r["quotes"]["found"]))),
        ("quotes NOT on page", lambda r: str(len(r["quotes"]["absent"]))),
        ("quotes unchecked", lambda r: str(len(r["quotes"]["uncached"]))),
        ("quotes cited elsewhere", lambda r: str(len(r["quotes"]["elsewhere"]))),
        ("cited figs on page", lambda r: str(r["figures_checked"]["on_page"])),
        ("cited figs NOT on page", lambda r: str(len(r["figures_checked"]["not_on_page"]))),
        ("cited figs unchecked", lambda r: str(r["figures_checked"]["uncached"])),
        ("figures sourced", lambda r: str(r["figures_sourced"])),
        ("figures Inferred/A#", lambda r: str(len(r["figures_soft"]))),
        ("figures untagged", lambda r: str(len(r["figures_untagged"]))),
        ("sources cited", lambda r: str(len(r["sources_cited"]))),
        ("words", lambda r: str(len(Path(r["file"]).read_text().split()))),
    ]
    print("eval: " + "  vs  ".join(f"{l} ({Path(r['file']).name})" for r, l in zip(results, labels)))
    print("  " + "".ljust(22) + "".join(l.rjust(w) for l in labels))
    for name, fn in rows:
        print("  " + name.ljust(22) + "".join(fn(r).rjust(w) for r in results))
    if runs:
        for rid in args.runs:
            x = runs.get(rid)
            if x:
                print(f"  run {rid}: ${x['cost']:.2f}, {x['turns']} turns {x['model']}")

    for r in results:
        bad = r["verify"]["problems"] + [f"dangling citation [{d}]" for d in r["dangling"]] + [
            f"line {n}: quote not on the cited page: \"{q[:70]}\"" for n, q in r["quotes"]["absent"]] + [
            f"line {n}: figure {num} not on the cited page: {t[:80]}" for n, num, t in r["figures_checked"]["not_on_page"]]
        if bad:
            print(f"\n  {r['label']}: what breaks the truth bar")
            for b in bad[:15]:
                print(f"    ✗ {b}")
        if r["quotes"]["elsewhere"]:
            print(f"\n  {r['label']}: quotes on a page the document cites, but not one cited on their line")
            for n, q in r["quotes"]["elsewhere"][:15]:
                print(f"    ~ line {n}: \"{q[:70]}\"")

    base, base_figs = results[0], _eval_figset(results[0])
    for r in results[1:]:
        figs = _eval_figset(r)
        for a, fa, b, fb in ((r, figs, base, base_figs), (base, base_figs, r, figs)):
            only = [c for k, c in fa.items() if k not in fb]
            seen: set[int] = set()
            uniq = [c for c in only if not (c["line"] in seen or seen.add(c["line"]))]
            if not uniq:
                continue
            print(f"\n  figures only {a['label']} asserts ({len(uniq)}); check these by hand:")
            for c in uniq[:12]:
                tag = ",".join(c["sources"]) or ("Inferred/A#" if c["soft"] else "UNTAGGED")
                print(f"    L{c['line']} [{tag}] {c['text'][:110]}")
        so = sorted(set(r["sources_cited"]) - set(base["sources_cited"]), key=lambda x: (x[0], int(x[1:])))
        bo = sorted(set(base["sources_cited"]) - set(r["sources_cited"]), key=lambda x: (x[0], int(x[1:])))
        if so or bo:
            print(f"\n  sources only {r['label']} cites: {' '.join(so) or '-'}")
            print(f"  sources only {base['label']} cites: {' '.join(bo) or '-'}")

    sys.exit(0 if all(r["truth_pass"] for r in results) else 1)


def main() -> None:
    ap = argparse.ArgumentParser(
        prog="gtm.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    ap.add_argument("--root", default=None, help="project root (default: auto-detect)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("init", help="scaffold company.md")
    p.add_argument("--force", action="store_true")
    p.set_defaults(fn=cmd_init)

    p = sub.add_parser("validate", help="parse company.md, flag gaps")
    p.set_defaults(fn=cmd_validate)

    p = sub.add_parser("spec", help="print exact spec sections instead of the whole file")
    p.add_argument("--file", help="file to read (default: company.md)")
    p.add_argument("--sections", nargs="*",
                   help="section numbers or name fragments; omit to list all sections")
    p.add_argument("--frontmatter", action="store_true",
                   help="print the frontmatter block first: the slug every output path is keyed "
                        "on, plus status, version and last_reviewed")
    p.set_defaults(fn=cmd_spec)

    p = sub.add_parser("ledger-add",
                       help="append a Source Ledger row (from a wiki source page or a URL) or an "
                            "Assumption Ledger row, deduped, and print its ID")
    p.add_argument("source", nargs="?",
                   help="a wiki source page (url/tier/retrieved read from its frontmatter) or a URL")
    p.add_argument("--tier", help="A, B or C (required for a URL; overrides a page's tier)")
    p.add_argument("--title", help="the Source cell (default: the page's H1 or <title>)")
    p.add_argument("--short", help="two-to-four-word name a reader sees (default: from the title)")
    p.add_argument("--kind", help="the kind in the Source cell, e.g. 'trade press', 'vendor' "
                                  "(default: from the tier)")
    p.add_argument("--assumption", help="add an A# row with this claim instead of a source")
    p.add_argument("--validation", help="with --assumption: the cheapest test that would settle it")
    p.set_defaults(fn=cmd_ledger_add)

    p = sub.add_parser("records",
                       help="the records tier for brand-contract.md: "
                            "section caps, load, new, demote, promote")
    p.add_argument("--doc", choices=sorted(RECORD_DOCS), default=None,
                   help="which document's records: brand")
    p.add_argument("--section", help="print the active records for one section, and what each "
                                     "one replaced (brand 2.1-5.8)")
    p.add_argument("--new", metavar="ID", help="write a new record; the body is read from stdin "
                                              "and --section is required")
    p.add_argument("--anchor", help="with --new: the phrase the record renders as in the "
                                    "document, which is what verify looks for")
    p.add_argument("--supersedes", metavar="ID",
                   help="with --new: the record this replaces, which flips to superseded")
    p.add_argument("--demote", metavar="ID",
                   help="set a record's status to background, out of the render")
    p.add_argument("--promote", metavar="ID", help="set a background record back to active")
    p.set_defaults(fn=cmd_records)

    p = sub.add_parser("discover", help="find competitors via search API")
    p.add_argument("--limit", type=int, default=20)
    p.add_argument("--per-query", type=int, default=8)
    p.set_defaults(fn=cmd_discover)

    p = sub.add_parser("harvest", help="fetch + extract + cache; print digest")
    p.add_argument("--urls", nargs="*", help="explicit URLs instead of auto-discovery")
    p.add_argument("--pages", type=int, default=6, help="pages per entity")
    p.add_argument("--competitors", type=int, default=8, help="how many discovered competitors")
    p.add_argument("--force", action="store_true", help="re-extract even if unchanged")
    p.set_defaults(fn=cmd_harvest)

    p = sub.add_parser("voices", help="mine HN + Reddit for buyer language")
    p.add_argument("--terms", nargs="*", help="extra search terms")
    p.add_argument("--require", nargs="*", help="domain words a hit must also contain "
                   "(default: derived from category). Stops 'Mavenir' matching Java Maven.")
    p.add_argument("--per-intent", type=int, default=8)
    p.add_argument("--min-signal", type=int, default=6,
                   help="below this many substantive items, report the channel as empty")
    p.set_defaults(fn=cmd_voices)

    p = sub.add_parser("verify", help="citation gate; exits 1 on failure")
    p.add_argument("--file", help="file to check (default: company.md)")
    p.add_argument("--links", action="store_true", help="also check every source URL is live")
    p.add_argument("--record", action="store_true",
                   help="on a pass, write the advisory notes into the frontmatter as verify_warnings")
    p.set_defaults(fn=cmd_verify)

    p = sub.add_parser("eval", help="score two or more outputs of one task on truth: verify, "
                                    "citations, quotes against the cache, figures one asserts "
                                    "and the other does not; exits 1 if any fails the truth bar")
    p.add_argument("files", nargs="+", help="output files; the first is the baseline")
    p.add_argument("--labels", nargs="+", help="one label per file, e.g. opus sonnet")
    p.add_argument("--runs", nargs="*", help="run ids from the team run log, for cost and turns")
    p.add_argument("--offline", action="store_true",
                   help="skip fetching uncached cited pages; their quotes and figures stay UNCHECKED")
    p.add_argument("--json", action="store_true")
    p.set_defaults(fn=cmd_eval)

    p = sub.add_parser("migrate", help="idempotent housekeeping for a pre-day-1000 spec")
    p.add_argument("--apply", action="store_true", help="write changes (default: dry-run, prints only)")
    p.add_argument("--file", help="migrate only this document's embedded ledger (Short column), not the spec")
    p.set_defaults(fn=cmd_migrate)

    p = sub.add_parser("render-refs",
                       help="write a <name>.reader.md with [S#] turned into named links")
    p.add_argument("file", nargs="?", help="document to render (also the ledger source for --refs)")
    p.add_argument("--refs", nargs="+", metavar="S#", help="print name and link for these ids, for chat")
    p.add_argument("--export", action="store_true",
                   help="print the reader body (no frontmatter, ledgers, appendices or tags) for a .docx/.pdf export")
    p.add_argument("--ledgers", action="store_true",
                   help="print every source's reader name and link, and every assumption's claim, as JSON")
    p.add_argument("--stale", action="store_true",
                   help="re-render every existing reader copy whose source is newer (the post-merge hook runs this)")
    p.set_defaults(fn=cmd_render_refs)

    p = sub.add_parser("diff", help="what changed since last harvest")
    p.set_defaults(fn=cmd_diff)

    p = sub.add_parser("blocked", help="URLs no fetch could complete, grouped by host")
    p.add_argument("--clear", action="store_true", help="empty the queue")
    p.add_argument("--clear-host", metavar="HOST", help="drop one host from the queue")
    p.set_defaults(fn=cmd_blocked)

    p = sub.add_parser("changes",
                       help="list uncommitted changes as a bounded digest (review skills)")
    p.add_argument("--path", nargs="*",
                   help="only paths under these prefixes, e.g. website, research, company.md")
    p.set_defaults(fn=cmd_changes)

    p = sub.add_parser("site-sync",
                       help="clone or update website/ from the spec's site_repo (read-only here)")
    p.set_defaults(fn=cmd_site_sync)

    p = sub.add_parser("market-map",
                       help="place each company against the strategy: print the map, or --check it")
    p.add_argument("--check", action="store_true",
                   help="exit 1 on a row the strategy cannot support; warn on gaps and on a "
                        "benchmark company named in public copy")
    p.set_defaults(fn=cmd_market_map)

    p = sub.add_parser("claims-sweep",
                       help="list live lines still carrying a figure company.md has retired")
    p.add_argument("--strict", action="store_true", help="exit 1 when any line is found")
    p.set_defaults(fn=cmd_claims_sweep)

    p = sub.add_parser("site-read",
                       help="print what the live site says in public, as a compact digest")
    p.add_argument("--site", default=None,
                   help="site directory relative to the repo root (default: website)")
    p.add_argument("--json", action="store_true", help="machine-readable digest")
    p.add_argument("--write-llms", action="store_true",
                   help="regenerate public/llms.txt and public/llms-full.txt from the pages, so "
                        "neither is hand-maintained and neither can drift from what shipped")
    p.set_defaults(fn=cmd_site_read)

    p = sub.add_parser("design-check",
                       help="enforce the token contract and the primitive vocabulary; exits 1")
    p.add_argument("--site", default=None,
                   help="site directory relative to the repo root (default: website)")
    p.add_argument("--max-arbitrary", type=int, default=0,
                   help="arbitrary-value budget before the check fails (default: 0). Raise it "
                        "only to stage a migration, never to settle an argument")
    p.add_argument("--json", action="store_true", help="machine-readable findings")
    p.set_defaults(fn=cmd_design_check)

    p = sub.add_parser("seo-check",
                       help="enforce the publish contract: every page indexed, no link into a "
                            "missing page; exits 1")
    p.add_argument("--site", default=None,
                   help="site directory relative to the repo root (default: website)")
    p.add_argument("--serve", default=None, metavar="URL",
                   help="base URL of a running build; adds the rendered rules (200 per "
                        "route, internal links that 404, H1 count, answer nugget, and the "
                        "status-sentence scan over real HTML). Without it those rules report as "
                        "unchecked rather than as passing")
    p.add_argument("--json", action="store_true", help="machine-readable findings")
    p.set_defaults(fn=cmd_seo_check)

    p = sub.add_parser("site-audit",
                       help="audit any live domain from its sitemap and served HTML: page rules, "
                            "AI crawler access, schema types, trust pages, thin and duplicate "
                            "page families; exits 1 on FAIL")
    p.add_argument("--domain", default=None,
                   help="the live domain (default: the spec's website)")
    p.add_argument("--sitemap", default=None, metavar="URL",
                   help="sitemap to read (default: the newest site-ops snapshot, else "
                        "the sitemaps robots.txt declares, else /sitemap.xml)")
    p.add_argument("--limit", type=int, default=0, help="audit at most N sitemap URLs")
    p.add_argument("--json", action="store_true", help="print the full result as JSON")
    p.set_defaults(fn=cmd_site_audit)

    p = sub.add_parser("keywords",
                       help="search volume, difficulty and top results for our queries, from "
                            "DataForSEO (n/a without the keys; spends money with them)")
    p.add_argument("--from", dest="source", choices=["gsc", "strategy", "file"], default="gsc",
                   help="gsc: site-ops queries at positions 4-20; strategy: the queries we must "
                        "win; file: one query per line")
    p.add_argument("--file", default=None, help="with --from file: the query list")
    p.add_argument("--domain", default=None, help="with --from gsc: the site-ops domain")
    p.add_argument("--serp", action="store_true", help="also fetch the top 10 results per query "
                                                       "(one call each)")
    p.add_argument("--limit", type=int, default=50, help="at most N queries (default 50)")
    p.add_argument("--max-calls", type=int, default=5,
                   help="refuse to spend more than N provider calls (default 5)")
    p.add_argument("--location", type=int, default=2840,
                   help="DataForSEO location code (default 2840, United States)")
    p.add_argument("--language", default="en", help="language code (default en)")
    p.set_defaults(fn=cmd_keywords)

    p = sub.add_parser("keys-check",
                       help="each credential in .env: ok, missing, invalid or set; free calls only, "
                            "values never printed; exits 1 on an invalid key")
    p.add_argument("--only", nargs="*", help="check just these key names")
    p.add_argument("--missing-only", action="store_true", help="list only the keys that are not set")
    p.set_defaults(fn=cmd_keys_check)

    p = sub.add_parser("memory-check",
                       help="enforce the memory contract: one shared directory, an honest index, "
                            "nothing stored that a command answers; exits 1")
    p.add_argument("--dir", default=None,
                   help="memory directory relative to the repo root (default: memory)")
    p.add_argument("--json", action="store_true", help="machine-readable findings")
    p.set_defaults(fn=cmd_memory_check)

    p = sub.add_parser("deep-research",
                       help="dispatch a brief to an external research agent, then verify "
                            "every URL and quote it returns against our own fetch")
    p.add_argument("brief", nargs="*", help="what to research, in plain English")
    p.add_argument("--go", action="store_true",
                   help="actually dispatch. Without this the command prints the assembled "
                        "prompt and the credit estimate and spends nothing.")
    p.add_argument("--expect", type=int, default=0,
                   help="how many findings the brief should produce; a short return with "
                        "an empty not_found is reported as an incomplete run")
    p.add_argument("--profile", default=None,
                   help=f"agent profile: {', '.join(MANUS_PROFILES)} "
                        "(default manus-1.6, or MANUS_AGENT_PROFILE)")
    p.add_argument("--timeout", type=int,
                   default=int(os.environ.get("MANUS_TIMEOUT") or 1800),
                   help="seconds to wait before handing back the task id (default 1800)")
    p.add_argument("--collect", metavar="TASK_ID",
                   help="score a finished task instead of dispatching one; re-reads the "
                        "local payload if we already have it, so a re-score costs nothing")
    p.add_argument("--to-wiki", action="store_true",
                   help="add corroborated findings to the wiki candidate queue "
                        "(still gated by wiki-inbox --pick)")
    p.set_defaults(fn=cmd_deep_research)

    p = sub.add_parser("wiki-scan", help="hash + extract wiki raw/ into the ingest queue")
    p.add_argument("--notify", action="store_true",
                   help="macOS notification with the queue count (the 0700 launchd job)")
    p.set_defaults(fn=cmd_wiki_scan)

    p = sub.add_parser("wiki-sweep", help="propose wiki source candidates (HN, Reddit, X lists, trade press, competitor changes)")
    p.add_argument("--terms", nargs="*", help="extra search terms beyond spec + lens")
    p.add_argument("--limit", type=int, default=25)
    p.add_argument("--x-max", type=int, default=100,
                   help="max posts read per X list per run; only posts newer than the last "
                        "sweep are read")
    p.add_argument("--press-window", choices=sorted(NEWS_WINDOWS), default="w",
                   help="trade-press look-back: d, w (default, the weekly sweep), m or y")
    p.add_argument("--press-max", type=int, default=30,
                   help="max press queries per run; each is one Serper credit")
    p.add_argument("--press-n", type=int, default=10, help="results per press query")
    p.add_argument("--stale-lens", action="store_true",
                   help="sweep on a stale or missing lens anyway (exit 2 otherwise); "
                        "the digest says so")
    p.set_defaults(fn=cmd_wiki_sweep)

    p = sub.add_parser("x-list", help="add or remove approved X list members (the only X write)")
    g = p.add_mutually_exclusive_group()
    g.add_argument("--auth", action="store_true",
                   help="one-time OAuth consent in the browser; stores X_OAUTH_REFRESH_TOKEN")
    g.add_argument("--add", nargs="+", metavar="@HANDLE", help="add approved handles to the list")
    g.add_argument("--remove", nargs="+", metavar="@HANDLE", help="remove handles from the list")
    g.add_argument("--reject", nargs="+", metavar="@HANDLE",
                   help="stop proposing these handles (local only, nothing sent to X)")
    g.add_argument("--members", action="store_true", help="refresh and print the member list")
    p.add_argument("--list", help="list id (default: the first in X_LIST_IDS)")
    p.set_defaults(fn=cmd_x_list)

    p = sub.add_parser("wiki-inbox", help="write approved candidates/URLs into raw/inbox/")
    p.add_argument("--pick", nargs="*", type=int, help="1-based indexes from the wiki-sweep digest")
    p.add_argument("--urls", nargs="*", help="explicit URLs")
    p.set_defaults(fn=cmd_wiki_inbox)

    p = sub.add_parser("wiki-signals",
                       help="assemble the last N days of chatter + vault activity into a signal bundle")
    p.add_argument("--since", default="7d",
                   help="window: Nd (default 7d) or an ISO start date (2026-08-01)")
    p.add_argument("--promote", action="store_true",
                   help="copy the newest signals/<date>.md to the vault root as signal-report.md")
    p.set_defaults(fn=cmd_wiki_signals)

    p = sub.add_parser("wiki-index", help="regenerate index.md deterministically from page frontmatter")
    p.add_argument("--check", action="store_true",
                   help="exit 1 if index.md is stale instead of rewriting it")
    p.set_defaults(fn=cmd_wiki_index)

    p = sub.add_parser("wiki-voice",
                       help="mine buyer-worded phrases from the clips for the lens's voice.terms")
    p.add_argument("--holdout", nargs="*", help="leave out clips whose file name or URL contains this")
    p.add_argument("--threads", action="store_true",
                   help="mine HN comment threads (the vault's, and its sources' discussions) instead of clips")
    p.add_argument("--bg-threads", type=int, default=60,
                   help="off-lens HN threads from chatter to compare against (default 60)")
    p.add_argument("--min-docs", type=int, default=3, help="clips a phrase must recur in (default 3)")
    p.add_argument("--min-lift", type=float, default=3.0,
                   help="how much likelier in the clips than in chatter (default 3)")
    p.add_argument("--limit", type=int, default=25)
    p.set_defaults(fn=cmd_wiki_voice)

    p = sub.add_parser("wiki-recall",
                       help="score the lens on known on-lens posts and price it on chatter")
    p.add_argument("--try", dest="try_terms", nargs="*", help="phrases scored as if in voice.terms")
    p.add_argument("--lens", help="score this lens file instead of work/lens.json")
    p.add_argument("--add", nargs="*", help="add held-out on-lens URLs to work/recall-set.json")
    p.add_argument("--note", help="why the --add cases belong in the set")
    p.add_argument("--yield", dest="term_yield", action="store_true",
                   help="per-term yield from chatter, freshness by source, and proposed cuts (offline)")
    p.add_argument("--stamp", action="store_true",
                   help="after a lens refresh: write derived_from hashes, generated and spec_reviewed")
    p.add_argument("--chatter-files", type=int, default=3,
                   help="newest chatter files to price against (default 3)")
    p.add_argument("--show", type=int, default=10, help="newly passing chatter rows to print")
    p.set_defaults(fn=cmd_wiki_recall)

    p = sub.add_parser("wiki-judge",
                       help="a model reads the posts the lens turned away (prices only; --go spends)")
    p.add_argument("--go", action="store_true", help="spend: call the model (ask the user first)")
    p.add_argument("--cases", action="store_true",
                   help="judge the recall set instead, to measure the judge before paying for it")
    p.add_argument("--chatter-files", type=int, default=1,
                   help="newest chatter files to judge (default 1, the last sweep)")
    p.add_argument("--min-points", type=int, default=0, help="skip posts below this engagement")
    p.add_argument("--limit", type=int, default=2000, help="most-engaged posts to judge")
    p.add_argument("--batch", type=int, default=40, help="posts per request (default 40)")
    p.add_argument("--model", help="default WIKI_JUDGE_MODEL, else claude-opus-5-5")
    p.set_defaults(fn=cmd_wiki_judge)

    p = sub.add_parser("wiki-find", help="lens-ranked search across every wiki page")
    p.add_argument("query", nargs="+", help="search terms")
    p.add_argument("--limit", type=int, default=15)
    p.set_defaults(fn=cmd_wiki_find)

    p = sub.add_parser(
        "recall",
        help="lens-ranked search across every tracked artifact, grouped by precedence",
    )
    p.add_argument("query", nargs="+", help="search terms; quote a phrase")
    p.add_argument("--scope", help="restrict to one directory, relative to the repo root")
    p.add_argument("--limit", type=int, default=20)
    p.add_argument("--json", action="store_true")
    p.set_defaults(fn=cmd_recall)

    p = sub.add_parser("icp-contract",
                       help="compile gtm-os/icp-rules.yaml into the versioned ICP contract")
    p.add_argument("--check", action="store_true",
                   help="exit 1 on an untagged weight, a segment company.md names with no "
                        "rules, a version with no decision record, or a stale compile")
    p.set_defaults(fn=cmd_icp_contract)

    p = sub.add_parser("persona-contract",
                       help="compile gtm-os/persona-rules.yaml (buyer personas by job title)")
    p.add_argument("--check", action="store_true",
                   help="exit 1 on a buyer with no rule, an empty pattern list or a stale compile")
    p.add_argument("--selftest", action="store_true")
    p.set_defaults(fn=cmd_persona_contract)

    p = sub.add_parser("score", help="score accounts against the ICP contract (CSV or one row)")
    p.add_argument("--csv", help="account list to score; writes <name>.scored.csv beside it")
    p.add_argument("--out", help="output path for --csv")
    p.add_argument("--row", help="one account as JSON")
    p.add_argument("--selftest", action="store_true",
                   help="run the scorer against its built-in fixture; exits 1 on a failure")
    p.set_defaults(fn=cmd_score)

    p = sub.add_parser("enrich",
                       help="fill the contract's account columns from the public web, each value "
                            "checked against its source page; needs MANUS_API_KEY")
    p.add_argument("--csv", required=True, help="accounts with a Domain column")
    p.add_argument("--out", help="output path; default <name>.enriched.csv beside the input")
    p.add_argument("--limit", type=int, default=0, help="enrich only the first N rows")
    p.add_argument("--workers", type=int, default=4, help="accounts researched at once")
    p.add_argument("--fresh", action="store_true",
                   help="ask every field again rather than reuse answers from the last "
                        "ENRICH_REUSE_DAYS (default 30)")
    p.set_defaults(fn=cmd_enrich)

    p = sub.add_parser("signal-run",
                       help="run one `run: engine` signal from signals.yaml as a Manus list "
                            "task, each row checked; plan only without --go")
    p.add_argument("id", help="the signal's id in signals.yaml")
    p.add_argument("--go", action="store_true", help="dispatch the task (spends Manus credits)")
    p.add_argument("--expect", type=int, default=25, help="how many companies to ask for")
    p.add_argument("--out", help="output CSV; default raw/signals/<stamp>-<id>.csv")
    p.set_defaults(fn=cmd_signal_run)

    p = sub.add_parser("hiring",
                       help="count open engineering roles on each account's public job board "
                            "(Greenhouse, Lever, Ashby, Gem); free, no key")
    p.add_argument("--csv", help="accounts to measure; default every account `accounts` lists")
    p.add_argument("--domain", help="measure one domain")
    p.set_defaults(fn=cmd_hiring)

    p = sub.add_parser("accounts",
                       help="every company the signals and enrich runs have seen, scored now "
                            "against the current contract; prints only, names stay in raw/")
    p.add_argument("--domain", help="one account in detail: signals, fields, sources, score")
    p.add_argument("--stage", choices=["qualifies", "to enrich", "below bar", "disqualified",
                                       "rejected"], help="only accounts at this stage")
    p.add_argument("--json", action="store_true", help="machine-readable output")
    p.add_argument("--sort", choices=["score", "warm"], default="score",
                   help="warm: buyer paths, then strength, then paths (warm-paths runs)")
    p.add_argument("--push", action="store_true",
                   help="write the count-only run log gtm-os/runs.json and upsert every company "
                        "past the signal check into the CRM by domain; needs ATTIO_API_KEY")
    p.add_argument("--dry-run", action="store_true",
                   help="with --push: print what would be written and pushed, write nothing")
    p.set_defaults(fn=cmd_accounts)

    p = sub.add_parser("warm-paths",
                       help="who our connectors know at each account, from LinkedIn exports in "
                            "raw/network/ or The Swarm (SWARM_API_KEY); prints counts, people "
                            "stay in raw/warm/")
    p.add_argument("--backend", choices=list(GTMOS_WARM_BACKENDS),
                   help="default: swarm when SWARM_API_KEY is set, else csv")
    p.add_argument("--csv", help="run against this list's Domain column instead of held accounts")
    p.add_argument("--domain", help="one account: counts here, people in raw/warm/<domain>.md")
    p.add_argument("--finds", action="store_true",
                   help="buyer-persona connections at companies we do not hold, as a warm-path "
                        "signal CSV for enrich")
    p.add_argument("--sheet", action="store_true",
                   help="after the run, write an intro request's accounts file (no people)")
    p.add_argument("--top", type=int,
                   help="with --sheet: how many accounts (default 10); with --finds: keep the "
                        "top N by buyer paths (default 50)")
    p.add_argument("--exclude", action="append", metavar="COMPANY",
                   help="with --finds: leave this company out (repeatable); also read from "
                        "raw/network/exclude.txt and each <connector>.positions.csv")
    p.add_argument("--max-connections", type=int, metavar="N",
                   help="with --finds: leave out companies where the connectors know more than N "
                        "people, a proxy for too large for the segment")
    p.add_argument("--resolve", action="store_true",
                   help="with --finds: look up each blank domain by web search (one query per "
                        "company, cached in raw/warm/domains.json)")
    p.add_argument("--merge", metavar="ID",
                   help="join a filled accounts file with its people for the founder")
    p.add_argument("--max-pages", type=int, default=50,
                   help="Swarm: pages of 1,000 to read at most per query")
    p.add_argument("--selftest", action="store_true", help="run against synthetic fixtures")
    p.set_defaults(fn=cmd_warm_paths)

    p = sub.add_parser("score-serve",
                       help="POST /score for Clay's HTTP API column; needs SCORE_API_TOKEN")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=int(os.environ.get("SCORE_PORT") or 8790))
    p.set_defaults(fn=cmd_score_serve)

    p = sub.add_parser("pipeline-pull",
                       help="pull the CRM into PII-free aggregates at gtm-os/pipeline.json")
    p.add_argument("--setup", action="store_true",
                   help="create the attribution attributes in the CRM, then stop")
    p.add_argument("--publish", action="store_true",
                   help="commit pipeline.json to --branch with plumbing instead of writing the "
                        "working tree (the timer's mode)")
    p.add_argument("--raw-only", action="store_true",
                   help="refresh the ignored raw/last-*.json the panel's company grid reads, and "
                        "write no pipeline.json (the hourly timer's mode)")
    p.add_argument("--branch", default=os.environ.get("PIPELINE_BRANCH") or "pipeline-data")
    p.add_argument("--remote", default=os.environ.get("PIPELINE_GIT_REMOTE") or "origin")
    p.set_defaults(fn=cmd_pipeline_pull)

    p = sub.add_parser("pipeline-digest", help="print the pipeline digest from pipeline.json")
    p.add_argument("--slack", action="store_true", help="also post it to SLACK_WEBHOOK_URL")
    p.set_defaults(fn=cmd_pipeline_digest)

    p = sub.add_parser("growth", help="weekly rows: followers, reach, newsletter, site; derived from the daily pulls")
    p.add_argument("--json", action="store_true", help="print the rows and posts as JSON")
    p.add_argument("--write", action="store_true", help="also write reports/growth.json (the console reads it)")
    p.add_argument("--working", action="store_true",
                   help="per channel, the formats and topics above the channel's median (n >= 3)")
    p.add_argument("--selftest", action="store_true")
    p.set_defaults(fn=cmd_growth)

    p = sub.add_parser("funnel", help="counts by owner across site, social, email, paid and pipeline; never summed")
    p.add_argument("--json", action="store_true", help="print the rollup as JSON")
    p.add_argument("--write", action="store_true", help="also write gtm-os/funnel.json")
    p.set_defaults(fn=cmd_funnel)

    args = ap.parse_args()
    global CURRENT_CMD
    CURRENT_CMD = args.cmd
    root = Path(args.root).resolve() if args.root else find_root()
    # Keys live in the repo-root .env. override=False so an exported shell variable
    # still wins: a one-off `SOME_KEY=... uv run gtm.py ...` is a deliberate override.
    load_dotenv(root / ".env", override=False)
    paths = Paths(root)
    args.fn(args, paths)


if __name__ == "__main__":
    main()
