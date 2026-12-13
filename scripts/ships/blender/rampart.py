# The Rampart Light Fighter (10 tons): no published exterior, so designed in the fleet's style from its needle hull:
# a slim needle fuselage with a bubble canopy, small delta wings and twin canted fins at the back, one fixed laser
# under the nose and a single drive. Navy grey with an Imperial red flash. Built 11 m long (the game scales it).
import math
import shiplib
from common import base
from shapes import lerp_table
from shiplib import cone, fin, join, loft, nozzle, round_ring, sphere, stations, wing

L = 11.0
PROFILE = [
    (0.0, dict(w=0.04, h=0.04, s=2.0)),
    (0.35, dict(w=0.62, h=0.6, s=2.0)),
    (0.8, dict(w=0.72, h=0.62, s=2.2)),
    (1.0, dict(w=0.6, h=0.55, s=2.2)),
]


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.58, 0.59, 0.61), stripe=(0.62, 0.1, 0.1))

    def sec(t):
        return lerp_table(PROFILE, t)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if 0.12 < t < 0.2:
            return stripe
        return belly if sn < -0.5 else hull

    Y = lambda t: -L / 2 + t * L
    parts = [loft("body", stations([i / 30 for i in range(31)], sec, L), round_ring, n=24, paint_of=paint_of)]
    parts.append(sphere("canopy", 0.55, (0, Y(0.36), 0.45), scale=(0.9, 2.0, 0.8), mat=glass, segs=20, rings=10))
    for side in (-1, 1):
        w = wing(f"wing{side}", 0.6, 3.4, (Y(0.5), Y(0.95)), (Y(0.86), Y(0.98)), -0.15, 0.25, mat=hull, tip_z=-0.05)
        if side < 0:
            w.scale.x = -1
        parts.append(w)
        parts.append(fin(f"fin{side}", (side * 0.45, Y(0.78), 0.35), 1.8, 1.4, 1.1, 0.14, cant=side * -0.35, mat=stripe))
    parts.append(cone("laser", 0.09, 0.07, 2.4, (0, Y(0.2), -0.5), (math.radians(90), 0, 0), segs=10, mat=gun))
    parts += nozzle("drive", 0.5, 0.6, (0, L / 2 + 0.25, 0), bell=metal, glow=drive)
    return join(parts, "RampartLightFighter")
