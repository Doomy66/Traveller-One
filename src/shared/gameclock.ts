/**
 * The game's clock: the moment it is now, part-way through a trip, a jump or a task; moving a state on by some hours;
 * pausing it. (clock.ts is the real time under it.)
 */
import type { Jump, GameState } from "./game";
import { gameNow, syncPause, takeHeld, wallNow } from "./clock";
import type { ShipState } from "./shipstate";
import { SHIP } from "./ship";
import { addDays, clockHours, hhmm } from "./calendar";
import { progress } from "./travel";
import { busyHours, tasksEnd } from "./tasks";

/** Real milliseconds left until the ship emerges. */
export function jumpRemainingMs(j: Jump, at = gameNow()): number {
  return Math.max(0, j.realStart + j.realMs - at);
}

export function jumpProgress(j: Jump, at = gameNow()): number {
  return Math.max(0, Math.min(1, (at - j.realStart) / j.realMs));
}

/** Nothing under way: no trip, jump or task, so the clock is running idle. */
export function idle(g: GameState): boolean {
  return !g.ship.trip && !g.ship.jump && !g.ship.busy;
}

/**
 * Bring the idle clock up to date before a state is kept: the real time since
 * it was last set passes (the plant burns fuel, the processor refines), and
 * it is set again from now. While a trip, jump or task runs, their own clocks
 * keep the time instead.
 */
export function clockUp(g: GameState): GameState {
  const since = g.ship.idleSince;
  const moved = since !== undefined && gameNow() > since ? later(g, (gameNow() - since) / 3_600_000) : g;
  const { idleSince: _old, ...ship } = moved.ship;
  return { ...moved, ship: idle(moved) ? { ...ship, idleSince: gameNow() } : ship };
}

/**
 * Pause or resume the game. Pausing stops the clock where it is; resuming moves
 * the start of everything under way (trip, jump, tasks, the idle clock) on by
 * the time spent paused, so it all carries on from where it stopped.
 */
export function setPaused(g: GameState, on: boolean): GameState {
  // A fight holds the clock (combat/game.ts): it moves on six minutes a round, and runs again when the fight is over.
  if (!on && g.ship.combat && !g.ship.combat.outcome) return g;
  // So does a raid on foot (ground/raid.ts), until it is settled.
  if (!on && g.ship.raid) return g;
  // So does an encounter waiting on the captain (holdForEvent): answered or left, it runs again.
  if (!on && g.ship.event && g.ship.eventHeld) return g;
  const at = g.ship.pausedAt;
  if (on) return at !== undefined ? g : { ...g, ship: { ...g.ship, pausedAt: wallNow() } };
  if (at === undefined) return g;
  const { pausedAt: _p, ...ship } = g.ship;
  syncPause(null);
  return movedOn({ ...g, ship }, Math.max(0, wallNow() - at));
}

/** What stood still for `d` ms carries on from where it was: the start of everything under way moved on by it. */
function movedOn(g: GameState, d: number): GameState {
  const s = g.ship;
  const ship: ShipState = {
    ...s,
    ...(s.trip ? { trip: { ...s.trip, realStart: s.trip.realStart + d } } : {}),
    ...(s.jump ? { jump: { ...s.jump, realStart: s.jump.realStart + d, began: s.jump.began + d } } : {}),
    ...(s.busy ? { busy: { ...s.busy, originReal: s.busy.originReal + d } } : {}),
    ...(s.idleSince !== undefined ? { idleSince: s.idleSince + d } : {}),
  };
  return { ...g, ship };
}

/** The time the game stood waiting for the player's dice (rolling.ts) taken off its clock, as it is kept: paused, it had stopped already. */
export function dropHeld(g: GameState): GameState {
  const ms = takeHeld();
  return ms && g.ship.pausedAt === undefined ? movedOn(g, ms) : g;
}

/**
 * Move the game on by some hours at once, as if they had passed in real time: a trip, the ship's
 * tasks and the idle clock all carry on that much further (a fight's rounds, with the clock held). What is left over
 * when the trip, or the last of the tasks, ends goes on the game's own clock, so it all shows at once (playtest, 17
 * December 2026: a fight of 198 minutes at the end of a trip took no time, and four in a row all began at 10:26).
 */
export function passTime(g: GameState, hours: number): GameState {
  if (!(hours > 0)) { if (!Number.isFinite(hours)) console.error("[clock] passTime() by", hours); return g; }
  const left = g.ship.trip ? g.ship.trip.hours * (1 - progress(g.ship.trip)) : g.ship.busy ? Math.max(0, tasksEnd(g.ship.busy) - busyHours(g.ship.busy)) : hours;
  const over = Math.max(0, hours - left), on = hours - over, ms = hours * 3_600_000;
  const moved = over > 0 ? later(g, over) : g, s = moved.ship;
  const t = s.trip, b = s.busy;
  const ship: ShipState = {
    ...s,
    ...(t ? { trip: { ...t, realStart: t.realStart - on * 3_600_000 * (t.realMs / Math.max(1, t.hours * 3_600_000)) } } : {}),
    // Work begun on the way counts from the same clock as the trip: it all goes back by what that has moved on.
    ...(b ? { busy: t ? { ...b, originReal: b.originReal - ms / Math.max(1e-6, b.rate), originH: b.originH - over, ...(b.ffUntil !== undefined ? { ffUntil: b.ffUntil - over } : {}), tasks: b.tasks.map((k) => ({ ...k, startH: k.startH - over })) }
      : { ...b, originReal: b.originReal - on * 3_600_000 / Math.max(1e-6, b.rate) } } : {}),
    ...(s.idleSince !== undefined ? { idleSince: s.idleSince - ms } : {}),
  };
  return { ...moved, ship };
}

/**
 * Berthed at a starport, nothing under way: docked, or landed at its port (not out in the wilds). The port's
 * power and services, paid for in the berthing fee, run the ship, so the plant burns no fuel (house rule).
 */
export function berthed(g: GameState): boolean {
  const l = g.ship.loc;
  // Aboard a rescue ship (sos.ts), her power runs the ship the same way.
  if (g.ship.sos?.aboard) return true;
  return !g.ship.trip && !g.ship.jump && (l.mode === "docked" || (l.mode === "landed" && !l.site));
}

/** The power on: berthed at a starport, aboard the rescue ship, or fuel in the tanks for the plant (if it burns any). */
export const powerOn = (g: GameState): boolean => berthed(g) || SHIP.plantFuelPerHour <= 0 || g.ship.fuel > 1e-9;

/** The tanks dry: nothing for the plant once she leaves the port's power. */
export const tanksDry = (g: GameState): boolean => SHIP.plantFuelPerHour > 0 && g.ship.fuel <= 1e-9;

/**
 * The state some hours later: the clock on, the power plant's fuel burnt
 * meanwhile (unrefined first; none while berthed at a starport), and the fuel
 * processor refining whatever unrefined fuel is left, on its own, at 20 tons
 * a day for each ton of processor (High Guard), wherever the ship is.
 */
export function later(g: GameState, hours: number): GameState {
  // Never by a number that isn't one: a NaN once made the date "NaN-1114", read back as 001-1105.
  if (!Number.isFinite(hours)) { console.error("[clock] later() by", hours); hours = 0; }
  const total = g.hour + hours;
  const days = Math.floor(total / 24);
  const h = Math.max(0, hours);
  const burnt = berthed(g) ? 0 : Math.min(g.ship.fuel, h * SHIP.plantFuelPerHour);
  const raw = Math.max(0, (g.ship.unrefined ?? 0) - burnt);
  const refined = Math.min(raw, h * refineRate());
  return { ...g, date: addDays(g.date, days), hour: total - days * 24,
    ship: { ...g.ship, fuel: g.ship.fuel - burnt, unrefined: raw - refined } };
}

/** Tons of unrefined fuel the ship's processor refines in an hour (0 without one). */
export function refineRate(): number {
  return (SHIP.processorTons * 20) / 24;
}

/** Hours until the processor has refined all the unrefined fuel aboard (0 if none or no processor). */
export function refiningHours(g: GameState): number {
  const raw = Math.min(g.ship.fuel, g.ship.unrefined ?? 0);
  return raw > 0.05 && refineRate() > 0 ? raw / refineRate() : 0;
}

/**
 * The state as it is now: part-way through a trip, the clock has moved on part-way. Waiting until a time, it goes no
 * further than that until the wait is seen to be over (waituntil.ts waitTick): in Fast mode the trip played on past it
 * between two looks (16 December 2026: a wait beside a ship ended ten hours late, and she had gone).
 */
export function now(g: GameState): GameState {
  const t = g.ship.trip, j = g.ship.jump, b = g.ship.busy, w = g.ship.wait;
  const on = (hours: number) => later(g, w?.on ? Math.min(hours, Math.max(0, w.until - clockHours(g))) : hours);
  if (t) return on(t.hours * progress(t));
  if (j) return on(j.hours * jumpProgress(j));
  if (b) return on(Math.min(busyHours(b), tasksEnd(b)));
  // Nothing under way: the clock still runs, in real time.
  if (g.ship.idleSince !== undefined) return later(g, Math.max(0, gameNow() - g.ship.idleSince) / 3_600_000);
  return g;
}

/** The game as it stood on a day gone by, its clock stopped there: what was due as a bill fell due, when the clock ran on past it in one go. */
export function asOf(g: GameState, date: string): GameState {
  const { trip: _t, jump: _j, busy: _b, wait: _w, idleSince: _i, ...ship } = g.ship;
  return { ...g, date, hour: 0, ship };
}

/** "001-1105 14:30" */
export function whenOf(g0: GameState): string {
  // The story over: the day it ended, the clock stopped (playtest, 16 December 2026: it ran on).
  if (g0.ship.ended) return g0.ship.ended.date;
  const g = now(g0);
  const h = Math.floor(g.hour);
  return `${g.date} ${hhmm(h * 60 + Math.floor((g.hour - h) * 60))}`;
}
