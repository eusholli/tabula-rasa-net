# HyperFrames, as this skill uses it

Loaded before Phase 4. HyperFrames renders a film by loading `index.html` in headless Chrome,
seeking a paused GSAP timeline to each frame, screenshotting it, and encoding the frames with
FFmpeg. What follows was run on version 0.8.137 in a smoke film on 2026-10-06: a caption track, a
Blender rig replayed in Three.js, a Blender plate with alpha, a carved voice and music mix,
`check`, `timeline`, `snapshot`, `catalog`, `beats`, `transcribe`, `tts`, `upgrade`, a full render
and a clean `review_film.py` pass. `--docker` was not run (no Docker daemon on that machine), nor
were `add` and the Studio's in-place edits; treat those as documented upstream, not proven here. Where this file and the vendored upstream text
disagree, this file wins for this repo, and the disagreement is worth a line in the delivery note.

## Two environment variables, every command

```bash
HYPERFRAMES_SKIP_SKILLS=1     # init would otherwise install HyperFrames' 21 agent skills
HYPERFRAMES_NO_TELEMETRY=1    # the CLI otherwise reports anonymous usage to HeyGen
```

Both go into every `package.json` script, so `npm run <x>` cannot forget them. The film never
installs the CLI, so a bare `npx hyperframes <cmd>` would fetch the latest version and run without
either guard. Every command goes through `npm run hf -- <cmd>` instead, which also regenerates
`captions.js` first.

## Setup, the first film in a clone

```bash
HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_TELEMETRY=1 \
  npx --yes hyperframes@0.8.137 init <film> --non-interactive
```

Then, before anything else:

- Delete `<film>/AGENTS.md` and `<film>/CLAUDE.md`. `init` writes both, and they tell any agent
  working in the folder to route through the `/hyperframes` skill, which this repo does not install.
- Delete the `publish` script from `package.json`. Publishing uploads the film to HeyGen.
- Replace the scripts with the pinned set below.
- Copy GSAP into `assets/vendor/` (`gsap-<version>.min.js`, with its notice), and Three.js
  (`three.module.min.js`, `three.core.min.js`, MIT licence) when a beat draws 3D. The registry block
  `orbit-card` carries both; `npm run hf -- add orbit-card` and move them.
- Fonts: `npm pack @fontsource-variable/<family>`, untar, and copy
  `files/<family>-latin-wght-normal.woff2` and the OFL licence into `assets/fonts/`. Declare each with
  `@font-face` in the composition's `<style>`. A named `font-family` with no local `@font-face`
  falls back to the system font in the render.

Every later film copies `package.json`, `assets/vendor/` and `assets/fonts/` from the newest film,
so the version moves only on purpose.

### package.json scripts

```json
{
  "scripts": {
    "captions": "node -e \"const f=require('fs');f.writeFileSync('captions.js','window.CAPTIONS='+f.readFileSync('captions.json','utf8').trim()+';\\n')\"",
    "dev": "npm run captions && HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_TELEMETRY=1 npx --yes hyperframes@0.8.137 preview",
    "check": "npm run captions && HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_TELEMETRY=1 npx --yes hyperframes@0.8.137 check",
    "render": "npm run captions && HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_TELEMETRY=1 npx --yes hyperframes@0.8.137 render",
    "hf": "npm run captions && HYPERFRAMES_SKIP_SKILLS=1 HYPERFRAMES_NO_TELEMETRY=1 npx --yes hyperframes@0.8.137"
  }
}
```

### Upgrading

Before the first render in a film resumed after a gap:
`HYPERFRAMES_NO_TELEMETRY=1 npx --yes hyperframes@latest upgrade --check --json` (the one command
that deliberately runs outside the pin). When a newer version exists, say so in one
line with both version numbers. Moving the pin is the user's call; when they take it, move it in
`package.json`, re-run `check` and one test clip, and re-vendor the upstream skills at the matching
commit (`.cline/shared/vendor/hyperframes/PIN.json`).

## The composition contract

```html
<div id="root" data-composition-id="main" data-start="0" data-duration="60"
     data-width="1920" data-height="1080">
  <div id="beat-1" class="clip" data-composition-id="beat-1"
       data-composition-src="compositions/beat-1.html"
       data-start="0" data-duration="6" data-track-index="1"
       data-width="1920" data-height="1080"></div>
  <div id="captions"></div>
  <audio id="vo-1" src="assets/audio/vo-1.wav" data-start="0.4" data-duration="4.3"></audio>
  <audio id="music" src="assets/audio/music.wav" data-start="0" data-duration="60"
         data-volume="0.5" data-timeline-role="music"></audio>
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  // build the timeline
  window.__timelines["main"] = tl;
</script>
```

- The root carries `data-composition-id`, `data-start`, `data-duration`, `data-width`,
  `data-height`. Its paused timeline registers on `window.__timelines[<id>]`. A timeline built
  after an async load (a fetch, a dynamic import) registers when the build finishes; the renderer
  waits for it.
- A timed element carries `class="clip"`, `data-start`, `data-duration` and `data-track-index`.
  HyperFrames alone shows and hides a clip; never tween a clip's own visibility.
- A sub-composition file holds its markup, style and script inside one `<template>`, with its own
  root `data-composition-id` and its own timeline. The runtime clones only what is inside the
  template.
- Media `data-start` is local to the composition the element sits in. Do not wrap a timed
  `<video>` in another timed wrapper. Never add `crossorigin` to media, and never call `play()` or
  `seek()`: the engine seeks every media element itself.
- Determinism: no `Date`, no `performance.now()` driving the picture, no `Math.random()` unseeded,
  no fetch of anything outside the film folder. `vendor/hyperframes/hyperframes-core/references/determinism-rules.md`
  has the full list.

### Captions

`captions.json` stays the one source. `npm run captions` writes `captions.js`
(`window.CAPTIONS=[...]`), which the root loads with a classic `<script src="captions.js">` in the
head. The root script builds one element per line and puts its entrance and exit on the root
timeline:

```js
for (const c of window.CAPTIONS) {
  const p = document.createElement("p");
  p.textContent = c.text;               // never c.source: the tag never reaches the screen
  document.getElementById("captions").appendChild(p);
  tl.fromTo(p, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out" }, c.t);
  if (c.end) tl.to(p, { opacity: 0, duration: 0.25, ease: "power2.in" }, c.end - 0.25);
}
```

Captions are not clips, so Studio does not list them as editable text. Their words and times are
changed in `captions.json`.

### Three.js inside a sub-composition

A `<script type="module">` and an import map inside a `<template>` do not run. Use a classic
script with an async function and a dynamic import:

```html
<template>
  <div id="root" data-composition-id="rig" data-duration="3"><canvas id="c"></canvas></div>
  <script>
    (async () => {
      const THREE = await import("./assets/vendor/three.module.min.js");
      const rig = await (await fetch("assets/hero.json")).json();
      // build the scene; renderer with { alpha: true, preserveDrawingBuffer: true }
      const state = { t: 0 };
      const tl = gsap.timeline({ paused: true });
      tl.to(state, { t: 3, duration: 3, ease: "none", onUpdate: () => renderAt(state.t) });
      window.__timelines["rig"] = tl;
    })();
  </script>
</template>
```

Paths resolve from the project root, not from `compositions/`. `references/blender.md` has the
rig format and how to pose a scene from it.

### Video plates

A `<video class="clip">` is seeked frame-accurately (checked against burned-in frame numbers). VP9
WebM in `yuva420p` keeps its alpha in Chrome. Give it `muted playsinline` and no wrapper timing.

A plate can be blended rather than laid over: a light pass multiplied onto a canvas, a glow
screened. Put `mix-blend-mode` on a plain wrapper `<div>` around the video, a sibling of the layer it
blends with. A render of that wrapper came back within 1.5 levels of the same blend done offline
(HyperFrames 0.8.137, on a lit cut). A blend set on the `<video>` itself was never tested cleanly.
Check it in a render, not a snapshot: `render` injects pre-extracted frames, and the snapshot path is
a separate one.

## Commands

All through the film's npm scripts, so the pin and both guards always apply.

| Need | Command |
|---|---|
| Lint, run in Chrome, check layout and contrast | `npm run check` |
| What is on the timeline, without reading every file | `npm run hf -- timeline --json` |
| A frame as a PNG | `npm run hf -- snapshot --at <s> --no-end --describe false` (writes `snapshots/frame-00-at-<s>s.png`) |
| A test clip of one moment | `npm run render -- -c tests/<moment>.html -o out/test-<moment>-<n>.mp4` |
| A quick full cut | `npm run render -- --quality draft -o out/draft-<n>.mp4` |
| The review cut | `npm run render -- -o out/draft-<n>.mp4` (quality `looks`, CRF 16) |
| The delivery cut | `uv run .cline/skills/video/final_render.py --film <film>` (Blender plates in Cycles, then this render, the master and the review) |
| The Studio, for the user | `npm run hf -- preview --background`, then `npm run hf -- preview --stop` |
| Search registry blocks and transitions | `npm run hf -- catalog --query "<the beat>"` |
| Install one | `npm run hf -- add <name>` |
| Music beat grid | `npm run hf -- beats --json` (writes `beats/<audio path>.json`; the music `<audio>` carries `data-timeline-role="music"`) |
| Word timings for a voice line | `npm run hf -- transcribe <line>.wav --engine whisper --model small.en --json` |
| Free local temp voice | `HYPERFRAMES_PYTHON=~/.cache/hyperframes/kokoro-venv/bin/python npm run hf -- tts "<line>" -o assets/audio/<line>.wav` |

`catalog` matches the query locally but fetches the registry's item list from GitHub, so it needs
the network and may skip items that time out; the query itself is not sent.

`tts` runs Kokoro in Python and needs `kokoro-onnx` and `soundfile`. Make a venv for it once per
machine, outside the repo:
`uv venv --python 3.12 ~/.cache/hyperframes/kokoro-venv && uv pip install --python ~/.cache/hyperframes/kokoro-venv/bin/python kokoro-onnx soundfile`.
The first run downloads about 27 MB of voice data.

`snapshot` sends the frame to Gemini for a description whenever `GEMINI_API_KEY` is set, unless
`--describe false` is passed. Always pass it.

`render -c` cannot render a `<template>` sub-composition directly. A test clip is a small host
file, `tests/<moment>.html`, whose root holds just that beat's `data-composition-src` element, with
the beat's duration. It renders the real beat, so the clip drops into the film unchanged. Keep the
hosts in `tests/`: `check` fails a project with more than one root-level HTML file carrying a
`data-composition-id` (`multiple_root_compositions`). Paths inside a host are written from the
project root (`compositions/<beat>.html`, `assets/...`), as in `index.html`, because the renderer
resolves them from there.

`transcribe` writes `transcript.json` beside the audio: words with `start` and `end` in seconds.
Its Whisper model downloads once to `~/.cache/hyperframes` (about 480 MB for `small.en`) and runs
locally.

## The mix, carved

The voice and the music are `<audio>` elements on the root timeline. The vendored carve script
writes band-specific cuts into the music wherever the voice speaks:

```bash
npm i -D @hyperframes/core@0.8.137   # once per film; carve imports it
node ../../../../.cline/shared/vendor/hyperframes/hyperframes-audio/scripts/carve.mjs \
  --comp index.html --bed music --voice vo-1 --voice vo-2
```

It writes `data-fx-chain`, `data-automation` and `data-fx-carve` onto the music element, so the
preview plays what the render writes. Re-run it whenever a voice line moves. The render lands near
-18 LUFS; master to -14 for web afterwards, copying the picture:

```bash
ffmpeg -i out/draft-<n>.mp4 -c:v copy -af loudnorm=I=-14:TP=-1.5:LRA=11 -c:a aac out/draft-<n>-m.mp4
```

## Rules no lint catches

Quoted from upstream `skills/hyperframes-creative/references/motion-principles.md` at the pinned
commit, Apache 2.0. That skill is not vendored; these are the rules from it that bind the build.

> **No iframes for captured content.** Iframes do not seek deterministically with the timeline — the capture engine cannot scrub inside them, so they appear frozen (or blank) in the rendered output.

> **Never overlap conflicting transform tweens on the same element.** Sequential, non-overlapping transform phases are valid. The dangerous case is concurrent tweens or `from()` tweens whose `immediateRender` states overwrite one another: for example, a `y` entrance plus a simultaneous `scale` Ken Burns tween on the same `<img>`. The element can remain invisible or offscreen with no lint warning.

> **Prefer `tl.fromTo()` over `tl.from()` inside `.clip` scenes.** `gsap.from()` sets `immediateRender: true` by default, which writes the "from" state at timeline construction — before the `.clip` scene's `data-start` is active.

> **Ambient pulses must attach to the seekable `tl`, never bare `gsap.to()`.** [...] Standalone tweens run on wallclock time and do not scrub with the capture engine, so the effect is absent in the rendered video even though it looks correct in the studio preview.

> **Hard-kill exiting inner elements at a scene boundary, not the `.clip` itself.** A non-clip element or wrapper whose visibility changes at a beat boundary may need a deterministic zero-duration `tl.set()` kill after its fade, because a later tween or sibling `immediateRender` can resurrect it. [...] HyperFrames alone controls `.clip` lifecycle; never apply this pattern to the clip container.

The fix for two transforms on one element is a wrapper: the entrance on the parent, the slow move
on the child.

One rule of our own, learned on a shipped film. **A canvas drawn at its layout size reads as soft,
however high the bitrate.** A 1920x1080 backing store under a 1920x1080 frame gives fine type and
thin lines one pixel each, and the user called every clip "lo res" while the encode ran at 52
Mbit/s. Give the canvas twice the pixels (`width="3840" height="2160"`, CSS size 1920x1080), scale
its drawing by 2, and render with `--resolution 4k`, which renders at device scale 2 and leaves the
composition's layout unchanged. DOM type is sharp at 4K without help; only canvases need the change.

## Where to read deeper

The upstream skills are vendored, unregistered, at `.cline/shared/vendor/hyperframes/`. Read the one
file the question needs.

| Question | File |
|---|---|
| A `data-*` attribute, tracks, nesting | `hyperframes-core/references/data-attributes.md`, `tracks-and-clips.md`, `sub-compositions.md` |
| Why a frame differs between preview and render | `hyperframes-core/references/determinism-rules.md` |
| A camera move, a keyframed path | `hyperframes-keyframes/SKILL.md` |
| A named move (a type slam, a pan between stations, a logo lockup) | `hyperframes-animation/blueprints-index.md`, then the one blueprint |
| Motion blur, a Three.js or canvas adapter | `hyperframes-animation/SKILL.md`, `adapters/` |
| A shader transition | `hyperframes-animation/transitions/` |
| An audio effect, a carve that sounds wrong | `hyperframes-audio/SKILL.md`, `references/diagnosis.md` |
| A CLI flag | `hyperframes-cli/references/` |

The blueprints are written for promo films and some ask for glows, busy backgrounds or bouncy type.
`house-rules.md` decides what may stay.
