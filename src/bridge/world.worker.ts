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
import { locate, faceWeights, ICO_FACES, ICO_VERTICES } from "@planethex/grid/icosahedron";
import { starportSite } from "@planethex/gen/site";
import { populationShares, settlementCount, settlementNames, settlementSites } from "@planethex/gen/settle";
import { openHeightField, type OpenHeightField } from "@planethex/gen/field";
import { isIced } from "@planethex/gen/ice";
import { parseRgb } from "@planethex/ui/colour";
import { portGround, spotTerrain, type PortGround, type SpotTerrain } from "./portground";
import { netDirection } from "../shared/landing";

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
   * The surface as PlanetHex's segmented map instead (Sensors' Planet tab): the icosahedron's twenty faces unfolded
   * into its zigzag net, `width` pixels across, every pixel sampled from the height field (no hexes), clouds laid on,
   * and outside the net transparent.
   */
  net?: boolean;
  /** With `net`: find its starport (PlanetHex's site, gen/site.ts) and say where it falls on the net. */
  mark?: boolean;
  /**
   * With `net`: find its settlements (PlanetHex gen/settle.ts, as its map places them: one for each point of the
   * population digit, the starport the first of them when `mark` says there is one) and say where they fall on the net.
   */
  places?: boolean;
  /** With `net`: where a hidden corsair base is on it (shared/corsair.ts), into `base`. */
  base?: boolean;
  /**
   * With `net`: the picture's height in pixels (its width is `width`), and the part of the net it shows: net units
   * (a face edge is 1; the net is 5.5 by 3 x 0.866) at its top left corner, and pixels to a net unit. The ground is
   * worked out to the depth those pixels can show, however far in.
   */
  height?: number;
  view?: { x: number; y: number; px: number };
  /** With `net`: how much of the cloud cover to lay over it, 0 to 1 (thinned as the map is zoomed in, to show the ground). */
  cloudOpacity?: number;
  /**
   * Only the ground for a landing in the wilds (portground.ts: at the water's edge, or out on a frozen
   * sea), into `port`, and no surface: asked for when the ship sets down there, the world's surface
   * having been drawn already.
   */
  wild?: "shore" | "ice" | "spot";
  /** With wild "spot": where, a direction from the world's centre. */
  spot?: [number, number, number];
  /**
   * Only the ground at a point of the net (net units), for a landing there (landing.ts): into `terrain`. The world's
   * net kept for its map is used, if it is this world's.
   */
  probe?: [number, number];
}

export interface Place { name: string; people: number; port: boolean; at: [number, number][] }

export interface PlateDone {
  id: number;
  /** RGBA, width x width/2 (for a net, width x `height`). */
  colour?: ArrayBuffer;
  /** A net's height in pixels. */
  height?: number;
  /** Where a net's starport falls, pixels (twice where it sits on a seam the net cuts open). */
  marks?: [number, number][];
  /** A net's settlements, biggest first (`places`): names, people, and where each falls, in net units (twice on a seam). */
  places?: Place[];
  /** A hidden corsair base's spot (`base`), in net units (twice on a seam), or none where there is no land. */
  base?: [number, number][];
  /** The cloud layer's alpha, clouds x clouds/2, or none for a world without cloud. */
  cloud?: ArrayBuffer | null;
  diameterKm?: number | null;
  rotationHours?: number;
  port?: PortGround | null;
  /** The ground at a probed point (`probe`), or null off the net or with no ground to read. */
  terrain?: SpotTerrain | null;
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

const dotOf = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
/** A number from 0 to 1 from a string, the same every time. */
function unitOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Each face's corners in the unfolded net (PlanetHex grid.ts netTriangle): 5.5 face edges wide, three rows of triangles. */
const H = Math.sqrt(3) / 2, NET_W = 5.5, NET_H = 3 * H;
function netTriangle(f: number): [[number, number], [number, number], [number, number]] {
  const { group, column: k } = ICO_FACES[f]!;
  switch (group) {
    case "north-cap": return [[k + 0.5, 0], [k, H], [k + 1, H]];
    case "north-band": return [[k, H], [k + 0.5, 2 * H], [k + 1, H]];
    case "south-band": return [[k + 0.5, 2 * H], [k + 1.5, 2 * H], [k + 1, H]];
    default: return [[k + 1, 3 * H], [k + 1.5, 2 * H], [k + 0.5, 2 * H]];
  }
}

/** The open-ended field for a world (PlanetHex gen/field.ts), kept while the same world is asked for again. */
let deep: { key: string; field: OpenHeightField; cache: Map<number, number> } | null = null;

/**
 * PlanetHex's segmented map (its ui/map.ts net) as pixels, any part of it at any size: for each pixel, the face whose
 * net triangle holds it, its weights over that face's corners, and from them the lattice point and the direction on
 * the sphere. The ground is worked out to the depth the pixels can show: from the world's built field while that is
 * fine enough (128 steps a face edge), and past that from its open-ended field, the same heights carried on down
 * (as PlanetHex's own close-up view does), so zooming in shows new detail rather than a stretched picture.
 */
/** The last world drawn as a net, kept: a map comes in many tiles, and building the world each time was most of the work. */
let netWorld: { key: string; detail: ReturnType<typeof planetDetail>; surface: ReturnType<typeof buildSurface>; shade: ReturnType<typeof shaderFor>;
  site: ReturnType<typeof starportSite> | undefined; places?: Place[]; base?: [number, number][] } | null = null;

function drawNet(job: PlateJob): PlateDone {
  const t0 = performance.now();
  const wkey = `${job.seed}|${job.uwp}|${job.settings.orbitAu}|${job.settings.luminosity}`;
  if (netWorld?.key !== wkey) {
    const detail0 = planetDetail(job.seed, job.uwp, job.settings);
    const planet = Object.assign(newPlanet(job.seed), { name: job.name, uwp: job.uwp }, job.settings);
    const surface0 = buildSurface(planet, detail0, 12);
    netWorld = { key: wkey, detail: detail0, surface: surface0, shade: shaderFor(surface0, "orbital"), site: undefined };
  }
  const { detail, surface, shade } = netWorld;
  const width = job.width, height = job.height ?? Math.round((width * NET_H) / NET_W);
  const view = job.view ?? { x: 0, y: 0, px: width / NET_W };
  const px = view.px;
  const built = surface.field.latticeSize;
  // Lattice steps a face edge: a power of two at or above the pixels a face edge is drawn across.
  let size = built;
  while (size < px && size < 1 << 16) size *= 2;
  const fine = size > built;
  if (fine) {
    const key = `${job.seed}|${surface.options.roughness}|${surface.options.persistence}`;
    if (deep?.key !== key) deep = { key, field: openHeightField(job.seed, surface.options), cache: new Map() };
    if (deep.cache.size > 4_000_000) deep.cache.clear();
  }
  const open = deep?.field, cache = deep?.cache;
  const span = size + 1;
  const heightAt = (f: number, i: number, j: number): number => {
    if (!fine) return surface.field.sample(f, i, j, size);
    const k = (f * span + i) * span + j;
    let h = cache!.get(k);
    if (h === undefined) { h = open!.heightAt(f, size, i, j); cache!.set(k, h); }
    return h;
  };
  const tris = ICO_FACES.map((_, f) => netTriangle(f));
  const corners = ICO_FACES.map((face) => face.corners.map((v) => ICO_VERTICES[v]!));
  const colour = new Uint8ClampedArray(new ArrayBuffer(width * height * 4));
  const shades = new Map<number, readonly [number, number, number]>();
  const cloudK = 0.86 * (job.cloudOpacity ?? 1), clouds = surface.clouds.cover > 0.01 && cloudK > 0.01;
  for (let y = 0; y < height; y++) {
    const ny = view.y + (y + 0.5) / px;
    if (ny < 0 || ny > NET_H) continue;
    for (let x = 0; x < width; x++) {
      const nx = view.x + (x + 0.5) / px;
      if (nx < 0 || nx > NET_W) continue;
      for (let f = 0; f < 20; f++) {
        const [a, b, c] = tris[f]!;
        const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
        const w0 = ((b[1] - c[1]) * (nx - c[0]) + (c[0] - b[0]) * (ny - c[1])) / d;
        const w1 = ((c[1] - a[1]) * (nx - c[0]) + (a[0] - c[0]) * (ny - c[1])) / d;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
        // The lattice point (weights are [(size-i)/size, (i-j)/size, j/size]) and the height there, between its three nearest.
        const fi = (1 - w0) * size, fj = w2 * size;
        const i0 = Math.min(size - 1, Math.max(0, Math.floor(fi))), j0 = Math.min(i0, Math.max(0, Math.floor(fj)));
        const u = clamp01(fi - i0), v = clamp01(fj - j0);
        let h = v > u
          ? (1 - v) * heightAt(f, i0, j0) + (v - u) * heightAt(f, i0, j0 + 1) + u * heightAt(f, i0 + 1, j0 + 1)
          : (1 - u) * heightAt(f, i0, j0) + (u - v) * heightAt(f, i0 + 1, j0) + v * heightAt(f, i0 + 1, j0 + 1);
        h = h < 0 ? 0 : h > 1 ? 1 : h;
        // The direction on the sphere: for the latitude (ice, the shading) and the clouds.
        const [A, B, C] = corners[f]!;
        const p0 = w0 * A![0] + w1 * B![0] + w2 * C![0], p1 = w0 * A![1] + w1 * B![1] + w2 * C![1], p2 = w0 * A![2] + w1 * B![2] + w2 * C![2];
        const len = Math.hypot(p0, p1, p2), sinLat = p1 / len;
        const iced = isIced(surface.caps, sinLat);
        // Colours kept by height and latitude, both finely enough that no band or step shows however far in.
        const key = (Math.round(h * 4096) * 2048 + Math.round((sinLat + 1) * 1023)) * 2 + (iced ? 1 : 0);
        let rgb = shades.get(key);
        if (!rgb) { rgb = parseRgb(shade(h, sinLat, iced)); shades.set(key, rgb); }
        let r = rgb[0], g = rgb[1], bl = rgb[2];
        if (clouds) {
          const cv = Math.max(0, Math.min(1, cloudAt(surface.clouds, [p0 / len, p1 / len, p2 / len]))) * cloudK;
          r += (255 - r) * cv; g += (255 - g) * cv; bl += (255 - bl) * cv;
        }
        const p = (y * width + x) * 4;
        colour[p] = r; colour[p + 1] = g; colour[p + 2] = bl; colour[p + 3] = 255;
        break;
      }
    }
  }
  // The starport: PlanetHex's site for it, placed on every face of the net it falls on, in the picture's pixels.
  const marks: [number, number][] = [];
  if (job.mark && netWorld.site === undefined) netWorld.site = starportSite(surface.grid, surface.heights, surface.seaLevel);
  const site = job.mark ? netWorld.site : null;
  if (site) {
    const c = surface.grid.cells[site.cell]!.centre;
    for (let f = 0; f < 20; f++) {
      const w = faceWeights(f, c);
      if (!w || w.some((x) => x < -1e-6)) continue;
      const [a, b, cc] = tris[f]!;
      marks.push([((w[0] * a[0] + w[1] * b[0] + w[2] * cc[0]) - view.x) * px, ((w[0] * a[1] + w[1] * b[1] + w[2] * cc[1]) - view.y) * px]);
    }
  }
  // Its settlements, placed as PlanetHex's map places them (main.ts placeCities): the starport the first city, the rest
  // spread over the most habitable ground around it, named in the world's one voice, sharing its people by rank.
  let places: Place[] | undefined;
  if (job.places) {
    if (!netWorld.places) {
      if (netWorld.site === undefined) netWorld.site = starportSite(surface.grid, surface.heights, surface.seaLevel);
      const port = job.mark ? netWorld.site : null;
      const wanted = settlementCount(parseInt(job.uwp[4] ?? "0", 16) || 0);
      const taken = port ? [port.cell] : [];
      const sites = wanted ? settlementSites(surface.grid, surface.heights, surface.seaLevel, surface.biome, surface.caps, wanted - taken.length, taken) : [];
      const shares = populationShares(wanted, detail.population ?? 0), names = settlementNames(job.seed, wanted);
      const onNet = (cell: number): [number, number][] => {
        const c = surface.grid.cells[cell]!.centre, at: [number, number][] = [];
        for (let f = 0; f < 20; f++) {
          const w = faceWeights(f, c);
          if (!w || w.some((x) => x < -1e-6)) continue;
          const [a, b, cc] = tris[f]!;
          at.push([w[0] * a[0] + w[1] * b[0] + w[2] * cc[0], w[0] * a[1] + w[1] * b[1] + w[2] * cc[1]]);
        }
        return at;
      };
      netWorld.places = [...taken, ...sites].map((cell, rank) => ({
        name: rank < taken.length ? "Starport" : names[rank] ?? "", people: shares[rank] ?? 0, port: rank < taken.length, at: onNet(cell),
      }));
    }
    places = netWorld.places;
  }
  // A hidden corsair base (shared/corsair.ts): on land, the roughest third of it, well away from the port (20 degrees of
  // arc, if any is that far), one of those from the seed. House rule on where: hidden in broken ground, as the
  // Drinaxian Companion's example (p81) is in a crater's wall.
  let base: [number, number][] | undefined;
  if (job.base) {
    if (!netWorld.base) {
      if (netWorld.site === undefined) netWorld.site = starportSite(surface.grid, surface.heights, surface.seaLevel);
      const cells = surface.grid.cells, hs = surface.heights, sea = surface.seaLevel;
      const portAt = netWorld.site ? cells[netWorld.site.cell]!.centre : null;
      const far = (id: number) => !portAt || dotOf(cells[id]!.centre, portAt) < Math.cos((20 * Math.PI) / 180);
      let land = cells.filter((c) => hs[c.id]! > sea).map((c) => ({ id: c.id, rough: Math.max(0, ...c.neighbours.map((n) => Math.abs(hs[n]! - hs[c.id]!))) }));
      if (land.some((c) => far(c.id))) land = land.filter((c) => far(c.id));
      land.sort((a, b) => b.rough - a.rough || a.id - b.id);
      const pool = land.slice(0, Math.max(1, Math.ceil(land.length / 3)));
      const pick = pool.length ? pool[Math.floor(unitOf(`${job.seed}|corsair|spot`) * pool.length)]! : null;
      netWorld.base = [];
      if (pick) {
        const c = cells[pick.id]!.centre;
        for (let f = 0; f < 20; f++) {
          const w = faceWeights(f, c);
          if (!w || w.some((x) => x < -1e-6)) continue;
          const [a, b, cc] = tris[f]!;
          netWorld.base.push([w[0] * a[0] + w[1] * b[0] + w[2] * cc[0], w[0] * a[1] + w[1] * b[1] + w[2] * cc[1]]);
        }
      }
    }
    base = netWorld.base;
  }
  return { id: job.id, colour: colour.buffer, height, marks, places, base, diameterKm: detail.diameterKm, rotationHours: detail.rotationHours, ms: performance.now() - t0 };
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
      const g = portGround(job.seed, job.uwp, job.name, job.settings, undefined, job.wild, job.spot);
      scope.postMessage({ id: job.id, port: g, ms: performance.now() - t0 }, g ? [g.radiiKm.buffer, g.heightM.buffer, g.colour.buffer] : []);
      return;
    }
    if (job.probe) {
      // The ground at a point picked on the map: the world kept for the map if it is this one, else built afresh.
      const t0 = performance.now(), wkey = `${job.seed}|${job.uwp}|${job.settings.orbitAu}|${job.settings.luminosity}`;
      const dir = netDirection(job.probe[0], job.probe[1]);
      const terrain = dir ? spotTerrain(job.seed, job.uwp, job.name, job.settings, dir, netWorld?.key === wkey ? netWorld.surface : undefined) : null;
      scope.postMessage({ id: job.id, terrain, ms: performance.now() - t0 }, []);
      return;
    }
    if (job.net) { const n = drawNet(job); scope.postMessage(n, [n.colour!]); return; }
    const done = draw(job);
    const p = done.port;
    scope.postMessage(done, [done.colour!, ...(done.cloud ? [done.cloud] : []), ...(p ? [p.radiiKm.buffer, p.heightM.buffer, p.colour.buffer] : [])]);
  } catch (err) {
    scope.postMessage({ id: e.data.id, error: err instanceof Error ? err.message : String(err) }, []);
  }
};
