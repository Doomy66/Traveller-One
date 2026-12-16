/**
 * Where our ship is: the system she is in as it stands now, her place and speed in it, how deep in its jump shadows,
 * and stopping her where she is. Worked from the game and the universe alone, for either window and any rule.
 */
import type { Universe, World } from "./universe";
import type { GameState } from "./game";
import { systemOfWorld } from "./universe";
import { clockHours } from "./calendar";
import { clearHere, shadowDepth, shipPlace, positionOf, tripPosition, progress, tripVelocity, nearestBody } from "./travel";
import { bodiesFor } from "./bases";
import { running, areaCentre, inSearchArea, areaKm } from "./missionplay";
import { areaRel } from "./missions";
import type { StarSystem } from "@planethex/gen/system";
import type { Body } from "./bodies";
import { now, later } from "./game";
import { contactsIn } from "./traffic";
import type { Vec } from "./track";
import { AU_KM } from "@planethex/gen/jump";
import type { Location } from "./travel";
import type { Contact } from "./traffic";

export function hereOf(u: Universe, g: GameState): World {
  return u.byHex.get(g.at)!;
}

/** Whether the ship is clear of the jump shadows: at a body's jump limit, or at a point in space (after an intercept, or a misjump) outside them all. */
export function shipClear(g: GameState, u: Universe): boolean {
  const loc = g.ship.loc;
  if (loc.mode !== "space") return loc.mode === "clear";
  const here = hereOf(u, g), { system, names } = systemOfWorld(u, here, g.date, g.hour);
  return clearHere(loc, system, bodiesFor(system, names, here));
}

/** How deep in the jump shadows the ship is: 0 clear, 1 inside 100 diameters (DM-4), 2 inside 10 (DM-8; docked, landed or in orbit). */
export function shipShadow(g: GameState, u: Universe): 0 | 1 | 2 {
  const loc = g.ship.loc;
  if (shipClear(g, u)) return 0;
  if (loc.mode !== "space") return 2;
  const here = hereOf(u, g), { system, names } = systemOfWorld(u, here, g.date, g.hour);
  return shadowDepth(loc, system, bodiesFor(system, names, here));
}

/** The search area the ship is stopped in, still to be searched (centre AU, radius km), for Piloting's map to frame. */
export function searchAreaHere(g: GameState, u: Universe): { x: number; y: number; km: number } | null {
  if (g.ship.trip || g.ship.jump) return null;
  const here = hereOf(u, g), { system, bodies } = nowSystem(g, u), at = shipPlace(g.ship.loc, system, bodies);
  for (const p of running(g)) {
    const r = p.mission.rescue;
    if (!r || r.at !== g.at || r.found) continue;
    const c = areaCentre(r, bodies, areaRel(u, here, r));
    if (c && inSearchArea(r, c, at)) return { ...c, km: areaKm(r) };
  }
  return null;
}

/** The system as it is now, for the chase's sums: its bodies, and the game hour. */
export function nowSystem(g: GameState, u: Universe): { system: StarSystem; bodies: Body[]; hr: number } {
  const here = hereOf(u, g), gNow = now(g), { system, names } = systemOfWorld(u, here, gNow.date, gNow.hour);
  return { system, bodies: bodiesFor(system, names, here), hr: clockHours(gNow) };
}

/** Where our ship is and how fast it's going: km and km/h from a frame body. */
export function ourState(g: GameState, system: StarSystem, bodies: Body[], frame: string): { p: Vec; v: Vec } {
  const F = positionOf({ mode: "orbit", body: frame }, system, bodies), t = g.ship.trip;
  const at = t ? tripPosition(t, progress(t), system, bodies) : shipPlace(g.ship.loc, system, bodies);
  return { p: [(at.x - F.x) * AU_KM, (at.y - F.y) * AU_KM], v: t ? tripVelocity(t, progress(t), system, bodies) : [0, 0] };
}

/** A point in open space by a body, kept by it as it moves (km from it). */
export const spot = (frame: string, p: Vec): Location => ({ mode: "space", body: frame, rel: { x: p[0] / AU_KM, y: p[1] / AU_KM } });

/** Stop where we are, in open space, the clock moved on by what was flown. */
export function stopHere(g: GameState, u: Universe): GameState {
  const t = g.ship.trip;
  if (!t) return g;
  const { system, bodies } = nowSystem(g, u), at = tripPosition(t, progress(t), system, bodies), moved = later(g, t.hours * progress(t));
  // Stopped by a ship we were chasing or keeping station on: placed from the body her position is kept from, so the
  // two don't drift apart as the bodies orbit (the user's wreck, 12 December 2026: 1.4 million km off in 5 hours).
  const tf = g.ship.target?.track?.frame;
  const near = (tf ? bodies.find((b) => b.key === tf) : undefined) ?? nearestBody(at.x, at.y, bodies).body;
  const { trip: _done, ...ship } = moved.ship;
  return { ...moved, ship: { ...ship, loc: { mode: "space", body: near.key, x: at.x, y: at.y, rel: { x: at.x - near.x, y: at.y - near.y } } } };
}

/** A ship in the traffic here now, by id. */
export function contactNow(g: GameState, u: Universe, id: string): Contact | undefined {
  if (g.ship.jump) return undefined;
  const { bodies } = nowSystem(g, u);
  return contactsIn(u, hereOf(u, g), bodies, now(g)).find((c) => c.id === id);
}
