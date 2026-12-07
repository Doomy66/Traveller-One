/**
 * Pilot checks for the tricky bits of flying, Pilot (spacecraft) with DEX, by the best pilot aboard (Core pp152,
 * 157): landing at a starport, Routine (6+), with DM+2 for taking 1D minutes over it as most pilots do; docking at a
 * highport, Routine (6+) (the book's docking with another vessel); skimming a gas giant, by the Companion's layer
 * crossings (skimming.ts) in place of the CRB's single Difficult (10+) check. A damaged
 * manoeuvre drive (each fault) and the Damaged thrusters quirk are DM-1 each. What a failure costs is a house rule
 * (the book: "landed improperly or even crashed"): a landing at a port or prepared site an hour and a hull point, a
 * docking a second approach, half an hour. Landing in the wild goes by the Companion's table instead (landing.ts).
 */
import { handAt, type CrewMember } from "./crew";
import { handDMs, type DM } from "./skills";
import type { GameState } from "./game";
import { check, describeCheck } from "./rules";
import { moraleDM } from "./payroll";

export const PILOT_POSTS = ["pilot", "captain-pilot", "pilot-astrogator", "small-craft-pilot"];

export interface PilotResult {
  ok: boolean;
  effect: number;
  /** "Pilot (Niael Forrwick): 2D 7 +2 skill +2 DEX = 11 vs 6+, success (Effect +5)" */
  text: string;
}

/** The checks' targets (Core pp152, 157). */
export const LANDING = 6, DOCKING = 6, SKIMMING = 10, WILD_LANDING = 8;
/** Taking 1D minutes over a landing at a starport, as most pilots do (Core p152). */
export const UNHURRIED: DM = { label: "taking 1D minutes", dm: 2 };

/** `target`: Routine (6+) at a starport; Average (8+) on unprepared ground (a Wild Refuel, refuel.ts); a skim's layer crossings 8+ and 10+ (skimming.ts). */
export function pilotCheck(g: GameState, crew: readonly CrewMember[], target = LANDING, extra: readonly DM[] = []): PilotResult {
  const { who, dms } = pilotDMs(g, crew, extra);
  const c = check(`Pilot (${who})`, target, dms);
  return { ok: c.success, effect: c.effect, text: describeCheck(c) };
}

/** Who makes a Pilot check, and its DMs: the pilot's, the ship's damage, the crew's pay; `extra`. */
export function pilotDMs(g: GameState, crew: readonly CrewMember[], extra: readonly DM[] = []): { who: string; dms: DM[] } {
  const p = handAt(crew, PILOT_POSTS, "Pilot", "spacecraft", "DEX");
  const faults = (g.ship.faults ?? []).filter((f) => f.kind === "mdrive").length;
  return { who: p.name, dms: [
    ...handDMs(p),
    { label: "damaged thrusters", dm: (g.ship.quirks ?? []).includes("thrusters") ? -1 : 0 },
    { label: "manoeuvre drive damaged", dm: -faults },
    { label: "crew unpaid", dm: moraleDM(g) },
    ...extra,
  ] };
}
