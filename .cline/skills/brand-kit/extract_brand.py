#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "selectolax>=0.3.21", "Pillow>=10.0"]
# ///
"""brand-kit visual extraction engine — fetches a site's homepage, finds and downloads its logo,
extracts a brand color palette (declared CSS + sampled from the logo image) and font families, and
writes brand-kit.json + downloaded assets to disk.

Bulk I/O (HTML/CSS fetches, image bytes, pixel sampling) stays entirely inside this script, per
the project rules' "bulk I/O never in the model's context" invariant (.clinerules/01-project.md) —
only a bounded digest is printed to
stdout. Self-contained, no import of gtm.py (matches geo-audit/run_audit.py's own convention of
never cross-importing the shared engine) — its domain (image/CSS parsing) is orthogonal to gtm.py's
text-harvest model.

Every capability (logo / declared colors / sampled colors / fonts) degrades independently: a
failure in one never aborts the others, and an empty result is reported as a warning, never
papered over with an invented placeholder (company_specification.md's evidence-rules.md doctrine:
"silence is data" applied here to color and logo, not just prose statistics).

Usage:
  uv run extract_brand.py --url https://www.example.com/ --slug acme --out research/acme/brand-kit \
      [--max-stylesheets 5] [--no-fonts] [--no-logo-sample] [--structure [--max-pages 12]] \
      [--plan-only]

--structure adds a second, independent pass: crawl the site's own routes (robots.txt -> sitemap.xml
-> nav links) and record per route the heading outline, the exact CTA strings, the landmark shape
and the image alt coverage, into live-site-manifest.json. That file is what `brand-kit import
<website-url>` reads to reconstruct a sitemap and per-page section lists it could otherwise only
guess at.

voice/verbal_identity are intentionally left stubbed here ("status": "pending-model-phase") — those
are a model-judgment phase (SKILL.md Phases 3-4), not something this script can determine.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from urllib.parse import urljoin, urlparse

import httpx
from selectolax.parser import HTMLParser

UA = "Mozilla/5.0 (compatible; gtm-research/1.0; +https://github.com/) research-bot"
TIMEOUT = 20.0
MAX_ASSET_BYTES = 5_000_000

HEX_RE = re.compile(r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b")
RGB_RE = re.compile(r"rgba?\([\d.,%\s/]+\)", re.IGNORECASE)
CUSTOM_PROP_RE = re.compile(
    r"(--[\w-]+)\s*:\s*(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\))", re.IGNORECASE
)
SVG_FILL_RE = re.compile(
    r'(?:fill|stroke|stop-color)\s*[:=]\s*["\']?(#[0-9a-fA-F]{3,8}\b)', re.IGNORECASE
)
FONT_FAMILY_RE = re.compile(r"font-family\s*:\s*([^;{}]+)", re.IGNORECASE)
GENERIC_FONT_KEYWORDS = {
    "serif", "sans-serif", "monospace", "system-ui", "-apple-system",
    "cursive", "fantasy", "ui-serif", "ui-sans-serif", "ui-monospace",
    "blinkmacsystemfont", "segoe", "helvetica", "arial",
    "unset", "inherit", "initial", "revert", "revert-layer", "none",
}
NEAR_WHITE_BLACK_GRAY = 0.90  # a candidate color's channel-spread/brightness threshold for exclusion

LOGO_LINK_RELS = {"icon", "shortcut icon", "apple-touch-icon", "apple-touch-icon-precomposed"}


def eprint(*a, **kw):
    print(*a, file=sys.stderr, **kw)


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def normalize_hex(h: str) -> str | None:
    h = h.lstrip("#").lower()
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    elif len(h) == 4:  # #rgba shorthand -> drop alpha nibble
        h = "".join(c * 2 for c in h[:3])
    elif len(h) == 8:  # #rrggbbaa -> drop alpha
        h = h[:6]
    if len(h) != 6:
        return None
    try:
        int(h, 16)
    except ValueError:
        return None
    return f"#{h}"


def rgb_to_hex(r: int, g: int, b: int) -> str:
    return f"#{r:02x}{g:02x}{b:02x}"


def is_near_neutral(hexcode: str) -> bool:
    """Excludes near-white/near-black/near-gray candidates — the background-flattening bias
    guard: a raster logo composited onto a white/transparent canvas otherwise ranks the
    background as the top 'brand color'."""
    h = hexcode.lstrip("#")
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    brightness = (r + g + b) / (3 * 255)
    spread = (max(r, g, b) - min(r, g, b)) / 255
    if brightness > NEAR_WHITE_BLACK_GRAY or brightness < (1 - NEAR_WHITE_BLACK_GRAY):
        return spread < 0.15  # very bright/dark but still saturated (e.g. pure red) survives
    return spread < 0.08  # mid-brightness but essentially gray


@dataclass
class Warnings:
    items: list[str] = field(default_factory=list)

    def add(self, msg: str):
        self.items.append(msg)
        eprint(f"WARN {msg}")


def fetch_html(client: httpx.Client, url: str, warnings: Warnings) -> tuple[str, int] | None:
    try:
        resp = client.get(url, headers={"User-Agent": UA, "Accept-Language": "en"})
    except Exception as e:
        warnings.add(f"fetch failed for {url}: {e}")
        return None
    if resp.status_code >= 400:
        warnings.add(f"HTTP {resp.status_code} fetching {url}")
        return None
    return resp.text, resp.status_code


def find_logo_candidates(html: str, base_url: str) -> list[dict]:
    """Collects favicon/apple-touch-icon links, og:image, and header/nav <img> tags whose
    class/alt/src mention 'logo'. Each candidate is tagged with its source so score_logo_candidate
    can rank them; every candidate is kept (not just the winner) for human review."""
    tree = HTMLParser(html)
    candidates: list[dict] = []

    for link in tree.css("link[rel]"):
        rel = (link.attributes.get("rel") or "").strip().lower()
        href = link.attributes.get("href")
        if rel in LOGO_LINK_RELS and href:
            candidates.append({
                "url": urljoin(base_url, href),
                "source": "apple-touch-icon" if "apple" in rel else "favicon",
                "declared_size": link.attributes.get("sizes"),
            })

    og_image = tree.css_first('meta[property="og:image"]')
    if og_image and og_image.attributes.get("content"):
        candidates.append({
            "url": urljoin(base_url, og_image.attributes["content"]),
            "source": "og:image",
            "declared_size": None,
        })

    logo_word = re.compile(r"logo", re.IGNORECASE)
    for img in tree.css("header img, nav img, [class*=logo] img, img[class*=logo], "
                         "img[alt*=logo], img[src*=logo]"):
        src = img.attributes.get("src")
        if not src:
            continue
        # selectolax returns None (not the .get default) for an attribute present with no
        # value (e.g. a bare `class` or `alt` on some templated markup) — `or ""` guards that,
        # since .get(key, "") only falls back when the key is absent entirely.
        alt = (img.attributes.get("class") or "") + " " + (img.attributes.get("alt") or "") + " " + src
        if logo_word.search(alt):
            candidates.append({
                "url": urljoin(base_url, src),
                "source": "header_img",
                "declared_size": None,
            })

    seen: set[str] = set()
    deduped = []
    for c in candidates:
        if c["url"] not in seen:
            seen.add(c["url"])
            deduped.append(c)
    return deduped


def score_logo_candidate(cand: dict) -> int:
    """apple-touch-icon w/ large declared size > svg header logo > generic header img >
    og:image (often a wide banner, not a mark) > bare favicon.ico (tiny, generic)."""
    base = {
        "apple-touch-icon": 70,
        "header_img": 60,
        "og:image": 40,
        "favicon": 20,
    }.get(cand["source"], 10)
    if cand["url"].lower().endswith(".svg"):
        base += 15
    size = cand.get("declared_size") or ""
    m = re.match(r"(\d+)x(\d+)", size)
    if m:
        base += min(int(m.group(1)) // 32, 15)
    return base


def download_asset(client: httpx.Client, url: str, dest: Path, warnings: Warnings) -> dict | None:
    try:
        with client.stream("GET", url, headers={"User-Agent": UA}) as resp:
            if resp.status_code >= 400:
                warnings.add(f"HTTP {resp.status_code} downloading asset {url}")
                return None
            content_type = resp.headers.get("content-type", "")
            buf = BytesIO()
            total = 0
            for chunk in resp.iter_bytes():
                total += len(chunk)
                if total > MAX_ASSET_BYTES:
                    warnings.add(f"asset {url} exceeded {MAX_ASSET_BYTES} bytes, aborted")
                    return None
                buf.write(chunk)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(buf.getvalue())
        return {"path": str(dest), "content_type": content_type, "bytes": total}
    except Exception as e:
        warnings.add(f"download failed for {url}: {e}")
        return None


def collect_stylesheets(html: str, base_url: str, client: httpx.Client, cap: int,
                         warnings: Warnings) -> tuple[list[str], int]:
    """Returns (css texts incl. inline <style> blocks, count skipped over cap)."""
    tree = HTMLParser(html)
    texts = [node.text() for node in tree.css("style") if node.text()]

    hrefs = []
    seen: set[str] = set()
    for link in tree.css('link[rel="stylesheet"]'):
        href = link.attributes.get("href")
        if href:
            full = urljoin(base_url, href)
            if full not in seen:
                seen.add(full)
                hrefs.append(full)

    fetch_now, skipped = hrefs[:cap], hrefs[cap:]
    for href in fetch_now:
        try:
            resp = client.get(href, headers={"User-Agent": UA})
            if resp.status_code < 400:
                texts.append(resp.text)
            else:
                warnings.add(f"HTTP {resp.status_code} fetching stylesheet {href}")
        except Exception as e:
            warnings.add(f"stylesheet fetch failed for {href}: {e}")

    return texts, len(skipped)


def extract_css_colors(css_texts: list[str]) -> list[dict]:
    """Regex only, no CSS-AST parser — every extraction in this repo is treated as best-effort
    signal-harvesting (see gtm.py's URL_SCORES/quantified_claims), not a resolved cascade."""
    hex_counts: Counter[str] = Counter()
    var_names: dict[str, str] = {}

    for css in css_texts:
        for prop, val in CUSTOM_PROP_RE.findall(css):
            h = normalize_hex(val) if val.startswith("#") else None
            if h:
                hex_counts[h] += 1
                var_names.setdefault(h, prop)
        for m in HEX_RE.findall(css):
            h = normalize_hex(m)
            if h:
                hex_counts[h] += 1
        # rgb()/rgba() colors are counted for signal but not resolved to hex here — most sites
        # duplicate their palette as hex somewhere too; rgb-only colors are a known coverage gap.

    return [
        {"hex": h, "count": n, "var_name": var_names.get(h)}
        for h, n in hex_counts.most_common()
        if not is_near_neutral(h)
    ]


def extract_theme_color_meta(html: str) -> str | None:
    tree = HTMLParser(html)
    meta = tree.css_first('meta[name="theme-color"]')
    if meta and meta.attributes.get("content"):
        return normalize_hex(meta.attributes["content"])
    return None


def sample_logo_colors(path: Path, content_type: str, warnings: Warnings) -> list[dict]:
    """Raster -> Pillow dominant-color sampling. SVG -> regex scan of fill/stroke/stop-color
    attributes (pure text, no new dependency). An empty SVG result (e.g. fill="currentColor" or
    externally-applied CSS classes) is a legitimate outcome, not an error."""
    is_svg = "svg" in content_type.lower() or path.suffix.lower() == ".svg"
    if is_svg:
        try:
            text = path.read_text(errors="ignore")
        except Exception as e:
            warnings.add(f"could not read SVG {path}: {e}")
            return []
        counts = Counter()
        for hexval in SVG_FILL_RE.findall(text):
            h = normalize_hex(hexval)
            if h and not is_near_neutral(h):
                counts[h] += 1
        if not counts:
            warnings.add(
                f"SVG logo {path.name} has no explicit fill/stroke colors "
                "(likely fill=\"currentColor\" or externally-styled) — expected gap, not a bug"
            )
        return [{"hex": h, "pixel_fraction": None, "count": n} for h, n in counts.most_common(8)]

    try:
        from PIL import Image
    except ImportError:
        warnings.add("Pillow not available, skipping logo color sampling")
        return []

    try:
        img = Image.open(path).convert("RGBA")
    except Exception as e:
        warnings.add(f"could not open logo image {path} for sampling: {e}")
        return []

    img.thumbnail((100, 100))
    pixels = list(img.getdata())
    counts: Counter[tuple[int, int, int]] = Counter()
    total_opaque = 0
    for r, g, b, a in pixels:
        if a < 32:  # near-transparent — background, not brand color
            continue
        total_opaque += 1
        hexcode = rgb_to_hex(r, g, b)
        if is_near_neutral(hexcode):
            continue
        counts[(r, g, b)] += 1

    if total_opaque == 0:
        warnings.add(f"logo image {path.name} is fully transparent, no pixels to sample")
        return []
    if not counts:
        warnings.add(
            f"logo image {path.name} sampled to only near-white/black/gray pixels "
            "after background filtering — no saturated brand color found in the raster"
        )
        return []

    return [
        {"hex": rgb_to_hex(*rgb), "pixel_fraction": round(n / total_opaque, 3), "count": n}
        for rgb, n in counts.most_common(8)
    ]


def rank_colors(css_colors: list[dict], logo_colors: list[dict],
                 theme_color: str | None) -> list[dict]:
    """Merges by normalized hex; a color present in >=2 of {css, logo-sample, theme-color-meta}
    is 'confirmed', theme-color alone is 'browser-chrome' (author-declared, trusted alone),
    css-only / logo-only are tagged accordingly. Full list is meant for disk; caller truncates
    to top 8 for the stdout digest."""
    merged: dict[str, dict] = {}

    for c in css_colors:
        merged.setdefault(c["hex"], {"hex": c["hex"], "sources": [], "css_hits": 0,
                                      "logo_pixel_fraction": None, "var_name": None})
        entry = merged[c["hex"]]
        entry["sources"].append("css")
        entry["css_hits"] = c["count"]
        entry["var_name"] = c.get("var_name")

    for c in logo_colors:
        merged.setdefault(c["hex"], {"hex": c["hex"], "sources": [], "css_hits": 0,
                                      "logo_pixel_fraction": None, "var_name": None})
        entry = merged[c["hex"]]
        entry["sources"].append("logo-sample")
        entry["logo_pixel_fraction"] = c.get("pixel_fraction")

    if theme_color:
        merged.setdefault(theme_color, {"hex": theme_color, "sources": [], "css_hits": 0,
                                         "logo_pixel_fraction": None, "var_name": None})
        merged[theme_color]["sources"].append("theme-color-meta")

    def confidence(entry: dict) -> str:
        srcs = set(entry["sources"])
        if len(srcs) >= 2:
            return "confirmed"
        if srcs == {"theme-color-meta"}:
            return "browser-chrome"
        if srcs == {"css"}:
            return "css-only"
        return "logo-only"

    ranked = []
    for entry in merged.values():
        entry["confidence"] = confidence(entry)
        ranked.append(entry)

    order = {"confirmed": 0, "browser-chrome": 1, "css-only": 2, "logo-only": 3}
    ranked.sort(key=lambda e: (order[e["confidence"]],
                                -(e["css_hits"] + (e["logo_pixel_fraction"] or 0) * 100)))
    return ranked


def extract_fonts(css_texts: list[str]) -> list[str]:
    families: list[str] = []
    seen: set[str] = set()
    for css in css_texts:
        for m in FONT_FAMILY_RE.findall(css):
            # a trailing `!important` sits inside the captured group (before the `;`) and would
            # otherwise get glued onto the last split font name
            m = re.sub(r"!\s*important", "", m, flags=re.IGNORECASE)
            for name in m.split(","):
                name = name.strip().strip("'\"")
                if not name:
                    continue
                lname = name.lower()
                # icon-font families (webflow-icons, swiper-icons, fontawesome, material-icons,
                # glyphicons, ...) are UI chrome, not a brand typography choice — drop by
                # substring match rather than an unbounded exact-name allowlist
                if lname in GENERIC_FONT_KEYWORDS or "icon" in lname:
                    continue
                if lname not in seen:
                    seen.add(lname)
                    families.append(name)
    return families[:20]


# ---- live-site structure pass ---------------------------------------------------------------
# Only runs with --structure. The palette/logo/font passes above answer "what does it look like";
# this one answers "what is on it": every route, and per route the heading outline, the exact
# strings in headings and calls to action, and the landmark shape. `brand-kit import <website-url>`
# needs that to write site-design.md's sitemap, section lists and copy tables without a model ever
# reading a page of HTML. Same bulk-I/O discipline as the rest of this script: full manifest to
# disk, bounded digest to stdout.

SKIP_ROUTE_EXT = {".pdf", ".zip", ".xml", ".json", ".jpg", ".jpeg", ".png", ".svg", ".webp",
                  ".gif", ".ico", ".css", ".js", ".mp4", ".webm", ".txt"}
CTA_CLASS_RE = re.compile(r"\b(btn|button|cta)\b", re.IGNORECASE)
SITEMAP_LOC_RE = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>", re.IGNORECASE)
ROBOTS_SITEMAP_RE = re.compile(r"^\s*sitemap:\s*(\S+)", re.IGNORECASE | re.MULTILINE)


def _same_site(url: str, netloc: str) -> bool:
    p = urlparse(url)
    if p.scheme not in ("http", "https"):
        return False
    a = p.netloc.lower().removeprefix("www.")
    b = netloc.lower().removeprefix("www.")
    return a == b


def _canonical_route(url: str) -> str | None:
    """A route key: path only, no query, no fragment, no trailing slash (except root)."""
    p = urlparse(url)
    path = p.path or "/"
    if Path(path).suffix.lower() in SKIP_ROUTE_EXT:
        return None
    if len(path) > 1:
        path = path.rstrip("/")
    return path or "/"


def discover_routes(client: httpx.Client, base_url: str, home_html: str, cap: int,
                    warnings: Warnings) -> tuple[list[str], list[str]]:
    """Return (routes, sources). Sitemap first because it is authoritative about what exists;
    nav links second because they are authoritative about what the site wants you to see."""
    netloc = urlparse(base_url).netloc
    found: dict[str, str] = {}
    sources: list[str] = []

    sitemap_urls = [urljoin(base_url, "/sitemap.xml")]
    try:
        r = client.get(urljoin(base_url, "/robots.txt"), headers={"User-Agent": UA})
        if r.status_code == 200:
            for m in ROBOTS_SITEMAP_RE.finditer(r.text):
                # robots.txt is supposed to carry an absolute Sitemap: URL and often does not
                sm_url = urljoin(base_url, m.group(1).strip())
                if sm_url not in sitemap_urls:
                    sitemap_urls.append(sm_url)
    except Exception:
        pass

    seen_sitemaps: set[str] = set()
    queue = list(sitemap_urls)
    while queue and len(seen_sitemaps) < 4:
        sm = queue.pop(0)
        if sm in seen_sitemaps:
            continue
        seen_sitemaps.add(sm)
        try:
            r = client.get(sm, headers={"User-Agent": UA})
            if r.status_code != 200 or "<loc" not in r.text.lower():
                continue
        except Exception as e:
            warnings.add(f"sitemap fetch failed ({sm}): {e}")
            continue
        is_index = "<sitemapindex" in r.text.lower()
        locs = SITEMAP_LOC_RE.findall(r.text)
        if is_index:
            queue.extend(loc for loc in locs if _same_site(loc, netloc))
            continue
        sources.append(sm)
        for loc in locs:
            if not _same_site(loc, netloc):
                continue
            route = _canonical_route(loc)
            if route and route not in found:
                found[route] = "sitemap"

    if home_html:
        try:
            tree = HTMLParser(home_html)
            nav_nodes = tree.css("header a[href], nav a[href], footer a[href]")
            for n in nav_nodes:
                href = (n.attributes.get("href") or "").strip()
                if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
                    continue
                absolute = urljoin(base_url, href)
                if not _same_site(absolute, netloc):
                    continue
                route = _canonical_route(absolute)
                if route and route not in found:
                    found[route] = "nav"
            if nav_nodes:
                sources.append("nav links")
        except Exception as e:
            warnings.add(f"nav link discovery failed: {e}")

    found.setdefault("/", "homepage")
    routes = sorted(found, key=lambda r: (r != "/", r.count("/"), r))
    if len(routes) > cap:
        warnings.add(f"{len(routes)} routes discovered, capped at {cap} "
                     f"(raise with --max-pages); dropped: {', '.join(routes[cap:][:8])}"
                     + (" ..." if len(routes) - cap > 8 else ""))
        routes = routes[:cap]
    return routes, sources


def outline_page(html: str, route: str) -> dict:
    """Heading outline in document order, exact CTA strings, landmark shape, image alt coverage."""
    tree = HTMLParser(html)
    title_node = tree.css_first("title")
    desc_node = tree.css_first('meta[name="description"]')

    headings = []
    for n in tree.css("h1, h2, h3"):
        text = n.text(strip=True)
        if text:
            headings.append({"level": int(n.tag[1]), "text": " ".join(text.split())[:200]})

    ctas: list[dict] = []
    seen_cta: set[tuple[str, str]] = set()
    for n in tree.css("a[href], button"):
        cls = n.attributes.get("class") or ""
        text = " ".join((n.text(strip=True) or "").split())
        if not text or len(text) > 60:
            continue
        if n.tag != "button" and not CTA_CLASS_RE.search(cls):
            continue
        href = (n.attributes.get("href") or "").strip()
        key = (text, href)
        if key in seen_cta:
            continue
        seen_cta.add(key)
        ctas.append({"text": text, "href": href or None})

    landmarks = {tag: len(tree.css(tag)) for tag in
                 ("header", "nav", "main", "section", "article", "aside", "footer", "form")}
    images = tree.css("img")
    body = tree.css_first("body")
    words = len((body.text(separator=" ", strip=True) if body else "").split())

    return {
        "route": route,
        "title": title_node.text(strip=True) if title_node else None,
        "meta_description": (desc_node.attributes.get("content") if desc_node else None),
        "headings": headings,
        "h1_count": sum(1 for h in headings if h["level"] == 1),
        "ctas": ctas[:20],
        "landmarks": landmarks,
        "images": len(images),
        "images_missing_alt": sum(1 for i in images if not (i.attributes.get("alt") or "").strip()),
        "word_count": words,
    }


def run_structure_pass(client: httpx.Client, base_url: str, home_html: str, cap: int) -> dict:
    warnings = Warnings()
    routes, sources = discover_routes(client, base_url, home_html, cap, warnings)
    pages = []
    for route in routes:
        url = urljoin(base_url, route)
        if route == "/" and home_html:
            html = home_html
        else:
            fetched = fetch_html(client, url, warnings)
            if fetched is None:
                continue
            html, _ = fetched
        try:
            page = outline_page(html, route)
        except Exception as e:
            warnings.add(f"outline failed for {route}: {e}")
            continue
        page["url"] = url
        pages.append(page)

    for p in pages:
        if p["h1_count"] == 0:
            warnings.add(f"{p['route']}: no h1")
        elif p["h1_count"] > 1:
            warnings.add(f"{p['route']}: {p['h1_count']} h1 elements")
        if not p["meta_description"]:
            warnings.add(f"{p['route']}: no meta description")

    return {
        "generated_at": now_iso(),
        "source_url": base_url,
        "discovery": sources or ["homepage only"],
        "route_count": len(pages),
        "pages": pages,
        "warnings": warnings.items,
    }


def build_structure_digest(manifest: dict) -> str:
    lines = [f"STRUCTURE  {manifest['route_count']} routes via {', '.join(manifest['discovery'])}"]
    for p in manifest["pages"]:
        h = p["headings"]
        top = next((x["text"] for x in h if x["level"] == 1), "(no h1)")
        lines.append(f"  {p['route']:<28} {len(h):>2} headings  {len(p['ctas']):>2} ctas  "
                     f"{p['word_count']:>5}w  h1: {top[:60]}")
    if manifest["warnings"]:
        lines.append(f"  warnings ({len(manifest['warnings'])}): "
                     + "; ".join(manifest["warnings"][:5])
                     + (" ..." if len(manifest["warnings"]) > 5 else ""))
    lines.append("  full outline (every heading, every CTA string): live-site-manifest.json")
    return "\n".join(lines)


def build_digest(result: dict) -> str:
    lines = [f"brand-kit extraction: {result['source_url']}"]

    logo = result["logo"]
    if logo["primary"]:
        lines.append(f"  logo: {logo['primary']['path']} ({logo['primary']['source']}, "
                      f"score={logo['primary']['score']}) + {len(logo['candidates'])} alternate(s)")
    else:
        lines.append("  logo: none found")

    palette = result["colors"]["palette"]
    top8 = palette[:8]
    if top8:
        lines.append(f"  colors: {len(palette)} found, top: " +
                      ", ".join(f"{c['hex']}({c['confidence']})" for c in top8))
    else:
        lines.append("  colors: none found")

    fonts = result["typography"]["font_families"]
    lines.append(f"  fonts: {', '.join(fonts) if fonts else 'none found'}")

    all_warnings = (logo["warnings"] + result["colors"]["warnings"] +
                     result["typography"]["warnings"])
    if all_warnings:
        lines.append(f"  warnings ({len(all_warnings)}):")
        for w in all_warnings:
            lines.append(f"    - {w}")

    lines.append(f"  written: {result['_json_path']}")
    return "\n".join(lines)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--slug", required=True)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--max-stylesheets", type=int, default=5)
    ap.add_argument("--no-fonts", action="store_true")
    ap.add_argument("--no-logo-sample", action="store_true")
    ap.add_argument("--structure", action="store_true",
                     help="also crawl the site's routes and write live-site-manifest.json "
                          "(heading outline, CTA strings, landmarks per page)")
    ap.add_argument("--max-pages", type=int, default=12,
                     help="cap on routes crawled by --structure (default 12)")
    ap.add_argument("--plan-only", action="store_true",
                     help="print planned fetch targets and exit; no network calls")
    args = ap.parse_args()

    base_url = args.url if args.url.endswith("/") or "://" in args.url else args.url
    parsed = urlparse(base_url if "://" in base_url else f"https://{base_url}")
    base_url = f"{parsed.scheme}://{parsed.netloc}/"

    if args.plan_only:
        print(f"PLAN: would fetch homepage {base_url}", file=sys.stderr)
        print(f"PLAN: would discover up to {args.max_stylesheets} stylesheets, "
              f"favicon/apple-touch-icon links, og:image, and header/nav logo <img> candidates",
              file=sys.stderr)
        print(f"PLAN: would download the top-scored logo candidate + all runner-ups to "
              f"{args.out / 'assets'}", file=sys.stderr)
        if args.structure:
            print(f"PLAN: would read robots.txt + sitemap.xml + nav links, then fetch up to "
                  f"{args.max_pages} routes and outline each into "
                  f"{args.out / 'live-site-manifest.json'}", file=sys.stderr)
        return 0

    logo_warnings = Warnings()
    color_warnings = Warnings()
    font_warnings = Warnings()

    assets_dir = args.out / "assets"
    client = httpx.Client(timeout=TIMEOUT, follow_redirects=True)

    fetched = fetch_html(client, base_url, logo_warnings)
    if fetched is None:
        color_warnings.items = list(logo_warnings.items)
        font_warnings.items = list(logo_warnings.items)
        html, status = "", 0
    else:
        html, status = fetched

    # --- logo ---------------------------------------------------------------------
    logo_primary = None
    logo_candidates_out = []
    if html:
        try:
            candidates = find_logo_candidates(html, base_url)
            for c in candidates:
                c["score"] = score_logo_candidate(c)
            candidates.sort(key=lambda c: -c["score"])
        except Exception as e:
            logo_warnings.add(f"logo candidate discovery failed: {e}")
            candidates = []

        if not candidates:
            logo_warnings.add("no logo candidates found (no favicon/apple-touch-icon/og:image/"
                               "header img matched)")

        for i, cand in enumerate(candidates):
            ext = Path(urlparse(cand["url"]).path).suffix or ".bin"
            fname = "logo-primary" + ext if i == 0 else f"logo-candidate-{i + 1}{ext}"
            dl = download_asset(client, cand["url"], assets_dir / fname, logo_warnings)
            if dl is None:
                continue
            entry = {**cand, "path": str(Path("assets") / fname),
                      "content_type": dl["content_type"]}
            if i == 0:
                logo_primary = entry
            else:
                logo_candidates_out.append(entry)

    # --- colors: declared ----------------------------------------------------------
    css_colors, theme_color = [], None
    css_texts: list[str] = []
    stylesheets_fetched = stylesheets_skipped = 0
    if html:
        try:
            css_texts, stylesheets_skipped = collect_stylesheets(
                html, base_url, client, args.max_stylesheets, color_warnings)
            stylesheets_fetched = len(css_texts)
            css_colors = extract_css_colors(css_texts)
            theme_color = extract_theme_color_meta(html)
        except Exception as e:
            color_warnings.add(f"declared-color extraction failed: {e}")
        if not css_colors and not theme_color:
            color_warnings.add("no declared colors found in CSS or theme-color meta tag")

    # --- colors: sampled from logo ---------------------------------------------------
    logo_colors = []
    if logo_primary and not args.no_logo_sample:
        try:
            logo_colors = sample_logo_colors(
                Path(args.out) / logo_primary["path"], logo_primary["content_type"],
                color_warnings)
        except Exception as e:
            color_warnings.add(f"logo color sampling failed: {e}")

    ranked_palette = rank_colors(css_colors, logo_colors, theme_color)

    # --- typography -------------------------------------------------------------------
    fonts = []
    if not args.no_fonts:
        try:
            fonts = extract_fonts(css_texts)
            if not fonts:
                font_warnings.add("no font-family declarations found")
        except Exception as e:
            font_warnings.add(f"font extraction failed: {e}")

    # --- live-site structure (opt-in) --------------------------------------------------
    structure = None
    if args.structure:
        try:
            structure = run_structure_pass(client, base_url, html, args.max_pages)
        except Exception as e:
            eprint(f"WARN structure pass failed: {e}")

    result = {
        "generated_at": now_iso(),
        "slug": args.slug,
        "source_url": base_url,
        "logo": {
            "primary": logo_primary,
            "candidates": logo_candidates_out,
            "warnings": logo_warnings.items,
        },
        "colors": {
            "palette": ranked_palette,
            "theme_color_meta": theme_color,
            "warnings": color_warnings.items,
        },
        "typography": {
            "font_families": fonts,
            "warnings": font_warnings.items,
        },
        "voice": {
            "status": "pending-model-phase",
            "pages_analyzed": [],
            "descriptors": {},
            "verbatim_samples": [],
            # The lexicon is `gtm.py verify`'s per-company vocabulary hook, filled from
            # brand-kit.md 2.3/2.4 in the model phase. Emitted here as an empty, correctly
            # shaped stub rather than omitted, so a consumer can tell "no lexicon decided
            # yet" from "this projection predates the field" -- the second is a silently
            # disabled gate. `own` rows warn when a variant stands in for the term; `refuse`
            # rows fail. scope is "all" or "external".
            "lexicon": {
                "status": "pending-model-phase",
                # own:    {term, means, decided_in, variants[]}
                # refuse: {term, why, instead, scope: all|external, exempt[]}
                # readers_nouns: {theirs, ours, heard, public}
                "own": [],
                "refuse": [],
                "readers_nouns": [],
            },
            "warnings": [],
        },
        "verbal_identity": {
            "status": "pending-model-phase",
            "spec_file": None,
            "sections": [],
            "positioning_excerpt": None,
            "pillar_names": [],
        },
        "fetch_meta": {
            "html_status": status,
            "stylesheets_fetched": stylesheets_fetched,
            "stylesheets_skipped_over_cap": stylesheets_skipped,
        },
    }

    args.out.mkdir(parents=True, exist_ok=True)
    if structure is not None:
        manifest_path = args.out / "live-site-manifest.json"
        manifest_path.write_text(json.dumps(structure, indent=2))
        result["structure"] = {
            "status": "extracted",
            "manifest": str(Path(manifest_path.name)),
            "route_count": structure["route_count"],
            "warnings": structure["warnings"],
        }

    json_path = args.out / "brand-kit.json"
    json_path.write_text(json.dumps(result, indent=2))
    result["_json_path"] = str(json_path)

    print(build_digest(result))
    if structure is not None:
        print(build_structure_digest(structure))
    return 0


if __name__ == "__main__":
    sys.exit(main())
