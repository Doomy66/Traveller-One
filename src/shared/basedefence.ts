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
 *
 * No fight that can't be won unless the player walked into it (the user's, 30 December 2026: a corvette was swamped by five
 * ships twice her strength, out for blood, with no word of them before). So which ships a base has is settled, and said, before
 * a raid (combat/game.ts baseShips); after one the hours until they come are told, and whoever is away from there by then isn't
 * caught; and all together they are at most BASE_MOST times our strength.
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
import { cancelTasks, stopFastForward } from "./fastforward";
import { withHud } from "./hudlines";
import { logged } from "./shiplog";
import { busyHours, type Task } from "./tasks";
import { andList, plural } from "./text";
import { tenths } from "./trade/cargo";
import { isBerthed } from "./travel";
import { REVENGE_TEMPER, type PirateDanger, type Temper } from "./combat/foes";

const found = (g: GameState, at: string) => (g.ship.corsairs ?? []).some((c) => c.at === at) && !baseEmpty(g, at);

/** A job against the base in this system, once we have found it. */
const jobAgainst = (g: GameState, at: string) => (found(g, at) ? running(g).find((p) => p.mission.anti?.base === at) : undefined);

/** How dangerous its ships are (combat/game.ts baseShips): with a flagship where a job sends us to stop her. */
export const baseDanger = (g: GameState, at: string): PirateDanger => (jobAgainst(g, at)?.mission.anti?.flagship ? 2 : 1);

/** We have found the base here, and the corsairs hate us. */
const hatedAt = (g: GameState, at: string): boolean => found(g, at) && corsairsHate(g);

/** The base in this system is against us: a job to stop its pirates, an attack of ours here this visit, or the corsairs' hatred. */
export const baseHostile = (g: GameState, at: string): boolean => (!!g.ship.baseRoused && !baseEmpty(g, at)) || !!jobAgainst(g, at) || hatedAt(g, at);

/** The base's ships set out for us, if they aren't coming or been already. */
export function rouseBase(g: GameState, w: World): GameState {
  if (g.ship.baseRoused || !hasHiddenBase(w) || baseEmpty(g, w.at)) return g;
  return { ...g, ship: { ...g.ship, baseRoused: { due: dueAfter(g, w) } } };
}
const dueAfter = (g: GameState, w: World): number => { const at = clockHours(now(g)); return at + spanD(1, mulberry32(hashByChar(`${w.at}|${at.toFixed(2)}|roused`))); };

/** After a raid that brings them (ground/raid.ts): on their way to the body we raided, and never sooner than 1D hours from now, though they were coming for us already. */
export function rouseFrom(g: GameState, w: World, body: string): GameState {
  const next = rouseBase(g, w), r = next.ship.baseRoused;
  return !r || r.met || r.from ? next : { ...next, ship: { ...next.ship, baseRoused: { ...r, from: body, due: next === g ? Math.max(r.due, dueAfter(g, w)) : r.due } } };
}

/** The base's ships on their way to where we raided it: the hours until they come (none: they are there), or null. */
export function shipsComing(g: GameState): { hours: number; over: boolean } | null {
  const r = g.ship.baseRoused;
  return r?.from && !r.met && stillAt(g, r.from) ? { hours: Math.max(0, r.due - clockHours(now(g))), over: !!r.over } : null;
}
/** Whether we are still where they are coming to: not under way to anywhere else, or out in space. */
const stillAt = (g: GameState, body: string): boolean => { const l = g.ship.trip?.to ?? g.ship.loc; return l.body === body && l.mode !== "clear" && l.mode !== "space"; };
/** The hours they take, in words: "about 3 hours", "40 minutes". */
const soon = (h: number): string => (h < 1 ? `about ${plural(Math.max(5, Math.round((h * 60) / 5) * 5), "minute")}` : `about ${plural(Math.round(h), "hour")}`);
/** What to say of them, and what to do about it; "" when they aren't coming. */
export function comingText(g: GameState): string {
  const c = shipsComing(g);
  return !c ? "" : c.over ? "The base's ships are over the field, and will be on us as soon as we lift off."
    : `The base's ships will be here in ${soon(c.hours)}. Be on our way to somewhere else before then, not just into orbit, and they won't catch us.`;
}

/** What is being loaded of their stores, if anything is. */
export const loadingLoot = (g: GameState): Task | undefined => g.ship.busy?.tasks.find((t) => t.loot);
/** Stop loading: what is aboard already is ours, and the rest stays behind. */
export function stopLoading(g: GameState): GameState {
  const t = loadingLoot(g), b = g.ship.busy;
  if (!t || !b) return g;
  const done = Math.min(1, Math.max(0, (busyHours(b) - t.startH) / t.hours)), hold = [...g.ship.hold], kept: string[] = [];
  for (const l of t.loot!) {
    const keep = l.tons < 2 ? tenths(l.tons * done) : Math.floor(l.tons * done + 1e-6), i = hold.findIndex((x) => x.kind === "goods" && !!x.stolen && x.d66 === l.d66 && x.tons === l.tons && x.from === g.at);
    if (i < 0) continue;
    if (keep > 0) { hold[i] = { ...hold[i]!, tons: keep }; kept.push(`${keep} t of ${l.name}`); } else hold.splice(i, 1);
  }
  const next = cancelTasks({ ...g, ship: { ...g.ship, hold } }, (x) => x === t);
  return { ...next, ship: { ...next.ship, log: logged(next, `We stopped loading and left the rest: ${kept.length ? `${andList(kept)} aboard` : "nothing of it is aboard"}.`) } };
}

const withLines = (g: GameState, line: string): GameState => { const s = stopFastForward(g, false, g.ship.baseRoused!.due); return withHud({ ...s, ship: { ...s.ship, log: logged(s, line) } }, [line]); };
/** What the base's ships do as time passes: set out for a ship with a job against them or one they hate, and reach us. `fight` is how it starts; without it, only the state has moved on. Null: nothing. */
export function springBase(g: GameState, w: World): { g: GameState; fight?: { cause: string; seed: number; danger: PirateDanger; atH: number; temper?: Temper; hail?: string } } | null {
  const r = g.ship.baseRoused, job = jobAgainst(g, w.at);
  if (!r) {
    const out = job || hatedAt(g, w.at) ? rouseBase(g, w) : g;
    return out === g ? null : { g: out };
  }
  if (r.met || clockHours(now(g)) < r.due) return null;
  if (r.from && !r.over) {
    if (!stillAt(g, r.from)) return { g: withLines({ ...g, ship: { ...g.ship, baseRoused: { ...r, met: true } } }, "The base's ships came back to find us gone.") };
    if (isBerthed(g.ship.loc) && !g.ship.trip) return { g: withLines({ ...g, ship: { ...g.ship, baseRoused: { ...r, over: true } } }, "The base's ships are over the field. They will be on us as soon as we lift off.") };
  }
  if (isBerthed(g.ship.loc) && !g.ship.trip) return null;
  // An unfound base isn't given away: they are only pirates.
  return { g: { ...g, ship: { ...g.ship, baseRoused: { ...r, met: true } } },
    fight: { cause: (g.ship.corsairs ?? []).some((c) => c.at === w.at) ? (r.blood ? "The corsair base's ships, out for the blood of those we killed" : "The corsair base's ships, come out for us") : "Pirates, after us for that attack", atH: r.due, seed: Math.round(r.due * 100) % 100_000, danger: baseDanger(g, w.at),
      ...(r.blood ? { temper: REVENGE_TEMPER, hail: "You killed our people. There is nothing you can hand over that will pay for that." } : {}) } };
}
