"""Séquences 360° à fond transparent. Usage : python studio/turntable.py <sortie> <debut> <fin> [villes…]
Angles : pas de 2° entre -18° et +18° (mouvements lents au survol), 9° au-delà (rotation complète)."""
import sys, math, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, flacon as F
ANGLES = list(range(0, 19, 2)) + list(range(27, 334, 9)) + list(range(342, 360, 2))
out, a, b, cities = sys.argv[1], int(sys.argv[2]), min(int(sys.argv[3]), len(ANGLES)), sys.argv[4:] or list(F.CITIES)
W, H, SPP = int(os.environ.get("W", 560)), int(os.environ.get("H", 880)), int(os.environ.get("SPP", 16))
for slug in cities:
    s = F.reset(SPP, W, H); root = F.build(slug, alpha=True)
    s.view_settings.exposure = 0.4
    w = bpy.data.worlds.new("W"); s.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.80, 0.79, 0.77, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.42
    t = (0, 0, 5.5)
    F.area("Key", (-17, -13, 17), t, 9, 5200, (1, 0.975, 0.94), 18)
    F.area("Rim", (19, 7, 9), t, 5, 5200, (0.95, 0.975, 1), 22)
    F.area("Strip", (12, -20, 7), t, 1.4, 1500, (1, 1, 1), 20)
    F.area("Front", (-6, -40, 24), t, 14, 5200, (1, 0.985, 0.96), 10)
    back = F.area("Back", (0, 24, 9), t, 16, 2600, (1, 0.99, 0.97), 16)
    for o in bpy.data.objects:
        if o.type == "LIGHT": o.visible_camera = False
    back.visible_transmission = False
    F.camera((0, -47, 8.0), (0, 0, 5.62), 118)
    os.makedirs(f"{out}/{slug}", exist_ok=True)
    for i in range(a, b):
        p = f"{out}/{slug}/{i:03d}.png"
        if os.path.exists(p): continue
        root.rotation_euler = (0, 0, math.radians(ANGLES[i])); s.render.filepath = p
        t0 = time.time(); bpy.ops.render.render(write_still=True); print("FRAME", slug, i, round(time.time() - t0, 1), flush=True)
