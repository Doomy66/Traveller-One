/**
 * Asking round a port for someone with one skill (house rule, the user's choice, 7 December 2026; the book has no
 * rule for finding a particular hand). Modelled on finding a black-market supplier (Core p241): an Average (8+)
 * Admin (EDU) or Streetwise (INT or SOC) check by the crew's best at it, 1D days. A world's population makes it
 * easier or harder: DM-2 at population 3 or less, DM-1 at 4 or 5, DM+1 at 9 or more. Success finds one, Effect 4+
 * two; they can be hired into any post at that port for four weeks.
 */

import type { World } from "./universe";
import { addDays, addTask, type GameState } from "./game";
import { dice } from "./trade/market";
import { spanD, hoursText } from "./rules";
import { bestHand, chance, handDMs, type Hand, type Way } from "./skills";
import type { CrewMember } from "./crew";

export const LOOKING_HAND = "Asking round for a hand";
const WAYS: readonly Way[] = [{ skill: "Admin", stats: ["EDU"] }, { skill: "Streetwise", stats: ["INT", "SOC"] }];
const TARGET = 8, TWO_AT = 4, KEEP_DAYS = 28;

/** The world's population DM to finding someone. */
export const populationDM = (w: World): number => {
  const p = w.profile.population;
  return p <= 3 ? -2 : p <= 5 ? -1 : p >= 9 ? 1 : 0;
};

/** Whether someone is out asking now. */
export const askingRound = (g: GameState): boolean => (g.ship.busy?.tasks ?? []).some((t) => t.label === LOOKING_HAND);

/** Who would go, their DM in all (with what makes it up) and the chance of finding anyone. */
export function handSearch(w: World, crew: readonly CrewMember[]): { hand: Hand; dm: number; dms: { label: string; dm: number }[]; chance: number } {
  const hand = bestHand(crew.filter((m) => !m.away), WAYS), pop = populationDM(w);
  const dms = [...handDMs(hand), ...(pop ? [{ label: `population ${w.profile.population}`, dm: pop }] : [])];
  const dm = hand.dm + pop;
  return { hand, dm, dms, chance: chance(dm, TARGET) };
}

/** The ones found here and still looking for a berth, once the asking is done. */
export function handsHere(g: GameState, w: World, dayOf: (date: string) => number): CrewMember[] {
  const f = g.ship.foundHands;
  if (!f || f.at !== w.at || askingRound(g) || dayOf(g.date) > dayOf(f.until)) return [];
  return f.people;
}

/**
 * Send the crew's best asking round for someone with `skill`: 1D days. `pool` is two people already rolled with
 * Char-Gen leaning to that skill (crew.ts rollLeaning); none, one or both of them are found. Replaces any earlier
 * search's finds. Throws if someone is already asking.
 */
export function lookForHand(g: GameState, w: World, crew: readonly CrewMember[], skill: string, pool: readonly CrewMember[]): GameState {
  if (askingRound(g)) throw new Error("Someone is already asking round.");
  const s = handSearch(w, crew);
  const d = dice(w.at, g.date, g.hour.toFixed(3), "hand", skill);
  const roll = d.roll(2), total = roll + s.dm, effect = total - TARGET, days = spanD(1, d.random);
  const people = effect < 0 ? [] : pool.slice(0, effect >= TWO_AT ? 2 : 1);
  const end = addDays(g.date, Math.floor(g.hour / 24 + days)), who = s.hand.m ? s.hand.name : "The crew";
  const check = `${s.hand.skill || "Admin or Streetwise"} ${total}; 8 needed${effect >= 0 ? `, Effect ${effect}` : ""}`;
  const log = people.length
    ? `${end} ${who} asked round ${w.name} for ${hoursText(days * 24)} for someone with ${skill}, and found ${people.map((p) => p.name).join(" and ")} (${check}).`
    : `${end} ${who} asked round ${w.name} for ${hoursText(days * 24)} for someone with ${skill}, and found nobody (${check}).`;
  return addTask({ ...g, ship: { ...g.ship, foundHands: { at: w.at, until: addDays(g.date, KEEP_DAYS), skill, people } } },
    { label: LOOKING_HAND, hours: days * 24, log });
}
