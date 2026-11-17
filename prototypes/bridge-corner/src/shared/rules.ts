/**
 * Dice and skill checks, and the jump procedure (Mongoose Traveller 2e, as
 * the Core Rulebook has it; the arrival wording is the 2e book's, p.141):
 *
 *   Plot     Easy (4+) Astrogation check, EDU, DM -1 per parsec. Takes 10 to
 *            60 minutes. On a failure the jump must be plotted again.
 *   Power    Average (8+) Engineer (J-drive) check, EDU, to divert power to
 *            the jump drive. Its Effect is a DM on the jump roll.
 *   Jump     2D + that Effect, -2 for unrefined fuel, -8 if still inside the
 *            hundred-diameter limit. 0 or less: misjump. 8+: accurate.
 *            Anything else: inaccurate.
 *   Arrive   Accurate: close to the target world, outside or on the verge of
 *            its hundred-diameter limit. Inaccurate: somewhere in the inner
 *            system, a long flight from the target. Misjump: 1D x 1D parsecs
 *            in a random direction.
 *   Duration 148 + 6D hours.
 */

export const d6 = () => 1 + Math.floor(Math.random() * 6);
export const dice = (n: number) => Array.from({ length: n }, d6).reduce((a, b) => a + b, 0);

export interface Check {
  /** What was rolled, e.g. "Astrogation". */
  name: string;
  roll: number;
  dms: { label: string; dm: number }[];
  total: number;
  target: number;
  effect: number;
  success: boolean;
}

/** A 2D check against a target number, with its DMs. */
export function check(name: string, target: number, dms: { label: string; dm: number }[]): Check {
  const roll = dice(2);
  const total = roll + dms.reduce((s, d) => s + d.dm, 0);
  return { name, roll, dms, total, target, effect: total - target, success: total >= target };
}

/** "Astrogation 2D 7 +1 skill +1 EDU -2 parsecs = 7 vs 4+: success (Effect +3)" */
export function describeCheck(c: Check): string {
  const dms = c.dms.filter((d) => d.dm !== 0).map((d) => `${d.dm >= 0 ? "+" : ""}${d.dm} ${d.label}`).join(" ");
  return `${c.name}: 2D ${c.roll}${dms ? " " + dms : ""} = ${c.total} vs ${c.target}+, ${c.success ? "success" : "failure"} (Effect ${c.effect >= 0 ? "+" : ""}${c.effect})`;
}

export type JumpOutcome = "accurate" | "inaccurate" | "misjump";

export function jumpOutcome(total: number): JumpOutcome {
  return total <= 0 ? "misjump" : total >= 8 ? "accurate" : "inaccurate";
}

/**
 * A time the rules give in dice ("1D hours", "6D hours") as a span rather
 * than whole steps: each die a random time between 0 and 6, added up. So 2D
 * hours is two random times of up to six hours, anywhere from minutes to
 * twelve hours, most often about six.
 */
export function spanD(n: number, random: () => number = Math.random): number {
  let t = 0;
  for (let i = 0; i < n; i++) t += random() * 6;
  return t;
}
