/**
 * The body outside the window. A world or moon is made by PlanetHex from its
 * seed and profile: the same surface PlanetHex draws, as an equirectangular
 * plate in its orbital colours, with its relief, water, cloud cover and city
 * lights as maps of their own for the bridge's shading (planetshade.ts), and
 * air to match the profile. A gas giant is banded, painted from its name
 * (giantplate.ts), and may have rings.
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
import type { PlateDone, PlateJob } from "./world.worker";
import { portGround, type PortGround } from "./portground";
import { skyOf, type WorldSky } from "./daylight";
import { giantPhases, giantPlate, giantRing } from "./giantplate";

/**
 * A giant's colours down the column skim.ts samples them from (37% of the way round, top to bottom, RGBA), kept from
 * when its face was painted. Read back off the texture's canvas instead, the GPU-drawn canvas froze the page for
 * about 2.5 s on the user's T600 as the skim began (the user's, 16 December 2026: the animation stalled).
 */
export const giantColumn = new WeakMap<B.BaseTexture, Uint8ClampedArray>();
/** Where round the face the column is. */
export const GIANT_COLUMN_U = 0.37;

export interface WorldLook {
  /** The surface's colours, bare of cloud. Disposing it disposes the look's other maps with it. */
  surface: B.DynamicTexture;
  /** The ground's slope east and south (red, green; 128 is level) and its open water (blue), the surface's size; null for a giant. */
  detail: B.DynamicTexture | null;
  /** Its cloud cover (red) and its settlements' lights by night (green); null with neither. */
  veil: B.DynamicTexture | null;
  /** How much the clouds and the lights show, 0 for none. */
  cloudy: number;
  lit: number;
  /** Its air seen from space: how strongly it glows in the sun (0 none), and how deep it stands, in the world's radii. */
  air: { amount: number; depth: number };
  /** A gas giant: where its bands start (so the shader can set them flowing), and its rings if it has any. */
  giant: { phases: [number, number]; ring: { inner: number; outer: number; strip: B.DynamicTexture } | null } | null;
  /** Diameter relative to a size-8 world (about 12,800 km). */
  scale: number;
  /** Rim colour, or null for no air worth drawing. */
  rim: B.Color3 | null;
  /** Size 0: an asteroid belt, nothing to draw as a planet. */
  belt: boolean;
  primary: Star;
  /** Length of the world's day, hours, so it turns with the game clock. */
  rotationHours: number;
  /** Its axis, seasons and whether it keeps one face to its star (daylight.ts): where its sun is. */
  sky: WorldSky;
  /** Diameter, km, for working out how big it looks from a distance. */
  diameterKm: number;
  /** The UWP atmosphere code, for the sky when landed. */
  atmosphere: number;
  /** The colour of the ground round the starport, for the landed view. */
  ground: B.Color3;
  /** The ground round the starport, from PlanetHex (portground.ts), or null (a belt, or not the main world). */
  port: PortGround | null;
  /** The starport's class (A to X) and the world's population digit, for what stands round the ship when landed. */
  portClass: string;
  population: number;
  /** The world's own number for its starport's look (from its PlanetHex seed), and its tech level. */
  portSeed: number;
  tl: number;
  /** Down in the wilds beside a settlement (Land near it): its people, and how far off it stands, km. */
  town?: { people: number; km: number };
  /**
   * A corsair base's landing field (shared/corsair.ts): a class C port at the spot, its pads with corsairs on them (the
   * user's picks 1b 2a 3a, 15 December 2026). Nothing of it shows from orbit: it is hidden.
   */
  corsair?: boolean;
}

/** A number from a world's seed, the same every time: what its starports look like. */
export function portSeedOf(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return (h >>> 0) % 2147483647;
}

/**
 * Whether the surface worker keeps what it draws on disk (world.worker.ts). Not while developing, where the drawing
 * itself is what is being changed, unless the page's address says ?platecache.
 */
const KEEP_PLATES = !import.meta.env.DEV || new URLSearchParams(location.search).has("platecache");
const PLATE = 1024;
const CLOUDS = 512;

/** What a world's surface is made from: its colours, its cloud layer's alpha (or none), and two facts about it. */
interface Plate {
  colour: Uint8ClampedArray<ArrayBuffer>;
  cloud: Uint8ClampedArray<ArrayBuffer> | null;
  /** The relief and water, and the lights (world.worker.ts): from the worker only. */
  detail: Uint8ClampedArray<ArrayBuffer> | null;
  lights: Uint8ClampedArray<ArrayBuffer> | null;
  diameterKm: number | null;
  rotationHours: number;
  port: PortGround | null;
}

/**
 * The worker that draws surfaces (world.worker.ts), started when first wanted. If it
 * cannot be started, or fails, surfaces are drawn on this thread as they used to be.
 */
let plateWorker: Worker | null | undefined;
/** Developing: draw surfaces on the main thread as they used to be, to measure against. */
export const surfaceWorker = { off: false };
let plateJobs = 0;
const waiting = new Map<number, { done(d: PlateDone): void; failed(err: Error): void }>();
function platesOffThread(): Worker | null {
  if (surfaceWorker.off) return null;
  if (plateWorker !== undefined) return plateWorker;
  try {
    const wk = new Worker(new URL("./world.worker.ts", import.meta.url), { type: "module" });
    wk.onmessage = (e: MessageEvent<PlateDone>) => {
      const job = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (!job) return;
      if (e.data.error) job.failed(new Error(e.data.error));
      else job.done(e.data);
    };
    wk.onerror = (e) => {
      // It did not load, or broke: give up on it, and let whatever was waiting be drawn here instead.
      console.warn("[bridge] the surface worker failed; drawing surfaces on the main thread", e.message);
      plateWorker = null;
      for (const job of waiting.values()) job.failed(new Error("the surface worker failed"));
      waiting.clear();
    };
    plateWorker = wk;
  } catch (err) {
    console.warn("[bridge] no surface worker; drawing surfaces on the main thread", err);
    plateWorker = null;
  }
  return plateWorker;
}

/** A world's surface, drawn here on the main thread by PlanetHex's own plate: the fallback, and the reference. */
async function plateHere(w: Body, settings: { orbitAu: number; luminosity: number }, port = false): Promise<Plate> {
  const detail = planetDetail(w.seed!, w.uwp!, settings);
  const planet = Object.assign(newPlanet(w.seed!), { name: w.name, uwp: w.uwp! }, settings);
  // The surface only needs PlanetHex's height field; a coarse grid is enough
  // because the plate samples the field itself.
  const surf = buildSurface(planet, detail, 12);
  const { colour } = await renderPlates(surf, shaderFor(surf, "orbital"), { width: PLATE });
  const bitmap = await createImageBitmap(colour);
  const canvas = document.createElement("canvas");
  canvas.width = PLATE; canvas.height = PLATE / 2;
  const cctx = canvas.getContext("2d", { willReadFrequently: true })!;
  cctx.drawImage(bitmap, 0, 0, PLATE, PLATE / 2);
  bitmap.close();
  let cloud: Uint8ClampedArray<ArrayBuffer> | null = null;
  if (surf.clouds.cover > 0.01) {
    const cw = CLOUDS, ch = CLOUDS / 2;
    cloud = new Uint8ClampedArray(new ArrayBuffer(cw * ch));
    for (let y = 0; y < ch; y++) {
      const lat = (0.5 - (y + 0.5) / ch) * Math.PI;
      const cl = Math.cos(lat), sl = Math.sin(lat);
      for (let x = 0; x < cw; x++) {
        const lon = ((x + 0.5) / cw - 0.5) * 2 * Math.PI;
        const c = cloudAt(surf.clouds, [cl * Math.cos(lon), sl, cl * Math.sin(lon)]);
        cloud[y * cw + x] = Math.round(Math.max(0, Math.min(1, c)) * 220);
      }
    }
  }
  const data = cctx.getImageData(0, 0, PLATE, PLATE / 2).data;
  return { colour: new Uint8ClampedArray(data.buffer.slice(0) as ArrayBuffer), cloud, detail: null, lights: null, diameterKm: detail.diameterKm, rotationHours: detail.rotationHours,
    port: port ? portGround(w.seed!, w.uwp!, w.name, settings, surf) : null };
}

/** A world's surface: from the worker, or drawn here if there is none. */
async function plateOf(w: Body, settings: { orbitAu: number; luminosity: number }): Promise<Plate> {
  const wk = platesOffThread();
  // The ground round the starport as well, for the main world (the only one with a port to land at).
  const port = !!w.main;
  if (!wk) return plateHere(w, settings, port);
  const job: PlateJob = { id: ++plateJobs, seed: w.seed!, uwp: w.uwp!, name: w.name, settings, width: PLATE, clouds: CLOUDS, port, cache: KEEP_PLATES };
  try {
    const d = await new Promise<PlateDone>((done, failed) => { waiting.set(job.id, { done, failed }); wk.postMessage(job); });
    if (!d.colour) throw new Error("no surface came back");
    if (import.meta.env.DEV && d.note) console.log(`[bridge] ${w.name}'s surface, in the worker: ${d.note}`);
    return {
      colour: new Uint8ClampedArray(d.colour), cloud: d.cloud ? new Uint8ClampedArray(d.cloud) : null,
      detail: d.detail ? new Uint8ClampedArray(d.detail) : null, lights: d.lights ? new Uint8ClampedArray(d.lights) : null,
      diameterKm: d.diameterKm ?? null, rotationHours: d.rotationHours!, port: d.port ?? null,
    };
  } catch (err) {
    console.warn(`[bridge] ${w.name}'s surface: ${err instanceof Error ? err.message : String(err)}; drawing it on the main thread`);
    return plateHere(w, settings, port);
  }
}

export async function lookOf(scene: B.Scene, system: StarSystem, w0: Body): Promise<WorldLook> {
  const w = w0;
  if (w.kind === "giant") return giantLook(scene, system, w);
  if (!w.seed || !w.uwp) throw new Error(`${w.name} has nothing to draw`);
  const settings = worldSettings(system, w.orbit.index);
  const profile = parseUwp(w.uwp);
  const belt = profile?.size === 0;

  const t0 = performance.now();
  const plate = await plateOf(w, settings);
  if (import.meta.env.DEV) {
    console.log(`[bridge] ${w.name}'s surface drawn at ${PLATE} px in ${(performance.now() - t0).toFixed(0)} ms${plateWorker ? ", off the main thread" : ""}`);
    // VITE_CHECK_PLATE=1 (or ?checkplate on the page's address): the worker's surface against PlanetHex's own, pixel for pixel.
    if ((import.meta.env.VITE_CHECK_PLATE || new URLSearchParams(location.search).has("checkplate")) && plateWorker) {
      const ref = await plateHere(w, settings);
      let differ = 0;
      for (let i = 0; i < ref.colour.length; i++) if (ref.colour[i] !== plate.colour[i]) differ++;
      let cloudsDiffer = (ref.cloud === null) !== (plate.cloud === null) ? -1 : 0;
      if (ref.cloud && plate.cloud) for (let i = 0; i < ref.cloud.length; i++) if (ref.cloud[i] !== plate.cloud[i]) cloudsDiffer++;
      console.log(`[perf] plate check ${w.name}: ${differ} of ${ref.colour.length} colour values differ, ${cloudsDiffer} of the clouds'`);
    }
  }
  const detail = { diameterKm: plate.diameterKm, rotationHours: plate.rotationHours };

  const surface = new B.DynamicTexture(`world-${w.key}`, { width: PLATE, height: PLATE / 2 }, scene, true);
  // Round the world and on: the shader slides the clouds (and a giant's bands) along it.
  surface.wrapU = B.Texture.WRAP_ADDRESSMODE;
  const ctx = surface.getContext() as unknown as CanvasRenderingContext2D;
  const ground0 = new ImageData(plate.colour, PLATE, PLATE / 2);
  ctx.putImageData(ground0, 0, 0);
  // The band between the tropics again on a canvas of the processor's own, to take the ground's colour
  // from (below). Reading it back from the surface's canvas, which the GPU draws, waited on the GPU:
  // 2.5 seconds a world on the T600 under its power limit, the picture frozen the while.
  const band = document.createElement("canvas");
  band.width = PLATE; band.height = PLATE / 4;
  const bctx = band.getContext("2d", { willReadFrequently: true })!;
  bctx.putImageData(ground0, 0, -PLATE / 8);

  // Cloud cover from PlanetHex's cloud model, sampled the plate's way round: a map of its own (the veil, below), laid
  // over the ground by the world's shader, where it drifts and casts shadows. (A separate cloud shell sat too close to
  // the surface for the depth buffer at this distance, and flickered.) Here only over the band the ground's colour is
  // taken from, as it always was.
  if (plate.cloud) {
    const cw = CLOUDS, ch = CLOUDS / 2;
    const layer = document.createElement("canvas");
    layer.width = cw; layer.height = ch;
    // The processor's too (it is copied to the band above, and a GPU canvas would be read back for that).
    const lctx = layer.getContext("2d", { willReadFrequently: true })!;
    const img = lctx.createImageData(cw, ch);
    for (let i = 0; i < cw * ch; i++) {
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
      img.data[i * 4 + 3] = plate.cloud[i]!;
    }
    lctx.putImageData(img, 0, 0);
    bctx.drawImage(layer, 0, -PLATE / 8, PLATE, PLATE / 2);
  }
  surface.update();
  const mapOf = (name: string, w: number, h: number, fill: (px: Uint8ClampedArray) => void): B.DynamicTexture => {
    const tex = new B.DynamicTexture(`${name}-${w0.key}`, { width: w, height: h }, scene, true);
    tex.wrapU = B.Texture.WRAP_ADDRESSMODE;
    const c2 = tex.getContext() as unknown as CanvasRenderingContext2D, img = c2.createImageData(w, h);
    fill(img.data);
    c2.putImageData(img, 0, 0);
    tex.update();
    return tex;
  };
  const detailTex = plate.detail ? mapOf("detail", PLATE, PLATE / 2, (px) => px.set(plate.detail!)) : null;
  const veil = plate.cloud || plate.lights ? mapOf("veil", CLOUDS, CLOUDS / 2, (px) => {
    for (let i = 0; i < CLOUDS * (CLOUDS / 2); i++) {
      px[i * 4] = plate.cloud ? plate.cloud[i]! : 0;
      px[i * 4 + 1] = plate.lights ? plate.lights[i]! : 0;
      px[i * 4 + 3] = 255;
    }
  }) : null;
  surface.onDisposeObservable.add(() => { detailTex?.dispose(); veil?.dispose(); });
  // The ground round the port: the average colour of the land (not the sea)
  // between the tropics, sampled coarsely; the whole surface where there is no land.
  const all = bctx.getImageData(0, 0, PLATE, PLATE / 4).data;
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
  // The air from space: a faint trace, a breathable blue, or the deep haze of something denser.
  const air = atm === 0 ? { amount: 0, depth: 0 } : atm <= 3 ? { amount: 0.35, depth: 0.018 } : atm <= 9 ? { amount: 1, depth: 0.035 }
    : atm <= 12 ? { amount: 1.05, depth: 0.045 } : { amount: 1.2, depth: 0.05 };
  return {
    detail: detailTex, veil, cloudy: plate.cloud ? 1 : 0, lit: plate.lights ? 1 : 0, air, giant: null,
    surface, scale: Math.max(0.35, Math.min(1.25, km / 12800)), rim, belt,
    primary: system.stars.primary, rotationHours: detail.rotationHours, sky: skyOf(system, w, detail.rotationHours), diameterKm: km,
    atmosphere: atm, ground, port: plate.port, portClass: w.uwp![0] ?? "X", population: profile?.population ?? 0,
    portSeed: portSeedOf(w.seed), tl: profile?.tech ?? 8,
  };
}

/**
 * The look for a landing in the wilds (Wild Refuel): the world's own look, from space and for the sky,
 * with the ground at the water's edge or out on a frozen sea (portground.ts) in place of the port's,
 * and no port or town on it. The ground is worked out in the surface worker, or here if there is none.
 */
export async function wildLookOf(system: StarSystem, w: Body, base: WorldLook, site: "shore" | "ice" | "spot", spot?: [number, number, number], town?: { people: number; km: number }, corsair = false): Promise<WorldLook> {
  const wild = { ...base, port: null, portClass: corsair ? "C" : "X", population: 0, ...(town ? { town } : {}), ...(corsair ? { corsair: true } : {}) };
  if (!w.seed || !w.uwp || base.belt) return wild;
  const settings = worldSettings(system, w.orbit.index);
  const here = () => portGround(w.seed!, w.uwp!, w.name, settings, undefined, site, spot);
  const wk = platesOffThread();
  let ground: PortGround | null;
  if (!wk) ground = here();
  else {
    const job: PlateJob = { id: ++plateJobs, seed: w.seed, uwp: w.uwp, name: w.name, settings, width: 0, clouds: 0, wild: site, ...(spot ? { spot } : {}) };
    try {
      ground = (await new Promise<PlateDone>((done, failed) => { waiting.set(job.id, { done, failed }); wk.postMessage(job); })).port ?? null;
    } catch (err) {
      console.warn(`[bridge] ${w.name}'s ${site} ground: ${err instanceof Error ? err.message : String(err)}; working it out on the main thread`);
      ground = here();
    }
  }
  return { ...wild, port: ground };
}

/**
 * A gas giant: stirred bands in colours from its name, Jupiter-like if large, Neptune-like if small (giantplate.ts),
 * painted by the surface worker, or here if there is none. Two in five have rings: a strip of their colour and how
 * much each part of them hides, from the giant outwards.
 */
async function giantLook(scene: B.Scene, system: StarSystem, g: Body): Promise<WorldLook> {
  const c = g.orbit.content;
  const large = c.kind === "giant" && c.large;
  const w = 2048, h = 1024;
  const tex = new B.DynamicTexture(`giant-${g.key}`, { width: w, height: h }, scene, true);
  tex.wrapU = B.Texture.WRAP_ADDRESSMODE;
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const wk = platesOffThread(), t0 = performance.now();
  let face: Uint8ClampedArray<ArrayBuffer> | null = null;
  if (wk) {
    const job: PlateJob = { id: ++plateJobs, seed: "", uwp: "", name: g.name, settings: { orbitAu: 0, luminosity: 0 }, width: w, clouds: 0, giant: { large }, cache: KEEP_PLATES };
    try {
      const d = await new Promise<PlateDone>((done, failed) => { waiting.set(job.id, { done, failed }); wk.postMessage(job); });
      if (d.colour) face = new Uint8ClampedArray(d.colour);
    } catch (err) {
      console.warn(`[bridge] ${g.name}'s face: ${err instanceof Error ? err.message : String(err)}; painting it on the main thread`);
    }
  }
  face ??= giantPlate(g.name, large, w, h);
  if (import.meta.env.DEV) console.log(`[bridge] ${g.name}'s face painted in ${(performance.now() - t0).toFixed(0)} ms`);
  ctx.putImageData(new ImageData(face, w, h), 0, 0);
  tex.update();
  const x = Math.floor(w * GIANT_COLUMN_U), column = new Uint8ClampedArray(h * 4);
  for (let y = 0; y < h; y++) column.set(face.subarray((y * w + x) * 4, (y * w + x) * 4 + 4), y * 4);
  giantColumn.set(tex, column);
  const ringed = giantRing(g.name);
  let strip: B.DynamicTexture | null = null;
  if (ringed) {
    // Two rows: the rings' colour, and under it how much they hide (as red), each from the inner edge to the outer.
    const n = 512;
    strip = new B.DynamicTexture(`ring-${g.key}`, { width: n, height: 2 }, scene, false, B.Texture.BILINEAR_SAMPLINGMODE);
    strip.wrapU = strip.wrapV = B.Texture.CLAMP_ADDRESSMODE;
    const sctx = strip.getContext() as unknown as CanvasRenderingContext2D, img = sctx.createImageData(n, 2);
    const rr = (k: string) => unit(`${g.name}:ring:${k}`);
    const tint: [number, number, number] = ringed.icy ? [226, 222, 212] : [196, 170, 138];
    // A few gaps, the widest about two thirds of the way out.
    const gaps = [0.62 + rr("g0") * 0.1, 0.2 + rr("g1") * 0.25, 0.85 + rr("g2") * 0.1].map((at, k) => ({ at, wide: k === 0 ? 0.035 : 0.012 + rr(`w${k}`) * 0.012 }));
    for (let i = 0; i < n; i++) {
      const q = (i + 0.5) / n;
      // Ringlets: fine and coarse ripples in how dense it is, thinning to nothing at both edges.
      let dense = 0.55 + 0.25 * Math.sin(q * 61 + rr("p0") * 6) + 0.2 * Math.sin(q * 173 + rr("p1") * 6) + 0.12 * Math.sin(q * 409 + rr("p2") * 6);
      dense *= Math.min(1, q / 0.06) * Math.min(1, (1 - q) / 0.05) * (0.55 + 0.45 * Math.min(1, q / 0.35));
      for (const gp of gaps) dense *= Math.min(1, Math.abs(q - gp.at) / gp.wide) ** 2;
      dense = Math.max(0, Math.min(0.92, dense));
      const shade = 0.82 + 0.18 * Math.sin(q * 23 + rr("p3") * 6);
      img.data[i * 4] = tint[0] * shade; img.data[i * 4 + 1] = tint[1] * shade; img.data[i * 4 + 2] = tint[2] * shade; img.data[i * 4 + 3] = 255;
      const o = (n + i) * 4;
      img.data[o] = dense * 255; img.data[o + 3] = 255;
    }
    sctx.putImageData(img, 0, 0);
    strip.update();
    tex.onDisposeObservable.add(() => strip?.dispose());
  }
  const giant = { phases: giantPhases(g.name), ring: ringed && strip ? { inner: ringed.inner, outer: ringed.outer, strip } : null };
  const km = g.diameterKm || 100000;
  return {
    detail: null, veil: null, cloudy: 0, lit: 0, air: { amount: 0.8, depth: 0.03 }, giant,
    surface: tex, scale: Math.max(0.35, Math.min(2.2, km / 12800)), rim: large ? new B.Color3(0.6, 0.5, 0.35) : new B.Color3(0.35, 0.55, 0.9),
    belt: false, primary: system.stars.primary, rotationHours: 10, sky: skyOf(system, g, 10), diameterKm: km,
    atmosphere: 15, ground: new B.Color3(0.5, 0.45, 0.4), port: null, portClass: "X", population: 0, portSeed: 0, tl: 0,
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
