# The Shibash Light Cruiser (10,000 tons, Terran, the Interstellar Wars): no published exterior, so designed in the
# fleet's style from its close-structure hull: a long six-sided hull with a chamfered prow, a command tower on its
# back, a missile-bay sponson down each side, turrets along the upper facets and the sponsons, and a heavy drive
# block with eight drives. Grey with Terran blue. Built 120 m long (the game scales it).
import shiplib
from common import base
from shiplib import box, half_ring, join, loft, nozzle, stations, turret

L = 120.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.58, 0.59, 0.6), stripe=(0.14, 0.27, 0.56))

    def sec(t):
        k = min(1.0, 0.35 + t / 0.18 * 0.65)
        w, h = 10.0 * k, 8.0 * k
        return dict(half=[(0.0, h), (w * 0.55, h), (w, h * 0.2), (w, -h * 0.35), (w * 0.55, -h * 0.8), (0.0, -h * 0.8)], w=w, h=h)

    def paint_of(st, u, top, i):
        if st.get("cap"):
            return metal
        f = i if i < 5 else 9 - i
        t = st["t"]
        if f == 2 and (0.3 < t < 0.33 or 0.7 < t < 0.73):
            return stripe
        if f == 1 and t < 0.04:
            return glass
        return belly if f >= 3 else hull

    parts = [loft("body", stations([i / 40 for i in range(41)], sec, L), half_ring, paint_of=paint_of)]
    Y = lambda t: -L / 2 + t * L
    parts.append(box("tower", (8.0, 16.0, 6.0), (0, Y(0.36), 10.5), mat=hull, bevel=1.0))
    parts.append(box("towerglass", (6.4, 0.6, 1.4), (0, Y(0.36) - 8.0, 12.0), mat=glass, bevel=0.2))
    parts.append(box("towerband", (8.1, 2.0, 6.1), (0, Y(0.36) + 4.0, 10.5), mat=stripe, bevel=0.4))
    for side in (-1, 1):
        parts.append(box(f"sponson{side}", (5.0, 58.0, 6.0), (side * 12.0, Y(0.58), -1.0), mat=hull, bevel=1.2))
        for k in range(5):
            parts.append(box(f"baydoor{side}{k}", (5.06, 6.0, 3.0), (side * 12.0, Y(0.4) + k * 11.0, 0.2), mat=metal, bevel=0.2))
        parts.append(box(f"sponsonband{side}", (5.1, 2.0, 6.1), (side * 12.0, Y(0.36), -1.0), mat=stripe, bevel=0.4))
    for k, t in enumerate((0.2, 0.28, 0.5, 0.6, 0.7, 0.8)):
        for side in (-1, 1):
            parts += turret(f"top{k}{side}", (side * 3.2, Y(t), 7.7), 1.3, hull=hull, gun=gun, barrels=2)
            parts += turret(f"sponson{k}{side}", (side * 12.0, Y(t + 0.06), 1.7), 1.1, hull=hull, gun=gun, barrels=2)
    parts.append(box("driveblock", (18.0, 10.0, 13.0), (0, L / 2 + 3.0, 0.0), mat=hull, bevel=1.0))
    for x in (-6.0, -2.0, 2.0, 6.0):
        for z in (-3.2, 3.2):
            parts += nozzle(f"drive{x}{z}", 1.8, 2.0, (x, L / 2 + 8.6, z), bell=metal, glow=drive)
    return join(parts, "ShibashLightCruiser")
