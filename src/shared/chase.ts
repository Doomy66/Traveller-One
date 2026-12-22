/**
 * Targeting and chasing a ship from Piloting (docs/design.md, Ship combat: chasing a ship).
 *
 * - Targeted, a ship's course for the rest of her time in the system is fixed (track.ts) from what the traffic has
 *   her doing then, and kept in the save: from then on every screen reads that one course, and she is in the list
 *   until it ends (she docks, lands or jumps out at the limit) or the target is dropped. Nothing about the traffic
 *   can move her or take her away.
 * - The intercept is worked out once, exactly, in the frame of the body her course is kept by: the earliest time
 *   our ship can be beside her (a standoff of a few thousand km), moving as she moves, with no more than our
 *   Thrust. Two courses are tried for each time: two burns with the switch anywhere (near the fastest a ship can
 *   fly: the time-optimal course keeps full thrust and swings its direction), and a thrust changing steadily (the
 *   energy-optimal rendezvous, ZEM/ZEV guidance: 6·ZEM/t² − 2·ZEV/t). The earliest that fits is flown.
 * - Both courses are formulas of time, so a time skip only reads them further on. The moment she comes within
 *   Very Long range is worked out in advance: the course is flown in two parts, and the first ends there, so a
 *   time skip stops exactly then. The second part ends beside her, and from there we keep station on her course.
 * - Alongside, we can close in. She may get nervous and hail us: then it's ours to decide, let her go or begin
 *   the encounter (Weapons).
 */
import { diceFrom } from "./seeded";
import type { StarSystem } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import { bodyByKey, type Body } from "./bodies";
import { SHIP } from "./ship";
import { KMH2_PER_G, pathState, placeRunHours, placeRunShare, positionOf, type Location, type Path } from "./travel";
import { trackEnd, trackState, type Leg, type Track, type Vec } from "./track";
import type { Contact } from "./traffic";
import { VERY_LONG_KM } from "./distance";

/** Near enough to fight: the most Sensors will start a fight at (Very Long). */
export const CHASE_RANGE_KM = VERY_LONG_KM;
/** Where we keep station on her: a few thousand km off (Medium range), until we close in. */
export const STANDOFF_KM = 5_000;
/** Closed in: a kilometre off her (Adjacent). */
export const CLOSE_KM = 1;

/** A targeted ship: who she is, and her course, fixed when she was targeted (the system she is in, by hex). */
export interface Target {
  id: string;
  at: string;
  name: string;
  kind: Contact["kind"];
  tons: number;
  transponder: boolean;
  mission: string;
  fleet?: Contact["fleet"];
  danger?: Contact["danger"];
  track: Track;
  /** Docked when targeted: her fixed course is to stay there, so the traffic is watched for her leaving, and her new course taken up then (the user's pick 13c, 14 December 2026). */
  docked?: boolean;
  /** A find or a ship beaten in a fight (the contact's own), and the design she was: known for what she is while targeted (the corners run, 18 December 2026: a pinnace read as a Free Trader). */
  derelict?: string;
  design?: string;
}

/**
 * A chase of the target: where it has got to. `to-range` flies the first part of the intercept (it ends as she
 * comes within Very Long range), `to-meet` the rest (it ends beside her), `alongside` keeps station, `closing`
 * closes in, `hailed` holds while she waits for an answer, `close` keeps station a kilometre off.
 */
export interface Chase {
  stage: "to-range" | "to-meet" | "alongside" | "closing" | "hailed" | "close";
  /** The intercept: its path, how long it is (hours), the game hour it was set, and when she comes within range (hours in). */
  path?: Path;
  hours?: number;
  start?: number;
  rangeAt?: number;
  /** Where we sit from her once beside her (km, in her course's frame). */
  off: Vec;
  /** What she said when she hailed us. */
  hail?: string;
}

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
const len = (a: Vec) => Math.hypot(a[0], a[1]);

/** A body's place, AU, by key (the highport's is its world's). */
function framePos(key: string, system: StarSystem, bodies: readonly Body[]): { x: number; y: number } {
  return positionOf({ mode: "orbit", body: key } as Location, system, bodies);
}

/** The km between a ship `r` km from a body's centre and its surface (Track room): nothing to say of a belt, or well out. */
const roomOver = (key: string, r: number, bodies: readonly Body[]): { room?: number } => {
  const b = bodyByKey(bodies, key), room = r - (b?.diameterKm ?? 0) / 2;
  return b?.diameterKm && room < STANDOFF_KM ? { room: Math.max(1, room) } : {};
};

/**
 * Her course from now on, fixed from what the traffic has her doing at game hour `hour` (traffic.ts contactsIn
 * and contactPosition): a run (in from the jump limit, out to it, a shuttle's hop) as she flies it, from rest at
 * her own Thrust, turning over halfway or burning all the way out; or in orbit, going round; or sitting still.
 */
export function trackOf(c: Contact, system: StarSystem, bodies: readonly Body[], hour: number,
  where: (c: Contact, hour: number) => { x: number; y: number }): Track {
  if (c.track) return c.track;
  const at = (l: Location) => positionOf(l, system, bodies);
  if ("from" in c.place) {
    const p = c.place, toKey = p.to.mode === "docked" ? "main" : p.to.body;
    const F = framePos(toKey, system, bodies);
    const a: Vec = [(at(p.from as Location).x - F.x) * AU_KM, (at(p.from as Location).y - F.y) * AU_KM];
    const b: Vec = [(at(p.to as Location).x - F.x) * AU_KM, (at(p.to as Location).y - F.y) * AU_KM];
    const km = len(sub(b, a)), out = p.to.mode === "clear";
    const R = placeRunHours(p, km, c.thrust), f = placeRunShare(p, hour, R);
    const Ts = hour - f * R, d = sub(b, a), legs: Leg[] = [];
    if (out) legs.push({ t0: Ts, t1: Ts + R, p0: a, v0: [0, 0], a: [(2 * d[0]) / (R * R), (2 * d[1]) / (R * R)] });
    else {
      const k = 4 / (R * R), mid: Vec = [a[0] + d[0] / 2, a[1] + d[1] / 2], vmax: Vec = [(2 * d[0]) / R, (2 * d[1]) / R];
      legs.push({ t0: Ts, t1: Ts + R / 2, p0: a, v0: [0, 0], a: [k * d[0], k * d[1]] });
      legs.push({ t0: Ts + R / 2, t1: Ts + R, p0: mid, v0: vmax, a: [-k * d[0], -k * d[1]] });
    }
    const endAt = Ts + R;
    if (out) return { frame: toKey, legs, end: { kind: "jump", at: endAt } };
    if (p.to.mode === "docked") return { frame: toKey, legs, end: { kind: "dock", at: endAt, where: "the highport" } };
    if (p.to.mode === "landed") return { frame: toKey, legs, end: { kind: "land", at: endAt } };
    // In to orbit (a shuttle at the downport's world, a ship where there is no highport): there she stays.
    legs.push({ t0: endAt, t1: Infinity, p0: b, v0: [0, 0], a: [0, 0] });
    return { frame: toKey, legs, end: { kind: "stay", at: Infinity }, ...roomOver(toKey, len(b), bodies) };
  }
  const pl = c.place;
  // In orbit or skimming: round the body she's at, as the traffic turns her (traffic.ts contactPosition).
  if (pl.mode === "orbit" || pl.mode === "skim") {
    const period = Math.max(1.5, pl.km / 4000), w = (Math.PI * 2) / period, th0 = pl.bearing + (hour / period) * Math.PI * 2;
    return { frame: pl.body, legs: [{ t0: hour, t1: Infinity, circle: { r: pl.km, th0, w } }], end: { kind: "stay", at: Infinity }, ...roomOver(pl.body, pl.km, bodies) };
  }
  // Docked, or keeping station at a jump limit: still, where she is.
  const frame = pl.mode === "docked" ? "main" : pl.body, F = framePos(frame, system, bodies), here = where(c, hour);
  return { frame, legs: [{ t0: hour, t1: Infinity, p0: [(here.x - F.x) * AU_KM, (here.y - F.y) * AU_KM], v0: [0, 0], a: [0, 0] }], end: { kind: "stay", at: Infinity } };
}

/** Whether we are keeping station on the ship we intercepted (or nearer still), so that she can be worked on. */
export const keepingStation = (g: { ship: { trip?: { escort?: unknown } | null; chase?: { stage: string } | null } }): boolean =>
  !!g.ship.trip?.escort && ["alongside", "closing", "close", "hailed"].includes(g.ship.chase?.stage ?? "");

/** The target as a contact in the traffic (traffic.ts contactsIn puts her there, in place of the traffic's own). */
export function targetContact(t: Target, hour: number): Contact {
  // Her drive lit while she's thrusting (an orbit's turning aside).
  const lit = t.track.legs.some((l) => !("circle" in l) && hour >= l.t0 && hour < l.t1 && Math.hypot(l.a[0], l.a[1]) > 0);
  // Her course in over, and there she stays.
  const lies = t.track.end.kind === "stay" && t.track.legs.length > 1 && hour >= t.track.legs[t.track.legs.length - 1]!.t0;
  return { id: t.id, name: t.name, kind: t.kind, tons: t.tons, mission: lies ? "in orbit" : t.mission, transponder: t.transponder, thrust: lit ? 1 : 0,
    place: { body: t.track.frame, mode: "space", km: 0, bearing: 0 }, track: t.track, ...(t.fleet ? { fleet: t.fleet } : {}), ...(t.danger !== undefined ? { danger: t.danger } : {}),
    ...(t.derelict ? { derelict: t.derelict } : {}), ...(t.design ? { design: t.design } : {}) };
}

/** Two burns, the first for `s` of `T` hours, from p0 at v0 to p1 at v1: the thrusts (km/h²). */
function burns(p0: Vec, v0: Vec, p1: Vec, v1: Vec, T: number, s: number): { a1: Vec; a2: Vec } {
  const t1 = T * s, t2 = T - t1, det = (t1 * t2 * T) / 2;
  const a1: Vec = [0, 0], a2: Vec = [0, 0];
  for (const k of [0, 1] as const) {
    const dx = p1[k] - p0[k] - v0[k] * T, dv = v1[k] - v0[k];
    // [t1²/2 + t1·t2, t2²/2; t1, t2] · [a1; a2] = [dx; dv]
    a1[k] = (dx * t2 - (dv * t2 * t2) / 2) / det;
    a2[k] = ((t1 * t1) / 2 * dv + t1 * t2 * dv - t1 * dx) / det;
  }
  return { a1, a2 };
}

/** The thrust changing steadily (energy-optimal, ZEM/ZEV): c at the start, plus d an hour. */
function affine(p0: Vec, v0: Vec, p1: Vec, v1: Vec, T: number): { c: Vec; d: Vec } {
  const c: Vec = [0, 0], d: Vec = [0, 0];
  for (const k of [0, 1] as const) {
    const zem = p1[k] - p0[k] - v0[k] * T, zev = v1[k] - v0[k];
    c[k] = (6 * zem) / (T * T) - (2 * zev) / T;
    d[k] = (6 * zev) / (T * T) - (12 * zem) / (T * T * T);
  }
  return { c, d };
}

const SWITCHES = [0.15, 0.25, 0.35, 0.45, 0.5, 0.55, 0.65, 0.75, 0.85];

/** The best course of `T` hours to her (or null, if none is within our thrust): two burns, or a steady change. */
function courseFor(frame: string, p0: Vec, v0: Vec, p1: Vec, v1: Vec, T: number, acc: number): { path: Path; peak: number } | null {
  let best: { path: Path; peak: number } | null = null;
  for (const s of SWITCHES) {
    const b = burns(p0, v0, p1, v1, T, s), peak = Math.max(len(b.a1), len(b.a2));
    if (peak <= acc && (!best || peak < best.peak)) best = { path: { frame, p0, v0, a1: b.a1, a2: b.a2, s, total: T }, peak };
  }
  const f = affine(p0, v0, p1, v1, T), peak = Math.max(len(f.c), len([f.c[0] + f.d[0] * T, f.c[1] + f.d[1] * T]));
  if (peak <= acc && (!best || peak < best.peak)) best = { path: { frame, p0, v0, a1: [0, 0], a2: [0, 0], c: f.c, d: f.d, total: T }, peak };
  return best;
}

/**
 * The intercept: from where we are (km and km/h in her course's frame, at game hour `now`) to a standoff beside her,
 * moving as she moves, as early as our Thrust allows. Or why she can't be caught.
 */
export function intercept(track: Track, now: number, p0: Vec, v0: Vec, thrust = SHIP.thrust):
  { path: Path; hours: number; rangeAt: number; off: Vec } | { why: string } {
  const her0 = trackState(track, now);
  if (!her0) return { why: "She's gone" };
  const acc = thrust * KMH2_PER_G * 0.98;
  if (acc <= 0) return { why: "Our drive is out" };
  // The standoff: on our side of her, as we come up.
  const away = sub(p0, her0.p), dist = len(away);
  const most = Math.min(STANDOFF_KM, track.room ?? STANDOFF_KM), far = Math.min(most, dist);
  const off: Vec = dist > 1 ? [(away[0] / dist) * far, (away[1] / dist) * far] : [most, 0];
  const last = Math.min(trackEnd(track) - now, 400);
  const tryT = (T: number) => {
    const her = trackState(track, now + T);
    if (!her) return null;
    return courseFor(track.frame, p0, v0, [her.p[0] + off[0], her.p[1] + off[1]], her.v, T, acc);
  };
  // The earliest time that fits: times tried from a minute or two up, growing, then narrowed down.
  let lo = 0, hi = 0, found: { path: Path; peak: number } | null = null;
  for (let T = 0.02; T <= last; T *= 1.05) {
    const r = tryT(T);
    if (r) { hi = T; found = r; break; }
    lo = T;
  }
  if (!found) {
    const end = track.end;
    return { why: end.kind === "jump" ? "She'll jump out before we can match her course" : end.kind === "dock" ? `She'll dock at ${end.where ?? "the highport"} before we can match her course`
      : end.kind === "land" ? "She'll land before we can match her course" : "She can't be caught: she's going too fast" };
  }
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2, r = tryT(mid);
    if (r) { hi = mid; found = r; } else lo = mid;
  }
  const path = { ...found.path, total: hi };
  return { path, hours: hi, rangeAt: rangeTime(path, hi, track, now), off };
}

/** Hours into a course when she first comes within Very Long range (0 if she is already). */
export function rangeTime(path: Path, hours: number, track: Track, now: number): number {
  const gap = (t: number) => {
    const her = trackState(track, now + t);
    return her ? len(sub(pathState({ ...path, t0: 0 }, hours, t).p, her.p)) : Infinity;
  };
  if (gap(0) <= CHASE_RANGE_KM) return 0;
  const n = 800;
  let prev = 0;
  for (let i = 1; i <= n; i++) {
    const t = (hours * i) / n;
    if (gap(t) <= CHASE_RANGE_KM) {
      let lo = prev, hi = t;
      for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (gap(mid) <= CHASE_RANGE_KM) hi = mid; else lo = mid; }
      return hi;
    }
    prev = t;
  }
  return hours;
}

/** How long closing in takes, from a standoff to a kilometre off: from rest to rest, at our Thrust. */
export function closeHours(fromKm: number, thrust = SHIP.thrust): number {
  const acc = Math.max(0.1, thrust) * KMH2_PER_G;
  return 2 * Math.sqrt(Math.max(0, fromKm - CLOSE_KM) / acc);
}

/**
 * Whether she gets nervous as we close in, and hails us (house rule): the law always asks what we want; anyone
 * else on 2D 7+, DM+2 if we're running dark, and Unidentified ships on 2D 9+ (they'd rather slip away).
 * `r` gives 0-1. Her words, or null.
 */
export function nervousHail(t: Target, dark: boolean, r: () => number): string | null {
  const roll = diceFrom(r).roll(2);
  const law = /Police|Patrol|Defence|Corvette/.test(t.kind);
  if (law) return `"This is the ${t.name}. You are closing on a patrol vessel. Identify yourself and state your intentions."`;
  if (t.kind === "Unknown") return roll + (dark ? 2 : 0) >= 9 ? `"You there. Sheer off, or we'll take it you mean trouble."` : null;
  if (roll + (dark ? 2 : 0) < 7) return null;
  return dark ? `"Unidentified ship, you've been on our tail with your transponder off. Stand off, or we call the patrol."`
    : `"This is the ${t.name}. You're very close. Is there something you want with us?"`;
}

/**
 * A target docked when we targeted her (pick 13c) has undocked: her course is taken up from now (`track`, from the
 * traffic's contact `c`), with what she is about. A chase on her then sets a fresh intercept (pursuit.ts).
 */
export function undockedTarget(g: import("./game").GameState, tg: Target, c: Contact, track: Track): import("./game").GameState {
  const { docked: _d, ...rest } = tg;
  return { ...g, ship: { ...g.ship, target: { ...rest, track, mission: c.mission } } };
}
