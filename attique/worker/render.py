"""Rendu photoréaliste Cycles d'un projet Attique.

Usage : python worker/render.py job.json
job.json : { glb, out, width, height, samples, materials: {...}, lights: [...], camera: {...}, sun: {...}, grass, backdrop }
Dépendance unique : `pip install bpy` (Blender en module Python). CPU ou GPU.
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shaders  # noqa: E402


def P(p):
    """Repère du modèle (x, altitude, y du plan) -> Blender (Z vers le haut)."""
    return Vector((p[0], -p[2], p[1]))


def load(job):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=job["glb"])
    night = job["sun"]["elevation"] < 6
    lib = {}
    for ob in list(bpy.data.objects):
        if ob.type != "MESH":
            continue
        for slot in ob.material_slots:
            mid = slot.material.name.split(".")[0] if slot.material else ""
            spec = job["materials"].get(mid)
            if spec:
                if mid not in lib:
                    lib[mid] = shaders.make(mid, spec, night)
                slot.material = lib[mid]
    return lib


def sky(job):
    s = job["sun"]
    w = bpy.data.worlds.new("Ciel")
    bpy.context.scene.world = w
    w.use_nodes = True
    t = w.node_tree
    bg = next(n for n in t.nodes if n.type == "BACKGROUND")
    tex = t.nodes.new("ShaderNodeTexSky")
    tex.sky_type = "MULTIPLE_SCATTERING"
    tex.sun_elevation = math.radians(max(s["elevation"], -4))
    tex.sun_rotation = math.radians(s["azimuth"])
    tex.sun_intensity = s.get("disc", .5)
    tex.sun_size = math.radians(1.4)
    tex.aerosol_density = s.get("haze", 1.0)
    tex.air_density = s.get("air", 1.0)
    tex.ozone_density = s.get("ozone", 2.0)
    last = tex.outputs[0]
    if s.get("clouds", .5) > 0:
        # Voiles nuageux : bruit étiré sur la direction de vue, plus dense vers l'horizon.
        co = t.nodes.new("ShaderNodeTexCoord")
        sep = t.nodes.new("ShaderNodeSeparateXYZ")
        t.links.new(co.outputs["Generated"], sep.inputs[0])

        def m(op, a, b):
            q = t.nodes.new("ShaderNodeMath")
            q.operation = op
            for i, v in enumerate((a, b)):
                if isinstance(v, (int, float)):
                    q.inputs[i].default_value = v
                else:
                    t.links.new(v, q.inputs[i])
            return q.outputs[0]
        z = m("MAXIMUM", sep.outputs[2], .03)
        cx, cy = m("DIVIDE", sep.outputs[0], z), m("DIVIDE", sep.outputs[1], z)
        comb = t.nodes.new("ShaderNodeCombineXYZ")
        t.links.new(m("MULTIPLY", cx, .35), comb.inputs[0])
        t.links.new(cy, comb.inputs[1])
        noise = t.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = .55
        noise.inputs["Detail"].default_value = 9
        noise.inputs["Roughness"].default_value = .58
        noise.inputs["Distortion"].default_value = .5
        t.links.new(comb.outputs[0], noise.inputs["Vector"])
        mr = t.nodes.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value = .46
        mr.inputs["From Max"].default_value = .78
        mr.inputs["To Max"].default_value = s.get("clouds", .5)
        t.links.new(noise.outputs[0], mr.inputs["Value"])
        fade = m("MULTIPLY", mr.outputs[0], m("MINIMUM", m("MULTIPLY", sep.outputs[2], 9.0), 1.0))
        mix = t.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        t.links.new(fade, mix.inputs[0])
        t.links.new(last, mix.inputs[6])
        k = s.get("cloudColor", [1, 1, 1])
        mix.inputs[7].default_value = (*k, 1)
        last = mix.outputs[2]
    t.links.new(last, bg.inputs["Color"])
    bg.inputs["Strength"].default_value = s.get("strength", 1.0)


def place_trees(job):
    """Arbres livrés à l'origine (clé tree|i|matière) : posés à leur emplacement."""
    for ob in bpy.data.objects:
        if ob.name.startswith("tree|"):
            t = job["trees"][int(ob.name.split("|")[1])]
            ob.location = P((t["x"], -.12, t["y"]))


def hide(job):
    """Vue coupée : masque les couches demandées, p. ex. ["roof|", "walls|1"]."""
    for ob in bpy.data.objects:
        if any(ob.name.startswith(h) for h in job.get("hide", [])):
            ob.hide_render = True


def room_lights(job):
    for l in job.get("lights", []):
        d = bpy.data.lights.new("Pièce", "AREA")
        d.shape = "RECTANGLE"
        d.size, d.size_y = max(.3, l["w"]), max(.3, l["d"])
        d.energy = l["power"]
        d.color = tuple(l.get("color", (1, .68, .38)))
        o = bpy.data.objects.new("Pièce", d)
        o.location = P(l["pos"])
        o.visible_camera = False
        o.visible_glossy = False
        bpy.context.collection.objects.link(o)
        if l.get("up"):
            o.rotation_euler = (math.pi, 0, 0)


def lawn(job, lib):
    g = job.get("grass")
    if not g:
        return
    for ob in [o for o in bpy.data.objects if o.type == "MESH" and o.name.startswith("ground|0|grass")]:
        mat = shaders.Net("blade")
        rnd = mat.n("HairInfo").outputs["Random"]
        t = mat.n("HairInfo").outputs["Intercept"]
        c = mat.n("HueSaturation", {"Color": shaders.lin("#6E8A3C"), "Hue": mat.ramp(rnd, .475, .52), "Value": mat.math("MULTIPLY", mat.ramp(rnd, .55, 1.3), mat.ramp(t, .45, 1.25))}).outputs[0]
        a = mat.principled(c, .6, spec=.2)
        b = mat.n("BsdfTranslucent", {"Color": c}).outputs[0]
        ob.data.materials.append(mat.done(mat.n("MixShader", {0: .3, 1: a, 2: b}).outputs[0]))
        ob.modifiers.new("gazon", "PARTICLE_SYSTEM")
        ps = ob.particle_systems[0].settings
        ps.type = "HAIR"
        ps.count = int(g["count"])
        ps.hair_length = g.get("length", .05)
        ps.hair_step = 3
        ps.render_step = 2
        ps.use_advanced_hair = True
        ps.brownian_factor = .018
        ps.length_random = .6
        ps.child_type = "SIMPLE"
        ps.rendered_child_count = g.get("children", 40)
        ps.child_radius = .16
        ps.roughness_2 = .02
        ps.root_radius = .22
        ps.tip_radius = .03
        ps.radius_scale = .012
        ps.material = len(ob.data.materials)


def backdrop(job, lib):
    b = job.get("backdrop")
    if not b:
        return
    cx, cy, r0 = b["x"], -b["y"], b["radius"]
    me = bpy.data.meshes.new("loin")
    R, n = 900, 64
    ring = [(cx + math.cos(i / n * math.tau) * r, cy + math.sin(i / n * math.tau) * r, -.16 if r < 200 else 2.0) for r in (r0 * .4, 120, R) for i in range(n)]
    me.from_pydata(ring, [], [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(2) for i in range(n)])
    o = bpy.data.objects.new("loin", me)
    me.materials.append(lib.get("grass") or shaders.make("grass", {"color": "#5F7A39", "rough": 1, "texture": "grass"}, False))
    bpy.context.collection.objects.link(o)
    # Rideau d'arbres : instances des arbres du projet.
    src = {}
    for q in [q for q in bpy.data.objects if q.type == "MESH" and q.name.startswith("far|")]:
        src.setdefault(q.name.split("|")[1], []).append(q)
    rnd = random.Random(b.get("seed", 4))
    keys = list(src)
    if not keys:
        return
    for i in range(b.get("trees", 90)):
        a = rnd.random() * math.tau
        d = r0 + 6 + rnd.random() ** 1.5 * 70
        if b.get("clear") is not None:
            # Dégagement dans l'axe de prise de vue.
            da = (a - math.radians(b["clear"]) + math.pi) % math.tau - math.pi
            if abs(da) < math.radians(b.get("clearWidth", 38)) and d < b.get("clearBeyond", 1e9):
                continue
        s = .8 + rnd.random() * .7
        rot = Matrix.Rotation(rnd.random() * math.tau, 4, "Z")
        for q in src[keys[i % len(keys)]]:
            c = bpy.data.objects.new("rideau", q.data)
            c.matrix_world = Matrix.Translation((cx + math.cos(a) * d, cy + math.sin(a) * d, -.1)) @ rot @ Matrix.Scale(s, 4)
            bpy.context.collection.objects.link(c)
    for v in src.values():
        for q in v:
            q.hide_render = True


def camera(job):
    c = job["camera"]
    d = bpy.data.cameras.new("Vue")
    o = bpy.data.objects.new("Vue", d)
    bpy.context.collection.objects.link(o)
    bpy.context.scene.camera = o
    d.clip_end = 3000
    if c.get("ortho"):
        d.type = "ORTHO"
        d.ortho_scale = c["ortho"]
    else:
        d.lens = c.get("lens", 28)
    aim(o, c)
    return o


def aim(o, c):
    pos, tgt = P(c["pos"]), P(c["target"])
    o.location = pos
    v = tgt - pos
    if c.get("ortho"):
        o.rotation_euler = (0, 0, 0)
        return
    if c.get("level", True):
        # Verticales droites : visée horizontale, cadrage par décalage d'optique, comme en photographie d'architecture.
        flat = Vector((v.x, v.y, 0))
        o.rotation_euler = flat.to_track_quat("-Z", "Z").to_euler()
        o.rotation_euler = (math.pi / 2, 0, math.atan2(v.y, v.x) - math.pi / 2)
        o.data.shift_y = v.z / flat.length * o.data.lens / o.data.sensor_width
    else:
        o.rotation_euler = v.to_track_quat("-Z", "Y").to_euler()


def settings(job):
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.render.resolution_x, s.render.resolution_y = job["width"], job["height"]
    s.render.resolution_percentage = 100
    c = s.cycles
    c.samples = job["samples"] if isinstance(job.get("samples"), int) else 96
    c.use_adaptive_sampling = True
    c.adaptive_threshold = .02
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces, c.transmission_bounces = 8, 4, 4, 24, 4
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 6
    s.render.use_persistent_data = True
    if job.get("threads"):
        s.render.threads_mode = "FIXED"
        s.render.threads = job["threads"]
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = job.get("look", "AgX - Medium High Contrast")
    s.view_settings.exposure = job.get("exposure", 0)
    s.render.image_settings.file_format = "PNG"
    s.render.film_transparent = bool(job.get("transparent"))


def setup(job):
    lib = load(job)
    if job.get("trees"):
        place_trees(job)
    hide(job)
    sky(job)
    room_lights(job)
    lawn(job, lib)
    backdrop(job, lib)
    cam = camera(job)
    settings(job)
    return lib, cam


def depth(job):
    """Carte de profondeur (blanc = proche) pour la parallaxe du site."""
    n = shaders.Net("depth")
    z = n.n("CameraData").outputs["View Z Depth"]
    near, far = job["depth"]["near"], job["depth"]["far"]
    v = n.math("DIVIDE", near, n.math("MAXIMUM", z, near))
    v = n.ramp(v, 0, 1, near / far, 1)
    e = n.n("Emission", {"Color": n.n("CombineXYZ", {"X": v, "Y": v, "Z": v}).outputs[0]}).outputs[0]
    s = bpy.context.scene
    bpy.context.view_layer.material_override = n.done(e)
    s.cycles.samples, s.cycles.use_denoising = 4, False
    s.view_settings.view_transform, s.view_settings.look, s.view_settings.exposure = "Raw", "None", 0
    s.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
    s.render.resolution_percentage = 40
    s.render.filepath = os.path.abspath(job["depth"]["out"])
    bpy.ops.render.render(write_still=True)


def main():
    job = json.load(open(sys.argv[-1]))
    setup(job)
    bpy.context.scene.render.filepath = os.path.abspath(job["out"])
    bpy.ops.render.render(write_still=True)
    if job.get("depth"):
        depth(job)
    print("OK", job["out"])


if __name__ == "__main__":
    main()
