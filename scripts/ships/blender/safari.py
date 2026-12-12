# The Type K Safari Ship (200 tons): a long hull with a sharp prow, an upper deck of observation lounges with big
# windows, a tail fin, and the ship's launch carried slung under the forward hull. Grey with an olive stripe. Built
# 38 m long (the game scales it).
import math
import shiplib
from common import LIT, base
from shiplib import box, cone, fin, half_ring, join, loft, nozzle, paint, stations

L = 38.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    lit = 7
    shiplib.MATS[:] = base(stripe=(0.38, 0.42, 0.18)) + [paint("lit", (0.05, 0.05, 0.05), **LIT)]

    def body(t):
        k = min(1.0, t / 0.3) ** 0.8
        w = 0.3 + 3.6 * k
        return dict(half=[(0.0, 0.4 + 2.4 * k), (w * 0.6, 0.4 + 2.4 * k), (w, 0.6 + 0.6 * k), (w, -0.6), (w * 0.8, -1.8 * k - 0.2), (0.0, -1.8 * k - 0.2)])

    # Faces: 0 top R, 1 shoulder R, 2 side R, 3 chamfer R, 4 belly R, then L (5 to 9).
    def paint_of(st, u, up, i):
        if st.get("cap"):
            return metal if st["cap"] == "back" else hull
        if i in (2, 7) and 0.32 < st["t"] < 0.85:
            return stripe
        if i in (3, 4, 5, 6):
            return belly
        return hull

    parts = [loft("body", stations([i / 24 for i in range(25)], body, L), half_ring, paint_of=paint_of)]
    # Upper deck: the lounges.
    parts.append(box("deck", (5.6, 16.0, 2.0), (0, 2.0, 3.6), mat=hull, bevel=0.5))
    parts.append(box("lounge", (5.8, 13.0, 0.9), (0, 2.0, 3.7), mat=lit, bevel=0.1))
    parts.append(box("bridge", (3.6, 3.0, 1.6), (0, -7.0, 3.4), mat=hull, bevel=0.5))
    parts.append(box("bridgeglass", (3.2, 0.5, 0.7), (0, -8.5, 3.6), mat=glass, bevel=0.1))
    parts.append(fin("fin", (0.0, 12.0, 2.6), 6.0, 4.4, 4.0, 0.35, mat=hull))
    # The launch, slung under the forward hull.
    rot = (math.radians(-90), 0, 0)
    parts.append(cone("launch", 1.5, 1.5, 9.0, (0, -4.0, -3.4), rot, segs=24, mat=hull))
    parts.append(cone("launchnose", 0.6, 1.5, 1.6, (0, -9.3, -3.4), rot, segs=24, mat=glass))
    parts.append(cone("launchring", 1.7, 1.7, 1.0, (0, 0.2, -3.4), rot, segs=24, mat=stripe))
    parts.append(box("clamp", (1.2, 4.0, 1.2), (0, -4.0, -2.2), mat=metal))
    for x in (-1.8, 1.8):
        parts += nozzle(f"drive{x}", 1.2, 1.4, (x, L / 2 + 0.6, 0.6), bell=metal, glow=drive)
    return join(parts, "SafariShip")
