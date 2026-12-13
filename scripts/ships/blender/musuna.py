# The Musuna Frigate (2,000 tons, a lower-tech navy's): no published exterior, so designed in the fleet's style from
# its needle hull: a long slim needle with a fine nose, the bridge glazed forward, rings of turrets along the back and
# flanks, a missile bay's doors under the belly and a ring of six drives. Grey with an olive band. Built 92 m long (the
# game scales it).
import math
import shiplib
from common import base
from shapes import lerp_table, oval_top
from shiplib import box, join, loft, nozzle, round_ring, stations, turret

L = 92.0
PROFILE = [
    (0.0, dict(w=0.1, h=0.1)),
    (0.28, dict(w=5.6, h=5.2)),
    (0.88, dict(w=6.4, h=5.8)),
    (1.0, dict(w=5.6, h=5.2)),
]


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.57, 0.58, 0.56), stripe=(0.3, 0.38, 0.17))

    def sec(t):
        return dict(lerp_table(PROFILE, t), s=2.0)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if top and 0.17 < t < 0.22 and abs(u) < 0.5:
            return glass
        if 0.36 < t < 0.39 or 0.8 < t < 0.83:
            return stripe
        return belly if sn < -0.5 else hull

    Y = lambda t: -L / 2 + t * L
    parts = [loft("body", stations([i / 48 for i in range(49)], sec, L), round_ring, n=32, paint_of=paint_of)]
    for k, t in enumerate((0.45, 0.55, 0.65, 0.75)):
        s = sec(t)
        parts += turret(f"top{k}", (0, Y(t), oval_top(s, 0) - 0.3), 1.2, hull=hull, gun=gun, barrels=3)
        for side in (-1, 1):
            x = side * s["w"] * 0.72
            parts += turret(f"side{k}{side}", (x, Y(t) + 3.0, oval_top(s, x) - 0.3), 1.0, hull=hull, gun=gun, barrels=3)
    parts.append(box("bay", (5.0, 12.0, 0.4), (0, Y(0.6), -6.0), mat=metal, bevel=0.1))
    for k in range(6):
        a = math.radians(60 * k + 30)
        parts += nozzle(f"drive{k}", 1.7, 2.0, (3.4 * math.cos(a), L / 2 + 0.8, 3.2 * math.sin(a)), bell=metal, glow=drive)
    return join(parts, "MusunaFrigate")
