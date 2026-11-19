/**
 * Pilot checks for the tricky bits of flying (house rule: the book leaves when
 * to roll to the referee): landing at a starport, and skimming a gas giant.
 * Routine (6+) Pilot (spacecraft) with DEX, by the best pilot aboard. A damaged
 * manoeuvre drive (each fault) and the Damaged thrusters quirk are DM-1 each.
 * A failure costs an hour and a hull point.
 */
import { bestFor, type CrewMember } from "./crew";
import { skillOf } from "./crew";
import type { GameState } from "./game";
import { check, describeCheck } from "./rules";
import { moraleDM } from "./payroll";

export const PILOT_POSTS = ["pilot", "captain-pilot", "pilot-astrogator", "small-craft-pilot"];

export interface PilotResult {
  ok: boolean;
  /** "Pilot (Niael Forrwick): 2D 7 +2 skill +2 DEX = 11 vs 6+, success (Effect +5)" */
  text: string;
}

/** `target`: Routine (6+) at a starport; Average (8+) on unprepared ground (a Wild Refuel, refuel.ts). */
export function pilotCheck(g: GameState, crew: readonly CrewMember[], target = 6): PilotResult {
  const p = bestFor(crew, PILOT_POSTS, "Pilot", "spacecraft", "DEX", "piloting");
  const faults = (g.ship.faults ?? []).filter((f) => f.kind === "mdrive").length;
  const c = check(`Pilot (${p?.name ?? "nobody"})`, target, [
    { label: "skill", dm: skillOf(p, "Pilot", "spacecraft") },
    { label: "DEX", dm: p?.dm.DEX ?? 0 },
    { label: "damaged thrusters", dm: (g.ship.quirks ?? []).includes("thrusters") ? -1 : 0 },
    { label: "manoeuvre drive damaged", dm: -faults },
    { label: "crew unpaid", dm: moraleDM(g) },
  ]);
  return { ok: c.success, text: describeCheck(c) };
}
