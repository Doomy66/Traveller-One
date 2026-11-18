import * as B from "@babylonjs/core";
import { buildCanopy } from "../canopy";
import { ShellBuilder, glowing, surface } from "../shell";
import { buildWallMedallions } from "../medallion";
import { buildWallReadouts, type WallScreen } from "../wallscreens";
import type { BridgeLayout, ConsoleSpec, Shell, SpareSpec } from "../layout";

/**
 * The command deck, for warships of 600 tons and up: a round room with the
 * captain's chair raised on a dais in the middle (the pilot's, if the ship
 * has no captain). Piloting and Astrogation sit forward and below it, facing
 * a broad window like a main screen: one flat pane, 8.3 m wide, with nothing
 * across it. A raised ring runs round the sides and back, behind a rail; Comms
 * and Engineering are on it to port, Gunnery and the Ship's office to
 * starboard, side by side at consoles against the wall with their backs to
 * the captain. The other eight bays of the wall have consoles nobody works.
 * Gunmetal and red, with cool light lines, a display in every
 * bay of the wall and the game's emblem either side of the window (wallscreens.ts).
 *
 * World metres, built in code. The room is a circle of radius 6.2 round C,
 * cut straight across the front by the window.
 */
const C: [number, number] = [3.2, 0.6];
const R = 6.2;
const EAVE = 3.1;
/** The window spans this far either side of dead ahead. */
const GLASS_HALF = (42 * Math.PI) / 180;
/** The raised ring: its height, inner radius, and where it starts either side of ahead. */
const RING_Y = 0.4;
const RING_IN = 4.1;
const RING_FROM = (52 * Math.PI) / 180;
const DAIS_Y = 0.45;

const deg = (d: number) => (d * Math.PI) / 180;
/** The window's foot: the straight line between the two ends of the wall. */
const OUTLINE: [number, number][] = [ShellBuilder.at(C[0], C[1], R, -GLASS_HALF), ShellBuilder.at(C[0], C[1], R, GLASS_HALF)];

async function build(scene: B.Scene): Promise<Shell> {
  const canopy = buildCanopy(scene, {
    outline: OUTLINE,
    sill: 0.75,
    eave: EAVE,
    // No raised roof over a flat window: the ceiling runs straight to its head, with a rail and a light line just inside.
    roof: EAVE,
    inset: 0.14,
    panel: 100,
    fills: [],
    post: 0.09,
    frameShade: 0.16,
    sillShade: 0.06,
    panelShade: 0.08,
    accent: new B.Color3(0.45, 0.75, 1.0),
    bulkhead: false,
    upperGlass: false,
    mullions: false,
  });

  const s = new ShellBuilder(scene);
  const deck = surface(scene, "commandDeck", [0.06, 0.065, 0.075], 0.6, 0.45);
  const carpet = surface(scene, "commandCarpet", [0.16, 0.025, 0.025], 0, 0.95);
  const wall = surface(scene, "commandWall", [0.22, 0.23, 0.25], 0.5, 0.45);
  const panel = surface(scene, "commandPanel", [0.1, 0.105, 0.115], 0.6, 0.4);
  const ceiling = surface(scene, "commandCeiling", [0.12, 0.125, 0.135], 0.4, 0.6);
  const rail = surface(scene, "commandRail", [0.6, 0.6, 0.62], 1, 0.25);
  const red = surface(scene, "commandRed", [0.32, 0.03, 0.025], 0.2, 0.45);
  const cool = glowing(scene, "commandLight", [0.45, 0.75, 1.0], 1.5);
  const warn = glowing(scene, "commandRedLight", [1.0, 0.18, 0.12], 1.4);

  // The lower deck, the circle as far forward as the window, carpeted round the dais.
  const circle = (r: number, a0: number, a1: number, n = 72) => Array.from({ length: n + 1 }, (_, i) => ShellBuilder.at(C[0], C[1], r, a0 + ((a1 - a0) * i) / n));
  s.polygon(deck, circle(R, GLASS_HALF, 2 * Math.PI - GLASS_HALF), 0);
  s.ring(carpet, C[0], C[1], 1.45, 3.4, -Math.PI, Math.PI, 0.004, 72);

  // The raised ring round the sides and back: its top, its face, a red band and a light line along the edge.
  s.ring(deck, C[0], C[1], RING_IN, R, RING_FROM, 2 * Math.PI - RING_FROM, RING_Y, 72);
  s.arcWall(red, C[0], C[1], RING_IN, RING_FROM, 2 * Math.PI - RING_FROM, 0, RING_Y, 72, true);
  s.arcStrip(cool, C[0], C[1], RING_IN - 0.01, RING_FROM, 2 * Math.PI - RING_FROM, RING_Y - 0.03, 0.012, 72);
  // Its open ends, by the window.
  for (const a of [RING_FROM, -RING_FROM]) {
    const [x0, z0] = ShellBuilder.at(C[0], C[1], RING_IN, a), [x1, z1] = ShellBuilder.at(C[0], C[1], R, a);
    s.wall(red, x0, z0, x1, z1, 0, RING_Y);
  }
  // The rail along the ring's edge, on slim posts, leaving a gap at the back for the way in.
  const railY = RING_Y + 0.95;
  for (const [a0, a1] of [[RING_FROM + deg(4), deg(165)], [deg(195), 2 * Math.PI - RING_FROM - deg(4)]]) {
    const path: B.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const [x, z] = ShellBuilder.at(C[0], C[1], RING_IN + 0.12, a0! + ((a1! - a0!) * i) / 40);
      path.push(new B.Vector3(x, railY, z));
    }
    s.tube(rail, path, 0.035);
    for (let i = 0; i <= 4; i++) {
      const [x, z] = ShellBuilder.at(C[0], C[1], RING_IN + 0.12, a0! + ((a1! - a0!) * i) / 4);
      s.box(rail, 0.04, railY - RING_Y, 0.04, x, (railY + RING_Y) / 2, z);
    }
  }

  // The wall round the sides and back: a dark lower band, panels above, light lines.
  s.arcWall(panel, C[0], C[1], R, GLASS_HALF, 2 * Math.PI - GLASS_HALF, 0, 1.4, 72);
  s.arcWall(wall, C[0], C[1], R, GLASS_HALF, 2 * Math.PI - GLASS_HALF, 1.4, EAVE, 72);
  s.arcStrip(cool, C[0], C[1], R - 0.03, GLASS_HALF, 2 * Math.PI - GLASS_HALF, 1.4, 0.014, 72);
  s.arcStrip(warn, C[0], C[1], R - 0.03, GLASS_HALF, 2 * Math.PI - GLASS_HALF, EAVE - 0.08, 0.012, 72);
  // Upright ribs on the wall, every 20 degrees.
  for (let d = 60; d <= 300; d += 20) {
    const a = deg(d);
    const [x, z] = ShellBuilder.at(C[0], C[1], R - 0.06, a);
    s.box(wall, 0.18, EAVE, 0.12, x, EAVE / 2, z, a);
  }
  // The doorway at the back: a dark recess between two ribs.
  {
    const [x, z] = ShellBuilder.at(C[0], C[1], R - 0.02, Math.PI);
    s.box(panel, 1.3, 2.3, 0.04, x, RING_Y + 1.15, z);
    s.box(warn, 1.3, 0.03, 0.05, x, RING_Y + 2.32, z);
  }

  // Ceiling: the circle less the window bay, with a ring of light over the dais.
  s.polygon(ceiling, circle(R, GLASS_HALF, 2 * Math.PI - GLASS_HALF), EAVE, true);
  s.ring(cool, C[0], C[1], 1.7, 1.85, -Math.PI, Math.PI, EAVE - 0.02, 72, true);

  // The dais, two steps up, and its light line.
  s.cylinder(panel, 1.45, DAIS_Y / 2, C[0], 0, C[1], 64);
  s.cylinder(deck, 1.15, DAIS_Y, C[0], 0, C[1], 64);
  s.arcStrip(cool, C[0], C[1], 1.46, 0, Math.PI * 2, DAIS_Y / 2 - 0.02, 0.01, 64);
  s.cylinder(carpet, 0.95, 0.005, C[0], DAIS_Y, C[1], 64);

  // A display in every bay of the wall, between the ribs, above the crew's heads: readouts of
  // nothing in particular, narrower either side of the doorway.
  const readouts: WallScreen[] = [];
  for (let d = 70; d <= 290; d += 20) {
    const byDoor = d === 170 || d === 190;
    readouts.push({ a: deg(byDoor ? (d < 180 ? 168 : 192) : d), w: byDoor ? 1.0 : 1.5, h: 1.0, y: 2.36 });
  }
  const screens = buildWallReadouts(scene, C[0], C[1], R - 0.07, readouts);
  // Let into the wall as it is into the panorama bridge's floor: brass and dark stone in the wall's own grey.
  const emblems = buildWallMedallions(
    scene, C[0], C[1], R - 0.012, [-51, 51].map((d) => ({ a: deg(d), y: 2.25, radius: 0.72 })),
    { stone: "#818489", brass: "#edd4a6", navy: "#2b3450" },
    { stone: "rgb(0, 115, 128)", brass: "rgb(0, 62, 255)", navy: "rgb(0, 46, 0)" },
  );

  const room = s.finish("command");
  return { casters: [...room, screens, emblems, ...canopy.frame], glass: [canopy.glass] };
}

/** On the ring, against the wall: the console at radius 5.45, its operator facing out. */
function ringConsole(id: ConsoleSpec["id"], d: number): ConsoleSpec {
  const a = deg(d);
  const [x, z] = ShellBuilder.at(C[0], C[1], 5.45, a);
  // Facing out, the operator's right is forward on the port side and aft on the
  // starboard: the bar goes on the end nearer the window.
  return { id, x, z, y: RING_Y, faceX: -Math.sin(a), faceZ: -Math.cos(a), width: 1.15, ledSide: d < 0 ? 1 : -1 };
}

const CONSOLES: ConsoleSpec[] = [
  // Forward, below the dais, facing the window. Seen from up on the dais, the chairs
  // hide the outer ends: the bars go on the inner ones, either side of the gap.
  { id: "piloting", x: 2.3, z: 4.0, faceX: 0, faceZ: -1, width: 1.35, ledSide: 1 },
  { id: "astrogation", x: 4.1, z: 4.0, faceX: 0, faceZ: -1, width: 1.35, ledSide: -1 },
  // Two a side, next to each other, in the bays between the wall's ribs.
  ringConsole("comms", -70),
  ringConsole("engineering", -90),
  ringConsole("gunnery", 70),
  ringConsole("office", 90),
];

/** The other eight bays of the wall: consoles nobody works, the two by the doorway narrower and turned a little from it. */
const SPARES: SpareSpec[] = [110, 130, 150, 168].flatMap((d) => [-d, d]).map((d) => {
  const { x, y, z, faceX, faceZ, ledSide } = ringConsole("office", d);
  return { x, y, z, faceX, faceZ, ledSide, width: Math.abs(d) === 168 ? 1.0 : 1.15 };
});

export const COMMAND: BridgeLayout = {
  id: "command",
  build,
  eye: [C[0], DAIS_Y + 1.3, C[1] + 0.15],
  view: { pitch: 0.14, fov: 1.3, minFov: 0.55, maxFov: 1.6, maxYaw: 2.1 },
  lamps: [
    { at: [3.2, 2.9, 0.6], colour: "#dfeaff", intensity: 7, range: 12 },
    { at: [3.2, 2.9, 4.4], colour: "#cfe0ff", intensity: 5, range: 9 },
    { at: [-1.2, 2.7, 0.6], colour: "#dfeaff", intensity: 4, range: 8 },
    { at: [7.6, 2.7, 0.6], colour: "#dfeaff", intensity: 4, range: 8 },
  ],
  jumpLight: [3.2, 2.6, 7.6],
  shadowHalf: 9,
  consoles: CONSOLES,
  spares: SPARES,
  captain: { x: C[0], y: DAIS_Y, z: C[1] },
  finish: {
    body: [0.1, 0.11, 0.13], bodyMetal: 0.65, bodyRough: 0.35,
    trim: [0.6, 0.6, 0.62],
    pad: [0.2, 0.03, 0.03], padRough: 0.6,
    screen: 1.7,
  },
  exposure: 1.15,
};
