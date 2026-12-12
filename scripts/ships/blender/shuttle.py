# The 95-ton Shuttle: a wedge-hulled airframe, flat-bellied and boxy, its nose sloping down to a blunt edge, the
# cockpit glazed on top of the nose, swept wings low at the rear with twin tail fins, and two drives. Built 30 m
# long (the game scales it).
import shiplib
from common import base
from shiplib import box, fin, half_ring, join, loft, nozzle, stations, wing

L = 30.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(stripe=(0.75, 0.42, 0.1))

    def body(t):
        k = min(1.0, t / 0.3) ** 0.7
        top = 1.0 + 3.2 * k
        w = 3.6 * (0.45 + 0.55 * min(1.0, t / 0.2) ** 0.6)
        return dict(half=[(0.0, top), (w * 0.7, top), (w, top - 1.2 * k), (w, 0.4), (w * 0.85, -1.2), (0.0, -1.2)])

    # Faces: 0 top R, 1 shoulder R, 2 side R, 3 chamfer R, 4 belly R, then L.
    def paint_of(st, u, up, i):
        if st.get("cap"):
            return metal if st["cap"] == "back" else belly
        if i in (0, 9) and 0.12 < st["t"] < 0.26:
            return glass
        if i in (1, 8) and st["t"] > 0.3:
            return stripe
        if i in (3, 4, 5, 6):
            return belly
        return hull

    parts = [loft("body", stations([i / 24 for i in range(25)], body, L), half_ring, paint_of=paint_of)]
    for side in (-1, 1):
        w = wing(f"wing{side}", 3.4, 10.0, (1.0, 14.5), (11.0, 15.0), -0.6, 0.7, mat=hull, tip_z=0.0)
        f = fin(f"fin{side}", (2.6, 9.5, 4.0), 5.0, 3.6, 3.0, 0.3, cant=side * 0.3, mat=hull)
        if side < 0:
            w.scale.x = -1
            f.location.x = -2.6
        parts += [w, f]
    for x in (-1.6, 1.6):
        parts += nozzle(f"drive{x}", 1.1, 1.3, (x, L / 2 + 0.6, 1.4), bell=metal, glow=drive)
    for (x, t) in ((0.0, 0.2), (-2.4, 0.8), (2.4, 0.8)):
        parts.append(box(f"pad{x}{t}", (1.0, 1.0, 0.4), (x, -L / 2 + t * L, -1.4), mat=metal, bevel=0.06))
    return join(parts, "Shuttle")
