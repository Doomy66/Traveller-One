/**
 * A ship's course through a system, fixed once she is targeted (chase.ts): where she will be, and how fast she
 * will be going, at any game hour, worked out from formulas, never by stepping time. Every screen reads the same
 * course, so a targeted ship is always in one place, and a time skip only reads it further on.
 *
 * Positions are km from a body (the frame), which carries the course with it as it orbits; speeds are km/h.
 * The course is a run of legs, each either a constant thrust from a starting point and speed, or a circle round
 * the frame (a ship in orbit). After the last leg she has docked, landed, jumped, or she stays where she is.
 */

export type Vec = [number, number];

export type Leg =
  /** Constant thrust (km/h², nil to drift or sit still), from p0 at v0, from game hour t0 to t1 (Infinity: for good). */
  | { t0: number; t1: number; p0: Vec; v0: Vec; a: Vec }
  /** Round the frame body: radius km, the angle at t0 (radians), and radians an hour. */
  | { t0: number; t1: number; circle: { r: number; th0: number; w: number } };

export interface Track {
  /** The body the course is kept by (a body key, "main" for the main world). */
  frame: string;
  legs: Leg[];
  /** How it ends: docking or landing (where she goes out of reach), jumping out at the limit, or staying put. */
  end: { kind: "dock" | "land" | "jump" | "stay"; at: number; where?: string };
}

/** The game hour her course ends (Infinity if she stays). */
export const trackEnd = (t: Track): number => (t.end.kind === "stay" ? Infinity : t.end.at);

/** Where she is, and how fast she is going, at a game hour; null once she has docked, landed or jumped. */
export function trackState(t: Track, h: number): { p: Vec; v: Vec } | null {
  if (h > trackEnd(t) + 1e-9) return null;
  const legs = t.legs;
  if (!legs.length) return null;
  // The leg under way then (before the first: the first, as she was; after the last: where the last left her).
  let leg = legs[0]!;
  for (const l of legs) { if (h >= l.t0) leg = l; else break; }
  const dt = Math.max(0, Math.min(h, leg.t1) - leg.t0);
  if ("circle" in leg) {
    const { r, th0, w } = leg.circle, th = th0 + w * dt;
    return { p: [r * Math.cos(th), r * Math.sin(th)], v: [-r * w * Math.sin(th), r * w * Math.cos(th)] };
  }
  const p: Vec = [leg.p0[0] + leg.v0[0] * dt + (leg.a[0] * dt * dt) / 2, leg.p0[1] + leg.v0[1] * dt + (leg.a[1] * dt * dt) / 2];
  const v: Vec = [leg.v0[0] + leg.a[0] * dt, leg.v0[1] + leg.a[1] * dt];
  // Past a leg's end with nothing after it, she has come to the end of the run: there, at that speed's end (rest).
  return h > leg.t1 && leg === legs[legs.length - 1] ? { p, v: [0, 0] } : { p, v };
}

/** How hard she is thrusting at a game hour (km/h²): for checks that she never moves faster than her drive allows. */
export function trackThrust(t: Track, h: number): number {
  let leg = t.legs[0];
  for (const l of t.legs) { if (h >= l.t0) leg = l; else break; }
  if (!leg) return 0;
  if ("circle" in leg) return leg.circle.r * leg.circle.w * leg.circle.w;
  return Math.hypot(leg.a[0], leg.a[1]);
}
