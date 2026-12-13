# The Gremlin Strike Boat (800 tons, the user's own design), angular (chosen 13 December 2026, over a smooth
# blended hull): her floor plan (gremlin_plan.py) cut in flat planes. A wedge of a nose over the bridge, stepping out
# past the briefing room, then the wings straight out at right angles to the full span and curving back in to the
# drive in facets; a raised spine, the wings bevelled down to a sharp chine with a red line along it.
# The barbettes in boxy housings on the wingtips' leading corners. Mid grey, a darker belly, slit windows.
import math
import shiplib
from common import base
from shiplib import half_ring, join, loft
from gremlin_plan import X0, X1, SQ, fittings, my, smooth

# The trailing edge a quarter ellipse from column 21 in to the drive, cut in six straight facets.
OUTLINE = [(X0, 0.0), (6.0, 2.5), (8.5, 2.5), (10.0, 4.5), (13.75, 4.5), (14.0, 16.5)]
OUTLINE += [(21.0 + 14.3 * math.sin(math.pi / 2 * k / 6), 5.0 + 11.5 * math.cos(math.pi / 2 * k / 6)) for k in range(7)]
OUTLINE += [(35.5, 3.5), (38.0, 3.0)]
TOP = [(X0, 0.3), (6.0, 2.6), (13.0, 3.2), (35.3, 3.2), (36.0, 2.8), (38.0, 2.8)]
BOT = [(X0, -0.4), (6.0, -2.8), (13.0, -3.1), (35.3, -3.1), (36.0, -2.7), (38.0, -2.7)]
RIDGE = [(X0, 0.0), (6.0, 0.0), (9.0, 0.5), (30.0, 0.5), (33.0, 0.0), (38.0, 0.0)]


def along(table, x):
    for (a, va), (b, vb) in zip(table, table[1:]):
        if x <= b:
            return va + (vb - va) * (x - a) / (b - a) if b > a else vb
    return table[-1][1]


def half(x):
    return max(0.05, along(OUTLINE, x)) * SQ


def profile(x):
    """Her right half at plan column x: spine, shoulder, bevel, the chine's top and bottom, the belly's bevel, keel."""
    w, top, bot, ridge = half(x), along(TOP, x), along(BOT, x), along(RIDGE, x)
    wing = smooth((x - 13.75) / 0.25) * (1 - smooth((x - 35.0) / 0.4))
    edge = 0.75 - 0.45 * wing
    droop = -0.6 * wing
    return [(0.0, top + ridge), (0.16 * w, top), (0.6 * w, top * (0.9 - 0.12 * wing)), (w, edge + droop),
            (w, -edge + droop), (0.55 * w, bot * (0.9 - 0.1 * wing)), (0.0, bot)]


def skin(x, lx, up=True):
    pts = profile(x)
    side = pts[:4] if up else list(reversed(pts[3:]))
    if not up:
        side = [pts[6], pts[5], pts[4]]
    a = abs(lx)
    for (x0, z0), (x1, z1) in zip(side, side[1:]):
        if a <= x1:
            return z0 + (z1 - z0) * (a - x0) / (x1 - x0) if x1 > x0 else z1
    return side[-1][1]


def build():
    mats = hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.5, 0.5, 0.52), belly=(0.37, 0.37, 0.38), stripe=(0.55, 0.07, 0.06), scale=0.12)

    def paint_of(st, u, top, i):
        if st.get("cap"):
            return metal
        f = i if i < 6 else 11 - i
        x = st["x"]
        if f == 2 and 2.6 <= x <= 6.0:
            return glass                                    # the bridge's slit windows, along its bevels
        if f == 3 and 6.0 <= x <= 35.3:
            return stripe                                   # the red line along her chine
        return hull if f <= 2 else belly

    # Stations at every corner of the tables (flat planes between them), more where the wings bend down to the chine.
    keys = [a for a, _ in OUTLINE + TOP + BOT + RIDGE] + [2.6, X0 + 0.02, 13.85, 35.0, 35.2, 35.4]
    xs = sorted({round(x, 3) for x in keys if X0 < x <= X1})
    sts = [dict(half=profile(x), y=my(x), x=x) for x in xs]
    parts = [loft("hull", sts, half_ring, paint_of=paint_of, cap_front=False)]
    parts += fittings(lambda x, lx: skin(x, lx), lambda x, lx: skin(x, lx, up=False), half, mats, angular=True)
    return join(parts, "Gremlin")
