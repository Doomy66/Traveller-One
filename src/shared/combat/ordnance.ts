/**
 * Missiles and torpedoes by type (High Guard 2022 pp36-40), for the fight: what a salvo of them does.
 *
 * A launcher's own load is standard (missiles, or torpedoes in a torpedo barbette or bay); other types come from
 * the ordnance a design carries, reloaded into the launchers from the magazine. Keys: a missile type as the
 * designer names it ("standard", "nuclear"...), a torpedo type with "t:" in front ("t:standard"), and "kinetic"
 * for an orbital strike missile bay's unguided kinetic missiles.
 */
import { MISSILES, TORPEDOES, type Missile, type Torpedo } from "@shipdesign/rules/ordnance";
import type { Band } from "../distance";

export interface Warhead {
  key: string;
  label: string;
  thrust: number;
  /** Damage dice a missile hits for; ×10 for Destructive (DD) warheads. 0 for those that do none. */
  dice: number;
  dd?: boolean;
  ap?: number;
  radiation?: boolean;
  /** Ion warheads drain Power instead (p37, p39): dice × this × the attack's Effect. */
  ion?: { dice: number; times: number };
  torpedo?: boolean;
  /** DM to point defence against it: decoys, multiple warheads and bomb-pumped torpedoes DM-2. */
  pdDM?: number;
  /** Multiple warheads: the salvo counts three times over when it strikes. */
  multi?: boolean;
  /** Long range missiles don't thin out every five rounds of flight. */
  longRange?: boolean;
  jumpbreaker?: boolean;
  shockwave?: boolean;
  /** Fired at an incoming salvo rather than a ship: anti-torpedo missiles (1D + Effect torpedoes), fragmentation (one missile each). */
  antiTorpedo?: boolean;
  frag?: boolean;
  /** Orbital Strike: DM-8 against a ship that can manoeuvre (p30). */
  bombard?: number;
  /** Antiradiation torpedoes: home on a ship that used electronic warfare this round or last, at DM+6; else miss. */
  antirad?: boolean;
  /** Bomb-pumped: a laser at the end, so sand works against it. */
  laser?: boolean;
  /** Nuclear (or antimatter) warheads: nuclear dampers work against them. */
  nuclear?: boolean;
}

function parse(key: string, r: { label: string; thrust?: number; damage: string; traits: readonly string[] }, torpedo: boolean): Warhead {
  const m = /^(\d+)(DD|D)/.exec(r.damage);
  const ap = r.traits.map((t) => /AP (\d+)/.exec(t)?.[1]).find(Boolean);
  const name = key.replace(/^t:/, "");
  return {
    key, label: r.label, thrust: r.thrust ?? 10, dice: m ? Number(m[1]) : 0, ...(m?.[2] === "DD" ? { dd: true } : {}),
    ...(ap ? { ap: Number(ap) } : {}), ...(r.traits.includes("Radiation") ? { radiation: true } : {}),
    ...(torpedo ? { torpedo: true } : {}),
    ...(r.traits.includes("Orbital Strike") ? { bombard: -8 } : {}),
    ...(name === "ion" ? { ion: torpedo ? { dice: 4, times: 10 } : { dice: 2, times: 5 } } : {}),
    ...(name === "decoy" || name.startsWith("multiWarhead") || name === "multiWarhead" || name.endsWith("ombPumped") || name === "bombPumped" ? { pdDM: -2 } : {}),
    ...(name.startsWith("multiWarhead") || name === "multiWarhead" ? { multi: true } : {}),
    ...(name === "longRange" ? { longRange: true } : {}),
    ...(name === "jumpbreaker" ? { jumpbreaker: true } : {}),
    ...(name === "shockwave" ? { shockwave: true } : {}),
    ...(name === "antiTorpedo" ? { antiTorpedo: true } : {}),
    ...(name === "fragmentation" ? { frag: true } : {}),
    ...(name === "antiradiation" ? { antirad: true } : {}),
    ...(name === "bombPumped" ? { laser: true } : {}),
    // Nuclear dampers work against nuclear warheads (High Guard p41), not antimatter ones.
    ...(/nuclear/i.test(name) ? { nuclear: true } : {}),
  };
}

const ALL = new Map<string, Warhead>([
  ...(Object.entries(MISSILES) as [Missile, (typeof MISSILES)[Missile]][]).map(([k, r]) => [k, parse(k, r, false)] as const),
  ...(Object.entries(TORPEDOES) as [Torpedo, (typeof TORPEDOES)[Torpedo]][]).map(([k, r]) => [`t:${k}`, parse(`t:${k}`, r, true)] as const),
  // The orbital strike missile bay's own: unguided, Thrust 6, 3D each, Orbital Strike (p33).
  ["kinetic", { key: "kinetic", label: "Kinetic Missile", thrust: 6, dice: 3, bombard: -8 }],
]);

/** A warhead by its key (standard missiles if unknown). */
export const warheadOf = (key: string | undefined): Warhead => ALL.get(key ?? "standard") ?? ALL.get("standard")!;

/** The key for a design's ordnance line. */
export const ordnanceKey = (o: { missile: string } | { torpedo: string }): string => ("missile" in o ? o.missile : `t:${o.torpedo}`);

/** Rounds a salvo takes to arrive from each band, by its Thrust (Missile Flight Times, p37). */
const FLIGHT: Readonly<Record<number, Readonly<Record<Band, number>>>> = {
  6: { adjacent: 0, close: 0, short: 0, medium: 1, long: 4, veryLong: 6, distant: 21 },
  10: { adjacent: 0, close: 0, short: 0, medium: 0, long: 1, veryLong: 4, distant: 10 },
  12: { adjacent: 0, close: 0, short: 0, medium: 0, long: 0, veryLong: 3, distant: 9 },
  15: { adjacent: 0, close: 0, short: 0, medium: 0, long: 0, veryLong: 2, distant: 7 },
};

export function flightRounds(thrust: number, band: Band): number {
  const t = thrust >= 15 ? 15 : thrust >= 12 ? 12 : thrust >= 10 ? 10 : 6;
  return FLIGHT[t]![band];
}
