#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Offline test for `gtm.py funnel`: a fixture company with every source, run through the real CLI.

  uv run .cline/shared/scripts/test_funnel.py
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

GTM = Path(__file__).resolve().parent / "gtm.py"
failed = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global failed
    if not ok:
        failed += 1
        print(f"FAIL {name} {detail}")


def put(p: Path, text: str) -> None:
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)


with tempfile.TemporaryDirectory() as t:
    root = Path(t)
    o = root / "research" / "acme"
    put(root / "company_specification.md", "---\nslug: acme\n---\n")
    # social-ops writes campaign: from the entry title; a post without it falls back to the slugged stem.
    put(o / "social-ops/x.org/posts/2026-11-01-entry-9.md", "---\ncampaign: entry-nine\n---\n\nx\n")
    put(o / "social-ops/x.org/posts/2026-11-02-Second_Post.md", "---\n---\n\nx\n")
    put(o / "lifecycle/emails/nov-letter.md", "---\nsubject: s\n---\n")
    put(o / "paid-media/briefs/rsa-1.md", "---\ncampaign: rsa-1\n---\n")
    put(o / "site-ops/x.org/data/plausible/2026-10-01.json", json.dumps({"week": {"totals": {"visitors": 999}}}))
    put(o / "site-ops/x.org/data/plausible/2026-11-01.json", json.dumps({"week": {
        "totals": {"visitors": 40}, "engaged": {"visitors": 9},
        "channel": [{"label": "Direct", "visitors": 20}],
        "utm_campaign": [{"label": "entry-nine", "visitors": 5}, {"label": "2026-11-02-second-post", "visitors": 2},
                         {"label": "nov-letter", "visitors": 3}, {"label": "li-1", "visitors": 2},
                         {"label": "rsa-1", "visitors": 4}, {"label": "stray", "visitors": 1}]}}))
    put(o / "social-ops/x.org/data/posts/2026-11-01.json", json.dumps(
        [{"status": "sent", "channel": "site-li", "metrics": [{"type": "clicks", "value": 7}]},
         {"status": "draft", "channel": "x"}]))
    put(o / "lifecycle/data/2026-11-01.json", json.dumps(
        {"segments": {"waitlist": {"contacts": 12, "unsubscribed": 1}},
         "metrics": {"totals": {"delivered": 11, "opened": 6, "clicked": 2}}}))
    put(o / "paid-media/spend.json", json.dumps({"li-1": {"periods": {
        "2026-10": {"spend": 100, "clicks": 10, "conversions": 1},
        "2026-11": {"spend": 20.5, "clicks": 3, "conversions": 0}}}}))

    r = subprocess.run(["uv", "run", str(GTM), "--root", str(root), "funnel", "--json", "--write"],
                       capture_output=True, text=True)
    check("funnel exits 0", r.returncode == 0, r.stderr[-400:])
    doc = json.loads(r.stdout or "{}")
    rows = doc.get("rows", [])
    val = lambda metric, channel="": next((x["value"] for x in rows
                                          if x["metric"] == metric and x["channel"] == channel), None)
    owner = lambda campaign: next((x["owner"] for x in rows
                                   if x["metric"].endswith(".campaign") and x["channel"] == campaign), None)

    check("newest Plausible pull is read", val("web.x.org.visitors_7d") == 40, str(val("web.x.org.visitors_7d")))
    check("social campaign from frontmatter", owner("entry-nine") == "social-ops")
    check("social campaign from slugged stem", owner("2026-11-02-second-post") == "social-ops")
    check("lifecycle campaign from stem", owner("nov-letter") == "lifecycle")
    check("paid campaign from spend.json", owner("li-1") == "paid-media")
    check("paid campaign from a brief", owner("rsa-1") == "paid-media")
    check("an unknown campaign is unmatched", owner("stray") == "unmatched")
    check("paid periods summed per campaign", val("paid.spend", "li-1") == 120.5, str(val("paid.spend", "li-1")))
    check("social clicks by channel", val("social.x.org.clicks", "site-li") == 7)
    check("email counts by segment", val("email.contacts", "waitlist") == 12)
    check("no row sums across owners", not any(x["owner"] == "all" or "total" in x["metric"] for x in rows))
    check("missing pipeline is a gap", any("pipeline.json" in g for g in doc.get("gaps", [])), str(doc.get("gaps")))
    check("--write keeps the rollup", (o / "gtm-os" / "funnel.json").exists())

print(f"funnel: {failed} failed" if failed else "funnel: all pass")
sys.exit(1 if failed else 0)
