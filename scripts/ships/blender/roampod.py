# The Roam Pod (50 tons, the user's own design), from its floor plan: a wide, short pod for the wealthy, fourteen
# squares across and eight from nose to tail, one deck. A smooth lozenge, its bridge glazed at the front left of
# centre, a pop-up turret front right, the air/raft's dock door in the right flank, the drives at the tail centre
# and the military sensors in a fairing beside them. Smart, not grey: deep teal over silver, a champagne pinstripe.
# 1.5 m squares.
import shiplib
from common import base
from shiplib import box, cone, join, loft, nozzle, paint, round_ring, sphere, stations

FINISH = dict(metallic=0.4, rough=0.3)
SQ = 1.5
W = 7.0 * SQ   # half the 14-square width
L = 8.5 * SQ


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.14, 0.42, 0.4), belly=(0.62, 0.63, 0.65), stripe=(0.85, 0.72, 0.42))
    shiplib.MATS[0] = paint("hull", (0.14, 0.42, 0.4), rough=0.3)
    shiplib.MATS[1] = paint("belly", (0.62, 0.63, 0.65), rough=0.3)

    def body(t):
        k = (1 - abs(2 * t - 1) ** 3.2) ** (1 / 3.2)
        return dict(w=W * k + 0.05, h=2.2 * k + 0.05, z=0.2, s=2.6)

    def paint_of(st, u, top):
        if st.get("cap"):
            return metal
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        x = u * W
        if top and 0.06 < t < 0.3 and -5.8 < x < -0.8:
            return glass   # the bridge, front left of centre (plan columns 4 to 7)
        if abs(sn + 0.08) < 0.06:
            return stripe
        return belly if sn < -0.08 else hull

    parts = [loft("body", stations([i / 24 for i in range(25)], body, L), round_ring, n=48, paint_of=paint_of)]
    parts.append(cone("popup", 1.0, 1.0, 0.25, (6.6, -3.2, 2.35), segs=20, mat=metal))           # turret hatch, front right
    parts.append(box("dock", (0.3, 6.5, 2.0), (W - 0.55, 1.2, 0.0), mat=metal, bevel=0.1))     # air/raft dock, right flank
    parts.append(sphere("sensors", 1.0, (3.4, 4.6, 1.9), scale=(1.4, 1.6, 0.6), mat=belly))    # sensor fairing, rear right
    for x in (-0.6, 1.4):
        parts += nozzle(f"drive{x}", 0.9, 0.9, (x, L / 2 - 0.2, 0.2), bell=metal, glow=drive)
    return join(parts, "RoamPod")
