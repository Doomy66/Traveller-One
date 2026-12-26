/**
 * The crew's own record in storage: read and written here and nowhere else. They keep their own key, apart from the
 * game's: a big ship's crew is megabytes (800 aboard an Azhanti High Lightning, 3.5 MB), and the game is saved far
 * oftener than they change. writeGame (store.ts) saves them with the game where both changed, so the two keep in step.
 *
 * Apart from crew.ts so that the bridge can read them without loading Char-Gen.
 */
import type { CrewMember } from "./crew";
import { CREW_KEY } from "./keys";

interface Held { seed: number; crew: CrewMember[] }

/** The record as last parsed, with the text it came from: parsing megabytes at every look made Broker take seconds to open. */
let kept: { raw: string; held: Held } | null = null;

/** The crew as last changed, where they couldn't be saved (no room): this window's, not storage's, are the ones to go by. */
let unsaved: Held | undefined;
export const crewUnsaved = (): boolean => unsaved !== undefined;
/** Their record as text, where it couldn't be saved: for a saved game's file (store.ts). */
export const unsavedCrewText = (): string | undefined => unsaved && JSON.stringify(unsaved);

/** This game's crew, to look at: shared by everyone who asks, so not to be changed (readCrew). Null if none are stored. */
export function crewNow(seed: number): readonly CrewMember[] | null {
  let held: Held | undefined = unsaved;
  if (!held) {
    try {
      const raw = localStorage.getItem(CREW_KEY);
      if (!raw) return null;
      if (kept?.raw !== raw) kept = { raw, held: JSON.parse(raw) as Held };
      held = kept.held;
    } catch {
      return null;
    }
  }
  return held.seed === seed ? held.crew : null;
}

/** This game's crew as a copy of the caller's own, for the window that plays the game. Null if none are stored. */
export function readCrew(seed: number): CrewMember[] | null {
  const crew = crewNow(seed);
  return crew && structuredClone(crew as CrewMember[]);
}

/** Those of them alive (crew.ts dead): who need life support. */
export const livingCrew = (seed: number): CrewMember[] => (crewNow(seed) ?? []).filter((m) => !m.dead);

/** Save the crew's record alone, where nothing in the game changed with it. */
export function writeCrew(seed: number, crew: readonly CrewMember[]): void {
  const held = { seed, crew: crew as CrewMember[] };
  try { localStorage.setItem(CREW_KEY, JSON.stringify(held)); unsaved = undefined; } catch { unsaved = held; }
}

/**
 * Save the crew and the game together, the game by `game`: the crew first, and put back as they were if the game can't
 * be saved, so the two are never out of step (the user's, 16 December 2026); those not saved go with the next write
 * that can be. `changed`: the crew, if they changed; else only those left unsaved before. Whether it was saved.
 */
export function writtenWith(seed: number, changed: readonly CrewMember[] | undefined, game: () => void): boolean {
  const held = changed ? { seed, crew: changed as CrewMember[] } : unsaved;
  let was: string | null | undefined;
  try {
    if (held) {
      const before = localStorage.getItem(CREW_KEY);
      localStorage.setItem(CREW_KEY, JSON.stringify(held));
      was = before;
    }
    game();
    unsaved = undefined;
    return true;
  } catch {
    unsaved = held;
    // No storage, or no room in it: the state lives only in this window.
    try { if (was) localStorage.setItem(CREW_KEY, was); else if (was === null) localStorage.removeItem(CREW_KEY); } catch { /* no storage */ }
    return false;
  }
}
