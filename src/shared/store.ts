/**
 * The game in storage: read, written (both windows hear of it), and as a save file.
 */
import type { Location } from "./travel";
import type { ShipState } from "./shipstate";
import { SHIP } from "./ship";
import type { GameState } from "./game";
import { NEW_GAME_KEY, GAME_KEY, SAVED_KEYS } from "./keys";
import { setPaused, clockUp } from "./gameclock";
import { broughtUpToDate, textUpToDate } from "./oldsaves";
import { tenths } from "./trade/cargo";
import { syncPause } from "./clock";
import { setExperts } from "./skills";
import { expertsRunning } from "./expert";
import { stopFastForward } from "./fastforward";
import type { CrewMember } from "./crew";
import { withBooks, withLedger } from "./books";
import { writtenWith } from "./crewstore";
import { LOG_KEEP, archiveLog } from "./logarchive";

export function freshShip(loc: Location = { mode: "orbit", body: "main" }, fuel = SHIP.fuelCapacity): ShipState {
  return {
    loc,
    credits: 100_000,
    payDue: "",
    mortgageDue: "",
    crewSeed: Math.floor(Math.random() * 2 ** 31),
    fuel,
    hold: [],
    condition: 1,
    maintDue: "",
    lastOverhaul: "",
    spares: 0,
  };
}

/** Whether the save in storage has been brought up to date (oldsaves.ts) since this window started. */
let upToDate = false;

/** An old save's conversions put back in storage, so they are made once; not over a new game just started (writeGame). */
function keepConverted(g: GameState): boolean {
  try {
    if (Number(localStorage.getItem(NEW_GAME_KEY) ?? 0) > LOADED_AT) return false;
    localStorage.setItem(GAME_KEY, JSON.stringify(g));
    return true;
  } catch { return false; }
}

export function readGame(): GameState | null {
  try {
    const raw = localStorage.getItem(GAME_KEY);
    if (!raw) return null;
    let s = JSON.parse(raw) as GameState;
    if (typeof s.at !== "string" || typeof s.date !== "string") return null;
    if (!upToDate) {
      const now = broughtUpToDate(s);
      upToDate = now ? keepConverted(now) : true;
      s = now ?? s;
    }
    const ship: ShipState = { ...freshShip(), ...s.ship };
    // A lot's tons a float's crumb off a tenth (the pirates' take before tenths), and the spares.
    ship.hold = ship.hold.map((l) => (l.tons === tenths(l.tons) ? l : { ...l, tons: tenths(l.tons) }));
    ship.spares = tenths(ship.spares);
    syncPause(ship.pausedAt);
    const read: GameState = { at: s.at, date: s.date, hour: typeof s.hour === "number" ? s.hour : 0, ship };
    // The Expert software running, for every check (skills.ts handOf).
    setExperts(expertsRunning(read));
    return read;
  } catch {
    return null;
  }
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

/**
 * Save the game, and the crew's record with it where that changed too (`changed`), both before anyone is told
 * (crewstore.ts writtenWith).
 */
export function writeGame(state00: GameState, changed?: readonly CrewMember[]): void {
  // A new game was started after this window loaded: it is about to reload, and must not write the old game back.
  try { if (Number(localStorage.getItem(NEW_GAME_KEY) ?? 0) > LOADED_AT) return; } catch { /* no storage */ }
  const state0 = holdForEvent(state00);
  syncPause(state0.ship.pausedAt);
  setExperts(expertsRunning(state0));
  const state = archived(withBooks(withLedger(clockUp(state0))));
  writtenWith(state.ship.crewSeed, changed, () => localStorage.setItem(GAME_KEY, JSON.stringify(state)));
  for (const f of listeners) f(state);
}

/** The log's newest LOG_KEEP entries kept in the save; the rest to the archive (logarchive.ts), numbered on from those before. */
function archived(g: GameState): GameState {
  const log = g.ship.log;
  if (!log || log.length <= LOG_KEEP) return g;
  const from = g.ship.logArchived ?? 0, extra = log.slice(LOG_KEEP).reverse();
  archiveLog(g.ship.crewSeed, from, extra);
  return { ...g, ship: { ...g.ship, log: log.slice(0, LOG_KEEP), logArchived: from + extra.length } };
}

const listeners = new Set<(s: GameState) => void>();

/** Called when either window changes the state. */
export function onGame(f: (s: GameState) => void): void {
  listeners.add(f);
  if (listeners.size === 1) {
    window.addEventListener("storage", (e) => {
      if (e.key !== GAME_KEY) return;
      const s = readGame();
      if (s) for (const g of listeners) g(s);
    });
  }
}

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

const SAVE_FORMAT = "travellerone-save";

/** Raised when a saved game changes so that an earlier TravellerOne would misread it: one from a later version isn't loaded. */
const SAVE_VERSION = 1;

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
  return JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: new Date().toISOString(), ...(home ? { home } : {}), data }, null, 1);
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
  let s: { format?: string; version?: number; data?: Record<string, string> };
  try { s = JSON.parse(text); } catch { throw new Error("That file is not a saved game."); }
  if (s.format !== SAVE_FORMAT || !s.data || typeof s.data[GAME_KEY] !== "string") throw new Error("That file is not a TravellerOne saved game.");
  if ((s.version ?? 1) > SAVE_VERSION) throw new Error("That game was saved by a newer TravellerOne than this one.");
  for (const k of SAVED_KEYS) {
    try {
      const v = k === GAME_KEY ? textUpToDate(s.data[k]!) : s.data[k];
      if (typeof v === "string") localStorage.setItem(k, v);
      else localStorage.removeItem(k);
    } catch { /* no storage */ }
  }
  try { localStorage.setItem(NEW_GAME_KEY, String(Date.now())); } catch { /* no storage */ }
}
