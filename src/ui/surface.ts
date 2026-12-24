/**
 * A world's surface from PlanetHex, and its clouds as a picture: for whoever draws it, the worker (world.worker.ts) or,
 * with no worker, the bridge itself (bridge/world.ts).
 */
import { planetDetail } from "@planethex/gen/detail";
import { cloudAt } from "@planethex/gen/cloud";
import { newPlanet } from "@planethex/planet";
import { buildSurface, type Surface } from "@planethex/surface";
import { noise3 } from "./giantplate";

export type Orbit = { orbitAu: number; luminosity: number };

/** The world and its surface. A coarse grid is enough: whoever draws it samples the height field itself. */
export function worldSurface(seed: string, uwp: string, name: string, settings: Orbit): { detail: ReturnType<typeof planetDetail>; surface: Surface } {
  const detail = planetDetail(seed, uwp, settings);
  return { detail, surface: buildSurface(Object.assign(newPlanet(seed), { name, uwp }, settings), detail, 12) };
}

/**
 * How cloudy it is over each point, `cw` across and half as many down (0 to 220); null with hardly any cloud. PlanetHex's
 * cloud is smooth below a few hundred km, so its edges are frayed here with finer noise (house rule on looks): the thin
 * edges most, and neither the open sky nor a cloud's heart.
 */
export function cloudMap(clouds: Surface["clouds"], cw: number): Uint8ClampedArray<ArrayBuffer> | null {
  if (clouds.cover <= 0.01) return null;
  const ch = cw / 2, out = new Uint8ClampedArray(new ArrayBuffer(cw * ch));
  for (let y = 0; y < ch; y++) {
    const lat = (0.5 - (y + 0.5) / ch) * Math.PI;
    const cl = Math.cos(lat), sl = Math.sin(lat);
    for (let x = 0; x < cw; x++) {
      const lon = ((x + 0.5) / cw - 0.5) * 2 * Math.PI;
      const px = cl * Math.cos(lon), pz = cl * Math.sin(lon);
      let c = cloudAt(clouds, [px, sl, pz]);
      if (c > 0.02 && c < 0.98) {
        let n = 0;
        for (let o = 0, f = 34, a = 0.55; o < 3; o++, f *= 2.1, a *= 0.55) n += a * (noise3(px * f, sl * f, pz * f, 71 + o) * 2 - 1);
        c += n * 2.6 * c * (1 - c);
      }
      out[y * cw + x] = Math.round(Math.max(0, Math.min(1, c)) * 220);
    }
  }
  return out;
}
