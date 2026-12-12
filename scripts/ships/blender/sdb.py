# The System Defence Boat (200 tons): a long, faceted spindle tapering to a sharp nose, the bridge raised in a low
# canopy, heavy turrets on the back and belly, dorsal and ventral fins and three drives in a broad tail. Navy grey
# with a dark blue band. Built 40 m long (the game scales it).
import shiplib
from common import base
from shiplib import fin, join, loft, nozzle, round_ring, stations, turret

L = 40.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.56, 0.58, 0.6), belly=(0.38, 0.39, 0.41), stripe=(0.1, 0.18, 0.38))

    def body(t):
        k = min(1.0, t / 0.55) ** 0.75 * (1 - 0.12 * max(0.0, (t - 0.9) / 0.1))
        return dict(w=3.6 * k + 0.05, h=2.8 * k + 0.05, s=3.2)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if top and 0.28 < t < 0.4 and abs(u) < 0.5:
            return glass
        if 0.6 < t < 0.65:
            return stripe
        return belly if sn < -0.4 else hull

    parts = [loft("body", stations([i / 30 for i in range(31)], body, L), round_ring, n=32, paint_of=paint_of)]
    parts.append(fin("dorsal", (0.0, 9.0, 2.4), 8.0, 3.2, 5.0, 0.4, mat=hull))
    parts.append(fin("ventral", (0.0, 11.0, -2.4), 6.0, 2.6, 4.0, 0.4, cant=3.14159, mat=belly))
    for s in (-1, 1):
        parts.append(fin(f"side{s}", (s * 3.2, 12.0, 0.0), 5.0, 2.0, 3.0, 0.3, cant=s * 1.5708, mat=hull))
    parts += turret("turretA", (0, -2.0, 2.7), 1.1, hull=hull, gun=gun, barrels=3)
    parts += turret("turretB", (0, 4.0, 2.75), 1.1, hull=hull, gun=gun, barrels=3)
    for (x, z) in ((-1.8, 0.8), (1.8, 0.8), (0.0, -1.2)):
        parts += nozzle(f"drive{x}{z}", 1.2, 1.4, (x, L / 2 + 0.6, z), bell=metal, glow=drive)
    return join(parts, "SystemDefenceBoat")
