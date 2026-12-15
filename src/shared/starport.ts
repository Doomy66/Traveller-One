/**
 * What a world's starport has, by its class (Core Rulebook 2022 p257): fuel, shipyard and repairs, and whether there
 * is a highport in orbit.
 *
 * PlanetHex says what class a port is but not whether it has a highport. The game rolls it from the world's seed as
 * the book does: 2D for 6+ at A, 8+ at B, 10+ at C, 12+ at D, never at E or X; DM+1 at TL9-11, DM+2 at TL12+, DM+1
 * at Population 9+, DM-1 at Population 6 or less. The same world always gets the same answer.
 */

import { EHEX } from "./skills";

export interface Starport {
  cls: string;
  quality: string;
  fuel: "refined" | "unrefined" | "none";
  shipyard: string;
  repair: string;
  highport: boolean;
}

const TABLE: Record<string, Omit<Starport, "cls" | "highport">> = {
  A: { quality: "Excellent", fuel: "refined", shipyard: "builds starships", repair: "full repairs" },
  B: { quality: "Good", fuel: "refined", shipyard: "builds spacecraft", repair: "full repairs" },
  C: { quality: "Routine", fuel: "unrefined", shipyard: "builds small craft", repair: "full repairs" },
  D: { quality: "Poor", fuel: "unrefined", shipyard: "none", repair: "limited repairs" },
  E: { quality: "Frontier", fuel: "none", shipyard: "none", repair: "none" },
  X: { quality: "No starport", fuel: "none", shipyard: "none", repair: "none" },
};

const HIGHPORT_ON: Record<string, number> = { A: 6, B: 8, C: 10, D: 12 };

/** A UWP's digit (0-9, then A on for 10 and up: eHex), or -1 if it isn't one. */
const ehex = (c: string | undefined) => (c === undefined ? -1 : EHEX.indexOf(c.toUpperCase()));

/** The highport roll's DMs (Core p257): the world's tech level and population, from its UWP ("A788899-C"). */
function highportDM(uwp: string): number {
  const pop = ehex(uwp.charAt(4)), tl = ehex(uwp.split("-")[1]?.charAt(0));
  return (tl >= 12 ? 2 : tl >= 9 ? 1 : 0) + (pop >= 9 ? 1 : pop >= 0 && pop <= 6 ? -1 : 0);
}

/** Two dice from a seed, the same every time. */
function twoDice(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const a = (h >>> 0) % 6, b = ((h >>> 8) >>> 0) % 6;
  return a + b + 2;
}

export function starportOf(uwp: string, worldSeed: string): Starport {
  const cls = uwp.charAt(0).toUpperCase();
  const row = TABLE[cls] ?? TABLE.X!;
  const need = HIGHPORT_ON[cls];
  return { cls, ...row, highport: need !== undefined && twoDice(`${worldSeed}:highport`) + highportDM(uwp) >= need };
}
