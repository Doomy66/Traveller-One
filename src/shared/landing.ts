/**
 * Landing anywhere (the user's design, 23 November 2026): a spot picked on the Planet map (Sensors) is marked, and
 * Piloting can land there. The check is the book's for touching down in the wild (CRB p152): Average (8+), Difficult
 * (10+) or Very Difficult (12+) by the local terrain, and a ship can come down on water too. The ground's slope (its
 * rise over 100 m, as the shore's search measures it, ui/portground.ts) sets which: under 20% flat, 20-50% the
 * Core Rulebook's rough terrain (p136), steeper than that the hardest.
 *
 * What comes of it is the Traveller Companion's (2024, pp91-92). The sensor operator can first search round the mark
 * for a safe site: a Difficult (10+) Electronics (sensors) check (2D x 10 minutes, INT), DM-2 a try after the first,
 * its Effect added to 2D on the Starship Landing table, which says how far from the mark the nearest safe site is. A
 * site found makes the landing an ordinary one, as at a starport. Landing anywhere else, the Pilot check's Effect is
 * added to 2D on the Wilderness Landing table: from a perfect landing, through a tilted ship (DM-2 or DM-4 to lift
 * off) and a crew thrown about, to a crash that holes the hull and leaves her stuck.
 * House rules: the mark stays where it was (the map is too coarse to show most of the distances); the crew are taken
 * to be strapped in for a landing; a stuck ship takes 2D days' digging and shoring before she can lift off; lifting
 * off a tilted ship is a Routine (6+) Pilot check with the table's DM, a failure costing an hour and a hull point.
 */
import { ICO_FACES, ICO_VERTICES } from "@planethex/grid/icosahedron";
import { type GameState } from "./game";
import { spanD, hoursText, check, d6, describeCheck } from "./rules";
import type { CrewMember } from "./crew";
import { sensorOperator } from "./traffic";
import { handOf, nobody, handDMs } from "./skills";
import { SHIP } from "./ship";
import { moraleDM } from "./payroll";
import type { Body } from "./bodies";
import { addTask } from "./tasks";
import { logDate } from "./shiplog";

/** The ground at a spot, as the surface worker reads it (ui/portground.ts spotTerrain). */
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
  /** Marked at a settlement the detailed scan found (planetview.ts): its name. The ground there, searched as anywhere. */
  near?: string;
  /** The sensors' search round the mark (Companion p91): how far off the safe site found is, if one was. */
  site?: string;
  /** Searches made round this mark (DM-2 each after the first), and whether the last found nothing. */
  searches?: number;
  none?: string;
}

export type LandingTarget = 6 | 8 | 10 | 12;

/** Rise over 100 m (m), so the slope in per cent, up to which the ground counts as flat (8+), then rough (10+, CRB p136's 20-50% slopes); steeper, 12+. */
const FLAT_M = 20, ROUGH_M = 50;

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

/** The sensors' search for a safe landing site (Companion p91): Difficult (10+), 2D x 10 minutes, DM-2 a try after the first. */
export const SITE_SEARCH = 10;

/**
 * The Starship Landing table (Companion p91): 2D + the search's Effect, and the world's Size code: how far off the
 * safe site is, or none within 100 km x Size. `d6` gives a die.
 */
export function siteFound(result: number, size: number, d6: () => number): { far: string } | { none: string } {
  const sz = Math.max(1, size), two = () => d6() + d6();
  if (result <= 0) return { none: `no safe site within ${(100 * sz).toLocaleString("en-GB")} km` };
  if (result <= 3) return { far: `${(two() * 10 * sz).toLocaleString("en-GB")} km` };
  if (result <= 7) return { far: `${two() * sz} km` };
  if (result <= 11) return { far: `${two()} km` };
  if (result <= 14) return { far: `${two() * 100} m` };
  return { far: "a few metres" };
}

/** How a wilderness landing went (Companion p92): 2D + the Pilot check's Effect. */
export interface WildLanding {
  result: number;
  text: string;
  /** Hull damage, in dice for every 100 tons of the ship; damage to each of the crew, in dice. */
  hullDice: number;
  hurtDice: number;
  /** Tilted: the DM against lifting off again. Stuck: she can't lift off until dug free. */
  tilt: 0 | 2 | 4;
  stuck: boolean;
}

/** What a landing came to (`afloat`: on open sea, told as one). */
export function wildLanding(result: number, afloat = false): WildLanding {
  const o = (text: string, hullDice: number, hurtDice: number, tilt: 0 | 2 | 4, stuck = false): WildLanding => ({ result, text, hullDice, hurtDice, tilt, stuck });
  if (result <= 0) return o(afloat ? "a crash on the water: she is holed and lies too low to lift off" : "a crash landing: she is stuck fast", 8, 3, 0, true);
  if (result <= 3) return o(`an extremely rough landing, the ship ${afloat ? "listing badly" : "badly tilted"}`, 2, 2, 4);
  if (result <= 7) return o(`a very rough landing, the ship ${afloat ? "listing" : "tilted"}`, 0, 1, 2);
  if (result <= 11) return o("good enough: not quite level, and everyone bounced about", 0, 0, 0);
  if (result <= 14) return o("an entirely acceptable landing", 0, 0, 0);
  return o("a perfect landing", 0, 0, 0);
}

/** Digging a stuck ship free (house rule: the book says only "significant work"): 2D days. */
export const DIG_DAYS_DICE = 2;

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

/** Down on open sea. */
export const onWater = (g: GameState): boolean => g.ship.loc.spot?.on === "water";

/** Dig a stuck ship free (house rule; pumped out and patched, on water): 2D days of digging and shoring, a task the HUD can fast-forward. */
export function digFree(g: GameState): GameState {
  const days = spanD(DIG_DAYS_DICE);
  return addTask(g, { kind: "dig", label: onWater(g) ? "Pumping the ship out" : "Digging the ship free", hours: days * 24, hud: true,
    log: `${logDate(g)} The crew ${onWater(g) ? "patched her seams and pumped her dry" : "dug and shored the ship free"} after ${hoursText(days * 24)} of work: she can lift off.` });
}

/**
 * Search round the mark for a safe landing site (Companion p91): Difficult (10+) Electronics (sensors), INT, 2D x 10
 * minutes, DM-2 a try after the first; its Effect on the Starship Landing table, by the world's Size.
 */
export function searchSite(g: GameState, crew: readonly CrewMember[], b: Body, mk: LandingMark): GameState {
  const op2 = sensorOperator(crew), hand = op2 ? handOf(op2, { skill: "Electronics", spec: "sensors", stats: ["INT"] }) : nobody("Electronics");
  const c = check(`Searching for a landing site (${hand.name})`, SITE_SEARCH, [
    ...handDMs(hand),
    { label: "sensors", dm: SHIP.sensorDM },
    { label: "damaged sensors", dm: (g.ship.quirks ?? []).includes("sensors") ? -1 : 0 },
    { label: "crew unpaid", dm: moraleDM(g) },
    { label: "searched before", dm: -2 * (mk.searches ?? 0) },
  ]);
  const r = siteFound(d6() + d6() + c.effect, Math.round(b.diameterKm / 1600), d6);
  const line = `${describeCheck(c)}: ${"far" in r ? `a safe landing site ${r.far} from the mark` : r.none}.`;
  return addTask(g, { kind: "siteSearch", label: `Searching ${b.name} for a landing site`, hours: (spanD(2) * 10) / 60, hud: true,
    siteSearch: { x: mk.x, y: mk.y, ...("far" in r ? { far: r.far } : { none: r.none }) }, log: `${logDate(g)} ${line}` });
}
