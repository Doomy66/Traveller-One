# The Kinunir Battle Cruiser (1,250 tons): after the Classic art, a long faceted wedge, a blade at the nose widening
# to a broad stern, with a raised ridge along the back, a long rail down each side, two drive nacelles under the
# stern corners, and her turrets along the upper facets. Navy grey with an Imperial red rail. Built 64 m long (the
# game scales it).
import shiplib
from common import base
from shapes import lerp_table
from shiplib import half_ring, join, loft, nozzle, round_ring, stations, turret

L = 64.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.6, 0.61, 0.62), stripe=(0.6, 0.1, 0.1))

    def sec(t):
        k = t ** 0.85
        w = 0.3 + 13.0 * k
        zt = 0.4 + 6.0 * min(1.0, t / 0.7) ** 0.8
        return dict(half=[(0.0, zt), (w * 0.3, zt * 0.85), (w, 0.0), (w * 0.86, -2.6 * k - 0.2), (0.0, -2.8 * k - 0.2)], w=w, zt=zt)

    def paint_of(st, u, top, i):
        if st.get("cap"):
            return metal
        f = i if i < 4 else 7 - i
        t = st["t"]
        if f == 0 and 0.22 < t < 0.3:
            return glass
        if f == 1 and 0.55 < t < 0.62:
            return stripe
        if f == 2:
            return stripe
        return hull if f < 2 else belly

    parts = [loft("body", stations([i / 40 for i in range(41)], sec, L), half_ring, paint_of=paint_of)]

    def nacelle(t):
        k = min(1.0, t / 0.2) ** 0.6
        return dict(w=2.3 * k + 0.1, h=2.0 * k + 0.1, s=2.4, z=-2.6)

    for x in (-9.0, 9.0):
        n = loft(f"nacelle{x}", stations([i / 16 for i in range(17)], nacelle, 20.0, y0=L / 2 - 19.0), round_ring, n=24,
                 paint_of=lambda st, u, top: metal if st.get("cap") else (hull if top else belly))
        n.location = (x, 0, 0)
        parts.append(n)
        parts += nozzle(f"drive{x}", 2.0, 2.2, (x, L / 2 + 1.6, -2.6), bell=metal, glow=drive)
    for k, t in enumerate((0.42, 0.55, 0.68, 0.81)):
        s = sec(t)
        for side in (-1, 1):
            x = side * s["w"] * 0.42
            # On the upper facet: from the ridge's shoulder (0.3 w) down to the edge.
            z = s["zt"] * 0.85 * (1 - (abs(x) - s["w"] * 0.3) / (s["w"] * 0.7))
            parts += turret(f"turret{k}{side}", (x, -L / 2 + t * L, z - 0.3), 1.0, hull=hull, gun=gun, barrels=2)
    return join(parts, "KinunirBattleCruiser")
