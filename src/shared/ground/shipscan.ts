/**
 * The scan the ship makes as people go in on foot (the user's, 25 December 2026: a single roll for the whole encounter).
 * Whoever is best at it of those left aboard makes a detailed scan, Routine (6+) Electronics (sensors), INT or EDU (Core
 * p67). What it can show is Core p160's Sensor Target table, for our suite and how far off the ship is. House rule, as for
 * scanning a ship (sensing.ts): an Effect of 6+ shows one level more than the table, a failure one less, -6 two less.
 *
 * Boarded, there is no scan: a ship can't make out life signs in her own hull (Core p161), but she has cameras.
 */
import { SCAN_TARGET, atSensors } from "../scan";
import { sensorOperator } from "../traffic";
import { groundDetail } from "../sensing";
import { totalDM, type DM } from "../skills";
import { signed } from "../text";
import type { CrewMember } from "../crew";
import type { GameState } from "../game";
import type { RangeBand } from "../distance";
import type { SiteJob } from "../sitejobs";
import { check, say, type Ground } from "./fight";
import { canGo } from "./practice";
import { scanText, type Scan } from "./scanned";

/** How far off the ship is from where a job is: alongside a station; berthed in the same town, or set down near it; or up at the highport. */
export const siteBand = (g: GameState, s: Pick<SiteJob, "from">): RangeBand => (s.from === "orbit" ? "Adjacent" : g.ship.loc.mode === "docked" && g.ship.loc.body === "highport" ? "Short" : "Close");

/** What our sensors reach from there, so many levels better or worse than the table. `outdoors`: whether there is any open ground to show. */
function reach(band: RangeBand, steps: number, outdoors: boolean): Omit<Scan, "who"> {
  const d = groundDetail(band, steps), some = (x: string) => x === "Full" || x === "Limited";
  return { open: outdoors && some(d.open), ...(some(d.plan) ? { plan: d.plan === "Full" ? ("all" as const) : ("part" as const) } : {}), ...(some(d.minds) ? { minds: d.minds === "Full" ? ("each" as const) : ("rooms" as const) } : {}) };
}

/** Who is left to work the sensors, and their DMs; null if nobody is. */
function operator(g: GameState, crew: readonly CrewMember[], going: readonly CrewMember[], more: readonly DM[]): { who: string; dms: DM[] } | null {
  const left = canGo(crew).filter((m) => !going.some((x) => x.name === m.name));
  if (!sensorOperator(left)) return null;
  const { who, dms } = atSensors(g, left, ["INT", "EDU"]);
  return { who, dms: [...dms, ...more] };
}

/** Made as they go in: what it came to is kept in the fight, and heads its log. `more`: DMs of the moment, such as damage to the sensors. */
export function scanFor(ground: Ground, g: GameState, crew: readonly CrewMember[], going: readonly CrewMember[], band: RangeBand, seed: number, more: readonly DM[] = []): void {
  const op = operator(g, crew, going, more), { s } = ground, us = s.fighters.find((f) => f.team === 0);
  if (!op || !us) return;
  // Dice of its own, so the fight's fall as they would have without it.
  const own = { dice: seed ^ 0x5ca9, fighters: [{ team: 0, name: op.who }] };
  const roll = check(own, op.who, "Electronics (sensors): scan the place", op.dms, SCAN_TARGET), steps = roll.effect >= 6 ? 1 : roll.effect >= 0 ? 0 : roll.effect > -6 ? -1 : -2;
  s.scan = { who: op.who, ...reach(band, steps, ground.field.rooms.some((r) => r.open)) };
  tell(ground, us.at, `${op.who} scans the place from the ship. ${scanText(s.scan, !!ground.field.deep)}`, roll);
}
/** Boarded: what her own cameras see. */
export function camerasFor(ground: Ground): void {
  if (!ground.field.aboard) return;
  ground.s.scan = { open: false, cameras: true };
  tell(ground, ground.s.fighters.find((f) => f.team === 0)?.at ?? 0, scanText(ground.s.scan));
}
/** Said before anything else that is. */
function tell(ground: Ground, at: number, text: string, roll?: ReturnType<typeof check>): void {
  const before = ground.s.log.length;
  say(ground, text, [], roll);
  const [l] = ground.s.log.splice(before, 1);
  ground.s.log.unshift({ ...l!, round: 0, at, known: [true, false] });
}

/** What it would be, for the page where we choose who goes: who would work the sensors, and what a success shows. */
export function scanOffer(g: GameState, crew: readonly CrewMember[], going: readonly CrewMember[], band: RangeBand, outdoors: boolean, deep: boolean, more: readonly DM[] = []): string {
  const op = operator(g, crew, going, more), shows = (steps: number) => JSON.stringify(reach(band, steps, outdoors)), on = shows(0), less = shows(-1) !== on ? "A failure shows less" : shows(-2) !== on ? "A failure by 6 or more shows less" : "", better = shows(1) !== on;
  return op ? `${op.who} stays aboard and scans the place as they go in: Electronics (sensors) 6+, DM${signed(totalDM(op.dms))}, once for the whole of it. On a success: ${scanText({ who: op.who, ...reach(band, 0, outdoors) }, deep).replace("The ship's", "our")}${less || better ? ` ${[less, better ? `${less ? "an" : "An"} Effect of 6${less ? "" : " shows"} more` : ""].filter(Boolean).join(", and ")}.` : " No roll changes that."}`
    : "Nobody is left aboard to work the ship's sensors, so there will be no scan.";
}
