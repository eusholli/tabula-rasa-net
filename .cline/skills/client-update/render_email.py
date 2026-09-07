#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""client-update email renderer.

Turns the verify-gated <date>.md record into the paste-ready <date>.txt the user sends.
Deterministic and lossless in one direction, so the client copy provably matches the
gated record: nothing here writes prose, it only strips and reflows.

The two files exist because their constraints conflict. The .md is hard-wrapped near 100
columns because verify's untagged-statistic check runs per physical line, and it carries
[S#]/[A#]/[Inferred]/[Assumption] tags because the evidence rules require them. An email
needs neither: one paragraph per line so the mail client rewraps at the reader's width,
and no tags, because the client never sees our bookkeeping.

Usage:
  uv run render_email.py research/<slug>/client-update/<date>.md

Writes the sibling .txt and prints it. Exits 1 if any markdown or evidence syntax
survives the transform.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

# Everything from this sentinel to the end of file is the internal snapshot table and
# gate notes. It never reaches the client.
INTERNAL_SENTINEL = "<!-- internal -->"

# The appendix divider. Content below it is raw material for the user to trim, so it is
# passed through as lines rather than reflowed into paragraphs.
APPENDIX_DIVIDER = "--- Optional. Trim before sending. ---"

# Matches the bare forms ([S1], [A3], [Inferred]) and the qualified ones the evidence
# rules encourage ([Inferred: research/<slug>/work/spec-health.json], [S1, S4]). Anchored on
# the tag keyword so it never eats the appendix's [new] marker.
EVIDENCE_TAG = re.compile(r"\s*\[(?:S\d+|A\d+|Inferred|Assumption)[^\]]*\]")
MD_LINK = re.compile(r"\[([^\]]+)\]\(([^)]+)\)")
BOLD = re.compile(r"\*\*(.+?)\*\*")
ITALIC = re.compile(r"(?<!\*)\*([^*]+)\*(?!\*)")
HEADING = re.compile(r"^#{1,6}\s+")
BULLET = re.compile(r"^\s*[-*+]\s+")


def strip_frontmatter(text: str) -> str:
    if not text.startswith("---\n"):
        return text
    end = text.find("\n---", 4)
    if end == -1:
        return text
    return text[end + len("\n---") :].lstrip("\n")


def clean_inline(line: str) -> str:
    """Remove evidence tags and markdown emphasis from a single line."""
    line = EVIDENCE_TAG.sub("", line)
    line = MD_LINK.sub(r"\1 (\2)", line)
    line = BOLD.sub(r"\1", line)
    line = ITALIC.sub(r"\1", line)
    line = line.replace("`", "")
    # Tag removal leaves doubled spaces and orphaned spaces before punctuation.
    line = re.sub(r" {2,}", " ", line)
    line = re.sub(r" ([.,;:!?)])", r"\1", line)
    return line.rstrip()


def render(md: str) -> str:
    body = strip_frontmatter(md)
    body = body.split(INTERNAL_SENTINEL, 1)[0]

    main, _, appendix = body.partition(APPENDIX_DIVIDER)

    blocks = [render_block(b) for b in main.split("\n\n")]
    out = [b for b in blocks if b]

    if appendix.strip():
        out.append(APPENDIX_DIVIDER)
        # The appendix goes through the same block renderer as the body, which is what
        # keeps a wrapped appendix line from reaching the client broken across two lines.
        # One block per markdown block means the entries stay contiguous (the user trims
        # them individually, and blank lines between them would double the length on
        # screen) while any lead-in paragraph keeps its blank line.
        out.extend(b for b in (render_block(b) for b in appendix.split("\n\n")) if b)

    return "\n\n".join(out).strip() + "\n"


def render_block(block: str) -> str:
    """One markdown block to one output block.

    Prose paragraphs collapse to a single line so the mail client can rewrap them.
    Bullet lists keep one bullet per line, but a wrapped bullet's continuation lines
    are folded back onto their bullet.
    """
    lines = [ln for ln in block.splitlines() if ln.strip()]
    if not lines:
        return ""

    # Horizontal rules carry no meaning once the markdown is gone.
    if all(re.fullmatch(r"\s*[-*_]{3,}\s*", ln) for ln in lines):
        return ""

    if any(BULLET.match(ln) for ln in lines):
        # Assemble each wrapped bullet whole before cleaning it. Cleaning a continuation
        # line on its own strands the punctuation that followed a stripped tag, turning
        # "dates\n  [Inferred: ...]." into "dates ." rather than "dates."
        raw: list[str] = []
        for ln in lines:
            if BULLET.match(ln):
                raw.append(BULLET.sub("", ln, count=1).strip())
            elif raw:
                raw[-1] += " " + ln.strip()
            else:
                raw.append(ln.strip())
        bullets = ["- " + clean_inline(b) for b in raw]
        return "\n".join(b for b in bullets if b.strip("- "))

    if HEADING.match(lines[0]):
        return clean_inline(HEADING.sub("", lines[0]))

    # Table rows would be unreadable unwrapped, and the only table in the record lives
    # below the internal sentinel anyway. Drop any that reach here.
    if all(ln.lstrip().startswith("|") for ln in lines):
        return ""

    return clean_inline(" ".join(ln.strip() for ln in lines))


def check(text: str) -> list[str]:
    """Fail loudly rather than let markdown or bookkeeping reach a client."""
    problems = []
    for pattern, label in (
        (r"\[(?:S\d+|A\d+|Inferred|Assumption)", "evidence tag"),
        (r"\*\*", "bold markers"),
        (r"^#{1,6}\s", "markdown heading"),
        (r"—", "em dash"),
        (r"^\|", "table row"),
        # "closing both [A3] and [A4]" renders as "closing both and." A tag that carries
        # grammatical weight leaves a broken sentence once stripped, and the client would
        # be the one to notice. Tags belong at the end of a clause, not inside one.
        (r"\b(?:and|or|both|with|for|from|between)\s*[.,;:]", "dangling conjunction "
         "(an evidence tag was doing grammatical work in the .md)"),
        # Backstop for stripping residue the inline cleaner missed.
        (r"\s[.,;:!?]", "orphaned punctuation"),
        (r"\(\s*\)|\[\s*\]", "empty brackets"),
    ):
        if re.search(pattern, text, re.M):
            problems.append(label)
    return problems


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2

    src = Path(sys.argv[1])
    if not src.is_file():
        print(f"no such file: {src}", file=sys.stderr)
        return 2

    text = render(src.read_text(encoding="utf-8"))

    problems = check(text)
    if problems:
        print(
            f"render failed: {', '.join(problems)} survived the transform. "
            f"Fix {src} or this script; do not send the output.",
            file=sys.stderr,
        )
        return 1

    dst = src.with_suffix(".txt")
    dst.write_text(text, encoding="utf-8")
    print(text, end="")
    print(f"\n--- wrote {dst} ({len(text.split())} words) ---", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
