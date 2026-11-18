/**
 * The ground round a world's starport, for the landed view, from PlanetHex's own
 * world: the same heights, coast and colours as the globe and the map, sampled far
 * finer than either. Run in the surface worker (world.worker.ts), beside the plate.
 *
 * - Where: PlanetHex's starport site (gen/site.ts, Spec 6.5.8: coastal land near the
 *   equator), then the nearest dry, gentle ground to that point, finely sampled.
 * - The heights: PlanetHex's open height field (gen/field.ts openHeightField), the
 *   same recurrence the built field and its local view use, walked as deep as the
 *   ground needs (a lattice step of about 25 m by the port, coarser further out),
 *   with the crater layer added.
 * - The patch: rings round the port, close together by it and further apart out to
 *   the horizon (60 km), so near ground is fine and far ground cheap.
 * - Colours: PlanetHex's own shader for the orbital view, height by height.
 * - Metres: PlanetHex keeps heights as a fraction with no scale. Here the sea to the
 *   highest ground is about 9 km on a size-8 world, more on smaller worlds (a
 *   house rule, chosen to look right).
 * - Which way the ship faces: towards the sea if there is sea near, else towards the
 *   highest ground in view.
 */
import { planetDetail } from "@planethex/gen/detail";
import { newPlanet } from "@planethex/planet";
import { buildSurface, shaderFor, type Surface } from "@planethex/surface";
import { openHeightField } from "@planethex/gen/field";
import { starportSite } from "@planethex/gen/site";
import { locate } from "@planethex/grid/icosahedron";
import { isIced } from "@planethex/gen/ice";
import { parseRgb } from "@planethex/ui/colour";

type V3 = [number, number, number];

/** The ground, ring by ring: everything in plain arrays, to pass from the worker. */
export interface PortGround {
  rings: number;
  segments: number;
  /** Each ring's distance from the port, km (ring 0 is the port itself). */
  radiiKm: Float32Array;
  /** Height above the port's ground, m, for each point (ring by ring, segment by segment). */
  heightM: Float32Array;
  /** RGB, 0-255, for each point. */
  colour: Uint8Array;
  /** The sea's height above the port's ground, m, or null for no sea in view. */
  seaM: number | null;
  /** The sea's colour, RGB 0-255. */
  seaColour: [number, number, number];
  /** Bearing the ship faces, radians clockwise from north; segment 0 is north. */
  faceBearing: number;
  /** The world's radius, km, for the ground's curve. */
  radiusKm: number;
}

const RINGS = 72, SEGMENTS = 128;
/** The first ring's distance, km, and the last's. */
const NEAR_KM = 0.04, FAR_KM = 60;
/** Lattice steps per face edge are held to these. */
const MIN_SIZE = 256, MAX_SIZE = 2 ** 18;
/** An icosahedron face's edge, as an angle on the unit sphere. */
const EDGE_RAD = 1.1071;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function portGround(seed: string, uwp: string, name: string, settings: { orbitAu: number; luminosity: number }, surfaceIn?: Surface): PortGround | null {
  const detail = planetDetail(seed, uwp, settings);
  const size = parseInt(uwp[1] ?? "8", 16);
  if (!size) return null; // a planetoid belt: no surface of its own (PlanetHex draws none)
  const planet = Object.assign(newPlanet(seed), { name, uwp }, settings);
  const surface = surfaceIn ?? buildSurface(planet, detail, 12);
  const site = starportSite(surface.grid, surface.heights, surface.seaLevel);
  if (!site) return null;
  const radiusKm = (detail.diameterKm ?? size * 1600) / 2;
  const open = openHeightField(seed, surface.options);
  const craters = surface.craters;
  const shade = shaderFor(surface, "orbital");
  const sea = surface.seaLevel;
  // A fixed scale, so a water world's islands aren't stretched into spires: ground at 1.0 over a sea at
  // 0.55 stands 9 km high on a size-8 world, more on smaller worlds.
  const metres = 20_000 * Math.max(0.8, Math.min(2.5, 8 / size));

  /** Height (PlanetHex's 0-1) at a direction, on a lattice of `n` steps a face edge, between its three nearest points. */
  const heightAt = (p: V3, n: number): number => {
    const f = locate(p, n);
    const i0 = Math.max(0, Math.min(n - 1, Math.floor(f.i)));
    const j0 = Math.max(0, Math.min(i0, Math.floor(f.j)));
    const u = Math.max(0, Math.min(1, f.i - i0)), v = Math.max(0, Math.min(1, f.j - j0));
    const h = (i: number, j: number) => open.heightAt(f.face, n, i, Math.min(i, j)) + craters.offsetAt(f.face, n, i, Math.min(i, j));
    const v0 = v > u
      ? (1 - v) * h(i0, j0) + (v - u) * h(i0, j0 + 1) + u * h(i0 + 1, j0 + 1)
      : (1 - u) * h(i0, j0) + (u - v) * h(i0 + 1, j0) + v * h(i0 + 1, j0 + 1);
    return Math.max(0, Math.min(1, v0));
  };
  /** A lattice fine enough for ground `stepKm` apart: a power of two. */
  const latticeFor = (stepKm: number) => {
    const want = (EDGE_RAD * radiusKm) / Math.max(0.001, stepKm);
    let n = MIN_SIZE;
    while (n < want && n < MAX_SIZE) n *= 2;
    return n;
  };
  const frame = (c: V3) => {
    const east0 = cross([0, 1, 0], c);
    const east = Math.hypot(...east0) < 1e-6 ? ([1, 0, 0] as V3) : norm(east0);
    return { east, north: norm(cross(c, east)) };
  };
  /** The direction `km` from `c` on a bearing (radians clockwise from north). */
  const along = (c: V3, km: number, bearing: number): V3 => {
    const { east, north } = frame(c);
    const a = km / radiusKm;
    return norm(add(mul(c, Math.cos(a)), mul(add(mul(north, Math.cos(bearing)), mul(east, Math.sin(bearing))), Math.sin(a))));
  };

  // PlanetHex's site is coastal on its coarse grid, whose cells are hundreds of km across: find the
  // real shore near it (the nearest sea within 400 km) and come to the port a few km inland of it.
  let centre = surface.grid.cells[site.cell]!.centre as V3;
  if (sea > 0 && heightAt(centre, latticeFor(2)) > sea) {
    const n = latticeFor(4);
    let nearest: { km: number; bearing: number } | null = null;
    for (let b = 0; b < 36; b++) {
      const bearing = (b / 36) * Math.PI * 2;
      for (let km = 4; km <= 400 && (!nearest || km < nearest.km); km += 4) {
        if (heightAt(along(centre, km, bearing), n) <= sea) { nearest = { km, bearing }; break; }
      }
    }
    if (nearest) {
      // Walk back from the water to the first dry ground a little way in.
      const n2 = latticeFor(0.25);
      let km = nearest.km;
      while (km > 0 && heightAt(along(centre, km, nearest.bearing), n2) <= sea + 0.0005) km -= 0.25;
      centre = along(centre, Math.max(0, km - 2.5), nearest.bearing);
    }
  }
  // The port itself: the nearest dry, gentle ground to that, within a few km.
  {
    const n = latticeFor(0.1);
    let best: { p: V3; score: number } | null = null;
    for (let r = 0; r <= 12; r++) {
      for (let k = 0; k < (r ? 24 : 1); k++) {
        const p = r ? along(centre, r * 0.5, (k / 24) * Math.PI * 2) : centre;
        const h = heightAt(p, n);
        if (h <= sea + 0.002) continue;
        const slope = Math.abs(heightAt(along(p, 0.3, 0), n) - h) + Math.abs(heightAt(along(p, 0.3, Math.PI / 2), n) - h);
        const score = r * 0.5 + slope * metres / 20;
        if (!best || score < best.score) best = { p, score };
      }
    }
    if (best) centre = best.p;
  }

  // Rings: geometric from 40 m out to the horizon.
  const radiiKm = new Float32Array(RINGS + 1);
  const growth = Math.pow(FAR_KM / NEAR_KM, 1 / (RINGS - 1));
  for (let k = 1; k <= RINGS; k++) radiiKm[k] = NEAR_KM * Math.pow(growth, k - 1);
  const count = 1 + RINGS * SEGMENTS;
  const raw = new Float32Array(count), colour = new Uint8Array(count * 3);
  const iced = (y: number) => isIced(surface.caps, y);
  const cache = new Map<number, readonly [number, number, number]>();
  const put = (idx: number, p: V3, h: number) => {
    raw[idx] = h;
    const key = Math.round(h * 2048) * 4 + (iced(p[1]) ? 1 : 0) + Math.round(Math.abs(p[1]) * 2) * 8192;
    let rgb = cache.get(key);
    if (!rgb) { rgb = parseRgb(shade(h, p[1], iced(p[1]))); cache.set(key, rgb); }
    colour.set(rgb, idx * 3);
  };
  put(0, centre, heightAt(centre, latticeFor(0.025)));
  for (let k = 1; k <= RINGS; k++) {
    const r = radiiKm[k]!;
    // As fine as the ground between neighbouring points here, never finer than 25 m.
    const n = latticeFor(Math.max(0.025, Math.min((r * 2 * Math.PI) / SEGMENTS, r * (growth - 1))));
    for (let s = 0; s < SEGMENTS; s++) {
      const p = along(centre, r, (s / SEGMENTS) * Math.PI * 2);
      put(1 + (k - 1) * SEGMENTS + s, p, heightAt(p, n));
    }
  }

  // Metres above the port's ground; the sea where the ground is below it.
  const base = Math.max(raw[0]!, sea + 0.001);
  const heightM = new Float32Array(count);
  let seaNear = false;
  for (let i = 0; i < count; i++) {
    heightM[i] = (raw[i]! - base) * metres;
    if (raw[i]! <= sea) seaNear = true;
  }
  const seaRgb = parseRgb(shade(Math.max(0, sea - 0.05), centre[1], false));

  // Which way to face: the nearest sea, else the highest ground within 15 km.
  let faceBearing = 0;
  {
    let bestSea = Infinity, bestHigh = -Infinity, seaS = -1, highS = 0;
    for (let s = 0; s < SEGMENTS; s++) {
      for (let k = 1; k <= RINGS; k++) {
        const r = radiiKm[k]!, v = raw[1 + (k - 1) * SEGMENTS + s]!;
        if (v <= sea && r < bestSea) { bestSea = r; seaS = s; }
        if (r <= 15 && v > bestHigh) { bestHigh = v; highS = s; }
        if (v <= sea) break;
      }
    }
    faceBearing = ((seaS >= 0 && bestSea < 20 ? seaS : highS) / SEGMENTS) * Math.PI * 2;
  }
  return {
    rings: RINGS, segments: SEGMENTS, radiiKm, heightM, colour,
    seaM: seaNear ? (sea - base) * metres : null, seaColour: [seaRgb[0], seaRgb[1], seaRgb[2]],
    faceBearing, radiusKm,
  };
}
