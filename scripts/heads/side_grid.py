# The grid and cut lines over side.py's render, from the mapping it wrote beside it (<png>.json).
#   python scripts/heads/side_grid.py <side.png> ['[[[u,v],[u,v]], ...]' to draw other marks]
import sys, json, math
from PIL import Image, ImageDraw
png = sys.argv[1]; m = json.load(open(png + ".json"))
if len(sys.argv) > 2: m["marks"] = json.loads(sys.argv[2])
im = Image.open(png).convert("RGB"); d = ImageDraw.Draw(im); W, H, ppm = m["W"], m["H"], m["ppm"]
P = lambda u, v: ((u - m["cu"]) * ppm + W / 2, H / 2 - (v - m["cv"]) * ppm)
step = 0.05 if max(m["u"][1] - m["u"][0], m["v"][1] - m["v"][0]) < 1.5 else 0.2
for axis in (0, 1):
    lo, hi = m["u" if axis == 0 else "v"]
    k = math.floor(lo / step)
    while k * step <= hi + step:
        bright = k % 2 == 0
        if axis == 0:
            x, _ = P(k * step, 0); d.line([(x, 0), (x, H)], fill=(200, 70, 70) if bright else (110, 50, 50))
            if bright: d.text((x + 2, 2), f"{k * step:.2f}", fill=(255, 170, 170))
        else:
            _, y = P(0, k * step); d.line([(0, y), (W, y)], fill=(70, 200, 70) if bright else (50, 110, 50))
            if bright: d.text((2, y + 2), f"{k * step:.2f}", fill=(170, 255, 170))
        k += 1
for a, b in m["marks"]: d.line([P(*a), P(*b)], fill=(255, 220, 0), width=3)
im.save(png.replace(".png", "-grid.png"))
print("grid", step, png.replace(".png", "-grid.png"))
