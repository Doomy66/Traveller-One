/**
 * The Scouts' beacon and watch jobs (patrons.ts SCOUT_ROWS; the user's picks 1c and 1d, 21 December 2026): the work
 * done at Piloting in the system the job is for, as a task, then reported back at a scout base.
 *
 * - A hazard beacon at the jump limit (High Guard: survey scouts maintain beacons and markers for astrogation
 *   hazards): stopped clear of the jump shadows, 1D hours' work and an Average (8+) Electronics or Mechanic check
 *   (house rule). A failure costs the hours, and it can be tried again.
 * - A watch on an unusual world (the Companion: scout bases monitor one): the job's days in orbit round it, the ship
 *   held there until it is done.
 */
import type { GameState } from "./game";
import type { CrewMember } from "./crew";
import type { Patron } from "./patrons";
import type { StarSystem } from "@planethex/gen/system";
import type { Body } from "./bodies";
import { clearHere, isBerthed } from "./travel";
import { addTask, doing } from "./tasks";
import { bestHand, handDMs } from "./skills";
import { check, describeCheck, spanD, hoursText } from "./rules";
import { dice } from "./seeded";
import { logDate } from "./shiplog";
import { clockHours } from "./calendar";

/** The Scout jobs taken with their work still to do in this system. */
export const scoutWorkHere = (g: GameState): Patron[] =>
  (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && !p.worked && (p.mission.kind === "beacon" || p.mission.kind === "monitor") && p.mission.to === g.at);

/** The world a watch is kept on: the system's main world. */
const watchedOf = (bodies: readonly Body[]): Body | undefined => bodies.find((b) => b.main);

/** Why the work can't start now, or null: the beacon from clear of the jump shadows, the watch from orbit round the world. */
export function workBlock(g: GameState, p: Patron, system: StarSystem, bodies: readonly Body[]): string | null {
  if (g.ship.combat) return "In a fight";
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.trip) return "Under way";
  if (doing(g, "beacon", "watch")) return "At work on it already";
  const loc = g.ship.loc;
  if (p.mission.kind === "beacon") return !isBerthed(loc) && clearHere(loc, system, bodies) ? null : "Travel clear of the jump shadows first: the beacon is at the jump limit";
  const w = watchedOf(bodies);
  return w && loc.mode === "orbit" && loc.body === w.key ? null : `Go into orbit round ${w?.name ?? p.mission.toName} first`;
}

/** Start a Scout job's work: the beacon's hours and check, or the watch's days. A string if it can't be done now. */
export function startWork(g: GameState, crew: readonly CrewMember[], id: string, system: StarSystem, bodies: readonly Body[]): { g: GameState; text: string } | string {
  const p = scoutWorkHere(g).find((x) => x.id === id);
  if (!p) return "That job's work is done.";
  const why = workBlock(g, p, system, bodies);
  if (why) return why;
  const m = p.mission;
  if (m.kind === "monitor") {
    const hours = (m.watch ?? 7) * 24;
    return { g: addTask(g, { kind: "watch", label: `Keeping watch on ${m.toName}`, hours, hud: true, worked: { job: id },
      log: `${logDate(g)} Kept ${m.watch} days' watch on ${m.toName} from orbit for ${p.who}: report it at a ${p.station ?? "scout"} base.` }), text: `The watch on ${m.toName} begins: ${m.watch} days in orbit.` };
  }
  const h = bestHand(crew, [{ skill: "Electronics", stats: ["EDU"] }, { skill: "Mechanic", stats: ["EDU"] }]);
  const c = check(`Servicing the beacon (${h.name})`, 8, handDMs(h));
  const hours = spanD(1, dice(id, "beacon", g.date, Math.floor(clockHours(g))).random);
  const line = `${describeCheck(c)}: ${c.success ? `the beacon is working again; report it at a ${p.station ?? "scout"} base` : "it still won't hold its signal. Try again"}.`;
  return { g: addTask(g, { kind: "beacon", label: "Servicing the beacon", hours, hud: true, log: `${logDate(g)} ${line}`, ...(c.success ? { worked: { job: id } } : {}) }),
    text: `${h.name} goes out to the beacon: ${hoursText(hours)}.` };
}
