# A head and neck for a crew figure from a static (unrigged) animal, in Blender, as Head_*.glb:
#   blender -b --factory-startup -P scripts/heads/bend.py -- <animal.fbx|.obj> <softened texture> <out.glb> <preview dir> '<json>'
# The model as side.py loads it ("turn", "scale"); its side view (side.py, side_grid.py) gives the numbers.
# The model's side view gives the cuts, in metres as (forward, up): forward is the model's -Y (its head that way), up Z.
# - "head": a line behind the ears and under the chin. In front of it, the head: rigid, never bent.
# - "base": a line across the neck, square to it, high enough to leave the chest out. Behind and below it, everything goes.
# "stretch" lengthens the neck that is left (the head moved up with it, not scaled).
# "jaw": an open mouth closed first: { "hinge": [u, v], "below": v, "angle": degrees, "back": metres }: what is below
# "below" and in front of the hinge (eased in over 4 cm) turned up about the hinge, and drawn back so the lower lip
# tucks behind the upper.
# "squeeze": cheeks pulled in: { "fwd": [u0, u1], "up": [v0, v1], "keep": half-width, "k": 0-1 }: within that box
# (eased over 1.5 cm at its edges), what stands out beyond "keep" either side is brought in to "k" of it.
# An armature: a neck bone from the base's middle to the head line's, a head bone on from there. The neck bone turns
# the neck upright as one piece (keeping its bulk behind the head, where a person's skull would be); the head bone
# turns back as much, so the head stays level as modelled. The bend itself is a band "band" metres deep just behind
# the head line, eased, then smoothed (Corrective Smooth on the band only).
# Then: origin at the base's middle, scaled so the head's top is "height" above it, matt material with the softened
# texture, exported as GLB (glTF: up +Y, the muzzle +Z), and previews rendered (front, three-quarter, side, back).
import bpy, sys, json, math, os
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
src, tex, out, previews, cfg = argv[0], argv[1], argv[2], argv[3], json.loads(argv[4])
HEIGHT, BAND, TAPER, STRETCH = cfg.get("height", 0.42), cfg.get("band", 0.03), cfg.get("taper", 1.0), cfg.get("stretch", 1.0)

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from side import load
ob = load(src, cfg)

W = lambda u, v: Vector((0.0, -u, v))  # side view (forward, up) to Blender world
def line(L, towards):
    (u1, v1), (u2, v2) = L
    n = Vector((v2 - v1, -(u2 - u1))).normalized()
    d = lambda u, v: (u - u1) * n.x + (v - v1) * n.y
    return d if d(*towards) >= 0 else (lambda u, v: -d(u, v))
mid = lambda L: ((L[0][0] + L[1][0]) / 2, (L[0][1] + L[1][1]) / 2)
Hc, Bc = mid(cfg["head"]), mid(cfg["base"])
dHead, dBase = line(cfg["head"], (Hc[0] + 1, Hc[1])), line(cfg["base"], Hc)
uv = lambda co: (-co.y, co.z)

# An open mouth closed: the lower jaw turned up about its hinge.
if "jaw" in cfg:
    J = cfg["jaw"]; hu, hv = J["hinge"]; a = math.radians(J["angle"])
    for v in ob.data.vertices:
        u_, v_ = uv(v.co)
        if v_ >= J["below"] or u_ <= hu: continue
        f = min(1.0, (u_ - hu) / 0.04); e = f * f * (3 - 2 * f) * a
        du, dv = u_ - hu, v_ - hv
        nu, nv_ = hu + du * math.cos(e) - dv * math.sin(e), hv + du * math.sin(e) + dv * math.cos(e)
        nu -= J.get("back", 0.0) * (e / a if a else 0)
        v.co.y, v.co.z = -nu, nv_
    ob.data.update()
if "squeeze" in cfg:
    Q = cfg["squeeze"]; (a0, a1), (b0, b1) = Q["fwd"], Q["up"]
    edge = lambda x, lo, hi: max(0.0, min(1.0, (x - lo) / 0.015, (hi - x) / 0.015))
    for v in ob.data.vertices:
        u_, v_ = uv(v.co)
        w = min(edge(u_, a0, a1), edge(v_, b0, b1))
        if w <= 0 or abs(v.co.x) <= Q["keep"]: continue
        w = w * w * (3 - 2 * w)
        x = abs(v.co.x); nx = Q["keep"] + (x - Q["keep"]) * Q["k"]
        v.co.x = math.copysign(x + (nx - x) * w, v.co.x)
    ob.data.update()

# Cut clean along the base line (a plane square to the side view), dropping what is behind and below it.
import bmesh
bm = bmesh.new(); bm.from_mesh(ob.data)
(bu1, bv1), (bu2, bv2) = cfg["base"]
pn_ = Vector((0.0, -(bv2 - bv1), -(bu2 - bu1))).normalized()  # square to the line, in the side plane
pn_ = pn_ if pn_.dot(Vector(W(*Hc)) - Vector(W(bu1, bv1))) > 0 else -pn_
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector(W(bu1, bv1)), plane_no=pn_, clear_inner=True)
bm.to_mesh(ob.data); bm.free()

# The neck narrowed towards the base, if asked (TAPER at the base, none from halfway up): about the neck's axis.
if TAPER < 1:
    axis = (Vector(W(*Hc)) - Vector(W(*Bc))).normalized()
    for v in ob.data.vertices:
        u_, v_ = uv(v.co)
        if dHead(u_, v_) >= 0: continue
        db, dh = dBase(u_, v_), dHead(u_, v_)
        t = max(0.0, min(1.0, db / (db - dh)))
        f = min(1.0, t / 0.5); k = TAPER + (1 - TAPER) * f * f * (3 - 2 * f)
        c = Vector(W(*Bc)) + axis * (v.co - Vector(W(*Bc))).dot(axis)
        v.co = c + (v.co - c) * k

# Weights: the head 1 in front of its line, easing to 0 across the band behind it; the neck the rest.
gN, gH, gB = ob.vertex_groups.new(name="Neck"), ob.vertex_groups.new(name="Head"), ob.vertex_groups.new(name="Band")
for v in ob.data.vertices:
    d = dHead(*uv(v.co))
    if d >= 0: h = 1.0
    else:
        x = min(1.0, -d / BAND); h = 1 - x * x * (3 - 2 * x)
    if h > 0: gH.add([v.index], h, "REPLACE")
    if h < 1: gN.add([v.index], 1 - h, "REPLACE")
    if -2 * BAND < d < 0.5 * BAND: gB.add([v.index], 1.0, "REPLACE")

# The armature.
arm = bpy.data.armatures.new("Rig"); rig = bpy.data.objects.new("Rig", arm)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
bn = arm.edit_bones.new("Neck"); bn.head, bn.tail = W(*Bc), W(*Hc)
bh = arm.edit_bones.new("Head"); bh.head, bh.tail = W(*Hc), W(Hc[0] + 0.1, Hc[1]); bh.parent = bn; bh.use_connect = True
bh.inherit_scale = "NONE"
bpy.ops.object.mode_set(mode="POSE")
nv = Vector(W(*Hc)) - Vector(W(*Bc))
ang = math.atan2(nv.y * -1, nv.z)  # from up, towards forward (-Y)
# Turn the neck upright about the world X axis at its base; the head back again, so it stays level.
pn, ph = rig.pose.bones["Neck"], rig.pose.bones["Head"]
def world_rot(pb, angle):
    R = Matrix.Translation(pb.head) @ Matrix.Rotation(angle, 4, "X") @ Matrix.Translation(-pb.head)
    pb.matrix = R @ pb.matrix
    bpy.context.view_layer.update()
ang *= cfg.get("bendScale", 1.0)
world_rot(pn, -ang)
world_rot(ph, ang)
# A short neck (cut high, to leave the chest out) stretched along its length to stand tall enough: STRETCH.
pn.scale = (1.0, STRETCH, 1.0)
bpy.context.view_layer.update()
bpy.ops.object.mode_set(mode="OBJECT")
mod = ob.modifiers.new("Bend", "ARMATURE"); mod.object = rig
cs = ob.modifiers.new("Smooth", "CORRECTIVE_SMOOTH"); cs.vertex_group = "Band"; cs.iterations = cfg.get("smooth", 8); cs.use_only_smooth = True
bpy.context.view_layer.objects.active = ob
# Tracked through the bend, to check the head stays level: the nose tip and the highest point (an ear tip).
_nose = max(range(len(ob.data.vertices)), key=lambda i: uv(ob.data.vertices[i].co)[0])
_ear = max(range(len(ob.data.vertices)), key=lambda i: uv(ob.data.vertices[i].co)[1])
_before = [uv(ob.data.vertices[i].co) for i in (_nose, _ear)]
bpy.ops.object.modifier_apply(modifier="Bend")
_after = [uv(ob.data.vertices[i].co) for i in (_nose, _ear)]
print("TRACK nose", [round(x, 3) for x in _before[0]], "->", [round(x, 3) for x in _after[0]], "ear", [round(x, 3) for x in _before[1]], "->", [round(x, 3) for x in _after[1]])
bpy.ops.object.modifier_apply(modifier="Smooth")
bpy.data.objects.remove(rig)
for g in list(ob.vertex_groups): ob.vertex_groups.remove(g)

# Origin at the base's middle, the head's top HEIGHT above it.
base = Vector(W(*Bc))
for v in ob.data.vertices: v.co -= base
top = max(v.co.z for v in ob.data.vertices)
s = HEIGHT / top
for v in ob.data.vertices: v.co *= s
# Joined to the chest: the bottom FLARE_H of the neck spread out (FLARE times as wide at the very bottom) and drawn
# down DROP, so it lies over the collar onto the chest and shoulders like a ruff, not standing on them like a pipe.
FLARE, FLARE_H, DROP = cfg.get("flare", 1.0), cfg.get("flareHeight", 0.08), cfg.get("drop", 0.0)
if FLARE != 1 or DROP:
    zs0 = [v.co.z for v in ob.data.vertices]; zmin = min(zs0)
    ring = [v.co for v in ob.data.vertices if v.co.z < zmin + 0.01]
    cy = sum(c.y for c in ring) / len(ring)
    for v in ob.data.vertices:
        f = max(0.0, 1 - (v.co.z - zmin) / FLARE_H)
        if f <= 0: continue
        e = f * f * (3 - 2 * f)
        k = 1 + (FLARE - 1) * e
        v.co.x *= k; v.co.y = cy + (v.co.y - cy) * k; v.co.z -= DROP * e
ob.data.update()
bpy.ops.object.shade_smooth()

# Matt, the softened texture.
mat = bpy.data.materials.new("Fur"); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes["Principled BSDF"]
bsdf.inputs["Roughness"].default_value = 0.8; bsdf.inputs["Metallic"].default_value = 0.0
img = nt.nodes.new("ShaderNodeTexImage"); img.image = bpy.data.images.load(tex)
nt.links.new(img.outputs["Color"], bsdf.inputs["Base Color"])
ob.data.materials.clear(); ob.data.materials.append(mat)
ob.name = ob.data.name = "AnimalHead"
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=False, export_yup=True, export_apply=True,
                          export_image_format="JPEG", export_materials="EXPORT", export_animations=False, export_skins=False)
zs = [v.co.z for v in ob.data.vertices]; ys = [v.co.y for v in ob.data.vertices]
print("HEAD", os.path.basename(out), "verts", len(ob.data.vertices), "bend", round(math.degrees(ang)), "scale", round(s, 3),
      "up", round(min(zs), 3), round(max(zs), 3), "fwd", round(-max(ys), 3), round(-min(ys), 3))

# Previews: workbench, textured, four views.
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"; sc.display.shading.color_type = "TEXTURE"; sc.display.shading.light = "STUDIO"
sc.render.resolution_x, sc.render.resolution_y = 420, 520
sc.world = bpy.data.worlds.new("W"); sc.world.color = (0.05, 0.07, 0.1)
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = HEIGHT * 1.5
tgt = Vector((0, -0.03, HEIGHT * 0.5))
for name, a in (("front", 0), ("three-quarter", 45), ("side", 90), ("back", 180)):
    r = math.radians(a); d = Vector((math.sin(r), -math.cos(r), 0)) * 2
    cam.location = tgt + d
    cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(previews, f"{name}.png")
    bpy.ops.render.render(write_still=True)
