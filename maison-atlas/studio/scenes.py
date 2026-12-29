"""Rendus de campagne. Usage :
  python studio/scenes.py heures  <sortie> [villes…]            même décor, six heures du jour (hero)
  python studio/scenes.py portrait <sortie> <photos> [villes…]  flacon devant sa ville
Variables : SCALE (0-1), SPP."""
import sys, math, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, flacon as F
from mathutils import Vector
SCALE, SPP = float(os.environ.get("SCALE", 1)), int(os.environ.get("SPP", 96))

def stone(name, col, rough=0.6, scale=0.35, bump=0.12, wet=0.0, veins=0.0):
    m = F.material(name, Roughness=rough); n = m.node_tree; b = n.nodes["Principled BSDF"]; L = n.links.new
    tc = n.nodes.new("ShaderNodeTexCoord"); mp = n.nodes.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (scale, scale, scale * 2.4); L(tc.outputs["Object"], mp.inputs[0])
    a = n.nodes.new("ShaderNodeTexNoise"); a.inputs["Scale"].default_value = 1.0; a.inputs["Detail"].default_value = 9; a.inputs["Roughness"].default_value = 0.62; a.inputs["Distortion"].default_value = 0.5 + veins * 2; L(mp.outputs[0], a.inputs[0])
    g = n.nodes.new("ShaderNodeTexNoise"); g.inputs["Scale"].default_value = 26; g.inputs["Detail"].default_value = 6; L(mp.outputs[0], g.inputs[0])
    r = n.nodes.new("ShaderNodeValToRGB"); d = 0.72 - 0.25 * veins
    r.color_ramp.elements[0].position = 0.36; r.color_ramp.elements[0].color = (*[c * d for c in col], 1); r.color_ramp.elements[1].position = 0.62; r.color_ramp.elements[1].color = (*col, 1)
    L(a.outputs[0], r.inputs[0]); L(r.outputs[0], b.inputs["Base Color"])
    bp = n.nodes.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.12; L(g.outputs[0], bp.inputs["Height"]); L(bp.outputs[0], b.inputs["Normal"])
    if wet:
        rr = n.nodes.new("ShaderNodeValToRGB"); rr.color_ramp.elements[0].position = 0.42; rr.color_ramp.elements[0].color = (0.03,) * 3 + (1,); rr.color_ramp.elements[1].position = 0.60; rr.color_ramp.elements[1].color = (0.42 * (1.2 - wet),) * 3 + (1,)
        L(a.outputs[0], rr.inputs[0]); L(rr.outputs[0], b.inputs["Roughness"]); b.inputs["Coat Weight"].default_value = wet; b.inputs["Coat Roughness"].default_value = 0.03
    return m

def box(name, lo, hi, mat, bev=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=[(a + b) / 2 for a, b in zip(lo, hi)]); o = bpy.context.object
    o.scale = [b - a for a, b in zip(lo, hi)]; bpy.ops.object.transform_apply(location=False, scale=True); o.name = name; o.data.materials.append(mat)
    if bev: md = o.modifiers.new("b", "BEVEL"); md.width = bev; md.segments = 4
    return o

def sun(direction, power, color, angle=0.6):
    l = bpy.data.lights.new("Sun", "SUN"); l.energy = power; l.color = color; l.angle = math.radians(angle)
    o = bpy.data.objects.new("Sun", l); o.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler(); bpy.context.collection.objects.link(o); return o

def world(col, k):
    w = bpy.data.worlds.new("W"); bpy.context.scene.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (*col, 1); w.node_tree.nodes["Background"].inputs[1].default_value = k

def gobo(direction, dist, target, kind, seed=1):
    """Cache placé sur le trajet du soleil : fenêtre, feuillage, branches ou façades."""
    import random; R = random.Random(seed)
    d = Vector(direction).normalized(); q = d.to_track_quat("-Z", "Y"); c = Vector(target) - d * dist
    X, Y = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0)); vs, fs = [], []
    def quad(pts):
        i = len(vs); vs.extend([tuple(c + X * x + Y * y) for x, y in pts]); fs.append(tuple(range(i, i + len(pts))))
    def rect(x0, y0, x1, y1): quad([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
    def leaf(x, y, a, l, w):
        ca, sa = math.cos(a), math.sin(a)
        quad([(x + u * l * ca - v * w * sa, y + u * l * sa + v * w * ca) for u, v in ((0, 0), (.25, .8), (.55, .9), (1, 0), (.55, -.9), (.25, -.8))])
    BIG = 120
    if kind == "window":
        W, H = 9, 15
        rect(-BIG, -BIG, -W, BIG); rect(W, -BIG, BIG, BIG); rect(-W, H, W, BIG); rect(-W, -BIG, W, -H)
        rect(-.35, -H, .35, H); [rect(-W, y - .3, W, y + .3) for y in (-5, 5)]
    if kind == "facades":
        for x0, x1 in ((-BIG, -13), (-5.4, -2.2), (3.2, 4.6), (12, BIG)): rect(x0, -BIG, x1, BIG)
        rect(-13, 9, -5.4, BIG)
    if kind == "olive":
        for _ in range(62):
            x, y, a = R.uniform(-22, 20), R.uniform(-6, 24), R.uniform(-.7, .7) + (math.pi if R.random() < .5 else 0)
            if (x - 0) ** 2 / 30 + (y - 0) ** 2 / 26 < 1: continue
            for k in range(13): leaf(x + math.cos(a) * k * .62, y + math.sin(a) * k * .62, a + (.75 if k % 2 else -.75), 2.0, .24)
    if kind == "sakura":
        for _ in range(9):
            x, y, a = R.uniform(-26, 14), R.uniform(3, 22), R.uniform(-.5, .3)
            for k in range(46):
                x += math.cos(a) * .5; y += math.sin(a) * .5; a += R.uniform(-.12, .12); rect(x - .3, y - .07, x + .3, y + .07)
                if R.random() < .55:
                    fx, fy = x + R.uniform(-1, 1), y + R.uniform(-1, 1)
                    for j in range(5): leaf(fx, fy, j * 1.257 + a, .62, .3)
    me = bpy.data.meshes.new("Gobo"); me.from_pydata(vs, [], fs); o = bpy.data.objects.new("Gobo", me); bpy.context.collection.objects.link(o)
    me.materials.append(F.material("g", Base_Color=(0, 0, 0, 1))); o.visible_camera = o.visible_glossy = o.visible_transmission = o.visible_diffuse = False

H = {  # direction du soleil, puissance, couleur, cache, distance, ciel, puissance ciel, exposition, humidité
    "tokyo":    dict(d=(1.0, .95, -.62), p=5.2, c=(1, .93, .86), g="sakura", a=1.0, w=(.97, .94, .95), k=.60, e=.12, glow=.05),
    "rome":     dict(d=(1.0, .85, -.95), p=6.6, c=(1, .95, .84), g="olive", a=.9, w=(.96, .97, .90), k=.52, e=.10, glow=.045),
    "new-york": dict(d=(-1.0, .8, -.72), p=6.4, c=(1, .94, .83), g="facades", a=.5, w=(.94, .94, .95), k=.42, e=.08, glow=.04),
    "mexico":   dict(d=(-1.0, .55, -.26), p=6.8, c=(1, .50, .20), g="window", a=1.4, w=(.98, .60, .50), k=.30, e=.05, glow=.05),
    "london":   dict(d=None, w=(1, .80, .58), k=.08, e=.15, glow=.03),
    "paris":    dict(d=None, w=(.42, .52, .72), k=.06, e=.45, wet=.9, glow=.02),
}

def heures(out, cities):
    for slug in cities or H:
        h = H[slug]; s = F.reset(SPP, int(2400 * SCALE), int(1350 * SCALE), False); s.cycles.caustics_refractive = False
        root = F.build(slug, glow=h.get("glow", 0) * .4); root.rotation_euler = (0, 0, math.radians(13))
        wet = h.get("wet", 0)
        wall = stone("wall", (.76, .70, .61) if not wet else (.20, .185, .165), .85, .05, .10); led = stone("ledge", (.70, .64, .55) if not wet else (.13, .122, .11), .5, .16, .16, wet=wet, veins=.35)
        box("Wall", (-90, 13, -20), (90, 15, 90), wall); box("Ledge", (-90, -14, -30), (90, 13.2, 0), led, .25)
        box("Block", (-34, 5.2, 0), (-14.5, 13, 6.2), led, .18)
        world(h["w"], h["k"]); s.view_settings.exposure = h["e"]
        if h["d"]:
            sun(h["d"], h["p"], h["c"], h["a"]); gobo(h["d"], 42, (0, 3, 3.6), h["g"], 4)
            sd = -1 if h["d"][0] > 0 else 1
            F.area("Fill", (-sd * 34, -26, 16), (0, 0, 5), 14, 2600 if slug != "mexico" else 1500, h["w"], 20)
        elif slug == "london":
            F.area("Lamp", (-26, 2, 21), (-6, 9, 2), 5, 5200, (1, .66, .34)); F.area("Lamp2", (24, -20, 15), (0, 0, 5), 3, 2300, (1, .78, .52), 14); F.area("Rim", (16, 9, 17), (0, 0, 5), 3, 900, (1, .82, .6))
        else:
            F.area("Lamp", (-30, 6, 15), (-3, 8, 1), 1.6, 5200, (1, .58, .22), 9); F.area("Rim", (20, 7, 13), (0, 0, 6), 2, 2100, (1, .68, .36), 14); F.area("Moon", (6, -34, 26), (0, 0, 5), 12, 1700, (.62, .74, 1)); F.area("Strip", (-15, -14, 7), (0, 0, 5), 1, 520, (1, .74, .45), 16)
        F.camera((-4.7, -58, 8.2), (-4.7, 0, 4.7), 104, 0.05, 54.6)
        render(s, f"{out}/{slug}.png", slug)

P = {  # sol, luminosité du fond, exposition, lumière clé
    "paris":    dict(col=(.10, .095, .09), wet=.95, r=.3, b=2.0, key=(1, .70, .40), kp=2000, cool=(.55, .68, 1), y=.02),
    "london":   dict(col=(.80, .755, .68), wet=.0, r=.12, b=1.1, key=(1, .84, .62), kp=2300, cool=(1, .9, .76), veins=1, y=.0),
    "rome":     dict(col=(.72, .665, .56), wet=0, r=.75, b=1.25, key=(1, .95, .82), kp=5200, cool=(.86, .95, .84), y=.0),
    "tokyo":    dict(col=(.66, .60, .54), wet=0, r=.5, b=1.0, key=(1, .95, .92), kp=4200, cool=(.95, .93, 1), y=.0),
    "mexico":   dict(col=(.50, .30, .21), wet=0, r=.8, b=1.35, key=(1, .56, .24), kp=4600, cool=(1, .66, .55), y=.0),
    "new-york": dict(col=(.40, .385, .36), wet=0, r=.6, b=1.1, key=(1, .94, .84), kp=5000, cool=(.8, .88, 1), y=.0),
}

def portrait(out, photos, cities):
    for slug in cities or P:
        c = P[slug]; s = F.reset(SPP, int(1440 * SCALE), int(1800 * SCALE), False); s.cycles.caustics_refractive = False
        root = F.build(slug, glow=.0016 if slug == "paris" else .012); root.rotation_euler = (0, 0, math.radians(-14))
        box("Ledge", (-60, -30, -12), (60, 9, 0), stone("ledge", c["col"], c["r"], .16, .18, wet=c["wet"], veins=c.get("veins", .3)), .3)
        img = bpy.data.images.load(f"{photos}/{slug}.jpg"); m = bpy.data.materials.new("bg"); m.use_nodes = True; n = m.node_tree; n.nodes.clear()
        t = n.nodes.new("ShaderNodeTexImage"); t.image = img; t.extension = "EXTEND"; e = n.nodes.new("ShaderNodeEmission"); e.inputs[1].default_value = c["b"]; o = n.nodes.new("ShaderNodeOutputMaterial")
        g = n.nodes.new("ShaderNodeGamma"); g.inputs[1].default_value = 1.12; n.links.new(t.outputs[0], g.inputs[0]); n.links.new(g.outputs[0], e.inputs[0]); n.links.new(e.outputs[0], o.inputs[0])
        W = 90; Hh = W * img.size[1] / img.size[0]
        me = bpy.data.meshes.new("BG"); z0 = 14 - Hh / 2 + c["y"] * Hh; me.from_pydata([(-W / 2, 75, z0), (W / 2, 75, z0), (W / 2, 75, z0 + Hh), (-W / 2, 75, z0 + Hh)], [], [(0, 1, 2, 3)])
        uv = me.uv_layers.new(); [setattr(uv.data[i], "uv", p) for i, p in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]; me.materials.append(m)
        bpy.context.collection.objects.link(bpy.data.objects.new("BG", me))
        world(c["cool"], .10 if slug == "paris" else .34)
        F.area("Key", (-22, 6, 17), (0, 0, 5), 3, c["kp"], c["key"], 12); F.area("Rim", (19, 9, 13), (0, 0, 6), 2, c["kp"] * .6, c["key"], 14); F.area("Front", (7, -36, 24), (0, 0, 5), 9, 2600, c["cool"])
        F.camera((0, -44, 6.6), (0, 0, 4.6), 104, 0.05, 40.6)
        render(s, f"{out}/{slug}.png", slug)

def render(s, path, slug):
    if os.path.exists(path): return
    for o in bpy.data.objects:
        if o.type == "LIGHT": o.visible_camera = False
        if o.type == "LIGHT" and o.name in ("Front", "Fill", "Moon"): o.visible_transmission = False
    os.makedirs(os.path.dirname(path), exist_ok=True); s.render.filepath = os.path.abspath(path); t = time.time(); bpy.ops.render.render(write_still=True); print("SCENE", slug, round(time.time() - t), flush=True)

if __name__ == "__main__":
    if sys.argv[1] == "heures": heures(sys.argv[2], sys.argv[3:])
    else: portrait(sys.argv[2], sys.argv[3], sys.argv[4:])
