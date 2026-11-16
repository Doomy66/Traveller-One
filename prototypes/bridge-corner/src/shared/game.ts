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
 * Where in the system the ship is: in orbit at the main world, or out past
 * every jump shadow where it can jump. A jump arrives at the jump point.
 */
export type Place = "orbit" | "jumpPoint";

/** The ship's running figures. */
export interface ShipState {
  place: Place;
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

function freshShip(): ShipState {
  return {
    place: "orbit",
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
    const ship = { ...fresh, ...(s.ship ?? {}), power: { ...fresh.power, ...(s.ship?.power ?? {}) } };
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

/** "001-1105 14:30" */
export function whenOf(g: GameState): string {
  const h = Math.floor(g.hour), m = Math.floor((g.hour - h) * 60);
  return `${g.date} ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** The saved state, or a new game at Regina (else the first class A port). */
export function startState(u: Universe): GameState {
  const saved = readGame();
  if (saved && u.byHex.has(saved.at)) return saved;
  const start = u.byHex.get("1910") ?? u.worlds.find((w) => w.profile.starport === "A") ?? u.worlds[0]!;
  const state = { at: start.at, date: u.date, hour: 0, ship: freshShip() };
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
    default:
      return { value: 0, text: "" };
  }
}
