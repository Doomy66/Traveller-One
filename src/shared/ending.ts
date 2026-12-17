/**
 * How a ship's story ends.
 */
import { possessive } from "./text";
import type { GameState } from "./game";

/** How the ship's story ended (ShipState.ended). */
export type Ending = { by: "fight"; date: string; at: string; why: string } | { by: "court"; date: string; court: string; why: string };

/** Whether the ship's story is over: ended, or the ship repossessed. Nothing more happens to her. */
export const storyOver = (g: GameState): boolean => !!g.ship.ended || !!g.ship.repossessed;

/** How it ended, for the screen: "Destroyed by pirates at Tenalphi, 281-1107" or "Executed: Regina's court, 281-1107". */
export function endText(e: Ending, nameOf: (hex: string) => string | undefined): string {
  const why = e.why[0]!.toUpperCase() + e.why.slice(1);
  return e.by === "court" ? `${why}: ${possessive(e.court)} court, ${e.date}` : `${why} at ${nameOf(e.at) ?? e.at}, ${e.date}`;
}
