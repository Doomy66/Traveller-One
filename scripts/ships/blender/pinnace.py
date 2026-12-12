# The 40-ton Pinnace: a slim, pointed fuselage, delta wings swept well back, a tall dorsal fin, the cockpit glazed
# behind the nose and one drive. Built 18 m long (the game scales it).
import shiplib
from common import base
from shiplib import fin, join, loft, nozzle, round_ring, stations, wing

L = 18.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(stripe=(0.15, 0.27, 0.55))

    def body(t):
        k = min(1.0, t / 0.4) ** 0.65 * (1 - 0.3 * max(0.0, (t - 0.85) / 0.15))
        return dict(w=1.5 * k + 0.04, h=1.4 * k + 0.04, z=0.0, s=2.3, flat=-1.0 * min(1.0, k * 1.2))

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if sn < -0.55:
            return belly
        if top and 0.18 < st["t"] < 0.34 and abs(u) < 0.8:
            return glass
        return stripe if abs(sn) < 0.2 and st["t"] > 0.36 else hull

    parts = [loft("body", stations([i / 24 for i in range(25)], body, L), round_ring, n=32, paint_of=paint_of)]
    for side in (-1, 1):
        w = wing(f"wing{side}", 1.2, 6.5, (-2.0, 7.5), (6.5, 8.6), -0.5, 0.45, mat=hull, tip_z=-0.2)
        if side < 0:
            w.scale.x = -1
        parts.append(w)
    parts.append(fin("fin", (0.0, 3.5, 1.1), 4.5, 3.2, 3.0, 0.25, mat=hull))
    parts += nozzle("drive", 0.9, 1.0, (0, L / 2 + 0.45, 0.0), bell=metal, glow=drive)
    return join(parts, "Pinnace")
