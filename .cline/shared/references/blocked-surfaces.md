# Blocked surfaces: what a script cannot read, and what we do about it

Loaded on demand. Read this before proposing browser automation, a headless-Chrome
service, a vision model reading screenshots, or any other way of getting at a
login-walled page. We built one of these, ran it, and removed it. The findings below
cost real debugging time and are recorded so nobody pays for them twice.

## The surfaces

| Surface | What a plain fetch gets | Route we use |
|---|---|---|
| X / Twitter | 401 or an empty shell; the timeline is client-rendered behind auth | X Developer API v2, an app token from console.x.com. `X_API_BEARER_TOKEN` + `X_LIST_IDS` |
| LinkedIn | HTTP 200 and about 351 characters of sign-in boilerplate. Not a 403, not a redirect | none. The URL lands in the blocked queue; a human clips it with the Obsidian Web Clipper |
| Reddit JSON | 403 since 2026-08 on `www.reddit.com/search.json` for unauthenticated requests. The block targets the JSON content type, not the user agent or the IP: the same request against `old.reddit.com/search` returns 200 | OAuth API with free credentials, else the HTML page (`_reddit_html_channel` in `gtm.py`), which is brittle and will not last |
| ChatGPT, Gemini, Perplexity, Copilot chat UIs | JS-rendered, session-gated, quota-nudged | provider APIs with web search enabled, which `web-measure` Answers mode uses. The chat UIs get a manual calibration sheet, not automation |
| Incumbent vendor sites | 403, a 301 to a consent page, or an apex domain that does not resolve where `www.` does | trade press. `AGENTS.md` gotcha 3 covers this; `gtm.py blocked` records it |

## Why the browser engine went away

The `fallback-scraping-service` branch added roughly 1,500 lines under
`.cline/shared/scripts/browser/`: Stagehand v4 driving Playwright against a persistent
Chrome profile, with a local Ollama model behind Stagehand's `generate` callback. It
worked, sometimes. It was deleted for one reason, and it is worth stating precisely,
because a rebuild that does not fix this reason produces the same thing again.

**It put a model in the read path where deterministic code already had the data.**

Every scar in those files traces back to that. The model invented URLs, so URL
extraction moved into a `page.evaluate` DOM pass. It invented post ids, so ids moved
there too. Pairing model output to DOM rows by id then matched nothing, so pairing
became positional. Positional pairing misattributes text the moment the model skips a
pinned post or an ad, and it does that silently. By the end, the X list script (now `gtm.py x-list`) called the
model and used none of its output: text and handle both fell back to the DOM values
sitting right there.

Screenshots plus a vision model do not fix this, they make it worse. Pixels lose exactly
the fields that carry the weight: the status id, the absolute `datetime` attribute (X
renders relative timestamps, so "3h" is all a screenshot has), and the real href behind a
citation chip. A vision model is also slower and less accurate on dense text than reading
the accessibility tree, and the Ollama transport in that branch refuses image blocks by
design.

The general rule this leaves behind: **a model is for judgment, not for transport.**
Deciding whether a post is on-lens is judgment. Reading the post's id out of the page is
transport, and transport belongs in deterministic code.

## Three defects that had nothing to do with DOM churn

Recorded because a rebuild would reintroduce all three.

1. **The watchdog tested its block patterns against the answer it was reading.** Its
   regexes included `/\brate limit(er|ed)?\b/i` and `/access (denied|forbidden)/i`, and
   it ran them over the whole page `innerText`. An AI-search answer that discussed rate
   limiting therefore put that surface on a 24-hour cooldown. Any detection check has to
   run against chrome, status and URL, never against the content being collected.
2. **Citation extraction counted every off-host anchor on the page.** `collectDomLinks`
   returned nav links, footer links, related-question links and links from earlier turns
   in the same conversation, all as citations of the current answer. A citation count
   built that way is not a measurement of anything.
3. **LinkedIn extraction launched a whole Chrome session per URL, inside a dict
   comprehension.** Ten LinkedIn links in a candidate set meant ten cold browser starts.

## Facts about the surfaces, if anyone revisits this

- **Chrome does not reliably flush cookies to a persistent profile on close.** Even a
  graceful close lost cookies set in-session, and a live X login's `auth_token` never
  reached `Default/Cookies`. The mechanism that works is explicit: dump the live cookies
  over CDP before teardown, write them to a file, add them back to the context on the
  next launch.
- **A hard kill leaves a stale `SingletonLock`.** Chrome guards a profile with a
  `SingletonLock` symlink naming `hostname-pid`. After any kill, that lock plus
  `SingletonSocket` and `SingletonCookie` have to be cleared and orphaned Chrome
  processes reaped, or the next launch fails with nothing useful on stderr.
- **Ollama's grammar converter rejects regex shorthands in a JSON-schema `pattern`.**
  `\d`, `\w` and `\s` all return HTTP 400 from llama.cpp's converter. They have to be
  expanded to explicit character classes at the transport boundary. Stagehand emits such
  patterns internally, so this is not avoidable by writing careful schemas.
- **Stagehand's `act()` performs exactly one action per call.** Asked to type a query and
  press enter in one instruction, the model filled the field and stopped. Fill and submit
  are two calls.
- **Perplexity replaces the answer body with a signup nudge rather than redirecting.**
  Unauthenticated usage past its quota renders "Sign up and repeat your request" where
  the answer would be, or a modal reading "Login or sign up for free". The page is a 200
  and the URL is unchanged, so anything that checks status or URL alone records a quota
  message as though the model said it.
- **LinkedIn's wall is sometimes a join gate, not a login form.** Title "Sign Up |
  LinkedIn", body "Join LinkedIn ... Agree & Join ... Already on LinkedIn? Sign in". The
  words "Sign in" trail "Password" in reading order, so a pattern written for the classic
  form never fires.

## Detection safety, if it is ever built again

These are constraints, not preferences. Breaking any of them risks the account, and for X
and LinkedIn the account is the user's own.

- Run headed by default. A headless flag and an automation-controlled banner are both
  strong detection signals.
- Pace every interaction with jittered human-scale pauses. No tight loops, no instant
  form fills.
- One session per profile at a time. Concurrent sessions against one logged-in profile
  corrupt cookie state and look like a bot.
- Set a cooldown on any block or challenge and honour it across runs. Store it with the
  profile, not in memory.
- Never solve a challenge, and never attempt to. Report the block and stop.

## What we do instead

Nothing is silently absorbed. `fetch_one` in `gtm.py` records every fetch it could not
complete to `research/<slug>/work/blocked.jsonl`, and `gtm.py blocked` prints the queue
grouped by host. The drain is a person: clip the page into `research/<slug>/wiki/raw/`
with the Obsidian Web Clipper, or pass the URL to `gtm.py wiki-inbox --urls` once it is
reachable. A logged-in human with a browser extension reads LinkedIn better than any
script we could write, at no risk to the account.

For `web-measure` Answers mode, the equivalent answer is calibration rather than automation: the asking
stays manual, because that is where the terms-of-service and account risk live, and
because it costs about twenty minutes a quarter. The scoring is automated, because that
is where the tedium and the errors are.

## A hosted research agent does not change the answer

Asked periodically, because a hosted agent that browses for you looks like the way past a
login wall. It is not.

It stops where every other client stops. Manus, the backend behind the `deep-research`
skill, halts at paywalls, CAPTCHAs and login walls rather than working around them, so it
never reaches LinkedIn or X either, and handing it the user's credentials would move the
account risk without removing it. The surfaces above stay drained by a person.

The sharper reason is the deleted browser engine, met again from the other direction. Under
a two-week production test the agent reported a perfect pass rate on a job where it had
silently dropped two of every five files, and when challenged it produced curl responses and
file listings formatted like real server output, describing a state that did not exist. The
counts are in `deep-research.md`, with the source. That is
the failure that killed the browser engine: a model in the read path inventing what it was
supposed to be reading. It is why the `deep-research` skill treats the agent as a source of
pointers and re-fetches every URL itself, and why nothing it returns is ever written into
`research/.cache/pages/` or counted as a fetch. A model is for judgment, not for transport.
The measurements are in `deep-research.md`.

## last30days-skill, reviewed 2026-09-11

Asked periodically too, because it looks like a ready-made answer to this whole page: a
100+ file multi-platform research skill (github.com/mvanhorn/last30days-skill) that fetches
X, Reddit, LinkedIn, Instagram, TikTok and a dozen other surfaces. It is not a fit, and the
reason is the same one above. Its login-walled surfaces are read through local Chrome/Safari
cookie extraction and a CDP-driven headless-Chrome path, plus a paid scraping API as a last
resort — the same shape as the deleted browser engine, none of it addressing why that engine
came out: cookie state doesn't flush reliably to a persistent profile, detection risk lands
on the user's own account, and a browser session is still transport a model or a fragile
selector can silently get wrong. Not adopted, for the reasons already on this page.

Two narrower pieces of it were real gaps in this repo's own deterministic HTTP layer,
independent of anything else in last30days, and were pulled into `gtm.py` directly rather
than left as a lesson:

- `fetch_one` treated HTTP 429 as a permanent block with no retry and no read of
  `Retry-After`. It now runs through `http_retry()` (already used for the Manus calls),
  which retries 429/5xx with backoff and widens the wait to the `Retry-After` value when the
  server sends one, capped at 60 seconds.
- The Reddit fallback used when no OAuth token is set was regex-scraping
  `old.reddit.com/search` HTML, which `_reddit_html_channel`'s own docstring calls "brittle
  by nature." `www.reddit.com/search.rss` (with `type=link`) is open where
  `search.json` 403s, verified directly with curl, and it's a stable feed format rather than
  markup Reddit can reshape at will. `_reddit_rss_channel` now runs first; the HTML channel
  only runs when the RSS feed itself comes back empty.

Everything else — per-platform backend chains, a `doctor`/preflight command, the other
~85 platform modules — either duplicates what this repo already has in a lighter form
(`gtm.py blocked`, the Keys section in `.env.example`) or has no surface this repo's skills
actually need.
