#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["python-dotenv>=1.0"]
# ///
"""video final render: every Blender plate in Cycles, then the film, in one unattended run.

Run it from anywhere once the cut is approved; it takes minutes to hours and needs nobody at the
keyboard, so start it whenever the machine is free. On a Mac it holds the machine awake with
`caffeinate -i` for exactly as long as it runs. A closed lid on battery still sleeps, so keep the
Mac plugged in with the lid open (or on an external display).

The plates come from a manifest the film keeps beside its shot scripts, `blender/plates.json`:

  {"plates": [{"shot": "hero", "start": 90, "end": 179, "alpha": true, "look": 120,
               "args": ["--samples", "256"]}]}

`start` and `end` are the shot's frames, inclusive, as the shot list gives them. `alpha` true
encodes `assets/<shot>-plate.webm` (VP9 with alpha, laid over HTML), false encodes
`assets/<shot>-plate.mp4`. Those are the files the composition already plays, so the approved cut
picks up the Cycles plates with no edit. `look` is the frame a look still is taken from, the
frame where the shot's caption is read (the middle of the shot when it is left out). `args` pass
through to the shot script. A film with no `plates.json` goes straight to the film render.

Modes:

  (default)      check, every plate in Cycles, the delivery render, the loudness master and
                 review_film.py: out/<name>.mp4
  --look         one Cycles frame per plate, out/look/<shot>-<frame>.png, for the user to approve
                 the light and materials before the cut is locked
  --draft        every plate in EEVEE, to refresh the stand-ins after a retime; no film render
  --plates-only  every plate in Cycles; no film render

Stops at the first failure. Blender is run with --python-exit-code 1, because a shot script that
raises otherwise exits 0, and every plate's frame count is checked against its range, so a broken
shot can never leave a draft plate in the final. Each plate's frame folder is emptied first, so
frames left over from a longer draft are never encoded. The full log goes to out/<name>.log; the
console gets one line per step and the log's tail on a failure.

Usage:
  uv run final_render.py [--film .] [--look | --draft | --plates-only] [--only <shot> ...]
         [--name final] [--no-docker] [--fps 30]

Exits 1 on a failed step, or when review_film.py fails the finished film.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv

SKILL = Path(__file__).resolve().parent
ROOT = SKILL.parents[2]


class Run:
    """Runs each step with its output in the log, and prints one line per step."""

    def __init__(self, film: Path, log: Path):
        self.film, self.log = film, log
        log.parent.mkdir(parents=True, exist_ok=True)
        self.fh = log.open("a")
        self.fh.write(f"\n=== {datetime.now():%Y-%m-%d %H:%M:%S} {' '.join(sys.argv)}\n")

    def step(self, label: str, cmd: list[str]) -> float:
        print(f"  {label} ...", end="", flush=True)
        self.fh.write(f"\n--- {label}\n$ {' '.join(cmd)}\n")
        self.fh.flush()
        t0 = time.monotonic()
        rc = subprocess.run(cmd, cwd=self.film, stdout=self.fh, stderr=subprocess.STDOUT).returncode
        took = time.monotonic() - t0
        print(f" {took:.0f} s" + ("" if rc == 0 else f", exit {rc}"))
        if rc != 0:
            self.fail(f"{label} exited {rc}")
        return took

    def fail(self, why: str) -> None:
        self.fh.close()
        tail = self.log.read_text(errors="replace").splitlines()[-25:]
        print(f"\nFAILED: {why}\n" + "\n".join("  | " + line for line in tail) + f"\nfull log: {self.log}")
        notify(f"Failed: {why}")
        sys.exit(1)


def notify(text: str) -> None:
    """A macOS notification, since the run may finish with nobody watching the terminal."""
    if sys.platform == "darwin" and shutil.which("osascript"):
        subprocess.run(["osascript", "-e", f'display notification "{text}" with title "Film render"'],
                       capture_output=True)


def stay_awake() -> None:
    """Hold the machine awake until this process exits (macOS; elsewhere a no-op)."""
    if shutil.which("caffeinate"):
        subprocess.Popen(["caffeinate", "-i", "-w", str(os.getpid())])
        print("caffeinate: the Mac stays awake until the run ends (keep it plugged in, lid open)")


def load_plates(film: Path, only: list[str]) -> list[dict]:
    path = film / "blender" / "plates.json"
    if not path.exists():
        return []  # a film with no Blender plates
    plates = json.loads(path.read_text())["plates"]
    for p in plates:
        missing = {"shot", "start", "end"} - p.keys()
        if missing:
            sys.exit(f"plates.json: {p} lacks {', '.join(sorted(missing))}")
        if not (film / "blender" / f"{p['shot']}.py").exists():
            sys.exit(f"plates.json names {p['shot']}, but blender/{p['shot']}.py does not exist")
    if only:
        unknown = set(only) - {p["shot"] for p in plates}
        if unknown:
            sys.exit(f"--only names shots not in plates.json: {', '.join(sorted(unknown))}")
        plates = [p for p in plates if p["shot"] in only]
    return plates


def blender_cmd(blender: str, p: dict, out: str, extra: list[str]) -> list[str]:
    return [blender, "-b", "--factory-startup", "--python-exit-code", "1",
            "-P", f"blender/{p['shot']}.py", "--",
            "--film", ".", "--out", out, "--start", str(p["start"]), "--end", str(p["end"]),
            "--route", "plate", *extra, *p.get("args", [])]


def render_plate(run: Run, blender: str, p: dict, draft: bool, fps: int) -> None:
    shot, start, end = p["shot"], p["start"], p["end"]
    frames = run.film / "assets" / shot
    if frames.exists():
        for old in frames.glob("*.png"):
            old.unlink()
    took = run.step(f"{shot}: {'EEVEE' if draft else 'Cycles'} frames {start}-{end}",
                    blender_cmd(blender, p, f"assets/{shot}", ["--draft"] if draft else []))
    count = end - start + 1
    have = sum((frames / f"{f:04d}.png").exists() for f in range(start, end + 1))
    if have != count:
        run.fail(f"{shot}: {have} of {count} frames rendered")
    run.fh.write(f"{shot}: {took / count:.2f} s a frame\n")
    seq = ["ffmpeg", "-y", "-v", "error", "-framerate", str(fps), "-start_number", str(start),
           "-i", f"assets/{shot}/%04d.png", "-frames:v", str(count)]
    # Tag and convert as BT.709. Untagged, ffmpeg converts with BT.601 and Chrome decodes HD as
    # BT.709: white survives, but a saturated brand green came back 15 levels darker.
    bt709 = ["-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709",
             "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"]
    if p.get("alpha", True):
        enc = bt709 + ["-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "18",
               "-row-mt", "1", "-auto-alt-ref", "0", f"assets/{shot}-plate.webm"]
    else:
        enc = bt709 + ["-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", f"assets/{shot}-plate.mp4"]
    run.step(f"{shot}: encode", seq + enc)


def main() -> None:
    load_dotenv(ROOT / ".env", override=False)
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--film", type=Path, default=Path("."), help="the film folder")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--look", action="store_true", help="one Cycles still per plate, for approving the look")
    mode.add_argument("--draft", action="store_true", help="every plate in EEVEE; no film render")
    mode.add_argument("--plates-only", action="store_true", help="every plate in Cycles; no film render")
    ap.add_argument("--only", nargs="+", default=[], metavar="SHOT", help="just these shots")
    ap.add_argument("--name", default="final", help="out/<name>.mp4 and out/<name>.log")
    ap.add_argument("--no-docker", action="store_true", help="render locally even when Docker is running")
    ap.add_argument("--fps", type=int, default=30)
    a = ap.parse_args()

    film = a.film.resolve()
    if not (film / "index.html").exists():
        sys.exit(f"{film} has no index.html; pass --film <the film folder>")
    plates = load_plates(film, a.only)
    blender = os.environ.get("BLENDER_BIN") or shutil.which("blender")
    if plates and not blender:
        sys.exit("Blender not found: install it or set BLENDER_BIN in .env")
    if not plates and (a.look or a.draft or a.plates_only or a.only):
        sys.exit(f"no plates to render: {film / 'blender' / 'plates.json'} lists none")
    run = Run(film, film / "out" / f"{a.name}.log")
    stay_awake()
    t0 = time.monotonic()

    if a.look:
        for p in plates:
            frame = p.get("look", (p["start"] + p["end"]) // 2)
            run.step(f"{p['shot']}: Cycles still at frame {frame}",
                     blender_cmd(blender, p, "out/look", ["--still", str(frame)]))
            src = film / "out" / "look" / f"{frame:04d}.png"
            if not src.exists():
                run.fail(f"{p['shot']}: no still written")
            src.rename(film / "out" / "look" / f"{p['shot']}-{frame:04d}.png")
        done = f"look stills in {film / 'out' / 'look'}"
    else:
        if not (a.draft or a.plates_only):
            run.step("npm run check", ["npm", "run", "check"])  # fail before the long part
        for p in plates:
            render_plate(run, blender, p, a.draft, a.fps)
        done = f"{len(plates)} plate(s) {'drafted in EEVEE' if a.draft else 'rendered in Cycles'}"
        if not (a.draft or a.plates_only):
            raw, final = f"out/{a.name}-unmastered.mp4", f"out/{a.name}.mp4"
            docker = (not a.no_docker and shutil.which("docker")
                      and subprocess.run(["docker", "info"], capture_output=True).returncode == 0)
            run.step("film: delivery render" + (" in Docker" if docker else " (local, no Docker)"),
                     ["npm", "run", "render", "--", "--quality", "delivery", "--strict",
                      *(["--docker"] if docker else []), "-o", raw])
            run.step("film: loudness master, -14 LUFS",
                     ["ffmpeg", "-y", "-v", "error", "-i", raw, "-c:v", "copy",
                      "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "192k", final])
            (film / raw).unlink()
            review = subprocess.run(
                ["uv", "run", str(SKILL / "review_film.py"), final, "--captions", "captions.json",
                 "--out", f"reviews/{a.name}"], cwd=film, capture_output=True, text=True)
            run.fh.write(review.stdout + review.stderr)
            print(review.stdout.rstrip())
            done = f"{final} rendered" + ("" if review.returncode == 0 else ", but review_film.py FAILED it")
            if review.returncode != 0:
                run.fh.close()
                notify(done)
                print(f"\n{done}\nfull log: {run.log}")
                sys.exit(1)

    mins = (time.monotonic() - t0) / 60
    run.fh.write(f"\n=== done in {mins:.1f} min: {done}\n")
    run.fh.close()
    notify(f"Done in {mins:.0f} min: {done}")
    print(f"\ndone in {mins:.1f} min: {done}\nfull log: {run.log}")


if __name__ == "__main__":
    main()
