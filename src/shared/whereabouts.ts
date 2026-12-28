/**
 * Where our ship is: the system she is in as it stands now, her place and speed in it, how deep in its jump shadows,
 * and stopping her where she is. Worked from the game and the universe alone, for either window and any rule.
 */
import { type Universe, type World, type SystemView, systemOfWorld } from "./universe";
import { type GameState } from "./game";
import { clockHours } from "./calendar";
import { clearHere, shadowDepth, positionOf, tripPosition, progress, tripVelocity, nearestBody, type Location, shipAt } from "./travel";
import { bodiesFor } from "./bases";
import type { StarSystem } from "@planethex/gen/system";
import type { Body } from "./bodies";
import { contactsIn, type Contact } from "./traffic";
import type { Vec } from "./track";
import { AU_KM } from "@planethex/gen/jump";
import { now, later } from "./gameclock";
import { fromNow } from "./tasks";
import type { ShipState } from "./shipstate";
import type { Trip } from "./travel";
import { SHIP } from "./ship";
import { logWith } from "./logarchive";
import { hullLoss } from "./hudlines";

export function hereOf(u: Universe, g: GameState): World {
  return u.byHex.get(g.at)!;
}

/** The world our ship is at, its system and the names in it, and the bodies where they stand at that day and hour. */
interface SystemThen extends SystemView { here: World; bodies: Body[] }

function systemAt(g: GameState, u: Universe, when: { date: string; hour: number }): SystemThen {
  const here = hereOf(u, g), { system, names } = systemOfWorld(u, here, when.date, when.hour);
  return { here, system, names, bodies: bodiesFor(system, names, here) };
}

/** The system as it stood when the clock was last settled: on a trip or a long task, as it set out (its course and shadows were worked from that). */
export const systemAtStart = (g: GameState, u: Universe): SystemThen => systemAt(g, u, g);

/** The system as it is this moment, with the trip or task under way counted, and the game hour. */
export function systemNow(g: GameState, u: Universe): SystemThen & { hr: number } {
  const gNow = now(g);
  return { ...systemAt(g, u, gNow), hr: clockHours(gNow) };
}

/** Whether the ship is clear of the jump shadows: at a body's jump limit, or at a belt or a point in space (after an intercept, or a misjump) outside them all. */
export function shipClear(g: GameState, u: Universe): boolean {
  const loc = g.ship.loc;
  if (loc.mode !== "space" && loc.mode !== "orbit") return loc.mode === "clear";
  const { system, bodies } = systemAtStart(g, u);
  return clearHere(loc, system, bodies);
}

/** How deep in the jump shadows the ship is: 0 clear, 1 inside 100 diameters (DM-4), 2 inside 10 (DM-8; docked, landed or in orbit). */
export function shipShadow(g: GameState, u: Universe): 0 | 1 | 2 {
  const loc = g.ship.loc;
  if (shipClear(g, u)) return 0;
  if (loc.mode !== "space" && loc.mode !== "orbit") return 2;
  const { system, bodies } = systemAtStart(g, u);
  return shadowDepth(loc, system, bodies);
}

/** Where our ship is and how fast it's going: km and km/h from a frame body. */
export function ourState(g: GameState, system: StarSystem, bodies: Body[], frame: string): { p: Vec; v: Vec } {
  const F = positionOf({ mode: "orbit", body: frame }, system, bodies), t = g.ship.trip;
  const at = shipAt(g, system, bodies);
  return { p: [(at.x - F.x) * AU_KM, (at.y - F.y) * AU_KM], v: t ? tripVelocity(t, progress(t), system, bodies) : [0, 0] };
}

/** How high the ship is over a body, km. */
export const heightOver = (g: GameState, system: StarSystem, bodies: Body[], b: Body): number => { const [x, y] = ourState(g, system, bodies, b.key).p; return Math.max(0, Math.hypot(x, y) - b.diameterKm / 2); };

/** A point in open space by a body, kept by it as it moves (km from it). */
export const spot = (frame: string, p: Vec): Location => ({ mode: "space", body: frame, rel: { x: p[0] / AU_KM, y: p[1] / AU_KM } });

/** A tilted lift-off's check, and what it cost her, were the trip's to settle on arriving: said and done now, that trip being given up. */
export function liftoffSettled(ship: ShipState, t: Trip, date: string): ShipState {
  if (!t.liftoff) return ship;
  const hurt = t.damage ?? 0;
  return { ...ship, condition: Math.max(0, ship.condition - hurt / SHIP.hullPoints), log: logWith(ship.log, `${date} Lift-off: ${t.check}${hurt ? `; a scraping lift-off, ${hullLoss(hurt)}` : ""}.`) };
}

/** Stop where we are, in open space, the clock moved on by what was flown. */
export function stopHere(g: GameState, u: Universe): GameState {
  const t = g.ship.trip;
  if (!t) return g;
  const { system, bodies } = systemNow(g, u), at = tripPosition(t, progress(t), system, bodies), moved = later(g, t.hours * progress(t));
  // Stopped by a ship we were chasing or keeping station on: placed from the body her position is kept from, so the
  // two don't drift apart as the bodies orbit (the user's wreck, 12 December 2026: 1.4 million km off in 5 hours).
  const tf = g.ship.target?.track?.frame;
  const near = (tf ? bodies.find((b) => b.key === tf) : undefined) ?? nearestBody(at.x, at.y, bodies).body;
  // A scan still running goes on from now: its hours so far are in the date already.
  const { trip: _done, ...ship } = liftoffSettled(moved.ship, t, moved.date);
  return { ...moved, ship: { ...ship, ...(ship.busy ? { busy: fromNow(ship.busy) } : {}), loc: { mode: "space", body: near.key, x: at.x, y: at.y, rel: { x: at.x - near.x, y: at.y - near.y } } } };
}

/** A ship in the traffic here now, by id. */
export function contactNow(g: GameState, u: Universe, id: string): Contact | undefined {
  if (g.ship.jump) return undefined;
  const { bodies } = systemNow(g, u);
  return contactsIn(u, hereOf(u, g), bodies, now(g)).find((c) => c.id === id);
}
