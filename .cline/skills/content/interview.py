#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "python-dotenv>=1.0"]
# ///
"""content-interviewer engine: the deterministic half of an interview-built piece.

Why this is a script: an AI detector reads whose wording carries a text, not whose ideas it
holds, so the measure that matters is how much of the piece is the author's own wording and
whether every sentence the model wrote traces to something the author said. Asking a model
to judge either produces a plausible number. These are counted here instead, and the
session model does only the judgment no count can reach (the reasoning rubric, the gap
round). See references/own-words.md for the evidence.

An interview lives in one directory, research/<slug>/authors/<author>/interviews/<date>-<subject>/:
brief.json (fact_sheet, questions, briefings), answers.jsonl (verbatim, append-only),
the drafts, and gates.json.

Usage:
  uv run interview.py record DIR ID [--kind main|interesting|gap|sweep|gapfill] < transcript.txt
  uv run interview.py status DIR
  uv run interview.py ownwords DIR FILE           # own-words coverage, overall and worst window
  uv run interview.py mark DIR FILE [--write]     # [AI]-mark sentences the author did not say
  uv run interview.py trace DIR FILE              # each model sentence must trace to an answer or fact
  uv run interview.py excerpts DIR                # briefing quotes must be verbatim in their source
  uv run interview.py bank AUTHOR_DIR TERM [TERM ...]
  uv run interview.py gates DIR FILE [--budget 0.15]   # ownwords + mark + trace -> gates.json; exits 1 on failure
  uv run interview.py pangram FILE [--go]         # dry run unless --go; one call per invocation
"""
import argparse
import hashlib
import json
import os
import re
import sys
import time
from datetime import datetime
from pathlib import Path

# Thresholds. The own-words gate is provisional, from eight scored pieces in the method's
# first experiments: every piece at or above both lines passed the detector, every piece
# below failed. The AI-share budget starts at 15% because the one piece that passed at 100%
# human carried 12%. The trace bar was set by a positive and a negative control (own-words.md).
GATE_OVERALL, GATE_WINDOW = 0.40, 0.10
AI_BUDGET = 0.15
OWN_SENTENCE = 0.5     # a sentence below this own-words share is marked [AI]
ECHO_WARN = 0.30       # an answer this much inside a 4-gram of its briefing was read out
# A model sentence traces when one source holds TRACE_BEST of its content stems and all the
# sources together hold TRACE_UNION. Controls on the first passing piece: its seven model
# sentences scored 91-100% on both; two injected source-paper mechanisms the author never
# voiced scored 20%/53% and 31%/69%. Every bar from 0.3 to 0.7 separated them.
TRACE_BEST, TRACE_UNION = 0.6, 0.85
WINDOW, STEP, NGRAM = 150, 25, 4

STOP = set("""a about above after again against all am an and any are as at be because been before being
below between both but by can could did do does doing down during each few for from further had has have
having he her here hers herself him himself his how i if in into is it its itself just me more most my
myself no nor not now of off on once only or other our ours ourselves out over own same she should so some
such than that the their theirs them themselves then there these they this those through to too under
until up very was we were what when where which while who whom why will with would you your yours yourself
yourselves also one two get gets got make makes made way ways thing things much many every even still
really actually lot lots kind sort""".split())


def find_root() -> Path:
    """Walk up for a dir containing research/ or .git, else cwd. Copied from gtm.py's finder:
    standalone single-file scripts copy these lines rather than import a shared module."""
    cur = Path.cwd().resolve()
    for cand in [cur, *cur.parents]:
        if (cand / "research").is_dir() or (cand / ".git").is_dir():
            return cand
    return cur


def toks(s: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", s.lower().replace("’", "'"))


def cover(out: str, src: str, n: int = NGRAM) -> tuple[int, float, float]:
    """Share of `out`'s words inside an n-gram of `src`: (words, overall, worst window).

    A text shorter than the window is scored over its own length, so a 60-word post is not
    capped at 40%. An empty text scores zero rather than dividing by zero."""
    o, s = toks(out), toks(src)
    if not o:
        return 0, 0.0, 0.0
    grams = {tuple(s[i:i + n]) for i in range(len(s) - n + 1)}
    c = [0] * len(o)
    for i in range(len(o) - n + 1):
        if tuple(o[i:i + n]) in grams:
            for j in range(i, i + n):
                c[j] = 1
    w = min(WINDOW, len(o))
    wins = [sum(c[i:i + w]) / w for i in range(0, len(o) - w + 1, STEP)]
    return len(o), sum(c) / len(c), min(wins)


def body(text: str) -> str:
    """The prose a reader sees: no frontmatter, no internal appendix, no reference table,
    no [AI] marks, no citation numbers, no [CITE]/[GAP] placeholders."""
    text = re.sub(r"^---\n.*?\n---\n", "", text, flags=re.S)
    cut = re.search(r"^##\s+(?:.*not for external.*|References\b.*)$", text, re.M | re.I)
    if cut:
        text = text[:cut.start()]
    text = re.sub(r"\[/?AI\]", " ", text)
    text = re.sub(r"\s*\[(?:CITE|GAP):[^\]]*\]", "", text)
    text = re.sub(r"\[\d+(?:,\s*\d+)*\]", "", text)
    return re.sub(r"[ \t]{2,}", " ", text)


def mark(text: str, author: str) -> tuple[str, float]:
    """Wrap sentences that are mostly not the author's words in [AI] ... [/AI]; return the
    marked text and the AI word share. Headings and sentences under four words are exempt."""
    out, ai_words, words = [], 0, 0
    for para in text.split("\n\n"):
        res = []
        for s in re.split(r"(?<=[.!?])\s+", para):
            n = len(s.split())
            words += n
            own = cover(s, author)[1] if len(toks(s)) >= 4 else 1.0
            if own < OWN_SENTENCE and not s.startswith("#"):
                ai_words += n
                res.append(f"[AI] {s} [/AI]")
            else:
                res.append(s)
        out.append(" ".join(res))
    return "\n\n".join(out), ai_words / max(words, 1)


def stem(w: str) -> str:
    """A suffix stripper, deliberately crude: it only has to make 'owning' meet 'owned'."""
    for suf in ("ations", "ation", "ments", "ment", "ings", "ing", "ies", "ied", "ers", "er",
                "ed", "es", "ly", "s"):
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            w = w[: -len(suf)]
            break
    return w[:6]


def content_stems(s: str) -> set[str]:
    words = (re.sub(r"'s?$", "", w) for w in toks(s))
    return {stem(w) for w in words if w not in STOP and len(w) > 2 and not w.isdigit()}


# ---------------------------------------------------------------- interview files

def load(d: Path) -> tuple[dict, list[dict]]:
    bf = d / "brief.json"
    brief = json.loads(bf.read_text()) if bf.exists() else {}
    af = d / "answers.jsonl"
    answers = [json.loads(l) for l in af.read_text(encoding="utf-8").splitlines() if l.strip()] if af.exists() else []
    return brief, answers


def author_text(answers: list[dict]) -> str:
    return "\n".join(a["text"] for a in answers)


def briefings(brief: dict) -> dict[str, dict]:
    """Briefings shown to the author before a question, keyed by question id. The legacy
    `gaps` list (one briefing per gap question) reads the same way."""
    items = brief.get("briefings") or brief.get("gaps") or []
    return {b["id"]: b for b in items}


def briefing_text(b: dict) -> str:
    return "\n".join([e["quote"] for e in b.get("excerpts", [])]
                     + [t["definition"] for t in b.get("terms", [])])


def sources(brief: dict, answers: list[dict]) -> list[tuple[str, str]]:
    """What a model-written sentence may draw on: an answer, a fact-sheet item, or a briefing
    excerpt (usable only where the author referred to it, which the session checks)."""
    out = [(a["id"], a["text"]) for a in answers]
    out += [(f["id"], f["text"]) for f in brief.get("fact_sheet", [])]
    for bid, b in briefings(brief).items():
        out += [(f"{bid}.{i}", e["quote"]) for i, e in enumerate(b.get("excerpts", []), 1)]
    return out


def base_id(i: str) -> str:
    return re.sub(r"[a-z]+$", "", i)


# ---------------------------------------------------------------- commands

def cmd_record(a) -> None:
    text = sys.stdin.read().strip()
    if not text:
        sys.exit("empty transcript; nothing saved")
    d = Path(a.dir)
    d.mkdir(parents=True, exist_ok=True)
    row = {"id": a.id, "kind": a.kind, "text": text, "at": datetime.now().isoformat(timespec="seconds")}
    with open(d / "answers.jsonl", "a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"saved {a.id}: {len(text.split())} words")
    brief, _ = load(d)
    b = briefings(brief).get(base_id(a.id))
    if b:
        echo = cover(text, briefing_text(b))[1]
        print(f"echo of briefing: {echo:.0%}" + ("  WARNING: reads like the briefing; ask the author "
                                                 "to say it their own way" if echo > ECHO_WARN else ""))


def cmd_status(a) -> None:
    brief, answers = load(Path(a.dir))
    done = {x["id"] for x in answers}
    qs = brief.get("questions", []) + [{"id": k, "text": v.get("question", "")} for k, v in briefings(brief).items()]
    for q in qs:
        subs = sorted(i for i in done if i != q["id"] and base_id(i) == q["id"])
        print(f"{'x' if q['id'] in done else ' '} {q['id']} {q['text']}" + (f"  [+{', '.join(subs)}]" if subs else ""))
    known = {q["id"] for q in qs}
    extra = sorted(i for i in done if base_id(i) not in known)
    if extra:
        print("other:", ", ".join(extra))
    print(f"author words: {sum(len(x['text'].split()) for x in answers)}")


def cmd_ownwords(a) -> None:
    _, answers = load(Path(a.dir))
    n, overall, worst = cover(body(Path(a.file).read_text()), author_text(answers))
    ok = overall >= GATE_OVERALL and worst >= GATE_WINDOW
    print(f"words={n} own_words={overall:.0%} worst_window={worst:.0%} "
          f"gate={'pass' if ok else 'FAIL'} (>= {GATE_OVERALL:.0%} / {GATE_WINDOW:.0%})")


def cmd_mark(a) -> None:
    _, answers = load(Path(a.dir))
    f = Path(a.file)
    marked, share = mark(body(f.read_text()), author_text(answers))
    if a.write:
        out = f.with_name(f.stem + "_marked.md")
        out.write_text(marked + "\n")
        print(f"wrote {out}")
    else:
        print(marked)
    print(f"\nai_marked={share:.1%} budget={AI_BUDGET:.0%} {'pass' if share <= AI_BUDGET else 'OVER'}")


def trace(text: str, brief: dict, answers: list[dict], bar: float) -> list[dict]:
    """Every [AI] sentence: its best-matching source and the share of its content stems found
    there. A sentence below `bar` carries substance the author never gave."""
    srcs = [(i, content_stems(t)) for i, t in sources(brief, answers)]
    allstems = set().union(*(s for _, s in srcs)) if srcs else set()
    marked, _ = mark(text, author_text(answers))
    out = []
    for s in re.findall(r"\[AI\] (.*?) \[/AI\]", marked, re.S):
        cs = content_stems(s)
        if not cs:
            continue
        best_id, best = max(((i, len(cs & st) / len(cs)) for i, st in srcs), key=lambda x: x[1], default=("", 0.0))
        missing = sorted(cs - allstems)
        out.append({"sentence": s, "best": best_id, "share": round(best, 2),
                    "union": round(1 - len(missing) / len(cs), 2), "missing": missing,
                    "traced": best >= bar and len(missing) / len(cs) <= 1 - TRACE_UNION})
    return out


def cmd_trace(a) -> None:
    brief, answers = load(Path(a.dir))
    rows = trace(body(Path(a.file).read_text()), brief, answers, a.bar)
    bad = [r for r in rows if not r["traced"]]
    for r in rows if a.all else bad:
        print(f"{'ok ' if r['traced'] else 'NO '} {r['share']:.0%} best={r['best']} union={r['union']:.0%} "
              f"missing={r['missing']}\n    {r['sentence'][:160]}")
    print(f"model sentences={len(rows)} untraced={len(bad)}")
    sys.exit(1 if bad else 0)


def cmd_excerpts(a) -> None:
    """Briefing quotes are evidence the author reads, so each must be in its source character
    for character (whitespace and emphasis aside). Source: a file path, or a URL looked up in
    the shared page cache."""
    d = Path(a.dir)
    brief, _ = load(d)
    root = find_root()
    cache = None

    def norm(t: str) -> str:
        return re.sub(r"\s+", " ", t.replace("**", "").replace("’", "'")).strip()

    def source_text(src: str) -> str | None:
        nonlocal cache
        if src.startswith("http"):
            if cache is None:
                cache = {}
                for p in (root / "research/.cache/pages").glob("*.json"):
                    try:
                        r = json.loads(p.read_text())
                        cache[r.get("url")] = r.get("text") or ""
                    except (json.JSONDecodeError, OSError):
                        continue
            return cache.get(src)
        p = Path(src).expanduser()
        p = p if p.is_absolute() else root / p
        return p.read_text(encoding="utf-8") if p.exists() else None

    bad = 0
    for bid, b in briefings(brief).items():
        for e in b.get("excerpts", []):
            src = e.get("source") or brief.get("source", "")
            t = source_text(src) if src else None
            if t is None:
                print(f"?? {bid}: source not found: {src or '(none named)'}")
                bad += 1
            elif norm(e["quote"]) not in norm(t):
                print(f"NO {bid}: not verbatim in {src}: {e['quote'][:90]}")
                bad += 1
    print(f"excerpts unverified={bad}")
    sys.exit(1 if bad else 0)


def cmd_bank(a) -> None:
    """Earlier answers by this author that mention every term: what they have already said,
    to brief from or to reuse in their own words, never to paraphrase."""
    terms = [t.lower() for t in a.terms]
    hits = 0
    for f in sorted(Path(a.author_dir).glob("interviews/*/answers.jsonl")):
        for l in f.read_text(encoding="utf-8").splitlines():
            if not l.strip():
                continue
            r = json.loads(l)
            low = r["text"].lower()
            if all(t in low for t in terms):
                hits += 1
                i = low.find(terms[0])
                print(f"{f.parent.name} {r['id']}: …{r['text'][max(0, i - 120):i + 280]}…\n")
    print(f"answers matching: {hits}")


def cmd_gates(a) -> None:
    d = Path(a.dir)
    brief, answers = load(d)
    f = Path(a.file)
    text = body(f.read_text())
    author = author_text(answers)
    n, overall, worst = cover(text, author)
    marked, share = mark(text, author)
    rows = trace(text, brief, answers, a.bar)
    untraced = [r["sentence"] for r in rows if not r["traced"]]
    checks = {"own_words": overall >= GATE_OVERALL, "worst_window": worst >= GATE_WINDOW,
              "ai_share": share <= a.budget, "trace": not untraced}
    rep = {"file": str(f), "at": datetime.now().isoformat(timespec="seconds"), "words": n,
           "own_words": round(overall, 3), "worst_window": round(worst, 3), "ai_marked_share": round(share, 3),
           "budget": a.budget, "untraced": untraced, "checks": checks, "passed": all(checks.values())}
    (d / "gates.json").write_text(json.dumps(rep, indent=1, ensure_ascii=False))
    f.with_name(f.stem + "_marked.md").write_text(marked + "\n")
    print(f"words={n} own_words={overall:.0%} worst_window={worst:.0%} ai_marked={share:.1%} "
          f"untraced={len(untraced)}  " + " ".join(f"{k}={'pass' if v else 'FAIL'}" for k, v in checks.items()))
    sys.exit(0 if rep["passed"] else 1)


def cmd_pangram(a) -> None:
    """One detector call, only with --go, cached by text so the same text is never paid twice.
    Scored last, once per finished candidate: a loop against the detector would teach the
    edit to the detector rather than to the reader."""
    text = body(Path(a.file).read_text()).strip()
    model = "pangram-4"
    cache = find_root() / "research/.cache/pangram"
    key = cache / (hashlib.sha1(f"{model}\n{text}".encode()).hexdigest() + ".json")
    if key.exists():
        res = json.loads(key.read_text())
    elif not a.go:
        print(f"dry run: {len(text.split())} words would be scored. Add --go to spend one call "
              "(PANGRAM_API_KEY), or paste the text into the Pangram web UI.")
        return
    else:
        api_key = os.environ.get("PANGRAM_API_KEY")
        if not api_key:
            sys.exit("PANGRAM_API_KEY not set: score it in the Pangram web UI and record the result by hand")
        import httpx
        base, hdr = "https://text.external-api.pangram.com", {"x-api-key": api_key}
        with httpx.Client(timeout=60, headers=hdr) as c:
            r = c.post(f"{base}/task", json={"text": text, "model": model})
            if r.status_code != 200:
                sys.exit(f"Pangram: HTTP {r.status_code}")
            task = r.json()["task_id"]
            for _ in range(120):
                res = c.get(f"{base}/task/{task}").json()
                if res.get("stage") in ("STAGE_SUCCESS", "STAGE_FAILED"):
                    break
                time.sleep(2)
            else:
                sys.exit(f"Pangram task {task} did not finish")
        if res.get("stage") != "STAGE_SUCCESS":
            sys.exit(f"Pangram task {task} failed")
        cache.mkdir(parents=True, exist_ok=True)
        key.write_text(json.dumps(res, ensure_ascii=False))
    ai = round(res.get("fraction_ai", 0) + res.get("fraction_ai_assisted", 0), 3)
    print(f"pangram: {res.get('prediction_short', '?')} ai={ai:.0%} human={res.get('fraction_human', 0):.0%}")


def main() -> None:
    from dotenv import load_dotenv
    # Keys live in the repo-root .env. override=False so an exported shell variable wins.
    load_dotenv(find_root() / ".env", override=False)
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("record"); r.add_argument("dir"); r.add_argument("id")
    r.add_argument("--kind", default="main", choices=["main", "interesting", "gap", "sweep", "gapfill"])
    s = sub.add_parser("status"); s.add_argument("dir")
    o = sub.add_parser("ownwords"); o.add_argument("dir"); o.add_argument("file")
    m = sub.add_parser("mark"); m.add_argument("dir"); m.add_argument("file"); m.add_argument("--write", action="store_true")
    t = sub.add_parser("trace"); t.add_argument("dir"); t.add_argument("file")
    t.add_argument("--bar", type=float, default=TRACE_BEST); t.add_argument("--all", action="store_true")
    e = sub.add_parser("excerpts"); e.add_argument("dir")
    b = sub.add_parser("bank"); b.add_argument("author_dir"); b.add_argument("terms", nargs="+")
    g = sub.add_parser("gates"); g.add_argument("dir"); g.add_argument("file")
    g.add_argument("--budget", type=float, default=AI_BUDGET); g.add_argument("--bar", type=float, default=TRACE_BEST)
    p = sub.add_parser("pangram"); p.add_argument("file"); p.add_argument("--go", action="store_true")
    a = ap.parse_args()
    {"record": cmd_record, "status": cmd_status, "ownwords": cmd_ownwords, "mark": cmd_mark,
     "trace": cmd_trace, "excerpts": cmd_excerpts, "bank": cmd_bank, "gates": cmd_gates,
     "pangram": cmd_pangram}[a.cmd](a)


if __name__ == "__main__":
    main()
