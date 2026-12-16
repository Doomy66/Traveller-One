/**
 * A gas giant's face, painted pixel by pixel from its name: bands whose edges are stirred by turbulence, fine streaks
 * drawn out along them, a few storms, and the poles dimmer. Pure arithmetic, no canvas, so the surface worker
 * (world.worker.ts) can paint it off the main thread; world.ts paints it here only if there is no worker.
 * House rule on looks: the books give a giant no more than its size.
 */
import { unitOf } from "../shared/seeded";

/** Where the giant's two widest sets of bands start, as the plate and the bridge's shader (planetshade.ts) both need them. */
export function giantPhases(name: string): [number, number] {
  return [unitOf(`${name}:a`) * 6, unitOf(`${name}:b`) * 6];
}

/** Whether a giant has rings to be seen, and how far out they reach, in the giant's own radii; null for none (two in five have them). */
export function giantRing(name: string): { inner: number; outer: number; icy: boolean } | null {
  if (unitOf(`${name}:ring`) >= 0.4) return null;
  return { inner: 1.28 + unitOf(`${name}:ringIn`) * 0.25, outer: 1.85 + unitOf(`${name}:ringOut`) * 0.5, icy: unitOf(`${name}:ringIce`) < 0.5 };
}

const hash = (x: number, y: number, z: number, s: number): number => {
  let h = (Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x9e3779b1) ^ s) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise, 0 to 1, the same every time for the same place and seed. */
export function noise3(x: number, y: number, z: number, s: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const at = (i: number, j: number, k: number) => hash(xi + i, yi + j, zi + k, s);
  const x00 = at(0, 0, 0) + (at(1, 0, 0) - at(0, 0, 0)) * fx, x10 = at(0, 1, 0) + (at(1, 1, 0) - at(0, 1, 0)) * fx;
  const x01 = at(0, 0, 1) + (at(1, 0, 1) - at(0, 0, 1)) * fx, x11 = at(0, 1, 1) + (at(1, 1, 1) - at(0, 1, 1)) * fx;
  const y0 = x00 + (x10 - x00) * fy, y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}
const fbm = (x: number, y: number, z: number, s: number, octaves: number): number => {
  let sum = 0, amp = 0.5;
  for (let o = 0; o < octaves; o++) { sum += amp * noise3(x, y, z, s + o * 101); x *= 2.03; y *= 2.03; z *= 2.03; amp *= 0.5; }
  return sum;
};

/** The giant's face as RGBA, `w` by `h`, north at the top: Jupiter-like if large, Neptune-like if small. */
export function giantPlate(name: string, large: boolean, w: number, h: number): Uint8ClampedArray<ArrayBuffer> {
  const r = (k: string) => unitOf(`${name}:${k}`);
  const seed = Math.floor(r("noise") * 0x7fffffff);
  // Base palettes: warm creams and browns, or cold blues and teals.
  const warm: [number, number, number][] = [[214, 190, 150], [186, 140, 96], [232, 214, 180], [160, 112, 80], [204, 170, 126]];
  const cold: [number, number, number][] = [[92, 140, 190], [70, 112, 168], [120, 170, 210], [60, 96, 150], [104, 156, 196]];
  const pal = large ? warm : cold;
  const shift = (r("hue") - 0.5) * 40;
  const [pa, pb] = giantPhases(name);
  const storms = [0, 1, 2, 3].map((k) => ({ x: r(`sx${k}`), y: 0.3 + r(`sy${k}`) * 0.4, rx: (20 + r(`sr${k}`) * 50) / 1024, ry: ((20 + r(`sr${k}`) * 50) * 0.45) / 512 }));
  const stormRgb: [number, number, number] = large ? [190, 110, 80] : [220, 235, 255];
  const out = new Uint8ClampedArray(new ArrayBuffer(w * h * 4));
  // Less stirred on a small, cold giant: its bands are fainter and smoother.
  const stir = large ? 1 : 0.6;
  for (let y = 0; y < h; y++) {
    const lat = (y + 0.5) / h, cl = Math.sin(lat * Math.PI);
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * Math.PI * 2;
      const px = cl * Math.cos(lon), pz = cl * Math.sin(lon);
      // The bands' edges stirred: a slow wander, and a finer curl on top of it.
      const lw = lat + stir * ((fbm(px * 3, lat * 14, pz * 3, seed, 3) - 0.44) * 0.03 + (fbm(px * 9, lat * 42, pz * 9, seed + 7, 3) - 0.44) * 0.009);
      const v = Math.sin(lw * 38 + pa) * 0.5 + Math.sin(lw * 17 + pb) * 0.35 + Math.sin(lw * 71) * 0.15;
      const t = Math.max(0, Math.min(0.9999, (v + 1) / 2)) * (pal.length - 1), i = Math.floor(t);
      let f = Math.max(0, Math.min(1, (t - i - 0.25) / 0.5));
      f = f * f * (3 - 2 * f);
      const a = pal[i]!, b = pal[i + 1]!;
      // Fine streaks, drawn out along the bands.
      const streak = 0.88 + 0.32 * fbm(px * 16, lat * 130, pz * 16, seed + 19, 2);
      let cr = (a[0] + (b[0] - a[0]) * f + shift) * streak, cg = (a[1] + (b[1] - a[1]) * f + shift * 0.5) * streak, cb = (a[2] + (b[2] - a[2]) * f) * streak;
      for (const s of storms) {
        let dx = Math.abs((x + 0.5) / w - s.x);
        if (dx > 0.5) dx = 1 - dx;
        const dy = lat - s.y, d2 = (dx / s.rx) ** 2 + (dy / s.ry) ** 2;
        if (d2 > 1.7) continue;
        // An oval, darker (or paler) at its heart, with a pale collar round it.
        let k = 1 - Math.max(0, Math.min(1, (d2 - 0.45) / 0.75));
        k = k * k * (3 - 2 * k) * 0.62;
        cr += (stormRgb[0] - cr) * k; cg += (stormRgb[1] - cg) * k; cb += (stormRgb[2] - cb) * k;
        const collar = Math.exp(-((d2 - 1.15) ** 2) / 0.05) * 0.16;
        cr += (255 - cr) * collar; cg += (255 - cg) * collar; cb += (255 - cb) * collar;
      }
      // Dimmer towards the poles.
      const pole = 0.72 + 0.28 * Math.pow(cl, 0.7), p = (y * w + x) * 4;
      out[p] = cr * pole; out[p + 1] = cg * pole; out[p + 2] = cb * pole; out[p + 3] = 255;
    }
  }
  return out;
}
