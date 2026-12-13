# The Destroyer Escort (1,000 tons, a close-structure hull): after the wiki's destroyer escort image, a long spine
# with a pointed nose, a broad drum hull amidships with a sensor dish on top, and four big cylinders clustered round
# the spine at the back, each ending in a drive. Turrets on the drum. Navy grey with an Imperial red band. Built
# 62 m long (the game scales it).
import math
import shiplib
from common import base
from shapes import lerp_table
from shiplib import cone, join, loft, nozzle, round_ring, stations, turret

L = 62.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.6, 0.61, 0.63), stripe=(0.6, 0.1, 0.1))

    def plain(st, u, top):
        if st.get("cap"):
            return metal
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        return belly if sn < -0.5 else hull

    def spine(t):
        return lerp_table([(0.0, dict(w=0.2, h=0.2)), (0.12, dict(w=2.6, h=2.6)), (1.0, dict(w=2.4, h=2.4))], t)

    def spine_paint(st, u, top):
        if top and 0.05 < st["t"] < 0.1 and abs(u) < 0.6 and not st.get("cap"):
            return glass
        return plain(st, u, top)

    parts = [loft("spine", stations([i / 40 for i in range(41)], spine, L), round_ring, n=28, paint_of=spine_paint)]

    def drum(t):
        k = (1 - (1 - min(1.0, t / 0.15, (1 - t) / 0.15)) ** 2) ** 0.5
        return dict(w=5.0 * (0.6 + 0.4 * k), h=5.0 * (0.6 + 0.4 * k), s=2.0)

    def drum_paint(st, u, top):
        if not st.get("cap") and (0.45 < st["t"] < 0.55):
            return stripe
        return plain(st, u, top)

    parts.append(loft("drum", stations([i / 20 for i in range(21)], drum, 20.0, y0=-14.0), round_ring, n=36, paint_of=drum_paint))
    parts.append(cone("dishpost", 0.4, 0.4, 2.0, (0, -8.0, 5.6), segs=10, mat=metal))
    parts.append(cone("dish", 0.3, 2.6, 0.9, (0, -8.0, 6.9), (math.radians(-20), 0, 0), segs=28, mat=hull))

    def pod(t):
        k = (1 - (1 - min(1.0, t / 0.12, (1 - t) / 0.06)) ** 2) ** 0.5
        return dict(w=2.9 * (0.55 + 0.45 * k), h=2.9 * (0.55 + 0.45 * k), s=2.0)

    for x, z in ((-3.6, 3.6), (3.6, 3.6), (-3.6, -3.6), (3.6, -3.6)):
        p = loft(f"pod{x}{z}", stations([i / 20 for i in range(21)], pod, 22.0, y0=8.0), round_ring, n=28, paint_of=plain)
        p.location = (x, 0, z)
        parts.append(p)
        parts += nozzle(f"drive{x}{z}", 1.8, 2.0, (x, 30.6, z), bell=metal, glow=drive)
    for x, y in ((-2.4, -10.0), (2.4, -10.0), (-2.4, -1.0), (2.4, -1.0)):
        parts += turret(f"turret{x}{y}", (x, y, (25.0 - x * x) ** 0.5 - 0.3), 0.95, hull=hull, gun=gun, barrels=3)
    return join(parts, "DestroyerEscort")
