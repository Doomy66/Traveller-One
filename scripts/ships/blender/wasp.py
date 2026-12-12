# The Wasp Heavy Fighter (40 tons, the user's own design), laid out from its floor plan in Traveller-Ship-Design's
# catalogue. Deck 1 is nine squares long and nine wide: the bridge in a narrow nose, sensors and the power plant
# behind it either side of a short corridor, then a broad wing-body of ordnance bays the full nine squares across,
# its tips cut back at the trailing corners, and the manoeuvre drive at the tail on the centre line. Deck 2 is two
# gun blisters on the back, three metres either side of the centre line, four squares from the nose. Streamlined
# with enhanced stealth, so a darker matt grey than the merchants, still light enough to see. 1.5 m squares, three
# metre decks.
import shiplib
from common import base
from shiplib import box, half_ring, join, loft, nozzle, stations, turret, wing

SQ = 1.5
L = 9.5 * SQ          # x from -1 to 8.5 squares
X0 = -1.0


def gy(sq):
    """A floor-plan x (squares from the nose) as a model y (metres, nose toward -y)."""
    return -L / 2 + (sq - X0) * SQ


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.5, 0.51, 0.52), belly=(0.36, 0.36, 0.37), stripe=(0.75, 0.6, 0.1))
    shiplib.MATS[3] = shiplib.paint("metal", (0.2, 0.2, 0.21), rough=0.6)

    def body(t):
        k = min(1.0, t / 0.35) ** 0.6
        w = 0.25 + 2.0 * k
        h = 0.3 + 1.4 * k
        return dict(half=[(0.0, h), (w * 0.55, h), (w, 0.2), (w * 0.8, -1.3 * k - 0.1), (0.0, -1.3 * k - 0.1)])

    # Faces: 0 top R, 1 side R, 2 lower side R, 3 belly R, then L (4 to 7).
    def paint_of(st, u, up, i):
        if st.get("cap"):
            return metal if st["cap"] == "back" else hull
        if i in (0, 7) and 0.08 < st["t"] < 0.24:
            return glass
        if i in (3, 4):
            return belly
        return hull

    parts = [loft("body", stations([i / 20 for i in range(21)], body, L), half_ring, paint_of=paint_of)]
    # The wing-body: root chord from four squares back to the tail, tip chord four to seven squares, 6.75 m out.
    for side in (-1, 1):
        w = wing(f"wing{side}", 1.8, 4.5 * SQ, (gy(3.6), gy(8.5)), (gy(4.0), gy(7.0)), -0.2, 1.6, mat=hull, tip_z=-0.2)
        if side < 0:
            w.scale.x = -1
        parts.append(w)
    # Deck 2: the two gun blisters.
    for side in (-1, 1):
        parts += turret(f"gun{side}", (side * 3.0, gy(4.0), 0.65), 0.75, hull=hull, gun=gun, barrels=1)
    # The manoeuvre drive at the tail, centre line.
    for x in (-0.8, 0.8):
        parts += nozzle(f"drive{x}", 0.7, 0.9, (x, L / 2 + 0.35, 0.1), bell=metal, glow=drive)
    return join(parts, "WaspHeavyFighter")
