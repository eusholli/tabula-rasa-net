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
  pull        status and metrics for everything pushed, and segment counts (no addresses kept),
              then `audience`
  audience    new subscribers enriched through a vendor, classed by persona-contract.json and
              written to the CRM; the repo keeps counts only (data/audience/<date>.json)
  report      bounded digest for the model (--json for the raw numbers)

Usage:
  uv run .cline/skills/lifecycle/lifecycle.py init --from "Name <hello@example.org>" \\
      --domain example.org --postal-address "1 Main St, Town, ST 00000, US" \\
      --segment early-access=<Resend segment id>
  uv run .cline/skills/lifecycle/lifecycle.py render research/<slug>/lifecycle/emails/<file>.md
  uv run .cline/skills/lifecycle/lifecycle.py push <file> [--dry-run]
  uv run .cline/skills/lifecycle/lifecycle.py report
  uv run .cline/skills/lifecycle/lifecycle.py audience [--dry-run] [--limit N] [--backfill [--go]]
  uv run .cline/skills/lifecycle/lifecycle.py audience --setup      # CRM attributes, once
  uv run .cline/skills/lifecycle/lifecycle.py audience --selftest

Keys (repo-root .env):
  RESEND_API_KEY   Resend API key. Without it, `render` still gates and writes HTML, and
                   `push`, `automation`, `pull` and `check --live` stop with a notice.
  PERSON_ENRICH_PROVIDER  `apollo` or `clay-webhook`. Unset, `audience` enriches nobody and
                   counts subscribers by persona only where a contact carries a title.
  APOLLO_API_KEY   for `apollo`: People Enrichment by email, about one credit a match and
                   none when Apollo finds nothing.
  CLAY_WEBHOOK_URL for `clay-webhook`: the email is posted to a Clay table that enriches,
                   classes and writes the CRM itself; persona counts are read back from the CRM.
  AUDIENCE_ENRICH_DAILY_CAP  most enrichments a day, default 25. `--backfill` estimates the
                   cost of the existing list and spends only with `--go`.
  ATTIO_API_KEY    the CRM the person record goes to. Unset, nothing is written to a CRM.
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
# A channel name in the campaign plan's Channels table that admits this skill's work.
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
    """The campaign plan's Channels table decides whether this company emails anyone.
    A row whose channel name says email, newsletter, lifecycle or nurture admits it."""
    plan = d.parent / "campaigns" / "plan.md"
    if not plan.exists():
        return False, f"no campaign plan at {plan.relative_to(root)}"
    text = plan.read_text()
    m = re.search(r"^## Channels\s*$(.*?)(?=^## |\Z)", text, re.M | re.S)
    if not m:
        return False, "the campaign plan has no ## Channels section"
    rows = [l for l in m.group(1).splitlines() if l.startswith("|") and not re.match(r"^\|\s*:?-", l)]
    for row in rows[1:]:
        name = row.strip("|").split("|")[0]
        if EMAIL_CHANNEL_RE.search(name):
            return True, name.strip()
    return False, "the campaign plan's Channels table has no email, newsletter or lifecycle row"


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
    print(f"  {'✓' if ok else '~'} campaign plan: {why if not ok else 'admits ' + why}")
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
        print(f"push REFUSED: {why}. A campaigns Plan-mode session admits the channel first.")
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
    if cfg.get("segments"):
        try:
            limit = int(os.environ.get("AUDIENCE_ENRICH_DAILY_CAP") or 25)
            rep = audience_run(d, cfg, limit, False, False, False)
            log(d, f"audience: {rep['subscribers']} subscribed, {rep['new_7d']} new in 7 days, "
                   f"{rep['enriched']} enriched, {rep['capped']} over the cap")
        except (RuntimeError, httpx.HTTPError) as e:
            log(d, f"audience ERROR: {str(e)[:200]}")
    return 0


# --- audience: who subscribes, kept in the vendor and the CRM --------------------------
#
# The address, name and title of a subscriber are held in memory for one run and go only to
# the enrichment vendor and the CRM. The repo keeps counts by persona and a state file of
# SHA-256 hashes of Resend contact ids. `audience --selftest` fails if a person field reaches
# any file this writes.

APOLLO_API = "https://api.apollo.io/api/v1"
ATTIO_API = "https://api.attio.com/v2"
SENIORITY = ("c_suite", "founder", "owner", "partner", "vp", "head", "director", "manager",
             "senior", "entry", "intern")
CRM_FIELDS = (("persona", "text", "Persona from persona-contract.json (newsletter enrichment)"),
              ("seniority", "text", "Seniority as the enrichment vendor returned it"),
              ("newsletter_status", "text", "subscribed, unsubscribed"),
              ("newsletter_status_at", "timestamp", "When the newsletter status last changed"),
              ("contact_source", "text", "Where the contact came from (GDPR-ready)"))


def hid(contact_id: str) -> str:
    return hashlib.sha256(str(contact_id).encode()).hexdigest()[:24]


def list_contacts(cfg: dict) -> list[dict]:
    """Every contact in the config's segments, deduped by id: id, email, created_at,
    unsubscribed and any properties Resend returns. Held in memory only."""
    out: dict = {}
    for sid in (cfg.get("segments") or {}).values():
        after = None
        while True:
            page = api("GET", f"/segments/{sid}/contacts",
                       params={"limit": 100, **({"after": after} if after else {})})
            rows = page.get("data", [])
            for r in rows:
                out.setdefault(r["id"], r)
            if not page.get("has_more") or not rows:
                break
            after = rows[-1]["id"]
    return list(out.values())


def enrich_apollo(email: str) -> dict:
    """title, seniority, company domain, or {} when Apollo finds nobody. `credits` is 1 when
    Apollo returned demographic data, 0 otherwise (its stated rule, without phone reveal)."""
    key = os.environ.get("APOLLO_API_KEY", "").strip()
    r = httpx.post(f"{APOLLO_API}/people/match", json={"email": email}, timeout=30,
                   headers={"x-api-key": key, "User-Agent": UA, "Cache-Control": "no-cache"})
    if r.status_code >= 400:
        raise RuntimeError(f"Apollo people/match: HTTP {r.status_code} {r.text[:160]}")
    j = r.json()
    p = j.get("person") or {}
    if not p or j.get("match_confidence") == "none":
        return {"credits": 0}
    org = p.get("organization") or {}
    return {"title": p.get("title"), "seniority": p.get("seniority"),
            "domain": org.get("primary_domain"), "credits": 1}


def enrich_clay(email: str, status: str) -> dict:
    r = httpx.post(os.environ["CLAY_WEBHOOK_URL"].strip(), timeout=30,
                   json={"email": email, "newsletter_status": status, "source": "newsletter"},
                   headers={"User-Agent": UA})
    if r.status_code >= 400:
        raise RuntimeError(f"Clay webhook: HTTP {r.status_code}")
    return {"handed_off": True, "credits": None}


def attio_req(method: str, path: str, **kw) -> dict:
    r = httpx.request(method, ATTIO_API + path, timeout=30, **kw,
                      headers={"Authorization": f"Bearer {os.environ['ATTIO_API_KEY'].strip()}",
                               "User-Agent": UA})
    if r.status_code >= 400:
        raise RuntimeError(f"Attio {method} {path}: HTTP {r.status_code} {r.text[:200]}")
    return r.json() if r.content else {}


def crm_upsert(values: dict) -> None:
    attio_req("PUT", "/objects/people/records", params={"matching_attribute": "email_addresses"},
              json={"data": {"values": {k: v for k, v in values.items() if v not in (None, "")}}})


def crm_persona_counts() -> dict:
    """Newsletter people in the CRM by persona, for a Clay hand-off that classes there."""
    counts: dict = {}
    offset = 0
    while True:
        page = attio_req("POST", "/objects/people/records/query",
                         json={"filter": {"contact_source": "newsletter"}, "limit": 500,
                               "offset": offset}).get("data", [])
        for rec in page:
            v = ((rec.get("values") or {}).get("persona") or [{}])[0].get("value") or "pending"
            counts[v] = counts.get(v, 0) + 1
        if len(page) < 500:
            return counts
        offset += 500


def persona_contract(d: Path) -> dict | None:
    return read_json(d.parent / "gtm-os" / "persona-contract.json")


def persona_of(title, seniority, contract: dict | None) -> str:
    """Copied from gtm.py's persona_of: standalone scripts copy, never import."""
    if not title or not str(title).strip():
        return "unknown"
    if not contract:
        return "unclassified"
    sen = (seniority or "").lower()
    for p in contract.get("personas") or []:
        if any(re.search(t, title, re.I) for t in p["titles"]) and \
                (not p["seniority"] or not sen or sen in p["seniority"]):
            return p["id"]
    return "other"


def tally(entries: list[dict], key: str) -> dict:
    out: dict = {}
    for e in entries:
        out[e.get(key) or "unknown"] = out.get(e.get(key) or "unknown", 0) + 1
    return dict(sorted(out.items()))


def target_share(by: dict, contract: dict | None) -> float | None:
    if not contract:
        return None
    targets = {p["id"] for p in contract.get("personas") or [] if p.get("target")}
    n = sum(by.values())
    return round(sum(v for k, v in by.items() if k in targets) / n, 3) if n else None


def audience_run(d: Path, cfg: dict, limit: int, backfill: bool, go: bool, dry: bool) -> dict:
    now = dt.datetime.now(dt.timezone.utc)
    today = now.date().isoformat()
    provider = (os.environ.get("PERSON_ENRICH_PROVIDER") or "").strip().lower()
    have_key = {"apollo": bool(os.environ.get("APOLLO_API_KEY", "").strip()),
                "clay-webhook": bool(os.environ.get("CLAY_WEBHOOK_URL", "").strip())}.get(provider, False)
    crm = bool(os.environ.get("ATTIO_API_KEY", "").strip())
    contract = persona_contract(d)
    stf = d / "audience-state.json"
    st = read_json(stf, {}) or {}
    seen: dict = st.setdefault("seen", {})
    first_run = not seen
    spent_today = (st.get("spent") or {}).get(today, 0)
    room = max(0, limit - spent_today)
    contacts = list_contacts(cfg)
    report = {"at": now.isoformat(timespec="seconds"), "provider": provider or None,
              "crm": "attio" if crm else None, "contract": (contract or {}).get("version"),
              "enriched": 0, "credits": 0, "handed_off": 0, "errors": 0, "cap": limit,
              "capped": 0, "unsubscribed_new": 0}
    work = []
    for c in contacts:
        h = hid(c["id"])
        status = "unsubscribed" if c.get("unsubscribed") else "subscribed"
        rec = seen.get(h)
        if rec is None:
            # A contact on the list before the first run is the backlog: a baseline, not new.
            rec = {"first_seen": today if not first_run else None, "created": str(c.get("created_at") or "")[:10],
                   "status": status, "persona": None, "seniority": None,
                   "backlog": first_run}
            seen[h] = rec
            work.append((c, rec, status, True))
        elif rec.get("status") != status:
            report["unsubscribed_new"] += status == "unsubscribed"
            rec["status"], rec["status_at"] = status, today
            work.append((c, rec, status, False))
        elif rec.get("persona") is None and (not rec.get("backlog") or backfill):
            work.append((c, rec, status, False))
    todo = [w for w in work if w[1].get("persona") is None and (backfill or not w[1].get("backlog"))]
    report["to_enrich"] = len(todo)
    report["backlog"] = sum(1 for r in seen.values() if r.get("backlog") and r.get("persona") is None)
    if backfill and not go:
        report["estimate"] = {"contacts": report["backlog"], "credits_at_most": report["backlog"],
                              "note": "Apollo charges a credit only when it finds the person; "
                                      "rerun with --go to spend, at most the daily cap per run"}
        return report
    for c, rec, status, _new in work:
        props = c.get("properties") or {}
        info: dict = {}
        if rec.get("persona") is None and (backfill or not rec.get("backlog")):
            if provider and have_key and not dry:
                if room <= 0:
                    # Over the cap: left unclassified for the next run, never guessed.
                    report["capped"] += 1
                    continue
                else:
                    try:
                        info = enrich_apollo(c["email"]) if provider == "apollo" else \
                            enrich_clay(c["email"], status)
                        room -= 1
                        report["enriched"] += 1
                        report["credits"] += info.get("credits") or 0
                        report["handed_off"] += bool(info.get("handed_off"))
                        st.setdefault("spent", {})[today] = st.get("spent", {}).get(today, 0) + 1
                    except (RuntimeError, httpx.HTTPError) as e:
                        report["errors"] += 1
                        report["last_error"] = str(e)[:160]
                        continue
            title = info.get("title") or props.get("title") or props.get("job_title")
            if info.get("handed_off"):
                rec["persona"] = "pending"
            elif info or title or (provider and have_key and not dry):
                rec["persona"] = persona_of(title, info.get("seniority"), contract)
                sen = str(info.get("seniority") or "").lower()
                rec["seniority"] = sen if sen in SENIORITY else ("unknown" if not sen else "other")
        if crm and not dry and provider != "clay-webhook":
            try:
                crm_upsert({"email_addresses": [c["email"]], "job_title": info.get("title"),
                            "persona": rec.get("persona"), "seniority": rec.get("seniority"),
                            "newsletter_status": status,
                            "newsletter_status_at": now.isoformat(timespec="seconds"),
                            "contact_source": "newsletter"})
            except (RuntimeError, httpx.HTTPError) as e:
                report["errors"] += 1
                report["last_error"] = str(e)[:160]
    active = [r for r in seen.values() if r.get("status") == "subscribed"]
    week_ago = (now.date() - dt.timedelta(days=7)).isoformat()
    new7 = [r for r in seen.values() if (r.get("first_seen") or "") > week_ago]
    by_all = tally([r for r in active if r.get("persona")], "persona")
    if provider == "clay-webhook" and crm and not dry:
        try:
            by_all = crm_persona_counts()
        except (RuntimeError, httpx.HTTPError) as e:
            report["last_error"] = str(e)[:160]
    by_new = tally([r for r in new7 if r.get("persona")], "persona")
    report.update({
        "subscribers": len(active), "unsubscribed": sum(1 for r in seen.values() if r.get("status") == "unsubscribed"),
        "new_7d": len(new7), "by_persona": by_all, "by_persona_new_7d": by_new,
        "by_seniority": tally([r for r in active if r.get("seniority")], "seniority"),
        "not_classified": sum(1 for r in active if not r.get("persona")),
        "target_share": target_share({k: v for k, v in by_all.items() if k != "pending"}, contract),
        "target_share_new_7d": target_share(by_new, contract)})
    if not dry:
        st["last_run"] = report["at"]
        st["spent"] = {k: v for k, v in (st.get("spent") or {}).items() if k >= week_ago}
        write_json(stf, st)
        write_json(d / "data" / "audience" / f"{today}.json", report)
    return report


def cmd_audience(args, root: Path) -> int:
    if getattr(args, "selftest", False):
        return audience_selftest()
    d = home(root, args.slug)
    if getattr(args, "setup", False):
        if not os.environ.get("ATTIO_API_KEY", "").strip():
            sys.exit("notice: ATTIO_API_KEY is not set; no CRM attributes created.")
        have = {a.get("api_slug") for a in attio_req("GET", "/objects/people/attributes").get("data", [])}
        made = []
        for slug, typ, desc in CRM_FIELDS:
            if slug not in have:
                attio_req("POST", "/objects/people/attributes", json={"data": {
                    "title": slug.replace("_", " ").capitalize(), "description": desc,
                    "api_slug": slug, "type": typ, "is_required": False, "is_unique": False,
                    "is_multiselect": False, "config": {}}})
                made.append(slug)
        print(f"Attio people attributes: {', '.join(made) or 'all present'}")
        return 0
    cfg = load_config(d)
    resend_key()
    limit = args.limit if args.limit is not None else int(os.environ.get("AUDIENCE_ENRICH_DAILY_CAP") or 25)
    rep = audience_run(d, cfg, limit, args.backfill, args.go, args.dry_run)
    if not rep.get("provider"):
        log(d, "audience: no PERSON_ENRICH_PROVIDER; counted without enrichment")
    if rep.get("estimate"):
        e = rep["estimate"]
        print(f"backfill estimate: {e['contacts']} contact(s), at most {e['credits_at_most']} "
              f"credit(s). {e['note']}.")
        return 0
    log(d, f"audience{' (dry run)' if args.dry_run else ''}: {rep['subscribers']} subscribed, "
           f"{rep['new_7d']} new in 7 days, {rep['enriched']} enriched ({rep['credits']} credits), "
           f"{rep['capped']} over the cap, {rep['backlog']} in the backlog, {rep['errors']} error(s)")
    return 1 if rep["errors"] and not rep["enriched"] else 0


def audience_selftest() -> int:
    import tempfile
    g = globals()
    people = [{"id": f"c{i}", "email": f"person{i}@acme-fixture.test", "first_name": "Fixturename",
               "created_at": "2026-11-20T00:00:00Z", "unsubscribed": False} for i in range(4)]
    calls = {"apollo": 0, "crm": []}

    def fake_list(cfg):
        return [dict(p) for p in people]

    def fake_apollo(email):
        calls["apollo"] += 1
        i = int(email[6])
        return [{"title": "VP Engineering at Fixturecorp", "seniority": "vp", "credits": 1},
                {"title": "Staff Engineer", "seniority": "senior", "credits": 1},
                {"title": "Account Executive", "seniority": "senior", "credits": 1},
                {"credits": 0}][i % 4]

    def fake_upsert(values):
        calls["crm"].append(values)
    saved = {k: g[k] for k in ("list_contacts", "enrich_apollo", "crm_upsert")}
    g.update(list_contacts=fake_list, enrich_apollo=fake_apollo, crm_upsert=fake_upsert)
    env = {k: os.environ.get(k) for k in ("PERSON_ENRICH_PROVIDER", "APOLLO_API_KEY", "ATTIO_API_KEY")}
    os.environ.update(PERSON_ENRICH_PROVIDER="apollo", APOLLO_API_KEY="x", ATTIO_API_KEY="x")
    ok = True

    def check(cond, msg):
        nonlocal ok
        print(("PASS " if cond else "FAIL ") + msg)
        ok = ok and bool(cond)
    try:
        with tempfile.TemporaryDirectory() as t:
            d = Path(t) / "research" / "s" / "lifecycle"
            (d.parent / "gtm-os").mkdir(parents=True)
            write_json(d.parent / "gtm-os" / "persona-contract.json", {"version": "fx@1", "personas": [
                {"id": "cto", "target": True, "titles": [r"\bvp\b.*engineering", r"\bcto\b"], "seniority": []},
                {"id": "senior-engineer", "target": True, "titles": [r"staff|senior.*engineer"], "seniority": []}]})
            cfg = {"segments": {"news": "seg"}}
            r1 = audience_run(d, cfg, 25, False, False, False)
            check(r1["enriched"] == 0 and r1["backlog"] == 4, "first run: the existing list is a backlog, nothing spent")
            r2 = audience_run(d, cfg, 25, True, False, False)
            check(calls["apollo"] == 0 and r2["estimate"]["contacts"] == 4, "backfill without --go estimates and spends nothing")
            people.extend({"id": f"n{i}", "email": f"person{i}@new-fixture.test", "first_name": "Fixturename",
                           "created_at": "2026-11-27T00:00:00Z", "unsubscribed": False} for i in range(3))
            r3 = audience_run(d, cfg, 2, False, False, False)
            check(r3["enriched"] == 2 and r3["capped"] == 1, "the daily cap stops the third enrichment")
            r4 = audience_run(d, cfg, 2, False, False, False)
            check(r4["enriched"] == 0 and r4["capped"] == 1, "a second run the same day respects the spent cap")
            r5 = audience_run(d, cfg, 10, True, True, False)
            check(r5["by_persona"].get("cto") and r5["by_persona"].get("other"), "backfill --go classes the backlog")
            check(r5["by_persona"].get("unknown") is not None, "no title from the vendor is unknown, never a guess")
            check(all(v.get("contact_source") == "newsletter" for v in calls["crm"]), "every CRM record carries contact_source newsletter")
            people[0]["unsubscribed"] = True
            r6 = audience_run(d, cfg, 10, False, False, True)
            check(r6["unsubscribed_new"] == 1, "an unsubscribe is a status change")
            check(not (d / "data" / "audience").exists() or len(list((d / "data" / "audience").glob("*.json"))) == 1,
                  "a dry run writes no new file")
            blob = "".join(f.read_text() for f in Path(t).rglob("*.json") if "gtm-os" not in str(f))
            leak = re.search(r"\w@[\w-]+\.|fixture\.test|Fixturename|Fixturecorp|Engineer|Executive", blob)
            check(not leak, f"no address, name, company or title in any file written{' (found ' + leak.group(0) + ')' if leak else ''}")
    finally:
        g.update(saved)
        for k, v in env.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v
    return 0 if ok else 1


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
    print(f"  campaign plan: {'admits ' + why if admitted else why}")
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
    aud = sorted((d / "data" / "audience").glob("*.json")) if (d / "data" / "audience").exists() else []
    if aud:
        a = read_json(aud[-1], {})
        print(f"  audience ({a.get('at', '?')[:10]}): {a.get('subscribers')} subscribed, "
              f"{a.get('new_7d')} new in 7 days, target share {a.get('target_share')}, "
              f"by persona {a.get('by_persona')}, {a.get('backlog')} not yet enriched")
    else:
        print("  audience: never run")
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
    p = sub.add_parser("audience")
    p.add_argument("--slug")
    p.add_argument("--limit", type=int, help="most enrichments this run, default AUDIENCE_ENRICH_DAILY_CAP or 25")
    p.add_argument("--backfill", action="store_true", help="the list as it stood at the first run: estimate only")
    p.add_argument("--go", action="store_true", help="with --backfill, spend")
    p.add_argument("--dry-run", action="store_true", help="count and classify nothing new; write nothing")
    p.add_argument("--setup", action="store_true", help="create the CRM person attributes")
    p.add_argument("--selftest", action="store_true")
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
            "automation": cmd_automation, "pull": cmd_pull, "audience": cmd_audience,
            "report": cmd_report}[args.cmd](args, root)


if __name__ == "__main__":
    sys.exit(main())
