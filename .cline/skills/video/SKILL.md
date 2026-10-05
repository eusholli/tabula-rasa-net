---
name: video
description: "Produce a code-rendered film (Remotion) from a script the user has approved: a production brief, a shot list with entry and exit states, stills reviewed on a contact sheet before any full render, a scripted timing gate, sound on the same timeline as the picture, and a delivered MP4 with its poster frame and review evidence. Use when the user asks to make, cut, re-render or revise a video, film, trailer, launch film, product reel or animated explainer, or to see the last cut. Writes to research/<slug>/video/<film>/. DO NOT USE FOR: writing or arguing the story or the script itself (strategy owns the message; content-writer owns written pieces), placing a finished film on the site (website-builder), or the brand's colours and type (brand-kit)."
compatibility: "Requires Node 22+, ffmpeg and ffprobe, uv (Python 3.11+) and git. Remotion is installed per film with npm. A voiceover needs OPENAI_API_KEY in .env; everything else runs offline."
metadata:
  author: eusholli
  version: "1.1.0"
---

# video

Manually invoked, like every skill in this repo. It turns an approved script into a finished film
and spends the user's time and the render budget where they change the result.

The skill exists because of where a code-rendered film's cost goes. Most drafts are changes to the
words or their timing, and the expensive habit is judging each one by rendering the whole film
again. Motion technique is rarely the bottleneck: a framework like Remotion already gives a
deterministic, frame-addressed render. So this skill does two things before anything
else: it keeps the story out of the render loop, and it makes a script change cost a few stills
instead of a full render.

Ground rules:

- **The skill does not write the story.** It starts from a script the user has approved. If the
  script is still moving, say so in one line and offer to stay at stills until it settles; the user
  decides. A message argument belongs in a `strategy` session, not in a re-render. When the user
  asks for a change to the script, the session makes it: it edits the script, raises the draft
  number and runs `gtm.py verify` on the script. The request is the approval.
- **Never invent the product.** Real logo, real screens, real numbers, real names, from the brand
  kit and from files the user supplied. A missing asset is a question to the user, never a drawing
  of what it probably looks like. The user may rule that invented product output is allowed, for
  a product not yet built or a screen not yet designed. Then the brief's Real assets section marks
  each invented item, the date of the ruling and what will replace it.
- **Stills before renders.** No full render until the user has seen the contact sheet for the
  current script. A changed line re-renders only the frames of its beat.
- **A failing check beats a self-assessment.** `review_film.py` measures what can be measured and
  exits non-zero. The model's own look at the frames is one bounded pass that names defects, never a
  score it keeps raising until it likes its own work.
- **Captions are deliverable prose.** Every on-screen line passes `gtm.py verify` and the writing
  rules in `AGENTS.md`, the same as a web page.
- **Published audio is licensed or original.** A temp track is fine for review and is labelled
  temp in every delivery note until it is replaced.
- **Drafts are numbered, and committed only when the user asks.** Until then `delivery.md`
  records the draft number and says the source is uncommitted. No `.bak` copies of source files.
  `out/` keeps the last three full renders.

The company slug comes from the `slug:` frontmatter in `company_specification.md`. Load
`references/house-rules.md` before Phase 2, and `references/production-files.md` when writing the
brief and the shot list.

## Read mode

"Show me the last cut", "where is the film", "what changed in draft 12": print the delivery note
from `research/<slug>/video/<film>/delivery.md` and the path of the latest render, and stop. Nothing
renders.

## Where a film lives

```
research/<slug>/video/<film>/
  brief.md          the production brief (Phase 2)
  shotlist.md       one row per beat: time, entry state, exit state, purpose, line, cue
  captions.json     every on-screen line with its time: the one source the composition
                    imports and review_film.py reads
  delivery.md       the delivery note, rewritten each full render
  src/ public/      the Remotion project (Phase 3, step 1)
  audio/            voiceover lines, cue sheet, mix script
  reviews/<draft>/  contact.png, phone.png, strip-*.png, captions.md
  out/              full renders, the last three kept
```

The approved script stays where the user wrote it, usually `research/<slug>/strategy/`. The brief
names its path and the commit it was approved at.

### Building from an earlier film

A new film can start from an earlier film's code: its components, its scene layouts, its motion
helpers. Reuse that code in place, by importing it from the earlier film's `src/` or copying it into
the new film's, and leave the earlier film's code unchanged. A change made there to suit the new
film would alter a film the user already approved, the next time it renders. If a shared piece
needs to change, the new film gets its own copy and the change goes there. The brief names the
earlier film and what the new one takes from it.

## Phase 1 — Intake

1. Read the approved script. If none is named, ask which file; never start from chat text alone.
2. Read the brand: `research/<slug>/brand-kit/brand-kit.json` for colour and type tokens and
   `brand-contract.md` for voice and any motion rules. The film uses those tokens and keeps no style
   guide of its own. If the brand has no motion rule, the house rules apply.
3. List the real assets the film will show: logo files, product screenshots, figures with their
   source. Print the list. Anything the script needs and the list lacks is a question now.
4. A reference film or frame, when the user gives one: extract one frame every half second with
   ffmpeg, look at the contact sheet once, and write what to take (pacing, type scale, how text
   enters, camera language) and what never to take (subject, logos, copy) into the brief.

## Phase 2 — Brief and shot list

Write `brief.md` and `shotlist.md` from the templates in `references/production-files.md`. The shot
list is a contract: every beat has an entry state, an exit state and a purpose, and a beat that
cannot say why it exists is cut before it is drawn. Write `captions.json` from the shot list's
lines.

Run `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/video/<film>/brief.md` and
the same for `shotlist.md`. **Gate: show both to the user and wait for an OK.**

## Phase 3 — Build and stills

1. Set up the project once, or reuse it on a revision. A new film copies `package.json`,
   `tsconfig.json` and `remotion.config.ts` from an existing film under `research/<slug>/video/`
   and runs `npm install`, so every film builds on the same Remotion version. Only the first film
   in a clone scaffolds with `npx create-video@latest` (blank template). That command asks
   questions, so the user runs it at the terminal (`! npx create-video@latest` in Claude Code).
   Write a `.gitignore` in the film folder at once covering
   `node_modules/`, `out/`, `reviews/` and generated audio: a full render runs to 100 MB and more,
   and only the source is committed. Fonts load through `@remotion/google-fonts` or local files, never
   a runtime fetch. The composition imports `captions.json`; no caption text lives in the code.
2. Motion follows the house rules' per-class table, with Remotion's `spring()` and
   `interpolate()`. Every frame is a function of the frame number: no timers, no unseeded random.
3. Render a half-scale proxy: `npx remotion render <id> out/proxy.mp4 --scale=0.5 --crf=28`.
   On a revision, render only the beats that changed with `--frames=<from>-<to>` and review that
   clip with `--offset <from / fps>`, so its lines are matched against film time. A four-second
   partial proxy renders in seconds.
4. Run the review:

   ```bash
   uv run .cline/skills/video/review_film.py out/proxy.mp4 \
     --captions research/<slug>/video/<film>/captions.json [--offset <s>]
   ```

   It writes `contact.png`, `phone.png`, strips around the fastest moves and `captions.md`, prints
   a digest, and exits 1 when a line lands on a moving picture or the caption text fails `verify`.
   The default threshold (2.0) was calibrated on full renders and a half-scale proxy without a
   mask: a still picture reads under 1, a slow drift 1 to 1.5, a pan or scene change 2 and up.
   Fix a failure in the picture or the timing. The user, and only the user, can accept one by adding
   `"moving_ok": "<reason>"` to that line in `captions.json`.
   The digest also warns when a line is read over a faint picture: it measures the ink behind the
   text on the frame where the line is read, leaving out the text's own strokes. It stays a warning,
   not a failure, until a second film confirms the threshold, so name each warned line in the
   delivery note and let the user judge it.
5. One look at `contact.png` and `phone.png`, as a harsh director judging only the frames, not the
   intent. Name at most three defects, each with a timestamp, what is wrong and a local fix. Hunt for
   text that cannot be read at phone width, elements crossing the safe area, an invented asset, a
   beat where nothing changes, a mid-transition frame that looks broken, and the banned defaults.
   No scores.
6. **Gate: show the user the contact sheet and the three defects.** Script edits loop here: change
   the line in `captions.json` and the shot list, re-render that beat, review again.

## Phase 4 — Sound

Sound runs on the picture's timeline, not under it.

1. Voiceover: one file per line through TTS (OpenAI `gpt-4o-mini-tts` is the tested route; the
   voice brief goes in the brief), trimmed, and placed on a cue sheet whose times come from
   `captions.json`.
2. Music: a licensed or original track. Set its cut points by hand on the cue sheet at the beats
   the picture turns on; measure tempo only if the film cuts on the beat.
3. Mix with ffmpeg: voice high-passed at 80 Hz, music ducked under the voice with
   `sidechaincompress`, a limiter on the master, loudness near -14 LUFS for web.
4. Close your eyes and listen once. If the sound has no shape without the picture, it is not done.

## Phase 5 — Full render and delivery

Only after the user approves the stills:

```bash
npx remotion render <id> out/draft-<n>.mp4 --codec=h264 --crf=18
```

30 fps unless the brief says otherwise. Mux the mix in with ffmpeg, run `review_film.py` on the
full render, export a poster frame (`npx remotion still <id> out/poster.png --frame=<n>`), and
prune `out/` to the last three renders. Commit the source, with the draft number in the message,
when the user asks.

Write `delivery.md`: the render path, length, the draft number and whether its source is
committed, the script commit it was built from, what changed since the last draft, the review
digest, the audio's licence status, and what still needs a human
eye. Another format (9:16, 1:1) is a second composition laid out for that shape, never a crop of
the first, and gets its own contact sheet.

## Cost discipline

- Default model: Sonnet medium for building and revising. Opus high for the brief, the shot list and
  the Phase 3 look at the frames. No max effort by default.
- Opt-in only, and only when the user asks: motion blur by subframes (about four times the render
  time), 60 fps, code-synthesised music, paid voice or video generation APIs, subagents per chapter,
  long unattended runs. None of them shortens the loop where a film's drafts actually go, which is
  the words and their timing.
- One vision pass per review, on the two sheets. Never read individual frames in a loop.
