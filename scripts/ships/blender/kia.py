# The Kia Heavy Fighter (50 tons, Zhodani): after the FASA plan and art, a long pointed fuselage with big wings swept
# back from mid-length to hooked tips, a tall swept dorsal fin, a canopy forward, a fusion gun turret on the back and
# a missile rack under the belly. Zhodani pale grey with deep blue. Built 18 m long (the game scales it).
import math
import shiplib
from common import base
from shapes import lerp_table, oval_top
from shiplib import box, cone, fin, join, loft, nozzle, round_ring, stations, turret, wing

L = 18.0
PROFILE = [
    (0.0, dict(w=0.05, h=0.05, s=2.0)),
    (0.3, dict(w=1.2, h=0.95, s=2.2)),
    (0.6, dict(w=1.6, h=1.0, s=2.4)),
    (1.0, dict(w=1.0, h=0.8, s=2.4)),
]


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.66, 0.68, 0.72), belly=(0.44, 0.45, 0.48), stripe=(0.14, 0.28, 0.62))

    def sec(t):
        return lerp_table(PROFILE, t)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if top and 0.14 < t < 0.32 and abs(u) < 0.6:
            return glass
        if 0.62 < t < 0.7:
            return stripe
        return belly if sn < -0.5 else hull

    Y = lambda t: -L / 2 + t * L
    parts = [loft("body", stations([i / 36 for i in range(37)], sec, L), round_ring, n=28, paint_of=paint_of)]
    for side in (-1, 1):
        w = wing(f"wing{side}", 1.2, 7.0, (Y(0.36), Y(0.8)), (Y(0.86), Y(1.02)), -0.2, 0.55, mat=hull, tip_z=0.25)
        tip = wing(f"tip{side}", 6.4, 7.2, (Y(0.82), Y(0.98)), (Y(1.0), Y(1.1)), 0.2, 0.3, mat=stripe, tip_z=0.3)
        if side < 0:
            w.scale.x = -1
            tip.scale.x = -1
        parts += [w, tip]
    parts.append(fin("dorsal", (0.0, Y(0.62), oval_top(sec(0.62), 0) - 0.1), 4.6, 3.2, 3.0, 0.3, mat=stripe))
    parts += turret("gun", (0, Y(0.44), oval_top(sec(0.44), 0) - 0.1), 0.5, hull=hull, gun=gun, barrels=1)
    parts.append(box("rack", (0.9, 2.2, 0.5), (0, Y(0.45), -1.0), mat=metal, bevel=0.1))
    parts += nozzle("drive", 0.75, 0.9, (0, L / 2 + 0.4, 0), bell=metal, glow=drive)
    return join(parts, "KiaHeavyFighter")
