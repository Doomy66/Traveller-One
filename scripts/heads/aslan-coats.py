# Aslan coats: the lion's and lioness's textures (the ones inside Head_Lion.glb and Head_Lioness.glb) recoloured,
# one JPEG each, and each coat's colour for the hands (the average of its fur, leaving out the darkest and lightest
# tenth). Run with the two textures pulled out of the models:
#   python scripts/heads/aslan-coats.py <Lion.jpg> <Lioness.jpg> public/assets/crew
# Only the fur changes: a pixel is recoloured by how tawny it is (its hue and saturation), so the white belly and
# muzzle, the grey pads, the pink nose and tongue and the black round the eyes keep theirs; the eyes and teeth
# (yellow, like the fur) are left out by place. A pixel keeps its lightness pattern, so the lion's mane stays darker
# than his face; `gamma` above 1 darkens the darker fur more (a dark-maned lion).
import sys, json, colorsys
from PIL import Image

lion, lioness, out = sys.argv[1], sys.argv[2], sys.argv[3]

# Kept as they are: (x, y, radius) circles and (x0, y0, x1, y1) boxes, in the 1024-pixel textures.
KEEP = {
    "Lion": [(117, 148, 24), (281, 152, 24), (420, 428, 40), (562, 428, 40),
             (60, 735, 215, 835), (435, 915, 585, 1012)],
    "Lioness": [(508, 688, 44), (465, 875, 14), (552, 875, 14),
                (295, 960, 375, 1015), (650, 960, 720, 1015), (375, 755, 465, 805), (665, 825, 735, 865)],
}

# Each coat: the fur's hue (degrees; the models' own is about 33), saturation and value scaled, and the gamma.
COATS = {
    "golden": dict(hue=42, sat=0.80, val=1.12, gamma=0.9),
    "sandy":  dict(hue=38, sat=0.45, val=1.18, gamma=0.85),
    "russet": dict(hue=20, sat=1.12, val=0.86, gamma=1.0),
    "dark":   dict(hue=26, sat=0.85, val=0.62, gamma=1.35),
}

def ramp(x, a, b):
    return max(0.0, min(1.0, (x - a) / (b - a)))

def kept(name, x, y, v):
    """The eyes (circles: all of them) and the teeth (boxes: their bright pixels, not the backing round them)."""
    for k in KEEP[name]:
        if len(k) == 3:
            if (x - k[0]) ** 2 + (y - k[1]) ** 2 <= k[2] ** 2: return True
        elif k[0] <= x <= k[2] and k[1] <= y <= k[3] and v > 0.7: return True
    return False

hands = {}
for name, path in (("Lion", lion), ("Lioness", lioness)):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    px = list(im.get_flattened_data()) if hasattr(im, "get_flattened_data") else list(im.getdata())
    # How much of each pixel is fur (0-1), worked out once.
    fur = []
    for i, p in enumerate(px):
        x, y = i % w, i // w
        hh, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in p))
        if kept(name, x, y, v): fur.append(None); continue
        deg = hh * 360
        hue_w = ramp(deg, 8, 18) * (1 - ramp(deg, 50, 62))
        f = hue_w * ramp(s, 0.10, 0.22) * ramp(v, 0.08, 0.2)
        fur.append((f, hh, s, v) if f > 0 else None)
    hands[name] = {"natural": None}
    for key, c in COATS.items():
        res, sample = [], []
        for p, f in zip(px, fur):
            if f is None: res.append(p); continue
            k, hh, s, v = f
            nv = min(1.0, (v ** c["gamma"]) * c["val"])
            ns = min(1.0, s * c["sat"])
            q = colorsys.hsv_to_rgb(c["hue"] / 360, ns, nv)
            q = tuple(int(round(255 * (qc * k + (pc / 255) * (1 - k)))) for qc, pc in zip(q, p))
            res.append(q)
            if k > 0.9: sample.append(q)
        img = Image.new("RGB", im.size); img.putdata(res)
        img.save(f"{out}/Aslan_{name}_Coat_{key}.jpg", quality=88)
        s = sorted(sample[::7], key=lambda q: sum(q)); s = s[len(s) // 10: -len(s) // 10]
        hands[name][key] = "#%02x%02x%02x" % tuple(round(sum(q[k] for q in s) / len(s)) for k in range(3))
print(json.dumps(hands))
