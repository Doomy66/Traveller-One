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
import { possessive } from "./text";
import { type GameState } from "./game";
import { kmText, kmBetween } from "./distance";
import { type StarSystem, starShadowAu } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import { hoursStraight, hoursToStop } from "@planethex/gen/travel";
import { SHIP } from "./ship";
import { bodyByKey, centreOf, isStation, type Body, portOf } from "./bodies";
import { gameNow } from "./clock";
import { paceMs, readSettings } from "./settings";
import { trackEnd, trackState } from "./track";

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
  /**
   * Where, as an offset (AU) from the body, so the point keeps its place by the body as the body moves on its
   * orbit: a point in space near a body (an intercept, chase.ts), or a ship keeping station at a jump limit
   * (traffic.ts). Wins over the mode's own place, and over x and y.
   */
  rel?: { x: number; y: number };
  /**
   * Landed in the wilds to take on water (refuel.ts Wild Refuel), not at a port: on dry ground at the water's edge
   * ("shore"), or out on a frozen sea ("ice"); or anywhere, at a spot marked on the Planet map ("spot": landing.ts).
   */
  site?: "shore" | "ice" | "spot";
  /** Holding at a prospecting site on a belt (prospect.ts): its id; and closed in on the rock for the laser drill. */
  rock?: string;
  closed?: true;
  /**
   * Out at a belt's field (prospect.ts), or at a site of one: the field lies `arc` radians round the belt's ring from
   * the belt's own place (its port, at a main-world belt), and `rel` is from the field, not the body. Kept as an angle,
   * not an offset, so the field keeps to the ring as the belt turns.
   */
  field?: { arc: number; name: string };
  /** At a "spot": where, in the Planet map's net units, and the Pilot check to set down there. */
  spot?: { x: number; y: number; target: 6 | 8 | 10 | 12; base?: boolean;
    /** A corsair base we are at as an enemy, or that stands empty (ground/raid.ts): nobody there does business with us. */
    raid?: true;
    /** Down on open sea, or out on a frozen one: water to pump or ice to melt (refuel.ts). */
    on?: "water" | "ice";
    /** Down near a place a job is about, for going to on foot (sitejobs.ts): what it is. */
    near?: string;
    /** At a safe site the sensors found there (landing.ts searchSite): an ordinary landing. */
    safe?: true;
    /** Set down at a settlement the detailed scan found (planetview.ts Land near it): its people, and how far off it stands, km. */
    town?: { name: string; people: number; km: number } };
}

/** In a berth or down on the ground, anywhere: a starport, a base or the wilds. (At a starport: bases.ts atStarport. Berthed with nothing under way: gameclock.ts berthed.) */
export const isBerthed = (l: { mode: string }): boolean => l.mode === "docked" || l.mode === "landed";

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
  return clearFrom(system, bodies, body.x, body.y, body);
}

/**
 * The nearest point clear of every jump shadow a point (AU) is inside, and of the body's own if one is given (a
 * ship in orbit round it). From open space, it's the way out from where the ship really is.
 */
export function clearFrom(system: StarSystem, bodies: readonly Body[], x: number, y: number, body?: Body): Clear {
  const at = { x: x * AU_KM, y: y * AU_KM };
  const starR = starShadowAu(system) * AU_KM;
  const shadows = [
    { x: 0, y: 0, r: starR, body: null as Body | null },
    ...bodies.filter((b) => b.shadowKm > 0).map((b) => ({ x: b.x * AU_KM, y: b.y * AU_KM, r: b.shadowKm, body: b as Body | null })),
  ].filter((s) => (body && s.body === body) || (at.x - s.x) ** 2 + (at.y - s.y) ** 2 < s.r * s.r);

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
    // A kilometre past the edge, so the place is clear by any reckoning.
    x: (at.x + best.dx * (best.km + (best.km ? 1 : 0))) / AU_KM,
    y: (at.y + best.dy * (best.km + (best.km ? 1 : 0))) / AU_KM,
    km: best.km,
    hoursOut: hoursStraight(best.km, SHIP.thrust),
    inside: shadows.flatMap((s) => (s.body ? [s.body] : [])),
    insideStar: shadows.some((s) => s.body === null),
  };
}

/**
 * A clear point as a place in open space. It is held to the body whose shadow it clears, a moon's giant rather than the
 * moon (a moon goes round its giant, and a point held to it would swing back into the giant's shadow); clear of the
 * star's as well, it is fixed in the system.
 */
export function clearSpot(c: Clear, bodies: readonly Body[]): Location {
  const top = (b: Body): Body => (b.parent ? top(b.parent) : b);
  // Clear of the star's too, it is fixed in the system: the star doesn't move, and a point held to a world close in
  // swings round with it, back into the star's shadow by the time the ship gets there (Ficant, 140-1116). The
  // star's shadow is far wider than any world's, so the world's own is left well behind either way.
  const anchor = c.insideStar ? undefined : c.inside.map(top).sort((a, b) => b.shadowKm - a.shadowKm)[0];
  // The place's body is the one its offset is from (positionOf).
  if (anchor) { const at = centreOf(anchor); return { mode: "space", body: anchor.key, x: c.x, y: c.y, rel: { x: c.x - at.x, y: c.y - at.y } }; }
  return { mode: "space", body: top(nearestBody(c.x, c.y, bodies).body).key, x: c.x, y: c.y };
}

/**
 * A ship's place clear of the jump shadows, fixed once she is there: kept as an offset from its body, so it moves with
 * the body and no further. Worked out afresh each time, the shortest way out flipped from one side of the limit to the
 * other as the bodies moved, and the ship with it (the corners run, 18 December 2026: a wreck left beside us 600,000 km
 * off a few hours later). Any other place, or one already fixed, is returned as it is.
 */
export function clearKept(loc: Location, system: StarSystem, bodies: readonly Body[]): Location {
  const k = loc.mode === "clear" && !loc.rel ? bodyByKey(bodies, loc.body) : undefined;
  if (!k) return loc;
  const b = centreOf(k), c = clearOf(system, bodies, b);
  return { ...loc, rel: { x: c.x - b.x, y: c.y - b.y } };
}

/** Whether a point (AU) is within `share` of a jump shadow's radius of the star or a body. */
function withinShadow(x: number, y: number, system: StarSystem, bodies: readonly Body[], share: number): boolean {
  const px = x * AU_KM, py = y * AU_KM, starR = starShadowAu(system) * AU_KM * share;
  if (px * px + py * py < starR * starR) return true;
  return bodies.some((b) => b.shadowKm > 0 && (px - b.x * AU_KM) ** 2 + (py - b.y * AU_KM) ** 2 < (b.shadowKm * share) ** 2);
}

/** Whether a point (AU) is inside any jump shadow: the star's or a body's (100 diameters). */
export const inShadow = (x: number, y: number, system: StarSystem, bodies: readonly Body[]): boolean => withinShadow(x, y, system, bodies, 1);

/** Whether a point (AU) is within 10 diameters of the star or a body: DM-8 to jump from, not 100 diameters' DM-4 (Companion p149). */
export const inDeepShadow = (x: number, y: number, system: StarSystem, bodies: readonly Body[]): boolean => withinShadow(x, y, system, bodies, 0.1);

/**
 * How deep in the jump shadows the ship is (Companion p149): 0 clear of them; 1 inside 100 diameters, DM-4 to jump;
 * 2 inside 10, DM-8: in orbit (but at a belt), docked or landed, or a point in space that close in.
 */
export function shadowDepth(loc: Location, system: StarSystem, bodies: readonly Body[]): 0 | 1 | 2 {
  if (clearHere(loc, system, bodies)) return 0;
  // A belt casts no shadow of its own: as deep as it lies in others'.
  const b = loc.mode === "orbit" ? bodyByKey(bodies, loc.body) : undefined, belt = b?.kind === "belt" && !b.main;
  if (loc.mode !== "space" && !belt) return 2;
  if (!belt && (loc.x === undefined || loc.y === undefined) && !loc.rel) return 1;
  const p = positionOf(loc, system, bodies);
  return inDeepShadow(p.x, p.y, system, bodies) ? 2 : 1;
}

/**
 * A point in space held to the nearest body whose jump shadow it lies in, so it keeps its place by that body as the
 * body moves on its orbit; fixed in the system if it is in no body's shadow (the user's, 14 December 2026, for lying
 * in wait: a fixed point by a close-in world drifted 100 million km from all its traffic in a fortnight). Any other
 * place (in orbit, docked, already held to a body) is returned as it is.
 */
export function heldInShadow(loc: Location, bodies: readonly Body[]): Location {
  if (loc.mode !== "space" || loc.rel || loc.x === undefined || loc.y === undefined) return loc;
  const px = loc.x * AU_KM, py = loc.y * AU_KM;
  const near = bodies.filter((b) => b.shadowKm > 0)
    .map((b) => ({ b, km: Math.hypot(px - b.x * AU_KM, py - b.y * AU_KM) }))
    .filter((x) => x.km < x.b.shadowKm).sort((a, b) => a.km - b.km)[0];
  if (!near) return loc;
  const at = centreOf(near.b);
  return { ...loc, body: at.key, rel: { x: loc.x - at.x, y: loc.y - at.y } };
}

/** Whether the ship is clear of the jump shadows where it is: out at a body's jump limit, or a point in space clear of them all. */
export function clearHere(loc: Location, system: StarSystem, bodies: readonly Body[]): boolean {
  if (loc.mode === "clear") return true;
  // At a belt, which casts no shadow of its own: clear if it lies outside every other (the star's, mostly).
  const b = loc.mode === "orbit" ? bodyByKey(bodies, loc.body) : undefined;
  if (b && b.kind === "belt" && !b.main) return !inShadow(b.x, b.y, system, bodies);
  if (loc.mode !== "space" || ((loc.x === undefined || loc.y === undefined) && !loc.rel)) return false;
  const p = positionOf(loc, system, bodies);
  return !inShadow(p.x, p.y, system, bodies);
}

/** The body a location is at: docked, the station it is at (a base's, by its key; otherwise the highport). */
export function bodyAt(loc: Location, bodies: readonly Body[]): Body {
  const docked = loc.body === "naval" || loc.body === "scout" ? loc.body : "highport";
  return bodyByKey(bodies, loc.mode === "docked" ? docked : loc.body)
    ?? bodyByKey(bodies, "main") ?? bodies[0]!;
}

/** Where the ship is, AU. */
export function positionOf(loc: Location, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  if (loc.rel) {
    const k = bodyByKey(bodies, loc.body), b = k && centreOf(k);
    if (b) { const f = loc.field ? roundRing(b, loc.field.arc) : b; return { x: f.x + loc.rel.x, y: f.y + loc.rel.y }; }
  }
  if (loc.mode === "space" && loc.x !== undefined && loc.y !== undefined) return { x: loc.x, y: loc.y };
  const at = bodyAt(loc, bodies);
  // Docked is where the station is: the highport on its own orbit round the main world, a base's further out
  // (bodies.ts). It was the world's centre for the highport, so Piloting drew a ship docked there on the planet.
  const body = at.kind === "highport" && at.parent && loc.mode !== "docked" ? at.parent : at;
  if (loc.mode === "clear") {
    const c = clearOf(system, bodies, body);
    return { x: c.x, y: c.y };
  }
  return { x: body.x, y: body.y };
}

/** A point `arc` radians round its ring (about the star) from `p`: a belt's field (prospect.ts). */
export function roundRing(p: { x: number; y: number }, arc: number): { x: number; y: number } {
  const c = Math.cos(arc), s = Math.sin(arc);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** How high our own ship holds in orbit: a point over the body, this far above its surface (km). */
export const ORBIT_KM = 1_000;

/**
 * Where our own ship is, AU: as positionOf, but in orbit it sits ORBIT_KM above the body's surface (east of it,
 * held there), not at its centre: other ships in orbit or
 * skimming are above the surface too, so a gas giant's skimmers come within range as they pass.
 */
export function shipPlace(loc: Location, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  const p = positionOf(loc, system, bodies);
  if (loc.mode !== "orbit" || loc.rel) return p;
  const at = bodyAt(loc, bodies), round = centreOf(at);
  return { x: p.x + (round.diameterKm / 2 + ORBIT_KM) / AU_KM, y: p.y };
}

/** Hours from one place to another, at the ship's Thrust. */
export function tripHours(from: Location, to: Location, system: StarSystem, bodies: readonly Body[]): number {
  const a = positionOf(from, system, bodies), b = positionOf(to, system, bodies);
  const km = kmBetween(a, b);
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
    if (isStation(b)) continue;
    const k = Math.hypot(b.x - x, b.y - y);
    if (k < d) { d = k; best = b; }
  }
  return { body: best, km: d * AU_KM };
}


/** "Docked at Regina Highport", "In orbit round Regina-8", and so on. */
export function describe(loc: Location, bodies: readonly Body[]): string {
  if (loc.mode === "space" && loc.rel) {
    const b = bodyByKey(bodies, loc.body);
    // Holding at a prospecting site on a belt (prospect.ts), or at the belt's field.
    if (b && loc.rock) return `At ${loc.rock.split("|").length > 1 ? `Site ${String.fromCharCode(65 + Number(loc.rock.split("|").pop()))}` : "a site"}, ${loc.field?.name ?? b.name}${loc.closed ? ", closed in on the rock" : ""}`;
    if (b && loc.field) {
      const km = Math.hypot(loc.rel.x, loc.rel.y) * AU_KM;
      return km < 2 ? `At ${loc.field.name}` : `In open space, ${kmText(km)} from ${loc.field.name}`;
    }
    if (b) return `In open space, ${kmText(Math.hypot(loc.rel.x, loc.rel.y) * AU_KM)} from ${b.name}`;
  }
  if (loc.mode === "space" && loc.x !== undefined && loc.y !== undefined) {
    const n = nearestBody(loc.x, loc.y, bodies);
    return `In open space, ${kmText(n.km)} from ${n.body.name}`;
  }
  const name = bodyAt(loc, bodies).name;
  switch (loc.mode) {
    case "docked": return `Docked at ${name}`;
    case "landed": return loc.site === "shore" ? `Landed on the shore, ${name}` : loc.site === "ice" ? `Landed on the ice, ${name}` : loc.site === "spot" ? (loc.spot?.base ? `Landed at the corsair base, ${name}` : loc.spot?.town ? `Landed near ${loc.spot.town.name}, ${name}` : loc.spot?.near ? `Landed out near ${loc.spot.near}, ${name}` : `Landed in the wilds, ${name}`) : `Landed at ${name} starport`;
    case "orbit": return bodyAt(loc, bodies).kind === "belt" && !bodyAt(loc, bodies).main ? `At ${name}` : `In orbit round ${name}`;
    case "clear": return `Clear of the jump shadows near ${name}`;
    default: return name;
  }
}

/** Whether a place is a port: its highport or downport, not a landing site in the wild. */
export const isPort = (to: Location, bodies: readonly Body[]): boolean => to.mode === "docked" || (to.mode === "landed" && !to.site && !!portOf(bodyAt(to, bodies)));

/** The same place? ("main" and the main world's own key are one body.) */
export function samePlace(a: Location, b: Location, bodies: readonly Body[]): boolean {
  if (a.mode !== b.mode || bodyAt(a, bodies) !== bodyAt(b, bodies) || (a.site ?? "") !== (b.site ?? "")) return false;
  if (Math.abs((a.field?.arc ?? 0) - (b.field?.arc ?? 0)) > 1e-12) return false;
  if (a.spot || b.spot) return !!a.spot && !!b.spot && Math.abs(a.spot.x - b.spot.x) < 1e-6 && Math.abs(a.spot.y - b.spot.y) < 1e-6;
  if (a.mode !== "space") return true;
  // Two points in open space: the same only if within a kilometre or so of each other.
  const off = (l: Location) => l.rel ?? { x: (l.x ?? 0) - bodyAt(l, bodies).x, y: (l.y ?? 0) - bodyAt(l, bodies).y };
  const p = off(a), q = off(b);
  return kmBetween(p, q) < 2;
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
  /** The ship's Thrust it was worked out at; changed on the way, it is worked out again (course.ts thrustChanged). Missing in an older save. */
  thrust?: number;
  /** Wall-clock start (ms since 1970) and how long it plays for. */
  realStart: number;
  realMs: number;
  /** Kilometres from start to end. */
  km: number;
  /**
   * The way she already had as it began, m/s, on a course changed under way (changeCourse): `along` the line to its end
   * (less than none: away from it), and `across` it, map axes, shed little by little. None: from rest.
   */
  head?: { along: number; across: [number, number] };
  /** The dice of each jump plotted on the way, by the world it is to (jumping.ts plotTo). */
  plots?: Record<string, number>;
  /** Landing: the Pilot check, rolled on setting out (piloting.ts); a failure costs an hour (already in hours) and hull points. */
  check?: string;
  damage?: number;
  /** The check was a docking's (a failure costs a second approach), not a landing's. */
  docking?: boolean;
  /** Its landing hour slowed to be seen, after a fast-forward from beyond orbit (landingPaced). */
  landPaced?: boolean;
  /**
   * Landing on, or lifting off, a belt's port rock: there is no world to turn to and close on, so a fast-forward
   * plays it in BELT_LAND_FF_MS, straight from the turn to the descent (bridge outside.ts fallPhases).
   */
  beltPort?: boolean;
  /** A lift-off's check (a tilted ship, landing.ts): a failure costs an hour and a hull point. */
  liftoff?: boolean;
  /** A landing in the wild (landing.ts wildLanding): the table's outcome; its hull damage is in `damage`. */
  wild?: import("./landing").WildLanding;
  /**
   * Traffic control, hailed on setting off for a starport (traffic.ts trafficControl): what it said, hours
   * spent holding off the port for a berth (already in hours). `customs`: from a save made before 23 December 2026,
   * customs to come aboard on arrival (inspections are rolled then now: trade/inspection.ts).
   */
  tcLog?: string;
  berthHold?: number;
  /** The toll a corsair base asks of a ship it dislikes (corsairstanding.ts), paid as she lands there. */
  toll?: number;
  /**
   * Hours of it (in `hours`) that aren't flying: the wait for a berth, a failed check's second try, an encounter's work.
   * Kept through a restart of the trip (course.ts restartTrip), as far as they are still to come.
   */
  pad?: number;
  customs?: boolean;
  /**
   * The law on arrival, from a save made on a trip set off before it was rolled on arrival (lawDue): `log` at once; `after`, `court` and `seize` (what a search found) when the
   * search or customs inspection that follows is over (arrive.ts settled), not before.
   */
  law?: { log: string[]; after?: string[]; searchHours?: number; customsHours?: number; whole?: true; more?: number; court?: import("./law").Court; seize?: string[]; by?: import("./trade/contraband").SearchBy };
  /**
   * Bound for a starport (true) or a naval base's station (its name): the law there is rolled once she is in
   * (contraband.ts lawArrives), not as she sets off, so a change of course or cargo jettisoned on the way counts (the
   * user's, 15 December 2026). Traffic control still answers on setting off (berthHold).
   */
  lawDue?: true | string;
  /**
   * A rendezvous (chase.ts): a planned path in the frame of the body she moves with, which brings the ship to
   * where another is going to be, at her speed.
   */
  path?: Path;
  /** Alongside another ship (an old save's way of it: gameclock.ts now keeps station with `escort`). */
  follow?: { f0: number; out: boolean };
  /**
   * Keeping station on another ship (chase.ts): her course (the Track), the game hour the trip began, and where
   * we sit from her (km, in the track's frame): `off0`, closing to `off1` over `closeHours` if we are closing in.
   */
  escort?: { track: import("./track").Track; t0: number; off0: [number, number]; off1?: [number, number]; closeHours?: number };
}

/**
 * A planned path (chase.ts), in the frame of a body (its key): where the ship starts (km from the body) and its
 * speed then (km/h). Either two burns, the first for `s` of the whole (`total` hours: half, in an old save) and the
 * second for the rest, each a constant thrust (km/h²); or a thrust changing steadily, `c` at the start plus `d` an
 * hour (the energy-optimal rendezvous). A trip may fly only part of it, from `t0` hours in.
 */
export interface Path {
  frame: string;
  p0: [number, number];
  v0: [number, number];
  a1: [number, number];
  a2: [number, number];
  s?: number;
  total?: number;
  t0?: number;
  c?: [number, number];
  d?: [number, number];
}

/** Where along a planned path the ship is, t hours into a trip `hours` long: km from the frame body, and km/h. */
export function pathState(path: Path, hours: number, t: number): { p: [number, number]; v: [number, number] } {
  const tau = (path.t0 ?? 0) + t;
  if (path.c && path.d) {
    const { p0, v0, c, d } = path, at = (k: 0 | 1) => ({
      p: p0[k] + v0[k] * tau + (c[k] * tau * tau) / 2 + (d[k] * tau * tau * tau) / 6,
      v: v0[k] + c[k] * tau + (d[k] * tau * tau) / 2,
    });
    const x = at(0), y = at(1);
    return { p: [x.p, y.p], v: [x.v, y.v] };
  }
  const h = (path.total ?? hours) * (path.s ?? 0.5), t1 = Math.min(tau, h), t2 = Math.max(0, tau - h);
  const at = (k: 0 | 1) => {
    const pm = path.p0[k] + path.v0[k] * t1 + (path.a1[k] * t1 * t1) / 2, vm = path.v0[k] + path.a1[k] * t1;
    return { p: pm + vm * t2 + (path.a2[k] * t2 * t2) / 2, v: vm + path.a2[k] * t2 };
  };
  const x = at(0), y = at(1);
  return { p: [x.p, y.p], v: [x.v, y.v] };
}

/** Where we are keeping station, t hours into the trip: km from the track's frame body, and km/h. */
export function escortState(e: NonNullable<Trip["escort"]>, t: number): { p: [number, number]; v: [number, number] } {
  const her = trackState(e.track, e.t0 + t) ?? trackState(e.track, Math.min(e.t0 + t, trackEnd(e.track) - 1e-6)) ?? { p: [0, 0] as [number, number], v: [0, 0] as [number, number] };
  let off = e.off0, dOff: [number, number] = [0, 0];
  if (e.off1 && e.closeHours) {
    const f = Math.min(1, Math.max(0, t / e.closeHours)), s = along(f), ds = f < 1 ? (f < 0.5 ? 4 * f : 4 * (1 - f)) / e.closeHours : 0;
    off = [e.off0[0] + (e.off1[0] - e.off0[0]) * s, e.off0[1] + (e.off1[1] - e.off0[1]) * s];
    dOff = [(e.off1[0] - e.off0[0]) * ds, (e.off1[1] - e.off0[1]) * ds];
  }
  return { p: [her.p[0] + off[0], her.p[1] + off[1]], v: [her.v[0] + dOff[0], her.v[1] + dOff[1]] };
}

/** The body a path is kept by: its world when it's the highport. */
function frameBody(path: Path, bodies: readonly Body[]): Body {
  const b = bodyByKey(bodies, path.frame) ?? bodyByKey(bodies, "main") ?? bodies[0]!;
  return centreOf(b);
}

/** The ship's velocity part-way through a trip, km/h, map axes. */
export function tripVelocity(trip: Trip, p: number, system: StarSystem, bodies: readonly Body[]): [number, number] {
  if (trip.path) return pathState(trip.path, trip.hours, p * trip.hours).v;
  if (trip.escort) return escortState(trip.escort, p * trip.hours).v;
  const a = positionOf(trip.from, system, bodies), b = positionOf(trip.to, system, bodies);
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  if (trip.head) { const { v } = headAt(trip, trip.head, p), [ax, ay] = trip.head.across; return [(((b.x - a.x) / len) * v + ax * (1 - p)) * 3.6, (((b.y - a.y) / len) * v + ay * (1 - p)) * 3.6]; }
  const kmh = speedKms(trip, p) * 3600;
  return [((b.x - a.x) / len) * kmh, ((b.y - a.y) / len) * kmh];
}

/**
 * A trip along a planned path (chase.ts), `hours` long, ending at the place given (in open space, kept by the
 * frame body). Like any other, it plays in real time (unless fast-forwarded).
 */
export function pathTrip(from: Location, to: Location, path: Path, hours: number): Trip {
  const start = pathState(path, hours, 0).p, end = pathState(path, hours, hours).p;
  const km = Math.hypot(end[0] - start[0], end[1] - start[1]);
  return { from, to, hours, realStart: gameNow(), realMs: Math.round(hours * 3_600_000), km, path };
}

export function startTrip(from: Location, to: Location, system: StarSystem, bodies: readonly Body[]): Trip {
  const a = positionOf(from, system, bodies), b = positionOf(to, system, bodies);
  const hours = tripHours(from, to, system, bodies);
  const km = kmBetween(a, b);
  // Real time: an hour of travel is an hour at the console, docking and landing included (the bridge HUD can
  // fast-forward, and the Fast-forward manoeuvres setting does it as the ship sets off: arrive.ts setOff).
  const ground = to.mode === "landed" ? to : from.mode === "landed" ? from : null;
  const beltPort = !!ground && bodyByKey(bodies, ground.body)?.kind === "belt";
  return { from, to, hours, thrust: SHIP.thrust, realStart: gameNow(), realMs: Math.round(hours * 3_600_000), km, ...(beltPort ? { beltPort } : {}) };
}

/**
 * Change course part-way through a trip. The new trip starts where the ship
 * is now, still moving: its time allows for that speed. Along the new line,
 * speed toward the place is a head start (more than can be braked away in
 * time means overshooting and coming back), speed away from it must be killed
 * first; speed across the line is killed too. The new trip keeps the speed it
 * began with (`head`), so the next change of course allows for it as well. The time already flown is the
 * caller's to settle (gameclock.ts later()).
 */
export function changeCourse(trip: Trip, to: Location, system: StarSystem, bodies: readonly Body[], now = gameNow()): Trip {
  const p = progress(trip, now);
  const here = tripPosition(trip, p, system, bodies);
  const from: Location = { mode: "space", body: trip.to.body, x: here.x, y: here.y };
  const next = startTrip(from, to, system, bodies);
  // The ship's velocity (m/s), along the old line or path.
  const [vxh, vyh] = tripVelocity(trip, p, system, bodies);
  const vx = vxh / 3.6, vy = vyh / 3.6;
  // Split along and across the new line.
  const dest = positionOf(to, system, bodies);
  const d = kmBetween(dest, here) * 1000; // m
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
  return { ...next, hours, realMs: Math.round(hours * 3_600_000), ...(trip.plots ? { plots: trip.plots } : {}), ...(d > 0 && (v0 || across) ? { head: { along: v0, across: [vx - v0 * ux, vy - v0 * uy] as [number, number] } } : {}) };
}

/** A trip begun already moving (Trip.head): how far along the line she is part-way through it (0 to 1; before it or past the end while she turns back), her speed along it, m/s, and whether she is braking. */
function headAt(trip: Trip, head: NonNullable<Trip["head"]>, p: number): { s: number; v: number; brakes: boolean } {
  const acc = Math.max(0.01, trip.thrust ?? SHIP.thrust) * 9.81, d = trip.km * 1000, v0 = head.along;
  if (!(d > 0)) return { s: 1, v: 0, brakes: true };
  // Out to jump: burning all the way.
  if (burnsAll(trip)) { const t = p * (-v0 + Math.sqrt(v0 * v0 + 2 * acc * d)) / acc; return { s: (v0 * t + (acc * t * t) / 2) / d, v: v0 + acc * t, brakes: false }; }
  // Two burns, the second braking to rest there: the first towards it, or, too fast to stop in time, back.
  const over = v0 >= 0 && (v0 * v0) / (2 * acc) > d, a = over ? -acc : acc;
  const top = over ? -Math.sqrt(Math.max(0, (v0 * v0) / 2 - acc * d)) : Math.sqrt(acc * d + (v0 * v0) / 2);
  const t1 = (top - v0) / a, t = p * (t1 + Math.abs(top) / acc);
  if (t < t1) { const v = v0 + a * t; return { s: (v0 * t + (a * t * t) / 2) / d, v, brakes: v * a < 0 }; }
  // From the far end backwards: at rest there.
  const left = t1 + Math.abs(top) / acc - t;
  return { s: 1 - (a * left * left) / 2 / d, v: a * left, brakes: true };
}

/** Real ms a fast-forward plays the rest of a trip in: docking, landing or lifting off about twenty (so it can be watched), a trip across the system about four. */
export const ffMs = (t: Trip): number => paceMs(t.km < LOCAL_KM || t.landPaced ? landingMs(t) : 4000);
/** A landing (or docking, or lift-off) fast-forwarded: about twenty seconds, so it can be seen. */
const LANDING_FF_MS = 20_000;
/**
 * The same at a belt's port rock: about ten, the turn and the descent with nothing between (the user's, 10 December
 * 2026: closing on a world that isn't there left the first twelve seconds or so blank).
 */
const BELT_LAND_FF_MS = 10_000;
const landingMs = (t: Trip): number => (t.beltPort ? BELT_LAND_FF_MS : LANDING_FF_MS);

/**
 * A trip from beyond orbit (or another world's ground) down to the ground, played fast (a fast-forward): once into its landing hour, the rest is
 * slowed to play as a landing from orbit does fast-forwarded, so the approach and the descent onto the pad are seen
 * (the user's, 5 December 2026; outside.ts fallOf). Null if there is nothing to change: not such a trip, not yet in
 * its landing hour, already slowed, or playing slower than that anyway.
 */
export function landingPaced(t: Trip, now = gameNow()): Trip | null {
  if (t.landPaced || t.to.mode !== "landed" || t.km < LOCAL_KM) return null;
  const p = progress(t, now), start = Math.max(0, 1 - LANDING_HOURS / t.hours);
  // The settings read last: this is asked every frame of a trip.
  if (p < start || p >= 0.999 || readSettings().fastMode) return null;
  const ms = landingMs(t) * (1 - p) / (1 - start);
  if (t.realMs * (1 - p) >= ms) return null;
  const realMs = ms / (1 - p);
  return { ...t, realMs, realStart: now - p * realMs, landPaced: true };
}

/**
 * The trip fast-forwarded from where it has got to: the rest of it in ffMs, the clock still moving on by all of it.
 * Null if it is nearly over or would play no faster.
 */
export function fastForwardTrip(t: Trip, now = gameNow()): Trip | null {
  const p0 = progress(t, now), ms = ffMs(t);
  if (p0 >= 0.999 || t.realMs * (1 - p0) <= ms + 1) return null;
  const realMs = ms / (1 - p0);
  return { ...t, realMs, realStart: now - p0 * realMs };
}

/** How far through the trip's playing time we are, 0 to 1. */
export function progress(trip: Trip, now = gameNow()): number {
  // A trip of no length (an intercept of a find beside us, "in moments"): there already, not 0/0 = NaN.
  if (!(trip.realMs > 0)) return 1;
  return Math.max(0, Math.min(1, (now - trip.realStart) / trip.realMs));
}

/** How far along the way the ship is: accelerating to halfway, then braking. */
export function along(p: number): number {
  return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
}

/** km/h² for each G of Thrust. */
export const KMH2_PER_G = 9.81e-3 * 3600 * 3600;

/** How long a run of `km` takes another ship at her Thrust: from rest to rest, or burning all the way out to jump. */
export function runHours(km: number, thrust: number, out: boolean): number {
  const acc = Math.max(0.5, thrust || 1) * KMH2_PER_G;
  return out ? Math.sqrt((2 * km) / acc) : 2 * Math.sqrt(km / acc);
}

/** A run between two places as the traffic has it (traffic.ts Contact.place). */
interface Run { to: { mode: Mode }; period?: number; phase?: number; once?: boolean; t0?: number }

/** How long a contact's run of `km` takes her; a short hop (a shuttle to the downport) keeps its own time. The traffic and a targeted ship's fixed course (chase.ts) both go by it, or she would jump when targeted. */
export const placeRunHours = (p: Run, km: number, thrust: number): number =>
  km < LOCAL_KM ? p.period ?? 3 : runHours(km, thrust, p.to.mode === "clear");

/** How much of that time (`R` hours) is gone at a game hour, 0 to 1: once only, or over and over. */
export const placeRunShare = (p: Run, hour: number, R: number): number => {
  if (p.once) return Math.max(0, Math.min(1, p.t0 !== undefined ? (hour - p.t0) / R : hour / R + (p.phase ?? 0)));
  return (((hour / R + (p.phase ?? 0)) % 1) + 1) % 1;
};

/** Speed as a share of the top speed at turnover, 0 to 1. */
export function speedShare(p: number): number {
  return p < 0.5 ? p * 2 : (1 - p) * 2;
}

/** Top speed at turnover, km/s, for a trip burning at the Thrust it was worked out at, and braking. */
export function topSpeedKms(trip: Trip): number {
  const a = (trip.thrust ?? SHIP.thrust) * 9.81; // m/s²
  return (a * Math.sqrt((trip.km * 1000) / a)) / 1000;
}

/** Where the ship is part-way through a trip, AU. */
export function tripPosition(trip: Trip, p: number, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  if (trip.path) {
    const f = frameBody(trip.path, bodies), s = pathState(trip.path, trip.hours, p * trip.hours).p;
    return { x: f.x + s[0] / AU_KM, y: f.y + s[1] / AU_KM };
  }
  if (trip.escort) {
    const f = frameBody({ frame: trip.escort.track.frame } as Path, bodies), s = escortState(trip.escort, p * trip.hours).p;
    return { x: f.x + s[0] / AU_KM, y: f.y + s[1] / AU_KM };
  }
  const a = positionOf(trip.from, system, bodies), b = positionOf(trip.to, system, bodies);
  const s = tripAlong(trip, p);
  return { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s };
}

/** Where our ship is in the system now: under way, or where she lies. */
export function shipAt(g: GameState, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  const t = g.ship.trip;
  return t ? tripPosition(t, progress(t), system, bodies) : shipPlace(g.ship.loc, system, bodies);
}

/** Where a trip is going, said the way a pilot would: "Regina starport", "orbit round Regina-6", "deep space, clear of Regina's jump shadow". */
export function destination(to: Location, bodies: readonly Body[]): string {
  const b = bodyAt(to, bodies);
  const round = centreOf(b);
  switch (to.mode) {
    case "docked": return b.name;
    case "landed": return to.site === "shore" ? `the shore of ${b.name}` : to.site === "ice" ? `the ice of ${b.name}` : to.site === "spot" ? (to.spot?.base ? `the corsair base on ${b.name}` : to.spot?.near ? `the landing near ${to.spot.near}, ${b.name}` : `the marked site on ${b.name}`) : `${b.name} starport`;
    case "orbit": return `orbit round ${b.name}`;
    case "clear": return `deep space, clear of ${possessive(round.name)} jump shadow`;
    default: return "open space";
  }
}

/** Heading out to jump, the ship burns all the way rather than turning over to brake. */
function burnsAll(trip: Trip): boolean {
  return trip.to.mode === "clear";
}

/** How far along the way the ship is for this trip: braking ones as along(), out-to-jump ones accelerating throughout. */
export function tripAlong(trip: Trip, p: number): number {
  if (trip.follow) { const f = trip.follow.f0 + p * (1 - trip.follow.f0); return trip.follow.out ? f * f : along(f); }
  if (trip.head) return headAt(trip, trip.head, p).s;
  return burnsAll(trip) ? p * p : along(p);
}

/** Current speed, km/s, part-way through a trip. */
export function speedKms(trip: Trip, p: number): number {
  if (trip.path) { const v = pathState(trip.path, trip.hours, p * trip.hours).v; return Math.hypot(v[0], v[1]) / 3600; }
  if (trip.escort) { const v = escortState(trip.escort, p * trip.hours).v; return Math.hypot(v[0], v[1]) / 3600; }
  if (trip.follow) {
    // Her speed: the run's length times how fast she moves along it.
    const { f0, out } = trip.follow, f = f0 + p * (1 - f0), runHours = trip.hours / Math.max(1e-6, 1 - f0);
    const dsdf = out ? 2 * f : f < 0.5 ? 4 * f : 4 * (1 - f);
    return (trip.km * dsdf) / runHours / 3600;
  }
  if (trip.head) { const [ax, ay] = trip.head.across; return Math.hypot(headAt(trip, trip.head, p).v, Math.hypot(ax, ay) * (1 - p)) / 1000; }
  const a = (trip.thrust ?? SHIP.thrust) * 9.81;
  if (burnsAll(trip)) return (a * p * Math.sqrt((2 * trip.km * 1000) / a)) / 1000;
  return speedShare(p) * topSpeedKms(trip);
}

/** Accelerating or braking, part-way through a trip. */
export function phaseOf(trip: Trip, p: number): "accelerating" | "braking" | "matching her course" | "alongside her" | "closing in on her" {
  if (trip.path) return p < 0.5 ? "accelerating" : "matching her course";
  if (trip.escort) return trip.escort.off1 && p < 1 ? "closing in on her" : "alongside her";
  if (trip.follow) return "alongside her";
  if (trip.head) return headAt(trip, trip.head, p).brakes ? "braking" : "accelerating";
  return burnsAll(trip) || p < 0.5 ? "accelerating" : "braking";
}

/** What a short local manoeuvre is called, for the HUD, or null for a real trip. */
export function manoeuvre(trip: Trip, bodies: readonly Body[]): string | null {
  if (trip.km >= LOCAL_KM) return null;
  const from = bodyAt(trip.from, bodies), to = bodyAt(trip.to, bodies);
  // In the wilds (a Wild Refuel): on the shore, or out on the ice.
  const wild = (loc: Location) => (loc.site === "ice" ? "the ice" : loc.site === "spot" ? (loc.spot?.base ? "the corsair base" : loc.spot?.near ? `the ground near ${loc.spot.near}` : "the marked site") : "the shore");
  if (trip.to.mode === "landed") return trip.to.site ? `Landing on ${wild(trip.to)}, ${to.name}` : `Landing at ${to.name} starport`;
  if (trip.from.mode === "landed") return trip.from.site ? `Lifting off from ${wild(trip.from)}, ${from.name}` : `Lifting off from ${from.name} starport`;
  if (trip.to.mode === "docked") return `Docking at ${to.name}`;
  if (trip.from.mode === "docked") return `Undocking from ${from.name}`;
  return `Manoeuvring to ${destination(trip.to, bodies)}`;
}
