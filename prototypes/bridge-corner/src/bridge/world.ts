/**
 * The body outside the window. A world or moon is made by PlanetHex from its
 * seed and profile: the same surface PlanetHex draws, as an equirectangular
 * plate in its orbital colours, with its cloud cover and an atmosphere rim to
 * match the profile. A gas giant is banded, drawn here from its seed.
 */
import * as B from "@babylonjs/core";
import type { StarSystem } from "@planethex/gen/system";
import { worldSettings } from "@planethex/gen/system";
import type { Body } from "../shared/bodies";
import { unit } from "../shared/bodies";
import { planetDetail } from "@planethex/gen/detail";
import { newPlanet, parseUwp } from "@planethex/planet";
import { buildSurface, shaderFor } from "@planethex/surface";
import { renderPlates } from "@planethex/io/export/plate";
import { cloudAt } from "@planethex/gen/cloud";
import type { Star } from "@planethex/gen/star";

export interface WorldLook {
  /** The surface with its clouds painted on: one layer, so nothing can flicker against it. */
  surface: B.DynamicTexture;
  /** Diameter relative to a size-8 world (about 12,800 km). */
  scale: number;
  /** Rim colour, or null for no air worth drawing. */
  rim: B.Color3 | null;
  /** Size 0: an asteroid belt, nothing to draw as a planet. */
  belt: boolean;
  primary: Star;
  /** Length of the world's day, hours, so it turns with the game clock. */
  rotationHours: number;
  /** Diameter, km, for working out how big it looks from a distance. */
  diameterKm: number;
  /** The UWP atmosphere code, for the sky when landed. */
  atmosphere: number;
  /** The colour of the ground round the starport, for the landed view. */
  ground: B.Color3;
}

const PLATE = 1024;
const CLOUDS = 512;

export async function lookOf(scene: B.Scene, system: StarSystem, w: Body): Promise<WorldLook> {
  if (w.kind === "giant") return giantLook(scene, system, w);
  if (!w.seed || !w.uwp) throw new Error(`${w.name} has nothing to draw`);
  const settings = worldSettings(system, w.orbit.index);
  const detail = planetDetail(w.seed, w.uwp, settings);
  const planet = Object.assign(newPlanet(w.seed), { name: w.name, uwp: w.uwp }, settings);
  const profile = parseUwp(w.uwp);
  const belt = profile?.size === 0;

  // The surface only needs PlanetHex's height field; a coarse grid is enough
  // because the plate samples the field itself.
  const surf = buildSurface(planet, detail, 12);
  const { colour } = await renderPlates(surf, shaderFor(surf, "orbital"), { width: PLATE });
  const plate = await createImageBitmap(colour);

  const surface = new B.DynamicTexture(`world-${w.key}`, { width: PLATE, height: PLATE / 2 }, scene, true);
  const ctx = surface.getContext() as unknown as CanvasRenderingContext2D;
  ctx.drawImage(plate, 0, 0, PLATE, PLATE / 2);
  plate.close();

  // Cloud cover from PlanetHex's cloud model, sampled the plate's way round
  // and painted over the ground. A separate cloud shell sat too close to the
  // surface for the depth buffer at this distance, and flickered.
  if (surf.clouds.cover > 0.01) {
    const cw = CLOUDS, ch = CLOUDS / 2;
    const layer = document.createElement("canvas");
    layer.width = cw; layer.height = ch;
    const lctx = layer.getContext("2d")!;
    const img = lctx.createImageData(cw, ch);
    for (let y = 0; y < ch; y++) {
      const lat = (0.5 - (y + 0.5) / ch) * Math.PI;
      const cl = Math.cos(lat), sl = Math.sin(lat);
      for (let x = 0; x < cw; x++) {
        const lon = ((x + 0.5) / cw - 0.5) * 2 * Math.PI;
        const c = cloudAt(surf.clouds, [cl * Math.cos(lon), sl, cl * Math.sin(lon)]);
        const i = (y * cw + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
        img.data[i + 3] = Math.round(Math.max(0, Math.min(1, c)) * 220);
      }
    }
    lctx.putImageData(img, 0, 0);
    ctx.drawImage(layer, 0, 0, PLATE, PLATE / 2);
  }
  surface.update();
  // The ground round the port: the average colour of the land (not the sea)
  // between the tropics, sampled coarsely; the whole surface where there is no land.
  const all = ctx.getImageData(0, PLATE / 8, PLATE, PLATE / 4).data;
  let gr = 0, gg = 0, gb = 0, n = 0, ar = 0, ag = 0, ab = 0, an = 0;
  for (let i = 0; i < all.length; i += 4 * 37) {
    const r0 = all[i]!, g0 = all[i + 1]!, b0 = all[i + 2]!;
    ar += r0; ag += g0; ab += b0; an++;
    if (b0 > Math.max(r0, g0) * 1.1) continue; // water
    gr += r0; gg += g0; gb += b0; n++;
  }
  const ground = n > 20 ? new B.Color3(gr / n / 255, gg / n / 255, gb / n / 255) : new B.Color3(ar / an / 255, ag / an / 255, ab / an / 255);

  const atm = profile?.atmosphere ?? 0;
  const rim =
    atm === 0 ? null
    : atm <= 3 ? new B.Color3(0.18, 0.3, 0.5)          // trace to very thin
    : atm <= 9 ? new B.Color3(0.35, 0.6, 1.0)          // breathable range
    : atm <= 12 ? new B.Color3(0.75, 0.62, 0.32)       // exotic, corrosive, insidious
    : new B.Color3(0.5, 0.65, 0.9);                    // dense
  const km = detail.diameterKm ?? 12800;
  return {
    surface, scale: Math.max(0.35, Math.min(1.25, km / 12800)), rim, belt,
    primary: system.stars.primary, rotationHours: detail.rotationHours, diameterKm: km,
    atmosphere: atm, ground,
  };
}

/** A gas giant: soft bands in colours from its seed, Jupiter-like if large, Neptune-like if small. */
function giantLook(scene: B.Scene, system: StarSystem, g: Body): WorldLook {
  const c = g.orbit.content;
  const large = c.kind === "giant" && c.large;
  const w = 1024, h = 512;
  const tex = new B.DynamicTexture(`giant-${g.key}`, { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const r = (k: string) => unit(`${g.name}:${k}`);
  // Base palettes: warm creams and browns, or cold blues and teals.
  const warm: [number, number, number][] = [[214, 190, 150], [186, 140, 96], [232, 214, 180], [160, 112, 80], [204, 170, 126]];
  const cold: [number, number, number][] = [[92, 140, 190], [70, 112, 168], [120, 170, 210], [60, 96, 150], [104, 156, 196]];
  const pal = large ? warm : cold;
  const shift = (r("hue") - 0.5) * 40;
  for (let y = 0; y < h; y++) {
    const lat = y / h;
    // Bands: a sum of a few sines of latitude, with a wobble so they are not ruled lines.
    const v = Math.sin(lat * 38 + r("a") * 6) * 0.5 + Math.sin(lat * 17 + r("b") * 6) * 0.35 + Math.sin(lat * 71) * 0.15;
    const i = Math.floor(((v + 1) / 2) * (pal.length - 1));
    const [cr, cg, cb] = pal[Math.max(0, Math.min(pal.length - 1, i))]!;
    ctx.fillStyle = `rgb(${cr + shift},${cg + shift * 0.5},${cb})`;
    ctx.fillRect(0, y, w, 1);
  }
  // A few storms.
  for (let k = 0; k < 4; k++) {
    const x = r(`sx${k}`) * w, y = h * (0.3 + r(`sy${k}`) * 0.4), rx = 20 + r(`sr${k}`) * 50;
    ctx.fillStyle = large ? "rgba(190,110,80,0.55)" : "rgba(220,235,255,0.5)";
    ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  }
  tex.update();
  const km = g.diameterKm || 100000;
  return {
    surface: tex, scale: Math.max(0.35, Math.min(2.2, km / 12800)), rim: large ? new B.Color3(0.6, 0.5, 0.35) : new B.Color3(0.35, 0.55, 0.9),
    belt: false, primary: system.stars.primary, rotationHours: 10, diameterKm: km,
    atmosphere: 15, ground: new B.Color3(0.5, 0.45, 0.4),
  };
}
/** Light colour for a star's spectral class. */
export function starColour(star: Star): B.Color3 {
  const table: Record<string, [number, number, number]> = {
    O: [0.72, 0.8, 1], B: [0.78, 0.85, 1], A: [0.9, 0.93, 1], F: [1, 0.98, 0.94],
    G: [1, 0.95, 0.86], K: [1, 0.85, 0.68], M: [1, 0.72, 0.52],
  };
  const [r, g, b] = table[star.spectral] ?? [1, 0.95, 0.86];
  return new B.Color3(r, g, b);
}
