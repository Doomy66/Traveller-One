/**
 * The bridge HUD without the dice (the Settings tab's "Show the rolls on the HUD", off): each roll's arithmetic taken
 * out of a line, its words kept. "Landing: Pilot (Niael Forrwick): 2D 3 +2 Pilot (spacecraft) +2 DEX = 7 vs 8+,
 * failure (Effect -1). 2D + Effect 5 on the Wilderness Landing table: a very rough landing" reads "Landing: Pilot
 * (Niael Forrwick): failure. A very rough landing". The log keeps the rolls.
 */

/** A roll against a target: "2D 9 +3 Medic +2 EDU = 14 vs 8+, success (Effect +6)", and a ": " after it. */
const AGAINST = /\b[1-9]D -?\d+(?:[^.;:=()]|\([^()]*\))*= (-?\d+) vs (\d+)\+(?:, (?:success|failure))?(?: \(Effect [+−-]?\d+\))?(: )?/g;
/** "2D + Effect 5 on the Wilderness Landing table: " before what came of it. */
const ON_TABLE = /\b[1-9]D \+ Effect -?\d+ on the [^:]+? table: (\S)/g;
/** A bracket with a roll's sum in it: "(2D 7 + port 2 + PRI 3 = 12; 12+ provokes one)". */
const BRACKET = /\s?\((?:[^()]|\([^()]*\))*\)/g;
const SUM = /\b[1-9]D -?\d+\b[^]*=/;
/** "(14 on the Response table)". */
const TABLE_TOTAL = /\s?\(-?\d+ on the [^)]+ table\)/g;

export function plainRolls(line: string): string {
  return line
    .replace(AGAINST, (_m, total: string, target: string, after?: string) =>
      `${Number(total) >= Number(target) ? "success" : "failure"}${after ? ", " : ""}`)
    .replace(ON_TABLE, (_m, c: string) => c.toUpperCase())
    .replace(BRACKET, (m) => (SUM.test(m) ? "" : m))
    .replace(TABLE_TOTAL, "")
    .replace(/ {2,}/g, " ")
    .replace(/ ([.,;:])/g, "$1");
}
