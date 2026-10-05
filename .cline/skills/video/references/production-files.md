# The production files: brief, shot list, captions

Loaded in Phase 2. Both Markdown files pass `gtm.py verify`. Keep each number and its tag on one
line, and do not use bare `---` rules in the body.

## brief.md

```markdown
---
film: <film slug>
script: <path to the approved script> @ <commit>
status: draft for review
date: <YYYY-MM-DD>
---

# <Film name>: production brief

## The film in one sentence
What the viewer should remember when it ends.

## Audience and placement
Who watches it, where (home page, launch post, sales call), muted or with sound.

## Format
Length, aspect ratio and size (1920x1080 by default), frame rate (30 by default), any second format.

## Real assets
Every logo, screenshot and figure the film shows, with its path or source. Anything missing is
listed here as an open question.

## Look
Brand tokens used (from brand-kit), type, background, texture, camera language. What a reference
contributes, and what it may not contribute.

## Sound
Voice (who it sounds like, how it reads) or none; music and its licence status; effects.

## What would make it unacceptable
The two or three failures the user has named, in their words.
```

## shotlist.md

One table, one row per beat. A beat without a purpose is cut.

```markdown
| # | Time | Entry state | Exit state | Purpose | On-screen line | Cue |
|---|---|---|---|---|---|---|
| 1 | 0:00-0:05 | Empty field | The product's home screen, settled | Show what the viewer already knows | Your team ships every day. | VO 1, music in |
```

Time ranges are exact to a tenth of a second once the voiceover exists. Before that they are
estimates, and the brief says so.

## captions.json

The single source for every on-screen line. The composition imports it; `review_film.py` reads it.

```json
[
  {"t": 0.4, "end": 5.7, "text": "Your team ships every day."},
  {"t": 31.0, "text": "Nobody can see all of it.",
   "moving_ok": "the red spreads under this line by design (user, <date>)"}
]
```

`t` is when the line starts to appear. `end` is optional. `moving_ok` is written only by the user,
with a reason, to accept a line that lands while the picture moves.
