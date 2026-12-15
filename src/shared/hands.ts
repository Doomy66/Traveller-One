/**
 * Asking round a port for someone with one skill (house rule, the user's choice, 7 December 2026; the book has no
 * rule for finding a particular hand). Modelled on finding a black-market supplier (Core p241): an Average (8+)
 * Admin (EDU) or Streetwise (INT or SOC) check, 1D days (the Timeframes table's "combing a city for a missing
 * person", Core p62). A world's population makes it easier or harder: DM-2 at population 3 or less, DM-1 at 4 or 5,
 * DM+1 at 9 or more. Success finds one, Effect 4+ two.
 *
 * Several of the crew may go at once (the user's picks, 10 December 2026, as the black-market search has it), each
 * asking for a skill of their own and making their own check; the search ends when the last of them is back. Whoever
 * is found can be hired into any post at that port for four weeks from the day the asking ended, and later searches
 * add to them rather than replacing them.
 */

import type { World } from "./universe";
import { addDays, addTask, type GameState } from "./game";
import { dice } from "./trade/market";
import { spanD, hoursText } from "./rules";
import { bestHand, chance, handDMs, canAct, type Hand, type Way } from "./skills";
import type { CrewMember } from "./crew";
import { moraleDM } from "./payroll";

export const LOOKING_HAND = "Asking round for a hand";
const WAYS: readonly Way[] = [{ skill: "Admin", stats: ["EDU"] }, { skill: "Streetwise", stats: ["INT", "SOC"] }];
const TARGET = 8, TWO_AT = 4, KEEP_DAYS = 28;

/** Someone found asking round: the skill asked for, the port, until when they can be hired, and which search found them. */
export interface FoundHand { at: string; skill: string; until: string; batch: number; m: CrewMember }

/** The world's population DM to finding someone. */
export const populationDM = (w: World): number => {
  const p = w.profile.population;
  return p <= 3 ? -2 : p <= 5 ? -1 : p >= 9 ? 1 : 0;
};

/** Whether someone is out asking now. */
export const askingRound = (g: GameState): boolean => (g.ship.busy?.tasks ?? []).some((t) => t.label === LOOKING_HAND);

/** Who can go asking: those aboard and not refusing duty. */
const able = (crew: readonly CrewMember[]) => crew.filter(canAct);

/**
 * One crew member's search: their hand at it, their DM in all (with what makes it up) and their chance of finding
 * anyone. `morale`: the crew's DM for pay owed (payroll.ts moraleDM).
 */
export function handSearchBy(w: World, m: CrewMember | undefined, crew: readonly CrewMember[] = m ? [m] : [], morale = 0): { hand: Hand; dm: number; dms: { label: string; dm: number }[]; chance: number } {
  const hand = bestHand(m ? [m] : able(crew), WAYS), pop = populationDM(w);
  const dms = [...handDMs(hand), ...(pop ? [{ label: `population ${w.profile.population}`, dm: pop }] : []), ...(morale ? [{ label: "crew unpaid", dm: morale }] : [])];
  const dm = hand.dm + pop + morale;
  return { hand, dm, dms, chance: chance(dm, TARGET) };
}

/** Everyone who could go, best first, each with their search. */
export function handSearchers(w: World, crew: readonly CrewMember[], morale = 0) {
  return able(crew).map((m) => ({ m, ...handSearchBy(w, m, [m], morale) })).sort((a, b) => b.dm - a.dm || b.hand.level - a.hand.level);
}

/** "123-1107" as a day count, for comparing dates. */
const dayNo = (date: string) => { const m = /^(\d+)-(\d+)$/.exec(date); return m ? Number(m[2]) * 365 + Number(m[1]) : 0; };

/** Everyone found (a save from before the finds were kept apart has them in foundHands, all for one skill). */
function allFound(g: GameState): FoundHand[] {
  const old = g.ship.foundHands, kept = g.ship.handsFound ?? [];
  return old ? [...old.people.map((m) => ({ at: old.at, skill: old.skill, until: old.until, batch: 0, m })), ...kept] : kept;
}

/** The ones found here and still looking for a berth: earlier finds while the crew are out asking again, the new ones once they are back. */
export function handsHere(g: GameState, w: World, dayOf: (date: string) => number): FoundHand[] {
  const asking = askingRound(g) ? g.ship.handsAsking?.batch : undefined;
  return allFound(g).filter((f) => f.at === w.at && dayOf(g.date) <= dayOf(f.until) && f.batch !== asking);
}

/** The state with one found hand taken off the list (hired). */
export function withoutFound(g: GameState, f: FoundHand): GameState {
  const { foundHands: _old, ...ship } = g.ship;
  return { ...g, ship: { ...ship, handsFound: allFound(g).filter((x) => x !== f && x.m !== f.m) } };
}

/** One crew member sent asking: who, the skill they ask for, and two people rolled leaning to it (crew.ts rollLeaning). */
export interface HandAsk { who: string; skill: string; pool: readonly CrewMember[] }

/**
 * Send the crew asking round: each in `asks` with their own check for their own skill, at the same time, 1D days
 * each; none, one or both of their pool are found. The search lasts until the last of them is back. Finds are kept
 * for four weeks from then; earlier finds stay. Throws if someone is already asking, or nobody can go.
 */
export function lookForHand(g: GameState, w: World, crew: readonly CrewMember[], asks: readonly HandAsk[]): GameState {
  if (askingRound(g)) throw new Error("Someone is already asking round.");
  const going = asks.map((a) => ({ a, m: able(crew).find((m) => m.name === a.who) })).filter((x) => x.m);
  if (!going.length) throw new Error("Nobody to send.");
  const tries = going.map(({ a, m }) => {
    const s = handSearchBy(w, m!, [m!], moraleDM(g));
    const d = dice(w.at, g.date, g.hour.toFixed(3), "hand", a.skill, m!.name);
    const roll = d.roll(2), total = roll + s.dm, effect = total - TARGET, days = spanD(1, d.random);
    const people = effect < 0 ? [] : a.pool.slice(0, effect >= TWO_AT ? 2 : 1);
    return { a, m: m!, s, total, effect, days, people };
  });
  const days = Math.max(...tries.map((t) => t.days));
  const end = addDays(g.date, Math.floor(g.hour / 24 + days)), until = addDays(end, KEEP_DAYS);
  const batch = Math.max(0, ...allFound(g).map((f) => f.batch), g.ship.handsAsking?.batch ?? 0) + 1;
  const found: FoundHand[] = tries.flatMap((t) => t.people.map((m) => ({ at: w.at, skill: t.a.skill, until, batch, m })));
  const each = tries.map((t) => {
    const check = `${t.s.hand.skill || "Admin or Streetwise"} ${t.total}; 8 needed${t.effect >= 0 ? `, Effect ${t.effect}` : ""}`;
    return `${t.m.name}, for someone with ${t.a.skill}, ${t.people.length ? `found ${t.people.map((p) => p.name).join(" and ")}` : "found nobody"} after ${hoursText(t.days * 24)} (${check})`;
  });
  const log = `${end} Asking round ${w.name}: ${each.join("; ")}.`;
  const { foundHands: _old, ...ship } = g.ship;
  return addTask({ ...g, ship: { ...ship, handsFound: [...allFound(g).filter((f) => dayNo(f.until) >= dayNo(g.date)), ...found], handsAsking: { batch, party: tries.map((t) => ({ who: t.m.name, skill: t.a.skill })) } } },
    { label: LOOKING_HAND, hours: days * 24, log });
}
