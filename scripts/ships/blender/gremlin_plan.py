# The Gremlin Strike Boat's floor plan (the user's overhauled design, 13 December 2026), shared by her two hulls
# (gremlin.py): plan columns 1 to 38 at 1.5 m squares, the nose at column 1, rows -6 to
# 27 across (10.5 the centre line), two three-metre decks (deck 1 z 0 to 3, deck 2 z -3 to 0).
#   Columns 1 to 9: the bridge over a forward hold, five squares wide, a triple turret on each of its front corners.
#   9 to 13: seven squares wide (the sensors, the briefing room, the medical bay).
#   14 to 31: the full 33 squares across: the fusion barbette on the port wingtip's leading corner, the ion barbette on
#   the starboard; four triple turrets in a row behind the leading edge; the breaching tube and the grappling arm on
#   the port flank; the jump drive, fuel and quarters.
#   32 to 35: the trailing corners cut away; 36 to 38 the manoeuvre drive, seven squares wide, out behind.
import math
from shiplib import box, cone, nozzle, sphere, turret

SQ = 1.5
X0, X1 = 0.6, 38.0
L = (X1 - X0) * SQ
SPAN = 16.5 * SQ             # half the span, 24.75 m


def my(x):
    """A plan column as model y (the nose toward -y)."""
    return -L / 2 + (x - X0) * SQ


def lat(row):
    """A plan row as model x (starboard +)."""
    return (row - 10.5) * SQ


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def fittings(top, bottom, half, mats, angular=False):
    """
    Her guns, drives, breaching tube and grappling arm, set on whichever hull: top(x, lateral) and bottom(x, lateral)
    the skin's height there, half(x) the hull's half-width (m). mats: hull, belly, stripe, metal, glass, drive, gun.
    """
    hull, belly, stripe, metal, glass, drive, gun = mats
    out = []
    # The barbettes on the wingtips' leading corners: the fusion gun to port, the ion cannon to starboard.
    for s, name, r in ((-1, "fusion", 0.32), (1, "ion", 0.28)):
        x = 17.0
        ex = s * (half(x) - 1.6)
        if angular:
            out.append(box(f"{name}-housing", (2.6, 6.0, 2.0), (ex, my(x), 0.0), mat=hull, bevel=0.15))
            out.append(box(f"{name}-cheek", (2.8, 2.2, 2.2), (ex, my(x) + 1.6, 0.0), mat=stripe, bevel=0.1))
        else:
            out.append(sphere(f"{name}-housing", 1.6, (ex, my(x), 0.0), scale=(0.85, 2.4, 0.75), mat=hull))
        out.append(cone(f"{name}-barrel", r * 1.3, r, 6.5, (ex, my(x) - 6.2, 0.0), (math.radians(90), 0, 0), segs=12, mat=gun))
        out.append(cone(f"{name}-muzzle", r * 1.9, r * 1.6, 0.8, (ex, my(x) - 9.2, 0.0), (math.radians(90), 0, 0), segs=12, mat=gun))
    # Four triple turrets in a row behind the leading edge, two on the bridge's front corners.
    for row in (-0.5, 2.5, 18.5, 21.5):
        x, lx = 18.0, lat(row)
        out += turret(f"turret{row}", (lx, my(x), top(x, lx) - 0.15), 1.05, hull=hull, gun=gun, barrels=3)
    for s in (-1, 1):
        x = 3.2
        lx = s * max(0.6, half(x) - 1.0)
        out += turret(f"chin{s}", (lx, my(x), top(x, lx) - 0.2), 0.85, hull=hull, gun=gun, barrels=3)
    # The breaching tube's collar and the grappling arm, folded, on the port flank behind the barbette.
    xt = 21.0
    ex = -half(xt)
    out.append(cone("tube", 1.25, 1.1, 1.2, (ex - 0.3, my(xt), 0.2), (0, math.radians(90), 0), segs=16, mat=metal))
    out.append(cone("tube-mouth", 1.0, 1.0, 0.3, (ex - 0.95, my(xt), 0.2), (0, math.radians(90), 0), segs=16, mat=stripe))
    xa = 23.5
    ex = -half(xa)
    out.append(box("arm-base", (1.0, 1.6, 1.6), (ex - 0.3, my(xa), -0.9), mat=metal, bevel=0.1))
    out.append(box("arm-boom", (0.6, 5.5, 0.6), (ex - 0.7, my(xa) - 2.0, -0.9), mat=metal, bevel=0.08))
    out.append(box("arm-claw", (0.9, 0.8, 1.2), (ex - 0.7, my(xa) - 4.9, -0.9), mat=gun, bevel=0.08))
    # The sensors' dome on the bridge's back, the fuel scoops underneath.
    out.append(sphere("sensors", 0.7, (lat(13.0), my(10.0), top(10.0, lat(13.0)) - 0.1), scale=(1, 1, 0.6), mat=metal))
    for s in (-1, 1):
        out.append(box(f"scoop{s}", (1.2, 2.4, 0.5), (s * 3.0, my(12.0), bottom(12.0, s * 3.0) + 0.1), mat=metal, bevel=0.1))
    # The manoeuvre drive (Thrust 6): two great bells in the tail and one either side in the trailing edge.
    for lx, r in ((-2.5, 1.9), (2.5, 1.9)):
        out += nozzle(f"drive{lx}", r, 1.6, (lx, my(X1) + 0.3, 0.0), bell=metal, glow=drive)
    xe = next(33.0 + 0.05 * k for k in range(100) if half(33.0 + 0.05 * k) < 10.4)   # the trailing edge, 9 m out
    for s in (-1, 1):
        out += nozzle(f"aux{s}", 1.2, 1.2, (s * 9.0, my(xe) - 0.2, 0.0), bell=metal, glow=drive)
    return out
