# The Fuel Tanker (300 tons): after the published tanker side views, a long freighter of three squared tank
# sections with rounded shoulders, banded with hazard orange, a bridge block at the front and a drive block at the
# back. Built 56 m long (the game scales it).
import math
import shiplib
from common import base
from shiplib import box, cone, join, loft, nozzle, round_ring, stations, turret


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(stripe=(0.8, 0.42, 0.1))

    def tank(t):
        k = (1 - (1 - min(1.0, t / 0.12, (1 - t) / 0.12)) ** 2) ** 0.5
        return dict(w=4.4 * (0.55 + 0.45 * k), h=4.0 * (0.55 + 0.45 * k), s=3.6)

    def tank_paint(st, u, top):
        if st.get("cap"):
            return metal
        if 0.46 < st["t"] < 0.54:
            return stripe
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        return belly if sn < -0.5 else hull

    parts = []
    for k in range(3):
        parts.append(loft(f"tank{k}", stations([i / 16 for i in range(17)], tank, 13.0, y0=-17.0 + k * 13.6), round_ring, n=32, paint_of=tank_paint))
    rot = (math.radians(-90), 0, 0)
    parts.append(cone("spine", 1.6, 1.6, 42.0, (0, 2.0, 0), rot, segs=16, mat=metal))
    parts.append(box("bridge", (6.4, 7.0, 6.0), (0, -21.0, 0.6), mat=hull, bevel=0.8))
    parts.append(box("bridgeglass", (5.4, 0.6, 1.2), (0, -24.4, 2.0), mat=glass, bevel=0.2))
    parts.append(box("driveblock", (8.0, 6.0, 7.0), (0, 26.0, 0), mat=hull, bevel=0.6))
    for x in (-2.0, 2.0):
        parts += nozzle(f"drive{x}", 1.6, 1.8, (x, 29.6, 0), bell=metal, glow=drive)
    parts += turret("turret", (0, 25.0, 3.5), 0.9, hull=hull, gun=gun)
    return join(parts, "FuelTanker")
