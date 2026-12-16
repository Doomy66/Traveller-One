/**
 * The game state: where the ship is and when it is, and all it carries with it (shipstate.ts). Only its shape is here:
 * store.ts reads and writes it, gameclock.ts says what moment it is, tasks.ts what the ship is busy with, arrive.ts
 * what comes of it when that ends.
 *
 * The date is PlanetHex's imperial date, the one its systems are laid out
 * for; the hour is the game's own, so bodies move as the hours pass.
 */
import type { ShipState } from "./shipstate";
import { type Location } from "./travel";
export type { ShipState } from "./shipstate";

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

