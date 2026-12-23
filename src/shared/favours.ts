/**
 * Admiral's favours (honours.ts; the user's, 18 December 2026): one from each naval or scout contact at each level,
 * held by polity and spent only there, the same for both services. Spent here: a search, a police boarding or a Navy
 * inspection called off before it starts (a standing order, callOff); the polity's notices wiped from its records, as a
 * corsair base's forger does (contraband.ts doctorAtBase: the pirate name and the PRI stay); a Navy bar lifted (the jobs
 * let down, patrons.ts navyFails). A court case quashed is contraband.ts quash, beside the sentences it spares.
 */
import type { GameState } from "./game";
import type { Universe, World } from "./universe";
import { authorityOf, lawNow, withLaw, type Court } from "./law";
import { favoursIn, spendFavour } from "./honours";
import { andList, possessive } from "./text";
import { dayOf } from "./calendar";
import { NAVY_FAIL_DAYS, type NavyFail } from "./patrons";

/** The polity whose court it is: a piracy case's authority, else its world's. Null if the charts lack the world. */
export function courtAuth(c: Court, u: Universe): string | null {
  if (c.auth) return c.auth;
  const w = u.byHex.get(c.at);
  return w ? authorityOf(w, u).id : null;
}

/** Whether the standing order to call in favours holds: on unless switched off. */
export const favourCallsOn = (g: GameState): boolean => g.ship.favourCalls !== false;

/** The standing order switched on or off. */
export function setFavourCalls(g: GameState, on: boolean): GameState {
  const { favourCalls: _was, ...ship } = g.ship;
  void _was;
  return { ...g, ship: on ? ship : { ...ship, favourCalls: false } };
}

/**
 * A search, a police boarding or a Navy inspection about to happen at a world (`what`: what the log says of it): called
 * off by a favour held in its polity, under the standing order. For one that would find something: its search is rolled
 * first (the user's, 23 December 2026; it was spent with anything aboard they might have found). The game with the favour
 * spent and logged; null if it goes ahead.
 */
export function callOff(g: GameState, w: World, what: string): GameState | null {
  if (!favourCallsOn(g)) return null;
  const auth = authorityOf(w).id;
  return favoursIn(g, auth) ? spendFavour(g, auth, what) : null;
}

/** What a polity has on our record that a favour wipes: the Warning, the Advisory, an extradition request, its hunters, the attacks behind them. */
export function noticesIn(g: GameState, auth: string): string[] {
  const l = lawNow(g, auth), n = l.offences?.length ?? 0;
  return [l.warning ? "the Warning" : "", l.advisory ? "the Advisory" : "", l.wanted ? `${possessive(l.wanted.where)} extradition request` : "",
    l.hunters?.length ? "the hunters out after us" : "", n ? (n === 1 ? "the attack on record" : `the ${n} attacks on record`) : ""].filter(Boolean);
}

/** A favour spent to have a polity's notices wiped from its records (`name`: the polity's, for the log). The PRI stays, and our name as pirates. */
export function wipeNotices(g: GameState, auth: string, name: string): GameState | string {
  const gone = noticesIn(g, auth);
  if (!gone.length) return `${name} has nothing on our record to wipe.`;
  if (!favoursIn(g, auth)) return `We hold no Admiral's favour with ${name}.`;
  const { warning: _w, advisory: _a, wanted: _x, hunters: _h, offences: _o, ...kept } = lawNow(g, auth);
  void _w; void _a; void _x; void _h; void _o;
  return withLaw(spendFavour(g, auth, `${andList(gone)} wiped from ${possessive(name)} records`), auth, kept);
}

/** The power a Navy job let down was for: its own, else its base's world's. */
const failAuth = (u: Universe, f: NavyFail): string => { const w = u.byHex.get(f.base); return f.auth ?? (w ? authorityOf(w, u).id : ""); };

/** The Navy jobs let down with a power that still count against us at its bases (patrons.ts navalStanding): its Navy bar. */
export function navyBarIn(g: GameState, u: Universe, auth: string): NavyFail[] {
  const today = dayOf(g.date);
  return (g.ship.navyFails ?? []).filter((f) => failAuth(u, f) === auth && today - dayOf(f.date) < NAVY_FAIL_DAYS);
}

/** A favour spent to have a power's Navy forget the jobs we let down: its bar lifted. */
export function liftNavyBar(g: GameState, u: Universe, auth: string, name: string): GameState | string {
  const bar = navyBarIn(g, u, auth);
  if (!bar.length) return `${possessive(name)} Navy holds nothing against us.`;
  if (!favoursIn(g, auth)) return `We hold no Admiral's favour with ${name}.`;
  const spent = spendFavour(g, auth, `${possessive(name)} Navy forgets the ${bar.length === 1 ? "job" : `${bar.length} jobs`} we let down`);
  return { ...spent, ship: { ...spent.ship, navyFails: (g.ship.navyFails ?? []).filter((f) => failAuth(u, f) !== auth) } };
}
