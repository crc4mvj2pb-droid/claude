"""Flacon MAISON ATLAS : source 3D paramétrique (Blender / Cycles).

Deux cylindres superposés : un corps rond, large et bas, en verre transparent ; un bouchon
rond, plus petit et bas, à dessus plat. Aucune face plane. Unité : 1 = 1 cm. L'avant regarde -Y.
"""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BODY_R, BODY_H, SHOULDER = 3.6, 4.5, 0.55    # rayon, hauteur et arrondi d'épaule du corps
WALL, BASE = 0.32, 0.72                      # épaisseur du verre, culot
CAP_R, CAP_H = 1.85, 1.45                     # bouchon
NECK_R, COLLAR_H = 1.25, 0.16                # bague entre les deux cylindres
LABEL_W, LABEL_H, LABEL_Z = 3.25, 2.5, 2.12  # étiquette, courbée sur le corps
TOTAL_H = BODY_H + COLLAR_H + 0.03 + CAP_H
CITIES = {
    "paris":    dict(liquid=(0.90, 0.885, 0.83), tint=(0.62, 0.53, 0.36), accent=(0.40, 0.24, 0.07)),
    "london":   dict(liquid=(0.965, 0.90, 0.76), tint=(0.8, 0.62, 0.33), accent=(0.48, 0.34, 0.15)),
    "rome":     dict(liquid=(0.88, 0.91, 0.70), tint=(0.52, 0.56, 0.22), accent=(0.15, 0.17, 0.05)),
    "tokyo":    dict(liquid=(0.975, 0.845, 0.84), tint=(0.88, 0.5, 0.49), accent=(0.58, 0.27, 0.28)),
    "mexico":   dict(liquid=(0.97, 0.74, 0.50), tint=(0.88, 0.38, 0.13), accent=(0.52, 0.10, 0.03)),
    "new-york": dict(liquid=(0.86, 0.73, 0.56), tint=(0.55, 0.33, 0.15), accent=(0.14, 0.12, 0.10)),
}

def circle(z, r, n=192):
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

def bevelled(z0, z1, inset, bot, top, seg=10, make=None, **k):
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
    vb = liq.node_tree.nodes.new("ShaderNodeVolumeAbsorption"); vb.inputs["Color"].default_value = (*c["liquid"], 1); vb.inputs["Density"].default_value = 0.13
    liq.node_tree.links.new(vb.outputs[0], liq.node_tree.nodes["Material Output"].inputs["Volume"])
    if alpha:  # fond transparent : la teinte du jus est portée par la matière elle-même (absorption neutre + émission)
        n = liq.node_tree; SIG = 0.08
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
    body = lambda z, ins: circle(z, BODY_R - ins)
    parts.append(loft("Glass", bevelled(0, BODY_H, 0, 0.22, SHOULDER, 14, make=body), glass))
    IR = BODY_R - WALL; ir = lambda z, ins: circle(z, IR - ins)
    parts.append(loft("GlassInner", bevelled(BASE, BODY_H - WALL, 0, 0.3, SHOULDER - 0.12, 12, make=ir), glass, flip=True))
    LV = BODY_H - 1.0; lr = lambda z, ins: circle(z, IR + 0.012 - ins)
    lrs = [r for r in bevelled(BASE - 0.012, LV + 0.6, 0, 0.3, 0.02, 12, make=lr) if r[0][2] < LV - 0.05]
    lrs += [lr(LV, 0), lr(LV + 0.05, 0.004), lr(LV + 0.03, 0.05), lr(LV, 0.14)]  # ménisque
    parts.append(loft("Liquid", lrs, liq))
    parts.append(loft("Tube", [circle(BASE + 0.08, 0.09, 24), circle(BODY_H - WALL, 0.09, 24)], tube))
    parts.append(loft("Pump", cyl(BODY_H - 0.72, BODY_H + 0.05, 0.4, 0.05), collar))
    parts.append(loft("Collar", cyl(BODY_H - 0.005, BODY_H + COLLAR_H, NECK_R, 0.04), collar))
    parts.append(loft("Cap", cyl(BODY_H + COLLAR_H + 0.03, BODY_H + COLLAR_H + 0.03 + CAP_H, CAP_R, 0.06), cap))
    # étiquette : feuille mince qui suit la courbe du verre
    me = bpy.data.meshes.new("Label"); N, half = 48, LABEL_W / 2 / BODY_R; vs = []
    for r in (BODY_R + 0.012, BODY_R + 0.001):
        for z in (LABEL_Z - LABEL_H / 2, LABEL_Z + LABEL_H / 2):
            vs += [(r * math.sin(-half + 2 * half * i / N), -r * math.cos(-half + 2 * half * i / N), z) for i in range(N + 1)]
    M = N + 1; fs = [(i, i + 1, M + i + 1, M + i) for i in range(N)] + [(2 * M + i, 3 * M + i, 3 * M + i + 1, 2 * M + i + 1) for i in range(N)]
    fs += [(i, 2 * M + i, 2 * M + i + 1, i + 1) for i in range(N)] + [(M + i, M + i + 1, 3 * M + i + 1, 3 * M + i) for i in range(N)]
    fs += [(0, M, 3 * M, 2 * M), (N, 2 * M + N, 3 * M + N, M + N)]
    me.from_pydata(vs, [], fs)
    for q in me.polygons[:2 * N]: q.use_smooth = True
    uv = me.uv_layers.new(name="UVMap")
    for li, l in enumerate(me.loops):
        k = l.vertex_index % (2 * M); uv.data[li].uv = ((k % M) / N, k // M)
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
