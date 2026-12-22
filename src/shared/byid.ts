/** A job, or a find on the sensors, by its id; and the game with one changed or the finds without one. */
import type { GameState } from "./game";
import type { Patron } from "./patrons";
import type { Derelict } from "./encounters";

export const patronOf = (g: GameState, id: string): Patron | undefined => (g.ship.patrons ?? []).find((p) => p.id === id);

export const withPatron = (g: GameState, id: string, f: (p: Patron) => Patron): GameState =>
  ({ ...g, ship: { ...g.ship, patrons: (g.ship.patrons ?? []).map((p) => (p.id === id ? f(p) : p)) } });

/** A find or a beaten ship (encounters.ts Derelict). */
export const derelictById = (g: GameState, id: string | null | undefined): Derelict | undefined => (!id ? undefined : (g.ship.derelicts ?? []).find((x) => x.id === id));

export const derelictsBut = (g: GameState, id: string): Derelict[] => (g.ship.derelicts ?? []).filter((x) => x.id !== id);
