/**
 * Where the ship is within a system, and getting about it: to any body, into
 * orbit, docking at the highport, landing at a starport, and out clear of the
 * jump shadows to jump.
 *
 * Travel times are PlanetHex's (gen/travel.ts) at the ship's Thrust: turning
 * over halfway to arrive at rest, or burning all the way when heading out to
 * jump. Clearing the shadows uses the same method as PlanetHex's
 * clearOfShadows, keeping the heading as well so the ship can be drawn there.
 */
import type { StarSystem } from "@planethex/gen/system";
import { starShadowAu } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import { hoursStraight, hoursToStop } from "@planethex/gen/travel";
import { SHIP } from "./ship";
import { bodyByKey, type Body } from "./bodies";
import { gameNow } from "./clock";

/**
 * docked: at the highport. landed: at a world's or moon's starport.
 * orbit: in orbit round a body. clear: out past the jump shadows near a body.
 * space: somewhere in open space (after an inaccurate jump), at x, y.
 */
export type Mode = "docked" | "landed" | "orbit" | "clear" | "space";

export interface Location {
  mode: Mode;
  /** A body key (see bodies.ts), or "main" for the main world; for space, the body it was aiming for. */
  body: string;
  /** For space: where, AU, star at the origin. */
  x?: number;
  y?: number;
}

/** A trip shorter than this goes nowhere on the map: docking, landing and the like. */
export const LOCAL_KM = 1000;

/** Hours to land at a starport, or lift off to orbit. */
export const LANDING_HOURS = 1;
/** Hours to dock at, or undock from, the highport. */
export const DOCKING_HOURS = 0.5;

export interface Clear {
  /** Where the ship is once clear, AU. */
  x: number;
  y: number;
  /** How far that is from the body. */
  km: number;
  /** Hours out from orbit, burning all the way. */
  hoursOut: number;
  /** The bodies whose shadows had to be cleared. */
  inside: Body[];
  insideStar: boolean;
}

const HEADINGS = 360;

/**
 * The nearest point clear of every jump shadow a ship at this body is inside:
 * always the body's own, its giant's for a moon, the star's where the body
 * orbits inside it, and any other that happens to reach this far.
 */
export function clearOf(system: StarSystem, bodies: readonly Body[], body: Body): Clear {
  const at = { x: body.x * AU_KM, y: body.y * AU_KM };
  const starR = starShadowAu(system) * AU_KM;
  const shadows = [
    { x: 0, y: 0, r: starR, body: null as Body | null },
    ...bodies.filter((b) => b.shadowKm > 0).map((b) => ({ x: b.x * AU_KM, y: b.y * AU_KM, r: b.shadowKm, body: b as Body | null })),
  ].filter((s) => s.body === body || (at.x - s.x) ** 2 + (at.y - s.y) ** 2 < s.r * s.r);

  let best = { km: 0, dx: 1, dy: 0 };
  if (shadows.length) {
    best.km = Infinity;
    for (let i = 0; i < HEADINGS; i++) {
      const a = (i / HEADINGS) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      let far = 0;
      for (const s of shadows) {
        const px = at.x - s.x, py = at.y - s.y;
        const along = px * dx + py * dy;
        const inside = px * px + py * py - s.r * s.r;
        far = Math.max(far, -along + Math.sqrt(Math.max(0, along * along - inside)));
      }
      if (far < best.km) best = { km: far, dx, dy };
    }
  }
  return {
    x: (at.x + best.dx * best.km) / AU_KM,
    y: (at.y + best.dy * best.km) / AU_KM,
    km: best.km,
    hoursOut: hoursStraight(best.km, SHIP.thrust),
    inside: shadows.flatMap((s) => (s.body ? [s.body] : [])),
    insideStar: shadows.some((s) => s.body === null),
  };
}

/** The body a location is at (the highport when docked). */
export function bodyAt(loc: Location, bodies: readonly Body[]): Body {
  return bodyByKey(bodies, loc.mode === "docked" ? "highport" : loc.body)
    ?? bodyByKey(bodies, "main") ?? bodies[0]!;
}

/** Where the ship is, AU. */
export function positionOf(loc: Location, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  if (loc.mode === "space" && loc.x !== undefined && loc.y !== undefined) return { x: loc.x, y: loc.y };
  const at = bodyAt(loc, bodies);
  // The highport is in orbit round the main world: docked is where orbiting is.
  const body = at.kind === "highport" && at.parent ? at.parent : at;
  if (loc.mode === "clear") {
    const c = clearOf(system, bodies, body);
    return { x: c.x, y: c.y };
  }
  return { x: body.x, y: body.y };
}

/** Hours from one place to another, at the ship's Thrust. */
export function tripHours(from: Location, to: Location, system: StarSystem, bodies: readonly Body[]): number {
  const a = positionOf(from, system, bodies), b = positionOf(to, system, bodies);
  const km = Math.hypot(a.x - b.x, a.y - b.y) * AU_KM;
  // Out to jump the ship burns all the way; anywhere else it arrives at rest.
  let hours = to.mode === "clear" ? hoursStraight(km, SHIP.thrust) : hoursToStop(km, SHIP.thrust);
  if (from.mode === "landed") hours += LANDING_HOURS;
  if (to.mode === "landed") hours += LANDING_HOURS;
  if (from.mode === "docked") hours += DOCKING_HOURS;
  if (to.mode === "docked") hours += DOCKING_HOURS;
  return hours;
}

/** The body nearest a point, and how far away, km. */
export function nearestBody(x: number, y: number, bodies: readonly Body[]): { body: Body; km: number } {
  let best = bodies[0]!, d = Infinity;
  for (const b of bodies) {
    if (b.kind === "highport") continue;
    const k = Math.hypot(b.x - x, b.y - y);
    if (k < d) { d = k; best = b; }
  }
  return { body: best, km: d * AU_KM };
}

const kmWords = (km: number) => km >= AU_KM * 0.1 ? `${(km / AU_KM).toFixed(2)} AU` : km >= 1e6 ? `${(km / 1e6).toFixed(1)}M km` : `${Math.round(km).toLocaleString()} km`;

/** "Docked at Regina Highport", "In orbit round Regina-8", and so on. */
export function describe(loc: Location, bodies: readonly Body[]): string {
  if (loc.mode === "space" && loc.x !== undefined && loc.y !== undefined) {
    const n = nearestBody(loc.x, loc.y, bodies);
    return `In open space, ${kmWords(n.km)} from ${n.body.name}`;
  }
  const name = bodyAt(loc, bodies).name;
  switch (loc.mode) {
    case "docked": return `Docked at ${name}`;
    case "landed": return `Landed at ${name} starport`;
    case "orbit": return `In orbit round ${name}`;
    case "clear": return `Clear of the jump shadows near ${name}`;
    default: return name;
  }
}

/** The same place? ("main" and the main world's own key are one body.) */
export function samePlace(a: Location, b: Location, bodies: readonly Body[]): boolean {
  return a.mode === b.mode && bodyAt(a, bodies) === bodyAt(b, bodies);
}

/**
 * A manoeuvre under way. It plays out in real time on the bridge and the
 * Piloting map, with the game clock running; the bridge HUD can fast-forward
 * the rest of it.
 */
export interface Trip {
  from: Location;
  to: Location;
  /** Game hours the trip takes. */
  hours: number;
  /** Wall-clock start (ms since 1970) and how long it plays for. */
  realStart: number;
  realMs: number;
  /** Kilometres from start to end. */
  km: number;
  /** Landing: the Pilot check, rolled on setting out (piloting.ts); a failure costs an hour (already in hours) and hull points. */
  check?: string;
  damage?: number;
  /**
   * Traffic control, hailed on setting off for a starport (market.ts trafficControl): what it said, hours
   * spent holding off the port for a berth (already in hours), and whether customs inspect the ship on arrival.
   */
  tcLog?: string;
  berthHold?: number;
  customs?: boolean;
  /**
   * The law on arrival at a starport (trade/contraband.ts arrivalLaw), rolled on setting off: lines for
   * the log, hours of a police search (a task on arrival), and a court case if contraband was found.
   */
  law?: { log: string[]; searchHours?: number; court?: import("./game").Court; seize?: number[] };
}

export function startTrip(from: Location, to: Location, system: StarSystem, bodies: readonly Body[]): Trip {
  const a = positionOf(from, system, bodies), b = positionOf(to, system, bodies);
  const hours = tripHours(from, to, system, bodies);
  const km = Math.hypot(a.x - b.x, a.y - b.y) * AU_KM;
  // Real time: an hour of travel is an hour at the console (the bridge HUD can
  // fast-forward). Docking, undocking, landing and lifting off go nowhere on
  // the map; they play out in about twenty seconds, and the clock still moves
  // on by the full time.
  const realMs = km < LOCAL_KM ? Math.min(20_000, hours * 3600 * 1000) : Math.round(hours * 3600 * 1000);
  return { from, to, hours, realStart: gameNow(), realMs, km };
}

/**
 * Change course part-way through a trip. The new trip starts where the ship
 * is now, still moving: its time allows for that speed. Along the new line,
 * speed toward the place is a head start (more than can be braked away in
 * time means overshooting and coming back), speed away from it must be killed
 * first; speed across the line is killed too. The time already flown is the
 * caller's to settle (game.ts later()).
 */
export function changeCourse(trip: Trip, to: Location, system: StarSystem, bodies: readonly Body[], now = gameNow()): Trip {
  const p = progress(trip, now);
  const here = tripPosition(trip, p, system, bodies);
  const from: Location = { mode: "space", body: trip.to.body, x: here.x, y: here.y };
  const next = startTrip(from, to, system, bodies);
  // The ship's velocity (m/s), along the old line.
  const a0 = positionOf(trip.from, system, bodies), b0 = positionOf(trip.to, system, bodies);
  const len0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1;
  const speed = speedKms(trip, p) * 1000;
  const vx = ((b0.x - a0.x) / len0) * speed, vy = ((b0.y - a0.y) / len0) * speed;
  // Split along and across the new line.
  const dest = positionOf(to, system, bodies);
  const d = Math.hypot(dest.x - here.x, dest.y - here.y) * AU_KM * 1000; // m
  const ux = d > 0 ? (dest.x - here.x) / Math.hypot(dest.x - here.x, dest.y - here.y) : 0, uy = d > 0 ? (dest.y - here.y) / Math.hypot(dest.x - here.x, dest.y - here.y) : 0;
  const v0 = vx * ux + vy * uy, across = Math.abs(vy * ux - vx * uy);
  const acc = SHIP.thrust * 9.81;
  let secs: number;
  if (to.mode === "clear") {
    // Out to jump: burning all the way, no need to stop.
    secs = (-v0 + Math.sqrt(v0 * v0 + 2 * acc * d)) / acc;
  } else if (v0 >= 0 && (v0 * v0) / (2 * acc) <= d) {
    // A head start: on up to a top speed, then brake to arrive at rest.
    const top = Math.sqrt(acc * d + (v0 * v0) / 2);
    secs = (2 * top - v0) / acc;
  } else {
    // Overshooting, or heading away: stop first, then come back from where it comes to rest.
    const back = v0 >= 0 ? (v0 * v0) / (2 * acc) - d : d + (v0 * v0) / (2 * acc);
    secs = Math.abs(v0) / acc + 2 * Math.sqrt(back / acc);
  }
  secs += across / acc;
  const hours = secs / 3600 + (to.mode === "landed" ? LANDING_HOURS : to.mode === "docked" ? DOCKING_HOURS : 0);
  return { ...next, hours, realMs: next.km < LOCAL_KM ? Math.min(20_000, hours * 3_600_000) : Math.round(hours * 3_600_000) };
}

/** How far through the trip's playing time we are, 0 to 1. */
export function progress(trip: Trip, now = gameNow()): number {
  return Math.max(0, Math.min(1, (now - trip.realStart) / trip.realMs));
}

/** How far along the way the ship is: accelerating to halfway, then braking. */
export function along(p: number): number {
  return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
}

/** Speed as a share of the top speed at turnover, 0 to 1. */
export function speedShare(p: number): number {
  return p < 0.5 ? p * 2 : (1 - p) * 2;
}

/** Top speed at turnover, km/s, for a trip burning at the ship's Thrust and braking. */
export function topSpeedKms(trip: Trip): number {
  const a = SHIP.thrust * 9.81; // m/s²
  return (a * Math.sqrt((trip.km * 1000) / a)) / 1000;
}

/** Where the ship is part-way through a trip, AU. */
export function tripPosition(trip: Trip, p: number, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  const a = positionOf(trip.from, system, bodies), b = positionOf(trip.to, system, bodies);
  const s = tripAlong(trip, p);
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
}

/** Where a trip is going, said the way a pilot would: "Regina starport", "orbit round Regina-6", "deep space, clear of Regina's jump shadow". */
export function destination(to: Location, bodies: readonly Body[]): string {
  const b = bodyAt(to, bodies);
  const round = b.kind === "highport" && b.parent ? b.parent : b;
  switch (to.mode) {
    case "docked": return b.name;
    case "landed": return `${b.name} starport`;
    case "orbit": return `orbit round ${b.name}`;
    case "clear": return `deep space, clear of ${round.name}'s jump shadow`;
    default: return "open space";
  }
}

/** Heading out to jump, the ship burns all the way rather than turning over to brake. */
function burnsAll(trip: Trip): boolean {
  return trip.to.mode === "clear";
}

/** How far along the way the ship is for this trip: braking ones as along(), out-to-jump ones accelerating throughout. */
export function tripAlong(trip: Trip, p: number): number {
  return burnsAll(trip) ? p * p : along(p);
}

/** Current speed, km/s, part-way through a trip. */
export function speedKms(trip: Trip, p: number): number {
  const a = SHIP.thrust * 9.81;
  if (burnsAll(trip)) return (a * p * Math.sqrt((2 * trip.km * 1000) / a)) / 1000;
  return speedShare(p) * topSpeedKms(trip);
}

/** Accelerating or braking, part-way through a trip. */
export function phaseOf(trip: Trip, p: number): "accelerating" | "braking" {
  return burnsAll(trip) || p < 0.5 ? "accelerating" : "braking";
}

/** What a short local manoeuvre is called, for the HUD, or null for a real trip. */
export function manoeuvre(trip: Trip, bodies: readonly Body[]): string | null {
  if (trip.km >= LOCAL_KM) return null;
  const from = bodyAt(trip.from, bodies), to = bodyAt(trip.to, bodies);
  if (trip.to.mode === "landed") return `Landing at ${to.name} starport`;
  if (trip.from.mode === "landed") return `Lifting off from ${from.name} starport`;
  if (trip.to.mode === "docked") return `Docking at ${to.name}`;
  if (trip.from.mode === "docked") return `Undocking from ${from.name}`;
  return `Manoeuvring to ${destination(trip.to, bodies)}`;
}
