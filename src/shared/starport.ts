/**
 * What a world's starport has, by its class (Mongoose Traveller 2e, Core
 * Rulebook): fuel, shipyard and repairs, and whether there is a highport in
 * orbit.
 *
 * PlanetHex says what class a port is but not whether it has a highport. A
 * class A port always has one; for the others the game rolls from the
 * world's seed with the book's chances: 2D for 8+ at B, 10+ at C, 12+ at D,
 * never at E or X. The same world always gets the same answer.
 */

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

const HIGHPORT_ON: Record<string, number> = { A: 2, B: 8, C: 10, D: 12 };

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
  return { cls, ...row, highport: need !== undefined && twoDice(`${worldSeed}:highport`) >= need };
}
