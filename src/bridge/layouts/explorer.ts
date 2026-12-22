import * as B from "@babylonjs/core";
import { fan, makeGlass } from "../canopy";
import { Frames } from "../frames";
import { portlight } from "../portlights";
import { ShellBuilder, glowing, surface } from "../shell";
import { buildMedallion } from "../medallion";
import { onArc, type BridgeLayout, type ConsoleSpec, type Shell } from "../layout";

/**
 * The explorer bridge (the user's, 22 December 2026): framed windows done as windows, not bars. A bay of five flat
 * walls, each with a tall pane and a smaller one leaning in above it, corners cut, set deep behind bolted brass rims
 * with a line of light in each reveal (portlights.ts). Dark green and brass, a wooden deck, leather seats. The
 * stations are in a chevron, Piloting and Astrogation at its point by the glass and the rest stepping back to each
 * side, so from the captain's raised chair nobody hides anybody's console and the way ahead is clear.
 *
 * World metres, built in code. The bay is on a circle of radius LOW_R round C.
 */
const C: [number, number] = [3.2, -0.9];
const deg = (d: number) => (d * Math.PI) / 180;
const BAYS = [-75, -45, -15, 15, 45, 75].map(deg);
/** The wall's heights and how far out it is at each: the sill, the eave between the two tiers, the roof. */
const SILL = 0.42, EAVE = 2.95, ROOF = 4.2;
const LOW_R = 6.7, EAVE_R = 6.5, ROOF_R = 4.7;
const BACK = -5.2;
const CAPTAIN: [number, number] = [3.2, -3.6];
const DAIS_Y = 0.5;

async function build(scene: B.Scene): Promise<Shell> {
  const s = new ShellBuilder(scene);
  const green = surface(scene, "explorerGreen", [0.045, 0.085, 0.075], 0.25, 0.5);
  const dark = surface(scene, "explorerDark", [0.03, 0.045, 0.042], 0.3, 0.55);
  const brass = surface(scene, "explorerBrass", [0.5, 0.35, 0.16], 1, 0.46);
  const wood = surface(scene, "explorerWood", [0.2, 0.105, 0.05], 0, 0.4);
  const plank = surface(scene, "explorerPlank", [0.178, 0.093, 0.045], 0, 0.45);
  const rug = surface(scene, "explorerRug", [0.03, 0.075, 0.065], 0, 0.95);
  const ceiling = surface(scene, "explorerCeiling", [0.3, 0.29, 0.26], 0, 0.7);
  const leather = surface(scene, "explorerLeather", [0.24, 0.11, 0.045], 0, 0.5);
  const warm = glowing(scene, "explorerLight", [1.0, 0.6, 0.3], 1.25);

  const at = (r: number, a: number, y: number) => { const [x, z] = ShellBuilder.at(...C, r, a); return new B.Vector3(x, y, z); };
  const frames = new Frames(scene, brass);
  const panes: B.Vector3[][] = [];
  const mats = { wall: green, reveal: dark, light: warm };
  for (let i = 0; i < BAYS.length - 1; i++) {
    const a = BAYS[i]!, b = BAYS[i + 1]!, mid = (a + b) / 2, out = new B.Vector3(Math.sin(mid), 0, Math.cos(mid));
    const bay = (r0: number, y0: number, r1: number, y1: number, margin: number, cut: number, depth: number) => {
      const wall: [B.Vector3, B.Vector3, B.Vector3, B.Vector3] = [at(r0, a, y0), at(r0, b, y0), at(r1, b, y1), at(r1, a, y1)];
      const into = B.Vector3.Cross(wall[1].subtract(wall[0]), wall[3].subtract(wall[0])).normalize();
      if (B.Vector3.Dot(into, out) > 0) into.scaleInPlace(-1);
      panes.push(portlight(s, frames, mats, wall, into, margin, cut, depth));
    };
    bay(LOW_R, SILL, EAVE_R, EAVE, 0.19, 0.42, 0.26);
    bay(EAVE_R, EAVE, ROOF_R, ROOF, 0.2, 0.26, 0.2);
    // Under the sill: a wooden wall with a brass ledge and a light line below it.
    const p = at(LOW_R, a, 0), q = at(LOW_R, b, 0), into = out.scale(-1), lift = (y: number, d: number) => [p, q].map((v) => v.add(into.scale(d)).addInPlaceFromFloats(0, y, 0)) as [B.Vector3, B.Vector3];
    s.wall(wood, q.x, q.z, p.x, p.z, 0, SILL);
    frames.block(...lift(SILL, 0.1), 0.26, 0.05, B.Axis.Y, wood);
    frames.block(...lift(SILL + 0.012, 0.235), 0.02, 0.034, B.Axis.Y);
    frames.block(...lift(SILL - 0.05, 0.21), 0.012, 0.012, B.Axis.Y, warm);
    // The rail between the tiers, and the roof's edge.
    frames.member(at(EAVE_R, a, EAVE), at(EAVE_R, b, EAVE), 0.12, 0.1, into, 0.34);
    frames.member(at(ROOF_R, a, ROOF), at(ROOF_R, b, ROOF), 0.12, 0.1, into.subtract(B.Axis.Y), 0.34);
  }
  // A pillar up each corner of the bay.
  for (const a of BAYS) {
    const into = new B.Vector3(-Math.sin(a), 0, -Math.cos(a)), foot = at(LOW_R, a, 0), knee = at(EAVE_R, a, EAVE), head = at(ROOF_R, a, ROOF);
    frames.member(foot, knee, 0.15, 0.13, into, 0.5);
    frames.member(knee, head, 0.15, 0.13, into.subtract(B.Axis.Y), 0.4);
    frames.plate(knee.subtractFromFloats(0, 0.16, 0), B.Axis.Y, into, 0.27, 0.26, 0.13);
    frames.plate(foot.add(new B.Vector3(0, 0.12, 0)), B.Axis.Y, into, 0.27, 0.2, 0.13);
  }
  const glass = panes.map((p, i) => { const m = fan(scene, `pane${i}`, p, new B.Vector3(0, 0, -1)); return m; });
  const pane = B.Mesh.MergeMeshes(glass, true, true)!;
  pane.name = "explorerGlass";
  pane.material = makeGlass(scene);

  // The deck: planks running forward, a rug under the chevron, the emblem in the way ahead.
  const L = at(LOW_R, BAYS[0]!, 0), Rt = at(LOW_R, BAYS[5]!, 0);
  s.polygon(wood, [...BAYS.map((a) => ShellBuilder.at(...C, LOW_R, a)), [Rt.x, BACK], [L.x, BACK]], 0);
  for (let x = L.x + 0.3; x < Rt.x; x += 0.6) {
    // Every other plank darker, as far forward as the bay lets it go.
    const reach = Math.min(...BAYS.slice(0, 5).map((a, i) => {
      const [x0, z0] = ShellBuilder.at(...C, LOW_R, a), [x1, z1] = ShellBuilder.at(...C, LOW_R, BAYS[i + 1]!);
      return x + 0.15 >= Math.min(x0, x1) && x - 0.15 <= Math.max(x0, x1) ? Math.min(z0 + ((x - 0.15 - x0) / (x1 - x0)) * (z1 - z0), z0 + ((x + 0.15 - x0) / (x1 - x0)) * (z1 - z0)) : Infinity;
    }));
    if (Number.isFinite(reach)) s.box(plank, 0.3, 0.004, reach - BACK, x, 0.002, (reach + BACK) / 2);
  }
  s.ring(rug, CAPTAIN[0], CAPTAIN[1], 2.1, 5.1, deg(-68), deg(68), 0.008, 64);
  for (const r of [2.1, 5.1]) s.arcStrip(brass, ...CAPTAIN, r, deg(-68), deg(68), 0.008, 0.012, 64);
  const emblem = buildMedallion(scene, 3.2, CAPTAIN[1] + 3.35, 0.95, 0.014);

  // Side and back walls: wood below, green above, brass between, with ribs; the roof over all.
  const top = at(ROOF_R, BAYS[5]!, ROOF), topL = at(ROOF_R, BAYS[0]!, ROOF);
  for (const [x0, z0, x1, z1] of [[L.x, L.z, L.x, BACK], [L.x, BACK, Rt.x, BACK], [Rt.x, BACK, Rt.x, Rt.z]] as const) {
    s.wall(wood, x0, z0, x1, z1, 0, 1.0);
    s.wall(green, x0, z0, x1, z1, 1.0, ROOF);
    const l = Math.hypot(x1 - x0, z1 - z0), side = x0 === x1, nx = side ? (x0 < 3.2 ? 1 : -1) : 0, nz = side ? 0 : 1;
    s.box(brass, side ? 0.04 : l, 0.05, side ? l : 0.04, (x0 + x1) / 2 + nx * 0.02, 1.0, (z0 + z1) / 2 + nz * 0.02);
    s.box(warm, side ? 0.02 : l, 0.02, side ? l : 0.02, (x0 + x1) / 2 + nx * 0.03, ROOF - 0.12, (z0 + z1) / 2 + nz * 0.03);
    for (let k = 0.5; k < l / 1.6; k++) {
      const t = k / Math.max(1, Math.floor(l / 1.6 + 0.5)), x = x0 + (x1 - x0) * t + nx * 0.06, z = z0 + (z1 - z0) * t + nz * 0.06;
      s.box(wood, side ? 0.12 : 0.24, ROOF, side ? 0.24 : 0.12, x, ROOF / 2, z);
    }
  }
  // The wall's end closing on the leaning bay, each side.
  for (const [low, knee, high, x] of [[L, at(EAVE_R, BAYS[0]!, EAVE), topL, L.x], [Rt, at(EAVE_R, BAYS[5]!, EAVE), top, Rt.x]] as const) {
    s.add(fan(scene, "bayEnd", [low, knee, high, new B.Vector3(x, ROOF, low.z)], new B.Vector3(0, 0, 1)), green);
  }
  s.polygon(ceiling, [...BAYS.map((a) => ShellBuilder.at(...C, ROOF_R, a)), [Rt.x, L.z], [Rt.x, BACK], [L.x, BACK], [L.x, L.z]], ROOF, true);
  for (const z of [-4.4, -3.0]) {
    s.box(wood, Rt.x - L.x, 0.16, 0.2, 3.2, ROOF - 0.08, z);
    s.box(warm, 6.0, 0.012, 0.04, 3.2, ROOF - 0.165, z);
  }

  // Ribs from the bay's corners in to a ring of light over the middle of the room.
  for (const a of BAYS) {
    const [x0, z0] = ShellBuilder.at(...C, 1.75, a), [x1, z1] = ShellBuilder.at(...C, ROOF_R, a);
    s.box(wood, 0.16, 0.14, ROOF_R - 1.75, (x0 + x1) / 2, ROOF - 0.07, (z0 + z1) / 2, a);
    s.box(brass, 0.03, 0.02, ROOF_R - 1.75, (x0 + x1) / 2, ROOF - 0.145, (z0 + z1) / 2, a);
  }
  s.ring(warm, ...C, 1.45, 1.6, -Math.PI, Math.PI, ROOF - 0.15, 72, true);
  for (const r of [1.4, 1.65]) s.arcStrip(brass, ...C, r, 0, Math.PI * 2, ROOF - 0.13, 0.05, 72);

  // The captain's dais, and a bench each side behind it.
  s.cylinder(wood, 1.55, DAIS_Y / 2, CAPTAIN[0], 0, CAPTAIN[1], 64);
  s.cylinder(wood, 1.2, DAIS_Y, CAPTAIN[0], 0, CAPTAIN[1], 64);
  for (const [r, y] of [[1.55, DAIS_Y / 2], [1.2, DAIS_Y]] as const) s.arcStrip(brass, ...CAPTAIN, r, 0, Math.PI * 2, y, 0.014, 64);
  s.arcStrip(warm, ...CAPTAIN, 1.555, 0, Math.PI * 2, DAIS_Y / 2 - 0.05, 0.01, 64);
  s.cylinder(rug, 1.05, 0.006, CAPTAIN[0], DAIS_Y, CAPTAIN[1], 64);
  for (const x of [-0.9, 7.3]) {
    s.box(wood, 2.6, 0.38, 0.6, x, 0.19, BACK + 0.4);
    s.box(leather, 2.5, 0.12, 0.54, x, 0.44, BACK + 0.4);
    s.box(leather, 2.5, 0.5, 0.12, x, 0.75, BACK + 0.2);
  }
  const room = s.finish("explorer");
  return { casters: [...room, emblem, ...frames.finish()], glass: [pane], ceiling: room.filter((m) => m.material === ceiling) };
}

/** The chevron, from its point back: how far from the captain and how many degrees off ahead each pair is. The nearest pair's light bars are on the inner ends, clear of the chairs. */
const pair = (id: ConsoleSpec["id"], r: number, d: number): ConsoleSpec => ({ id, ...onArc(...CAPTAIN, r, d, 0.7), width: 1.25, ledSide: d < 0 === r > 4.5 ? -1 : 1 });

export const EXPLORER: BridgeLayout = {
  id: "explorer",
  build,
  eye: [CAPTAIN[0], DAIS_Y + 1.32, CAPTAIN[1] + 0.12],
  view: { pitch: 0.08, fov: 1.2, minFov: 0.55, maxFov: 1.6, maxYaw: 2.1 },
  lamps: [
    { at: [3.2, 3.7, 1.4], colour: "#ffe9cc", intensity: 11, range: 13, offCeiling: true },
    { at: [-0.8, 3.4, -2.2], colour: "#ffdcb0", intensity: 8, range: 10, offCeiling: true },
    { at: [7.2, 3.4, -2.2], colour: "#ffdcb0", intensity: 8, range: 10, offCeiling: true },
    { at: [3.2, 0.9, -1.0], colour: "#ffe4c4", intensity: 16, range: 14, onlyCeiling: true },
  ],
  jumpLight: [3.2, 3.0, 7.4],
  shadowHalf: 10,
  consoles: [
    pair("comms", 4.0, -45), pair("engineering", 4.75, -26.5), pair("piloting", 5.9, -10),
    pair("astrogation", 5.9, 10), pair("sensors", 4.75, 26.5), pair("admin", 4.0, 45),
  ],
  captain: { x: CAPTAIN[0], y: DAIS_Y, z: CAPTAIN[1] - 0.1 },
  finish: {
    body: [0.05, 0.085, 0.075], bodyMetal: 0.3, bodyRough: 0.4, trim: [0.62, 0.44, 0.2],
    pad: [0.24, 0.11, 0.045], padRough: 0.5, screen: 1.6,
  },
  exposure: 1.2,
};
