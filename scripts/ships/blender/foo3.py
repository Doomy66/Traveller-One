# The FOO3 (300 tons, the user's own design): a flattened sphere, like a sugar-shelled sweet, 26 m across and 10 m
# deep, three decks (command, engineering and cargo) inside. Its bridge looks out through a slit of glazing at the
# front of the rim, a pop-up triple turret lies flush in the top, the drives glow from slots at the back of the rim,
# and the docking clamp and breaching tube sit in the belly. Advanced stealth, so a satin graphite shell, still
# light enough to see, with a darker seam round its equator.
import math
import shiplib
from common import base
from shiplib import box, cone, join, loft, paint, round_ring, stations

FINISH = dict(metallic=0.3, rough=0.35)
R, H = 13.0, 5.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    shiplib.MATS[:] = base(hull=(0.47, 0.48, 0.5), belly=(0.4, 0.41, 0.43), stripe=(0.26, 0.27, 0.29))
    shiplib.MATS[0] = paint("hull", (0.47, 0.48, 0.5), rough=0.35, panels=0.08, panel_scale=0.3)

    def body(t):
        k = max(0.0, 1 - (1 - 2 * t) ** 2) ** 0.5
        return dict(w=R * k + 0.02, h=H * k + 0.02, s=2.0)

    def paint_of(st, u, top):
        if st.get("cap"):
            return stripe
        t = st["t"]
        sn = (1 - u * u) ** 0.5 * (1 if top else -1)
        if top and 0.04 < t < 0.13 and abs(u) < 0.6:
            return glass
        if abs(sn) < 0.05:
            return stripe
        return belly if sn < -0.4 else hull

    parts = [loft("shell", stations([i / 40 for i in range(41)], body, 2 * R), round_ring, n=48, paint_of=paint_of)]
    parts.append(cone("hatch", 2.0, 2.0, 0.2, (0, 2.0, H - 0.02), segs=32, mat=stripe))     # the pop-up turret, flush
    parts.append(cone("clamp", 1.6, 1.2, 0.6, (0, -3.0, -H + 0.1), segs=24, mat=metal))     # docking clamp
    parts.append(cone("tube", 0.7, 0.7, 0.8, (2.8, 1.5, -H + 0.25), segs=16, mat=metal))     # breaching tube
    for k, a in enumerate((-0.42, -0.14, 0.14, 0.42)):  # drive slots round the back of the rim
        x, y = R * math.sin(a) * 0.985, R * math.cos(a) * 0.985
        s = box(f"slot{k}", (2.4, 0.5, 0.6), (x, y, 0.0), mat=drive, bevel=0.1)
        s.rotation_euler = (0, 0, -a)
        parts.append(s)
    return join(parts, "FOO3")
