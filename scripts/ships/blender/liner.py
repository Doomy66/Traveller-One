# The Type M Subsidised Liner (600 tons, unstreamlined): a long, boxy hull of three modules joined end to end, rows
# of lit passenger windows down their sides, a narrow neck at the front carrying a round disc (the bridge), and a
# drive block at the back. Built 62 m long (the game scales it).
import math
import shiplib
from common import LIT, base
from shiplib import box, cone, half_ring, join, loft, nozzle, paint, stations, turret

W, H = 4.6, 4.2


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    lit, joint = 7, 8
    shiplib.MATS[:] = base(stripe=(0.5, 0.14, 0.12)) + [paint("lit", (0.05, 0.05, 0.05), **LIT), paint("joint", (0.45, 0.45, 0.46), panels=0.2)]

    def section(t):
        return dict(half=[(0.0, H), (W - 0.6, H), (W, H - 0.6), (W, 1.4), (W, 0.8), (W, -H + 0.6), (W - 0.6, -H), (0.0, -H)])

    # Faces: 0 top R, 1 chamfer R, 2 upper side R, 3 windows R, 4 lower side R, 5 chamfer R, 6 belly R, then L.
    def paint_of(st, u, up, i):
        if st.get("cap"):
            return joint
        if i in (3, 10):
            return lit
        if i in (2, 11):
            return stripe if st["t"] < 0.5 else hull  # a band above the windows at each module's front
        if i in (5, 6, 7, 8):
            return belly
        return hull

    parts = []
    y = -14.0
    for k in range(3):
        ob = loft(f"module{k}", stations([0, 0.12, 1], section, 13.0, y0=y), half_ring, paint_of=paint_of)
        parts.append(ob)
        parts.append(box(f"joint{k}", (2 * W - 1.6, 1.2, 2 * H - 1.6), (0, y - 0.6, 0), mat=joint, bevel=0.1))
        y += 14.2
    rot = (math.radians(-90), 0, 0)
    # Neck and bridge disc at the front (toward -Y).
    parts.append(cone("neck", 1.5, 1.8, 6.0, (0, -14.0 - 3.6, 0.6), rot, segs=20, mat=joint))
    disc = cone("disc", 6.2, 6.2, 2.2, (0, -14.0 - 9.0, 0.6), (0, 0, 0), segs=48, mat=hull)
    parts.append(disc)
    parts.append(cone("discrim", 6.4, 6.4, 0.5, (0, -23.0, 0.6), (0, 0, 0), segs=48, mat=glass))
    parts.append(cone("dome", 3.0, 1.6, 1.0, (0, -23.0, 2.2), (0, 0, 0), segs=32, mat=glass))
    # The drive block behind the last module.
    tail = y - 1.2
    parts.append(box("driveblock", (2 * W + 0.4, 4.0, 2 * H + 0.4), (0, tail + 2.0, 0), mat=joint, bevel=0.2))
    for x, z in ((-2.6, 0.0), (2.6, 0.0), (0.0, 2.4), (0.0, -2.4)):
        parts += nozzle(f"drive{x}{z}", 1.5, 1.8, (x, tail + 4.9, z), bell=metal, glow=drive)
    for k, yy in enumerate((-8.0, 6.0, 20.0)):
        parts += turret(f"turret{k}", (0, yy, H - 0.1), 1.0, hull=hull, gun=gun)
    return join(parts, "PassengerLiner")
