# The Type R Subsidised Merchant (400 tons): a long, fat, flat-bellied hull with a raised cockpit behind its rounded
# nose, big cargo doors in the flanks, stub wings low down, a tail fin, two turrets on the back and one big drive
# in the tail. Built 48 m long (the game scales it).
import shiplib
from shiplib import box, fin, join, loft, nozzle, paint, round_ring, stations, turret, wing

L, W, H, FLAT = 48.0, 6.4, 5.8, -4.6


def k_of(t):
    return min(1.0, t / 0.22) ** 0.5 * (1 - 0.25 * max(0.0, (t - 0.82) / 0.18) ** 1.5)


def build():
    hull, belly, stripe, metal, glass, drive, gun, door = range(8)
    shiplib.MATS[:] = [
        paint("hull", (0.65, 0.65, 0.66), panels=0.3, panel_scale=0.14),
        paint("belly", (0.41, 0.41, 0.42), panels=0.3, panel_scale=0.14),
        paint("stripe", (0.14, 0.42, 0.26)),
        paint("metal", (0.22, 0.22, 0.23), rough=0.55),
        paint("glass", (0.02, 0.03, 0.05), rough=0.15, emit=(0.5, 0.58, 0.7), emit_strength=0.14),
        paint("drive", (0.6, 0.8, 1.0), emit=(0.55, 0.75, 1.0), emit_strength=3.0),
        paint("gun", (0.12, 0.12, 0.13), rough=0.5),
        paint("door", (0.55, 0.55, 0.56), panels=0.15, panel_scale=0.1),
    ]

    def body(t):
        k = k_of(t)
        return dict(w=W * k + 0.1, h=H * k + 0.1, z=0.0, s=2.8, flat=FLAT * min(1.0, k * 1.1))

    def body_paint(st, u, top):
        t = st["t"]
        if st.get("cap"):
            return metal if st["cap"] == "back" else hull
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if sn < -0.55:
            return belly
        if abs(sn) < 0.2 and t > 0.12:
            return stripe
        if 0.36 < t < 0.62 and 0.25 < sn < 0.65:
            return door
        return hull

    parts = [loft("hull", stations([i / 48 for i in range(49)], body, L), round_ring, n=48, paint_of=body_paint)]

    c0, c1 = 0.07, 0.27

    def cockpit(t):
        k = min(1.0, (t - c0) / 0.07) ** 0.6 * min(1.0, (c1 - t) / 0.09) ** 0.6
        return dict(w=2.6 * k + 0.05, h=1.5 * k + 0.05, z=H * k_of(t) - 0.7, s=2.6)

    def cockpit_paint(st, u, top):
        return glass if top and st["t"] < 0.15 and not st.get("cap") else hull

    parts.append(loft("cockpit", stations([c0 + (c1 - c0) * i / 16 for i in range(17)], cockpit, L), round_ring, n=24, paint_of=cockpit_paint))

    for side in (-1, 1):
        w = wing(f"wing{side}", 5.6, 14.0, (-1.0, 14.0), (9.5, 15.5), -3.0, 1.2, mat=hull, tip_z=-2.2)
        if side < 0:
            w.scale.x = -1
        parts.append(w)
    tail = L / 2
    parts.append(fin("tailfin", (0.0, tail - 10.0, H * k_of(0.82) - 0.4), 8.0, 5.5, 4.5, 0.5, mat=hull))
    parts += nozzle("drive", 3.3, 2.4, (0.0, tail + 1.1, -0.2), bell=metal, glow=drive)
    for t in (0.36, 0.66):
        parts += turret(f"turret{t}", (0.0, -L / 2 + t * L, H * k_of(t) - 0.2), 1.15, hull=hull, gun=gun)
    for (x, t) in ((-3.5, 0.2), (3.5, 0.2), (-3.5, 0.8), (3.5, 0.8)):
        parts.append(box(f"pad{x}{t}", (1.5, 1.5, 0.5), (x, -L / 2 + t * L, FLAT - 0.2), mat=metal, bevel=0.08))
    return join(parts, "SubsidisedMerchant")
