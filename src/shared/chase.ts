/**
 * Chasing a ship from Piloting (docs/design.md, Ship combat: attacking other ships). Her run is known (traffic.ts:
 * from where to where, at her own Thrust, speeding up and slowing down), so the course is a rendezvous: the
 * earliest moment we can be where she will be, at her speed, flying two burns of half the trip each, at our Thrust.
 * Everything is worked out in the frame of the body she moves with, and the course is kept by it as it orbits.
 *
 * The chase keeps her through the traffic's six-hour watches (traffic.ts contactsIn). Once she is within Very
 * Long range (50,000 km: near enough to hail and fight at Weapons), any time skip stops there and the ship keeps
 * closing in real time.
 */
import type { StarSystem } from "@planethex/gen/system";
import { AU_KM } from "@planethex/gen/jump";
import type { Body } from "./bodies";
import type { GameState } from "./game";
import { SHIP } from "./ship";
import { bodyAt, pathState, pathTrip, positionOf, progress, tripPosition, tripVelocity, type Location, type Path, type Trip } from "./travel";
import { contactFrame, contactTrack, runNow, type Contact } from "./traffic";
import { gameNow } from "./clock";

/** Near enough to fight: the most Weapons will start a fight at (Very Long). */
export const CHASE_RANGE_KM = 50_000;

/** A ship being chased: who, the system's clock the course was worked out at, and whether she has come within range. */
export interface Chase {
  contact: Contact;
  date: string;
  hour: number;
  inRange?: boolean;
  /** We've met her and kept (or tried to keep) alongside her: done once. */
  following?: boolean;
}

/**
 * Once we've met her, alongside her to the end of her run (a ship under way: she goes on, and so do we), ending
 * in orbit where she docks or lands, or at the jump limit she jumps from. Null if she isn't under way, or the run
 * is all but over.
 */
export function alongside(c: Contact, system: StarSystem, bodies: readonly Body[], hour: number): Trip | null {
  const run = runNow(c, (l) => positionOf(l, system, bodies), hour);
  if (!run || run.f0 > 0.98) return null;
  const end: Location = run.to.mode === "docked" || run.to.mode === "landed" ? { mode: "orbit", body: run.to.mode === "docked" ? "main" : run.to.body } : run.to;
  const a = positionOf(run.from, system, bodies), b = positionOf(end, system, bodies);
  const hours = (1 - run.f0) * run.hours;
  return { from: run.from, to: end, hours, realStart: gameNow(), realMs: Math.round(hours * 3_600_000), km: Math.hypot(a.x - b.x, a.y - b.y) * AU_KM, follow: { f0: run.f0, out: run.out } };
}

/** km/h² for each G of Thrust. */
const KMH2_PER_G = 9.81e-3 * 3600 * 3600;

/**
 * Two burns of half the time each that take the ship from p0 at v0 to p1 at v1 in `hours` (constant thrust in
 * each, any direction): the thrusts, km/h². With both speeds nil it's the usual turn-over-halfway trip.
 */
function burns(p0: [number, number], v0: [number, number], p1: [number, number], v1: [number, number], hours: number): { a1: [number, number]; a2: [number, number] } {
  const h = hours / 2;
  const a1: [number, number] = [0, 0], a2: [number, number] = [0, 0];
  for (const k of [0, 1] as const) {
    const dx = p1[k] - p0[k] - v0[k] * hours, dv = v1[k] - v0[k];
    a1[k] = dx / (h * h) - (0.5 * dv) / h;
    a2[k] = (1.5 * dv) / h - dx / (h * h);
  }
  return { a1, a2 };
}

/**
 * A course to meet her, matching her speed: from where the ship is (at rest, or under way at the speed it has).
 * `hour` is the traffic's game hour now. Or why she can't be caught (gone to jump first, or always faster).
 */
export function interceptCourse(c: Contact, g: GameState, system: StarSystem, bodies: readonly Body[], hour: number): { trip: Trip; to: Location } | { why: string } {
  const where = (l: Location) => positionOf(l, system, bodies);
  const frameLoc = contactFrame(c), frame = bodyAt(frameLoc, bodies);
  const f = frame.kind === "highport" && frame.parent ? frame.parent : frame;
  const rel = (p: { x: number; y: number }): [number, number] => [(p.x - f.x) * AU_KM, (p.y - f.y) * AU_KM];
  // Where we are, and how fast we're going (km/h), in her frame.
  const t0 = g.ship.trip;
  const p0 = rel(t0 ? tripPosition(t0, progress(t0), system, bodies) : where(g.ship.loc));
  const v0: [number, number] = t0 ? tripVelocity(t0, progress(t0), system, bodies) : [0, 0];
  // Where she will be, and how fast she'll be going.
  const track = contactTrack(c, where, hour);
  const herAt = (h: number) => { const p = track(hour + h); return p ? rel(p) : null; };
  const herV = (h: number): [number, number] | null => {
    const a = herAt(Math.max(0, h - 0.005)), b = herAt(h + 0.005);
    return a && b ? [(b[0] - a[0]) / 0.01, (b[1] - a[1]) / 0.01] : null;
  };
  const acc = SHIP.thrust * KMH2_PER_G * 0.98;
  const fits = (hours: number): { a1: [number, number]; a2: [number, number] } | null | "gone" => {
    const p1 = herAt(hours), v1 = herV(hours);
    if (!p1 || !v1) return "gone";
    const b = burns(p0, v0, p1, v1, hours);
    return Math.hypot(...b.a1) <= acc && Math.hypot(...b.a2) <= acc ? b : null;
  };
  // The earliest meeting: trip lengths tried from a few minutes up, growing, then narrowed down.
  let lo = 0, hi = 0, found: { a1: [number, number]; a2: [number, number] } | null = null;
  for (let h = 0.05; h < 400; h *= 1.06) {
    const r = fits(h);
    if (r === "gone") return { why: "She'll be gone, into jump, before we can reach her" };
    if (r) { hi = h; found = r; break; }
    lo = h;
  }
  if (!found) return { why: "She can't be caught: she's going too fast" };
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2, r = fits(mid);
    if (r && r !== "gone") { hi = mid; found = r; } else lo = mid;
  }
  const path: Path = { frame: f.key, p0, v0, a1: found.a1, a2: found.a2 };
  const end = pathState(path, hi, hi).p;
  const at = (p: [number, number]): Location => ({ mode: "space", body: f.key, x: f.x + p[0] / AU_KM, y: f.y + p[1] / AU_KM, rel: { x: p[0] / AU_KM, y: p[1] / AU_KM } });
  return { trip: pathTrip(at(p0), at(end), path, hi), to: at(end) };
}
