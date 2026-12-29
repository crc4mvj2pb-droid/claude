"""Photographies de la galerie : python scripts/stills.py job.json <dossier flora> [échelle %]. Même végétation et même lumière que le film."""
import json
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "worker")]
import render as R  # noqa: E402
import shaders  # noqa: E402
import film_decor as D  # noqa: E402

job = json.load(open(sys.argv[1]))
job["backdrop"]["trees"] = 0
R.setup(job)
scene = bpy.context.scene
scene.render.resolution_percentage = int(sys.argv[3]) if len(sys.argv) > 3 else 100
scene.cycles.transparent_max_bounces = 24
for o in [o for o in bpy.data.objects if o.name.startswith(("tree|", "far|"))]:
    bpy.data.objects.remove(o)
fl = D.Flora(sys.argv[2])
D.forest(fl, job["backdrop"], -math.radians(job["sun"]["azimuth"] - 90))
for i, t in enumerate(job["trees"]):
    key = {"round": ("oak1", "ash1")[i % 2], "birch": "aspen1", "pine": "pine1"}[t["kind"]]
    fl.plant("rideau", key, t["h"] * 1.12, (t["x"], -t["y"], -.12), i * 1.9)
n = shaders.Net("prairie")
p = n.pos()
im = bpy.data.images.load(os.path.join(sys.argv[2], "tex", "grass.jpg"))
a, b = (n.n("TexImage", {"Vector": n.scale(p, (k, k, k))}, image=im).outputs[0] for k in (.37, .061))
g = n.noise(p, .12, 5)
c = n.n("HueSaturation", {"Color": n.n("MixRGB", {0: .5, 1: a, 2: b}).outputs[0], "Saturation": .8, "Hue": n.ramp(g, .475, .515), "Value": n.ramp(g, .75, 1.35)}).outputs[0]
mat = n.done(n.principled(c, .95, n.bump(n.math("ADD", a, n.noise(p, 3, 6)), .8, .08), spec=.1))
for o in bpy.data.objects:
    if o.type == "MESH" and (o.name.startswith("loin") or o.name.startswith("ground|0|grass")) and o.data.materials:
        o.data.materials[0] = mat
scene.render.filepath = job["out"]
bpy.ops.render.render(write_still=True)
print("OK", job["out"])
