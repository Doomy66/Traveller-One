# Shared parts for building TravellerOne's ships in Blender (run by build.py, never by the game).
#
# A ship is built nose toward Blender's -Y with Z up, which the glTF export turns into the game's nose along +Z
# (shipmodels.ts). It is made of lofted hulls and simple parts, each face given one of a few paints; then it is
# joined into one mesh, unwrapped, and its paint, shading and glow are baked into two pictures, so the game draws
# each ship as one mesh with one material, like the models it replaces.
import math
import bmesh
import bpy
import numpy as np
from mathutils import Vector

TEX = 1024  # baked picture size (px)
MATS: list = []  # the ship's paints, in order (set by the ship's build); faces refer to them by index


def _mesh(name):
    """A new mesh holding the ship's paints, so the faces' paint indexes survive (Blender clamps them otherwise)."""
    me = bpy.data.meshes.new(name)
    for m in MATS:
        me.materials.append(m)
    return me


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    w = bpy.data.worlds.new("World")
    w.use_nodes = True
    sc.world = w
    return sc


# ---- paints -----------------------------------------------------------------------------------------------------

def paint(name, rgb, rough=0.7, emit=None, emit_strength=1.0, panels=0.0, panel_scale=0.25):
    """A paint: a colour, and optionally a glow, or faint panel lines (a share of darkening along the seams)."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    col = (*rgb, 1.0)
    if panels > 0:
        # Seams from a brick pattern laid over the hull from above (the ships are flat enough for that),
        # and a little unevenness from one panel to the next.
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (panel_scale, panel_scale, panel_scale)
        nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
        br = nt.nodes.new("ShaderNodeTexBrick")
        br.inputs["Color1"].default_value = col
        dark = tuple(c * (1 - panels * 0.18) for c in rgb)
        br.inputs["Color2"].default_value = (*dark, 1)
        br.inputs["Mortar"].default_value = (*(c * (1 - panels) for c in rgb), 1)
        br.inputs["Scale"].default_value = 1.0
        br.inputs["Mortar Size"].default_value = 0.012
        br.inputs["Brick Width"].default_value = 1.6
        br.inputs["Row Height"].default_value = 0.7
        br.offset = 0.5
        nt.links.new(mp.outputs["Vector"], br.inputs["Vector"])
        nt.links.new(br.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = col
    if emit:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return m


# ---- hulls ------------------------------------------------------------------------------------------------------

def loft(name, stations, ring, n=48, paint_of=None, cap_front=True, cap_back=True):
    """
    A hull lofted through `stations` (each a dict with at least `y`); `ring(st, n)` gives the cross-section there
    as n (x, z, u, top) points going round (u from -1 to 1 across, top True on the upper side). `paint_of(st, u,
    top[, i])` picks each face's paint index (0 if not given); i is the face's place round the section, from the
    point i to the next.
    """
    bm = bmesh.new()
    by_side = paint_of is not None and paint_of.__code__.co_argcount >= 4
    rings = []
    for st in stations:
        pts = ring(st, n)
        rings.append([(bm.verts.new((x, st["y"], z)), u, top) for (x, z, u, top) in pts])
    n = len(rings[0])  # a faceted section sets its own count
    for a, b, sa, sb in zip(rings, rings[1:], stations, stations[1:]):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((a[i][0], a[j][0], b[j][0], b[i][0]))
            if paint_of:
                u = (a[i][1] + a[j][1]) / 2
                mid = {k: (sa[k] + sb[k]) / 2 if isinstance(sa.get(k), (int, float)) else sa[k] for k in sa}
                top = a[i][2] and a[j][2]
                f.material_index = paint_of(mid, u, top, i) if by_side else paint_of(mid, u, top)
    if cap_front:
        f = bm.faces.new([v for v, _, _ in rings[0]])
        if paint_of:
            f.material_index = paint_of(dict(stations[0], cap="front"), 0, True, -1) if by_side else paint_of(dict(stations[0], cap="front"), 0, True)
    if cap_back:
        f = bm.faces.new([v for v, _, _ in reversed(rings[-1])])
        if paint_of:
            f.material_index = paint_of(dict(stations[-1], cap="back"), 0, True, -1) if by_side else paint_of(dict(stations[-1], cap="back"), 0, True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = _mesh(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def lifting_ring(st, n):
    """
    A flat-bellied hull section: half-width w, upper surface rising h above a thin edge e as 1 - |u|^p, belly b
    below as 1 - |u|^q (q large for a flat belly with rounded chines).
    """
    w, h, b, e = st["w"], st["h"], st["b"], st.get("e", 0.05)
    p, q = st.get("p", 1.6), st.get("q", 6.0)
    zc = st.get("z", 0.0)
    half = n // 2
    pts = []
    for i in range(half):  # over the top, right to left
        th = math.pi * i / half
        u = math.cos(th)
        pts.append((w * u, zc + e + h * (1 - abs(u) ** p), u, True))
    for i in range(half):  # under the belly, left to right
        th = math.pi + math.pi * i / half
        u = math.cos(th)
        pts.append((w * u, zc - b * (1 - abs(u) ** q), u, False))
    return pts


def half_ring(st, n):
    """
    A faceted section from st["half"]: its right half as (x, z) corners from the top centre line down to the
    belly's, mirrored for the left (corners on the centre line, x 0, are not repeated). Face i runs from corner i
    to the next, round from the top centre down the right side and back up the left.
    """
    r = [(x, z) for (x, z) in st["half"]]
    pts = r + [(-x, z) for (x, z) in reversed(r) if x != 0]
    wmax = max(abs(x) for x, _ in pts) or 1.0
    zmid = (max(z for _, z in pts) + min(z for _, z in pts)) / 2
    return [(x, z, x / wmax, z >= zmid) for (x, z) in pts]


def round_ring(st, n):
    """An oval section (half-width w, half-height h, centred at z), squarer for a larger exponent s."""
    w, h, zc, s = st["w"], st["h"], st.get("z", 0.0), st.get("s", 2.0)
    flat = st.get("flat", None)  # a flat underside at this z, if given
    pts = []
    for i in range(n):
        th = 2 * math.pi * i / n
        c, sn = math.cos(th), math.sin(th)
        x = w * math.copysign(abs(c) ** (2 / s), c)
        z = zc + h * math.copysign(abs(sn) ** (2 / s), sn)
        if flat is not None:
            z = max(z, flat)
        pts.append((x, z, c, sn >= 0))
    return pts


def stations(ts, fn, length, y0=None):
    """Stations at the fractions ts of the length (0 the nose, 1 the tail), fn(t) giving each one's shape."""
    y0 = -length / 2 if y0 is None else y0
    out = []
    for t in ts:
        st = fn(t)
        st["t"] = t
        st["y"] = y0 + t * length
        out.append(st)
    return out


# ---- parts ------------------------------------------------------------------------------------------------------

def _obj_from_bm(name, bm, mat_index=0):
    for f in bm.faces:
        f.material_index = mat_index
    me = _mesh(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def cone(name, r1, r2, depth, loc, rot=(0, 0, 0), segs=24, mat=0, cap_ends=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap_ends, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    ob = _obj_from_bm(name, bm, mat)
    ob.location = loc
    ob.rotation_euler = rot
    return ob


def box(name, size, loc, mat=0, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", profile=0.5)
    ob = _obj_from_bm(name, bm, mat)
    ob.location = loc
    return ob


def sphere(name, r, loc, scale=(1, 1, 1), mat=0, segs=24, rings=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    ob = _obj_from_bm(name, bm, mat)
    ob.location = loc
    return ob


def nozzle(name, r, depth, loc, bell=0, glow=0):
    """A drive bell pointing aft (+Y): a flared outer shell and a glowing throat inside it."""
    rot = (math.radians(-90), 0, 0)  # the cone's +Z turned to +Y
    a = cone(name, r * 0.72, r, depth, loc, rot, segs=24, mat=bell, cap_ends=False)
    # The shell's inside: a slightly smaller cone, faces turned inward.
    inner = cone(name + "-in", r * 0.66, r * 0.93, depth * 0.98, loc, rot, segs=24, mat=bell, cap_ends=False)
    for p in inner.data.polygons:
        p.flip()
    g = cone(name + "-glow", r * 0.7, r * 0.7, depth * 0.05, (loc[0], loc[1] - depth * 0.42, loc[2]), rot, segs=24, mat=glow)
    return [a, inner, g]


def turret(name, loc, r, hull=0, gun=0, barrels=2, aim=(0, -1, 0)):
    """A turret: a low dome on a ring, with its barrels laid forward."""
    out = [cone(name + "-ring", r * 1.1, r * 1.05, r * 0.35, (loc[0], loc[1], loc[2] + r * 0.17), segs=24, mat=hull)]
    out.append(sphere(name + "-dome", r, (loc[0], loc[1], loc[2] + r * 0.35), scale=(1, 1, 0.6), mat=hull))
    for k in range(barrels):
        dx = (k - (barrels - 1) / 2) * r * 0.55
        out.append(cone(name + f"-gun{k}", r * 0.09, r * 0.07, r * 2.2,
                        (loc[0] + dx, loc[1] - r * 1.5, loc[2] + r * 0.5), (math.radians(90), 0, 0), segs=10, mat=gun))
    return out


def wing(name, root_x, tip_x, root_y, tip_y, z, thick, mat=0, tip_z=None):
    """
    A wing on the right (+X) side: a tapered slab from the root (x root_x, running root_y = (front, back)) out to
    the tip (x tip_x, tip_y), thinning toward the tip; tip_z lifts or drops the tip for dihedral.
    """
    tz = z if tip_z is None else tip_z
    bm = bmesh.new()
    pts = [(root_x, root_y[0], z, thick), (root_x, root_y[1], z, thick * 0.7),
           (tip_x, tip_y[1], tz, thick * 0.35), (tip_x, tip_y[0], tz, thick * 0.5)]
    top = [bm.verts.new((x, y, zz + t / 2)) for (x, y, zz, t) in pts]
    bot = [bm.verts.new((x, y, zz - t / 2)) for (x, y, zz, t) in pts]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj_from_bm(name, bm, mat)


def fin(name, base, chord, height, sweep, thick, cant=0.0, mat=0):
    """A fin standing on `base` (its root's front), `chord` long, swept back by `sweep` at the top, canted outward."""
    x, y, z = base
    bm = bmesh.new()
    pts = [(0, 0, 0), (0, chord, 0), (0, sweep + chord * 0.55, height), (0, sweep, height)]
    vs = []
    for side in (-1, 1):
        vs.append([bm.verts.new((side * thick / 2 * (1 if k < 2 else 0.5), py, pz)) for k, (px, py, pz) in enumerate(pts)])
    a, b = vs
    bm.faces.new(b)
    bm.faces.new(list(reversed(a)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = _obj_from_bm(name, bm, mat)
    ob.location = (x, y, z)
    ob.rotation_euler = (0, cant, 0)
    return ob


def assign(obs, mats):
    """Give each object the ship's paint list (face indexes refer to it)."""
    # Only where a part lacks them: clearing a mesh's paints resets every face to the first.
    for ob in obs:
        if len(ob.data.materials) != len(mats):
            ob.data.materials.clear()
            for m in mats:
                ob.data.materials.append(m)


def mirror_x(ob):
    """A copy mirrored across the centre line."""
    c = ob.copy()
    c.data = ob.data.copy()
    bpy.context.collection.objects.link(c)
    c.location = (-ob.location[0], ob.location[1], ob.location[2])
    c.scale = (-ob.scale[0], ob.scale[1], ob.scale[2])
    c.rotation_euler = (ob.rotation_euler[0], -ob.rotation_euler[1], -ob.rotation_euler[2])
    return c


# ---- finishing --------------------------------------------------------------------------------------------------

def _select_only(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def join(obs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    # Mirrored copies carry a negative scale: applied first, with their faces turned back outward.
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    _select_only(ob)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    return ob


def _bake(ob, img, kind, **kw):
    for m in ob.data.materials:
        nt = m.node_tree
        node = nt.nodes.get("bake") or nt.nodes.new("ShaderNodeTexImage")
        node.name = "bake"
        node.image = img
        nt.nodes.active = node
    _select_only(ob)
    bpy.ops.object.bake(type=kind, margin=6, use_clear=True, **kw)


def _px(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def finish(ob, out_glb, ao_strength=0.85, ao_distance=None, metallic=0.0, rough=0.75):
    """Unwrap, bake paint x shading and glow into two pictures, give the ship one material, export it."""
    sc = bpy.context.scene
    dims = ob.dimensions
    _select_only(ob)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")

    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 64
    sc.world.light_settings.distance = ao_distance or max(dims) * 0.12
    col = bpy.data.images.new("col", TEX, TEX, alpha=False)
    ao = bpy.data.images.new("ao", TEX, TEX, alpha=False)
    glow = bpy.data.images.new("glow", TEX, TEX, alpha=False)
    _bake(ob, col, "DIFFUSE", pass_filter={"COLOR"})
    _bake(ob, ao, "AO")
    _bake(ob, glow, "EMIT")

    c, a = _px(col), _px(ao)
    shade = 1 - ao_strength * (1 - a[..., :1])
    out = c.copy()
    out[..., :3] = np.clip(c[..., :3] * shade, 0, 1)
    final = bpy.data.images.new(ob.name + "_paint", TEX, TEX, alpha=False)
    final.pixels.foreach_set(out.ravel())
    final.pack()
    glow.pack()

    m = bpy.data.materials.new(ob.name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    t1 = nt.nodes.new("ShaderNodeTexImage"); t1.image = final
    t2 = nt.nodes.new("ShaderNodeTexImage"); t2.image = glow
    nt.links.new(t1.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t2.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    ob.data.materials.clear()
    ob.data.materials.append(m)

    _select_only(ob)
    kw = dict(filepath=out_glb, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
              export_image_format="JPEG", export_jpeg_quality=85, export_normals=True, export_texcoords=True,
              export_materials="EXPORT", export_animations=False)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color="NONE")
    except TypeError:
        bpy.ops.export_scene.gltf(**kw)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    print(f"[ship] {out_glb}: {tris} triangles, {dims.x:.1f} x {dims.y:.1f} x {dims.z:.1f} m")


# ---- stills -----------------------------------------------------------------------------------------------------

def stills(glb, out_png, w=800, h=500):
    """The exported ship from four sides, on one picture, as the game would load it."""
    sc = reset()
    bpy.ops.import_scene.gltf(filepath=glb)
    meshes = [o for o in sc.objects if o.type == "MESH"]
    lo = Vector((min((o.matrix_world @ Vector(c)).x for o in meshes for c in o.bound_box),
                 min((o.matrix_world @ Vector(c)).y for o in meshes for c in o.bound_box),
                 min((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)))
    hi = Vector((max((o.matrix_world @ Vector(c)).x for o in meshes for c in o.bound_box),
                 max((o.matrix_world @ Vector(c)).y for o in meshes for c in o.bound_box),
                 max((o.matrix_world @ Vector(c)).z for o in meshes for c in o.bound_box)))
    mid, size = (lo + hi) / 2, max(hi - lo)
    sc.world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.06, 0.08, 1)
    sc.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.2
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    sc.collection.objects.link(sun)
    fill = bpy.data.objects.new("fill", bpy.data.lights.new("fill", "SUN"))
    fill.data.energy = 0.5
    fill.rotation_euler = (math.radians(-60), 0, math.radians(150))
    sc.collection.objects.link(fill)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 50
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    # Nose is toward -Y: front three-quarter, side, from above, rear three-quarter.
    views = [(-0.9, -1.0, 0.45), (1.0, 0.0, 0.08), (0.0001, 0.0, 1.0), (0.8, 1.0, 0.35)]
    tiles = []
    for k, d in enumerate(views):
        dv = Vector(d).normalized()
        cam.location = mid + dv * size * 1.9
        if k == 2:  # straight down, the nose at the top of the picture
            cam.rotation_euler = (0, 0, -math.pi / 2)
            cam.location = mid + dv * size * 2.6
        else:
            cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
        path = out_png.replace(".png", f"_{k}.png")
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path)
        tiles.append(_px(img))
    top = np.concatenate([tiles[2], tiles[3]], axis=1)  # rows run bottom-up in Blender's pixels
    bottom = np.concatenate([tiles[0], tiles[1]], axis=1)
    sheet = np.concatenate([top, bottom], axis=0)
    out = bpy.data.images.new("sheet", w * 2, h * 2, alpha=False)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = out_png
    out.file_format = "PNG"
    out.save()
    print(f"[ship] stills {out_png}")
