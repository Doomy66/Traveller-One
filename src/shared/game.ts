/**
 * The game state: where the ship is and when it is, and all it carries with it.
 * Kept in localStorage so both windows (bridge and terminal) see the same
 * thing, and a change in one shows up in the other through the storage event.
 *
 * The date is PlanetHex's imperial date, the one its systems are laid out
 * for; the hour is the game's own, so bodies move as the hours pass.
 */
import { repairJobs } from "./repairs";
import { basesAt, bodiesFor } from "./bases";
import { bodyByKey } from "./bodies";
import { hexDistance, parseSectorHex } from "@planethex/location";
import type { LandingMark } from "./landing";
import type { FoundBase } from "./corsair";
import { formatImperialDate, parseImperialDate, DAYS_IN_YEAR, dayFromEpoch, dateOrEpoch } from "@planethex/traveller";
import { dayOf, inHomeSector, remarksOf, systemOfWorld, type Universe, type World } from "./universe";
import { SHIP } from "./ship";
import { progress, fastForwardTrip, type Location, type Trip } from "./travel";
import { starportOf } from "./starport";
import { paceMs, readSettings } from "./settings";
import { gameNow, syncPause } from "./clock";
import { setExperts } from "./skills";
import { expertsRunning } from "./expert";
import { dice, spanD } from "./rules";
import type { Fault } from "./upkeep";
import type { CombatState } from "./combat/engine";
import { prospectAfter } from "./prospect";
import { archiveLog, LOG_CAP, LOG_KEEP } from "./logarchive";
import { travelLabel } from "@planethex/gen/travel";

export { SHIP };

export interface GameState {
  /** The four-digit hex of the system the ship is in. */
  at: string;
  /** Imperial date, "001-1105". */
  date: string;
  /** Hours into the day, 0 to 24. */
  hour: number;
  ship: ShipState;
}

/**
 * A jump: about a week in jump space, in real time like any other travel, with
 * jump space on the bridge the whole way (one of its styles, varied by its
 * seed). The bridge HUD can fast-forward to emerging.
 */
export interface Jump {
  /** The hex it was plotted for. */
  to: string;
  /** Where it really comes out, decided by the rolls when it set out (see rules.ts). */
  arrival: { at: string; loc: Location; outcome: string; summary: string; checks: string[];
    /** Skipping on debts (mortgage.ts huntCheck): the bank's tracers find the ship there. */
    hunted?: boolean };
  hours: number;
  /** When it plays from and for how long; a fast-forward moves these. */
  realStart: number;
  realMs: number;
  /** When it really began, for the animation's own clock, which a fast-forward does not move. */
  began: number;
  style: number;
  seed: number;
  /** The body aimed at, when it isn't the main world: "Iron V (gas giant)". */
  aim?: string;
}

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

/** The game clock in hours, as Background counts it. */
export const clockHours = (g: { date: string; hour: number }): number => dayOf(g.date) * 24 + g.hour;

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
 * then (Task.waiting). Null under way or in Jump Space, whose own fast-forward does it, or if it has ended.
 */
export function waitForBackground(g: GameState, until: number): GameState | null {
  if (g.ship.trip || g.ship.jump) return null;
  const left = until - clockHours(now(g));
  if (left <= 1e-6) return null;
  const s = addTask(g, { label: "Waiting", hours: left, waiting: true }), k = s.ship.busy!.tasks[s.ship.busy!.tasks.length - 1]!;
  return fastForwardTo(s, k.startH + k.hours);
}

/**
 * Background work at the belt (`at`, `body`) held back by work at its field: a new field ends the old one's sites, so
 * it waits while the ship mines one, scans the field, or travels to a site (the review, 10 December 2026: ending
 * mid-mining lost the site's panel and its name in the log, a scan ending later brought the old sites back, and a trip
 * arrived at a site that was gone).
 */
function heldByWork(g: GameState, at: string, body: string): boolean {
  const here = (a: string, b: string) => a === at && b === body;
  return (g.ship.busy?.tasks ?? []).some((k) => (k.prospect?.kind === "mine" && here(k.prospect.at, k.prospect.body))
      || (k.prospect?.kind === "scan" && here(k.prospect.scan.at, k.prospect.scan.body)))
    || (!!g.ship.trip?.to.rock && g.at === at && g.ship.trip.to.body === body);
}

/**
 * Background work ended by now: its results on the ship, its log line kept and on the HUD (added to what is there); null
 * if none has ended. A new field waits for work at the old one to end (heldByWork).
 */
export function backgroundDone(g: GameState): GameState | null {
  const jobs = g.ship.background ?? [];
  if (!jobs.length) return null;
  const at = now(g), t = clockHours(at);
  const done = jobs.filter((j) => j.until <= t + 1e-6 && !(j.prospect?.kind === "field" && heldByWork(g, j.prospect.at, j.prospect.body)));
  if (!done.length) return null;
  const rest = jobs.filter((j) => !done.includes(j));
  const lines = done.filter((j) => j.log).map((j) => j.log!);
  const pa = prospectAfter(g.ship, done.map((j) => ({ label: j.label, startH: 0, hours: 0, ...(j.prospect ? { prospect: j.prospect } : {}) })), at.date, g.at, SHIP.hullPoints);
  const { background: _jobs, ...ship } = g.ship;
  const s: GameState = { ...g, ship: { ...ship, ...(pa?.ship ?? {}), ...(rest.length ? { background: rest } : {}),
    log: [...(pa?.log ?? []), ...lines.map((l) => `${at.date} ${l}`), ...(g.ship.log ?? [])].slice(0, LOG_CAP) } };
  return withHud(s, [...done.filter((j) => j.hud && j.log).map((j) => j.log!), ...(pa?.hud ?? [])]);
}

export interface Task {
  label: string;
  /** Busy-clock hours at which it started, and how long it takes. */
  startH: number;
  hours: number;
  /** What it adds to the tanks when done (fuel, and how much of that is unrefined). */
  fuel?: number;
  unrefined?: number;
  /** Other results, when done: a plotted jump, a fault fixed, spare parts used, hull mended, a line for the log. */
  plot?: ShipState["plot"];
  /** A detailed sensor scan of a world (scan.ts), recorded when done: the world's seed and whether it found anything. */
  scan?: { seed: string; ok: boolean; deep?: boolean; base?: FoundBase };
  /** Can be finished on the way (plotting a jump): it doesn't stop the ship leaving, and is done when it sets off. */
  onTheWay?: boolean;
  /**
   * Only the clock running for background work's fast-forward (waitForBackground): not shown on the HUD (the work's own
   * row is), it doesn't stop the ship leaving, which ends it, and stopping the fast-forward ends it too.
   */
  waiting?: true;
  fixFault?: string;
  /** Prospecting a belt (prospect.ts): a scan's sites, a site's survey, a run of mining days, put on the ship when done. */
  prospect?: import("./prospect").ProspectTask;
  /** Several faults mended at once (a shipyard's repairs). */
  fixFaults?: string[];
  /** Skimming a gas giant: in which layer (skimming.ts: 2 Extreme Shallows, 3 Shallows, 4 Deep), for the bridge's view. */
  layer?: 2 | 3 | 4;
  /** A stuck ship dug free (landing.ts). */
  unstick?: boolean;
  /** A sweep of a search area (missionplay.ts startSweep): the search as it stands after it, and any find to work. */
  sweep?: { job: string; rescue: import("./missions").Rescue; event?: ShipState["event"] };
  /** A crippled ship's fault mended (missionplay.ts repairHer). */
  herFix?: { job: string; fault: string };
  /** Asking round for work and rumours (patrons.ts): what came of it, kept when done; its rumour goes up on the HUD. */
  heard?: { rumour?: import("./patrons").Rumour; patron?: import("./patrons").Patron; hud?: string };
  /** The sensors' search for a landing site round the mark at x, y (landing.ts): how far off the site found, or none. */
  siteSearch?: { x: number; y: number; far?: string; none?: string };
  /** The fault being worked on, whatever comes of it. */
  repairing?: string;
  /** Shipyard work (a refit, a part replaced, the yard's repairs): one job at a time, queued (addYardTask). */
  yard?: true;
  spares?: number;
  condition?: number;
  log?: string;
  /** Its outcome rests on a crew member's check (a repair, a skim): its log line goes up on the bridge HUD when it ends (withHud). */
  hud?: boolean;
  /** A search or customs inspection on arrival (contraband.ts): what it found, logged and on the HUD when it ends, and any seizure and court case. */
  found?: { log: string[]; court?: Court; seize?: (string | number)[] };
}

/** The hold less what the law seized: by good and where it was stowed (a number: an older save's, by good alone). */
function seized(hold: Lot[], seize: readonly (string | number)[] | undefined): Lot[] {
  const s = new Set(seize ?? []);
  return s.size ? hold.filter((l) => !(l.kind === "goods" && (s.has(`${l.d66}|${l.hidden ?? "hold"}`) || s.has(l.d66)))) : hold;
}

/**
 * What the ship is busy with where it is: refuelling, refining, a broker's
 * deal. Several can run at once. They run in real time like travel, on one
 * clock (hours since the ship got busy), and the bridge HUD lists them,
 * shortest first, each with a fast-forward to its end. When the last ends,
 * the game clock moves on by the time they took.
 */
export interface Busy {
  /** The busy clock: originH hours at originReal (ms), running at `rate` game hours per real hour... */
  originReal: number;
  originH: number;
  rate: number;
  /** ...until it reaches ffUntil (a fast-forward), then back to real time. */
  ffUntil?: number;
  tasks: Task[];
}

/** Hours on the busy clock now. */
export function busyHours(b: Busy, at = gameNow()): number {
  const h = b.originH + ((at - b.originReal) / 3_600_000) * b.rate;
  if (b.ffUntil === undefined || h <= b.ffUntil) return h;
  const reached = b.originReal + ((b.ffUntil - b.originH) / b.rate) * 3_600_000;
  return b.ffUntil + (at - reached) / 3_600_000;
}

/** Start something the ship is busy with, alongside anything already running (or, `startH`, later on the busy clock). */
export function addTask(g: GameState, task: Omit<Task, "startH">, startH?: number): GameState {
  if (!Number.isFinite(task.hours)) { console.error("[clock] a task of", task.hours, "hours:", task.label); task = { ...task, hours: 0 }; }
  const b = g.ship.busy ?? { originReal: gameNow(), originH: 0, rate: 1, tasks: [] };
  const next: GameState = { ...g, ship: { ...g.ship, busy: { ...b, tasks: [...b.tasks, { ...task, startH: Math.max(busyHours(b), startH ?? 0) }] } } };
  // Fast mode: the tasks run straight through to the last of them.
  if (!readSettings().fastMode) return next;
  const nb = next.ship.busy!;
  return fastForwardTo(next, Math.max(...nb.tasks.map((k) => k.startH + k.hours)));
}

/**
 * Shipyard work (refits, parts replaced, the yard's repairs: the user's ruling, 14 December 2026): the yard does one
 * job at a time, each queued after the last; the annual overhaul runs alongside them, as that is when they'd be done.
 */
export function addYardTask(g: GameState, task: Omit<Task, "startH" | "yard">): GameState {
  const b = g.ship.busy;
  const free = b ? Math.max(busyHours(b), ...b.tasks.filter((k) => k.yard).map((k) => k.startH + k.hours)) : 0;
  return addTask(g, { ...task, yard: true }, free);
}

/** The tasks, soonest done first, with the busy-clock hours left on each. */
export function tasksLeft(b: Busy, at = gameNow()): (Task & { left: number; end: number })[] {
  const h = busyHours(b, at);
  return b.tasks.map((t) => ({ ...t, end: t.startH + t.hours, left: Math.max(0, t.startH + t.hours - h) })).sort((x, y) => x.end - y.end);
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
 * step, further): the trip goes back to that moment, so she stops where it happened and those hours aren't flown twice.
 */
export function stopFastForward(g: GameState, local = false, atH?: number): GameState {
  let ship = g.ship;
  const t = ship.trip;
  if (t) {
    const natural = Math.round(t.hours * 3_600_000);
    if ((local || t.km >= 1000) && t.realMs < natural * 0.99) {
      let p = progress(t);
      if (atH !== undefined && t.hours > 0) p = Math.min(p, Math.max(0, (atH - (dayOf(g.date) * 24 + g.hour)) / t.hours));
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
    const h = busyHours(b);
    // Waiting for the fuel to refine is only waiting (the processor refines as time passes, waiting or not): stopped,
    // it ends here, the clock moved on by what it ran, rather than go on in real time holding the ship where she is.
    const tasks = rest.tasks.map((k) => ((k.label === WAIT_REFINING || k.label === WAITING || k.waiting) && k.startH + k.hours > h ? { ...k, hours: Math.max(0, h - k.startH) } : k));
    ship = { ...ship, busy: { ...rest, tasks, originReal: gameNow(), originH: h, rate: 1 } };
  }
  return ship === g.ship ? g : { ...g, ship };
}

/** Fast-forward to a task's end: about four seconds of real time (twelve for a skim), then real time again. */
export function fastForwardTo(g: GameState, end: number): GameState {
  const b = g.ship.busy;
  if (!b || !Number.isFinite(end)) return g;
  const h = busyHours(b);
  if (end <= h + 0.001) return g;
  // Skimming a gas giant gets longer, about twelve seconds: the bridge shows the dive, the run through the clouds and
  // the climb out (bridge/skim.ts), and four seconds left no time in the clouds.
  const skim = b.tasks.some((k) => k.label === "Skimming fuel" && k.startH + k.hours > h && k.startH + k.hours <= end + 1e-6);
  const ms = paceMs(skim ? 12_000 : 4000);
  return { ...g, ship: { ...g.ship, busy: { ...b, originReal: gameNow(), originH: h, rate: ((end - h) * 3_600_000) / ms, ffUntil: end } } };
}

/** Real milliseconds left until the ship emerges. */
export function jumpRemainingMs(j: Jump, at = gameNow()): number {
  return Math.max(0, j.realStart + j.realMs - at);
}

export function jumpProgress(j: Jump, at = gameNow()): number {
  return Math.max(0, Math.min(1, (at - j.realStart) / j.realMs));
}

/** A group of passengers who boarded together: the same passage, from and to the same worlds. */
export interface Passenger {
  id: string;
  passage: "high" | "middle" | "basic" | "low";
  count: number;
  from: string;
  to: string;
  /** What they paid, all of them, Cr. */
  fare: number;
  boarded: string;
  /** Basic passengers bedded down in the hold (2 t each) when the staterooms were full. */
  inHold?: number;
  /** Captives held in the brigs (High Guard p52, six to a brig): taking no stateroom. */
  inBrig?: number;
  /** A patron's passenger (patrons.ts): paid by the job. */
  mission?: string;
  /** Held for a mission (missionplay.ts): captives taken off a ship, or a lost ship's crew rescued. */
  captive?: boolean;
  rescued?: boolean;
}

/** A lot in the hold. */
export type Lot =
  | { kind: "goods"; d66: number; name: string; tons: number; /** Cr per ton, broker's cut included. */ paid: number; from: string; bought: string;
      /** The starport it was bought at (trade/market.ts portAt): its system's hex, or that and the body. */
      port?: string;
      /** Taken from a ship we boarded (combat/game.ts), not bought. */
      stolen?: boolean;
      /** Stowed out of sight (trade/contraband.ts): in a concealed compartment, or a fuel tank compartment. Not in the hold. */
      hidden?: "compartment" | "fuel";
      /** Taken in an attack a letter of marque covered (marque.ts): whose (an authority id); it sells openly in its space. */
      marque?: string;
      /** A patron's secret cargo (patrons.ts): theirs, not ours to sell; delivered for them. */
      mission?: string;
      /** Mined (prospect.ts), at the belt of this name: paid nothing. */
      mined?: string }
  | { kind: "freight"; id: string; tons: number; from: string; to: string; fee: number; due: string;
      /** A patron's cargo (patrons.ts), paid by the job, not the freight rate; dangerous, it may damage the ship in jump. */
      mission?: string; dangerous?: boolean }
  | { kind: "mail"; id: string; tons: number; containers: number; from: string; to: string; fee: number };

/** A sentence the court can pass (trade/contraband.ts): the book's table, CRB p257. */
export type Sentence =
  | { k: "dismissed" } | { k: "fine"; cr: number } | { k: "exile" } | { k: "prison"; months: number }
  | { k: "years"; years: number } | { k: "life" } | { k: "death" };

/** Caught with contraband: the case, waiting on the captain to hear the sentence (and choose, where the court allows). */
export interface Court {
  id: string;
  /** The world whose court it is (hex), and its name. */
  at: string;
  where: string;
  /** What was found and seized. */
  what: string;
  tons: number;
  /** How it was found, and how the sentence roll went. */
  how: string;
  roll: string;
  /** The sentences the court offers: one, or a choice. */
  options: Sentence[];
  /** A piracy case: whose law (an authority's key, law.ts) has the Warning it settles, cleared once it is heard. */
  auth?: string;
  /** The attack it tries (an offence's id, law.ts attackId; its words in old saves): only that one is settled once it is heard. */
  tried?: string;
}

/** How the ship's story ended (ShipState.ended). */
/** A Navy job let down (patrons.ts navyLetDown): the base's world (hex), the day, the power (old saves may lack it). */
export interface NavyFail { base: string; date: string; auth?: string }

export type Ending = { by: "fight"; date: string; at: string; why: string } | { by: "court"; date: string; court: string; why: string };

/** Whether the ship's story is over: ended, or the ship repossessed. Nothing more happens to her. */
export const storyOver = (g: GameState): boolean => !!g.ship.ended || !!g.ship.repossessed;

/** How it ended, for the screen: "Destroyed by pirates at Tenalphi, 281-1107" or "Executed: Regina's court, 281-1107". */
export function endText(e: Ending, nameOf: (hex: string) => string | undefined): string {
  const why = e.why[0]!.toUpperCase() + e.why.slice(1);
  return e.by === "court" ? `${why}: ${e.court}'s court, ${e.date}` : `${why} at ${nameOf(e.at) ?? e.at}, ${e.date}`;
}

/** A market glutted by our sales of a good (trade/market.ts buyerAt): DM-1 to its offers for each buyer filled, halving every four weeks. */
export interface Glut {
  /** The glut on `day`: buyers' worth, not yet recovered. */
  glut: number;
  /** dayOf the date it was last worked out. */
  day: number;
  /** Buyers filled while it has lasted: the next buyer's number (their own tons and 3D). */
  n: number;
  /** Tons the current buyer has taken already. */
  taken: number;
}

/** The ship's running figures. */
export interface ShipState {
  /** Where it is in the system: docked, landed, in orbit or clear of the shadows, at which body. */
  loc: Location;
  /** A manoeuvre under way, if there is one; loc is where it set out from. */
  trip?: Trip;
  /** In jump space, if it is; `at` is still the system it left until it emerges. */
  jump?: Jump;
  /** The jump the astrogator has plotted, and whether the plot is good. to: the next jump's hex; dest: the system the course was plotted for (further, on a course of several jumps). */
  plot?: { to: string; dest?: string; target: string; ok: boolean; check: string; /** The Astrogation check's Effect: the jump's task chain DM (Core p157). */ effect?: number };
  /** The last detailed sensor scan of each world scanned (scan.ts), by its seed: when, and whether it succeeded. `deep`: good enough to find a hidden base (Effect 4+, corsair.ts); absent on scans from before it was kept. */
  scans?: { seed: string; date: string; ok: boolean; deep?: boolean }[];
  /** A landing site marked on a world's Planet map (landing.ts): Piloting can land there. */
  mark?: LandingMark;
  /** Landed rough in the wild (landing.ts): tilted (the DM against lifting off), or stuck fast until dug free. */
  tilt?: 2 | 4;
  stuck?: boolean;
  /** Crew hurt in a rough landing, to be put on the crew (the terminal does it, it keeps them): dice each, and how. */
  hurt?: { dice: number; how: string };
  /** Rumours heard (patrons.ts), newest first; patrons met in port, and the jobs taken from them; tries asking round. */
  rumours?: import("./patrons").Rumour[];
  patrons?: import("./patrons").Patron[];
  /**
   * Navy jobs let down (patrons.ts navyLetDown): the base's world (hex) the job came from, the day, and the power. A DM
   * on Naval Intelligence's table for 84 days (patrons.ts navalStanding); it replaced closing the base (16 December 2026).
   */
  navyFails?: NavyFail[];
  /** Old saves only (read into navyFails): a naval base closed to us until a date, by its world's hex; one to come. */
  navyBar?: Record<string, string>;
  barPending?: { auth: string; at: string; base?: string }[];
  /** Patrons whose missions were completed (missionplay.ts): called on directly at their world or base. */
  regulars?: import("./missionplay").Regular[];
  /** The Naval Intelligence officers paid before their jobs made regulars brought back as regulars (readGame), once. */
  navalRegulars?: true;
  /** One-off repairs to this save already made (by name), so none is made twice. */
  repaired?: string[];
  workTries?: Record<string, number>;
  /** Hidden corsair bases the ship's scans have found (corsair.ts): known for good. */
  corsairs?: FoundBase[];
  /** Skipping on debts (mortgage.ts): where she skipped from (and her name and refits then), and where she was last found. */
  skip?: { from: string; name: string; refit?: number; found?: string };
  /** Found by the bank's tracers: in which system, and when. */
  hunted?: { at: string; date: string };
  /** The systems she has arrived in, latest first (the last 40). */
  arrivals?: { at: string; date: string }[];
  /** How the last jump went, shown on emerging. */
  lastJump?: { outcome: string; summary: string; checks: string[] };
  /** Credits in the ship's account. */
  credits: number;
  /** Passengers aboard, in groups as they boarded (trade/passengers.ts). */
  passengers?: Passenger[];
  /** The last game hour (counted from the epoch) the space-encounter roll was made for (encounters.ts). */
  encounterHour?: number;
  /** From before encounters were rolled by the hour; no longer used. */
  encounterDay?: number;
  /** An encounter waiting on the captain: a distress call or a find to salvage. */
  event?: { id: string; kind: "distress" | "salvage"; title: string; text: string; dm?: number; pod?: boolean;
    /** A beaten pirate ship (encounters.ts pirateSalvage): a wreck to strip or a prize, with her turrets and their price new. */
    pirate?: { prize: boolean; ship: string; turrets: { label: string; value: number; state: string }[]; crew?: number; value?: number; condition?: number;
      /** A lawful ship we destroyed ourselves: no claim to register. */
      victim?: boolean };
    /** A ship that yielded to an attack a letter of marque covered (marque.ts): to take as a prize, or loot. */
    prizeOffer?: import("./marque").PrizeOffer };
  /** A black-market contact at this port (trade/contraband.ts): found by the crew's Streetwise, or a fixer hired. Gone on leaving. */
  blackMarket?: { at: string; via: "crew" | "fixer"; found: boolean; who: string; skill?: number; informer?: boolean;
    /** Found, the contact stays for 28 days (the user's rule): back at that world by then, it is still there. */
    until?: string };
  /** Tries made to find a black-market supplier, by world and four-week period (Core p241: DM-1 a try that month). */
  supplierTries?: Record<string, number>;
  /** An arrangement with a starport's police (contraband.ts arrangePolice): its world's hex, and the date it lapses. */
  arranged?: Record<string, string>;
  /** Caught with contraband: the court's sentence, waiting to be heard. */
  court?: Court;
  /** A fight under way (combat/engine.ts): the clock waits on it, a round of six minutes at a time. */
  combat?: CombatState;
  /** The last fight's log, kept when it ends (shown on Sensors' Last fight tab): when, how it ended, and their ships by key. */
  lastFight?: { date: string; title: string; training?: boolean; log: import("./combat/engine").LogLine[]; names: Record<string, string> };
  /** Contacts in the traffic we have fought (gone from it: run off, taken or wrecked), and those we have hailed (they named themselves). */
  gone?: string[];
  /** Pirate ships fought (combat/raiders.ts): newest first, with what became of each. */
  raiders?: import("./combat/raiders").Raider[];
  hailed?: string[];
  /** What each authority's law has on this ship (law.ts), by its key: the watch lists, warrants, bounties and hunters. */
  laws?: Record<string, import("./law").ShipLaw>;
  /**
   * Each authority's Piracy Response Indicator, which follows the crew, not the ship (the user's, 15 December 2026;
   * the Drinaxian Companion p70): with the date it counts down from and the last attack. law.ts lawNow joins the two.
   */
  pri?: Record<string, import("./law").CrewPri>;
  /** An old save's single record of the law, before each authority kept its own (law.ts migrateLaw). */
  law?: import("./law").Law;
  /** The transponder switched off: running dark (yellow alert on the bridge). */
  dark?: boolean;
  /** A ship targeted from Piloting (chase.ts): her course fixed, kept in the traffic until it ends or she's dropped. */
  target?: import("./chase").Target;
  /** Chasing the target (chase.ts): the intercept, keeping station, closing in. */
  chase?: import("./chase").Chase;
  /** The ship's name with passengers, and a refund a passenger demands of the captain (trade/paxevents.ts). */
  paxRep?: { value: number; date: string };
  paxComplaint?: { id: string; at: string; who: string; refund: number; why: string };
  /** Worlds the ship is exiled from: their traffic control turns it away. */
  exiled?: string[];
  /**
   * Crew let go (or replaced), still at the port where they left and looking for a berth: they can be hired back
   * there, into any post, for FORMER_DAYS (the user's, 2026-12-02: one let go by mistake was lost for good). Goes
   * with the crew, not the ship.
   */
  formerCrew?: { at: string; date: string; m: import("./crew").CrewMember }[];
  /**
   * Someone with a named skill, asked round for at a port (hands.ts lookForHand): who was found (none if the search
   * failed), shown once the asking is done, and hireable into any post there until `until`.
   */
  foundHands?: { at: string; until: string; skill: string; people: import("./crew").CrewMember[] };
  /** Everyone found asking round (hands.ts), each with the skill asked for, the port and until when; replaces foundHands. */
  handsFound?: import("./hands").FoundHand[];
  /** The search under way or last made (hands.ts): its number, and who went asking for what. */
  handsAsking?: { batch: number; party: { who: string; skill: string }[] };
  /** Mining (prospect.ts): keep the Common Ore dug, not leave it on the rock (the Belt tab's option; left by default). */
  keepCommon?: true;
  /** Mining: leave the Uncommon Ore on the rock too (the Belt tab's option, the user's, 9 December 2026; kept by default). */
  leaveUncommon?: true;
  /** Expert software bought (expert.ts), by skill: "Engineer (j-drive)" → 2. The crew's, as the other software bought is. */
  experts?: Record<string, number>;
  /** The system where the ship last arrived at a starport: the law checks once a visit (cleared on emerging from a jump). */
  lawSeen?: string;
  /**
   * The date the last trip or jump ended: the wounded heal the days up to it at the ship's own care, and only after it
   * at a port's (crewlife.ts healed; the review, 15 December 2026: a trip's days were healed at the arrival port's).
   */
  cameIn?: string;
  /** Arrived at a starport (true) or a naval base's station (its name), the law there not yet rolled (contraband.ts lawArrives). */
  lawDue?: true | string;
  /** The end of the ship's story: destroyed in a fight (in the system at hex `at`), or the crew sentenced by a world's court. */
  ended?: Ending;
  /** An SOS sent, stranded (sos.ts): the rescue on its way, or carrying her. */
  sos?: import("./sos").Sos;
  /** The power out, the plant's fuel gone (sos.ts): everyone aboard takes 1D a day until it is back. */
  powerOut?: import("./sos").PowerOut;
  /** When the ship last ignored a distress call: the police may hear of it. */
  sosIgnored?: string;
  /** When the mortgage was paid off early (mortgage.ts payOffMortgage): settled for good. */
  mortgageCleared?: string;
  /** Roles added to the ship's own (the design's), from the standard list: post ids. */
  extraRoles?: string[];
  /** Worlds the ship has bought or sold goods at: a Famous trader deals better where it is known. */
  tradedAt?: string[];
  /** Held by a port's authorities (a Black-listed ship): where, and the fine that buys release. */
  held?: { at: string; fine: number };
  /** While the game is paused: when it was paused (ms). Everything that runs in real time stands still (clock.ts). */
  pausedAt?: number;
  /** The clock held for an encounter waiting on the captain (writeGame holdForEvent): it runs again once dealt with. */
  eventHeld?: boolean;
  /**
   * Waiting until a date and time (waituntil.ts, the user's, 8 December 2026): the game hour from the epoch (day x 24 +
   * hour). `on` while it is being fast-forwarded to; off once something stopped it short (an encounter, a trip, jump
   * or task ending first, the stop button), when the HUD offers to carry on waiting until then.
   */
  wait?: { until: number; on: boolean };
  /**
   * The starport the ship has paid berthing at (its system's hex, and the port's name), and the date it is paid until
   * (market.ts berth()). `left`: she has left it, the week still paid, so a return before then costs nothing.
   */
  berth?: { at: string; until: string; port?: string; left?: true } | string;
  /**
   * Ship shares each crew member had pooled into this ship when its mortgage was paid off, by member (funds.ts): their
   * stake in it, kept through a trade-in. Leaving, they take Cr1,000,000 a share from the account.
   */
  paidShares?: Record<string, number>;
  /** Belts scanned for prospecting (prospect.ts): the last scan of each, and the sites it found. */
  belts?: import("./prospect").BeltScan[];
  /** Belt fields found by prospecting (prospect.ts): each belt's latest, in place of its first. */
  fields?: import("./prospect").BeltField[];
  /** Work the crew do in the background (Background), done when the game clock reaches it. */
  background?: Background[];
  /** Mining drones lost (prospect.ts), until replaced at a starport. */
  dronesLost?: number;
  /** Ship shares each crew member has spent on a ship (pooled when it was paid off, sold or repossessed), by member (funds.ts). */
  spentShares?: Record<string, number>;
  /** Each crew member's holding in the ship from their pooled benefits (funds.ts), by member. */
  pooled?: Record<string, { units: number; paidIn: number; shares: number }>;
  /** The ship's own units of the pot (funds.ts): what the account held when pooling began. */
  fundUnits?: number;
  /** Ship software bought since the ship was built (software.ts): the level of each package, over the design's. */
  software?: Partial<Record<string, number>>;
  /** Packages the captain has switched off, to give their bandwidth to others (software.ts). */
  softwareOff?: string[];
  /** Lower levels of a package bought and kept, below the one in `software` (software.ts), highest first. */
  softwareKept?: Partial<Record<string, number[]>>;
  /** The level the captain picked to run, where it isn't the highest owned (software.ts runSoftwareAt). */
  softwarePick?: Partial<Record<string, number>>;
  /** A letter of marque (marque.ts): whose, against whom, until when; when each power last refused one; prizes in company. */
  marque?: import("./marque").Marque;
  /** A letter asked for, its answer still to come (marque.ts marqueAnswer). */
  marqueAsked?: import("./marque").MarqueAsk;
  marqueTried?: Record<string, string>;
  prizes?: import("./marque").Prize[];
  /** Finds on the sensors to salvage (encounters.ts Derelict), and salvage claims waiting on the starport. */
  derelicts?: import("./encounters").Derelict[];
  /** Missions' target ships already announced in the system (missionplay.ts targetsArrived): `${patron id}|${stop}`. */
  targetsSeen?: string[];
  claims?: import("./encounters").Claim[];
  /** The ship's name as a pirate (law.ts): where her known attacks put it, -4 (hero-outlaws) to +8, as of a date. */
  pirateName?: { value: number; date: string; /** Known attacks that made it: a name takes two at least. */ count?: number };
  /** The next pay day (imperial date): salaries fall due every four weeks (payroll.ts). */
  payDue: string;
  /** Unpaid pay days counted so far from payDue, and what they came to at the payroll when each fell due (payroll.ts). */
  payArrears?: { due: string; months: number; cr: number };
  /** The next mortgage payment (every four weeks), and what has been repaid so far, Cr (mortgage.ts). */
  mortgageDue: string;
  mortgageRepaid?: number;
  /** The due date of a payment automatic payment couldn't cover when it fell due: its late fee is charged (the user's pick 16a, 14 December 2026). */
  mortgageMissed?: string;
  /**
   * Ship shares the ship counts besides the crew's pooled ones (Settings, Funds): only ever
   * changed by hand. They count as ship shares everywhere (funds.ts pooledShares) and nothing
   * in the game spends them.
   */
  extraShares?: number;
  /** What the ship cost when bought (a used one less than new), Cr; unset, the design's price. */
  price?: number;
  /** What refits have added to the ship's worth since (less what they took off), Cr (refit.ts): not on the mortgage. */
  refitValue?: number;
  /** Quirks an older ship came with (shipyard.ts). */
  quirks?: import("./shipyard").QuirkId[];
  /** Refinancing: payments scaled by `factor`, `extra` Cr added to what is owed in all, how many times. */
  mortgageRefi?: { factor: number; extra: number; times: number };
  /** The bank took the ship (mortgage.ts): when, where, what it sold for and what was owed. */
  repossessed?: { date: string; where: string; sale: number; debt: number };
  /** The seed the crew were rolled from (Char-Gen), so they are always the same people. */
  crewSeed: number;
  /** Tons of fuel in the tanks. */
  fuel: number;
  /** How much of it is unrefined (DM-2 on the jump roll while there is any). */
  unrefined?: number;
  /**
   * What the crew's checks just made of things (house rule): the latest action's outcomes that rest on a skill
   * roll, shown on the bridge HUD until the next is done (withHud) or dismissed.
   */
  hud?: string[];
  /** Busy where it is: refuelling, refining, dealing. */
  busy?: Busy;
  /**
   * With nothing under way, the clock runs in real time from this moment
   * (ms): the state's date and hour are as they were then (game.ts now()).
   */
  idleSince?: number;
  /** What is in the hold: speculative goods, freight and mail (trade/market.ts). */
  hold: Lot[];
  /** This period's dealings: tons bought from each market, freight taken, brokers hired (trade/market.ts). */
  market?: Record<string, number>;
  /** Markets glutted by our sales, by port and good, `${port}|${d66}` (trade/market.ts buyerAt). */
  gluts?: Record<string, Glut>;
  /** The latest dealings and deliveries, newest first: the newest 500 (logarchive.ts LOG_KEEP), the rest archived. */
  log?: string[];
  /** Log entries moved to the archive (logarchive.ts), all told. */
  logArchived?: number;
  /** The account's money by kind (booked), for Admin's Accounts: since a date, by year. */
  books?: Books;
  /** Shippers the ship has let down (freight dumped): no freight from those worlds until the date. */
  shunned?: { at: string; until: string }[];
  /** Mail dumped: the post office trusts the ship with none until this date. */
  noMailUntil?: string;
  /** The account over time: the cash, and the goods in the hold at what was paid for them (absent on older points: none counted). */
  ledger?: { h: number; date: string; hour: number; credits: number; goods?: number }[];
  /** 0 to 1: how much of the hull is undamaged. */
  condition: number;
  /** When maintenance next falls due (every four weeks, upkeep.ts). */
  maintDue: string;
  /** Poor Maintenance rolls already made for the periods now skipped. */
  maintRolled?: number;
  /** The last annual overhaul at a shipyard. */
  lastOverhaul: string;
  /** The overhaul due date the 28-day notice was given for (upkeep.ts overhaulNotice): once each year. */
  overhaulNoticed?: string;
  /** What is broken (upkeep.ts). */
  faults?: Fault[];
  /** Tons of spare parts aboard, in the hold. */
  spares: number;
  /** Ships laid up at class A starports while this one is flown (fleet.ts); none, or an empty list, with none. */
  laidUp?: import("./fleet").ParkedShip[];
}

type ParkedShip = import("./fleet").ParkedShip;
/** The ships laid up (fleet.ts). */
export const laidUp = (s: ShipState): readonly ParkedShip[] => s.laidUp ?? [];
/** The laid-up ship carrying the mortgage, if one does (only one ship ever does). */
export const loanParked = (s: ShipState): ParkedShip | undefined => laidUp(s).find((p) => p.loan);
/** The list with one laid-up ship replaced (null drops her), for the field: undefined once none are left. */
export function replaceLaidUp(s: ShipState, id: string, p: ParkedShip | null): ParkedShip[] | undefined {
  const list = laidUp(s).flatMap((x) => (x.id !== id ? [x] : p ? [p] : []));
  return list.length ? list : undefined;
}

const KEY = "traveller1.game";

function freshShip(loc: Location = { mode: "orbit", body: "main" }): ShipState {
  return {
    loc,
    credits: 100_000,
    payDue: "",
    mortgageDue: "",
    crewSeed: Math.floor(Math.random() * 2 ** 31),
    fuel: SHIP.fuelCapacity,
    hold: [],
    condition: 1,
    maintDue: "",
    lastOverhaul: "",
    spares: 0,
  };
}

/**
 * Tons to the nearest tenth: every change to the hold goes through this, so sums like 12.4 - 10.6 don't leave
 * 1.8000000000000007 t aboard (the user's, 7 December 2026, after the pirates' take).
 */
export const tenths = (t: number): number => Math.round(t * 10) / 10;

/**
 * A save from before the PRI followed the crew (law.ts CrewPri, 15 December 2026): each authority's PRI, its date and
 * last attack move off the ship's record to the crew's, and off any laid-up ship's, where they no longer count.
 */
export function priToCrew(ship: ShipState): Pick<ShipState, "pri" | "laws" | "laidUp"> {
  const split = (l: Record<string, unknown>) => { const { pri, since, lastAttack, ...rest } = l; return { pri, since, lastAttack, rest }; };
  const crew: NonNullable<ShipState["pri"]> = {}, laws: NonNullable<ShipState["laws"]> = {};
  for (const [id, l] of Object.entries((ship.laws ?? {}) as Record<string, Record<string, unknown>>)) {
    const x = split(l);
    if (typeof x.pri === "number" && (x.pri > 0 || x.lastAttack)) crew[id] = { pri: x.pri, ...(x.since ? { since: x.since as string } : {}), ...(x.lastAttack ? { lastAttack: x.lastAttack as { at: string; date: string } } : {}), ...(l.name ? { name: l.name as string } : {}) };
    if (Object.keys(x.rest).some((k) => k !== "name")) laws[id] = x.rest as NonNullable<ShipState["laws"]>[string];
  }
  const laidUp = ship.laidUp?.map((p) => (p.vessel.laws ? { ...p, vessel: { ...p.vessel, laws: Object.fromEntries(Object.entries(p.vessel.laws as Record<string, Record<string, unknown>>)
    .map(([id, l]) => [id, split(l).rest]).filter(([, r]) => Object.keys(r as object).some((k) => k !== "name"))) as NonNullable<ShipState["laws"]> } } : p));
  return { pri: crew, laws: Object.keys(laws).length ? laws : undefined, laidUp };
}

export function readGame(): GameState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<GameState>;
    if (typeof s.at !== "string" || typeof s.date !== "string") return null;
    const fresh = freshShip();
    const held = (s.ship ?? {}) as Partial<ShipState> & { place?: string };
    const ship: ShipState = { ...fresh, ...held };
    // Saves from before the PRI followed the crew (law.ts CrewPri, 15 December 2026): each authority's PRI, its date
    // and last attack move off the ship's record, and off any laid-up ship's, where they no longer count. Once.
    if (!held.pri) Object.assign(ship, priToCrew(ship));
    // Saves from before the ending said how it came (game.ts Ending): `court` set, `where` a world's name; else a hex.
    const oldEnd = held.ended as unknown as { date: string; where?: string; why: string; court?: boolean } | undefined;
    if (oldEnd && oldEnd.where !== undefined) ship.ended = oldEnd.court ? { by: "court", date: oldEnd.date, court: oldEnd.where, why: oldEnd.why } : { by: "fight", date: oldEnd.date, at: oldEnd.where, why: oldEnd.why };
    // Saves from before a regular's call was kept by its day: the 28-day period becomes the day it began.
    if (ship.regulars?.some((r) => (r as { called?: number }).called !== undefined && !r.calledOn))
      ship.regulars = ship.regulars.map((r) => { const { called, ...rest } = r as typeof r & { called?: number }; return called !== undefined && !rest.calledOn ? { ...rest, calledOn: addDays(s.date!, called * 28 - dayOf(s.date!)) } : rest; });
    // Saves from before Engineering was the status desk: no power sliders; maintenance from now.
    delete (ship as { power?: unknown }).power;
    if (!ship.maintDue) ship.maintDue = addDays(s.date, 28);
    if (!ship.lastOverhaul) ship.lastOverhaul = s.date;
    if (typeof ship.spares !== "number") ship.spares = 0;
    // Saves from before there was a hold (a number of tons, never anything in particular).
    if (!Array.isArray(held.hold)) ship.hold = [];
    // Saves with a lot's tons a float's crumb off a tenth (the pirates' take before tenths), and the spares.
    ship.hold = ship.hold.map((l) => (l.tons === tenths(l.tons) ? l : { ...l, tons: tenths(l.tons) }));
    ship.spares = tenths(ship.spares);
    delete (ship as { cargo?: number }).cargo;
    // Saves from before the crew were paid: the first pay day four weeks on.
    if (typeof held.payDue !== "string" || !held.payDue) ship.payDue = addDays(s.date, 28);
    // Saves from before the mortgage: the first payment four weeks on, nothing repaid yet.
    if (typeof held.mortgageDue !== "string" || !held.mortgageDue) ship.mortgageDue = addDays(s.date, 28);
    // Saves from before the crew came from Char-Gen.
    if (typeof held.crewSeed !== "number") ship.crewSeed = 1105;
    // Naval Intelligence officers paid on time for a dispatch, a quiet cargo or a reconnaissance before such jobs made
    // regulars (patrons.ts befriend; the user's, 6 December 2026): regulars now, as if they had been all along. Once.
    if (!held.navalRegulars) {
      const regs = [...(ship.regulars ?? [])];
      for (const p of ship.patrons ?? []) {
        if (p.station !== "naval" || p.done !== "paid" || p.mission.trap || ["rescue", "target", "anti"].includes(p.mission.kind)) continue;
        const i = regs.findIndex((x) => x.who === p.who && x.at === p.at), paid = addDays(p.until, -28);
        if (i >= 0) continue;
        regs.push({ id: `reg|${p.id}`, who: p.who, title: p.title, roll: p.roll ?? 0, at: p.at, where: p.where, station: "naval", done: 1, since: paid });
      }
      ship.regulars = regs;
      ship.navalRegulars = true;
    }
    // A lost ship's hull rolled destroyed (missionplay.ts faultsOf, before the user's pick 2a of 13 December 2026): a
    // ship whose hull is destroyed is gone, so it is Severity 4 now, mended as any other.
    if (ship.patrons?.some((p) => p.mission.rescue?.faults?.some((f) => f.kind === "hull" && f.destroyed))) {
      ship.patrons = ship.patrons.map((p) => {
        const r = p.mission.rescue;
        if (!r?.faults?.some((f) => f.kind === "hull" && f.destroyed)) return p;
        const faults = r.faults.map((f) => { if (f.kind !== "hull" || !f.destroyed) return f; const { destroyed: _d, ...rest } = f; return { ...rest, severity: 4 }; });
        return { ...p, mission: { ...p.mission, rescue: { ...r, faults } } };
      });
    }
    // A Navy job let down barred every naval base of its power; now only the one it came from (the user's, 16 December
    // 2026). An old bar, by the power, goes to the base of the last job of theirs that failed.
    if (ship.navyBar && Object.keys(ship.navyBar).some((k) => !/^\d{4}$/.test(k))) {
      const bar: Record<string, string> = {};
      for (const [k, until] of Object.entries(ship.navyBar)) {
        if (/^\d{4}$/.test(k)) { bar[k] = until; continue; }
        const p = [...(ship.patrons ?? [])].reverse().find((x) => (x.navy === k || x.mission.official === k) && (x.done === "failed" || x.done === "late" || x.done === "lost"));
        if (p) bar[p.at] = until;
      }
      ship.navyBar = bar;
    }
    // A closed base is a failure on Naval Intelligence's table now (the user's, 16 December 2026): one closed until a
    // date failed 84 days before it; one still to close failed today.
    if (ship.navyBar || ship.barPending) {
      ship.navyFails = [...(ship.navyFails ?? []),
        ...Object.entries(ship.navyBar ?? {}).map(([base, until]) => ({ base, date: addDays(until, -84) })),
        ...(ship.barPending ?? []).map((b) => ({ base: b.base ?? b.at, date: s.date as string, auth: b.auth }))];
      delete ship.navyBar;
      delete ship.barPending;
    }
    // Saves from before locations had only "orbit" or "jumpPoint".
    if (!held.loc) ship.loc = held.place === "jumpPoint" ? { mode: "clear", body: "main" } : { mode: "orbit", body: "main" };
    delete (ship as { place?: string }).place;
    // Saves from when one ship at most was laid up: a list of her, with an id.
    const one = (held as { parked?: Omit<ParkedShip, "id"> & { id?: string } }).parked;
    if (one) ship.laidUp = [...(ship.laidUp ?? []), { ...one, id: one.id ?? `${one.name}|${one.since}` }];
    delete (ship as { parked?: unknown }).parked;
    syncPause(ship.pausedAt);
    // Patrons that shared an id, and the job that took at Nyma (repairs.ts).
    const fixed = repairJobs(ship, s.date, addDays);
    const read: GameState = { at: s.at, date: s.date, hour: typeof s.hour === "number" ? s.hour : 0, ship: fixed };
    // The Expert software running, for every check (skills.ts handOf).
    setExperts(expertsRunning(read));
    return read;
  } catch {
    return null;
  }
}

/** Nothing under way: no trip, jump or task, so the clock is running idle. */
function idle(g: GameState): boolean {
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
 * An encounter waiting on the captain (a distress call, a find, a prize) holds the clock, as a fight does (the user's,
 * 14 December 2026: a distress call sat unanswered while the ship flew on and mined). Nothing runs on until it is
 * answered or left; then the clock runs again, unless the game was already paused when it came.
 */
function holdForEvent(g: GameState): GameState {
  if (g.ship.event && !g.ship.eventHeld && g.ship.pausedAt === undefined) {
    const held = setPaused(stopFastForward(g), true);
    return { ...held, ship: { ...held.ship, eventHeld: true } };
  }
  if (!g.ship.event && g.ship.eventHeld) {
    const { eventHeld: _h, ...ship } = g.ship;
    // Answered into a fight (a distress call's trap): the fight found the clock already held, so it takes the hold over
    // and lets it go when stood down (playtest, 14 December 2026: the game stayed paused after the fight).
    if (ship.combat && !ship.combat.outcome) return { ...g, ship: { ...ship, combat: { ...ship.combat, heldClock: true } } };
    return setPaused({ ...g, ship }, false);
  }
  return g;
}

export function writeGame(state00: GameState): void {
  // A new game was started after this window loaded: it is about to reload, and must not write the old game back.
  try { if (Number(localStorage.getItem(NEW_GAME_KEY) ?? 0) > LOADED_AT) return; } catch { /* no storage */ }
  const state0 = holdForEvent(state00);
  syncPause(state0.ship.pausedAt);
  setExperts(expertsRunning(state0));
  const state = archived(withBooks(withLedger(clockUp(state0))));
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // No storage: the state lives only in this window.
  }
  for (const f of listeners) f(state);
}

/**
 * The account's money by kind (the user's ruling, 14 December 2026: the playtest couldn't tell where 2.5 years'
 * money came from): each change to the credits is booked to a kind as it is made (booked), and writeGame files it
 * under the year. Whatever changed the credits without being booked goes down as Other, so the books always add up.
 */
export const BOOK_KINDS = {
  sales: "Goods sold", purchases: "Goods bought", freight: "Freight", mail: "Mail", passengers: "Passengers",
  missions: "Patrons and missions", bounties: "Bounties", prizes: "Prizes", plunder: "Plunder (safes)", salvage: "Salvage and rewards",
  wages: "Salaries", crew: "Crew funds (pooled, paid out, taken)", maintenance: "Maintenance and life support",
  mortgage: "Mortgage", berthing: "Berthing", fuel: "Fuel", yard: "Shipyard (repairs, parts, overhaul)",
  refits: "Refits", spares: "Spare parts", equipment: "Equipment (drones)", software: "Software",
  medical: "Medical care", law: "Fines, bribes and fees", losses: "Taken by pirates", ships: "Ships bought, sold and laid up",
  bank: "Paid in and taken out", other: "Other",
} as const;
export type BookKind = keyof typeof BOOK_KINDS;

export interface Books {
  /** When the books were started (an older game's: when it was first saved with them). */
  since: string;
  /** The credits the books account for. */
  bal: number;
  /** By year ("1106"), then kind or kind:detail ("sales:Radioactives"), Cr (income positive). */
  years: Record<string, Record<string, number>>;
  /** Booked since the last save, to be filed under its year. */
  pending?: Record<string, number>;
}

/** The books with a change to the credits booked (`amount`, Cr, income positive): set them on the ship with its new credits. */
export function booked(ship: ShipState, kind: BookKind, amount: number, detail?: string): Books | undefined {
  if (!amount || !Number.isFinite(amount)) return ship.books;
  const b = ship.books ?? { since: "", bal: ship.credits, years: {} };
  const key = detail ? `${kind}:${detail}` : kind;
  return { ...b, bal: b.bal + amount, pending: { ...(b.pending ?? {}), [key]: (b.pending?.[key] ?? 0) + amount } };
}

/** The books filed for the save: what was booked under this year, and anything the credits did unbooked as Other. */
function withBooks(g: GameState): GameState {
  const b = g.ship.books;
  if (!b) return { ...g, ship: { ...g.ship, books: { since: g.date, bal: g.ship.credits, years: {} } } };
  const odd = Math.round(g.ship.credits - b.bal);
  if (!b.pending && !odd && b.since) return g;
  // The year as the clock has it now (now()): the stored date stands at a task's or trip's start until it ends, so a
  // payment made on 003-1106 in the yard was filed under 1105 (the naval rerun, 15 December 2026).
  const year = now(g).date.slice(-4), y = { ...(b.years[year] ?? {}) };
  for (const [k, v] of Object.entries({ ...(b.pending ?? {}), ...(odd ? { other: (b.pending?.other ?? 0) + odd } : {}) })) y[k] = Math.round((y[k] ?? 0) + v);
  return { ...g, ship: { ...g.ship, books: { since: b.since || g.date, bal: g.ship.credits, years: { ...b.years, [year]: y } } } };
}

/** The log's newest LOG_KEEP entries kept in the save; the rest to the archive (logarchive.ts), numbered on from those before. */
function archived(g: GameState): GameState {
  const log = g.ship.log;
  if (!log || log.length <= LOG_KEEP) return g;
  const from = g.ship.logArchived ?? 0, extra = log.slice(LOG_KEEP).reverse();
  archiveLog(g.ship.crewSeed, from, extra);
  return { ...g, ship: { ...g.ship, log: log.slice(0, LOG_KEEP), logArchived: from + extra.length } };
}

/** The goods in the hold at what was paid for them, Cr. */
export function cargoAtCost(g: GameState): number {
  return g.ship.hold.reduce((s, l) => s + (l.kind === "goods" ? l.paid * l.tons : 0), 0);
}

function withLedger(g: GameState): GameState {
  const ledger = g.ship.ledger ?? [];
  const last = ledger[ledger.length - 1];
  const goods = cargoAtCost(g);
  if (last && last.credits === g.ship.credits && (last.goods ?? 0) === goods) return g;
  const h = dayFromEpoch(dateOrEpoch(g.date)) * 24 + g.hour;
  // Two changes in the same hour: keep the later.
  const kept = last && last.h >= h ? ledger.slice(0, -1) : ledger;
  return { ...g, ship: { ...g.ship, ledger: [...kept, { h, date: g.date, hour: g.hour, credits: g.ship.credits, ...(goods ? { goods } : {}) }].slice(-600) } };
}

const listeners = new Set<(s: GameState) => void>();

/**
 * Pause or resume the game. Pausing stops the clock where it is; resuming moves
 * the start of everything under way (trip, jump, tasks, the idle clock) on by
 * the time spent paused, so it all carries on from where it stopped.
 */
export function setPaused(g: GameState, on: boolean): GameState {
  // A fight holds the clock (combat/game.ts): it moves on six minutes a round, and runs again when the fight is over.
  if (!on && g.ship.combat && !g.ship.combat.outcome) return g;
  // So does an encounter waiting on the captain (holdForEvent): answered or left, it runs again.
  if (!on && g.ship.event && g.ship.eventHeld) return g;
  const at = g.ship.pausedAt;
  if (on) return at !== undefined ? g : { ...g, ship: { ...g.ship, pausedAt: Date.now() } };
  if (at === undefined) return g;
  const d = Math.max(0, Date.now() - at);
  const { pausedAt: _p, ...s } = g.ship;
  const ship: ShipState = {
    ...s,
    ...(s.trip ? { trip: { ...s.trip, realStart: s.trip.realStart + d } } : {}),
    ...(s.jump ? { jump: { ...s.jump, realStart: s.jump.realStart + d, began: (s.jump.began ?? s.jump.realStart) + d } } : {}),
    ...(s.busy ? { busy: { ...s.busy, originReal: s.busy.originReal + d } } : {}),
    ...(s.idleSince !== undefined ? { idleSince: s.idleSince + d } : {}),
  };
  syncPause(null);
  return { ...g, ship };
}

/**
 * Move the game on by some hours at once, as if they had passed in real time: a trip, the ship's
 * tasks and the idle clock all carry on that much further (a fight's rounds, with the clock held).
 */
export function passTime(g: GameState, hours: number): GameState {
  if (!(hours > 0)) { if (!Number.isFinite(hours)) console.error("[clock] passTime() by", hours); return g; }
  const ms = hours * 3_600_000, s = g.ship;
  const t = s.trip, b = s.busy;
  const ship: ShipState = {
    ...s,
    ...(t ? { trip: { ...t, realStart: t.realStart - ms * (t.realMs / Math.max(1, t.hours * 3_600_000)) } } : {}),
    ...(b ? { busy: { ...b, originReal: b.originReal - ms / Math.max(1e-6, b.rate) } } : {}),
    ...(s.idleSince !== undefined ? { idleSince: s.idleSince - ms } : {}),
  };
  return { ...g, ship };
}

/** Called when either window changes the state. */
export function onGame(f: (s: GameState) => void): void {
  listeners.add(f);
  if (listeners.size === 1) {
    window.addEventListener("storage", (e) => {
      if (e.key !== KEY) return;
      const s = readGame();
      if (s) for (const g of listeners) g(s);
    });
  }
}

function dayOfDate(date: string): number {
  const d = parseImperialDate(date);
  return d ? d.year * DAYS_IN_YEAR + d.day : 0;
}

/** The date some days later. */
export function addDays(date: string, days: number): string {
  if (!Number.isFinite(days)) { console.error("[clock] addDays() by", days); days = 0; }
  const d = parseImperialDate(date) ?? { day: 1, year: 1105 };
  let day = d.day + days, year = d.year;
  while (day > DAYS_IN_YEAR) { day -= DAYS_IN_YEAR; year++; }
  // Back before the year began (a mission's past: when a ship was lost, a pirate's attacks): the year before.
  while (day < 1) { day += DAYS_IN_YEAR; year--; }
  return formatImperialDate({ day, year });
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

/** Lines as the HUD shows them: without the date the log puts first. */
const hudLine = (l: string) => l.replace(/^\d{3}-\d{4} /, "");

/** Hull points lost, as the lines that report it put it ("1 hull point lost", "6 hull points of damage", "cost 10 hull points"): the HUD shows them in red. */
export const HULL_LOSS = /\d+ hull points? (?:lost|of damage)|(?<=cost )\d+ hull points?/g;

/**
 * Put outcomes that rest on the crew's skill on the bridge HUD (ship.hud): added to what is there, or, with `fresh`,
 * in place of it (a new action is done: the last one's outcomes go). They stay until the next action is done or the
 * HUD's notice is dismissed.
 */
export function withHud(g: GameState, lines: readonly string[], fresh = false): GameState {
  const was = fresh ? [] : g.ship.hud ?? [];
  const next = [...was, ...lines.map(hudLine).filter((l) => l && !was.includes(hudLine(l)))].slice(-12);
  if (!next.length) { if (!g.ship.hud) return g; const { hud: _h, ...ship } = g.ship; return { ...g, ship }; }
  return { ...g, ship: { ...g.ship, hud: next } };
}

export const WAIT_REFINING = "Waiting for the fuel to refine";
/** Waiting until a date and time with nothing else under way (waituntil.ts): a task the clock is fast-forwarded through. */
export const WAITING = "Waiting";

/**
 * Wait where the ship is until the processor has refined all the unrefined
 * fuel: a task as long as that takes (the refining itself happens as time
 * passes), so it can be fast-forwarded like any other.
 */
export function waitForRefining(g: GameState): GameState {
  if ((g.ship.busy?.tasks ?? []).some((t) => t.label === WAIT_REFINING)) return g;
  const hours = refiningHours(now(g));
  return hours > 0 ? addTask(g, { label: WAIT_REFINING, hours }) : g;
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

/** The state as it is now: part-way through a trip, the clock has moved on part-way. */
export function now(g: GameState): GameState {
  const t = g.ship.trip, j = g.ship.jump, b = g.ship.busy;
  if (t) return later(g, t.hours * progress(t));
  if (j) return later(g, j.hours * jumpProgress(j));
  if (b) return later(g, Math.min(busyHours(b), Math.max(0, ...b.tasks.map((k) => k.startH + k.hours))));
  // Nothing under way: the clock still runs, in real time.
  if (g.ship.idleSince !== undefined) return later(g, Math.max(0, gameNow() - g.ship.idleSince) / 3_600_000);
  return g;
}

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
const doneOn = (line: string, date: string) => line.replace(/^\d{3}-\d{4} /, `${date} `);

/** The log with `lines` added, dated `date`, the first given on top. */
export function loggedOn(g: GameState, date: string, ...lines: string[]): string[] {
  return [...lines.map((l) => `${date} ${l}`), ...(g.ship.log ?? [])].slice(0, LOG_CAP);
}

/** The log with `lines` added, dated now (logDate), the first given on top. */
export const logged = (g: GameState, ...lines: string[]): string[] => loggedOn(g, logDate(g), ...lines);

/** The log with `lines` added in the order they happened, dated now (logDate): the last of them on top. */
export const loggedInOrder = (g: GameState, ...lines: string[]): string[] => loggedOn(g, logDate(g), ...[...lines].reverse());

/**
 * End a task here and now (lying in wait, lurk.ts): any fast-forward stopped, the task cut to the hours it has run, its
 * log replaced by `log(ran)`, so it finishes at once with nothing more coming of it. Unchanged if it isn't running.
 */
export function endTaskNow(g: GameState, label: string, log: (ran: number) => string): GameState {
  if (!g.ship.busy?.tasks.some((k) => k.label === label)) return g;
  const g1 = stopFastForward(g, true), b = g1.ship.busy!, h = busyHours(b);
  const tasks = b.tasks.map((k) => {
    if (k.label !== label || k.startH + k.hours <= h) return k;
    const ran = Math.max(0, h - k.startH);
    return { ...k, hours: ran, log: log(ran) };
  });
  return { ...g1, ship: { ...g1.ship, busy: { ...b, tasks } } };
}

/**
 * An encounter that needs the captain (a hail, a fight, a distress call, a find) stops any mining at its hour (the
 * user's, 14 December 2026, design question 8: the work had run on to its planned end, the encounter forgotten). The
 * ore dug so far goes into the hold first, where pirates can take it, as the Stop button would put it; the mining's lines
 * go below the encounter's in the log, as they came before it. The captain sets the drills going again. `before`: the
 * game before the encounter, `g` with it.
 */
export function miningStopped(before: GameState, g: GameState): GameState {
  const k = (g.ship.busy?.tasks ?? []).find((t) => t.prospect?.kind === "mine");
  if (!k) return g;
  const ended = endTaskNow(g, k.label, () => "");
  const done = settled(ended);
  if (!done) return ended;
  const old = new Set(before.ship.log ?? []), mid = new Set(g.ship.log ?? []);
  const met = (g.ship.log ?? []).filter((l) => !old.has(l)), metSet = new Set(met);
  const log = done.ship.log ?? [];
  const mined = log.filter((l) => !mid.has(l)), rest = log.filter((l) => mid.has(l) && !metSet.has(l));
  return { ...done, ship: { ...done.ship, log: [...met, ...inDateOrder(rest, mined)].slice(0, LOG_CAP) } };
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
  const ran = Math.min(busyHours(b), Math.max(0, ...b.tasks.map((k) => k.startH + k.hours)));
  const moved = later(g, ran);
  const { busy: _gone, ...ship } = moved.ship;
  return { ...moved, ship };
}

/**
 * Whether a kept scan searched its world well enough for a hidden base (corsair.ts BASE_EFFECT): `deep`, or for a scan
 * from before that was kept, a success.
 */
export const baseSearched = (s?: { ok: boolean; deep?: boolean }): boolean => !!s && (s.deep ?? s.ok);

/**
 * Said when a scan leaves every body in the system scanned (the user's, 6 December 2026): added to that scan's log and
 * HUD line, and the bridge pings for it (bridge/ping.ts ALL_SCANNED).
 */
export const allScannedLine = (system: string) => `Every body in the ${system} system has now been scanned.`;
export const ALL_SCANNED = /\bEvery body in the .+? system has now been scanned\b/;
/** A scan's HUD line that found a hidden corsair base (scan.ts): the bridge pings for it too (the user's, 6 December 2026). */
export const BASE_FOUND = /\band a hidden corsair base\b/;
/** A mission's target ship come into our system (missionplay.ts targetsArrived): the bridge pings for it (the user's, 12 December 2026). */
export const TARGET_IN = /\bthe target of .+? mission, is in the system\b/;

/**
 * The ship's scans with those of finished tasks recorded (dated `date`), the latest of each world kept, and any hidden
 * corsair base they found (corsair.ts): none if none finished.
 */
function scansAfter(ship: ShipState, done: readonly Task[], date: string): Pick<ShipState, "scans" | "corsairs"> {
  // A world searched well enough for a hidden base stays searched, whatever a later scan makes of it.
  const was = (seed: string) => (ship.scans ?? []).find((s) => s.seed === seed);
  const now = done.filter((k) => k.scan).map((k) => {
    // A scan made again that fails leaves the one before it standing while that still holds (28 days, scan.ts
    // SCAN_DAYS): scanning again for a closer look (the user's, 6 December 2026) can't lose the settlements.
    const prev = was(k.scan!.seed);
    if (!k.scan!.ok && prev?.ok && dayOf(date) - dayOf(prev.date) <= 28) return prev;
    const deep = !!k.scan!.deep || baseSearched(prev);
    return { seed: k.scan!.seed, date, ok: k.scan!.ok, ...(k.scan!.deep !== undefined || deep ? { deep } : {}) };
  });
  if (!now.length) return {};
  const found = done.flatMap((k) => (k.scan?.base ? [{ ...k.scan.base, date }] : []))
    .filter((b) => !(ship.corsairs ?? []).some((c) => c.at === b.at && c.seed === b.seed));
  return { scans: [...now, ...(ship.scans ?? []).filter((s) => !now.some((x) => x.seed === s.seed))].slice(0, 200),
    ...(found.length ? { corsairs: [...(ship.corsairs ?? []), ...found] } : {}) };
}

/** Customs going through the ship on arrival, and the port police searching her (contraband.ts arrivalLaw). */
export const CUSTOMS = "Customs inspection", POLICE_SEARCH = "Port police searching the ship";
/** The search's label in a save from before it was put in the present tense, still under way there. */
const POLICE_SEARCH_OLD = "Searched by the port police";

/**
 * Customs or the port police going through the ship (house rule, the user's): until they are done she can't leave (a
 * task, holdsShip), and nothing comes off her: no goods sold, no freight or mail delivered, no passengers ashore, and
 * nothing moved in or out of hidden compartments. Which of them it is, or null.
 */
export function underInspection(g: GameState): string | null {
  const b = g.ship.busy;
  if (!b) return null;
  const h = busyHours(b);
  const t = b.tasks.find((k) => (k.label === CUSTOMS || k.label === POLICE_SEARCH || k.label === POLICE_SEARCH_OLD) && k.startH + k.hours > h + 1e-6);
  return t ? (t.label === CUSTOMS ? "Customs are" : "The port police are") : null;
}

/** Why nothing can come off the ship now, for a disabled button's title; null if it can. */
export function inspectionBlock(g: GameState): string | null {
  const who = underInspection(g);
  return who ? `${who} going through the ship: nothing comes off her until they're done` : null;
}

/** Whether something the ship is busy with keeps it where it is (plotting a jump doesn't). */
export function holdsShip(g: GameState): boolean {
  // A plot started before plots were marked to finish on the way counts as one too.
  // Nor does waiting for the fuel to refine: setting off ends the wait, and the processor refines on the way.
  return (g.ship.busy?.tasks ?? []).some((t) => !t.onTheWay && !t.plot && !t.waiting && t.label !== WAIT_REFINING);
}

/**
 * Set out on a trip. Work that can be finished on the way (plotting) is done
 * as the ship leaves: its results land now, and the clock first moves on by
 * the time it had run.
 */
export function setOff(g: GameState, trip0: Trip): GameState {
  const trip = paced(trip0);
  const b = g.ship.busy;
  if (!b) return { ...g, ship: { ...g.ship, trip } };
  const ran = Math.min(busyHours(b), Math.max(0, ...b.tasks.map((k) => k.startH + k.hours)));
  const moved = later(g, ran);
  const plot = [...b.tasks].reverse().find((k) => k.plot)?.plot;
  const { busy: _done, ...ship } = moved.ship;
  // A belt's scan is done on the way too, like a world's: its sites recorded, as its log line says (the review, 10
  // December 2026: they were logged and lost).
  const pa = prospectAfter(ship, b.tasks.filter((k) => k.prospect?.kind === "scan"), moved.date, g.at, SHIP.hullPoints);
  return { ...moved, ship: { ...ship, ...(pa?.ship ?? {}), ...(plot ? { plot } : {}), ...scansAfter(ship, b.tasks, moved.date), trip,
    log: inDateOrder([...(pa?.log ?? []), ...(g.ship.log ?? [])], b.tasks.filter((k) => k.log).map((k) => doneOn(k.log!, moved.date))) } };
}

/**
 * Lines dated when a task began (a skim, a repair), put into the log (newest first) below any written since with a
 * later date: written when the task ended, they went on top, over the sightings made while it ran (the user's
 * playtest, 14 December 2026: 177, 178, then 177 again).
 */
function inDateOrder(log: readonly string[], lines: readonly string[]): string[] {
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
 * Swap the trip under way for another (travel.ts changeCourse): the clock
 * first moves on by the time flown so far, with the fuel burnt meanwhile.
 */
export function newCourse(g: GameState, trip: Trip, pace = true): GameState {
  const t = g.ship.trip;
  const moved = t ? later(g, t.hours * progress(t)) : g;
  return { ...moved, ship: { ...moved.ship, trip: pace ? paced(trip) : trip } };
}

/**
 * A manoeuvre as it starts: fast-forwarded at once with the Fast-forward manoeuvres setting on, else in real time.
 * Keeping station beside a ship (an escort trip without a closing leg) is a day of holding, not a manoeuvre: never.
 */
function paced(trip: Trip): Trip {
  const s = readSettings();
  if ((!s.fastManoeuvres && !s.fastMode) || (trip.escort && !trip.escort.off1)) return trip;
  return fastForwardTrip(trip) ?? trip;
}

/** A trip that has finished playing, settled: the ship at its destination and the clock moved on. */
export function settled(g: GameState): GameState | null {
  const s = settle(g);
  if (!s || !idle(s) || s.ship.idleSince !== undefined) return s;
  // Idle from when the trip, jump or tasks ended, not from now: settled late (the app closed meanwhile), the real time
  // between went missing, and pay days and the like didn't come round (clockUp moves the clock on from here).
  const j = g.ship.jump, t = g.ship.trip, b = g.ship.busy;
  const busyEnd = (bb: Busy) => {
    const end = Math.max(0, ...bb.tasks.map((k) => k.startH + k.hours));
    if (bb.ffUntil === undefined || end <= bb.ffUntil) return bb.originReal + ((end - bb.originH) / bb.rate) * 3_600_000;
    return bb.originReal + ((bb.ffUntil - bb.originH) / bb.rate) * 3_600_000 + (end - bb.ffUntil) * 3_600_000;
  };
  const ended = j ? j.realStart + j.realMs : t ? t.realStart + t.realMs : b ? busyEnd(b) : undefined;
  return ended === undefined || !Number.isFinite(ended) ? s : { ...s, ship: { ...s.ship, idleSince: Math.min(gameNow(), ended) } };
}

function settle(g: GameState): GameState | null {
  const j = g.ship.jump;
  if (j) {
    if (jumpProgress(j) < 1) return null;
    // Out of jump space, wherever the rolls put the ship. The clock moves on first, so the week's
    // fuel burn and refining are kept (taking the ship from before it would undo them).
    const moved = later(g, j.hours);
    // A ship we had targeted (chase.ts) was in the system we left: she goes from our list with it.
    // A new visit: the port police check her again (lawSeen).
    const { jump: _done, target: _t, chase: _c, lawSeen: _seen, ...ship } = moved.ship;
    const a = j.arrival;
    // Arrivals kept (the last 40), for skipping on debts (mortgage.ts); found by the bank's tracers, they know where she is.
    const arrivals = [{ at: a.at, date: moved.date }, ...(ship.arrivals ?? [])].slice(0, 40);
    const found = a.hunted ? { hunted: { at: a.at, date: moved.date }, skip: { ...(ship.skip ?? { from: g.at, name: SHIP.name }), found: a.at } } : {};
    // A patron's dangerous cargo (patrons.ts, house rule): on 2D of 2 in a jump it does the hull 1D damage. Seeded by the jump.
    const hazard = ship.hold.some((l) => l.kind === "freight" && l.dangerous) ? jumpHazard(j.seed) : 0;
    const hazardLine = hazard ? `The dangerous cargo broke loose in jump: ${hazard} hull point${hazard === 1 ? "" : "s"} lost.` : "";
    const log0 = a.hunted ? [`${moved.date} The bank's tracers have found the ship at this system: berthing at any starport here, she will be repossessed.`, ...(ship.log ?? [])] : (ship.log ?? []);
    return withHud({
      ...moved, at: a.at,
      ship: { ...ship, ...found, arrivals, cameIn: moved.date, loc: a.loc, lastJump: { outcome: a.outcome, summary: a.summary, checks: a.checks },
        ...(hazard ? { condition: Math.max(0, ship.condition - hazard / SHIP.hullPoints) } : {}),
        // The jump in the log too, not only on the HUD (the user's playtest, 14 December 2026: plotted, then nothing
        // until the landing at the far end).
        log: [...(hazard ? [`${moved.date} ${hazardLine}`] : []), `${moved.date} ${a.summary}`, ...log0].slice(0, LOG_CAP) },
    }, [a.summary, ...a.checks, ...(hazardLine ? [hazardLine] : []), ...(a.hunted ? ["The bank's tracers have found us here: berth at a starport in this system and the ship is repossessed."] : [])], true);
  }
  const b = g.ship.busy;
  // A trip with tasks begun on the way (a detailed scan): the trip settles when it ends, whatever the tasks are doing
  // (a 50-minute scan held a 20-second docking at 100% for 50 minutes, the fast-forward doing nothing).
  const tripOver = !!g.ship.trip && progress(g.ship.trip) >= 1;
  if (b && !tripOver) {
    // Tasks that have ended: their fuel goes in the tanks. When the last ends, the clock moves on.
    const h = busyHours(b);
    const done = b.tasks.filter((k) => k.startH + k.hours <= h);
    if (!done.length) return null;
    const sum = (f: (k: Task) => number | undefined) => done.reduce((s, k) => s + (f(k) ?? 0), 0);
    const rest = b.tasks.filter((k) => !done.includes(k));
    // When the last is done the clock moves on, burning the plant's fuel; the results land after that. Done during a
    // trip, the trip's own time covers it: the clock moves when the trip settles (counted here too, it moved twice).
    const at = rest.length || g.ship.trip ? g : later(g, Math.max(0, ...b.tasks.map((k) => k.startH + k.hours)));
    const fixed = new Set([...done.map((k) => k.fixFault), ...done.flatMap((k) => k.fixFaults ?? [])].filter(Boolean));
    const plot = [...done].reverse().find((k) => k.plot)?.plot;
    // A search on arrival over: what it found, and any seizure and case for the court.
    const found = done.flatMap((k) => k.found?.log ?? []), seize = done.flatMap((k) => k.found?.seize ?? []);
    const court = done.find((k) => k.found?.court)?.found?.court;
    const results: Partial<ShipState> = {
      fuel: Math.min(SHIP.fuelCapacity, at.ship.fuel + sum((k) => k.fuel)),
      unrefined: Math.max(0, (at.ship.unrefined ?? 0) + sum((k) => k.unrefined)),
      spares: Math.max(0, Math.round((g.ship.spares + sum((k) => k.spares)) * 10) / 10),
      condition: Math.min(1, g.ship.condition + sum((k) => k.condition)),
      faults: (g.ship.faults ?? []).filter((f) => !fixed.has(f.id)),
      log: inDateOrder([...found.map((l) => `${at.date} ${l}`).reverse(), ...(g.ship.log ?? [])], done.filter((k) => k.log).map((k) => doneOn(k.log!, at.date))),
      ...(court ? { court } : {}),
      ...(seize.length ? { hold: seized(g.ship.hold, seize) } : {}),
      ...(plot ? { plot } : {}),
      ...scansAfter(g.ship, done, at.date),
      ...(done.some((k) => k.unstick) ? { stuck: false } : {}),
      ...heardAfter(g.ship, done),
      ...markAfter(g.ship.mark, done),
      ...missionAfter(g.ship, done),
    };
    // The crew's own work (a repair, a skim) done: its outcome on the HUD, in place of the last action's.
    // Prospecting done (prospect.ts): a belt's sites, a survey, the ore mined and what went wrong.
    const pa = prospectAfter({ ...g.ship, ...results } as ShipState, done, at.date, g.at, SHIP.hullPoints);
    if (pa) Object.assign(results, pa.ship, { log: [...pa.log, ...(results.log ?? [])].slice(0, LOG_CAP) });
    const hudDone = [...done.filter((k) => k.hud && k.log).map((k) => k.log!), ...done.flatMap((k) => (k.heard?.hud ? [k.heard.hud] : [])), ...found, ...(pa?.hud ?? [])];
    const shown = (s: GameState) => (hudDone.length ? withHud(s, hudDone, true) : s);
    if (rest.length) return shown({ ...g, ship: { ...g.ship, ...results, busy: { ...b, tasks: rest } } });
    const { busy: _done, ...ship } = at.ship;
    return shown({ ...at, ship: { ...ship, ...results } });
  }
  const t = g.ship.trip;
  if (!t || progress(t) < 1) return null;
  // The clock first, then the ship as it is after it (the trip's fuel burn and refining kept).
  const moved = later(g, t.hours);
  // Docked or landed, we have given up on any ship we had targeted (chase.ts): she leaves our list.
  const berthing = t.to.mode === "docked" || t.to.mode === "landed";
  const { trip: _done, ...ship0 } = berthing ? (({ target: _t, chase: _c, ...rest }) => rest)(moved.ship) : moved.ship;
  // Tasks begun on the way, still running: their clock counted from now, as the trip's time is in the date already
  // (the hours they ran during the trip would otherwise move the clock again when they end).
  const bt = ship0.busy, ran = bt ? busyHours(bt) : 0;
  const ship = bt ? { ...ship0, busy: { ...bt, originH: bt.originH - ran, ...(bt.ffUntil !== undefined ? { ffUntil: bt.ffUntil - ran } : {}),
    tasks: bt.tasks.map((k) => ({ ...k, startH: k.startH - ran })) } } : ship0;
  // A landing's Pilot check: logged, and a failure has knocked the hull about.
  const w = t.wild, lost = t.damage ? `${t.damage} hull point${t.damage === 1 ? "" : "s"} lost` : "";
  const checkLine = !t.check ? "" : w ? `Landing: ${t.check}. 2D + Effect ${w.result} on the Wilderness Landing table: ${w.text}${lost ? `, ${lost}` : ""}${w.tilt ? ` (DM-${w.tilt} to lift off)` : ""}.`
    : `${t.docking ? "Docking" : t.liftoff ? "Lift-off" : "Landing"}: ${t.check}${t.damage ? `; ${t.liftoff ? "a scraping lift-off" : "a hard landing"}, ${lost}` : t.docking && /failure/.test(t.check) ? "; a missed approach, half an hour lost" : ""}.`;
  let log = t.check ? [`${moved.date} ${checkLine}`, ...(ship.log ?? [])].slice(0, LOG_CAP) : ship.log;
  if (t.tcLog) log = [`${moved.date} ${t.tcLog}`, ...(log ?? [])].slice(0, LOG_CAP);
  // The law on arrival (trade/contraband.ts): checked, searched, and anything found seized for the court.
  if (t.law) log = [...t.law.log.map((l) => `${moved.date} ${l}`).reverse(), ...(log ?? [])].slice(0, LOG_CAP);
  // What a search finds waits for its end (the search's or customs' task, below); with neither, it is known now.
  const searching = !!t.law?.searchHours || !!t.customs;
  const found = t.law && (t.law.after?.length || t.law.court) ? { log: t.law.after ?? [], ...(t.law.court ? { court: t.law.court } : {}), ...(t.law.seize?.length ? { seize: t.law.seize } : {}) } : undefined;
  const now = found && !searching ? found : undefined;
  if (now) log = [...now.log.map((l) => `${moved.date} ${l}`).reverse(), ...(log ?? [])].slice(0, LOG_CAP);
  const hold = seized(ship.hold, now?.seize);
  const condition = t.damage ? Math.max(0, ship.condition - t.damage / SHIP.hullPoints) : ship.condition;
  // Lifting off leaves any tilt behind; a wild landing may leave her tilted, stuck, and the crew hurt (landing.ts).
  const { tilt: _tilt, stuck: _stuck, ...rest } = ship;
  const ground = t.to.mode === "landed" ? { ...(w?.tilt ? { tilt: w.tilt } : {}), ...(w?.stuck ? { stuck: true } : {}),
    ...(w?.hurtDice ? { hurt: { dice: w.hurtDice, how: `in the landing (${w.text})` } } : {}) } : {};
  let arrived: GameState = { ...moved, ship: { ...rest, ...ground, loc: t.to, cameIn: moved.date, condition, log, hold, ...(now?.court ? { court: now.court } : {}),
    ...(t.lawDue ? { lawDue: t.lawDue } : {}) } };
  // On the HUD, in place of the last action's: the landing's Pilot check, and the law's checks on arrival.
  arrived = withHud(arrived, [
    ...(t.check ? [checkLine] : []),
    ...(t.law?.log ?? []),
    ...(now?.log ?? []),
  ], true);
  const pending = found && searching ? { found } : {};
  if (t.law?.searchHours) arrived = addTask(arrived, { label: POLICE_SEARCH, hours: t.law.searchHours, ...pending });
  // Customs inspect the ship once it is in: the ship can't leave until they are done, and nothing comes off her (underInspection).
  // Their 1 + 1D hours seeded by the trip: both windows settle it (watchTrips), and an unseeded roll had them write
  // different times, the HUD and the hold on the ship flipping between them.
  return t.customs ? addTask(arrived, { label: CUSTOMS, hours: 1 + spanD(1, seededUnit(t.realStart / 1000)), ...(t.law?.searchHours ? {} : pending) }) : arrived;
}

/**
 * The law on arriving at a starport (contraband.ts lawArrives), rolled once she is in: its lines in the log and on the
 * HUD; what a search finds is known when it is over (the police search's task, or customs' already aboard), else at once.
 */
export function withArrivalLaw(g: GameState, law: NonNullable<Trip["law"]>): GameState {
  const customs = (g.ship.busy?.tasks ?? []).find((k) => k.label === CUSTOMS);
  const searching = !!law.searchHours || !!customs;
  const found = law.after?.length || law.court ? { log: law.after ?? [], ...(law.court ? { court: law.court } : {}), ...(law.seize?.length ? { seize: law.seize } : {}) } : undefined;
  const now = found && !searching ? found : undefined;
  const lines = [...law.log, ...(now?.log ?? [])];
  let out: GameState = { ...g, ship: { ...g.ship, hold: seized(g.ship.hold, now?.seize), ...(now?.court ? { court: now.court } : {}),
    log: loggedInOrder(g, ...lines) } };
  if (lines.length) out = withHud(out, lines);
  if (!found || !searching) return out;
  if (law.searchHours) return addTask(out, { label: POLICE_SEARCH, hours: law.searchHours, found });
  // Customs already aboard: what they find is known when they are done.
  const b = out.ship.busy!;
  return { ...out, ship: { ...out.ship, busy: { ...b, tasks: b.tasks.map((k) => (k === customs ? { ...k, found } : k)) } } };
}

/** A dangerous cargo in jump (patrons.ts): 1D hull points on 2D of 2, else 0; seeded by the jump's own seed. */
function jumpHazard(seed: number): number {
  const r = seededUnit(seed), d6 = () => 1 + Math.floor(r() * 6);
  return d6() + d6() === 2 ? d6() : 0;
}

/** A run of numbers from 0 to 1 from a seed: the same seed, the same run. */
function seededUnit(seed: number): () => number {
  let x = Math.floor(seed * 1_000_003) >>> 0;
  return () => { x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x6d2b79f5) >>> 0; return x / 4294967296; };
}

/** Asking round done (patrons.ts): the rumour heard (newest first, 12 kept) and the patron met. */
function heardAfter(ship: ShipState, done: readonly Task[]): Partial<ShipState> {
  const rumours = done.flatMap((k) => (k.heard?.rumour ? [k.heard.rumour] : []));
  // Each patron's id unique: takeJob finds the job by it, so two alike would take one job with the other's terms.
  const ids = new Set((ship.patrons ?? []).map((p) => p.id));
  const patrons = done.flatMap((k) => (k.heard?.patron ? [k.heard.patron] : [])).map((p) => {
    let id = p.id;
    for (let n = 2; ids.has(id); n++) id = `${p.id}#${n}`;
    ids.add(id);
    return id === p.id ? p : { ...p, id };
  });
  return { ...(rumours.length ? { rumours: [...rumours, ...(ship.rumours ?? [])].slice(0, 12) } : {}),
    ...(patrons.length ? { patrons: [...(ship.patrons ?? []), ...patrons] } : {}) };
}

/** Missions' tasks done (missionplay.ts): a sweep's search as it now stands (and a wreck to work), a fault of hers mended. */
function missionAfter(ship: ShipState, done: readonly Task[]): Partial<ShipState> {
  const sweeps = done.filter((k) => k.sweep), fixes = done.filter((k) => k.herFix);
  if (!sweeps.length && !fixes.length) return {};
  const patrons = (ship.patrons ?? []).map((p) => {
    let q = p;
    for (const k of sweeps) if (k.sweep!.job === p.id) q = { ...q, mission: { ...q.mission, rescue: k.sweep!.rescue } };
    for (const k of fixes) if (k.herFix!.job === p.id && q.mission.rescue) q = { ...q, mission: { ...q.mission, rescue: { ...q.mission.rescue, faults: (q.mission.rescue.faults ?? []).filter((f) => f.id !== k.herFix!.fault) } } };
    return q;
  });
  const event = !ship.event ? sweeps.find((k) => k.sweep!.event)?.sweep!.event : undefined;
  return { patrons, ...(event ? { event } : {}) };
}

/** A landing site search done (landing.ts): what it found, on the mark it was made round (if that is still the mark). */
function markAfter(mark: LandingMark | undefined, done: readonly Task[]): Partial<ShipState> {
  const s = [...done].reverse().find((k) => k.siteSearch)?.siteSearch;
  if (!mark || !s || mark.x !== s.x || mark.y !== s.y) return {};
  const { site: _s, none: _n, ...m } = mark;
  return { mark: { ...m, searches: (mark.searches ?? 0) + 1, ...(s.far ? { site: s.far } : { none: s.none ?? "no safe site" }) } };
}

/**
 * While a trip is under way: call `tick` a few times a second, and settle the
 * trip when it ends. Both windows run this; whichever gets there first writes
 * the settled state, and it is the same either way.
 */
export function watchTrips(get: () => GameState | null, tick: (g: GameState) => void): void {
  let lastIdleTick = 0;
  setInterval(() => {
    const g = get();
    if (!g || g.ship.pausedAt !== undefined) return;
    // Background work ended (prospecting for a field): whatever else is under way, idle or not.
    const bg = backgroundDone(g);
    if (bg) { writeGame(bg); return; }
    if (idle(g)) {
      // The idle clock: shown ticking once a second; kept (written) once a game hour has passed,
      // so pay days and the like come round. A state from before the clock ran gets it started.
      if (g.ship.idleSince === undefined || gameNow() - g.ship.idleSince > 3_600_000) { writeGame(g); return; }
      if (gameNow() - lastIdleTick > 1000) { lastIdleTick = gameNow(); tick(g); }
      return;
    }
    // Fast mode: anything put back to its own pace (an encounter stopping a fast-forward, a fight's end) is
    // fast-forwarded again, so nothing is ever waited for.
    const fast = fastAgain(g);
    if (fast) { writeGame(fast); return; }
    const done = settled(g);
    if (done) writeGame(done);
    else tick(g);
  }, 200);
}

/** In Fast mode, a trip, jump or tasks playing at their own pace, fast-forwarded; null if none, or something is
 * waiting on the captain (a fight, an encounter). Keeping station beside a ship is a day of holding: left as it is. */
function fastAgain(g: GameState): GameState | null {
  if (!readSettings().fastMode || g.ship.combat || g.ship.event) return null;
  // A wreck or prize the fight just left, not yet put on the sensors (pursuit.ts placeFinds stops us beside her).
  if ((g.ship.derelicts ?? []).some((d) => !d.place && d.at === g.at)) return null;
  const ff = fastForwarding(g), t = g.ship.trip, j = g.ship.jump, b = g.ship.busy;
  if (t && !ff.trip && progress(t) < 0.999 && !(t.escort && !t.escort.off1)) {
    const f = fastForwardTrip(t);
    if (f) return { ...g, ship: { ...g.ship, trip: f } };
  }
  if (j && !ff.jump && jumpProgress(j) < 0.999) {
    const p0 = jumpProgress(j), realMs = paceMs(15_000) / (1 - p0);
    if (realMs < j.realMs) return { ...g, ship: { ...g.ship, jump: { ...j, realMs, realStart: gameNow() - p0 * realMs } } };
  }
  if (b && !ff.busy && b.tasks.length) {
    const end = Math.max(...b.tasks.map((k) => k.startH + k.hours));
    if (end > busyHours(b) + 0.001) return fastForwardTo(g, end);
  }
  return null;
}

/** "001-1105 14:30" */
export function whenOf(g0: GameState): string {
  const g = now(g0);
  const h = Math.floor(g.hour), m = Math.floor((g.hour - h) * 60);
  return `${g.date} ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Set when a new game is started, so the other window reloads too. */
export const NEW_GAME_KEY = "traveller1.newGame";
/** When this window loaded: a new game started after it means this window's state is the old game's. */
const LOADED_AT = Date.now();

/**
 * Start a new game: the save, the crew, the ports' applicants and the ship's
 * design and name go; the settings and the universe stay. Both windows reload,
 * and the next start makes a new game at Regina with a newly rolled crew.
 */
export function newGame(): void {
  for (const k of SAVED_KEYS) {
    try { localStorage.removeItem(k); } catch { /* no storage */ }
  }
  try { localStorage.setItem(NEW_GAME_KEY, String(Date.now())); } catch { /* no storage */ }
}

/** What a saved-game file holds: the game itself, and the crew, applicants and ship design that go with it. */
const SAVED_KEYS = [KEY, "traveller1.crew.v3", "traveller1.applicants", "traveller1.ship"];
const SAVE_FORMAT = "travellerone-save";

/**
 * The game as a file's text, to save. Autosaving carries on as before. `home`: the whole galaxy's home sector
 * (universe.ts galaxyHome), whose worlds' keys have no sector in them, so a load elsewhere can make the galaxy round it.
 */
export function saveGameText(home?: string): string {
  const data: Record<string, string> = {};
  for (const k of SAVED_KEYS) {
    const v = localStorage.getItem(k);
    if (v !== null) data[k] = v;
  }
  return JSON.stringify({ format: SAVE_FORMAT, version: 1, savedAt: new Date().toISOString(), ...(home ? { home } : {}), data }, null, 1);
}

/** The whole galaxy's home sector a saved game's text was saved in (saveGameText), where it says. */
export function savedHome(text: string): string | undefined {
  try { const h = (JSON.parse(text) as { home?: unknown }).home; return typeof h === "string" ? h : undefined; } catch { return undefined; }
}

/**
 * Load a saved game's text in place of the game being played (which is lost
 * unless it was saved), and have both windows reload into it. From then on it
 * autosaves as usual. Throws, saying why, if the text is not a saved game.
 */
export function loadGameText(text: string): void {
  let s: { format?: string; data?: Record<string, string> };
  try { s = JSON.parse(text); } catch { throw new Error("That file is not a saved game."); }
  if (s.format !== SAVE_FORMAT || !s.data || typeof s.data[KEY] !== "string") throw new Error("That file is not a TravellerOne saved game.");
  for (const k of SAVED_KEYS) {
    try {
      const v = s.data[k];
      if (typeof v === "string") localStorage.setItem(k, v);
      else localStorage.removeItem(k);
    } catch { /* no storage */ }
  }
  try { localStorage.setItem(NEW_GAME_KEY, String(Date.now())); } catch { /* no storage */ }
}

/**
 * A sector the saved game needs and the galaxy hasn't got (where the ship is, where her jump comes out, where her plot
 * goes): its abbreviation, or null. Its fetch failed (offline, or travellermap.com down), so the game waits: started,
 * startState's rechart would put her round some other world and save it.
 */
export function sectorMissing(u: Universe, text: string | null): string | null {
  if (!u.galaxy || !text) return null;
  let g: GameState;
  try { g = JSON.parse(text) as GameState; } catch { return null; }
  for (const k of [g.at, g.ship?.jump?.arrival.at, g.ship?.plot?.to]) {
    const m = typeof k === "string" ? /^(\S+) \d{4}$/.exec(k) : null;
    if (m && !u.galaxy.sectors.some((s) => s.abbr === m[1])) return m[1]!;
  }
  return null;
}

/**
 * The saved state, or a new game at the sector's most populous Rich capital with a class A port (a subsector, domain
 * or sector capital by its published remarks: Cp, Cx, Cs; Rich by its remarks or its trade codes): Regina, in the
 * Spinward Marches. Without one, its most populous class A port; else its most populous world. Population is the
 * profile's digit, then the PBG's multiplier.
 */
export function startState(u: Universe): GameState {
  const read = readGame();
  // Somewhere no longer on the charts (a sector replaced, or put back): in orbit round the nearest world, never a new game.
  const recharted = read ? rechart(u, read) : null;
  if (recharted) writeGame(recharted);
  const saved = recharted ?? read;
  if (saved && u.byHex.has(saved.at)) {
    // Docked at a highport the world turns out not to have (they were rolled afresh, 20 November 2026): down at its port.
    // Docked at a naval or scout base (bases.ts) is not the highport, and stays; at a base the world turns out not to
    // have (its sector fetched again with the published base letters), in orbit round the world instead.
    const w = u.byHex.get(saved.at)!;
    const high = starportOf(w.uwp, w.seed).highport, bases = new Set(basesAt(w).map((b) => b.kind as string));
    if (!high || saved.ship.loc.mode === "docked" || saved.ship.trip?.to.mode === "docked") {
      const off = (l: Location): Location => l.mode !== "docked" ? l
        : l.body === "naval" || l.body === "scout" ? (bases.has(l.body) ? l : { mode: "orbit", body: "main" })
        : high ? l : { mode: "landed", body: "main" };
      const ship = { ...saved.ship, loc: off(saved.ship.loc), ...(saved.ship.trip ? { trip: { ...saved.ship.trip, to: off(saved.ship.trip.to) } } : {}) };
      if (ship.loc !== saved.ship.loc || ship.trip?.to !== saved.ship.trip?.to) { const g = { ...saved, ship }; writeGame(g); return g; }
    }
    return saved;
  }
  const start = defaultStart(u);
  return beginGame({ at: start.at, date: u.date, loc: startLoc(start), credits: freshShip().credits });
}

/** Where a new game starts unless the player picks somewhere else: the home sector's richest capital with a class A port. */
export function defaultStart(u: Universe): World {
  const people = (w: World) => w.profile.population * 10 + w.pbg.multiplier;
  const most = (ws: readonly World[]) => ws.reduce<World | undefined>((a, w) => (!a || people(w) > people(a) ? w : a), undefined);
  // In the whole galaxy, in the home sector (the one picked).
  const home = u.worlds.filter((w) => inHomeSector(u, w));
  const portA = home.filter((w) => w.profile.starport === "A");
  const richCapital = (w: World) => {
    const r = remarksOf(u, w);
    return r.some((x) => x === "Cp" || x === "Cx" || x === "Cs") && (r.includes("Ri") || w.trade.some((t) => t.code === "Ri"));
  };
  return most(portA.filter(richCapital)) ?? most(portA) ?? most(home)!;
}

/** A new game starts docked at the highport where there is one, else in orbit round the main world. */
export const startLoc = (w: World): Location =>
  starportOf(w.uwp, w.seed).highport ? { mode: "docked", body: "highport" } : { mode: "orbit", body: "main" };

/**
 * A new game, as the new-game setup chose it (terminal/newgame.ts newGameSetup; the user's, 28 November 2026): where and when,
 * where in the system, and the money in the account. The crew are rolled afresh (a new crew seed), and the ship is
 * whatever ship.ts has been told. Written, and returned.
 */
export function beginGame(o: { at: string; date: string; loc: Location; credits: number }): GameState {
  // The crew are paid four weeks after the game begins, and every four weeks after.
  const fresh = { ...freshShip(o.loc), credits: o.credits };
  // The account's record starts with the game, so Admin's graph covers all of it.
  const state = { at: o.at, date: o.date, hour: 0, ship: { ...fresh, payDue: addDays(o.date, 28), mortgageDue: addDays(o.date, 28), maintDue: addDays(o.date, 28), lastOverhaul: o.date,
    ledger: [{ h: dayFromEpoch(dateOrEpoch(o.date)) * 24, date: o.date, hour: 0, credits: fresh.credits }] } };
  writeGame(state);
  return state;
}

/** Where the game is saved: a new one has none yet (the bridge waits for the terminal's setup). */
export const GAME_KEY = KEY;

/**
 * The ship somewhere the charts no longer have (a sector replaced by a PlanetHex file of the player's own,
 * universe.ts replaceSector, or travellermap.com's put back): in orbit round the nearest world, the user's rule of 25
 * November 2026. Her world gone, the nearest to her hex by jump distance; only the place in her system gone (the
 * hex has another system now), her own world. A jump under way whose destination has gone comes out at the nearest
 * world to it; a plot to somewhere gone is dropped. Logged, and on the HUD. Null if everything is where it was.
 */
function rechart(u: Universe, g: GameState): GameState | null {
  const hexOf = (key: string) => {
    const m = /^(\S+) (\d{4})$/.exec(key), local = parseSectorHex(m ? m[2]! : key);
    if (!local || !m) return local;
    const gs = u.galaxy?.sectors.find((s) => s.abbr === m[1]);
    return gs ? { col: local.col + gs.dx, row: local.row + gs.dy } : null;
  };
  const nearest = (key: string): World | undefined => {
    const h = hexOf(key);
    if (!h) return u.worlds.find((w) => inHomeSector(u, w)) ?? u.worlds[0];
    return u.worlds.reduce<World | undefined>((a, w) => (!a || hexDistance(h, w.hex) < hexDistance(h, a.hex) ? w : a), undefined);
  };
  const lines: string[] = [];
  let at = g.at, ship = g.ship;
  const orbit: Location = { mode: "orbit", body: "main" };
  if (!u.byHex.has(at)) {
    const w = nearest(at);
    if (!w) return null;
    lines.push(`The charts have changed: ${at} isn't on them now. The ship is in orbit round ${w.name}, the nearest world.`);
    at = w.at;
    const { trip: _t, ...rest } = ship;
    ship = { ...rest, loc: orbit };
  } else if (!ship.jump) {
    const w = u.byHex.get(at)!, { system, names } = systemOfWorld(u, w, g.date, g.hour), bodies = bodiesFor(system, names, w);
    // Docked is seen to below, as before: a highport gone puts her down at the port, a base gone in orbit.
    const there = (l: Location) => l.mode === "docked" || !!bodyByKey(bodies, l.body);
    const t = ship.trip;
    if (!there(ship.loc) || (t && (!there(t.to) || !there(t.from)))) {
      lines.push(`The charts have changed: where the ship was at ${w.name} isn't on them now. She is in orbit round ${w.name}.`);
      const { trip: _t, ...rest } = ship;
      ship = { ...rest, loc: orbit };
    }
  }
  const j = ship.jump;
  if (j && !u.byHex.has(j.arrival.at)) {
    const w = nearest(j.arrival.at);
    if (w) {
      lines.push(`The charts have changed: ${j.arrival.at}, where the jump was going, isn't on them now. She comes out at ${w.name}, the nearest world.`);
      ship = { ...ship, jump: { ...j, arrival: { ...j.arrival, at: w.at, loc: { mode: "clear", body: "main" } } } };
    }
  }
  if (ship.plot && !u.byHex.has(ship.plot.to)) {
    const { plot: _p, ...rest } = ship;
    ship = rest;
  }
  if (at === g.at && ship === g.ship) return null;
  const log = loggedOn({ ...g, ship }, logDate(g), ...lines);
  return withHud({ ...g, at, ship: { ...ship, log } }, lines);
}

/** One console's indicator: how full its LED bar is, and what it means. */
export interface Indicator {
  value: number;
  text: string;
  /** The bar in parts, bottom up, each with its own colour (fuel: refined, then unrefined). */
  parts?: { value: number; colour: "level" | string }[];
}

/** In a fight, the bars read the fight's own damage: hull, guns, critical hits, fuel and cargo lost. */
function combatIndicator(station: string, g: GameState): Indicator | null {
  const c = g.ship.combat;
  if (!c) return null;
  const me = c.ships.player, them = c.ships.pirate;
  const crits = Object.entries(me.crits).filter(([, v]) => (v ?? 0) > 0) as [string, number][];
  switch (station) {
    case "piloting":
      return { value: me.hull / me.hullMax, text: `Hull ${me.hull} of ${me.hullMax}${(me.crits.mdrive ?? 0) > 0 ? ", drive hit" : ""}` };
    case "gunnery": {
      const worth = (m: (typeof me.mounts)[number]) => (m.state === "ok" ? 1 : m.state === "damaged" ? 0.5 : 0);
      const armed = me.mounts.filter((m) => m.groups.some((x) => !x.sand));
      const value = armed.length ? armed.reduce((t, m) => t + worth(m), 0) / armed.length : 0;
      const range = c.range === "veryLong" ? "Very Long" : c.range[0]!.toUpperCase() + c.range.slice(1);
      return { value, text: c.outcome ? "Fight over" : `Red alert: ${them.name} at ${range} range` };
    }
    case "engineering": {
      const worst = crits.reduce((t, [, v]) => t + v, 0);
      return { value: 1 - worst / 8, text: crits.length ? `${crits.length} critical hit${crits.length === 1 ? "" : "s"}, Severity ${worst} in all` : "No critical hits" };
    }
    case "astrogation": {
      const left = g.ship.fuel * (1 - me.fuelLost);
      return { value: left / SHIP.fuelCapacity, text: `Fuel ${Math.round(left)} of ${SHIP.fuelCapacity} t${me.fuelLost > 0 ? `, ${Math.round(me.fuelLost * 100)}% lost` : ""}` };
    }
    case "comms": {
      const tons = (g.ship.hold.reduce((t, l) => t + l.tons, 0) + g.ship.spares) * (1 - me.cargoLost);
      return { value: tons / SHIP.cargoCapacity, text: `Cargo ${Math.round(tons)} of ${SHIP.cargoCapacity} t${me.cargoLost > 0 ? `, ${Math.round(me.cargoLost * 100)}% lost` : ""}` };
    }
    default:
      return null;
  }
}

/**
 * The stations busy with something now, whose crew have no time to chat (the bridge's crew turning to talk, the
 * user's, 29 November 2026): in a fight, all of them; under way, Piloting; a jump being plotted, Astrogation; repairs,
 * refuelling, refining or a jump, Engineering; a scan or a search for a landing site, Sensors; a deal, passengers or
 * freight, or asking round, Broker; customs or the police aboard, Admin.
 */
export function busyStations(g: GameState): Set<import("./stations").StationId> {
  const s = g.ship;
  if (s.combat) return new Set(["astrogation", "piloting", "comms", "gunnery", "engineering", "office"]);
  const busy = new Set<import("./stations").StationId>();
  if (s.trip || s.chase) busy.add("piloting");
  if (s.jump) busy.add("engineering");
  for (const t of s.busy?.tasks ?? []) {
    if (t.plot) busy.add("astrogation");
    if (t.layer) busy.add("piloting");
    if (t.repairing || t.fixFault || t.fixFaults || t.condition !== undefined || t.fuel || t.layer || t.unstick || t.label === WAIT_REFINING) busy.add("engineering");
    if (t.scan || t.siteSearch) busy.add("gunnery");
    if (t.heard || /^(Buying|Selling|Boarding|Loading) /.test(t.label)) busy.add("comms");
    if (t.label === CUSTOMS || t.label === POLICE_SEARCH) busy.add("office");
  }
  return busy;
}

export function indicatorFor(station: string, g: GameState): Indicator {
  const fight = combatIndicator(station, g);
  if (fight) return fight;
  const s = g.ship;
  switch (station) {
    case "astrogation":
    {
      // Refined at the bottom, unrefined (burnt first) above it in orange.
      const raw = Math.min(s.fuel, s.unrefined ?? 0);
      return { value: s.fuel / SHIP.fuelCapacity, text: `Fuel ${Math.round(s.fuel)} of ${SHIP.fuelCapacity} t${raw > 0.5 ? `, ${Math.round(raw)} t unrefined` : ""}`,
        parts: [{ value: (s.fuel - raw) / SHIP.fuelCapacity, colour: "level" }, { value: raw / SHIP.fuelCapacity, colour: "#ff8a1a" }] };
    }
    case "comms":
    {
      const tons = s.hold.reduce((t, l) => t + l.tons, 0) + s.spares;
      return { value: tons / SHIP.cargoCapacity, text: `Cargo ${tons} of ${SHIP.cargoCapacity} t` };
    }
    case "engineering": {
      // Maintenance: full when paid up and nothing broken; down a quarter for each period skipped or fault.
      const days = dayOfDate(s.maintDue) - dayOfDate(g.date);
      const skipped = days > 0 ? 0 : Math.floor(-days / 28) + 1;
      const faults = s.faults?.length ?? 0;
      return { value: 1 - 0.25 * (skipped + faults), text: faults ? `${faults} fault${faults === 1 ? "" : "s"}` : skipped ? `Maintenance ${skipped} period${skipped === 1 ? "" : "s"} skipped` : "Maintenance up to date" };
    }
    case "piloting":
      return { value: s.condition, text: `Hull ${Math.round(s.condition * 100)}%` };
    case "gunnery":
      return SHIP.armed
        ? { value: s.faults?.some((f) => f.kind === "weapon") ? 0.5 : 1, text: s.faults?.some((f) => f.kind === "weapon") ? "A weapon is faulty" : "Weapons ready" }
        : { value: 0, text: "No weapons" };
    case "office":
      // Funds: a full bar at Cr200,000 or more in the account.
      return { value: s.credits / 200_000, text: `Credits Cr${s.credits.toLocaleString()}` };
    default:
      return { value: 0, text: "" };
  }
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
    const p0 = jumpProgress(j);
    if (p0 >= 0.999 || jumpRemainingMs(j) < paceMs(15000) + 1000) return null;
    const realMs = paceMs(15000) / (1 - p0);
    return { ...g, ship: { ...g.ship, jump: { ...j, realMs, realStart: gameNow() - p0 * realMs } } };
  }
  if (t) {
    const ff = fastForwardTrip(t);
    return ff ? { ...g, ship: { ...g.ship, trip: ff } } : null;
  }
  const soonest = g.ship.busy ? tasksLeft(g.ship.busy)[0] : undefined;
  if (soonest) return fastForwardTo(g, soonest.end);
  if (refiningHours(now(g)) > 0) {
    const waiting = waitForRefining(g);
    const task = waiting.ship.busy?.tasks.find((k) => k.label === WAIT_REFINING);
    return task ? fastForwardTo(waiting, task.startH + task.hours) : waiting;
  }
  return null;
}

/** What the ship is busy with, soonest done first: "refuelling (1:20 to go), dealing (0:40)". */
export function busyText(g: GameState): string {
  const b = g.ship.busy;
  if (!b) return "";
  // A fast-forward's hidden clock for background work (Task.waiting) is nothing the crew are doing.
  return tasksLeft(b).filter((t) => !t.waiting).map((t) => `${t.label.toLowerCase()} (${travelLabel(t.left)} to go)`).join(", ");
}
