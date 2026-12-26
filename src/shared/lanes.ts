/**
 * The trade lanes of the sector, after GURPS Far Trader's numbers (trade/fartrader.ts) and the way Traveller Map's
 * trade overlay (PyRoute) lays them: every pair of worlds within 4 parsecs whose Bilateral Trade Number makes a
 * route (minor, BTN 8, and up) sends its ships along the shortest path of short hops between neighbouring worlds,
 * and each hop carries the sum of what passes along it (each pair's ships a day by the Trade Map Key: minor 1,
 * feeder 3, intermediate 10, main 20, major 50), held to what each end's starport can turn round. A hop is a lane,
 * classed by the ships a day it carries in the end: major 10+, main 5+, intermediate 2.5+, feeder 1+, minor less. Neighbours: two worlds
 * within 4 parsecs with no third world nearer to both (a relative neighbourhood graph). Worked out once per universe.
 * A Red Zone is closed to travel (the user's pick 1a, 23 December 2026: an empty one between busy worlds had 21 ships a
 * day): it has no lanes and is nobody's stop, so ships go round it, or jump past it to a neighbour within 4 parsecs.
 *
 * Used by the star map's Trade layer, by the traffic (the lanes' own traders, hop by hop: traffic.ts), and by
 * the markets (busy worlds are well supplied and well sold to: trade/market.ts).
 */
import { parsecs, type Universe, type World } from "./universe";
import { btnOf, routeLabel } from "./trade/fartrader";

export interface Lane {
  a: World;
  b: World;
  parsecs: number;
  btn: number;
  /** "major trade route", "minor route"... */
  label: string;
  /** Ships a day each way, after the ports' caps. */
  ships: number;
}

/** Ships a day a route brings, by its BTN (Trade Map Key). */
export function shipsForBtn(btn: number): number {
  return btn >= 12 ? 50 : btn === 11 ? 20 : btn === 10 ? 10 : btn === 9 ? 3 : btn === 8 ? 1 : 0;
}

/** What a starport can turn round, ships a day (doubled for a world of billions). */
export function portCap(w: World): number {
  const cap = ({ A: 40, B: 15, C: 5, D: 2, E: 0.5 } as Record<string, number>)[w.profile.starport] ?? 0;
  return cap * (w.profile.population >= 9 ? 2 : 1);
}

const MAX_PC = 4;
/** By universe, and worked out again when its worlds grow (the whole galaxy joins sectors in place: universe.ts). */
const cache = new WeakMap<Universe, { n: number; all: Lane[]; byWorld: Map<string, Lane[]> }>();

function build(u: Universe) {
  const ws = u.worlds, n = ws.length;
  const pc = (i: number, j: number) => parsecs(ws[i]!, ws[j]!);
  // Who is near whom (within 4 parsecs; Red Zones left out), and the hops: neighbours with no third world nearer to both.
  const near: number[][] = ws.map(() => []);
  const open = ws.flatMap((w, i) => (w.zone === "R" ? [] : [i]));
  // By hex, so the whole galaxy isn't compared with itself: within 4 parsecs is within 4 columns, and 5 rows.
  const byHex = new Map<string, number[]>();
  for (const i of open) { const k = `${ws[i]!.hex.col},${ws[i]!.hex.row}`, there = byHex.get(k); if (there) there.push(i); else byHex.set(k, [i]); }
  for (const i of open) {
    const { col, row } = ws[i]!.hex;
    for (let c = -MAX_PC; c <= MAX_PC; c++) for (let r = -MAX_PC - 1; r <= MAX_PC + 1; r++) for (const j of byHex.get(`${col + c},${row + r}`) ?? []) if (j !== i && pc(i, j) <= MAX_PC) near[i]!.push(j);
    near[i]!.sort((a, b) => a - b);
  }
  const hops: number[][] = ws.map(() => []);
  for (let i = 0; i < n; i++) {
    for (const j of near[i]!) {
      if (j < i) continue;
      const d = pc(i, j);
      if (near[i]!.some((k) => k !== j && pc(i, k) < d && pc(j, k) < d)) continue;
      hops[i]!.push(j); hops[j]!.push(i);
    }
  }
  // Each trading pair's ships along its shortest path of hops (by parsecs), added up hop by hop.
  const flow = new Map<string, { ships: number; btn: number }>();
  const key = (i: number, j: number) => (i < j ? `${i}-${j}` : `${j}-${i}`);
  for (let s = 0; s < n; s++) {
    const pairs = near[s]!.filter((t) => t > s).map((t) => ({ t, btn: btnOf(ws[s]!, ws[t]!, pc(s, t)) })).filter((x) => shipsForBtn(x.btn) > 0);
    if (!pairs.length) continue;
    // Dijkstra from s, far enough to reach every partner (they're all within 4 parsecs; a path may wind a little further).
    const dist = new Map<number, number>([[s, 0]]), prev = new Map<number, number>(), done = new Set<number>();
    const want = new Set(pairs.map((x) => x.t));
    while (want.size) {
      let best = -1, bd = Infinity;
      for (const [k, d] of dist) if (!done.has(k) && d < bd) { bd = d; best = k; }
      if (best < 0 || bd > MAX_PC * 3) break;
      done.add(best); want.delete(best);
      for (const k of hops[best]!) {
        const d = bd + pc(best, k);
        if (d < (dist.get(k) ?? Infinity)) { dist.set(k, d); prev.set(k, best); }
      }
    }
    for (const { t: tgt, btn } of pairs) {
      if (!prev.has(tgt)) continue;
      const ships = shipsForBtn(btn);
      for (let k = tgt; k !== s; k = prev.get(k)!) {
        const e = key(k, prev.get(k)!), f = flow.get(e) ?? { ships: 0, btn: 0 };
        flow.set(e, { ships: f.ships + ships, btn: Math.max(f.btn, btn) });
      }
    }
  }
  const raw: Lane[] = [...flow].map(([e, f]) => {
    const [i, j] = e.split("-").map(Number) as [number, number];
    return { a: ws[i]!, b: ws[j]!, parsecs: pc(i, j), btn: f.btn, label: routeLabel(f.btn), ships: f.ships };
  });
  // Each port's share: if its lanes bring more than it can turn round, every one of them is cut to fit.
  const total = new Map<string, number>();
  for (const l of raw) for (const w of [l.a, l.b]) total.set(w.at, (total.get(w.at) ?? 0) + l.ships);
  // (A system with no port to speak of doesn't cap anything: ships pass through, refuelling at a gas giant.)
  const scale = (w: World) => { const t = total.get(w.at) ?? 0, cap = portCap(w); return t > 0 && cap > 0 ? Math.min(1, cap / t) : 1; };
  // Its class by what it carries in the end: major 10+ ships a day, main 5+, intermediate 2.5+, feeder 1+, minor less.
  const classOf = (ships: number) => ships >= 10 ? "major trade route" : ships >= 5 ? "main trade route" : ships >= 2.5 ? "intermediate route" : ships >= 1 ? "feeder route" : "minor route";
  const all = raw.map((l) => { const ships = Math.round(l.ships * Math.min(scale(l.a), scale(l.b)) * 100) / 100; return { ...l, ships, label: classOf(ships) }; }).filter((l) => l.ships > 0.01);
  const byWorld = new Map<string, Lane[]>();
  for (const l of all) for (const w of [l.a, l.b]) byWorld.set(w.at, [...(byWorld.get(w.at) ?? []), l]);
  for (const list of byWorld.values()) list.sort((x, y) => y.ships - x.ships);
  return { all, byWorld };
}

function lanes(u: Universe) {
  let hit = cache.get(u);
  if (!hit || hit.n !== u.worlds.length) { hit = { n: u.worlds.length, ...build(u) }; cache.set(u, hit); }
  return hit;
}

/** Every lane in the sector. */
export const allLanes = (u: Universe): readonly Lane[] => lanes(u).all;

/** The lanes into a world, busiest first. */
export const lanesOf = (u: Universe, w: World): readonly Lane[] => lanes(u).byWorld.get(w.at) ?? [];

/** The world at the other end of a lane. */
export const otherEnd = (l: Lane, w: World): World => (l.a === w ? l.b : l.a);

/**
 * The ships a day going our way on a jump from one world to another: the lane between them, or, for a jump that passes
 * over the worlds between, the quietest of the lanes on the way (the best such way, no more than a parsec longer than
 * the jump). 0 off the lanes. For the course planner (route.ts), which keeps to the busiest where courses tie.
 */
export function lanesAlong(u: Universe, a: World, b: World): number {
  const reach = parsecs(a, b) + 1;
  let best = 0;
  const go = (w: World, gone: number, ships: number, seen: readonly World[]) => {
    for (const l of lanesOf(u, w)) {
      const n = otherEnd(l, w), least = Math.min(ships, l.ships), pc = gone + l.parsecs;
      // Busiest first: none after this one can better what is found.
      if (least <= best) break;
      if (n === b) { if (pc <= reach) best = least; continue; }
      if (pc + parsecs(n, b) <= reach && !seen.includes(n)) go(n, pc, least, [...seen, n]);
    }
  };
  go(a, 0, Infinity, [a]);
  return best;
}

/** Ships a day arriving at a world on all its lanes. */
export const arrivalsAt = (u: Universe, w: World): number => lanesOf(u, w).reduce((t, l) => t + l.ships, 0);
