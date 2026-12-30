"""Décor du film : végétation texturée (ez-tree, MIT), mobilier habité, maquette blanche. Repère Blender (x, -y du plan, z)."""
import json
import math
import os
import random

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

import film_photo as Ph
import shaders



def add(name, data):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    return o


def smooth(me):
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return me


def mesh(name, vs, fs, mat, soft=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in vs], [], fs)
    me.materials.append(mat)
    return smooth(me) if soft else me


# ---------------------------------------------------------------- matières
def simple(name, color, rough=.5, bump=0, scale=40, spec=.4, metal=0.0):
    n = shaders.Net(name)
    p = n.pos()
    g = n.noise(p, scale, 4)
    c = n.tint(shaders.lin(color), n.ramp(g, .88, 1.1))
    return n.done(n.principled(c, rough, n.bump(g, bump, .01) if bump else None, metal, spec))


def cloth(name, color, weave=0, sheen=.3):
    """Tissu photographié, teinté ; `weave` : maille plus grosse."""
    return Ph.textile(Ph.Photo(name), color, "weave.jpg" if weave else "fabric.linen.jpg", .8 if weave else .6, 1.6 if weave else 2.2, sheen)


def oak_solid():
    n = Ph.Photo("chene")
    pic = n.img("wall.oak.jpg", n.at((1.1, 1.1, 1.1)))
    return n.done(n.principled(n.tint(shaders.lin("#B48C5E"), n.relative(pic, .19, .9)), .42, n.soft(n.bump(n.gray(pic), .15, .003), .003)), "#B48C5E")


def light(name, color, power):
    n = shaders.Net(name)
    return n.done(n.n("Emission", {"Color": shaders.lin(color), "Strength": power}).outputs[0])


def picture(name, path):
    n = shaders.Net(name)
    return n.done(n.principled(n.n("TexImage", {"Vector": n.uv}, image=bpy.data.images.load(path)).outputs[0], .7, spec=.15))


# ---------------------------------------------------------------- végétation
class Flora:
    def __init__(self, folder):
        self.dir, self.idx, self.cache, self.mats = folder, json.load(open(os.path.join(folder, "index.json"))), {}, {}

    def img(self, f, color=True):
        i = bpy.data.images.load(os.path.join(self.dir, "tex", f), check_existing=True)
        if not color:
            i.colorspace_settings.name = "Non-Color"
        return i

    def leaf(self, kind, hue=.5, sat=.8, val=.8):
        n = shaders.Net("feuille_" + kind)
        t = n.n("TexImage", {"Vector": n.uv}, image=self.img(kind + "_color.png"))
        rnd = n.n("ObjectInfo").outputs["Random"]
        isl = n.n("NewGeometry").outputs["Random Per Island"]
        c = n.n("HueSaturation", {"Color": t.outputs[0], "Hue": n.math("ADD", n.ramp(rnd, hue - .025, hue + .02), n.ramp(isl, -.012, .012)), "Saturation": sat, "Value": n.math("MULTIPLY", n.ramp(rnd, val * .75, val * 1.2), n.ramp(isl, .7, 1.25))}).outputs[0]
        a = n.principled(c, .55, spec=.25)
        b = n.n("BsdfTranslucent", {"Color": n.tint(c, 1.5)}).outputs[0]
        s = n.n("MixShader", {0: .38, 1: a, 2: b}).outputs[0]
        return n.done(n.n("MixShader", {0: n.math("GREATER_THAN", t.outputs[1], .45), 1: n.n("BsdfTransparent").outputs[0], 2: s}).outputs[0])

    def bark(self, kind):
        n = shaders.Net("ecorce_" + kind)
        c = n.n("TexImage", {"Vector": n.uv}, image=self.img(kind + "_color_1k.jpg")).outputs[0]
        h = n.n("TexImage", {"Vector": n.uv}, image=self.img(kind + "_normal_1k.jpg", False)).outputs[0]
        nm = n.n("NormalMap", {"Color": h, "Strength": 1.0}).outputs[0]
        return n.done(n.principled(n.tint(c, .8), .9, nm, spec=.15))

    def raw(self, key, part, att, k):
        return np.fromfile(os.path.join(self.dir, f"{key}_{part}_{att}.f32"), dtype=np.float32).reshape(-1, k)

    def get(self, key, height, clay=None):
        """Deux maillages (bois, feuilles) à la hauteur voulue, partagés entre toutes les instances."""
        tag = (key, height, bool(clay))
        if tag in self.cache:
            return self.cache[tag]
        info, out = self.idx[key], []
        top = max(self.raw(key, "l", "position", 3)[:, 1].max(), info["h"])
        for part, kind in (("b", info["bark"]), ("l", info["leaf"])):
            v = self.raw(key, part, "position", 3) * (height / top)
            uv, ix = self.raw(key, part, "uv", 2), np.fromfile(os.path.join(self.dir, f"{key}_{part}_index.u32"), dtype=np.uint32)
            me = bpy.data.meshes.new(f"{key}_{part}")
            me.vertices.add(len(v))
            me.vertices.foreach_set("co", np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).ravel())
            me.loops.add(len(ix))
            me.loops.foreach_set("vertex_index", ix.astype(np.int32))
            me.polygons.add(len(ix) // 3)
            me.polygons.foreach_set("loop_start", np.arange(0, len(ix), 3, dtype=np.int32))
            me.uv_layers.new().data.foreach_set("uv", uv[ix].ravel())
            me.update(calc_edges=True)
            smooth(me)
            if clay:
                me.materials.append(clay if part == "b" else self.clay_leaf(kind, clay))
            else:
                m = (part, kind)
                if m not in self.mats:
                    self.mats[m] = self.bark(kind) if part == "b" else self.leaf(kind, .5, *((.8, .62) if kind == "aspen" else (.72, .6)))
                me.materials.append(self.mats[m])
            out.append(me)
        self.cache[tag] = out
        return out

    def clay_leaf(self, kind, _):
        k = ("clay", kind)
        if k not in self.mats:
            n = shaders.Net("maquette_" + kind)
            t = n.n("TexImage", {"Vector": n.uv}, image=self.img(kind + "_color.png"))
            self.mats[k] = n.done(n.n("MixShader", {0: n.math("GREATER_THAN", t.outputs[1], .45), 1: n.n("BsdfTransparent").outputs[0], 2: n.principled(shaders.lin("#E9E4DA"), .9, spec=.1)}).outputs[0])
        return self.mats[k]

    def plant(self, name, key, height, loc, turn=0.0, scale=1.0, clay=None):
        out = []
        for me in self.get(key, height, clay):
            o = add(name, me)
            o.matrix_world = Matrix.Translation(loc) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(scale, 4)
            out.append(o)
        return out

    def glb(self, f):
        """Petit modèle (touffe, fleur, rocher) ramené à 1 m de haut."""
        if f in self.cache:
            return self.cache[f]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(self.dir, "tex", f))
        new = [o for o in bpy.data.objects if o not in before]
        parts = [o for o in new if o.type == "MESH"]
        bpy.context.view_layer.update()
        top = max((o.matrix_world @ v.co).z for o in parts for v in o.data.vertices)
        for o in parts:
            o.data.transform(Matrix.Scale(1 / top, 4) @ o.matrix_world)
        if f == "grass.glb":
            n = shaders.Net("graminee")
            rnd = n.n("ObjectInfo").outputs["Random"]
            im = next((q.image for m in parts[0].data.materials for q in m.node_tree.nodes if q.type == "TEX_IMAGE"), None)
            c = n.n("MixRGB", {0: rnd, 1: shaders.lin("#6E7A42"), 2: shaders.lin("#948C62")}).outputs[0]
            s = n.n("MixShader", {0: .4, 1: n.principled(c, .7, spec=.15), 2: n.n("BsdfTranslucent", {"Color": c}).outputs[0]}).outputs[0]
            if im:
                s = n.n("MixShader", {0: n.math("GREATER_THAN", n.n("TexImage", {"Vector": n.uv}, image=im).outputs[1], .4), 1: n.n("BsdfTransparent").outputs[0], 2: s}).outputs[0]
            m = n.done(s)
            for o in parts:
                o.data.materials.clear()
                o.data.materials.append(m)
        self.cache[f] = [o.data for o in parts]
        for o in new:
            bpy.data.objects.remove(o)
        return self.cache[f]

    def tuft(self, name, f, loc, h, turn=0.0, wide=1.0):
        out = []
        for me in self.glb(f):
            o = add(name, me)
            o.matrix_world = Matrix.Translation(loc) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Diagonal((h * wide, h * wide, h, 1))
            out.append(o)
        return out


def forest(fl, b, sun_axis=math.radians(-146), glade=7):
    rnd = random.Random(11)
    cx, cy, r0 = b["x"], -b["y"], b["radius"]
    kinds = [("oak1", 11), ("ash1", 11), ("pine1", 14), ("oak2", 13), ("ash2", 12), ("pine2", 18), ("oak1", 11), ("aspen1", 10), ("pine1", 14), ("ash1", 11), ("aspen2", 13)]
    axis, wide, beyond = math.radians(b["clear"]), math.radians(b["clearWidth"]), b["clearBeyond"]

    def spots(count, near, far, power, open_axis=True):
        k = 0
        while k < count:
            a, d = rnd.random() * math.tau, near + rnd.random() ** power * (far - near)
            da = (a - axis + math.pi) % math.tau - math.pi
            # La trouée du soleil rasant reste ouverte sur toute la profondeur.
            sun = (a - sun_axis + math.pi) % math.tau - math.pi
            if (open_axis and abs(da) < wide and d < beyond) or (far > 80 and abs(sun) < math.radians(15)):
                k += .25
                continue
            k += 1
            yield (cx + math.cos(a) * d, cy + math.sin(a) * d)
    for i, (x, y) in enumerate(spots(290, r0 + glade, r0 + 82, 1.35)):
        key, h = kinds[i % len(kinds)]
        fl.plant("rideau", key, h, (x, y, -.12), rnd.random() * math.tau, .75 + rnd.random() * .55)
    for i, (x, y) in enumerate(spots(340, 105, 175, .8, False)):
        key, h = kinds[(i * 3) % len(kinds)]
        fl.plant("rideau", key, h, (x, y, -.3), rnd.random() * math.tau, 1.1 + rnd.random() * .7)
    for i, (x, y) in enumerate(spots(170, r0 + 4, r0 + 46, 1.2)):
        key, h = (("bush1", 1.5), ("bush1", 1.2), ("bush3", .8))[i % 3]
        fl.plant("rideau", key, h, (x, y, -.1), rnd.random() * math.tau, .7 + rnd.random() * .8)
    for i, (x, y) in enumerate(spots(15000, r0 + 1, r0 + 62, 1.0, False)):
        fl.tuft("rideau", "grass.glb", (x, y, -.12), .08 + rnd.random() ** 3 * .42, rnd.random() * math.tau, 2.6 - 1.2 * rnd.random())


# ---------------------------------------------------------------- formes
def puff(name, center, size, mat, e=.32, turn=(0, 0, 0), wrinkle=.012, seed=0):
    """Coussin : superellipsoïde légèrement irrégulier."""
    U, V = 40, 24
    pw = lambda x, k: math.copysign(abs(x) ** k, x)  # noqa: E731
    rnd = random.Random(seed)
    ph = [rnd.random() * 9 for _ in range(4)]
    vs = []
    for j in range(V + 1):
        v = -math.pi / 2 + math.pi * j / V
        for i in range(U):
            u = math.tau * i / U
            p = Vector((pw(math.cos(v), e) * pw(math.cos(u), e), pw(math.cos(v), e) * pw(math.sin(u), e), pw(math.sin(v), .75)))
            w = 1 + wrinkle * (math.sin(p.x * 7 + ph[0]) + math.sin(p.y * 9 + ph[1]) + math.sin((p.x + p.y) * 13 + ph[2]))
            vs.append((p.x * size[0] / 2 * w, p.y * size[1] / 2 * w, p.z * size[2] / 2 * w))
    fs = [(j * U + i, j * U + (i + 1) % U, (j + 1) * U + (i + 1) % U, (j + 1) * U + i) for j in range(V) for i in range(U)]
    o = add(name, mesh(name, vs, fs, mat))
    o.data.transform(Matrix.Translation(center) @ Euler(turn).to_matrix().to_4x4())
    return o


def lathe(name, profile, mat, loc, seg=40):
    vs = [(r * math.cos(math.tau * i / seg), r * math.sin(math.tau * i / seg), z) for r, z in profile for i in range(seg)]
    fs = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(len(profile) - 1) for i in range(seg)]
    o = add(name, mesh(name, vs, fs, mat))
    o.data.transform(Matrix.Translation(loc))
    return o


def slab(name, lo, hi, mat, bevel=.004):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    s, c = Vector(hi) - Vector(lo), (Vector(hi) + Vector(lo)) / 2
    bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*s, 1)), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(s) * .4), segments=2, affect="EDGES", profile=.5)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    return add(name, me)


def curtain(name, a, b, z0, z1, mat, waves=6, depth=.055):
    a, b = Vector((*a, 0)), Vector((*b, 0))
    d = b - a
    nrm = Vector((-d.y, d.x, 0)).normalized()
    N, M = waves * 12, 10
    vs = [a + d * (i / N) + nrm * math.sin(i / 12 * math.tau) * depth * (.65 + .35 * math.sin(i * .37 + j * .22)) + Vector((0, 0, z0 + (z1 - z0) * j / M)) for j in range(M + 1) for i in range(N + 1)]
    return add(name, mesh(name, vs, [(j * (N + 1) + i, j * (N + 1) + i + 1, (j + 1) * (N + 1) + i + 1, (j + 1) * (N + 1) + i) for j in range(M) for i in range(N)], mat))


def cut_out(obj, boxes):
    """Retire du mobilier d'origine les pièces entièrement comprises dans ces volumes."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    mw = obj.matrix_world
    kill = [f for f in bm.faces if any(all(lo[i] - .03 <= (mw @ v.co)[i] <= hi[i] + .03 for v in f.verts for i in range(3)) for lo, hi in boxes)]
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()


def art(path, seed):
    """Deux estampes abstraites, composées ici."""
    from PIL import Image, ImageDraw, ImageFilter
    rnd = random.Random(seed)
    im = Image.new("RGB", (900, 1200), "#EDE4D3")
    d = ImageDraw.Draw(im)
    for c, bx in (("#1F3A4D", (120, 520, 620, 1320)), ("#C98B4B", (430, 170, 780, 520)), ("#A34E33", (60, 760, 420, 1110)), ("#D9BC8C", (380, 640, 860, 1090))) if seed == 1 else (("#C98B4B", (-150, 640, 700, 1500)), ("#1F3A4D", (360, 420, 1120, 1180)), ("#E0C79C", (150, 130, 520, 500)), ("#6B7A5E", (520, 820, 1000, 1400))):
        d.ellipse(bx, fill=c)
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    px = np.asarray(im).astype(np.float32) + np.random.default_rng(seed).normal(0, 7, (1200, 900, 1))
    Image.fromarray(px.clip(0, 255).astype(np.uint8)).save(path)
    return rnd


def framed(name, center, w, h, facing, mat, frame):
    """Cadre accroché à un mur ; `facing` vaut -1 ou 1 selon l'axe x."""
    x, y, z = center
    slab(name, (min(x, x + facing * .03), y - w / 2, z - h / 2), (max(x, x + facing * .03), y + w / 2, z + h / 2), frame)
    X, m = x + facing * .033, .035
    vs = [(X, y + (w / 2 - m) * facing * -1, z - h / 2 + m), (X, y + (w / 2 - m) * facing, z - h / 2 + m), (X, y + (w / 2 - m) * facing, z + h / 2 - m), (X, y - (w / 2 - m) * facing, z + h / 2 - m)]
    me = mesh(name, vs, [(0, 1, 2, 3)], mat, False)
    for i, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        me.uv_layers.active or me.uv_layers.new()
        me.uv_layers.active.data[i].uv = q
    add(name, me)


# Projecteurs du bassin : x, y, orientation.
POOL = [(3.4, -14.25, math.pi), (7.0, -14.25, math.pi), (10.6, -14.25, math.pi), (5.2, -18.15, 0), (8.8, -18.15, 0)]


def furnish(fl, tmp):
    F, X = "furniture|0|decor", "site|0|decor"
    rnd = random.Random(3)
    linen, sand, navy, ochre, wool = cloth("lin", "#D8CDBB"), cloth("sable", "#BFA98A"), cloth("marine", "#23465E"), cloth("ocre", "#B97A3A"), cloth("laine", "#CFC5B4", 90, .6)
    brass, black, oak = simple("laiton2", "#B98F4F", .28, metal=1.0), simple("noir2", "#151515", .45), oak_solid()
    white, clay_pot, green_g, stone = simple("ceramique", "#EFEAE0", .3), simple("terre_cuite", "#A9694A", .85, .2), simple("verre_vert", "#4E6A57", .12, spec=.6), simple("gres", "#8D867B", .75, .3, 60)
    opal, bulb = light("opale", "#FFE2BC", 6), light("ampoule", "#FFDDB0", 32)
    n = shaders.Net("voilage")
    vm = n.done(n.n("MixShader", {0: .22, 1: n.n("MixShader", {0: .55, 1: n.principled(shaders.lin("#F2ECE0"), .95, spec=.05), 2: n.n("BsdfTranslucent", {"Color": shaders.lin("#F6EEDF")}).outputs[0]}).outputs[0], 2: n.n("BsdfTransparent").outputs[0]}).outputs[0])
    ob = bpy.data.objects
    chairs = [((x0, y - .24, .42), (x1, y + .24, .95)) for x0, x1 in ((1.6, 2.3), (2.9, 3.55)) for y in (-5.6, -6.25, -6.9)]
    for o in [q for q in ob if q.name.startswith("furniture|0|") and q.type == "MESH" and "decor" not in q.name and "plinthe" not in q.name]:
        cut_out(o, [((x0, y - .26, -.02), (x1, y + .26, .98)) for x0, x1 in ((1.6, 2.3), (2.9, 3.6)) for y in (-5.6, -6.25, -6.9)])
    cut_out(ob["furniture|0|fabric-linen"], [((10.8, -6.7, 0), (11.95, -3.8, 1.0))] + chairs + [((x - .3, -3.2, .6), (x + .3, -2.7, .8)) for x in (1.6, 2.3, 3.0)])
    cut_out(ob["furniture|0|fabric-blue"], [((11, -5, .4), (11.9, -4, 1))])
    # Canapé, plaid, coussins.
    puff(F, (11.34, -5.25, .2), (1.02, 2.9, .26), linen, .16, wrinkle=.002)
    for i, y in enumerate((-4.42, -5.25, -6.08)):
        puff(F, (11.18, y, .43), (.82, .85, .24), linen, .24, (0, .02, 0), .008, i)
        puff(F, (11.62, y, .73), (.27, .86, .56), linen, .36, (0, .2, 0), .014, i + 5)
    for y in (-3.84, -6.66):
        puff(F, (11.34, y, .4), (1.0, .24, .5), linen, .22, wrinkle=.004)
    def two(me):
        me.materials.clear()
        for m in (navy, ochre):
            me.materials.append(m)
        me.polygons.foreach_set("material_index", [int(q.center.x > .02) for q in me.polygons])
    Ph.model(F, "decor.pillows", (11.27, -4.42, .55), -math.pi / 2, .92, split=two)
    puff(F, (11.38, -6.3, .73), (.17, .5, .5), sand, .5, (-.1, .5, -.3), .02, 50)
    N = 26
    path = [(10.74 + .02 * math.sin(i), .12 + i * .06) for i in range(8)] + [(10.8 + i * .075, .575 + .012 * math.sin(i * 1.7)) for i in range(9)]
    vs = [(x, -5.75 + (j / N - .5) * .75 + .02 * math.sin(k * .8 + j * .5), z + .012 * math.sin(j * 1.1 + k * .5)) for k, (x, z) in enumerate(path) for j in range(N + 1)]
    add(F, mesh(F, vs, [(k * (N + 1) + j, k * (N + 1) + j + 1, (k + 1) * (N + 1) + j + 1, (k + 1) * (N + 1) + j) for k in range(len(path) - 1) for j in range(N)], ochre))
    puff(F, (9.95, -5.25, .018), (3.3, 3.9, .045), wool, .08, wrinkle=0)
    # Fauteuils, enfilade, objets.
    Ph.model(F, "chair.arm-modern", (8.05, -4.85, .03), math.pi / 2 - .35, tune=Ph.recolor(sat=.9))
    Ph.model(F, "chair.lounge-midcentury", (8.15, -6.45, .03), math.pi / 2 + .35, .92)
    Ph.model(F, "cabinet.wood-modern", (9.75, -3.98, 0), 0, (.86, .8, .95))
    Ph.model(F, "decor.vase-ceramic", (9.05, -3.98, .645), .4, .95)
    Ph.model(F, "decor.vase-brass", (10.45, -3.98, .645), .4, .62)
    Ph.model(F, "plant.table", (10.15, -3.96, .645), .4, 1.1)
    Ph.model(F, "table.side-low", (11.35, -7.15, 0), math.pi / 2, .9)
    # Table basse : livres, vase, bougeoir.
    slab(F, (9.95, -5.1, .34), (10.25, -4.9, .37), navy)
    slab(F, (9.98, -5.09, .37), (10.24, -4.91, .395), white)
    lathe(F, [(0, 0), (.09, .005), (.13, .06), (.125, .065), (.085, .015), (0, .012)], stone, (10.1, -5.5, .34))
    # Lampadaire et suspensions.
    lathe(F, [(0, 0), (.16, 0), (.16, .02), (.012, .03), (.012, 1.5)], black, (11.62, -7.75, 0))
    lathe(F, [(.2, 1.4), (.24, 1.4), (.19, 1.72), (.18, 1.72), (.2, 1.4)], opal, (11.62, -7.75, 0))
    for x, y in ((2.6, -5.6), (2.6, -6.25), (2.6, -6.9), (1.8, -2.35), (2.8, -2.35)):
        Ph.model(F, "light.pendant-modern", (x, y, 1.72), x + y, (.82, .82, 1.137), Ph.recolor(glow=.75))
    for x, y in ((1.5, -4.6), (4.5, -4.4), (6.5, -5), (6.5, -7.6), (9, -4.4), (9, -7.6), (4.5, -7.6), (5.2, -1.6), (3.4, -1.4), (1.3, -1.4)):
        lathe(F, [(0, 2.795), (.04, 2.795)], bulb, (x, y, 0), 16)
        lathe(F, [(.04, 2.794), (.055, 2.79), (.06, 2.8)], white, (x, y, 0), 20)
    # Chaises et tabourets.
    for sx, x in ((-1, 1.97), (1, 3.23)):
        for y in (-5.6, -6.25, -6.9):
            Ph.model(F, "chair.shell-stacking", (x - sx * .02, y, 0), -sx * math.pi / 2 + rnd.uniform(-.07, .07), (.92, .92, .86), Ph.recolor(sat=.75, val=1.0))
    for x in (1.6, 2.3, 3.0):
        puff(F, (x, -2.95, .73), (.4, .38, .075), sand, .8, wrinkle=.003)
    # Table dressée.
    plate, glass_p = [(0, 0), (.09, .002), (.135, .018), (.13, .02), (.085, .006), (0, .005)], [(0, 0), (.03, 0), (.034, .1), (.031, .1), (.028, .006), (0, .006)]
    clear = next((m for m in bpy.data.materials if m.name.startswith("cy_glass")), green_g)
    for x, sx in ((2.33, 1), (2.87, -1)):
        for y in (-5.6, -6.25, -6.9):
            lathe(F, plate, white, (x, y, .765))
            lathe(F, [(r * .7, z + .012) for r, z in plate], stone, (x, y, .765))
            lathe(F, glass_p, clear, (x + sx * .1, y + .2, .765), 24)
    lathe(F, [(0, 0), (.06, 0), (.1, .08), (.085, .17), (.035, .23), (.045, .26), (.035, .255), (.027, .23), (.07, .16), (0, .02)], green_g, (2.6, -6.42, .765))
    for i in range(5):
        fl.plant(F, "aspen1", .62, (2.6, -6.42, .92), i * 1.3, .9 + rnd.random() * .3) if i < 1 else None
    lathe(F, [(0, 0), (.08, .005), (.17, .07), (.165, .075), (.075, .015), (0, .012)], oak, (2.6, -5.85, .765))
    lemon = simple("citron", "#E0A72E", .45, .15, 120)
    for i in range(6):
        a = i * 1.05
        puff(F, (2.6 + .07 * math.cos(a) * (i > 0), -5.85 + .07 * math.sin(a) * (i > 0), .82 + .03 * (i == 0)), (.075, .062, .062), lemon, 1, (0, 0, a), .01, i)
    # Cuisine.
    lathe(F, [(0, 0), (.1, .005), (.19, .09), (.185, .095), (.09, .015), (0, .012)], stone, (1.75, -2.35, .92))
    for i in range(7):
        a = i * .9
        puff(F, (1.75 + .085 * math.cos(a) * (i > 0), -2.35 + .085 * math.sin(a) * (i > 0), .98 + .045 * (i == 0)), (.08, .08, .078), simple("orange", "#D9772B", .5, .1, 200) if i % 2 else lemon, 1, wrinkle=.006, seed=i)
    slab(F, (2.6, -2.55, .92), (3.05, -2.25, .945), oak, .01)
    lathe(F, [(0, 0), (.035, 0), (.037, .19), (.013, .25), (.014, .31), (0, .31)], green_g, (2.95, -2.05, .92), 24)
    for i, x in enumerate((1.05, 1.22, 1.42, 3.45, 3.6, 3.78, 3.95)):
        h, r = .12 + .05 * (i % 3), .045 + .012 * (i % 2)
        lathe(F, [(0, 0), (r, 0), (r * 1.05, h * .7), (r * .7, h), (0, h)], (white, clay_pot, stone)[i % 3], (x, -.4, .92), 28)
    lathe(F, [(.012, 0), (.012, .3)], brass, (2.25, -.3, .92), 14)
    slab(F, (2.238, -.5, 1.21), (2.262, -.29, 1.234), brass, .008)
    fl.plant(F, "bush1", .34, (4.15, -.42, 1.02), 1)
    lathe(F, [(0, 0), (.07, 0), (.085, .13), (.075, .13), (.06, .02)], clay_pot, (4.15, -.42, .92))
    # Bibliothèque.
    for z in (.02, .42, .82, 1.22, 1.62, 2.02):
        slab(F, (6.72, -4.0, z), (8.3, -3.68, z + .028), oak)
    for x in (6.72, 7.5, 8.275):
        slab(F, (x, -4.0, .02), (x + .026, -3.68, 2.048), oak)
    tones = [simple(f"livre{i}", c, .7) for i, c in enumerate(("#E8E0D0", "#23465E", "#A34E33", "#C98B4B", "#5E6B52", "#2B2B2B", "#CDBFA6", "#7A8D96"))]
    for r, z in enumerate((.05, .45, .85, 1.25, 1.65)):
        for x0 in (6.76, 7.54):
            x = x0 + rnd.random() * .1
            if (r + (x0 > 7)) % 3 == 0:
                lathe(F, [(0, 0), (.06, 0), (.1, .1), (.06, .2), (.03, .24), (0, .24)], (white, clay_pot, stone)[r % 3], (x0 + .2, -3.84, z), 28)
                x = x0 + .4
            end = x0 + .7
            while x < end:
                w, h = .018 + rnd.random() * .028, .2 + rnd.random() * .1
                slab(F, (x, -3.95 + rnd.random() * .02, z), (x + w, -3.73, z + h), rnd.choice(tones), .002)
                x += w + .002
                if rnd.random() < .06:
                    break
    # Estampes, rideaux, plantes.
    for i, y in enumerate((-4.72, -5.78)):
        p = os.path.join(tmp, f"estampe{i + 1}.png")
        art(p, i + 1)
        framed(F, (11.935, y, 1.62), .9, 1.2, -1, picture(f"estampe{i}", p), oak)
    for a, b in (((.32, -8.66), (.92, -8.66)), ((3.5, -8.66), (4.1, -8.66)), ((4.2, -8.66), (4.72, -8.66)), ((10.2, -8.66), (10.85, -8.66)), ((11.2, -8.66), (11.8, -8.66)), ((.36, -.98), (.36, -1.3)), ((.36, -4.2), (.36, -4.75))):
        curtain(F, a, b, .02, 2.72, vm, 6 if abs(a[0] - b[0]) > .3 else 4)
    for x, y, f, k in ((10.95, -8.05, "plant.floor-tall", 1.35), (6.2, -4.05, "plant.floor-02", 1.25), (5.9, -.75, "plant.floor-tall", 1.2)):
        Ph.model(F, f, (x, y, 0), x, k)
    # Terrasse : salon d'extérieur, bacs, lanternes ; transats au bord du bassin.
    puff(X, (13.6, -10.0, .22), (2.3, .85, .24), sand, .16, wrinkle=.002)
    for x in (13.05, 14.15):
        puff(X, (x, -10.08, .42), (1.08, .8, .2), linen, .24, wrinkle=.008, seed=3)
        puff(X, (x, -9.68, .66), (1.05, .24, .48), linen, .36, (.18, 0, 0), .012, 4)
    puff(X, (12.75, -9.85, .66), (.44, .16, .42), navy, .5, (.4, 0, .3), .02, 5)
    slab(X, (13.1, -11.35, .3), (14.2, -10.85, .34), oak)
    for x in (13.2, 14.06):
        slab(X, (x, -11.3, 0), (x + .04, -10.9, .3), black)
    for x, y, h, key in ((3.2, -9.55, 1.15, "bush1"), (10.72, -9.55, 1.15, "bush1"), (16.6, -9.6, 1.9, "ash1"), (-.7, -9.7, 1.7, "ash1")):
        slab(X, (x - .26, y - .26, 0), (x + .26, y + .26, .5), stone, .015)
        fl.plant(X, key, h, (x, y, .48), x * 2)
    for x, y in ((3.6, -12.2), (9.0, -12.25), (9.3, -12.0), (12.6, -12.2), (-.4, -12.0)):
        for dx, dy in ((-.1, -.1), (.1, -.1), (-.1, .1), (.1, .1)):
            slab(X, (x + dx - .008, y + dy - .008, 0), (x + dx + .008, y + dy + .008, .34), black, 0)
        slab(X, (x - .115, y - .115, .34), (x + .115, y + .115, .355), black)
        slab(X, (x - .115, y - .115, 0), (x + .115, y + .115, .02), black)
        lathe(X, [(0, .02), (.04, .02), (.04, .16), (0, .16)], opal, (x, y, 0), 20)
    for y in (-15.3, -16.9):
        slab(X, (-1.6, y - .36, .22), (.35, y + .36, .27), oak, .01)
        for x in (-1.5, .2):
            for q in (-.3, .27):
                slab(X, (x, y + q, -.05), (x + .05, y + q + .05, .22), oak)
        puff(X, (-.3, y, .33), (1.3, .7, .13), linen, .16, wrinkle=.004)
        puff(X, (-1.22, y, .52), (.75, .7, .13), linen, .16, (0, .62, 0), .004)
        puff(X, (-1.42, y, .78), (.3, .46, .12), sand, .5, (0, .62, 0), .012)
    # Projecteurs immergés.
    for x, y, a in POOL:
        l = bpy.data.lights.new("Bassin", "AREA")
        l.size, l.energy, l.color = .5, 60, (.72, .92, 1)
        o = add("Bassin", l)
        o.location, o.rotation_euler, o.visible_camera = (x, y, -.75), (math.pi / 2, 0, a), False
    # Massifs : graminées, fleurs, buissons, rochers.
    for (x0, x1, y0, y1), k in (((-3.3, -.6, -8.7, -1), 60), ((-2.5, 13.8, -20.6, -19.4), 110), ((17.6, 19.2, -9, 1), 60), ((13.6, 15.6, -19.4, -14.6), 45), ((14.5, 17.4, -13.9, -12.9), 26)):
        for i in range(k):
            x, y, a = x0 + rnd.random() * (x1 - x0), y0 + rnd.random() * (y1 - y0), rnd.random() * math.tau
            r = rnd.random()
            if r < .62:
                fl.tuft(X, "grass.glb", (x, y, -.08), .45 + rnd.random() * .45, a, 1.1)
            elif r < .74:
                fl.tuft(X, "flower_white.glb", (x, y, -.08), .26 + rnd.random() * .14, a)
            elif r < .95:
                fl.plant(X, "bush1", .9, (x, y, -.08), a, .6 + rnd.random() * .5)
            else:
                fl.tuft(X, rnd.choice(("rock1.glb", "rock2.glb", "rock3.glb")), (x, y, -.12), .22 + rnd.random() * .25, a)


# ---------------------------------------------------------------- maquette
def maquette(fl, trees):
    """Double blanc de la maison, en carton plume, avec ses petits arbres."""
    card = simple("carton", "#F0ECE3", .85, .05, 25, spec=.15)
    n = shaders.Net("rhodoid")
    film = n.done(n.n("MixShader", {0: .35, 1: n.n("BsdfTransparent").outputs[0], 2: n.principled(shaders.lin("#DCE8EE"), .15, spec=.6)}).outputs[0])
    parts = []
    for o in list(bpy.data.objects):
        q = o.name.split("|")
        if o.type != "MESH" or q[0] not in ("walls", "slab", "roof", "openings", "site") or "decor" in o.name or q[-1] in ("water", "cut") or (q[0] == "roof" and q[-1] == "ceiling"):
            continue
        me = o.data.copy()
        me.materials.clear()
        me.materials.append(film if q[-1] == "glass" else card)
        c = add(f"maquette|{q[0]}|{q[1]}", me)
        c.matrix_world = o.matrix_world.copy()
        parts.append((q[0], int(q[1]), c, o.matrix_world.copy()))
    for o in [p[2] for p in parts if p[0] in ("roof", "slab")]:
        o.data.polygons.foreach_set("material_index", [0] * len(o.data.polygons))
    small = []
    for i, (x, y, key, h) in enumerate(trees):
        for o in fl.plant("maquette|arbre", key, h, (x, y, -.3), i * 1.7, 1, card):
            small.append((i, o, o.matrix_world.copy()))
    return parts, small
