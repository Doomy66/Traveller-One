/**
 * What the terminal is playing: the game, its crew and the universe, held in one place so that the stations and the
 * actions can each have a file of their own. The stored game is the truth (store.ts writeGame, crewstore.ts writeCrew); these
 * are this window's copies of it, replaced whole on every change, never altered in place.
 */
import type { GameState } from "../shared/game";
import type { CrewMember } from "../shared/crew";
import type { Universe } from "../shared/universe";

export const S: {
  /** The universe, once read; null until then. */
  universe: Universe | null;
  /** The game as this window has it; null until there is one. */
  game: GameState | null;
  /** The crew, from Traveller-Char-Gen. */
  crew: CrewMember[];
} = { universe: null, game: null, crew: [] };
