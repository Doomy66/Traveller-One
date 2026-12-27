/**
 * Passengers (Mongoose Traveller 2022 Core Rulebook pp238-240).
 *
 * - Four passages: high (a stateroom and a ton of luggage in the hold),
 *   middle (a stateroom and 100 kg of luggage in the hold), basic (two to a stateroom, or two tons of the hold
 *   each once the staterooms are full) and low (a low berth).
 * - How many want passage to a world: for each passage, a 2D traffic roll
 *   on the traffic table with the book's DMs: the Effect of the crew's best
 *   Broker, Carouse or Streetwise check, the chief steward's Steward skill,
 *   both worlds' population, starport and travel zone, -1 a parsec past the
 *   first, high passage -4 and low +1; and the route's traffic DM from Far
 *   Trader's numbers, as freight has. Seeded by the worlds and the period.
 * - Fares are the book's for each jump on the way, added up (the table is for a
 *   single jump), paid on
 *   boarding. Their life support is taken then too (a house rule: about half a
 *   month's, Cr500 a stateroom passenger, Cr100 a low one).
 * - Stewards (Core p158): a level of Steward for every 10 high passengers and
 *   for every 100 middle, and someone with Steward 0 can serve 10 middle; the
 *   levels of the crew holding the steward post set how many can be carried.
 * - They leave at their destination's starport. Low passengers are revived
 *   first: Routine (6+) Medic, INT, with each one's END DM, DM+1 on a TL12+
 *   ship (Core p158; revive below). On a failure they die.
 */

import { type CrewMember, rolesOf, skillOf } from "../crew";
import { rollFor } from "../rolling";
import { bestHand, canAct, chance, handDMs, skillCheck, UNTRAINED, type DM, type Way } from "../skills";
import type { GameState } from "../game";
import { SHIP, shipChanged, type Ship } from "../ship";
import type { World } from "../universe";
import { tenths, type Passenger } from "./cargo";

export type Passage = Passenger["passage"];
export const PASSAGES: readonly Passage[] = ["high", "middle", "basic", "low"];
export const PASSAGE_NAME: Readonly<Record<Passage, string>> = { high: "High", middle: "Middle", basic: "Basic", low: "Low" };

/** Fares, Cr a passenger, for a single jump of so many parsecs (CRB p239); the table stops at 6. */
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

/** Luggage in the hold, tons a passenger (CRB p238): a ton for high passage, 100 kg for middle; basic and low carry 10 kg with them. */
export const LUGGAGE_TONS: Readonly<Record<Passage, number>> = { high: 1, middle: 0.1, basic: 0, low: 0 };

/** A world's DM to passenger traffic (CRB): population, starport, travel zone. */
export function passengerWorldDM(pop: number, port: string, zone: string): number {
  let dm = pop <= 1 ? -4 : pop >= 8 ? 3 : pop >= 6 ? 1 : 0;
  dm += ({ A: 2, B: 1, E: -1, X: -3 } as Record<string, number>)[port] ?? 0;
  dm += zone === "A" ? 1 : zone === "R" ? -4 : 0;
  return dm;
}

/** The fare for a passage on one jump of this many parsecs. */
export function fareFor(passage: Passage, parsecs: number): number {
  return FARES[passage][Math.min(6, Math.max(1, parsecs))]!;
}

/** The crew's chief steward's Steward skill, -3 if nobody is trained. */
export function stewardSkill(crew: readonly CrewMember[]): number {
  return bestHand(crew, { skill: "Steward", stats: [] }).level;
}

/** A level of Steward looks after 10 high passengers, or 100 middle; Steward 0, 10 middle (Core p158). */
export const STEWARD_LOOKS_AFTER = { high: 10, middle: 100, middleAt0: 10 };

/** The crew holding the steward post. */
export function stewardsOf(crew: readonly CrewMember[]): CrewMember[] {
  // Only those fit and willing (skills.ts canAct): not the dead, the out cold, the away, nor any refusing duty.
  return crew.filter((m) => rolesOf(m).includes("steward") && canAct(m));
}

/** The stewards' service: their Steward levels added up, and how many of them have Steward 0. */
export interface Service { levels: number; zeros: number }
export function serviceOf(crew: readonly CrewMember[]): Service {
  const s = stewardsOf(crew);
  return { levels: s.reduce((t, m) => t + Math.max(0, skillOf(m, "Steward")), 0), zeros: s.filter((m) => skillOf(m, "Steward") === 0).length };
}

/** Whether the stewards can look after so many high and middle passengers: a level each 10 high, then a level each 100 middle (Steward 0, 10 middle). */
export function stewardsCover(sv: Service, high: number, middle: number): boolean {
  const forHigh = Math.ceil(high / STEWARD_LOOKS_AFTER.high);
  return forHigh <= sv.levels && middle <= (sv.levels - forHigh) * STEWARD_LOOKS_AFTER.middle + sv.zeros * STEWARD_LOOKS_AFTER.middleAt0;
}

/** How many more high, and how many more middle, passengers the stewards can take on, with those aboard. */
export function stewardRoom(sv: Service, high: number, middle: number): { high: number; middle: number } {
  const forMiddle = Math.max(0, Math.ceil((middle - sv.zeros * STEWARD_LOOKS_AFTER.middleAt0) / STEWARD_LOOKS_AFTER.middle));
  const forHigh = Math.ceil(high / STEWARD_LOOKS_AFTER.high);
  return {
    high: Math.max(0, (sv.levels - forMiddle) * STEWARD_LOOKS_AFTER.high - high),
    middle: forHigh > sv.levels ? 0 : Math.max(0, (sv.levels - forHigh) * STEWARD_LOOKS_AFTER.middle + sv.zeros * STEWARD_LOOKS_AFTER.middleAt0 - middle),
  };
}

/** The Effect of the crew's best Broker, Carouse or Streetwise check (Average, 8+) on a 2D roll. */
export function findingEffect(crew: readonly CrewMember[], roll2d: number): number {
  return roll2d + Math.max(UNTRAINED, bestHand(crew, FINDING).dm) - 8;
}

/** Finding passengers (CRB p239): Broker, Carouse or Streetwise, each with its characteristic. */
export const FINDING: readonly Way[] = [{ skill: "Broker", stats: ["EDU", "SOC"] }, { skill: "Carouse", stats: ["SOC"] }, { skill: "Streetwise", stats: ["INT"] }];

/**
 * Passenger Traffic table: how many D6 of passengers for a modified 2D roll
 * (1 or less to 20 or more). Its own bands, not the freight table's: checked
 * against worked examples on the Mongoose forum (11 gives 4D, 15 gives 5D, 16 gives 6D).
 */
export function passengerDice(result: number): number {
  const t = [0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 7, 8, 9, 10];
  return t[Math.max(0, Math.min(t.length - 1, result - 1))]!;
}

/**
 * Passengers wanting each passage, from a traffic total (all the DMs but the passage's own), a dice
 * source, and any DMs for some passages only (the ship's passenger reputation: high and middle).
 */
export function trafficFor(total: number, roll: (n: number) => number, extra: Partial<Record<Passage, number>> = {}): Record<Passage, number> {
  const out = {} as Record<Passage, number>;
  for (const p of PASSAGES) out[p] = roll(passengerDice(roll(2) + total + PASSAGE_DM[p] + (extra[p] ?? 0)));
  return out;
}

/** Berths: staterooms and low berths, what the crew and passengers aboard use, and what is free. */
export interface Berths {
  staterooms: number;
  /** The crew who sleep in the staterooms (the marines in barracks don't, nor those bedded down in the hold), and the staterooms they take. */
  crewInRooms: number;
  crewRooms: number;
  /** Staterooms the passengers aboard take: one each for high and middle, one for every two basic. */
  passengerRooms: number;
  freeRooms: number;
  lowBerths: number;
  freeLow: number;
  /** High and middle passengers aboard, the stewards (crew holding the post) and their service, and how many more of each they can take on. */
  high: number;
  middle: number;
  stewards: number;
  service: Service;
  room: { high: number; middle: number };
}

export function aboard(g: GameState): Record<Passage, number> {
  const n: Record<Passage, number> = { high: 0, middle: 0, basic: 0, low: 0 };
  for (const p of g.ship.passengers ?? []) n[p.passage] += p.count;
  return n;
}

/** Basic passengers bedded down in the hold, 2 t each. */
export const BASIC_HOLD_TONS = 2;
export function basicInHold(g: GameState): number {
  return (g.ship.passengers ?? []).reduce((s, p) => s + (p.passage === "low" ? 0 : p.inHold ?? 0), 0);
}

/**
 * A frozen crew's own low berths, brought across and stowed in our hold when ours are full (the user's, 15 December
 * 2026): half a ton each (High Guard), the sleepers in them still frozen.
 */
export const POD_TONS = 0.5;
export function podsInHold(g: GameState): number {
  return (g.ship.passengers ?? []).reduce((s, p) => s + (p.passage === "low" ? p.inHold ?? 0 : 0), 0);
}

/** Prisoners a brig holds (High Guard p52). */
export const BRIG_PRISONERS = 6;
/** Captives held in the brigs. */
export function inBrigs(g: GameState): number {
  return (g.ship.passengers ?? []).reduce((s, p) => s + (p.inBrig ?? 0), 0);
}
/** Room left in the brigs. */
export const freeBrig = (g: GameState): number => Math.max(0, SHIP.brigs * BRIG_PRISONERS - inBrigs(g));

/** The staterooms a set of passengers takes (basic passengers in the hold or a brig take none). */
export function roomsFor(n: Record<Passage, number>, inHold = 0): number {
  return n.high + n.middle + Math.ceil(Math.max(0, n.basic - inHold) / 2);
}

/** The crew who sleep in a ship's staterooms: all but the marines, who live in the design's barracks (ship.ts: as many as it carries), and the dead, whose beds are free at once. */
function roomers(ship: Ship, everyone: readonly CrewMember[]): number {
  const crew = everyone.filter((m) => !m.dead), barracks = ship.crew.find((c) => c.role === "marine")?.count ?? 0;
  return crew.length - Math.min(barracks, crew.filter((m) => m.post === "marine").length);
}

/**
 * The crew a ship has no bed for. Changing ships (shipyard.ts buyShip, fleet.ts) they sleep in her hold, 2 t each as basic
 * passengers do (the user's, 17 December 2026: a ship was bought with too few beds and nothing said), until enough leave
 * or there are more staterooms (bunksFreed). Nobody is hired without a bed.
 */
export const bedless = (ship: Ship, crew: readonly CrewMember[]): number => Math.max(0, roomers(ship, crew) - ship.staterooms * (ship.doubleOccupancy ? 2 : 1));

/** Why the crew with no bed on another ship can't sleep in her hold, which will have `tons` in it already: null if they can. */
export function noBeds(ship: Ship, crew: readonly CrewMember[], tons: number): string | null {
  const n = bedless(ship, crew), room = Math.max(0, ship.cargoCapacity - tons);
  return n * BASIC_HOLD_TONS > room ? `The ${ship.type} has no beds for ${n} of the crew, and a bed in her hold for ${n === 1 ? "them" : "each"} would take ${n * BASIC_HOLD_TONS} t, with ${tenths(room)} t free.` : null;
}

/** Fewer of the crew need a bed in the hold than do now: what the hold gets back. Null if none. */
export function bunksFreed(g: GameState, crew: readonly CrewMember[]): GameState | null {
  // Another ship chosen, her page still to load: these are not her beds (playtest, 17 December 2026).
  if (shipChanged()) return null;
  const now = g.ship.crewInHold ?? 0, n = Math.min(now, bedless(SHIP, crew));
  return n === now ? null : { ...g, ship: { ...g.ship, crewInHold: n || undefined } };
}

export function berthsOf(g: GameState, crew: readonly CrewMember[]): Berths {
  const n = aboard(g), crewInRooms = roomers(SHIP, crew) - (g.ship.crewInHold ?? 0);
  const crewRooms = Math.ceil(crewInRooms / (SHIP.doubleOccupancy ? 2 : 1));
  const passengerRooms = roomsFor(n, basicInHold(g) + inBrigs(g));
  return {
    staterooms: SHIP.staterooms, crewInRooms, crewRooms, passengerRooms,
    freeRooms: Math.max(0, SHIP.staterooms - crewRooms - passengerRooms),
    lowBerths: SHIP.lowBerths, freeLow: Math.max(0, SHIP.lowBerths - (n.low - podsInHold(g))),
    high: n.high, middle: n.middle, stewards: stewardsOf(crew).length, service: serviceOf(crew), room: stewardRoom(serviceOf(crew), n.high, n.middle),
  };
}

/**
 * Opening a low berth (Core p158): a Routine (6+) Medic check, INT, by the best Medic aboard (untrained -3), with the
 * passenger's END DM, DM+1 on a ship of TL12 or more; failed, the passenger does not survive. (The book's DM-2 for a
 * non-human and DM-1 for an emergency low berth don't arise: passengers are taken as human, and travel in the ship's
 * own low berths.)
 */
export const REVIVE_TARGET = 6;
export function reviveDMs(crew: readonly CrewMember[], endDM: number, shipTL: number, morale = 0): DM[] {
  return [...handDMs(bestHand(crew, { skill: "Medic", stats: ["INT"] })), { label: "the passenger's END", dm: endDM }, ...(shipTL >= 12 ? [{ label: "TL12+ ship", dm: 1 }] : []), ...(morale ? [{ label: "crew unpaid", dm: morale }] : [])];
}
export function revive(crew: readonly CrewMember[], roll2d: number, endDM: number, shipTL: number, morale = 0): boolean {
  const dms = reviveDMs(crew, endDM, shipTL, morale), name = `Reviving a low passenger (${bestHand(crew, { skill: "Medic", stats: ["INT"] }).name})`;
  return skillCheck(name, rollFor(name, REVIVE_TARGET, dms, roll2d), REVIVE_TARGET, dms).success;
}
/** The chance a low passenger of average END (DM+0) survives revival. */
export const reviveChance = (crew: readonly CrewMember[], shipTL: number, morale = 0) => chance(reviveDMs(crew, 0, shipTL, morale).reduce((t, d) => t + d.dm, 0), REVIVE_TARGET);

export type { World };
