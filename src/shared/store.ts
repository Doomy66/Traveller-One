/**
 * The game in storage: read, written (both windows hear of it), and as a save file.
 */
import type { Location } from "./travel";
import type { ShipState } from "./shipstate";
import { SHIP } from "./ship";
import type { GameState } from "./game";
import { ALIVE_KEY, CREW_KEY, NEW_GAME_KEY, GAME_KEY, SAVED_KEYS } from "./keys";
import { setPaused, clockUp, dropHeld } from "./gameclock";
import { broughtUpToDate, textUpToDate } from "./oldsaves";
import { tenths } from "./trade/cargo";
import { syncPause } from "./clock";
import { setExperts } from "./skills";
import { expertsRunning } from "./expert";
import { stopFastForward } from "./fastforward";
import type { CrewMember } from "./crew";
import { withBooks, withLedger } from "./books";
import { unsavedCrewText, writtenWith } from "./crewstore";
import { LOG_KEEP, archiveLog } from "./logarchive";
import { readSettings, writeSettings } from "./settings";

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

/** Shut for longer than this, ms, the game was closed: a hidden window's timers run only once a minute. */
const SHUT_MS = 90_000;
/**
 * The clock stands still while the game is shut (the user's, 26 December 2026: it ran on by all the time since). Each window
 * calls this as it starts, before it reads the game: what was under way when the last of them closed goes on from there.
 */
export function keepTime(): void {
  const beat = () => { try { localStorage.setItem(ALIVE_KEY, String(Date.now())); } catch { /* no storage */ } };
  let last = 0;
  try { last = Number(localStorage.getItem(ALIVE_KEY)) || 0; } catch { /* no storage */ }
  const g = last && Date.now() - last > SHUT_MS ? readGame() : null;
  if (g && g.ship.pausedAt === undefined) {
    const on = setPaused({ ...g, ship: { ...g.ship, pausedAt: Math.max(last, g.ship.idleSince ?? 0) } }, false);
    if (on.ship.pausedAt === undefined) keepConverted(on);
  }
  beat();
  setInterval(beat, 10_000);
  window.addEventListener("pagehide", beat);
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
  const state0 = holdForEvent(dropHeld(state00));
  syncPause(state0.ship.pausedAt);
  setExperts(expertsRunning(state0));
  const state = archived(withBooks(withLedger(clockUp(state0))));
  const text = JSON.stringify(state);
  unsavedGame = writtenWith(state.ship.crewSeed, changed, () => localStorage.setItem(GAME_KEY, text)) ? undefined : text;
  for (const f of listeners) f(state);
}

/** The game as last played, where there was no room to save it: this window's only. */
let unsavedGame: string | undefined;
/** Whether the last change couldn't be saved: closing the game now loses it. */
export const gameUnsaved = (): boolean => unsavedGame !== undefined;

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

/**
 * A game's text from a file as it stood when it was saved: one saved with the clock running has its trip, work or idle
 * hour stamped in real time, and would run on by all the days since.
 */
function asSaved(text: string, savedAt: string | undefined): string {
  const at = Date.parse(savedAt ?? ""), g = JSON.parse(text) as GameState;
  if (!Number.isFinite(at) || !g.ship || g.ship.pausedAt !== undefined) return text;
  return JSON.stringify(setPaused({ ...g, ship: { ...g.ship, pausedAt: at } }, false));
}

const SAVE_FORMAT = "travellerone-save";

/** Raised when a saved game changes so that an earlier TravellerOne would misread it: one from a later version isn't loaded. */
const SAVE_VERSION = 1;

/**
 * The game as a file's text, to save, as this window has it even where the autosave had no room. `log`: the ship's log
 * past what the game itself keeps (logarchive.ts wholeArchive), or a load elsewhere would lose it. Autosaving carries on as before. `home`: the whole galaxy's home sector
 * (universe.ts galaxyHome), whose worlds' keys have no sector in them, so a load elsewhere can make the galaxy round it.
 */
export function saveGameText(home?: string, log?: readonly string[]): string {
  const data: Record<string, string> = {};
  for (const k of SAVED_KEYS) {
    const v = (k === GAME_KEY ? unsavedGame : k === CREW_KEY ? unsavedCrewText() : undefined) ?? localStorage.getItem(k);
    if (v !== null) data[k] = v;
  }
  return JSON.stringify({ format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: new Date().toISOString(), ...(home ? { home } : {}), ...(log?.length ? { log } : {}), pooling: poolingNow(), data }, null, 1);
}

/** The whole galaxy's home sector a saved game's text was saved in (saveGameText), where it says. */
export function savedHome(text: string): string | undefined {
  try { const h = (JSON.parse(text) as { home?: unknown }).home; return typeof h === "string" ? h : undefined; } catch { return undefined; }
}

/** Whether the crew's shares and cash are pooled (Settings), which a game carries on by: it goes in the file with it (the user's, 26 December 2026). */
interface Pooling { shares: boolean; credits: boolean }
const poolingNow = (): Pooling => { const s = readSettings(); return { shares: s.poolShipShares, credits: s.poolCredits }; };
/** The same as a file has it; from a file without it, on where the game in it has any pooled. */
function poolingOf(kept: Pooling | undefined, g: GameState): Pooling {
  if (kept) return kept;
  const held = Object.values(g.ship.pooled ?? {}), s = poolingNow();
  return { shares: s.shares || held.some((h) => h.shares > 0), credits: s.credits || held.some((h) => h.units > 0) };
}

/** A file's text read as a saved game. Throws, saying why, if it isn't one we can load. */
export function savedGame(text: string): { savedAt?: string; log?: string[]; data: Record<string, string>; seed: number; pool: Pooling } {
  let s: { format?: string; version?: number; savedAt?: string; log?: string[]; pooling?: Pooling; data?: Record<string, string> };
  try { s = JSON.parse(text); } catch { throw new Error("That file is not a saved game."); }
  if (s.format !== SAVE_FORMAT || !s.data || typeof s.data[GAME_KEY] !== "string") throw new Error("That file is not a TravellerOne saved game.");
  if ((s.version ?? 1) > SAVE_VERSION) throw new Error("That game was saved by a newer TravellerOne than this one.");
  let g: GameState | null = null;
  try { g = JSON.parse(s.data[GAME_KEY]!) as GameState; } catch { /* said below */ }
  if (!g?.ship) throw new Error("That saved game is damaged: the game in it can't be read.");
  return { ...s, data: s.data, seed: g.ship.crewSeed, pool: poolingOf(s.pooling, g) };
}

/**
 * Load a saved game's text in place of the game being played (which is lost
 * unless it was saved), and have both windows reload into it. From then on it
 * autosaves as usual. Throws, saying why, if the text is not a saved game.
 */
export async function loadGameText(text: string): Promise<void> {
  const s = savedGame(text);
  // The log past what the game itself keeps, where the file has it (saveGameText): put away before anything else, as
  // both windows reload as soon as the rest is in.
  if (Array.isArray(s.log)) await archiveLog(s.seed, 0, s.log).catch(() => undefined);
  // All of it or none: a game in with somebody else's crew would be neither. And in one go, the game being played held off
  // with it (NEW_GAME_KEY), or its next tick would write itself over the one loaded.
  const keys = [...SAVED_KEYS, NEW_GAME_KEY], were = new Map(keys.map((k) => [k, localStorage.getItem(k)]));
  const put = (k: string, v: string | null | undefined) => { if (typeof v === "string") localStorage.setItem(k, v); else localStorage.removeItem(k); };
  const theirs = asSaved(textUpToDate(s.data[GAME_KEY]!), s.savedAt);
  try {
    // The game being played held off, then out with the old, to make room.
    localStorage.setItem(NEW_GAME_KEY, String(Date.now()));
    for (const k of SAVED_KEYS) localStorage.removeItem(k);
    for (const k of SAVED_KEYS) put(k, k === GAME_KEY ? theirs : s.data[k]);
    writeSettings({ ...readSettings(), poolShipShares: s.pool.shares, poolCredits: s.pool.credits });
  } catch {
    for (const k of keys) localStorage.removeItem(k);
    for (const [k, v] of were) put(k, v);
    // And its clock held again, if it was (asSaved lets it go).
    syncPause((JSON.parse(were.get(GAME_KEY) ?? "null") as GameState | null)?.ship?.pausedAt);
    throw new Error("There is no room to load it: the game's storage is full or off. The game you were playing is still here.");
  }
}
