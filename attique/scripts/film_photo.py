"""Matières photographiées, ciel photographié et mobilier numérisé du film (Poly Haven et ambientCG, CC0).

Les textures sont projetées en repère monde, à l'échelle réelle ; chaque lame de bois tire sa propre bande de photo.
"""
import math
import os

import bpy
from mathutils import Matrix, Vector

import shaders


class Photo(shaders.Net):
    """Réseau de nœuds posé dans une matière existante (ou nouvelle), avec accès aux photos du dossier."""
    dir = ""

    def __init__(self, name, mat=None):
        if mat is None:
            super().__init__(name)
            return
        self.mat, self._uv = mat, None
        mat.use_nodes = True
        self.t = mat.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new("ShaderNodeOutputMaterial")

    def img(self, f, vec, box=True, color=True):
        im = bpy.data.images.load(os.path.join(self.dir, f), check_existing=True)
        t = self.n("TexImage", {"Vector": vec}, image=im)
        if box:
            t.projection, t.projection_blend = "BOX", .15
        return t.outputs[0]

    def at(self, k):
        """Position monde, `k` répétitions par mètre."""
        return self.scale(self.pos(), (k, k, k) if isinstance(k, (int, float)) else k)

    def done(self, shader, flat=None):
        """Le détail n'est calculé que pour l'œil : les rebonds de lumière voient `flat`, une teinte unie, bien plus rapide."""
        if flat:
            d = self.n("BsdfDiffuse", {"Color": shaders.lin(flat) if isinstance(flat, str) else flat}).outputs[0]
            shader = self.n("MixShader", {0: self.n("LightPath").outputs["Is Camera Ray"], 1: d, 2: shader}).outputs[0]
        return super().done(shader)

    def gray(self, c):
        return self.n("RGBToBW", {0: c}).outputs[0]

    def mix(self, f, a, b, how="MIX"):
        return self.n("MixRGB", {0: f, 1: a, 2: b}, blend_type=how).outputs[0]

    def relative(self, c, mean, force=1.0):
        """Photo ramenée à un facteur autour de 1 : garde le grain, laisse la teinte au projet."""
        return self.math("ADD", 1 - force, self.math("MULTIPLY", self.gray(c), force / mean))

    def soft(self, normal, radius=.008):
        """Arêtes adoucies : aucun angle réel n'est tranchant."""
        return self.n("Bevel", {"Radius": radius, "Normal": normal} if normal else {"Radius": radius}, samples=4).outputs[0]

    def coat(self, shader, weight, rough=.15):
        shader.node.inputs["Coat Weight"].default_value = weight
        shader.node.inputs["Coat Roughness"].default_value = rough
        return shader


def planks(n, photo, mean, width, along, length, tint, rough, gap=.012, var=.22, grain=1.1, wear=.0, upright=False):
    """Lames : bande de photo propre à chacune, joint creusé, brillance irrégulière. `upright` : photo au fil vertical."""
    s = n.n("SeparateXYZ", {"Vector": n.uv})
    a, b = (s.outputs[0], s.outputs[1]) if along == "v" else (s.outputs[1], s.outputs[0])
    cell = n.math("DIVIDE", a, width)
    idx, fr = n.math("FLOOR", cell), n.math("FRACT", cell)
    edge = n.math("MULTIPLY", n.math("MINIMUM", fr, n.math("SUBTRACT", 1.0, fr)), width)
    seed = idx
    if length:
        shift = n.n("TexWhiteNoise", {"W": idx}, noise_dimensions="1D").outputs[0]
        row = n.math("ADD", n.math("DIVIDE", b, length), n.math("MULTIPLY", shift, 7.3))
        seed = n.math("ADD", n.math("MULTIPLY", idx, 13.7), n.math("FLOOR", row))
        fb = n.math("FRACT", row)
        edge = n.math("MINIMUM", edge, n.math("MULTIPLY", n.math("MINIMUM", fb, n.math("SUBTRACT", 1.0, fb)), length))
    rnd = n.n("TexWhiteNoise", {"W": seed}, noise_dimensions="1D").outputs[0]
    joint = n.ramp(edge, 0, 1, gap * .12, gap * .5)
    fil = n.math("ADD", n.math("MULTIPLY", b, grain), n.math("MULTIPLY", rnd, 17.31))
    trav = n.math("ADD", n.math("MULTIPLY", a, grain), n.math("MULTIPLY", rnd, 5.77))
    uv = n.n("CombineXYZ", {"X": trav if upright else fil, "Y": fil if upright else trav}).outputs[0]
    pic = n.img(photo, uv, False)
    g = n.relative(pic, mean, .8)
    hue = n.n("HueSaturation", {"Color": shaders.lin(tint), "Hue": n.ramp(rnd, .496, .504), "Saturation": n.ramp(rnd, .88, 1.05)}).outputs[0]
    c = n.tint(hue, n.math("MULTIPLY", n.math("MULTIPLY", g, n.ramp(n.math("FRACT", n.math("MULTIPLY", rnd, 7.1)), 1 - var, 1 + var)), n.ramp(joint, .22, 1)))
    blot = n.noise(n.pos(), .8, 5, .6)
    if wear:  # bois dehors : grisaille par plaques
        c = n.mix(n.math("MULTIPLY", n.ramp(blot, 0, 1, .35, .75), wear), c, n.tint((.36, .34, .31, 1), g))
    h = n.math("ADD", joint, n.math("MULTIPLY", g, .12))
    r = n.math("ADD", n.math("MULTIPLY", n.math("SUBTRACT", 1.15, g), .25), n.ramp(blot, rough - .07, rough + .1, .3, .7))
    return n.principled(c, r, n.bump(h, .55, .004), spec=.45)


def dress(folder):
    """Remplace en place les matières de la maison ; leurs noms et leurs liens restent valables."""
    Photo.dir = folder
    mats = {}
    for m in bpy.data.materials:
        if m.name.startswith("cy_"):
            mats.setdefault(m.name[3:].split(".")[0], []).append(m)

    def each(mid):
        for m in mats.get(mid, []):
            yield Photo(mid, m)

    for n in each("plaster-white"):
        p = n.pos()
        s = n.n("SeparateXYZ", {"Vector": p})
        x, y, z = s.outputs
        pic = n.img("wall.plaster-white.jpg", n.at(.55))
        fine = n.img("plaster.jpg", n.at(1.7))
        v = n.math("MULTIPLY", n.relative(pic, .30, .09), n.relative(fine, .31, .06))
        # Dehors : coulures sous les couvertines, éclaboussures au pied des murs.
        out = n.math("MAXIMUM", n.math("MAXIMUM", n.math("LESS_THAN", x, -.02), n.math("GREATER_THAN", x, 17.02)), n.math("MAXIMUM", n.math("GREATER_THAN", y, .02), n.math("LESS_THAN", y, -9.02)))
        out = n.math("MAXIMUM", out, n.math("GREATER_THAN", z, 5.2))
        run = n.noise(n.scale(p, (5.5, 5.5, .22)), 1.0, 6, .62)
        top = n.math("MAXIMUM", n.ramp(z, 0, 1, 1.4, 3.1), 0)
        drip = n.math("MULTIPLY", n.ramp(run, 0, 1, .53, .72), top)
        foot = n.math("MULTIPLY", n.ramp(z, 1, 0, 0, .55), n.ramp(n.noise(p, 2.4, 7, .7), .25, 1, .3, .65))
        dirt = n.math("MULTIPLY", out, n.math("ADD", n.math("MULTIPLY", drip, .26), n.math("MULTIPLY", foot, .5)))
        c = n.mix(dirt, n.tint(shaders.lin("#EAE6DD"), v), n.tint(shaders.lin("#8E8371"), v))
        h = n.math("ADD", n.math("MULTIPLY", n.gray(fine), 1.0), n.math("MULTIPLY", n.noise(p, 160, 3), .35))
        # Dedans l'enduit est lissé, dehors il est gratté.
        b = n.n("Bump", {"Height": h, "Strength": n.ramp(out, .10, .42), "Distance": .012}).outputs[0]
        n.done(n.principled(c, n.ramp(n.gray(pic), .82, .95, .2, .4), n.soft(b), spec=.3), "#E6E2D9")
    for n in each("ceiling"):
        c = n.tint(shaders.lin("#F0EEE8"), n.relative(n.img("plaster.jpg", n.at(.4)), .31, .07))
        n.done(n.principled(c, .93, n.bump(n.noise(n.pos(), 120, 3), .06, .004), spec=.2), "#F0EEE8")
    for n in each("wood-cedar"):
        n.done(planks(n, "wood048.jpg", .40, .13, "v", 2.9, "#8A5A38", .58, .014, .24, 1.0, .28), "#80563A")
    for n in each("deck"):
        n.done(planks(n, "wood048.jpg", .40, .14, "v", 2.6, "#8B6B4E", .55, .016, .2, .9, .5), "#7A6551")
    for n in each("floor-oak"):
        s = planks(n, "wall.oak.jpg", .19, .18, "u", 1.9, "#B0926C", .36, .004, .085, .9, upright=True)
        n.done(n.coat(s, .18, .22), "#AC8E69")
    for n in each("floor-walnut"):
        n.done(planks(n, "wall.walnut.jpg", .17, .16, "u", 1.5, "#6A4229", .4, .004, .1, .9, upright=True), "#6A4229")
    for n in each("wood-dark"):
        n.done(planks(n, "wood027.jpg", .03, .6, "v", 0, "#4B3423", .42, .002, .08, .8), "#4B3423")
    for mid, tint, mean in (("concrete", "#A5A19A", .55), ("concrete-dark", "#4C4E50", .55)):
        for n in each(mid):
            pic = n.img("concrete034.jpg", n.at((.42, .42, .42)))
            blot = n.img("floor.concrete.jpg", n.at(.23))
            v = n.math("MULTIPLY", n.relative(pic, mean, .9), n.relative(blot, .055, .22))
            n.done(n.principled(n.tint(shaders.lin(tint), v), n.ramp(n.gray(blot), .5, .82, .03, .1), n.soft(n.bump(n.gray(pic), .25, .008), .006)), tint)
    for n in each("stone"):
        pic = n.img("wall.stone.jpg", n.at(.6))
        n.done(n.principled(n.n("HueSaturation", {"Color": pic, "Saturation": .55, "Value": .92}).outputs[0], .8, n.soft(n.bump(n.gray(pic), .5, .01), .006), spec=.3), "#AFA58E")
    for n in each("floor-tile"):
        b = n.n("TexBrick", {"Vector": n.uv, "Scale": 1.0, "Mortar Size": .002, "Brick Width": .8, "Row Height": .8, "Color1": (1, 1, 1, 1), "Color2": (.93, .93, .93, 1), "Mortar": (.35, .34, .32, 1)}, offset=0.0)
        pic = n.img("marble.jpg", n.at(.8))
        n.done(n.principled(n.mix(1.0, n.n("HueSaturation", {"Color": n.mix(.72, pic, shaders.lin("#C9C5BC")), "Saturation": .2, "Value": 1.0}).outputs[0], b.outputs["Color"], "MULTIPLY"), .22, n.bump(n.gray(b.outputs["Color"]), .2, .003), spec=.5), "#C4C0B8")
    for n in each("pool-liner"):
        pic = n.img("pooltiles.jpg", n.at(1.5))
        n.done(n.principled(n.n("HueSaturation", {"Color": pic, "Saturation": .42, "Value": 1.1}).outputs[0], .35, n.bump(n.gray(pic), .2, .004)), "#8FC6D0")
    for n in each("water"):
        p = n.pos()
        h = n.math("ADD", n.math("ADD", n.noise(n.scale(p, (1, 1.7, 1)), .9, 3), n.math("MULTIPLY", n.noise(p, 3.4, 3), .3)), n.math("MULTIPLY", n.noise(p, 13.0, 2), .05))
        nor = n.bump(h, .16, .10)
        fr = n.n("Fresnel", {"IOR": 1.33, "Normal": nor}).outputs[0]
        tr = n.n("BsdfTransparent", {"Color": (.62, .87, .90, 1)}).outputs[0]
        gl = n.n("BsdfGlossy", {"Roughness": .02, "Normal": nor}).outputs[0]
        n.done(n.n("MixShader", {0: fr, 1: tr, 2: gl}).outputs[0])
    for mid, tint, mean, f, k in (("fabric-linen", "#C6BCA9", .60, "fabric.linen.jpg", 2.2), ("fabric-white", "#E4E0D7", .80, "weave.jpg", 3.0), ("fabric-blue", "#2F4A60", .60, "fabric.linen.jpg", 2.2)):
        for n in each(mid):
            textile(n, tint, f, mean, k)
    for mid, tint, rough, metal in (("joinery-black", "#1B1D1F", .38, .35), ("joinery-sage", "#717E6B", .42, 0), ("joinery-white", "#E6E3DB", .38, 0)):
        for n in each(mid):
            g = n.noise(n.pos(), 1.6, 6, .65)
            n.done(n.principled(n.tint(shaders.lin(tint), n.ramp(g, .94, 1.05)), n.ramp(g, rough - .1, rough + .12, .3, .7), n.soft(n.bump(n.noise(n.pos(), 220, 2), .04, .002), .004), metal), tint)
    for n in each("steel"):
        g = n.noise(n.scale(n.pos(), (3, 3, 60)), 4, 4)
        n.done(n.principled(shaders.lin("#B4B6B7"), n.ramp(g, .2, .38), n.soft(None, .003), 1.0))


def textile(n, tint, photo="fabric.linen.jpg", mean=.60, k=2.2, sheen=.3):
    pic = n.img(photo, n.at(k))
    wide = n.noise(n.pos(), 3.2, 5, .6)
    v = n.math("MULTIPLY", n.relative(pic, mean * .62, .55) if photo == "fabric.linen.jpg" else n.relative(pic, mean, .7), n.ramp(wide, .84, 1.12, .25, .75))
    h = n.math("ADD", n.math("MULTIPLY", n.gray(pic), .5), n.math("MULTIPLY", n.noise(n.pos(), 9, 5, .6), .9))
    s = n.principled(n.tint(shaders.lin(tint), v), .95, n.bump(h, .5, .016), spec=.12)
    s.node.inputs["Sheen Weight"].default_value = sheen
    return n.done(s, tint)


def meadow(n):
    """Pelouse vue de loin : trois photos à trois échelles pour effacer la répétition."""
    a, b, c = n.img("leafy.jpg", n.at(.42)), n.img("aerial.jpg", n.at(.11)), n.img("mud.jpg", n.at(.23))
    big = n.noise(n.pos(), .09, 6, .6)
    col = n.mix(n.ramp(big, .15, .6, .35, .65), a, b)
    col = n.mix(n.ramp(n.noise(n.pos(), .31, 7, .65), 0, .55, .56, .72), col, c)
    col = n.n("HueSaturation", {"Color": col, "Hue": n.ramp(big, .515, .54), "Saturation": .95, "Value": n.ramp(big, .8, 1.25)}).outputs[0]
    grass = n.principled(col, .95, n.bump(n.math("ADD", n.gray(a), n.math("MULTIPLY", n.noise(n.pos(), 2.5, 6), .5)), .9, .09), spec=.12)
    # Le terrain lointain passe sous le bassin : on l'ouvre à cet endroit.
    x, y, _ = n.n("SeparateXYZ", {"Vector": n.pos()}).outputs
    near = lambda v, c, half: n.math("LESS_THAN", n.math("ABSOLUTE", n.math("SUBTRACT", v, c)), half)  # noqa: E731
    pool = n.math("MULTIPLY", near(x, 7.0, 5.5), near(y, -16.2, 2.0))
    return n.done(n.n("MixShader", {0: pool, 1: grass, 2: n.n("BsdfTransparent").outputs[0]}).outputs[0])


def soil(n):
    """Terre retournée : couleur et relief."""
    a, b = n.img("soil.jpg", n.at(.33)), n.img("mud.jpg", n.at(.12))
    g = n.noise(n.pos(), .7, 8, .65)
    c = n.tint(n.mix(n.ramp(g, 0, .45, .45, .7), a, b), n.ramp(g, .62, 1.15, .3, .7))
    return c, n.math("ADD", n.noise(n.pos(), 1.7, 9, .68), n.math("MULTIPLY", n.gray(a), 1.1))


SUN = math.radians(-146)  # azimut du soleil, repère Blender
SUN_UP = math.radians(11.4)
SKY_GAIN, SUN_POWER = 3.0, 24.0


def sky(world, folder):
    """Ciel d'hiver photographié ; le soleil, voilé sur la photo, est rendu par une lampe à la même place."""
    t = world.node_tree
    bg = next(q for q in t.nodes if q.type == "BACKGROUND")
    co, mp, en = t.nodes.new("ShaderNodeTexCoord"), t.nodes.new("ShaderNodeMapping"), t.nodes.new("ShaderNodeTexEnvironment")
    en.image = bpy.data.images.load(os.path.join(folder, "sky.hdr"))
    mp.inputs["Rotation"].default_value[2] = math.radians(143.6) - SUN
    # Un peu de chaleur du côté du soleil, sans voile sépia ailleurs.
    hs = t.nodes.new("ShaderNodeHueSaturation")
    hs.inputs["Saturation"].default_value = 1.25
    t.links.new(co.outputs["Generated"], mp.inputs["Vector"])
    t.links.new(mp.outputs[0], en.inputs["Vector"])
    t.links.new(en.outputs[0], hs.inputs["Color"])
    t.links.new(hs.outputs[0], bg.inputs["Color"])
    d = bpy.data.lights.new("Soleil", "SUN")
    d.energy, d.angle, d.color = SUN_POWER, math.radians(1.6), (1, .70, .42)
    o = bpy.data.objects.new("Soleil", d)
    o.rotation_euler = Vector((math.cos(SUN) * math.cos(SUN_UP), math.sin(SUN) * math.cos(SUN_UP), math.sin(SUN_UP))).to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


_cache = {}


def model(name, f, loc, turn=0.0, scale=1.0, tune=None, split=None):
    """Pose un meuble numérisé (origine au sol, au centre). `tune(mat)` ajuste une matière, `split` attribue les îlots."""
    if f not in _cache:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(Photo.dir, "mob", f + ".glb"))
        new = [o for o in bpy.data.objects if o not in before]
        bpy.context.view_layer.update()
        out = []
        for o in new:
            if o.type == "MESH":
                o.data.transform(o.matrix_world)
                if tune:
                    for m in o.data.materials:
                        tune(m)
                if split:
                    split(o.data)
                out.append(o.data)
        for o in new:
            bpy.data.objects.remove(o)
        _cache[f] = out
    for me in _cache[f]:
        o = bpy.data.objects.new(name, me)
        o.matrix_world = Matrix.Translation(loc) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Diagonal((*(scale if isinstance(scale, tuple) else (scale,) * 3), 1))
        bpy.context.scene.collection.objects.link(o)


def recolor(mult=(1, 1, 1), sat=1.0, val=1.0, glow=0.0):
    def f(m):
        t = m.node_tree
        b = next(q for q in t.nodes if q.type == "BSDF_PRINCIPLED")
        if not b.inputs["Base Color"].links:
            return
        src = b.inputs["Base Color"].links[0].from_socket
        h, k = t.nodes.new("ShaderNodeHueSaturation"), t.nodes.new("ShaderNodeMixRGB")
        h.inputs["Saturation"].default_value, h.inputs["Value"].default_value = sat, val
        k.blend_type, k.inputs[0].default_value, k.inputs[2].default_value = "MULTIPLY", 1, (*mult, 1)
        t.links.new(src, h.inputs["Color"])
        t.links.new(h.outputs[0], k.inputs[1])
        t.links.new(k.outputs[0], b.inputs["Base Color"])
        if glow:  # opale : seules les parties claires s'allument
            w, g = t.nodes.new("ShaderNodeRGBToBW"), t.nodes.new("ShaderNodeMath")
            g.operation, g.inputs[1].default_value = "GREATER_THAN", .5
            p = t.nodes.new("ShaderNodeMath")
            p.operation, p.inputs[1].default_value = "MULTIPLY", glow
            t.links.new(src, w.inputs[0])
            t.links.new(w.outputs[0], g.inputs[0])
            t.links.new(g.outputs[0], p.inputs[0])
            b.inputs["Emission Color"].default_value = (1, .78, .52, 1)
            t.links.new(p.outputs[0], b.inputs["Emission Strength"])
    return f
