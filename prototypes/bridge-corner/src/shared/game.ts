/**
 * Where the ship is and when it is: the little game state the prototype has.
 * Kept in localStorage so both windows (bridge and terminal) see the same
 * thing, and a change in one shows up in the other through the storage event.
 *
 * The date is PlanetHex's imperial date, the one its systems are laid out
 * for; the hour is the game's own, so bodies move as the hours pass.
 */
import { formatImperialDate, parseImperialDate, DAYS_IN_YEAR } from "@planethex/traveller";
import type { Universe } from "./universe";
import { SHIP } from "./ship";
import { progress, type Location, type Trip } from "./travel";
import { starportOf } from "./starport";
import { readSettings } from "./settings";
import { dice } from "./rules";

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
  arrival: { at: string; loc: Location; outcome: string; summary: string; checks: string[] };
  hours: number;
  /** When it plays from and for how long; a fast-forward moves these. */
  realStart: number;
  realMs: number;
  /** When it really began, for the animation's own clock, which a fast-forward does not move. */
  began: number;
  style: number;
  seed: number;
}

/** A jump set out on now: a week (148 hours plus up to a day, as the rules have it). */
export function startJump(to: string, arrival: Jump["arrival"], hours = 148 + dice(6)): Jump {
  const now0 = Date.now();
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

/** Real milliseconds left until the ship emerges. */
export function jumpRemainingMs(j: Jump, at = Date.now()): number {
  return Math.max(0, j.realStart + j.realMs - at);
}

export function jumpProgress(j: Jump, at = Date.now()): number {
  return Math.max(0, Math.min(1, (at - j.realStart) / j.realMs));
}

/** The ship's running figures. */
export interface ShipState {
  /** Where it is in the system: docked, landed, in orbit or clear of the shadows, at which body. */
  loc: Location;
  /** A manoeuvre under way, if there is one; loc is where it set out from. */
  trip?: Trip;
  /** In jump space, if it is; `at` is still the system it left until it emerges. */
  jump?: Jump;
  /** The jump the astrogator has plotted, and whether the plot is good. */
  plot?: { to: string; target: string; ok: boolean; check: string };
  /** How the last jump went, shown on emerging. */
  lastJump?: { outcome: string; summary: string; checks: string[] };
  /** Credits in the ship's account. */
  credits: number;
  /** Each crew member's holding in the ship from their pooled benefits (funds.ts), by member. */
  pooled?: Record<string, { units: number; paidIn: number; shares: number }>;
  /** The ship's own units of the pot (funds.ts): what the account held when pooling began. */
  fundUnits?: number;
  /** The next pay day (imperial date): salaries fall due every four weeks (payroll.ts). */
  payDue: string;
  /** The seed the crew were rolled from (Char-Gen), so they are always the same people. */
  crewSeed: number;
  /** Tons of fuel in the tanks. */
  fuel: number;
  /** Tons of cargo aboard. */
  cargo: number;
  /** 0 to 1: how much of the ship is undamaged. */
  condition: number;
  /** Power allocation by system, percent, set at Engineering. */
  power: Record<PowerSystem, number>;
}

export type PowerSystem = "plant" | "manoeuvre" | "jump" | "sensors" | "life";

export const POWER_SYSTEMS: { id: PowerSystem; label: string }[] = [
  { id: "plant", label: "Power plant" },
  { id: "manoeuvre", label: "Manoeuvre drive" },
  { id: "jump", label: "Jump drive" },
  { id: "sensors", label: "Sensors" },
  { id: "life", label: "Life support" },
];

const KEY = "traveller1.game";

function freshShip(loc: Location = { mode: "orbit", body: "main" }): ShipState {
  return {
    loc,
    credits: 100_000,
    payDue: "",
    crewSeed: Math.floor(Math.random() * 2 ** 31),
    fuel: SHIP.fuelCapacity,
    cargo: 18,
    condition: 1,
    power: { plant: 82, manoeuvre: 35, jump: 5, sensors: 60, life: 90 },
  };
}

export function readGame(): GameState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<GameState>;
    if (typeof s.at !== "string" || typeof s.date !== "string") return null;
    const fresh = freshShip();
    const held = (s.ship ?? {}) as Partial<ShipState> & { place?: string };
    const ship: ShipState = { ...fresh, ...held, power: { ...fresh.power, ...(held.power ?? {}) } };
    // Saves from before the crew were paid: the first pay day four weeks on.
    if (typeof held.payDue !== "string" || !held.payDue) ship.payDue = addDays(s.date, 28);
    // Saves from before the crew came from Char-Gen.
    if (typeof held.crewSeed !== "number") ship.crewSeed = 1105;
    // Saves from before locations had only "orbit" or "jumpPoint".
    if (!held.loc) ship.loc = held.place === "jumpPoint" ? { mode: "clear", body: "main" } : { mode: "orbit", body: "main" };
    delete (ship as { place?: string }).place;
    return { at: s.at, date: s.date, hour: typeof s.hour === "number" ? s.hour : 0, ship };
  } catch {
    return null;
  }
}

export function writeGame(state: GameState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // No storage: the state lives only in this window.
  }
  for (const f of listeners) f(state);
}

const listeners = new Set<(s: GameState) => void>();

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

/** The date some days later. */
export function addDays(date: string, days: number): string {
  const d = parseImperialDate(date) ?? { day: 1, year: 1105 };
  let day = d.day + days, year = d.year;
  while (day > DAYS_IN_YEAR) { day -= DAYS_IN_YEAR; year++; }
  return formatImperialDate({ day, year });
}

/** The state some hours later. */
export function later(g: GameState, hours: number): GameState {
  const total = g.hour + hours;
  const days = Math.floor(total / 24);
  return { ...g, date: addDays(g.date, days), hour: total - days * 24 };
}

/** The state as it is now: part-way through a trip, the clock has moved on part-way. */
export function now(g: GameState): GameState {
  const t = g.ship.trip, j = g.ship.jump;
  return t ? later(g, t.hours * progress(t)) : j ? later(g, j.hours * jumpProgress(j)) : g;
}

/** A trip that has finished playing, settled: the ship at its destination and the clock moved on. */
export function settled(g: GameState): GameState | null {
  const j = g.ship.jump;
  if (j) {
    if (jumpProgress(j) < 1) return null;
    // Out of jump space, wherever the rolls put the ship.
    const { jump: _done, ...ship } = g.ship;
    const a = j.arrival;
    return {
      ...later(g, j.hours), at: a.at,
      ship: { ...ship, loc: a.loc, lastJump: { outcome: a.outcome, summary: a.summary, checks: a.checks } },
    };
  }
  const t = g.ship.trip;
  if (!t || progress(t) < 1) return null;
  const { trip: _done, ...ship } = g.ship;
  return { ...later(g, t.hours), ship: { ...ship, loc: t.to } };
}

/**
 * While a trip is under way: call `tick` a few times a second, and settle the
 * trip when it ends. Both windows run this; whichever gets there first writes
 * the settled state, and it is the same either way.
 */
export function watchTrips(get: () => GameState | null, tick: (g: GameState) => void): void {
  setInterval(() => {
    const g = get();
    if (!g?.ship.trip && !g?.ship.jump) return;
    const done = settled(g);
    if (done) writeGame(done);
    else tick(g);
  }, 200);
}

/** "001-1105 14:30" */
export function whenOf(g0: GameState): string {
  const g = now(g0);
  const h = Math.floor(g.hour), m = Math.floor((g.hour - h) * 60);
  return `${g.date} ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** The saved state, or a new game at Regina (else the first class A port). */
export function startState(u: Universe): GameState {
  const saved = readGame();
  if (saved && u.byHex.has(saved.at)) return saved;
  const start = u.byHex.get("1910") ?? u.worlds.find((w) => w.profile.starport === "A") ?? u.worlds[0]!;
  // A new game starts docked at the highport where there is one.
  const loc: Location = starportOf(start.uwp, start.seed).highport ? { mode: "docked", body: "highport" } : { mode: "orbit", body: "main" };
  // The crew are paid four weeks after the game begins, and every four weeks after.
  const state = { at: start.at, date: u.date, hour: 0, ship: { ...freshShip(loc), payDue: addDays(u.date, 28) } };
  writeGame(state);
  return state;
}

/** One console's indicator: how full its LED bar is, and what it means. */
export interface Indicator {
  value: number;
  text: string;
}

export function indicatorFor(station: string, g: GameState): Indicator {
  const s = g.ship;
  switch (station) {
    case "astrogation":
      return { value: s.fuel / SHIP.fuelCapacity, text: `Fuel ${Math.round(s.fuel)} of ${SHIP.fuelCapacity} t` };
    case "comms":
      return { value: s.cargo / SHIP.cargoCapacity, text: `Cargo ${s.cargo} of ${SHIP.cargoCapacity} t` };
    case "engineering":
      return { value: s.condition, text: `Undamaged ${Math.round(s.condition * 100)}%` };
    case "piloting":
      return { value: s.power.manoeuvre / 100, text: `Manoeuvre drive power ${s.power.manoeuvre}%` };
    case "gunnery":
      return { value: s.power.sensors / 100, text: `Sensor power ${s.power.sensors}%` };
    case "office":
      // Funds: a full bar at Cr200,000 or more in the account.
      return { value: s.credits / 200_000, text: `Credits Cr${s.credits.toLocaleString()}` };
    default:
      return { value: 0, text: "" };
  }
}
