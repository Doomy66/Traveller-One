/**
 * Passengers (Mongoose Traveller 2022 Core Rulebook pp238-240).
 *
 * - Four passages: high (a stateroom and a ton of luggage in the hold),
 *   middle (a stateroom), basic (two to a stateroom, or two tons of the hold
 *   each once the staterooms are full) and low (a low berth).
 * - How many want passage to a world: for each passage, a 2D traffic roll
 *   on the traffic table with the book's DMs: the Effect of the crew's best
 *   Broker, Carouse or Streetwise check, the chief steward's Steward skill,
 *   both worlds' population, starport and travel zone, -1 a parsec past the
 *   first, high passage -4 and low +1; and the route's traffic DM from Far
 *   Trader's numbers, as freight has. Seeded by the worlds and the period.
 * - Fares are the book's for the parsecs travelled, all legs together, paid on
 *   boarding. Their life support is taken then too (a house rule: about half a
 *   month's, Cr500 a stateroom passenger, Cr100 a low one).
 * - House rule: high passengers need a steward: Steward 0 for up to 9,
 *   Steward 1 for 10 to 19, and so on (each full 10 needs another level).
 * - They leave at their destination's starport. Low passengers are revived
 *   first: 2D + the best Medic aboard, 5+ (the classic rule; untrained counts
 *   as no DM). On a failure they die.
 */
import type { CrewMember } from "../crew";
import { skillOf } from "../crew";
import type { GameState, Passenger } from "../game";
import { SHIP } from "../ship";
import type { World } from "../universe";

export type Passage = Passenger["passage"];
export const PASSAGES: readonly Passage[] = ["high", "middle", "basic", "low"];
export const PASSAGE_NAME: Readonly<Record<Passage, string>> = { high: "High", middle: "Middle", basic: "Basic", low: "Low" };

/** Fares, Cr a passenger, by parsecs travelled (CRB p239); the table stops at 6. */
export const FARES: Readonly<Record<Passage, readonly number[]>> = {
  high: [0, 9_000, 14_000, 21_000, 34_000, 60_000, 210_000],
  middle: [0, 6_500, 10_000, 14_000, 23_000, 40_000, 130_000],
  basic: [0, 2_000, 3_000, 5_000, 8_000, 14_000, 55_000],
  low: [0, 700, 1_300, 2_200, 3_900, 7_200, 27_000],
};

/** The traffic roll's DM for each passage (CRB). */
const PASSAGE_DM: Readonly<Record<Passage, number>> = { high: -4, middle: 0, basic: 0, low: 1 };

/** Life support taken at boarding, Cr a passenger (house rule). */
export const PASSENGER_LIFE_SUPPORT: Readonly<Record<Passage, number>> = { high: 500, middle: 500, basic: 500, low: 100 };

/** Luggage in the hold, tons a passenger: high passage only. */
export const LUGGAGE_TONS: Readonly<Record<Passage, number>> = { high: 1, middle: 0, basic: 0, low: 0 };

/** A world's DM to passenger traffic (CRB): population, starport, travel zone. */
export function passengerWorldDM(pop: number, port: string, zone: string): number {
  let dm = pop <= 1 ? -4 : pop >= 8 ? 3 : pop >= 6 ? 1 : 0;
  dm += ({ A: 2, B: 1, E: -1, X: -3 } as Record<string, number>)[port] ?? 0;
  dm += zone === "A" ? 1 : zone === "R" ? -4 : 0;
  return dm;
}

/** The fare for a passage over this many parsecs in all. */
export function fareFor(passage: Passage, parsecs: number): number {
  return FARES[passage][Math.min(6, Math.max(1, parsecs))]!;
}

/** The crew's chief steward's Steward skill, -3 if nobody is trained. */
export function stewardSkill(crew: readonly CrewMember[]): number {
  return Math.max(-3, ...crew.map((m) => skillOf(m, "Steward")));
}

/** The most high passengers the steward can look after: none untrained, 9 at Steward 0, 19 at Steward 1... */
export function highLimit(crew: readonly CrewMember[]): number {
  const s = stewardSkill(crew);
  return s < 0 ? 0 : s * 10 + 9;
}

/** The Effect of the crew's best Broker, Carouse or Streetwise check (Average, 8+) on a 2D roll. */
export function findingEffect(crew: readonly CrewMember[], roll2d: number): number {
  const best = Math.max(-3, ...crew.flatMap((m) => [
    skillOf(m, "Broker") + Math.max(m.dm.EDU, m.dm.SOC),
    skillOf(m, "Carouse") + m.dm.SOC,
    skillOf(m, "Streetwise") + m.dm.INT,
  ]));
  return roll2d + best - 8;
}

/**
 * Passenger Traffic table: how many D6 of passengers for a modified 2D roll
 * (1 or less to 20 or more). Its own bands, not the freight table's: checked
 * against worked examples on the Mongoose forum (11 gives 4D, 15 gives 5D, 16 gives 6D).
 */
export function passengerDice(result: number): number {
  const t = [0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 7, 8, 9, 10];
  return t[Math.max(0, Math.min(t.length - 1, result - 1))]!;
}

/** Passengers wanting each passage, from a traffic total (all the DMs but the passage's own) and a dice source. */
export function trafficFor(total: number, roll: (n: number) => number): Record<Passage, number> {
  const out = {} as Record<Passage, number>;
  for (const p of PASSAGES) out[p] = roll(passengerDice(roll(2) + total + PASSAGE_DM[p]));
  return out;
}

/** Berths: staterooms and low berths, what the crew and passengers aboard use, and what is free. */
export interface Berths {
  staterooms: number;
  crewRooms: number;
  /** Staterooms the passengers aboard take: one each for high and middle, one for every two basic. */
  passengerRooms: number;
  freeRooms: number;
  lowBerths: number;
  freeLow: number;
  /** High passengers aboard, and how many the steward can look after. */
  high: number;
  highLimit: number;
}

export function aboard(g: GameState): Record<Passage, number> {
  const n: Record<Passage, number> = { high: 0, middle: 0, basic: 0, low: 0 };
  for (const p of g.ship.passengers ?? []) n[p.passage] += p.count;
  return n;
}

/** Basic passengers bedded down in the hold, 2 t each. */
export const BASIC_HOLD_TONS = 2;
export function basicInHold(g: GameState): number {
  return (g.ship.passengers ?? []).reduce((s, p) => s + (p.inHold ?? 0), 0);
}

/** The staterooms a set of passengers takes (basic passengers in the hold take none). */
export function roomsFor(n: Record<Passage, number>, inHold = 0): number {
  return n.high + n.middle + Math.ceil(Math.max(0, n.basic - inHold) / 2);
}

export function berthsOf(g: GameState, crew: readonly CrewMember[]): Berths {
  const n = aboard(g);
  const crewRooms = Math.ceil(crew.length / (SHIP.doubleOccupancy ? 2 : 1));
  const passengerRooms = roomsFor(n, basicInHold(g));
  return {
    staterooms: SHIP.staterooms, crewRooms, passengerRooms,
    freeRooms: Math.max(0, SHIP.staterooms - crewRooms - passengerRooms),
    lowBerths: SHIP.lowBerths, freeLow: Math.max(0, SHIP.lowBerths - n.low),
    high: n.high, highLimit: highLimit(crew),
  };
}

/** Low passengers revived on arrival: 2D + the best Medic aboard (untrained, no DM), 5+ to live. */
export function revive(crew: readonly CrewMember[], roll2d: number): boolean {
  const medic = Math.max(0, ...crew.map((m) => skillOf(m, "Medic")));
  return roll2d + medic >= 5;
}

/** Short words for a group: "3 high", "1 low". */
export function groupText(p: Passenger): string {
  return `${p.count} ${p.passage}`;
}

export type { World };
