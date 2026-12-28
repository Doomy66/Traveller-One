/**
 * How a place to fight in that isn't a ship is laid out (places.ts, dungeons.ts): parts painted in squares, a door where two of
 * them meet, ways from level to level, and each room furnished by what it is. The seed turns it about and moves its furniture.
 */
import { rng } from "../seeded";
import { Builder, CONSOLE, CRAG, CRATES, HULL, MACHINE, ROCK } from "./build";
import { SIDES, WALL, type Field, type Link, type Room, type Thing } from "./field";
import { reachedFrom } from "./sight";

/** A place made: its ground, where people come in, and the two rooms worth taking. */
export interface Built { field: Field; ways: number[]; goals: { name: string; room: number }[] }

/** A part of a level: where it is, and what it is to be painted as, where that is settled. */
export interface Rect { x: number; y: number; w: number; h: number; part?: string }
/** Whether two are clear of each other by so many squares. */
export const apart = (a: Rect, b: Rect, margin: number): boolean => a.x + a.w + margin <= b.x || b.x + b.w + margin <= a.x || a.y + a.h + margin <= b.y || b.y + b.h + margin <= a.y;

// ---- What stands about ----

const soft = (what: string, look: string): Thing => ({ what, solid: false, tall: false, protection: 6, look });
const low = (what: string, look: string, protection = 8): Thing => ({ what, solid: true, tall: false, protection, look });
const tall = (what: string, look: string, protection = 10, height = 3): Thing => ({ what, solid: true, tall: true, protection, height, look });
export const BED = soft("a bed", "bunk"), TABLE = soft("a table", "table"), SEAT = soft("a seat", "seat"), DESK = soft("a desk", "desk"), PLANT = soft("a planter", "plant"), MEDBED = soft("a medical bed", "medbed"), BENCH = soft("a workbench", "bench"), RACK = soft("a rack", "rack"), LAB = soft("a lab bench", "labbench");
export const SHELF = low("shelves", "shelf", 6), COUNTER = low("a counter", "counter", 6), HEDGE = low("a hedge", "hedge", 6), PARAPET = low("a low wall", "fence", 10), FOUNTAIN = low("a fountain", "fountain", 10);
export const TREE = tall("a tree", "tree", 8, 5), PILLAR = tall("a pillar", "pillar"), SERVER = tall("a server rack", "server", 8), CONTAINER = tall("a container", "container"), VEHICLE = tall("a vehicle", "vehicle", 10, 2), WALLING = tall("a wall", "wall", 10, 3), RUBBLE = low("rubble", "rubble"), STATUE = tall("a statue", "statue");
export const COFFIN = low("a stone coffin", "coffin", 10);

/** Where a kind of thing goes in a room: anywhere, against a wall, in rows with aisles between, or spaced out. */
type How = "any" | "wall" | "row" | "grid";
const DRESS: Readonly<Record<string, readonly [Thing, number, How][]>> = {
  shop: [[SHELF, 0.92, "row"], [COUNTER, 0.12, "wall"]], office: [[DESK, 0.75, "grid"], [PLANT, 0.05, "wall"]], lab: [[LAB, 0.6, "grid"], [CONSOLE, 0.12, "wall"]], staterooms: [[BED, 0.24, "wall"]], commonAreas: [[SEAT, 0.12, "wall"], [TABLE, 0.08, "any"], [PLANT, 0.05, "wall"]],
  lobby: [[SEAT, 0.12, "wall"], [PLANT, 0.1, "wall"], [COUNTER, 0.04, "any"]], kitchen: [[COUNTER, 0.4, "wall"], [TABLE, 0.08, "any"]], mess: [[TABLE, 0.8, "grid"], [COUNTER, 0.08, "wall"]], security: [[CONSOLE, 0.25, "wall"], [RACK, 0.12, "wall"]], armoury: [[RACK, 0.55, "wall"], [CRATES, 0.08, "any"]],
  workshop: [[BENCH, 0.35, "wall"], [CRATES, 0.08, "any"]], cargo: [[CRATES, 0.24, "any"]], warehouse: [[CONTAINER, 0.8, "row"], [CRATES, 0.08, "any"]], powerPlant: [[MACHINE, 0.18, "any"], [CONSOLE, 0.06, "wall"]], medical: [[MEDBED, 0.4, "wall"]], control: [[CONSOLE, 0.45, "wall"], [CONSOLE, 0.3, "grid"]],
  server: [[SERVER, 0.9, "row"]], brig: [[BED, 0.2, "wall"]], vault: [[RACK, 0.35, "wall"], [CRATES, 0.15, "any"]], customs: [[COUNTER, 0.5, "row"], [SEAT, 0.08, "wall"]], garage: [[VEHICLE, 0.5, "grid"], [CRATES, 0.05, "wall"]], hangar: [[MACHINE, 0.03, "any"], [CRATES, 0.06, "any"]], docks: [[CRATES, 0.1, "any"]], concourse: [[SEAT, 0.02, "any"], [PLANT, 0.03, "any"]],
  lawn: [[TREE, 0.03, "any"], [HEDGE, 0.02, "any"], [PLANT, 0.02, "any"]], garden: [[TREE, 0.05, "any"], [HEDGE, 0.05, "any"], [PLANT, 0.05, "any"]], street: [[VEHICLE, 0.02, "any"]], plaza: [[PLANT, 0.05, "any"], [SEAT, 0.02, "any"]], rocks: [[CRAG, 0.05, "any"], [ROCK, 0.11, "any"]], dust: [[ROCK, 0.03, "any"], [CRATES, 0.02, "any"]], landing: [[CRATES, 0.01, "any"]], overgrown: [[TREE, 0.04, "any"], [ROCK, 0.05, "any"], [HEDGE, 0.03, "any"]],
  barren: [[CRAG, 0.03, "any"], [ROCK, 0.08, "any"]], cave: [[CRAG, 0.03, "any"], [ROCK, 0.06, "any"]], crypt: [[COFFIN, 0.35, "wall"], [RUBBLE, 0.05, "any"]],
  temple: [[PILLAR, 0.75, "grid"], [RUBBLE, 0.06, "any"]], chamber: [[RUBBLE, 0.12, "any"], [PILLAR, 0.04, "any"]], tomb: [[STATUE, 0.12, "wall"], [RUBBLE, 0.08, "any"]],
};
/** What each part of a place is: its kind (its floor and furniture), and what it is called. Those out of doors have no walls between them. */
const PARTS: Readonly<Record<string, readonly [kind: string, name: string, out?: true]>> = {
  hall: ["~corridor", "the corridor"], lobby: ["lobby", "the lobby"], lounge: ["commonAreas", "the lounge"], living: ["commonAreas", "a living room"], lab: ["lab", "a laboratory"], office: ["office", "an office"], shop: ["shop", "a shop"], store: ["cargo", "a storeroom"], power: ["powerPlant", "the power plant"], control: ["control", "the control room"],
  security: ["security", "the security office"], armoury: ["armoury", "the armoury"], workshop: ["workshop", "the workshop"], server: ["server", "the computer room"], medical: ["medical", "the infirmary"], kitchen: ["kitchen", "a kitchen"], mess: ["mess", "the canteen"], bath: ["bath", "a bathroom"], bed: ["staterooms", "a bedroom"], garage: ["garage", "the garage"], brig: ["brig", "the cells"], vault: ["vault", "the vault"],
  customs: ["customs", "the customs hall"], dock: ["docks", "a docking bay"], lock: ["airlock", "an airlock"], warehouse: ["warehouse", "a warehouse"], hangar: ["hangar", "a hangar"], concourse: ["concourse", "the concourse"], temple: ["temple", "the temple"], chamber: ["chamber", "a chamber"], tomb: ["tomb", "the tomb"], passage: ["~corridor", "a passage"], stairs: ["~corridor", "the stairs"],
  lawn: ["lawn", "the lawn", true], garden: ["garden", "the garden", true], street: ["street", "the street", true], plaza: ["plaza", "the square", true], rocks: ["rocks", "the rocks", true], dust: ["dust", "the yard", true], pad: ["landing", "the landing pad", true], overgrown: ["overgrown", "the undergrowth", true], barren: ["barren", "the bare ground", true], cave: ["cave", "a cavern"], crypt: ["crypt", "a crypt"],
};

/**
 * How good each part is for a back door, best first; those not here never have one, nor what is locked up or slept in. A building
 * tends to have two ways in, front and back or front and side (the user's, 28 December 2026).
 */
const BACK_DOOR: Readonly<Record<string, number>> = { kitchen: 0, hall: 0, store: 1, mess: 1, garage: 1, workshop: 1, warehouse: 1, hangar: 1, concourse: 1, lobby: 2, lounge: 2, living: 2, shop: 2, lab: 4, office: 4 };
/** A building of one room, in squares: under the first it has the one door, and from the second always two. One in between has two as often as not. */
const HUT = 45, SHED = 100;
let backDoors = true;
/** What is laid out in this has no second doors: a place somebody is fighting in since before there were any. */
export function withoutBackDoors<T>(lay: () => T): T { backDoors = false; try { return lay(); } finally { backDoors = true; } }

/**
 * A place being laid out. A part is painted over whatever was there before it; squares of one part side by side are one
 * room. "shop" is a shop; "shop:the jeweller's" one with a name of its own; and "shop'" the same as "shop", but another
 * room where they touch.
 */
export class Site {
  private levels: Map<string, string>[] = [];
  private set: { l: number; x: number; y: number; t: Thing; turn?: number }[] = [];
  private flights: { l: number; x: number; y: number; to: number; how: Link["how"] }[] = [];
  readonly random: () => number;
  constructor(private id: string, seed: number) { this.random = rng("place", id, seed); }
  /** By the seed: a whole number from `least` to `most`, one of a list, and a list in any order. */
  int(least: number, most: number): number { return least + Math.floor(this.random() * (most - least + 1)); }
  pick<T>(all: readonly T[]): T { return all[this.int(0, all.length - 1)]!; }
  shuffled<T>(all: readonly T[]): T[] { const out = [...all]; for (let i = out.length - 1; i > 0; i--) { const j = this.int(0, i); [out[i], out[j]] = [out[j]!, out[i]!]; } return out; }
  paint(l: number, part: string, x: number, y: number, w: number, h: number): this { const m = (this.levels[l] ??= new Map()); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) m.set(`${i},${j}`, part); return this; }
  /** Rooms in a row, each `w` by `h`, along x (or down y). */
  row(l: number, part: string, n: number, x: number, y: number, w: number, h: number, down = false): this { for (let k = 0; k < n; k++) this.paint(l, k % 2 ? `${part}'` : part, down ? x : x + k * w, down ? y + k * h : y, w, h); return this; }
  /** The ground about what has been built on a level, so far out each way: whatever isn't part of it yet. */
  round(l: number, part: string, wide: number, high = wide): Rect {
    const m = this.levels[l]!, at = [...m.keys()].map((k) => k.split(",").map(Number) as [number, number]), xs = at.map((a) => a[0]), ys = at.map((a) => a[1]), x = Math.min(...xs) - wide, y = Math.min(...ys) - high, w = Math.max(...xs) + wide + 1 - x, h = Math.max(...ys) + high + 1 - y;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (!m.has(`${i},${j}`)) m.set(`${i},${j}`, part);
    return { x, y, w, h };
  }
  /** Whether part of a room's outside is on this. */
  beside(l: number, r: Rect, part: string): boolean {
    const m = this.levels[l]!, is = (x: number, y: number) => m.get(`${x},${y}`) === part;
    return Array.from({ length: r.w }, (_, k) => r.x + k).some((x) => is(x, r.y - 1) || is(x, r.y + r.h)) || Array.from({ length: r.h }, (_, k) => r.y + k).some((y) => is(r.x - 1, y) || is(r.x + r.w, y));
  }
  /** Another way between two levels, well away from `from`, if their passages cross anywhere there. */
  second(l: number, to: number, from: readonly [number, number], how: Link["how"] = "stairs"): this {
    const way = (n: number, x: number, y: number) => /^(hall|concourse)/.test(this.levels[n]!.get(`${x},${y}`) ?? ""), fit: [number, number][] = [];
    for (const k of this.levels[l]!.keys()) { const [x, y] = k.split(",").map(Number) as [number, number]; if (Math.hypot(x - from[0], y - from[1]) >= 9 && [[0, 0], ...SIDES].every(([dx, dy]) => way(l, x + dx!, y + dy!) && way(to, x + dx!, y + dy!))) fit.push([x, y]); }
    return fit.length ? this.stairs(l, ...this.pick(fit), to, how) : this;
  }
  /** Nothing there: open to the level below, or no part of the place. */
  none(l: number, x: number, y: number, w: number, h: number): this { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.levels[l]!.delete(`${i},${j}`); return this; }
  put(l: number, t: Thing, x: number, y: number, w = 1, h = 1, turn?: number): this { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set.push({ l, x: i, y: j, t, ...(turn !== undefined ? { turn } : {}) }); return this; }
  /** A ring of something round a place, with gaps left in it. */
  fence(l: number, t: Thing, x: number, y: number, w: number, h: number, ...gaps: [number, number, number, number][]): this {
    const left = (i: number, j: number) => gaps.some(([a, b, c, d]) => i >= a && i < a + c && j >= b && j < b + d);
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) if ((i === x || j === y || i === x + w - 1 || j === y + h - 1) && !left(i, j)) this.set.push({ l, x: i, y: j, t, turn: i === x || i === x + w - 1 ? 1 : 0 });
    return this;
  }
  /** A way from a level to another (the next, if it isn't said) at the same place on both. */
  stairs(l: number, x: number, y: number, to = l + 1, how: Link["how"] = "stairs"): this { this.flights.push({ l, x, y, to, how }); return this; }

  /**
   * Built. `doors`: which parts have one between them, wherever they meet: "hall-lab"; "+" after it a double one, "!" an
   * iris valve, "~" no door, but the whole of the side open. `ways`: where people come in; `goals`: the parts worth taking.
   */
  make(name: string, levels: string[], doors: string, o: { ways: [number, number, number][]; goals: [string, string]; /** The levels over the one we go in by; the rest are under it. */ up?: number[]; /** Its buildings have the doors given and no others. */ oneWay?: boolean; aboard?: boolean; sky?: boolean }): Built {
    const flipX = this.random() < 0.5, flipY = this.random() < 0.5, built = new Builder((_l, x, y) => [flipX ? -x : x, flipY ? -y : y]), { squares, clear } = built, open = new Set<number>(), keys = new Map<number, string>();
    const base = (k: string) => k.replace(/[:'].*$/, "");
    this.levels.forEach((m, l) => {
      const done = new Set<string>();
      for (const [at, part] of m) {
        if (done.has(at)) continue;
        const same = [at]; done.add(at);
        for (const a of same) { const [x, y] = a.split(",").map(Number) as [number, number]; for (const [dx, dy] of SIDES) { const n = `${x + dx},${y + dy}`; if (!done.has(n) && m.get(n) === part) { done.add(n); same.push(n); } } }
        const [kind, called, out] = PARTS[base(part)]!, r = built.region(l, kind, /:/.test(part) ? part.replace(/^.*?:|'$/g, "") : called, same.map((a) => a.split(",").map(Number) as [number, number]));
        keys.set(r.id, part); if (out) open.add(r.id);
      }
    });
    // The doors: one wherever two such rooms meet, at the middle of the longest side they share.
    for (const spec of doors.split(/\s+/)) {
      const [, pa, pb, how] = /^([a-z]+)-([a-z]+)([+!~]*)$/.exec(spec)!, sides = new Map<string, { p: [number, number]; along: number; line: string }[]>();
      for (const s of squares) for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        const j = built.at(s.level, s.x + dx, s.y + dy);
        if (j < 0 || squares[j]!.room === s.room) continue;
        const a = base(keys.get(s.room)!), b = base(keys.get(squares[j]!.room)!);
        if (!((a === pa && b === pb) || (a === pb && b === pa))) continue;
        const k = [s.room, squares[j]!.room].sort((x, y) => x - y).join(); sides.set(k, [...(sides.get(k) ?? []), { p: [s.i, j], along: dx ? s.y : s.x, line: dx ? `x${s.x}` : `y${s.y}` }]);
      }
      for (const all of sides.values()) {
        if (how!.includes("~")) { for (const e of all) built.gap(...e.p); continue; }
        const runs: (typeof all)[] = [];
        for (const e of all.sort((a, b) => a.line.localeCompare(b.line) || a.along - b.along)) { const last = runs.at(-1)?.at(-1); if (last && last.line === e.line && last.along + 1 === e.along) runs.at(-1)!.push(e); else runs.push([e]); }
        const run = runs.sort((a, b) => b.length - a.length)[0]!, wide = how!.includes("+") ? Math.min(2, run.length) : 1, at = Math.floor((run.length - wide) / 2);
        built.hang(squares[run[0]!.p[0]]!.level, how!.includes("!"), run.slice(at, at + wide).map((e) => e.p));
      }
    }
    for (const f of this.flights) { const a = built.get(f.l, f.x, f.y), b = built.get(f.to, f.x, f.y); if (a < 0 || b < 0) throw new Error(`${this.id}: no stairs at ${f.l} ${f.x},${f.y}`); built.join(a, b, f.how, o.up?.includes(f.to)); }
    if (backDoors && !o.oneWay && !o.aboard) this.back(built, open, (r) => base(keys.get(r)!));
    // What is put somewhere, then what each kind of room has.
    for (const { l, x, y, t, turn } of this.set) { const i = built.get(l, x, y); if (i >= 0 && !clear.has(i)) squares[i]!.thing = turn === undefined ? t : { ...t, turn: (turn % 2 ? flipX : flipY) ? (turn + 2) % 4 : turn }; }
    const ways = o.ways.map(([l, x, y]) => { const i = built.get(l, x, y); if (i < 0) throw new Error(`${this.id}: no way in at ${l} ${x},${y}`); return i; });
    for (const i of ways) for (const s of squares) if (s.level === squares[i]!.level && Math.hypot(s.x - squares[i]!.x, s.y - squares[i]!.y) < 2.5) { clear.add(s.i); if (s.thing !== HULL) delete s.thing; }
    // Where nothing stands more than a floor high there is a sky to fly in.
    const sky = levels.length;
    if (o.sky) open.add(built.region(sky, "sky", "the air", [...this.levels[0]!.keys()].map((k) => k.split(",").map(Number) as [number, number])).id);
    // What is neither the level we go in by nor over it is under the ground, but for a station's lower decks.
    const deep = o.aboard ? [] : levels.map((_n, l) => l).filter((l) => l > 0 && !o.up?.includes(l));
    const field = built.field(name, levels, { deep, ...(o.sky ? { sky } : {}), open, gravity: 1, ...(o.aboard ? { aboard: true } : {}) });
    for (const r of built.rooms) this.dress(built, field, r);
    built.prune(field, ways[0]!, open);
    const goals = o.goals.map((k) => { const r = built.rooms.find((x) => keys.get(x.id) === k || keys.get(x.id)!.startsWith(`${k}:`)); if (!r) throw new Error(`${this.id}: no ${k}`); return { name: r.name, room: r.id }; });
    return { field, ways, goals };
  }
  /** A second way into each building whose doors are all on the one side: at the back if there is somewhere for it, or at a side. */
  private back(built: Builder, open: ReadonlySet<number>, part: (room: number) => string): void {
    const { squares, rooms, doors, links } = built, of = rooms.map((r) => r.id), top = (r: number): number => (of[r] === r ? r : (of[r] = top(of[r]!)));
    for (const [i, j] of [...doors.map((d) => d.between[0]!), ...links.map((l): [number, number] => [l.a, l.b]), ...built.gaps]) { const a = squares[i]!.room, b = squares[j]!.room; if (!open.has(a) && !open.has(b)) of[top(a)] = top(b); }
    /** Which way a wall looks, from the square inside it to the one outside. */
    const faces = (i: number, j: number) => SIDES.findIndex(([dx, dy]) => squares[j]!.x - squares[i]!.x === dx && squares[j]!.y - squares[i]!.y === dy);
    const had = new Map<number, { side: number; room: number }[]>();
    for (const d of doors) { const [a, b] = d.between[0]!, [i, j] = open.has(squares[a]!.room) ? [b, a] : [a, b]; if (!open.has(squares[i]!.room) && open.has(squares[j]!.room)) { const k = top(squares[i]!.room); had.set(k, [...(had.get(k) ?? []), { side: faces(i, j), room: squares[i]!.room }]); } }
    for (const [building, fronts] of had) {
      const [front] = fronts, mine = rooms.filter((r) => !open.has(r.id) && top(r.id) === building), size = mine.reduce((t, r) => t + r.squares.length, 0);
      if (!front || fronts.some((x) => x.side !== front.side) || (mine.length === 1 && (size < HUT || (size < SHED && this.random() < 0.5)))) continue;
      const walls: { side: number; room: number; run: [number, number][] }[] = [];
      for (const r of mine) {
        // A barracks or the like of its own has its back door where the people in it sleep.
        const fit = BACK_DOOR[part(r.id)] ?? (mine.length === 1 && part(r.id) === "bed" ? 0 : undefined);
        if (r.level || fit === undefined) continue;
        SIDES.forEach(([dx, dy], side) => {
          if (side === front.side) return;
          const line = (i: number) => (dx ? squares[i]!.y : squares[i]!.x), edge = r.squares.map((i): [number, number] => [i, built.at(0, squares[i]!.x + dx, squares[i]!.y + dy)]).filter(([, j]) => j >= 0 && open.has(squares[j]!.room)).sort(([a], [b]) => (dx ? squares[a]!.x - squares[b]!.x : squares[a]!.y - squares[b]!.y) || line(a) - line(b));
          const runs: [number, number][][] = [];
          for (const e of edge) { const last = runs.at(-1)?.at(-1); if (last && line(last[0]) + 1 === line(e[0]) && (dx ? squares[last[0]]!.x === squares[e[0]]!.x : squares[last[0]]!.y === squares[e[0]]!.y)) runs.at(-1)!.push(e); else runs.push([e]); }
          for (const run of runs) if (run.length > 1) walls.push({ side, room: r.id, run });
        });
      }
      /** The other side from the front is best, and not out of the same room. */
      const cost = (w: (typeof walls)[number]) => BACK_DOOR[part(w.room)]! + (w.side === (front.side ^ 1) ? 0 : 1) + (w.room === front.room && mine.length > 1 ? 0.5 : 0) - w.run.length / 1000;
      const best = walls.sort((a, b) => (cost(a) || 0) - (cost(b) || 0))[0];
      if (best) built.hang(0, false, [best.run[best.run.length >> 1]!]);
    }
  }
  private dress(built: Builder, field: Field, r: Room): void {
    const xs = r.squares.map((i) => built.squares[i]!.x), ys = r.squares.map((i) => built.squares[i]!.y), x0 = Math.min(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mid = Math.floor((y0 + y1) / 2);
    for (const [t, share, how] of DRESS[r.kind] ?? []) for (const i of r.squares) {
      const s = built.squares[i]!;
      if (s.thing || built.clear.has(i)) continue;
      const wall = how === "wall" && SIDES.some(([dx, dy]) => { const j = field.at(s.level, s.x + dx, s.y + dy); return j < 0 || field.between(i, j) === WALL; });
      const fits = how === "any" || wall || (how === "grid" && (s.x - x0) % 3 === 1 && (s.y - y0) % 2 === 1) || (how === "row" && (s.x - x0) % 3 === 1 && s.y > y0 && s.y < y1 && (y1 - y0 < 7 || s.y !== mid));
      if (fits && this.random() < share) s.thing = how === "row" ? { ...t, turn: 1 } : t;
    }
  }
}

/** Somewhere within a rectangle for something this big, clear of all there is, and added to it; null if there is no room. */
export function roomFor(s: Site, had: Rect[], within: Rect, w: number, h: number, margin = 2, bar?: (r: Rect) => boolean): Rect | null {
  for (let t = 0; t < 120; t++) {
    const r = { x: s.int(within.x, within.x + within.w - w), y: s.int(within.y, within.y + within.h - h), w, h };
    if (!bar?.(r) && had.every((o) => apart(r, o, margin))) { had.push(r); return r; }
  }
  return null;
}
/** Where people come in at the edge of a place: the side nearest its front, then two of the others. */
export function gates(s: Site, ground: Rect, front: Rect): [number, number, number][] {
  const { x, y, w, h } = ground, cx = front.x + (front.w >> 1), cy = front.y + (front.h >> 1), mx = x + (w >> 1), my = y + (h >> 1);
  const [first, ...rest] = ([[cx, y + 2, front.y - y], [cx, y + h - 3, y + h - front.y - front.h], [x + 2, cy, front.x - x], [x + w - 3, cy, x + w - front.x - front.w]] as const).map(([gx, gy, off], k) => ({ at: [0, gx, gy] as [number, number, number], off, mid: [0, k < 2 ? mx : gx, k < 2 ? gy : my] as [number, number, number] })).sort((a, b) => a.off - b.off);
  return [first!.at, ...s.shuffled(rest).slice(0, 2).map((g) => g.mid)];
}
/** Whether every way in leads to the rest. */
export const openTo = (b: Built): boolean => { const got = reachedFrom(b.field, b.ways[0]!); return b.ways.every((w) => got.has(w)); };
/** Laid out by its seed; and again, by the same one, if it won't go together, or one of the ways in is shut off from the rest. */
export function tried(id: string, seed: number, lay: (s: Site) => Built): Built {
  for (let go = 0; ; go++) try {
    const b = lay(new Site(`${id}${go || ""}`, seed));
    if (!openTo(b)) throw new Error("a way in shut off");
    return b;
  } catch (e) { if (go > 40) throw e; }
}
