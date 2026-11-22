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
(AGENTS.md). Full raw responses go to a gitignored sidecar
(<output dir>/raw/<run>.json) for later belief reading at zero re-call cost; only a
bounded digest prints to stdout.

Usage:
  uv run run_audit.py --matrix matrix.json --output citation-report.json [--domain acme.com]
  uv run run_audit.py --matrix matrix.json --output citation-report.json --plan-only
  uv run run_audit.py --output citation-report.json --summarize [--matrix matrix.json]
  uv run run_audit.py --output citation-report.json --plausible-only [--domain acme.com]
  uv run run_audit.py --matrix matrix.json --output citation-report.json --calibrate-sheet
  uv run run_audit.py --matrix matrix.json --output citation-report.json \
      --calibrate-score 2026-08-29 [--domain acme.com]

Calibration is an occasional check on the instrument: the sweep measures provider APIs,
buyers use the chat products, and nothing in the monthly numbers shows the size of that
gap. The asking is manual (--calibrate-sheet writes a capture sheet), the scoring is
automated (--calibrate-score reads it back with the same functions the API rows use).
Its output lives in <output dir>/calibration/<date>/ and is never merged into
citation-report.json, never read by --summarize, and never cited as a trend.

matrix.json shape:
  {
    "engines": ["anthropic", "openai", "google", "perplexity"],
    "brand_aliases": ["acme", "acme corp"],
    "competitors": [{"name": "Contoso", "aliases": ["contoso"], "domains": ["contoso.com"]}],
    "queries": [
      {"query_text": "...", "persona": "...", "pipeline_stage": "...",
       "region_label": "...", "region_iso": "DE", "kind": "trend|exploration|entity"}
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
  "entity" queries ask about the brand by name; --summarize keeps them out of every rate
  and lists their latest answers for reading against the About page's key facts.

Target domain resolution: --domain > GEO_AUDIT_TARGET_DOMAIN env var > hard-fail.

Per-engine API key / model-override env vars:
  anthropic:  ANTHROPIC_API_KEY   (model override: ANTHROPIC_MODEL)
  openai:     OPENAI_API_KEY      (model override: OPENAI_MODEL)
  google:     GOOGLE_API_KEY      (model override: GOOGLE_MODEL)
  perplexity: PERPLEXITY_API_KEY  (model override: PERPLEXITY_MODEL, a provider/model
                                   id such as "perplexity/sonar" or an Agent API preset
                                   name such as "low"; default perplexity/sonar)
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
from datetime import date, datetime, timezone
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
        return ("https://api.perplexity.ai/v1/agent",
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


def _perplexity_selector(model: str) -> dict:
    """The Agent API takes either a `model` id or a `preset` name, and the slash is what
    tells them apart (`provider/model`, e.g. `perplexity/sonar`). This engine defaults to
    the pinned id because a preset runs a third-party model underneath: `low`, the
    documented successor to Sonar Pro, currently runs `openai/gpt-5.6-luna`, so driving
    this engine by preset would relabel an OpenAI answer with Perplexity's search index
    behind it as the Perplexity surface and quietly duplicate the openai engine's rows.
    `PERPLEXITY_MODEL=low` opts into a preset deliberately, and build_perplexity's caller
    logs the model the response reports, so a preset swap shows up in the log rather than
    hiding inside the API."""
    return {"model": model} if "/" in model else {"preset": model}


# Sonar always searched and always cited what it used, both implicitly. The Agent API is a
# general agent API and does neither unless asked: a live call to `perplexity/sonar` with a
# web_search tool came back with three search_results items and an answer carrying no
# citation markers at all. Those two properties are exactly what this engine's rows measure,
# so they are asked for explicitly. With the instruction, a row that returns nothing means
# "searched, not cited", and the markers map the answer to the results it rested on instead
# of crediting every result the searches happened to return.
_PERPLEXITY_INSTRUCTIONS = (
    "Call the web search tool before answering. Do not rely on your own knowledge when "
    "search results can answer the question. Cite the results you use: after each sentence "
    "that rests on them, put the result's id in square brackets, like [1] or [1][2]. Cite "
    "only results you used, never invent an id, and do not add a references section."
)


def _perplexity_body(model: str, turn_input: str | list[dict], region_iso: str) -> dict:
    """The one request shape both the sweep and the probes send, so the two cannot drift."""
    return {
        **_perplexity_selector(model),
        "input": turn_input,
        "instructions": _PERPLEXITY_INSTRUCTIONS,
        # The web_search tool is what makes this an answer-engine measurement. Only the
        # location filter is set: search_context_size and max_results stay at the platform
        # defaults, the same way the Sonar calls these rows replace left them alone, so
        # citation breadth is unchanged. max_output_tokens caps completion length only,
        # exactly as max_tokens did.
        "tools": [{"type": "web_search",
                   "user_location": {"country": region_iso}}],
        "max_output_tokens": 800,
    }


def build_perplexity(api_key: str, model: str, q: dict) -> tuple[str, dict, dict]:
    url, headers = endpoint_for("perplexity", api_key, model)
    return url, headers, _perplexity_body(model, q["query_text"], q["region_iso"])


_CITE_MARKER = re.compile(r"\[(?:web:)?(\d+)\]")


def parse_perplexity(data: dict) -> ParsedResponse:
    """Agent API response. The answer text is the `output_text` parts of the `message`
    items, and its inline `[n]` / `[web:n]` markers are positional references into the
    separate `search_results` item, whose `results[]` each carry the `id` a marker names.
    Same preference order as the Sonar parser this replaces: the cited subset when the
    markers resolve to it, the whole result set only when they do not (a preset's own
    system prompt emits `[web:n]`, a plain model asked to cite emits `[n]`, and both are
    accepted). `fetch_url_results` holds pages the agent opened rather than cited, so it
    is deliberately not read."""
    texts: list[str] = []
    by_id: dict[str, str] = {}
    all_urls: list[str] = []
    for item in data.get("output") or []:
        if item.get("type") == "search_results":
            for r in item.get("results") or []:
                url = r.get("url")
                if not url:
                    continue
                all_urls.append(url)
                if r.get("id") is not None:
                    by_id[str(r["id"])] = url
        elif item.get("type") == "message":
            for part in item.get("content") or []:
                if part.get("type") == "output_text" and part.get("text"):
                    texts.append(part["text"])
    text = "\n".join(texts)
    cited: list[str] = []
    for marker in _CITE_MARKER.finditer(text):
        url = by_id.get(marker.group(1))
        if url and url not in cited:
            cited.append(url)
    return ParsedResponse(cited or all_urls, text)


def row_model(engine: str, configured: str, data: dict) -> str:
    """The model slug the run row logs, which the schema calls "the model slug actually
    used". Three engines are pinned by the request itself, so what was configured is what
    ran. Perplexity's Agent API is the exception: a preset's underlying model can change
    without notice, and the response reports the model it used, so logging that is the
    only way such a swap becomes visible in an append-only trend log."""
    if engine != "perplexity":
        return configured
    resolved = data.get("model")
    return str(resolved) if resolved else configured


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
        # Replayed turns in the Agent API's own item shape (type/role/content), which is
        # its documented way to carry a conversation, rather than the Sonar message array.
        turns: list[dict] = []
        for u, a in history:
            turns.append({"type": "message", "role": "user", "content": u})
            turns.append({"type": "message", "role": "assistant", "content": a})
        turns.append({"type": "message", "role": "user", "content": new_turn})
        return _perplexity_body(model, turns, region_iso)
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
# The perplexity default is a frozen Agent API model id rather than one of Perplexity's
# presets, because a preset runs a third-party model underneath and this engine measures
# the Perplexity surface; `GET https://api.perplexity.ai/v1/models` verifies the id still
# resolves. Re-pointed from Sonar to the Agent API 2026-09-14, Sonar retires 2026-09-27.
ENGINES: dict[str, Engine] = {
    "anthropic": Engine("anthropic", "ANTHROPIC_API_KEY", "ANTHROPIC_MODEL",
                         "claude-haiku-4-5-20251001", True, build_anthropic, parse_anthropic),
    "openai": Engine("openai", "OPENAI_API_KEY", "OPENAI_MODEL",
                      "gpt-4.1", True, build_openai, parse_openai),
    "google": Engine("google", "GOOGLE_API_KEY", "GOOGLE_MODEL",
                      "gemini-3.5-flash", False, build_google, parse_google),
    "perplexity": Engine("perplexity", "PERPLEXITY_API_KEY", "PERPLEXITY_MODEL",
                          "perplexity/sonar", True, build_perplexity, parse_perplexity),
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
                "model": row_model(re_.engine.name, re_.model, data),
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
            model_used = re_.model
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
                model_used = row_model(re_.engine.name, re_.model, data)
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
                "model": model_used,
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


def site_ops_ai_block(site_id: str) -> dict | None:
    """The AI Assistants block from site-ops' newest Plausible pull for this domain, or
    None. site-ops owns every Plausible pull once a site has a site.json, so the sweep
    reads that number rather than computing a second one over another window."""
    files = sorted(find_root().glob(f"research/*/site-ops/{site_id}/data/plausible/*.json"))
    if not files:
        return None
    try:
        data = json.loads(files[-1].read_text())
    except Exception:
        return None
    ai = data.get("ai_30d") or {}
    if not ai.get("totals"):
        return None
    total_visits = ai["totals"].get("visits") or 0
    return {
        "timestamp": now_iso(),
        "site_id": site_id,
        "date_range": "30d",
        "filter_mode": f"{ai.get('filter_mode', 'channel:AI Assistants')} (site-ops {files[-1].stem})",
        "totals": ai["totals"],
        "by_source": ai.get("by_source", [])[:10],
        "top_entry_pages": ai.get("top_entry_pages", [])[:10],
        "goal_conversion": None,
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
    d = (os.environ.get("PLAUSIBLE_SITE_ID") or args.domain
         or os.environ.get("GEO_AUDIT_TARGET_DOMAIN") or "").lower().removeprefix("www.")
    entry = site_ops_ai_block(d) if d else None
    if entry:
        return plausible_record(entry, referral_path, digest_only)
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
    return plausible_record(entry, referral_path, digest_only)


def plausible_record(entry: dict, referral_path: Path, digest_only: bool):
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
    # A branded query always names the brand, so entity rows would inflate every rate.
    # They are read for accuracy instead: the latest answer per query x engine.
    entity_rows = [r for r in rows if r.get("query_kind") == "entity"]
    rows = [r for r in rows if r.get("query_kind") != "entity"]
    entity_latest: dict[tuple[str, str], dict] = {}
    for r in entity_rows:
        key = (r["query_text"], row_engine(r))
        if key not in entity_latest or r["timestamp"] > entity_latest[key]["timestamp"]:
            entity_latest[key] = r
    entity_answers = [{"query": q, "engine": e, "run": r["timestamp"][:10],
                       "mention_excerpt": r.get("mention_excerpt", "")}
                      for (q, e), r in sorted(entity_latest.items())]
    if not rows:
        return {"report": str(report_path), "entity_answers": entity_answers,
                "error": "no trend or exploration rows to rate"}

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

    # Who the engines cite when they don't cite us: third-party domains on the
    # trailing window's uncited rows. Our own domain can't appear (those rows failed
    # citation_success) and competitor domains are skipped, so what is left is the
    # earned-media target list content-radar and cmo read.
    absent: dict[str, dict] = {}
    for r in trailing_rows:
        if r.get("citation_success"):
            continue
        for u in r.get("extracted_urls") or []:
            host = normalize_domain(u)
            if not host or competitor_for_url(u, comps):
                continue
            e = absent.setdefault(host, {"domain": host, "count": 0, "queries": set(),
                                         "sample_urls": []})
            e["count"] += 1
            e["queries"].add(r["query_text"])
            if len(e["sample_urls"]) < 2 and u not in e["sample_urls"]:
                e["sample_urls"].append(u)
    absent_rows = [{**e, "queries": len(e["queries"])}
                   for e in sorted(absent.values(), key=lambda e: (-e["count"], e["domain"]))]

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
        "citation_sources_where_absent": absent_rows[:10],
        "entity_answers": entity_answers,
        "noise_rule": ("single-run shifts are sampling noise (prompt wording alone moves "
                       "measured share-of-voice by up to ~17pp); act only on SUSTAINED "
                       "trends across runs"),
    }


# --- calibration: does the API answer what a person is shown? -------------------------
# The sweep measures four provider APIs with web search turned on. Buyers do not use
# those APIs; they use the chat products. Those two things are not the same system, and
# nothing in the monthly numbers reveals the size of the gap.
#
# So: capture by hand, score by machine. The asking stays manual because that is where
# the terms-of-service and account risk live (see
# .cline/shared/references/blocked-surfaces.md for why the automated version was built
# and thrown away), and because running ten queries across five surfaces costs about
# twenty minutes a quarter. The scoring is automated because that is where the tedium
# and the mistakes are.
#
# This is a check on the instrument, not a metric. It never enters citation-report.json
# and it is never read by --summarize: the trend spine is the frozen verbatim query set
# run through the APIs, and mixing a hand-captured surface into it would make the series
# mean nothing.

# Surface -> the sweep engine that is supposed to stand in for it. Copilot has no API in
# this repo at all, so it pairs with nothing and is reported on its own: its value here
# is that it is the one surface where the manual capture is the only reading we will
# ever have.
CALIBRATION_SURFACES: dict[str, str | None] = {
    "chatgpt": "openai",
    "gemini": "google",
    "perplexity": "perplexity",
    "claude": "anthropic",
    "copilot": None,
}

_ANSWER_BLOCK_RE = re.compile(r"<!--ANSWER:START-->(.*?)<!--ANSWER:END-->", re.S)
_SOURCES_BLOCK_RE = re.compile(r"<!--SOURCES:START-->(.*?)<!--SOURCES:END-->", re.S)
_QUERY_HEAD_RE = re.compile(r"^<!--QUERY:(\d+)-->\s*$", re.M)
_SURFACE_HEAD_RE = re.compile(r"^<!--SURFACE:([a-z]+)-->\s*$", re.M)
_URL_RE = re.compile(r"https?://[^\s<>\"')\]]+")
# A bare hostname pasted without a scheme, which is how most of these UIs render their
# sources list. Deliberately narrow: at least one dot, a TLD of two or more letters, and
# no leading dot. It will occasionally catch a sentence-ending abbreviation, which costs
# one wrong domain in a set comparison and is worth it against losing every bare host.
_BARE_HOST_RE = re.compile(r"(?<![\w@.-])((?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,})(?![\w-])", re.I)
# Extensions that make a dotted token a filename rather than a host.
_NOT_A_HOST = {"js", "ts", "py", "md", "json", "html", "css", "png", "jpg", "svg",
               "pdf", "txt", "yml", "yaml", "sh", "go", "rs", "java", "rb", "php"}


def domains_in_block(text: str) -> list[str]:
    """Every domain a pasted sources block or answer names, deduped and normalized.
    Reads full URLs first, then bare hostnames, because the chat UIs render sources
    both ways and often in the same list."""
    found: list[str] = []
    for m in _URL_RE.finditer(text):
        d = normalize_domain(m.group(0))
        if d:
            found.append(d)
    stripped = _URL_RE.sub(" ", text)
    for m in _BARE_HOST_RE.finditer(stripped):
        host = m.group(1).lower().removeprefix("www.")
        if host.rsplit(".", 1)[-1] in _NOT_A_HOST:
            continue
        found.append(host)
    return sorted(set(found))


def calibration_dir(output: Path, date: str) -> Path:
    return output.parent / "calibration" / date


def write_calibration_sheet(queries: list[dict], path: Path) -> int:
    """Write the blank capture sheet. One numbered block per query per surface, with
    the query text to ask verbatim, because a paraphrased query is not the same
    measurement as the API row it will be compared against."""
    surfaces = list(CALIBRATION_SURFACES)
    out: list[str] = []
    out.append(f"# GEO calibration capture sheet, {date.today().isoformat()}")
    out.append("")
    out.append("Purpose: find out how far the provider APIs the monthly sweep measures sit")
    out.append("from what a person is actually shown. Occasional check, not a metric. It")
    out.append("never enters citation-report.json and is never read as a trend.")
    out.append("")
    out.append("## How to fill this in")
    out.append("")
    out.append("1. Ask each query **verbatim**. A reworded query scores against an API row")
    out.append("   that was asked something else, and the comparison is then meaningless.")
    out.append("2. Use a logged-out window or a temporary chat wherever the product allows")
    out.append("   one. Gemini requires a Google account, so its rows are a signed-in")
    out.append("   session by construction; note that when you read the result.")
    out.append("3. Paste the answer text between the ANSWER markers and the sources block")
    out.append("   between the SOURCES markers. The domain names in the sources list are")
    out.append("   what get scored, so paste the whole list, not a summary of it.")
    out.append("4. Skip whatever you do not run. An empty block is reported as uncaptured,")
    out.append("   which is a finding. It is never scored as a zero.")
    out.append("5. Do not edit or reorder the `<!--QUERY:n-->` and `<!--SURFACE:x-->`")
    out.append("   lines. The scorer reads those and nothing else.")
    out.append("")
    out.append(f"Surfaces: {', '.join(surfaces)}. "
               f"{len(queries)} queries x {len(surfaces)} surfaces = "
               f"{len(queries) * len(surfaces)} blocks, and a partial sheet is fine.")
    out.append("")
    for i, q in enumerate(queries, 1):
        out.append(f"<!--QUERY:{i}-->")
        out.append(f"## Q{i} · {q.get('pipeline_stage', '?')} · "
                   f"{q.get('persona', '?')} · {q.get('region_label', '?')}")
        out.append("")
        out.append("Ask exactly this:")
        out.append("")
        out.append(f"> {q.get('query_text', '')}")
        out.append("")
        for s in surfaces:
            out.append(f"<!--SURFACE:{s}-->")
            out.append(f"### {s}")
            out.append("")
            out.append("<!--ANSWER:START-->")
            out.append("")
            out.append("<!--ANSWER:END-->")
            out.append("<!--SOURCES:START-->")
            out.append("")
            out.append("<!--SOURCES:END-->")
            out.append("")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(out) + "\n")
    return len(queries) * len(surfaces)


def parse_calibration_sheet(text: str, queries: list[dict]) -> tuple[list[dict], list[dict]]:
    """Read a filled sheet into (captured, uncaptured). A block counts as captured only
    when the ANSWER markers hold something; an empty SOURCES block on a captured answer
    is real data (the surface cited nothing), not a gap."""
    captured: list[dict] = []
    uncaptured: list[dict] = []
    q_marks = list(_QUERY_HEAD_RE.finditer(text))
    for i, qm in enumerate(q_marks):
        qi = int(qm.group(1))
        end = q_marks[i + 1].start() if i + 1 < len(q_marks) else len(text)
        section = text[qm.end():end]
        query = queries[qi - 1] if 0 < qi <= len(queries) else {}
        s_marks = list(_SURFACE_HEAD_RE.finditer(section))
        for j, sm in enumerate(s_marks):
            surface = sm.group(1)
            s_end = s_marks[j + 1].start() if j + 1 < len(s_marks) else len(section)
            blk = section[sm.end():s_end]
            am = _ANSWER_BLOCK_RE.search(blk)
            srm = _SOURCES_BLOCK_RE.search(blk)
            answer = (am.group(1).strip() if am else "")
            sources = (srm.group(1).strip() if srm else "")
            row = {"query_index": qi, "surface": surface,
                   "query_text": query.get("query_text", "")}
            if not answer:
                uncaptured.append(row)
                continue
            captured.append({**row, "answer": answer, "sources": sources})
    return captured, uncaptured


def score_capture(row: dict, target_domain: str, brand_aliases: list[str],
                  comps: list[Competitor]) -> dict:
    """Score one captured block with the same functions the API rows use, so a
    disagreement between the two is a difference in what the surfaces said and never a
    difference in how the two were read."""
    domains = sorted(set(domains_in_block(row["sources"]) + domains_in_block(row["answer"])))
    brand_hits = find_mentions(row["answer"], brand_aliases)
    return {
        "query_index": row["query_index"],
        "surface": row["surface"],
        "query_text": row["query_text"],
        "cited_domains": domains,
        "citation_success": any(domain_matches(f"https://{d}", target_domain) for d in domains),
        "brand_mentioned": bool(brand_hits),
        "mention_excerpt": mention_excerpt(row["answer"], brand_aliases) if brand_hits else "",
        "competitors_mentioned": competitors_in_text(row["answer"], comps),
        "answer_chars": len(row["answer"]),
    }


def latest_api_rows(report_path: Path) -> dict[tuple[str, str], dict]:
    """The newest row per (engine, query_text) in citation-report.json. The file is
    append-only across runs, so the newest row is the one the calibration should be
    compared against."""
    if not report_path.exists():
        return {}
    try:
        rows = json.loads(report_path.read_text())
    except (json.JSONDecodeError, OSError):
        return {}
    latest: dict[tuple[str, str], dict] = {}
    for r in rows if isinstance(rows, list) else []:
        k = (r.get("engine", ""), r.get("query_text", ""))
        if k not in latest or (r.get("timestamp") or "") > (latest[k].get("timestamp") or ""):
            latest[k] = r
    return latest


def jaccard(a: set[str], b: set[str]) -> float | None:
    """None, not zero, when neither side named a domain. Two empty citation lists agree
    perfectly about nothing, and averaging that in as 0.0 would understate the overlap
    on every engine that returns no citations at all."""
    if not a and not b:
        return None
    return round(len(a & b) / len(a | b), 3)


def compare_calibration(scored: list[dict], api: dict[tuple[str, str], dict]) -> list[dict]:
    """Pair each captured surface against the API engine that stands in for it."""
    out: list[dict] = []
    by_surface: dict[str, list[dict]] = {}
    for s in scored:
        by_surface.setdefault(s["surface"], []).append(s)

    for surface, rows in sorted(by_surface.items()):
        engine = CALIBRATION_SURFACES.get(surface)
        rec: dict = {"surface": surface, "paired_engine": engine, "n_captured": len(rows)}
        if not engine:
            rec["note"] = ("no API engine stands in for this surface, so the capture is "
                           "the only reading of it that exists")
            rec["cited_domains_seen"] = sorted({d for r in rows for d in r["cited_domains"]})
            rec["n_brand_mentioned"] = sum(1 for r in rows if r["brand_mentioned"])
            rec["n_cited"] = sum(1 for r in rows if r["citation_success"])
            out.append(rec)
            continue

        pairs = [(r, api[(engine, r["query_text"])]) for r in rows
                 if (engine, r["query_text"]) in api]
        rec["n_paired"] = len(pairs)
        if not pairs:
            rec["note"] = (f"captured, but no {engine} row in citation-report.json has "
                           "the same query text. Run the sweep on this matrix first")
            out.append(rec)
            continue

        cite_agree = sum(1 for u, a in pairs if u["citation_success"] == a["citation_success"])
        brand_agree = sum(1 for u, a in pairs if u["brand_mentioned"] == bool(a["brand_mentioned"]))
        overlaps = [jaccard(set(u["cited_domains"]),
                            {normalize_domain(x) for x in a.get("extracted_urls", [])})
                    for u, a in pairs]
        measured = [o for o in overlaps if o is not None]
        api_only: set[str] = set()
        ui_only: set[str] = set()
        for u, a in pairs:
            ud = set(u["cited_domains"])
            ad = {normalize_domain(x) for x in a.get("extracted_urls", [])} - {""}
            api_only |= ad - ud
            ui_only |= ud - ad
        rec.update({
            "cited_agreement": f"{cite_agree}/{len(pairs)}",
            "brand_agreement": f"{brand_agree}/{len(pairs)}",
            "domain_overlap_mean_jaccard": (round(sum(measured) / len(measured), 3)
                                            if measured else None),
            "both_cited_nothing": len(overlaps) - len(measured),
            "api_only_domains": sorted(api_only)[:20],
            "ui_only_domains": sorted(ui_only)[:20],
        })
        out.append(rec)
    return out


def render_calibration_md(date_str: str, comparisons: list[dict], scored: list[dict],
                          uncaptured: list[dict], n_queries: int, target_domain: str) -> str:
    surfaces_captured = sorted({s["surface"] for s in scored})
    empty = sorted({u["surface"] for u in uncaptured} - set(surfaces_captured))
    out: list[str] = []
    out.append(f"# GEO calibration, {date_str}")
    out.append("")
    out.append(f"Target domain: {target_domain}. "
               f"{len(scored)} captured block(s) across {len(surfaces_captured)} surface(s), "
               f"from a sheet of {n_queries} queries.")
    out.append("")
    out.append("## What each surface said, against the API standing in for it")
    out.append("")
    for c in comparisons:
        out.append(f"### {c['surface']}"
                   + (f" vs {c['paired_engine']}" if c.get("paired_engine") else ""))
        out.append("")
        if c.get("note"):
            out.append(f"{c['n_captured']} captured. {c['note']}.")
            if c.get("cited_domains_seen"):
                out.append("")
                out.append(f"Domains cited: {', '.join(c['cited_domains_seen'][:20])}.")
            out.append("")
            continue
        out.append(f"- Captured {c['n_captured']}, paired to an API row {c['n_paired']}.")
        out.append(f"- Agreed on whether {target_domain} was cited: {c['cited_agreement']}.")
        out.append(f"- Agreed on whether the brand was named: {c['brand_agreement']}.")
        ov = c["domain_overlap_mean_jaccard"]
        out.append("- Mean overlap of the cited-domain sets: "
                   + (f"{ov}." if ov is not None else "not measurable, both sides cited nothing."))
        if c["both_cited_nothing"]:
            out.append(f"- Pairs where neither side named a domain: {c['both_cited_nothing']}.")
        if c["api_only_domains"]:
            out.append(f"- Cited by the API and never by the UI: "
                       f"{', '.join(c['api_only_domains'][:12])}.")
        if c["ui_only_domains"]:
            out.append(f"- Cited by the UI and never by the API: "
                       f"{', '.join(c['ui_only_domains'][:12])}.")
        out.append("")
    out.append("## What this does not tell you")
    out.append("")
    out.append("A logged-out window is not a buyer's session. Real buyers carry account")
    out.append("history, a location, a subscription tier and a memory of earlier chats, and")
    out.append("every one of those moves what an answer cites. This measures the gap between")
    out.append("two instruments, not the gap between the sweep and a real person.")
    out.append("")
    out.append("A sheet of this size supports a claim of the form \"the API and the UI")
    out.append("disagree substantially on where citations come from\". It does not support a")
    out.append("percentage. Do not quote one.")
    out.append("")
    out.append("Gemini rows come from a signed-in Google session, because the product allows")
    out.append("no other kind. They are not comparable to the logged-out rows beside them.")
    out.append("")
    if empty:
        out.append(f"Left uncaptured, and therefore unscored rather than scored as zero: "
                   f"{', '.join(empty)}.")
    else:
        out.append("Every surface on the sheet was captured at least once.")
    out.append("")
    total = n_queries * len(CALIBRATION_SURFACES)
    out.append(f"{len(scored)} of {total} blocks on the sheet were filled. Every comparison")
    out.append("above rests only on the filled ones, so a surface with one captured query is")
    out.append("one observation and should be read as one.")
    out.append("")
    out.append("This run is not part of the trend spine. It is not in citation-report.json,")
    out.append("`--summarize` does not read it, and no month-over-month claim may cite it.")
    return "\n".join(out) + "\n"


def calibrate_main(args: argparse.Namespace, matrix: dict, comps: list[Competitor]) -> int:
    queries = matrix.get("queries") or []
    if not queries:
        print("calibration needs a matrix with queries", file=sys.stderr)
        return 1

    if args.calibrate_sheet:
        d = date.today().isoformat()
        path = calibration_dir(args.output, d) / "sheet.md"
        n = write_calibration_sheet(queries, path)
        print(f"Wrote {path}: {n} blocks across {len(queries)} queries.", file=sys.stderr)
        print(f"Fill it by hand, then: --calibrate-score {d}", file=sys.stderr)
        return 0

    d = args.calibrate_score
    sheet = calibration_dir(args.output, d) / "sheet.md"
    if not sheet.exists():
        print(f"no sheet at {sheet}; run --calibrate-sheet first", file=sys.stderr)
        return 1

    target_domain = args.domain or os.environ.get("GEO_AUDIT_TARGET_DOMAIN")
    if not target_domain:
        print("No target domain: pass --domain or set GEO_AUDIT_TARGET_DOMAIN.",
              file=sys.stderr)
        return 1
    target_domain = target_domain.lower().removeprefix("www.")
    brand_aliases = matrix.get("brand_aliases") or [target_domain]

    captured, uncaptured = parse_calibration_sheet(sheet.read_text(), queries)
    if not captured:
        print(f"{sheet} has no filled blocks yet.", file=sys.stderr)
        return 1
    scored = [score_capture(r, target_domain, brand_aliases, comps) for r in captured]
    comparisons = compare_calibration(scored, latest_api_rows(args.output))

    report = {
        "generated": now_iso(),
        "date": d,
        "target_domain": target_domain,
        "sheet": str(sheet),
        "api_report": str(args.output),
        "n_queries": len(queries),
        "n_captured": len(scored),
        "uncaptured": uncaptured,
        "captured": scored,
        "comparisons": comparisons,
        "not_a_trend_input": ("this file is never read by --summarize and never merged "
                              "into citation-report.json"),
    }
    out_dir = calibration_dir(args.output, d)
    (out_dir / "calibration-report.json").write_text(json.dumps(report, indent=2))
    (out_dir / "calibration.md").write_text(
        render_calibration_md(d, comparisons, scored, uncaptured, len(queries), target_domain))
    print(json.dumps({
        "captured": len(scored), "uncaptured": len(uncaptured),
        "surfaces": sorted({s["surface"] for s in scored}),
        "comparisons": comparisons,
        "report": str(out_dir / "calibration-report.json"),
        "summary": str(out_dir / "calibration.md"),
    }, indent=2))
    return 0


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
    ap.add_argument("--calibrate-sheet", action="store_true",
                     help="write a blank manual capture sheet for the chat UIs; no API calls")
    ap.add_argument("--calibrate-score", metavar="DATE", default=None,
                     help="score the filled sheet under calibration/<DATE>/; no API calls")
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

    if args.calibrate_sheet or args.calibrate_score:
        if not matrix:
            print("--matrix is required for calibration: the sheet asks the same frozen "
                  "queries the sweep asks, or the comparison is between two different "
                  "questions", file=sys.stderr)
            return 1
        return calibrate_main(args, matrix, comps)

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
