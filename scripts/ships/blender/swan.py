# The Swan (800 tons), our own merchant, after her overhauled floor plan (Traveller-Ship-Design's catalogue/Swan.ship, 13 December
# 2026). Plan columns 4 to 47 (1.5 m squares, the nose at column 4), 37 squares across at the wings. Deck 1, above:
# the bridge out in front on its own (columns 4 to 12, nothing beneath it), the staterooms behind it in a neck seven
# squares wide, then the fuel in a broad delta. Deck 2, below: the hold, from a door in the neck's front face (column
# 12, under the bridge) out through the whole delta; the drives at the tail. So the bridge is a head held out over the
# cargo door, on a neck that sweeps out into the wings: a swan, gracefully. Four double turrets at the neck's corners,
# the after pair further out than the forward so neither fires through the other; a fin up from each wingtip.
# Pale grey, a mid-grey belly, a blue line round her edge and lit windows down the neck.
import math
import shiplib
from common import LIT, base
from shiplib import box, fin, half_ring, join, loft, nozzle, paint, sphere, turret

SQ = 1.5
X0, X1 = 3.0, 47.0           # plan columns: the bridge's nose, the tail
L = (X1 - X0) * SQ
M = 12                       # faces across each half of the top, and of the belly


def my(x):
    """A plan column as model y (the nose toward -y)."""
    return -L / 2 + (x - X0) * SQ


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def section(w, top, bot, mid, e, p, q, lift=0.0):
    """
    Half a section, from the top centre line out to the edge and back under to the keel: z rising from an edge of
    half-thickness e about `mid` to `top` as (1 - f^p)^q, and down to `bot` the same way; `lift` raises the edge.
    """
    pts = []
    fs = [math.sin(math.pi / 2 * k / M) for k in range(M + 1)]
    for f in fs:
        g = (1 - f ** p) ** q
        pts.append((w * f, mid + lift * f ** 3 + e + (top - mid - e) * g))
    for f in reversed(fs[:-1]):
        g = (1 - f ** p) ** q
        pts.append((w * f, mid + lift * f ** 3 - e - (mid - e - bot) * g))
    return pts


# ---- the body: neck, wings and tail, both decks ------------------------------------------------------------------

def body_half(x):
    """Half the body's width (m) at plan column x: the neck, a curved leading edge out to the wingtips, a rounded
    trailing edge in to the tail."""
    neck, span, tail = 3.5, 18.5, 7.5
    h = neck if x < 17 else neck + (span - neck) * math.sin(min(1.0, (x - 17.0) / 16.0) * math.pi / 2) ** 1.6
    h = h + (tail - h) * smooth((x - 39.0) / 3.5)
    if x > 44.5:
        h -= 2.5 * ((x - 44.5) / 2.5) ** 2
    # The neck's front rounded off into the face the cargo door is in.
    if x < 12.4:
        h *= 0.82 + 0.18 * math.sqrt(max(0.0, 1 - (12.4 - x) ** 2))
    return h * SQ


def wingness(x):
    """0 where the body is the neck's rounded box, 1 out in the lens-section wings; the tail rounder again."""
    return smooth((x - 17) / 9) * (1 - 0.7 * smooth((x - 40) / 3))


def body_shape(x):
    b = wingness(x)
    front = 0.82 + 0.18 * math.sqrt(max(0.0, 1 - (12.4 - x) ** 2)) if x < 12.4 else 1.0
    return dict(w=body_half(x), top=3.3 * front, bot=-3.1 * front, mid=0.0,
                e=0.35 * b, p=5 - 3 * b, q=0.2 + 0.6 * b, lift=0.9 * smooth((x - 24) / 8) * (1 - smooth((x - 40) / 3)))


# ---- the bridge: the head held out in front, on deck 1 ----------------------------------------------------------

def head_shape(x):
    nose = math.sqrt(max(0.0, 1 - ((8.0 - x) / 5.0) ** 2)) if x < 8 else 1.0
    w = max(0.05, (2.5 + 1.0 * smooth((x - 8.5) / 3)) * SQ * nose)
    top = 1.75 + 1.85 * nose - 0.3 * smooth((x - 13) / 5)
    bot = 1.75 - 1.75 * nose
    mid = (top + bot) / 2
    return dict(w=w, top=top, bot=bot, mid=mid, e=0.0, p=2.6, q=1 / 2.6, lift=0.0)


def surface(shape, x, lat, up=True):
    """The height of a shape's skin at plan column x, `lat` m off the centre line (its top or its belly)."""
    s = shape(x)
    f = min(1.0, abs(lat) / s["w"])
    g = (1 - f ** s["p"]) ** s["q"]
    if up:
        return s["mid"] + s["lift"] * f ** 3 + s["e"] + (s["top"] - s["mid"] - s["e"]) * g
    return s["mid"] + s["lift"] * f ** 3 - s["e"] - (s["mid"] - s["e"] - s["bot"]) * g


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    lit = 7
    shiplib.MATS[:] = base(hull=(0.68, 0.68, 0.69), belly=(0.42, 0.42, 0.43), stripe=(0.15, 0.27, 0.55), scale=0.12)
    shiplib.MATS.append(paint("lit", (0.9, 0.75, 0.5), **LIT))

    def stations_of(shape, xs):
        out = []
        for x in xs:
            s = shape(x)
            out.append(dict(half=section(s["w"], s["top"], s["bot"], s["mid"], s["e"], s["p"], s["q"], s["lift"]),
                            y=my(x), x=x))
        return out

    # Faces round a section: 0 to M-1 the top from the spine out, M to 2M-1 the belly from the edge in, then mirrored.
    def face(i):
        return i if i < 2 * M else 4 * M - 1 - i

    def body_paint(st, u, top, i):
        if st.get("cap"):
            return metal
        f, x = face(i), st["x"]
        if f in (M - 1, M) and 21.5 <= x <= 45.5:
            return stripe                                   # the blue line round her wings' edge
        return hull if f < M else belly

    def head_paint(st, u, top, i):
        if st.get("cap"):
            return hull
        f, x = face(i), st["x"]
        if 4.2 <= x <= 6.9 and 1 <= f <= M - 3:
            return glass                                    # the wraparound windscreen
        if 7.6 <= x <= 10.4 and M - 5 <= f <= M - 3:
            return glass                                    # her side windows
        return hull if f < M else belly

    bx = [11.4 + 0.1 * k for k in range(11)] + [12.5 + 0.5 * k for k in range(70) if 12.5 + 0.5 * k <= X1]
    hx = [X0 + 0.02, 3.15, 3.35, 3.6, 3.9] + [4.25 + 0.35 * k for k in range(45) if 4.25 + 0.35 * k <= 19.0]
    parts = [loft("body", stations_of(body_shape, bx), half_ring, paint_of=body_paint),
             loft("head", stations_of(head_shape, hx), half_ring, paint_of=head_paint)]

    # The cargo door in the neck's front face, under the bridge, framed in her blue, with lamps either side and
    # floodlights under the bridge to work by.
    yd = my(11.4)
    parts.append(box("doorframe", (7.4, 0.2, 2.9), (0, yd - 0.04, -1.55), mat=stripe, bevel=0.08))
    parts.append(box("door", (6.8, 0.26, 2.5), (0, yd - 0.1, -1.6), mat=metal, bevel=0.05))
    for k in range(4):
        parts.append(box(f"doorseam{k}", (0.06, 0.3, 2.4), (-2.55 + 1.7 * k, yd - 0.12, -1.6), mat=gun))
    for s in (-1, 1):
        parts.append(box(f"doorlamp{s}", (0.3, 0.3, 0.3), (s * 4.0, yd - 0.08, -0.5), mat=lit, bevel=0.05))
    for k, x in enumerate((6.5, 8.5, 10.5)):
        for s in (-1, 1):
            parts.append(box(f"flood{k}{s}", (0.6, 0.6, 0.08), (s * 1.6, my(x), 0.0), mat=lit, bevel=0.02))

    # Lit windows down both sides of the neck (the staterooms and the lounge, deck 1).
    for k in range(8):
        x = 12.6 + 0.95 * k
        for s in (-1, 1):
            parts.append(box(f"window{k}{s}", (0.08, 0.7, 0.55), (s * (body_half(x) + 0.01), my(x), 1.9), mat=lit))

    # The four double turrets where the plan has them: the forward pair on the bridge's back corners (rows 7 and 13),
    # the after pair a square and a half further out at the neck's (rows 6 and 14), so neither pair fires through the
    # other.
    for x, lat in ((11.0, 3.0 * SQ), (19.0, 4.0 * SQ)):
        for s in (-1, 1):
            z = max(surface(head_shape, x, lat), surface(body_shape, x, lat))
            parts += turret(f"turret{x}{s}", (s * lat, my(x), z - 0.15), 1.0, hull=hull, gun=gun)

    # A fin up from each wingtip, swept back and leaning out a little.
    for s in (-1, 1):
        x = 33.0
        tip = body_half(x)
        parts.append(fin(f"fin{s}", (s * (tip - 1.0), my(x), surface(body_shape, x, tip - 1.0) - 0.2), 9.0, 5.5, 5.0, 0.45,
                         cant=s * -0.2, mat=hull))

    # The sensors' dome, the air/raft's hatch and the fuel scoops in the belly.
    parts.append(sphere("sensors", 0.8, (5.25, my(21.5), surface(body_shape, 21.5, 5.25) - 0.2), scale=(1, 1, 0.6), mat=metal))
    parts.append(box("dock", (3.4, 4.6, 0.3), (-8.25, my(22.5), surface(body_shape, 22.5, 8.25, up=False) + 0.05), mat=metal, bevel=0.05))
    for s in (-1, 1):
        parts.append(box(f"scoop{s}", (1.2, 2.4, 0.5), (s * 2.4, my(15), surface(body_shape, 15, 2.4, up=False) + 0.1), mat=metal, bevel=0.1))

    # The manoeuvre drives across the tail.
    for lat in (-5.4, -1.8, 1.8, 5.4):
        parts += nozzle(f"drive{lat}", 1.35, 1.4, (lat, my(X1) + 0.3, 0.0), bell=metal, glow=drive)
    return join(parts, "Swan")
