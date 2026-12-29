/**
 * Stolen goods (house rules, the user's, 17 December 2026; the books only say they are hard to sell in the open).
 *
 * What we loot from a ship is stolen, a pirate's too: it was somebody's before it was theirs. What a letter of marque
 * covers is ours. Stolen goods are no crime to carry, and no search looks for them, but the open market won't have them:
 * - A corsair base buys them as it buys anything, at its full price (market.ts sell; contraband.ts sellBlack), and so does
 *   a world of Law Level 0, where nobody asks; a small one has few such buyers, each wanting less (market.ts stolenBuyers),
 *   and one nobody lives on has none.
 * - Any black market we deal with cleans them, for CLEAN_SHARE of their market value: then they sell like any others.
 * - A starport, or a naval or scout base, takes them as lost property, for a prize court's share of their market value.
 * Goods found adrift (a derelict's) were nobody's, so they aren't stolen.
 */
import { cr } from "../text";
import type { GameState } from "../game";
import type { Universe, World } from "../universe";
import type { CrewMember } from "../crew";
import type { Lot } from "./cargo";
import { atStarport, dockedBase } from "../bases";
import { PRIZE_SHARE } from "../marque";
import { spanD } from "../rules";
import { booked, cantAfford } from "../books";
import { logged } from "../shiplog";
import { addTask, inspectionBlock, paidWhenDone } from "../tasks";
import { portAt, saleValue, shutAway } from "./market";
import { blackSaleValue, dealing, isContraband } from "./contraband";

export type Goods = Extract<Lot, { kind: "goods" }>;

/** What a black market asks to clean stolen goods, of their market value. */
export const CLEAN_SHARE = 0.1;

/** A share of what a lot fetches here, all of it at the next buyer's price, before any broker's cut: the black market's price for what is banned here. */
function shareOf(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], lot: Goods, share: number): number {
  const { perTon } = isContraband(lot, w) ? blackSaleValue(g, w, crew, lot, portAt(u, g, w)) : saleValue(g, u, w, crew, lot, true);
  return Math.round(perTon * lot.tons * share);
}

/** What the black market here asks to clean a lot, or null if it isn't ours to clean or we have no dealings with one. */
export const cleanCost = (g: GameState, u: Universe, w: World, crew: readonly CrewMember[], lot: Goods): number | null =>
  lot.stolen && !lot.mission && dealing(g, w) ? shareOf(g, u, w, crew, lot, CLEAN_SHARE) : null;

/** What handing a lot in here pays, or null if it isn't ours to hand in or there is nobody here to take it. */
export const handInPay = (g: GameState, u: Universe, w: World, crew: readonly CrewMember[], lot: Goods): number | null =>
  lot.stolen && !lot.mission && (atStarport(g.ship.loc) || dockedBase(g) !== null) ? shareOf(g, u, w, crew, lot, PRIZE_SHARE) : null;

/** Have a stolen lot cleaned by the black market here. Says why instead if it can't be. */
export function cleanGoods(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], index: number): GameState | string {
  const lot = g.ship.hold[index];
  if (lot?.kind !== "goods" || !lot.stolen) return g;
  const cost = cleanCost(g, u, w, crew, lot);
  if (cost === null) return "Find a black market first.";
  const held = inspectionBlock(g), why = held ? `${held}.` : shutAway(g, lot) ?? cantAfford(g, cost);
  if (why) return why;
  // What the cleaning cost is part of what the lot cost us, for its profit when sold.
  const { stolen: _s, ...bare } = lot, clean = { ...bare, paid: Math.round(lot.paid + cost / lot.tons), cleaned: true as const };
  return addTask({ ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "law", -cost), hold: g.ship.hold.map((l, i) => (i === index ? clean : l)),
    log: logged(g, `Had ${lot.tons} t of stolen ${lot.name} cleaned on the black market at ${w.name} for ${cr(cost)}: it no longer counts as stolen.`) } },
    { kind: "clean", label: `Cleaning ${lot.name}`, hours: spanD(1) });
}

/** Hand a stolen lot in as lost property. Says why instead if it can't be. */
export function handIn(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], index: number): GameState | string {
  const lot = g.ship.hold[index];
  if (lot?.kind !== "goods" || !lot.stolen) return g;
  const pay = handInPay(g, u, w, crew, lot);
  if (pay === null) return "Dock or land at a starport, or dock at a naval or scout base, first.";
  const held = inspectionBlock(g), why = held ? `${held}.` : shutAway(g, lot);
  if (why) return why;
  return paidWhenDone(g, { ...g, ship: { ...g.ship, credits: g.ship.credits + pay, hold: g.ship.hold.filter((_, i) => i !== index) } }, "salvage",
    `Handed in ${lot.tons} t of stolen ${lot.name} at ${w.name}: a reward of ${cr(pay)}.`,
    { kind: "sell", label: `Handing in ${lot.name}`, hours: spanD(1) });
}
