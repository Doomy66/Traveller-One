# Vargr coat colours: the Wolf King head's softened texture recoloured, one JPEG each, and each coat's colour for the
# hands (the average of its fur, leaving out the darkest and lightest tenth). Run with the softened texture:
#   python scripts/heads/coats.py <softened.jpg> public/assets/crew
# Each coat maps the texture's lightness (0-1) and colour: a pixel keeps its lightness pattern (the markings) under
# the coat's own colours, so a black wolf still has its paler muzzle and a cream one its darker saddle.
import sys, json
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
px = list(im.getdata())

def lum(p): return (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) / 255

# Each coat: how much of the original colour stays (0 = only the coat's), the coat's colour at dark and light, and
# a lightness curve (lo + span * L).
COATS = {
    "natural": None,
    "grey":  dict(keep=0.25, dark=(58, 60, 66), light=(214, 216, 220), lo=0.05, span=0.95),
    "black": dict(keep=0.10, dark=(18, 18, 20), light=(118, 114, 110), lo=0.0, span=0.75),
    "red":   dict(keep=0.30, dark=(92, 40, 20), light=(232, 172, 118), lo=0.05, span=0.95),
    "cream": dict(keep=0.15, dark=(150, 134, 112), light=(250, 244, 232), lo=0.25, span=0.75),
    "brown": dict(keep=0.25, dark=(54, 36, 22), light=(196, 158, 116), lo=0.0, span=0.95),
}
hands = {}
for key, c in COATS.items():
    if c is None:
        res = px
    else:
        res = []
        for p in px:
            L = max(0.0, min(1.0, c["lo"] + c["span"] * lum(p)))
            coat = [c["dark"][k] + (c["light"][k] - c["dark"][k]) * L for k in range(3)]
            res.append(tuple(int(max(0, min(255, coat[k] * (1 - c["keep"]) + p[k] * c["keep"] * (L / max(0.05, lum(p))) ))) for k in range(3)))
    img = Image.new("RGB", im.size); img.putdata(res)
    img.save(f"{out}/Vargr_Coat_{key}.jpg", quality=88)
    s = sorted(res[::7], key=lum); s = s[len(s) // 10: -len(s) // 10]
    hands[key] = "#%02x%02x%02x" % tuple(round(sum(p[k] for p in s) / len(s)) for k in range(3))
print(json.dumps(hands))
