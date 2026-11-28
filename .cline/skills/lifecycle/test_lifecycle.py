#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "python-dotenv>=1.0", "markdown>=3.5"]
# ///
"""Offline tests for lifecycle.py. No network, no key: Resend is replaced by a recorder.

  uv run .cline/skills/lifecycle/test_lifecycle.py
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import lifecycle as L  # noqa: E402

failed = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global failed
    if not ok:
        failed += 1
        print(f"FAIL {name} {detail}")


# The one rule, held in the source: no code path can send, schedule or enable.
src = (HERE / "lifecycle.py").read_text()
code = "\n".join(l for l in src.splitlines() if not l.lstrip().startswith("#"))
for banned in ['"send"', "'send'", "scheduled_at", "/send", '"status": "enabled"', "/publish"]:
    check(f"source never holds {banned}", banned not in code)

CFG = {"from": "Team <hello@example.org>", "domain": "example.org",
       "postal_address": "1 Main St, Town, ST 00000, US", "segments": {"early": "seg_1"}}
BODY = ("We shipped the review queue this week. Read how it works at https://example.org/blog/queue "
        "and the outside take at https://news.example.com/a. Reply with what you would change first.")

with tempfile.TemporaryDirectory() as t:
    root = Path(t).resolve()
    (root / "research" / "acme" / "campaigns").mkdir(parents=True)
    (root / "company.md").write_text("---\nslug: acme\n---\n")
    d = root / "research" / "acme" / "lifecycle"
    (d / "emails").mkdir(parents=True)
    (d / "sequences").mkdir(parents=True)
    L.write_json(d / "config.json", CFG)

    # Frontmatter and UTM tagging.
    meta, body = L.split_front("---\nkind: broadcast\nsubject: \"Hi\"\nsegment: early\n---\nText\n")
    check("frontmatter parses", meta == {"kind": "broadcast", "subject": "Hi", "segment": "early"} and body == "Text\n", str(meta))
    tagged = L.tag_links(BODY, "example.org", "email", "c1")
    check("own links get UTM tags", "example.org/blog/queue?utm_source=email&utm_medium=email&utm_campaign=c1" in tagged, tagged)
    check("other links stay as written", "https://news.example.com/a." in tagged)

    # A good broadcast passes; its HTML carries the unsubscribe link and the address.
    good = d / "emails" / "2026-11-01-queue.md"
    good.write_text(f"---\nkind: broadcast\nsubject: The review queue shipped\npreheader: How it works\nsegment: early\n---\n\n{BODY}\n")
    _, emails, problems = L.gate(root, d, good, CFG, run_verify=False)
    check("good broadcast passes", problems == [], str(problems))
    check("html carries unsubscribe", L.UNSUBSCRIBE in emails[0]["html"] and L.UNSUBSCRIBE in emails[0]["text"])
    check("html carries the postal address", CFG["postal_address"] in emails[0]["html"])

    # Evidence tags never reach the reader.
    tagged_file = d / "emails" / "2026-11-01-tags.md"
    tagged_file.write_text(f"---\nkind: broadcast\nsubject: s\nsegment: early\n---\n\n{BODY} Most teams wait two days [S4].\n")
    _, emails, _ = L.gate(root, d, tagged_file, CFG, run_verify=False)
    check("evidence tags are stripped", "[S4]" not in emails[0]["html"] and "[S4]" not in emails[0]["text"])

    # Each gate holds.
    bad = d / "emails" / "2026-11-01-bad.md"
    bad.write_text("---\nkind: broadcast\nsubject: " + "x" * 90 + "\nsegment: nobody\n---\n\nToo short.\n")
    _, _, problems = L.gate(root, d, bad, CFG, run_verify=False)
    joined = " ".join(problems)
    check("long subject is held", "subject is 90" in joined, joined)
    check("unknown segment is held", "segment `nobody`" in joined, joined)
    check("short body is held", "under 20 words" in joined, joined)
    _, _, problems = L.gate(root, d, good, {**CFG, "postal_address": ""}, run_verify=False)
    check("missing postal address is held", any("postal_address" in p for p in problems), str(problems))

    # A sequence: steps from frontmatter, bodies from sections.
    seq = d / "sequences" / "welcome.md"
    seq.write_text("---\nkind: sequence\ntrigger: waitlist.joined\nsteps:\n"
                   "  - day0 | 0 | You are on the list\n  - day3 | 3 days | What we are building\n---\n\n"
                   f"## day0\n\n{BODY}\n\n## day3\n\n{BODY}\n")
    meta, emails, problems = L.gate(root, d, seq, CFG, run_verify=False)
    check("sequence passes", problems == [], str(problems))
    check("sequence has two emails", [e["key"] for e in emails] == ["day0", "day3"])
    body = L.automation_body("welcome", {"trigger": "waitlist.joined", "steps": [
        {"key": "day0", "delay": "0", "template_id": "t0"},
        {"key": "day3", "delay": "3 days", "template_id": "t3"}]})
    check("automation is created disabled", body["status"] == "disabled")
    check("automation waits before day3", [s["key"] for s in body["steps"]] == ["start", "day0", "wait_day3", "day3"], str(body["steps"]))

    # The plan gate: no Channels row for email refuses push and calls nothing.
    calls: list[tuple] = []
    L.api = lambda method, path, body=None, params=None: calls.append((method, path, body)) or {"id": f"id{len(calls)}"}
    plan = root / "research" / "acme" / "campaigns" / "plan.md"
    plan.write_text("# Plan\n\n## Channels\n\n| Channel | Why |\n|---|---|\n| LinkedIn | reach |\n\n## Next\n")
    args = argparse.Namespace(slug=None, file=str(good), dry_run=False)
    import os
    os.chdir(root)
    check("push refused when the plan has no email channel", L.cmd_push(args, root) == 1 and calls == [])

    plan.write_text("# Plan\n\n## Channels\n\n| Channel | Why |\n|---|---|\n| Email newsletter | owned list |\n")
    L.verify_gate = lambda root, d, path: (True, "")
    check("push succeeds once the plan admits email", L.cmd_push(args, root) == 0, str(calls))
    check("push created one broadcast and nothing else", [(m, p) for m, p, _ in calls] == [("POST", "/broadcasts")], str(calls))
    sent = calls[0][2]
    check("the broadcast body has no send or schedule field", not ({"send", "scheduled_at"} & set(sent)), str(sent.keys()))
    check("a second push does not create a second draft", L.cmd_push(args, root) == 0 and len(calls) == 1)
    import shutil
    shutil.rmtree(d / "work")
    check("the push record survives losing work/", L.cmd_push(args, root) == 0 and len(calls) == 1, str(calls))

    calls.clear()
    sargs = argparse.Namespace(slug=None, file=str(seq), dry_run=False)
    check("sequence push", L.cmd_push(sargs, root) == 0)
    check("sequence pushes unpublished templates only", [(m, p) for m, p, _ in calls] == [("POST", "/templates")] * 2, str(calls))
    st = json.loads((d / "pushed.json").read_text())
    check("state records template ids", len(st["pushed"][str(seq.relative_to(root))]["steps"]) == 2)

import contextlib
import io
with contextlib.redirect_stdout(io.StringIO()) as buf:
    rc = L.audience_selftest()
check("audience selftest: caps, backfill gate and no person field on disk", rc == 0, buf.getvalue()[-300:])

print(f"lifecycle: {failed} failed" if failed else "lifecycle: all pass")
sys.exit(1 if failed else 0)
