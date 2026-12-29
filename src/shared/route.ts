/**
 * Courses between systems: fewest jumps, each within the drive, and, when
 * fuel is planned for, only what the tanks allow with refuelling where the
 * ship can (starport fuel, a gas giant to skim with scoops, or water in the wilds of the main world). Used by
 * Astrogation's star map and by Comms' goods guide (markets two jumps out).
 */
import { plottingNow } from "./tasks";
import { builtSystem, parsecs, type Universe, type World } from "./universe";
import { bodiesFor } from "./bases";
import { SHIP } from "./ship";
import type { GameState } from "./game";
import { withLack, portFuel, portFuelReachable, wildWater } from "./refuel";
import { exiledFrom, portFeature } from "./ports";
import { lanesAlong } from "./lanes";

/** What a course must allow for fuel: the tanks, what each parsec burns, and where the ship can fill up. */
export interface FuelPlan {
  capacity: number;
  /** In the tanks now. */
  start: number;
  /** Tons for a jump of so many parsecs (jumpFuel). */
  burn: (pc: number) => number;
  /** Whether the ship can refuel in a system: a port that sells fuel, or a gas giant it can skim. */
  canRefuel: (w: World) => boolean;
  /** Take the shortest way of the fewest jumps, not the trade lanes (Astrogation's switch, ShipState.directCourses). */
  direct?: boolean;
}


/** Fuel for a jump of so many parsecs, to the ton: a tenth of the hull a parsec. The one sum for a jump made, planned or ruled out. */
export const jumpFuel = (pc: number, tons = SHIP.tons): number => Math.round(0.1 * tons * pc);

/**
 * The ship's fuel plan: its tanks, its burn, where it can fill up. Courses are
 * planned as if it sets out with full tanks; Astrogation warns when what is in
 * them won't cover the next jump.
 */
export function fuelPlanFor(g: GameState, u: Universe): FuelPlan {
  return {
    capacity: SHIP.fuelCapacity, start: SHIP.fuelCapacity, burn: (pc) => jumpFuel(pc), direct: !!g.ship.directCourses,
    // Starport fuel (none at a port short of it: ports.ts), a gas giant to skim, or water to take on in the wilds of
    // the main world (refuel.ts; allowed beside a port that sells none).
    // A world that has exiled us: only its gas giants (playtest, 18 December 2026: an escort's course ran through one).
    canRefuel: (w) => { const sells = !!portFuelOf(w), open = !exiledFrom(g, w); return (open && sells && portFuelReachable(w.uwp, w.seed)) || (SHIP.fuelScoops && w.pbg.gasGiants > 0) || (open && wildInSystem(u, w, sells)); },
  };
}

/**
 * Each world's neighbours within `jump` parsecs, worked out once for a set of worlds. Searching every world from every
 * world a course reaches was fine for one sector and took minutes across the whole galaxy (a pick in Astrogation hung
 * the terminal). The worlds are bucketed by hex, so a world's neighbours come from the few hexes round it. Kept until
 * the worlds change: a sector joining the galaxy adds to the same array, hence the count in the key.
 */
let reachMemo: { worlds: readonly World[]; count: number; byJump: Map<number, Map<World, World[]>> } | null = null;
function neighbours(u: Universe, jump: number): Map<World, World[]> {
  if (!reachMemo || reachMemo.worlds !== u.worlds || reachMemo.count !== u.worlds.length) {
    reachMemo = { worlds: u.worlds, count: u.worlds.length, byJump: new Map() };
  }
  const kept = reachMemo.byJump.get(jump);
  if (kept) return kept;
  const byHex = new Map<string, World[]>();
  for (const w of u.worlds) {
    const k = `${w.hex.col},${w.hex.row}`;
    const there = byHex.get(k);
    if (there) there.push(w); else byHex.set(k, [w]);
  }
  const near = new Map<World, World[]>();
  for (const w of u.worlds) {
    const list: World[] = [];
    // A hex within `jump` is at most `jump` columns across and `jump` rows (and the half row columns are offset by) away.
    for (let dc = -jump; dc <= jump; dc++) {
      for (let dr = -jump - 1; dr <= jump + 1; dr++) {
        for (const n of byHex.get(`${w.hex.col + dc},${w.hex.row + dr}`) ?? []) {
          const d = parsecs(w, n);
          if (d > 0 && d <= jump) list.push(n);
        }
      }
    }
    near.set(w, list);
  }
  reachMemo.byJump.set(jump, near);
  return near;
}

/** What a jump along a trade lane counts for, over any number of ships on the lanes: keeping to them comes first. */
const ON_LANE = 1e6;

/**
 * Fewest jumps from a to b that the fuel allows: each jump within `jump`
 * parsecs and no more than is in the tanks, filling up wherever the system
 * can refuel (and before setting out, if here can). A system that can't
 * refuel the ship is only a stop if the tanks hold enough to go on from it.
 *
 * Of the courses that take the fewest, the one with the most of its jumps along trade lanes, then the one whose lanes
 * carry the most ships (lanes.ts lanesAlong; the user's, 22 December 2026); never a jump more for it. With the plan's
 * `direct` (the user's, 23 December 2026: for when not trading), the one of the fewest parsecs, so the least fuel.
 */
export function plotFuelledCourse(u: Universe, a: World, b: World, jump: number, fuel: FuelPlan): World[] | null {
  if (a === b) return [a];
  // `lanes` is how good the way there is, more being better: its trade lanes, or for a direct course the parsecs, less.
  type Step = { w: World; f: number; lanes: number; prev: Step | null };
  const full = (w: World, f: number) => (fuel.canRefuel(w) ? fuel.capacity : f);
  const lanesTo = (s: Step, n: World) => { if (fuel.direct) return s.lanes - parsecs(s.w, n); const ships = lanesAlong(u, s.w, n); return s.lanes + (ships > 0 ? ON_LANE + ships : 0); };
  let frontier: Step[] = [{ w: a, f: full(a, fuel.start), lanes: 0, prev: null }];
  // The most fuel the ship has had on reaching each system in fewer jumps: arriving later with no more is no better.
  const best = new Map<World, number>([[a, frontier[0]!.f]]);
  const near = neighbours(u, jump);
  while (frontier.length) {
    // There in one more jump: from whichever of these has the best of the lanes behind it and ahead.
    let last: Step | null = null, most = -Infinity;
    for (const s of frontier) {
      const d = parsecs(s.w, b);
      if (d > jump || s.f - fuel.burn(d) < -1e-6) continue;
      const lanes = lanesTo(s, b);
      if (lanes > most) { most = lanes; last = s; }
    }
    if (last) {
      const path = [b];
      for (let x: Step | null = last; x; x = x.prev) path.unshift(x.w);
      return path;
    }
    // Each system reached in this many jumps: every arrival that has more fuel, or better lanes, than the others there.
    const next = new Map<World, Step[]>();
    for (const s of frontier) {
      for (const n of near.get(s.w) ?? []) {
        const left = s.f - fuel.burn(parsecs(s.w, n));
        if (left < -1e-6) continue;
        const f = full(n, left);
        if ((best.get(n) ?? -1) >= f) continue;
        const lanes = lanesTo(s, n), there = next.get(n) ?? [];
        if (there.some((x) => x.f >= f && x.lanes >= lanes)) continue;
        next.set(n, [...there.filter((x) => x.f > f || x.lanes > lanes), { w: n, f, lanes, prev: s }]);
      }
    }
    frontier = [...next.values()].flat();
    for (const s of frontier) best.set(s.w, Math.max(best.get(s.w) ?? -1, s.f));
  }
  return null;
}

/** Fewest jumps from a to b, each within `jump` parsecs, whatever the fuel, or null. */
export const plotCourse = (u: Universe, a: World, b: World, jump: number): World[] | null =>
  plotFuelledCourse(u, a, b, jump, { capacity: Infinity, start: Infinity, burn: () => 0, canRefuel: () => false });

/**
 * The worlds a course reaches from `a` in at most `jumps` jumps of `jump` parsecs, each with the fewest jumps it
 * takes (`a` itself 0). Missions and patrons offer work by this, not by a straight line: two jump-3s on the map can be
 * four jumps when there is nothing to stop at between. With a fuel plan (fuelPlanFor: setting out with full tanks), only
 * what the tanks allow, refuelling where the ship can: the course Astrogation would plot, so a world two jumps off by
 * the drive alone but three for the fuel is three.
 */
export function jumpsFrom(u: Universe, a: World, jump: number, jumps: number, fuel?: FuelPlan): Map<World, number> {
  const hops = new Map<World, number>([[a, 0]]);
  const near = neighbours(u, jump);
  const full = (w: World, f: number) => (fuel?.canRefuel(w) ? fuel.capacity : f);
  // The most fuel the ship has had on reaching each system: reaching it again with no more opens nothing new.
  let frontier = [{ w: a, f: fuel ? full(a, fuel.start) : Infinity }];
  const best = new Map<World, number>([[a, frontier[0]!.f]]);
  for (let n = 1; n <= jumps && frontier.length; n++) {
    const next: { w: World; f: number }[] = [];
    for (const s of frontier) for (const x of near.get(s.w) ?? []) {
      const left = fuel ? s.f - fuel.burn(parsecs(s.w, x)) : Infinity;
      if (left < -1e-6) continue;
      if (!hops.has(x)) hops.set(x, n);
      const f = full(x, left);
      if ((best.get(x) ?? -1) >= f) continue;
      best.set(x, f);
      next.push({ w: x, f });
    }
    frontier = next;
  }
  return hops;
}

let reached: { u: Universe; a: World; jump: number; map: Map<World, number> } | null = null;
/** jumpsFrom to three jumps by the drive, as the Market asks it for every good: a world with nothing to stop at on the way isn't "2 jumps" off. */
export function jumpsWithin3(u: Universe, a: World, jump: number): Map<World, number> {
  if (reached?.u !== u || reached.a !== a || reached.jump !== jump) reached = { u, a, jump, map: jumpsFrom(u, a, jump, 3) };
  return reached.map;
}

/**
 * Days a job allows (the user's, 5 December 2026): nine a jump (a week in jump, getting to and from the jump points,
 * refuelling), there and, for one reported back where it was given, back again; and some for the work there. No fewer
 * than `least`, the job's own. A day more for every jump on top of either (the user's, 17 December 2026: the limits were
 * too tight).
 */
export const DAYS_A_JUMP = 9;
const SPARE_A_JUMP = 1;
export function jobDays(least: number, jumps: number, work: number, back = false): number {
  const n = Math.max(1, jumps) * (back ? 2 : 1);
  return Math.max(least, DAYS_A_JUMP * n + work) + SPARE_A_JUMP * n;
}

/** Our jump as a reach to look round in: a parsec at least. */
export const reachOf = (g: GameState): number => Math.max(1, jumpRange(g));

/**
 * The ship jobs are picked, timed and paid for, whatever we fly (the user's, 23 December 2026): Jump-2, and Thrust 2
 * where the flying counts (a system survey, patrons.ts systemSurvey). A better drive finishes early, for more jobs a
 * year; before, it was only sent further in the same time. A shorter jump goes by its own.
 */
export const JOB_JUMP = 2, JOB_THRUST = 2;

/** The jump a job's worlds are looked for with, on our fuel: ours (`ours`), to JOB_JUMP; all of ours where that reaches nothing. */
function jobJump(u: Universe, from: World, ours: number, fuel: FuelPlan): number {
  const yard = Math.min(ours, JOB_JUMP);
  return yard === ours || jumpsFrom(u, from, yard, 1, fuel).size > 1 ? yard : ours;
}

/** The worlds a job from here can be for, `from` with them, each with the jumps it counts as (jobJump). */
export function jobSystems(u: Universe, g: GameState, from: World, jumps: number, ours = reachOf(g)): Map<World, number> {
  const fuel = fuelPlanFor(g, u);
  return jumpsFrom(u, from, jobJump(u, from, ours, fuel), jumps, fuel);
}

/** The course a job between two worlds is timed and paid by: a JOB_JUMP ship's (jobJump), else our own; null with neither. Never Astrogation's direct one, so its switch changes no job. */
export function jobCourse(u: Universe, g: GameState, a: World, b: World): World[] | null {
  const fuel = { ...fuelPlanFor(g, u), direct: false }, ours = reachOf(g), yard = jobJump(u, a, ours, fuel);
  return plotFuelledCourse(u, a, b, yard, fuel) ?? (yard < ours ? plotFuelledCourse(u, a, b, ours, fuel) : null);
}

/** The longest jump we can make (parsecs): no longer than that of a ship in our charge (escort.ts), who comes with us. */
export const jumpRange = (g: GameState): number =>
  Math.min(SHIP.jump, ...(g.ship.patrons ?? []).map((p) => (p.taken && !p.done && p.mission.escort ? p.mission.escort.jump : SHIP.jump)));

let stopsMemo: { key: string; stops: World[] } = { key: "", stops: [] };
/**
 * The systems on the way, after the one the ship is in: to the course plotted (or being plotted) in Astrogation, else
 * to the system picked there (`picked`, a hex), by the fewest jumps the fuel allows. Comms' Route view and the
 * rumours on the route (Contacts and the bridge HUD, in green) use it.
 */
export function routeStopsOf(u: Universe, g: GameState, picked: string | null): World[] {
  const plot = plottingNow(g)?.plot ?? g.ship.plot;
  const dest = plot ? plot.dest ?? plot.to : picked;
  const here = u.byHex.get(g.at), to = dest ? u.byHex.get(dest) : undefined;
  if (!here || !to || to === here) return [];
  const jump = jumpRange(g), key = `${here.at}|${to.at}|${jump}|${SHIP.fuelCapacity}|${g.ship.directCourses ? "direct" : "lanes"}|${u.worlds.length}|${(g.ship.exiled ?? []).join()}`;
  if (stopsMemo.key !== key) stopsMemo = { key, stops: (plotFuelledCourse(u, here, to, jump, fuelPlanFor(g, u)) ?? []).slice(1) };
  return stopsMemo.stops;
}

/** The next jump's system: where the plot made (or being made) goes, else the first stop to the system picked. Null if none is marked. */
export function nextStopOf(u: Universe, g: GameState, picked: string | null): World | null {
  const plot = plottingNow(g)?.plot ?? g.ship.plot;
  return (plot ? u.byHex.get(plot.to) : routeStopsOf(u, g, picked)[0]) ?? null;
}

/**
 * Whether any world or moon in a world's system has water or ice to take on in the wilds (refuel.ts wildWater), for the
 * course planner: its other bodies too, not the main world alone (the user's, 20 December 2026: Enos's second world has
 * water, and the planner sent the ship the long way round). `portSells`: the main world's port sells fuel, so ships take
 * it on there, not in its wilds. Each system built once, not kept (universe.ts builtSystem); only the answer is.
 */
const wildMemo = new Map<string, boolean>();
export function wildInSystem(u: Universe, w: World, portSells: boolean): boolean {
  const key = `${w.at}|${w.systemSeed}|${portSells}`;
  let has = wildMemo.get(key);
  if (has === undefined) {
    const { system, names } = builtSystem(u, w, "001-1100");
    has = bodiesFor(system, names, w).some((b) => { const x = wildWater(b, system, portSells); return !!x && "kind" in x; });
    wildMemo.set(key, has);
  }
  return has;
}

/**
 * The fuel a world's main starport sells, for its class (portFuel) and its feature (ports.ts): a port short of fuel
 * sells none, one short of refined fuel only unrefined. A feature is for good, so courses and Astrogation count it.
 */
export function portFuelOf(w: World): "refined" | "unrefined" | null {
  return withLack(portFuel(w.profile.starport), portFeature(w)?.lacks);
}
