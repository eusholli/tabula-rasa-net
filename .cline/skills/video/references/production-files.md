# The production files: notebook, script, brief, shot list, captions

Loaded when a session writes any of them. The script, the brief and the shot list pass
`gtm.py verify`. Keep each number and its tag on one line, and do not use bare `---` rules in the
body.

## notebook.md

The user's creative directions, in their words, newest last. One entry per direction, written in
the turn it was given. It is a record, so it is not edited afterwards; a later direction that
reverses an earlier one says so.

```markdown
# <Film name>: notebook

## <YYYY-MM-DD>
> <the user's words, verbatim>

Changed: <what this changed in the story, the script or the picture, and the draft it landed in>
```

## script/draft-<n>.md

One file per draft; a new draft is a new file. The script is what the user reads and edits, so it
carries the words and the creative together.

```markdown
---
film: <film slug>
draft: <n>
date: <YYYY-MM-DD>
---

# <Film name>: script, draft <n>

## What changed from draft <n-1>
Each change, and whose it was (the user's, or the session's proposal the user accepted).

## The story
The two sentences a viewer would retell, then one row per act:

| Act | Job in the arc | The question it leaves open |
|---|---|---|

## Act 1. <name>

**Beat 1** (0:00 to 0:06)
- Headline: <the large line>
- Supporting: <the smaller line, if any>
- Voice: <what the voice says, if it differs from the screen>
- Picture: <what the world does, where the camera goes>
- Sound: <what the music does>

## Proposals
New ideas from the session that are not in the draft yet, each with the beat it would change.

## Open for your edit
Assets that are invented or missing, figures and their sources, the temp music.
```

## brief.md

```markdown
---
film: <film slug>
script: <path to the current script draft>
status: draft for review
date: <YYYY-MM-DD>
---

# <Film name>: production brief

## The film in one sentence
What the viewer should remember when it ends.

## The story
The arc from `story.md` in one line per act, and the villain, the turn and the hero by name.

## Signature moments
The two or three moments the film is built around, the test clip that proved each one, and what
draws it: HyperFrames alone, a Blender rig, or a Blender plate (with the reason a browser cannot).

## Spine and hero prop
The one device that threads every beat, and the object the viewer meets early and sees again, with
the beat where it returns changed. The direction rule the seams keep. The one frame held on
purpose, and why it earns the stillness.

## The bar
The earlier film this one has to beat, if there is one, and what it does best.

## Audience and placement
Who watches it, where (home page, launch post, sales call), muted or with sound.

## Format
Length, aspect ratio and size (1920x1080 by default), frame rate (30 by default), any second format.

## Real assets
Every logo, screenshot and figure the film shows, with its path or source. Anything missing is
listed here as an open question. An item the user ruled may be invented is marked as invented,
with the date of the ruling and what will replace it:

| Item | Source | Status |
|---|---|---|
| Review panel output | invented | ruled by user <YYYY-MM-DD>; replaced by a real screen at launch |

## Look
Brand tokens used (from brand-kit), type, background, texture, camera language. What a reference
contributes, and what it may not contribute.

## Sound
Voice (who it sounds like, how it reads) or none; music and its licence status; effects.

## What would make it unacceptable
The failures the user has named, in their words, copied from the notebook.
```

## shotlist.md

One table, one row per beat. A beat without a purpose is cut.

```markdown
| # | Time | Entry state | Exit state | Purpose | On-screen line | Cue | Seam out | Not |
|---|---|---|---|---|---|---|---|---|
| 1 | 0:00-0:05 | Empty field | The product's home screen, settled | Show what the viewer already knows | Your team ships every day. | VO 1, music in | push in through the screen | no stock office |
```

`Seam out` is how the beat hands over to the next: a cut, a dissolve, a match on shape, a camera
move that carries on. `Not` names what the beat must not look like, for any beat that could go
generic; leave it empty where the risk is not there. A beat drawn by Blender names the shot
(`blender: <shot>, rig` or `plate`) in `Cue`.

Time ranges are exact to a tenth of a second once the voiceover exists. Before that they are
estimates, and the brief says so.

## captions.json

The single source for every on-screen line. The composition loads it through `captions.js`, which
`npm run captions` writes from it; `review_film.py` reads it. When the voiceover exists, each `t`
comes from the word timings `hyperframes transcribe` gives for the line.

```json
[
  {"t": 0.4, "end": 5.7, "text": "Your team ships every day."},
  {"t": 12.0, "text": "Most of the week goes to reading code.", "source": "[S12]"},
  {"t": 31.0, "text": "Nobody can see all of it.",
   "moving_ok": "the red spreads under this line by design (user, <date>)"}
]
```

`t` is when the line starts to appear. `end` is optional. `moving_ok` is written only by the user,
with a reason, to accept a line that lands while the picture moves.

`source` carries the evidence tag for a line that shows a figure or a claim: `[S#]` from a Source
Ledger, `[Inferred]` or `[Assumption]`, under the same rules as any document. The screen never
shows the tag. `review_film.py` appends it to the line it hands to `gtm.py verify`, so a figure on
screen is held to the evidence rules without a tag in the picture. The composition must not render
this key. Any other key on a line belongs to the composition and the review ignores it.
