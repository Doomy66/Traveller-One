# The Express Boat (100 tons): a long cylinder with a rounded nose, raised bands round its jump section and red
# service bands, a dish at the nose for the message traffic and no manoeuvre drive (it is towed in and out by
# tenders). Built 34 m long (the game scales it).
import math
import shiplib
from common import base
from shiplib import cone, join, loft, round_ring, stations

R = 2.6


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(stripe=(0.62, 0.12, 0.1))

    def body(t):
        k = (1 - (1 - min(1.0, t / 0.12)) ** 2) ** 0.5
        e = (1 - (1 - min(1.0, (1 - t) / 0.06)) ** 2) ** 0.5
        r = R * min(k, e) * 0.9 + R * 0.1
        return dict(w=r, h=r, s=2.0)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        if 0.05 < t < 0.1 and top and abs(u) < 0.5:
            return glass
        if 0.14 < t < 0.17 or 0.83 < t < 0.86:
            return stripe
        return hull if top or abs(u) > 0.4 else belly

    parts = [loft("body", stations([i / 40 for i in range(41)], body, 34.0), round_ring, n=32, paint_of=paint_of)]
    rot = (math.radians(-90), 0, 0)
    for k in range(6):  # the jump grid bands
        parts.append(cone(f"band{k}", R * 1.08, R * 1.08, 0.8, (0, -4.0 + k * 3.2, 0), rot, segs=32, mat=metal))
    parts.append(cone("mast", 0.25, 0.25, 2.4, (0, -18.0, 0), rot, segs=8, mat=metal))
    parts.append(cone("dish", 0.3, 1.8, 0.7, (0, -19.4, 0), rot, segs=24, mat=hull))
    parts.append(cone("aft", R * 0.7, R * 0.5, 1.4, (0, 17.4, 0), rot, segs=24, mat=metal))
    return join(parts, "XBoat")
