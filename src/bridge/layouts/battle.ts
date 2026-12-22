import * as B from "@babylonjs/core";
import { buildCanopy } from "../canopy";
import { ShellBuilder, glowing, surface } from "../shell";
import { buildMedallion, buildWallMedallions } from "../medallion";
import { buildWallReadouts, type WallScreen } from "../wallscreens";
import { onArc, type BridgeLayout, type ConsoleSpec, type Shell } from "../layout";

/**
 * The battle bridge (the user's, 22 December 2026): the command deck's gunmetal and red, but with every
 * station facing the window, so turning to one never loses sight of what is outside. Two rows on two
 * levels: Piloting and Astrogation forward and lowest, right under one broad flat pane; the other four
 * a step up behind them, a pair each side of a wide gap; and the captain above both, looking down the gap.
 * A display in every bay of the wall, and the game's emblem either side of the window and in the floor.
 *
 * World metres, built in code. The room is a circle of radius R round C, cut straight across by the window.
 */
const C: [number, number] = [3.2, -0.8];
const R = 7.2;
const TOP = 3.9;
const EAVE = 3.55;
const deg = (d: number) => (d * Math.PI) / 180;
/** The window spans this far either side of dead ahead. */
const GLASS = 50;
/** The captain's place, and the heights of the two levels above the front row's. */
const CAPTAIN: [number, number] = [3.2, -4.15];
const MID_Y = 0.38, DAIS_Y = 0.76;
/** The middle level's front edge: an arc of this radius round this point, well behind the room. */
const EDGE: [number, number] = [3.2, -9.7], EDGE_R = 10.15;

const OUTLINE: [number, number][] = [ShellBuilder.at(...C, R, -deg(GLASS)), ShellBuilder.at(...C, R, deg(GLASS))];

async function build(scene: B.Scene): Promise<Shell> {
  const canopy = buildCanopy(scene, {
    outline: OUTLINE, sill: 0.55, eave: EAVE, roof: EAVE, inset: 0.14, panel: 100, fills: [], post: 0.16,
    frameShade: 0.2, sillShade: 0.06, panelShade: 0.08, accent: new B.Color3(0.45, 0.75, 1.0),
    bulkhead: false, upperGlass: false,
  });
  const s = new ShellBuilder(scene);
  const deck = surface(scene, "battleDeck", [0.06, 0.065, 0.075], 0.6, 0.45);
  const carpet = surface(scene, "battleCarpet", [0.16, 0.025, 0.025], 0, 0.95);
  const wall = surface(scene, "battleWall", [0.2, 0.21, 0.23], 0.5, 0.45);
  const panel = surface(scene, "battlePanel", [0.09, 0.095, 0.105], 0.6, 0.4);
  const ceiling = surface(scene, "battleCeiling", [0.1, 0.105, 0.115], 0.4, 0.6);
  const beam = surface(scene, "battleBeam", [0.16, 0.165, 0.18], 0.6, 0.45);
  const red = surface(scene, "battleRed", [0.32, 0.03, 0.025], 0.2, 0.45);
  const cool = glowing(scene, "battleLight", [0.45, 0.75, 1.0], 1.5);
  const warn = glowing(scene, "battleRedLight", [1.0, 0.18, 0.12], 1.4);

  const round = (a0: number, a1: number, n = 72) => Array.from({ length: n + 1 }, (_, i) => ShellBuilder.at(...C, R, a0 + ((a1 - a0) * i) / n));
  s.polygon(deck, round(deg(GLASS), deg(360 - GLASS)), 0);

  // The middle level: everything aft of its curved edge, faced in red with a light line, and a carpet along it.
  const edge = (r: number, half: number, n = 48) => Array.from({ length: n + 1 }, (_, i) => ShellBuilder.at(...EDGE, r, -half + (2 * half * i) / n));
  // How far round the edge meets the wall.
  let half = 0;
  while (half < 1.4) { const [x, z] = ShellBuilder.at(...EDGE, EDGE_R, half); if (Math.hypot(x - C[0], z - C[1]) >= R) break; half += 0.002; }
  const [ex, ez] = ShellBuilder.at(...EDGE, EDGE_R, half), meet = Math.atan2(ex - C[0], ez - C[1]);
  s.polygon(deck, [...edge(EDGE_R, half), ...round(meet, 2 * Math.PI - meet)], MID_Y);
  s.arcWall(red, ...EDGE, EDGE_R, -half, half, 0, MID_Y, 48, true);
  s.arcStrip(cool, ...EDGE, EDGE_R + 0.01, -half, half, MID_Y - 0.03, 0.013, 48);
  s.arcStrip(beam, ...EDGE, EDGE_R - 0.03, -half, half, MID_Y, 0.03, 48);
  // Two steps down through the gap.
  s.box(panel, 1.5, MID_Y / 2, 0.36, 3.2, MID_Y / 4, EDGE[1] + EDGE_R + 0.17);
  s.box(cool, 1.4, 0.012, 0.012, 3.2, MID_Y / 2 - 0.03, EDGE[1] + EDGE_R + 0.352);
  // The runner from the captain to the front row.
  s.box(carpet, 1.5, 0.012, EDGE[1] + EDGE_R - CAPTAIN[1] - 1.4, 3.2, MID_Y + 0.002, (EDGE[1] + EDGE_R + CAPTAIN[1] + 1.4) / 2);
  const emblem = buildMedallion(scene, 3.2, 1.55, 0.72);

  // The wall round the sides and back: a dark lower band, panels above, ribs, light lines.
  const a0 = deg(GLASS), a1 = 2 * Math.PI - a0;
  s.arcWall(panel, ...C, R, a0, a1, 0, 1.5, 72);
  s.arcWall(wall, ...C, R, a0, a1, 1.5, TOP, 72);
  s.arcStrip(cool, ...C, R - 0.03, a0, a1, 1.5, 0.014, 72);
  s.arcStrip(warn, ...C, R - 0.03, a0, a1, TOP - 0.1, 0.012, 72);
  for (let d = 66; d <= 294; d += 19) {
    const [x, z] = ShellBuilder.at(...C, R - 0.08, deg(d));
    s.box(beam, 0.2, TOP, 0.16, x, TOP / 2, z, deg(d));
    s.box(cool, 0.02, 0.5, 0.17, x, 0.95, z, deg(d));
  }
  // Over the window: the wall down from the ceiling to its head.
  s.wall(wall, ...OUTLINE[1]!, ...OUTLINE[0]!, EAVE, TOP);

  // Ceiling, with beams running back from the window and a ring of light over the captain.
  s.polygon(ceiling, round(a0, a1), TOP, true);
  for (const x of [-4.2, -2.1, 2.1, 4.2]) {
    const z1 = OUTLINE[0]![1], z0 = C[1] - Math.sqrt(R * R - x * x);
    s.box(beam, 0.22, 0.2, z1 - z0, 3.2 + x, TOP - 0.1, (z0 + z1) / 2);
    s.box(cool, 0.03, 0.012, (z1 - z0) * 0.9, 3.2 + x, TOP - 0.205, (z0 + z1) / 2);
  }
  s.ring(cool, ...CAPTAIN, 1.5, 1.62, -Math.PI, Math.PI, TOP - 0.02, 72, true);

  // The captain's dais.
  s.cylinder(red, 1.5, (MID_Y + DAIS_Y) / 2, CAPTAIN[0], 0, CAPTAIN[1], 64);
  s.cylinder(deck, 1.2, DAIS_Y, CAPTAIN[0], 0, CAPTAIN[1], 64);
  s.arcStrip(cool, ...CAPTAIN, 1.51, 0, Math.PI * 2, (MID_Y + DAIS_Y) / 2 - 0.02, 0.01, 64);
  s.cylinder(carpet, 1.0, 0.005, CAPTAIN[0], DAIS_Y, CAPTAIN[1], 64);

  // A display in every bay between the ribs, but for the emblems' next to the window.
  const readouts: WallScreen[] = [];
  for (let d = 75.5; d < 290; d += 19) readouts.push({ a: deg(d), w: 1.75, h: 1.15, y: 2.5 });
  const screens = buildWallReadouts(scene, ...C, R - 0.07, readouts);
  const emblems = buildWallMedallions(
    scene, ...C, R - 0.012, [-58.4, 58.4].map((d) => ({ a: deg(d), y: 2.4, radius: 0.76 })),
    { stone: "#818489", brass: "#edd4a6", navy: "#2b3450" },
    { stone: "rgb(0, 115, 128)", brass: "rgb(0, 62, 255)", navy: "rgb(0, 46, 0)" },
  );
  const room = s.finish("battle");
  return { casters: [...room, screens, emblems, emblem, ...canopy.frame], glass: [canopy.glass], ceiling: room.filter((m) => m.material === ceiling) };
}

/** The middle row: on an arc round the captain, turned halfway to them and halfway to the window, the light bars on the inner ends, clear of the chairs. */
const middle = (id: ConsoleSpec["id"], d: number): ConsoleSpec => ({ id, ...onArc(...CAPTAIN, 4.1, d, 0.6), y: MID_Y, width: 1.2, ledSide: d < 0 ? 1 : -1 });

export const BATTLE: BridgeLayout = {
  id: "battle",
  build,
  eye: [CAPTAIN[0], DAIS_Y + 1.32, CAPTAIN[1] + 0.12],
  view: { pitch: 0.12, fov: 1.2, minFov: 0.55, maxFov: 1.6, maxYaw: 2.1 },
  lamps: [
    { at: [3.2, 3.3, 2.6], colour: "#cfe0ff", intensity: 7, range: 11, offCeiling: true },
    { at: [-0.6, 3.2, -1.6], colour: "#dfeaff", intensity: 6, range: 10, offCeiling: true },
    { at: [7.0, 3.2, -1.6], colour: "#dfeaff", intensity: 6, range: 10, offCeiling: true },
    { at: [3.2, 0.9, -0.6], colour: "#cfdcff", intensity: 14, range: 14, onlyCeiling: true },
  ],
  jumpLight: [3.2, 2.6, 7.0],
  shadowHalf: 10,
  consoles: [
    { id: "piloting", ...onArc(...CAPTAIN, 6.5, -9.2, 0), width: 1.4, ledSide: -1 },
    { id: "astrogation", ...onArc(...CAPTAIN, 6.5, 9.2, 0), width: 1.4, ledSide: 1 },
    middle("engineering", -25.5), middle("comms", -44.5), middle("sensors", 25.5), middle("admin", 44.5),
  ],
  captain: { x: CAPTAIN[0], y: DAIS_Y, z: CAPTAIN[1] - 0.1 },
  finish: {
    body: [0.1, 0.11, 0.13], bodyMetal: 0.65, bodyRough: 0.35, trim: [0.6, 0.6, 0.62],
    pad: [0.2, 0.03, 0.03], padRough: 0.6, screen: 1.7,
  },
  exposure: 1.15,
};
