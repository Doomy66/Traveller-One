/**
 * Playing a trip, a jump or a task faster than its time: started, stopped, and which is next. The game's clock still
 * moves on by all of it.
 */
import type { Jump, GameState } from "./game";
import { dice } from "./rules";
import { gameNow } from "./clock";
import { readSettings, paceMs } from "./settings";
import { clockHours } from "./calendar";
import { now, jumpProgress, refiningHours, jumpRemainingMs, later } from "./gameclock";
import { busyHours, addTask, fastForwardTask, fastForwardTo, lastTask, doing, type TaskKind, tasksEnd, tasksLeft, type Task } from "./tasks";
import { progress, fastForwardTrip } from "./travel";

/** A jump set out on now: a week (148 hours plus up to a day, as the rules have it). */
export function startJump(to: string, arrival: Jump["arrival"], hours = 148 + dice(6)): Jump {
  const now0 = gameNow();
  return {
    to,
    arrival,
    hours,
    realStart: now0,
    began: now0,
    realMs: hours * 3600 * 1000,
    // The style the settings choose (Ink by default), or a random one.
    style: readSettings().jumpStyle >= 0 ? readSettings().jumpStyle : Math.floor(Math.random() * 3),
    seed: Math.random() * 1000,
  };
}

/**
 * Work done in the background (the user's, 10 December 2026: prospecting for a belt field, prospect.ts, is office work):
 * it holds nothing and fast-forwards nothing, and goes on while the ship travels and jumps. It ends when the game clock
 * reaches `until` (game hours: dayOf x 24 + hour), whatever else is under way (backgroundDone).
 */
export interface Background {
  label: string;
  until: number;
  prospect?: import("./prospect").ProspectTask;
  /** Its log line, dated when it ends; and on the HUD then. */
  log?: string;
  hud?: boolean;
}

/**
 * Whether the busy clock's fast-forward under way runs to game hour `until` or past it (the HUD's stop button in place
 * of a background job's fast-forward, as a task's: the review, 10 December 2026, found a stopped wait left the stop
 * button up while other work kept the ship busy).
 */
export function ffReaches(g: GameState, until: number): boolean {
  const b = g.ship.busy;
  if (!b || !fastForwarding(g).busy) return false;
  const end = b.ffUntil === undefined ? Infinity : clockHours(now(g)) + (b.ffUntil - busyHours(b));
  return end >= until - 1e-6;
}

/** Background work as the HUD lists it: soonest done first, with the game hours left on each. */
export function backgroundLeft(g: GameState): (Background & { left: number })[] {
  const t = clockHours(now(g));
  return (g.ship.background ?? []).map((j) => ({ ...j, left: Math.max(0, j.until - t) })).sort((a, b) => a.left - b.left);
}

/**
 * Fast-forward to background work's end (the HUD's button; the user's, 10 December 2026: offered, never done of
 * itself, and an ordinary fast-forward). The busy clock is what fast-forwards, so a hidden task keeps it running to
 * then. Null under way or in Jump Space, whose own fast-forward does it, or if it has ended.
 */
export function waitForBackground(g: GameState, until: number): GameState | null {
  if (g.ship.trip || g.ship.jump) return null;
  const left = until - clockHours(now(g));
  if (left <= 1e-6) return null;
  const s = addTask(g, { kind: "background", label: WAITING, hours: left });
  return fastForwardTask(s, lastTask(s)!);
}

/** What is being fast-forwarded now: the trip, the jump, the tasks (and so which HUD buttons stop it). */
export function fastForwarding(g: GameState): { trip: boolean; jump: boolean; busy: boolean } {
  const t = g.ship.trip, j = g.ship.jump, b = g.ship.busy;
  return {
    // A trip played faster than its own time (the HUD's fast-forward, or the Fast-forward manoeuvres setting).
    trip: !!t && t.realMs < Math.round(t.hours * 3_600_000) * 0.99 && progress(t) < 1,
    jump: !!j && j.realMs < j.hours * 3_600_000 * 0.99 && jumpProgress(j) < 1,
    // Only until it has reached where it was going: then the busy clock is back to real time (busyHours), whatever the
    // state still says, and the HUD shows the fast-forward buttons again (it used to keep the stop button up).
    busy: !!b && (b.ffUntil !== undefined ? busyHours(b) < b.ffUntil - 1e-6 : b.rate !== 1),
  };
}

/**
 * Stop any fast-forward where it has got to (an encounter has come up): a trip
 * or the ship's tasks go back to real time from this moment, nothing lost and
 * nothing skipped.
 *
 * `local`: the player stopping it, which also puts a fast-forwarded docking, landing or lift-off into real time.
 * Stopped for them (a fight, an encounter), those play on as they were.
 * `atH`: the game hour (day x 24 + hour) of the encounter that stopped it. A fast-forward runs about twenty game hours a
 * second, so by the time the terminal notices one the ship has flown on hours past it (or, with the windows out of
 * step, further): the trip, or the work, goes back to that moment, so she stops where it happened and those hours aren't flown twice.
 */
export function stopFastForward(g: GameState, local = false, atH?: number): GameState {
  let ship = g.ship;
  const t = ship.trip;
  if (t) {
    const natural = Math.round(t.hours * 3_600_000);
    if ((local || t.km >= 1000) && t.realMs < natural * 0.99) {
      let p = progress(t);
      if (atH !== undefined && t.hours > 0) p = Math.min(p, Math.max(0, (atH - clockHours(g)) / t.hours));
      ship = { ...ship, trip: { ...t, realMs: natural, realStart: gameNow() - p * natural } };
    }
  }
  // Jump space back to its own pace, from where it has got to.
  const j = ship.jump;
  if (j) {
    const natural = j.hours * 3_600_000;
    if (j.realMs < natural * 0.99) {
      const p = jumpProgress(j);
      ship = { ...ship, jump: { ...j, realMs: natural, realStart: gameNow() - p * natural } };
    }
  }
  const b = ship.busy;
  if (b && (b.rate !== 1 || b.ffUntil !== undefined)) {
    const { ffUntil: _ff, ...rest } = b;
    const h = atH === undefined ? busyHours(b) : Math.min(busyHours(b), Math.max(0, atH - clockHours(g)));
    // Waiting for the fuel to refine is only waiting (the processor refines as time passes, waiting or not): stopped,
    // it ends here, the clock moved on by what it ran, rather than go on in real time holding the ship where she is.
    const tasks = rest.tasks.map((k) => ((k.kind === "refine" || k.kind === "wait" || k.kind === "background") && k.startH + k.hours > h ? { ...k, hours: Math.max(0, h - k.startH) } : k));
    ship = { ...ship, busy: { ...rest, tasks, originReal: gameNow(), originH: h, rate: 1 } };
  }
  return ship === g.ship ? g : { ...g, ship };
}

/** Waiting until a date and time with nothing else under way (waituntil.ts): a task the clock is fast-forwarded through. */
export const WAITING = "Waiting";

/**
 * Wait where the ship is until the processor has refined all the unrefined
 * fuel: a task as long as that takes (the refining itself happens as time
 * passes), so it can be fast-forwarded like any other.
 */
export function waitForRefining(g: GameState): GameState {
  if (doing(g, "refine")) return g;
  const hours = refiningHours(now(g));
  return hours > 0 ? addTask(g, { kind: "refine", label: "Waiting for the fuel to refine", hours }) : g;
}

/**
 * End a task here and now (lying in wait, lurk.ts): any fast-forward stopped, the task cut to the hours it has run, its
 * log replaced by `log(ran)`, so it finishes at once with nothing more coming of it. Unchanged if it isn't running.
 */
export function endTaskNow(g: GameState, kind: TaskKind, log: (ran: number) => string): GameState {
  if (!doing(g, kind)) return g;
  const g1 = stopFastForward(g, true), b = g1.ship.busy!, h = busyHours(b);
  const tasks = b.tasks.map((k) => {
    if (k.kind !== kind || k.startH + k.hours <= h) return k;
    const ran = Math.max(0, h - k.startH);
    return { ...k, hours: ran, log: log(ran) };
  });
  return { ...g1, ship: { ...g1.ship, busy: { ...b, tasks } } };
}

/** In Fast mode, a trip, jump or tasks playing at their own pace, fast-forwarded; null if none, or something is
 * waiting on the captain (a fight, an encounter). Keeping station beside a ship is a day of holding: left as it is. */
export function fastAgain(g: GameState): GameState | null {
  if (!readSettings().fastMode || g.ship.combat || g.ship.event) return null;
  // A wreck or prize the fight just left, not yet put on the sensors (pursuit.ts placeFinds stops us beside her).
  if ((g.ship.derelicts ?? []).some((d) => !d.place && d.at === g.at)) return null;
  const ff = fastForwarding(g), t = g.ship.trip, j = g.ship.jump, b = g.ship.busy;
  if (t && !ff.trip && progress(t) < 0.999 && !(t.escort && !t.escort.off1)) {
    const f = fastForwardTrip(t);
    if (f) return { ...g, ship: { ...g.ship, trip: f } };
  }
  if (j && !ff.jump && jumpProgress(j) < 0.999) {
    const f = fastForwardJump(j);
    if (f) return { ...g, ship: { ...g.ship, jump: f } };
  }
  if (b && !ff.busy && b.tasks.length) {
    const end = tasksEnd(b);
    if (end > busyHours(b) + 0.001) return fastForwardTo(g, end);
  }
  return null;
}

/**
 * The jump fast-forwarded from where it has got to: the rest of it in `ms`, the clock still moving on by all of it.
 * Null if it is nearly over or would play no faster.
 */
export function fastForwardJump(j: Jump, ms = paceMs(15_000)): Jump | null {
  const p0 = jumpProgress(j);
  if (p0 >= 0.999 || jumpRemainingMs(j) <= ms) return null;
  const realMs = ms / (1 - p0);
  return { ...j, realMs, realStart: gameNow() - p0 * realMs };
}

/**
 * The F key: fast-forward whatever comes next, as the bridge's fast-forward buttons do; pressed again while one runs,
 * it stops it. In jump space, on to emerging (in about fifteen seconds); under way, on to arrival (about four seconds; docking, landing or lifting off about twenty); else
 * the soonest of the work under way; else waiting while the fuel processor refines the fuel. The clock moves on by all
 * of it. Null if there is nothing to fast-forward, or in a fight.
 */
export function fastForwardNext(g: GameState): GameState | null {
  if (g.ship.combat) return null;
  const ff = fastForwarding(g);
  if (ff.trip || ff.jump || ff.busy) return stopFastForward(g, true);
  const t = g.ship.trip, j = g.ship.jump;
  if (j) {
    const ff = fastForwardJump(j);
    return ff ? { ...g, ship: { ...g.ship, jump: ff } } : null;
  }
  if (t) {
    const ff = fastForwardTrip(t);
    return ff ? { ...g, ship: { ...g.ship, trip: ff } } : null;
  }
  const soonest = g.ship.busy ? tasksLeft(g.ship.busy)[0] : undefined;
  if (soonest) return fastForwardTo(g, soonest.end);
  return refiningHours(now(g)) > 0 ? fastForwardRefining(g) : null;
}

/** Wait, fast-forwarded, while the fuel processor refines the fuel. */
export function fastForwardRefining(g: GameState): GameState {
  const waiting = waitForRefining(g), task = waiting.ship.busy?.tasks.find((k) => k.kind === "refine");
  return task ? fastForwardTask(waiting, task) : waiting;
}

/**
 * Drop the tasks a test picks out (a plot being replaced, say), unfinished and with nothing to show
 * for them. If none are left, the clock moves on by the time they ran.
 */
export function cancelTasks(g: GameState, drop: (t: Task) => boolean): GameState {
  const b = g.ship.busy;
  if (!b) return g;
  const rest = b.tasks.filter((t) => !drop(t));
  if (rest.length) return { ...g, ship: { ...g.ship, busy: { ...b, tasks: rest } } };
  // Done on the way, their time is the trip's (or the jump's), which counts it.
  const ran = g.ship.trip || g.ship.jump ? 0 : Math.min(busyHours(b), tasksEnd(b));
  const moved = later(g, ran);
  const { busy: _gone, ...ship } = moved.ship;
  return { ...moved, ship };
}
