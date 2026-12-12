# The Gremlin Strike Boat (800 tons, the user's own design), laid out from its floor plan: 35 squares long and 21
# wide, two decks. A narrow nose of the bridge on the upper deck over a wider forward hold below, flanked by the
# particle and ion cannon barbettes; the body widening to the full 31 m behind it in steps, with a diamond weapon
# pod on each wing; the manoeuvre drive in a broad block at the tail between two power-plant nacelles. Six triple
# turrets, a grappling arm and breaching tube under the nose. Dark gunmetal with a red band. 1.5 m squares, three
# metre decks: deck 1 above the waterline (z 0 to 3), deck 2 below (z -3 to 0).
import math
import shiplib
from common import base
from shiplib import box, cone, join, nozzle, turret

SQ = 1.5
L = 35 * SQ


def gy(col):
    """A plan column (0 at the nose) as model y (nose toward -y)."""
    return -L / 2 + col * SQ


def gx(row):
    """A plan row (0 to 20, 10 the centre line) as model x."""
    return (row - 10) * SQ


def slab(name, c0, c1, r0, r1, z0, z1, mat, bevel=0.4):
    """A block covering plan columns c0 to c1 and rows r0 to r1 (inclusive), between heights z0 and z1."""
    return box(name, ((r1 - r0 + 1) * SQ, (c1 - c0 + 1) * SQ, z1 - z0),
               ((gx(r0) + gx(r1)) / 2, (gy(c0) + gy(c1 + 1)) / 2, (z0 + z1) / 2), mat=mat, bevel=bevel)


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.47, 0.48, 0.5), belly=(0.34, 0.35, 0.37), stripe=(0.55, 0.1, 0.08), scale=0.12)
    rot = (math.radians(-90), 0, 0)
    parts = [
        slab("bridge", 0, 7, 8, 12, 0.0, 2.9, hull),                   # deck 1 nose
        slab("hold", 0, 16, 6, 14, -3.0, 0.0, belly),                  # deck 2 forward hold
        slab("core", 8, 27, 6, 14, 0.0, 3.0, hull),                    # deck 1 centre
        slab("core2", 17, 27, 2, 18, -3.0, 0.0, belly),                # deck 2 jump drive, full width
        slab("wingL", 21, 27, 0, 5, 0.0, 3.0, hull),                   # deck 1 outer bays
        slab("wingR", 21, 27, 15, 20, 0.0, 3.0, hull),
        slab("drive", 28, 34, 7, 13, -3.0, 3.0, hull),                 # manoeuvre block
        slab("ppL", 28, 32, 2, 6, -3.0, 3.0, belly),                   # power-plant nacelles
        slab("ppR", 28, 32, 14, 18, -3.0, 3.0, belly),
        slab("bandL", 20, 20, 0, 5, -0.05, 3.05, stripe, 0.05),
        slab("bandR", 20, 20, 15, 20, -0.05, 3.05, stripe, 0.05),
        slab("bandC", 12, 12, 6, 14, -0.05, 3.05, stripe, 0.05),
    ]
    parts.append(box("glass", (5.4, 0.4, 1.0), (0, gy(0) - 0.1, 2.0), mat=glass, bevel=0.1))
    # The diamond weapon pods on the wings (plan rows 0 to 3 and 17 to 20, columns 16 to 20).
    for side in (-1, 1):
        pod = box(f"pod{side}", (5.2, 5.2, 3.0), (side * 13.5, gy(18.5), 1.5), mat=hull, bevel=0.4)
        pod.rotation_euler = (0, 0, math.radians(45))
        parts.append(pod)
        parts += turret(f"podturret{side}", (side * 13.5, gy(18.5), 3.0), 1.2, hull=hull, gun=gun, barrels=3)
        parts += turret(f"wingturret{side}", (side * 11.0, gy(24.5), 3.0), 1.2, hull=hull, gun=gun, barrels=3)
        parts += turret(f"coreturret{side}", (side * 3.5, gy(16.0), 3.0), 1.1, hull=hull, gun=gun, barrels=3)
        # Barbettes either side of the bridge (rows 7 and 13, columns 0 and 1).
        parts.append(slab(f"barbette{side}", 0, 1, 10 + side * 3, 10 + side * 3, 0.0, 1.8, metal, 0.2))
        parts.append(cone(f"barrel{side}", 0.45, 0.35, 4.0, (gx(10 + side * 3), gy(0) - 2.0, 0.9), rot, segs=10, mat=gun))
    # Grappling arm and breaching tube under the nose.
    parts.append(box("arm", (0.8, 9.0, 0.8), (-3.0, gy(4.0), -3.6), mat=metal))
    parts.append(box("claw", (2.0, 1.2, 1.4), (-3.0, gy(0) - 0.4, -3.6), mat=stripe))
    parts.append(cone("tube", 1.0, 1.0, 1.6, (2.5, gy(6.0), -3.6), segs=16, mat=metal))
    # Drives: the manoeuvre block's and the nacelles'.
    for (x, z) in ((-2.6, -1.3), (2.6, -1.3), (-2.6, 1.3), (2.6, 1.3)):
        parts += nozzle(f"drive{x}{z}", 1.2, 1.4, (x, gy(35) + 0.6, z), bell=metal, glow=drive)
    for side in (-1, 1):
        parts += nozzle(f"pp{side}", 1.6, 1.0, (gx(10 + side * 6), gy(33) + 0.4, 0.0), bell=metal, glow=metal)
    return join(parts, "GremlinStrikeBoat")
