# The Type J Seeker (100 tons), the belt miner: a flat wedge, pointed at the nose and broad at the back, a raised
# ridge down its spine with a dome behind the cockpit, ore pods slung low on each flank, and two drives. Worn grey
# with a hazard yellow stripe. Built 30 m long (the game scales it).
import shiplib
from common import base
from shiplib import cone, half_ring, join, loft, nozzle, sphere, stations, turret

L = 30.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.6, 0.6, 0.59), stripe=(0.78, 0.6, 0.12))

    def body(t):
        k = 0.08 + 0.92 * t ** 0.85
        return dict(half=[(0.0, 0.4 + 3.4 * k), (1.0 * k, 0.4 + 3.4 * k), (8.0 * k, 0.0), (7.2 * k, -0.9 - 0.6 * k), (0.0, -0.9 - 0.6 * k)])

    # Faces: 0 ridge R, 1 slope R, 2 lower edge R, 3 belly R, then L (4 to 7).
    def paint_of(st, u, up, i):
        if st.get("cap"):
            return metal if st["cap"] == "back" else hull
        if i in (0, 7) and 0.25 < st["t"] < 0.38:
            return glass
        if i in (2, 5) and st["t"] > 0.3:
            return stripe
        if i in (3, 4):
            return belly
        return hull

    parts = [loft("body", stations([i / 20 for i in range(21)], body, L), half_ring, paint_of=paint_of)]
    parts.append(sphere("dome", 1.4, (0, 2.5, 3.4), scale=(1, 1.3, 0.7), mat=glass))
    import math
    rot = (math.radians(-90), 0, 0)
    for x in (-4.6, 4.6):  # ore pods
        parts.append(cone(f"pod{x}", 1.3, 1.3, 9.0, (x, 7.0, -1.6), rot, segs=20, mat=metal))
        parts.append(cone(f"podcap{x}", 0.5, 1.3, 1.4, (x, 1.8, -1.6), rot, segs=20, mat=metal))
    for x in (-2.4, 2.4):
        parts += nozzle(f"drive{x}", 1.1, 1.3, (x, L / 2 + 0.6, 1.0), bell=metal, glow=drive)
    parts += turret("turret", (0, 8.0, 3.2), 0.8, hull=hull, gun=gun, barrels=1)
    return join(parts, "MiningShip")
