/**
 * The ship's log: lines added with their date, the newest on top. The oldest go to the archive (logarchive.ts).
 */
import { type Task } from "./tasks";
import type { GameState } from "./game";
import { now } from "./gameclock";
import { logWith, LOG_CAP } from "./logarchive";

/**
 * The date a log line carries: the clock as it is now (now()), not the stored date, which stands at a trip's, jump's
 * or task's start until it ends (the user's pick 6a, 15 December 2026: a ship hailed on day 3 of a mining job was
 * logged on the day the job began). `g` is a stored state; one already moved on (a trip's end, now()'s) has the time
 * in its own date, and its lines are dated with that (loggedOn).
 */
export const logDate = (g: GameState): string => now(g).date;

/**
 * A finished task's log line, dated the day it finished: the line is written when the task is ordered, so a two-week
 * overhaul or refit read as done the day it began (year-long runs, 15 December 2026).
 */
export const doneOn = (line: string, date: string) => line.replace(/^\d{3}-\d{4} /, `${date} `);

/** The log with `lines` added, dated `date`, the first given on top. */
export function loggedOn(g: GameState, date: string, ...lines: string[]): string[] {
  return logWith(g.ship.log, ...lines.map((l) => `${date} ${l}`));
}

/** The log with `lines` added, dated now (logDate), the first given on top. */
export const logged = (g: GameState, ...lines: string[]): string[] => loggedOn(g, logDate(g), ...lines);

/** The log with `lines` added in the order they happened, dated now (logDate): the last of them on top. */
export const loggedInOrder = (g: GameState, ...lines: string[]): string[] => loggedOn(g, logDate(g), ...[...lines].reverse());

/**
 * Lines dated when a task began (a skim, a repair), put into the log (newest first) below any written since with a
 * later date: written when the task ended, they went on top, over the sightings made while it ran (the user's
 * playtest, 14 December 2026: 177, 178, then 177 again).
 */
export function inDateOrder(log: readonly string[], lines: readonly string[]): string[] {
  const day = (l: string) => { const m = /^(\d{3})-(\d{4})/.exec(l); return m ? Number(m[2]) * 1000 + Number(m[1]) : NaN; };
  const out = [...log];
  for (const l of [...lines].reverse()) {
    const d = day(l);
    let i = 0;
    while (i < out.length && day(out[i]!) > d) i++;
    out.splice(i, 0, l);
  }
  return out.slice(0, LOG_CAP);
}

/**
 * The log with a bill's line added, paid by itself on the day it fell due, however much later the clock got to it: dated
 * then, and below anything logged since (playtest, 16 December 2026: three months in prison, and the bills weeks late).
 */
export function loggedDue(g: GameState, due: string, ...lines: string[]): string[] {
  const all = loggedOn(g, due, ...lines);
  return inDateOrder(all.slice(lines.length), all.slice(0, lines.length));
}

/** A log line without its date. */
export const undated = (line: string): string => line.replace(/^\d{3}-\d{4} /, "");

/**
 * What came of something done at once: the lines it logged, in the order they happened and undated, and the work it
 * started. `before` is the state it was done to, `after` what it gave back (not yet written: writing archives the log).
 */
export function cameOf(before: GameState, after: GameState): { lines: string[]; started: Task[] } {
  const log = after.ship.log ?? [], had = before.ship.busy?.tasks ?? [];
  return { lines: log.slice(0, Math.max(0, log.length - (before.ship.log ?? []).length)).map(undated).reverse(),
    started: (after.ship.busy?.tasks ?? []).filter((k) => !had.some((x) => x.startH === k.startH && x.kind === k.kind && x.label === k.label)) };
}
