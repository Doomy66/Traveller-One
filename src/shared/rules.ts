/**
 * Dice, the checks (skills.ts adds them up), and the jump procedure as the Core Rulebook 2022 has it (p157), a task
 * chain of two checks:
 *
 *   Plot     Easy (4+) Astrogation check, EDU, DM -1 per parsec (a jump of
 *            under a parsec counts as one). Takes 1D x 10 minutes. On a
 *            failure the jump must be plotted again. Its Effect passes on to
 *            the jump as a task chain DM (Core p63).
 *   Jump     Easy (4+) Engineer (j-drive) check, EDU, with the plot's task
 *            chain DM; DM-1 a month behind on maintenance, DM-2 using
 *            unrefined fuel, DM-4 still within the 100-diameter limit. The
 *            power is the plant's to give (no check: without enough the drive
 *            can't fire).
 *   Arrive   Success: close to the target world, on the verge of its
 *            100-diameter limit. Failed, a misjump, by its Effect: -1, at the
 *            target, 1D days late; -2, at the target system, 1D x 100
 *            diameters from the target world; worse, the book's merciful
 *            misjump, 1D x 1D parsecs in a random direction.
 *   Duration 148 + 6D hours.
 */

import { plural } from "./text";
import { rollFor } from "./rolling";
import { checkText, skillCheck, type Check, type DM } from "./skills";

export const d6 = () => 1 + Math.floor(Math.random() * 6);
export const dice = (n: number) => Array.from({ length: n }, d6).reduce((a, b) => a + b, 0);

export type { Check };

/** One of the crew's 2D checks against a target number, with its DMs (skills.ts), rolled here and now, by the player if they like (rolling.ts). */
export function check(name: string, target: number, dms: DM[], kind?: string): Check {
  return skillCheck(name, rollFor(name, target, dms, dice(2), kind), target, dms);
}

/** "Astrogation (Jim McSmooth): 2D 7 +1 Astrogation +1 EDU -2 parsecs = 7 vs 4+, success (Effect +3)" */
export const describeCheck = checkText;

/** How a jump came out (Core p157): on target; a misjump by 1 (late) or 2 (astray in the target system); or worse. */
export type JumpOutcome = "accurate" | "late" | "astray" | "misjump";

export function jumpOutcome(effect: number): JumpOutcome {
  return effect >= 0 ? "accurate" : effect === -1 ? "late" : effect === -2 ? "astray" : "misjump";
}

/**
 * A time the rules give in dice ("1D hours", "6D hours") as a span rather
 * than whole steps: each die a random time between half and six and a half,
 * the die's 1 to 6 spread over the hour around each, so its mean is the book's
 * 3.5 (the user's, 18 December 2026: from 0, a prize court's "1D days" took six
 * hours). So 2D hours is anywhere from an hour to thirteen, most often about seven.
 */
export function spanD(n: number, random: () => number = Math.random): number {
  let t = 0;
  for (let i = 0; i < n; i++) t += 0.5 + random() * 6;
  return t;
}

/** A span of hours, as people say it: "40 minutes", "2 hours 47 minutes", "3 days 5 hours". */
export function hoursText(hours: number): string {
  if (hours >= 24) {
    const all = Math.round(hours), d = Math.floor(all / 24), h = all % 24;
    return [plural(d, "day"), h ? plural(h, "hour") : ""].filter(Boolean).join(" ");
  }
  const mins = Math.max(1, Math.round(hours * 60)), h = Math.floor(mins / 60), m = mins % 60;
  return [h ? plural(h, "hour") : "", m ? plural(m, "minute") : ""].filter(Boolean).join(" ");
}
