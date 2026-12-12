# Build one of TravellerOne's ships in Blender and export it for the game:
#   blender -b --factory-startup -P scripts/ships/blender/build.py -- <ship> <out.glb> [stills.png]
# <ship> is a module beside this one (scout, freetrader, ...) whose build() returns the ship as one object.
import importlib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shiplib  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:]
name, out = args[0], os.path.abspath(args[1])
shiplib.reset()
mod = importlib.import_module(name)
ship = mod.build()
# A ship's own finish (bare metal for the Scout), else painted.
shiplib.finish(ship, out, **getattr(mod, "FINISH", {}))
if len(args) > 2:
    shiplib.stills(out, os.path.abspath(args[2]))
