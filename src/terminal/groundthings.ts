/**
 * What stands on the ground of a fight on foot, and what its people carry, in three dimensions (ground3d.ts): each a few
 * boxes, drums and stones in painted colours, made once and copied. Sizes in metres; a weapon points along +z from its grip.
 */
import * as B from "@babylonjs/core";
import { pbrMat } from "../ui/make";
import { mixedUnit } from "../shared/seeded";
import type { Weapon } from "../shared/ground/kit";
import type { Thing } from "../shared/ground/field";

/** A box (or a drum standing, or lying along z): its middle, its size, its colour. */
export type Part = readonly [x: number, y: number, z: number, w: number, h: number, d: number, colour: string, shape?: "drum" | "tube" | "ball"];
const STEEL = "#6d7780", DARK = "#2c3238", PALE = "#98a3ab", RED = "#9c3a2c", GLOW = "#8fdcff", AMBER = "#ffb84a", WOOD = "#a9713a", EDGE = "#6b431d", CLOTH = "#5c5470", BLACK = "#1b1e22";

/** Every kind of thing drawn. Those a fight can see over are under 1.3 m, as the rules have it (field.ts Thing), and those it can't are over it. */
export type Kind = "machine" | "crates" | "seat" | "console" | "vehicle" | "rock" | "crag" | "bunk" | "table" | "berth" | "medbed" | "reactor" | "drive" | "coil" | "bench" | "rack" | "desk" | "shelf" | "plant" | "tree" | "hedge" | "fountain" | "pillar" | "labbench" | "server" | "counter" | "container" | "fence" | "wall" | "rubble" | "statue" | "coffin";
/** The designer's pieces (by the words of their names), and what a room's bare furniture and machinery are. */
const PIECES: readonly [RegExp, Kind][] = [[/low-berth/, "berth"], [/medical|autodoc|restraint/, "medbed"], [/armoury|weapons-locker/, "rack"], [/workshop|repair|laborator/, "bench"], [/bed|bunk|stateroom|quarters|suite/, "bunk"], [/table|mess|galley|booth|counter|briefing|classroom/, "table"], [/desk|office/, "desk"], [/couch|chair|seating|lounge/, "seat"], [/drive|nozzle/, "drive"]];
const ROOMS: Readonly<Record<string, Kind>> = { staterooms: "bunk", lowBerths: "berth", medical: "medbed", powerPlant: "reactor", manoeuvre: "drive", jump: "coil", armoury: "rack", workshop: "bench" };
export function kindOf(t: Thing, room = "", u = 0): Kind | null {
  if (t.what === "the ship") return null;
  if (t.look && t.look in PARTS) return t.look as Kind;
  if (t.what === "a crag") return "crag";
  if (t.what === "a rock") return "rock";
  if (t.what === "crates") return "crates";
  if (t.what === "a console") return "console";
  if (t.what === "a vehicle") return "vehicle";
  const by = PIECES.find(([re]) => t.look && re.test(t.look))?.[1] ?? ROOMS[room], tall = by === "reactor" || by === "drive" || by === "coil";
  if (t.tall) return by && tall ? by : "machine";
  if (t.solid) return "crates";
  // A common room has tables as well as seats.
  return by && !tall ? by : room === "commonAreas" && u < 0.45 ? "table" : "seat";
}

/** A floor's colour, in sight and out of it, by what room it is; `rough`, dust and stones and not plates. */
export interface Floor { lit: string; dark: string; rough: boolean }
const FLOORS: Readonly<Record<string, string>> = { bridge: "#274f7d", sensors: "#22606b", staterooms: "#6b5138", commonAreas: "#3d6355", cargo: "#5d5636", powerPlant: "#6b3f33", manoeuvre: "#6a4c2e", jump: "#533f75", lowBerths: "#3d6d80", medical: "#6f8286", armoury: "#4e5735", workshop: "#66543c", brig: "#4b5059", airlock: "#6b6530", landing: "#55595d", refinery: "#5f5143",
  lab: "#6a7e88", shop: "#6b4f6d", office: "#51607a", lobby: "#6d6a5c", kitchen: "#7a7568", bath: "#5b7f86", vault: "#6b6233", hall: "#5b5563", street: "#3f4347", plaza: "#6b675d", lawn: "#3d5c31", garden: "#35542c", drive: "#5a564e", docks: "#4e5a63", customs: "#5b5a75", control: "#26566f", mess: "#6d5f45", security: "#4a5470", garage: "#50545a", hangar: "#4d5358", warehouse: "#5a5341", server: "#2e4a5e", concourse: "#69665f", temple: "#766c55", chamber: "#665d4b", tomb: "#5d5262", overgrown: "#4a5a34", barren: "#6f6455", cave: "#544b40", crypt: "#575047" };
const PLAIN = "#42505c", DUST = "#6f6455", ROUGH = new Set(["lawn", "garden", "rocks", "overgrown", "barren", "cave", "dust", ""]);
const floors = new Map<string, Floor>();
export function floorOf(kind: string, open: boolean): Floor {
  const key = `${kind}|${open}`;
  let f = floors.get(key);
  if (!f) { const lit = FLOORS[kind.replace(/^weapon.*/, "powerPlant")] ?? (open ? DUST : PLAIN), n = parseInt(lit.slice(1), 16), dim = (v: number) => Math.round((v & 255) * 0.24).toString(16).padStart(2, "0"); floors.set(key, f = { lit, dark: `#${dim(n >> 16)}${dim(n >> 8)}${dim(n)}`, rough: open && ROUGH.has(kind in FLOORS ? kind : "") }); }
  return f;
}

const LEAF = "#3f7034", LEAF2 = "#558a3f", CONCRETE = "#8b9094", SHEET = "#b9c3c9", VIOLET = "#b78cff";
const PARTS: Readonly<Record<Exclude<Kind, "rock" | "crag"> | "helmet", readonly Part[]>> = {
  // Everything's back is to +z, which is put to the wall it stands by.
  bunk: [[0, 0.2, 0.22, 1.4, 0.3, 0.86, "#4d3a28"], [0, 0.42, 0.22, 1.32, 0.16, 0.8, SHEET], [0.2, 0.51, 0.22, 0.92, 0.05, 0.82, "#48638a"], [-0.52, 0.53, 0.22, 0.24, 0.1, 0.55, "#e6ebee"], [0, 0.62, 0.68, 1.4, 0.5, 0.06, "#5d4732"], [-0.73, 0.4, 0.22, 0.06, 0.6, 0.86, "#4d3a28"]],
  table: [[0, 0.72, 0, 1.15, 0.06, 0.8, "#8a7350"], [0, 0.35, 0, 0.14, 0.7, 0.14, DARK], [0, 0.03, 0, 0.6, 0.05, 0.5, DARK], [-0.35, 0.22, -0.58, 0.34, 0.44, 0.3, CLOTH, "drum"], [0.35, 0.22, 0.58, 0.34, 0.44, 0.3, CLOTH, "drum"], [0.3, 0.79, -0.1, 0.09, 0.1, 0.09, SHEET, "drum"], [-0.25, 0.76, 0.1, 0.3, 0.02, 0.22, SHEET]],
  berth: [[0, 0.25, 0.1, 1.4, 0.5, 0.85, "#59656e"], [0, 0.58, 0.1, 1.28, 0.2, 0.66, "#9fe4f5"], [0, 0.6, 0.1, 0.06, 0.24, 0.72, STEEL], [-0.6, 0.62, 0.1, 0.12, 0.3, 0.8, STEEL], [0.6, 0.62, 0.1, 0.12, 0.3, 0.8, STEEL], [0.35, 0.36, -0.335, 0.3, 0.1, 0.02, AMBER], [0, 0.75, 0.6, 1.3, 0.9, 0.12, DARK]],
  medbed: [[0, 0.3, 0.1, 0.3, 0.6, 0.3, STEEL], [0, 0.64, 0.1, 1.35, 0.12, 0.7, "#e6edf0"], [-0.5, 0.74, 0.1, 0.25, 0.09, 0.5, "#ffffff"], [0.62, 0.8, 0.58, 0.06, 0.9, 0.06, STEEL], [0.35, 1.18, 0.55, 0.55, 0.1, 0.28, "#dfe7ea"], [0.35, 1.12, 0.52, 0.4, 0.02, 0.18, "#d9f6ff"], [-0.4, 1.0, 0.66, 0.45, 0.32, 0.05, "#59f0a0"]],
  reactor: [[0, 0.12, 0, 1.42, 0.24, 1.42, DARK], [0, 1, 0, 1.18, 1.7, 1.18, STEEL, "drum"], [0, 0.55, 0, 1.23, 0.1, 1.23, "#ff9a4a", "drum"], [0, 1.05, 0, 1.23, 0.1, 1.23, "#ffc27a", "drum"], [0, 1.55, 0, 1.23, 0.1, 1.23, "#ff9a4a", "drum"], [0, 1.95, 0, 0.7, 0.24, 0.7, PALE, "drum"], [0.6, 1, 0.6, 0.12, 1.9, 0.12, RED, "drum"], [-0.6, 1, 0.6, 0.12, 1.9, 0.12, RED, "drum"]],
  drive: [[0, 0.15, 0, 1.3, 0.3, 1.42, DARK], [0, 0.95, 0, 1.15, 1.15, 1.3, PALE, "tube"], [0, 0.95, 0.35, 1.28, 1.28, 0.14, STEEL, "tube"], [0, 0.95, -0.2, 1.28, 1.28, 0.14, STEEL, "tube"], [0, 0.95, -0.66, 0.85, 0.85, 0.06, GLOW, "tube"], [0, 1.6, 0, 0.3, 0.22, 1, RED]],
  coil: [[0, 0.1, 0, 1.4, 0.2, 1.4, DARK], [0, 1, 0, 0.6, 1.7, 0.6, VIOLET, "drum"], ...[0.4, 0.75, 1.1, 1.45, 1.8].map((y): Part => [0, y, 0, 1.2, 0.15, 1.2, "#565c70", "drum"]), [0, 2, 0, 0.4, 0.2, 0.4, PALE, "drum"]],
  bench: [[0, 0.78, 0.2, 1.4, 0.08, 0.8, "#7d6a4e"], [-0.6, 0.38, 0.2, 0.1, 0.76, 0.7, DARK], [0.6, 0.38, 0.2, 0.1, 0.76, 0.7, DARK], [0, 1.02, 0.62, 1.4, 0.44, 0.05, STEEL], [-0.4, 0.93, 0.1, 0.22, 0.22, 0.24, RED], [0.15, 0.85, 0.05, 0.35, 0.06, 0.08, PALE], [0.45, 0.9, 0.25, 0.14, 0.16, 0.14, AMBER, "drum"], [0, 0.25, 0.25, 1.1, 0.3, 0.5, "#4a5a50"]],
  rack: [[0, 0.6, 0.55, 1.4, 1.2, 0.14, "#3b4248"], [0, 0.08, 0.35, 1.4, 0.16, 0.5, DARK], ...[-0.5, -0.25, 0, 0.25, 0.5].flatMap((x): Part[] => [[x, 0.6, 0.42, 0.05, 0.85, 0.07, BLACK], [x, 0.3, 0.42, 0.055, 0.25, 0.09, "#4b3423"]]), [0, 0.95, 0.36, 1.3, 0.04, 0.04, AMBER]],
  desk: [[0, 0.72, 0.15, 1.35, 0.06, 0.7, "#8b7a62"], [-0.55, 0.36, 0.15, 0.2, 0.7, 0.6, "#5a5f66"], [0.55, 0.36, 0.15, 0.2, 0.7, 0.6, "#5a5f66"], [0.1, 0.98, 0.32, 0.55, 0.34, 0.04, DARK], [0.1, 0.98, 0.295, 0.5, 0.29, 0.01, GLOW], [0.1, 0.77, 0.05, 0.4, 0.02, 0.14, BLACK], [0, 0.25, -0.5, 0.42, 0.5, 0.4, "#39424d"], [0, 0.65, -0.68, 0.42, 0.4, 0.07, "#39424d"]],
  shelf: [[0, 0.62, 0.05, 1.42, 1.24, 0.06, "#6d7277"], [0, 0.06, 0.05, 1.42, 0.12, 0.8, DARK], [0, 0.46, 0.05, 1.4, 0.04, 0.72, "#a9b0b5"], [0, 0.86, 0.05, 1.4, 0.04, 0.72, "#a9b0b5"],
    ...[-0.52, -0.18, 0.17, 0.52].flatMap((x, n): Part[] => [-0.22, 0.3].flatMap((z, m): Part[] => [[x, 0.26, z, 0.26, 0.28, 0.2, ["#b5483c", "#3f7fae", "#d9a441", "#5b9a5b"][(n + m) % 4]!], [x, 0.62, z, 0.24, 0.24, 0.18, ["#e0d6c2", "#8f5aa8", "#4aa39a", "#c9603f"][(n + m) % 4]!], [x, 1.0, z, 0.26, 0.22, 0.18, ["#4f6fb0", "#cfcfcf", "#b5483c", "#e0b85a"][(n + m) % 4]!]]))],
  plant: [[0, 0.25, 0, 0.8, 0.5, 0.8, "#77695a", "drum"], [0, 0.5, 0, 0.7, 0.04, 0.7, "#33261a", "drum"], [0, 0.85, 0, 0.85, 0.75, 0.85, LEAF, "ball"], [0.2, 1.0, -0.15, 0.45, 0.45, 0.45, LEAF2, "ball"]],
  tree: [[0, 0.8, 0, 0.24, 1.6, 0.24, "#5a4531", "drum"], [0, 2.1, 0, 1.5, 1.4, 1.5, LEAF, "ball"], [0.35, 2.5, 0.2, 0.9, 0.9, 0.9, LEAF2, "ball"], [-0.4, 2.2, -0.35, 0.9, 0.9, 0.9, "#4a7a38", "ball"]],
  hedge: [[0, 0.52, 0, 1.5, 1.04, 0.9, LEAF], [0, 1.02, 0, 1.4, 0.14, 0.75, LEAF2]],
  fence: [[0, 0.55, 0, 1.5, 1.1, 0.3, CONCRETE], [0, 1.14, 0, 1.5, 0.08, 0.4, PALE]],
  wall: [[0, 1.1, 0, 1.5, 2.2, 0.5, "#8d8573"], [0, 2.24, 0, 1.5, 0.1, 0.62, "#a59d8a"], [0, 0.12, 0, 1.5, 0.24, 0.66, "#6f6857"]],
  vehicle: [[0, 0.48, 0, 1.45, 0.5, 1.0, "#5f6f7d"], [-0.08, 0.92, 0, 0.8, 0.42, 0.88, "#2b3946"], [-0.08, 1.15, 0, 0.7, 0.06, 0.86, "#6f8090"], [0.68, 0.5, 0, 0.12, 0.14, 0.8, "#f4e8b8"], [-0.72, 0.52, 0, 0.06, 0.12, 0.8, "#c0453a"], [0.45, 0.2, 0.46, 0.4, 0.4, 0.16, "#16191d"], [0.45, 0.2, -0.46, 0.4, 0.4, 0.16, "#16191d"], [-0.45, 0.2, 0.46, 0.4, 0.4, 0.16, "#16191d"], [-0.45, 0.2, -0.46, 0.4, 0.4, 0.16, "#16191d"]],
  rubble: [[-0.3, 0.25, 0.15, 0.7, 0.5, 0.6, "#8d8573"], [0.35, 0.2, -0.2, 0.6, 0.4, 0.75, "#7d7563"], [0.1, 0.6, 0.1, 0.5, 0.35, 0.45, "#a59d8a"], [-0.4, 0.15, -0.45, 0.45, 0.3, 0.4, "#6f6857"], [0.5, 0.15, 0.5, 0.35, 0.3, 0.3, "#8d8573"]],
  coffin: [[0, 0.38, 0, 1.4, 0.76, 0.78, "#8d8573"], [0, 0.82, 0, 1.46, 0.14, 0.86, "#a59d8a"], [0, 0.93, 0, 1.1, 0.1, 0.4, "#b3ab98"]],
  statue: [[0, 0.35, 0, 1.1, 0.7, 1.1, "#8d8573"], [0, 1.25, 0, 0.6, 1.1, 0.45, "#a59d8a"], [0, 2.05, 0, 0.38, 0.45, 0.38, "#b3ab98", "ball"], [-0.38, 1.35, 0, 0.18, 0.8, 0.25, "#a59d8a"], [0.38, 1.35, 0, 0.18, 0.8, 0.25, "#a59d8a"]],
  fountain: [[0, 0.22, 0, 1.4, 0.44, 1.4, CONCRETE, "drum"], [0, 0.43, 0, 1.2, 0.06, 1.2, "#66b8d8", "drum"], [0, 0.6, 0, 0.2, 0.7, 0.2, CONCRETE, "drum"], [0, 0.95, 0, 0.6, 0.08, 0.6, "#9fdcf0", "drum"]],
  pillar: [[0, 1.3, 0, 1, 2.6, 1, CONCRETE], [0, 0.15, 0, 1.2, 0.3, 1.2, STEEL], [0, 2.5, 0, 1.2, 0.2, 1.2, STEEL]],
  labbench: [[0, 0.8, 0.1, 1.42, 0.07, 0.8, "#dfe6e9"], [0, 0.4, 0.15, 1.3, 0.74, 0.6, "#8e9ba3"], [-0.45, 0.95, 0.15, 0.16, 0.24, 0.16, "#7de0c0", "drum"], [-0.2, 0.92, 0.25, 0.12, 0.18, 0.12, "#ffb0d0", "drum"], [0.1, 0.9, 0.05, 0.14, 0.14, 0.14, "#a0c8ff", "ball"], [0.45, 1.02, 0.25, 0.36, 0.36, 0.3, "#f2f5f6"], [0.45, 1.05, 0.09, 0.26, 0.2, 0.02, GLOW]],
  server: [[0, 0.95, 0, 1.2, 1.9, 1.1, "#23292f"], ...[0.4, 0.7, 1.0, 1.3, 1.6].flatMap((y): Part[] => [[0, y, -0.555, 1.05, 0.05, 0.02, GLOW], [0, y, 0.555, 1.05, 0.05, 0.02, "#59f0a0"]]), [0, 1.92, 0, 1.25, 0.06, 1.15, STEEL]],
  counter: [[0, 0.5, 0, 1.5, 1, 0.65, "#6a5a4a"], [0, 1.03, 0, 1.5, 0.07, 0.8, "#c9c2b4"], [0.35, 1.16, 0.05, 0.35, 0.2, 0.25, DARK], [0.35, 1.18, 0.185, 0.28, 0.14, 0.01, GLOW]],
  container: [[0, 1.2, 0, 1.5, 2.3, 1.5, "#a2512f"], ...[-0.5, -0.17, 0.17, 0.5].flatMap((p): Part[] => [[p, 1.2, -0.76, 0.12, 2.1, 0.03, "#7d3c22"], [p, 1.2, 0.76, 0.12, 2.1, 0.03, "#7d3c22"], [0.76, 1.2, p, 0.03, 2.1, 0.12, "#7d3c22"], [-0.76, 1.2, p, 0.03, 2.1, 0.12, "#7d3c22"]]), [0, 2.37, 0, 1.52, 0.06, 1.52, "#7d3c22"]],
  machine: [[0, 0.1, 0, 1.4, 0.2, 1.4, DARK], [0, 0.85, 0, 1.2, 1.3, 1.2, STEEL], [0, 1.58, 0, 1.3, 0.16, 1.3, PALE], [0, 0.95, -0.61, 0.8, 0.12, 0.03, GLOW], [0, 0.95, 0.61, 0.8, 0.12, 0.03, GLOW], [0.61, 0.95, 0, 0.03, 0.12, 0.8, GLOW], [-0.61, 0.95, 0, 0.03, 0.12, 0.8, GLOW],
    [0.25, 1.8, 0.2, 0.34, 0.3, 0.34, DARK, "drum"], [-0.3, 1.76, -0.2, 0.22, 0.22, 0.22, RED, "drum"], [0, 0.5, -0.62, 1, 0.05, 0.04, DARK], [0, 0.4, -0.62, 1, 0.05, 0.04, DARK], [0, 0.5, 0.62, 1, 0.05, 0.04, DARK], [0, 0.4, 0.62, 1, 0.05, 0.04, DARK]],
  crates: [[0.02, 0.45, 0, 1.15, 0.86, 1.1, WOOD], ...([-1, 1] as const).flatMap((x): Part[] => [[x * 0.57 + 0.02, 0.45, -0.54, 0.09, 0.9, 0.09, EDGE], [x * 0.57 + 0.02, 0.45, 0.54, 0.09, 0.9, 0.09, EDGE]]), [0.02, 0.87, -0.54, 1.15, 0.08, 0.07, EDGE], [0.02, 0.87, 0.54, 1.15, 0.08, 0.07, EDGE], [0.02, 0.05, -0.54, 1.15, 0.08, 0.07, EDGE], [0.02, 0.05, 0.54, 1.15, 0.08, 0.07, EDGE],
    [-0.18, 1.06, 0.12, 0.6, 0.34, 0.5, "#5d6d59"], [-0.18, 1.06, -0.135, 0.2, 0.08, 0.02, AMBER]],
  seat: [[0, 0.22, 0, 0.95, 0.28, 0.75, CLOTH], [0, 0.6, 0.33, 0.95, 0.55, 0.16, "#4a4360"], [-0.5, 0.4, 0, 0.1, 0.36, 0.75, DARK], [0.5, 0.4, 0, 0.1, 0.36, 0.75, DARK], [0, 0.04, 0, 0.8, 0.08, 0.6, BLACK]],
  console: [[0, 0.38, 0.1, 1.15, 0.76, 0.5, "#3d4650"], [0, 0.8, 0.02, 1.25, 0.07, 0.72, STEEL], [0, 1.08, 0.22, 1.05, 0.46, 0.06, DARK], [0, 1.08, 0.185, 0.95, 0.38, 0.02, GLOW], [-0.3, 0.845, -0.15, 0.35, 0.02, 0.2, GLOW], [0.3, 0.845, -0.15, 0.3, 0.02, 0.2, AMBER]],
  helmet: [[0, 0, 0, 0.27, 0.31, 0.3, "#7f868c", "ball"], [0, -0.005, 0.045, 0.23, 0.2, 0.24, "#12202b", "ball"]],
};
/** A weapon's parts, and how far ahead of the grip its end is. */
function weaponParts(w: Weapon): { parts: Part[]; reach: number } {
  const light = w.laser || w.traits.stun ? GLOW : /plasma|fusion|pgmp|fgmp/i.test(w.name) ? "#8affb4" : null;
  if (!w.range || w.thrown) {
    if (/staff|spear|pike|club/i.test(w.name)) return { parts: [[0, 0, 0.35, 0.035, 0.035, 1.5, "#6b431d", "tube"]], reach: 1.1 };
    if (w.thrown) return { parts: [[0, 0, 0.04, 0.07, 0.07, 0.09, "#4a5036", "ball"]], reach: 0.1 };
    const long = /dagger|knife|bayonet/i.test(w.name) ? 0.26 : 0.72;
    return { parts: [[0, 0, 0, 0.03, 0.035, 0.14, BLACK], [0, 0, 0.08, 0.035, 0.15, 0.02, STEEL], [0, 0, 0.09 + long / 2, 0.012, 0.05, long, "#b9c4cc"]], reach: long };
  }
  const grip: Part = [0, -0.06, -0.01, 0.03, 0.13, 0.05, BLACK];
  if (w.bulk === "hand") return { parts: [grip, [0, 0.03, 0.08, 0.035, 0.055, 0.22, light ? PALE : DARK], ...(light ? [[0, 0.03, 0.2, 0.02, 0.03, 0.02, light] as Part] : [])], reach: 0.2 };
  const size = w.bulk === "heavy" ? 1.25 : w.bulk === "carbine" ? 0.82 : 1, thick = w.bulk === "heavy" ? 1.9 : 1;
  return { parts: [grip, [0, 0.02, 0.05 * size, 0.045 * thick, 0.085 * thick, 0.42 * size, DARK], [0, -0.015, -0.27 * size, 0.04, 0.11, 0.26 * size, light ? STEEL : "#4b3423"], [0, 0.03, 0.45 * size, 0.026 * thick, 0.026 * thick, 0.42 * size, STEEL, "tube"], [0, 0.0, 0.33 * size, 0.045 * thick, 0.05 * thick, 0.2 * size, light ? PALE : "#4b3423"], [0, 0.09 * thick, 0.05, 0.025, 0.03, 0.16, BLACK], [0, -0.08, 0.13, 0.03, 0.12, 0.06, BLACK],
    ...(light ? [[0.024 * thick, 0.03, 0.1 * size, 0.006, 0.015, 0.26 * size, light], [-0.024 * thick, 0.03, 0.1 * size, 0.006, 0.015, 0.26 * size, light]] as Part[] : [])], reach: 0.67 * size };
}

const painted = (hex: string): B.Color4 => B.Color3.FromHexString(hex).toLinearSpace().toColor4(1);
/** One mesh of these parts, each in its colour. */
function assemble(scene: B.Scene, name: string, parts: readonly Part[]): B.Mesh {
  const made = parts.map(([x, y, z, w, h, d, colour, shape]) => {
    const c = painted(colour), faceColors = Array.from({ length: 6 }, () => c);
    const m = !shape ? B.MeshBuilder.CreateBox(name, { width: w, height: h, depth: d, faceColors }, scene) : shape === "ball" ? B.MeshBuilder.CreateSphere(name, { diameterX: w, diameterY: h, diameterZ: d, segments: 10 }, scene) : B.MeshBuilder.CreateCylinder(name, { height: shape === "tube" ? d : h, diameter: w, tessellation: 12, faceColors: faceColors.slice(0, 3) }, scene);
    if (shape === "ball") m.setVerticesData(B.VertexBuffer.ColorKind, Array.from({ length: m.getTotalVertices() }, () => [c.r, c.g, c.b, 1]).flat());
    if (shape === "tube") m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    return m;
  });
  const one = B.Mesh.MergeMeshes(made, true, true)!;
  one.name = name;
  return one;
}
/** A stone: a ball or a peak, knocked about, its faces flat. */
function stone(scene: B.Scene, name: string, peak: boolean): B.Mesh {
  const m = peak ? B.MeshBuilder.CreateIcoSphere(name, { radiusX: 1, radiusY: 1.45, radiusZ: 0.92, subdivisions: 2, flat: false }, scene) : B.MeshBuilder.CreateIcoSphere(name, { radiusX: 0.68, radiusY: 0.58, radiusZ: 0.6, subdivisions: 2, flat: false }, scene);
  const at = m.getVerticesData(B.VertexBuffer.PositionKind)!, colours: number[] = [];
  for (let i = 0; i < at.length; i += 3) {
    const key = `${name}|${at[i]!.toFixed(2)}|${at[i + 1]!.toFixed(2)}|${at[i + 2]!.toFixed(2)}`, k = 1 + (mixedUnit(key) - 0.5) * 0.45, up = peak ? Math.max(0, at[i + 1]! / 1.45) : 0;
    at[i] = at[i]! * k * (1 - up * 0.25) + up * 0.2; at[i + 2]! *= k * (1 - up * 0.25); at[i + 1] = at[i + 1]! * k + (peak ? 0.75 : 0.3);
    const c = painted("#6f665a"), shade = 0.75 + mixedUnit(`${key}c`) * 0.4; colours.push(c.r * shade, c.g * shade, c.b * shade, 1);
  }
  m.setVerticesData(B.VertexBuffer.PositionKind, at); m.setVerticesData(B.VertexBuffer.ColorKind, colours);
  m.convertToFlatShadedMesh();
  return m;
}

export class Models {
  /** Painted in their vertices' colours. */
  readonly paint: B.PBRMaterial;
  private made = new Map<string, B.Mesh>();
  private plains = new Map<string, B.PBRMaterial>();
  private ends = new Map<string, number>();
  constructor(private scene: B.Scene) { this.paint = pbrMat(scene, "groundPaint", [1, 1, 1], 0, 0.62, 0); }

  /** One to copy, never seen itself. */
  model(kind: Kind | "helmet"): B.Mesh {
    return this.keep(kind, () => (kind === "rock" || kind === "crag" ? stone(this.scene, kind, kind === "crag") : assemble(this.scene, kind, PARTS[kind])));
  }
  private keep(key: string, build: () => B.Mesh): B.Mesh {
    let m = this.made.get(key);
    if (!m) { m = build(); m.material = this.paint; m.isPickable = false; m.setEnabled(false); this.made.set(key, m); }
    return m;
  }
  private copy(of: B.Mesh, name: string): B.Mesh { const m = of.clone(name, null)!; m.setEnabled(true); m.isPickable = false; return m; }
  /** One of something put together elsewhere (groundbeasts.ts), its parts asked for the first time only. */
  built(key: string, parts: () => readonly Part[], name: string): B.Mesh { return this.copy(this.keep(key, () => assemble(this.scene, key, parts())), name); }
  make(kind: "helmet", name: string): B.Mesh { return this.copy(this.model(kind), name); }
  weapon(w: Weapon, name: string): B.Mesh {
    return this.copy(this.keep(`weapon|${w.id}`, () => { const { parts, reach } = weaponParts(w); this.ends.set(w.id, reach); return assemble(this.scene, w.id, parts); }), name);
  }
  /** How far ahead of the grip a weapon's end is. */
  reach(id: string): number { return this.ends.get(id) ?? 0; }
  plain(colour: string): B.PBRMaterial {
    let m = this.plains.get(colour);
    if (!m) { const c = painted(colour); this.plains.set(colour, m = pbrMat(this.scene, colour, [c.r, c.g, c.b], 0, 0.7, 0)); }
    return m;
  }
}
