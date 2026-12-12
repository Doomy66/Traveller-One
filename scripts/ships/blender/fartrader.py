# The Type A2 Far Trader (200 tons): a long, smooth, streamlined hull with a raised canopy behind the nose, a big
# ribbed drive drum round its rear third, a tail fin above, small fins below and twin drives in the tail.
# Built 40 m long (the game scales it).
import math
import shiplib
from shiplib import box, cone, fin, join, loft, nozzle, paint, round_ring, stations, turret

L, W, H, FLAT = 40.0, 3.4, 2.8, -2.1
DRUM_R, DRUM_T0, DRUM_T1 = 4.3, 0.6, 0.8


def k_of(t):
    return min(1.0, t / 0.22) ** 0.5 * (1 - 0.35 * max(0.0, (t - 0.85) / 0.15))


def build():
    hull, belly, stripe, metal, glass, drive, gun, drum = range(8)
    shiplib.MATS[:] = [
        paint("hull", (0.63, 0.64, 0.66), panels=0.3, panel_scale=0.16),
        paint("belly", (0.4, 0.41, 0.42), panels=0.3, panel_scale=0.16),
        paint("stripe", (0.78, 0.4, 0.1)),
        paint("metal", (0.22, 0.22, 0.23), rough=0.55),
        paint("glass", (0.02, 0.03, 0.05), rough=0.15, emit=(0.5, 0.58, 0.7), emit_strength=0.14),
        paint("drive", (0.6, 0.8, 1.0), emit=(0.55, 0.75, 1.0), emit_strength=3.0),
        paint("gun", (0.12, 0.12, 0.13), rough=0.5),
        paint("drum", (0.55, 0.56, 0.58), panels=0.3, panel_scale=0.2),
    ]

    def body(t):
        k = k_of(t)
        return dict(w=W * k + 0.08, h=H * k + 0.08, z=0.0, s=2.4, flat=FLAT * min(1.0, k * 1.15))

    def body_paint(st, u, top):
        if st.get("cap"):
            return metal if st["cap"] == "back" else hull
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if sn < -0.6:
            return belly
        return stripe if abs(sn) < 0.16 and st["t"] > 0.12 else hull

    parts = [loft("hull", stations([i / 48 for i in range(49)], body, L), round_ring, n=40, paint_of=body_paint)]

    c0 = 0.08

    def canopy(t):
        k = min(1.0, (t - c0) / 0.08) ** 0.6 * min(1.0, (0.34 - t) / 0.1) ** 0.6
        return dict(w=1.7 * k + 0.05, h=1.1 * k + 0.05, z=H * k_of(t) - 0.55, s=2.2)

    def canopy_paint(st, u, top):
        return glass if top and st["t"] < 0.2 and not st.get("cap") else hull

    parts.append(loft("canopy", stations([c0 + (0.34 - c0) * i / 16 for i in range(17)], canopy, L), round_ring, n=24, paint_of=canopy_paint))

    # The drive drum, its ends chamfered, girdled with ribs.
    rot = (math.radians(-90), 0, 0)
    y0, y1 = -L / 2 + DRUM_T0 * L, -L / 2 + DRUM_T1 * L
    parts.append(cone("drum", DRUM_R, DRUM_R, y1 - y0 - 1.6, (0, (y0 + y1) / 2, 0), rot, segs=40, mat=drum))
    parts.append(cone("drumfront", W * 0.95, DRUM_R, 0.8, (0, y0 + 0.4, 0), rot, segs=40, mat=drum))
    parts.append(cone("drumback", DRUM_R, W * 0.85, 0.8, (0, y1 - 0.4, 0), rot, segs=40, mat=drum))
    for k in range(5):
        y = y0 + 1.2 + k * (y1 - y0 - 2.4) / 4
        parts.append(cone(f"rib{k}", DRUM_R + 0.22, DRUM_R + 0.22, 0.35, (0, y, 0), rot, segs=40, mat=metal))

    tail = L / 2
    for x in (-1.1, 1.1):
        parts += nozzle(f"drive{x}", 0.95, 1.3, (x, tail + 0.6, 0.0), bell=metal, glow=drive)
    parts.append(fin("tailfin", (0.0, tail - 7.0, H * k_of(0.85) - 0.3), 5.5, 4.2, 3.4, 0.35, mat=hull))
    for side in (-1, 1):
        parts.append(fin(f"vfin{side}", (side * 2.0, tail - 6.5, FLAT + 0.5), 4.0, 2.2, 1.8, 0.3, cant=math.pi + side * 0.5, mat=hull))
    parts += turret("turret", (0.0, -L / 2 + 0.44 * L, H - 0.15), 1.0, hull=hull, gun=gun)
    for (x, t) in ((0.0, 0.25), (-2.0, 0.9), (2.0, 0.9)):
        parts.append(box(f"pad{x}{t}", (1.3, 1.3, 0.5), (x, -L / 2 + t * L, FLAT - 0.2), mat=metal, bevel=0.08))
    return join(parts, "FarTrader")
