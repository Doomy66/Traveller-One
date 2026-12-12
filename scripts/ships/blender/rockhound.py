# The Rockhound Prospector (200 tons, the user's own design; its floor plan is the long default, so not used): an ugly
# belt prospector. A blunt crew cab with a slanted glazed front, a sensor mast of dishes and pods for the improved
# sensors and mineral detection suite, a chin turret of two laser drills and a sandcaster, a big ribbed ore bin
# behind for its seventy-ton hold, racks of mining drones down its flanks, scoop intakes, a crane boom bolted on
# one side and a spare tank on the other, and a squat engine block with two drives. Grimy ochre and grey, with
# rust and patched panels. Built 38 m long (the game scales it).
import math
import shiplib
from common import base, industrial
from shiplib import box, cone, half_ring, join, loft, nozzle, stations, turret

L = 38.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    ochre, rust, hazard, patch = 7, 8, 9, 10
    shiplib.MATS[:] = base(hull=(0.55, 0.55, 0.54), stripe=(0.75, 0.55, 0.1), scale=0.2) + industrial()
    rot = (math.radians(-90), 0, 0)

    def cab(t):
        k = min(1.0, 0.45 + t / 0.35)
        return dict(half=[(0.0, 2.6 * k), (2.6, 2.6 * k), (3.6, 1.6 * k), (3.6, -2.2), (2.9, -3.0), (0.0, -3.0)])

    # Faces: 0 roof R, 1 roof edge R, 2 side R, 3 chamfer R, 4 floor R, then L (5 to 9).
    def cab_paint(st, u, up, i):
        if st.get("cap"):
            return glass if st["cap"] == "front" else metal
        if i in (1, 8) and st["t"] < 0.3:
            return glass
        if i in (2, 7) and 0.55 < st["t"] < 0.75:
            return stripe
        if i in (3, 4, 5, 6):
            return belly
        return ochre if i in (0, 9) else hull

    parts = [loft("cab", stations([0, 0.1, 0.3, 0.6, 1], cab, 11.0, y0=-19.0), half_ring, paint_of=cab_paint)]
    # The ore bin: a big box with ribs round it and hatches on top.
    parts.append(box("bin", (9.4, 17.0, 7.4), (0, 0.5, -0.4), mat=ochre, bevel=0.2))
    for k in range(7):
        parts.append(box(f"rib{k}", (10.0, 0.5, 8.0), (0, -7.5 + k * 2.65, -0.4), mat=metal))
    for k, m in enumerate((rust, hull, patch)):
        parts.append(box(f"hatch{k}", (6.0, 4.6, 0.4), (0, -5.0 + k * 5.4, 3.5), mat=m, bevel=0.1))
    # Drone racks down both flanks, one rack of each side a replacement in odd paint.
    for side in (-1, 1):
        for k in range(4):
            parts.append(box(f"drone{side}{k}", (1.0, 3.0, 1.6), (side * 5.2, -5.5 + k * 3.6, 0.6), mat=patch if (side, k) == (1, 2) else hull, bevel=0.08))
    # The engine block and drives.
    parts.append(box("engine", (8.0, 7.0, 6.2), (0, 12.5, -0.6), mat=hull, bevel=0.4))
    parts.append(box("enginehaz", (8.1, 0.6, 6.3), (0, 9.3, -0.6), mat=hazard))
    for x in (-2.1, 2.1):
        parts += nozzle(f"drive{x}", 1.6, 1.8, (x, 16.8, -0.6), bell=metal, glow=drive)
    # The sensor mast: a pole with a dish and the detection suite's pods.
    parts.append(cone("mast", 0.25, 0.25, 4.0, (0.8, -12.0, 4.6), segs=8, mat=metal))
    parts.append(cone("dish", 1.6, 0.2, 0.6, (0.8, -12.0, 6.8), (math.radians(30), 0, 0), segs=20, mat=hull))
    parts.append(box("pod", (1.4, 1.2, 1.0), (0.8, -12.0, 5.2), mat=rust, bevel=0.1))
    parts.append(box("arrayA", (2.4, 0.8, 1.0), (-1.4, -13.5, 3.0), mat=metal, bevel=0.1))
    # The chin turret: two laser drills and a sandcaster.
    parts.append(box("chin", (3.4, 3.4, 1.4), (0, -16.5, -3.6), mat=metal, bevel=0.3))
    for x in (-0.9, 0.9):
        parts.append(cone(f"drill{x}", 0.35, 0.05, 3.2, (x, -19.6, -3.7), rot, segs=10, mat=metal))
        parts.append(cone(f"drillbody{x}", 0.5, 0.5, 2.0, (x, -17.4, -3.7), rot, segs=10, mat=gun))
    parts.append(cone("sand", 0.4, 0.4, 1.6, (0, -18.2, -3.2), rot, segs=10, mat=gun))
    # Scoop intakes, low at the front of the bin.
    for x in (-3.0, 3.0):
        parts.append(box(f"scoop{x}", (1.6, 1.2, 1.0), (x, -8.0, -4.4), mat=hazard, bevel=0.1))
    # A crane boom bolted on the starboard side, a spare tank to port.
    boom = box("boom", (0.5, 14.0, 0.5), (5.6, -2.0, 3.6), mat=stripe)
    boom.rotation_euler = (math.radians(-8), 0, 0)
    parts.append(boom)
    parts.append(box("boombase", (1.4, 1.4, 1.2), (5.4, 4.6, 3.0), mat=metal))
    parts.append(cone("tank", 1.2, 1.2, 9.0, (-5.6, 3.0, -2.6), rot, segs=16, mat=rust))
    parts.append(box("legs", (2.0, 1.0, 1.0), (0, -12.0, -3.4), mat=metal))
    return join(parts, "Rockhound")
