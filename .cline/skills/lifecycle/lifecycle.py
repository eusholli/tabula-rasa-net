#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "python-dotenv>=1.0", "markdown>=3.5"]
# ///
"""lifecycle: gate, render and stage a company's email as Resend drafts, at zero model-token cost.

Every call to Resend happens here. The model writes email files and reads the digest
`report` prints. The one rule the script exists to keep: it creates DRAFTS in Resend and
nothing else. A broadcast is created unsent, a sequence's emails are created as
unpublished templates, and a sequence's automation is created disabled. A person sends,
publishes and enables in Resend, so no email reaches anyone without that person's yes.
There is no flag to change this; a sending mode would be a different tool.

  init        write research/<slug>/lifecycle/config.json (sender, domain, address, segments)
  check       launch gate on the config, offline; --live also asks Resend; exits 1
  render      gate one email or sequence file and write its HTML to out/; exits 1 on a failure
  push        a gated file -> a Resend broadcast draft, or unpublished templates for a sequence
  automation  a sequence whose templates a person has published -> a disabled Resend automation
  pull        status and metrics for everything pushed, and segment counts (no addresses kept)
  report      bounded digest for the model (--json for the raw numbers)

Usage:
  uv run .cline/skills/lifecycle/lifecycle.py init --from "Name <hello@example.org>" \\
      --domain example.org --postal-address "1 Main St, Town, ST 00000, US" \\
      --segment early-access=<Resend segment id>
  uv run .cline/skills/lifecycle/lifecycle.py render research/<slug>/lifecycle/emails/<file>.md
  uv run .cline/skills/lifecycle/lifecycle.py push <file> [--dry-run]
  uv run .cline/skills/lifecycle/lifecycle.py report

Keys (repo-root .env):
  RESEND_API_KEY   Resend API key. Without it, `render` still gates and writes HTML, and
                   `push`, `automation`, `pull` and `check --live` stop with a notice.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
from html import escape
from pathlib import Path

import httpx
import markdown
from dotenv import load_dotenv

RESEND_API = "https://api.resend.com"
UA = "lifecycle/1.0 (+https://github.com/eusholli/mkt-agents)"
UNSUBSCRIBE = "{{{RESEND_UNSUBSCRIBE_URL}}}"
SUBJECT_MAX = 78
PREHEADER_MAX = 120
URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
# The evidence tags `verify` asks for. A reader never sees one (AGENTS.md rule 11), so
# render strips them from what it writes; the email names its source in words or by link.
TAG_RE = re.compile(r" ?`?\[(?:(?:S|A)\d+(?:[,;\s]+(?:S|A)\d+)*|Inferred|Assumption)\]`?")
# A channel name in the operating plan's Channels table that admits this skill's work.
EMAIL_CHANNEL_RE = re.compile(r"\b(e-?mail|newsletter|lifecycle|nurture)\b", re.I)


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


def home(root: Path, slug: str | None = None) -> Path:
    slug = slug or spec_slug(root)
    if not slug:
        sys.exit("error: no slug in company.md; pass --slug")
    return root / "research" / slug / "lifecycle"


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


def load_config(d: Path) -> dict:
    cfg = read_json(d / "config.json")
    if not cfg:
        sys.exit(f"error: no {d / 'config.json'}; run `init` first")
    return cfg


def load_state(d: Path) -> dict:
    """What is in Resend under which ids. Tracked, not in work/: an agent-team run pushes
    from a worktree that is deleted afterwards, and only committed files survive it, so a
    record kept in an ignored file would let the next run create the same draft again.
    It holds ids, subjects and campaigns, never an address."""
    st = read_json(d / "pushed.json", {}) or {}
    st.setdefault("pushed", {})
    return st


def save_state(d: Path, st: dict) -> None:
    write_json(d / "pushed.json", st)


# --- Resend ---------------------------------------------------------------------------

def resend_key() -> str:
    key = os.environ.get("RESEND_API_KEY", "").strip()
    if not key:
        sys.exit("notice: RESEND_API_KEY is not set in .env. Files are written and gated; "
                 "nothing was sent to Resend.")
    return key


def api(method: str, path: str, body: dict | None = None, params: dict | None = None) -> dict:
    r = httpx.request(method, RESEND_API + path, json=body, params=params, timeout=30,
                      headers={"Authorization": f"Bearer {resend_key()}", "User-Agent": UA})
    if r.status_code >= 400:
        raise RuntimeError(f"Resend {method} {path}: HTTP {r.status_code} {r.text[:300]}")
    return r.json() if r.content else {}


def create_broadcast_draft(segment_id: str, sender: str, reply_to: str | None, subject: str,
                           html: str, text: str, name: str) -> str:
    """A broadcast created without a send instruction stays a draft in Resend."""
    body = {"segment_id": segment_id, "from": sender, "subject": subject, "html": html,
            "text": text, "name": name}
    if reply_to:
        body["reply_to"] = reply_to
    return api("POST", "/broadcasts", body)["id"]


def create_template_draft(name: str, sender: str, subject: str, html: str, text: str) -> str:
    """A template is created unpublished; an automation can use it only once a person publishes it."""
    return api("POST", "/templates", {"name": name, "from": sender, "subject": subject,
                                      "html": html, "text": text})["id"]


# --- email files ------------------------------------------------------------------------

def split_front(text: str) -> tuple[dict, str]:
    """Flat YAML-ish frontmatter: key: value, lists as [a, b]. Steps are `steps:` lines of
    `- key | delay | subject`, enough for a sequence without a YAML dependency."""
    if not text.startswith("---\n"):
        return {}, text
    head, _, body = text[4:].partition("\n---\n")
    meta: dict = {}
    for line in head.splitlines():
        s = line.strip()
        if s.startswith("- ") and "steps" in meta:
            parts = [p.strip().strip('"') for p in s[2:].split("|")]
            if len(parts) == 3:
                meta["steps"].append({"key": parts[0], "delay": parts[1], "subject": parts[2]})
            continue
        k, sep, v = line.partition(":")
        if not sep or line.startswith("#"):
            continue
        k, v = k.strip(), v.split(" #")[0].strip().strip('"')
        if k == "steps":
            meta["steps"] = []
            continue
        meta[k] = [x.strip().strip('"') for x in v[1:-1].split(",") if x.strip()] \
            if v.startswith("[") else v
    return meta, body


def sections(body: str) -> dict[str, str]:
    """`## <step key>` -> text beneath it, for a sequence file."""
    out, cur = {}, None
    for line in body.splitlines():
        m = re.match(r"^##\s+(\S+)\s*$", line)
        if m:
            cur = m.group(1).lower()
            out[cur] = []
        elif cur:
            out[cur].append(line)
    return {k: "\n".join(v).strip() for k, v in out.items()}


def emails_in(path: Path) -> tuple[dict, list[dict]]:
    """The file's metadata and its emails: one for a broadcast, one per step for a sequence."""
    meta, body = split_front(path.read_text())
    kind = meta.get("kind", "broadcast")
    if kind == "sequence":
        secs = sections(body)
        return meta, [{"key": s["key"], "delay": s["delay"], "subject": s["subject"],
                       "preheader": "", "body": secs.get(s["key"].lower(), "")}
                      for s in meta.get("steps", [])]
    return meta, [{"key": "broadcast", "delay": "", "subject": meta.get("subject", ""),
                   "preheader": meta.get("preheader", ""), "body": body.strip()}]


def tag_links(text: str, domain: str, source: str, campaign: str) -> str:
    """UTM-tag every link to the company's own domain, so site analytics can say which email
    sent which visitor. Links elsewhere are left exactly as written."""
    def one(m: re.Match) -> str:
        url = m.group(0)
        trail = ""
        while url and url[-1] in ".,;:!?":
            url, trail = url[:-1], url[-1] + trail
        p = urllib.parse.urlsplit(url)
        host = p.hostname or ""
        if host != domain and not host.endswith("." + domain):
            return m.group(0)
        q = [(k, v) for k, v in urllib.parse.parse_qsl(p.query) if not k.startswith("utm_")]
        q += [("utm_source", source), ("utm_medium", "email"), ("utm_campaign", campaign)]
        return urllib.parse.urlunsplit(p._replace(query=urllib.parse.urlencode(q))) + trail
    return URL_RE.sub(one, text)


def to_html(md_text: str, subject: str, preheader: str, cfg: dict) -> str:
    """A plain, single-column email. The footer carries the sender's postal address and the
    unsubscribe link on every email, because the law in most markets asks for both."""
    content = markdown.markdown(md_text, extensions=["extra", "sane_lists"])
    pre = (f'<span style="display:none;max-height:0;overflow:hidden;opacity:0">'
           f"{escape(preheader)}</span>") if preheader else ""
    return f"""<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>{escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff">
{pre}
<div style="max-width:600px;margin:0 auto;padding:24px 16px;font:16px/1.55 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1a1a1a">
{content}
<hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0 16px">
<p style="font-size:12px;color:#666">{escape(cfg.get("postal_address", ""))}<br>
<a href="{UNSUBSCRIBE}" style="color:#666">Unsubscribe</a></p>
</div></body></html>
"""


def to_text(md_text: str, cfg: dict) -> str:
    return (f"{md_text.strip()}\n\n--\n{cfg.get('postal_address', '')}\n"
            f"Unsubscribe: {UNSUBSCRIBE}\n")


def verify_gate(root: Path, d: Path, path: Path) -> tuple[bool, str]:
    gtm = root / ".cline" / "shared" / "scripts" / "gtm.py"
    if not gtm.exists():
        return True, "gtm.py not found; gate skipped"
    # verify skips every line containing "http", so the gate reads a copy with each link
    # swapped for a word, the way social-ops gates a post.
    probe = d / "work" / f"verify-probe-{path.stem}.md"
    probe.parent.mkdir(parents=True, exist_ok=True)
    probe.write_text(URL_RE.sub("LINK", path.read_text()))
    uv = os.environ.get("UV") or shutil.which("uv") or "uv"
    r = subprocess.run([uv, "run", "--quiet", str(gtm), "verify", "--file", str(probe)],
                       capture_output=True, text=True, cwd=root)
    probe.unlink(missing_ok=True)
    out = "\n".join(l for l in r.stdout.splitlines() if l.strip().startswith(("✗", "~")))
    return r.returncode == 0, out


def config_problems(cfg: dict) -> list[str]:
    p = []
    if not re.search(r"<[^@>\s]+@[^>\s]+>$|^[^@\s]+@[^@\s]+$", cfg.get("from", "")):
        p.append("config: `from` is not an address (\"Name <user@domain>\")")
    if not cfg.get("domain"):
        p.append("config: no `domain` for UTM tagging")
    if len(cfg.get("postal_address", "").strip()) < 10:
        p.append("config: no `postal_address`; every marketing email must carry one")
    if not cfg.get("segments"):
        p.append("config: no `segments`; name at least one Resend segment id")
    return p


def gate(root: Path, d: Path, path: Path, cfg: dict, run_verify: bool = True) -> tuple[dict, list[dict], list[str]]:
    """Every check a file passes before Resend sees it. Returns the rendered emails and the problems."""
    meta, emails = emails_in(path)
    problems = config_problems(cfg)
    kind = meta.get("kind", "broadcast")
    if kind not in ("broadcast", "sequence"):
        problems.append(f"kind `{kind}` is neither broadcast nor sequence")
    seg = meta.get("segment", "")
    if kind == "broadcast" and seg not in cfg.get("segments", {}):
        problems.append(f"segment `{seg}` is not in config.json segments")
    if kind == "sequence" and not meta.get("trigger"):
        problems.append("a sequence needs `trigger:`, the Resend event that starts it")
    if not emails:
        problems.append("no emails: a sequence lists `steps:` as `- key | delay | subject`")
    campaign = meta.get("campaign") or path.stem
    out = []
    for e in emails:
        where = f"[{e['key']}] " if kind == "sequence" else ""
        if not e["subject"].strip():
            problems.append(f"{where}no subject")
        elif len(e["subject"]) > SUBJECT_MAX:
            problems.append(f"{where}subject is {len(e['subject'])} characters; the limit is {SUBJECT_MAX}")
        if len(e["preheader"]) > PREHEADER_MAX:
            problems.append(f"{where}preheader is over {PREHEADER_MAX} characters")
        if len(e["body"].split()) < 20:
            problems.append(f"{where}body is under 20 words")
        clean = tag_links(TAG_RE.sub("", e["body"]), cfg.get("domain", ""),
                          cfg.get("utm_source", "email"), campaign)
        html = to_html(clean, e["subject"], e["preheader"], cfg)
        text = to_text(clean, cfg)
        if UNSUBSCRIBE not in html or UNSUBSCRIBE not in text:
            problems.append(f"{where}the unsubscribe link is missing")
        out.append({**e, "html": html, "text": text, "campaign": campaign})
    if run_verify:
        ok, why = verify_gate(root, d, path)
        if not ok:
            problems.append("verify failed:\n" + (why or "(run gtm.py verify --file on it)"))
    return meta, out, problems


def plan_admits_email(root: Path, d: Path) -> tuple[bool, str]:
    """The operating plan's Channels table decides whether this company emails anyone.
    A row whose channel name says email, newsletter, lifecycle or nurture admits it."""
    plan = d.parent / "cmo" / "operating-plan.md"
    if not plan.exists():
        return False, f"no operating plan at {plan.relative_to(root)}"
    text = plan.read_text()
    m = re.search(r"^## Channels\s*$(.*?)(?=^## |\Z)", text, re.M | re.S)
    if not m:
        return False, "the operating plan has no ## Channels section"
    rows = [l for l in m.group(1).splitlines() if l.startswith("|") and not re.match(r"^\|\s*:?-", l)]
    for row in rows[1:]:
        name = row.strip("|").split("|")[0]
        if EMAIL_CHANNEL_RE.search(name):
            return True, name.strip()
    return False, "the operating plan's Channels table has no email, newsletter or lifecycle row"


# --- commands -----------------------------------------------------------------------------

def cmd_init(args, root: Path) -> int:
    d = home(root, args.slug)
    path = d / "config.json"
    cfg = read_json(path, {}) or {}
    cfg.update({k: v for k, v in {"from": args.sender, "reply_to": args.reply_to,
                                  "domain": args.domain, "postal_address": args.postal_address,
                                  "utm_source": args.utm_source}.items() if v})
    segs = cfg.setdefault("segments", {})
    for s in args.segment or []:
        k, sep, v = s.partition("=")
        if not sep:
            sys.exit(f"error: --segment {s}: expected key=<segment id>")
        segs[k.strip()] = v.strip()
    write_json(path, cfg)
    for sub in ("emails", "sequences", "out", "data", "work"):
        (d / sub).mkdir(parents=True, exist_ok=True)
    print(f"wrote {path.relative_to(root)}")
    for p in config_problems(cfg):
        print(f"  ✗ {p}")
    return 0


def cmd_check(args, root: Path) -> int:
    d = home(root, args.slug)
    cfg = load_config(d)
    problems = config_problems(cfg)
    ok, why = plan_admits_email(root, d)
    print(f"  {'✓' if ok else '~'} operating plan: {why if not ok else 'admits ' + why}")
    if args.live:
        try:
            domains = api("GET", "/domains").get("data", [])
            sender_dom = re.sub(r".*@", "", cfg.get("from", "")).rstrip(">")
            hit = [x for x in domains if x.get("name") == sender_dom]
            if not hit:
                problems.append(f"Resend has no domain {sender_dom}; add and verify it")
            elif hit[0].get("status") != "verified":
                problems.append(f"Resend domain {sender_dom} is {hit[0].get('status')}, not verified")
            for k, sid in cfg.get("segments", {}).items():
                api("GET", f"/segments/{sid}")
        except RuntimeError as e:
            problems.append(str(e))
    for p in problems:
        print(f"  ✗ {p}")
    print("check: " + ("pass" if not problems else f"{len(problems)} problem(s)"))
    return 1 if problems else 0


def cmd_render(args, root: Path) -> int:
    d = home(root, args.slug)
    cfg = load_config(d)
    path = Path(args.file).resolve()
    _, emails, problems = gate(root, d, path, cfg, run_verify=not args.no_verify)
    for e in emails:
        name = path.stem + ("" if e["key"] == "broadcast" else f".{e['key']}")
        (d / "out").mkdir(parents=True, exist_ok=True)
        (d / "out" / f"{name}.html").write_text(e["html"])
        (d / "out" / f"{name}.txt").write_text(e["text"])
    for p in problems:
        print(f"  ✗ {p}")
    print(f"render {path.name}: " + ("pass" if not problems else "HELD")
          + f", {len(emails)} email(s) in {(d / 'out').relative_to(root)}/")
    return 1 if problems else 0


def cmd_push(args, root: Path) -> int:
    d = home(root, args.slug)
    cfg = load_config(d)
    path = Path(args.file).resolve()
    rel = str(path.relative_to(root))
    st = load_state(d)
    if rel in st["pushed"]:
        print(f"push: {rel} is already in Resend ({st['pushed'][rel]['kind']}); edit it there")
        return 0
    admitted, why = plan_admits_email(root, d)
    if not admitted:
        print(f"push REFUSED: {why}. A cmo Plan-mode session admits the channel first.")
        return 1
    meta, emails, problems = gate(root, d, path, cfg)
    if problems:
        for p in problems:
            print(f"  ✗ {p}")
        log(d, f"push HELD {rel}: {len(problems)} problem(s)")
        return 1
    kind = meta.get("kind", "broadcast")
    if args.dry_run:
        for e in emails:
            print(f"  would create {'broadcast draft' if kind == 'broadcast' else 'unpublished template'}: "
                  f"{e['subject']!r} ({len(e['html'])} bytes)")
        return 0
    record: dict = {"kind": kind, "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                    "campaign": emails[0]["campaign"]}
    if kind == "broadcast":
        e = emails[0]
        record["broadcast_id"] = create_broadcast_draft(
            cfg["segments"][meta["segment"]], cfg["from"], cfg.get("reply_to"),
            e["subject"], e["html"], e["text"], name=path.stem)
        record["subject"] = e["subject"]
        log(d, f"push {rel}: broadcast draft {record['broadcast_id']}")
    else:
        record["trigger"] = meta["trigger"]
        record["steps"] = []
        for e in emails:
            tid = create_template_draft(f"{path.stem}-{e['key']}", cfg["from"], e["subject"],
                                        e["html"], e["text"])
            record["steps"].append({"key": e["key"], "delay": e["delay"], "template_id": tid,
                                    "subject": e["subject"]})
            log(d, f"push {rel}: template {e['key']} -> {tid} (unpublished)")
    st["pushed"][rel] = record
    save_state(d, st)
    print(f"push {rel}: created in Resend as a draft. A person reviews and "
          f"{'sends it' if kind == 'broadcast' else 'publishes each template'} there.")
    return 0


def automation_body(name: str, record: dict) -> dict:
    """The automation graph for a pushed sequence: trigger, then each email after its delay.
    Created disabled; a person enables it in Resend."""
    steps = [{"key": "start", "type": "trigger", "config": {"event_name": record["trigger"]}}]
    prev = "start"
    conns = []
    for s in record["steps"]:
        if s["delay"] and s["delay"] not in ("0", "none"):
            k = f"wait_{s['key']}"
            steps.append({"key": k, "type": "delay", "config": {"duration": s["delay"]}})
            conns.append({"from": prev, "to": k, "type": "default"})
            prev = k
        steps.append({"key": s["key"], "type": "send_email",
                      "config": {"template": {"id": s["template_id"]}}})
        conns.append({"from": prev, "to": s["key"], "type": "default"})
        prev = s["key"]
    return {"name": name, "status": "disabled", "steps": steps, "connections": conns}


def cmd_automation(args, root: Path) -> int:
    d = home(root, args.slug)
    path = Path(args.file).resolve()
    rel = str(path.relative_to(root))
    st = load_state(d)
    rec = st["pushed"].get(rel)
    if not rec or rec["kind"] != "sequence":
        print(f"automation: {rel} has not been pushed as a sequence")
        return 1
    if rec.get("automation_id"):
        print(f"automation: already created ({rec['automation_id']}), disabled until a person enables it")
        return 0
    body = automation_body(path.stem, rec)
    if args.dry_run:
        print(json.dumps(body, indent=1))
        return 0
    unpublished = []
    for s in rec["steps"]:
        t = api("GET", f"/templates/{s['template_id']}")
        if t.get("status") != "published":
            unpublished.append(s["key"])
    if unpublished:
        print(f"automation: publish these templates in Resend first: {', '.join(unpublished)}")
        return 1
    rec["automation_id"] = api("POST", "/automations", body)["id"]
    save_state(d, st)
    log(d, f"automation {rel}: {rec['automation_id']} created disabled")
    print("automation created disabled. A person enables it in Resend.")
    return 0


def cmd_pull(args, root: Path) -> int:
    d = home(root, args.slug)
    cfg = load_config(d)
    st = load_state(d)
    resend_key()
    today = dt.date.today()
    data: dict = {"at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                  "broadcasts": {}, "segments": {}, "metrics": None}
    ids = {}
    for rel, rec in st["pushed"].items():
        if rec.get("broadcast_id"):
            try:
                b = api("GET", f"/broadcasts/{rec['broadcast_id']}")
                data["broadcasts"][rel] = {"status": b.get("status"), "sent_at": b.get("sent_at"),
                                           "subject": rec.get("subject")}
                ids[rec["broadcast_id"]] = rel
            except RuntimeError as e:
                data["broadcasts"][rel] = {"error": str(e)[:200]}
    if ids:
        try:
            m = api("GET", "/emails/metrics", params={
                "start_date": (today - dt.timedelta(days=90)).isoformat(),
                "end_date": today.isoformat(), "dimensions": "broadcast"})
            data["metrics"] = {"totals": m.get("totals"),
                               "by_file": {ids[r.get("broadcast_id")]: r for r in m.get("data", [])
                                           if r.get("broadcast_id") in ids}}
        except RuntimeError as e:
            data["metrics"] = {"error": str(e)[:200]}
    for k, sid in cfg.get("segments", {}).items():
        # Counts only. Addresses are personal data and stay in Resend.
        total = unsub = 0
        after = None
        try:
            while True:
                page = api("GET", f"/segments/{sid}/contacts",
                           params={"limit": 100, **({"after": after} if after else {})})
                rows = page.get("data", [])
                total += len(rows)
                unsub += sum(1 for r in rows if r.get("unsubscribed"))
                if not page.get("has_more") or not rows:
                    break
                after = rows[-1]["id"]
            data["segments"][k] = {"contacts": total, "unsubscribed": unsub}
        except RuntimeError as e:
            data["segments"][k] = {"error": str(e)[:200]}
    write_json(d / "data" / f"{today.isoformat()}.json", data)
    log(d, f"pull: {len(data['broadcasts'])} broadcast(s), {len(data['segments'])} segment(s)")
    return 0


def cmd_report(args, root: Path) -> int:
    d = home(root, args.slug)
    st = load_state(d)
    pulls = sorted((d / "data").glob("*.json")) if (d / "data").exists() else []
    latest = read_json(pulls[-1], {}) if pulls else {}
    files = sorted(str(p.relative_to(root)) for sub in ("emails", "sequences")
                   for p in (d / sub).glob("*.md")) if d.exists() else []
    waiting = [f for f in files if f not in st["pushed"]]
    admitted, why = plan_admits_email(root, d)
    if args.json:
        print(json.dumps({"plan": {"admits": admitted, "why": why}, "unpushed": waiting,
                          "pushed": st["pushed"], "latest_pull": latest}, indent=1))
        return 0
    print(f"lifecycle: {d.relative_to(root)}")
    print(f"  operating plan: {'admits ' + why if admitted else why}")
    print(f"  files not in Resend: {len(waiting)}")
    for f in waiting[:15]:
        print(f"    {f}")
    print(f"  in Resend: {len(st['pushed'])}")
    for rel, rec in list(st["pushed"].items())[-15:]:
        b = (latest.get("broadcasts") or {}).get(rel, {})
        m = ((latest.get("metrics") or {}).get("by_file") or {}).get(rel, {})
        nums = ", ".join(f"{k} {v}" for k, v in m.items() if k not in ("broadcast_id", "broadcast_name"))
        extra = f" automation {'created disabled' if rec.get('automation_id') else 'not created'}" \
            if rec["kind"] == "sequence" else f" status {b.get('status', '?')}"
        print(f"    {rel}: {rec['kind']},{extra}{'; ' + nums if nums else ''}")
    if latest.get("segments"):
        print(f"  segments (pull of {latest.get('at', '?')[:10]}):")
        for k, v in latest["segments"].items():
            print(f"    {k}: {v}")
    else:
        print("  segments: no pull yet")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("init")
    p.add_argument("--slug")
    p.add_argument("--from", dest="sender", help='"Name <user@domain>", on a domain verified in Resend')
    p.add_argument("--reply-to")
    p.add_argument("--domain", help="the company's site domain; links to it get UTM tags")
    p.add_argument("--postal-address", help="the sender's postal address, printed in every footer")
    p.add_argument("--utm-source", help="utm_source on own links, default email")
    p.add_argument("--segment", action="append", help="key=<Resend segment id>")
    p = sub.add_parser("check")
    p.add_argument("--slug")
    p.add_argument("--live", action="store_true", help="also ask Resend for the domain and segments")
    for name in ("render", "push", "automation"):
        p = sub.add_parser(name)
        p.add_argument("file")
        p.add_argument("--slug")
        if name == "render":
            p.add_argument("--no-verify", action="store_true", help="skip gtm.py verify (tests only)")
        else:
            p.add_argument("--dry-run", action="store_true")
    for name in ("pull", "report"):
        p = sub.add_parser(name)
        p.add_argument("--slug")
        if name == "report":
            p.add_argument("--json", action="store_true")
    args = ap.parse_args()
    root = find_root()
    # Keys live in the repo-root .env. override=False so an exported shell variable wins.
    load_dotenv(root / ".env", override=False)
    return {"init": cmd_init, "check": cmd_check, "render": cmd_render, "push": cmd_push,
            "automation": cmd_automation, "pull": cmd_pull, "report": cmd_report}[args.cmd](args, root)


if __name__ == "__main__":
    sys.exit(main())
