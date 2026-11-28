#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "python-dotenv>=1.0", "google-auth>=2.30", "requests>=2.31"]
# ///
"""site-ops: launch and run a live site's measurement, at zero model-token cost.

Every call to Google Search Console, Bing Webmaster Tools, Plausible and IndexNow
happens here, on disk. The model reads only the bounded digest `report` prints.
Operate mode reads the live domain and the APIs, never a source tree, so one engine
serves any site on any stack.

  init            write research/<slug>/site-ops/<domain>/site.json, mint an IndexNow key,
                  print the launch checklist
  check           launch-readiness gate: every integration live and authorised; exits 1
  pull            daily collection (gsc, inspect, bing, plausible, sitemap); idempotent,
                  back-fills missed days; --publish commits the new data files and pushes
                  (the server's mkt-site-pull@ timer)
  report          bounded weekly digest for the model (--json for the raw numbers)
  submit-sitemap  submit the sitemap to Google through the API (manual fallback)
  indexnow        POST URLs to IndexNow (manual fallback; the site's CI is the primary path)

Usage:
  uv run .cline/skills/web-measure/site_ops.py init --domain example.org --repo ../example
  uv run .cline/skills/web-measure/site_ops.py check [--site example.org]
  uv run .cline/skills/web-measure/site_ops.py pull [--source gsc bing] [--since 2026-10-21]
  uv run .cline/skills/web-measure/site_ops.py report [--weeks 1] [--json]

Keys (repo-root .env, all optional, each source skipped with a notice when absent):
  GSC_SERVICE_ACCOUNT_FILE   path to a Google service-account JSON key
  BING_WEBMASTER_API_KEY     Bing Webmaster Tools API key
  PLAUSIBLE_API_KEY          Plausible Stats API key (Business plan)
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import urllib.parse
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx
from dotenv import load_dotenv

SOURCES = ["sitemap", "gsc", "inspect", "bing", "plausible"]
GSC_API = "https://www.googleapis.com/webmasters/v3"
GSC_INSPECT = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect"
GSC_SCOPE = "https://www.googleapis.com/auth/webmasters"
INSPECT_WORKERS = 8       # about 80 calls a minute at six seconds each; the quota is 600
GSC_LAG_DAYS = 3          # final GSC data trails by two to three days
GSC_REFRESH_DAYS = 5      # re-pull this many recent days, since late data still lands
BING_API = "https://ssl.bing.com/webmaster/api.svc/json"
PLAUSIBLE_API = "https://plausible.io/api/v2/query"
INDEXNOW_API = "https://api.indexnow.org/indexnow"
VISIT_METRICS = ["visitors", "visits", "pageviews", "views_per_visit", "bounce_rate",
                 "visit_duration"]
ENGAGED_GOAL = "Engaged"  # fired client-side; definition in references/metrics.md
UA = "site-ops/1.0 (+https://github.com/eusholli/mkt-agents)"


# --- paths and config -----------------------------------------------------------------

def find_root() -> Path:
    """Walk up for a dir containing research/ or .git, else cwd. Mirrors gtm.py's
    finder: these are standalone single-file scripts, so the five lines are copied
    rather than shared through a module that neither is allowed to import."""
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


def site_dirs(root: Path) -> list[Path]:
    return sorted(p.parent for p in root.glob("research/*/site-ops/*/site.json"))


def resolve_site(root: Path, site: str | None) -> Path:
    dirs = site_dirs(root)
    if site:
        dirs = [d for d in dirs if d.name == site]
    if len(dirs) == 1:
        return dirs[0]
    if not dirs:
        sys.exit(f"error: no site.json{' for ' + site if site else ''}; run `init` first")
    sys.exit("error: several sites configured; pass --site <domain>: "
             + ", ".join(d.name for d in dirs))


def load_site(d: Path) -> dict:
    return json.loads((d / "site.json").read_text())


def today() -> dt.date:
    return dt.date.today()


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=True) + "\n")


def read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text())
    except Exception:
        return default


SECRET_PARAM = re.compile(r"((?:api_?key|key|token|access_token)=)[^&\s'\"]+", re.I)


def redact(text: str) -> str:
    """Strip a credential from a URL quoted in an error. Bing takes its key as ?apikey=, and an
    httpx error message quotes the whole URL, so without this the key lands in pull.log and the
    server's journal on every failed call."""
    return SECRET_PARAM.sub(r"\1[redacted]", text)


def log(d: Path, msg: str) -> None:
    line = f"{dt.datetime.now().isoformat(timespec='seconds')} {redact(msg)}"
    print(line, file=sys.stderr)
    (d / "work").mkdir(parents=True, exist_ok=True)
    with open(d / "work" / "pull.log", "a") as f:
        f.write(line + "\n")


# --- init -----------------------------------------------------------------------------

CHECKLIST = """\
Launch checklist for {domain} (full detail: .cline/skills/web-measure/references/launch-checklist.md)

Accounts and keys (you, once):
  1. Plausible: Business plan; add {domain}; copy the pa-<hash>.js script URL; create a
     Stats API key -> PLAUSIBLE_API_KEY in .env. Add a custom-event goal named "{goal}".
  2. Google Cloud: enable the Search Console API; create a service account; download its
     JSON key outside the repo -> GSC_SERVICE_ACCOUNT_FILE in .env. In Search Console,
     Settings -> Users and permissions, add the service account email as a Full user on
     {gsc}.
  3. Bing Webmaster Tools: Settings -> API Access -> API key -> BING_WEBMASTER_API_KEY.

Site repo ({repo}), under its own AGENTS.md and skills:
  4. Plausible snippet, production only, script URL from NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL,
     plus the "{goal}" event (templates/engaged.tsx).
  5. Real-user Core Web Vitals (@vercel/speed-insights on Vercel).
  6. IndexNow key file: public/{key}.txt containing exactly: {key}
  7. IndexNow on deploy: templates/indexnow.yml + templates/indexnow.mjs + an
     indexnow.config.json (shape: templates/indexnow.config.json) carrying key {key}.
     The key is public, so no repository secret is needed.
  8. A privacy statement that says exactly what runs.
  9. One AGENTS.md line: analytics and the privacy statement change together; the key
     file and the workflow are not removed.

Then:
  10. uv run .cline/skills/web-measure/site_ops.py check --site {domain}
  11. uv run .cline/skills/web-measure/site_ops.py submit-sitemap --site {domain}
  12. uv run .cline/skills/web-measure/site_ops.py pull --site {domain} --since <launch date>
  13. bash .cline/skills/web-measure/install-schedule.sh install {domain}
"""


def cmd_init(args, root: Path) -> int:
    slug = args.slug or spec_slug(root)
    if not slug:
        sys.exit("error: no slug: pass --slug or add slug: to company.md")
    domain = args.domain.lower().removeprefix("https://").removeprefix("http://") \
        .removeprefix("www.").rstrip("/")
    d = root / "research" / slug / "site-ops" / domain
    existing = read_json(d / "site.json", {}) or {}
    key = existing.get("indexnow_key") or secrets.token_hex(16)
    origin = args.origin or f"https://{domain}"
    site = {
        "domain": domain,
        "origin": origin,
        "sitemap": existing.get("sitemap") or f"{origin}/sitemap.xml",
        "gsc_property": args.gsc_property or existing.get("gsc_property")
        or f"sc-domain:{domain}",
        "bing_site_url": existing.get("bing_site_url") or f"{origin}/",
        "plausible_site_id": existing.get("plausible_site_id") or domain,
        "engaged_goal": existing.get("engaged_goal") or ENGAGED_GOAL,
        "indexnow_key": key,
        "repo": str(args.repo) if args.repo else existing.get("repo"),
        "inspect_per_day": existing.get("inspect_per_day") or 200,
        "launched": args.launched or existing.get("launched"),
    }
    write_json(d / "site.json", site)
    for sub in ("data", "inbox", "reports", "work"):
        (d / sub).mkdir(parents=True, exist_ok=True)
    print(f"wrote {d.relative_to(root)}/site.json"
          f"{' (kept the existing IndexNow key)' if existing.get('indexnow_key') else ''}\n")
    print(CHECKLIST.format(domain=domain, gsc=site["gsc_property"], key=key,
                           goal=site["engaged_goal"], repo=site["repo"] or "<repo>"))
    return 0


# --- API clients ----------------------------------------------------------------------

def gsc_session():
    """An authorised requests session for Search Console, or None with the reason."""
    path = os.environ.get("GSC_SERVICE_ACCOUNT_FILE")
    if not path:
        return None, "GSC_SERVICE_ACCOUNT_FILE not set"
    p = Path(path).expanduser()
    if not p.exists():
        return None, f"GSC_SERVICE_ACCOUNT_FILE does not exist: {p}"
    from google.auth.transport.requests import AuthorizedSession
    from google.oauth2 import service_account
    creds = service_account.Credentials.from_service_account_file(str(p), scopes=[GSC_SCOPE])
    return AuthorizedSession(creds), None


def gsc_site(site: dict) -> str:
    return urllib.parse.quote(site["gsc_property"], safe="")


def bing_get(method: str, key: str, **params) -> list | dict:
    r = httpx.get(f"{BING_API}/{method}", params={"apikey": key, **params}, timeout=60,
                  headers={"User-Agent": UA})
    r.raise_for_status()
    return r.json().get("d")


def bing_date(v) -> str | None:
    """Bing returns WCF dates: "/Date(1730073600000)/" or with an offset suffix."""
    m = re.search(r"/Date\((-?\d+)", str(v or ""))
    if not m:
        return None
    return dt.datetime.fromtimestamp(int(m.group(1)) / 1000, dt.timezone.utc).date().isoformat()


def plausible_query(key: str, site_id: str, body: dict) -> list[dict]:
    r = httpx.post(PLAUSIBLE_API, json={"site_id": site_id, **body}, timeout=60,
                   headers={"Authorization": f"Bearer {key}"})
    if r.status_code >= 400:
        raise RuntimeError(f"plausible {r.status_code}: {r.text[:300]}")
    metrics = body["metrics"]
    rows = []
    for res in r.json().get("results") or []:
        row = dict(zip(metrics, res.get("metrics") or []))
        dims = res.get("dimensions") or []
        if dims:
            row["label"] = dims[0] if len(dims) == 1 else dims
        rows.append(row)
    return rows


def fetch_sitemap_urls(url: str, depth: int = 0) -> dict[str, str | None]:
    """Every <loc> with its <lastmod>, following one level of sitemap index."""
    r = httpx.get(url, timeout=60, follow_redirects=True, headers={"User-Agent": UA})
    r.raise_for_status()
    tree = ET.fromstring(r.content)
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    out: dict[str, str | None] = {}
    if tree.tag.endswith("sitemapindex") and depth == 0:
        for loc in tree.findall("s:sitemap/s:loc", ns):
            out.update(fetch_sitemap_urls(loc.text.strip(), depth + 1))
        return out
    for u in tree.findall("s:url", ns):
        loc = u.find("s:loc", ns)
        lm = u.find("s:lastmod", ns)
        if loc is not None and loc.text:
            out[loc.text.strip()] = lm.text.strip() if lm is not None and lm.text else None
    return out


# --- check ----------------------------------------------------------------------------

def cmd_check(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    site = load_site(d)
    origin = site["origin"]
    results: list[tuple[str, bool, str]] = []

    def get(url):
        return httpx.get(url, timeout=30, follow_redirects=True, headers={"User-Agent": UA})

    try:
        r = get(f"{origin}/robots.txt")
        ok = r.status_code == 200 and not re.search(r"^Disallow:\s*/\s*$", r.text, re.M)
        results.append(("robots.txt serves and does not block all", ok, f"HTTP {r.status_code}"))
    except Exception as e:
        results.append(("robots.txt serves and does not block all", False, str(e)))
    try:
        urls = fetch_sitemap_urls(site["sitemap"])
        results.append(("sitemap parses", bool(urls), f"{len(urls)} URLs"))
    except Exception as e:
        results.append(("sitemap parses", False, str(e)))
    try:
        r = get(f"{origin}/{site['indexnow_key']}.txt")
        ok = r.status_code == 200 and r.text.strip() == site["indexnow_key"]
        results.append(("IndexNow key file", ok, f"HTTP {r.status_code}"))
    except Exception as e:
        results.append(("IndexNow key file", False, str(e)))
    try:
        html = get(origin).text
        ok = "plausible" in html and ("pa-" in html or "script.js" in html)
        results.append(("Plausible snippet in served HTML", ok,
                        "found" if ok else "no plausible script in the initial HTML"))
    except Exception as e:
        results.append(("Plausible snippet in served HTML", False, str(e)))

    pkey = os.environ.get("PLAUSIBLE_API_KEY")
    if not pkey:
        results.append(("Plausible Stats API", False, "PLAUSIBLE_API_KEY not set"))
    else:
        try:
            rows = plausible_query(pkey, site["plausible_site_id"],
                                   {"metrics": ["visitors"], "date_range": "7d"})
            results.append(("Plausible Stats API", True,
                            f"{rows[0].get('visitors', 0) if rows else 0} visitors in 7d"))
        except Exception as e:
            results.append(("Plausible Stats API", False, str(e)[:200]))

    sess, why = gsc_session()
    if not sess:
        results.append(("Search Console access", False, why))
    else:
        try:
            r = sess.get(f"{GSC_API}/sites")
            r.raise_for_status()
            entries = {s["siteUrl"]: s["permissionLevel"] for s in r.json().get("siteEntry", [])}
            level = entries.get(site["gsc_property"])
            results.append(("Search Console access", bool(level) and level != "siteUnverifiedUser",
                            level or f"not a user on {site['gsc_property']}; "
                            f"visible: {', '.join(entries) or 'none'}"))
            r = sess.get(f"{GSC_API}/sites/{gsc_site(site)}/sitemaps")
            subs = [s["path"] for s in r.json().get("sitemap", [])] if r.ok else []
            results.append(("sitemap submitted to Google", site["sitemap"] in subs,
                            "submitted" if site["sitemap"] in subs
                            else "run submit-sitemap"))
        except Exception as e:
            results.append(("Search Console access", False, str(e)[:200]))

    bkey = os.environ.get("BING_WEBMASTER_API_KEY")
    if not bkey:
        results.append(("Bing Webmaster API", False, "BING_WEBMASTER_API_KEY not set"))
    else:
        try:
            sites = bing_get("GetUserSites", bkey) or []
            urls = {s.get("Url"): s.get("IsVerified") for s in sites}
            want = site["bing_site_url"]
            results.append(("Bing Webmaster API", bool(urls.get(want)),
                            "verified" if urls.get(want) else
                            f"{want} not verified; listed: {', '.join(map(str, urls)) or 'none'}"))
        except Exception as e:
            results.append(("Bing Webmaster API", False, redact(str(e))[:200]))

    for name, ok, detail in results:
        print(f"{'PASS' if ok else 'FAIL'}  {name}: {detail}")
    failed = sum(1 for _, ok, _ in results if not ok)
    print(f"\n{len(results) - failed}/{len(results)} pass")
    return 1 if failed else 0


# --- pull -----------------------------------------------------------------------------

def pull_sitemap(d: Path, site: dict) -> None:
    urls = fetch_sitemap_urls(site["sitemap"])
    write_json(d / "data" / "sitemap" / f"{today().isoformat()}.json", urls)
    log(d, f"sitemap: {len(urls)} URLs")


def latest_sitemap(d: Path) -> dict[str, str | None]:
    files = sorted((d / "data" / "sitemap").glob("*.json"))
    return read_json(files[-1], {}) if files else {}


def pull_gsc(d: Path, site: dict, since: dt.date | None) -> None:
    sess, why = gsc_session()
    if not sess:
        log(d, f"SKIP gsc: {why}")
        return
    end = today() - dt.timedelta(days=GSC_LAG_DAYS)
    out = d / "data" / "gsc"
    have = {p.stem for p in out.glob("*.json")}
    # Resume after the newest file (back-filling any missed days), re-pulling the
    # recent days where late data still lands; a first run takes 28 days.
    if since:
        start = since
    elif have:
        start = min(dt.date.fromisoformat(max(have)) + dt.timedelta(days=1),
                    end - dt.timedelta(days=GSC_REFRESH_DAYS))
    else:
        start = end - dt.timedelta(days=27)
    n = 0
    day = start
    while day <= end:
        iso = day.isoformat()
        if iso in have and day < end - dt.timedelta(days=GSC_REFRESH_DAYS):
            day += dt.timedelta(days=1)
            continue
        rows, start_row = [], 0
        while True:
            body = {"startDate": iso, "endDate": iso, "dimensions": ["query", "page"],
                    "rowLimit": 25000, "startRow": start_row, "dataState": "all"}
            r = sess.post(f"{GSC_API}/sites/{gsc_site(site)}/searchAnalytics/query", json=body)
            if r.status_code >= 400:
                log(d, f"gsc ERROR {iso}: {r.status_code} {r.text[:200]}")
                return
            batch = r.json().get("rows", [])
            rows += [{"query": x["keys"][0], "page": x["keys"][1], "clicks": x["clicks"],
                      "impressions": x["impressions"], "position": round(x["position"], 2)}
                     for x in batch]
            if len(batch) < 25000:
                break
            start_row += 25000
        # Totals by page alone keep anonymised queries, which the query x page rows drop.
        r = sess.post(f"{GSC_API}/sites/{gsc_site(site)}/searchAnalytics/query",
                      json={"startDate": iso, "endDate": iso, "dimensions": [],
                            "dataState": "all"})
        tot = (r.json().get("rows") or [{}])[0] if r.ok else {}
        write_json(out / f"{iso}.json", {
            "date": iso, "rows": rows,
            "totals": {"clicks": tot.get("clicks", 0), "impressions": tot.get("impressions", 0),
                       "position": round(tot.get("position", 0) or 0, 2)}})
        n += 1
        day += dt.timedelta(days=1)
    log(d, f"gsc: {n} day(s) written through {end}")


def pull_inspect(d: Path, site: dict) -> None:
    sess, why = gsc_session()
    if not sess:
        log(d, f"SKIP inspect: {why}")
        return
    state_path = d / "work" / "inspect-state.json"
    state: dict = read_json(state_path, {}) or {}
    urls = list(latest_sitemap(d))
    if not urls:
        log(d, "SKIP inspect: no sitemap snapshot yet")
        return
    # New URLs first, then the longest unchecked.
    urls.sort(key=lambda u: state.get(u, {}).get("checked", ""))
    budget = int(site.get("inspect_per_day") or 200)
    live = set(urls)
    out = d / "data" / "inspect" / f"{today().isoformat()}.json"
    results: dict = read_json(out, {}) or {}

    def save() -> None:
        # Forget URLs that left the sitemap, so coverage counts track the live site.
        write_json(state_path, {u: v for u, v in state.items() if u in live})
        write_json(out, results)

    # One call takes about six seconds, so calls run in parallel, well inside the
    # 600-a-minute quota, and progress is saved as it goes: a stopped run keeps its work.
    def inspect(u: str):
        try:
            return u, sess.post(GSC_INSPECT, json={"inspectionUrl": u, "siteUrl": site["gsc_property"]})
        except Exception as e:
            return u, e

    n = 0
    with ThreadPoolExecutor(max_workers=INSPECT_WORKERS) as pool:
        for u, r in pool.map(inspect, urls[:budget]):
            if isinstance(r, Exception):
                log(d, f"inspect ERROR {u}: {str(r)[:160]}")
                continue
            if r.status_code == 429:
                log(d, "inspect: quota reached")
                pool.shutdown(cancel_futures=True)
                break
            if r.status_code >= 400:
                log(d, f"inspect ERROR {u}: {r.status_code} {r.text[:160]}")
                continue
            ix = r.json().get("inspectionResult", {}).get("indexStatusResult", {})
            rec = {"checked": today().isoformat(), "verdict": ix.get("verdict"),
                   "coverage": ix.get("coverageState"), "last_crawl": ix.get("lastCrawlTime"),
                   "fetch": ix.get("pageFetchState"), "google_canonical": ix.get("googleCanonical")}
            state[u] = rec
            results[u] = rec
            n += 1
            if n % 25 == 0:
                save()
                log(d, f"inspect: {n} of {min(budget, len(urls))} checked")
    state = {u: v for u, v in state.items() if u in live}
    save()
    log(d, f"inspect: {n} URL(s) checked, {len(state)} tracked")


def pull_bing(d: Path, site: dict) -> None:
    key = os.environ.get("BING_WEBMASTER_API_KEY")
    if not key:
        log(d, "SKIP bing: BING_WEBMASTER_API_KEY not set")
        return
    su = site["bing_site_url"]
    data = {}
    try:
        data["traffic"] = [{"date": bing_date(x.get("Date")), "clicks": x.get("Clicks"),
                            "impressions": x.get("Impressions")}
                           for x in bing_get("GetRankAndTrafficStats", key, siteUrl=su) or []]
        for method, name in (("GetQueryStats", "queries"), ("GetPageStats", "pages")):
            data[name] = [{"date": bing_date(x.get("Date")), "key": x.get("Query"),
                           "clicks": x.get("Clicks"), "impressions": x.get("Impressions"),
                           "position": x.get("AvgImpressionPosition")}
                          for x in bing_get(method, key, siteUrl=su) or []]
        data["crawl_issues"] = [{"url": x.get("Url"), "http": x.get("HttpCode"),
                                 "issues": x.get("Issues")}
                                for x in bing_get("GetCrawlIssues", key, siteUrl=su) or []]
    except Exception as e:
        log(d, f"bing ERROR: {str(e)[:200]}")
        return
    write_json(d / "data" / "bing" / f"{today().isoformat()}.json", data)
    log(d, f"bing: {len(data['queries'])} query rows, {len(data['crawl_issues'])} crawl issues")


AI_CHANNEL = ["is", "visit:channel", ["AI Assistants"]]


def plausible_block(key: str, sid: str, rng: list[str], goal: str) -> dict:
    """Visitor number and quality for one date range: totals, the visit breakdowns
    (the UTM two are what social-ops reads to credit a post), scroll depth by page,
    and engaged visitors by channel."""
    q = lambda body: plausible_query(key, sid, {"date_range": rng, **body})
    block = {"range": rng, "totals": (q({"metrics": VISIT_METRICS}) or [{}])[0]}
    for dim in ("visit:channel", "visit:source", "visit:entry_page", "visit:country_name",
                "visit:utm_source", "visit:utm_campaign"):
        # Plausible refuses views_per_visit beside any non-time dimension, so it is derived
        # here, and refuses pageviews beside entry_page, where it is left out.
        drop = {"views_per_visit"} | ({"pageviews"} if dim == "visit:entry_page" else set())
        rows = q({"metrics": [m for m in VISIT_METRICS if m not in drop],
                  "dimensions": [dim], "order_by": [["visitors", "desc"]],
                  "pagination": {"limit": 50}})
        for r in rows:
            r["views_per_visit"] = round(r["pageviews"] / r["visits"], 2) \
                if r.get("visits") and "pageviews" in r else None
        block[dim.split(":")[1]] = rows
    try:
        block["scroll_by_page"] = q({"metrics": ["visitors", "pageviews", "scroll_depth"],
                                     "dimensions": ["event:page"],
                                     "order_by": [["visitors", "desc"]],
                                     "pagination": {"limit": 50}})
    except RuntimeError as e:
        block["scroll_by_page"] = {"error": str(e)[:200]}
    try:
        gf = [["is", "event:goal", [goal]]]
        block["engaged"] = (q({"metrics": ["visitors"], "filters": gf}) or [{}])[0]
        block["engaged_by_channel"] = q({"metrics": ["visitors"], "filters": gf,
                                         "dimensions": ["visit:channel"]})
    except RuntimeError as e:
        block["engaged"] = {"error": f"goal '{goal}' query rejected: {str(e)[:160]}"}
    return block


def plausible_ai_30d(key: str, sid: str, end: str) -> dict:
    """The AI Assistants channel over 30 days. geo-audit's Plausible layer reads this
    block instead of calling the API, so the number is computed once."""
    start = (dt.date.fromisoformat(end) - dt.timedelta(days=29)).isoformat()
    q = lambda body: plausible_query(key, sid, {"date_range": [start, end],
                                                "filters": [AI_CHANNEL], **body})
    m = ["visitors", "visits", "pageviews", "bounce_rate", "visit_duration"]
    return {"range": [start, end], "filter_mode": "channel:AI Assistants",
            "totals": (q({"metrics": m}) or [{}])[0],
            "by_source": q({"metrics": m, "dimensions": ["visit:source"],
                            "order_by": [["visitors", "desc"]], "pagination": {"limit": 10}}),
            "top_entry_pages": q({"metrics": [x for x in m if x != "pageviews"],
                                  "dimensions": ["visit:entry_page"],
                                  "order_by": [["visitors", "desc"]],
                                  "pagination": {"limit": 10}})}


def plausible_signups_30d(key: str, sid: str, end: str, goal: str) -> dict:
    """Signups (the site's `signup_goal` conversions) over 30 days, by source and by
    utm_campaign, beside each row's visitors, so the report can give a conversion rate."""
    start = (dt.date.fromisoformat(end) - dt.timedelta(days=29)).isoformat()
    q = lambda body: plausible_query(key, sid, {"date_range": [start, end], **body})
    gf = [["is", "event:goal", [goal]]]
    out: dict = {"range": [start, end], "goal": goal,
                 "signups": (q({"metrics": ["visitors"], "filters": gf}) or [{}])[0].get("visitors")}
    for dim in ("visit:source", "visit:utm_campaign"):
        page = {"dimensions": [dim], "order_by": [["visitors", "desc"]], "pagination": {"limit": 50}}
        visits = {r["label"]: r.get("visitors") for r in q({"metrics": ["visitors"], **page})}
        signs = {r["label"]: r.get("visitors") for r in q({"metrics": ["visitors"], "filters": gf, **page})}
        out["by_" + dim.split(":")[1]] = [{"label": k, "visitors": visits.get(k), "signups": signs.get(k, 0)}
                                         for k in sorted(set(visits) | set(signs),
                                                         key=lambda k: -(signs.get(k) or 0))]
    return out


def signups_or_error(key: str, sid: str, end: str, goal: str) -> dict:
    """The signups block, or why it is missing. A goal not yet set up in Plausible (the API
    answers 400) costs only this block: the day's visitors and sources are still written."""
    try:
        return plausible_signups_30d(key, sid, end, goal)
    except Exception as e:
        return {"goal": goal, "error": str(e)[:200]}


def conversion_rows(rows: list[dict]) -> list[dict]:
    """Pure: signups over visitors per row. A row with visits and no signups is 0%; a row
    with signups and no visit figure is named, with no rate."""
    out = []
    for r in rows:
        v, n = r.get("visitors"), r.get("signups") or 0
        out.append({"label": r.get("label"), "visitors": v, "signups": n,
                    "rate_pct": round(100 * n / v, 1) if v else None,
                    **({} if v else {"note": "no visit data"})})
    return out


def pull_plausible(d: Path, site: dict, since: dt.date | None) -> None:
    key = os.environ.get("PLAUSIBLE_API_KEY")
    if not key:
        log(d, "SKIP plausible: PLAUSIBLE_API_KEY not set")
        return
    sid, goal = site["plausible_site_id"], site.get("engaged_goal") or ENGAGED_GOAL
    signup = site.get("signup_goal")
    if not signup:
        log(d, "SKIP plausible signups: no signup_goal in site.json")
    out = d / "data" / "plausible"
    have = {p.stem for p in out.glob("*.json")}
    end = today() - dt.timedelta(days=1)  # yesterday is the last complete day
    if since:
        start = since
    elif have:  # resume after the newest file, back-filling missed days
        start = dt.date.fromisoformat(max(have)) + dt.timedelta(days=1)
    else:
        start = end - dt.timedelta(days=6)
    day, n = start, 0
    while day <= end:
        iso = day.isoformat()
        try:
            week = [(day - dt.timedelta(days=6)).isoformat(), iso]
            write_json(out / f"{iso}.json", {
                "date": iso,
                "day": plausible_block(key, sid, [iso, iso], goal),
                "week": plausible_block(key, sid, week, goal),
                "ai_30d": plausible_ai_30d(key, sid, iso),
                **({"signups_30d": signups_or_error(key, sid, iso, signup)} if signup else {}),
            })
            n += 1
        except Exception as e:
            log(d, f"plausible ERROR {iso}: {str(e)[:200]}")
            return
        day += dt.timedelta(days=1)
    log(d, f"plausible: {n} day(s) written through {end}")


def cmd_pull(args, root: Path) -> int:
    dirs = [resolve_site(root, args.site)] if args.site or len(site_dirs(root)) <= 1 \
        else site_dirs(root)
    since = dt.date.fromisoformat(args.since) if args.since else None
    for d in dirs:
        site = load_site(d)
        wanted = args.source or SOURCES
        for src in SOURCES:  # fixed order: inspect reads the sitemap snapshot
            if src not in wanted:
                continue
            try:
                {"sitemap": lambda: pull_sitemap(d, site),
                 "gsc": lambda: pull_gsc(d, site, since),
                 "inspect": lambda: pull_inspect(d, site),
                 "bing": lambda: pull_bing(d, site),
                 "plausible": lambda: pull_plausible(d, site, since)}[src]()
            except Exception as e:  # one source failing never stops the others
                log(d, f"{src} ERROR: {type(e).__name__}: {str(e)[:200]}")
    if args.publish:
        out = publish_data(root, dirs, args.branch, args.remote)
        for d in dirs:
            log(d, f"publish: {out}")
    return 0


# --- publish (the server's daily timer) ------------------------------------------------

PUBLISH_TRIES = 3


def bot_identity() -> dict:
    """The box's deploy user has no git identity; the team runtime sets its own the same way (git.ts).
    MKT_AGENTS_GIT_EMAIL, read after main() loads .env, gives an email the git host links to the repo
    owner: Vercel blocks a deployment whose commit author it cannot match to an account."""
    email = os.environ.get("MKT_AGENTS_GIT_EMAIL") or "site-ops@mkt-agents.local"
    return {"GIT_AUTHOR_NAME": "mkt-agents site-ops", "GIT_AUTHOR_EMAIL": email,
            "GIT_COMMITTER_NAME": "mkt-agents site-ops", "GIT_COMMITTER_EMAIL": email}


def publish_data(root: Path, dirs: list[Path], branch: str, remote: str) -> str:
    """Commit every new or changed file under each site's data/ onto `branch` and push it.

    Built the way gtm.py's pipeline publish and control-panel/team/git.ts build commits: git
    plumbing against a private temporary index parented on the remote branch, so HEAD, the
    working tree and the shared index never move (control-panel invariant 6; never `git checkout`
    in a company's tree). Only data/ paths are added and none is deleted, so the commit cannot
    touch anything a person or the team wrote. The push is a plain fast-forward: when the branch
    moved meanwhile it is refused, and the commit is rebuilt on the new tip, up to PUBLISH_TRIES.
    """
    def g(*a: str, env: dict | None = None, inp: bytes | None = None, ok: bool = False):
        r = subprocess.run(["git", "-C", str(root), *a], capture_output=True, input=inp, env=env)
        if r.returncode != 0 and not ok:
            sys.exit(f"error: git {' '.join(a)}: {r.stderr.decode().strip()[:300]}")
        return r if ok else r.stdout.decode().strip()

    files = sorted(f for d in dirs for f in (d / "data").rglob("*")
                   if f.is_file() and not f.name.startswith("."))
    if not files:
        return "nothing to publish"
    blobs = [(str(f.relative_to(root)), g("hash-object", "-w", str(f))) for f in files]
    ref = f"{remote}/{branch}"
    for attempt in range(1, PUBLISH_TRIES + 1):
        g("fetch", "--quiet", remote, branch)
        base = g("rev-parse", "--verify", f"{ref}^{{commit}}")
        with tempfile.TemporaryDirectory() as td:
            env = {**os.environ, "GIT_INDEX_FILE": str(Path(td) / "index")}
            g("read-tree", base, env=env)
            for rel, blob in blobs:
                g("update-index", "--add", "--cacheinfo", f"100644,{blob},{rel}", env=env)
            tree = g("write-tree", env=env)
        if tree == g("rev-parse", f"{base}^{{tree}}"):
            return "unchanged"
        changed = len(g("diff-tree", "-r", "--name-only", base, tree).splitlines())
        sha = g("commit-tree", tree, "-p", base, "-m",
                f"site-ops data {today().isoformat()} (site_ops pull, deterministic)\n\n"
                f"{changed} file(s) under {', '.join(str(d.relative_to(root)) for d in dirs)}/data.",
                env={**bot_identity(), **os.environ})
        if g("push", "--quiet", remote, f"{sha}:refs/heads/{branch}", ok=True).returncode == 0:
            return f"{sha[:10]} on {branch}, {changed} file(s)"
        print(f"publish: {branch} moved, rebuilding ({attempt}/{PUBLISH_TRIES})", file=sys.stderr)
    sys.exit(f"error: could not push to {ref} after {PUBLISH_TRIES} tries")


# --- report ---------------------------------------------------------------------------

def gsc_window(d: Path, start: dt.date, end: dt.date) -> dict:
    """Aggregate GSC rows over [start, end]: totals, by query, by page."""
    tot = {"clicks": 0, "impressions": 0}
    q: dict[str, dict] = {}
    p: dict[str, dict] = {}
    days = 0
    for f in sorted((d / "data" / "gsc").glob("*.json")):
        if not (start.isoformat() <= f.stem <= end.isoformat()):
            continue
        days += 1
        data = read_json(f, {})
        for k in tot:
            tot[k] += data.get("totals", {}).get(k, 0)
        for r in data.get("rows", []):
            for bucket, key in ((q, r["query"]), (p, r["page"])):
                b = bucket.setdefault(key, {"clicks": 0, "impressions": 0, "pos_w": 0.0})
                b["clicks"] += r["clicks"]
                b["impressions"] += r["impressions"]
                b["pos_w"] += r["position"] * r["impressions"]
    for bucket in (q, p):
        for b in bucket.values():
            b["position"] = round(b.pop("pos_w") / b["impressions"], 1) if b["impressions"] else None
    return {"days": days, "totals": tot, "queries": q, "pages": p}


def pct(a, b) -> str:
    if not b:
        return "n/a" if not a else "new"
    return f"{(a - b) / b * 100:+.0f}%"


def short(url: str, origin: str) -> str:
    return url.removeprefix(origin) or "/"


def build_report(d: Path, site: dict, weeks: int) -> dict:
    origin = site["origin"]
    rep: dict = {"site": site["domain"], "generated": today().isoformat()}

    # Visitors: the latest Plausible file's rolling week against the file 7*weeks earlier.
    pfiles = sorted((d / "data" / "plausible").glob("*.json"))
    if pfiles:
        cur = read_json(pfiles[-1], {})
        prev_date = (dt.date.fromisoformat(cur["date"]) - dt.timedelta(days=7 * weeks)).isoformat()
        prev = read_json(d / "data" / "plausible" / f"{prev_date}.json", {}) or {}
        cw, pw = cur.get("week", {}), prev.get("week", {})
        ct, pt = cw.get("totals", {}), pw.get("totals", {})
        eng_c = (cw.get("engaged") or {}).get("visitors")
        eng_p = (pw.get("engaged") or {}).get("visitors")
        share = lambda e, t: round(e / t * 100, 1) if e is not None and t else None
        prev_ch = {r["label"]: r for r in pw.get("channel", [])}
        eng_ch = {r["label"]: r.get("visitors", 0) for r in cw.get("engaged_by_channel", []) or []}
        rep["visitors"] = {
            "window": cw.get("range"), "compared_with": pw.get("range"),
            "unique_visitors": ct.get("visitors"), "change": pct(ct.get("visitors", 0),
                                                                  pt.get("visitors", 0)),
            "bounce_rate": ct.get("bounce_rate"), "visit_duration_s": ct.get("visit_duration"),
            "views_per_visit": ct.get("views_per_visit"),
            "engaged_share_pct": share(eng_c, ct.get("visitors")),
            "engaged_share_prev_pct": share(eng_p, pt.get("visitors")),
            "by_channel": [{"channel": r["label"], "visitors": r.get("visitors"),
                            "change": pct(r.get("visitors", 0),
                                          prev_ch.get(r["label"], {}).get("visitors", 0)),
                            "bounce_rate": r.get("bounce_rate"),
                            "engaged_share_pct": share(eng_ch.get(r["label"]), r.get("visitors"))}
                           for r in cw.get("channel", [])[:8]],
            "top_sources": [(r["label"], r.get("visitors")) for r in cw.get("source", [])[:8]],
            "top_countries": [(r["label"], r.get("visitors")) for r in cw.get("country_name", [])[:6]],
            "by_utm_campaign": [(r["label"], r.get("visitors"))
                                for r in cw.get("utm_campaign", []) or []][:8],
        }
        entries = [r for r in cw.get("entry_page", []) if (r.get("visits") or 0) >= 5]
        rep["entry_pages"] = {
            "high_bounce": [{"page": r["label"], "visits": r["visits"],
                             "bounce_rate": r.get("bounce_rate")}
                            for r in sorted(entries, key=lambda r: -(r.get("bounce_rate") or 0))[:6]
                            if (r.get("bounce_rate") or 0) >= 70],
            "most_engaging": [{"page": r["label"], "visits": r["visits"],
                               "views_per_visit": r.get("views_per_visit"),
                               "visit_duration_s": r.get("visit_duration")}
                              for r in sorted(entries,
                                              key=lambda r: -(r.get("visit_duration") or 0))[:6]],
        }
        sbp = cw.get("scroll_by_page")
        if isinstance(sbp, list):
            rep["scroll_depth"] = [{"page": r["label"], "visitors": r.get("visitors"),
                                    "scroll_depth": r.get("scroll_depth")} for r in sbp[:8]]
        ai = cur.get("ai_30d", {})
        rep["ai_referrals_30d"] = {"visitors": ai.get("totals", {}).get("visitors"),
                                   "by_source": [(r["label"], r.get("visitors"))
                                                 for r in ai.get("by_source", [])[:6]],
                                   "note": "lower bound: zero-click answers leave no referral"}
        su = cur.get("signups_30d")
        if su and su.get("error"):
            rep["signups_30d"] = (f"goal {su.get('goal')!r} could not be read ({su['error'][:120]}): "
                                  "add it in Plausible as a custom-event goal")
        elif su:
            rep["signups_30d"] = {"goal": su.get("goal"), "window": su.get("range"),
                                  "signups": su.get("signups"),
                                  "by_source": conversion_rows(su.get("by_source", []))[:10],
                                  "by_utm_campaign": conversion_rows(su.get("by_utm_campaign", []))[:10]}
        else:
            rep["signups_30d"] = ("no signup_goal in site.json: name the Plausible goal the "
                                  "signup form fires to count signups by source")
    else:
        rep["visitors"] = "no Plausible data yet"

    # Google search.
    gfiles = sorted((d / "data" / "gsc").glob("*.json"))
    if gfiles:
        end = dt.date.fromisoformat(gfiles[-1].stem)
        span = 7 * weeks
        cur = gsc_window(d, end - dt.timedelta(days=span - 1), end)
        prev = gsc_window(d, end - dt.timedelta(days=2 * span - 1), end - dt.timedelta(days=span))
        m28 = gsc_window(d, end - dt.timedelta(days=27), end)
        p28 = gsc_window(d, end - dt.timedelta(days=55), end - dt.timedelta(days=28))
        ct, pt = cur["totals"], prev["totals"]
        rep["google"] = {
            "window_end": end.isoformat(), "days": cur["days"],
            "clicks": ct["clicks"], "clicks_change": pct(ct["clicks"], pt["clicks"]),
            "impressions": ct["impressions"],
            "impressions_change": pct(ct["impressions"], pt["impressions"]),
            "top_queries": sorted(([k, v["clicks"], v["impressions"], v["position"]]
                                   for k, v in cur["queries"].items()),
                                  key=lambda r: (-r[1], -r[2]))[:10],
            "striking_distance": sorted(([k, v["impressions"], v["position"]]
                                         for k, v in m28["queries"].items()
                                         if v["position"] and 8 <= v["position"] <= 20
                                         and v["impressions"] >= 10),
                                        key=lambda r: -r[1])[:10],
            "low_ctr_pages": sorted(([short(k, origin), v["impressions"], v["clicks"],
                                      v["position"]]
                                     for k, v in m28["pages"].items()
                                     if v["impressions"] >= 100
                                     and v["clicks"] / v["impressions"] < 0.01),
                                    key=lambda r: -r[1])[:8],
            "decaying_pages": sorted(([short(k, origin), p28["pages"][k]["clicks"],
                                       m28["pages"].get(k, {}).get("clicks", 0)]
                                      for k in p28["pages"]
                                      if p28["pages"][k]["clicks"] >= 10
                                      and m28["pages"].get(k, {}).get("clicks", 0)
                                      < 0.7 * p28["pages"][k]["clicks"]),
                                     key=lambda r: r[2] - r[1])[:8],
        }
    else:
        rep["google"] = "no Search Console data yet"

    # Index coverage, from the rolling URL Inspection state.
    state = read_json(d / "work" / "inspect-state.json", {}) or {}
    sitemap = latest_sitemap(d)
    if state:
        cov: dict[str, int] = {}
        for v in state.values():
            cov[v.get("coverage") or "unknown"] = cov.get(v.get("coverage") or "unknown", 0) + 1
        rep["coverage"] = {
            "sitemap_urls": len(sitemap), "inspected": len(state),
            "indexed": sum(1 for v in state.values() if v.get("verdict") == "PASS"),
            "by_state": dict(sorted(cov.items(), key=lambda kv: -kv[1])),
            "not_indexed_sample": [[short(u, origin), v.get("coverage")]
                                   for u, v in state.items() if v.get("verdict") != "PASS"][:12],
        }
    else:
        rep["coverage"] = f"no inspections yet ({len(sitemap)} URLs in sitemap)"

    # Bing: the latest snapshot.
    bfiles = sorted((d / "data" / "bing").glob("*.json"))
    if bfiles:
        b = read_json(bfiles[-1], {})
        traffic = sorted((t for t in b.get("traffic", []) if t.get("date")),
                         key=lambda t: t["date"])
        last7 = traffic[-7:]
        prev7 = traffic[-14:-7]
        s = lambda rows, k: sum(r.get(k) or 0 for r in rows)
        rep["bing"] = {
            "snapshot": bfiles[-1].stem,
            "clicks_7d": s(last7, "clicks"), "clicks_change": pct(s(last7, "clicks"),
                                                                  s(prev7, "clicks")),
            "impressions_7d": s(last7, "impressions"),
            "top_queries": sorted(([r["key"], r.get("clicks"), r.get("impressions")]
                                   for r in b.get("queries", [])),
                                  key=lambda r: (-(r[1] or 0), -(r[2] or 0)))[:8],
            "crawl_issues": len(b.get("crawl_issues", [])),
            "crawl_issue_sample": [[short(c["url"] or "", origin), c.get("http")]
                                   for c in b.get("crawl_issues", [])[:6]],
        }
    else:
        rep["bing"] = "no Bing data yet"

    # Manual AI-report exports dropped in inbox/.
    inbox = []
    for f in sorted((d / "inbox").glob("*.csv"))[-4:]:
        with open(f, newline="", encoding="utf-8-sig") as fh:
            rows = list(csv.reader(fh))
        inbox.append({"file": f.name, "rows": len(rows) - 1, "header": rows[0] if rows else [],
                      "head": rows[1:6]})
    rep["ai_report_exports"] = inbox or "none in inbox/ (Bing AI Performance and GSC "\
        "generative AI reports have no API; export them by hand)"
    return rep


def print_report(rep: dict) -> None:
    def kv(title, obj):
        print(f"\n## {title}")
        if isinstance(obj, str):
            print(obj)
            return
        for k, v in obj.items():
            if isinstance(v, list):
                print(f"{k}:")
                for row in v:
                    print(f"  {row}")
            else:
                print(f"{k}: {v}")
    print(f"# site-ops report: {rep['site']} ({rep['generated']})")
    for key, title in (("visitors", "Unique visitors and quality (Plausible, rolling week)"),
                       ("entry_pages", "Entry pages"), ("scroll_depth", "Scroll depth by page"),
                       ("ai_referrals_30d", "AI-assistant referrals, 30 days"),
                       ("signups_30d", "Signups and conversion by source, 30 days"),
                       ("google", "Google search"), ("coverage", "Google index coverage"),
                       ("bing", "Bing"), ("ai_report_exports", "AI report exports (inbox)")):
        if key in rep:
            v = rep[key]
            kv(title, {key: v} if isinstance(v, list) else v)


def cmd_report(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    rep = build_report(d, load_site(d), args.weeks)
    if args.json:
        print(json.dumps(rep, indent=1))
    else:
        print_report(rep)
    return 0


# --- submit-sitemap and indexnow ------------------------------------------------------

def cmd_submit_sitemap(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    site = load_site(d)
    sess, why = gsc_session()
    if not sess:
        sys.exit(f"error: {why}")
    feed = urllib.parse.quote(site["sitemap"], safe="")
    r = sess.put(f"{GSC_API}/sites/{gsc_site(site)}/sitemaps/{feed}")
    print(f"Google sitemap submit: HTTP {r.status_code} {r.text[:200]}")
    return 0 if r.ok else 1


def cmd_indexnow(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    site = load_site(d)
    urls = [u if u.startswith("http") else site["origin"] + u for u in args.urls]
    r = httpx.post(INDEXNOW_API, timeout=30, json={
        "host": site["domain"], "key": site["indexnow_key"],
        "keyLocation": f"{site['origin']}/{site['indexnow_key']}.txt", "urlList": urls})
    log(d, f"indexnow: {len(urls)} URL(s) -> HTTP {r.status_code}")
    return 0 if r.status_code in (200, 202) else 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("init")
    p.add_argument("--domain", required=True)
    p.add_argument("--repo", type=Path)
    p.add_argument("--slug")
    p.add_argument("--origin", help="canonical origin, default https://<domain>")
    p.add_argument("--gsc-property", help="default sc-domain:<domain>")
    p.add_argument("--launched", help="launch date, YYYY-MM-DD")
    for name in ("check", "report", "submit-sitemap"):
        p = sub.add_parser(name)
        p.add_argument("--site")
        if name == "report":
            p.add_argument("--weeks", type=int, default=1)
            p.add_argument("--json", action="store_true")
    p = sub.add_parser("pull")
    p.add_argument("--site")
    p.add_argument("--source", nargs="+", choices=SOURCES)
    p.add_argument("--since", help="back-fill from YYYY-MM-DD (re-pulls existing days)")
    p.add_argument("--publish", action="store_true",
                   help="commit new data files onto --branch and push (the server's daily timer)")
    p.add_argument("--branch", default="main", help="branch --publish commits to (default main)")
    p.add_argument("--remote", default="origin")
    p = sub.add_parser("indexnow")
    p.add_argument("--site")
    p.add_argument("urls", nargs="+")
    args = ap.parse_args()
    root = find_root()
    # Keys live in the repo-root .env. override=False so an exported shell variable wins.
    load_dotenv(root / ".env", override=False)
    return {"init": cmd_init, "check": cmd_check, "pull": cmd_pull, "report": cmd_report,
            "submit-sitemap": cmd_submit_sitemap, "indexnow": cmd_indexnow}[args.cmd](args, root)


if __name__ == "__main__":
    sys.exit(main())
