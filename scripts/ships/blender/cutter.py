# The Modular Cutter (50 tons), the Police Cutter: a slim cylinder in three parts, a cockpit section with a rounded
# nose and glazing, a long cargo module with a recessed panel down its side, and a slightly wider drive section with
# one drive. In police colours: grey with a blue band. Built 26 m long (the game scales it).
import math
import shiplib
from common import base
from shiplib import cone, join, loft, nozzle, paint, round_ring, stations

R = 2.2


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    panel = 7
    shiplib.MATS[:] = base(stripe=(0.12, 0.3, 0.72)) + [paint("panel", (0.5, 0.5, 0.52), panels=0.2)]

    def nose(t):
        k = (1 - (1 - min(1.0, t / 0.6)) ** 2) ** 0.5
        return dict(w=R * k + 0.05, h=R * k + 0.05, z=0, s=2.0)

    def nose_paint(st, u, top):
        if st.get("cap"):
            return metal
        return glass if top and 0.35 < st["t"] < 0.6 and abs(u) < 0.85 else hull

    parts = [loft("nose", stations([i / 16 for i in range(17)], nose, 7.0, y0=-13.0), round_ring, n=32, paint_of=nose_paint)]

    def module(t):
        return dict(w=R * 0.97, h=R * 0.97, z=0, s=2.0)

    def module_paint(st, u, top):
        if st.get("cap"):
            return metal
        if abs(u) > 0.93 and 0.1 < st["t"] < 0.9:
            return panel
        sn = (1 - u * u) ** 0.5
        return stripe if top and sn > 0.93 else hull

    parts.append(loft("module", stations([i / 10 for i in range(11)], module, 12.0, y0=-5.8), round_ring, n=32, paint_of=module_paint))
    rot = (math.radians(-90), 0, 0)
    parts.append(cone("collar", R * 1.02, R * 1.02, 0.5, (0, -5.9, 0), rot, segs=32, mat=metal))
    parts.append(cone("drivesec", R * 1.12, R * 1.0, 6.0, (0, 9.4, 0), rot, segs=32, mat=hull))
    parts.append(cone("collar2", R * 1.15, R * 1.15, 0.5, (0, 6.4, 0), rot, segs=32, mat=stripe))
    parts += nozzle("drive", 1.5, 1.4, (0, 13.1, 0), bell=metal, glow=drive)
    return join(parts, "PoliceCutter")
