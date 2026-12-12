# The Type L Laboratory Ship (400 tons): a central hull, its bridge at the front and drives at the back, carrying a
# great ring of laboratory modules round its middle on four spokes. A science ship, so clean and white rather than
# fleet grey, glossy, with faint seams and teal markings. Built 44 m long (the game scales it).
import math
import shiplib

FINISH = dict(metallic=0.0, rough=0.5)
from common import base
from shiplib import box, cone, join, loft, nozzle, paint, round_ring, stations

RING = 13.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.95, 0.95, 0.94), belly=(0.78, 0.79, 0.8), stripe=(0.15, 0.5, 0.55), scale=0.3)
    shiplib.MATS[0] = paint("hull", (0.95, 0.95, 0.94), rough=0.35, panels=0.08, panel_scale=0.3)
    shiplib.MATS[1] = paint("belly", (0.78, 0.79, 0.8), rough=0.35, panels=0.08, panel_scale=0.3)
    shiplib.MATS[3] = paint("metal", (0.55, 0.56, 0.58), rough=0.4)

    def body(t):
        k = min(1.0, t / 0.18) ** 0.6
        return dict(w=3.2 * k + 0.3, h=3.0 * k + 0.3, s=2.4)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        if top and 0.08 < st["t"] < 0.17 and abs(u) < 0.75:
            return glass
        return hull if top or abs(u) > 0.5 else belly

    parts = [loft("body", stations([i / 24 for i in range(25)], body, 44.0), round_ring, n=32, paint_of=paint_of)]
    ry = 2.0
    n = 14
    for k in range(n):  # the ring of modules
        a = 2 * math.pi * k / n
        seg = box(f"mod{k}", (2 * RING * math.sin(math.pi / n) + 0.3, 4.2, 2.6), (RING * math.cos(a), ry, RING * math.sin(a)),
                  mat=stripe if k % 7 == 0 else hull, bevel=0.3)
        seg.rotation_euler = (0, -(a + math.pi / 2), 0)
        win = box(f"win{k}", (2 * RING * math.sin(math.pi / n) - 1.2, 4.4, 0.6), (RING * math.cos(a) * 1.0, ry, RING * math.sin(a) * 1.0),
                  mat=glass, bevel=0.05)
        win.rotation_euler = seg.rotation_euler
        parts += [seg, win]
    for k in range(4):  # spokes
        a = math.pi / 4 + k * math.pi / 2
        sp = cone(f"spoke{k}", 0.6, 0.6, RING - 3.0, ((RING / 2 + 1.5) * math.cos(a), ry, (RING / 2 + 1.5) * math.sin(a)), segs=12, mat=metal)
        sp.rotation_euler = (0, math.pi / 2 - a, 0)
        parts.append(sp)
    parts.append(cone("hub", 4.0, 4.0, 5.0, (0, ry, 0), (math.radians(-90), 0, 0), segs=32, mat=belly))
    for x in (-1.6, 1.6):
        parts += nozzle(f"drive{x}", 1.3, 1.5, (x, 22.6, 0), bell=metal, glow=drive)
    return join(parts, "LabShip")
