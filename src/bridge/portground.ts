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
 *
 * Landed in the wilds instead (Wild Refuel, Location.site), the same ground is built
 * round another spot:
 * - "shore": a stretch of coast well away from the starport, at low or middling
 *   latitude, picked from the seed; the ship sets down on the first dry, gentle ground
 *   a few hundred metres from the water, facing it.
 * - "ice": out on the frozen sea, well away from the port and from any coast; the sea
 *   is drawn as flat ice at sea level, with any land in view rising from it, and the
 *   ship faces the nearest land, else north.
 *
 * Or at a spot picked on the Planet map ("spot", the user's design of 23 November 2026): the ground just there,
 * afloat if it is open sea, on the ice if the sea there is frozen. spotTerrain reads the ground at such a spot, for
 * the pilot's check (landing.ts).
 */
import { planetDetail } from "@planethex/gen/detail";
import { newPlanet } from "@planethex/planet";
import { buildSurface, shaderFor, type Surface } from "@planethex/surface";
import { openHeightField } from "@planethex/gen/field";
import { starportSite } from "@planethex/gen/site";
import { locate } from "@planethex/grid/icosahedron";
import { isIced } from "@planethex/gen/ice";
import { parseRgb } from "@planethex/ui/colour";
import type { Grid } from "@planethex/grid/grid";
import type { IceCaps } from "@planethex/gen/ice";
import type { SpotTerrain } from "../shared/landing";
export type { SpotTerrain };

type V3 = [number, number, number];

/** Where the ship is down: at the starport, at the water's edge in the wilds, out on a frozen sea, or at a spot picked on the map. */
export type GroundSite = "port" | "shore" | "ice" | "spot";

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
  /** Where on the world it is, radians: latitude, and longitude from PlanetHex's zero (for the sun in its sky). */
  lat: number;
  lon: number;
  /** Down in the wilds (not at a port): on the shore, on the ice, afloat (off a coast too rough to land on, or at a spot at sea), or on land at a spot. */
  wild?: "shore" | "ice" | "water" | "land";
}

const SEGMENTS = 128;
/** The first ring's distance, km; each ring this much further out than the last. */
const NEAR_KM = 0.04, RING_GROWTH = 1.108;
/**
 * How high (km) a landing comes down from on the ground's own view, the world from space handing over to it there
 * (outside.ts): 100 km, or lower on a small world so the horizon dips no more than 10 degrees (the same as from
 * 100 km over a size-8 world), so the place she is landing at is always well inside it.
 */
export const handoverKm = (radiusKm: number): number => Math.min(100, radiusKm * 0.0156);
/**
 * How far out the ground runs, km: past the horizon seen from the handover height, so she comes down onto the
 * world's own ground all the way from there (at least the 60 km it always ran to; at most most of a quarter of the way
 * round a small world).
 */
const farKmOf = (radiusKm: number): number =>
  Math.max(60, Math.min(1.15 * Math.sqrt(2 * radiusKm * handoverKm(radiusKm)), 0.45 * Math.PI * radiusKm));
/** Lattice steps per face edge are held to these. */
const MIN_SIZE = 256, MAX_SIZE = 2 ** 18;
/** An icosahedron face's edge, as an angle on the unit sphere. */
const EDGE_RAD = 1.1071;

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A number from 0 to 1 from a string, the same every time. */
function unitOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

/** How far from the port a wild landing should be, as the cosine of the arc between them: 20 degrees. */
const FAR_FROM_PORT = Math.cos((20 * Math.PI) / 180);
/** Dry enough to set down on at the shore: about 5 m above the sea on a size-8 world. */
const SHORE_DRY = 0.00025;
/** How rough is too rough to set down on: metres of rise over 100 m, north and east together. */
const ROUGH_M = 20;
/**
 * How high above the water is too high for "the shore": metres. Higher, the next stretch of coast is tried, and this
 * one kept only if none is lower (New Ramma's first came out on a bluff 59 m up, the sea hidden below the window).
 */
const SHORE_HIGH_M = 20;

/**
 * The grid cell to land in the wilds: coastal land for "shore", open sea for "ice". Well away from
 * the port (20 degrees of arc, else as far as there is), the shore at low or middling latitude, the
 * ice on the frozen sea and well out from any coast; one of those picked from the seed.
 */
function wildCell(grid: Grid, heights: Float64Array, sea: number, caps: IceCaps | null, portCell: number, kind: "shore" | "ice", seed: string): number[] | null {
  const cells = grid.cells;
  const land = (id: number) => heights[id]! > sea;
  const portAt = cells[portCell]!.centre as V3;
  const nearness = (id: number) => dot(cells[id]!.centre as V3, portAt);
  const far = (id: number) => nearness(id) < FAR_FROM_PORT;
  const lat = (id: number) => Math.abs(cells[id]!.centre[1]);
  /** The list held to those passing, unless none pass. */
  const narrow = (list: number[], ok: (id: number) => boolean) => { const kept = list.filter(ok); return kept.length ? kept : list; };
  let list: number[] = [];
  if (kind === "shore") {
    for (const c of cells) if (land(c.id) && c.neighbours.some((n) => !land(n))) list.push(c.id);
    if (!list.length) return null;
    // Within 30 degrees of the equator if there is coast there far enough from the port, else 50, else anywhere.
    const away = list.filter(far);
    if (away.length) {
      list = away;
      for (const top of [0.5, 0.766]) { const sub = list.filter((id) => lat(id) < top); if (sub.length) { list = sub; break; } }
    } else list = narrow(list, (id) => lat(id) < 0.766);
  } else {
    // How many cells out from land each sea cell is (-1: no land anywhere).
    const out = new Int32Array(cells.length).fill(-1);
    let front: number[] = [];
    for (const c of cells) if (land(c.id)) { out[c.id] = 0; front.push(c.id); }
    while (front.length) {
      const next: number[] = [];
      for (const id of front) for (const n of cells[id]!.neighbours) if (out[n] === -1) { out[n] = out[id]! + 1; next.push(n); }
      front = next;
    }
    for (const c of cells) if (!land(c.id)) list.push(c.id);
    if (!list.length) return null;
    // On the frozen part of the sea if the caps hold any, then well out from the coast, then far from the port.
    list = narrow(list, (id) => isIced(caps, cells[id]!.centre[1]));
    const most = Math.max(0, ...list.map((id) => (out[id] === -1 ? 99 : out[id]!)));
    list = narrow(list, (id) => out[id] === -1 || out[id]! >= Math.min(2, most));
    list = narrow(list, far);
  }
  // Nothing far enough: the farthest there are, farthest first.
  if (!list.some(far)) return [...list].sort((a, b) => nearness(a) - nearness(b));
  // Else in an order of the seed's: the first is the place, the rest to try if it won't do (the coarse grid's
  // coast can be hundreds of km from the real water).
  const start = Math.min(list.length - 1, Math.floor(unitOf(`${seed}:${kind}`) * list.length));
  return [...list.slice(start), ...list.slice(0, start)];
}

/** A world's ground as portGround and spotTerrain read it: its surface, its heights at any point, and how to walk over it. */
function groundField(seed: string, uwp: string, name: string, settings: { orbitAu: number; luminosity: number }, surfaceIn?: Surface) {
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

  /** The nearest of the first points on 36 bearings from `c` that pass `test`, every `stepKm` out to `maxKm`, or null. */
  const seek = (c: V3, test: (h: number) => boolean, n: number, stepKm: number, maxKm: number) => {
    let nearest: { km: number; bearing: number } | null = null;
    for (let b = 0; b < 36; b++) {
      const bearing = (b / 36) * Math.PI * 2;
      for (let km = stepKm; km <= maxKm && (!nearest || km < nearest.km); km += stepKm) {
        if (test(heightAt(along(c, km, bearing), n))) { nearest = { km, bearing }; break; }
      }
    }
    return nearest;
  };
  /** The bearing from `c` to `q`, radians clockwise from north. */
  const bearingTo = (c: V3, q: V3) => { const { east, north } = frame(c); return Math.atan2(dot(q, east), dot(q, north)); };
  return { surface, site, radiusKm, shade, sea, metres, heightAt, latticeFor, along, seek, bearingTo };
}

/** The ground at a spot (a direction from the world's centre), for a landing there (landing.ts SpotTerrain). */
export function spotTerrain(seed: string, uwp: string, name: string, settings: { orbitAu: number; luminosity: number }, dir: V3, surfaceIn?: Surface): SpotTerrain | null {
  const f = groundField(seed, uwp, name, settings, surfaceIn);
  if (!f) return null;
  const { sea, metres, heightAt, latticeFor, along, surface } = f;
  const p = norm(dir), fine = latticeFor(0.05), h = heightAt(p, fine);
  const water = sea > 0 && h <= sea, iced = water && isIced(surface.caps, p[1]);
  const ground = (q: V3) => Math.max(sea, heightAt(q, fine));
  const rise = water ? 0 : (Math.abs(ground(along(p, 0.1, 0)) - h) + Math.abs(ground(along(p, 0.1, Math.PI / 2)) - h)) * metres;
  return { water, iced, aboveM: Math.max(0, (h - sea) * metres), riseM: rise };
}

export function portGround(seed: string, uwp: string, name: string, settings: { orbitAu: number; luminosity: number }, surfaceIn?: Surface, where: GroundSite = "port", spot?: V3): PortGround | null {
  const field = groundField(seed, uwp, name, settings, surfaceIn);
  if (!field) return null;
  const { surface, site, radiusKm, shade, sea, metres, heightAt, latticeFor, along, seek, bearingTo } = field;

  let centre = surface.grid.cells[site.cell]!.centre as V3;
  // Landed in the wilds: the spot is settled here, and the port's own search below is skipped.
  let placed = false, afloat = false, frozenSpot = false;
  // At a spot picked on the map: just there. Open sea, afloat; frozen sea, on the ice.
  if (where === "spot" && spot) {
    centre = norm(spot);
    placed = true;
    if (sea > 0 && heightAt(centre, latticeFor(0.05)) <= sea) { if (isIced(surface.caps, centre[1])) frozenSpot = true; else afloat = true; }
  }
  const wilds = where === "port" || where === "spot" ? [] : wildCell(surface.grid, surface.heights, sea, surface.caps, site.cell, where, seed) ?? [];
  const wild = wilds[0] ?? null;
  if (wild !== null) centre = surface.grid.cells[wild]!.centre as V3;
  if (where === "shore" && wild !== null && sea > 0) {
    // A few of the candidate stretches of coast in turn, and last the port's own, until one has real water near it.
    const tries = [...wilds.slice(0, 12), site.cell].map((id) => surface.grid.cells[id]!.centre as V3);
    // The lowest gentle spot of the coasts tried, if none is low enough; and the first place afloat off a rough one.
    let fallback: { p: V3; above: number } | null = null, floatAt: V3 | null = null;
    for (const start of tries) {
    if (placed) break;
    centre = start;
    // The grid's coast is hundreds of km coarse: find the real water's edge near it.
    const n = latticeFor(4), fine = latticeFor(0.05);
    if (heightAt(centre, latticeFor(2)) <= sea) {
      const dry = seek(centre, (h) => h > sea, n, 4, 400);
      if (dry) centre = along(centre, dry.km, dry.bearing);
    }
    const wet = seek(centre, (h) => h <= sea, n, 4, 400);
    if (wet) {
      // Back from the water to the first dry ground: the water's edge on that bearing.
      let km = wet.km;
      while (km > 0 && heightAt(along(centre, km, wet.bearing), fine) <= sea) km -= 0.05;
      km = Math.max(0, km);
      const shore = along(centre, km, wet.bearing);
      const seaward = bearingTo(shore, along(centre, km + 0.1, wet.bearing));
      // A little way along the coast each way, the water's edge again on the same bearing, and a few
      // hundred metres in from it: the flattest dry ground of those, nearest the first.
      const ground = (q: V3) => Math.max(sea, heightAt(q, fine));
      let best: { p: V3; score: number; rise: number; above: number } | null = null;
      for (const off of [0, -0.6, 0.6, -1.2, 1.2, -1.8, 1.8]) {
        const p = off ? along(shore, Math.abs(off), seaward + (off > 0 ? Math.PI / 2 : -Math.PI / 2)) : shore;
        let edge: V3 | null = null;
        if (heightAt(p, fine) <= sea) {
          for (let d = 0.05; d <= 2 && !edge; d += 0.05) { const q = along(p, d, seaward + Math.PI); if (heightAt(q, fine) > sea) edge = q; }
        } else {
          for (let d = 0.05; d <= 2 && !edge; d += 0.05) if (heightAt(along(p, d, seaward), fine) <= sea) edge = along(p, d - 0.05, seaward);
        }
        if (!edge) continue;
        for (const d of [0.3, 0.2, 0.4, 0.15, 0.1]) {
          const q = along(edge, d, seaward + Math.PI);
          const h = heightAt(q, fine);
          if (h <= sea + SHORE_DRY) continue;
          // The rise over 100 m north and east, m: 5 m of it counts as much as 10 km along the coast; and so does
          // standing 5 m higher above the water.
          const rise = (Math.abs(ground(along(q, 0.1, 0)) - h) + Math.abs(ground(along(q, 0.1, Math.PI / 2)) - h)) * metres;
          const above = (h - sea) * metres;
          const score = Math.abs(off) * 0.5 + Math.abs(d - 0.3) * 2 + rise / 5 + above / 5;
          if (!best || score < best.score) best = { p: q, score, rise, above };
        }
      }
      // Gentle enough (less than about 20 m of rise over 100 m, north and east together: a 1 in 10 slope) and low by
      // the water: down on the shore. Gentle but high: kept in case no coast does better. A rough coast (cliffs,
      // rocks, no flat ground at the water's edge): the water a few hundred metres off it, in case no coast will do.
      if (best && best.rise <= ROUGH_M && best.above <= SHORE_HIGH_M) { centre = best.p; placed = true; }
      else if (best && best.rise <= ROUGH_M) { if (!fallback || best.above < fallback.above) fallback = { p: best.p, above: best.above }; }
      else if (!floatAt) {
        for (const d of [0.25, 0.4, 0.6, 1]) {
          const q = along(shore, d, seaward);
          if (heightAt(q, fine) <= sea - 0.0002) { floatAt = q; break; }
        }
      }
    }
    }
    if (!placed && fallback) { centre = fallback.p; placed = true; }
    else if (!placed && floatAt) { centre = floatAt; placed = true; afloat = true; }
    if (!placed) centre = surface.grid.cells[site.cell]!.centre as V3;
  } else if (where === "ice" && wild !== null) {
    // Out on the ice: the nearest spot that is under the sea, and all round it for a km.
    const n = latticeFor(0.25);
    const open = (p: V3) => heightAt(p, n) <= sea && [0, 1, 2, 3, 4, 5, 6, 7].every((k) => heightAt(along(p, 1, (k / 8) * Math.PI * 2), n) <= sea);
    search: for (let r = 0; r <= 30; r++) {
      for (let k = 0; k < (r ? 24 : 1); k++) {
        const p = r ? along(centre, r, (k / 24) * Math.PI * 2) : centre;
        if (open(p)) { centre = p; break search; }
      }
    }
    placed = true;
  }
  // PlanetHex's site is coastal on its coarse grid, whose cells are hundreds of km across: find the
  // real shore near it (the nearest sea within 400 km) and come to the port a few km inland of it.
  if (!placed && sea > 0 && heightAt(centre, latticeFor(2)) > sea) {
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
  if (!placed) {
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

  // Rings: geometric from 40 m out past the horizon seen from the handover height.
  const farKm = farKmOf(radiusKm);
  const RINGS = Math.ceil(1 + Math.log(farKm / NEAR_KM) / Math.log(RING_GROWTH));
  const radiiKm = new Float32Array(RINGS + 1);
  const growth = Math.pow(farKm / NEAR_KM, 1 / (RINGS - 1));
  for (let k = 1; k <= RINGS; k++) radiiKm[k] = NEAR_KM * Math.pow(growth, k - 1);
  const count = 1 + RINGS * SEGMENTS;
  const raw = new Float32Array(count), colour = new Uint8Array(count * 3);
  const iced = (y: number) => isIced(surface.caps, y);
  const cache = new Map<number, readonly [number, number, number]>();
  // Landed on the ice, the sea is frozen wherever it lies, whatever the caps say.
  const frozen = where === "ice" || frozenSpot;
  const put = (idx: number, p: V3, h: number) => {
    raw[idx] = h;
    const ice = iced(p[1]) || (frozen && h <= sea);
    const key = Math.round(h * 2048) * 4 + (ice ? 1 : 0) + Math.round(Math.abs(p[1]) * 2) * 8192;
    let rgb = cache.get(key);
    if (!rgb) { rgb = parseRgb(shade(h, p[1], ice)); cache.set(key, rgb); }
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

  // Metres above the port's ground; the sea where the ground is below it. At the shore the ship stands
  // a few metres above the water; on the ice the frozen sea is flat at sea level, under the ship.
  // Afloat, the ship rides on the sea itself.
  const base = afloat ? sea : frozen ? Math.max(raw[0]!, sea) : Math.max(raw[0]!, sea + (where === "shore" ? SHORE_DRY : 0.001));
  const heightM = new Float32Array(count);
  let seaNear = false;
  for (let i = 0; i < count; i++) {
    heightM[i] = ((frozen ? Math.max(sea, raw[i]!) : raw[i]!) - base) * metres;
    if (raw[i]! <= sea && !frozen) seaNear = true;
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
  if (frozen) {
    // On the ice: towards the nearest land in view, else north.
    let nearLand = Infinity, landS = -1;
    for (let s = 0; s < SEGMENTS; s++) {
      for (let k = 1; k <= RINGS && radiiKm[k]! < nearLand; k++) {
        if (raw[1 + (k - 1) * SEGMENTS + s]! > sea) { nearLand = radiiKm[k]!; landS = s; break; }
      }
    }
    faceBearing = landS >= 0 ? (landS / SEGMENTS) * Math.PI * 2 : 0;
  }
  return {
    rings: RINGS, segments: SEGMENTS, radiiKm, heightM, colour,
    seaM: seaNear ? (sea - base) * metres : null, seaColour: [seaRgb[0], seaRgb[1], seaRgb[2]],
    faceBearing, radiusKm, lat: Math.asin(Math.max(-1, Math.min(1, centre[1]))), lon: Math.atan2(centre[2], centre[0]),
    ...(where === "port" ? {} : { wild: afloat ? "water" as const : frozen ? "ice" as const : where === "spot" ? "land" as const : where }),
  };
}
