#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27"]
# ///
"""geo-audit dispatch engine — runs a query matrix against native provider web-search APIs
(Anthropic, OpenAI, Google Gemini, Perplexity), extracts citations, and appends dashboard-ready
rows to citation-report.json.

Each engine is independently optional: present its API key in the environment and it gets
audited; absent, it's skipped with a one-line stderr notice and the run continues with whatever
engines remain — never abort the whole sweep over one missing key. Microsoft Copilot has no
public API for the consumer product and is never dispatched here; see SKILL.md Phase 3.

Bulk I/O (the provider calls and their raw JSON payloads) stays entirely inside this script, per
the project rules' "bulk I/O never in the model's context" invariant (.clinerules/01-project.md) —
only a bounded digest is printed
to stdout for the invoking agent to read back.

Usage:
  uv run run_audit.py --matrix matrix.json --output citation-report.json \
      [--domain ng-voice.com] [--plan-only]

matrix.json shape:
  {
    "engines": ["anthropic", "openai", "google", "perplexity"],
    "queries": [
      {"query_text": "...", "persona": "...", "pipeline_stage": "...",
       "region_label": "...", "region_iso": "DE"},
      ...
    ]
  }

Target domain resolution: --domain > GEO_AUDIT_TARGET_DOMAIN env var > hard-fail.

Per-engine API key / model-override env vars:
  anthropic:  ANTHROPIC_API_KEY   (model override: ANTHROPIC_MODEL)
  openai:     OPENAI_API_KEY      (model override: OPENAI_MODEL)
  google:     GOOGLE_API_KEY      (model override: GOOGLE_MODEL)
  perplexity: PERPLEXITY_API_KEY  (model override: PERPLEXITY_MODEL)
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable
from urllib.parse import urlparse

import httpx


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def normalize_domain(url: str) -> str:
    try:
        host = urlparse(url).netloc.lower()
    except Exception:
        return ""
    return host[4:] if host.startswith("www.") else host


def domain_matches(url: str, target: str) -> bool:
    host = normalize_domain(url)
    return host == target or host.endswith("." + target)


# --- per-engine request builders / response parsers -------------------------------
# Each build_* returns (url, headers, json_body); each parse_* returns the flat list of cited
# URLs from that provider's response shape. normalize_domain/domain_matches above are shared and
# provider-agnostic — they operate on whatever list[str] a parse_* function produces.

def build_anthropic(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url = "https://api.anthropic.com/v1/messages"
    headers = {
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }
    body = {
        "model": model,
        "max_tokens": 1024,
        "messages": [{"role": "user", "content": q["query_text"]}],
        "tools": [{
            "type": "web_search_20250305",
            "name": "web_search",
            "max_uses": 5,
            "user_location": {"type": "approximate", "country": q["region_iso"]},
        }],
    }
    return url, headers, body


def parse_anthropic(data: dict) -> list[str]:
    urls = []
    for block in data.get("content") or []:
        if block.get("type") == "text":
            for c in block.get("citations") or []:
                if c.get("url"):
                    urls.append(c["url"])
    return urls


def build_openai(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url = "https://api.openai.com/v1/responses"
    headers = {"Authorization": f"Bearer {api_key}"}
    body = {
        "model": model,
        "tools": [{
            "type": "web_search",
            "user_location": {"type": "approximate", "country": q["region_iso"]},
        }],
        "input": q["query_text"],
        # No max_output_tokens cap: measured live, input tokens (the web_search tool's retrieved
        # context) dominate cost at ~17K vs ~1K output tokens, so capping output saves ~0.3% of
        # total cost while risking status:"incomplete" — a truncated response can lose annotations
        # that would have appeared later in the text, producing a false "not cited" result.
    }
    return url, headers, body


def parse_openai(data: dict) -> list[str]:
    urls = []
    for item in data.get("output") or []:
        if item.get("type") != "message":
            continue
        for c in item.get("content") or []:
            if c.get("type") != "output_text":
                continue
            for a in c.get("annotations") or []:
                if a.get("type") == "url_citation" and a.get("url"):
                    urls.append(a["url"])
    return urls


def build_google(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    headers = {"x-goog-api-key": api_key, "Content-Type": "application/json"}
    body = {
        "contents": [{"parts": [{"text": q["query_text"]}]}],
        "tools": [{"google_search": {}}],
    }
    return url, headers, body


def parse_google(data: dict) -> list[str]:
    # groundingChunks[].web.uri is an opaque vertexaisearch.cloud.google.com redirect wrapper,
    # not the cited page's real URL, so it's useless for domain matching. web.title is reliably
    # the bare registrable domain instead (confirmed empirically, not documented) — wrap it as a
    # pseudo-URL so normalize_domain/domain_matches, written for real URLs, work unchanged.
    urls = []
    for cand in data.get("candidates") or []:
        gm = cand.get("groundingMetadata") or {}
        for chunk in gm.get("groundingChunks") or []:
            title = (chunk.get("web") or {}).get("title")
            if title:
                urls.append(f"https://{title}")
    return urls


def build_perplexity(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url = "https://api.perplexity.ai/v1/sonar"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    body = {
        "model": model,
        "messages": [{"role": "user", "content": q["query_text"]}],
        "web_search_options": {"user_location": {"country": q["region_iso"]}},
        # Caps completion length only — search_context_size/search_type are left at their
        # defaults so citation breadth is untouched; the audit just doesn't need a long answer.
        "max_tokens": 800,
    }
    return url, headers, body


def parse_perplexity(data: dict) -> list[str]:
    citations = data.get("citations")
    if citations:
        return list(citations)
    return [r["url"] for r in (data.get("search_results") or []) if r.get("url")]


@dataclass(frozen=True)
class Engine:
    name: str
    key_env: str
    model_env: str
    default_model: str
    supports_region: bool
    build: Callable[[str, str, dict], tuple[str, dict, dict]]
    parse: Callable[[dict], list[str]]


# Default models are current-generation as of this refactor (2026-07) — model IDs drift, verify
# these are still current before relying on them. Each is overridable via its *_MODEL env var
# without touching this file. Microsoft Copilot has no public API for the consumer product and is
# deliberately absent from this table — see SKILL.md Phase 3.
ENGINES: dict[str, Engine] = {
    "anthropic": Engine("anthropic", "ANTHROPIC_API_KEY", "ANTHROPIC_MODEL",
                         "claude-haiku-4-5-20251001", True, build_anthropic, parse_anthropic),
    "openai": Engine("openai", "OPENAI_API_KEY", "OPENAI_MODEL",
                      "gpt-4.1", True, build_openai, parse_openai),
    "google": Engine("google", "GOOGLE_API_KEY", "GOOGLE_MODEL",
                      "gemini-3.5-flash", False, build_google, parse_google),
    "perplexity": Engine("perplexity", "PERPLEXITY_API_KEY", "PERPLEXITY_MODEL",
                          "sonar-pro", True, build_perplexity, parse_perplexity),
}


@dataclass(frozen=True)
class ResolvedEngine:
    engine: Engine
    api_key: str
    model: str


def resolve_engines(requested: list[str]) -> tuple[list[ResolvedEngine], list[dict]]:
    """Resolved once before the dispatch loop, so a skip notice prints exactly once per missing
    key rather than once per query."""
    active: list[ResolvedEngine] = []
    skipped: list[dict] = []
    for name in requested:
        engine = ENGINES.get(name)
        if engine is None:
            skipped.append({"engine": name, "reason": "unknown engine name"})
            print(f"SKIP {name}: unknown engine name", file=sys.stderr)
            continue
        api_key = os.environ.get(engine.key_env)
        if not api_key:
            skipped.append({"engine": name, "reason": f"{engine.key_env} not set"})
            print(f"SKIP {name}: {engine.key_env} not set", file=sys.stderr)
            continue
        model = os.environ.get(engine.model_env) or engine.default_model
        active.append(ResolvedEngine(engine, api_key, model))
    return active, skipped


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--matrix", required=True, type=Path)
    ap.add_argument("--output", required=True, type=Path)
    ap.add_argument("--domain", default=None,
                     help="target company domain, e.g. ng-voice.com "
                          "(falls back to GEO_AUDIT_TARGET_DOMAIN env var if omitted)")
    ap.add_argument("--plan-only", action="store_true",
                     help="print the computed matrix size and exit; no API calls")
    ap.add_argument("--max-calls", type=int, default=40)
    args = ap.parse_args()

    matrix = json.loads(args.matrix.read_text())
    requested_engines = matrix["engines"]
    queries = matrix["queries"]

    active, skipped = resolve_engines(requested_engines)
    raw_total = len(requested_engines) * len(queries)
    active_total = len(active) * len(queries)

    print(f"Matrix: {len(queries)} queries x {len(requested_engines)} requested engines "
          f"({len(active)} active) = {raw_total} raw / {active_total} active calls",
          file=sys.stderr)

    if args.plan_only:
        return 0

    if not active:
        print("No engines available: every requested engine is either unknown or missing its "
              "API key. Set at least one of ANTHROPIC_API_KEY / OPENAI_API_KEY / GOOGLE_API_KEY / "
              "PERPLEXITY_API_KEY in the environment.", file=sys.stderr)
        return 1

    if active_total > args.max_calls:
        print(f"REFUSING: {active_total} active calls exceeds cap of {args.max_calls}. "
              f"Narrow scope or pass a higher --max-calls explicitly.", file=sys.stderr)
        return 1

    target_domain = args.domain or os.environ.get("GEO_AUDIT_TARGET_DOMAIN")
    if not target_domain:
        print("No target domain: pass --domain or set GEO_AUDIT_TARGET_DOMAIN.", file=sys.stderr)
        return 1
    target_domain = target_domain.lower()
    if target_domain.startswith("www."):
        target_domain = target_domain[4:]

    client = httpx.Client(timeout=60.0)

    results: list[dict] = []
    n_success = 0
    n_cited = 0
    n_errors = 0
    n_no_citations = 0
    misses = []

    for q in queries:
        for re_ in active:
            url, headers, body = re_.engine.build(re_.api_key, re_.model, q)
            try:
                resp = client.post(url, headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
            except Exception as e:
                n_errors += 1
                print(f"ERROR {re_.engine.name} / {q['query_text'][:60]!r}: {e}", file=sys.stderr)
                continue

            try:
                urls = re_.engine.parse(data)
            except Exception as e:
                n_errors += 1
                print(f"PARSE ERROR {re_.engine.name} / {q['query_text'][:60]!r}: {e}",
                      file=sys.stderr)
                continue

            cited = any(domain_matches(u, target_domain) for u in urls)
            n_success += 1
            if cited:
                n_cited += 1
            elif urls:
                misses.append({
                    "query": q["query_text"], "engine": re_.engine.name, "region": q["region_label"],
                    "cited_instead": sorted({normalize_domain(u) for u in urls})[:3],
                })
            else:
                n_no_citations += 1

            results.append({
                "timestamp": now_iso(),
                "engine": re_.engine.name,
                "model": re_.model,
                "pipeline_stage": q["pipeline_stage"],
                "region": q["region_label"],
                "region_localized": re_.engine.supports_region,
                "persona": q["persona"],
                "query_text": q["query_text"],
                "citation_success": cited,
                "extracted_urls": urls,
            })
            time.sleep(0.3)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    existing = []
    if args.output.exists():
        try:
            existing = json.loads(args.output.read_text())
        except Exception:
            existing = []
    existing.extend(results)
    args.output.write_text(json.dumps(existing, indent=2))

    digest = {
        "engines_used": [re_.engine.name for re_ in active],
        "engines_skipped": skipped,
        "region_localization_unsupported": sorted(
            name for name, e in ENGINES.items() if not e.supports_region
        ),
        "total_calls_attempted": active_total,
        "successful_calls": n_success,
        "errors": n_errors,
        "no_citations_returned": n_no_citations,
        "citation_rate": f"{n_cited}/{n_success}" if n_success else "0/0",
        "misses_sample": misses[:6],
        "output_file": str(args.output),
    }
    print(json.dumps(digest, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
