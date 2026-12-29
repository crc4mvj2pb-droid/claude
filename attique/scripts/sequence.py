"""Séquence « du plan à la maison » : une image par étape de défilement.

Usage : python scripts/sequence.py job.json début fin total
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "worker"))
import render as R  # noqa: E402
import shaders  # noqa: E402

job = json.load(open(sys.argv[-4]))
a, b, total = int(sys.argv[-3]), int(sys.argv[-2]), int(sys.argv[-1])
lib, cam = R.setup(job)
scene = bpy.context.scene


def ease(t, lo, hi):
    x = min(1, max(0, (t - lo) / (hi - lo)))
    return x * x * (3 - 2 * x)


# Le tirage cyanotype, posé juste au-dessus du sol.
bp = job["blueprint"]
me = bpy.data.meshes.new("tirage")
x0, y0, w = bp["x"], bp["y"], bp["w"]
me.from_pydata([R.P((x, -.045, y)) for x, y in ((x0, y0 + w), (x0 + w, y0 + w), (x0 + w, y0), (x0, y0))], [], [(0, 1, 2, 3)])
uv = me.uv_layers.new()
for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
    uv.data[i].uv = c
n = shaders.Net("tirage")
tex = n.n("TexImage", {"Vector": n.uv}, image=bpy.data.images.load(bp["image"]))
emit = n.n("Emission", {"Color": tex.outputs[0], "Strength": 1.0})
clear = n.n("BsdfTransparent").outputs[0]
fade = n.n("Value")
grain = n.noise(n.pos(), .35, 5)
mask = n.ramp(n.math("ADD", grain, n.math("SUBTRACT", n.math("MULTIPLY", fade.outputs[0], 1.6), .8)), 0, 1, .5, .56)
me.materials.append(n.done(n.n("MixShader", {0: mask, 1: emit.outputs[0], 2: clear}).outputs[0]))
sheet = bpy.data.objects.new("tirage", me)
bpy.context.collection.objects.link(sheet)
paper = bpy.data.objects.new("papier", me.copy())
paper.data.materials.clear()
m2 = shaders.Net("papier")
e2 = m2.n("Emission", {"Color": shaders.lin("#143A5C"), "Strength": 1.0})
f2 = m2.n("Value")
g2 = m2.noise(m2.pos(), .35, 5)
k2 = m2.ramp(m2.math("ADD", g2, m2.math("SUBTRACT", m2.math("MULTIPLY", f2.outputs[0], 1.6), .8)), 0, 1, .5, .56)
paper.data.materials.append(m2.done(m2.n("MixShader", {0: k2, 1: e2.outputs[0], 2: m2.n("BsdfTransparent").outputs[0]}).outputs[0]))
c0 = Vector(R.P((x0 + w / 2, -.055, y0 + w / 2)))
paper.location = c0 - c0 * 12
paper.location.z = -.0025
paper.scale = (12, 12, 1)
bpy.context.collection.objects.link(paper)

objs = [o for o in bpy.data.objects if o.type == "MESH"]
base = {o.name: (o.location.copy(), o.scale.copy()) for o in objs}
lights = [(o, o.data.energy) for o in bpy.data.objects if o.type == "LIGHT"]
bg = scene.world.node_tree.nodes["Background"]
sky_strength = bg.inputs["Strength"].default_value
grass = [o for o in objs if o.particle_systems]
H = job["heights"]  # altitude de base de chaque niveau

plan = {  # couche : (début, fin)
    "walls|0": (.14, .36), "openings|0": (.30, .42), "furniture|0": (.26, .38),
    "slab|1": (.40, .46), "floor|1": (.42, .48), "walls|1": (.44, .60), "openings|1": (.54, .64), "furniture|1": (.52, .6),
    "roof|2": (.60, .70), "site|0": (.56, .70),
}
end = R.P(job["camera"]["pos"])
tgt_end = R.P(job["camera"]["target"])
tgt0 = R.P((8.4, 0, 5.2))

for f in range(a, b):
    t = f / (total - 1)
    for o in objs:
        key = "|".join(o.name.split("|")[:2])
        loc, sc = base[o.name]
        if key in plan:
            k = ease(t, *plan[key])
            z = H[min(int(key.split("|")[1]), len(H) - 1)] if key.split("|")[0] != "slab" else H[1] - .3
            if key == "roof|2":
                o.location = loc + Vector((0, 0, (1 - k) * 7))
                o.hide_render = k < .02
            elif key == "site|0":
                o.location = loc + Vector((0, 0, (1 - k) * -2.2))
                o.hide_render = k < .02
            else:
                k = max(k, .0015)
                o.scale = (1, 1, k)
                o.location = (0, 0, z * (1 - k))
                o.hide_render = k < .003
        elif o.name.startswith(("tree|", "rideau")):
            q = ease(t, .66 + (hash(o.name) % 7) * .008, .84 + (hash(o.name) % 7) * .008)
            o.scale = sc * max(q, .001)
            o.hide_render = q < .01
        elif o.name.startswith("floor|0"):
            o.hide_render = t < .2
    d = ease(t, .56, .80)
    fade.outputs[0].default_value = d
    f2.outputs[0].default_value = d
    sheet.hide_render = paper.hide_render = d > .995
    for o in grass:
        o.particle_systems[0].settings.hair_length = max(.001, job["grass"].get("length", .05) * ease(t, .62, .84))
        o.show_instancer_for_render = True
    for o, e in lights:
        o.data.energy = e * ease(t, .74, .97)
        o.hide_render = t < .7
    s = ease(t, .55, .95)
    bg.inputs["Strength"].default_value = sky_strength
    # En début de séquence, une lumière d'atelier compense le ciel de crépuscule.
    scene.view_settings.exposure = job["exposure"]
    emit.inputs["Strength"].default_value = e2.inputs["Strength"].default_value = bp["strength"]

    # Caméra : de la verticale du plan au point de vue du jardin.
    k = ease(t, .08, .92)
    tgt = tgt0.lerp(tgt_end, ease(t, .1, .9))
    v = end - tgt_end
    r1, el1, az1 = v.length, math.asin(v.z / v.length), math.atan2(v.y, v.x)
    r, el, az = 31 + (r1 - 31) * k, math.radians(89.9) + (el1 - math.radians(89.9)) * k, -math.pi / 2 + (az1 + math.pi / 2) * k - math.sin(k * math.pi) * .35
    p = tgt + Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el))) * r
    cam.location = p
    cam.data.shift_y = 0
    cam.data.lens = 34 + (job["camera"]["lens"] - 34) * k
    cam.rotation_euler = (tgt - p).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(job["out"], f"{f:03d}.png")
    bpy.ops.render.render(write_still=True)
print("OK")
