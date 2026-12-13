# The Type P Corsair (400 tons): after Ian Stead's render, a broad flat delta hull behind a long narrow neck that ends
# in a bridge pod at the nose, a domed bay on the port flank of the delta, tall fins at its trailing corners, four
# double turrets on its back and a row of drives across the trailing edge. Pirate dark grey with blood-red panels.
# Built 50 m long (the game scales it).
import shiplib
from common import base
from shapes import lerp_table
from shiplib import fin, join, lifting_ring, loft, nozzle, sphere, stations, turret

L = 50.0
PROFILE = [
    (0.0, dict(w=0.15, h=0.2, b=0.2, e=0.2, p=2.0, q=2.0)),
    (0.06, dict(w=2.6, h=1.5, b=1.3, e=0.4, p=2.0, q=2.0)),
    (0.15, dict(w=2.8, h=1.6, b=1.3, e=0.4, p=2.0, q=2.0)),
    (0.21, dict(w=1.7, h=1.1, b=1.0, e=0.4, p=2.0, q=2.0)),
    (0.38, dict(w=1.8, h=1.2, b=1.0, e=0.4, p=2.0, q=2.4)),
    (0.5, dict(w=6.0, h=2.0, b=1.4, e=0.35, p=1.5, q=3.0)),
    (1.0, dict(w=14.0, h=2.3, b=1.5, e=0.3, p=1.3, q=3.0)),
]


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.43, 0.43, 0.44), belly=(0.31, 0.31, 0.32), stripe=(0.5, 0.07, 0.07))

    def sec(t):
        return lerp_table(PROFILE, t)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        if not top:
            return belly
        if 0.03 < t < 0.1 and abs(u) < 0.6:
            return glass
        if 0.2 < t < 0.38 and abs(u) < 0.35:
            return stripe
        if t > 0.45 and (0.2 < abs(u) < 0.34 or (0.74 < t < 0.8 and abs(u) < 0.75)):
            return stripe
        return hull

    st = stations([i / 48 for i in range(49)], sec, L)
    parts = [loft("body", st, lifting_ring, n=40, paint_of=paint_of)]
    # The domed bay on the port flank, half sunk into the delta's edge.
    parts.append(sphere("bay", 3.6, (-11.6, 15.0, 0.4), scale=(0.75, 1.0, 0.85), mat=hull, segs=24, rings=12))
    for side in (-1, 1):
        parts.append(fin(f"fin{side}", (side * 12.6, L / 2 - 6.5, 0.4), 6.0, 6.0, 4.0, 0.5, cant=side * -0.25, mat=hull))
    for x, y in ((-4.0, 4.0), (4.0, 4.0), (-7.5, 14.0), (7.5, 14.0)):
        top = sec((y + L / 2) / L)
        z = top["e"] + top["h"] * (1 - (abs(x) / top["w"]) ** top["p"])
        parts += turret(f"turret{x}{y}", (x, y, z - 0.2), 0.95, hull=hull, gun=gun)
    for x in (-7.5, -2.6, 2.6, 7.5):
        parts += nozzle(f"drive{x}", 1.3, 1.5, (x, L / 2 + 0.6, 0.3), bell=metal, glow=drive)
    return join(parts, "Corsair")
