# The Type T Patrol Corvette (400 tons, the Patrol Cruiser of the older books): a long needle of a hull with a fine
# nose, a canopy well forward, delta wings swept to the tail, a tall raked tail fin, a turret on the spine and on
# the belly and twin drives. Grey with an Imperial red band. Built 52 m long (the game scales it).
import shiplib
from common import base
from shiplib import fin, join, loft, nozzle, round_ring, stations, turret, wing

L = 52.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.6, 0.61, 0.63), stripe=(0.6, 0.1, 0.1))

    def body(t):
        k = min(1.0, t / 0.6) ** 0.9
        return dict(w=3.0 * k + 0.05, h=2.6 * k + 0.05, s=2.4, flat=-1.9 * min(1.0, k * 1.2))

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if top and 0.22 < t < 0.32 and abs(u) < 0.6:
            return glass
        if abs(sn) < 0.14 and t > 0.34:
            return stripe
        return belly if sn < -0.5 else hull

    parts = [loft("body", stations([i / 32 for i in range(33)], body, L), round_ring, n=32, paint_of=paint_of)]
    for side in (-1, 1):
        w = wing(f"wing{side}", 2.6, 12.0, (4.0, 24.0), (21.0, 25.0), -0.8, 0.7, mat=hull, tip_z=-0.6)
        if side < 0:
            w.scale.x = -1
        parts.append(w)
    parts.append(fin("tail", (0.0, 14.0, 2.2), 10.0, 7.0, 7.0, 0.5, mat=hull))
    parts += turret("turretA", (0, 2.0, 2.6), 1.0, hull=hull, gun=gun)
    parts += turret("turretB", (0, 8.0, -1.9), 1.0, hull=belly, gun=gun)
    for x in (-1.4, 1.4):
        parts += nozzle(f"drive{x}", 1.3, 1.5, (x, L / 2 + 0.6, 0.2), bell=metal, glow=drive)
    return join(parts, "PatrolCorvette")
