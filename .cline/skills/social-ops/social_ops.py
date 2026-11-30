#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "python-dotenv>=1.0"]
# ///
"""social-ops: draft, gate and record a site's social posts, through Buffer, at zero model-token cost.

Every call to Buffer and every feed fetch happens here. The model reads only the bounded
digest `report` prints. The one rule the script exists to keep: it creates Buffer posts
as DRAFTS and nothing else. A person schedules or publishes each one in Buffer, so
nothing reaches a social account without that person's yes. There is no flag to change
this; a publish mode would be a different tool.

  init    write research/<slug>/social-ops/<domain>/site.json from the Buffer account
  check   launch gate: key, channels connected, feeds parse, templates exist; exits 1
  draft   new feed entries -> post files in posts/, filled from the site's templates
  push    post files -> Buffer drafts, each gated by `gtm.py verify` and UTM-tagged
  run     draft, then push (what the daily job runs)
  pull    status, link and metrics for every post this site pushed, then `audience`
  audience  follower counts and 7-day channel totals per channel -> data/audience/<date>.json
  report  bounded digest for the model (--json for the raw numbers, --score for each post
          against its channel's median)

Usage:
  uv run .cline/skills/social-ops/social_ops.py init --domain example.org \\
      --channel site-linkedin=example-page --channel founder-x=founderhandle \\
      --feed https://example.org/blog/rss.xml=site-linkedin
  uv run .cline/skills/social-ops/social_ops.py check [--site example.org]
  uv run .cline/skills/social-ops/social_ops.py push [--site example.org] [--dry-run]
  uv run .cline/skills/social-ops/social_ops.py report [--site example.org] [--score]
  uv run .cline/skills/social-ops/social_ops.py report --selftest

Keys (repo-root .env):
  BUFFER_API_KEY   personal Buffer API key (Settings -> API). Without it, `draft` still
                   writes post files and `push`, `pull` and `check` stop with a notice.
  X_API_BEARER_TOKEN  app-only X key. `audience` reads the X channel's follower count with
                   it; without it the X row says `source: missing`. Buffer has no follower
                   field for any network (checked against its schema 2026-11-28).

LinkedIn follower counts come from a hand export: drop LinkedIn's follower CSV (page or
profile analytics) or a plain `date,channel,followers` CSV into
research/<slug>/social-ops/<domain>/inbox/. A week with no new file says `source: missing`;
last week's number is never carried forward.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from html import unescape
from pathlib import Path

import httpx
from dotenv import load_dotenv

BUFFER_API = "https://api.buffer.com"
X_API = "https://api.x.com/2"
# Scoring: a post younger than this, or seen by fewer people than min_reach, is not yet a
# result; a median over fewer posts than NORM_MIN is reported but is not a norm.
SCORE_MIN_AGE_H = 24
SCORE_WINDOW_D = 90
DEFAULT_MIN_REACH = 100
GROUP_MIN = 3
NORM_MIN = 5
UA = "social-ops/1.0 (+https://github.com/eusholli/mkt-agents)"
# Characters a network accepts in one post. X counts every link as 23, whatever its length.
LIMITS = {"twitter": 280, "linkedin": 3000, "bluesky": 300, "threads": 500, "mastodon": 500}
X_LINK_WEIGHT = 23
SERVICE_ALIASES = {"x": "twitter"}
URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
# The evidence tags `verify` asks for. A post file carries them so the gate can pass it;
# a reader never sees one (AGENTS.md rule 11), so `push` strips them from what it sends.
TAG_RE = re.compile(r" ?`?\[(?:(?:S|A)\d+(?:[,;\s]+(?:S|A)\d+)*|Inferred|Assumption)\]`?")
ATOM = "{http://www.w3.org/2005/Atom}"


# --- paths and config -----------------------------------------------------------------

def find_root() -> Path:
    """Walk up for a dir containing research/ or .git, else cwd. Copied from site_ops.py:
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


def site_dirs(root: Path) -> list[Path]:
    return sorted(p.parent for p in root.glob("research/*/social-ops/*/site.json"))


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


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, sort_keys=True) + "\n")


def read_json(path: Path, default=None):
    try:
        return json.loads(path.read_text())
    except Exception:
        return default


def log(d: Path, msg: str) -> None:
    line = f"{dt.datetime.now().isoformat(timespec='seconds')} {msg}"
    print(line, file=sys.stderr)
    (d / "work").mkdir(parents=True, exist_ok=True)
    with open(d / "work" / "run.log", "a") as f:
        f.write(line + "\n")


def load_state(d: Path) -> dict:
    """Which feed entries are drafted and which post files are in Buffer under which ids.
    Tracked, not in work/: an agent-team run pushes from a worktree that is deleted once the
    run lands, and only committed files survive it, so a record kept in an ignored file let
    the next run create the same Buffer drafts again. It holds feed entry ids and Buffer post
    ids, never a person. A site set up before the move still has work/state.json; it is read
    once and carried over on the next save."""
    st = read_json(d / "state.json", None)
    if st is None:
        st = read_json(d / "work" / "state.json", {}) or {}
    st.setdefault("seen", {})     # feed url -> entry ids already turned into posts
    st.setdefault("pushed", {})   # post file name -> {channel key: buffer post id}
    return st


def save_state(d: Path, st: dict) -> None:
    write_json(d / "state.json", st)


# --- Buffer ---------------------------------------------------------------------------

def buffer_key() -> str:
    key = (os.environ.get("BUFFER_API_KEY") or "").strip().strip('"')
    if not key:
        sys.exit("error: BUFFER_API_KEY not set in .env (Buffer -> Settings -> API)")
    if key.startswith("http"):
        sys.exit("error: BUFFER_API_KEY holds a URL, not a key; copy the key itself")
    return key


def gql(query: str, variables: dict | None = None) -> dict:
    r = httpx.post(BUFFER_API, json={"query": query, "variables": variables or {}},
                   headers={"Authorization": f"Bearer {buffer_key()}", "User-Agent": UA},
                   timeout=30)
    if r.status_code == 401:
        raise RuntimeError("Buffer rejected the key (401)")
    body = r.json()
    if body.get("errors"):
        raise RuntimeError("; ".join(e.get("message", "?") for e in body["errors"])[:300])
    return body["data"]


def buffer_channels(org: str) -> list[dict]:
    return gql("query($o: OrganizationId!){ channels(input:{organizationId:$o}){ id name "
               "displayName service type isDisconnected isLocked } }", {"o": org})["channels"]


def create_draft(channel_id: str, text: str, due: str | None) -> str:
    """The only write this script makes. saveToDraft is fixed to true."""
    inp = {"text": text, "channelId": channel_id, "schedulingType": "automatic",
           "mode": "customScheduled" if due else "addToQueue", "saveToDraft": True}
    if due:
        inp["dueAt"] = due
    res = gql("mutation($i: CreatePostInput!){ createPost(input:$i){ "
              "... on PostActionSuccess { post { id status } } "
              "... on MutationError { message } } }", {"i": inp})["createPost"]
    if "post" not in res:
        raise RuntimeError(res.get("message", "createPost failed"))
    if res["post"]["status"] != "draft":
        raise RuntimeError(f"Buffer returned status {res['post']['status']}, not draft")
    return res["post"]["id"]


# --- init and check -------------------------------------------------------------------

def cmd_init(args, root: Path) -> int:
    slug = args.slug or spec_slug(root)
    if not slug:
        sys.exit("error: no slug: pass --slug or add slug: to company.md")
    domain = args.domain.lower().removeprefix("https://").removeprefix("http://") \
        .removeprefix("www.").rstrip("/")
    d = root / "research" / slug / "social-ops" / domain
    site = read_json(d / "site.json", {}) or {}
    orgs = gql("query { account { organizations { id name } } }")["account"]["organizations"]
    if args.org:
        orgs = [o for o in orgs if args.org in (o["id"], o["name"])]
    if len(orgs) != 1:
        sys.exit("error: pass --org <id|name>: " + ", ".join(f"{o['name']} ({o['id']})"
                                                             for o in orgs))
    org = orgs[0]["id"]
    live = buffer_channels(org)
    channels = dict(site.get("channels") or {})
    for spec in args.channel or []:
        key, _, name = spec.partition("=")
        hit = [c for c in live if name in (c["name"], c["id"], c["displayName"])]
        if len(hit) != 1:
            sys.exit(f"error: no single Buffer channel named {name!r}")
        c = hit[0]
        channels[key] = {"id": c["id"], "service": c["service"], "type": c["type"],
                         "name": c["displayName"], "handle": c["name"],
                         "utm_source": "x" if c["service"] == "twitter" else c["service"]}
    feeds = site.get("feeds") or []
    for spec in args.feed or []:
        # No default channel list: a feed post written from a template is the site's voice,
        # and a personal profile only carries its owner's words, so each feed names its own.
        url, sep, keys = spec.rpartition("=")
        keys = [k for k in keys.split(",") if k]
        if not sep or not keys:
            sys.exit(f"error: --feed takes <url>=<channel key>[,<key>], e.g. {spec}=site-linkedin")
        bad = [k for k in keys if k not in channels]
        if bad:
            sys.exit(f"error: --feed names unknown channel key(s): {', '.join(bad)}")
        feeds = [f for f in feeds if f["url"] != url]
        feeds.append({"url": url, "template": "feed-post.md", "channels": keys, "limit": 3})
    site.update({"domain": domain, "origin": args.origin or site.get("origin")
                 or f"https://{domain}", "organization_id": org, "channels": channels,
                 "feeds": feeds})
    write_json(d / "site.json", site)
    for sub in ("posts", "templates", "data", "work"):
        (d / sub).mkdir(parents=True, exist_ok=True)
    tpl = d / "templates" / "feed-post.md"
    if feeds and not tpl.exists():
        tpl.write_text((Path(__file__).parent / "templates" / "feed-post.md").read_text())
    print(f"wrote {d.relative_to(root)}/site.json")
    print("Buffer channels in this organization (key=name to add one with --channel):")
    for c in live:
        mark = next((k for k, v in channels.items() if v["id"] == c["id"]), "")
        print(f"  {c['service']:<9} {c['type']:<8} {c['name']:<24} {'-> ' + mark if mark else ''}")
    return 0


def cmd_check(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    site = json.loads((d / "site.json").read_text())
    fails: list[str] = []
    try:
        live = {c["id"]: c for c in buffer_channels(site["organization_id"])}
        print("PASS buffer: key accepted")
        for key, ch in site.get("channels", {}).items():
            c = live.get(ch["id"])
            if not c:
                fails.append(f"channel {key}: not in the Buffer organization")
            elif c["isDisconnected"] or c["isLocked"]:
                fails.append(f"channel {key}: disconnected or locked; reconnect it in Buffer")
            else:
                print(f"PASS channel {key}: {c['service']} {c['type']} {c['displayName']}")
    except (RuntimeError, SystemExit, httpx.HTTPError) as e:
        fails.append(f"buffer: {e}")
    if not site.get("channels"):
        fails.append("no channels: run init with --channel key=<Buffer channel name>")
    for f in site.get("feeds", []):
        try:
            n = len(fetch_feed(f["url"]))
            print(f"PASS feed {f['url']}: {n} entries")
        except Exception as e:
            fails.append(f"feed {f['url']}: {str(e)[:160]}")
        if not (d / "templates" / f["template"]).exists():
            fails.append(f"feed {f['url']}: template templates/{f['template']} missing")
        for k in f.get("channels", []):
            if k not in site.get("channels", {}):
                fails.append(f"feed {f['url']}: unknown channel {k}")
    for msg in fails:
        print(f"FAIL {msg}")
    return 1 if fails else 0


# --- feeds and templates --------------------------------------------------------------

def strip_html(s: str) -> str:
    return re.sub(r"[ \t]+", " ", unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def fetch_feed(url: str) -> list[dict]:
    """RSS 2.0 or Atom, newest first as the feed orders them."""
    r = httpx.get(url, headers={"User-Agent": UA}, timeout=30, follow_redirects=True)
    r.raise_for_status()
    root = ET.fromstring(r.content)
    out = []
    for e in root.iter(f"{ATOM}entry"):
        link = next((l.get("href") for l in e.findall(f"{ATOM}link")
                     if l.get("rel") in (None, "alternate")), "")
        body = e.findtext(f"{ATOM}summary") or e.findtext(f"{ATOM}content") or ""
        out.append({"id": e.findtext(f"{ATOM}id") or link, "title": e.findtext(f"{ATOM}title") or "",
                    "link": link, "summary": strip_html(body),
                    "date": (e.findtext(f"{ATOM}updated") or "")[:10]})
    for i in root.iter("item"):
        link = i.findtext("link") or ""
        out.append({"id": i.findtext("guid") or link, "title": i.findtext("title") or "",
                    "link": link, "summary": strip_html(i.findtext("description") or ""),
                    "date": i.findtext("pubDate") or ""})
    return out


def split_front(text: str) -> tuple[dict, str]:
    """Flat YAML-ish frontmatter: key: value, lists as [a, b]. Enough for post files."""
    if not text.startswith("---\n"):
        return {}, text
    head, _, body = text[4:].partition("\n---\n")
    meta: dict = {}
    for line in head.splitlines():
        k, sep, v = line.partition(":")
        if not sep or line.startswith("#"):
            continue
        v = v.split(" #")[0].strip().strip('"')
        meta[k.strip()] = [x.strip().strip('"') for x in v[1:-1].split(",") if x.strip()] \
            if v.startswith("[") else v
    return meta, body


def sections(body: str) -> dict[str, str]:
    """`## <channel key or service>` -> text beneath it."""
    out, cur = {}, None
    for line in body.splitlines():
        m = re.match(r"^##\s+(\S+)\s*$", line)
        if m:
            cur = SERVICE_ALIASES.get(m.group(1).lower(), m.group(1).lower())
            out[cur] = []
        elif cur:
            out[cur].append(line)
    return {k: "\n".join(v).strip() for k, v in out.items()}


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:60] or "post"


def fill(tpl: str, entry: dict, summary_max: int) -> str:
    summ = entry["summary"]
    if len(summ) > summary_max:
        summ = summ[:summary_max].rsplit("\n", 1)[0].rsplit(" ", 1)[0] + " …"
    vals = {**entry, "summary": summ}
    return re.sub(r"\{(\w+)\}", lambda m: vals.get(m.group(1), m.group(0)), tpl)


def cmd_draft(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    site = json.loads((d / "site.json").read_text())
    st = load_state(d)
    made = 0
    # A second guard beside `seen`: an entry that already has a post file is never drafted
    # again, whatever date the new file name would carry.
    drafted = set()
    for p in (d / "posts").glob("*.md"):
        src = split_front(p.read_text())[0].get("source")
        if src:
            drafted.add(str(src))
    for f in site.get("feeds", []):
        try:
            entries = fetch_feed(f["url"])
        except Exception as e:
            log(d, f"draft ERROR feed {f['url']}: {str(e)[:200]}")
            continue
        tmeta, tbody = split_front((d / "templates" / f["template"]).read_text())
        match = re.compile(tmeta["match"]) if tmeta.get("match") else None
        seen = set(st["seen"].get(f["url"], []))
        first = f["url"] not in st["seen"]
        fresh = [e for e in entries if e["id"] not in seen
                 and (not match or match.search(e["title"]))]
        if first and not args.backfill:
            # A feed seen for the first time has a backlog; posting it all would flood.
            log(d, f"draft: {f['url']} first seen, {len(entries)} entries marked as read "
                   "(pass --backfill N to draft the newest N)")
            fresh = []
        elif first:
            fresh = fresh[:args.backfill]
        for e in fresh[: int(f.get("limit", 3))]:
            # Feeds repeat titles ("3 records updated"); the entry id keeps names apart.
            h = hashlib.sha1(e["id"].encode()).hexdigest()[:6]
            name = f"{dt.date.today().isoformat()}-{slugify(e['title'])[:50]}-{h}.md"
            path = d / "posts" / name
            if path.exists() or e["id"] in drafted:
                continue
            path.parent.mkdir(parents=True, exist_ok=True)
            text = (f"---\ncampaign: {slugify(e['title'])[:40]}\n"
                    f"channels: [{', '.join(f.get('channels', []))}]\n"
                    f"source: {e['id']}\n---\n\n"
                    + fill(tbody.strip(), e, int(tmeta.get("summary_max", 400))) + "\n")
            path.write_text(text)
            made += 1
        st["seen"][f["url"]] = sorted(seen | {e["id"] for e in entries})
    save_state(d, st)
    log(d, f"draft: {made} post file(s) written")
    return 0


# --- push -----------------------------------------------------------------------------

def tag_links(text: str, site: dict, source: str, campaign: str) -> str:
    """UTM-tag every link to the site's own domain, so Plausible (via site-ops) can say
    which post sent which visitor. Links elsewhere are left exactly as written."""
    dom = site["domain"]

    def one(m: re.Match) -> str:
        url = m.group(0)
        trail = ""
        while url and url[-1] in ".,;:!?":
            url, trail = url[:-1], url[-1] + trail
        p = urllib.parse.urlsplit(url)
        host = p.hostname or ""
        if host != dom and not host.endswith("." + dom):
            return m.group(0)
        q = [(k, v) for k, v in urllib.parse.parse_qsl(p.query) if not k.startswith("utm_")]
        q += [("utm_source", source), ("utm_medium", "social"), ("utm_campaign", campaign)]
        return urllib.parse.urlunsplit(p._replace(query=urllib.parse.urlencode(q))) + trail
    return URL_RE.sub(one, text)


def weighted_len(text: str, service: str) -> int:
    if service != "twitter":
        return len(text)
    return len(URL_RE.sub("", text)) + X_LINK_WEIGHT * len(URL_RE.findall(text))


def verify_gate(root: Path, d: Path, path: Path) -> tuple[bool, str]:
    gtm = root / ".cline" / "shared" / "scripts" / "gtm.py"
    if not gtm.exists():
        return True, "gtm.py not found; gate skipped"
    # verify skips every line containing "http", and a post often carries its link on the
    # line it is written on. So the gate reads a copy with each link swapped for a word.
    probe = d / "work" / "verify-probe.md"
    probe.parent.mkdir(parents=True, exist_ok=True)   # absent in a fresh team-run worktree
    probe.write_text(URL_RE.sub("LINK", path.read_text()))
    # launchd runs with a bare PATH; `uv run` exports its own path as UV.
    uv = os.environ.get("UV") or shutil.which("uv") or "uv"
    r = subprocess.run([uv, "run", "--quiet", str(gtm), "verify", "--file", str(probe)],
                       capture_output=True, text=True, cwd=root)
    probe.unlink(missing_ok=True)
    out = "\n".join(l for l in r.stdout.splitlines() if l.strip().startswith(("✗", "~")))
    return r.returncode == 0, out


def cmd_push(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    site = json.loads((d / "site.json").read_text())
    st = load_state(d)
    chans = site.get("channels", {})
    sent = held = 0
    for path in sorted((d / "posts").glob("*.md")):
        meta, body = split_front(path.read_text())
        if str(meta.get("hold", "")).lower() == "true":
            continue
        want = meta.get("channels") or list(chans)
        done = st["pushed"].setdefault(path.name, {})
        todo = [k for k in want if k not in done]
        if not todo:
            continue
        ok, problems = verify_gate(root, d, path)
        if not ok:
            held += 1
            log(d, f"push HELD {path.name}: verify failed\n{problems}")
            continue
        texts = sections(body)
        campaign = meta.get("campaign") or slugify(path.stem)
        for key in todo:
            ch = chans.get(key)
            if not ch:
                log(d, f"push SKIP {path.name}: unknown channel {key}")
                continue
            raw = texts.get(key) or texts.get(ch["service"])
            if not raw:
                log(d, f"push SKIP {path.name} -> {key}: no '## {key}' or "
                       f"'## {ch['service']}' section")
                continue
            tags = TAG_RE.findall(raw)
            if tags:
                log(d, f"push: {path.name} -> {key}: stripped {len(tags)} evidence tag(s)")
            text = tag_links(TAG_RE.sub("", raw), site, ch.get("utm_source", ch["service"]),
                             campaign)
            n, limit = weighted_len(text, ch["service"]), LIMITS.get(ch["service"], 3000)
            if n > limit:
                held += 1
                log(d, f"push HELD {path.name} -> {key}: {n} characters, {ch['service']} "
                       f"allows {limit}")
                continue
            if args.dry_run:
                print(f"--- {path.name} -> {key} ({ch['service']}, {n} chars)\n{text}\n")
                continue
            try:
                done[key] = create_draft(ch["id"], text, meta.get("when") or None)
                sent += 1
                log(d, f"push: {path.name} -> {key} as Buffer draft {done[key]}")
            except Exception as e:
                log(d, f"push ERROR {path.name} -> {key}: {str(e)[:200]}")
        if not args.dry_run:
            save_state(d, st)
    if not args.dry_run:
        st["pushed"] = {k: v for k, v in st["pushed"].items() if v}
        save_state(d, st)
    log(d, f"push: {sent} draft(s) created in Buffer, {held} held"
           f"{' (dry run, nothing sent)' if args.dry_run else ''}")
    return 0


def cmd_run(args, root: Path) -> int:
    cmd_draft(args, root)
    if not (os.environ.get("BUFFER_API_KEY") or "").strip():
        log(resolve_site(root, args.site), "SKIP push: BUFFER_API_KEY not set")
        return 0
    return cmd_push(args, root)


# --- pull and report ------------------------------------------------------------------

POST_Q = ("query($id: PostId!){ post(input:{id:$id}){ id status dueAt sentAt externalLink "
          "channelService metrics { type value unit } metricsUpdatedAt } }")


def cmd_pull(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    st = load_state(d)
    rows = []
    for name, by_chan in st["pushed"].items():
        for key, pid in by_chan.items():
            try:
                p = gql(POST_Q, {"id": pid})["post"]
            except RuntimeError as e:
                p = {"id": pid, "status": "gone", "error": str(e)[:120]}
            if p is None:
                p = {"id": pid, "status": "gone"}
            p.update({"file": name, "channel": key})
            rows.append(p)
    meta = {name: post_meta(d, name) for name in st["pushed"]}
    for r in rows:
        r.update(meta.get(r["file"], {}))
    write_json(d / "data" / "posts" / f"{dt.date.today().isoformat()}.json", rows)
    log(d, f"pull: {len(rows)} post(s) read from Buffer")
    return cmd_audience(args, root)


def site_ops_campaigns(root: Path, domain: str) -> list:
    """Visitors by utm_campaign from site-ops' newest Plausible file. site-ops owns the
    number; this only reads it."""
    files = sorted(root.glob(f"research/*/site-ops/{domain}/data/plausible/*.json"))
    if not files:
        return []
    week = (read_json(files[-1], {}) or {}).get("week", {})
    return [(r.get("label"), r.get("visitors")) for r in week.get("utm_campaign", []) or []][:15]


def cmd_report(args, root: Path) -> int:
    if args.selftest:
        return selftest()
    d = resolve_site(root, args.site)
    site = json.loads((d / "site.json").read_text())
    st = load_state(d)
    files = sorted((d / "data" / "posts").glob("*.json"))
    rows = read_json(files[-1], []) if files else []
    posts = sorted(p.name for p in (d / "posts").glob("*.md"))
    status: dict[str, int] = {}
    for r in rows:
        status[r["status"]] = status.get(r["status"], 0) + 1
    sent = []
    for r in rows:
        if r["status"] != "sent":
            continue
        m = {x["type"]: x["value"] for x in r.get("metrics") or []}
        sent.append({"file": r["file"], "channel": r["channel"], "sent": (r.get("sentAt") or "")[:10],
                     "link": r.get("externalLink"),
                     **{k: m.get(k) for k in ("impressions", "reactions", "comments", "reposts",
                                              "shares", "clicks", "engagementRate")}})
    rep = {"site": site["domain"], "pulled": files[-1].stem if files else None,
           "post_files": len(posts),
           "not_pushed": [p for p in posts if not st["pushed"].get(p)],
           "buffer_status": status, "sent": sent,
           "visitors_by_campaign_7d": site_ops_campaigns(root, site["domain"])}
    aud = sorted((d / "data" / "audience").glob("*.json"))
    rep["audience"] = read_json(aud[-1], None) if aud else None
    if args.score:
        meta = {n: post_meta(d, n) for n in {r.get("file") for r in rows}}
        flat = [flat_post(r, {**meta.get(r.get("file"), {}),
                              **{k: r[k] for k in ("campaign", "format", "topic") if r.get(k)}})
                for r in rows if r.get("status") == "sent"]
        rep["score"] = score_posts(flat, dt.datetime.now(dt.timezone.utc),
                                   int(site.get("min_reach") or DEFAULT_MIN_REACH))
    if args.json:
        print(json.dumps(rep, indent=1))
        return 0
    print(f"social-ops report: {rep['site']} (Buffer pulled {rep['pulled'] or 'never'})")
    print(f"  post files {rep['post_files']}, not yet in Buffer {len(rep['not_pushed'])}")
    for p in rep["not_pushed"][:10]:
        print(f"    - {p}")
    print("  in Buffer: " + (", ".join(f"{k} {v}" for k, v in status.items()) or "nothing"))
    for s in sent[:15]:
        print(f"  sent {s['sent']} {s['channel']:<20} imp {s['impressions']} react "
              f"{s['reactions']} comm {s['comments']} rep {s['reposts']} clk {s['clicks']}  {s['file']}")
    if rep["visitors_by_campaign_7d"]:
        print("  visitors by utm_campaign, last 7 days (site-ops):")
        for label, v in rep["visitors_by_campaign_7d"]:
            print(f"    {v:>5}  {label}")
    else:
        print("  visitors by utm_campaign: none yet in site-ops' Plausible pull")
    a = rep["audience"]
    if a:
        print(f"  audience ({a['at'][:10]}):")
        for k, r in a["channels"].items():
            t = r.get("period_totals") or {}
            print(f"    {k:<20} followers {r['followers'] if r['followers'] is not None else '-'} "
                  f"({r['source']})  7d posts {t.get('postCount', '-')} imp {t.get('impressions', '-')}")
    else:
        print("  audience: never pulled (`pull` or `audience`)")
    if args.score:
        sc = rep["score"]
        print(f"  scoring (sent over {SCORE_MIN_AGE_H}h ago, reach {sc['rules']['min_reach']}+, "
              f"last {SCORE_WINDOW_D} days):")
        if not sc["channels"]:
            print("    no post is old enough and seen widely enough to score yet")
        for k, c in sc["channels"].items():
            norm = "" if c["is_norm"] else f" (n={c['n']}: not a norm yet)"
            print(f"    {k}: median rate {c['median_rate']}%{norm}")
            for tag, lst in (("top", c["top"]), ("bottom", c["bottom"])):
                for p in lst:
                    print(f"      {tag:<6} {p['ratio']}x  {p['rate']}%  {p.get('format') or '-'}"
                          f"/{p.get('topic') or '-'}  {p['file']}")
            for dim, g in c["groups"].items():
                for v, s in g.items():
                    print(f"      {dim} {v}: " + (f"{s['median_ratio']}x median (n={s['n']})"
                                                  if s["median_ratio"] is not None else
                                                  f"not enough posts (n={s['n']})"))
        if sc["skipped"]:
            print(f"    not scored: {len(sc['skipped'])} post(s) "
                  f"({', '.join(sorted({s['why'] for s in sc['skipped']}))})")
        print("    posts published outside Buffer are invisible to the pull, not zero")
    return 0


# --- audience: follower counts and channel totals --------------------------------------

AGG_Q = ("query($o: OrganizationId!, $c: [ChannelId!], $s: DateTime!, $e: DateTime!){ "
         "aggregatedPostMetrics(input:{organizationId:$o, channelIds:$c, startDateTime:$s, "
         "endDateTime:$e}){ metrics { type value unit } metricsUpdatedAt } }")
FOLLOWER_COLS = ("total followers", "followers", "follower count", "total_followers")


def x_followers(handle: str) -> tuple[int | None, str]:
    """The X account's own follower count, from its public profile. App-only bearer key."""
    tok = (os.environ.get("X_API_BEARER_TOKEN") or "").strip().strip('"')
    if not tok:
        return None, "missing: X_API_BEARER_TOKEN not set"
    if not handle:
        return None, "missing: no handle in site.json (re-run init for this channel)"
    try:
        r = httpx.get(f"{X_API}/users/by/username/{urllib.parse.quote(handle)}",
                      params={"user.fields": "public_metrics"},
                      headers={"Authorization": f"Bearer {tok}", "User-Agent": UA}, timeout=30)
    except httpx.HTTPError as e:
        return None, f"missing: X API {str(e)[:80]}"
    if r.status_code != 200:
        return None, f"missing: X API HTTP {r.status_code}"
    n = ((r.json().get("data") or {}).get("public_metrics") or {}).get("followers_count")
    return (int(n), "x-api") if n is not None else (None, "missing: no public_metrics")


def parse_day(s: str) -> str | None:
    s = s.strip()
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%b %d, %Y", "%d %b %Y"):
        try:
            return dt.datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            pass
    return None


def inbox_followers(d: Path, key: str, ch: dict, since: dt.date) -> tuple[int | None, str, str | None]:
    """The newest follower figure for this channel in inbox/*.csv dated on or after `since`.
    Accepts a plain `date,channel,followers` file, or LinkedIn's follower export (a Date
    column and a total-followers column; the newest dated row wins). A file names its channel
    in a `channel` column, or by carrying the channel key or handle in its file name."""
    import csv
    best: tuple[str, int, str] | None = None
    names = {key.lower(), str(ch.get("handle") or "").lower(), str(ch.get("name") or "").lower()} - {""}
    for f in sorted((d / "inbox").glob("*.csv")):
        try:
            rows = list(csv.DictReader(f.read_text(encoding="utf-8-sig").splitlines()))
        except Exception:
            continue
        if not rows:
            continue
        cols = {c.lower().strip(): c for c in rows[0].keys() if c}
        fcol = next((cols[c] for c in FOLLOWER_COLS if c in cols), None)
        dcol, ccol = cols.get("date"), cols.get("channel")
        if not fcol:
            continue
        file_hit = any(n in f.stem.lower() for n in names)
        for r in rows:
            if ccol:
                if str(r.get(ccol, "")).strip().lower() not in names:
                    continue
            elif not file_hit:
                continue
            raw = str(r.get(fcol, "")).replace(",", "").strip()
            if not raw.isdigit():
                continue
            day = parse_day(str(r.get(dcol, "")) if dcol else "") or \
                dt.date.fromtimestamp(f.stat().st_mtime).isoformat()
            if day < since.isoformat():
                continue
            if best is None or day > best[0]:
                best = (day, int(raw), f.name)
    if best is None:
        return None, "missing: no inbox CSV with a figure this week", None
    return best[1], f"inbox:{best[2]}", best[0]


def metric_map(ms) -> dict:
    return {m["type"]: m["value"] for m in ms or [] if m.get("type")}


def cmd_audience(args, root: Path) -> int:
    d = resolve_site(root, args.site)
    site = json.loads((d / "site.json").read_text())
    today = dt.date.today()
    end = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    start = end - dt.timedelta(days=7)
    have_buffer = bool((os.environ.get("BUFFER_API_KEY") or "").strip())
    z = lambda t: t.isoformat().replace("+00:00", "Z")
    out = {"at": z(end), "period": [start.date().isoformat(), end.date().isoformat()],
           "channels": {}}
    for key, ch in (site.get("channels") or {}).items():
        row: dict = {"service": ch["service"], "type": ch.get("type"), "name": ch.get("name")}
        if ch["service"] == "twitter":
            row["followers"], row["source"] = x_followers(ch.get("handle") or "")
        else:
            n, src, day = inbox_followers(d, key, ch, today - dt.timedelta(days=7))
            row["followers"], row["source"] = n, src
            if day:
                row["as_of"] = day
        row["period_totals"] = None
        if have_buffer and site.get("organization_id"):
            try:
                agg = gql(AGG_Q, {"o": site["organization_id"], "c": [ch["id"]],
                                  "s": z(start), "e": z(end)})["aggregatedPostMetrics"]
                row["period_totals"] = metric_map(agg.get("metrics"))
            except (RuntimeError, httpx.HTTPError) as e:
                row["period_note"] = f"Buffer: {str(e)[:120]}"
        else:
            row["period_note"] = "BUFFER_API_KEY not set"
        out["channels"][key] = row
    write_json(d / "data" / "audience" / f"{today.isoformat()}.json", out)
    got = sum(1 for r in out["channels"].values() if r["followers"] is not None)
    log(d, f"audience: {got} of {len(out['channels'])} channel follower count(s) read")
    return 0


# --- scoring: each post against its channel's median -----------------------------------

def post_meta(d: Path, name: str) -> dict:
    """campaign, format and topic from a post file's frontmatter. `format` (text, link,
    image, thread, video, article, poll, document) and `topic` are optional; they let the
    score compare like with like."""
    p = d / "posts" / str(name)
    if not p.exists():
        return {}
    meta = split_front(p.read_text())[0]
    return {k: meta.get(k) for k in ("campaign", "format", "topic") if meta.get(k)}


def flat_post(r: dict, meta: dict) -> dict:
    m = metric_map(r.get("metrics"))
    rep_ = m.get("reposts", m.get("shares"))
    react = m.get("reactions", m.get("likes"))
    eng = sum(v for v in (react, m.get("comments"), rep_, m.get("clicks"))
              if isinstance(v, (int, float)))
    imp = m.get("impressions")
    rate = m.get("engagementRate")
    if rate is None and imp:
        rate = round(100 * eng / imp, 2)
    return {"file": r.get("file"), "channel": r.get("channel"),
            "service": r.get("channelService"), "sent": r.get("sentAt"),
            "link": r.get("externalLink"), "impressions": imp, "reactions": react,
            "comments": m.get("comments"), "reposts": rep_, "clicks": m.get("clicks"),
            "engagements": eng, "rate": rate, **meta}


def median(xs: list[float]) -> float | None:
    xs = sorted(xs)
    if not xs:
        return None
    k = len(xs) // 2
    return xs[k] if len(xs) % 2 else (xs[k - 1] + xs[k]) / 2


def score_posts(posts: list[dict], now: dt.datetime, min_reach: int) -> dict:
    """Pure: rank sent posts against their channel's median engagement rate. A post under a
    day old or under min_reach impressions is listed as not scored, with the reason."""
    elig, skipped = [], []
    for p in posts:
        try:
            t = dt.datetime.fromisoformat(str(p.get("sent")).replace("Z", "+00:00"))
        except ValueError:
            skipped.append({**p, "why": "no send time"})
            continue
        age_h = (now - t).total_seconds() / 3600
        if age_h > SCORE_WINDOW_D * 24:
            continue
        if age_h < SCORE_MIN_AGE_H:
            skipped.append({**p, "why": "under 24 hours old"})
        elif not p.get("impressions") or p["impressions"] < min_reach or p.get("rate") is None:
            skipped.append({**p, "why": f"reach under {min_reach}"})
        else:
            elig.append(dict(p))
    channels: dict = {}
    for key in sorted({p["channel"] for p in elig}):
        ps = [p for p in elig if p["channel"] == key]
        med = median([p["rate"] for p in ps])
        for p in ps:
            p["ratio"] = round(p["rate"] / med, 2) if med else None
        ranked = sorted(ps, key=lambda p: (p["ratio"] or 0), reverse=True)
        groups: dict = {}
        for dim in ("format", "topic"):
            vals: dict = {}
            for p in ps:
                if p.get(dim):
                    vals.setdefault(p[dim], []).append(p["ratio"] or 0)
            groups[dim] = {v: {"n": len(r), "median_ratio": round(median(r), 2)
                               if len(r) >= GROUP_MIN else None} for v, r in sorted(vals.items())}
        channels[key] = {"n": len(ps), "median_rate": med, "is_norm": len(ps) >= NORM_MIN,
                         "top": ranked[:3], "bottom": ranked[-3:][::-1] if len(ranked) > 3 else [],
                         "groups": groups}
    return {"channels": channels, "scored": elig, "skipped": skipped,
            "rules": {"min_age_h": SCORE_MIN_AGE_H, "window_d": SCORE_WINDOW_D,
                      "min_reach": min_reach, "group_min": GROUP_MIN, "norm_min": NORM_MIN}}


def selftest() -> int:
    now = dt.datetime(2026, 11, 28, 12, tzinfo=dt.timezone.utc)

    def p(ch, days, imp, rate, fmt=None):
        return {"file": f"{ch}-{days}-{imp}.md", "channel": ch, "impressions": imp, "rate": rate,
                "format": fmt, "sent": (now - dt.timedelta(days=days)).isoformat()}
    posts = [p("x", 2, 500, 2.0, "thread"), p("x", 3, 400, 4.0, "thread"), p("x", 4, 300, 1.0, "link"),
             p("x", 5, 900, 3.0, "thread"), p("x", 6, 200, 6.0, "link"),
             p("x", 0.5, 800, 9.0), p("x", 2, 50, 9.0), p("x", 200, 900, 9.0), p("li", 2, 1000, 1.5)]
    res = score_posts(posts, now, 100)
    x = res["channels"]["x"]
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + msg)
        ok = ok and bool(cond)
    check(x["n"] == 5, "five X posts scored; under-24h, low-reach and out-of-window excluded")
    check(x["median_rate"] == 3.0, "X median engagement rate is 3.0")
    check(x["top"][0]["rate"] == 6.0 and x["top"][0]["ratio"] == 2.0, "top post is 2x the median")
    check(x["bottom"][0]["rate"] == 1.0, "bottom post is the weakest")
    check(x["is_norm"], "five posts make a norm")
    check(res["channels"]["li"]["is_norm"] is False and res["channels"]["li"]["bottom"] == [],
          "one LinkedIn post is not a norm and has no bottom list")
    check(x["groups"]["format"]["thread"]["median_ratio"] == 1.0, "thread median ratio from three posts")
    check(x["groups"]["format"]["link"]["median_ratio"] is None, "two link posts are too few to group")
    check(sorted(s["why"] for s in res["skipped"]) == ["reach under 100", "under 24 hours old"],
          "skipped posts say why")
    f = flat_post({"file": "a.md", "channel": "x", "sentAt": "2026-11-20T00:00:00Z",
                   "metrics": [{"type": "impressions", "value": 200}, {"type": "reactions", "value": 4},
                               {"type": "clicks", "value": 6}]}, {"format": "link"})
    check(f["engagements"] == 10 and f["rate"] == 5.0 and f["format"] == "link",
          "engagement counts clicks; rate computed when Buffer gives none")
    return 0 if ok else 1


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("init")
    p.add_argument("--domain", required=True)
    p.add_argument("--slug")
    p.add_argument("--org", help="Buffer organization id or name, when there are several")
    p.add_argument("--origin", help="canonical origin, default https://<domain>")
    p.add_argument("--channel", action="append", help="key=<Buffer channel name>")
    p.add_argument("--feed", action="append",
                   help="<RSS or Atom url>=<channel key>[,<key>]: a feed and where its posts go")
    for name in ("check", "draft", "push", "run", "pull", "audience", "report"):
        p = sub.add_parser(name)
        p.add_argument("--site")
        if name in ("draft", "run"):
            p.add_argument("--backfill", type=int, default=0,
                           help="on a feed's first run, draft its newest N entries")
        if name in ("push", "run"):
            p.add_argument("--dry-run", action="store_true")
        if name == "report":
            p.add_argument("--json", action="store_true")
            p.add_argument("--score", action="store_true",
                           help="rank each sent post against its channel's median rate")
            p.add_argument("--selftest", action="store_true")
    args = ap.parse_args()
    root = find_root()
    # Keys live in the repo-root .env. override=False so an exported shell variable wins.
    load_dotenv(root / ".env", override=False)
    return {"init": cmd_init, "check": cmd_check, "draft": cmd_draft, "push": cmd_push,
            "run": cmd_run, "pull": cmd_pull, "audience": cmd_audience,
            "report": cmd_report}[args.cmd](args, root)


if __name__ == "__main__":
    sys.exit(main())
