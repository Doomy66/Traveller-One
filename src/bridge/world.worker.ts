/**
 * Draws a world's surface off the main thread. PlanetHex makes the world from its
 * seed and profile and its colours are worked out pixel by pixel: about three
 * seconds a world at 1024 px, which on the bridge's own thread froze the picture
 * for up to a second at a time, world after world, for the first minutes in every
 * system (the worlds are drawn ahead, main.ts). Here it holds nothing up.
 *
 * The pixels are those of PlanetHex's own plate (io/export/plate.ts, renderPlates):
 * the loop below is that one, less the height plate and the PNGs the bridge never
 * used. PlanetHex's cannot run here as it is (it encodes through a canvas on the
 * page), so if its plate changes this must follow; world.ts checks one against the
 * other when developing with VITE_CHECK_PLATE=1.
 */
import { planetDetail } from "@planethex/gen/detail";
import { newPlanet } from "@planethex/planet";
import { buildSurface, shaderFor } from "@planethex/surface";
import { cloudAt } from "@planethex/gen/cloud";
import { locate } from "@planethex/grid/icosahedron";
import { isIced } from "@planethex/gen/ice";
import { parseRgb } from "@planethex/ui/colour";
import { portGround, type PortGround } from "./portground";

export interface PlateJob {
  id: number;
  seed: string;
  uwp: string;
  name: string;
  settings: { orbitAu: number; luminosity: number };
  /** The surface's width in pixels (its height is half), and the cloud layer's. */
  width: number;
  clouds: number;
  /** The ground round its starport too, for the landed view (portground.ts): the main world only. */
  port?: boolean;
  /**
   * Only the ground for a landing in the wilds (portground.ts: at the water's edge, or out on a frozen
   * sea), into `port`, and no surface: asked for when the ship sets down there, the world's surface
   * having been drawn already.
   */
  wild?: "shore" | "ice";
}

export interface PlateDone {
  id: number;
  /** RGBA, width x width/2. */
  colour?: ArrayBuffer;
  /** The cloud layer's alpha, clouds x clouds/2, or none for a world without cloud. */
  cloud?: ArrayBuffer | null;
  diameterKm?: number | null;
  rotationHours?: number;
  port?: PortGround | null;
  ms?: number;
  error?: string;
}

/** The lattice PlanetHex's plate reads heights from (plate.ts, SAMPLE_SIZE). */
const SAMPLE_SIZE = 128;
const FACE_POINTS = ((SAMPLE_SIZE + 1) * (SAMPLE_SIZE + 2)) / 2;
const at = (i: number, j: number): number => (i * (i + 1)) / 2 + j;
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

function draw(job: PlateJob): PlateDone {
  const t0 = performance.now();
  const detail = planetDetail(job.seed, job.uwp, job.settings);
  const planet = Object.assign(newPlanet(job.seed), { name: job.name, uwp: job.uwp }, job.settings);
  const surface = buildSurface(planet, detail, 12);
  const shade = shaderFor(surface, "orbital");

  const table = new Float64Array(20 * FACE_POINTS);
  for (let face = 0; face < 20; face++) {
    const base = face * FACE_POINTS;
    for (let i = 0; i <= SAMPLE_SIZE; i++) for (let j = 0; j <= i; j++) table[base + at(i, j)] = surface.field.sample(face, i, j, SAMPLE_SIZE);
  }

  const width = job.width, height = Math.round(width / 2);
  const colour = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  for (let y = 0; y < height; y++) {
    const lat = (0.5 - (y + 0.5) / height) * Math.PI;
    const cosLat = Math.cos(lat), sinLat = Math.sin(lat);
    const iced = isIced(surface.caps, sinLat);
    // A row is one latitude, and has far fewer heights than pixels: each colour is worked out once.
    const cache = new Map<number, readonly [number, number, number]>();
    for (let x = 0; x < width; x++) {
      const lon = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
      const found = locate([cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon)], SAMPLE_SIZE);
      const i0 = Math.min(SAMPLE_SIZE - 1, Math.max(0, Math.floor(found.i)));
      const j0 = Math.min(i0, Math.max(0, Math.floor(found.j)));
      const u = clamp01(found.i - i0), v = clamp01(found.j - j0);
      const base = found.face * FACE_POINTS;
      const corner = (i: number, j: number) => table[base + at(i, j)]!;
      let h = v > u
        ? (1 - v) * corner(i0, j0) + (v - u) * corner(i0, j0 + 1) + u * corner(i0 + 1, j0 + 1)
        : (1 - u) * corner(i0, j0) + (u - v) * corner(i0 + 1, j0) + v * corner(i0 + 1, j0 + 1);
      h = h < 0 ? 0 : h > 1 ? 1 : h;
      const key = Math.round(h * 4096);
      let rgb = cache.get(key);
      if (!rgb) { rgb = parseRgb(shade(h, sinLat, iced)); cache.set(key, rgb); }
      const p = (y * width + x) * 4;
      colour[p] = rgb[0];
      colour[p + 1] = rgb[1];
      colour[p + 2] = rgb[2];
      colour[p + 3] = 255;
    }
  }

  // Cloud cover from PlanetHex's cloud model, as world.ts samples it.
  let cloud: Uint8ClampedArray<ArrayBuffer> | null = null;
  if (surface.clouds.cover > 0.01) {
    const cw = job.clouds, ch = cw / 2;
    cloud = new Uint8ClampedArray(new ArrayBuffer(cw * ch));
    for (let y = 0; y < ch; y++) {
      const lat = (0.5 - (y + 0.5) / ch) * Math.PI;
      const cl = Math.cos(lat), sl = Math.sin(lat);
      for (let x = 0; x < cw; x++) {
        const lon = ((x + 0.5) / cw - 0.5) * 2 * Math.PI;
        const c = cloudAt(surface.clouds, [cl * Math.cos(lon), sl, cl * Math.sin(lon)]);
        cloud[y * cw + x] = Math.round(Math.max(0, Math.min(1, c)) * 220);
      }
    }
  }
  const port = job.port ? portGround(job.seed, job.uwp, job.name, job.settings, surface) : null;
  return {
    id: job.id, colour: colour.buffer, cloud: cloud ? cloud.buffer : null,
    diameterKm: detail.diameterKm, rotationHours: detail.rotationHours, port, ms: performance.now() - t0,
  };
}

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<PlateJob>) => void) | null;
  postMessage(message: PlateDone, transfer: Transferable[]): void;
};
scope.onmessage = (e) => {
  try {
    const job = e.data;
    if (job.wild) {
      // Only the ground for a wild landing.
      const t0 = performance.now();
      const g = portGround(job.seed, job.uwp, job.name, job.settings, undefined, job.wild);
      scope.postMessage({ id: job.id, port: g, ms: performance.now() - t0 }, g ? [g.radiiKm.buffer, g.heightM.buffer, g.colour.buffer] : []);
      return;
    }
    const done = draw(job);
    const p = done.port;
    scope.postMessage(done, [done.colour!, ...(done.cloud ? [done.cloud] : []), ...(p ? [p.radiiKm.buffer, p.heightM.buffer, p.colour.buffer] : [])]);
  } catch (err) {
    scope.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) }, []);
  }
};
