# The Type Y Yacht (200 tons): no exterior art is published, so a sleek private ship in the fleet's style. A long,
# smooth hull tapering to a fine nose, a wide glazed lounge along its back, small swept wings and a raised tail
# fin. An executive's toy, so not fleet grey: a glossy pearl champagne upper hull, deep royal blue below and a gold
# pinstripe between. Built 36 m long (the game scales it).
import shiplib

FINISH = dict(metallic=0.45, rough=0.3)
from common import LIT, base
from shiplib import fin, join, loft, nozzle, paint, round_ring, stations, wing

L = 36.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    lit = 7
    shiplib.MATS[:] = base(hull=(0.78, 0.72, 0.6), belly=(0.12, 0.2, 0.48), stripe=(0.85, 0.66, 0.25), scale=0.3) + [paint("lit", (0.05, 0.05, 0.05), **LIT)]
    shiplib.MATS[0] = paint("hull", (0.78, 0.72, 0.6), rough=0.3)  # smooth, no panel seams
    shiplib.MATS[1] = paint("belly", (0.12, 0.2, 0.48), rough=0.3)

    def body(t):
        k = min(1.0, t / 0.45) ** 0.7 * (1 - 0.35 * max(0.0, (t - 0.8) / 0.2) ** 1.5)
        return dict(w=3.4 * k + 0.05, h=2.6 * k + 0.05, z=0.3 * k, s=2.2, flat=-1.6 * min(1.0, k * 1.1))

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if top and 0.16 < t < 0.3 and abs(u) < 0.7:
            return glass
        if top and 0.36 < t < 0.7 and 0.45 < abs(u) < 0.62:
            return lit
        if abs(sn + 0.05) < 0.06 and t > 0.12:
            return stripe
        return belly if sn < -0.05 else hull

    parts = [loft("body", stations([i / 30 for i in range(31)], body, L), round_ring, n=36, paint_of=paint_of)]
    for side in (-1, 1):
        w = wing(f"wing{side}", 2.8, 8.0, (4.0, 13.0), (10.0, 14.5), -0.6, 0.5, mat=belly, tip_z=-0.2)
        if side < 0:
            w.scale.x = -1
        parts.append(w)
    parts.append(fin("fin", (0.0, 9.0, 2.0), 6.0, 4.0, 4.0, 0.3, mat=hull))
    for x in (-1.3, 1.3):
        parts += nozzle(f"drive{x}", 0.9, 1.1, (x, L / 2 + 0.3, 0.3), bell=metal, glow=drive)
    return join(parts, "Yacht")
