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
  pull    status, link and metrics for every post this site pushed
  report  bounded digest for the model (--json for the raw numbers)

Usage:
  uv run .cline/skills/social-ops/social_ops.py init --domain example.org \\
      --channel site-linkedin=example-page --channel founder-x=founderhandle \\
      --feed https://example.org/blog/rss.xml=site-linkedin
  uv run .cline/skills/social-ops/social_ops.py check [--site example.org]
  uv run .cline/skills/social-ops/social_ops.py push [--site example.org] [--dry-run]
  uv run .cline/skills/social-ops/social_ops.py report [--site example.org]

Keys (repo-root .env):
  BUFFER_API_KEY   personal Buffer API key (Settings -> API). Without it, `draft` still
                   writes post files and `push`, `pull` and `check` stop with a notice.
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
                         "name": c["displayName"],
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
    write_json(d / "data" / "posts" / f"{dt.date.today().isoformat()}.json", rows)
    log(d, f"pull: {len(rows)} post(s) read from Buffer")
    return 0


def site_ops_campaigns(root: Path, domain: str) -> list:
    """Visitors by utm_campaign from site-ops' newest Plausible file. site-ops owns the
    number; this only reads it."""
    files = sorted(root.glob(f"research/*/site-ops/{domain}/data/plausible/*.json"))
    if not files:
        return []
    week = (read_json(files[-1], {}) or {}).get("week", {})
    return [(r.get("label"), r.get("visitors")) for r in week.get("utm_campaign", []) or []][:15]


def cmd_report(args, root: Path) -> int:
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
                                              "shares", "engagementRate")}})
    rep = {"site": site["domain"], "pulled": files[-1].stem if files else None,
           "post_files": len(posts),
           "not_pushed": [p for p in posts if not st["pushed"].get(p)],
           "buffer_status": status, "sent": sent,
           "visitors_by_campaign_7d": site_ops_campaigns(root, site["domain"])}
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
              f"{s['reactions']} comm {s['comments']} rep {s['reposts']}  {s['file']}")
    if rep["visitors_by_campaign_7d"]:
        print("  visitors by utm_campaign, last 7 days (site-ops):")
        for label, v in rep["visitors_by_campaign_7d"]:
            print(f"    {v:>5}  {label}")
    else:
        print("  visitors by utm_campaign: none yet in site-ops' Plausible pull")
    return 0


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
    for name in ("check", "draft", "push", "run", "pull", "report"):
        p = sub.add_parser(name)
        p.add_argument("--site")
        if name in ("draft", "run"):
            p.add_argument("--backfill", type=int, default=0,
                           help="on a feed's first run, draft its newest N entries")
        if name in ("push", "run"):
            p.add_argument("--dry-run", action="store_true")
        if name == "report":
            p.add_argument("--json", action="store_true")
    args = ap.parse_args()
    root = find_root()
    # Keys live in the repo-root .env. override=False so an exported shell variable wins.
    load_dotenv(root / ".env", override=False)
    return {"init": cmd_init, "check": cmd_check, "draft": cmd_draft, "push": cmd_push,
            "run": cmd_run, "pull": cmd_pull, "report": cmd_report}[args.cmd](args, root)


if __name__ == "__main__":
    sys.exit(main())
