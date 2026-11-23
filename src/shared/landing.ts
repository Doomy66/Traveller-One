/**
 * Landing anywhere (the user's design, 23 November 2026): a spot picked on the Planet map (Sensors) is marked, and
 * Piloting can land there. The check is the book's for touching down in the wild (CRB p152): Average (8+), Difficult
 * (10+) or Very Difficult (12+) by the local terrain, and a ship can come down on water too. How rough counts as which
 * is a house rule: the ground's rise over 100 m (as the shore's search measures it, bridge/portground.ts).
 */
import { ICO_FACES, ICO_VERTICES } from "@planethex/grid/icosahedron";

/** The ground at a spot, as the surface worker reads it (bridge/portground.ts spotTerrain). */
export interface SpotTerrain { water: boolean; iced: boolean; aboveM: number; riseM: number }

/** A landing site marked on a world's map: where (the map's net units, as the Planet tab draws it), and its ground. */
export interface LandingMark extends SpotTerrain {
  /** The system (hex) and the body. */
  at: string;
  body: string;
  name: string;
  x: number;
  y: number;
  /** The Pilot check to set down there. */
  target: LandingTarget;
  /** A corsair base's landing field (corsair.ts): a prepared pad, Routine (6+) as at a starport. */
  base?: boolean;
}

export type LandingTarget = 6 | 8 | 10 | 12;

/** Rise over 100 m (m) up to which the ground counts as flat (8+), then rough (10+); steeper, 12+. House rule. */
const FLAT_M = 10, ROUGH_M = 30;

export function landingTarget(t: SpotTerrain): LandingTarget {
  if (t.water) return 8;
  return t.riseM <= FLAT_M ? 8 : t.riseM <= ROUGH_M ? 10 : 12;
}

export const TARGET_NAME: Record<LandingTarget, string> = { 6: "Routine (6+)", 8: "Average (8+)", 10: "Difficult (10+)", 12: "Very Difficult (12+)" };

/** What the ground there is, in a few words. */
export function groundText(t: SpotTerrain): string {
  if (t.iced) return "frozen sea";
  if (t.water) return "open water: she comes down on the sea";
  const lie = t.riseM <= FLAT_M ? "flat ground" : t.riseM <= ROUGH_M ? "rough ground" : "steep ground";
  return `${lie}, ${Math.round(t.aboveM).toLocaleString("en-GB")} m above the sea`;
}

/** The icosahedron net's faces as the Planet map lays them out (PlanetHex grid.ts netTriangle), a face edge 1. */
const H = Math.sqrt(3) / 2;
function netTriangle(f: number): [[number, number], [number, number], [number, number]] {
  const { group, column: k } = ICO_FACES[f]!;
  switch (group) {
    case "north-cap": return [[k + 0.5, 0], [k, H], [k + 1, H]];
    case "north-band": return [[k, H], [k + 0.5, 2 * H], [k + 1, H]];
    case "south-band": return [[k + 0.5, 2 * H], [k + 1.5, 2 * H], [k + 1, H]];
    default: return [[k + 1, 3 * H], [k + 1.5, 2 * H], [k + 0.5, 2 * H]];
  }
}

/** A point of the map's net as a direction from the world's centre (unit), or null off the net. */
export function netDirection(x: number, y: number): [number, number, number] | null {
  for (let f = 0; f < 20; f++) {
    const [a, b, c] = netTriangle(f);
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    const w0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / d;
    const w1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / d;
    const w2 = 1 - w0 - w1;
    if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
    const [A, B, C] = ICO_FACES[f]!.corners.map((v) => ICO_VERTICES[v]!);
    const p: [number, number, number] = [0, 1, 2].map((i) => w0 * A![i]! + w1 * B![i]! + w2 * C![i]!) as [number, number, number];
    const len = Math.hypot(...p) || 1;
    return [p[0] / len, p[1] / len, p[2] / len];
  }
  return null;
}
