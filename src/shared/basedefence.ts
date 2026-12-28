/**
 * A corsair base's ships coming out to defend it (house rule, the user's, 16 and 17 December 2026). To anyone else the base
 * is a port like another: dock, trade, take its work. Its ships come for us, once in a visit to its system, when:
 *
 * - we hold a Stop the Pirates job against that base and have found it;
 * - the corsairs hate us (corsairstanding.ts) and we have found it (the user's, 24 December 2026); or
 * - we attack anyone in its system (a prize taken without a shot counts): it draws the Navy down on them.
 *
 * After a raid on the base that killed any of its people, by somebody they can put a name to, they come to kill us: there is
 * no giving in to them (the user's, 28 December 2026: they robbed us as if nothing had happened).
 *
 * They take 1D hours to come, and they don't size us up first (combat/game.ts sizedUp): it is their home. Until we jump
 * out the base won't have us at its landing field.
 */
import { clockHours } from "./calendar";
import { baseEmpty, hasHiddenBase } from "./corsair";
import { corsairsHate } from "./corsairstanding";
import type { GameState } from "./game";
import { now } from "./gameclock";
import { running } from "./missionplay";
import { spanD } from "./rules";
import { hashByChar, mulberry32 } from "./seeded";
import type { World } from "./universe";
import { REVENGE_TEMPER, type PirateDanger, type Temper } from "./combat/foes";

const found = (g: GameState, at: string) => (g.ship.corsairs ?? []).some((c) => c.at === at) && !baseEmpty(g, at);

/** A job against the base in this system, once we have found it. */
const jobAgainst = (g: GameState, at: string) => (found(g, at) ? running(g).find((p) => p.mission.anti?.base === at) : undefined);

/** We have found the base here, and the corsairs hate us. */
const hatedAt = (g: GameState, at: string): boolean => found(g, at) && corsairsHate(g);

/** The base in this system is against us: a job to stop its pirates, an attack of ours here this visit, or the corsairs' hatred. */
export const baseHostile = (g: GameState, at: string): boolean => (!!g.ship.baseRoused && !baseEmpty(g, at)) || !!jobAgainst(g, at) || hatedAt(g, at);

/** The base's ships set out for us, if they aren't coming or been already. */
export function rouseBase(g: GameState, w: World): GameState {
  if (g.ship.baseRoused || !hasHiddenBase(w) || baseEmpty(g, w.at)) return g;
  const at = clockHours(now(g)), due = at + spanD(1, mulberry32(hashByChar(`${w.at}|${at.toFixed(2)}|roused`)));
  return { ...g, ship: { ...g.ship, baseRoused: { due } } };
}

/** What the base's ships do as time passes: set out for a ship with a job against them or one they hate, and reach us. `fight` is how it starts; without it, only the state has moved on. Null: nothing. */
export function springBase(g: GameState, w: World): { g: GameState; fight?: { cause: string; seed: number; danger: PirateDanger; atH: number; temper?: Temper; hail?: string } } | null {
  const r = g.ship.baseRoused, job = jobAgainst(g, w.at);
  if (!r) {
    const out = job || hatedAt(g, w.at) ? rouseBase(g, w) : g;
    return out === g ? null : { g: out };
  }
  if (r.met || clockHours(now(g)) < r.due) return null;
  // An unfound base isn't given away: they are only pirates.
  return { g: { ...g, ship: { ...g.ship, baseRoused: { ...r, met: true } } },
    fight: { cause: (g.ship.corsairs ?? []).some((c) => c.at === w.at) ? (r.blood ? "The corsair base's ships, out for the blood of those we killed" : "The corsair base's ships, come out for us") : "Pirates, after us for that attack", atH: r.due, seed: Math.round(r.due * 100) % 100_000, danger: job?.mission.anti?.flagship ? 2 : 1,
      ...(r.blood ? { temper: REVENGE_TEMPER, hail: "You killed our people. There is nothing you can hand over that will pay for that." } : {}) } };
}
