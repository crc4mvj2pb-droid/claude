"""Flacon MAISON ATLAS — source 3D paramétrique (Blender / Cycles).

Corps cylindrique aplati (section « stade »), verre transparent, bouchon cylindrique
séparé à dessus plat. Unité : 1 = 1 cm. La face avant regarde -Y.
"""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HALF_W, HALF_D, BODY_H = 3.55, 1.5, 8.9      # demi-largeur, demi-profondeur, hauteur du corps
WALL, BASE = 0.34, 1.0                       # épaisseur du verre, culot
NECK_R, CAP_R, CAP_H, COLLAR_H = 0.78, 1.12, 2.35, 0.32
CITIES = {
    "paris":    dict(liquid=(0.90, 0.885, 0.83), tint=(0.62, 0.53, 0.36), accent=(0.40, 0.24, 0.07)),
    "london":   dict(liquid=(0.965, 0.90, 0.76), tint=(0.8, 0.62, 0.33), accent=(0.48, 0.34, 0.15)),
    "rome":     dict(liquid=(0.88, 0.91, 0.70), tint=(0.52, 0.56, 0.22), accent=(0.15, 0.17, 0.05)),
    "tokyo":    dict(liquid=(0.975, 0.845, 0.84), tint=(0.88, 0.5, 0.49), accent=(0.58, 0.27, 0.28)),
    "mexico":   dict(liquid=(0.97, 0.74, 0.50), tint=(0.88, 0.38, 0.13), accent=(0.52, 0.10, 0.03)),
    "new-york": dict(liquid=(0.86, 0.73, 0.56), tint=(0.55, 0.33, 0.15), accent=(0.14, 0.12, 0.10)),
}

def ring(z, inset, n=48, hw=HALF_W, r=HALF_D):
    """Contour stade, réduit de `inset` ; 2n + segments plats."""
    f, rr, pts = hw - r, max(r - inset, 0.001), []
    flat = 14
    for i in range(n + 1):
        a = -math.pi / 2 + math.pi * i / n
        pts.append((f + rr * math.cos(a), rr * math.sin(a), z))
    for i in range(1, flat):
        pts.append((f - 2 * f * i / flat, rr, z))
    for i in range(n + 1):
        a = math.pi / 2 + math.pi * i / n
        pts.append((-f + rr * math.cos(a), rr * math.sin(a), z))
    for i in range(1, flat):
        pts.append((-f + 2 * f * i / flat, -rr, z))
    return pts

def circle(z, r, n=128):
    return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for i in range(n)]

def loft(name, rings, mat, flip=False, smooth=True, cap=True):
    v, f, n = [], [], len(rings[0])
    for r in rings: v += r
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            q = (k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i)
            f.append(q[::-1] if flip else q)
    if cap:
        lo, hi = tuple(range(n))[::-1], tuple((len(rings) - 1) * n + i for i in range(n))
        f += [lo[::-1], hi[::-1]] if flip else [lo, hi]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    if smooth:
        for p in me.polygons: p.use_smooth = len(p.vertices) == 4
    if mat: me.materials.append(mat)
    return o

def bevelled(z0, z1, inset, bot, top, seg=10, make=ring, **k):
    rs = []
    for i in range(seg + 1):
        a = math.pi / 2 * i / seg
        rs.append(make(z0 + bot * (1 - math.sin(a)), inset + bot * (1 - math.cos(a)), **k))
    rs = [make(z0 + bot * (1 - math.cos(math.pi/2*i/seg)), inset + bot * (1 - math.sin(math.pi/2*i/seg)), **k) for i in range(seg + 1)]
    for i in range(1, 16):
        rs.append(make(z0 + bot + (z1 - top - z0 - bot) * i / 16, inset, **k))
    rs += [make(z1 - top * (1 - math.sin(math.pi/2*i/seg)), inset + top * (1 - math.cos(math.pi/2*i/seg)), **k) for i in range(seg + 1)]
    return rs

def cyl(z0, z1, r, bevel, seg=6):
    return bevelled(z0, z1, 0, bevel, bevel, seg, make=lambda z, ins: circle(z, r - ins))

def material(name, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    for k, v in kw.items(): b.inputs[k.replace("_", " ")].default_value = v
    return m

def build(slug, alpha=False, glow=0.0):
    c = CITIES[slug]
    glass = material("glass", Base_Color=(1, 1, 1, 1), Roughness=0.0, IOR=1.5)
    glass.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1
    # légère absorption verte du verre extra-blanc
    va = glass.node_tree.nodes.new("ShaderNodeVolumeAbsorption"); va.inputs["Color"].default_value = (0.93, 0.98, 0.95, 1); va.inputs["Density"].default_value = 0.05
    glass.node_tree.links.new(va.outputs[0], glass.node_tree.nodes["Material Output"].inputs["Volume"])
    liq = material("liquid", Base_Color=(1, 1, 1, 1), Roughness=0.0, IOR=1.36)
    liq.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 1
    vb = liq.node_tree.nodes.new("ShaderNodeVolumeAbsorption"); vb.inputs["Color"].default_value = (*c["liquid"], 1); vb.inputs["Density"].default_value = 0.34
    liq.node_tree.links.new(vb.outputs[0], liq.node_tree.nodes["Material Output"].inputs["Volume"])
    if alpha:  # fond transparent : la teinte du jus est portée par la matière elle-même (absorption neutre + émission)
        n = liq.node_tree; SIG = 0.17
        vb.inputs["Color"].default_value = (0, 0, 0, 1); vb.inputs["Density"].default_value = SIG
        em = n.nodes.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (*c["tint"], 1); em.inputs["Strength"].default_value = SIG * 1.15
        ad = n.nodes.new("ShaderNodeAddShader"); n.links.new(vb.outputs[0], ad.inputs[0]); n.links.new(em.outputs[0], ad.inputs[1])
        n.links.new(ad.outputs[0], n.nodes["Material Output"].inputs["Volume"])
    cap = material("cap", Base_Color=(0.012, 0.0115, 0.011, 1), Roughness=0.28, Metallic=0.0, IOR=1.5)
    cap.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value = 0.6
    cap.node_tree.nodes["Principled BSDF"].inputs["Coat Roughness"].default_value = 0.08
    collar = material("collar", Base_Color=(0.55, 0.53, 0.49, 1), Roughness=0.22, Metallic=1.0)
    tube = material("tube", Base_Color=(0.9, 0.9, 0.9, 1), Roughness=0.15, IOR=1.4)
    tube.node_tree.nodes["Principled BSDF"].inputs["Transmission Weight"].default_value = 0.9
    label = material("label", Roughness=0.72)
    nt = label.node_tree; tx = nt.nodes.new("ShaderNodeTexImage")
    tx.image = bpy.data.images.load(f"{ROOT}/public/labels/{slug}.png"); nt.links.new(tx.outputs[0], nt.nodes["Principled BSDF"].inputs["Base Color"])

    if not alpha:  # très légère luminescence du jus, pour qu'il garde sa couleur à contre-jour
        n = liq.node_tree; em = n.nodes.new("ShaderNodeEmission"); em.inputs["Color"].default_value = (*c["tint"], 1); em.inputs["Strength"].default_value = glow
        ad = n.nodes.new("ShaderNodeAddShader"); n.links.new(vb.outputs[0], ad.inputs[0]); n.links.new(em.outputs[0], ad.inputs[1]); n.links.new(ad.outputs[0], n.nodes["Material Output"].inputs["Volume"])
    if not alpha:  # laisse passer la lumière directe à travers le verre (ombre colorée, sans bruit de caustiques)
        for m, col in ((glass, (0.94, 0.95, 0.94)), (liq, tuple(x ** 0.9 for x in c["liquid"]))):
            n = m.node_tree; out = n.nodes["Material Output"]; surf = out.inputs["Surface"].links[0].from_socket
            lp = n.nodes.new("ShaderNodeLightPath"); tr = n.nodes.new("ShaderNodeBsdfTransparent"); mx = n.nodes.new("ShaderNodeMixShader")
            tr.inputs["Color"].default_value = (*col, 1)
            n.links.new(lp.outputs["Is Shadow Ray"], mx.inputs[0]); n.links.new(surf, mx.inputs[1]); n.links.new(tr.outputs[0], mx.inputs[2]); n.links.new(mx.outputs[0], out.inputs["Surface"])
    root = bpy.data.objects.new("Flacon", None); bpy.context.collection.objects.link(root)
    parts = []
    parts.append(loft("Glass", bevelled(0, BODY_H, 0, 0.16, 0.42), glass))
    inner_hw = HALF_W - WALL; inner_r = HALF_D - WALL
    ir = lambda z, ins: ring(z, ins, hw=inner_hw, r=inner_r)
    parts.append(loft("GlassInner", bevelled(BASE, BODY_H - WALL, 0, 0.5, 0.34, make=ir), glass, flip=True))
    LV = BODY_H - 1.45
    lr = lambda z, ins: ring(z, ins - 0.012, hw=inner_hw, r=inner_r)
    lrs = bevelled(BASE - 0.012, LV + 0.6, 0, 0.5, 0.02, make=lr)
    lrs = [r for r in lrs if r[0][2] < LV - 0.05] + [lr(LV, 0), lr(LV + 0.05, 0.004), lr(LV + 0.03, 0.05), lr(LV, 0.14)]
    parts.append(loft("Liquid", lrs, liq))
    parts.append(loft("Tube", [circle(BASE + 0.1, 0.1, 24), circle(BODY_H - WALL, 0.1, 24)], tube))
    parts.append(loft("Pump", cyl(BODY_H - 1.0, BODY_H + 0.05, 0.42, 0.05), collar))
    parts.append(loft("Collar", cyl(BODY_H - 0.005, BODY_H + COLLAR_H, NECK_R + 0.08, 0.05), collar))
    parts.append(loft("Cap", cyl(BODY_H + COLLAR_H + 0.03, BODY_H + COLLAR_H + 0.03 + CAP_H, CAP_R, 0.07), cap))
    # étiquette : feuille mince posée sur la face avant plane
    w, h, cz, y = 1.52, 1.52 * 1.3, 4.25, -HALF_D - 0.012
    me = bpy.data.meshes.new("Label"); b = 0.012
    vs = [(-w, y, cz - h), (w, y, cz - h), (w, y, cz + h), (-w, y, cz + h)] + [(sx * w, -HALF_D, cz + sz * h) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    me.from_pydata(vs, [], [(0, 1, 2, 3), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])
    uv = me.uv_layers.new(name="UVMap")
    for li, l in enumerate(me.loops):
        x, _, z = me.vertices[l.vertex_index].co; uv.data[li].uv = ((x + w) / (2 * w), (z - cz + h) / (2 * h))
    me.materials.append(label); lo = bpy.data.objects.new("Label", me); bpy.context.collection.objects.link(lo); parts.append(lo)
    for p in parts: p.parent = root
    return root

def reset(samples=96, w=640, h=1000, transparent=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = "CYCLES"; c = s.cycles
    c.device = "CPU"; c.samples = samples; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"
    c.use_adaptive_sampling = True; c.adaptive_threshold = 0.04
    c.max_bounces = 16; c.transmission_bounces = 16; c.transparent_max_bounces = 12; c.glossy_bounces = 6
    c.caustics_reflective = False; c.caustics_refractive = True; c.sample_clamp_indirect = 4
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.render.film_transparent = transparent; c.film_transparent_glass = transparent; c.film_transparent_roughness = 0.1
    s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
    s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    s.render.use_persistent_data = True
    return s

def area(name, loc, target, size, power, color=(1, 1, 1), size_y=None):
    l = bpy.data.lights.new(name, "AREA"); l.energy = power; l.color = color; l.size = size
    if size_y: l.shape = "RECTANGLE"; l.size_y = size_y
    o = bpy.data.objects.new(name, l); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o); return o

def camera(loc, target, lens=85, fstop=None, focus=None):
    d = bpy.data.cameras.new("Cam"); d.lens = lens; d.clip_end = 2000
    o = bpy.data.objects.new("Cam", d); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(o); bpy.context.scene.camera = o
    if fstop: d.dof.use_dof = True; d.dof.aperture_fstop = fstop; d.dof.focus_distance = focus or (Vector(target) - Vector(loc)).length
    return o
