/**
 * A patron's dangerous goods (Core p93, 36 on the Random Mission table, which says no more than that): what they are,
 * and what shakes them. The dangers are house rules (the user's picks 1a 2a 3a 4a, 1 January 2027). Each shake is put by
 * on the ship where it happens (`shaken`), and seen to with the crew to hand (hazards.ts hazardsDue).
 */
import type { Hazard, HazardKind, Lot } from "./cargo";
import { dice, pickOf } from "../seeded";

/** What a dangerous cargo has been through: a jump, a hard landing or a crash, a fight (the hull hit by a laser, or the hold itself), and a skim. */
export type Shake = "jump" | "hard" | "crash" | "laser" | "hold" | "skim";
/** A cargo shaken, still to be seen to: kept whole, as the hold may have lost it by then. */
export interface Shock { how: Shake; id: string; hazard: Hazard }

interface Danger {
  names: readonly [string, string];
  /** What it may do, for the offer; and what helps. */
  risk: string; guard: string;
  /** The 2D it takes, or more, for each shake to set it off; one not named does nothing to it. */
  on: Partial<Record<Shake, number>>;
  /** Looked to every week aboard. */
  weekly?: true;
}
const SURE = 2;
export const DANGERS: Readonly<Record<HazardKind, Danger>> = {
  explosives: { names: ["mining explosives", "missile warheads"], risk: "they go off if the hold is hit in a fight, or in a crash landing", guard: "Keep out of fights, and land at a port",
    on: { hold: SURE, crash: SURE } },
  radioactives: { names: ["spent reactor rods", "medical isotopes"], risk: "the casks need an engineer's eye each week, or somebody is irradiated", guard: "A good engineer keeps the casks sound",
    on: { hold: SURE }, weekly: true },
  cultures: { names: ["live virus samples", "vaccine cultures"], risk: "the crew may fall ill if the cold store fails, in a hard landing or without power", guard: "Keep her powered, land gently, and carry a medic",
    on: { hard: SURE, crash: SURE } },
  corrosives: { names: ["industrial acid", "liquid fluorine"], risk: "a tank may leak in a jump and damage one of her systems", guard: "Carry spare parts",
    on: { jump: 11 } },
  volatile: { names: ["rocket propellant", "industrial solvent"], risk: "skimming a gas giant or a laser hit may set it alight", guard: "Buy fuel in port, and keep out of fights",
    on: { skim: 9, laser: 8 } },
  animals: { names: ["breeding stock", "zoo animals"], risk: "one may get loose in any week, and hurt somebody", guard: "Somebody with Animals can catch it",
    on: {}, weekly: true },
};
const KINDS = Object.keys(DANGERS) as HazardKind[];

/** What a job's dangerous goods are, by its own seed: nothing else about the job turns on it. */
export function dangerFor(seed: string): { kind: HazardKind; name: string } {
  const d = dice(seed, "danger"), kind = pickOf(d, KINDS);
  return { kind, name: pickOf(d, DANGERS[kind].names) };
}
/** The Navy's and the Scouts' munitions: explosives. */
export const MUNITIONS = { kind: "explosives", name: "munitions" } as const;

export const hazardOf = (l: Lot): Hazard | undefined => (l.kind === "freight" ? l.hazard : undefined);

/** The ship with what she has been through put by for each dangerous cargo it could set off. Of several at once (a fight), name the worst last: only that counts. */
export function shaken<T extends { hold: readonly Lot[]; shocks?: Shock[] }>(ship: T, hold: readonly Lot[], ...hows: readonly Shake[]): T {
  const more = hold.flatMap((l): Shock[] => {
    const hazard = hazardOf(l), how = hazard && hows.filter((h) => DANGERS[hazard.kind].on[h] !== undefined).pop();
    return l.kind === "freight" && hazard && how ? [{ how, id: l.id, hazard }] : [];
  });
  return more.length ? { ...ship, shocks: [...(ship.shocks ?? []), ...more] } : ship;
}
