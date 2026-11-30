#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "python-dotenv>=1.0"]
# ///
"""Offline tests for social_ops.py. Buffer and the feeds are replaced by stubs, so nothing is sent.

  uv run .cline/skills/social-ops/test_social_ops.py
  uv run .cline/skills/social-ops/test_social_ops.py --with-verify   # also runs the real verify gate
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
sys.path.insert(0, str(HERE))
import social_ops as S  # noqa: E402

failed = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global failed
    if not ok:
        failed += 1
        print(f"FAIL {name} {detail}")


FEED = "https://example.org/changes.xml"
ENTRIES = [
    {"id": f"https://example.org/#e{i}", "title": f"Entry {i}", "link": f"https://example.org/e{i}",
     "summary": f"What changed in entry {i}.", "date": "2026-11-01"}
    for i in range(3)
]
TEMPLATE = "---\nmatch: \"\"\nsummary_max: 400\n---\n\n## linkedin\n\n{title}\n\n{summary}\n\n{link}\n\n## twitter\n\n{title}\n\n{link}\n"
SITE = {
    "domain": "example.org",
    "channels": {"site-li": {"id": "li1", "service": "linkedin", "utm_source": "linkedin"},
                 "founder-x": {"id": "x1", "service": "twitter", "utm_source": "x"}},
    "feeds": [{"url": FEED, "template": "feed.md", "channels": ["site-li", "founder-x"], "limit": 3}],
}

calls: list[tuple[str, str]] = []
S.fetch_feed = lambda url: list(ENTRIES)


def fake_draft(channel_id: str, text: str, due):
    calls.append((channel_id, text))
    return f"buf-{len(calls)}"


S.create_draft = fake_draft

with tempfile.TemporaryDirectory() as t:
    root = Path(t).resolve()
    (root / "company.md").write_text("---\nslug: acme\n---\n")
    d = root / "research" / "acme" / "social-ops" / "example.org"
    (d / "templates").mkdir(parents=True)
    (d / "posts").mkdir()
    (d / "templates" / "feed.md").write_text(TEMPLATE)
    S.write_json(d / "site.json", SITE)
    os.chdir(root)

    dargs = argparse.Namespace(site=None, backfill=0)
    pargs = argparse.Namespace(site=None, dry_run=False)

    # A feed seen for the first time is marked read, not posted.
    check("first draft runs", S.cmd_draft(dargs, root) == 0)
    check("first sight drafts nothing", not list((d / "posts").glob("*.md")) if (d / "posts").exists() else True)
    check("state is kept beside site.json, not in work/", (d / "state.json").exists()
          and not (d / "work" / "state.json").exists())

    # A new entry is drafted once.
    ENTRIES.insert(0, {"id": "https://example.org/#e9", "title": "Entry 9", "link": "https://example.org/e9",
                       "summary": "A new one.", "date": "2026-11-01"})
    S.cmd_draft(dargs, root)
    posts = sorted((d / "posts").glob("*.md"))
    check("one new post file", len(posts) == 1, str(posts))

    # Losing the record entirely still does not draft that entry again: its post file names the
    # source. The file is renamed to an earlier day first, so today's name would not collide.
    posts[0].rename(d / "posts" / ("2026-10-31-" + posts[0].name[11:]))
    (d / "state.json").unlink(missing_ok=True)
    shutil.rmtree(d / "work", ignore_errors=True)
    S.cmd_draft(argparse.Namespace(site=None, backfill=10), root)
    names = sorted(p.name for p in (d / "posts").glob("*.md"))
    check("an entry with a post file is never drafted twice",
          sum("entry-9" in n for n in names) == 1, str(names))
    for p in (d / "posts").glob("*.md"):
        if "entry-9" not in p.name:
            p.unlink()

    # Push: one draft per channel, verify stubbed out (no gtm.py under this root).
    S.write_json(d / "state.json", {"seen": {FEED: [e["id"] for e in ENTRIES]}, "pushed": {}})
    calls.clear()
    check("push runs", S.cmd_push(pargs, root) == 0)
    check("one Buffer draft per channel", sorted(c for c, _ in calls) == ["li1", "x1"], str(calls))
    check("own-domain links are UTM-tagged", all("utm_medium=social" in txt for _, txt in calls), str(calls))
    check("push record in state.json", len(json.loads((d / "state.json").read_text())["pushed"]) == 1)

    check("a second push creates nothing", S.cmd_push(pargs, root) == 0 and len(calls) == 2, str(calls))
    shutil.rmtree(d / "work", ignore_errors=True)
    check("the push record survives losing work/", S.cmd_push(pargs, root) == 0 and len(calls) == 2, str(calls))

    # A site set up before the move: its record in work/state.json is read and carried over.
    st = json.loads((d / "state.json").read_text())
    (d / "state.json").unlink(missing_ok=True)
    S.write_json(d / "work" / "state.json", st)
    check("legacy work/state.json is honoured", S.cmd_push(pargs, root) == 0 and len(calls) == 2, str(calls))
    check("legacy record carried to state.json", (d / "state.json").exists()
          and json.loads((d / "state.json").read_text())["pushed"] == st["pushed"])

# Scoring rules and the follower CSV reader, offline.
import contextlib, io
with contextlib.redirect_stdout(io.StringIO()):
    check("report --selftest passes", S.selftest() == 0)
with tempfile.TemporaryDirectory() as t:
    d = Path(t)
    (d / "inbox").mkdir()
    (d / "inbox" / "company-page_followers.csv").write_text(
        "Date,Organic followers,Total followers\n11/20/2026,1,10\n11/27/2026,2,12\n")
    n, src, day = S.inbox_followers(d, "li", {"name": "Company Page", "handle": "company-page"},
                                    S.dt.date(2026, 11, 21))
    check("LinkedIn export: newest dated row in the week wins", (n, day) == (12, "2026-11-27"), (n, src, day))
    n, src, _ = S.inbox_followers(d, "x", {"name": "other", "handle": "other"}, S.dt.date(2026, 11, 21))
    check("a CSV for another channel is not read as this one", n is None and src.startswith("missing"))

# The real verify gate, from the repo, on a site dir with no work/ yet (a fresh team-run worktree).
if "--with-verify" in sys.argv:
    os.chdir(REPO)
    with tempfile.TemporaryDirectory(dir=REPO / "research") as t:
        d = Path(t) / "social-ops" / "example.org"
        (d / "posts").mkdir(parents=True)
        f = d / "posts" / "p.md"
        f.write_text("---\ncampaign: p\n---\n\n## linkedin\n\nWe added three tools to the map.\n\nhttps://example.org/x\n")
        ok, out = S.verify_gate(REPO, d, f)
        check("a plain post passes the real verify with no work/ dir", ok, out)

print(f"social-ops: {failed} failed" if failed else "social-ops: all pass")
sys.exit(1 if failed else 0)
