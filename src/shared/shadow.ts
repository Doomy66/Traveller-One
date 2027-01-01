/**
 * The ship that follows us (the user's, 27 December 2026: "This is just flavour, I dont expect anyone to ever notice").
 * With something out of a ruin aboard when we make port, a FOO3 picks us up there, and from then on is on the sensors
 * wherever we are, some 18 million km off with her transponder off. She follows in secret (the user's, 1 January 2027:
 * 70,000 km off, she was "far too obvious and close"), and when we jump in she is there already or comes in an hour
 * after us. She is in red like any other unidentified ship: another colour would point her out. She does nothing and
 * nothing says so. Targeted, she runs for the jump limit, faster than we are, and leaves us be until we
 * next make port. With the thing sold or handed over she is gone.
 */
import { AU_KM } from "@planethex/gen/jump";
import type { StarSystem } from "@planethex/gen/system";
import type { Body } from "./bodies";
import { rng } from "./seeded";
import { pirateName } from "./shipnames";
import { clockHours } from "./calendar";
import { shadowShipId } from "./contactid";
import type { GameState } from "./game";
import { SHIP } from "./ship";
import type { Track, Vec } from "./track";
import { clearFrom, KMH2_PER_G, runHours, shipAt } from "./travel";

/** How far off she keeps, km, and how much that wanders. */
const KEEPS_KM = 18_000_000, WANDERS_KM = 6_000_000;
/** A FOO3's Thrust. */
const FOO3_THRUST = 6;

/** What we have aboard out of a ruin, by the ruin's or the job's id: a relic of our own, or what a patron is waiting for. */
export function ruinThingAboard(g: GameState): string[] {
  const owed = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && p.mission.site?.does === "explore" && p.mission.site.got);
  return [...(g.ship.relics ?? []), ...owed].map((x) => x.id);
}
/** We have made port: what she follows us for from now on, if there is anything. */
export const shadowFrom = (g: GameState): string | undefined => { const all = ruinThingAboard(g); return all.find((id) => id === g.ship.shadow) ?? all[0]; };
/** How long after us she comes in, hours, when she wasn't here first; and how often she was. */
const BEHIND_H = 1, FIRST = 0.5;
/** Whether she has yet to come in after us: as often as not she guessed where we were bound, and was here before us. */
const yetToCome = (g: GameState, by: string): boolean => {
  const last = g.ship.arrivals?.[0];
  if (!last || last.at !== g.at || last.hour === undefined || clockHours(g) >= clockHours({ ...g, date: last.date, hour: last.hour }) + BEHIND_H) return false;
  return rng(by, last.at, last.date, "first")() >= FIRST;
};
/** Her id as a contact while she is following us, else null. The same ship from system to system. */
export const shadowId = (g: GameState): string | null => (g.ship.shadow && !g.ship.jump && !yetToCome(g, g.ship.shadow) && ruinThingAboard(g).includes(g.ship.shadow) ? shadowShipId(g.ship.shadow) : null);
/** What she is, the same everywhere. */
export const shadowShip = (id: string) => ({ name: pirateName(rng(id, "name")), kind: "Unknown" as const, tons: 300, mission: "holding off", thrust: 0, transponder: false });

/** Which way off us she is (a unit vector), and how far, km: further from the star than we are, and to one side. */
function awayFrom(us: { x: number; y: number }, hour: number): { ux: number; uy: number; km: number } {
  const turn = Math.atan2(us.y, us.x) + 0.6 + Math.sin(hour / 90) * 0.5;
  return { ux: Math.cos(turn), uy: Math.sin(turn), km: KEEPS_KM + Math.sin(hour / 70) * WANDERS_KM };
}
/** Where she is at game hour `hour`, AU: wherever we are, and off a way. */
export function shadowPlace(g: GameState, system: StarSystem, bodies: readonly Body[], hour: number): { x: number; y: number } {
  const us = shipAt(g, system, bodies), a = awayFrom(us, hour);
  return { x: us.x + (a.ux * a.km) / AU_KM, y: us.y + (a.uy * a.km) / AU_KM };
}
/** Her course once targeted: straight away from us (at `p`, `v` km and km/h from `frame`), at more Thrust than ours, and into Jump Space at the limit. */
export function shadowRuns(g: GameState, system: StarSystem, bodies: readonly Body[], hour: number, frame: string, us: { p: Vec; v: Vec }): Track {
  const at = shipAt(g, system, bodies), a = awayFrom(at, hour), thrust = Math.max(FOO3_THRUST, SHIP.thrust + 1), acc = thrust * KMH2_PER_G, her = shadowPlace(g, system, bodies, hour);
  const end = hour + Math.max(0.5, runHours(clearFrom(system, bodies, her.x, her.y).km, thrust, true));
  return { frame, legs: [{ t0: hour, t1: end, p0: [us.p[0] + a.ux * a.km, us.p[1] + a.uy * a.km], v0: us.v, a: [a.ux * acc, a.uy * acc] }], end: { kind: "jump", at: end } };
}
