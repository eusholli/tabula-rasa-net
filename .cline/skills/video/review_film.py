#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.0", "pillow>=11.0"]
# ///
"""video review renderer and timing gate.

Reads a rendered film and its captions file and writes the evidence a reviewer looks at
beside watching the film, so a line's timing and legibility are measured rather than guessed:

  contact.png   one labelled frame per caption, taken once the line has landed
  phone.png     the same frames at 360 px wide, the size most viewers will see
  strip-<t>.png twelve consecutive frames around each of the fastest moves
  compare.png   with --against, this film beside an earlier one, frame for frame at the same
                fraction of each film's length, so a draft is judged against the one it must beat
  captions.md   every on-screen line, checked by `gtm.py verify` like any other prose

Two checks exit non-zero, because a failing check is what makes a rule hold:

  1. A line lands on a moving picture. The house rule is that a new line appears only when
     the picture is still or drifting slowly. Motion is measured from the frames, as the
     mean pixel change per frame on a small greyscale copy, over the half second before
     each line starts. Above --threshold is a failure, unless the line carries
     "moving_ok": "<reason>", which the user wrote: the exception is theirs to make, and
     the digest prints it so it is never silent.
  2. The caption text fails `gtm.py verify` (em dashes, slop vocabulary, refused lexicon, and a
     figure with no evidence tag). A figure on screen carries no visible tag, so its line names
     one in "source": "[Assumption]" or "[S12]"; the tag goes to verify and never to the screen.

One check only warns, until a second film confirms its threshold:

  3. A line is read over a faint picture. Ink is measured on the frame where the line is read
     (the contact frame), as the mean grey-level distance from the frame's median, counting
     only pixels under a contrast cap so the text's own strokes are left out. Below --faint
     the digest prints a warning; the exit code does not change.

The captions file is JSON, the one source the composition imports and this script reads:
  [{"t": 12.2, "end": 19.6, "text": "Now code ships that nobody wrote."}, ...]
`end`, `moving_ok` and `source` are optional; any other key is the composition's own and is ignored. A cue sheet with `start` in place of `t` is read too.

Usage:
  uv run review_film.py <film.mp4> --captions <captions.json> [--out <dir>]
         [--offset <s>] [--threshold 2.0] [--faint 0.009] [--ignore TOP:BOTTOM] [--strips 3]
         [--no-verify] [--against <earlier.mp4>] [--pairs 16]

A partial render (one beat rendered through its `test-<moment>.html` host) starts its own clock at zero. Pass
--offset with the clip's start in film seconds; lines outside the clip are left out of the checks
and the sheets, and the digest says how many.

Prints a bounded digest and never the frames. Exits 1 on any failed check.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
GTM = ROOT / ".cline/shared/scripts/gtm.py"
SMALL_W, SMALL_H = 160, 90  # motion is measured on this copy, cheap and blind to grain
PRE = (0.6, 0.1)            # the window before a line starts: from t-0.6 to t-0.1 seconds
SETTLE = 0.8                # a contact frame is taken this long after a line starts
INK_CAP = 0.10              # contrast at or above this is text, not picture, and is left out of ink


def probe(film: Path) -> tuple[float, float, int, int]:
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
        "stream=width,height,r_frame_rate:format=duration", "-of", "json", str(film)])
    d = json.loads(out)
    s = d["streams"][0]
    num, den = (int(x) for x in s["r_frame_rate"].split("/"))
    return float(d["format"]["duration"]), num / den, int(s["width"]), int(s["height"])


def motion(film: Path, ignore: tuple[float, float] | None) -> np.ndarray:
    """Mean absolute grey-level change per frame, on a 160x90 copy. Index i is frame i.

    `ignore` is a band of the frame height, as fractions, left out of the measure: the caption
    band, so a line fading out or in is not counted as the picture moving."""
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(film), "-vf", f"scale={SMALL_W}:{SMALL_H},format=gray",
        "-f", "rawvideo", "-"])
    frames = np.frombuffer(raw, np.uint8).reshape(-1, SMALL_H, SMALL_W).astype(np.int16)
    if ignore:
        keep = np.ones(SMALL_H, bool)
        keep[int(ignore[0] * SMALL_H):int(ignore[1] * SMALL_H)] = False
        frames = frames[:, keep, :]
    diff = np.abs(np.diff(frames, axis=0)).mean(axis=(1, 2))
    return np.concatenate([[0.0], diff])


def ink(im: Image.Image, ignore: tuple[float, float] | None) -> float:
    """How much picture sits behind the text: mean distance from the frame's median grey (its
    background, light or dark), over pixels below INK_CAP. Text strokes sit near full contrast
    and fall above the cap; a faint grid or a tinted field falls below it and counts."""
    g = np.asarray(im.convert("L"), np.float32) / 255
    if ignore:
        g = np.delete(g, np.s_[int(ignore[0] * len(g)):int(ignore[1] * len(g))], axis=0)
    d = np.abs(g - np.median(g))
    return float(np.where(d < INK_CAP, d, 0).mean())


def frame_at(film: Path, t: float, width: int) -> Image.Image:
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", str(film), "-frames:v", "1",
        "-vf", f"scale={width}:-2", "-f", "image2pipe", "-vcodec", "png", "-"])
    from io import BytesIO
    return Image.open(BytesIO(raw)).convert("RGB")


def sheet(images: list[Image.Image], labels: list[str], cols: int) -> Image.Image:
    w, h = images[0].size
    rows = -(-len(images) // cols)
    out = Image.new("RGB", (cols * w, rows * (h + 18)), "white")
    draw = ImageDraw.Draw(out)
    for i, (im, label) in enumerate(zip(images, labels)):
        x, y = (i % cols) * w, (i // cols) * (h + 18)
        out.paste(im, (x, y + 18))
        draw.text((x + 4, y + 3), label, fill="black")
    return out


def fmt(t: float) -> str:
    return f"{int(t // 60)}:{t % 60:04.1f}"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("film", type=Path)
    ap.add_argument("--captions", type=Path, required=True)
    ap.add_argument("--out", type=Path, help="review folder (default: reviews/<film stem> beside the film's folder)")
    ap.add_argument("--threshold", type=float, default=2.0,
                    help="mean grey-level change per frame (0-255) above which the picture counts as "
                         "moving. Calibrated on a 1080p film: a still picture reads under 1, a slow "
                         "drift 1 to 1.5, a pan or a scene change 2 and up, a fast move 8 to 11")
    ap.add_argument("--faint", type=float, default=0.009,
                    help="ink below which a line is read over a faint picture (warning only). "
                         "Calibrated on one film's half-scale proxy: a faint grid behind text read "
                         "0.006 to 0.008, picture-led beats 0.011 to 0.025, text-only cards under 0.002")
    ap.add_argument("--offset",type=float, default=0.0,
                    help="film time, in seconds, of the clip's first frame (for a --frames partial render)")
    ap.add_argument("--ignore", metavar="TOP:BOTTOM",
                    help="band of the frame height, as fractions, left out of the motion measure. "
                         "The default threshold was calibrated without it; masking raises every value, "
                         "so pass a higher --threshold with it")
    ap.add_argument("--strips", type=int, default=3, help="strips around the N fastest moves")
    ap.add_argument("--no-verify", action="store_true", help="skip the gtm.py verify pass on caption text")
    ap.add_argument("--against", type=Path, help="an earlier draft or film to set beside this one in compare.png. Compares whole films by "
                         "fraction of length, so pass a full render, not a --frames clip")
    ap.add_argument("--pairs", type=int, default=16, help="frame pairs in compare.png")
    a = ap.parse_args()

    cues = sorted(({"t": float(c.get("t", c.get("start"))), "text": c["text"].strip(), "ok": c.get("moving_ok"),
                    "source": c.get("source")}
                   for c in json.loads(a.captions.read_text())), key=lambda c: c["t"])
    if not cues:
        sys.exit("review_film: the captions file holds no lines")
    # Resolved, because verify runs from the repo root and a relative path would not reach the file.
    out = (a.out or a.film.resolve().parent.parent / "reviews" / a.film.stem).resolve()
    out.mkdir(parents=True, exist_ok=True)

    dur, fps, w, h = probe(a.film)
    total = len(cues)
    cues = [dict(c, t=c["t"] - a.offset) for c in cues if a.offset <= c["t"] < a.offset + dur]
    if not cues:
        sys.exit(f"review_film: no caption falls inside this clip ({fmt(a.offset)} to {fmt(a.offset + dur)})")
    ignore = tuple(float(x) for x in a.ignore.split(":")) if a.ignore else None
    m = motion(a.film, ignore)
    problems: list[str] = []
    warnings: list[str] = []

    # The frame where each line is read, once it has landed: the contact sheet and check 3 use it.
    times = [min(c["t"] + SETTLE, dur - 0.05) for c in cues]
    contact = [frame_at(a.film, t, 480) for t in times]

    # Check 1: every line lands on a still or slowly drifting picture.
    # Check 3 (warning): every line is read over a picture with some ink in it.
    rows = []
    for c, im in zip(cues, contact):
        lo, hi = int((c["t"] - PRE[0]) * fps), int((c["t"] - PRE[1]) * fps)
        lo, hi = max(lo, 1), max(min(hi, len(m)), 2)
        c["motion"] = float(m[lo:hi].mean()) if hi > lo else 0.0
        c["ink"] = ink(im, ignore)
        moving = c["motion"] > a.threshold and not c["ok"]
        faint = c["ink"] < a.faint
        mark = "✗" if moving else ("~" if c["ok"] and c["motion"] > a.threshold else ("!" if faint else "·"))
        note = f"  [moving_ok: {c['ok']}]" if c["ok"] else ""
        rows.append(f"  {mark} {fmt(c['t'] + a.offset):>6}  motion {c['motion']:5.2f}  ink {c['ink']:.4f}"
                    f"  {c['text'][:60]}{note}")
        if moving:
            problems.append(f"line lands on a moving picture at {fmt(c['t'] + a.offset)} "
                            f"(motion {c['motion']:.2f} > {a.threshold}): {c['text'][:60]}")
        if faint:
            warnings.append(f"faint picture behind the line at {fmt(c['t'] + a.offset)} "
                            f"(ink {c['ink']:.4f} < {a.faint}): {c['text'][:60]}")

    # Evidence: contact sheet and phone sheet, one frame per line once it has landed.
    labels = [f"{fmt(t + a.offset)}  {c['text'][:40]}" for t, c in zip(times, cues)]
    sheet(contact, labels, 4).save(out / "contact.png")
    sheet([frame_at(a.film, t, 360) for t in times], [fmt(t + a.offset) for t in times], 5).save(out / "phone.png")

    # Evidence: strips around the fastest moves, at least two seconds apart.
    peaks: list[int] = []
    for i in np.argsort(m)[::-1]:
        if len(peaks) == a.strips:
            break
        if all(abs(int(i) - p) > 2 * fps for p in peaks):
            peaks.append(int(i))
    strips = []
    for p in sorted(peaks):
        t0 = max(0.0, p / fps - 6 / fps)
        ims = [frame_at(a.film, t0 + k / fps, 240) for k in range(12)]
        name = f"strip-{a.offset + p / fps:.1f}.png"
        sheet(ims, [f"{fmt(a.offset + t0 + k / fps)}" for k in range(12)], 12).save(out / name)
        strips.append(f"{name} (motion {m[p]:.1f})")

    # Evidence: this film beside the one it must beat, at the same fraction of each film's length.
    compared = ""
    if a.against:
        other = probe(a.against)[0]
        fr = [(k + 0.5) / a.pairs for k in range(a.pairs)]
        ims, labels = [], []
        for f in fr:
            ims += [frame_at(a.film, f * dur, 480), frame_at(a.against, f * other, 480)]
            labels += [f"this {fmt(a.offset + f * dur)}", f"{a.against.stem} {fmt(f * other)}"]
        sheet(ims, labels, 4).save(out / "compare.png")
        compared = "compare.png, "

    # Check 2: the caption text is deliverable prose and passes the same gate as any document.
    cap_md = out / "captions.md"
    # Under a section heading: verify checks figures for a tag only inside a section, and a file
    # with no section let an on-screen percentage through untagged.
    cap_md.write_text("# On-screen lines\n\n## Lines\n\n" + "\n\n".join(
        c["text"] + (f" {c['source']}" if c["source"] else "") for c in cues) + "\n")
    verify = "skipped"
    if not a.no_verify:
        r = subprocess.run(["uv", "run", str(GTM), "verify", "--file", str(cap_md)],
                           capture_output=True, text=True, cwd=ROOT)
        verify = "pass" if r.returncode == 0 else "FAIL"
        if r.returncode:
            # A failure that names no line (a missing file, a crash) is still a failure.
            problems += [l.strip() for l in r.stdout.splitlines() if l.strip().startswith("✗")][:10] or [
                f"caption verify exited {r.returncode}: " + ((r.stderr or r.stdout).strip().splitlines() or ["no output"])[-1]]

    rel = out.relative_to(ROOT) if out.is_relative_to(ROOT) else out
    span = f"  clip {fmt(a.offset)} to {fmt(a.offset + dur)}, {len(cues)} of {total} lines" if a.offset else f"  {len(cues)} lines"
    print(f"review_film: {a.film.name}  {w}x{h}  {fps:g} fps  {fmt(dur)}{span}")
    print(f"  wrote {rel}/: contact.png, phone.png, {compared}captions.md, {', '.join(strips) or 'no strips'}")
    print(f"  motion before each line (threshold {a.threshold}), ink where it is read (warn under {a.faint}):")
    print("\n".join(rows[:40]) + (f"\n  ... {len(rows) - 40} more" if len(rows) > 40 else ""))
    print(f"  caption verify: {verify}")
    if warnings:
        print(f"\n  {len(warnings)} WARNING(S), not failures (the faint check is still being calibrated):")
        print("\n".join(f"    ! {w}" for w in warnings[:20]) + (f"\n    ... {len(warnings) - 20} more" if len(warnings) > 20 else ""))
    if problems:
        print(f"\n  {len(problems)} PROBLEM(S):")
        print("\n".join(f"    ✗ {p}" for p in problems))
        sys.exit(1)
    print("\n  all checks pass")


if __name__ == "__main__":
    main()
