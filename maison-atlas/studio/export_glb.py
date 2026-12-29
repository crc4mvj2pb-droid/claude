"""Exporte le flacon en GLB pour le site : python studio/export_glb.py public/models/flacon.glb"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, flacon as F
F.reset(); F.build("paris")
for o in bpy.data.objects:
    if o.type == "MESH": o.data.materials.clear()
bpy.ops.export_scene.gltf(filepath=os.path.abspath(sys.argv[1]), export_format="GLB", export_materials="NONE", export_yup=True)
