"""Film d'accueil piloté au défilement : plan, tracé lumineux, maquette, chantier, maison, visite.

Usage : python scripts/film.py job.json image[,image…] [échelle %]     (images de 0 à TOTAL - 1)
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "worker"))
import render as R  # noqa: E402
import shaders  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import film_decor as D  # noqa: E402

TOTAL, CUT = 188, 44  # la table à dessin occupe les images 0 à CUT - 1
SHIFT = CUT - 26  # le chantier et la visite sont minutés à partir de 26
job = json.load(open(sys.argv[1]))
frames = [float(x) if "." in x else int(x) for x in sys.argv[2].split(",")]  # 150.5 : image intermédiaire
trees = job["backdrop"].pop("trees")
job["backdrop"]["trees"] = 0
lib, cam = R.setup(job)
scene = bpy.context.scene
scene.render.resolution_percentage = int(sys.argv[3]) if len(sys.argv) > 3 else 100
scene.cycles.adaptive_threshold = .06
scene.cycles.transparent_max_bounces = 24
scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.glossy_bounces = 5, 3, 2


def ease(t, lo, hi):
    x = min(1, max(0, (t - lo) / (hi - lo)))
    return x * x * (3 - 2 * x)


def link(o, coll=bpy.context.collection):
    coll.objects.link(o)
    return o


def boxes(name, items, mat):
    """Un seul maillage pour une liste de barres (a, b, largeur, hauteur) en repère Blender."""
    vs, fs = [], []
    for a, b, w, h in items:
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        up = Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((1, 0, 0))
        s = d.cross(up).normalized()
        u = s.cross(d).normalized()
        k = len(vs)
        for p in (a, b):
            for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                vs.append(p + s * i * w / 2 + u * j * h / 2)
        fs += [(k, k + 1, k + 2, k + 3), (k + 7, k + 6, k + 5, k + 4)] + [(k + i, k + 4 + i, k + 4 + (i + 1) % 4, k + (i + 1) % 4) for i in range(4)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    me.materials.append(mat)
    return link(bpy.data.objects.new(name, me))


# ---------------------------------------------------------------- matières propres au film
n = shaders.Net("trace")
glow = n.n("Emission", {"Color": shaders.lin("#BFE9FF"), "Strength": 1.0})
mat_glow = n.done(n.n("AddShader", {0: glow.outputs[0], 1: n.n("BsdfTransparent").outputs[0]}).outputs[0])
n = shaders.Net("bois_brut")
g = n.noise(n.scale(n.pos(), (1.2, 1.2, 1.2)), 3, 3)
mat_timber = n.done(n.principled(n.n("MixRGB", {0: g, 1: shaders.lin("#C79A62"), 2: shaders.lin("#E8C691")}).outputs[0], .75, spec=.2))
n = shaders.Net("terre")
p = n.pos()
g = n.noise(p, .9, 8, .65)
dirt_fade = n.n("Value")
TEX = os.path.join(job["flora"], "tex")
soil = n.n("TexImage", {"Vector": n.scale(p, (.31, .31, .31))}, image=bpy.data.images.load(os.path.join(TEX, "dirt_color.jpg"))).outputs[0]
soil2 = n.n("TexImage", {"Vector": n.scale(p, (.083, .083, .083))}, image=bpy.data.images.load(os.path.join(TEX, "dirt_color.jpg"))).outputs[0]
c = n.tint(n.n("MixRGB", {0: .45, 1: soil, 2: soil2}).outputs[0], n.ramp(g, .9, 1.8))
pr = n.principled(c, .95, spec=.1)
bump = n.n("Bump", {"Height": n.math("ADD", n.noise(p, 2.2, 9, .7), n.math("MULTIPLY", soil, .8)), "Strength": 1.0, "Distance": .14}).outputs[0]
node = pr.node
n.set(node.inputs["Normal"], bump)
sep = n.n("SeparateXYZ", {0: p})
rx = n.math("DIVIDE", n.math("SUBTRACT", sep.outputs[0], 8.4), 17.0)
ry = n.math("DIVIDE", n.math("ADD", sep.outputs[1], 8.0), 15.0)
dist = n.math("ADD", n.math("POWER", n.math("ABSOLUTE", rx), 2.6), n.math("POWER", n.math("ABSOLUTE", ry), 2.6))
edge = n.math("ADD", n.math("ADD", dist, n.math("MULTIPLY", g, .7)), dirt_fade.outputs[0])
mat_dirt = n.done(n.n("MixShader", {0: n.ramp(edge, 0, 1, 1.12, 1.25), 1: pr, 2: n.n("BsdfTransparent").outputs[0]}).outputs[0])

# ---------------------------------------------------------------- chantier
wire, frame_groups = [], []
for li, l in enumerate(job["levels"]):
    z0, h = l["z"], l["h"]
    lines = []
    for wi, w in enumerate(l["walls"]):
        a, b = Vector((w["a"][0], -w["a"][1], 0)), Vector((w["b"][0], -w["b"][1], 0))
        L = (b - a).length
        d = (b - a) / L
        P = lambda s, z: tuple(a + d * s + Vector((0, 0, z0 + z)))  # noqa: E731
        ops = [(o["at"] - o["w"] / 2, o["at"] + o["w"] / 2, o["s"], o["s"] + o["h"]) for o in w["openings"]]
        k = .045 if w["t"] > .2 else .025
        lines += [(P(0, 0), P(L, 0), k, k), (P(0, h), P(L, h), k, k), (P(0, 0), P(0, h), k, k), (P(L, 0), P(L, h), k, k)]
        for s0, s1, z1, z2 in ops:
            q = k * .7
            lines += [(P(s0, z1), P(s0, z2), q, q), (P(s1, z1), P(s1, z2), q, q), (P(s0, z2), P(s1, z2), q, q), (P(s0, z1), P(s1, z1), q, q)]
        t = .15 if w["t"] > .2 else .09
        bars = [(P(0, .03), P(L, .03), t, .06), (P(0, h - .03), P(L, h - .03), t, .06), (P(0, h - .1), P(L, h - .1), t, .06)]
        xs = [.11] + [i * .55 for i in range(1, int(L / .55) + 1) if i * .55 < L - .2] + [L - .11] + [x for o in ops for x in (o[0] - .04, o[1] + .04)]
        for x in xs:
            inside = next((o for o in ops if o[0] < x < o[1]), None)
            if inside:
                if inside[2] > .3:
                    bars.append((P(x, .06), P(x, inside[2]), t, .055))
                bars.append((P(x, inside[3] + .2), P(x, h - .13), t, .055))
            else:
                bars.append((P(x, .06), P(x, h - .13), t, .055))
        for s0, s1, z1, z2 in ops:
            bars.append((P(s0 - .06, z2 + .1), P(s1 + .06, z2 + .1), t, .2))
            if z1 > .3:
                bars.append((P(s0, z1), P(s1, z1), t, .06))
        frame_groups.append((li, wi, z0, boxes(f"ossature|{li}|{wi}", bars, mat_timber)))
    wire.append((z0, boxes(f"trace|{li}", lines, mat_glow)))
T = job["levels"][1]
roof = [(3.5, 1.1), (15.5, 1.1), (15.5, -7.9), (3.5, -7.9)]
wire.append((T["z"] + T["h"], boxes("trace|toit", [((*roof[i], z), (*roof[(i + 1) % 4], z), .045, .045) for z in (T["z"] + T["h"] + .1, T["z"] + T["h"] + .38) for i in range(4)], mat_glow)))
# Solivage : planchers de l'étage et de la toiture.
joists = []
for z, x0, x1, y0, y1 in ((2.93, .1, 16.9, -8.9, -.1), (T["z"] + T["h"] + .1, 4.1, 14.9, -7.3, .5)):
    items = [((x0 + i * .5, y0, z), (x0 + i * .5, y1, z), .06, .2) for i in range(int((x1 - x0) / .5) + 1)]
    joists.append(boxes("solives", items, mat_timber))
me = bpy.data.meshes.new("terre")
me.from_pydata([(-22, 22, -.075), (40, 22, -.075), (40, -38, -.075), (-22, -38, -.075)], [], [(3, 2, 1, 0)])
me.materials.append(mat_dirt)
dirt = link(bpy.data.objects.new("terre", me))
slab = boxes("dalle", [((-.2, -4.5, -.06), (17.2, -4.5, -.06), 9.4, .2)], lib.get("concrete") or mat_dirt)

# ---------------------------------------------------------------- table à dessin (à l'échelle de la maison)
studio = []
n = shaders.Net("table")
v = n.scale(n.pos(), (.012, .16, 1))
g = n.noise(v, 9, 9, .62)
c = n.n("MixRGB", {0: n.ramp(g, 0, 1, .36, .66), 1: shaders.lin("#3B2113"), 2: shaders.lin("#7E4F2C")}).outputs[0]
mat_table = n.done(n.principled(c, .42, spec=.4))
me = bpy.data.meshes.new("table")
me.from_pydata([(-160, 160, -.5), (180, 160, -.5), (180, -130, -.5), (-160, -130, -.5)], [], [(3, 2, 1, 0)])
me.materials.append(mat_table)
studio.append(link(bpy.data.objects.new("table", me)))
bp = job["blueprint"]
x0, y0, w = bp["x"], bp["y"], bp["w"]
# La feuille, à peine gondolée, bordée d'une marge.
N = 48
me = bpy.data.meshes.new("feuille")
pt = lambda i, j: (x0 - 4 + (w + 8) * i / N, -(y0 + w + 1 - (w + 2) * j / N), -.33 + .22 * max(0, abs(i / N - .5) * 2 - .82) ** 1.3 * 9)  # noqa: E731
me.from_pydata([pt(i, j) for j in range(N + 1) for i in range(N + 1)], [], [(j * (N + 1) + i, j * (N + 1) + i + 1, (j + 1) * (N + 1) + i + 1, (j + 1) * (N + 1) + i) for j in range(N) for i in range(N)])
uv = me.uv_layers.new()
for lp in me.loops:
    x, y, _ = me.vertices[lp.vertex_index].co
    uv.data[lp.index].uv = ((x - x0) / w, (y + y0 + w) / w)
n = shaders.Net("feuille")
tex = n.n("TexImage", {"Vector": n.uv}, image=bpy.data.images.load(bp["image"]), extension="CLIP")
col = n.n("MixRGB", {0: tex.outputs[1], 1: shaders.lin("#0B3D66"), 2: tex.outputs[0]}).outputs[0]
sheet_glow = n.n("Emission", {"Color": tex.outputs[0], "Strength": .5})
mat_sheet = n.done(n.n("AddShader", {0: n.principled(col, .8, spec=.1), 1: sheet_glow.outputs[0]}).outputs[0])
me.materials.append(mat_sheet)
studio.append(link(bpy.data.objects.new("feuille", me)))
n = shaders.Net("laiton")
mat_brass = n.done(n.principled(shaders.lin("#C9A15A"), .28, spec=.5, metal=1.0) if "metal" in n.principled.__code__.co_varnames else n.principled(shaders.lin("#C9A15A"), .3))
n = shaders.Net("crayon")
mat_pencil = n.done(n.principled(shaders.lin("#1C1A18"), .35))
studio.append(boxes("regle", [((-7, -24.6, .1), (27, -25.8, .1), 2.6, .5)], mat_brass))
studio.append(boxes("crayon", [((25.5, -2, .1), (31, -19, .1), .75, .75)], mat_pencil))
for loc, size, power, color in (((2, 16, 30), 9, 30000, (1, .62, .3)), ((34, -30, 26), 16, 5000, (.45, .65, 1))):
    ld = bpy.data.lights.new("Lampe", "AREA")
    ld.size, ld.energy, ld.color = size, power, color
    lo = bpy.data.objects.new("Lampe", ld)
    lo.location = loc
    lo.rotation_euler = (Vector((8, -5, 0)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    studio.append(link(lo))

# ---------------------------------------------------------------- végétation, mobilier, maquette
for o in [o for o in bpy.data.objects if o.name.startswith(("tree|", "far|"))]:
    bpy.data.objects.remove(o)
flora = D.Flora(job["flora"])
D.forest(flora, job["backdrop"])
for x, y, key, h, a in ((-6.5, 5, "oak1", 10, 0), (21.5, 12.5, "aspen1", 8, 1), (23.5, 9, "aspen2", 9.5, 2), (-5, -6.5, "ash2", 11, 3), (20.5, -5, "oak2", 11, 4), (12.5, -9, "ash1", 9.5, 5), (3, -10, "pine1", 13, 6), (26, -2, "pine2", 16, 7)):
    flora.plant("rideau", key, h, (x, -y, -.12), a)
D.furnish(flora, job["out"] + "_tmp" if os.makedirs(job["out"] + "_tmp", exist_ok=True) is None else "")
clay, clay_trees = D.maquette(flora, [(-5.5, -7, "oak1", 6), (-4.5, 3, "ash1", 7), (20, -11, "aspen1", 6), (21.5, -4, "ash2", 7.5), (12.5, 6, "oak1", 7), (4, 6.5, "pine1", 8), (18.5, -17, "ash1", 5), (-3.5, -17.5, "aspen1", 5)])
for o in [o for o in bpy.data.objects if o.name.startswith(("ground|", "loin"))]:
    m = o.material_slots[0].material if o.material_slots else None
    if m and "film" not in m:
        m["film"] = 1
        n = shaders.Net("prairie")
        p = n.pos()
        im = bpy.data.images.load(os.path.join(TEX, "grass.jpg"), check_existing=True)
        a, b = (n.n("TexImage", {"Vector": n.scale(p, (k, k, k))}, image=im).outputs[0] for k in (.37, .061))
        g = n.noise(p, .12, 5)
        c = n.n("HueSaturation", {"Color": n.n("MixRGB", {0: .5, 1: a, 2: b}).outputs[0], "Saturation": .8, "Hue": n.ramp(g, .475, .515), "Value": n.ramp(g, .75, 1.35)}).outputs[0]
        meadow = n.done(n.principled(c, .95, n.bump(n.math("ADD", a, n.noise(p, 3, 6)), .8, .08), spec=.1))
        for q in [q for q in bpy.data.objects if q.type == "MESH" and q.name.startswith(("ground|", "loin")) and q.material_slots]:
            if "blade" not in q.material_slots[0].material.name:
                q.data.materials[0] = meadow

# ---------------------------------------------------------------- brume et halo (composition)
scene.view_layers[0].use_pass_mist = True
mist = scene.world.mist_settings
mist.start, mist.depth, mist.falloff = 14, 130, "LINEAR"
grp = bpy.data.node_groups.new("Film", "CompositorNodeTree")
grp.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
rl = grp.nodes.new("CompositorNodeRLayers")
mx = grp.nodes.new("ShaderNodeMix")
mx.data_type = "RGBA"
mu = grp.nodes.new("ShaderNodeMath")
mu.operation = "MULTIPLY"
gl = grp.nodes.new("CompositorNodeGlare")
gl.inputs["Type"].default_value = "Bloom"
out = grp.nodes.new("NodeGroupOutput")
dn = grp.nodes.new("CompositorNodeDenoise")  # la passe de brume est bruitée derrière les vitrages
src = rl.outputs["Mist"]
for _ in range(2):  # points isolés derrière les vitrages et le feuillage : retirés avant le débruitage
    ds = grp.nodes.new("CompositorNodeDespeckle")
    ds.inputs["Color Threshold"].default_value, ds.inputs["Neighbor Threshold"].default_value = .004, .3
    grp.links.new(src, ds.inputs["Image"])
    src = ds.outputs[0]
grp.links.new(src, dn.inputs["Image"])
grp.links.new(dn.outputs[0], mu.inputs[0])
grp.links.new(mu.outputs[0], mx.inputs[0])
grp.links.new(rl.outputs["Image"], mx.inputs[6])
grp.links.new(mx.outputs[2], gl.inputs["Image"])
grp.links.new(gl.outputs["Image"], out.inputs[0])
scene.render.compositor_device = "CPU"
scene.compositing_node_group = grp
scene.render.use_compositing = True

# ---------------------------------------------------------------- état du décor
objs = [o for o in bpy.data.objects if o.type == "MESH"]
house = [o for o in objs if o.name.split("|")[0] in ("walls", "openings", "furniture", "slab", "floor", "roof", "site")]
nature = [o for o in objs if o.name.split("|")[0] in ("tree", "ground", "loin", "rideau") or o.name.startswith(("rideau", "loin"))]
base = {o.name: (o.location.copy(), o.scale.copy()) for o in objs}
hidden = {o.name for o in objs if o.hide_render}
rooms = [(o, o.data.energy) for o in bpy.data.objects if o.type == "LIGHT" and o.name.startswith("Pièce")]
grass = [o for o in objs if o.particle_systems]
bg = scene.world.node_tree.nodes["Background"] if "Background" in scene.world.node_tree.nodes else next(q for q in scene.world.node_tree.nodes if q.type == "BACKGROUND")

# Couche : (première image, dernière image) de son apparition.
SHOW = {"walls|0": (74, 88), "slab|1": (76, 86), "walls|1": (80, 94), "roof|2": (84, 96), "openings|0": (88, 95), "openings|1": (91, 97), "floor|0": (44, 50), "floor|1": (80, 86), "furniture|0": (93, 97), "furniture|1": (93, 97), "site|0": (88, 100)}

# Caméra : (image, position, cible, focale, exposition), repère du modèle (x, altitude, y du plan).
DESK = [(0, (-6, 8, 29), (7.6, -1.5, 6), 32, -.1), (22, (-11.5, 11.5, 27.5), (8.2, 1.6, 4.8), 31, -.2), (CUT - 1, (-13, 12.5, 27), (8.2, 2.2, 4.4), 30, .1)]
KEYS = [
    (26, (-13, 12.5, 27), (8.2, 2.2, 4.4), 30, -1.45), (46, (-14, 8.5, 25), (8.2, 2.0, 4.4), 30, -1.3), (70, (-10, 5.2, 27), (8.4, 3, 4), 30, -1.35), (100, (-2, 2.2, 27), (8.8, 3.4, 4), 28, -1.6),
    (112, (4.5, 1.75, 21), (8.0, 2.1, 4), 26, -1.6), (121, (7.4, 1.6, 12.6), (6.6, 1.5, 3), 22, -1.6), (127, (7.65, 1.55, 8.6), (3.4, 1.3, 2.6), 20, -1.1),
    (134, (5.7, 1.5, 5.6), (2.4, 1.15, 1.0), 19, -.8), (142, (3.3, 1.6, 4.75), (4.6, 1.05, -1.5), 18, -.7), (149, (1.3, 1.5, 4.1), (11, 1.15, 7.2), 18, -.55), (156, (4.2, 1.5, 4.9), (9.6, 1.1, 11.0), 19, -.9),
    (161, (4.93, 1.5, 8.2), (5.4, 1.0, 17), 20, -1.6), (169, (7.2, 1.7, 12.7), (1.5, .3, 19.5), 21, -1.7),
]


def at(f, i):
    """Interpolation cubique monotone par morceaux (Catmull-Rom non uniforme), sans dépassement au raccord."""
    ks = DESK if desk else KEYS
    j = max(0, min(len(ks) - 2, sum(1 for k in ks[1:] if k[0] <= f)))
    vec = lambda k: Vector(k[i]) if isinstance(k[i], tuple) else Vector((k[i], 0, 0))  # noqa: E731
    k0, k1 = ks[j], ks[j + 1]
    p0, p1, h = vec(k0), vec(k1), k1[0] - k0[0]
    m0 = (p1 - vec(ks[j - 1])) / (k1[0] - ks[j - 1][0]) if j else Vector()
    m1 = (vec(ks[j + 2]) - p0) / (ks[j + 2][0] - k0[0]) if j + 2 < len(ks) else Vector()
    u = (f - k0[0]) / h
    return p0 * (2 * u**3 - 3 * u**2 + 1) + m0 * h * (u**3 - 2 * u**2 + u) + p1 * (-2 * u**3 + 3 * u**2) + m1 * h * (u**3 - u**2)


for frame in [q for q in frames if not os.path.exists(os.path.join(job["out"], f"{int(q):03d}{'_5' if q % 1 else ''}.png"))]:
    desk = frame < CUT
    f = frame if desk else frame - SHIFT
    for o in studio:
        o.hide_render = not desk
    for o in nature:
        o.hide_render = desk or o.name in hidden
    bg.inputs["Strength"].default_value = 0 if desk else 1
    for o in house:
        key = "|".join(o.name.split("|")[:2])
        a, b = SHOW[key]
        k = ease(f, a, b)
        loc, sc = base[o.name]
        o.hide_render = desk or k < .01
        if key.startswith("walls") and k < 1:
            z = job["levels"][int(key[-1])]["z"]
            o.scale, o.location = (1, 1, max(k, .002)), (0, 0, z * (1 - k))
        elif key == "roof|2":
            o.scale, o.location = sc, loc + Vector((0, 0, (1 - k) * 3.5))
        else:
            o.scale, o.location = sc, loc
    # Tracé lumineux : il s'élève de la feuille, puis s'efface quand la matière arrive.
    up = ease(f, 4, 19) if desk else 1
    # La maquette prend corps dans le tracé, suit le raccord jusqu'au terrain, puis redescend dans le sol.
    for part, li, o, m in clay:
        a, b = {"site": (18, 24), "walls": (20 + li * 5, 28 + li * 5), "openings": (26 + li * 4, 32 + li * 4), "slab": (25, 30), "roof": (31, 38)}[part]
        z = job["levels"][min(li, 1)]["z"] if part != "roof" else 5.8
        if desk:
            k = ease(f, a, b)
            o.matrix_world = Matrix.Translation((0, 0, (1 - k) * 2.6)) @ m if part in ("roof", "slab") else Matrix.Translation((0, 0, z * (1 - k) - .25 * (1 - k))) @ Matrix.Diagonal((1, 1, max(k, .002), 1)) @ m
            o.hide_render = k < .01
        else:
            k = 1 - ease(f, 27, 39)
            o.matrix_world = Matrix.Translation((0, 0, -.12 * (1 - k))) @ Matrix.Diagonal((1, 1, max(k, .002), 1)) @ m
            o.hide_render = k < .02
    for i, o, m in clay_trees:
        k = ease(f, 30 + i * .9, 37 + i * .9) if desk else 0
        o.hide_render = k < .01
        o.matrix_world = m @ Matrix.Scale(max(k, .001), 4)
    glow.inputs["Strength"].default_value = (3.2 * ease(f, 3, 9) * (1 - .93 * ease(f, 26, 37))) if desk else 34 * ease(f, 26, 34) * (1 - ease(f, 50, 66))
    for z, o in wire:
        o.hide_render = (desk and f < 3) or f > 65
        o.scale, o.location = (1, 1, max(up, .003)), (0, 0, -.25 * (1 - up))
    sheet_glow.inputs["Strength"].default_value = 1.6 - .9 * ease(f, 22, 36) if desk else 0
    dirt.hide_render = desk or f > 103
    dirt_fade.outputs[0].default_value = 2.2 * ease(f, 88, 103)
    slab.hide_render = desk or f < 38 or f > 88
    slab.location.z = -.25 * (1 - ease(f, 37, 45))
    for li, wi, z0, o in frame_groups:
        s0 = (46 if li == 0 else 60) + wi * .8
        k = ease(f, s0, s0 + 7)
        o.hide_render = desk or k < .01 or f > 95
        o.scale, o.location = (1, 1, max(k, .002)), (0, 0, z0 * (1 - k))
    for i, o in enumerate(joists):
        k = ease(f, (56, 70)[i], (62, 77)[i])
        o.hide_render = desk or k < .01 or f > (84, 95)[i]
        o.location.z = (1 - k) * 2.2
    for o in grass:
        o.modifiers[0].show_render = f > 89
        o.particle_systems[0].settings.hair_length = max(.001, job["grass"]["length"] * ease(f, 90, 104))
        o.show_instancer_for_render = True
    for o, e in rooms:
        o.hide_render = f < 96
        o.data.energy = e * .5 * ease(f, 96, 108)
    inside = ease(f, 118, 128) * (1 - ease(f, 157, 164))
    mu.inputs[1].default_value = 0 if desk else .5 * (1 - inside * .75)
    mx.inputs[7].default_value = (4.4, 2.75, 1.45, 1)
    gl.inputs["Strength"].default_value = .2 if desk else .2
    gl.inputs["Threshold"].default_value = 1.0 if desk else 14.0
    gl.inputs["Size"].default_value = .55
    pos, tgt = R.P(at(f, 1)), R.P(at(f, 2))
    cam.location, cam.data.shift_y, cam.data.lens = pos, 0, at(f, 3).x
    cam.data.clip_start = .05
    cam.rotation_euler = (tgt - pos).to_track_quat("-Z", "Y").to_euler()
    cam.data.dof.use_dof = desk
    cam.data.dof.focus_distance = (R.P((8, 1, 6)) - pos).length
    cam.data.dof.aperture_fstop = .018
    scene.view_settings.exposure = at(f, 4).x
    scene.cycles.adaptive_threshold = .1 if f > 118 else .06
    scene.cycles.use_light_tree = f >= 118  # inutile dehors, où le soleil domine
    scene.cycles.seed = int(frame * 2)
    scene.cycles.samples = 24 if 128 < f < 158 else 18
    scene.render.filepath = os.path.join(job["out"], f"{int(frame):03d}{'_5' if frame % 1 else ''}.png")
    bpy.ops.render.render(write_still=True)
    print("IMAGE", frame, flush=True)
