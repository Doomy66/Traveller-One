/**
 * The ship that follows us (the user's, 27 December 2026: "This is just flavour, I dont expect anyone to ever notice").
 * With something out of a ruin aboard when we make port, a FOO3 picks us up there, and from then on is on the sensors
 * wherever we are, some 70,000 km off with her transponder off: too far to hail, scan or fight. She does nothing and
 * nothing says so. Targeted, she runs for the jump limit, faster than we are, and leaves us be until we next make port.
 * With the thing sold or handed over she is gone.
 */
import { AU_KM } from "@planethex/gen/jump";
import type { StarSystem } from "@planethex/gen/system";
import type { Body } from "./bodies";
import { shadowShipId } from "./contactid";
import type { GameState } from "./game";
import { SHIP } from "./ship";
import type { Track, Vec } from "./track";
import { clearFrom, KMH2_PER_G, nearestBody, runHours, shipAt } from "./travel";

/** How far off she keeps, km, and how much that wanders. */
const KEEPS_KM = 70_000, WANDERS_KM = 8_000;
/** A FOO3's Thrust. */
const FOO3_THRUST = 6;

/** What we have aboard out of a ruin, by the ruin's or the job's id: a relic of our own, or what a patron is waiting for. */
export function ruinThingAboard(g: GameState): string[] {
  const owed = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && p.mission.site?.does === "explore" && p.mission.site.got);
  return [...(g.ship.relics ?? []), ...owed].map((x) => x.id);
}
/** We have made port: what she follows us for from now on, if there is anything. */
export const shadowFrom = (g: GameState): string | undefined => { const all = ruinThingAboard(g); return all.find((id) => id === g.ship.shadow) ?? all[0]; };
/** Her id as a contact while she is following us, else null. The same ship from system to system. */
export const shadowId = (g: GameState): string | null => (g.ship.shadow && !g.ship.jump && ruinThingAboard(g).includes(g.ship.shadow) ? shadowShipId(g.ship.shadow) : null);

/** Which way off us she is (a unit vector), and how far, km: to one side in open space, and outwards near a world, never behind it or in it. */
function awayFrom(us: { x: number; y: number }, bodies: readonly Body[], hour: number): { ux: number; uy: number; km: number } {
  const near = nearestBody(us.x, us.y, bodies), dx = (us.x - near.body.x) * AU_KM, dy = (us.y - near.body.y) * AU_KM, d = Math.max(1, Math.hypot(dx, dy));
  const pull = (400_000 / Math.max(1_000, d)) ** 2, turn = 0.6 + Math.sin(hour / 40) * 0.5, x = Math.cos(turn) + (dx / d) * pull, y = Math.sin(turn) + (dy / d) * pull, n = Math.hypot(x, y) || 1;
  return { ux: x / n, uy: y / n, km: KEEPS_KM + Math.sin(hour / 7) * WANDERS_KM };
}
/** Where she is at game hour `hour`, AU: wherever we are, and off a way. */
export function shadowPlace(g: GameState, system: StarSystem, bodies: readonly Body[], hour: number): { x: number; y: number } {
  const us = shipAt(g, system, bodies), a = awayFrom(us, bodies, hour);
  return { x: us.x + (a.ux * a.km) / AU_KM, y: us.y + (a.uy * a.km) / AU_KM };
}
/** Her course once targeted: straight away from us (at `p`, `v` km and km/h from `frame`), at more Thrust than ours, and into Jump Space at the limit. */
export function shadowRuns(g: GameState, system: StarSystem, bodies: readonly Body[], hour: number, frame: string, us: { p: Vec; v: Vec }): Track {
  const at = shipAt(g, system, bodies), a = awayFrom(at, bodies, hour), thrust = Math.max(FOO3_THRUST, SHIP.thrust + 1), acc = thrust * KMH2_PER_G, her = shadowPlace(g, system, bodies, hour);
  const end = hour + Math.max(0.5, runHours(clearFrom(system, bodies, her.x, her.y).km, thrust, true));
  return { frame, legs: [{ t0: hour, t1: end, p0: [us.p[0] + a.ux * a.km, us.p[1] + a.uy * a.km], v0: us.v, a: [a.ux * acc, a.uy * acc] }], end: { kind: "jump", at: end } };
}
