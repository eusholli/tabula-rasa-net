#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx>=0.27", "python-dotenv>=1.0"]
# ///
"""geo-audit dispatch engine.

Runs a buyer-query matrix against native provider web-search APIs (Anthropic, OpenAI,
Google Gemini, Perplexity), extracts cited URLs AND the answer text, scores brand and
competitor mentions, and appends dashboard-ready rows to citation-report.json. Optional
layers, all matrix/key gated:

  * belief probes: multi-turn persona conversations (matrix "probes") appended to
    belief-report.json. The constraint follow-up turns show which vendor the model
    routes a buyer to once real requirements land.
  * Plausible AI-referral pull (PLAUSIBLE_API_KEY): human click-throughs from AI
    assistants (Plausible's "AI Assistants" channel) appended to
    ai-referral-report.json. Lower bound only: zero-click consumption and AI crawlers
    are invisible to JS analytics (SKILL.md "Plausible AI-referral layer").

Each engine is independently optional: present its API key in the environment and it gets
audited; absent, it's skipped with a one-line stderr notice and the run continues with
whatever engines remain, never aborting the whole sweep over one missing key. Microsoft
Copilot has no public API for the consumer product and is never dispatched here; the
Plausible AI channel covers Copilot referrals passively.

Bulk I/O (provider calls, Plausible pulls, raw JSON payloads) stays inside this script,
per the project rules' "bulk I/O never in the model's context" invariant
(.clinerules/01-project.md). Full raw responses go to a gitignored sidecar
(<output dir>/raw/<run>.json) for later belief reading at zero re-call cost; only a
bounded digest prints to stdout.

Usage:
  uv run run_audit.py --matrix matrix.json --output citation-report.json [--domain acme.com]
  uv run run_audit.py --matrix matrix.json --output citation-report.json --plan-only
  uv run run_audit.py --output citation-report.json --summarize [--matrix matrix.json]
  uv run run_audit.py --output citation-report.json --plausible-only [--domain acme.com]

matrix.json shape:
  {
    "engines": ["anthropic", "openai", "google", "perplexity"],
    "brand_aliases": ["acme", "acme corp"],
    "competitors": [{"name": "Contoso", "aliases": ["contoso"], "domains": ["contoso.com"]}],
    "queries": [
      {"query_text": "...", "persona": "...", "pipeline_stage": "...",
       "region_label": "...", "region_iso": "DE", "kind": "trend|exploration"}
    ],
    "probes": [
      {"persona": "...", "region_label": "...", "region_iso": "DE",
       "turns": ["category question", "constraint follow-up"]}
    ]
  }

  "brand_aliases", "competitors", "probes" and per-query "kind" are optional.
  brand_aliases defaults to the --domain value; "kind" defaults to "exploration".
  Trend claims may only be made from "trend"-kind queries repeated verbatim across runs
  (SKILL.md "Reading trends").

Target domain resolution: --domain > GEO_AUDIT_TARGET_DOMAIN env var > hard-fail.

Per-engine API key / model-override env vars:
  anthropic:  ANTHROPIC_API_KEY   (model override: ANTHROPIC_MODEL)
  openai:     OPENAI_API_KEY      (model override: OPENAI_MODEL)
  google:     GOOGLE_API_KEY      (model override: GOOGLE_MODEL)
  perplexity: PERPLEXITY_API_KEY  (model override: PERPLEXITY_MODEL)
Plausible:    PLAUSIBLE_API_KEY   (site override: PLAUSIBLE_SITE_ID, default = target
                                   domain; goal: PLAUSIBLE_GOAL, unset = goal query skipped)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable
from urllib.parse import urlparse

import httpx
from dotenv import load_dotenv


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


@dataclass(frozen=True)
class ParsedResponse:
    """What every engine parser returns: the flat cited-URL list (shared domain matching
    runs on this) plus the answer text (brand/competitor mention scoring and belief
    reading run on this)."""
    urls: list[str]
    text: str


def find_mentions(text: str, aliases: list[str] | tuple[str, ...]) -> list[str]:
    """Aliases appearing in `text`, case-insensitive, not glued inside a larger word.
    The edge guard keeps 'ng voice' from matching inside 'following voice'."""
    low = text.lower()
    hits = []
    for a in aliases:
        pat = r"(?<![\w-])" + re.escape(a.lower()) + r"(?![\w-])"
        if re.search(pat, low):
            hits.append(a)
    return hits


def mention_excerpt(text: str, aliases: list[str] | tuple[str, ...], width: int = 320) -> str:
    """The first sentence containing any alias, bounded to `width` chars; falls back to a
    window around the first match when the text has no clean sentence boundary."""
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        if find_mentions(sentence, aliases):
            return " ".join(sentence.split())[:width]
    low = text.lower()
    positions = [low.find(a.lower()) for a in aliases if low.find(a.lower()) >= 0]
    if not positions:
        return ""
    i = min(positions)
    half = width // 2
    return " ".join(text[max(0, i - half): i + half].split())


def text_excerpt(text: str, width: int = 200) -> str:
    return " ".join(text.split())[:width]


def answer_excerpt(text: str, width: int = 500) -> str:
    """The head of the normalized answer text, whitespace-collapsed and bounded to
    `width` chars. Committed to citation-report.json (schema v4) so downstream readers
    (dashboard, control panel) can show what an engine actually answered without
    re-parsing the gitignored raw/ sidecar; full payloads still live only there."""
    return " ".join(text.split())[:width]


@dataclass(frozen=True)
class Competitor:
    name: str
    aliases: tuple[str, ...]
    domains: tuple[str, ...]


def load_competitors(raw: list[dict] | None) -> list[Competitor]:
    comps = []
    for c in raw or []:
        name = str(c.get("name", "")).strip()
        if not name:
            continue
        aliases = tuple(str(a).lower() for a in (c.get("aliases") or [name]))
        domains = tuple(str(d).lower().removeprefix("www.") for d in (c.get("domains") or []))
        comps.append(Competitor(name, aliases, domains))
    return comps


def competitors_in_text(text: str, comps: list[Competitor]) -> list[str]:
    return sorted({c.name for c in comps if find_mentions(text, c.aliases)})


def competitor_for_url(url: str, comps: list[Competitor]) -> str | None:
    host = normalize_domain(url)
    if not host:
        return None
    for c in comps:
        for d in c.domains:
            if host == d or host.endswith("." + d):
                return c.name
    return None


# --- per-engine endpoints / request builders / response parsers ---------------------
# endpoint_for returns (url, headers) so single-turn sweep bodies and multi-turn probe
# bodies share the same target. Each parse_* normalizes its provider-specific response
# shape down to ParsedResponse; the per-provider differences never leak past that
# boundary. normalize_domain/domain_matches above are shared and provider-agnostic.

def endpoint_for(engine: str, api_key: str, model: str) -> tuple[str, dict]:
    if engine == "anthropic":
        return ("https://api.anthropic.com/v1/messages",
                {"x-api-key": api_key, "anthropic-version": "2023-06-01",
                 "content-type": "application/json"})
    if engine == "openai":
        return ("https://api.openai.com/v1/responses",
                {"Authorization": f"Bearer {api_key}"})
    if engine == "google":
        return (f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                {"x-goog-api-key": api_key, "Content-Type": "application/json"})
    if engine == "perplexity":
        return ("https://api.perplexity.ai/v1/sonar",
                {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"})
    raise ValueError(f"unknown engine: {engine}")


def _anthropic_body(model: str, messages: list[dict], region_iso: str) -> dict:
    return {
        "model": model,
        "max_tokens": 1024,
        "messages": messages,
        "tools": [{
            "type": "web_search_20250305",
            "name": "web_search",
            "max_uses": 5,
            "user_location": {"type": "approximate", "country": region_iso},
        }],
    }


def build_anthropic(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url, headers = endpoint_for("anthropic", api_key, model)
    body = _anthropic_body(
        model, [{"role": "user", "content": q["query_text"]}], q["region_iso"])
    return url, headers, body


def parse_anthropic(data: dict) -> ParsedResponse:
    urls, texts = [], []
    for block in data.get("content") or []:
        if block.get("type") == "text":
            if block.get("text"):
                texts.append(block["text"])
            for c in block.get("citations") or []:
                if c.get("url"):
                    urls.append(c["url"])
    return ParsedResponse(urls, "\n".join(texts))


def build_openai(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url, headers = endpoint_for("openai", api_key, model)
    body = {
        "model": model,
        "tools": [{
            "type": "web_search",
            "user_location": {"type": "approximate", "country": q["region_iso"]},
        }],
        "input": q["query_text"],
        # No max_output_tokens cap: measured live, input tokens (the web_search tool's
        # retrieved context) dominate cost at ~17K vs ~1K output tokens, so capping output
        # saves ~0.3% of total cost while risking status:"incomplete" — a truncated
        # response can lose annotations that would have appeared later in the text,
        # producing a false "not cited" result.
    }
    return url, headers, body


def parse_openai(data: dict) -> ParsedResponse:
    urls, texts = [], []
    for item in data.get("output") or []:
        if item.get("type") != "message":
            continue
        for c in item.get("content") or []:
            if c.get("type") != "output_text":
                continue
            if c.get("text"):
                texts.append(c["text"])
            for a in c.get("annotations") or []:
                if a.get("type") == "url_citation" and a.get("url"):
                    urls.append(a["url"])
    return ParsedResponse(urls, "\n".join(texts))


def build_google(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url, headers = endpoint_for("google", api_key, model)
    body = {
        "contents": [{"parts": [{"text": q["query_text"]}]}],
        "tools": [{"google_search": {}}],
    }
    return url, headers, body


def parse_google(data: dict) -> ParsedResponse:
    # groundingChunks[].web.uri is an opaque vertexaisearch.cloud.google.com redirect
    # wrapper, not the cited page's real URL, so it's useless for domain matching.
    # web.title is reliably the bare registrable domain instead (confirmed empirically,
    # not documented) — wrap it as a pseudo-URL so normalize_domain/domain_matches,
    # written for real URLs, work unchanged.
    urls, texts = [], []
    for cand in data.get("candidates") or []:
        gm = cand.get("groundingMetadata") or {}
        for chunk in gm.get("groundingChunks") or []:
            title = (chunk.get("web") or {}).get("title")
            if title:
                urls.append(f"https://{title}")
        for part in (cand.get("content") or {}).get("parts") or []:
            if part.get("text"):
                texts.append(part["text"])
    return ParsedResponse(urls, "\n".join(texts))


def build_perplexity(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url, headers = endpoint_for("perplexity", api_key, model)
    body = {
        "model": model,
        "messages": [{"role": "user", "content": q["query_text"]}],
        "web_search_options": {"user_location": {"country": q["region_iso"]}},
        # Caps completion length only — search_context_size/search_type are left at their
        # defaults so citation breadth is untouched; the audit just doesn't need a long
        # answer.
        "max_tokens": 800,
    }
    return url, headers, body


def parse_perplexity(data: dict) -> ParsedResponse:
    texts = []
    for choice in data.get("choices") or []:
        content = (choice.get("message") or {}).get("content")
        if content:
            texts.append(content)
    citations = data.get("citations")
    if citations:
        return ParsedResponse(list(citations), "\n".join(texts))
    urls = [r["url"] for r in (data.get("search_results") or []) if r.get("url")]
    return ParsedResponse(urls, "\n".join(texts))


def build_probe_body(engine: str, model: str, region_iso: str,
                     history: list[tuple[str, str]], new_turn: str,
                     prev_response_id: str | None) -> dict:
    """One turn of a multi-turn belief probe. `history` holds prior (user, assistant-text)
    pairs and each provider gets its native conversation shape, except OpenAI, which
    chains server-side via previous_response_id instead of resending history."""
    if engine == "anthropic":
        messages: list[dict] = []
        for u, a in history:
            messages.append({"role": "user", "content": u})
            messages.append({"role": "assistant", "content": a})
        messages.append({"role": "user", "content": new_turn})
        return _anthropic_body(model, messages, region_iso)
    if engine == "openai":
        body: dict = {
            "model": model,
            "tools": [{"type": "web_search",
                       "user_location": {"type": "approximate", "country": region_iso}}],
            "input": new_turn,
        }
        if prev_response_id:
            body["previous_response_id"] = prev_response_id
        return body
    if engine == "google":
        contents: list[dict] = []
        for u, a in history:
            contents.append({"role": "user", "parts": [{"text": u}]})
            contents.append({"role": "model", "parts": [{"text": a}]})
        contents.append({"role": "user", "parts": [{"text": new_turn}]})
        return {"contents": contents, "tools": [{"google_search": {}}]}
    if engine == "perplexity":
        messages = []
        for u, a in history:
            messages.append({"role": "user", "content": u})
            messages.append({"role": "assistant", "content": a})
        messages.append({"role": "user", "content": new_turn})
        return {"model": model, "messages": messages,
                "web_search_options": {"user_location": {"country": region_iso}},
                "max_tokens": 800}
    raise ValueError(f"unknown engine: {engine}")


@dataclass(frozen=True)
class Engine:
    name: str
    key_env: str
    model_env: str
    default_model: str
    supports_region: bool
    build: Callable[[str, str, dict], tuple[str, dict, dict]]
    parse: Callable[[dict], ParsedResponse]


# Default models are current-generation as of this refactor (2026-07) — model IDs drift,
# verify these are still current before relying on them. Each is overridable via its
# *_MODEL env var without touching this file. Microsoft Copilot has no public API for the
# consumer product and is deliberately absent from this table — see SKILL.md Phase 3.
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
    """Resolved once per run, before any calls, so a skip notice prints exactly once per
    missing key rather than once per query."""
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


def append_json(path: Path, new_rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    existing: list = []
    if path.exists():
        try:
            existing = json.loads(path.read_text())
        except Exception:
            existing = []
    existing.extend(new_rows)
    path.write_text(json.dumps(existing, indent=2))


def run_sweep(client: httpx.Client, active: list[ResolvedEngine], queries: list[dict],
              target_domain: str, brand_aliases: list[str], comps: list[Competitor],
              raw_log: list[dict]) -> tuple[list[dict], dict]:
    results: list[dict] = []
    n_success = n_cited = n_brand = n_errors = n_no_citations = 0
    misses: list[dict] = []
    comp_cited: dict[str, int] = {}

    for q in queries:
        for re_ in active:
            url, headers, body = re_.engine.build(re_.api_key, re_.model, q)
            try:
                resp = client.post(url, headers=headers, json=body)
                resp.raise_for_status()
                data = resp.json()
            except Exception as e:
                n_errors += 1
                print(f"ERROR {re_.engine.name} / {q['query_text'][:60]!r}: {e}",
                      file=sys.stderr)
                continue
            raw_log.append({"kind": "sweep", "engine": re_.engine.name,
                            "model": re_.model, "query_text": q["query_text"],
                            "response": data})
            try:
                parsed = re_.engine.parse(data)
            except Exception as e:
                n_errors += 1
                print(f"PARSE ERROR {re_.engine.name} / {q['query_text'][:60]!r}: {e}",
                      file=sys.stderr)
                continue

            cited = any(domain_matches(u, target_domain) for u in parsed.urls)
            brand_hits = find_mentions(parsed.text, brand_aliases)
            comp_hits = competitors_in_text(parsed.text, comps)
            n_success += 1
            if cited:
                n_cited += 1
            if brand_hits:
                n_brand += 1
            for u in parsed.urls:
                name = competitor_for_url(u, comps)
                if name:
                    comp_cited[name] = comp_cited.get(name, 0) + 1
            if not cited and parsed.urls:
                misses.append({
                    "query": q["query_text"], "engine": re_.engine.name,
                    "region": q["region_label"],
                    "cited_instead": sorted({normalize_domain(u) for u in parsed.urls})[:3],
                })
            elif not parsed.urls:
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
                "query_kind": q.get("kind", "exploration"),
                "citation_success": cited,
                "extracted_urls": parsed.urls,
                "brand_mentioned": bool(brand_hits),
                "mention_excerpt": (mention_excerpt(parsed.text, brand_aliases)
                                    if brand_hits else ""),
                "competitors_mentioned": comp_hits,
                "answer_excerpt": answer_excerpt(parsed.text),
                "answer_chars": len(parsed.text),
            })
            time.sleep(0.3)

    stats = {"n_success": n_success, "n_cited": n_cited, "n_brand": n_brand,
             "n_errors": n_errors, "n_no_citations": n_no_citations,
             "misses": misses, "comp_cited": comp_cited}
    return results, stats


def run_probes(client: httpx.Client, active: list[ResolvedEngine], probes: list[dict],
               brand_aliases: list[str], comps: list[Competitor],
               raw_log: list[dict]) -> tuple[list[dict], int]:
    """Multi-turn belief probes: each probe x engine runs as one fresh conversation, turns
    in order. The follow-up turns carry the buyer constraints (strategy doors/objections);
    which vendor the model routes to once constraints land is the belief signal."""
    records: list[dict] = []
    n_errors = 0
    for probe in probes:
        for re_ in active:
            url, headers = endpoint_for(re_.engine.name, re_.api_key, re_.model)
            history: list[tuple[str, str]] = []
            prev_response_id: str | None = None
            turns_out: list[dict] = []
            for turn_q in probe["turns"]:
                body = build_probe_body(re_.engine.name, re_.model,
                                        probe.get("region_iso", "US"), history, turn_q,
                                        prev_response_id)
                try:
                    resp = client.post(url, headers=headers, json=body)
                    resp.raise_for_status()
                    data = resp.json()
                    parsed = re_.engine.parse(data)
                except Exception as e:
                    n_errors += 1
                    print(f"PROBE ERROR {re_.engine.name} / "
                          f"{probe.get('persona', '?')} / {turn_q[:50]!r}: {e}",
                          file=sys.stderr)
                    turns_out.append({"query": turn_q, "error": str(e)[:200]})
                    break  # broken conversation state makes later turns meaningless
                raw_log.append({"kind": "probe", "engine": re_.engine.name,
                                "model": re_.model,
                                "persona": probe.get("persona", ""),
                                "turn": turn_q, "response": data})
                brand_hits = find_mentions(parsed.text, brand_aliases)
                turns_out.append({
                    "query": turn_q,
                    "brand_mentioned": bool(brand_hits),
                    "competitors_mentioned": competitors_in_text(parsed.text, comps),
                    "cited_domains": sorted({d for d in (normalize_domain(u)
                                                         for u in parsed.urls) if d})[:10],
                    "excerpt": (mention_excerpt(parsed.text, brand_aliases)
                                if brand_hits else text_excerpt(parsed.text)),
                })
                history.append((turn_q, parsed.text))
                if re_.engine.name == "openai":
                    prev_response_id = data.get("id") or prev_response_id
                time.sleep(0.3)
            records.append({
                "timestamp": now_iso(),
                "engine": re_.engine.name,
                "model": re_.model,
                "persona": probe.get("persona", ""),
                "region": probe.get("region_label", ""),
                "region_localized": re_.engine.supports_region,
                "turns": turns_out,
            })
    return records, n_errors


# --- Plausible AI-referral layer ----------------------------------------------------
# Human click-throughs from AI assistants, grouped by Plausible's "AI Assistants"
# channel (chatgpt.com, claude.ai, perplexity.ai, gemini.google.com,
# copilot.microsoft.com, ...). Two hard limits, per SKILL.md: (1) lower bound only —
# zero-click answer consumption leaves no referral; (2) JS-only tracking sees no AI
# crawlers (GPTBot etc.), so "what the models are reading" still needs server logs.

AI_REFERRER_SOURCES = [
    "chatgpt.com", "chat.openai.com", "perplexity.ai", "claude.ai", "gemini.google.com",
    "copilot.microsoft.com", "chat.mistral.ai", "mistral.ai", "meta.ai", "grok.com",
    "you.com", "phind.com", "deepseek.com", "chat.deepseek.com",
]
PLAUSIBLE_API = "https://plausible.io/api/v2/query"
PLAUSIBLE_METRICS = ["visitors", "visits", "pageviews", "bounce_rate", "visit_duration"]


def plausible_query(client: httpx.Client, api_key: str, site_id: str, body: dict) -> dict:
    resp = client.post(PLAUSIBLE_API,
                       headers={"Authorization": f"Bearer {api_key}",
                                "Content-Type": "application/json"},
                       json={"site_id": site_id, **body})
    resp.raise_for_status()
    return resp.json()


def plausible_rows(resp: dict, metrics: list[str]) -> list[dict]:
    # Assumption: each result row's "metrics" array is ordered like the requested
    # "metrics" list (Plausible v2 response structure).
    rows = []
    for r in resp.get("results") or []:
        dims = r.get("dimensions") or []
        row = dict(zip(metrics, r.get("metrics") or []))
        if dims:
            row["label"] = dims[0]
        rows.append(row)
    return rows


def pull_plausible(client: httpx.Client, api_key: str, site_id: str,
                   goal: str | None) -> dict:
    channel_filter = ["is", "visit:channel", ["AI Assistants"]]

    def run(filters: list, dimensions: list[str],
            metrics: list[str] = PLAUSIBLE_METRICS) -> dict:
        body: dict = {"metrics": metrics, "date_range": "30d", "filters": filters}
        if dimensions:
            body["dimensions"] = dimensions
        return plausible_query(client, api_key, site_id, body)

    filters = [channel_filter]
    mode = "channel:AI Assistants"
    try:
        by_source = plausible_rows(run(filters, ["visit:source"]), PLAUSIBLE_METRICS)
    except httpx.HTTPStatusError as e:
        if e.response.status_code != 400:
            raise
        # Older/plan-limited API without visit:channel: fall back to a source list.
        filters = [["is", "visit:source", AI_REFERRER_SOURCES]]
        mode = "source-list fallback"
        by_source = plausible_rows(run(filters, ["visit:source"]), PLAUSIBLE_METRICS)

    totals = plausible_rows(run(filters, []), PLAUSIBLE_METRICS)
    entry_pages = plausible_rows(run(filters, ["visit:entry_page"]), PLAUSIBLE_METRICS)
    by_source.sort(key=lambda r: -(r.get("visitors") or 0))
    entry_pages.sort(key=lambda r: -(r.get("visitors") or 0))

    goal_row = None
    if goal:
        try:
            g = plausible_query(client, api_key, site_id,
                                {"metrics": ["events", "visitors"], "date_range": "30d",
                                 "filters": filters + [["is", "event:goal", [goal]]]})
            rows = plausible_rows(g, ["events", "visitors"])
            goal_row = {"goal": goal,
                        **(rows[0] if rows else {"events": 0, "visitors": 0})}
        except httpx.HTTPStatusError:
            goal_row = {"goal": goal,
                        "error": "goal query rejected (goal created in Plausible?)"}

    total_visits = (totals[0].get("visits") if totals else 0) or 0
    return {
        "timestamp": now_iso(),
        "site_id": site_id,
        "date_range": "30d",
        "filter_mode": mode,
        "totals": totals[0] if totals else {},
        "by_source": by_source[:10],
        "top_entry_pages": entry_pages[:10],
        "goal_conversion": goal_row,
        "note": ("Lower bound: zero-click AI answers leave no referral, and JS analytics "
                 "sees no AI crawlers. Absence of referrals is not absence of visibility."
                 if total_visits == 0 else
                 "Human click-throughs from AI assistants only; crawlers and zero-click "
                 "consumption are invisible to this layer."),
    }


def plausible_main(args: argparse.Namespace, referral_path: Path,
                   digest_only: bool = False):
    """Returns a digest value when digest_only, else an exit code. Never raises:
    a Plausible failure must not fail the sweep."""
    api_key = os.environ.get("PLAUSIBLE_API_KEY")
    if not api_key:
        if not digest_only:
            print("SKIP plausible: PLAUSIBLE_API_KEY not set", file=sys.stderr)
        return "skipped (PLAUSIBLE_API_KEY not set)" if digest_only else 0
    site_id = os.environ.get("PLAUSIBLE_SITE_ID")
    if not site_id:
        d = args.domain or os.environ.get("GEO_AUDIT_TARGET_DOMAIN") or ""
        site_id = d.lower().removeprefix("www.")
    if not site_id:
        msg = "skipped (no site id: set PLAUSIBLE_SITE_ID or pass --domain)"
        if not digest_only:
            print(f"SKIP plausible: {msg}", file=sys.stderr)
        return msg if digest_only else 1
    goal = os.environ.get("PLAUSIBLE_GOAL")  # unset: goal attribution query is skipped
    client = httpx.Client(timeout=30.0)
    try:
        entry = pull_plausible(client, api_key, site_id, goal)
    except Exception as e:
        msg = f"error ({type(e).__name__}: {e})"
        print(f"PLAUSIBLE ERROR: {e}", file=sys.stderr)
        return msg if digest_only else 1
    append_json(referral_path, [entry])
    summary = {
        "site_id": entry["site_id"], "date_range": entry["date_range"],
        "filter_mode": entry["filter_mode"],
        "ai_visits_30d": entry["totals"].get("visits", 0),
        "top_ai_sources": [{"source": r.get("label"), "visitors": r.get("visitors")}
                           for r in entry["by_source"][:5]],
        "goal_conversion": entry["goal_conversion"],
        "report_file": str(referral_path),
    }
    if digest_only:
        return summary
    print(json.dumps({"plausible": summary, "note": entry["note"]}, indent=2))
    return 0


# --- trend reader --------------------------------------------------------------------

def row_engine(row: dict) -> str:
    if row.get("engine"):
        return row["engine"]
    return str(row.get("model_used", "unknown")).split("/")[0]


def summarize(report_path: Path, comps: list[Competitor]) -> dict:
    """Trend digest over the append-only log. Noise discipline (SKILL.md "Reading
    trends"): a shift visible in exactly one run is sampling noise; only a state that
    holds across the two most recent runs AND differs from earlier runs is reported as
    sustained. Handles all schema generations (model_used / engine+model / v3 mention
    fields)."""
    if not report_path.exists():
        return {"error": f"no report at {report_path}"}
    rows = json.loads(report_path.read_text())
    if not rows:
        return {"error": f"{report_path} is empty"}

    runs = sorted({r["timestamp"][:10] for r in rows})
    per_qe: dict[tuple[str, str], dict[str, list[bool]]] = {}
    comp_cited: dict[str, int] = {}
    comp_mentioned: dict[str, int] = {}
    brand_rows = brand_hits = 0
    for r in rows:
        key = (r["query_text"], row_engine(r))
        per_qe.setdefault(key, {}).setdefault(r["timestamp"][:10], []).append(
            bool(r.get("citation_success")))
        for u in r.get("extracted_urls") or []:
            name = competitor_for_url(u, comps)
            if name:
                comp_cited[name] = comp_cited.get(name, 0) + 1
        for n in r.get("competitors_mentioned") or []:
            comp_mentioned[n] = comp_mentioned.get(n, 0) + 1
        if "brand_mentioned" in r:
            brand_rows += 1
            brand_hits += bool(r["brand_mentioned"])

    # Headline rates window to the latest run and a trailing 3-run band (day-1000
    # plan step 1), not the whole append-only log: after N runs a perfect sweep
    # can only move an all-time average by 1/N, which stops telling the CMO
    # whether recent work is landing. The per-query trend loop below is untouched
    # -- it already windows correctly with its own noise discipline.
    def rate(window_rows: list[dict]) -> str:
        return f"{sum(1 for r in window_rows if r.get('citation_success'))}/{len(window_rows)}"

    def brand_rate(window_rows: list[dict]) -> str:
        wb_rows = [r for r in window_rows if "brand_mentioned" in r]
        if not wb_rows:
            return "n/a (rows predate schema v3)"
        return f"{sum(1 for r in wb_rows if r['brand_mentioned'])}/{len(wb_rows)}"

    latest_run = runs[-1] if runs else None
    trailing = set(runs[-3:])
    latest_run_rows = [r for r in rows if r["timestamp"][:10] == latest_run]
    trailing_rows = [r for r in rows if r["timestamp"][:10] in trailing]

    query_rows = []
    for (q, e), by_run in sorted(per_qe.items()):
        seq = [(run, any(flags)) for run, flags in sorted(by_run.items())]
        cited_runs = sum(1 for _, c in seq if c)
        trend = "baseline only (trend needs >= 3 runs)"
        if len(seq) >= 3:
            last, prev = seq[-1][1], seq[-2][1]
            earlier = [c for _, c in seq[:-2]]
            if last == prev and any(c != last for c in earlier):
                trend = "SUSTAINED RISE" if last else "SUSTAINED DROP"
            else:
                trend = "stable / noise"
        elif len(seq) == 2 and seq[0][1] != seq[1][1]:
            trend = "single shift (sampling noise until it repeats)"
        query_rows.append({"query": q, "engine": e, "runs": len(seq),
                           "cited_runs": f"{cited_runs}/{len(seq)}", "trend": trend})
    query_rows.sort(key=lambda r: (r["trend"] != "SUSTAINED DROP", r["query"]))

    return {
        "report": str(report_path),
        "runs_observed": runs,
        "rows": len(rows),
        "latest_run_citation_rate": rate(latest_run_rows) if latest_run else "n/a",
        "trailing_3run_citation_rate": rate(trailing_rows) if trailing else "n/a",
        "latest_run_brand_mention_rate": brand_rate(latest_run_rows) if latest_run else "n/a",
        "trailing_3run_brand_mention_rate": brand_rate(trailing_rows) if trailing else "n/a",
        "all_time_citation_rate":
            f"{sum(1 for r in rows if r.get('citation_success'))}/{len(rows)}",
        "all_time_brand_mention_rate": (f"{brand_hits}/{brand_rows}" if brand_rows
                               else "n/a (rows predate schema v3)"),
        "all_time_note": "reference only -- do not treat as the headline; see latest_run/trailing_3run above",
        "queries": query_rows[:40],
        "competitors_by_cited_domain":
            sorted(comp_cited.items(), key=lambda kv: -kv[1])[:10],
        "competitors_by_text_mention":
            sorted(comp_mentioned.items(), key=lambda kv: -kv[1])[:10],
        "noise_rule": ("single-run shifts are sampling noise (prompt wording alone moves "
                       "measured share-of-voice by up to ~17pp); act only on SUSTAINED "
                       "trends across runs"),
    }


def find_root() -> Path:
    """Walk up for a dir containing research/ or .git, else cwd. Mirrors gtm.py's
    finder: these are standalone single-file scripts, so the five lines are copied
    rather than shared through a module that neither is allowed to import."""
    cur = Path.cwd().resolve()
    for cand in [cur, *cur.parents]:
        if (cand / "research").is_dir() or (cand / ".git").is_dir():
            return cand
    return cur


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--matrix", type=Path, default=None)
    ap.add_argument("--output", required=True, type=Path)
    ap.add_argument("--domain", default=None,
                     help="target company domain, e.g. acme.com "
                          "(falls back to GEO_AUDIT_TARGET_DOMAIN env var if omitted)")
    ap.add_argument("--plan-only", action="store_true",
                     help="print the computed matrix size and exit; no API calls")
    ap.add_argument("--max-calls", type=int, default=40)
    ap.add_argument("--summarize", action="store_true",
                     help="read --output and print the trend digest; no API calls")
    ap.add_argument("--plausible-only", action="store_true",
                     help="run only the Plausible AI-referral pull; no LLM calls")
    ap.add_argument("--no-plausible", action="store_true",
                     help="skip the Plausible pull even if PLAUSIBLE_API_KEY is set")
    ap.add_argument("--belief-output", type=Path, default=None)
    ap.add_argument("--ai-referral-output", type=Path, default=None)
    ap.add_argument("--raw-dir", type=Path, default=None)
    args = ap.parse_args()
    # Provider keys live in the repo-root .env. override=False so an exported shell
    # variable still wins: a one-off `OPENAI_API_KEY=... uv run ...` is deliberate.
    load_dotenv(find_root() / ".env", override=False)

    matrix: dict = {}
    if args.matrix is not None:
        matrix = json.loads(args.matrix.read_text())
    comps = load_competitors(matrix.get("competitors"))

    if args.summarize:
        print(json.dumps(summarize(args.output, comps), indent=2))
        return 0

    belief_path = args.belief_output or args.output.parent / "belief-report.json"
    referral_path = args.ai_referral_output or args.output.parent / "ai-referral-report.json"

    if args.plausible_only:
        return plausible_main(args, referral_path)

    if not matrix:
        print("--matrix is required for a sweep run "
              "(--summarize and --plausible-only work without one)", file=sys.stderr)
        return 1

    requested_engines = matrix.get("engines") or list(ENGINES)
    queries = matrix.get("queries") or []
    probes = matrix.get("probes") or []
    if not queries and not probes:
        print("matrix has neither queries nor probes", file=sys.stderr)
        return 1
    probe_turns = sum(len(p.get("turns") or []) for p in probes)

    active, skipped = resolve_engines(requested_engines)
    unit_calls = len(queries) + probe_turns
    raw_total = len(requested_engines) * unit_calls
    active_total = len(active) * unit_calls

    print(f"Matrix: {len(queries)} queries + {probe_turns} probe turns "
          f"x {len(requested_engines)} requested engines ({len(active)} active) = "
          f"{raw_total} raw / {active_total} active calls", file=sys.stderr)
    print("Plausible: "
          + ("enabled (PLAUSIBLE_API_KEY set)" if os.environ.get("PLAUSIBLE_API_KEY")
             else "skipped (PLAUSIBLE_API_KEY not set)"), file=sys.stderr)

    if args.plan_only:
        return 0

    if not active:
        print("No engines available: every requested engine is either unknown or missing "
              "its API key. Set at least one of ANTHROPIC_API_KEY / OPENAI_API_KEY / "
              "GOOGLE_API_KEY / PERPLEXITY_API_KEY in the environment.", file=sys.stderr)
        return 1

    if active_total > args.max_calls:
        print(f"REFUSING: {active_total} active calls exceeds cap of {args.max_calls}. "
              f"Narrow scope or pass a higher --max-calls explicitly.", file=sys.stderr)
        return 1

    target_domain = args.domain or os.environ.get("GEO_AUDIT_TARGET_DOMAIN")
    if not target_domain:
        print("No target domain: pass --domain or set GEO_AUDIT_TARGET_DOMAIN.",
              file=sys.stderr)
        return 1
    target_domain = target_domain.lower().removeprefix("www.")

    brand_aliases = matrix.get("brand_aliases") or [target_domain]

    client = httpx.Client(timeout=60.0)
    raw_log: list[dict] = []

    results, stats = run_sweep(client, active, queries, target_domain, brand_aliases,
                               comps, raw_log)
    probe_records, probe_errors = run_probes(client, active, probes, brand_aliases,
                                             comps, raw_log)

    append_json(args.output, results)
    if probe_records:
        append_json(belief_path, probe_records)

    raw_dir = args.raw_dir or args.output.parent / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    raw_file = raw_dir / f"{now_iso().replace(':', '-')}.json"
    raw_file.write_text(json.dumps(raw_log, indent=2))

    digest = {
        "engines_used": [re_.engine.name for re_ in active],
        "engines_skipped": skipped,
        "region_localization_unsupported": sorted(
            name for name, e in ENGINES.items() if not e.supports_region
        ),
        "total_calls_attempted": active_total,
        "successful_calls": stats["n_success"],
        "errors": stats["n_errors"] + probe_errors,
        "no_citations_returned": stats["n_no_citations"],
        "citation_rate": (f"{stats['n_cited']}/{stats['n_success']}"
                          if stats["n_success"] else "0/0"),
        "brand_mention_rate": (f"{stats['n_brand']}/{stats['n_success']}"
                               if stats["n_success"] else "0/0"),
        "competitor_share_of_citation":
            sorted(stats["comp_cited"].items(), key=lambda kv: -kv[1])[:5],
        "misses_sample": stats["misses"][:6],
        "probes_run": len(probe_records),
        "probe_final_turn_sample": [
            {"engine": r["engine"], "persona": r["persona"],
             "final_turn": (r["turns"][-1] if r["turns"] else {})}
            for r in probe_records[:4]
        ],
        "plausible": (plausible_main(args, referral_path, digest_only=True)
                      if not args.no_plausible else "disabled (--no-plausible)"),
        "raw_file": str(raw_file),
        "output_file": str(args.output),
        "belief_output_file": str(belief_path) if probe_records else None,
    }
    print(json.dumps(digest, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
