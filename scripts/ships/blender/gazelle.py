# The Gazelle Close Escort (400 tons): after Keith's art, a long tapering forward hull with a rounded nose and a
# canopy, a drop tank slung along each flank, and a big squared engineering block at the back, taller and wider than
# the rest, with a broad drive and four round ones. Two particle barbettes on the spine, two triple turrets on the
# block. Navy grey with an Imperial red band. Built 52 m long (the game scales it).
import shiplib
from common import base
from shapes import lerp_table, oval_top
from shiplib import box, join, loft, nozzle, round_ring, stations, turret

L = 52.0
PROFILE = [
    (0.0, dict(w=0.4, h=0.4, s=2.2, z=0.3)),
    (0.05, dict(w=1.8, h=1.6, s=2.4, z=0.3)),
    (0.2, dict(w=2.8, h=2.4, s=2.8, z=0.2)),
    (0.55, dict(w=3.3, h=2.9, s=3.0, z=0.0)),
    (0.6, dict(w=5.2, h=4.4, s=4.0, z=0.4)),
    (0.97, dict(w=5.2, h=4.4, s=4.0, z=0.4)),
    (1.0, dict(w=4.6, h=3.9, s=4.0, z=0.4)),
]


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.56, 0.57, 0.59), stripe=(0.6, 0.1, 0.1))

    def sec(t):
        return lerp_table(PROFILE, t)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if top and 0.06 < t < 0.13 and abs(u) < 0.55:
            return glass
        if 0.47 < t < 0.53 or 0.8 < t < 0.84:
            return stripe
        return belly if sn < -0.5 else hull

    parts = [loft("body", stations([i / 40 for i in range(41)], sec, L), round_ring, n=32, paint_of=paint_of)]
    for side in (-1, 1):
        parts.append(box(f"droptank{side}", (1.5, 21.0, 2.4), (side * 3.6, -3.0, -0.6), mat=belly, bevel=0.5))
        parts.append(box(f"tankband{side}", (1.56, 0.8, 2.46), (side * 3.6, -3.0, -0.6), mat=stripe, bevel=0.3))
    for y in (-10.0, 0.0):
        s = sec((y + L / 2) / L)
        parts += turret(f"barbette{y}", (0, y, oval_top(s, 0) - 0.25), 1.35, hull=hull, gun=gun, barrels=1)
    s = sec(0.78)
    for x in (-2.6, 2.6):
        parts += turret(f"turret{x}", (x, 0.78 * L - L / 2, oval_top(s, x) - 0.2), 1.0, hull=hull, gun=gun, barrels=3)
    parts.append(box("drivebox", (3.6, 1.0, 2.0), (0, L / 2 + 0.2, 0.4), mat=metal, bevel=0.2))
    parts.append(box("driveglow", (3.0, 0.2, 1.5), (0, L / 2 + 0.6, 0.4), mat=drive))
    for x in (-3.4, 3.4):
        for z in (-2.2, 3.0):
            parts += nozzle(f"drive{x}{z}", 1.1, 1.3, (x, L / 2 + 0.5, z), bell=metal, glow=drive)
    return join(parts, "GazelleCloseEscort")
