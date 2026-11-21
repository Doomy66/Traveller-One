# A side view of an animal model, to place bend.py's cuts by eye: rendered in Blender, textured, orthographic; then
#   python scripts/heads/side_grid.py <out.png>
# draws a 5 cm grid over it (brighter every 10 cm) with the (forward, up) numbers bend.py takes, and any marks.
#   blender -b --factory-startup -P scripts/heads/side.py -- <model.fbx|.obj> <texture or -> <out.png> '<json>'
#   json: { "turn": 0, "scale": 1, "marks": [[[u, v], [u, v]], ...] }   turn: degrees about Z to face the head to -Y;
#   scale: to metres. marks: cut lines to draw.
# The model's frame as bend.py uses it: forward (u) is -Y, up (v) is Z.
import bpy, sys, json, math, os
from mathutils import Vector


def load(src, cfg):
    """The model, imported, its transforms applied, turned and scaled as cfg says. Returns the mesh object."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if src.lower().endswith(".fbx"): bpy.ops.import_scene.fbx(filepath=src)
    else: bpy.ops.wm.obj_import(filepath=src)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes: o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.rotation_euler.z += math.radians(cfg.get("turn", 0))
    ob.scale *= cfg.get("scale", 1)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob

if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:]
    src, tex, out, cfg = argv[0], argv[1], argv[2], json.loads(argv[3] if len(argv) > 3 else "{}")
    ob = load(src, cfg)
    if tex != "-":
        mat = bpy.data.materials.new("T"); mat.use_nodes = True
        img = mat.node_tree.nodes.new("ShaderNodeTexImage"); img.image = bpy.data.images.load(tex)
        mat.node_tree.links.new(img.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
        ob.data.materials.clear(); ob.data.materials.append(mat)
    vs = [ob.matrix_world @ v.co for v in ob.data.vertices]
    u0, u1 = min(-v.y for v in vs), max(-v.y for v in vs)
    v0, v1 = min(v.z for v in vs), max(v.z for v in vs)
    print("SIDE forward", round(u0, 3), round(u1, 3), "up", round(v0, 3), round(v1, 3), "across", round(min(v.x for v in vs), 3), round(max(v.x for v in vs), 3))
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"; sc.display.shading.color_type = "TEXTURE" if tex != "-" else "MATERIAL"
    W = 900; span = max(u1 - u0, v1 - v0) * 1.1; H = int(W * (v1 - v0) * 1.1 / span) if (u1 - u0) >= (v1 - v0) else W
    sc.render.resolution_x, sc.render.resolution_y = W, H
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"; cam.data.ortho_scale = span
    cu, cv = (u0 + u1) / 2, (v0 + v1) / 2
    cam.location = Vector((-10, -cu, cv)); cam.rotation_euler = (math.radians(90), 0, math.radians(-90))
    sc.render.filepath = out
    bpy.ops.render.render(write_still=True)
    # The grid and marks are drawn on afterwards by side_grid.py (Blender's Python has no PIL): the mapping beside the image.
    json.dump({"cu": cu, "cv": cv, "ppm": (W / span if W >= H else H / span), "W": W, "H": H, "u": [u0, u1], "v": [v0, v1],
               "marks": cfg.get("marks", [])}, open(out + ".json", "w"))
    print("WROTE", out)
