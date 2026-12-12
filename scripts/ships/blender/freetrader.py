# The Type A Free Trader (200 tons): a long, boxy fuselage with a flat top, upright sides and chamfered corners, a
# pointed nose with the cockpit glazed into it, swept wings low at the rear with fins at their tips, a tall tail
# fin, a stepped drive block at the back and a turret on top towards the front. Built 40 m long (the game scales it).
import shiplib
from shiplib import box, fin, half_ring, join, loft, nozzle, paint, stations, turret, wing

L = 40.0
WT, W, HT, HS, ST1, ST2, LS, WB, BB = 2.7, 3.5, 3.4, 2.6, 1.8, 1.3, -0.8, 2.2, 2.6


def k_of(t):
    return min(1.0, t / 0.26) ** 0.55


def build():
    hull, belly, stripe, metal, glass, drive, gun, block = range(8)
    shiplib.MATS[:] = [
        paint("hull", (0.64, 0.64, 0.65), panels=0.3, panel_scale=0.16),
        paint("belly", (0.4, 0.4, 0.41), panels=0.3, panel_scale=0.16),
        paint("stripe", (0.15, 0.27, 0.55)),
        paint("metal", (0.22, 0.22, 0.23), rough=0.55),
        paint("glass", (0.02, 0.03, 0.05), rough=0.15, emit=(0.5, 0.58, 0.7), emit_strength=0.14),
        paint("drive", (0.6, 0.8, 1.0), emit=(0.55, 0.75, 1.0), emit_strength=3.0),
        paint("gun", (0.12, 0.12, 0.13), rough=0.5),
        paint("block", (0.52, 0.52, 0.53), panels=0.3, panel_scale=0.16),
    ]

    def body(t):
        k = k_of(t)
        z0 = (1 - k) * -0.4  # the nose's point sits a little low
        half = [(0.0, HT), (WT, HT), (W, HS), (W, ST1), (W, ST2), (W, LS), (WB, -BB), (0.0, -BB)]
        return dict(half=[(x * k, z0 + z * k) for (x, z) in half])

    # Faces: 0 top R, 1 top chamfer R, 2 upper side R, 3 stripe R, 4 lower side R, 5 lower chamfer R, 6 belly R,
    # 7 belly L, 8 lower chamfer L, 9 lower side L, 10 stripe L, 11 upper side L, 12 top chamfer L, 13 top L.
    def body_paint(st, u, up, i):
        t = st["t"]
        if st.get("cap"):
            return block
        if 0.1 < t < 0.18 and i in (0, 1, 12, 13):
            return glass
        if i in (3, 10) and t > 0.16:
            return stripe
        if i in (5, 6, 7, 8):
            return belly
        return hull

    ts = [i / 36 for i in range(37)]
    parts = [loft("hull", stations(ts, body, L), half_ring, paint_of=body_paint)]

    tail = L / 2
    # The stepped drive block: a deep lower block with the drives, a raised one on top of the hull's end.
    parts.append(box("block", (5.6, 2.6, 4.2), (0.0, tail + 1.3, 0.3), mat=block, bevel=0.15))
    parts.append(box("hump", (4.4, 7.0, 1.3), (0.0, tail - 3.0, HT + 0.6), mat=block, bevel=0.15))
    for x in (-1.4, 1.4):
        parts += nozzle(f"drive{x}", 1.15, 1.4, (x, tail + 3.2, 0.3), bell=metal, glow=drive)
    for side in (-1, 1):
        w = wing(f"wing{side}", 3.3, 12.5, (3.0, 17.0), (13.5, 17.6), -1.8, 0.8, mat=hull, tip_z=-1.0)
        f = fin(f"tipfin{side}", (12.4, 13.6, -1.0), 4.0, 3.4, 2.2, 0.3, cant=side * 0.15, mat=hull)
        if side < 0:
            w.scale.x = -1
            f.location.x = -12.4
        parts += [w, f]
    parts.append(fin("tailfin", (0.0, tail - 7.5, HT + 1.1), 6.5, 4.8, 3.8, 0.4, mat=hull))
    parts += turret("turret", (0.0, -L / 2 + 0.33 * L, HT - 0.1), 1.1, hull=hull, gun=gun)
    for (x, t) in ((0.0, 0.25), (-2.0, 0.8), (2.0, 0.8)):
        parts.append(box(f"pad{x}{t}", (1.4, 1.4, 0.5), (x, -L / 2 + t * L, -BB - 0.2), mat=metal, bevel=0.08))
    return join(parts, "FreeTrader")
