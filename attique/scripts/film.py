"""Film d'accueil piloté au défilement, en un seul plan : plan, tracé lumineux, maquette, terrain, chantier, maison, visite.

Usage : python scripts/film.py job.json image[,image…] [échelle %] [geo]     (images de 0 à TOTAL - 1)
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
import film_photo as Ph  # noqa: E402

SHIFT = 18  # décalage entre l'horloge « t » et celle des étapes d'après chantier
job = json.load(open(sys.argv[1]))


def ease(t, lo, hi):
    x = min(1, max(0, (t - lo) / (hi - lo)))
    return x * x * (3 - 2 * x)


# L'horloge du film : combien de temps « t » passe à chaque image. On ralentit en franchissant la baie, puis on marche.
CLOCK, _t = [], 0.0
while _t < 217:
    CLOCK.append(_t)
    _t += 1.6 - .15 * ease(_t, 38, 46) - .55 * ease(_t, 126, 142) + .45 * ease(_t, 183, 192) - .5 * ease(_t, 208, 217)
if sys.argv[2] == "total":
    print("TOTAL", len(CLOCK))
    sys.exit()
frames = [float(x) if "." in x else int(x) for x in sys.argv[2].split(",")]  # 12.25 : entre deux images
GEO = len(sys.argv) > 4 and sys.argv[4] == "geo"  # seulement la profondeur exacte, pour film-tween.py
name = lambda q: f"{int(q):03d}" + (f"_{round(q % 1 * 100):02d}" if q % 1 else "")  # noqa: E731
clock = lambda q: CLOCK[int(q)] + (CLOCK[min(int(q) + 1, len(CLOCK) - 1)] - CLOCK[int(q)]) * (q % 1)  # noqa: E731
trees = job["backdrop"].pop("trees")
job["backdrop"]["trees"] = 0
lib, cam = R.setup(job)
scene = bpy.context.scene
Ph.dress(job["photo"])
soleil = Ph.sky(scene.world, job["photo"])
scene.render.use_persistent_data = True
scene.render.resolution_percentage = int(sys.argv[3]) if len(sys.argv) > 3 else 100
scene.cycles.adaptive_threshold = .06
scene.cycles.transparent_max_bounces = 24
scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.glossy_bounces = 5, 2, 2
for m in bpy.data.materials:  # les petites sources se voient mais n'éclairent pas : les plafonniers portent la lumière
    if m.name.startswith(("cy_opale", "cy_ampoule", "cy_trace")):
        m.cycles.emission_sampling = "NONE"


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
TEX = os.path.join(job["flora"], "tex")
n = Ph.Photo("terre")
p = n.pos()
g = n.noise(p, .9, 8, .65)
dirt_fade = n.n("Value")
c, h = Ph.soil(n)
pr = n.principled(c, .95, n.n("Bump", {"Height": h, "Strength": 1.0, "Distance": .16}).outputs[0], spec=.12)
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
D.forest(flora, job["backdrop"], glade=18)  # la caméra tourne dans la clairière
plinth = []  # plinthes : une par face intérieure, interrompues aux portes
for w in job["levels"][0]["walls"]:
    a, b = Vector((w["a"][0], -w["a"][1], .04)), Vector((w["b"][0], -w["b"][1], .04))
    L, d = (b - a).length, (b - a).normalized()
    side = Vector((-d.y, d.x, 0))
    gaps = sorted((o["at"] - o["w"] / 2, o["at"] + o["w"] / 2) for o in w["openings"] if o["s"] < .1)
    cuts = [.16] + [x for g_ in gaps for x in g_] + [L - .16]
    for sg in (-1, 1):
        off = side * sg * (w["t"] / 2 + .007)
        m_ = a + d * L / 2 + off
        if .1 < m_.x < 16.9 and -8.9 < m_.y < -.1:
            plinth += [(a + d * u + off, a + d * v + off, .014, .08) for u, v in zip(cuts[::2], cuts[1::2]) if v - u > .05]
boxes("furniture|0|plinthe", plinth, lib["joinery-white"])
D.furnish(flora, job["out"] + "_tmp" if os.makedirs(job["out"] + "_tmp", exist_ok=True) is None else "")
clay, clay_trees = D.maquette(flora, [(-5.5, -7, "oak1", 6), (-4.5, 3, "ash1", 7), (20, -11, "aspen1", 6), (21.5, -4, "ash2", 7.5), (12.5, 6, "oak1", 7), (4, 6.5, "pine1", 8), (18.5, -17, "ash1", 5), (-3.5, -17.5, "aspen1", 5)])
for o in [o for o in bpy.data.objects if o.name.startswith(("ground|", "loin"))]:
    m = o.material_slots[0].material if o.material_slots else None
    if m and "film" not in m:
        m["film"] = 1
        meadow = Ph.meadow(Ph.Photo("prairie"))
        for q in [q for q in bpy.data.objects if q.type == "MESH" and q.name.startswith(("ground|", "loin")) and q.material_slots]:
            if "blade" not in q.material_slots[0].material.name:
                q.data.materials[0] = meadow

# ---------------------------------------------------------------- brume et halo (composition)
scene.view_layers[0].use_pass_mist = True
mist = scene.world.mist_settings
mist.start, mist.depth, mist.falloff = 26, 230, "LINEAR"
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
# Profondeur de chaque image : film-tween.py en tire les vues intermédiaires exactes.
scene.view_layers[0].use_pass_z = True
zo = grp.nodes.new("CompositorNodeOutputFile")
zo.format.media_type, zo.format.file_format, zo.format.color_depth = "IMAGE", "OPEN_EXR", "32"
zo.file_output_items.new("FLOAT", "z")
zo.directory = os.path.join(job["out"], "z")
os.makedirs(zo.directory, exist_ok=True)
grp.links.new(rl.outputs["Depth"], zo.inputs[0])
scene.render.compositor_device = "CPU"
if GEO:  # un rayon par pixel ; les vitrages s'effacent, les fils lumineux deviennent pleins
    zo.directory = os.path.join(job["out"], "geo")
    os.makedirs(zo.directory, exist_ok=True)
    zo.format.color_depth, zo.format.exr_codec = "16", "ZIP"
    for m in {q.material for o in bpy.data.objects if o.type == "MESH" for q in o.material_slots if q.material}:
        if m.name.startswith(("cy_glass", "cy_water")):
            t = m.node_tree
            tr = t.nodes.new("ShaderNodeBsdfTransparent" if "glass" in m.name else "ShaderNodeEmission")
            t.links.new(tr.outputs[0], next(q for q in t.nodes if q.type == "OUTPUT_MATERIAL").inputs["Surface"])
    t = mat_glow.node_tree
    t.links.new(t.nodes.new("ShaderNodeEmission").outputs[0], next(q for q in t.nodes if q.type == "OUTPUT_MATERIAL").inputs["Surface"])
    scene.cycles.use_denoising, scene.cycles.use_adaptive_sampling, scene.cycles.max_bounces, scene.cycles.filter_width = False, False, 0, .01
    grp.links.remove(out.inputs[0].links[0])
    grp.links.new(rl.outputs["Image"], out.inputs[0])
scene.compositing_node_group = grp
scene.render.use_compositing = True

# ---------------------------------------------------------------- état du décor
objs = [o for o in bpy.data.objects if o.type == "MESH"]
house = [o for o in objs if o.name.split("|")[0] in ("walls", "openings", "furniture", "slab", "floor", "roof", "site")]
nature = [o for o in objs if o.name.split("|")[0] in ("tree", "ground", "loin", "rideau") or o.name.startswith(("rideau", "loin"))]
base = {o.name: (o.location.copy(), o.scale.copy()) for o in objs}
hidden = {o.name for o in objs if o.hide_render}
for o in nature:  # herbes et rideau d'arbres : vus et portant ombre, sans renvoyer de lumière diffuse
    if o.name.startswith("rideau"):
        o.visible_diffuse = False
bpy.context.view_layer.update()
far = {o.name: math.hypot(o.matrix_world.translation.x - 8.5, o.matrix_world.translation.y + 6) for o in nature}
lamps = {o.name: o.data.energy for o in studio if o.type == "LIGHT"}
rooms = [(o, o.data.energy) for o in bpy.data.objects if o.type == "LIGHT" and o.name.startswith("Pièce")]
pool = [o for o in bpy.data.objects if o.type == "LIGHT" and o.name.startswith("Bassin")]
grass = [o for o in objs if o.particle_systems]
bg = scene.world.node_tree.nodes["Background"] if "Background" in scene.world.node_tree.nodes else next(q for q in scene.world.node_tree.nodes if q.type == "BACKGROUND")

# ---------------------------------------------------------------- construction progressive
# Chaque objet porte ses limites (repère monde) : visible sous « cz », à gauche de « cx », à droite de « ex ».
# Elles voyagent dans sa couleur (décalées de 100) : c'est relu d'une image à l'autre sans recharger la scène.
def bound(names):
    for m in {q.material for o in objs if o.name.split("|")[0] in names for q in o.material_slots if q.material}:
        t = m.node_tree
        out = next(q for q in t.nodes if q.type == "OUTPUT_MATERIAL" and q.is_active_output)
        old = out.inputs["Surface"].links[0].from_socket
        new = lambda k, op=None: (q := t.nodes.new("ShaderNode" + k), op and setattr(q, "operation", op))[0]  # noqa: E731
        sep = new("SeparateXYZ")
        t.links.new(new("NewGeometry").outputs["Position"], sep.inputs[0])
        d = None
        info, rgb = new("ObjectInfo"), new("SeparateColor")
        t.links.new(info.outputs["Color"], rgb.inputs[0])
        for i, axis, sign in ((0, 2, 1), (1, 0, 1), (2, 0, -1)):
            a = new("Math", "SUBTRACT")
            a.inputs[1].default_value = 100
            t.links.new(rgb.outputs[i], a.inputs[0])
            q = new("Math", "SUBTRACT")
            t.links.new(a.outputs[0] if sign > 0 else sep.outputs[axis], q.inputs[0])
            t.links.new(sep.outputs[axis] if sign > 0 else a.outputs[0], q.inputs[1])
            if d:
                e = new("Math", "MINIMUM")
                t.links.new(d, e.inputs[0])
                t.links.new(q.outputs[0], e.inputs[1])
                q = e
            d = q.outputs[0]
        edge, solid = new("Math", "LESS_THAN"), new("Math", "GREATER_THAN")
        edge.inputs[1].default_value, solid.inputs[1].default_value = .05, 0
        em, a, b = new("Emission"), new("MixShader"), new("MixShader")
        em.inputs[0].default_value = (*shaders.lin("#FFD9A6")[:3], 1)
        em.inputs[1].default_value = 7
        for x, y in ((d, edge.inputs[0]), (d, solid.inputs[0]), (edge.outputs[0], a.inputs[0]), (old, a.inputs[1]), (em.outputs[0], a.inputs[2]), (solid.outputs[0], b.inputs[0]), (new("BsdfTransparent").outputs[0], b.inputs[1]), (a.outputs[0], b.inputs[2]), (b.outputs[0], out.inputs["Surface"])):
            t.links.new(x, y)


# Les plantes du jardin poussent du sol au passage du front : découpées, leurs feuilles superposées épuiseraient les rebonds transparents.
PLANTS = {q.material for o in nature for q in o.material_slots if q.material}
PLANTS |= {m for m in bpy.data.materials if m.name.split(".")[0] in ("A set", "dark green", "green", "leef", "texture 2", "texture3", "white")}
HOUSE = ("walls", "openings", "furniture", "slab", "floor", "roof", "site")
building = clock(min(frames)) < 107
if building:
    bound((*HOUSE, "maquette", "ossature", "solives", "dalle"))


def put(o, attr, v):
    """N'écrit que ce qui change : le reste de la scène demeure en mémoire d'une image à l'autre."""
    old = getattr(o, attr)
    if isinstance(v, Matrix):
        same = all(abs(x - y) < 1e-6 for p_, q_ in zip(old, v) for x, y in zip(p_, q_))
    else:
        same = all(abs(x - y) < 1e-6 for x, y in zip(old, v)) if hasattr(v, "__len__") else old == v
    if not same:
        setattr(o, attr, v)


def limit(o, **k):
    put(o, "color", tuple({"cz": 99.0, "cx": 99.0, "ex": -99.0, **k}[a] + 100 for a in ("cz", "cx", "ex")) + (1.0,))


if building:
    for o in objs:  # le feuillage du jardin et celui de la forêt partagent leurs matières
        limit(o)
span = {}
for o in house:
    q = [o.matrix_world @ Vector(c) for c in o.bound_box]
    span[o.name] = {"cx": min(v.x for v in q), "cz": min(v.z for v in q)}

garden = {o.name for o in house if o.name.startswith("site|") and any(q.material in PLANTS for q in o.material_slots)}

# Couche : axe, première et dernière image, bornes parcourues.
SHOW = {"floor|0": ("cx", 70, 80, -1, 18), "walls|0": ("cz", 74, 87, -.2, 3.4), "openings|0": ("cz", 82, 91, -.1, 2.9), "furniture|0": ("cz", 84, 94, -.1, 3.3),
        "slab|1": ("cx", 83, 94, -2, 19), "floor|1": ("cx", 84, 94, -1, 18), "walls|1": ("cz", 86, 97, 2.8, 6.6), "openings|1": ("cz", 92, 99, 2.9, 6.2), "furniture|1": ("cz", 93, 100, 2.9, 6),
        "roof|2": ("cx", 92, 104, 2, 17.5), "site|0": ("cx", 88, 106, -9, 26)}

# Le terrain gagne depuis la maison : la terre, le pré puis chaque arbre apparaissent au passage du front.
HEART = Vector((8.5, -6, 0))
fronts = []
for m in {q.material for o in objs if o.name.split("|")[0] in ("terre", "ground", "loin") for q in o.material_slots if q.material}:
    t = m.node_tree
    out = next(q for q in t.nodes if q.type == "OUTPUT_MATERIAL" and q.is_active_output)
    old = out.inputs["Surface"].links[0].from_socket
    geo, dst, no, ad, val = (t.nodes.new("ShaderNode" + k) for k in ("NewGeometry", "VectorMath", "TexNoise", "Math", "Value"))
    dst.operation, dst.inputs[1].default_value = "DISTANCE", HEART
    no.inputs["Scale"].default_value, no.inputs["Detail"].default_value = .22, 6
    ad.operation, ad.inputs[1].default_value = "MULTIPLY_ADD", 9
    df, solid, rim = (t.nodes.new("ShaderNodeMath") for _ in range(3))
    df.operation, solid.operation, rim.operation = "SUBTRACT", "GREATER_THAN", "LESS_THAN"
    solid.inputs[1].default_value, rim.inputs[1].default_value = 0, .35
    em, a, b, tr = (t.nodes.new("ShaderNode" + k) for k in ("Emission", "MixShader", "MixShader", "BsdfTransparent"))
    em.inputs[0].default_value = (*shaders.lin("#FFD9A6")[:3], 1)
    for x, y in ((geo.outputs["Position"], dst.inputs[0]), (geo.outputs["Position"], no.inputs["Vector"]), (no.outputs[0], ad.inputs[0]), (dst.outputs["Value"], ad.inputs[2]), (val.outputs[0], df.inputs[0]), (ad.outputs[0], df.inputs[1]), (df.outputs[0], solid.inputs[0]), (df.outputs[0], rim.inputs[0]),
                 (rim.outputs[0], a.inputs[0]), (old, a.inputs[1]), (em.outputs[0], a.inputs[2]), (solid.outputs[0], b.inputs[0]), (tr.outputs[0], b.inputs[1]), (a.outputs[0], b.inputs[2]), (b.outputs[0], out.inputs["Surface"])):
        t.links.new(x, y)
    fronts.append((val, em))


# ---------------------------------------------------------------- baies coulissantes
def sliding(x0, x1, dx, side):
    """Rend mobile un vantail de la baie du séjour ; `side` : bord du vitrage fixe à reculer (0 : gauche, 1 : droite)."""
    lib_o = {o.name.split("|")[2].split(".")[0]: o for o in house if o.name.startswith("openings|0|")}
    glass = lib_o["glass"]
    old, new_x = (x0, x1) if side == 0 else (x1, x0)
    for v in glass.data.vertices:
        w = glass.matrix_world @ v.co
        if abs(w.x - old) < .02 and abs(w.y + 8.98) < .03:
            w.x = new_x
            v.co = glass.matrix_world.inverted() @ w
    y, a, b = -8.9, x0 - .02, x1 + .03
    fr = boxes("vantail|cadre", [((a, y, .06), (b, y, .06), .05, .06), ((a, y, 2.28), (b, y, 2.28), .05, .06), ((a + .025, y, .04), (a + .025, y, 2.3), .05, .05), ((b - .025, y, .04), (b - .025, y, 2.3), .05, .05)], lib_o["joinery-black"].material_slots[0].material)
    gl_ = boxes("vantail|verre", [((a + .05, y, 1.17), (b - .05, y, 1.17), .012, 2.18)], glass.material_slots[0].material)
    return [(fr, dx), (gl_, dx)]


leaves = [(sliding(6.85, 8.53, 1.68, 0), 112, 119), (sliding(4.165, 5.65, -1.5, 1), 143, 152)]
for q in [o for l in leaves for o, _ in l[0]]:
    base[q.name] = (q.location.copy(), q.scale.copy())

# Caméra : (t, position, cible, focale, exposition), repère du modèle (x, altitude, y du plan). Une seule trajectoire, sans coupe :
# la table, un tour complet de la maison pendant le chantier, l'entrée par la baie, la visite, la terrasse, puis un recul au-dessus du bassin.
KEYS = [(0, (-6, 8, 29), (7.6, -1.5, 6), 32, 0), (22, (-11.5, 11.5, 27.5), (8.2, 1.6, 4.8), 31, 0)]
RING = [(0, 31.1, 12.5), (.2, 28, 10.5), (.45, 24.5, 7.5), (.65, 24, 6), (.82, 23.5, 4), (1, 22, 2.3)]  # avancement, rayon, altitude
for i in range(13):
    u = i / 12
    q = u - .35 * math.sin(math.tau * u) / math.tau  # départ et arrivée plus lents
    a = math.radians(133.7 + 288 * q)
    j = max(0, min(len(RING) - 2, sum(1 for k in RING[1:] if k[0] <= u)))
    e = ease(u, RING[j][0], RING[j + 1][0])
    rad, alt = (RING[j][k] + (RING[j + 1][k] - RING[j][k]) * e for k in (1, 2))
    KEYS.append((43 + 75 * u, (8.5 + math.cos(a) * rad, alt, 4.5 + math.sin(a) * rad), (8.2 + .3 * u, 2.2 + 1.0 * u, 4.4), 30 - 2 * u, -1.45 - .12 * u))
KEYS += [
    (130, (10.6, 1.8, 19.6), (7.6, 2.1, 4), 25, -1.6), (139, (8.1, 1.6, 12.6), (6.4, 1.5, 3), 22, -1.6), (145, (7.65, 1.55, 8.6), (3.4, 1.3, 2.6), 20, -1.1),
    (152, (5.7, 1.5, 5.6), (2.4, 1.15, 1.0), 19, -.8), (160, (3.3, 1.6, 4.75), (4.6, 1.05, -1.5), 18, -.7), (167, (1.3, 1.5, 4.1), (11, 1.15, 7.2), 18, -.55), (174, (4.2, 1.5, 4.9), (9.6, 1.1, 11.0), 19, -.9),
    (179, (4.85, 1.5, 8.2), (4.3, 1.0, 17), 20, -1.45), (187, (4.7, 1.8, 13.0), (-1.5, .9, 21), 21, -1.6), (194, (9.4, 2.4, 18.6), (0, 1.6, 14), 22, -1.6),
    (201, (12.2, 3.6, 24.5), (5, 2.4, 6), 24, -1.6), (209, (8, 5.2, 28), (6, 2.9, 4), 26, -1.55), (218, (1.5, 6.4, 30.5), (3.6, 3, 4.2), 28, -1.5),
]


def at(f, i):
    """Interpolation cubique monotone par morceaux (Catmull-Rom non uniforme), sans dépassement au raccord."""
    ks = KEYS
    j = max(0, min(len(ks) - 2, sum(1 for k in ks[1:] if k[0] <= f)))
    vec = lambda k: Vector(k[i]) if isinstance(k[i], tuple) else Vector((k[i], 0, 0))  # noqa: E731
    k0, k1 = ks[j], ks[j + 1]
    p0, p1, h = vec(k0), vec(k1), k1[0] - k0[0]
    m0 = (p1 - vec(ks[j - 1])) / (k1[0] - ks[j - 1][0]) if j else Vector()
    m1 = (vec(ks[j + 2]) - p0) / (ks[j + 2][0] - k0[0]) if j + 2 < len(ks) else Vector()
    u = (f - k0[0]) / h
    return p0 * (2 * u**3 - 3 * u**2 + 1) + m0 * h * (u**3 - 2 * u**2 + u) + p1 * (-2 * u**3 + 3 * u**2) + m1 * h * (u**3 - u**2)


for frame in [q for q in frames if not os.path.exists(os.path.join(job["out"], f"geo/{name(q)}_z.exr" if GEO else f"{name(q)}.png"))]:
    t = clock(frame)
    f = t - SHIFT
    day = ease(t, 41, 60)  # du bureau à la lumière du soir
    front = 5 + 245 * max(0, (t - 42) / 22) ** 2.2 if t > 42 else 0
    expo = at(t, 4).x if t > 60 else (-.1 - .1 * ease(t, 0, 22) + .15 * ease(t, 22, 41)) * (1 - day) - 1.31 * day
    out_gain = 2 ** (-1.31 - expo) * day if t < 60 else 1.0
    for o in studio:
        put(o, "hide_render", t > 68)
        if o.type == "LIGHT":
            put(o.data, "energy", lamps[o.name] * (1 - day) * 2 ** (-.05 - expo) if t > 30 else lamps[o.name])
            put(o, "hide_render", day > .995)
        elif o.name.startswith(("regle", "crayon")):
            o.location.z = -1.2 * ease(t, 46, 53)
    bg.inputs["Strength"].default_value = Ph.SKY_GAIN * out_gain
    put(soleil.data, "energy", Ph.SUN_POWER * out_gain)
    put(soleil, "hide_render", day < .005)
    for v, em in fronts:
        v.outputs[0].default_value = front if t < 68 else 1e6
        em.inputs[1].default_value = 5 * 2 ** (-expo) * .6
    for o in nature:
        ground = o.name.startswith(("ground", "loin"))
        k = 1 if t > 70 or ground else ease(front, far[o.name], far[o.name] + 9 + far[o.name] * .35)
        put(o, "hide_render", t < 42 or k < .01 or o.name in hidden)
        if not ground:
            put(o, "scale", base[o.name][1] * max(k, .001))
    for o in house:
        ax, a, b, lo, hi = SHOW["|".join(o.name.split("|")[:2])]
        k = ease(t, a, b)
        lim = lo + (hi - lo) * k if k < 1 else 99
        put(o, "hide_render", t <= a or lim <= span[o.name][ax])
        if o.name in garden:
            put(o, "scale", base[o.name][1] * max(ease(lim, span[o.name][ax], span[o.name][ax] + 3.5), .001))
            lim = 99
        if building:
            limit(o, **{ax: lim})
    for vs, a, b in leaves:
        for o, dx in vs:
            o.location.x = dx * ease(f, a, b)
            put(o, "hide_render", t <= 82)
            if building:
                limit(o, cz=-.1 + 3 * ease(t, 82, 91) if t < 91 else 99)
    # La maquette prend corps dans le tracé, puis sa peau se retire de haut en bas et découvre l'ossature.
    up = ease(t, 4, 19)
    peel = 7.2 - 7.6 * ease(t, 58, 74)
    for part, li, o, m in clay:
        a, b = {"site": (18, 24), "walls": (20 + li * 5, 28 + li * 5), "openings": (26 + li * 4, 32 + li * 4), "slab": (25, 30), "roof": (31, 38)}[part]
        z = job["levels"][min(li, 1)]["z"] if part != "roof" else 5.8
        if part == "site":  # deux surfaces confondues : le lancer de rayons n'en verrait qu'une
            m = Matrix.Translation((.004, .004, -.004)) @ m
        k = ease(t, a, b)
        put(o, "matrix_world", Matrix.Translation((0, 0, (1 - k) * 2.6)) @ m if part in ("roof", "slab") else Matrix.Translation((0, 0, z * (1 - k) - .25 * (1 - k))) @ Matrix.Diagonal((1, 1, max(k, .002), 1)) @ m)
        put(o, "hide_render", k < .01 or t > (106 if part == "site" else 74))
        if building:
            limit(o, **({"ex": -9 + 35 * ease(t, 88, 106) if t > 88 else -99} if part == "site" else {"cz": peel if t > 58 else 99}))
    for i, o, m in clay_trees:
        k = ease(t, 30 + i * .9, 37 + i * .9) * (1 - ease(t, 46 + i * .4, 54 + i * .4))
        put(o, "hide_render", k < .01)
        put(o, "matrix_world", m @ Matrix.Scale(max(k, .001), 4))
        if building:
            limit(o)
    glow.inputs["Strength"].default_value = 3.2 * ease(t, 3, 9) * (1 - .93 * ease(t, 26, 37)) * (1 - ease(t, 40, 50))
    for z, o in wire:
        put(o, "hide_render", t < 3 or t > 50)
        put(o, "scale", (1, 1, max(up, .003)))
        put(o, "location", (0, 0, -.25 * (1 - up)))
    sheet_glow.inputs["Strength"].default_value = (1.6 - .9 * ease(t, 22, 36)) * (1 - day)
    put(dirt, "hide_render", t < 42 or f > 103)
    dirt_fade.outputs[0].default_value = 2.2 * ease(f, 88, 103)
    # Dalle, ossature et solives montent à l'abri de la maquette.
    timber = -.2 + 6.8 * ease(t, 46, 57)
    put(slab, "hide_render", t < 46 or t > 106)
    for o in (slab, *joists, *(q[3] for q in frame_groups)):
        if o is not slab:
            put(o, "hide_render", t < 46 or t > 106)
        if building:
            limit(o, cz=timber if t < 57 else 99)
    for o in grass:
        put(o.modifiers[0], "show_render", f > 89)
        k = round(max(.001, job["grass"]["length"] * ease(f, 90, 104)), 5)
        if abs(o.particle_systems[0].settings.hair_length - k) > 1e-6:
            o.particle_systems[0].settings.hair_length = k
    for o in pool:
        put(o, "hide_render", f < 92)
        put(o.data, "energy", 55 * ease(f, 92, 104))
    inside = ease(f, 118, 128) * (1 - ease(f, 157, 164))
    for o, e in rooms:
        put(o, "hide_render", f < 96)
        put(o.data, "energy", e * .72 * ease(f, 96, 108))
        o.data.color = (1, .68 + .1 * inside, .38 + .22 * inside)
    mu.inputs[1].default_value = .42 * (1 - inside * .8) * day
    gain = 2 ** (-1.31 - expo) if t < 60 else 1
    mx.inputs[7].default_value = (3.3 * gain, 2.9 * gain, 2.45 * gain, 1)
    gl.inputs["Strength"].default_value = .2
    gl.inputs["Threshold"].default_value = 14.0 ** day
    gl.inputs["Size"].default_value = .55
    vs = scene.view_settings
    warm = ease(f, 113, 124) * (1 - ease(f, 157, 164))
    vs.use_white_balance = warm > .001
    vs.white_balance_temperature = 6500 - 2100 * warm
    pos, tgt = R.P(at(t, 1)), R.P(at(t, 2))
    cam.location, cam.data.shift_y, cam.data.lens = pos, 0, at(t, 3).x
    cam.data.clip_start = .05
    cam.rotation_euler = (tgt - pos).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    cam.data.dof.use_dof = t < 60
    cam.data.dof.focus_distance = (R.P((8, 1, 6)) - pos).length
    cam.data.dof.aperture_fstop = .018 * 60 ** ease(t, 40, 60)
    vs.exposure = expo

    scene.cycles.use_light_tree = t < 60 or f >= 118  # inutile dehors, où le soleil domine
    scene.cycles.seed = int(frame * 4)
    scene.cycles.samples, scene.cycles.adaptive_min_samples, scene.cycles.adaptive_threshold = job["samples"][int(t > 80)], job["least"], job["noise"]  # avant et après la pose des vitrages, dont les reflets sont bruités
    scene.render.filepath = os.path.join(job["out"], f"{name(frame)}.png")
    zo.file_name = name(frame) + "_"
    json.dump({"t": t, "m": [list(q) for q in cam.matrix_world.normalized()], "lens": cam.data.lens, "sensor": cam.data.sensor_width}, open(os.path.join(zo.directory, name(frame) + ".json"), "w"))
    if GEO:
        cam.data.dof.use_dof, scene.cycles.samples = False, 1
    bpy.ops.render.render(write_still=not GEO)
    print("IMAGE", frame, flush=True)
