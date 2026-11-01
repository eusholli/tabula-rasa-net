#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Offline tests for paid_media.py. The script has no network code, and these tests hold it there.

  uv run .cline/skills/paid-media/test_paid_media.py
  uv run .cline/skills/paid-media/test_paid_media.py --with-verify   # also gates one file through gtm.py verify
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
sys.path.insert(0, str(HERE))
import paid_media as P  # noqa: E402

failed = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global failed
    if not ok:
        failed += 1
        print(f"FAIL {name} {detail}")


# The one rule, held in the source: no network library and no platform API.
src = (HERE / "paid_media.py").read_text()
code = "\n".join(l for l in src.splitlines() if not l.lstrip().startswith("#"))
for banned in ["httpx", "requests", "urllib.request", "http.client", "socket", "aiohttp",
               "api.linkedin.com", "linkedin.com/rest", "googleads", "googleapis", "dotenv"]:
    check(f"source never holds {banned}", banned not in code)

BRIEF = """---
campaign: {c}
platform: {p}
objective: early-access signups from VP Engineering at scored accounts
audience: research/acme/gtm-os/raw/audiences/2026-11-01-platform.csv
budget_total: 500
currency: USD
kill_metric: cost_per_conversion
kill_above: 80
kill_after_spend: 300
derived_from: strategy.md @ 2026-10-30 (v33)
---

Why this campaign, for whom, and what would stop it.
"""
GOOGLE_AD = """---
campaign: rsa-1
platform: google
final_url: https://example.org/early-access
path1: review
path2: queue
---

## headlines

- Review every agent change
- One queue for agent PRs [S4]
- See what the agent changed

## descriptions

- Agents open pull requests faster than people review them. Read what changed first.
- Built for the teams that already let agents write code.
"""
LINKEDIN_AD = """---
campaign: li-1
platform: linkedin
final_url: https://example.org/early-access?ref=li
cta: Sign up
---

## a

headline: Your agents open more pull requests than your team can read
intro: Acme puts every agent change in one review queue.

## b

headline: Review agent code before it merges
intro: One queue for every pull request an agent opens.
"""

with tempfile.TemporaryDirectory() as t:
    root = Path(t).resolve()
    (root / "company_specification.md").write_text("---\nslug: acme\n---\n")
    d = root / "research" / "acme" / "paid-media"
    for sub in ("briefs", "ads"):
        (d / sub).mkdir(parents=True)
    (root / "research" / "acme" / "cmo").mkdir(parents=True)
    os.chdir(root)

    g = d / "ads" / "rsa-1.md"
    g.write_text(GOOGLE_AD)
    li = d / "ads" / "li-1.md"
    li.write_text(LINKEDIN_AD)
    (d / "briefs" / "rsa-1.md").write_text(BRIEF.format(c="rsa-1", p="google"))
    (d / "briefs" / "li-1.md").write_text(BRIEF.format(c="li-1", p="linkedin"))

    # A good Google ad passes, and the tag does not count toward 30 characters.
    meta, ads, problems, _ = P.gate(root, d, g, run_verify=False)
    check("good google ad passes", problems == [], str(problems))
    check("tags are stripped before counting", "One queue for agent PRs" in ads[0]["headlines"], str(ads))

    # Each Google limit holds.
    bad = d / "ads" / "bad.md"
    bad.write_text(GOOGLE_AD.replace("- See what the agent changed\n", "")
                   .replace("Review every agent change", "Review every agent change before it merges")
                   .replace("path1: review", "path1: review-every-change"))
    _, _, problems, _ = P.gate(root, d, bad, run_verify=False)
    joined = " ".join(problems)
    check("long headline held", "limit 30" in joined, joined)
    check("too few headlines held", "2 headlines" in joined, joined)
    check("long path held", "path1 is over 15" in joined, joined)
    bad.write_text(GOOGLE_AD.replace("- Built for the teams that already let agents write code.\n", ""))
    _, _, problems, _ = P.gate(root, d, bad, run_verify=False)
    check("too few descriptions held", any("1 descriptions" in p for p in problems), str(problems))

    # LinkedIn: hard limit fails, truncation warns.
    _, ads, problems, warnings = P.gate(root, d, li, run_verify=False)
    check("good linkedin ad passes", problems == [], str(problems))
    check("two linkedin variants", [a["name"] for a in ads] == ["a", "b"], str(ads))
    long = d / "ads" / "long.md"
    long.write_text(LINKEDIN_AD.replace("Review agent code before it merges", "x" * 201)
                    .replace("One queue for every pull request an agent opens.", "y " * 100))
    _, _, problems, warnings = P.gate(root, d, long, run_verify=False)
    check("headline over 200 held", any("limit 200" in p for p in problems), str(problems))
    check("intro over 150 warns, does not fail", any("after 150" in w for w in warnings)
          and not any("intro" in p for p in problems), str(warnings))

    # A brief missing its kill criterion is held.
    check("complete brief passes", P.brief_problems(*P.brief_for(d, "rsa-1")) == [])
    (d / "briefs" / "nokill.md").write_text(BRIEF.format(c="nokill", p="google").replace("kill_metric: cost_per_conversion\n", ""))
    check("brief without kill_metric held", any("kill_metric" in p for p in P.brief_problems(*P.brief_for(d, "nokill"))))

    # The plan gate: no plan, an organic LinkedIn row, then a paid row.
    plan = root / "research" / "acme" / "cmo" / "operating-plan.md"
    args = argparse.Namespace(slug=None, file=str(g), no_verify=True)
    check("export refused without a plan", P.cmd_export(args, root) == 1 and not (d / "out").exists())
    plan.write_text("# Plan\n\n## Channels\n\n| Channel | Why |\n|---|---|\n| LinkedIn | reach |\n| Email to the list | owned |\n\n## Next\n")
    check("an organic LinkedIn row does not admit paid", P.cmd_export(args, root) == 1 and not (d / "out").exists())
    plan.write_text("# Plan\n\n## Channels\n\n| Channel | Why |\n|---|---|\n| LinkedIn Ads to scored accounts | test |\n")
    check("a paid row admits export", P.cmd_export(args, root) == 0)

    rows = list(csv.DictReader(open(d / "out" / "rsa-1-google.csv")))
    check("google export is one paused RSA", len(rows) == 1 and rows[0]["Status"] == "Paused"
          and rows[0]["Ad type"] == "Responsive search ad", str(rows))
    check("google export carries no tags", "[S4]" not in (d / "out" / "rsa-1-google.csv").read_text())
    check("landing page tagged", "utm_source=google&utm_medium=paid&utm_campaign=rsa-1" in rows[0]["Final URL"], rows[0]["Final URL"])
    check("unused headline columns are empty", rows[0]["Headline 4"] == "" and rows[0]["Headline 3"] == "See what the agent changed")

    largs = argparse.Namespace(slug=None, file=str(li), no_verify=True)
    check("linkedin export", P.cmd_export(largs, root) == 0)
    rows = list(csv.DictReader(open(d / "out" / "li-1-linkedin.csv")))
    check("linkedin export is two paused variants", [r["Status"] for r in rows] == ["Paused", "Paused"], str(rows))
    check("existing query kept", rows[0]["Destination URL"].startswith("https://example.org/early-access?ref=li&utm_source=linkedin"), rows[0]["Destination URL"])

    # A brief for the other platform is held.
    (d / "briefs" / "li-1.md").write_text(BRIEF.format(c="li-1", p="google"))
    check("platform mismatch held", P.cmd_export(largs, root) == 1)

    # Import: campaign totals kept; people and companies refused.
    rep = root / "report.csv"
    rep.write_text("Campaign Performance Report\nNov 1 2026\nCampaign Name,Total Spent,Impressions,Clicks,Leads,Average CTR\n"
                   "li-1,120.50,4000,40,1,1%\nli-1,100,3000,30,2,1%\nTotal,220.5,7000,70,3,1%\n")
    iargs = argparse.Namespace(slug=None, csv=str(rep), campaign="li-1", platform="linkedin", period="2026-11")
    check("import passes", P.cmd_import(iargs, root) == 0)
    st = json.loads((d / "spend.json").read_text())
    check("import sums rows and skips the total", st["li-1"]["periods"]["2026-11"] ==
          {"spend": 220.5, "impressions": 7000.0, "clicks": 70.0, "conversions": 3.0}, str(st))
    rep.write_text("Campaign Name,Total Spent,Impressions,Clicks,Company Page Clicks,Leads,Conversions\n"
                   "li-1,50,1000,10,3,9,2\n")
    iargs2 = argparse.Namespace(slug=None, csv=str(rep), campaign="li-2", platform="linkedin", period="2026-11")
    check("numeric Company Page Clicks column accepted", P.cmd_import(iargs2, root) == 0)
    st2 = json.loads((d / "spend.json").read_text())
    check("Conversions wins over Leads", st2["li-2"]["periods"]["2026-11"]["conversions"] == 2.0, str(st2["li-2"]))
    st2.pop("li-2")
    P.write_json(d / "spend.json", st2)
    rep.write_text("Company Name,Impressions,Clicks\nAcme,100,2\n")
    check("company breakdown refused", P.cmd_import(iargs, root) == 1)
    rep.write_text("Campaign,Cost,Clicks\nx,1,someone@example.com\n")
    check("email cell refused", P.cmd_import(iargs, root) == 1)

    # Report: the kill criterion fires past its spend floor.
    rows = {r["campaign"]: r for r in P.summarise(d)}
    check("cost per conversion computed", rows["li-1"]["cost_per_conversion"] == 73.5, str(rows["li-1"]))
    check("no kill before the spend floor", not rows["li-1"]["flags"], str(rows["li-1"]["flags"]))
    st["li-1"]["periods"]["2026-12"] = {"spend": 200.0, "impressions": 5000.0, "clicks": 20.0, "conversions": 0.0}
    P.write_json(d / "spend.json", st)
    rows = {r["campaign"]: r for r in P.summarise(d)}
    check("kill fires once spend passes the floor", any("KILL CRITERION MET" in f for f in rows["li-1"]["flags"]), str(rows["li-1"]))
    check("brief without spend still reported", "rsa-1" in rows and rows["rsa-1"]["spend"] == 0)

# One real verify, from the repo, on a file in the shape SKILL.md gives.
if "--with-verify" in sys.argv:
    os.chdir(REPO)
    with tempfile.TemporaryDirectory(dir=REPO / "research") as t:
        d = Path(t) / "paid-media"
        (d / "ads").mkdir(parents=True)
        f = d / "ads" / "rsa-1.md"
        f.write_text(GOOGLE_AD.replace(" [S4]", ""))
        _, _, problems, _ = P.gate(REPO, d, f, run_verify=True)
        check("a plain ad file passes the real verify", problems == [], str(problems))

print(f"paid-media: {failed} failed" if failed else "paid-media: all pass")
sys.exit(1 if failed else 0)
