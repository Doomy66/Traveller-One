/**
 * What TravellerOne keeps in the browser's storage, by key: named here and nowhere else in the game. One that belongs to
 * a saved game goes in SAVED_KEYS too, or it is left out of every save file.
 */

/** The game as it stands (game.ts). */
export const GAME_KEY = "traveller1.game";
/** The crew (crew.ts, payroll.ts). */
export const CREW_KEY = "traveller1.crew.v3";
/** Who is looking for a berth at a port this week (crew.ts). */
export const POOL_KEY = "traveller1.applicants";
/** The ship's own name and design, where it isn't the game's default (ship.ts). */
export const SHIP_KEY = "traveller1.ship";
/** What a saved-game file holds: the game itself, and the crew, applicants and ship design that go with it. */
export const SAVED_KEYS = [GAME_KEY, CREW_KEY, POOL_KEY, SHIP_KEY];

/** Set when a new game is started, so the other window reloads too. */
export const NEW_GAME_KEY = "traveller1.newGame";
/** Set as a new game is set up, for the terminal's start after it: open on the About tab. */
export const WELCOME_KEY = "traveller1.welcome";
/** What the player is told once the terminal has reloaded: the ship moved because the new universe has no world where she was. */
export const MOVED_NOTE_KEY = "traveller1.movedNote";

/** When the game was last running, ms (store.ts keepTime): the clock stands still from then until it is opened again. */
export const ALIVE_KEY = "traveller1.alive";
export const SETTINGS_KEY = "traveller1.settings";
/** Bumped when the universe file kept in IndexedDB changes, so the other window reloads. */
export const UNIVERSE_REV_KEY = "traveller1.universe.rev";
/** Set by a window that has joined sectors to the whole galaxy, so the others join them too (joinKeptSectors). */
export const GALAXY_REV_KEY = "traveller1.galaxy.rev";

/** Where the terminal keeps the system picked in Astrogation (no course plotted yet), for the bridge to read. */
export const ROUTE_TARGET_KEY = "traveller1.astroTarget";
/** The star map's view, and whether its key is open, as last left. */
export const STAR_MAP_VIEW_KEY = "traveller1.starmapView";
export const STAR_MAP_LEGEND_KEY = "traveller1.starmapKey";
/** Whether a fight on foot is shown in three dimensions. */
export const GROUND_VIEW_KEY = "traveller1.groundView";
/** Whether the 3D view goes in behind whoever fires a big shot. */
export const GROUND_CLOSE_KEY = "traveller1.groundCloseUps";
/** How high the 3D view's walls stand, m. */
export const GROUND_WALLS_KEY = "traveller1.groundWalls";
/** Whether Save game also saves the crew as Char-Gen characters (the box under it), kept as last left. */
export const CHARGEN_PREF = "traveller1.saveCrewChargen";
/** Who pays for anagathics, for the whole crew (the user's pick 6b, 12 December 2026); kept as last chosen. */
export const ANAGATHICS_PREF = "traveller1.anagathics";
/** The whole-galaxy setting, kept for the next time the dialog is shown. */
export const GALAXY_KEY = "traveller1.wholeGalaxy";
