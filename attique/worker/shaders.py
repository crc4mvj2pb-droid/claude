"""Bibliothèque de matières Cycles : une par identifiant du catalogue `src/engine/materials.ts`.

Les coordonnées UV des maillages sont en mètres, les motifs sont donc à l'échelle réelle.
"""
import bpy


def lin(h):
    v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v) + (1,)


class Net:
    def __init__(self, name):
        self.mat = bpy.data.materials.new("cy_" + name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.t.nodes.clear()
        self.out = self.t.nodes.new("ShaderNodeOutputMaterial")
        self._uv = None

    def n(self, kind, inputs=None, **props):
        node = self.t.nodes.new("ShaderNode" + kind)
        for k, v in props.items():
            setattr(node, k, v)
        for k, v in (inputs or {}).items():
            self.set(node.inputs[k], v)
        return node

    def set(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, sock)
        else:
            sock.default_value = v

    @property
    def uv(self):
        if not self._uv:
            self._uv = self.n("TexCoord").outputs["UV"]
        return self._uv

    def pos(self):
        return self.n("NewGeometry").outputs["Position"]

    def math(self, op, a, b=0.0):
        m = self.n("Math", operation=op)
        self.set(m.inputs[0], a)
        self.set(m.inputs[1], b)
        return m.outputs[0]

    def scale(self, vec, s):
        return self.n("Mapping", {"Vector": vec, "Scale": s}).outputs[0]

    def noise(self, vec, scale, detail=4, rough=.55):
        return self.n("TexNoise", {"Vector": vec, "Scale": scale, "Detail": detail, "Roughness": rough}).outputs["Fac" if "Fac" in self.n("TexNoise").outputs else 0]

    def ramp(self, fac, a, b, lo=0.0, hi=1.0):
        r = self.n("MapRange", {"Value": fac, "From Min": lo, "From Max": hi, "To Min": a, "To Max": b})
        return r.outputs[0]

    def tint(self, color, value):
        """Module la luminosité d'une couleur par un facteur scalaire."""
        return self.n("HueSaturation", {"Color": color, "Value": value}).outputs[0]

    def bump(self, height, strength=.3, dist=.01, normal=None):
        i = {"Height": height, "Strength": strength, "Distance": dist}
        if normal:
            i["Normal"] = normal
        return self.n("Bump", i).outputs[0]

    def principled(self, color, rough, normal=None, metal=0.0, spec=None):
        i = {"Base Color": color, "Roughness": rough, "Metallic": metal}
        if normal:
            i["Normal"] = normal
        if spec is not None:
            i["Specular IOR Level"] = spec
        return self.n("BsdfPrincipled", i).outputs[0]

    def done(self, shader):
        self.t.links.new(shader, self.out.inputs["Surface"])
        return self.mat


def boards(n, color, rough, width, along, gap=.05, length=0.0, var=.3, metal=0.0):
    """Lames : `along` = 'v' (verticales) ou 'u'. Teinte et veinage propres à chaque lame."""
    sep = n.n("SeparateXYZ", {"Vector": n.uv})
    a, b = (sep.outputs[0], sep.outputs[1]) if along == "v" else (sep.outputs[1], sep.outputs[0])
    cell = n.math("DIVIDE", a, width)
    idx = n.math("FLOOR", cell)
    fr = n.math("FRACT", cell)
    edge = n.math("MINIMUM", fr, n.math("SUBTRACT", 1.0, fr))
    joint = n.ramp(edge, 0, 1, 0, gap)
    seed = idx
    if length:
        shift = n.n("TexWhiteNoise", {"W": idx}, noise_dimensions="1D").outputs[0]
        row = n.math("ADD", n.math("DIVIDE", b, length), n.math("MULTIPLY", shift, 7.3))
        seed = n.math("ADD", n.math("MULTIPLY", idx, 13.7), n.math("FLOOR", row))
        fb = n.math("FRACT", row)
        eb = n.math("MINIMUM", fb, n.math("SUBTRACT", 1.0, fb))
        joint = n.math("MINIMUM", joint, n.ramp(eb, 0, 1, 0, gap * width / length))
    rnd = n.n("TexWhiteNoise", {"W": seed}, noise_dimensions="1D").outputs[0]
    v = n.n("CombineXYZ", {"X": n.math("MULTIPLY", a, 38.0), "Y": n.math("MULTIPLY", b, 1.6), "Z": n.math("MULTIPLY", seed, 3.1)}).outputs[0]
    grain = n.noise(v, 1.0, 6, .6)
    val = n.math("ADD", n.ramp(rnd, 1 - var, 1 + var), n.ramp(grain, -.35, .35, .3, .7))
    col = n.tint(color, n.math("MULTIPLY", val, n.ramp(joint, .25, 1)))
    h = n.math("ADD", joint, n.math("MULTIPLY", grain, .08))
    return n.principled(col, rough, n.bump(h, .6, .006), metal)


def make(mid, spec, night):
    n = Net(mid)
    c, rough, tex, metal = lin(spec["color"]), spec["rough"], spec["texture"], spec.get("metal", 0) or 0
    if tex == "glass":
        # Vitrage architectural : reflet de Fresnel sur transparence, sans caustiques.
        # Vu de l'intérieur, l'indice s'inverse : sans cela la vitre fait miroir au-delà de 43 degrés.
        back = n.n("NewGeometry").outputs["Backfacing"]
        fr = n.n("Fresnel", {"IOR": n.ramp(back, 1.45, 1 / 1.45)}).outputs[0]
        fac = n.math("ADD", n.math("MULTIPLY", fr, 1.15), .02)
        tr = n.n("BsdfTransparent", {"Color": (.93, .97, .97, 1)}).outputs[0]
        gl = n.n("BsdfGlossy", {"Roughness": 0.0, "Color": (1, 1, 1, 1)}).outputs[0]
        m = n.done(n.n("MixShader", {0: fac, 1: tr, 2: gl}).outputs[0])
        return m
    if tex == "water":
        p = n.pos()
        h = n.math("ADD", n.noise(p, 1.1, 2), n.math("MULTIPLY", n.noise(p, 5.0, 2), .22))
        nor = n.bump(h, .10, .10)
        fr = n.n("Fresnel", {"IOR": 1.33, "Normal": nor}).outputs[0]
        tr = n.n("BsdfTransparent", {"Color": (.42, .74, .80, 1)}).outputs[0]
        gl = n.n("BsdfGlossy", {"Roughness": 0.0, "Normal": nor}).outputs[0]
        return n.done(n.n("MixShader", {0: n.math("MINIMUM", n.math("MULTIPLY", fr, 1.25), 1.0), 1: tr, 2: gl}).outputs[0])
    if tex == "leaf":
        rnd = n.n("NewGeometry").outputs["Random Per Island"]
        col = n.n("HueSaturation", {"Color": c, "Hue": n.ramp(rnd, .47, .525), "Value": n.ramp(rnd, .55, 1.35)}).outputs[0]
        a = n.principled(col, .55, spec=.25)
        b = n.n("BsdfTranslucent", {"Color": n.tint(col, 1.25)}).outputs[0]
        return n.done(n.n("MixShader", {0: .35, 1: a, 2: b}).outputs[0])
    if tex == "grass":
        p = n.pos()
        v = n.math("ADD", n.math("MULTIPLY", n.noise(p, .35, 3), .6), n.math("MULTIPLY", n.noise(p, 28.0, 3), .4))
        return n.done(n.principled(n.tint(c, n.ramp(v, .5, 1.25, .3, .7)), 1.0, n.bump(v, .5, .03), spec=.1))
    if tex == "plaster":
        p = n.pos()
        big, fine = n.noise(p, .5, 4), n.noise(p, 90.0, 3)
        return n.done(n.principled(n.tint(c, n.ramp(big, .94, 1.05, .3, .7)), rough, n.bump(fine, .12, .004), spec=.3))
    if tex == "concrete":
        p = n.pos()
        b = n.n("TexBrick", {"Vector": n.uv, "Scale": 1.0, "Mortar Size": .006, "Brick Width": 2.4, "Row Height": 1.2, "Color1": (1, 1, 1, 1), "Color2": (.9, .9, .9, 1), "Mortar": (.35, .35, .35, 1)}, offset=0.0)
        val = n.math("ADD", n.ramp(n.noise(p, 1.3, 7, .65), .82, 1.14, .25, .75), 0)
        sep = n.n("SeparateColor", {"Color": b.outputs["Color"]}).outputs[0]
        return n.done(n.principled(n.tint(c, n.math("MULTIPLY", val, sep)), rough, n.bump(sep, .25, .006)))
    if tex == "planks":
        # Bardage vertical en façade, lames de terrasse au sol.
        return n.done(boards(n, c, rough, .13 if mid != "deck" else .14, "v", .06, 0 if mid != "deck" else 2.6))
    if tex == "parquet":
        return n.done(boards(n, c, rough, .15, "u", .02, 1.5, .18))
    if tex == "metal":
        return n.done(boards(n, c, rough, .5, "u" if mid == "roof-zinc" else "v", .035, 0, .05, metal))
    if tex in ("brick", "slate", "tile"):
        bw, bh, ms, off = {"brick": (.22, .068, .008, .5), "slate": (.24, .16, .003, .5), "tile": (.8, .8, .003, 0.0)}[tex]
        if mid == "pool-liner":
            bw = bh = .3
        k = .72 if tex != "tile" else .95
        b = n.n("TexBrick", {"Vector": n.uv, "Scale": 1.0, "Mortar Size": ms, "Brick Width": bw, "Row Height": bh, "Bias": 0.0,
                             "Color1": tuple(x * k for x in c[:3]) + (1,), "Color2": tuple(min(1, x * (2 - k)) for x in c[:3]) + (1,),
                             "Mortar": {"brick": (.42, .40, .37, 1), "slate": tuple(x * .3 for x in c[:3]) + (1,), "tile": (.45, .45, .43, 1)}[tex]}, offset=off)
        p = n.noise(n.pos(), 22.0, 5)
        col = n.tint(b.outputs["Color"], n.ramp(p, .82, 1.16, .3, .7))
        h = n.math("SUBTRACT", n.math("MULTIPLY", p, .25), b.outputs["Fac"])
        if tex == "slate":
            sy = n.math("FRACT", n.math("DIVIDE", n.n("SeparateXYZ", {"Vector": n.uv}).outputs[1], bh))
            h = n.math("SUBTRACT", h, sy)
        return n.done(n.principled(col, rough, n.bump(h, .5 if tex != "tile" else .15, .008)))
    if tex == "tiles":
        # Tuiles canal : profil ondulé, rangs décalés, teintes nuancées.
        s = n.n("SeparateXYZ", {"Vector": n.uv})
        cu, cv = n.math("DIVIDE", s.outputs[0], .21), n.math("DIVIDE", s.outputs[1], .33)
        idx = n.math("ADD", n.math("MULTIPLY", n.math("FLOOR", cu), 17.3), n.math("FLOOR", cv))
        rnd = n.n("TexWhiteNoise", {"W": idx}, noise_dimensions="1D").outputs[0]
        wave = n.math("ABSOLUTE", n.math("SINE", n.math("MULTIPLY", cu, 3.14159)))
        row = n.math("FRACT", cv)
        h = n.math("SUBTRACT", wave, n.math("MULTIPLY", row, .35))
        val = n.math("MULTIPLY", n.ramp(rnd, .7, 1.3), n.ramp(wave, .35, 1.05, 0, .5))
        return n.done(n.principled(n.tint(c, val), rough, n.bump(h, .9, .05)))
    if tex == "stone":
        v = n.n("Mapping", {"Vector": n.uv, "Scale": (2.1, 4.4, 1)}).outputs[0]
        dn = n.n("TexNoise", {"Vector": n.uv, "Scale": 5.0}).outputs["Color"]
        v = n.n("VectorMath", {0: v, 1: n.n("VectorMath", {0: dn, "Scale": .35}, operation="SCALE").outputs[0]}, operation="ADD").outputs[0]
        cell = n.n("TexVoronoi", {"Vector": v, "Scale": 1.0, "Randomness": .75}, voronoi_dimensions="2D")
        edge = n.n("TexVoronoi", {"Vector": v, "Scale": 1.0, "Randomness": .75}, voronoi_dimensions="2D", feature="DISTANCE_TO_EDGE").outputs["Distance"]
        r = n.n("SeparateColor", {"Color": cell.outputs["Color"]}).outputs[0]
        g = n.noise(n.pos(), 18.0, 6, .65)
        val = n.math("MULTIPLY", n.ramp(r, .62, 1.22), n.ramp(g, .75, 1.25, .3, .7))
        face = n.ramp(edge, 0, 1, .02, .11)
        col = n.n("Mix", {"Factor": face, "A": (.46, .42, .36, 1), "B": n.tint(c, val)}, data_type="RGBA") if False else None
        mix = n.t.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        n.set(mix.inputs[0], face)
        n.set(mix.inputs[6], (.44, .40, .34, 1))
        n.set(mix.inputs[7], n.tint(c, val))
        h = n.math("ADD", n.math("MULTIPLY", face, 1.0), n.math("MULTIPLY", g, .5))
        return n.done(n.principled(mix.outputs[2], rough, n.bump(h, .7, .02)))
    if tex == "gravel":
        v = n.n("TexVoronoi", {"Vector": n.pos(), "Scale": 38.0})
        r = n.n("SeparateColor", {"Color": v.outputs["Color"]}).outputs[0]
        return n.done(n.principled(n.tint(c, n.ramp(r, .55, 1.25)), rough, n.bump(n.math("SUBTRACT", 1.0, v.outputs["Distance"]), .8, .015)))
    if tex == "fabric":
        g = n.noise(n.pos(), 260.0, 2)
        return n.done(n.principled(n.tint(c, n.ramp(g, .85, 1.12, .3, .7)), .98, n.bump(g, .3, .002), spec=.1))
    if mid == "fabric-white" and night:
        pass
    return n.done(n.principled(c, rough, metal=metal))
