# The Lodestar Mining Ship (1,000 tons, the user's own design; its floor plan is the long default, so not used): an
# ugly deep-belt miner, unstreamlined. A stacked habitat block at the front with the bridge on top, two drill booms
# reaching forward below it with a turret of three laser drills on each, a long spine carrying a huge ribbed ore
# hold (nearly four hundred tons), drone hangars either side of it, beam laser and sandcaster turrets above and
# below, an ion cannon barbette on the hold, external tanks, radiator fins and a broad engine block with three drives.
# Grimy ochre and grey, rust and patched plates, a crane on one side. Built 72 m long (the game scales it).
import math
import shiplib
from common import LIT, base, industrial
from shiplib import box, cone, join, nozzle, paint, turret

L = 72.0


def build():
    hull, belly, stripe, metal, glass, drive, gun = range(7)
    ochre, rust, hazard, patch, lit = 7, 8, 9, 10, 11
    shiplib.MATS[:] = base(hull=(0.55, 0.55, 0.54), stripe=(0.75, 0.55, 0.1), scale=0.12) + industrial() + [paint("lit", (0.05, 0.05, 0.05), **LIT)]
    rot = (math.radians(-90), 0, 0)
    parts = [box("spine", (4.0, 58.0, 4.0), (0, 3.0, 0), mat=metal)]
    # The habitat block, stacked, with rows of lit windows, and the bridge on top at the front.
    parts.append(box("hab", (16.0, 13.0, 9.0), (0, -27.0, 1.0), mat=hull, bevel=0.6))
    parts.append(box("habtop", (12.0, 9.0, 4.0), (0, -28.0, 7.4), mat=ochre, bevel=0.5))
    for z in (-0.6, 2.6):
        parts.append(box(f"win{z}", (16.2, 9.0, 0.8), (0, -27.5, z), mat=lit))
    parts.append(box("bridge", (7.0, 5.0, 3.0), (0, -31.0, 10.6), mat=hull, bevel=0.4))
    parts.append(box("bridgeglass", (6.4, 0.5, 1.0), (0, -33.5, 10.8), mat=glass))
    parts.append(box("habhaz", (16.2, 0.8, 9.2), (0, -20.8, 1.0), mat=hazard))
    # The drill booms with their turrets of three laser drills.
    for side in (-1, 1):
        x = side * 5.0
        parts.append(box(f"boom{side}", (2.2, 14.0, 2.2), (x, -38.0, -4.0), mat=ochre))
        parts.append(box(f"drillhead{side}", (4.2, 3.4, 3.4), (x, -45.4, -4.0), mat=metal, bevel=0.3))
        for k, (dx, dz) in enumerate(((-1.1, 0.7), (1.1, 0.7), (0.0, -1.0))):
            parts.append(cone(f"drill{side}{k}", 0.55, 0.05, 4.0, (x + dx, -49.0, -4.0 + dz), rot, segs=10, mat=metal))
    # The ore hold: a huge ribbed box with hatches, one plate patched in rust.
    parts.append(box("hold", (20.0, 28.0, 15.0), (0, 2.0, 0), mat=ochre, bevel=0.4))
    for k in range(9):
        parts.append(box(f"rib{k}", (20.8, 0.8, 15.8), (0, -11.5 + k * 3.4, 0), mat=metal))
    for k in range(4):
        parts.append(box(f"hatch{k}", (13.0, 5.8, 0.5), (0, -9.0 + k * 6.4, 7.6), mat=rust if k == 2 else hull, bevel=0.1))
    parts.append(box("patch", (0.4, 6.0, 5.0), (10.1, 6.0, -2.0), mat=patch))
    # Drone hangars either side of the hold's front.
    for side in (-1, 1):
        parts.append(box(f"hangar{side}", (5.0, 9.0, 7.0), (side * 12.4, -7.5, -1.0), mat=hull, bevel=0.4))
        parts.append(box(f"hangardoor{side}", (0.4, 7.0, 5.0), (side * 15.0, -7.5, -1.0), mat=hazard))
    # The engine block, its radiators and three drives.
    parts.append(box("engine", (16.0, 11.0, 13.0), (0, 26.0, 0), mat=hull, bevel=0.6))
    parts.append(box("enginehaz", (16.2, 0.8, 13.2), (0, 20.8, 0), mat=hazard))
    for x in (-5.0, 5.0):
        parts.append(box(f"radiator{x}", (0.4, 9.0, 8.0), (x, 25.0, 10.4), mat=metal))
    for (x, z) in ((-4.0, -2.0), (4.0, -2.0), (0.0, 3.0)):
        parts += nozzle(f"drive{x}{z}", 2.4, 2.6, (x, 32.8, z), bell=metal, glow=drive)
    # External tanks under the spine aft of the hold.
    for side in (-1, 1):
        parts.append(cone(f"tank{side}", 2.4, 2.4, 12.0, (side * 4.4, 17.0, -6.0), rot, segs=18, mat=rust if side < 0 else hull))
    # Weapons: beam lasers and sandcasters above and below, the ion cannon barbette on the hold.
    parts += turret("laserA", (0, -24.0, 9.4), 1.4, hull=hull, gun=gun, barrels=3)
    parts += turret("laserB", (0, 22.0, 6.5), 1.4, hull=hull, gun=gun, barrels=3)
    parts.append(box("barbette", (4.0, 5.0, 2.0), (0, -12.0, 8.6), mat=metal, bevel=0.3))
    parts.append(cone("ion", 0.7, 0.7, 6.0, (0, -16.5, 8.9), rot, segs=12, mat=gun))
    for y in (-26.0, 24.0):
        b = box(f"sand{y}", (2.6, 2.6, 1.4), (0, y, -6.8 if y > 0 else -4.2), mat=metal, bevel=0.3)
        parts.append(b)
    # A crane on the starboard side of the hold.
    parts.append(box("cranebase", (2.0, 2.0, 2.0), (10.6, 12.0, 6.0), mat=metal))
    arm = box("cranearm", (0.7, 18.0, 0.7), (11.0, 4.0, 8.6), mat=stripe)
    arm.rotation_euler = (math.radians(-12), 0, 0)
    parts.append(arm)
    return join(parts, "Lodestar")
