import * as B from "@babylonjs/core";
import { buildCanopy } from "../canopy";
import { buildMedallion } from "../medallion";
import { ShellBuilder, glowing, surface } from "../shell";
import type { BridgeLayout, ConsoleSpec, Shell, SpareSpec } from "../layout";

/**
 * The panorama bridge, for civilian ships of 600 tons and up: bright, clean
 * and roomy. One unbroken sheet of curved glass 160 degrees round the front,
 * with no mullions, under a solid coved roof (no glass above the eave), a pale
 * polished floor with a carpeted arc under the stations and the game's emblem
 * inlaid in the middle of it (medallion.ts), white walls over a
 * light wood dado, and light panels overhead. Each station is a console of
 * its own on the arc, facing the glass, with a spare nobody works at each
 * end; the captain's chair is on a low dais at the back, and the view starts
 * wide enough to take them all in.
 *
 * World metres, built in code. The glass is an arc of radius 7.2 round C.
 */
const C: [number, number] = [3.2, -0.5];
const GLASS_R = 7.2;
const GLASS_FROM = (-80 * Math.PI) / 180;
const EAVE = 3.3;
const BACK = -3.6;
const DAIS: [number, number] = [3.2, -2.2];

const deg = (d: number) => (d * Math.PI) / 180;
/** The glass's outline, a vertex every 4 degrees: near enough a true curve. */
const OUTLINE: [number, number][] = Array.from({ length: 41 }, (_, i) => ShellBuilder.at(C[0], C[1], GLASS_R, GLASS_FROM + deg(4 * i)));
const LEFT = OUTLINE[0]!, RIGHT = OUTLINE[OUTLINE.length - 1]!;

async function build(scene: B.Scene): Promise<Shell> {
  const canopy = buildCanopy(scene, {
    outline: OUTLINE,
    sill: 0.35,
    eave: EAVE,
    roof: 4.4,
    inset: 1.4,
    panel: 2.2,
    fills: [],
    post: 0.06,
    frameShade: 0.8,
    sillShade: 0.72,
    panelShade: 0.82,
    accent: new B.Color3(1.0, 0.9, 0.75),
    bulkhead: true,
    upperGlass: false,
    mullions: false,
  });

  const s = new ShellBuilder(scene);
  const floor = surface(scene, "panoramaFloor", [0.46, 0.46, 0.48], 0, 0.3);
  const carpet = surface(scene, "panoramaCarpet", [0.035, 0.05, 0.11], 0, 0.95);
  const wall = surface(scene, "panoramaWall", [0.72, 0.71, 0.69], 0, 0.5);
  const wood = surface(scene, "panoramaWood", [0.36, 0.22, 0.12], 0, 0.38);
  const ceiling = surface(scene, "panoramaCeiling", [0.8, 0.8, 0.8], 0, 0.6);
  const brass = surface(scene, "panoramaBrass", [0.85, 0.66, 0.38], 1, 0.25);
  const light = glowing(scene, "panoramaLight", [1.0, 0.95, 0.86], 1.4);

  // Floor, and the carpeted arc the stations stand on.
  s.polygon(floor, [...OUTLINE, [RIGHT[0], BACK], [LEFT[0], BACK]], 0);
  s.ring(carpet, C[0], C[1], 3.7, 5.9, deg(-84), deg(84), 0.004, 72);
  s.arcStrip(brass, C[0], C[1], 3.7, deg(-84), deg(84), 0.008, 0.012, 72);
  s.arcStrip(brass, C[0], C[1], 5.9, deg(-84), deg(84), 0.008, 0.012, 72);

  // Walls: the sides and back, white over a wood dado with a light line between.
  const walls: [number, number, number, number][] = [
    [LEFT[0], LEFT[1], LEFT[0], BACK], [LEFT[0], BACK, RIGHT[0], BACK], [RIGHT[0], BACK, RIGHT[0], RIGHT[1]],
  ];
  for (const [x0, z0, x1, z1] of walls) {
    s.wall(wood, x0, z0, x1, z1, 0, 0.95);
    s.wall(wall, x0, z0, x1, z1, 0.95, EAVE);
    // The light line, standing just off the wall.
    const l = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
    const mx = (x0 + x1) / 2 + nx * 0.03, mz = (z0 + z1) / 2 + nz * 0.03;
    s.box(light, x0 === x1 ? 0.02 : l, 0.025, x0 === x1 ? l : 0.02, mx, 0.96, mz);
    s.box(light, x0 === x1 ? 0.02 : l, 0.02, x0 === x1 ? l : 0.02, mx, EAVE - 0.06, mz);
  }

  // Wood fins up the walls, each washed by a light at its foot, and benches along the back.
  const leather = surface(scene, "panoramaLeather", [0.6, 0.52, 0.42], 0, 0.55);
  const fins: [number, number, number][] = [];
  for (const z of [-0.4, -2.4]) { fins.push([LEFT[0] + 0.05, z, Math.PI / 2], [RIGHT[0] - 0.05, z, Math.PI / 2]); }
  for (let x = -2.1; x <= 8.6; x += 2.65) fins.push([x, BACK + 0.05, 0]);
  for (const [x, z, a] of fins) {
    s.box(wood, 0.36, EAVE, 0.1, x, EAVE / 2, z, a);
    s.box(light, 0.3, 0.02, 0.04, x + (a ? (x < 3.2 ? 0.07 : -0.07) : 0), 0.04, z + (a ? 0 : 0.07), a);
  }
  // Either side of the dais.
  for (const x of [-0.3, 6.7]) {
    s.box(wood, 3.0, 0.38, 0.62, x, 0.19, BACK + 0.36);
    s.box(leather, 2.9, 0.12, 0.56, x, 0.44, BACK + 0.36);
    s.box(leather, 2.9, 0.5, 0.12, x, 0.75, BACK + 0.1);
  }

  // Ceiling over the back, with two long light panels.
  s.polygon(ceiling, [[LEFT[0], LEFT[1]], [RIGHT[0], RIGHT[1]], [RIGHT[0], BACK], [LEFT[0], BACK]], EAVE, true);
  for (const z of [-0.6, -2.6]) s.box(light, 9.5, 0.02, 0.5, 3.2, EAVE - 0.02, z);

  // The captain's dais, ringed in light.
  s.cylinder(wall, 1.25, 0.25, DAIS[0], 0, DAIS[1], 64);
  s.arcStrip(light, DAIS[0], DAIS[1], 1.26, 0, Math.PI * 2, 0.22, 0.012, 64);
  s.cylinder(carpet, 1.05, 0.005, DAIS[0], 0.25, DAIS[1], 64);

  // The open floor between the dais and the stations: the game's emblem, inlaid.
  const medallion = buildMedallion(scene, C[0], 1.1, 1.7);

  const room = s.finish("panorama");
  return { casters: [...room, medallion, ...canopy.frame], glass: [canopy.glass] };
}

/** The stations on an arc of radius 4.8 round C, port to starboard, each facing out to the glass. */
const ORDER = ["comms", "engineering", "piloting", "astrogation", "gunnery", "office"] as const;
const ANGLES = [-52, -31, -10, 10, 31, 52];
const CONSOLES: ConsoleSpec[] = ORDER.map((id, i) => {
  const a = deg(ANGLES[i]!);
  const [x, z] = ShellBuilder.at(C[0], C[1], 4.8, a);
  return { id, x, z, faceX: -Math.sin(a), faceZ: -Math.cos(a), width: 1.25, ledSide: a < 0 ? -1 : 1 };
});

/** A console nobody works at each end of the arc, one step on from the outermost stations. */
const SPARES: SpareSpec[] = [-73, 73].map((d) => {
  const a = deg(d);
  const [x, z] = ShellBuilder.at(C[0], C[1], 4.8, a);
  return { x, z, faceX: -Math.sin(a), faceZ: -Math.cos(a), width: 1.25, ledSide: a < 0 ? -1 : 1 };
});

export const PANORAMA: BridgeLayout = {
  id: "panorama",
  build,
  eye: [DAIS[0], 1.55, DAIS[1] - 0.05],
  view: { pitch: 0.14, fov: 1.14, minFov: 0.55, maxFov: 1.65, maxYaw: 1.9 },
  lamps: [
    { at: [3.2, 3.9, 3.0], colour: "#ffffff", intensity: 15, range: 16 },
    { at: [-0.2, 3.1, -1.5], colour: "#fff4e6", intensity: 9, range: 11 },
    { at: [6.6, 3.1, -1.5], colour: "#fff4e6", intensity: 9, range: 11 },
    { at: [3.2, 3.1, -2.9], colour: "#ffe8cc", intensity: 6, range: 9 },
  ],
  jumpLight: [3.2, 3.0, 7.8],
  shadowHalf: 11,
  consoles: CONSOLES,
  spares: SPARES,
  captain: { x: DAIS[0], y: 0.25, z: DAIS[1] - 0.2 },
  finish: {
    body: [0.72, 0.72, 0.74], bodyMetal: 0.15, bodyRough: 0.25,
    trim: [0.85, 0.66, 0.38],
    pad: [0.6, 0.52, 0.42], padRough: 0.55,
    screen: 1.6,
  },
  exposure: 1.25,
};
