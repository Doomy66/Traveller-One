/**
 * What can be seen and walked to on the ground of a fight: straight lines from square to square, stopped by walls, shut
 * doors and tall things (house rule 1, docs/ground-combat.md); cover (Core p77); and the shortest way anywhere.
 */
import { inAir, OPEN, METRES, SIDES, type Door, type Field } from "./field";

/** The part of a fight that changes the ground: doors standing open. */
export interface Doors { open: Record<number, true>; locked: Record<number, true> }
export interface Cover { what: string; protection: number }

/** Whether a side of a square is clear: nothing there, or a door that is open. */
export function clearBetween(f: Field, d: Doors, a: number, b: number): boolean {
  const e = f.between(a, b);
  return e === OPEN || (e >= 0 && !!d.open[e]);
}

/** The squares a straight line crosses, ends included, or null if it is stopped. Places are in squares, a square's middle at a half. */
function crossed(f: Field, d: Doors, level: number, x0: number, y0: number, x1: number, y1: number): number[] | null {
  let x = Math.floor(x0), y = Math.floor(y0), at = f.at(level, x, y);
  const ex = Math.floor(x1), ey = Math.floor(y1), out = [at], dx = x1 - x0, dy = y1 - y0, sx = Math.sign(dx), sy = Math.sign(dy);
  let tx = dx ? ((sx > 0 ? x + 1 : x) - x0) / dx : Infinity, ty = dy ? ((sy > 0 ? y + 1 : y) - y0) / dy : Infinity;
  const over = (i: number) => i >= 0 && !f.squares[i]!.thing?.tall;
  for (let n = 0; at >= 0 && n < 500; n++) {
    if (x === ex && y === ey) return out;
    if (Math.abs(tx - ty) < 1e-9) {
      // Through a corner: open if it is open round either side.
      const to = f.at(level, x + sx, y + sy), a = f.at(level, x + sx, y), b = f.at(level, x, y + sy);
      if (to < 0 || !((over(a) && clearBetween(f, d, at, a) && clearBetween(f, d, a, to)) || (over(b) && clearBetween(f, d, at, b) && clearBetween(f, d, b, to)))) return null;
      x += sx; y += sy; at = to; tx += Math.abs(1 / dx); ty += Math.abs(1 / dy);
    } else {
      const next = tx < ty ? f.at(level, x + sx, y) : f.at(level, x, y + sy);
      if (next < 0 || !clearBetween(f, d, at, next)) return null;
      if (tx < ty) { x += sx; tx += Math.abs(1 / dx); } else { y += sy; ty += Math.abs(1 / dy); }
      at = next;
    }
    if (!(x === ex && y === ey) && !over(at)) return null;
    out.push(at);
  }
  return null;
}

/** How high somebody on a grav belt fights from, m (house rule 27): over a ship's back, and near enough to shoot. */
export const ALOFT = 15;
/** What a square stops the view with from the air: a crag, a ship, or a roof. */
const heightOf = (f: Field, i: number): number => { const s = f.squares[i]!; return f.rooms[s.room]!.open ? s.thing?.height ?? (s.thing?.tall ? 3 : 0) : 3; };
/** Whether somebody in the air and somebody on the ground see each other: out of doors, and nothing between tall enough at that slant. */
function overhead(f: Field, up: number, down: number): boolean {
  const a = f.squares[up]!, b = f.squares[down]!, n = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  if (!f.rooms[b.room]!.open) return false;
  for (let k = 1; k < n; k++) { const i = f.at(b.level, Math.round(b.x + ((a.x - b.x) * k) / n), Math.round(b.y + ((a.y - b.y) * k) / n)); if (i >= 0 && heightOf(f, i) > 1 + ((ALOFT - 1) * k) / n) return false; }
  return true;
}

/** The squares between two that see each other, both included, from the first to the second; null if they don't. The same both ways. */
export function line(f: Field, d: Doors, a: number, b: number): number[] | null {
  const p = f.squares[a]!, q = f.squares[b]!;
  if (f.sky && (p.level === f.sky.level || q.level === f.sky.level)) {
    if (p.level === q.level) return a === b ? [a] : [a, b];
    const up = p.level === f.sky.level;
    return (up ? q : p).level === f.sky.over && overhead(f, up ? a : b, up ? b : a) ? [a, b] : null;
  }
  if (p.level !== q.level) return null;
  if (a === b) return [a];
  const [s, e] = a < b ? [p, q] : [q, p], got = crossed(f, d, s.level, s.x + 0.5, s.y + 0.5, e.x + 0.5, e.y + 0.5);
  return got && a > b ? got.reverse() : got;
}

/** Metres between the middles of two squares on a level, or one in the air and one on the ground. */
export const metres = (f: Field, a: number, b: number): number => Math.hypot((f.squares[a]!.x - f.squares[b]!.x) * METRES, (f.squares[a]!.y - f.squares[b]!.y) * METRES, inAir(f, a) !== inAir(f, b) ? ALOFT : 0);
/** Side by side, corners included: within close combat's two metres (Core p76), as nobody stands at the middle of a square. */
export const beside = (f: Field, d: Doors, a: number, b: number): boolean => a !== b && f.squares[a]!.level === f.squares[b]!.level && Math.max(Math.abs(f.squares[a]!.x - f.squares[b]!.x), Math.abs(f.squares[a]!.y - f.squares[b]!.y)) === 1 && !!line(f, d, a, b);

/** Whether a door can be opened or shut from a square: in the doorway, or beside it along the wall (the user's, 27 December 2026), on either side. */
export const atDoor = (f: Field, d: Doors, door: Door, at: number): boolean => door.between.some(([a, b]) => at === a || at === b || ([[a, b], [b, a]] as const).some(([near, far]) => {
  const n = f.squares[near]!, o = f.squares[far]!, p = f.squares[at]!;
  return beside(f, d, at, near) && (p.x - n.x) * (o.x - n.x) + (p.y - n.y) * (o.y - n.y) === 0;
}));

/** Cover from the edge of a doorway or a corner: a stone wall's, on the book's table (Core p78). */
const CORNER: Cover = { what: "the corner", protection: 8 };
const NEAR = [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const;
/**
 * What somebody at `to` has between them and `from` (Core p77): the thing just in front of them or that they stand at, or
 * a corner that hides part of their square. The best of them only. Nothing against somebody beside them.
 */
export function coverAt(f: Field, d: Doors, from: number, to: number): Cover | null {
  // Nothing on the ground is cover from above, and there is none in the air.
  if (inAir(f, from) || inAir(f, to)) return null;
  const way = line(f, d, from, to);
  if (!way || way.length < 2 || beside(f, d, from, to)) return null;
  const front = f.squares[way[way.length - 2]!]!.thing, own = f.squares[to]!.thing, a = f.squares[from]!, b = f.squares[to]!;
  const best = [front, own].filter((t) => !!t).sort((p, q) => q.protection - p.protection)[0];
  const corner = NEAR.some(([dx, dy]) => !crossed(f, d, a.level, a.x + 0.5, a.y + 0.5, b.x + dx, b.y + dy)) ? CORNER : null;
  return best && (!corner || best.protection >= corner.protection) ? { what: best.what, protection: best.protection } : corner;
}

/** Cover within a step (diving for it: Core p76): the best thing on or next to a square, or a wall. */
export function coverNear(f: Field, i: number): Cover | null {
  const s = f.squares[i]!;
  let best: Cover | null = s.thing ? { what: s.thing.what, protection: s.thing.protection } : null;
  for (const [dx, dy] of SIDES) { const j = f.at(s.level, s.x + dx, s.y + dy), t = j >= 0 && f.between(i, j) === OPEN ? f.squares[j]!.thing : undefined; if (t && t.protection > (best?.protection ?? 0)) best = { what: t.what, protection: t.protection }; }
  return best;
}

const ROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** The metres a change of level costs: a climb or a lift's ride, one Minor Action. */
export const LEVEL_COST = 6;
/** Metres somebody on a grav belt flies with a Minor Action: 100 km/h, what the Central Supply Catalogue (p97) calls cruising. */
export const FLIGHT = 55;
export interface Step { to: number; cost: number; door?: number }
/**
 * The steps from a square: metres each, double over difficult ground (Core p75: half as far). Corners are cut only where
 * both ways round are clear. With `through`, shut doors that aren't locked count as steps too, with the door to open.
 */
export function stepsFrom(f: Field, d: Doors, i: number, through = false): Step[] {
  const air = inAir(f, i), s = f.squares[i]!, out: Step[] = [], free = (j: number) => j >= 0 && !f.squares[j]!.thing?.solid;
  for (const [dx, dy] of ROUND) {
    const j = f.at(s.level, s.x + dx, s.y + dy);
    if (!free(j)) continue;
    let door: number | undefined;
    if (dx && dy) {
      const a = f.at(s.level, s.x + dx, s.y), b = f.at(s.level, s.x, s.y + dy);
      if (!(free(a) && free(b) && clearBetween(f, d, i, a) && clearBetween(f, d, a, j) && clearBetween(f, d, i, b) && clearBetween(f, d, b, j))) continue;
    } else if (!clearBetween(f, d, i, j)) {
      const e = f.between(i, j);
      if (!through || e < 0 || d.locked[e]) continue;
      door = e;
    }
    out.push({ to: j, cost: METRES * (dx && dy ? Math.SQRT2 : 1) * (f.squares[j]!.thing ? 2 : 1) * (air ? LEVEL_COST / FLIGHT : 1), ...(door !== undefined ? { door } : {}) });
  }
  for (const l of f.links) if (l.a === i || l.b === i) out.push({ to: l.a === i ? l.b : l.a, cost: LEVEL_COST });
  return out;
}

export interface Ways { cost: Map<number, number>; from: Map<number, Step & { via: number }> }
/**
 * What has been worked out of a place with its doors as they stand, and is asked for many times a turn: each square's steps (with
 * the shut doors barred, and to be opened), what is seen from it (1 not, 2 seen), and how it does as a post. For the last few
 * ways the doors have stood, as a walk only thought of opens some of them.
 */
interface Kept { steps: [Step[][], Step[][]]; views: Map<number, Uint8Array>; worth: Map<number, number> }
const kept = new WeakMap<Field, Map<string, Kept>>(), WAYS_KEPT = 4;
function keptOf(f: Field, d: Doors): Kept {
  const doors = `${Object.keys(d.open).join()}|${Object.keys(d.locked).join()}`;
  let all = kept.get(f), k = all?.get(doors);
  if (!all) kept.set(f, all = new Map());
  // The one asked for last goes last, and the one longest unasked for goes.
  if (k) { all.delete(doors); all.set(doors, k); }
  else { all.set(doors, k = { steps: [[], []], views: new Map(), worth: new Map() }); if (all.size > WAYS_KEPT) all.delete(all.keys().next().value!); }
  return k;
}
/** What is seen from a square: `line`, for asking about many others from the one. */
export function viewFrom(f: Field, d: Doors, a: number): (b: number) => boolean {
  const { views } = keptOf(f, d);
  let v = views.get(a);
  if (!v) views.set(a, v = new Uint8Array(f.squares.length));
  const got = v;
  return (b) => (got[b] ||= line(f, d, a, b) ? 2 : 1) === 2;
}
/** The squares either side of a room's doors that are in it. */
export const doorwaysOf = (f: Field, room: number): number[] => f.doors.filter((x) => !x.outer).flatMap((x) => x.between.flat()).filter((i) => f.squares[i]!.room === room);
/** How good each square of a room is to hold it from: with its doors in sight, better from behind something, and not in the way in. */
export function postWorth(f: Field, d: Doors, ins: readonly number[]): (i: number) => number {
  const { worth } = keptOf(f, d);
  return (i) => {
    let v = worth.get(i);
    if (v === undefined) worth.set(i, v = ins.reduce((t, x) => t + (x === i || beside(f, d, x, i) ? -3 : line(f, d, x, i) ? 2 + (coverAt(f, d, x, i) ? 2 : 0) : 0), 0) / ins.length);
    return v;
  };
}
/** The cheapest way to everywhere within `most` metres. `shut`: squares nobody may cross. A door to open counts as a Minor Action's walk. `to`: the one square asked about, which is as far as it looks. `shy`: squares worth going round, SHY metres each of them (the way back unseen); `cost` counts that in. */
const SHY = 10;
export function waysFrom(f: Field, d: Doors, start: number, o: { most?: number; shut?: ReadonlySet<number>; through?: boolean; to?: number; shy?: ReadonlySet<number> } = {}): Ways {
  const cost = new Map([[start, 0]]), from: Ways["from"] = new Map(), done = new Set<number>(), heap: [number, number][] = [[0, start]];
  const push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i && heap[(i - 1) >> 1]![0] > heap[i]![0]) { const p = (i - 1) >> 1; [heap[p], heap[i]] = [heap[i]!, heap[p]!]; i = p; } };
  const pop = () => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { heap[0] = last; for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l; if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i]!, heap[m]!]; i = m; } } return top; };
  const steps = keptOf(f, d).steps[o.through ? 1 : 0];
  while (heap.length) {
    const [c, i] = pop();
    if (done.has(i)) continue;
    done.add(i);
    if (i === o.to) break;
    for (const s of (steps[i] ??= stepsFrom(f, d, i, o.through))) {
      const n = c + s.cost + (s.door !== undefined ? 6 : 0) + (o.shy?.has(s.to) ? SHY : 0);
      if (o.shut?.has(s.to) || n > (o.most ?? Infinity) + 1e-9 || n >= (cost.get(s.to) ?? Infinity)) continue;
      cost.set(s.to, n); from.set(s.to, { ...s, via: i }); push([n, s.to]);
    }
  }
  return { cost, from };
}
/** The metres on foot from a square to everywhere, with nobody about and any door to be opened: how a place hangs together. */
export const reachedFrom = (f: Field, start: number, most?: number): Ways["cost"] => waysFrom(f, { open: {}, locked: {} }, start, { through: true, ...(most !== undefined ? { most } : {}) }).cost;
/** Those squares, the nearest first. */
export const nearestFirst = (cost: Ways["cost"]): number[] => [...cost].sort((a, b) => a[1] - b[1]).map(([i]) => i);
/** Squares for people to stand on, each used once: the nearest free ones to a square that will do, and any one in a room. */
export function posts(field: Field, random: () => number): { near: (i: number, n: number, ok?: (j: number) => boolean) => number[]; somewhere: (room: number) => number | undefined } {
  const taken = new Set<number>(), free = (j: number) => !field.squares[j]!.thing && !taken.has(j);
  return {
    near: (i, n, ok = () => true) => { const out = nearestFirst(reachedFrom(field, i)).filter((j) => free(j) && ok(j)).slice(0, n); for (const j of out) taken.add(j); return out; },
    somewhere: (room) => { const all = field.rooms[room]!.squares.filter(free), j = all[Math.floor(random() * all.length)]; if (j !== undefined) taken.add(j); return j; },
  };
}
/** The steps of the way to a square, in order. */
export function wayTo(w: Ways, to: number): Step[] {
  const out: Step[] = [];
  for (let at = to; w.from.has(at);) { const s = w.from.get(at)!; out.push(s); at = s.via; }
  return out.reverse();
}

/** Every square seen from some, for the fog on the screen. */
export function seenFrom(f: Field, d: Doors, from: readonly number[]): Set<number> {
  const out = new Set<number>(), views = from.map((i) => ({ level: f.squares[i]!.level, up: inAir(f, i), sees: viewFrom(f, d, i) }));
  for (const s of f.squares) if (views.some((v) => (v.level === s.level || v.up) && v.sees(s.i))) out.add(s.i);
  return out;
}
