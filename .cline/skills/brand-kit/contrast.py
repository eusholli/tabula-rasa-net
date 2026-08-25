#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""brand-kit contrast engine — computes WCAG 2.1 contrast ratios across a palette and reports
which pairings pass, which fail, and which sit in the band that looks fine and fails anyway.

Why this is a script and not a model judgment: the colour section of a brand kit specification
argues from numbers ("Muted is the trap: at 3.50:1 on white it misses AA for normal text"). A
model producing those numbers from memory produces plausible ones, and a plausible contrast ratio
is worse than none, because the whole argument rests on it. So the arithmetic happens here, once,
deterministically, and the specification quotes this script's output.

Stdlib only, by design: no fetches, no network, no cache. It is pure arithmetic over colours the
caller already has.

Usage:
  uv run contrast.py --palette palette.json [--json out.json] [--strict]
  uv run contrast.py --pair '#7A8AA5' '#FFFFFF' [--pair '#FFF' 'rgb(10,24,51)']

Palette file shape (every key optional except one surface group):

  {
    "surfaces": { "Signal White": "#FFFFFF", "Deep": "#0A1833" },
    "ink":      { "Ink": "#0F1B2E", "Body": "#43536E", "Muted": "#7A8AA5" },
    "action":   { "Blue 500": "#1E5EFF" },
    "measurement": { "Critical": "#E8092E" },
    "pairing": { "measurement": ["Deep", "Deep Raised"], "On Deep": ["Deep"] },
    "required": [
      { "fg": "Body", "bg": "Signal White", "level": "aa", "note": "body copy" },
      { "fg": "Muted", "bg": "Signal White", "level": "graphical", "note": "control borders" }
    ]
  }

Group named "surfaces" (or listed in "backgrounds") supplies the backgrounds; every other group is
a foreground. "pairing" declares which surfaces a group or a single token is actually meant to sit
on, keyed by group name or token name, token winning; anything undeclared is treated as usable
everywhere. The full matrix always prints in full, but the trap list only considers declared
pairings, so a palette that states its intent gets a short, sharp warning list instead of a wall of
combinations nobody would ship. "required" is the gate: with --strict, a failing required pair exits 1. Everything
else is reported, never gated, because a palette legitimately contains combinations that are simply
never used together — and calling those failures would train the reader to ignore the output.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

# WCAG 2.1 thresholds. Large text is >=18.66px bold or >=24px regular (SC 1.4.3).
AA_NORMAL = 4.5
AA_LARGE = 3.0
AAA_NORMAL = 7.0
AAA_LARGE = 4.5
GRAPHICAL = 3.0  # SC 1.4.11, non-text contrast: icons, control boundaries, focus indicators

LEVELS = {
    "aa": (AA_NORMAL, "AA normal text"),
    "aa-large": (AA_LARGE, "AA large text"),
    "aaa": (AAA_NORMAL, "AAA normal text"),
    "aaa-large": (AAA_LARGE, "AAA large text"),
    "graphical": (GRAPHICAL, "non-text contrast"),
}

HEX_RE = re.compile(r"^#?([0-9a-fA-F]{3,8})$")
RGB_RE = re.compile(r"^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)", re.I)


def eprint(*a, **kw):
    print(*a, file=sys.stderr, **kw)


def parse_color(value: str) -> tuple[int, int, int]:
    """Accept #rgb, #rrggbb, #rrggbbaa, rgb()/rgba(). Alpha is dropped, not composited:
    a translucent brand colour has no single ratio, and guessing its backdrop would invent one."""
    v = value.strip()
    m = RGB_RE.match(v)
    if m:
        return tuple(max(0, min(255, round(float(g)))) for g in m.groups())  # type: ignore[return-value]
    m = HEX_RE.match(v)
    if not m:
        raise ValueError(f"cannot parse colour: {value!r}")
    h = m.group(1)
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    elif len(h) == 4:
        h = "".join(c * 2 for c in h[:3])
    elif len(h) == 8:
        h = h[:6]
    elif len(h) != 6:
        raise ValueError(f"cannot parse colour: {value!r}")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def to_hex(rgb: tuple[int, int, int]) -> str:
    return "#{:02X}{:02X}{:02X}".format(*rgb)


def channel_luminance(c: int) -> float:
    s = c / 255.0
    return s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4


def relative_luminance(rgb: tuple[int, int, int]) -> float:
    r, g, b = (channel_luminance(c) for c in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast_ratio(fg: str, bg: str) -> float:
    l1 = relative_luminance(parse_color(fg))
    l2 = relative_luminance(parse_color(bg))
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


def round_ratio(r: float) -> float:
    """Two decimals, half up. This is what every WCAG checker displays, so a specification quoting
    this script agrees with whatever the reader checks it against. Thresholds are always compared
    against the raw value, never this one: see rounds_up_across_threshold."""
    return float(Decimal(repr(r)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def rounds_up_across_threshold(raw: float) -> str | None:
    """The displayed number can clear a threshold the real ratio misses, e.g. 4.4996 shows as
    4.50 and still fails AA. Rare, and impossible to spot by eye, so name it when it happens."""
    shown = round_ratio(raw)
    missed = [label for _, (threshold, label) in LEVELS.items() if raw < threshold <= shown]
    return " and ".join(dict.fromkeys(missed)) or None


def grade(ratio: float) -> dict:
    return {
        "aa": ratio >= AA_NORMAL,
        "aa_large": ratio >= AA_LARGE,
        "aaa": ratio >= AAA_NORMAL,
        "aaa_large": ratio >= AAA_LARGE,
        "graphical": ratio >= GRAPHICAL,
    }


def verdict(ratio: float) -> str:
    if ratio >= AAA_NORMAL:
        return "AAA"
    if ratio >= AA_NORMAL:
        return "AA"
    if ratio >= AA_LARGE:
        return "large/graphical only"
    return "fail"


def is_trap(ratio: float) -> bool:
    """The band that reads as legible and is not: passes for large text and graphical objects,
    fails for body copy and form labels. Every palette has at least one, and it is always the
    colour someone reaches for to make a page feel calm."""
    return AA_LARGE <= ratio < AA_NORMAL


def load_palette(path: Path) -> dict:
    data = json.loads(path.read_text())
    if not isinstance(data, dict):
        raise ValueError("palette file must be a JSON object")
    return data


def split_groups(palette: dict) -> tuple[dict[str, str], dict[str, tuple[str, str]]]:
    """Returns (backgrounds, foregrounds) where foregrounds map name -> (hex, group)."""
    bg_groups = palette.get("backgrounds") or ["surfaces"]
    if isinstance(bg_groups, str):
        bg_groups = [bg_groups]
    backgrounds: dict[str, str] = {}
    foregrounds: dict[str, tuple[str, str]] = {}
    for group, members in palette.items():
        if group in ("backgrounds", "required", "pairing") or not isinstance(members, dict):
            continue
        for name, value in members.items():
            if not isinstance(value, str):
                continue
            if group in bg_groups:
                backgrounds[name] = value
            else:
                foregrounds[name] = (value, group)
    return backgrounds, foregrounds


def intended(palette: dict, token: str, group: str, surface: str) -> bool:
    """Is this token meant to sit on this surface? Undeclared means yes, so a palette that says
    nothing still gets a complete report."""
    pairing = palette.get("pairing") or {}
    allowed = pairing.get(token, pairing.get(group))
    if allowed is None:
        return True
    if isinstance(allowed, str):
        allowed = [allowed]
    return surface in allowed


def build_report(palette: dict) -> dict:
    backgrounds, foregrounds = split_groups(palette)
    if not backgrounds:
        raise ValueError('no background colours: add a "surfaces" group, or set "backgrounds"')
    if not foregrounds:
        raise ValueError("no foreground colours: every group was treated as a background")

    rows = []
    for name, (value, group) in foregrounds.items():
        for bg_name, bg_value in backgrounds.items():
            raw = contrast_ratio(value, bg_value)
            rows.append({
                "fg": name, "fg_hex": to_hex(parse_color(value)), "group": group,
                "bg": bg_name, "bg_hex": to_hex(parse_color(bg_value)),
                "ratio": round_ratio(raw), "ratio_exact": round(raw, 6),
                "verdict": verdict(raw),
                "intended": intended(palette, name, group, bg_name),
                "trap": is_trap(raw) and intended(palette, name, group, bg_name),
                "rounds_up_across": rounds_up_across_threshold(raw),
                **grade(raw),
            })

    # Surface-on-surface pairs matter too: a card on a canvas whose only separation is fill needs
    # 3:1, and this is the pair everyone forgets to check.
    surface_rows = []
    bg_items = list(backgrounds.items())
    for i, (a_name, a_val) in enumerate(bg_items):
        for b_name, b_val in bg_items[i + 1:]:
            raw = contrast_ratio(a_val, b_val)
            surface_rows.append({
                "a": a_name, "b": b_name, "ratio": round_ratio(raw),
                "separable_without_border": raw >= GRAPHICAL,
            })

    required = []
    for req in palette.get("required", []):
        fg_name, bg_name = req.get("fg"), req.get("bg")
        level = (req.get("level") or "aa").lower()
        if level not in LEVELS:
            raise ValueError(f"unknown level {level!r} in required pair; use one of {sorted(LEVELS)}")
        fg_val = foregrounds.get(fg_name, (None, None))[0] or backgrounds.get(fg_name)
        bg_val = backgrounds.get(bg_name) or (foregrounds.get(bg_name, (None, None))[0])
        if not fg_val or not bg_val:
            raise ValueError(f"required pair names an unknown colour: {fg_name!r} on {bg_name!r}")
        threshold, label = LEVELS[level]
        raw = contrast_ratio(fg_val, bg_val)
        required.append({
            "fg": fg_name, "bg": bg_name, "level": level, "threshold": threshold,
            "requirement": label, "ratio": round_ratio(raw), "ratio_exact": round(raw, 6),
            "passes": raw >= threshold, "note": req.get("note", ""),
        })

    return {
        "thresholds": {"aa_normal": AA_NORMAL, "aa_large": AA_LARGE, "aaa_normal": AAA_NORMAL,
                       "graphical": GRAPHICAL},
        "standard": "WCAG 2.1 relative luminance (SC 1.4.3 text, SC 1.4.11 non-text)",
        "pairs": rows,
        "surface_separation": surface_rows,
        "required": required,
        "failures": [r for r in required if not r["passes"]],
        "traps": [r for r in rows if r["trap"]],
        "pairing_declared": bool(palette.get("pairing")),
    }


def render_markdown(report: dict) -> str:
    out: list[str] = []
    bgs: list[str] = []
    for r in report["pairs"]:
        if r["bg"] not in bgs:
            bgs.append(r["bg"])

    by_group: dict[str, list[dict]] = {}
    for r in report["pairs"]:
        by_group.setdefault(r["group"], []).append(r)

    out.append("## Contrast (WCAG 2.1)\n")
    for group, rows in by_group.items():
        out.append(f"### {group}\n")
        out.append("| Token | Hex | " + " | ".join(f"on {b}" for b in bgs) + " |")
        out.append("|---|---|" + "---|" * len(bgs))
        seen: list[str] = []
        for r in rows:
            if r["fg"] in seen:
                continue
            seen.append(r["fg"])
            cells = []
            for b in bgs:
                m = next((x for x in rows if x["fg"] == r["fg"] and x["bg"] == b), None)
                cells.append(f"{m['ratio']:.2f}" if m else "-")
            out.append(f"| {r['fg']} | `{r['fg_hex']}` | " + " | ".join(cells) + " |")
        out.append("")

    if report["surface_separation"]:
        out.append("### Surface separation\n")
        out.append("| A | B | Ratio | Separable without a border |")
        out.append("|---|---|---|---|")
        for s in report["surface_separation"]:
            out.append(f"| {s['a']} | {s['b']} | {s['ratio']:.2f} | "
                       f"{'yes' if s['separable_without_border'] else 'no, needs a 3:1 border'} |")
        out.append("")

    if report["traps"]:
        out.append("### Traps: passes for large text and icons, fails for body copy\n")
        if not report.get("pairing_declared"):
            out.append("No `pairing` declared, so every token is checked against every surface. "
                       "Declare which surfaces each group is meant for to cut this list to the "
                       "pairings you actually ship.\n")
        for t in report["traps"]:
            out.append(f"- **{t['fg']}** `{t['fg_hex']}` on {t['bg']}: {t['ratio']:.2f}. "
                       f"Legal for large text, icons and borders. Never body copy, never form labels.")
        out.append("")

    edge = [r for r in report["pairs"] if r.get("rounds_up_across")]
    if edge:
        out.append("### Rounding edge cases\n")
        for r in edge:
            out.append(f"- **{r['fg']}** on {r['bg']} displays as {r['ratio']:.2f} but computes to "
                       f"{r['ratio_exact']:.4f}, which misses {r['rounds_up_across']}. Treat it as a fail.")
        out.append("")

    if report["required"]:
        out.append("### Required pairs\n")
        out.append("| Foreground | Background | Requirement | Ratio | Result | Note |")
        out.append("|---|---|---|---|---|---|")
        for r in report["required"]:
            out.append(f"| {r['fg']} | {r['bg']} | {r['requirement']} (>= {r['threshold']:.1f}) | "
                       f"{r['ratio']:.2f} | {'pass' if r['passes'] else 'FAIL'} | {r['note']} |")
        out.append("")
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description="WCAG 2.1 contrast ratios for a brand palette")
    ap.add_argument("--palette", type=Path, help="palette JSON (see module docstring)")
    ap.add_argument("--pair", nargs=2, action="append", metavar=("FG", "BG"),
                    help="quick check of one foreground on one background; repeatable")
    ap.add_argument("--json", type=Path, help="also write the full report as JSON")
    ap.add_argument("--strict", action="store_true",
                    help="exit 1 if any pair listed under \"required\" fails its level")
    args = ap.parse_args()

    if not args.palette and not args.pair:
        ap.error("give --palette, --pair, or both")

    exit_code = 0

    if args.pair:
        print("| Foreground | Background | Ratio | Verdict |")
        print("|---|---|---|---|")
        for fg, bg in args.pair:
            try:
                raw = contrast_ratio(fg, bg)
            except ValueError as e:
                eprint(f"warning: {e}")
                exit_code = 2
                continue
            note = rounds_up_across_threshold(raw)
            suffix = f" (shown value rounds up across {note}; the real ratio misses it)" if note else ""
            print(f"| `{to_hex(parse_color(fg))}` | `{to_hex(parse_color(bg))}` | "
                  f"{round_ratio(raw):.2f} | {verdict(raw)}{suffix} |")
        print()

    if args.palette:
        try:
            report = build_report(load_palette(args.palette))
        except (ValueError, json.JSONDecodeError) as e:
            eprint(f"error: {e}")
            return 2
        print(render_markdown(report))
        if args.json:
            args.json.parent.mkdir(parents=True, exist_ok=True)
            args.json.write_text(json.dumps(report, indent=2) + "\n")
            eprint(f"wrote {args.json}")
        if report["failures"]:
            eprint(f"{len(report['failures'])} required pair(s) failed:")
            for f in report["failures"]:
                eprint(f"  {f['fg']} on {f['bg']}: {f['ratio']:.2f} < {f['threshold']:.1f} "
                       f"({f['requirement']})")
            if args.strict:
                exit_code = 1

    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
