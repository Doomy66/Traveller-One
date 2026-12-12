# The Cargo Hauler (1,000 tons): no published class, so a bulk freighter in the fleet's style. A square spine
# carries rings of cargo containers clamped round it, a glazed bridge block at the front and a broad drive section
# with four drives at the back. Built 74 m long (the game scales it).
import shiplib
from common import base
from shiplib import box, join, nozzle, paint, turret


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    crate = [7, 8, 9]
    shiplib.MATS[:] = base() + [
        paint("crateA", (0.62, 0.38, 0.2), panels=0.25, panel_scale=0.3),
        paint("crateB", (0.3, 0.42, 0.55), panels=0.25, panel_scale=0.3),
        paint("crateC", (0.55, 0.55, 0.52), panels=0.25, panel_scale=0.3),
    ]
    parts = [box("spine", (3.2, 52.0, 3.2), (0, 2.0, 0), mat=metal, bevel=0.1)]
    # Bridge block at the front, its glass across the front and sides.
    parts.append(box("bridge", (9.0, 9.0, 7.0), (0, -28.0, 0.5), mat=hull, bevel=0.6))
    parts.append(box("bridgeglass", (8.2, 0.6, 1.4), (0, -32.6, 2.2), mat=glass, bevel=0.2))
    parts.append(box("bridgecap", (7.0, 6.0, 1.2), (0, -27.5, 4.6), mat=hull, bevel=0.3))
    # Rings of containers: top, bottom and both sides of the spine.
    n = 0
    for r in range(6):
        y = -19.0 + r * 8.2
        for (x, z, sx, sz) in ((0, 4.2, 6.8, 5.0), (0, -4.2, 6.8, 5.0), (4.6, 0, 5.8, 3.2), (-4.6, 0, 5.8, 3.2)):
            parts.append(box(f"crate{r}{x}{z}", (sx, 7.6, sz), (x, y, z), mat=crate[n % 3], bevel=0.15))
            n += 1
    # Drive section.
    parts.append(box("drivesec", (13.0, 9.0, 11.0), (0, 32.0, 0), mat=hull, bevel=0.6))
    for x in (-3.2, 3.2):
        for z in (-2.8, 2.8):
            parts += nozzle(f"drive{x}{z}", 2.0, 2.4, (x, 37.6, z), bell=metal, glow=drive)
    parts += turret("turret", (0, 30.0, 5.5), 1.2, hull=hull, gun=gun)
    return join(parts, "CargoHauler")
