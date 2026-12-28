/**
 * The ground a fight is on (docs/ground-combat.md): squares of 1.5 metres (Core p73) on one or more levels, what stands
 * between them, what is on them, and the ways from level to level. Whatever it was made from (a ship's floor plan here; a
 * base or open country later), the fight knows only this. It never changes: doors opened and clouds of smoke are the
 * fight's (fight.ts). Made again from its source when a save is read, so it isn't kept in one.
 */
import { accessCells, joinsDecks } from "@shipdesign/floorplan/check";
import { edgesOf, baseKey, CELL, HALVES, isSlanted, parseCell, cornersOf, CORRIDOR, toHalf, type EdgeFixture, type FloorPlan, type SquareFixture } from "@shipdesign/floorplan/plan";
import { footprint, symbolById } from "@shipdesign/floorplan/symbols";
import { wallRuns } from "@shipdesign/floorplan/solid";
import { mixedUnit } from "../seeded";

export const METRES = 1.5;

/** Something on a square: whether it can be walked over (slowly) or not at all, seen over, and what it stops hidden behind (Core p78). */
export interface Thing { what: string; solid: boolean; tall: boolean; protection: number; /** How high it stands, m, where somebody might look over it from the air. */ height?: number; /** What it looks like in 3D, where that isn't plain from what it is and the room it is in (terminal/groundthings.ts): a kind of model, or the designer's piece. */ look?: string; /** Which way its back is, in quarter turns from north, where it matters. */ turn?: number }
export interface Square { i: number; level: number; x: number; y: number; room: number; thing?: Thing }
export interface Room { id: number; /** The plan's component ("bridge", "cargo", "~corridor"). */ kind: string; name: string; level: number; squares: number[]; /** Out of doors, or open to it, where there is nothing to breathe. */ airless?: true; /** Nothing overhead: somebody with a grav belt can go up. */ open?: true }
/** A door or an iris valve (airtight: Core p162), the pairs of squares it stands between. `outer`: one side is outside. */
export interface Door { id: number; iris: boolean; level: number; outer: boolean; between: [number, number][] }
/** A way between levels. `up`: `b` is the higher end, not the lower. */
export interface Link { a: number; b: number; how: "lift" | "hatch" | "stairs"; up?: true }

export interface Field {
  name: string;
  levels: string[];
  squares: Square[];
  rooms: Room[];
  doors: Door[];
  links: Link[];
  /** A ship's insides: High Guard's rules for fighting aboard are in force. */
  aboard: boolean;
  /** Gravity in G; whether there is air to breathe. */
  gravity: number; air: boolean;
  /** The air over it, if there is any to fly in: a level of its own, square above square, over the one it is seen from. */
  sky?: { level: number; over: number };
  /** The levels under the ground, where no ship's sensors reach. */
  deep?: readonly number[];
  /** The square at a place, or -1. */
  at(level: number, x: number, y: number): number;
  /** What is between two squares side by side: OPEN, WALL, or a door's id. */
  between(a: number, b: number): number;
}
export const OPEN = -1, WALL = -2;
/** Keys for the maps a field is looked up by: a place on a level (which may be less than 0), and two squares, either way about. Numbers, as words made afresh each time were a third of a fight's work (28 December 2026). */
export const placeKey = (level: number, x: number, y: number): number => (level * 4096 + x + 2048) * 4096 + y + 2048;
export const pairKey = (a: number, b: number): number => (a < b ? a * 65536 + b : b * 65536 + a);
/** Whether a square is up in the air; the one under it; and the one over it (each -1 if there is none). */
export const inAir = (f: Field, i: number): boolean => f.sky !== undefined && f.squares[i]!.level === f.sky.level;
/** Out of doors: on open ground, or over it. */
export const outdoors = (f: Field, i: number): boolean => !!f.rooms[f.squares[i]!.room]!.open || inAir(f, i);
export const under = (f: Field, i: number): number => (inAir(f, i) ? f.at(f.sky!.over, f.squares[i]!.x, f.squares[i]!.y) : i);
export const above = (f: Field, i: number): number => (f.sky && f.squares[i]!.level === f.sky.over ? f.at(f.sky.level, f.squares[i]!.x, f.squares[i]!.y) : -1);

const FURNITURE: Thing = { what: "furniture", solid: false, tall: false, protection: 6 };
const CRATES: Thing = { what: "crates", solid: true, tall: false, protection: 8 };
const MACHINE: Thing = { what: "machinery", solid: true, tall: true, protection: 10 };
const CONSOLE: Thing = { what: "a console", solid: false, tall: false, protection: 6 };

/** What one of the designer's pieces is to a fight, or null for a mark on the floor. */
function thingFor(id: string | undefined): Thing | null {
  const s = symbolById(id);
  if (!s) return null;
  if (/cargo|crate/.test(s.id)) return CRATES;
  if (/console|computer|panel|desk|holo/.test(s.id)) return CONSOLE;
  if (/window|probe-tube|iris|hatch|nozzle/.test(s.id)) return null;
  switch (s.category) {
    case "engineering": case "turrets": return MACHINE;
    case "craft": return { what: "a vehicle", solid: true, tall: true, protection: 10 };
    case "cargo": return CRATES;
    case "furniture": case "common": case "medical": case "modules": return FURNITURE;
    default: return null;
  }
}

const ROOM_NAMES: Readonly<Record<string, string>> = {
  bridge: "the bridge", cargo: "the hold", staterooms: "a stateroom", commonAreas: "the common area", powerPlant: "the power plant",
  manoeuvre: "the manoeuvre drive", jump: "the jump drive", lowBerths: "the low berths", sensors: "the sensors", fuel: "a fuel tank", [CORRIDOR]: "the corridor",
};
const roomName = (kind: string, plan: FloorPlan): string => ROOM_NAMES[kind] ?? (kind.startsWith("weapon") ? "a turret" : /^craft/.test(kind) ? "the vehicle bay" : plan.remembered[kind]?.label.toLowerCase() ?? "a compartment");

/** The cells of a square, by row and column. */
const QUARTERS = [[0, 0], [CELL, 0], [0, CELL], [CELL, CELL]] as const;

/**
 * A ship's floor plan as ground. The designer works in half squares: a square here is the largest part of it not cut by a
 * wall, if that is half of it or more. Fuel tanks are left out: nobody walks in one.
 */
export function fieldFromPlan(name: string, plan: FloorPlan, where: { gravity?: number; air?: boolean } = {}): Field {
  const squares: Square[] = [], rooms: Room[] = [], doors: Door[] = [], links: Link[] = [], index = new Map<number, number>(), edge = new Map<number, number>();
  const at = (l: number, x: number, y: number) => index.get(placeKey(l, x, y)) ?? -1;
  plan.decks.forEach((deck, level) => {
    // Every half-square cell that is floor, with whose it is: one a slanted wall cuts counts if most of it is.
    const owner = new Map<string, string>();
    for (const [key, o] of Object.entries(deck.cells)) {
      const [x, y, half] = parseCell(key);
      if (baseKey(o) === "fuel") continue;
      if (half !== undefined) {
        const c = cornersOf([x, y, half]), area = Math.abs(c.reduce((t, [ax, ay], i) => { const [bx, by] = c[(i + 1) % c.length]!; return t + ax * by - bx * ay; }, 0)) / 2;
        if (area < (CELL * CELL) / 2 - 1e-9 || (owner.has(`${x},${y}`) && HALVES.indexOf(half) > 0)) continue;
      }
      owner.set(`${x},${y}`, o);
    }
    // A lift drawn off the painted floor (the Swan's, on her upper deck) has its own: open to the corridor by it, or to
    // whatever is by it if no corridor is.
    const cab = new Set<string>(), ways = plan.fixtures.filter((f): f is SquareFixture => f.deck === level && joinsDecks(f));
    for (const f of ways) for (const c of accessCells(f)) if (!owner.has(c)) { cab.add(c); owner.set(c, CORRIDOR); }
    const byCorridor = [...cab].some((c) => { const [x, y] = c.split(",").map(Number) as [number, number]; return SIDES.some(([dx, dy]) => { const k = `${x + dx * CELL},${y + dy * CELL}`; return !cab.has(k) && owner.get(k) === CORRIDOR; }); });
    const walls = new Set<string>();
    for (const r of wallRuns(plan, level)) if (!isSlanted(r.edge)) for (let k = 0; k < r.length - 1e-9; k += CELL) walls.add(r.edge === "n" ? `${toHalf(r.x + k)},${r.y},n` : `${r.x},${toHalf(r.y + k)},w`);
    const doorAt = new Map<string, number>();
    const fixtures = plan.fixtures.filter((f): f is EdgeFixture => f.deck === level && "edge" in f && (f.kind === "door" || f.kind === "iris"));
    const first = doors.length;
    for (const f of fixtures) { const d: Door = { id: doors.length, iris: f.kind === "iris", level, outer: false, between: [] }; doors.push(d); for (const e of edgesOf(f)) doorAt.set(e, d.id); }
    /** What is between two cells side by side: a wall, a door or nothing. */
    const cellEdge = (ax: number, ay: number, bx: number, by: number): number => {
      const e = ax === bx ? `${ax},${Math.max(ay, by)},n` : `${Math.max(ax, bx)},${ay},w`;
      const door = doorAt.get(e);
      if (door !== undefined) return door;
      const [inA, inB] = [cab.has(`${ax},${ay}`), cab.has(`${bx},${by}`)];
      if (inA || inB) return inA === inB || !byCorridor || owner.get(inA ? `${bx},${by}` : `${ax},${ay}`) === CORRIDOR ? OPEN : WALL;
      return walls.has(e) ? WALL : OPEN;
    };
    // Each square's largest part, no wall through it (a door through the middle of a square doesn't cut it).
    const part = new Map<string, Set<string>>();
    const seen = new Set<string>();
    for (const key of owner.keys()) {
      const [cx, cy] = key.split(",").map(Number) as [number, number], x = Math.floor(cx), y = Math.floor(cy), sq = `${x},${y}`;
      if (seen.has(sq)) continue;
      seen.add(sq);
      const cells = QUARTERS.map(([dx, dy]) => [x + dx, y + dy] as const).filter(([a, b]) => owner.has(`${a},${b}`));
      let best: string[] = [];
      for (const start of cells) {
        const got = [start], ks = new Set([`${start[0]},${start[1]}`]);
        for (const c of got) for (const n of cells) if (!ks.has(`${n[0]},${n[1]}`) && Math.abs(n[0] - c[0]) + Math.abs(n[1] - c[1]) === CELL && cellEdge(c[0], c[1], n[0], n[1]) !== WALL) { ks.add(`${n[0]},${n[1]}`); got.push(n); }
        if (ks.size > best.length) best = [...ks];
      }
      if (best.length < 2) continue;
      part.set(sq, new Set(best));
      const i = squares.length;
      index.set(placeKey(level, x, y), i);
      squares.push({ i, level, x, y, room: -1 });
    }
    const mine = squares.filter((s) => s.level === level);
    const ownerOf = (s: Square) => { const c = new Map<string, number>(); for (const k of part.get(`${s.x},${s.y}`)!) { const o = owner.get(k)!; c.set(o, (c.get(o) ?? 0) + 1); } return [...c].sort((a, b) => b[1] - a[1])[0]![0]; };
    for (const s of mine) for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      const j = at(level, s.x + dx, s.y + dy);
      if (j < 0) continue;
      let what = WALL;
      const theirs = part.get(`${s.x + dx},${s.y + dy}`)!;
      for (const k of part.get(`${s.x},${s.y}`)!) { const [a, b] = k.split(",").map(Number) as [number, number], n = [a + dx * CELL, b + dy * CELL] as const; if (theirs.has(`${n[0]},${n[1]}`)) { const e = cellEdge(a, b, n[0], n[1]); if (e === OPEN) what = OPEN; else if (e >= 0 && what === WALL) what = e; } }
      edge.set(pairKey(s.i, j), what);
      if (what >= 0) doors[what]!.between.push([s.i, j]);
    }
    // A door drawn through the middle of squares stands at their far side; one to the outside has a square on one side only.
    for (const [k, f] of fixtures.entries()) {
      const d = doors[first + k]!;
      if (d.between.length || isSlanted(f.edge)) continue;
      for (let n = 0; n < (f.length ?? 1); n++) {
        const x = Math.floor(f.x + (f.edge === "n" ? n : 0)), y = Math.floor(f.y + (f.edge === "w" ? n : 0));
        const near = f.edge === "n" ? at(level, x, y - 1) : at(level, x - 1, y), here = at(level, x, y);
        if ((f.edge === "n" ? f.y : f.x) % 1 !== 0) { const far = f.edge === "n" ? at(level, x, y + 1) : at(level, x + 1, y); if (here >= 0 && far >= 0) { edge.set(pairKey(here, far), d.id); d.between.push([here, far]); } }
        else if (near < 0 !== here < 0) { d.outer = true; d.between.push([Math.max(near, here), -1]); }
      }
    }
    // Rooms: squares of one owner that run into one another.
    for (const s of mine) {
      if (s.room >= 0) continue;
      const o = ownerOf(s), r: Room = { id: rooms.length, kind: baseKey(o), name: roomName(baseKey(o), plan), level, squares: [s.i] };
      rooms.push(r); s.room = r.id;
      for (const i of r.squares) for (const [dx, dy] of SIDES) { const j = at(level, squares[i]!.x + dx, squares[i]!.y + dy); if (j >= 0 && squares[j]!.room < 0 && ownerOf(squares[j]!) === o && edge.get(pairKey(i, j)) === OPEN) { squares[j]!.room = r.id; r.squares.push(j); } }
    }
  });
  // Ways between decks, joined as the designer joins them (check.ts): two that share a place on the grid.
  const ways = plan.fixtures.filter((f): f is SquareFixture => joinsDecks(f)), kindOf = (f: SquareFixture): Link["how"] => (f.kind !== "symbol" ? f.kind : /stair/.test(f.symbol ?? "") ? "stairs" : /iris|hatch/.test(f.symbol ?? "") ? "hatch" : "lift");
  const placesOf = (f: SquareFixture) => new Set(accessCells(f).map((c) => { const [x, y] = c.split(",").map(Number) as [number, number]; return `${Math.floor(x)},${Math.floor(y)}`; }));
  for (const a of ways) for (const b of ways) {
    if (b.deck !== a.deck + 1) continue;
    const theirs = placesOf(b), shared = [...placesOf(a)].find((p) => theirs.has(p) && at(a.deck, ...(p.split(",").map(Number) as [number, number])) >= 0 && at(b.deck, ...(p.split(",").map(Number) as [number, number])) >= 0);
    if (shared) { const [x, y] = shared.split(",").map(Number) as [number, number]; links.push({ a: at(a.deck, x, y), b: at(b.deck, x, y), how: kindOf(a), ...(plan.firstDeck === "bottom" ? { up: true } : {}) }); }
  }
  const field: Field = { name, levels: plan.decks.map((d) => d.name), squares, rooms, doors: doors, links, aboard: true, gravity: where.gravity ?? 1, air: where.air ?? true, at, between: (a, b) => edge.get(pairKey(a, b)) ?? WALL };
  furnish(field, plan);
  return field;
}

/** The squares next to one, to walk to: sideways, and level to level. Corners are cut only where neither side is walled or filled (steps in fight.ts). */
export const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Squares that must be kept clear: at a door, and at a lift, hatch or stairs. */
function keptClear(f: Field): Set<number> {
  const out = new Set<number>();
  for (const d of f.doors) for (const p of d.between) for (const i of p) if (i >= 0) out.add(i);
  for (const l of f.links) { out.add(l.a); out.add(l.b); }
  return out;
}

/** Whether a room (and all its ways in) still holds together with these squares filled. */
function holdsTogether(f: Field, r: Room, filled: ReadonlySet<number>, clear: ReadonlySet<number>): boolean {
  const free = r.squares.filter((i) => !filled.has(i) && !f.squares[i]!.thing?.solid);
  if (!free.length) return !r.squares.some((i) => clear.has(i));
  const seen = new Set([free[0]!]);
  for (const i of seen) { const s = f.squares[i]!; for (const [dx, dy] of SIDES) { const j = f.at(s.level, s.x + dx, s.y + dy); if (j >= 0 && f.squares[j]!.room === r.id && !filled.has(j) && !f.squares[j]!.thing?.solid && f.between(i, j) === OPEN) seen.add(j); } }
  return seen.size === free.length;
}

/** What a bare room of a kind is given (house rule: most plans show no furniture), and one square in how many. */
const BARE: Readonly<Record<string, [Thing, number]>> = {
  cargo: [CRATES, 4], staterooms: [FURNITURE, 4], commonAreas: [FURNITURE, 5], bridge: [CONSOLE, 5], sensors: [CONSOLE, 4], lowBerths: [FURNITURE, 3],
  powerPlant: [MACHINE, 4], manoeuvre: [MACHINE, 4], jump: [MACHINE, 4],
};

/** The plan's own pieces laid on their squares; and in a room it leaves bare, what such a room has, the same every time. */
function furnish(f: Field, plan: FloorPlan): void {
  const clear = keptClear(f), drawn = new Set<number>();
  const lay = (i: number, t: Thing) => {
    const s = f.squares[i]!, r = f.rooms[s.room]!;
    if (t.solid && (clear.has(i) || !holdsTogether(f, r, new Set([i]), clear))) t = { ...t, solid: false, tall: false };
    s.thing = t;
  };
  for (const p of plan.fixtures) {
    const way: boolean = joinsDecks(p);
    if (way || p.kind !== "symbol") continue;
    const s = symbolById(p.symbol), a = thingFor(p.symbol), t = a && s ? { ...a, look: s.id } : null;
    if (!s) continue;
    const [w, h] = footprint(s, p.rotation);
    for (let x = Math.round(p.x); x < Math.round(p.x + w); x++) for (let y = Math.round(p.y); y < Math.round(p.y + h); y++) { const i = f.at(p.deck, x, y); if (i >= 0 && t) { drawn.add(f.squares[i]!.room); lay(i, t); } }
  }
  for (const r of f.rooms) {
    const bare = BARE[r.kind];
    if (!bare || drawn.has(r.id) || r.squares.length < 4) continue;
    const order = r.squares.filter((i) => !clear.has(i)).sort((a, b) => mixedUnit(`${f.name}|${a}`) - mixedUnit(`${f.name}|${b}`));
    for (const i of order.slice(0, Math.floor(r.squares.length / bare[1]))) lay(i, bare[0]);
  }
}
