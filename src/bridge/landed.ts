import { airSky } from "./airsky";
import { weighted } from "../shared/seeded";
import { easeBetween } from "../shared/easing";
import * as B from "@babylonjs/core";
import { glowMat, pbrMat, type Rgb } from "../ui/make";
import type { WorldLook } from "./world";
import type { PortGround } from "../ui/portground";
import { mergeFixed } from "./merge";
import { legsFor, standsAt } from "./legs";
import { ShipModels, lengthFor, modelFor, type Model, type ShipBody } from "../ui/shipmodels";
import { planned, plannedKind } from "../ui/planhull";
import { KIND, MITHGILADAN_SHARE, ROAM_POD_SHARE, ROAM_POD_TONS, SWAN_SHARE, type ContactKind } from "../shared/kinds";
import { farSqueeze, SQUEEZE_BAND, SQUEEZE_FAR } from "./farsqueeze";

/**
 * On the ground at a starport: the world's own ground round the ship
 * (portground.ts, from PlanetHex), the sea where it has one, a sky to match its
 * air, the port as its class has it, and the town beyond it.
 *
 * - The ground is one mesh of rings round the ship, coloured as PlanetHex colours
 *   the world, curving away with the world's radius. The port stands on a level
 *   apron cut into it, the ground blending back to its own shape beyond.
 * - The camera sees 20 km; the ground runs past the horizon seen from 100 km up
 *   (portground.ts), so a landing comes down onto it from there. Beyond 15 km every
 *   point is drawn pulled in towards the eye along its own line of sight
 *   (farsqueeze.ts), which keeps how it looks and what hides what, and haze (scene
 *   fog) softens the far edge. High up, the whole of it is drawn smaller round the
 *   eye as well (setDescent), which looks the same and keeps it within reach.
 * - The port by class (CRB p256): A and B a terminal, a control tower, hangars,
 *   fuel tanks, cranes at A, several pads with other ships on them; C and D a
 *   hangar or two, a beacon tower and a tank; E a marked field with a beacon and a
 *   hut; X nothing. The town beyond, as many blocks as the population digit wants.
 * - A planetoid belt has no ground in PlanetHex: its port is on a small cratered
 *   rock with a close horizon (planetoidGround), under the belt overhead (belt.ts).
 */

/** How far out the sky is drawn; how far each way round the port the sun's shadows fall, m; and what casts them. */
const SKY_M = 19_200, SHADED_M = 620;
const CASTS = /^(landed-(hull|hullLight|steel|roof|tank|shed|crane|glass|window)|parkedLegs)/;

/** Where the ship stands: the bridge's floor is at 0, the ground under the landing legs at GROUND_Y. */
export const GROUND_Y = -6;
/** The ship's pad, in front of the bridge. */
export const PAD: [number, number] = [3, 30];
/** The apron: level out to APRON_M, back to the ground's own shape by BLEND_M. */
const APRON_M = 560, BLEND_M = 1150;
/**
 * The levelled ground round the ship: a port's apron, or in the wilds only the ship's own footing (else a beach
 * 300 m from the water would be levelled flat out past it, burying the sea under dry ground).
 */
const levelOf = (g: PortGround): [number, number] => (g.wild ? [25, 90] : [APRON_M, BLEND_M]);
/** How far out the far ground is drawn pulled in to, at most (farsqueeze.ts). */
const PULLED_TO_M = SQUEEZE_FAR + SQUEEZE_BAND;
/** Coming down from higher than this (m), everything outside is drawn smaller round the eye (setDescent). */
const SCALE_ALT_M = 2500;
/** Parked ships are hidden past this far from the eye (m): too small to see, and their own materials aren't squeezed. */
const PARKED_SEEN_M = 12_000;
/** The eye's near plane over the ground (buildLanded nearFor), metres. */
const FLYING_NEAR_M = 0.3;
export const EYE = new B.Vector3(3.2, 1.5, 0);
/**
 * The sky's colours by the world's atmosphere code (house rule on how it looks): its zenith and horizon by day, and how
 * much of it shows; and the light it throws down on the ground (paint's skylight) at full day, the sun up.
 */
export function groundSkyOf(atmosphere: number): { zen: number[]; hor: number[]; alphaDay: number; diffuse: [number, number, number]; intensity: number } {
  // 0-1 none, 2-3 very thin, 4-5 thin, 6-9 standard to dense, A+ exotic.
  const a = atmosphere;
  const [zen, hor, alphaDay]: [number[], number[], number] =
    a <= 1 ? [[0, 0, 0], [0, 0, 0], 0]
    : a <= 3 ? [[20, 30, 60], [90, 110, 150], 0.55]
    : a <= 5 ? [[40, 80, 150], [150, 180, 215], 0.8]
    : a <= 9 ? [[46, 100, 190], [160, 192, 228], 1]
    : [[140, 110, 60], [210, 180, 120], 1];
  const diffuse: [number, number, number] = alphaDay > 0 ? [0.45 + zen[0]! / 510, 0.45 + zen[1]! / 510, 0.45 + zen[2]! / 510] : [0.5, 0.5, 0.55];
  return { zen, hor, alphaDay, diffuse, intensity: alphaDay > 0 ? 0.55 * alphaDay + 0.15 : 0.12 };
}
/** The sea's own colour on the ground's view (its material's albedo), RGB 0 to 1. */
export const seaAlbedoOf = (g: PortGround): [number, number, number] =>
  [g.seaColour[0] / 255 * 0.5, g.seaColour[1] / 255 * 0.5, g.seaColour[2] / 255 * 0.6];

type Rng = () => number;
const rngFor = (seed: number): Rng => { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ (s + 0x6d2b79f5)) >>> 0) / 4294967296; };

/** A small rock for a belt's port: rings like PlanetHex's ground, cratered, with a close horizon. */
function planetoidGround(seed: number, tint: B.Color3): PortGround {
  const rings = 48, segments = 96, radiusKm = 3 + (seed % 7);
  const r = rngFor(seed);
  const radiiKm = new Float32Array(rings + 1);
  for (let k = 1; k <= rings; k++) radiiKm[k] = 0.03 * Math.pow(2.6 / 0.03, (k - 1) / (rings - 1));
  const craters = Array.from({ length: 40 }, () => ({ b: r() * Math.PI * 2, d: 0.4 + r() * 2.4, rad: 0.05 + r() ** 2 * 0.6 }));
  const waves = Array.from({ length: 6 }, () => ({ k: 1 + Math.floor(r() * 5), p: r() * 6.28, a: 8 + r() * 30, f: 0.6 + r() * 2.5 }));
  const count = 1 + rings * segments;
  const heightM = new Float32Array(count), colour = new Uint8Array(count * 3);
  const at = (km: number, b: number) => {
    let h = 0;
    for (const w of waves) h += Math.sin(b * w.k + w.p + km * w.f) * w.a * easeBetween(0.2, 1.2, km);
    const x = km * Math.sin(b), z = km * Math.cos(b);
    for (const c of craters) {
      const cx = c.d * Math.sin(c.b), cz = c.d * Math.cos(c.b), dd = Math.hypot(x - cx, z - cz) / c.rad;
      if (dd < 1.25) h += dd < 1 ? -(1 - dd * dd) * c.rad * 120 : (1.25 - dd) * c.rad * 160;
    }
    return h;
  };
  for (let k = 0; k <= rings; k++) {
    for (let s = 0; s < (k ? segments : 1); s++) {
      const i = k ? 1 + (k - 1) * segments + s : 0, b = (s / segments) * Math.PI * 2;
      heightM[i] = k ? at(radiiKm[k]!, b) * easeBetween(0.15, 0.6, radiiKm[k]!) : 0;
      const shade = 0.75 + (heightM[i]! / 300) + (r() - 0.5) * 0.08;
      colour.set([tint.r, tint.g, tint.b].map((c) => Math.max(0, Math.min(255, Math.round(c * 255 * shade)))), i * 3);
    }
  }
  return { rings, segments, radiiKm, heightM, colour, seaM: null, seaColour: [0, 0, 0], faceBearing: 0, radiusKm, lat: 0, lon: 0 };
}

/** Ground height (m, above the port) at a point from the port's centre (m: x to starboard, z ahead), on the triangles groundMeshes draws. */
function groundAt(g: PortGround, xM: number, zM: number): number {
  const km = Math.hypot(xM, zM) / 1000;
  if (km <= g.radiiKm[1]!) return g.heightM[0]!;
  let k = 1;
  while (k < g.rings && g.radiiKm[k + 1]! < km) k++;
  const b = ((Math.atan2(xM, zM) + g.faceBearing) / (Math.PI * 2) % 1 + 1) % 1 * g.segments;
  const s0 = Math.floor(b) % g.segments, s1 = (s0 + 1) % g.segments, fs = b - Math.floor(b);
  const idx = (kk: number, s: number) => 1 + (Math.min(g.rings, kk) - 1) * g.segments + s;
  const rk = Math.min(1, (km - g.radiiKm[k]!) / Math.max(1e-6, g.radiiKm[Math.min(g.rings, k + 1)]! - g.radiiKm[k]!));
  const b0 = g.heightM[idx(k, s1)]!, a1 = g.heightM[idx(k + 1, s0)]!;
  if (fs + rk <= 1) { const a0 = g.heightM[idx(k, s0)]!; return a0 + (b0 - a0) * fs + (a1 - a0) * rk; }
  const b1 = g.heightM[idx(k + 1, s1)]!;
  return b1 + (a1 - b1) * (1 - fs) + (b0 - b1) * (1 - rk);
}

/** The ground's height where the bridge draws it, apron and curve included (m, bridge y). */
function drawnY(g: PortGround, xM: number, zM: number): number {
  const d = Math.hypot(xM - PAD[0], zM - PAD[1]);
  const curve = (d * d) / (2 * g.radiusKm * 1000);
  return GROUND_Y + groundAt(g, xM - PAD[0], zM - PAD[1]) * easeBetween(...levelOf(g), d) - curve;
}

/**
 * How high the eye must be (m above where it sits landed) at each point of the track the ship flies in and out along
 * (x = the eye's, z behind and ahead, out as far as the ground runs): the ground in a corridor about her plus CLEAR_M
 * where it stands above the pad (the user's, 6 December 2026: coming in to land at a world such as Biter she flew
 * through its mountains). Coming in, she is above every ridge between her and the pad all the way, so she never has to
 * climb over one; past each, down a ramp no steeper than CLEAR_DOWN. Going out, the same the other way. Flat ground, the
 * pad's apron included, asks nothing. It ran only 9 km out: a small world's mountains stand above the way in much
 * further off (the user's, 23 December 2026: Shotkaha, size 1, 6.9 km high 18 km out, where the way in is at 6.3).
 *
 * Points CLEAR_STEP apart near the port, then CLEAR_GROW of the way out: the ground's own rings spread as they go.
 */
const CLEAR_M = 90, CLEAR_DOWN = 0.6, CLEAR_STEP = 25, CLEAR_GROW = 0.01;
function clearanceOf(g: PortGround): (z: number) => number {
  const far = g.radiiKm[g.rings]! * 1000 * 0.98, sit = EYE.y - GROUND_Y, out: number[] = [0];
  while (out.at(-1)! < far) out.push(Math.min(far, out.at(-1)! + Math.max(CLEAR_STEP, out.at(-1)! * CLEAR_GROW)));
  const side = (way: 1 | -1): Float32Array => {
    // The highest across the corridor at each point, then the highest of those a ship's length or so either way.
    const across = out.map((d) => Math.max(...[-90, -45, 0, 45, 90].map((dx) => drawnY(g, EYE.x + dx, EYE.z + way * d))));
    const need = Float32Array.from(out, (d, i) => {
      const span = Math.max(120, d * CLEAR_GROW * 1.5);
      let top = across[i]!;
      for (let j = i - 1; j >= 0 && d - out[j]! <= span; j--) top = Math.max(top, across[j]!);
      for (let j = i + 1; j < out.length && out[j]! - d <= span; j++) top = Math.max(top, across[j]!);
      const rise = top - GROUND_Y;
      return Math.max(0, rise + CLEAR_M * easeBetween(5, 40, rise) - sit);
    });
    // The ramps down to the port, then no lower further out than nearer in.
    for (let i = need.length - 2; i >= 0; i--) need[i] = Math.max(need[i]!, need[i + 1]! - (out[i + 1]! - out[i]!) * CLEAR_DOWN);
    for (let i = 1; i < need.length; i++) need[i] = Math.max(need[i]!, need[i - 1]!);
    return need;
  };
  const ahead = side(1), astern = side(-1);
  return (z) => {
    const need = z < EYE.z ? astern : ahead, d = Math.abs(z - EYE.z);
    if (d >= out.at(-1)!) return need.at(-1)!;
    let lo = 0, hi = out.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (out[m]! <= d) lo = m; else hi = m; }
    const f = (d - out[lo]!) / (out[hi]! - out[lo]!);
    return need[lo]! * (1 - f) + need[hi]! * f;
  };
}

const clearances = new WeakMap<PortGround, (z: number) => number>();
/**
 * Where she is over the ground `ahead` metres short of the pad (past it, less than 0), held clear of it (clearanceOf):
 * her height and how far her nose is down. All the way to the last few hundred metres, where the ground is the pad's own
 * and level. Coming down, the nose stays on the pad as she rides higher.
 */
export function heldClear(g: PortGround, alt: number, ahead: number, pitch: number): { alt: number; pitch: number } {
  let clear = clearances.get(g);
  if (!clear) clearances.set(g, clear = clearanceOf(g));
  const lift = clear(EYE.z - ahead) * easeBetween(0, 400, Math.abs(ahead));
  return lift <= alt ? { alt, pitch } : { alt: lift, pitch: ahead > 0 ? pitch + Math.atan2(lift, ahead + 150) - Math.atan2(alt, ahead + 150) : pitch };
}

/**
 * In the wilds she hovers down onto the site and lifts straight up off it (the user's choice, 12 December 2026). Only
 * her own footing is levelled there (levelOf), and over the last 400 m, where clearanceOf's lift fades out, the
 * glide path took her through rising ground beside the site at most wild sites: 55 of 69 shores measured. A port's
 * apron is level for 560 m, so a port needs none of this.
 *
 * `under(z)`: how high the eye must be (m above where it sits landed) for her underside to clear the ground under
 * her by HOVER_MARGIN, with the eye at `z`: her length from a little behind the eye to past the pad, and her width.
 */
const HOVER_MARGIN = 5;
function underOf(g: PortGround): (z: number) => number {
  return (z) => {
    let top = -Infinity;
    for (const dx of [-15, -7.5, 0, 7.5, 15]) for (let dz = -10; dz <= 60; dz += 2.5) top = Math.max(top, drawnY(g, EYE.x + dx, z + dz));
    const rise = top - GROUND_Y;
    return rise <= 0 ? 0 : rise + HOVER_MARGIN * easeBetween(0, 3, rise);
  };
}
/** How a wild site is come down to and lifted off from (hoverOf). */
export interface Hover {
  /** Down: from this far out (m) the glide path would touch the ground, so she comes in level at `height` and down from there; 0, none. */
  from: number;
  height: number;
  /** Up: how high she must rise straight up before she climbs away, at `climb` metres up for every metre ahead. */
  up: number;
}
/** `glide(ahead)`: how high the glide path has her that far out; `climb`: the slope she climbs away at after lifting off. */
function hoverOf(g: PortGround, glide: (ahead: number) => number, climb: number): Hover {
  const under = underOf(g);
  let from = 0;
  for (let a = 400; a > 0; a -= 2) if (under(EYE.z - a) > glide(a)) { from = a + 20; break; }
  let height = from > 0 ? glide(from) : 0;
  for (let a = 0; a <= from; a += 2) height = Math.max(height, under(EYE.z - a));
  let up = 0;
  for (let x = 0; x <= 400; x += 2) up = Math.max(up, under(EYE.z + x) - climb * x);
  return { from, height, up };
}

/** The ground as a mesh, and the sea's, from the rings. */
function groundMeshes(scene: B.Scene, g: PortGround, mat: B.Material, seaMat: B.Material, town: { x: number; z: number; radius: number } | null): B.Mesh[] {
  const { rings, segments } = g;
  const toXZ = (k: number, s: number): [number, number] => {
    const r = g.radiiKm[k]! * 1000, b = (s / segments) * Math.PI * 2 - g.faceBearing;
    return [PAD[0] + r * Math.sin(b), PAD[1] + r * Math.cos(b)];
  };
  const build = (name: string, yOf: (i: number, x: number, z: number) => number, colours: boolean) => {
    // Sized beforehand: some fifty thousand points, laid on the bridge's own thread.
    const count = 1 + rings * segments, pos = new Float32Array(count * 3), uv = new Float32Array(count * 2), col = new Float32Array(colours ? count * 4 : 0);
    const idx = new Uint32Array(3 * segments * (2 * rings - 1));
    let at = 0;
    const tri = (a: number, b: number, c: number) => { idx[at++] = a; idx[at++] = b; idx[at++] = c; };
    const vert = (i: number, x: number, z: number) => {
      pos[i * 3] = x; pos[i * 3 + 1] = yOf(i, x, z); pos[i * 3 + 2] = z;
      uv[i * 2] = x / MOTTLE_M; uv[i * 2 + 1] = z / MOTTLE_M;
      if (!colours) return;
      for (let c = 0; c < 3; c++) col[i * 4 + c] = g.colour[i * 3 + c]! / 255;
      col[i * 4 + 3] = 1;
    };
    vert(0, PAD[0], PAD[1]);
    for (let k = 1; k <= rings; k++) for (let s = 0; s < segments; s++) { const [x, z] = toXZ(k, s); vert(1 + (k - 1) * segments + s, x, z); }
    // Wound to face up (Babylon's front faces are clockwise seen from the front).
    for (let s = 0; s < segments; s++) tri(0, 1 + ((s + 1) % segments), 1 + s);
    for (let k = 1; k < rings; k++) {
      for (let s = 0; s < segments; s++) {
        const a = 1 + (k - 1) * segments + s, b = 1 + (k - 1) * segments + ((s + 1) % segments);
        const c = a + segments, d = b + segments;
        tri(a, b, c); tri(b, d, c);
      }
    }
    const mesh = new B.Mesh(name, scene);
    const data = new B.VertexData();
    data.positions = pos;
    data.indices = idx;
    data.uvs = uv;
    const normals = new Float32Array(count * 3);
    B.VertexData.ComputeNormals(pos, idx, normals);
    data.normals = normals;
    if (colours) {
      // PlanetHex colours a whole plain one colour: vary it as ground varies. Steep slopes go to
      // bare rock, high ground a little browner and paler, and a speckle breaks up the rest.
      // Under the town the ground is paved: grey, fading out at its edge.
      const rnd = rngFor(91);
      const rock = [0.42, 0.4, 0.37], paved = [0.36, 0.36, 0.38];
      for (let v = 0; v < col.length / 4; v++) {
        const up = normals[v * 3 + 1]!, steep = easeBetween(0.93, 0.75, up);
        const high = easeBetween(40, 600, g.heightM[v]!), speck = 0.9 + rnd() * 0.2;
        const [vx, vz] = v === 0 ? [PAD[0], PAD[1]] : toXZ(Math.floor((v - 1) / segments) + 1, (v - 1) % segments);
        const urban = town ? easeBetween(town.radius * 1.1, town.radius * 0.8, Math.hypot(vx - town.x, vz - town.z)) * 0.85 : 0;
        for (let c = 0; c < 3; c++) {
          let x = col[v * 4 + c]!;
          x = x * (1 - steep) + rock[c]! * steep;
          x = x * (1 - high * 0.35) + [0.55, 0.47, 0.36][c]! * high * 0.35;
          x = x * (1 - urban) + paved[c]! * urban;
          col[v * 4 + c] = Math.min(1, x * speck);
        }
      }
      data.colors = col;
    }
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    return mesh;
  };
  const ground = build("landedGroundMesh", (i, x, z) => {
    const d = Math.hypot(x - PAD[0], z - PAD[1]);
    return GROUND_Y + g.heightM[i]! * easeBetween(...levelOf(g), d) - (d * d) / (2 * g.radiusKm * 1000);
  }, true);
  ground.material = mat;
  ground.receiveShadows = true;
  const out = [ground];
  if (g.seaM !== null) {
    const sea = build("landedSea", (_i, x, z) => {
      const d = Math.hypot(x - PAD[0], z - PAD[1]);
      return GROUND_Y + g.seaM! - (d * d) / (2 * g.radiusKm * 1000);
    }, false);
    sea.material = seaMat;
    out.push(sea);
  }
  return out;
}

/** Where the town stands, if there is one: a couple of km off, on the first of a few bearings tried that is dry there. */
interface Town { x: number; z: number; radius: number }
function townSite(g: PortGround, cls: string, pop: number, seed: number, km?: number): Town | null {
  // Beside a settlement in the wilds (`km` off), there is a town with no port; else an X port has none to serve.
  if (pop <= 0 || (cls === "X" && km === undefined)) return null;
  const r = rngFor(seed ^ 0x5151);
  const radius = 250 + pop * 190, start = r() * Math.PI * 2;
  // Its near edge a little way off at the least, and never past where the ground is drawn (60 km).
  const far = km !== undefined ? Math.min(40_000, Math.max(km * 1000, radius + 600)) : 1900 + pop * 160;
  for (let k = 0; k < 12; k++) {
    // A settlement landed beside is ahead of her, in the window's view (the first dry bearing out from dead ahead).
    const a = km !== undefined ? (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3 : start + k * 0.52, x = PAD[0] + Math.sin(a) * far, z = PAD[1] + Math.cos(a) * far;
    if (g.seaM === null || groundAt(g, x - PAD[0], z - PAD[1]) > g.seaM + 3) return { x, z, radius };
  }
  return null;
}

/** A ship parked on a pad: where it stands (the pad's top), which way, and a seed and a die (0 to 1) for which ship. */
interface Parked { x: number; y: number; z: number; ry: number; seed: number; die: number }

/** The kinds that stand on a starport's pads: small enough to land, each as likely as the next (the Shuttle twice: she has two hulls). */
const PARKS: readonly ContactKind[] = ["Free Trader", "Far Trader", "Subsidised Merchant", "Scout", "Shuttle", "Shuttle", "Yacht", "Safari Ship", "Mining Ship"];

/**
 * Which ship stands there, with the hull she has in flight (her floor plan's, where she wears one: ui/planhull.ts) at her
 * true size. As in the traffic, now and then a Subsidised Merchant is a Swan, a Far Trader a Mithgiladan Trader and a yacht a Roam Pod. At a corsair
 * base, corsairs: Corsairs, and now and then a Scout/Courier.
 */
function parkedShip(p: Parked, corsair: boolean): { model: Model; len: number; plan: string | null } {
  if (corsair && p.seed % 3 !== 0) return { model: "Corsair", len: lengthFor(400), plan: planned("Corsair", true) };
  let kind: ContactKind = corsair ? "Scout" : PARKS[p.seed % PARKS.length]!;
  if (kind === "Subsidised Merchant" && p.die < SWAN_SHARE) kind = "Swan";
  if (kind === "Far Trader" && p.die < MITHGILADAN_SHARE) kind = "Mithgiladan Trader";
  const tons = kind === "Yacht" && p.die < ROAM_POD_SHARE ? ROAM_POD_TONS : KIND[kind].tons;
  return { model: modelFor(kind, p.seed, tons), len: lengthFor(tons), plan: plannedKind(kind, tons) };
}

/** A circle on the ground: its middle (x, z) and its radius, m. */
type Ring = readonly [number, number, number];
/** Shifts to try for a building that would stand on something, the nearest first (none at all, then every 15 m out to 300 m). */
const STEPS: readonly (readonly [number, number])[] = Array.from({ length: 41 * 41 }, (_, i) => [((i % 41) - 20) * 15, (Math.floor(i / 41) - 20) * 15] as const)
  .sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/** The port and the town, by the port's class and the population digit, stood on the ground. */
function portMeshes(scene: B.Scene, g: PortGround, cls: string, pop: number, tl: number, seed: number, mats: Record<string, B.Material>, town: Town | null, parkedOut: Parked[]): B.Mesh[] {
  const r = rngFor(seed);
  const parts: Record<string, B.Mesh[]> = {};
  const put = (kind: string, m: B.Mesh) => { (parts[kind] ??= []).push(m); return m; };
  const on = (x: number, z: number) => drawnY(g, x, z);
  const big = cls === "A" || cls === "B", mid = cls === "C" || cls === "D";
  const pad = (x: number, z: number, d: number) => {
    const p = put("concrete", B.MeshBuilder.CreateCylinder("pad", { diameter: d, height: 0.6, tessellation: 48 }, scene));
    p.position.set(x, on(x, z) + 0.3, z);
    // Its markings: a ring and a cross, painted on top.
    const mark = put("marking", B.MeshBuilder.CreateDisc("padMark", { radius: d * 0.46, tessellation: 48 }, scene));
    stood.push([x, z, d / 2]);
    mark.rotation.x = Math.PI / 2;
    mark.position.set(x, on(x, z) + 0.62, z);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const l = put("lamp", B.MeshBuilder.CreateSphere("padLight", { diameter: 0.7, segments: 4 }, scene));
      l.position.set(x + Math.cos(a) * d * 0.48, on(x, z) + 0.9, z + Math.sin(a) * d * 0.48);
    }
  };
  const box = (kind: string, w: number, h: number, d: number, x: number, z: number, ry = 0, lift = 0) => {
    const b = put(kind, B.MeshBuilder.CreateBox(kind, { width: w, height: h, depth: d }, scene));
    b.position.set(x, on(x, z) + lift + h / 2, z);
    b.rotation.y = ry;
    return b;
  };
  /**
   * A town building with its windows sized to it: a window every 4 m along a wall and a floor every
   * 3.6 m up (the texture is 16 windows by 12 floors), the roof dark. A tall one steps in once near the
   * top and carries a little plant on its roof.
   */
  const tower = (x: number, z: number, w: number, d: number, h: number, ry: number) => {
    const block = (bw: number, bh: number, bd: number, lift: number) => {
      const side = (len: number) => new B.Vector4(0, 0, len / 64, bh / 43.2);
      const roofUV = new B.Vector4(0, 0, 0.01, 0.01);
      const faceUV = [side(bw), side(bw), side(bd), side(bd), roofUV, roofUV];
      const b = put("town", B.MeshBuilder.CreateBox("townBlock", { width: bw, height: bh, depth: bd, faceUV, wrap: true }, scene));
      b.position.set(x, on(x, z) - 2 + lift + bh / 2, z);
      b.rotation.y = ry;
    };
    if (h > 55) {
      const low = h * (0.7 + r() * 0.15);
      block(w, low, d, 0);
      block(w * 0.7, h - low, d * 0.7, low);
      box("steel", w * 0.25, 4, d * 0.25, x, z, ry, h - 2);
    } else block(w, h, d, 0);
  };
  /** What stands on the apron so far, as circles on the ground: the pads, then each building in turn. */
  const stood: Ring[] = [];
  /**
   * How far to shift a building (or a row of them) so it stands clear of the pads and of what is there already: the
   * nearest place that does, on the apron and ahead of the ship. Null if there is none. It is stood there.
   */
  const standClear = (rings: readonly Ring[]): readonly [number, number] | null => {
    const at = STEPS.find(([dx, dz]) => rings.every(([x, z, rad]) => z + dz > PAD[1] + 60 && Math.hypot(x + dx - PAD[0], z + dz - PAD[1]) + rad < APRON_M - 20
      && stood.every(([sx, sz, srad]) => Math.hypot(x + dx - sx, z + dz - sz) > rad + srad)));
    if (!at) return null;
    stood.push(...rings.map(([x, z, rad]): Ring => [x + at[0], z + at[1], rad]));
    return at;
  };
  /** A ship standing on a pad, turned `ry`: its hull and legs come once the hull is loaded (see show()). */
  const parked = (x: number, z: number, die: number, ry: number) => {
    parkedOut.push({ x, y: on(x, z) + 0.6, z, die, ry, seed: Math.floor(r() * 1e6) });
  };
  if (cls === "X" && !town) return [];
  // The port itself (none in the wilds, where only a settlement's town stands).
  if (cls !== "X") {
    // The apron: concrete over the level ground the port stands on (none at E, a bare field).
    if (cls !== "E") {
      const ap = put("apron", B.MeshBuilder.CreateDisc("apron", { radius: APRON_M - 40, tessellation: 72 }, scene));
      ap.rotation.x = Math.PI / 2;
      ap.position.set(PAD[0], GROUND_Y + 0.08, PAD[1]);
    }
    // Each port its own (house rule on looks): the world's seed picks which side the buildings stand, how they are
    // laid out and which kind of each, and its tech level leans the choice: boxy and plain at low TL, vaults and
    // domes at high. The class still sets how much there is.
    const flip = r() < 0.5 ? -1 : 1, X = (dx: number) => PAD[0] + flip * dx;
    const lowTech = tl <= 8, highTech = tl >= 12;
    const pick = <T,>(...opts: [T, number][]): T => weighted(r, ...opts);
    // The ship's own pad, and the others round it: in an arc ahead, or in a line across.
    if (cls !== "E") pad(PAD[0], PAD[1], 170);
    const pads = big ? (cls === "A" ? 3 + Math.floor(r() * 3) : 2 + Math.floor(r() * 2)) : mid ? 1 + (r() < 0.3 ? 1 : 0) : 0;
    // Kept on the apron: a line only for a few pads, and an arc no wider than about 130 degrees.
    const line = pads <= 3 && r() < 0.5, arc0 = -1.3 + r() * 0.3, step = Math.min(0.62 + r() * 0.2, 2.3 / Math.max(1, pads - 1)), reach = 240 + r() * 50;
    for (let i = 0; i < pads; i++) {
      const a = arc0 + i * step;
      const x = line ? X(-150 - i * 140) : PAD[0] + flip * Math.sin(a) * reach, z = line ? PAD[1] + 170 : PAD[1] + 120 + Math.cos(a) * (reach - 40);
      pad(x, z, 110 + r() * 25);
      // Some with a ship on them.
      if (r() < 0.6) parked(x, z, r(), r() * Math.PI * 2);
    }
    // A beacon: a mast with a red light at the top.
    const beacon = (x: number, z: number, h: number) => {
      box("steel", 1.2, h, 1.2, x, z);
      const l = put("beacon", B.MeshBuilder.CreateSphere("beaconLight", { diameter: 2.4, segments: 6 }, scene));
      l.position.set(x, on(x, z) + h + 1, z);
    };
    if (cls === "E") {
      // A marked field: a ring of lights on the bare ground, a mast and a hut or two.
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2, x = PAD[0] + Math.cos(a) * 85, z = PAD[1] + Math.sin(a) * 85;
        const l = put("lamp", B.MeshBuilder.CreateSphere("fieldLight", { diameter: 0.8, segments: 4 }, scene));
        l.position.set(x, on(x, z) + 0.4, z);
      }
      beacon(X(140), PAD[1] + 40 + r() * 60, 18 + r() * 10);
      const hx = X(-100 - r() * 50), hz = PAD[1] + 70 + r() * 50, hr = r() * Math.PI;
      box("shed", 10, 4, 7, hx, hz, hr);
      box("window", 10.2, 0.8, 7.2, hx, hz, hr, 2.2);
      if (r() < 0.5) box("shed", 6, 3, 5, hx + 16, hz + 8, hr + 0.4);
    } else {
      // Control tower: a round shaft and a glass cab; a square one with a boxy cab; or a slim mast with a disc.
      let tx = X(-190 - r() * 110), tz = PAD[1] + 200 + r() * 140;
      const th = (big ? 45 : 26) + r() * (big ? 25 : 12);
      const towerKind = pick<"round" | "square" | "mast">(["round", lowTech ? 1 : 3], ["square", lowTech ? 4 : 1.5], ["mast", highTech ? 3 : 1]);
      { const [dx, dz] = standClear([[tx, tz, 14]]) ?? [0, 0]; tx += dx; tz += dz; }
      const ty = on(tx, tz);
      if (towerKind === "square") {
        const tw = big ? 10 : 7;
        box("hullLight", tw, th, tw, tx, tz);
        box("window", tw * 1.8, big ? 7 : 5, tw * 1.8, tx, tz, 0, th);
        box("steel", tw * 2, 1.5, tw * 2, tx, tz, 0, th + (big ? 7 : 5));
        beacon(tx, tz, th + (big ? 14 : 10));
      } else if (towerKind === "mast") {
        const shaft = put("steel", B.MeshBuilder.CreateCylinder("tower", { diameter: big ? 4 : 3, height: th * 1.3, tessellation: 12 }, scene));
        shaft.position.set(tx, ty + th * 0.65, tz);
        const cab = put("window", B.MeshBuilder.CreateCylinder("cab", { diameter: big ? 26 : 16, height: big ? 5 : 4, tessellation: 24 }, scene));
        cab.position.set(tx, ty + th * 1.3 + 2, tz);
        const lid = put("roof", B.MeshBuilder.CreateCylinder("roof", { diameterTop: big ? 18 : 11, diameterBottom: big ? 28 : 17, height: 2, tessellation: 24 }, scene));
        lid.position.set(tx, ty + th * 1.3 + 5, tz);
        beacon(tx, tz, th * 1.3 + 8);
      } else {
        const shaft = put("hullLight", B.MeshBuilder.CreateCylinder("tower", { diameter: big ? 9 : 6, height: th, tessellation: 16 }, scene));
        shaft.position.set(tx, ty + th / 2, tz);
        const cab = put("window", B.MeshBuilder.CreateCylinder("cab", { diameterTop: big ? 22 : 14, diameterBottom: big ? 16 : 10, height: big ? 8 : 6, tessellation: 12 }, scene));
        cab.position.set(tx, ty + th + (big ? 4 : 3), tz);
        const roof = put("steel", B.MeshBuilder.CreateCylinder("roof", { diameterTop: 4, diameterBottom: big ? 24 : 15, height: 3, tessellation: 12 }, scene));
        roof.position.set(tx, ty + th + (big ? 9.5 : 7.5), tz);
        beacon(tx, tz, th + (big ? 12 : 10));
      }
      // Hangars: half-cylinder vaults, flat-roofed sheds or domes, in a row (turned a little) to the other side.
      let hangars = Math.min(4, Math.max(1, (cls === "A" ? 4 : cls === "B" ? 3 : cls === "C" ? 2 : 1) + (r() < 0.3 ? -1 : r() < 0.3 ? 1 : 0)));
      const hangarKind = pick<"vault" | "box" | "dome">(["vault", 3], ["box", lowTech ? 5 : 1.5], ["dome", highTech ? 3 : 0.7]);
      const hw = 52 + r() * 24, hl = 70 + r() * 40, gap = 10 + r() * 20, hz0 = PAD[1] + 100 + r() * 70, turn = (r() - 0.5) * 0.5;
      // The row starts where it still ends on the apron.
      const hx0 = Math.min(210 + r() * 60, APRON_M - 60 - hw / 2 - (hangars - 1) * (hw + gap));
      const ry = turn * flip;
      const hangarAt = (i: number): [number, number] => { const along = i * (hw + gap); return [X(hx0 + along * Math.cos(turn)), hz0 + along * Math.sin(turn)]; };
      // Each as two circles along it; as many of the row as there is room for.
      const row = (n: number) => Array.from({ length: n }, (_, i) => hangarAt(i)).flatMap(([x, z]) => [-1, 1].map((e): Ring => [x + e * Math.sin(ry) * hl * 0.25, z + e * Math.cos(ry) * hl * 0.25, Math.hypot(hw / 2, hl / 4)]));
      let off = standClear(row(hangars));
      while (!off && hangars > 1) off = standClear(row(--hangars));
      for (let i = 0; i < hangars; i++) {
        const [x0, z0] = hangarAt(i), hx = x0 + (off?.[0] ?? 0), hz = z0 + (off?.[1] ?? 0), hy = on(hx, hz);
        // The door end, towards the apron.
        const dx = -Math.sin(ry), dz = -Math.cos(ry);
        if (hangarKind === "dome") {
          const d = put("hullLight", B.MeshBuilder.CreateSphere("hangarDome", { diameter: hw * 1.1, segments: 20, slice: 0.5 }, scene));
          d.position.set(hx, hy, hz);
          const door = put("steel", B.MeshBuilder.CreateBox("hangarDoor", { width: hw * 0.45, height: hw * 0.26, depth: 1 }, scene));
          door.position.set(hx, hy + hw * 0.13, hz - hw * 0.53);
          box("window", hw * 0.4, 1, 1, hx, hz - hw * 0.53 - 0.6, 0, hw * 0.28);
        } else if (hangarKind === "box") {
          const hh = hw * (0.38 + r() * 0.12);
          box("hullLight", hw, hh, hl, hx, hz, ry);
          box("roof", hw + 2, 1.5, hl + 2, hx, hz, ry, hh);
          const door = put("steel", B.MeshBuilder.CreateBox("hangarDoor", { width: hw * 0.75, height: hh * 0.8, depth: 1 }, scene));
          door.rotation.y = ry;
          door.position.set(hx + dx * (hl / 2 + 0.6), hy + hh * 0.4, hz + dz * (hl / 2 + 0.6));
        } else {
          const h = put("hullLight", B.MeshBuilder.CreateCylinder("hangar", { diameter: hw, height: hl, tessellation: 24, arc: 0.5, enclose: true }, scene));
          // The half on +z of a cylinder about y, turned to lie along z with its curve uppermost, then turned with the row.
          h.rotation.set(Math.PI / 2, ry, 0);
          h.position.set(hx, hy, hz);
          const door = put("steel", B.MeshBuilder.CreateBox("hangarDoor", { width: hw * 0.7, height: hw * 0.32, depth: 1 }, scene));
          door.rotation.y = ry;
          door.position.set(hx + dx * (hl / 2 + 0.6), hy + hw * 0.16, hz + dz * (hl / 2 + 0.6));
        }
      }
      // Fuel: spheres on legs, long tanks lying on cradles, or upright tanks; more at A and B.
      const tanks = big ? 2 + Math.floor(r() * 3) : 1 + (r() < 0.4 ? 1 : 0);
      const tankKind = pick<"sphere" | "bullet" | "upright">(["sphere", big ? 3 : 0.5], ["bullet", 2], ["upright", big ? 1.5 : 3]);
      const fx0 = 60 + r() * 120, fz0 = PAD[1] + 300 + r() * 80;
      const apart = tankKind === "bullet" ? 20 : 34, [fdx, fdz] = standClear(Array.from({ length: tanks }, (_, i): Ring => [X(fx0 + i * apart), fz0, tankKind === "bullet" ? 30 : 19])) ?? [0, 0];
      for (let i = 0; i < tanks; i++) {
        const fx = X(fx0 + i * apart) + fdx, fz = fz0 + fdz + (r() - 0.5) * 8;
        if (tankKind === "sphere") {
          const s = put("tank", B.MeshBuilder.CreateSphere("tank", { diameter: 22 + r() * 8, segments: 16 }, scene));
          s.position.set(fx, on(fx, fz) + 20, fz);
          for (const [lx, lz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]] as const) box("steel", 1.2, 14, 1.2, fx + lx, fz + lz);
        } else if (tankKind === "bullet") {
          const t = put("tank", B.MeshBuilder.CreateCapsule("tank", { radius: 6, height: 40 + r() * 12, tessellation: 16 }, scene));
          t.rotation.x = Math.PI / 2;
          t.position.set(fx, on(fx, fz) + 9, fz);
          for (const dz of [-12, 12]) box("steel", 9, 4, 2, fx, fz + dz);
        } else {
          const th2 = 14 + r() * 10;
          const t = put("tank", B.MeshBuilder.CreateCylinder("tank", { diameter: 12 + r() * 6, height: th2, tessellation: 16 }, scene));
          t.position.set(fx, on(fx, fz) + th2 / 2, fz);
        }
      }
      // The terminal at A and B: a vaulted hall with a glass front; stepped blocks; or a low dome, its front lit.
      if (big) {
        let kx = X(-40 + (r() - 0.5) * 140), kz = PAD[1] + 400 + r() * 90;
        const kw = (cls === "A" ? 220 : 150) + r() * 80, kd = 48 + r() * 16, kh = 13 + r() * 8;
        const terminal = pick<"vault" | "stepped" | "dome">(["vault", 3], ["stepped", lowTech ? 4 : 2], ["dome", highTech ? 3 : 0.6]);
        // The hall as circles along it, the doors' canopy with it; a dome as one.
        const halls = Math.ceil(kw / kd), part = kw / halls;
        const [kdx, kdz] = standClear(terminal === "dome" ? [[kx, kz - 7, kw * 0.36 + 7]] : Array.from({ length: halls }, (_, i): Ring => [kx - kw / 2 + (i + 0.5) * part, kz - 5, Math.hypot(part / 2, kd / 2) + 5])) ?? [0, 0];
        kx += kdx;
        kz += kdz;
        const y0 = on(kx, kz);
        if (terminal === "dome") {
          box("concrete", kw * 0.75, 1.2, kw * 0.75, kx, kz);
          const d = put("roof", B.MeshBuilder.CreateSphere("terminalDome", { diameter: kw * 0.7, segments: 24, slice: 0.5 }, scene));
          d.scaling.y = 0.45;
          d.position.set(kx, y0 + 1.2, kz);
          // Its glass front stands just before the dome's foot: set back into the curve, the two crossed at so shallow
          // an angle that they took turns to show along an arch, flickering (the user's, 13 December 2026).
          const glass = put("glass", B.MeshBuilder.CreatePlane("terminalGlass", { width: kw * 0.26, height: kh * 0.7 }, scene));
          glass.position.set(kx, y0 + 1.2 + kh * 0.35, kz - kw * 0.35 - 0.6);
        } else if (terminal === "stepped") {
          box("concrete", kw + 16, 1.2, kd + 20, kx, kz);
          box("hullLight", kw, kh, kd, kx, kz, 0, 1.2);
          box("hullLight", kw * 0.6, kh * 0.8, kd * 0.7, kx + (r() - 0.5) * kw * 0.3, kz + kd * 0.1, 0, 1.2 + kh);
          box("roof", kw + 2, 1.2, kd + 2, kx, kz, 0, 1.2 + kh);
          const glass = put("glass", B.MeshBuilder.CreatePlane("terminalGlass", { width: kw * 0.9, height: kh * 0.6 }, scene));
          glass.position.set(kx, y0 + 1.2 + kh * 0.45, kz - kd / 2 - 0.4);
        } else {
          box("concrete", kw + 16, 1.2, kd + 20, kx, kz);
          box("hullLight", kw, kh, kd, kx, kz, 0, 1.2);
          const glass = put("glass", B.MeshBuilder.CreatePlane("terminalGlass", { width: kw * 0.94, height: kh - 3 }, scene));
          glass.position.set(kx, y0 + 1.2 + (kh - 3) / 2 + 0.5, kz - kd / 2 - 0.4);
          const roof = put("roof", B.MeshBuilder.CreateCylinder("terminalRoof", { diameter: kd + 14, height: kw + 14, tessellation: 32, arc: 0.5, enclose: true }, scene));
          // Lying along the hall, its curve uppermost (as the hangars), and flattened to a shallow vault.
          roof.rotation.set(Math.PI / 2, Math.PI / 2, 0);
          roof.scaling.z = 0.28;
          roof.position.set(kx, y0 + 1.2 + kh, kz);
        }
        // The doors' canopy, on two posts.
        const front = terminal === "dome" ? kz - kw * 0.35 : kz - kd / 2;
        box("steel", 60, 1, 14, kx, front - 7, 0, 8);
        for (const px of [-27, 27]) box("steel", 0.8, 8, 0.8, kx + px, front - 13);
      }
      // Cranes at A (and some B): a lattice tower with a jib, here and there.
      const cranes = cls === "A" ? 1 + Math.floor(r() * 3) : cls === "B" && r() < 0.4 ? 1 : 0;
      for (let i = 0; i < cranes; i++) {
        let cx = X(i % 2 ? -260 - r() * 80 : 140 + r() * 60), cz = PAD[1] + 130 + r() * 90;
        const ch = 36 + r() * 20, jib = 30 + r() * 25, jr = r() * Math.PI * 2;
        { const [dx, dz] = standClear([[cx, cz, 6]]) ?? [0, 0]; cx += dx; cz += dz; }
        box("crane", 3, ch, 3, cx, cz);
        box("crane", jib, 2.5, 2.5, cx + Math.cos(jr) * jib * 0.3, cz - Math.sin(jr) * jib * 0.3, jr, ch - 2);
      }
    }
  }
  // The town beyond the port, laid out in streets: a grid of plots turned to face the port, tallest at
  // its centre and falling away to low blocks at its edge, on dry ground only. Its size follows the
  // population digit; nobody lives at a 0 and an X port has no town to serve.
  const dry = (x: number, z: number) => g.seaM === null || groundAt(g, x - PAD[0], z - PAD[1]) > g.seaM + 3;
  const townAt: [number, number] | null = town ? [town.x, town.z] : null;
  if (town) {
    const radius = town.radius;
    {
      const [cx, cz] = [town.x, town.z], ry = Math.atan2(PAD[0] - cx, PAD[1] - cz);
      const cos = Math.cos(ry), sin = Math.sin(ry), plot = 64, n = Math.ceil(radius / plot);
      let placed = 0;
      for (let i = -n; i <= n && placed < 900; i++) for (let j = -n; j <= n && placed < 900; j++) {
        const lx = i * plot, lz = j * plot, f = Math.hypot(lx, lz) / radius;
        if (f > 1 || r() > 0.92 - f * 0.45) continue;
        const x = cx + lx * cos + lz * sin, z = cz - lx * sin + lz * cos;
        if (!dry(x, z)) continue;
        const w = 30 + r() * 22, d = 30 + r() * 22;
        const h = 9 + Math.pow(1 - f, 2.4) * pop * 16 * (0.45 + r() * 0.8);
        tower(x, z, w, d, h, ry);
        placed++;
      }
    }
  }
  // A road from the apron's edge to the town, following the ground.
  if (townAt) {
    const [tx, tz] = townAt, len = Math.hypot(tx - PAD[0], tz - PAD[1]);
    const ux = (tx - PAD[0]) / len, uz = (tz - PAD[1]) / len, half = 7;
    const left: B.Vector3[] = [], right: B.Vector3[] = [];
    for (let t = APRON_M - 60; t <= len; t += 40) {
      const x = PAD[0] + ux * t, z = PAD[1] + uz * t, y = on(x, z) + 0.25;
      left.push(new B.Vector3(x - uz * half, y, z + ux * half));
      right.push(new B.Vector3(x + uz * half, y, z - ux * half));
    }
    if (left.length > 1) put("road", B.MeshBuilder.CreateRibbon("road", { pathArray: [left, right], sideOrientation: B.Mesh.DOUBLESIDE }, scene));
  }
  const out: B.Mesh[] = [];
  for (const [kind, ms] of Object.entries(parts)) {
    const m = mergeFixed(ms, `landed-${kind}`);
    m.material = mats[kind]!;
    m.isPickable = false;
    m.receiveShadows = true;
    out.push(m);
  }
  return out;
}

/** Smooth noise, 0 to 1, that repeats every `n` pixels: `cells` lumps across. */
function tiledNoise(n: number, cells: number, r: () => number): Float32Array {
  const at = Array.from({ length: cells * cells }, () => r()), out = new Float32Array(n * n);
  const v = (x: number, y: number) => at[(y % cells) * cells + (x % cells)]!;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * cells, fy = (y / n) * cells, ix = Math.floor(fx), iy = Math.floor(fy), ux = fx - ix, uy = fy - iy;
    const sx = ux * ux * (3 - 2 * ux), sy = uy * uy * (3 - 2 * uy);
    const lo = v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx, hi = v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx;
    out[y * n + x] = lo * (1 - sy) + hi * sy;
  }
  return out;
}

/** The size of a tile of the ground's textures, m: the soft mottle (groundMeshes' uvs), and the clumps and stones over it. */
const MOTTLE_M = 40, GRAIN_M = 9;

/** A soft grey mottle, tiled small over the ground: light around 1, so it shades the colours without tinting them. */
function mottleTexture(scene: B.Scene): B.RawTexture {
  const n = 256, r = rngFor(5), soft = tiledNoise(n, 16, r), px = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.round(255 * (0.82 + 0.18 * soft[i]!) * (0.94 + r() * 0.06));
    px[i * 4 + 3] = 255;
  }
  return groundTexture(px, n, scene);
}
function groundTexture(px: Uint8Array, n: number, scene: B.Scene): B.RawTexture {
  const t = B.RawTexture.CreateRGBATexture(px, n, n, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 8;
  return t;
}

/**
 * The ground close to: clumps, grit and scattered stones, a tile every GRAIN_M, as Babylon's detail map has them (red how
 * light, green and alpha the lie of the surface down and across, blue how rough). Its smaller copies come out level and
 * plain, so it is gone by a few hundred metres and the ground's own shape is left.
 */
function grainTexture(scene: B.Scene): B.RawTexture {
  const n = 512, r = rngFor(17), h = new Float32Array(n * n), px = new Uint8Array(n * n * 4);
  ([[7, 0.4], [17, 0.3], [41, 0.2], [97, 0.12], [211, 0.06]] as const).forEach(([cells, a]) => tiledNoise(n, cells, r).forEach((v, i) => { h[i]! += a * v; }));
  // Stones, a few centimetres to a third of a metre across, more small than large, each an uneven lump half sunk in the ground.
  const stone = new Float32Array(n * n);
  for (let k = 0; k < 300; k++) {
    const x0 = r() * n, y0 = r() * n, rad = 1 + r() ** 5 * 7, tall = 0.03 + rad * 0.02, turn = r() * Math.PI, long = 0.55 + r() * 0.4, light = -0.6 + r() * 1.2;
    const lobes = [2, 3, 5].map((m) => [m, r() * Math.PI * 2, 0.16 * r()] as const), ct = Math.cos(turn), st = Math.sin(turn);
    for (let y = Math.floor(y0 - rad * 1.5); y <= y0 + rad * 1.5; y++) for (let x = Math.floor(x0 - rad * 1.5); x <= x0 + rad * 1.5; x++) {
      const u = (x - x0) * ct + (y - y0) * st, v = ((y - y0) * ct - (x - x0) * st) / long, way = Math.atan2(v, u);
      const d = Math.hypot(u, v) / (rad * lobes.reduce((a, [m, at, by]) => a + by * Math.sin(m * way + at), 1));
      if (d >= 1) continue;
      const i = ((y + n) % n) * n + ((x + n) % n);
      h[i] = h[i]! + tall * Math.min(1, (1 - d) * 2.2) * (0.8 + 0.2 * r()); stone[i] = light;
    }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!, dy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
    // Rising the way the map runs, not falling: with this scene's left-handed axes Babylon lights it the right way round so (tried with plain domes).
    const nx = dx * 7, ny = dy * 7, l = Math.hypot(nx, ny, 1);
    px[i * 4] = Math.max(0, Math.min(255, 128 + (h[i]! - 0.54) * 170 + stone[i]! * 22));
    px[i * 4 + 1] = 128 + 127 * (ny / l);
    px[i * 4 + 2] = 128;
    px[i * 4 + 3] = 128 + 127 * (nx / l);
  }
  return groundTexture(px, n, scene);
}

/** The apron's concrete: slabs with dark joints and a little staining, tiled every 40 m. */
function apronMaterial(scene: B.Scene): B.PBRMaterial {
  const n = 256;
  const t = new B.DynamicTexture("landedApronTex", { width: n, height: n }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  const r = rngFor(13);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const k = 150 + Math.round(r() * 22);
    c.fillStyle = `rgb(${k},${k},${k + 3})`;
    c.fillRect(x * 64, y * 64, 64, 64);
  }
  for (let i = 0; i < 40; i++) {
    c.fillStyle = `rgba(60,55,50,${0.05 + r() * 0.08})`;
    c.beginPath(); c.ellipse(r() * n, r() * n, 4 + r() * 20, 3 + r() * 12, r() * 3, 0, Math.PI * 2); c.fill();
  }
  c.strokeStyle = "rgba(40,40,40,0.8)";
  c.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, n); c.moveTo(0, i * 64); c.lineTo(n, i * 64); c.stroke(); }
  t.update();
  t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
  t.uScale = t.vScale = 8;
  const m = new B.PBRMaterial("landedApron", scene);
  m.albedoTexture = t;
  m.metallic = 0;
  m.roughness = 0.9;
  m.environmentIntensity = 0.2;
  return m;
}

/** A pad's markings: a yellow ring and cross on the concrete, and nothing else (alpha). */
function markingMaterial(scene: B.Scene): B.StandardMaterial {
  const n = 512;
  const t = new B.DynamicTexture("landedPadMarks", { width: n, height: n }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  c.clearRect(0, 0, n, n);
  c.strokeStyle = "rgba(235,190,40,0.95)";
  c.lineWidth = 14;
  c.beginPath(); c.arc(n / 2, n / 2, n * 0.44, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 6;
  c.beginPath(); c.arc(n / 2, n / 2, n * 0.3, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 16;
  c.beginPath(); c.moveTo(n / 2, n * 0.28); c.lineTo(n / 2, n * 0.72); c.moveTo(n * 0.28, n / 2); c.lineTo(n * 0.72, n / 2); c.stroke();
  t.hasAlpha = true;
  t.update();
  const m = new B.StandardMaterial("landedPadMarkMat", scene);
  m.diffuseTexture = t;
  m.useAlphaFromDiffuseTexture = true;
  m.specularColor = B.Color3.Black();
  m.zOffset = -2;
  return m;
}

/** A building's lit windows: rows of warm lights on a dark face, tiled over its walls. */
function windowsTexture(scene: B.Scene): B.DynamicTexture {
  const t = new B.DynamicTexture("landedTownWindows", { width: 256, height: 256 }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  c.fillStyle = "#000";
  c.fillRect(0, 0, 256, 256);
  const r = rngFor(77);
  // 16 windows across and 12 floors up, with a dark margin at the edges (a roof samples its corner).
  for (let y = 8; y < 240; y += 20) for (let x = 6; x < 246; x += 16) {
    if (r() < 0.45) continue;
    const warm = r();
    c.fillStyle = warm < 0.7 ? "rgba(255,214,150,0.95)" : "rgba(190,220,255,0.9)";
    c.fillRect(x, y, 9, 10);
  }
  t.update();
  t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE;
  return t;
}

/** The terminal's glass wall: tall panes between thin mullions, lit from inside. */
function glassMaterial(scene: B.Scene): B.StandardMaterial {
  const t = new B.DynamicTexture("landedTerminalGlass", { width: 512, height: 64 }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  const grad = c.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, "rgb(150,175,200)");
  grad.addColorStop(1, "rgb(230,215,170)");
  c.fillStyle = grad;
  c.fillRect(0, 0, 512, 64);
  c.fillStyle = "rgb(40,44,50)";
  for (let x = 0; x < 512; x += 16) c.fillRect(x, 0, 2, 64);
  c.fillRect(0, 30, 512, 2);
  t.update();
  const m = new B.StandardMaterial("landedTerminalGlassMat", scene);
  m.emissiveTexture = t;
  m.diffuseColor = B.Color3.Black();
  m.disableLighting = true;
  m.backFaceCulling = false;
  return m;
}

/**
 * A port's own colours, from its seed: the buildings' walls and roofs, the fuel tanks and the cranes, each from a
 * short list of plausible finishes (house rule on looks). Low-tech ports lean to concrete and rust, high-tech to white.
 */
function tintPort(mats: Record<string, B.Material>, seed: number, tl: number): void {
  const r = rngFor(seed ^ 0x7a11);
  const of = <T,>(list: T[]) => list[Math.floor(r() * list.length)]!;
  const walls: [number, number, number][] = tl <= 8
    ? [[0.62, 0.6, 0.56], [0.55, 0.5, 0.44], [0.66, 0.64, 0.6], [0.5, 0.52, 0.5]]
    : tl >= 12 ? [[0.86, 0.87, 0.89], [0.78, 0.82, 0.86], [0.82, 0.8, 0.74], [0.72, 0.73, 0.75]]
    : [[0.72, 0.73, 0.75], [0.78, 0.74, 0.66], [0.6, 0.66, 0.72], [0.66, 0.68, 0.62], [0.8, 0.8, 0.8]];
  const roofs: [number, number, number][] = [[0.62, 0.64, 0.67], [0.55, 0.3, 0.22], [0.25, 0.32, 0.45], [0.3, 0.42, 0.35], [0.85, 0.85, 0.86], [0.2, 0.21, 0.23]];
  const tanks: [number, number, number][] = [[0.85, 0.86, 0.88], [0.86, 0.55, 0.2], [0.55, 0.57, 0.6], [0.8, 0.78, 0.6]];
  const cranes: [number, number, number][] = [[0.85, 0.62, 0.12], [0.75, 0.15, 0.1], [0.2, 0.4, 0.75], [0.85, 0.85, 0.85]];
  const set = (k: string, c: [number, number, number]) => { (mats[k] as B.PBRMaterial).albedoColor = new B.Color3(...c); };
  set("hullLight", of(walls)); set("roof", of(roofs)); set("tank", of(tanks)); set("crane", of(cranes));
}

export function buildLanded(scene: B.Scene, addOutside: (m: B.AbstractMesh) => void, sunlight: B.DirectionalLight): {
  dome: B.Mesh; meshes: B.AbstractMesh[]; show(look: WorldLook | null): void; setSun(altitude: number, toSun: B.Vector3): void;
  /** The sun's colour here (its star's). */
  setStar(c: B.Color3): void;
  /** Whether the quality setting allows the port's shadows. */
  setShadows(on: boolean): void;
  /**
   * Coming down: the ground for `look` built ahead, not shown, and its shaders made over the next frames, so the ground
   * taking over from the world seen from space is not a blackout of a few seconds while they are (show).
   */
  prepare(look: WorldLook): void;
  /**
   * The colours of the ground built for `g` (prepare, show), point by point as its rings have them (RGBA, 0 to 1),
   * varied as the ground's own view varies them (groundMeshes); null until it is built.
   */
  groundColours(g: PortGround): Float32Array | null;
  /** Returns the ground's tip as drawn (a rotation about x, radians), the pitch and any lift to clear the hills. */
  setDescent(alt: number, ahead: number, pitch: number, haze: number, clear?: number): number;
  hover(glide: (ahead: number) => number, climb: number): Hover | null;
  /** How far over the ground (or the sea) shown a point of the scene is, m; Infinity with no ground shown. */
  over(p: B.Vector3): number;
} {
  // Everything outside on the ground hangs from `root`, which is moved and tipped round the eye coming down
  // (setDescent); `scaler`, at the eye, draws it all smaller round the eye when high up.
  const scaler = new B.TransformNode("landedScale", scene);
  scaler.position.copyFrom(EYE);
  const root = new B.TransformNode("landed", scene);
  root.parent = scaler;
  root.position.copyFrom(EYE.scale(-1));
  const shipModels = ShipModels.of(scene);
  const pbr = (name: string, rgb: Rgb, metal = 0, rough = 0.85) => pbrMat(scene, name, rgb, metal, rough, 0.25);
  const glow = (name: string, rgb: Rgb) => glowMat(scene, name, rgb);
  const groundMat = pbr("landedGround", [1, 1, 1], 0, 0.95);
  groundMat.environmentIntensity = 0.15;
  // A fine mottle under the vertex colours, so the ground near the ship isn't a smooth sheet.
  groundMat.albedoTexture = mottleTexture(scene);
  const grain = grainTexture(scene);
  grain.uScale = grain.vScale = MOTTLE_M / GRAIN_M;
  // Turned, so its rows do not line up with the mottle's.
  grain.wAng = 0.6;
  Object.assign(groundMat.detailMap, { texture: grain, isEnabled: true, diffuseBlendLevel: 0.55, roughnessBlendLevel: 0, bumpLevel: 1 });
  const seaMat = pbr("landedSeaMat", [0.05, 0.12, 0.2], 0, 0.08);
  seaMat.environmentIntensity = 0.6;
  seaMat.alpha = 0.92;
  const townMat = pbr("landedTown", [0.32, 0.33, 0.36], 0.2, 0.7);
  townMat.emissiveTexture = windowsTexture(scene);
  townMat.emissiveColor = new B.Color3(0.9, 0.9, 0.9);
  const mats: Record<string, B.Material> = {
    concrete: pbr("landedPad", [0.34, 0.35, 0.37], 0, 0.85),
    apron: apronMaterial(scene),
    marking: markingMaterial(scene),
    hull: pbr("landedHull", [0.5, 0.52, 0.55], 0.5, 0.45),
    hullLight: pbr("landedBuilding", [0.72, 0.73, 0.75], 0.2, 0.5),
    steel: pbr("landedSteel", [0.35, 0.36, 0.38], 0.8, 0.4),
    roof: pbr("landedRoof", [0.62, 0.64, 0.67], 0.1, 0.55),
    tank: pbr("landedTank", [0.85, 0.86, 0.88], 0.3, 0.35),
    shed: pbr("landedShed", [0.45, 0.4, 0.34], 0, 0.8),
    crane: pbr("landedCrane", [0.85, 0.62, 0.12], 0.4, 0.5),
    window: glow("landedWindows", [0.9, 0.85, 0.65]),
    lamp: glow("landedLamp", [1, 0.75, 0.35]),
    beacon: glow("landedBeacon", [1, 0.15, 0.1]),
    drive: glow("landedDrive", [0.35, 0.55, 0.9]),
    town: townMat,
    glass: glassMaterial(scene),
    road: pbr("landedRoad", [0.09, 0.09, 0.1], 0, 0.75),
  };

  for (const m of [groundMat, seaMat, ...Object.values(mats)]) farSqueeze(m);

  // The sky: a dome over everything outside, beyond the furthest ground (drawn pulled in to 18,500: farsqueeze.ts).
  const dome = B.MeshBuilder.CreateSphere("landedSky", { diameter: 2 * SKY_M, segments: 32, sideOrientation: B.Mesh.BACKSIDE }, scene);
  const air = airSky(scene);
  dome.material = air.mat;
  dome.parent = root;
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.applyFog = false;
  // The sea mirrors the sky, not the scene's environment (a hangar's interior, there for the bridge's own metal):
  // a small probe that sees the dome alone, rendered again only when the sky is repainted (paint).
  const seaSky = new B.ReflectionProbe("landedSeaSky", 32, scene, true);
  seaSky.refreshRate = B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  seaSky.renderList!.push(dome);
  seaSky.position.copyFrom(EYE);
  seaMat.reflectionTexture = seaSky.cubeTexture;

  // Light from the sky (and back off the ground) for what stands outside, so the faces turned from the
  // sun aren't black. It lights the landed scene alone: the bridge has its own lamps.
  const skylight = new B.HemisphericLight("landedSkylight", new B.Vector3(0, 1, 0), scene);
  skylight.specular = B.Color3.Black();
  skylight.setEnabled(false);

  let built: B.Mesh[] = [];
  let star = new B.Color3(1, 0.95, 0.86);
  /**
   * The sun's shadows over the port: one map of the ground round the ship, drawn again only when the sun has moved, the
   * port has changed or the ground is moving (coming down). Made at the first landing.
   */
  let shadows: B.ShadowGenerator | null = null, shadowsOn = false;
  const shadedFrom = new B.Vector3(0, 0, 0);
  let stale = false;
  const staleShadows = () => { stale = true; };
  const makeShadows = () => {
    if (shadows) return;
    shadows = new B.ShadowGenerator(2048, sunlight);
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = B.ShadowGenerator.QUALITY_LOW;
    shadows.bias = 0.0012;
    // The map's dots are 0.6 m across: less than this and a wall nearly edge-on to the sun shades itself in stripes.
    shadows.normalBias = 0.8;
    sunlight.autoUpdateExtends = false;
    sunlight.orthoLeft = sunlight.orthoBottom = -SHADED_M;
    sunlight.orthoRight = sunlight.orthoTop = SHADED_M;
    sunlight.shadowMinZ = 1;
    sunlight.shadowMaxZ = 4000;
    shadows.getShadowMap()!.refreshRate = B.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  };
  // Once the frame has put the ground and the sun where they go.
  scene.onBeforeActiveMeshesEvaluationObservable.add(() => {
    if (!stale) return;
    stale = false;
    const on = shadowsOn && shownLook !== null;
    if (on) makeShadows();
    sunlight.shadowEnabled = on;
    if (!on || !shadows) return;
    const map = shadows.getShadowMap()!;
    map.renderList = [...built.filter((m) => CASTS.test(m.name) && !m.isDisposed()), ...parked.flatMap((b) => b.meshes)];
    // Over the pad, wherever the ground is drawn now, back towards the sun.
    const mid = B.Vector3.TransformCoordinates(new B.Vector3(PAD[0], GROUND_Y, PAD[1] + 120), root.computeWorldMatrix(true));
    sunlight.position.copyFrom(mid.subtract(sunlight.direction.normalizeToNew().scale(2000)));
    map.resetRefreshCounter();
  });
  /** The ground shown, and how its wild site is come down to (hoverOf), worked out when first asked for. */
  let groundShown: PortGround | null = null, hoverFor: PortGround | null = null, hovering: Hover | null = null;
  // The parked ships, whole: their meshes are in `built` too, but their roots (and the model's own root) go only with these.
  let parked: ShipBody[] = [];
  let builtFor: WorldLook | null = null;
  /**
   * Coming down, the ground built ahead (prepare): the meshes whose shaders are still to be made, some each frame, as
   * they will be drawn (lit by the sky, and in the haze where there is air: each makes shaders of its own). Babylon
   * makes them as each is first drawn, about three seconds' worth on the ground's first frame, which went black
   * (and the haze's for the bridge's own, another two).
   */
  let warming: B.AbstractMesh[] = [], warmFor: WorldLook | null = null, warmTries = 0;
  scene.onBeforeRenderObservable.add(() => {
    if (!warming.length || shownLook || !warmFor) return;
    const fogNow = scene.fogMode;
    if (warmFor.atmosphere > 1) scene.fogMode = B.Scene.FOGMODE_LINEAR;
    skylight.setEnabled(true);
    if (shadowsOn) { makeShadows(); sunlight.shadowEnabled = true; }
    const t0 = performance.now(), left: B.AbstractMesh[] = [];
    for (const m of warming) {
      if (m.isDisposed()) continue;
      if (performance.now() - t0 > 25 || !m.isReady(true)) left.push(m);
    }
    skylight.setEnabled(false);
    sunlight.shadowEnabled = false;
    scene.fogMode = fogNow;
    warming = ++warmTries < 300 ? left : [];
  });
  const fogWas = { mode: scene.fogMode, start: scene.fogStart, end: scene.fogEnd, colour: scene.fogColor.clone() };

  scaler.setEnabled(false);
  /** The look shown, the sun's height its sky was last painted for (radians), and painting it. */
  let shownLook: WorldLook | null = null, paintedAlt = NaN;
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
  /**
   * The sky for the sun's height (house rule on how it looks): the air's own colours by day; at twilight (the sun
   * within about 8 degrees of the horizon) a darker zenith and a warm horizon; at night all but clear, so the stars
   * show through, and the light and haze dim with it. Without air (0-1) the sky is always night: black, with stars.
   */
  const paint = (look: WorldLook, alt: number) => {
    const a = look.atmosphere;
    const { zen, hor, alphaDay, diffuse, intensity } = groundSkyOf(a);
    const day = easeBetween(-0.1, 0.14, alt), twilight = Math.max(0, 1 - Math.abs(alt) / 0.14);
    const zenNow = mix([4, 6, 14], zen, day), horNow = mix(mix([8, 12, 24], hor, day), [250, 160, 100], twilight * 0.35);
    const alpha = alphaDay > 0 ? alphaDay * (0.06 + 0.94 * day) : 0;
    // Cloud where the world has any seen from space, more or less of it by the world; a wisp or two in other fair air.
    const cloud = a < 4 ? 0 : look.cloudy ? 0.3 + 0.6 * ((look.portSeed >>> 5) % 97) / 97 : 0.12;
    air.paint(zenNow, horNow, alpha, day, alphaDay > 0 ? twilight : 0, cloud);
    dome.setEnabled(alpha > 0.01);
    seaSky.cubeTexture.resetRefreshCounter();
    // The skylight: the sky's own colour from above, the ground's from below; faint without air, and at night.
    skylight.diffuse = new B.Color3(...diffuse);
    skylight.groundColor = look.ground.scale(0.6);
    skylight.intensity = intensity * (0.12 + 0.88 * day);
    // Haze at the far edge, the colour of the horizon; none without air.
    if (alphaDay > 0) {
      const [hr, hg, hb] = horNow.map((v) => v / 255) as [number, number, number];
      scene.fogMode = B.Scene.FOGMODE_LINEAR;
      scene.fogColor = new B.Color3(hr * 0.75, hg * 0.75, hb * 0.75);
      fogBase = [a <= 5 ? 9000 : 5000, PULLED_TO_M + 1500];
      applyHaze();
    } else scene.fogMode = B.Scene.FOGMODE_NONE;
    paintedAlt = alt;
  };
  /**
   * The ground and sea keep their place frozen (groundMeshes): worked out again from the root whenever it moves
   * (coming down: setDescent) and once they hang from it. Else ground built partway down stayed where it was then,
   * high up and tipped, after landing.
   */
  const refreeze = () => {
    scaler.computeWorldMatrix(true);
    root.computeWorldMatrix(true);
    for (const m of built) if (m.isWorldMatrixFrozen) m.freezeWorldMatrix();
  };
  // Coming down (setDescent): the haze thicker high up, as if coming down out of it.
  // Climbing out (setDescent `clear`): the air thinning below her, the haze drawn far off and the sky fading out.
  let fogBase: [number, number] = [5000, PULLED_TO_M + 1500], haze = 0, clear = 0, high = 0;
  /**
   * Over the ground (coming down, on it, going up), the eye's near plane pushed out to FLYING_NEAR_M (nothing of the
   * bridge is that near: the captain's chair, behind, is 0.44 m off), and back as it was in space. At 5 cm the depth
   * buffer was too coarse out on the ground to tell the sea from the sea bed below it or the low land behind it, which
   * then took turns to show from frame to frame: the picture shimmered (the user's "blurring/shaking", 13 December
   * 2026); and on the ground, a terminal's glass front from its dome.
   */
  let nearWas: number | null = null;
  const nearFor = (flying: boolean) => {
    const cam = scene.activeCamera;
    if (!cam) return;
    if (flying && nearWas === null) { nearWas = cam.minZ; cam.minZ = Math.max(cam.minZ, FLYING_NEAR_M); }
    else if (!flying && nearWas !== null) { cam.minZ = nearWas; nearWas = null; }
  };
  const applyHaze = () => {
    // Both ends pushed out alike as she climbs (squaring the start's factor put it past the end, fogging the bridge).
    const k = 1 - 0.93 * haze, far = 1 / (1 - 0.9 * clear);
    // High up (`high`, 0 low down to 1 from about 30 km), what is near is drawn nearer still (the scaler) and the
    // haze is kept to the far ground towards the horizon, in the band the squeeze draws it in.
    const s = fogBase[0] * k * k * far, e = fogBase[1] * k * far;
    scene.fogStart = s + (SQUEEZE_FAR - 3000 - s) * high;
    scene.fogEnd = e + (PULLED_TO_M + 600 - e) * high;
  };
  /** The ground and the port for `look`: built once for each world (prepare, show). */
  const build = (look: WorldLook) => {
    builtFor = look;
    for (const b of parked) b.dispose();
    parked = [];
    for (const m of built) if (!m.isDisposed()) m.dispose();
    // The world's own seed, so no two ports are alike (worlds of one size, population and class used to share one).
    const seed = look.portSeed || Math.round((look.diameterKm * 1000 + look.population * 7 + look.portClass.charCodeAt(0)) % 2147483647);
    tintPort(mats, seed, look.tl);
    const ground = look.port ?? planetoidGround(seed, look.belt ? new B.Color3(0.55, 0.5, 0.46) : look.ground);
    groundShown = ground;
    // Beside a settlement in the wilds (look.town): its size from its people, as a population digit (at least 2).
    const pop = look.town ? Math.max(2, Math.min(10, Math.floor(Math.log10(Math.max(1, look.town.people))))) : look.population;
    const town = townSite(ground, look.portClass, pop, seed, look.town?.km);
    const parkedShips: Parked[] = [];
    built = [...groundMeshes(scene, ground, groundMat, seaMat, town), ...portMeshes(scene, ground, look.portClass, pop, look.tl, seed, mats, town, parkedShips)];
    for (const m of built) { m.parent = root; addOutside(m); }
    refreeze();
    skylight.includedOnlyMeshes = [...built];
    // The parked ships' hulls, on their legs (loaded once, then copied).
    const forLook = look;
    for (const [k, p] of parkedShips.entries()) {
      const { model, len, plan } = parkedShip(p, !!look.corsair);
      void shipModels.make(model, len, `parkedShip${k}`, plan).then((b) => {
        if (builtFor !== forLook) { b.dispose(); return; }
        // On four landing legs, reaching up into the hull from the pad.
        const legMesh = legsFor(scene, b, plan ?? model, `parkedLegs${k}`, mats.steel!);
        parked.push(b);
        for (const n of [b.root, legMesh]) {
          n.parent = root;
          n.position.set(p.x, p.y + standsAt(b), p.z);
          n.rotation.y = p.ry;
        }
        for (const m of [...b.meshes, legMesh]) { addOutside(m); built.push(m as B.Mesh); if (!shownLook) warming.push(m); }
        skylight.includedOnlyMeshes = [...built];
        staleShadows();
      });
    }
    if (ground.seaM !== null) seaMat.albedoColor = new B.Color3(...seaAlbedoOf(ground));
  };
  return {
    dome,
    meshes: [dome],
    setDescent(alt, ahead, pitch, h, c = 0) {
      // Kept clear of the ground under and about her.
      if (groundShown && (alt > 0 || ahead !== 0)) ({ alt, pitch } = heldClear(groundShown, alt, ahead, pitch));
      // The ground moved and tipped round the eye rather than the ship flown: the nose down tips the ground up into
      // the window. (The sky dome is drawn round the eye wherever it is hung.)
      // A point p of the ground is drawn at R(p + off - EYE) + EYE: R the tip, about the eye.
      // `root` hangs from `scaler` at the eye, so its place is from the eye.
      root.rotation.x = -pitch;
      const tip = B.Matrix.RotationX(-pitch);
      root.position.copyFrom(B.Vector3.TransformCoordinates(new B.Vector3(-EYE.x, -alt - EYE.y, ahead - EYE.z), tip));
      // High up, all of it drawn smaller round the eye: it looks the same, and the ground below and the horizon stay
      // within the camera's reach.
      const sigma = Math.min(1, SCALE_ALT_M / Math.max(1, alt));
      scaler.scaling.setAll(sigma);
      // The sky kept its own size: drawn smaller it stood in front of the ground.
      dome.scaling.setAll(1 / sigma);
      refreeze();
      staleShadows();
      // The parked ships, too small to see from far off (and their materials are the hulls' own, not squeezed).
      const far = Math.hypot(alt, ahead) > PARKED_SEEN_M;
      for (const b of parked) if (b.root.isEnabled() === far) b.root.setEnabled(!far);
      const hi = easeBetween(SCALE_ALT_M, 30_000, alt);
      if (h !== haze || c !== clear || hi !== high) { haze = h; clear = c; high = hi; if (shownLook && shownLook.atmosphere > 1) applyHaze(); }
      // The sky fades out as she climbs, to black and the stars (space.ts shows them).
      air.fade(1 - c);
      return -pitch;
    },
    hover(glide, climb) {
      if (!groundShown?.wild) return null;
      if (hoverFor !== groundShown) { hoverFor = groundShown; hovering = hoverOf(groundShown, glide, climb); }
      return hovering;
    },
    over(p) {
      if (!shownLook || !groundShown) return Infinity;
      // The point in the ground's own frame, which is moved and tipped round the ship (setDescent).
      const at = B.Vector3.TransformCoordinates(p, B.Matrix.Invert(root.computeWorldMatrix(true)));
      return at.y - Math.max(drawnY(groundShown, at.x, at.z), groundShown.seaM === null ? -Infinity : GROUND_Y + groundShown.seaM);
    },
    setStar(c) { star = c; },
    setShadows(on) { shadowsOn = on; staleShadows(); },
    setSun(alt, toSun) {
      air.setSun(toSun, star);
      if (B.Vector3.Dot(toSun, shadedFrom) < 0.99999) { shadedFrom.copyFrom(toSun); staleShadows(); }
      if (shownLook && !(Math.abs(alt - paintedAlt) < 0.004)) paint(shownLook, alt);
    },
    groundColours(g) {
      if (builtFor?.port !== g) return null;
      const m = built.find((b) => b.name === "landedGroundMesh");
      const c = m && !m.isDisposed() ? m.getVerticesData(B.VertexBuffer.ColorKind) : null;
      return c instanceof Float32Array ? c : c ? new Float32Array(c) : null;
    },
    prepare(look) {
      if (shownLook || builtFor === look) return;
      build(look);
      // With air, the haze is on for all that is drawn, the bridge too (its consoles, the crew): theirs as well.
      const hazed = look.atmosphere > 1 ? scene.meshes.filter((m) => m.applyFog && m.isEnabled() && m.material && !built.includes(m as B.Mesh)) : [];
      warming = [dome, ...built, ...hazed];
      warmFor = look;
      warmTries = 0;
    },
    show(look) {
      scaler.setEnabled(look !== null);
      skylight.setEnabled(look !== null);
      shownLook = look;
      warming = [];
      nearFor(look !== null);
      if (!look) {
        sunlight.shadowEnabled = false;
        scene.fogMode = fogWas.mode;
        return;
      }
      paint(look, Number.isNaN(paintedAlt) ? 1 : paintedAlt);
      if (builtFor !== look) build(look);
      staleShadows();
    },
  };
}
