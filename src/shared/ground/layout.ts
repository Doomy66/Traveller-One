/**
 * How a place to fight in that isn't a ship is laid out (places.ts, dungeons.ts): parts painted in squares, a door where two of
 * them meet, ways from level to level, and each room furnished by what it is. The seed turns it about and moves its furniture.
 */
import { rng } from "../seeded";
import { Builder, CONSOLE, CRAG, CRATES, HULL, MACHINE, ROCK } from "./build";
import { WALL, type Field, type Link, type Room, type Thing } from "./field";

/** A place made: its ground, where people come in, and the two rooms worth taking. */
export interface Built { field: Field; ways: number[]; goals: { name: string; room: number }[] }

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
  paint(l: number, part: string, x: number, y: number, w: number, h: number): this { const m = (this.levels[l] ??= new Map()); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) m.set(`${i},${j}`, part); return this; }
  /** Rooms in a row, each `w` by `h`, along x (or down y). */
  row(l: number, part: string, n: number, x: number, y: number, w: number, h: number, down = false): this { for (let k = 0; k < n; k++) this.paint(l, k % 2 ? `${part}'` : part, down ? x : x + k * w, down ? y + k * h : y, w, h); return this; }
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
  make(name: string, levels: string[], doors: string, o: { ways: [number, number, number][]; goals: [string, string]; /** The levels over the one we go in by; the rest are under it. */ up?: number[]; aboard?: boolean; gravity?: number; sky?: boolean }): Built {
    const flipX = this.random() < 0.5, flipY = this.random() < 0.5, built = new Builder((_l, x, y) => [flipX ? -x : x, flipY ? -y : y]), { squares, clear } = built, open = new Set<number>(), keys = new Map<number, string>();
    const base = (k: string) => k.replace(/[:'].*$/, "");
    this.levels.forEach((m, l) => {
      const done = new Set<string>();
      for (const [at, part] of m) {
        if (done.has(at)) continue;
        const same = [at]; done.add(at);
        for (const a of same) { const [x, y] = a.split(",").map(Number) as [number, number]; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const n = `${x + dx},${y + dy}`; if (!done.has(n) && m.get(n) === part) { done.add(n); same.push(n); } } }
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
    // What is put somewhere, then what each kind of room has.
    for (const { l, x, y, t, turn } of this.set) { const i = built.get(l, x, y); if (i >= 0 && !clear.has(i)) squares[i]!.thing = turn === undefined ? t : { ...t, turn: (turn % 2 ? flipX : flipY) ? (turn + 2) % 4 : turn }; }
    const ways = o.ways.map(([l, x, y]) => { const i = built.get(l, x, y); if (i < 0) throw new Error(`${this.id}: no way in at ${l} ${x},${y}`); return i; });
    for (const i of ways) for (const s of squares) if (s.level === squares[i]!.level && Math.hypot(s.x - squares[i]!.x, s.y - squares[i]!.y) < 2.5) { clear.add(s.i); if (s.thing !== HULL) delete s.thing; }
    // Where nothing stands more than a floor high there is a sky to fly in.
    const sky = levels.length;
    if (o.sky) open.add(built.region(sky, "sky", "the air", [...this.levels[0]!.keys()].map((k) => k.split(",").map(Number) as [number, number])).id);
    // What is neither the level we go in by nor over it is under the ground, but for a station's lower decks.
    const deep = o.aboard ? [] : levels.map((_n, l) => l).filter((l) => l > 0 && !o.up?.includes(l));
    const field = built.field(name, levels, { deep, ...(o.sky ? { sky } : {}), open, gravity: o.gravity ?? 1, ...(o.aboard ? { aboard: true } : {}) });
    for (const r of built.rooms) this.dress(built, field, r);
    built.prune(field, ways[0]!, open);
    const goals = o.goals.map((k) => { const r = built.rooms.find((x) => keys.get(x.id) === k || keys.get(x.id)!.startsWith(`${k}:`)); if (!r) throw new Error(`${this.id}: no ${k}`); return { name: r.name, room: r.id }; });
    return { field, ways, goals };
  }
  private dress(built: Builder, field: Field, r: Room): void {
    const xs = r.squares.map((i) => built.squares[i]!.x), ys = r.squares.map((i) => built.squares[i]!.y), x0 = Math.min(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mid = Math.floor((y0 + y1) / 2);
    for (const [t, share, how] of DRESS[r.kind] ?? []) for (const i of r.squares) {
      const s = built.squares[i]!;
      if (s.thing || built.clear.has(i)) continue;
      const wall = how === "wall" && ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).some(([dx, dy]) => { const j = field.at(s.level, s.x + dx, s.y + dy); return j < 0 || field.between(i, j) === WALL; });
      const fits = how === "any" || wall || (how === "grid" && (s.x - x0) % 3 === 1 && (s.y - y0) % 2 === 1) || (how === "row" && (s.x - x0) % 3 === 1 && s.y > y0 && s.y < y1 && (y1 - y0 < 7 || s.y !== mid));
      if (fits && this.random() < share) s.thing = how === "row" ? { ...t, turn: 1 } : t;
    }
  }
}
