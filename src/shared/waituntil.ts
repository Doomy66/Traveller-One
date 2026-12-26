/**
 * Waiting until a date and time (the user's, 8 December 2026): picked beside Resume on the bridge HUD's pause bar, or
 * from the terminal's header. The clock is fast-forwarded there in about four seconds, as lying in wait is, and the
 * game goes back to real time at that moment (it paused, until 12 December 2026). A trip, a jump or a task that ends first stops the wait there; so does an encounter that
 * needs the captain, as it stops any fast-forward. Stopped short, the HUD offers to carry on waiting until the time.
 * At most 28 days ahead.
 */
import { plural } from "./text";
import { type GameState } from "./game";
import { dayOf, addDays, clockHours, hhmm } from "./calendar";
import { fastForwardTrip, progress } from "./travel";
import { gameNow } from "./clock";
import { paceMs } from "./settings";
import { withHud } from "./hudlines";
import { addTask, busyHours, fastForwardTo, tasksLeft, fastForwardTask, lastTask } from "./tasks";
import { clockUp, jumpProgress, now, setPaused } from "./gameclock";
import { logged } from "./shiplog";
import { fastForwarding, stopFastForward, WAITING, fastForwardJump } from "./fastforward";
import { settled } from "./arrive";

/** The longest wait. */
export const WAIT_MAX_DAYS = 28;
/** How long the fast-forward takes, real milliseconds, as lying in wait's. */
const waitMs = () => paceMs(4000);

/** "322-1118 14:30" for a game hour from the epoch, `g` giving a date to count from. */
export function whenText(g: GameState, h: number): string {
  const day = Math.floor(h / 24), mins = Math.round((h - day * 24) * 60);
  const d = addDays(g.date, day - dayOf(g.date) + Math.floor(mins / 1440)), m = mins % 1440;
  return `${d} ${hhmm(m)}`;
}

/** "1 day 4 h 10 min". */
export function spanText(hours: number): string {
  const mins = Math.max(0, Math.round(hours * 60)), d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
  return [d ? `${plural(d, "day")}` : "", h ? `${h} h` : "", m || (!d && !h) ? `${m} min` : ""].filter(Boolean).join(" ");
}

/** Why the ship can't wait now, or null. */
export function waitBlock(g: GameState): string | null {
  if (g.ship.combat && !g.ship.combat.outcome) return "In a fight: the clock is held";
  if (g.ship.raid) return "In a fight on foot: the clock is held";
  if (g.ship.event) return `${g.ship.event.title}: deal with it at Piloting first`;
  if (g.ship.chase?.stage === "hailed") return "A ship is hailing us: answer at Piloting first";
  if (g.ship.court) return "Before the court: see Piloting first";
  if (g.ship.ended) return "The ship's story has ended";
  return null;
}

/** What ends soonest of the trip, the jump and the ship's tasks: what it is, and the game hour (from the epoch) it ends. */
export function firstEnd(g: GameState): { what: string; at: number; kind: "trip" | "jump" | "task"; end?: number } | null {
  const n = clockHours(now(g)), out: { what: string; at: number; kind: "trip" | "jump" | "task"; end?: number }[] = [];
  const t = g.ship.trip, j = g.ship.jump, b = g.ship.busy;
  if (t) out.push({ what: "the trip ends", at: n + t.hours * (1 - progress(t)), kind: "trip" });
  if (j) out.push({ what: "the ship comes out of Jump Space", at: n + j.hours * (1 - jumpProgress(j)), kind: "jump" });
  if (b) for (const k of tasksLeft(b)) if (k.left > 1e-6) out.push({ what: `${k.label} is done`, at: n + k.left, kind: "task", end: k.end });
  return out.sort((a, c) => a.at - c.at)[0] ?? null;
}

/**
 * Start waiting until `until` (game hours from the epoch): resumed if paused, and fast-forwarded there, or to whatever
 * ends first. Null if it can't (blocked, or not ahead of now).
 */
export function startWait(g0: GameState, until0: number): GameState | null {
  const g = clockUp(setPaused(g0, false));
  if (waitBlock(g)) return null;
  const n = clockHours(now(g));
  if (until0 <= n + 1 / 120) return null;
  const until = Math.min(until0, n + WAIT_MAX_DAYS * 24), span = until - n;
  const first = firstEnd(g);
  let s: GameState = g;
  if (first && first.at <= until + 1e-6) {
    // Something ends first: fast-forward to it, and the wait stops there (the HUD offers to carry on).
    const t = s.ship.trip, j = s.ship.jump;
    if (first.kind === "jump" && j) {
      const ff = fastForwardJump(j, waitMs());
      if (ff) s = { ...s, ship: { ...s.ship, jump: ff } };
    } else if (first.kind === "trip" && t) {
      const ff = fastForwardTrip(t);
      if (ff) s = { ...s, ship: { ...s.ship, trip: ff } };
    } else if (first.kind === "task" && first.end !== undefined) s = fastForwardTo(s, first.end);
  } else {
    // Everything moves on to the time, fast-forwarded together: the trip and the jump played faster, the tasks with them.
    const t = s.ship.trip, j = s.ship.jump;
    if (t) {
      const p0 = progress(t), realMs = (waitMs() * t.hours) / span;
      s = { ...s, ship: { ...s.ship, trip: { ...t, realMs, realStart: gameNow() - p0 * realMs } } };
    }
    if (j) {
      const p0 = jumpProgress(j), realMs = (waitMs() * j.hours) / span;
      s = { ...s, ship: { ...s.ship, jump: { ...j, realMs, realStart: gameNow() - p0 * realMs } } };
    }
    const b = s.ship.busy;
    if (!t && !j) {
      // Nothing under way: a task to wait through, which keeps the clock (gameclock.ts now).
      s = addTask(s, { kind: "wait", label: WAITING, hours: span });
      const k = lastTask(s)!;
      s = fastForwardTask(s, k);
    } else if (b) s = fastForwardTo(s, busyHours(b) + span);
  }
  return { ...s, ship: { ...s.ship, wait: { until, on: true } } };
}

/** Carry on waiting until the time a wait was stopped short of. A string if it can't. */
export function carryOnWaiting(g: GameState): GameState | string {
  return (g.ship.wait && startWait(g, g.ship.wait.until)) ?? `${waitBlock(g) ?? "That time has come"}.`;
}

/** Forget a wait stopped short (the HUD's dismiss). */
export function dropWait(g: GameState): GameState {
  if (!g.ship.wait) return g;
  const { wait: _w, ...ship } = g.ship;
  return { ...g, ship };
}

/**
 * The wait's watch, a few times a second (the bridge): at the time, everything back to real time where it stands; stopped short of it (nothing fast-forwarding any more), the offer to carry on; the time passed, the
 * offer gone. Null if nothing changes.
 */
export function waitTick(g: GameState): GameState | null {
  const w = g.ship.wait;
  if (!w || g.ship.pausedAt !== undefined) return null;
  const fight = !!g.ship.combat && !g.ship.combat.outcome;
  const n = clockHours(now(g));
  if (w.on && !fight && n >= w.until - 1e-6) return arrive(g, w.until);
  const ff = fastForwarding(g);
  if (w.on && (fight || (!ff.trip && !ff.jump && !ff.busy))) return { ...g, ship: { ...g.ship, wait: { ...w, on: false, short: n } } };
  // Offered for a day, no longer (playtest, 17 December 2026: a wait from a jump and two jobs ago).
  if (!w.on && (n >= w.until - 1e-6 || n - (w.short ?? n) >= 24)) return dropWait(g);
  return null;
}

/**
 * The time reached: the trip and the jump put back to it and to real time, and the game runs on in real time from
 * there (the user's, 12 December 2026: it used to pause).
 */
function arrive(g: GameState, until: number): GameState {
  let s = stopFastForward(g, true, until);
  const j = s.ship.jump;
  if (j && j.hours > 0) {
    const natural = j.hours * 3_600_000, p = Math.min(jumpProgress(j), Math.max(0, (until - clockHours(s)) / j.hours));
    s = { ...s, ship: { ...s.ship, jump: { ...j, realMs: natural, realStart: gameNow() - p * natural } } };
  }
  // The waiting task done, and anything else ended with it: settled now, not left showing "0:00:00 to go" while paused.
  s = settled(s) ?? s;
  const line = `Waited until ${whenText(s, until)}: back to real time.`;
  const d = dropWait(s);
  return withHud({ ...d, ship: { ...d.ship, log: logged(d, line) } }, [line]);
}

// ---- The picker ---------------------------------------------------------------------------

