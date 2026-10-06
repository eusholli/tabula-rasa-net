# Blender shots

Loaded when the brief names a Blender shot. Blender draws what a browser cannot: real light
bouncing between surfaces, glass and metal, depth of field, a camera move through a built world.
HyperFrames stays the spine. It owns the timeline, the type, the captions, the cuts and the sound,
and a Blender shot is one more element inside a beat's composition.

A Blender shot is opt-in per film. The concept names it in Phase 2 with the reason a browser
cannot draw it, and the brief records it under Signature moments. Show real product geometry or
the brief's own metaphor; stock 3D (floating spheres, a glossy abstract blob, a low-poly city) is a
banned default by another name.

## When a Blender shot earns its place

Real light improves a shot whose meaning lives in surfaces: what a thing is made of, how it catches
light, how deep the space is. It weakens a shot whose meaning lives in marks: lines, dots read as
data, labels and flat brand colour. A browser already draws marks at their best, and path-traced
light bends, shades and softens them. A test on 2026-10-06 proved it: a film's close, a lattice
of messages behind glass, was recreated in Cycles with real glass, and it came out more physical
and harder to read, because the glass softened the lattice and the messages behind it.

Ask four questions of every candidate shot, in this order:

1. **What carries the meaning?** Material, form and light can gain from Blender. Lines, labels,
   dots and flat colour are already at their best in the browser.
2. **Does it need something a browser cannot draw?** Light bouncing between surfaces, refraction,
   soft contact shadows, depth of field, real metal or glass. "It would look nicer" is not one.
3. **Must anything be read through or behind a lit surface?** Refraction and shading work against
   it. Keep those marks as HTML over the plate, or in the scene as unlit emission in front of the
   glass, never behind it.
4. **Does it sit with its neighbours?** One photoreal shot in a flat film reads as a different film
   at both cuts, and a plate locks the shot's timing where the rig route stays editable.

The answers become a recommendation, and the user makes the call. In the concept, each signature
moment carries one line: browser or Blender, the deciding answer, and what the session would pick.
When the call is close, settle it with a picture. Render the Cycles still at the frame where the
caption is read (`final_render.py --look`) beside the browser or EEVEE frame of the same moment, at
full size and at phone width, and ask one question: is the thing the caption names clearer, or only
prettier? A still costs seconds where a plate costs minutes. Watch the moment moving before
approving it, too, because a still hides flicker and fine lines thinning as the camera moves.

Often the answer is both: Cycles draws the object and its light, and HyperFrames draws the marks
over it, sharp and outside the glass.

Everything here was run on Blender 5.2.2 on 2026-10-06. The kit is written to cover 4.2's names
for the EEVEE engine and for action F-curves, but 4.x has not been run.

## One script per shot

```
blender/<shot>.py        the source of record: builds the scene, keys the motion, calls the kit
blender/plates.json      every plate-route shot and its frame range, for final_render.py
assets/<shot>.json       the rig route's output
assets/<shot>-plate.webm the plate route's output (or .mp4 for a full-frame plate)
```

A `.blend` file is a derivative and git ignores it, as it ignores the plate's PNG frames. Run a shot
headless from the film folder:

```bash
"${BLENDER_BIN:-blender}" -b --factory-startup -P blender/<shot>.py -- \
  --film . --out assets/<shot> --start 0 --end 89 [--route rig|plate] [--draft]
```

`--start` and `--end` are frames, inclusive, at the film's fps (30 by default); the shot list gives
them. `--width`, `--height` and `--fps` default to 1920x1080 at 30. Arguments the kit does not know
pass through to the shot as `a.rest`.

A shot script, at its smallest:

```python
import sys, math
sys.path.insert(0, "<repo>/.cline/skills/video")
import blender_kit as kit

a = kit.args()
kit.setup(a)                                   # factory-empty scene, Standard view, the engine
c = kit.palette(a)                             # brand colours, linear, keyed by token name
import bpy
bpy.ops.mesh.primitive_cube_add(size=2)
block = bpy.context.object; block.name = "block"
block.data.materials.append(kit.material("navy", c["surface-contrast"], roughness=0.4))
cam = kit.camera(40, location=(-4, -8, 2.5))   # aims at an empty named "target" with Track To
kit.key(cam, a.start, location=(-4, -8, 2.5)); kit.key(cam, a.end, location=(4, -8, 1.5))
kit.ease(cam)
kit.finish(a, [block])                         # rig: the camera plus these objects
```

`kit.palette()` finds `brand-kit/brand-kit.json` by walking up from `--film`. A film outside
`research/<slug>/` passes `--brand-kit <path>`.

## Colour comes out as the brand hex, on two conditions

1. The kit sets the view transform to Standard. Blender's defaults, AgX and Filmic, tone-map every
   colour, so a brand green comes out a different green. Never switch it back for a brand shot.
2. A surface that must read as the exact brand colour (a logo, a brand-coloured line) takes
   `kit.material(..., flat=True)`: pure emission, unlit, so it samples back at the brand hex.
   A lit surface shades, as it should; a lit surface with emission added drifts brighter (a
   saturated green of 0,185,0 sampled back as 7,217,7). Do not mix the two.

## Route 1: the rig (the default for 3D motion)

`kit.export_rig()` bakes the camera and the named objects at every frame into `assets/<shot>.json`:

```json
{"fps": 30, "frames": 90, "width": 1920, "height": 1080, "source": "<shot>.py",
 "fov": [30.1, ...],
 "tracks": {"camera": {"p": [[x,y,z], ...], "q": [[x,y,z,w], ...], "s": [[x,y,z], ...]},
            "block":  {"p": [...], "q": [...], "s": [...]}}}
```

Three.js replays it inside the beat's sub-composition (`hyperframes.md` has the loading pattern),
drawing the same geometry in the brand colours. Positions are already converted to Three's Y-up
space. For each frame:

```js
const i = Math.min(rig.frames - 1, Math.round(t * rig.fps));
for (const [name, obj] of Object.entries(objects)) {
  const tr = rig.tracks[name];
  obj.position.fromArray(tr.p[i]); obj.quaternion.fromArray(tr.q[i]); obj.scale.fromArray(tr.s[i]);
}
camera.fov = rig.fov[i]; camera.updateProjectionMatrix();
renderer.render(scene, camera);
```

Three.js primitives stand along Y where Blender's stand along Z, so a primitive that is not
symmetric (a torus, a cylinder) needs `geometry.rotateX(Math.PI / 2)` to match. A mesh exported
from Blender as glTF needs nothing. The renderer takes `{ alpha: true, preserveDrawingBuffer: true }`
and `outputColorSpace = THREE.SRGBColorSpace`; a brand-flat surface is `MeshBasicMaterial`.

The rig route renders at browser speed, keeps text live HTML that the user can edit, and moves
with the timeline when a beat is retimed. Its limit is the light: Three.js shades, it does not
bounce light. When the shot needs that, it is a plate.

## Route 2: the plate (light, materials, depth of field)

`kit.render_plate()` renders an RGBA PNG sequence to `assets/<shot>/<frame>.png`, named by the
Blender frame number.

- `--draft` renders with EEVEE, about 0.4 seconds a frame at 1080p: for the test clip the user
  reacts to.
- Without it, Cycles with a fixed seed (`--seed`, default 0), 128 samples, adaptive sampling and
  the denoiser. The kit turns on the GPU (Metal on a Mac), which `--factory-startup` would
  otherwise leave off, keeps the scene loaded between frames and denoises on the GPU. `--cpu`
  forces the CPU, for comparison only.

Measured on an M3 Max (40 GPU cores) with a simple two-object scene at 1080p and 128 samples:
CPU 6.8 seconds a frame, GPU with the kit's settings 1.2 seconds, so a three-second shot renders in
about two minutes. The GPU frame matched the CPU frame (PSNR 72 dB). Glass, many lights, depth of
field and volumes raise the cost per frame, so time ten frames of the real shot before quoting the
user a render time. The first Cycles render after installing or upgrading Blender spends a minute or
two compiling its Metal kernels; Blender caches them, and every later render starts at once.

Encode the frames, starting from the shot's first frame number:

```bash
# a plate with alpha, laid over HTML (VP9 keeps the alpha in Chrome)
ffmpeg -framerate 30 -start_number <start> -i assets/<shot>/%04d.png \
  -vf scale=out_color_matrix=bt709:out_range=tv -colorspace bt709 \
  -color_primaries bt709 -color_trc bt709 -color_range tv -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 18 -row-mt 1 -auto-alt-ref 0 assets/<shot>-plate.webm
# a full-frame plate with nothing behind it
ffmpeg -framerate 30 -start_number <start> -i assets/<shot>/%04d.png \
  -vf scale=out_color_matrix=bt709:out_range=tv -colorspace bt709 \
  -color_primaries bt709 -color_trc bt709 -color_range tv -c:v libx264 -crf 12 -pix_fmt yuv420p assets/<shot>-plate.mp4
```

The BT.709 flags matter. Without them ffmpeg converts with BT.601 and Chrome decodes an HD video
as BT.709, so white survives and a saturated brand green comes back about 15 levels darker
(measured 2026-10-06).

It plays as `<video class="clip" src="assets/<shot>-plate.webm" muted playsinline data-start="..."
data-duration="..." data-track-index="...">`. HyperFrames seeks it frame-accurately. A shot
setup with `kit.setup(a, transparent=False)` renders the world background and suits the `.mp4`.

## Drafts while the film is revised, Cycles once it is done

While the user revises the film, every plate plays as its EEVEE draft (`--draft`). The draft comes
from the same shot script as the final, so the camera, the motion and where each caption lands are
already the final's, and an approved cut stays approved when its plates are swapped. Cycles runs
twice, both through `final_render.py`, which reads `blender/plates.json`:

```json
{"plates": [{"shot": "hero", "start": 90, "end": 179, "alpha": true, "look": 120}]}
```

`alpha` picks the `.webm` or the `.mp4` encode, `look` the frame where the shot's caption is read,
and an optional `args` list passes through to the shot script.

1. Before the user calls the film done, `final_render.py --look` renders that one frame of each
   plate in Cycles, in seconds, so the user approves the light and materials (Phase 6).
2. Once the film is done, `final_render.py` with no mode renders every plate in Cycles, encodes it
   over its draft and renders the film (Phase 7). It stops on the first failure, so a broken shot
   never leaves a draft plate in the final. It keeps the Mac awake (`caffeinate`) while it runs;
   the user can start it at any time, with the Mac plugged in and the lid open.

`final_render.py --draft` refreshes every EEVEE draft at once after a retime, and `--only <shot>`
limits any mode to the shots named.

## The camera

`kit.camera()` aims the camera with a Track To constraint on an empty named `target`; move the
camera and the target, and the aim follows during the render. Do not aim from a frame-change
handler: it runs in the interactive session and not in a headless render. Key the camera so it
settles where a caption lands. `review_film.py` measures the final film and fails a line that lands
on a moving picture, whatever drew the picture.

## Checks before handing a Blender shot to the user

- Burn the frame number into the draft (a text object updated per frame) when a plate's timing is
  in doubt, and snapshot the film at two times to confirm the plate frame matches.
- Sample the brand-flat surface from a rendered frame; it should match the brand hex within 2 per
  channel.
- For the rig route, snapshot one frame of the composition beside the same frame of a `--draft`
  plate. The geometry and the camera should sit in the same place.
