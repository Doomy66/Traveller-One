# The Swan (800 tons), our own ship, laid out from the floor plan in src/shared/designs/Swan.ship: the script reads
# the plan and gives every station of the hull the width its decks have there. Deck 2, below, is the broad hold, a
# rounded arrowhead 43 m across tapering to the nose; deck 1 above is the narrower spine, the bridge at its front,
# staterooms and their wings (a turret at each wingtip), then the jump drive, power plant and the manoeuvre drives at
# the tail. Light grey, a darker belly, an orange beak at the bridge and lit windows down the stateroom decks. 1.5 m
# squares, three metre decks: deck 1 from z 0 up, deck 2 from z 0 down.
import json
import os
import shiplib
from common import base
import math
from shiplib import box, half_ring, join, loft, nozzle, paint, turret

SQ = 1.5
PLAN = os.path.join(os.path.dirname(__file__), "..", "..", "..", "src", "shared", "designs", "Swan.ship")


def extents():
    """Each deck's half-width (m) at each plan column, about the ship's centre line, and the turret squares."""
    fp = json.load(open(PLAN, encoding="utf-8"))["floorPlan"]
    xs, ys, decks, guns = [], [], [], []
    for dk in fp["decks"]:
        cells = {}
        for k, v in dk["cells"].items():
            x, y = map(float, k.split(","))
            cells[(x, y)] = v.split(":")[0]
            xs.append(x)
            ys.append(y)
        decks.append(cells)
    x0, x1 = min(xs), max(xs) + 0.5
    yc = (min(ys) + max(ys) + 0.5) / 2
    cols = int(round(x1 - x0))
    out = []
    for cells in decks:
        w = [0.0] * cols
        for (x, y), what in cells.items():
            if what == "weapon":
                guns.append((x + 0.25 - x0, y + 0.25 - yc))
                continue
            c = min(cols - 1, int(x - x0))
            w[c] = max(w[c], abs(y + 0.25 - yc) + 0.25)
        out.append(w)
    return out, guns, cols


def smooth(w, k=(0.25, 0.5, 0.25)):
    """The plan's square-by-square widths eased into a curve (k the weights either side), a deck's ends kept where they are."""
    n, h = len(w), len(k) // 2
    return [sum(k[j] * w[min(n - 1, max(0, i + j - h))] for j in range(len(k))) if w[i] > 0 else 0.0 for i in range(n)]


M = 9  # faces across each half of the top, and of the belly


def lens(w, top, bot, edge=0.25):
    edge = min(edge, top * 0.9, bot * 0.9)
    """Half a lens-shaped section: from the top of the spine out to a fine edge and back under to the keel."""
    pts = []
    for k in range(M + 1):
        f = k / M
        pts.append((w * f, edge + (top - edge) * (1 - f ** 2.2) ** 0.9))
    for k in range(M - 1, -1, -1):
        f = k / M
        pts.append((w * f, -edge - (bot - edge) * (1 - f ** 2.0) ** 0.8))
    return pts


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.68, 0.68, 0.69), belly=(0.42, 0.42, 0.43), stripe=(0.15, 0.27, 0.55), scale=0.12)
    (up, down), guns, cols = extents()
    # The outline: the wider deck at each column, eased hard so the plan's steps become one curve.
    width = [max(a, b) for a, b in zip(up, down)]
    for k in ((0.05, 0.1, 0.15, 0.4, 0.15, 0.1, 0.05), (0.1, 0.2, 0.4, 0.2, 0.1), (0.25, 0.5, 0.25)):
        width = smooth(width, k)
    L = cols * SQ
    sts = []
    for c in range(cols + 1):
        i = min(cols - 1, c)
        nose = min(1.0, c / 7.0) ** 0.75                 # the bow tapered to a point over its first squares
        tail = min(1.0, (cols - c + 1.5) / 4.0) ** 0.5
        w = max(0.04, width[i] * SQ * nose * tail)
        rise = min(1.0, c / 8.0) ** 0.6
        top = max(0.27, 3.4 * rise * (0.8 + 0.2 * tail))
        bot = max(0.27, 3.1 * rise * (0.8 + 0.2 * tail))
        sts.append(dict(half=lens(w, top, bot), t=c / cols, c=c, y=-L / 2 + c * SQ, w=w, top=top))

    # Faces: 0 to M-1 the top from the spine out, M to 2M-1 the belly from the edge in; then the same mirrored.
    def paint_of(st, u, up_, i):
        if st.get("cap"):
            return metal if st["cap"] == "back" else hull
        f = i if i < 2 * M else 4 * M - 1 - i
        c = st["c"]
        if f < M:
            if 1 <= c <= 5 and f <= 2:
                return glass                               # the bridge, glazed over the bow
            return stripe if f == M - 1 and 2 <= c <= cols - 2 else hull
        return stripe if f == M and 2 <= c <= cols - 2 else belly

    parts = [loft("hull", sts, half_ring, paint_of=paint_of)]
    # A turret on each wingtip, on the hull's skin there.
    seen = set()
    for (gx, gy) in guns:
        key = (round(gx / 2), 1 if gy > 0 else -1)
        if key in seen:
            continue
        seen.add(key)
        st = sts[min(cols, int(gx + 0.5))]
        x = gy * SQ * 0.8
        f = min(1.0, abs(x) / st["w"])
        z = 0.25 + (st["top"] - 0.25) * (1 - f ** 2.2) ** 0.9
        parts += turret(f"turret{len(seen)}", (x, -L / 2 + (gx + 0.5) * SQ, z - 0.1), 1.1, hull=hull, gun=gun)
    # The manoeuvre drives across the tail, the air/raft's hatch and the fuel scoops in the belly.
    for x in (-4.5, -1.5, 1.5, 4.5):
        parts += nozzle(f"drive{x}", 1.1, 1.3, (x, L / 2 + 0.3, 0.4), bell=metal, glow=drive)
    parts.append(box("dock", (4.0, 4.0, 0.3), (-9.0, -L / 2 + 14.5 * SQ, -2.7), mat=metal, bevel=0.05))
    for x in (-2.0, 2.0):
        parts.append(box(f"scoop{x}", (1.2, 2.0, 0.5), (x, -L / 2 + 8 * SQ, -2.7), mat=metal, bevel=0.1))
    return join(parts, "Swan")
