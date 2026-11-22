#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""paid-media: gate ad copy, export upload files and read back spend, at zero model-token cost.

The script has no network code and no ad-platform client. It writes files a person uploads
to LinkedIn Campaign Manager or Google Ads Editor, and it reads the CSV reports a person
exports from them. So nothing it does can create a campaign, start one or spend money; a
person does each of those in the platform. The test fails if the source ever imports a
network library or names a platform API.

  check   gate one ad file: platform limits after tags are stripped, verify, a landing page; exits 1
  export  a gated ad file whose brief is complete -> out/<campaign>-<platform>.csv, every row paused
  import  a platform's campaign report CSV -> spend.json (campaign totals only; no people, no companies)
  report  bounded digest: budget, spend, results and each brief's kill criterion (--json for raw)

Usage:
  uv run .cline/skills/paid-media/paid_media.py check research/<slug>/paid-media/ads/<file>.md
  uv run .cline/skills/paid-media/paid_media.py export research/<slug>/paid-media/ads/<file>.md
  uv run .cline/skills/paid-media/paid_media.py import <report.csv> --campaign <id> --platform linkedin
  uv run .cline/skills/paid-media/paid_media.py report [--json]

No key and no .env read: there is no platform API to call.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
from pathlib import Path


# --- platform limits -----------------------------------------------------------------------
# Characters counted after evidence tags are stripped, because the uploaded text carries none.
# Checked 2026-11-01. A hard limit fails the gate; a soft one is a warning.
#
# Google responsive search ads. 30/90/15 and the 15-headline, 4-description ceilings are in
# Google's Search Ads 360 bulksheet help (support.google.com/sa360/answer/14615587) and Google
# Ads Editor help (support.google.com/google-ads/editor/answer/56368). The 3-headline,
# 2-description minimums are in the Google Ads Scripts ResponsiveSearchAdBuilder reference
# (developers.google.com/google-ads/scripts/docs/reference/adsapp/adsapp_responsivesearchadbuilder).
# Google counts some double-width characters twice; this script does not.
GOOGLE = {"headline": 30, "description": 90, "path": 15,
          "headlines": (3, 15), "descriptions": (2, 4)}
# LinkedIn single image ads (linkedin.com/help/lms/answer/a426534): headline 200 maximum, 70
# before truncation; introductory text 150 before truncation. Its maximum is given as 3,000 on
# that page and 600 in several guides, so only the truncation point and 600 warn.
LINKEDIN = {"headline_max": 200, "headline_soft": 70, "intro_soft": 150, "intro_warn": 600}
# Google Ads Editor CSV headers. Confirm against a fresh Editor export before the first upload:
# the help pages above are older than current Editor and the names have changed before.
GOOGLE_COLUMNS = (["Campaign", "Ad group", "Ad type", "Status", "Final URL", "Path 1", "Path 2"]
                  + [f"Headline {i}" for i in range(1, 16)]
                  + [f"Description {i}" for i in range(1, 5)])
LINKEDIN_COLUMNS = ["Campaign", "Ad name", "Status", "Introductory text", "Headline",
                    "Destination URL", "Call to action"]

URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
TAG_RE = re.compile(r" ?`?\[(?:(?:S|A)\d+(?:[,;\s]+(?:S|A)\d+)*|Inferred|Assumption)\]`?")
# A channel name in the campaign plan's Channels table that admits paid work. A bare
# "LinkedIn" row is organic posting and admits nothing here.
PAID_CHANNEL_RE = re.compile(r"\b(paid|ads|ad spend|advertising|sponsored|ppc|search ads)\b", re.I)
EMAIL_CELL_RE = re.compile(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", re.I)
# Report columns we keep, by the names the platforms use. Anything else is dropped.
METRIC_COLUMNS = {
    "spend": ("spend", "total spent", "amount spent", "cost", "cost (usd)", "spend (usd)"),
    "impressions": ("impressions", "impr.", "impr"),
    "clicks": ("clicks",),
    "conversions": ("conversions", "leads", "conv.", "results"),
}
# A breakdown by person or company is refused whole: those rows belong in the platform.
REFUSED_HEADERS = re.compile(r"\b(company|companies|organization|job title|member|email|"
                             r"first name|last name|full name|phone)\b", re.I)


# --- paths --------------------------------------------------------------------------------

def find_root() -> Path:
    """Walk up for a dir containing research/ or .git, else cwd. Copied from lifecycle.py:
    standalone single-file scripts copy these lines rather than share a module."""
    cur = Path.cwd().resolve()
    for cand in [cur, *cur.parents]:
        if (cand / "research").is_dir() or (cand / ".git").is_dir():
            return cand
    return cur


def spec_slug(root: Path) -> str | None:
    # company.md since the 2026-11 areas refactor; the old name is read only as a fallback.
    spec = next((p for p in (root / "company.md", root / "company_specification.md") if p.exists()), None)
    if spec is None:
        return None
    m = re.search(r"^slug:\s*(\S+)", spec.read_text(), re.M)
    return m.group(1) if m else None


def home(root: Path, slug: str | None = None) -> Path:
    slug = slug or spec_slug(root)
    if not slug:
        sys.exit("error: no slug in company.md; pass --slug")
    return root / "research" / slug / "paid-media"


def read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text())
    except Exception:
        return default


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=True) + "\n")


# --- files --------------------------------------------------------------------------------

def split_front(text: str) -> tuple[dict, str]:
    if not text.startswith("---\n"):
        return {}, text
    head, _, body = text[4:].partition("\n---\n")
    meta = {}
    for line in head.splitlines():
        k, sep, v = line.partition(":")
        if sep and not line.startswith(("#", " ")):
            meta[k.strip()] = v.split(" #")[0].strip().strip('"')
    return meta, body


def sections(body: str) -> dict[str, list[str]]:
    """`## <name>` -> its non-blank lines."""
    out, cur = {}, None
    for line in body.splitlines():
        m = re.match(r"^##\s+(.+?)\s*$", line)
        if m:
            cur = m.group(1).strip().lower()
            out[cur] = []
        elif cur is not None and line.strip():
            out[cur].append(line.strip())
    return out


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", TAG_RE.sub("", text)).strip()


def items(lines: list[str]) -> list[str]:
    return [clean(l[2:]) for l in lines if l.startswith("- ")]


def fields(lines: list[str]) -> dict[str, str]:
    out = {}
    for l in lines:
        k, sep, v = l.partition(":")
        if sep:
            out[k.strip().lower()] = clean(v)
    return out


def ads_in(path: Path) -> tuple[dict, list[dict]]:
    """A Google file holds one responsive search ad (## headlines, ## descriptions). A LinkedIn
    file holds one variant per `## <name>` section, each with headline: and intro: lines."""
    meta, body = split_front(path.read_text())
    secs = sections(body)
    if meta.get("platform") == "google":
        return meta, [{"name": "rsa", "headlines": items(secs.get("headlines", [])),
                       "descriptions": items(secs.get("descriptions", []))}]
    return meta, [{"name": name, **fields(lines)} for name, lines in secs.items()]


def brief_for(d: Path, campaign: str) -> tuple[Path, dict]:
    p = d / "briefs" / f"{campaign}.md"
    return p, (split_front(p.read_text())[0] if p.exists() else {})


def utm(url: str, platform: str, campaign: str) -> str:
    u = urllib.parse.urlsplit(url)
    q = urllib.parse.parse_qsl(u.query)
    keys = {k for k, _ in q}
    for k, v in (("utm_source", platform), ("utm_medium", "paid"), ("utm_campaign", campaign)):
        if k not in keys:
            q.append((k, v))
    return urllib.parse.urlunsplit(u._replace(query=urllib.parse.urlencode(q)))


# --- gates --------------------------------------------------------------------------------

def verify_gate(root: Path, d: Path, path: Path) -> tuple[bool, str]:
    gtm = root / ".cline" / "shared" / "scripts" / "gtm.py"
    if not gtm.exists():
        return True, "gtm.py not found; gate skipped"
    # verify skips any line holding "http", so it reads a copy with links swapped out.
    probe = d / "work" / f"verify-probe-{path.stem}.md"
    probe.parent.mkdir(parents=True, exist_ok=True)
    probe.write_text(URL_RE.sub("LINK", path.read_text()))
    uv = os.environ.get("UV") or shutil.which("uv") or "uv"
    r = subprocess.run([uv, "run", "--quiet", str(gtm), "verify", "--file", str(probe)],
                       capture_output=True, text=True, cwd=root)
    probe.unlink(missing_ok=True)
    out = "\n".join(l for l in r.stdout.splitlines() if l.strip().startswith(("✗", "~")))
    return r.returncode == 0, out


def gate(root: Path, d: Path, path: Path, run_verify: bool = True) -> tuple[dict, list[dict], list[str], list[str]]:
    """Every check an ad file passes before it is exported. Returns ads, problems, warnings."""
    meta, ads = ads_in(path)
    problems, warnings = [], []
    platform = meta.get("platform", "")
    if platform not in ("google", "linkedin"):
        problems.append(f"platform `{platform}` is neither google nor linkedin")
    if not meta.get("campaign"):
        problems.append("no `campaign:`; it names the brief in briefs/<campaign>.md")
    if not URL_RE.fullmatch(meta.get("final_url", "")):
        problems.append("no `final_url:`, the landing page every ad in the file points at")
    if platform == "google":
        g = ads[0]
        nh, nd = len(g["headlines"]), len(g["descriptions"])
        if not GOOGLE["headlines"][0] <= nh <= GOOGLE["headlines"][1]:
            problems.append(f"{nh} headlines; a responsive search ad takes 3 to 15")
        if not GOOGLE["descriptions"][0] <= nd <= GOOGLE["descriptions"][1]:
            problems.append(f"{nd} descriptions; a responsive search ad takes 2 to 4")
        for h in g["headlines"]:
            if len(h) > GOOGLE["headline"]:
                problems.append(f"headline is {len(h)} characters, limit 30: {h}")
        for x in g["descriptions"]:
            if len(x) > GOOGLE["description"]:
                problems.append(f"description is {len(x)} characters, limit 90: {x[:40]}...")
        for k in ("path1", "path2"):
            if len(meta.get(k, "")) > GOOGLE["path"]:
                problems.append(f"{k} is over 15 characters")
        if len(set(h.lower() for h in g["headlines"])) < nh:
            problems.append("two headlines are the same; Google rejects duplicates")
    elif platform == "linkedin":
        if not ads:
            problems.append("no variants: each is a `## <name>` section with headline: and intro:")
        for a in ads:
            h, i = a.get("headline", ""), a.get("intro", "")
            if not h or not i:
                problems.append(f"[{a['name']}] needs both headline: and intro:")
            if len(h) > LINKEDIN["headline_max"]:
                problems.append(f"[{a['name']}] headline is {len(h)} characters, limit 200")
            elif len(h) > LINKEDIN["headline_soft"]:
                warnings.append(f"[{a['name']}] headline is {len(h)} characters; LinkedIn cuts it after 70")
            if len(i) > LINKEDIN["intro_warn"]:
                warnings.append(f"[{a['name']}] intro is {len(i)} characters; some placements stop at 600")
            elif len(i) > LINKEDIN["intro_soft"]:
                warnings.append(f"[{a['name']}] intro is {len(i)} characters; LinkedIn cuts it after 150")
    if run_verify:
        ok, why = verify_gate(root, d, path)
        if not ok:
            problems.append("verify failed:\n" + (why or "(run gtm.py verify --file on it)"))
    return meta, ads, problems, warnings


def brief_problems(brief_path: Path, brief: dict) -> list[str]:
    if not brief:
        return [f"no brief at {brief_path.name}; every campaign starts from one"]
    p = []
    for k in ("objective", "audience", "budget_total", "currency", "kill_metric", "kill_above",
              "kill_after_spend", "derived_from"):
        if not brief.get(k):
            p.append(f"brief: no `{k}:`")
    for k in ("budget_total", "kill_above", "kill_after_spend"):
        try:
            float(brief.get(k, "x"))
        except ValueError:
            if brief.get(k):
                p.append(f"brief: `{k}` is not a number")
    if brief.get("kill_metric") and brief["kill_metric"] not in ("cpc", "cpm", "cost_per_conversion", "ctr_below"):
        p.append("brief: `kill_metric` is one of cpc, cpm, cost_per_conversion, ctr_below")
    return p


def plan_admits_paid(d: Path) -> tuple[bool, str]:
    """The campaign plan's Channels table decides whether this company buys ads at all."""
    plan = d.parent / "campaigns" / "plan.md"
    if not plan.exists():
        return False, "no campaign plan at campaigns/plan.md"
    m = re.search(r"^## Channels\s*$(.*?)(?=^## |\Z)", plan.read_text(), re.M | re.S)
    if not m:
        return False, "the campaign plan has no ## Channels section"
    rows = [l for l in m.group(1).splitlines() if l.startswith("|") and not re.match(r"^\|\s*:?-", l)]
    for row in rows[1:]:
        name = row.strip("|").split("|")[0]
        if PAID_CHANNEL_RE.search(name):
            return True, name.strip()
    return False, "the campaign plan's Channels table has no paid or ads row"


# --- commands -----------------------------------------------------------------------------

def cmd_check(args, root: Path) -> int:
    d = home(root, args.slug)
    path = Path(args.file).resolve()
    meta, _, problems, warnings = gate(root, d, path, run_verify=not args.no_verify)
    bp, brief = brief_for(d, meta.get("campaign", ""))
    problems += brief_problems(bp, brief)
    for w in warnings:
        print(f"  ~ {w}")
    for p in problems:
        print(f"  ✗ {p}")
    print(f"{path.name}: {'held' if problems else 'passes'}")
    return 1 if problems else 0


def cmd_export(args, root: Path) -> int:
    d = home(root, args.slug)
    path = Path(args.file).resolve()
    ok, why = plan_admits_paid(d)
    if not ok:
        print(f"export refused: {why}. A campaigns Plan-mode session admits paid media; until then, write and check.")
        return 1
    meta, ads, problems, warnings = gate(root, d, path, run_verify=not args.no_verify)
    campaign, platform = meta.get("campaign", ""), meta.get("platform", "")
    bp, brief = brief_for(d, campaign)
    problems += brief_problems(bp, brief)
    if brief and brief.get("platform") and brief["platform"] != platform:
        problems.append(f"the brief is for {brief['platform']}, the ad file for {platform}")
    for w in warnings:
        print(f"  ~ {w}")
    if problems:
        for p in problems:
            print(f"  ✗ {p}")
        print(f"{path.name}: held, nothing exported")
        return 1
    url = utm(meta["final_url"], platform, campaign)
    out = d / "out" / f"{campaign}-{platform}.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", newline="") as f:
        if platform == "google":
            w = csv.DictWriter(f, fieldnames=GOOGLE_COLUMNS)
            w.writeheader()
            g = ads[0]
            row = {"Campaign": campaign, "Ad group": meta.get("ad_group", campaign),
                   "Ad type": "Responsive search ad", "Status": "Paused", "Final URL": url,
                   "Path 1": meta.get("path1", ""), "Path 2": meta.get("path2", "")}
            row |= {f"Headline {i + 1}": h for i, h in enumerate(g["headlines"])}
            row |= {f"Description {i + 1}": x for i, x in enumerate(g["descriptions"])}
            w.writerow(row)
        else:
            w = csv.DictWriter(f, fieldnames=LINKEDIN_COLUMNS)
            w.writeheader()
            for a in ads:
                w.writerow({"Campaign": campaign, "Ad name": f"{campaign}-{a['name']}",
                            "Status": "Paused", "Introductory text": a["intro"],
                            "Headline": a["headline"], "Destination URL": url,
                            "Call to action": meta.get("cta", "Learn more")})
    print(f"wrote {out.relative_to(root)}: {len(ads)} ad(s), every one paused, landing page tagged")
    print(f"budget in the brief: {brief['budget_total']} {brief['currency']}. "
          "A person uploads the file and turns the campaign on in the platform.")
    return 0


def number(v: str) -> float:
    s = re.sub(r"[^\d.\-]", "", v or "")
    try:
        return float(s) if s else 0.0
    except ValueError:
        return 0.0


def cmd_import(args, root: Path) -> int:
    d = home(root, args.slug)
    with open(args.csv, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.reader(f))
    # Platform exports open with a few lines of report title; the header is the first row
    # holding a column we keep.
    names = {n: k for k, ns in METRIC_COLUMNS.items() for n in ns}
    start = next((i for i, r in enumerate(rows) if any(c.strip().lower() in names for c in r)), None)
    if start is None:
        print("refused: no spend, impressions, clicks or conversions column found")
        return 1
    header = [c.strip().lower() for c in rows[start]]
    body = rows[start + 1:]
    # A column named for a company or person is a breakdown only when it holds words: LinkedIn's
    # campaign report has numeric engagement columns such as "Company Page Clicks".
    def wordy(i: int) -> bool:
        return any(i < len(r) and r[i].strip() and not re.fullmatch(r"[\d.,%$€£\s\-]+", r[i].strip())
                   for r in body)
    bad = [h for i, h in enumerate(header) if REFUSED_HEADERS.search(h) and wordy(i)]
    if bad:
        print(f"refused: the report breaks results down by {', '.join(bad)}. "
              "Export campaign totals only; people and companies stay in the platform.")
        return 1
    if any(EMAIL_CELL_RE.search(c) for r in body for c in r):
        print("refused: a cell holds an email address. Export campaign totals only.")
        return 1
    # When two columns map to one metric (LinkedIn has both Conversions and Leads), the name
    # listed first in METRIC_COLUMNS wins.
    cols = {}
    for k, ns in METRIC_COLUMNS.items():
        for n in ns:
            if n in header:
                cols[k] = header.index(n)
                break
    total = {k: 0.0 for k in METRIC_COLUMNS}
    for r in body:
        if not r or not any(c.strip() for c in r) or r[0].strip().lower().startswith("total"):
            continue
        for k, i in cols.items():
            if i < len(r):
                total[k] += number(r[i])
    period = args.period or dt.date.today().isoformat()
    st = read_json(d / "spend.json", {}) or {}
    camp = st.setdefault(args.campaign, {"platform": args.platform, "periods": {}})
    camp["platform"] = args.platform
    camp["periods"][period] = {k: round(v, 2) for k, v in total.items() if k in cols}
    write_json(d / "spend.json", st)
    kept = ", ".join(f"{k} {v:g}" for k, v in camp["periods"][period].items())
    print(f"{args.campaign} {period}: {kept}")
    return 0


def summarise(d: Path) -> list[dict]:
    st = read_json(d / "spend.json", {}) or {}
    campaigns = sorted(set(st) | {p.stem for p in (d / "briefs").glob("*.md")})
    out = []
    for c in campaigns:
        _, brief = brief_for(d, c)
        rec = st.get(c, {})
        t = {k: 0.0 for k in METRIC_COLUMNS}
        for per in rec.get("periods", {}).values():
            for k, v in per.items():
                t[k] += v
        spend, imp, clk, conv = t["spend"], t["impressions"], t["clicks"], t["conversions"]
        row = {"campaign": c, "platform": rec.get("platform") or brief.get("platform", ""),
               "budget": number(brief.get("budget_total", "")), "currency": brief.get("currency", ""),
               "spend": round(spend, 2), "impressions": imp, "clicks": clk, "conversions": conv,
               "ctr": round(clk / imp * 100, 2) if imp else None,
               "cpc": round(spend / clk, 2) if clk else None,
               "cpm": round(spend / imp * 1000, 2) if imp else None,
               "cost_per_conversion": round(spend / conv, 2) if conv else None,
               "exported": (d / "out" / f"{c}-{rec.get('platform') or brief.get('platform', '')}.csv").exists(),
               "flags": []}
        if row["budget"] and spend > row["budget"]:
            row["flags"].append(f"spend {spend:g} is over the brief's budget {row['budget']:g}")
        metric, above, after = brief.get("kill_metric"), number(brief.get("kill_above", "")), number(brief.get("kill_after_spend", ""))
        if metric and spend >= after > 0:
            if metric == "ctr_below":
                val = row["ctr"] if row["ctr"] is not None else 0.0
                hit = val < above
            elif metric == "cost_per_conversion" and not conv:
                val, hit = None, True
            else:
                val = row.get(metric)
                hit = val is not None and val > above
            if hit:
                row["flags"].append(f"KILL CRITERION MET: {metric} {val} against {above:g} after {spend:g} spent")
        out.append(row)
    return out


def cmd_report(args, root: Path) -> int:
    d = home(root, args.slug)
    rows = summarise(d)
    if args.json:
        print(json.dumps(rows, indent=1))
        return 0
    ok, why = plan_admits_paid(d)
    print(f"paid-media: plan {'admits ' + why if ok else 'is shut: ' + why}")
    if not rows:
        print("  no briefs and no imported reports")
    for r in rows:
        def f(v):
            return "-" if v is None else f"{v:g}"
        print(f"  {r['campaign']} ({r['platform']}): spent {r['spend']:g} of {r['budget']:g} {r['currency']}, "
              f"{r['impressions']:g} impr, {r['clicks']:g} clicks, CTR {f(r['ctr'])}%, CPC {f(r['cpc'])}, "
              f"{r['conversions']:g} conv, cost/conv {f(r['cost_per_conversion'])}"
              f"{'' if r['exported'] else ', not exported'}")
        for fl in r["flags"]:
            print(f"    ! {fl}")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("check", "export"):
        p = sub.add_parser(name)
        p.add_argument("file")
        p.add_argument("--slug")
        p.add_argument("--no-verify", action="store_true", help="skip gtm.py verify (tests only)")
    p = sub.add_parser("import")
    p.add_argument("csv")
    p.add_argument("--campaign", required=True)
    p.add_argument("--platform", required=True, choices=["google", "linkedin"])
    p.add_argument("--period", help="the report's period, e.g. 2026-11 or 2026-11-03; default today")
    p.add_argument("--slug")
    p = sub.add_parser("report")
    p.add_argument("--json", action="store_true")
    p.add_argument("--slug")
    args = ap.parse_args()
    root = find_root()
    return {"check": cmd_check, "export": cmd_export, "import": cmd_import,
            "report": cmd_report}[args.cmd](args, root)


if __name__ == "__main__":
    sys.exit(main())
