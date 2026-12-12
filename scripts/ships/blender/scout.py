# The Type S Scout (100 tons): a sharp, faceted wedge. A flat strip runs along the top from the nose, rising to a
# deep rear face; the sides slope down to thin edges over a flat belly; a turret dome sits mid-ship, the cockpit
# glass near the nose, and the drives in two vents low in the rear corners. Bare metal. Built 34 m long (the game
# scales it).
import shiplib
from shiplib import box, half_ring, join, loft, nozzle, paint, stations, turret

L, W = 34.0, 11.5
FINISH = dict(metallic=0.3, rough=0.45)


def w_of(t):
    return W * (0.02 + 0.98 * t)


def h_of(t):
    return 0.6 + 6.0 * t ** 0.95


def b_of(t):
    return 0.3 + 1.3 * t ** 0.8


def build():
    hull, belly, top, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = [
        paint("hull", (0.66, 0.67, 0.69), panels=0.35, panel_scale=0.16),
        paint("belly", (0.4, 0.41, 0.43), panels=0.3, panel_scale=0.16),
        paint("top", (0.6, 0.61, 0.63), panels=0.35, panel_scale=0.16),
        paint("metal", (0.22, 0.22, 0.23), rough=0.55),
        paint("glass", (0.02, 0.03, 0.05), rough=0.15, emit=(0.5, 0.58, 0.7), emit_strength=0.14),
        paint("drive", (0.6, 0.8, 1.0), emit=(0.55, 0.75, 1.0), emit_strength=3.0),
        paint("gun", (0.12, 0.12, 0.13), rough=0.5),
    ]

    def body(t):
        w = w_of(t)
        # right half, top centre to belly centre: top strip edge, thin outer edge, belly chamfer, belly centre
        return dict(half=[(0.0, h_of(t)), (w * 0.2 + 0.35, h_of(t)), (w, 0.25), (w * 0.85, -b_of(t)), (0.0, -b_of(t))])

    # Faces round the section: 0 top strip R, 1 top slope R, 2 chamfer R, 3 belly R, 4 belly L, 5 chamfer L,
    # 6 top slope L, 7 top strip L.
    def body_paint(st, u, up, i):
        t = st["t"]
        if st.get("cap"):
            return belly  # the rear face: lighter than bare drive metal, to stand out against space
        if i in (0, 7):
            return glass if 0.15 < t < 0.25 else top
        if i in (2, 3, 4, 5):
            return belly
        return hull

    ts = [i / 30 for i in range(31)]
    parts = [loft("hull", stations(ts, body, L), half_ring, paint_of=body_paint)]

    tail = L / 2
    for side in (-1, 1):
        parts.append(box(f"vent{side}", (4.4, 0.9, 1.9), (side * 6.3, tail + 0.35, 0.45), mat=metal, bevel=0.1))
        for dx in (-1.0, 1.0):
            parts += nozzle(f"drive{side}{dx}", 0.78, 1.0, (side * 6.3 + dx, tail + 1.2, 0.45), bell=metal, glow=drive)
    parts += turret("turret", (0.0, -L / 2 + 0.56 * L, h_of(0.56) - 0.1), 1.0, hull=hull, gun=gun)
    for (x, t) in ((0.0, 0.3), (-5.5, 0.85), (5.5, 0.85)):
        parts.append(box(f"pad{x}{t}", (1.3, 1.3, 0.5), (x, -L / 2 + t * L, -b_of(t) - 0.2), mat=metal, bevel=0.08))
    return join(parts, "Scout")
