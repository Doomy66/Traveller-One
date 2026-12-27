/**
 * Who lives in the ruins we find ourselves (ruins.ts; the user's, 27 December 2026): animals where there is air and water, robots left
 * on guard where there isn't, and now and then looters, or nobody at all. As strong as we are when we first go in, near
 * enough, and so from then on.
 */
import { parseUwp } from "@planethex/planet";
import type { CrewMember } from "../crew";
import type { GameState } from "../game";
import { dice, pickOf } from "../seeded";
import { gradeNear, HELD, HIRED, type Grade, type SiteJob } from "../sitejobs";
import { BREEDS } from "./breeds";
import { outThere } from "./raid";
import { jobLevel } from "./strength";

/** What is in them: animals or robots by the world, one time in six looters, and one in six nobody. */
export type Dwellers = "animals" | "robots" | "looters" | "nobody";
export function dwellersOf(s: Pick<SiteJob, "seed">, uwp: string): Dwellers {
  const n = dice(String(s.seed), "dwellers").d6();
  return n === 1 ? "nobody" : n === 2 ? "looters" : !outThere(uwp).airless && (parseUwp(uwp)?.hydrographics ?? 0) > 0 ? "animals" : "robots";
}
type Pack = readonly [breed: string, least: number, extra: number];
/** How many of which, at each grade: the least, and up to so many more (tuned on hundreds of fights: docs/ground-combat.md). */
export const PACKS: Readonly<Record<"animals" | "robots", readonly (readonly Pack[])[]>> = {
  animals: [[["amuar", 3, 2], ["boroznin", 2, 1], ["taokhekhiya", 2, 1], ["nightmare", 1, 1]], [["khta", 6, 2], ["garinaembreight", 3, 1], ["taokhekhiya", 4, 2], ["boroznin", 4, 1], ["nightmare", 4, 1]], [["garinaembreight", 7, 2], ["thebun-lion", 9, 3], ["carthus", 6, 2], ["pseudosaur", 3, 1], ["nightmare", 9, 3]], [["carthus", 11, 3], ["pseudosaur", 6, 2]]],
  robots: [[["combat-robot", 1, 1], ["guard-robot", 1, 1]], [["guard-robot", 4, 2], ["combat-robot", 6, 3]], [["security-robot", 6, 2], ["guard-robot", 11, 4]], [["security-robot", 14, 4]]],
};
const FOES = ["toughs", "rebels", "soldiers", "elite"] as const;
/** The place with those in it, at a grade. */
export function peopled(s: SiteJob, uwp: string, grade: Grade): SiteJob {
  const who = dwellersOf(s, uwp), d = dice(String(s.seed), "held", grade);
  if (who === "nobody") return { ...s, grade };
  if (who === "looters") return { ...s, grade, ...HELD[grade]!(d), foe: FOES[grade]!, ...(HIRED[grade] ?? { called: "Looter", them: "looters" }) };
  const [breed, least, extra] = pickOf(d, PACKS[who][grade]!), b = BREEDS[breed]!;
  return { ...s, grade, breed, called: b.name, them: b.many, n: least + Math.floor(d.random() * (extra + 1)) };
}
/** The same as it is now: as we found it when we first went in, or, before that, a match for us. */
export const ruinNow = (g: GameState, crew: readonly CrewMember[], s: SiteJob, uwp: string): SiteJob => (s.grade !== undefined ? s : peopled(s, uwp, gradeNear(dice(String(s.seed), "grade"), jobLevel(g, crew))));
