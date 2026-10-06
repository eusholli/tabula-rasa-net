"""The shared kit for a film's Blender shots, imported by a shot script running inside Blender.

A shot is one script, `research/<slug>/video/<film>/blender/<shot>.py`. The script is the source of
record; a `.blend` file is a derivative and git ignores it. A shot runs headless:

    blender -b --factory-startup -P blender/<shot>.py -- --film . --out assets/<shot> --end 89 \
        [--route rig|plate] [--draft]

A shot script imports this file by path, since Blender's Python does not see the repo:

    import sys; sys.path.insert(0, "<repo>/.cline/skills/video"); import blender_kit as kit

and ends with `kit.finish(a, [objects])`, which takes the route from `--route`.

Two routes, per `references/blender.md`:

  rig    `kit.export_rig()` bakes the camera and named objects per frame to JSON, which Three.js
         replays inside the HyperFrames composition. Text stays live HTML. The default for 3D motion.
  plate  `kit.render_plate()` renders an RGBA PNG sequence: EEVEE for a test clip (`--draft`),
         Cycles with a fixed seed for the approved cut. For light, material and depth of field a
         browser cannot draw.

Colour: the scene renders with view transform Standard, so a brand hex in `brand-kit.json` comes
out of the render as the same hex. AgX and Filmic, Blender's defaults, tone-map it into another
colour. `kit.palette()` converts each hex from sRGB to the linear values Blender materials take.

Standard library only; `bpy` and `mathutils` exist inside Blender and nowhere else.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import bpy  # noqa: E402  (only importable inside Blender)


def args(argv: list[str] | None = None) -> argparse.Namespace:
    """Parse what follows `--` on the Blender command line."""
    argv = sys.argv[sys.argv.index("--") + 1:] if argv is None and "--" in sys.argv else (argv or [])
    p = argparse.ArgumentParser(prog="blender -b --factory-startup -P <shot>.py --")
    p.add_argument("--film", default=".", help="the film folder (holds brief.md and assets/)")
    p.add_argument("--out", required=True, help="output stem: <stem>.json for a rig, <stem>/ for a plate")
    p.add_argument("--brand-kit", default=None, help="brand-kit.json; found from --film when omitted")
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--height", type=int, default=1080)
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--start", type=int, default=0, help="first frame, film-local")
    p.add_argument("--end", type=int, required=True, help="last frame, inclusive")
    p.add_argument("--draft", action="store_true", help="EEVEE and fewer samples, for a test clip")
    p.add_argument("--samples", type=int, default=128, help="Cycles samples for the approved cut")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--cpu", action="store_true", help="render Cycles on the CPU, not the GPU")
    p.add_argument("--route", choices=("rig", "plate"), default="rig")
    p.add_argument("--still", type=int, default=None,
                   help="plate route: render this one frame only, keeping start..end as the shot's range")
    a, a.rest = p.parse_known_args(argv)  # a shot may take arguments of its own
    return a


def setup(a: argparse.Namespace, transparent: bool = True) -> bpy.types.Scene:
    """Empty the factory scene and set size, frame rate, range, engine and colour management."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = a.width, a.height
    s.render.resolution_percentage = 100
    s.render.fps, s.render.fps_base = a.fps, 1.0
    s.frame_start, s.frame_end = a.start, a.end
    s.render.film_transparent = transparent
    s.view_settings.view_transform = "Standard"
    s.view_settings.look = "None"
    s.view_settings.exposure, s.view_settings.gamma = 0.0, 1.0
    s.display_settings.display_device = "sRGB"
    if a.draft:
        s.render.engine = _eevee_id()
    else:
        s.render.engine = "CYCLES"
        s.cycles.samples = a.samples
        s.cycles.seed = a.seed
        s.cycles.use_animated_seed = False
        s.cycles.use_denoising = True
        s.cycles.device = _gpu_device(a)
        # keep the scene synced between frames instead of rebuilding it each frame (about 20%
        # faster on a 30-frame shot), and denoise on the GPU too (about 25% more on Metal)
        s.render.use_persistent_data = True
        s.cycles.denoising_use_gpu = s.cycles.device == "GPU"
    if s.world is None:
        s.world = bpy.data.worlds.new("World")
    return s


def _gpu_device(a: argparse.Namespace) -> str:
    """Turn on Cycles' GPU backend, which --factory-startup resets to CPU every run.

    Metal on Apple silicon, then OptiX, CUDA, HIP and oneAPI elsewhere. The GPU renders alone:
    on an M-series Mac adding the CPU cores to a Metal render slows it, because they share memory
    bandwidth with the GPU. Returns "GPU", or "CPU" when no backend is found or --cpu was passed.
    """
    if a.cpu:
        return "CPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue
        prefs.refresh_devices()
        gpus = [d for d in prefs.devices if d.type == backend]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == backend
            print(f"blender_kit: Cycles on {backend}: {', '.join(d.name for d in gpus)}")
            return "GPU"
    print("blender_kit: no GPU backend found; Cycles renders on the CPU")
    return "CPU"


def _eevee_id() -> str:
    """EEVEE's engine id changed across 4.x and 5.x; take whichever this build has."""
    ids = {e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    for name in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        if name in ids:
            return name
    return "CYCLES"


def find_brand_kit(film: Path) -> Path | None:
    """research/<slug>/video/<film>/ -> research/<slug>/brand-kit/brand-kit.json."""
    for parent in [film, *film.resolve().parents]:
        hit = parent / "brand-kit" / "brand-kit.json"
        if hit.exists():
            return hit
    return None


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    h = hex_.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def palette(a: argparse.Namespace) -> dict[str, tuple[float, float, float, float]]:
    """Every named brand colour as linear RGBA, keyed by token without `--color-` (`surface-contrast`)."""
    path = Path(a.brand_kit) if a.brand_kit else find_brand_kit(Path(a.film))
    if not path or not path.exists():
        sys.exit("blender_kit: no brand-kit.json; pass --brand-kit or run the brand-kit skill first")
    kit = json.loads(path.read_text())
    out = {}
    for c in kit["colors"]["palette"]:
        if c.get("var_name"):
            out[c["var_name"].removeprefix("--color-")] = hex_to_linear(c["hex"])
    return out


def material(name: str, rgba, roughness: float = 0.5, metallic: float = 0.0, flat: bool = False):
    """A material in one brand colour.

    Lit (the default) is a Principled BSDF: light and shadow move the colour, as they should on a
    surface. `flat=True` is an unlit Emission shader at strength 1, which under view transform
    Standard renders the exact hex at every pixel: use it for a mark, a line or a signal colour
    that has to match the site. Do not add emission to a lit material to brighten it; the two sum
    and the colour drifts (a lit 0,185,0 with emission sampled back as 7,217,7).
    """
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    if flat:
        nodes.clear()
        em = nodes.new("ShaderNodeEmission")
        em.inputs["Color"].default_value = rgba
        em.inputs["Strength"].default_value = 1.0
        out = nodes.new("ShaderNodeOutputMaterial")
        links.new(em.outputs["Emission"], out.inputs["Surface"])
        return m
    b = nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgba
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Metallic"].default_value = metallic
    return m


def camera(lens_mm: float = 35.0, location=(0, -10, 0), look_at=(0, 0, 0)) -> bpy.types.Object:
    """A camera that tracks an empty named `target`, made the scene camera.

    Animate `cam` for the travel and `bpy.data.objects["target"]` for where it looks; the Track To
    constraint holds the aim on every frame, in a render and in a rig bake alike. Aiming from a
    frame-change handler does not: the handler runs before the frame's keyframes are applied.
    """
    s = bpy.context.scene
    target = bpy.data.objects.new("target", None)
    target.location = look_at
    s.collection.objects.link(target)
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    cam.data.lens = lens_mm
    cam.data.sensor_fit = "HORIZONTAL"
    s.collection.objects.link(cam)
    cam.location = location
    c = cam.constraints.new("TRACK_TO")
    c.target, c.track_axis, c.up_axis = target, "TRACK_NEGATIVE_Z", "UP_Y"
    s.camera = cam
    return cam


def key(obj, frame: int, **props) -> None:
    """Set and keyframe properties at a frame: key(cam, 0, location=(0,-10,0))."""
    for k, v in props.items():
        setattr(obj, k, v)
        obj.keyframe_insert(data_path=k, frame=frame)


def ease(obj, interpolation: str = "BEZIER", easing: str = "AUTO") -> None:
    """Set every keyframe's interpolation: BEZIER/LINEAR/CONSTANT; easing EASE_IN/EASE_OUT/EASE_IN_OUT."""
    ad = obj.animation_data
    if not ad or not ad.action:
        return
    for fc in _fcurves(ad.action):
        for kp in fc.keyframe_points:
            kp.interpolation, kp.easing = interpolation, easing


def _fcurves(action):
    """Blender 5 keeps F-curves in layered action channelbags; 4.x on the action itself."""
    if hasattr(action, "fcurves") and len(action.fcurves):
        return list(action.fcurves)
    out = []
    for layer in getattr(action, "layers", []):
        for strip in layer.strips:
            for bag in getattr(strip, "channelbags", []):
                out.extend(bag.fcurves)
    return out


def export_rig(a: argparse.Namespace, objects: list[bpy.types.Object], extra=None) -> Path:
    """Bake the scene camera and the named objects at every frame to <out>.json for Three.js.

    Coordinates convert from Blender (Z up) to Three.js (Y up): (x, y, z) -> (x, z, -y). An object's
    own axes convert too, as glTF does, so a Three.js primitive (Y up) or a glTF export of the same
    mesh stands the right way up. The camera's own axes do not: both programs aim a camera down its
    local -Z with +Y up, and converting them turns the view away. Frame `start` maps to composition
    time 0. Positions and quaternions are rounded to 5 places, enough for 4K.
    """
    from mathutils import Matrix
    s = bpy.context.scene
    basis = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    tracks = {"camera": s.camera, **{o.name: o for o in objects}}
    out = {k: {"p": [], "q": [], "s": []} for k in tracks}
    fov = []
    for f in range(a.start, a.end + 1):
        s.frame_set(f)
        for name, obj in tracks.items():
            m = basis @ obj.matrix_world
            if obj.type != "CAMERA":
                m = m @ basis.inverted()
            loc, rot, scl = m.decompose()
            out[name]["p"].append([round(v, 5) for v in loc])
            out[name]["q"].append([round(v, 5) for v in (rot.x, rot.y, rot.z, rot.w)])
            out[name]["s"].append([round(v, 5) for v in scl])
        cam = s.camera.data
        # Three.js PerspectiveCamera.fov is vertical, in degrees
        hfov = 2 * math.atan(cam.sensor_width / (2 * cam.lens))
        fov.append(round(math.degrees(2 * math.atan(math.tan(hfov / 2) * a.height / a.width)), 4))
    doc = {"fps": a.fps, "frames": a.end - a.start + 1, "width": a.width, "height": a.height,
           "source": Path(sys.argv[sys.argv.index("-P") + 1]).name if "-P" in sys.argv else None,
           "fov": fov, "tracks": out, **(extra or {})}
    path = Path(a.out).with_suffix(".json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))
    print(f"blender_kit: rig {path} ({doc['frames']} frames, {len(tracks)} tracks)")
    return path


def render_plate(a: argparse.Namespace) -> Path:
    """Render frames start..end as <out>/<frame>.png (RGBA, 8-bit, named by frame number, so 0000.png only when start is 0)."""
    s = bpy.context.scene
    folder = Path(a.out)
    folder.mkdir(parents=True, exist_ok=True)
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA" if s.render.film_transparent else "RGB"
    s.render.image_settings.color_depth = "8"
    s.render.image_settings.compression = 15
    s.render.use_file_extension = True
    if a.still is not None:
        # one frame of the shot, for approving the look; the range stays start..end because a
        # shot script keys its motion on a.start and a.end
        s.frame_set(a.still)
        s.render.filepath = str(folder.resolve() / f"{a.still:04d}.png")
        bpy.ops.render.render(write_still=True)
        print(f"blender_kit: still {folder}/{a.still:04d}.png engine {s.render.engine}")
        return folder
    s.render.filepath = str(folder.resolve()) + "/"
    bpy.ops.render.render(animation=True)
    print(f"blender_kit: plate {folder}/ frames {a.start}-{a.end} engine {s.render.engine}")
    return folder


def finish(a: argparse.Namespace, objects: list[bpy.types.Object]) -> Path:
    """Run the route the command line asked for."""
    return export_rig(a, objects) if a.route == "rig" else render_plate(a)
