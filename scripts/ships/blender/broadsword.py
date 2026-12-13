# The Broadsword Mercenary Cruiser (800 tons): after Ian Stead's and Jae Stewart's art, a sphere banded in red panels
# with a modular cutter docked along its front, its nose out ahead, eight triple turrets round the upper hemisphere and
# a cluster of drives at the back. Mercenary light grey and red. Built 22 m across (the game scales it).
import math
import shiplib
from common import base
from shiplib import join, loft, nozzle, round_ring, stations, turret

R = 11.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.66, 0.66, 0.67), stripe=(0.56, 0.1, 0.1))

    def ball(t):
        r = R * max(0.03, (1 - (2 * t - 1) ** 2)) ** 0.5
        return dict(w=r, h=r * 0.96, s=2.0)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if 0.3 < t < 0.36 or 0.64 < t < 0.7:
            return stripe
        if 0.42 < t < 0.58 and abs(u) > 0.8:
            return stripe
        return belly if sn < -0.55 else hull

    parts = [loft("sphere", stations([0.5 - 0.5 * math.cos(math.pi * i / 40) for i in range(41)], ball, 2 * R), round_ring, n=40, paint_of=paint_of)]

    # The modular cutter in her cradle: a long rounded hull along the top front, half sunk, her nose out ahead.
    CL = 17.0

    def cutter(t):
        k = min(1.0, t / 0.18) ** 0.6 * min(1.0, (1 - t) / 0.05 + 0.4)
        return dict(w=1.9 * k + 0.05, h=1.7 * k + 0.05, s=2.6, z=7.6)

    def cutter_paint(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        if top and 0.08 < t < 0.17 and abs(u) < 0.6:
            return glass
        if 0.46 < t < 0.5:
            return stripe
        return hull if top else belly

    parts.append(loft("cutter", stations([i / 24 for i in range(25)], cutter, CL, y0=-R - 5.0), round_ring, n=24, paint_of=cutter_paint))
    for k in range(8):
        lat = math.radians(32 if k % 2 else 58)
        az = math.radians(45 * k + 22.5)
        x, y = R * math.cos(lat) * math.cos(az), R * math.cos(lat) * math.sin(az)
        if y < -4 and abs(x) < 3:  # clear of the cutter
            x += 3.5
        z = (R * R - x * x - y * y) ** 0.5 * 0.96
        parts += turret(f"turret{k}", (x, y, z - 0.3), 0.95, hull=hull, gun=gun, barrels=3)
    for x, z in ((-3.4, 3.2), (3.4, 3.2), (-3.4, -3.2), (3.4, -3.2)):
        y = (R * R - x * x - z * z) ** 0.5
        parts += nozzle(f"drive{x}{z}", 1.9, 2.2, (x, y + 0.6, z), bell=metal, glow=drive)
    return join(parts, "BroadswordMercenaryCruiser")
