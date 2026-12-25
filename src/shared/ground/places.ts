/**
 * Places to fight on foot that aren't ships (the user's, 25 December 2026): laboratories, a shopping mall, homes, offices,
 * a secret base, a rich estate, a compound, ruins, a space station, and ports in orbit and on the ground of every class.
 * Each is laid out here in squares and furnished by what its rooms are; the seed turns it about and moves its furniture.
 * How big a port is goes by High Guard's table of what each class must have (p69), a long way from to scale.
 */
import { rng } from "../seeded";
import { Builder, CONSOLE, CRAG, CRATES, HULL, MACHINE, ROCK, shipSize } from "./build";
import { WALL, type Field, type Link, type Room, type Thing } from "./field";

/** A place made: its ground, where people come in, and the two rooms worth taking. */
export interface Built { field: Field; ways: number[]; goals: { name: string; room: number }[] }

// ---- What stands about ----

const soft = (what: string, look: string): Thing => ({ what, solid: false, tall: false, protection: 6, look });
const low = (what: string, look: string, protection = 8): Thing => ({ what, solid: true, tall: false, protection, look });
const tall = (what: string, look: string, protection = 10, height = 3): Thing => ({ what, solid: true, tall: true, protection, height, look });
const BED = soft("a bed", "bunk"), TABLE = soft("a table", "table"), SEAT = soft("a seat", "seat"), DESK = soft("a desk", "desk"), PLANT = soft("a planter", "plant"), MEDBED = soft("a medical bed", "medbed"), BENCH = soft("a workbench", "bench"), RACK = soft("a rack", "rack"), LAB = soft("a lab bench", "labbench");
const SHELF = low("shelves", "shelf", 6), COUNTER = low("a counter", "counter", 6), HEDGE = low("a hedge", "hedge", 6), PARAPET = low("a low wall", "fence", 10), FOUNTAIN = low("a fountain", "fountain", 10);
const TREE = tall("a tree", "tree", 8, 5), PILLAR = tall("a pillar", "pillar"), SERVER = tall("a server rack", "server", 8), CONTAINER = tall("a container", "container"), VEHICLE = tall("a vehicle", "vehicle", 10, 2), WALLING = tall("a wall", "wall", 10, 3), RUBBLE = low("rubble", "rubble"), STATUE = tall("a statue", "statue");

/** Where a kind of thing goes in a room: anywhere, against a wall, in rows with aisles between, or spaced out. */
type How = "any" | "wall" | "row" | "grid";
const DRESS: Readonly<Record<string, readonly [Thing, number, How][]>> = {
  shop: [[SHELF, 0.92, "row"], [COUNTER, 0.12, "wall"]], office: [[DESK, 0.75, "grid"], [PLANT, 0.05, "wall"]], lab: [[LAB, 0.6, "grid"], [CONSOLE, 0.12, "wall"]], staterooms: [[BED, 0.24, "wall"]], commonAreas: [[SEAT, 0.12, "wall"], [TABLE, 0.08, "any"], [PLANT, 0.05, "wall"]],
  lobby: [[SEAT, 0.12, "wall"], [PLANT, 0.1, "wall"], [COUNTER, 0.04, "any"]], kitchen: [[COUNTER, 0.4, "wall"], [TABLE, 0.08, "any"]], mess: [[TABLE, 0.8, "grid"], [COUNTER, 0.08, "wall"]], security: [[CONSOLE, 0.25, "wall"], [RACK, 0.12, "wall"]], armoury: [[RACK, 0.55, "wall"], [CRATES, 0.08, "any"]],
  workshop: [[BENCH, 0.35, "wall"], [CRATES, 0.08, "any"]], cargo: [[CRATES, 0.24, "any"]], warehouse: [[CONTAINER, 0.8, "row"], [CRATES, 0.08, "any"]], powerPlant: [[MACHINE, 0.18, "any"], [CONSOLE, 0.06, "wall"]], medical: [[MEDBED, 0.4, "wall"]], control: [[CONSOLE, 0.45, "wall"], [CONSOLE, 0.3, "grid"]],
  server: [[SERVER, 0.9, "row"]], brig: [[BED, 0.2, "wall"]], vault: [[RACK, 0.35, "wall"], [CRATES, 0.15, "any"]], customs: [[COUNTER, 0.5, "row"], [SEAT, 0.08, "wall"]], garage: [[VEHICLE, 0.5, "grid"], [CRATES, 0.05, "wall"]], hangar: [[MACHINE, 0.03, "any"], [CRATES, 0.06, "any"]], docks: [[CRATES, 0.1, "any"]], concourse: [[SEAT, 0.02, "any"], [PLANT, 0.03, "any"]],
  lawn: [[TREE, 0.03, "any"], [HEDGE, 0.02, "any"], [PLANT, 0.02, "any"]], garden: [[TREE, 0.05, "any"], [HEDGE, 0.05, "any"], [PLANT, 0.05, "any"]], street: [[VEHICLE, 0.02, "any"]], plaza: [[PLANT, 0.05, "any"], [SEAT, 0.02, "any"]], rocks: [[CRAG, 0.05, "any"], [ROCK, 0.11, "any"]], dust: [[ROCK, 0.03, "any"], [CRATES, 0.02, "any"]], landing: [[CRATES, 0.01, "any"]], overgrown: [[TREE, 0.04, "any"], [ROCK, 0.05, "any"], [HEDGE, 0.03, "any"]],
  temple: [[PILLAR, 0.75, "grid"], [RUBBLE, 0.06, "any"]], chamber: [[RUBBLE, 0.12, "any"], [PILLAR, 0.04, "any"]], tomb: [[STATUE, 0.12, "wall"], [RUBBLE, 0.08, "any"]],
};
/** What each part of a place is: its kind (its floor and furniture), and what it is called. Those out of doors have no walls between them. */
const PARTS: Readonly<Record<string, readonly [kind: string, name: string, out?: true]>> = {
  hall: ["~corridor", "the corridor"], lobby: ["lobby", "the lobby"], lounge: ["commonAreas", "the lounge"], living: ["commonAreas", "a living room"], lab: ["lab", "a laboratory"], office: ["office", "an office"], shop: ["shop", "a shop"], store: ["cargo", "a storeroom"], power: ["powerPlant", "the power plant"], control: ["control", "the control room"],
  security: ["security", "the security office"], armoury: ["armoury", "the armoury"], workshop: ["workshop", "the workshop"], server: ["server", "the computer room"], medical: ["medical", "the infirmary"], kitchen: ["kitchen", "a kitchen"], mess: ["mess", "the canteen"], bath: ["bath", "a bathroom"], bed: ["staterooms", "a bedroom"], garage: ["garage", "the garage"], brig: ["brig", "the cells"], vault: ["vault", "the vault"],
  customs: ["customs", "the customs hall"], dock: ["docks", "a docking bay"], lock: ["airlock", "an airlock"], warehouse: ["warehouse", "a warehouse"], hangar: ["hangar", "a hangar"], concourse: ["concourse", "the concourse"], temple: ["temple", "the temple"], chamber: ["chamber", "a chamber"], tomb: ["tomb", "the tomb"], passage: ["~corridor", "a passage"], stairs: ["~corridor", "the stairs"],
  lawn: ["lawn", "the lawn", true], garden: ["garden", "the garden", true], street: ["street", "the street", true], plaza: ["plaza", "the square", true], rocks: ["rocks", "the rocks", true], dust: ["dust", "the yard", true], pad: ["landing", "the landing pad", true], overgrown: ["overgrown", "the undergrowth", true],
};

/**
 * A place being laid out. A part is painted over whatever was there before it; squares of one part side by side are one
 * room. "shop" is a shop; "shop:the jeweller's" one with a name of its own; and "shop'" the same as "shop", but another
 * room where they touch.
 */
class Site {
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
    const field = built.field(name, levels, { ...(o.sky ? { sky } : {}), open, gravity: o.gravity ?? 1, ...(o.aboard ? { aboard: true } : {}) });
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

// ---- The places ----

/** Two floors of laboratories, the one that matters under the ground, in grounds of its own. */
function labs(seed: number): Built {
  const s = new Site("labs", seed);
  s.paint(0, "lawn", 0, 0, 44, 32).paint(0, "plaza:the way in", 18, 25, 8, 7);
  s.paint(0, "hall", 6, 5, 32, 20).row(0, "lab", 4, 6, 5, 8, 7).paint(0, "office", 6, 18, 5, 7).paint(0, "office'", 11, 18, 5, 7).paint(0, "lobby", 16, 19, 12, 6).paint(0, "security", 28, 18, 5, 7).paint(0, "mess", 33, 15, 5, 10);
  s.paint(0, "server", 11, 13, 7, 4).paint(0, "lab:the clean room", 21, 13, 7, 4);
  s.paint(1, "hall", 8, 7, 28, 16).paint(1, "lab:the main laboratory", 8, 7, 14, 13).paint(1, "vault:the containment room", 26, 7, 10, 5).paint(1, "power", 26, 15, 10, 8).paint(1, "store", 8, 20, 6, 3).paint(1, "office:the director's office", 14, 20, 8, 3);
  s.stairs(0, 36, 13).stairs(0, 7, 14).none(1, 36, 13, 1, 1).paint(1, "hall", 34, 12, 3, 3).paint(1, "hall", 5, 13, 3, 3);
  return s.make("Science labs", ["Ground floor", "Underground"], "plaza-lobby+ lobby-hall+ hall-lab hall-office hall-security lobby-security hall-mess+ hall-server hall-vault! hall-power hall-store lab-office lab-store", { ways: [[0, 21, 30], [0, 2, 15], [0, 41, 15]], goals: ["lab:the main laboratory", "security"] });
}

/** Two floors of shops round an open middle. */
function mall(seed: number): Built {
  const s = new Site("mall", seed);
  s.paint(0, "street", 0, 0, 46, 36).paint(0, "plaza", 14, 29, 18, 5).paint(0, "concourse", 4, 3, 38, 26).row(0, "shop", 5, 9, 3, 6, 7).paint(0, "shop:the department store", 4, 10, 8, 12).paint(0, "mess:the food court", 33, 10, 9, 12).row(0, "shop", 2, 8, 22, 6, 7).row(0, "shop", 2, 26, 22, 6, 7).paint(0, "store", 39, 3, 3, 7);
  for (const x of [17, 28]) s.put(0, PLANT, x, 13, 1, 1).put(0, PLANT, x, 18, 1, 1);
  s.put(0, FOUNTAIN, 22, 15).put(0, PILLAR, 15, 12).put(0, PILLAR, 30, 12).put(0, PILLAR, 15, 19).put(0, PILLAR, 30, 19);
  s.paint(1, "concourse:the gallery", 4, 3, 38, 26).none(1, 17, 13, 12, 6).row(1, "shop", 5, 9, 3, 6, 7).paint(1, "lounge:the picture house", 4, 10, 7, 12).paint(1, "shop:the jeweller's", 35, 10, 7, 6).paint(1, "security", 35, 16, 7, 6).row(1, "office", 4, 9, 22, 7, 7).paint(1, "office:the manager's office", 4, 22, 5, 7).fence(1, PARAPET, 16, 12, 14, 8);
  s.stairs(0, 14, 15).stairs(0, 31, 15).stairs(0, 41, 26);
  s.paint(1, "hall:the back stairs", 37, 22, 5, 7).paint(0, "hall:the back stairs", 38, 22, 4, 7);
  return s.make("A shopping mall", ["Ground floor", "The gallery"], "plaza-concourse+ concourse-shop+ concourse-mess~ concourse-store concourse-lounge+ concourse-security concourse-office concourse-hall street-hall mess-shop mess-store lounge-office", { ways: [[0, 22, 33], [0, 2, 6], [0, 44, 30]], goals: ["security", "shop:the jeweller's"], up: [1] });
}

/** A street of six houses, each of two floors. */
function homes(seed: number): Built {
  const s = new Site("homes", seed), ways: [number, number, number][] = [[0, 2, 18], [0, 51, 18]];
  s.paint(0, "lawn", 0, 0, 54, 38).paint(0, "street", 0, 16, 54, 6);
  for (const [n, x] of [3, 20, 37].entries()) for (const up of [true, false]) {
    // Each fronts the street: living room and hall there, kitchen and bathroom behind, and the bedrooms over them.
    const y = (at: number, h: number) => (up ? 14 - at - h : 24 + at), mark = n === 1 && up ? "living:the safe house" : "living", tick = up ? "" : "'";
    s.paint(0, mark + tick, x, y(0, 6), 8, 6).paint(0, "hall:a hall", x + 8, y(0, 11), 3, 11).paint(0, "kitchen", x, y(6, 5), 8, 5).paint(0, "bath", x + 11, y(6, 5), 3, 5).paint(0, "office:a study", x + 11, y(0, 6), 3, 6);
    s.paint(1, "hall:a landing", x + 8, y(0, 11), 3, 11).paint(1, "bed", x, y(0, 6), 8, 6).paint(1, "bed'", x, y(6, 5), 8, 5).paint(1, "bed:a small bedroom", x + 11, y(0, 6), 3, 6).paint(1, "bath", x + 11, y(6, 5), 3, 5);
    s.stairs(0, x + 9, y(8, 1));
    // A hedge along the back.
    s.put(0, HEDGE, x - 1, y(13, 1), 6, 1).put(0, HEDGE, x + 7, y(13, 1), 6, 1);
  }
  return s.make("Homes", ["Ground floor", "Upstairs"], "lawn-hall hall-living hall-kitchen hall-bath hall-office hall-bed living-kitchen", { ways, goals: ["living:the safe house", "living"], up: [1] });
}

/** Three floors of offices round a core of stairs. */
function offices(seed: number): Built {
  const s = new Site("offices", seed);
  s.paint(0, "street", 0, 0, 40, 34).paint(0, "plaza", 6, 25, 28, 6).put(0, FOUNTAIN, 11, 27).put(0, FOUNTAIN, 27, 27);
  for (const l of [0, 1, 2]) { s.paint(l, "hall", 6, 5, 28, 20).paint(l, "store:the service core", 17, 12, 6, 3); if (l < 2) s.stairs(l, 16, 11).stairs(l, 23, 16); }
  s.paint(0, "lobby", 10, 17, 20, 8).paint(0, "security", 6, 17, 4, 8).paint(0, "mess", 24, 5, 10, 8).row(0, "office", 2, 6, 5, 6, 7).paint(0, "store:the post room", 30, 15, 4, 10);
  s.paint(1, "office:the open office", 6, 5, 28, 6).row(1, "office:a meeting room", 3, 6, 18, 6, 7).paint(1, "office:the accounts office", 24, 18, 10, 7).paint(1, "kitchen", 30, 12, 4, 5);
  s.paint(2, "office:the director's office", 6, 5, 9, 9).paint(2, "lounge:the boardroom", 17, 5, 17, 5).paint(2, "server", 24, 17, 10, 8).row(2, "office", 2, 6, 18, 8, 7);
  return s.make("Offices", ["Ground floor", "First floor", "Top floor"], "plaza-lobby+ lobby-hall+ lobby-security hall-office hall-mess hall-store hall-kitchen hall-lounge+ hall-server street-store", { ways: [[0, 20, 32], [0, 2, 10], [0, 37, 20]], goals: ["office:the director's office", "server"], up: [1, 2] });
}

/** A hut among the rocks, and what is under it. */
function secret(seed: number): Built {
  const s = new Site("secret", seed);
  s.paint(0, "rocks", 0, 0, 42, 32).paint(0, "store:the weather station", 17, 12, 7, 6).paint(0, "dust:the track", 19, 18, 3, 14).stairs(0, 18, 13);
  s.paint(1, "hall", 4, 12, 34, 3).paint(1, "hall:the way down", 17, 12, 4, 3).paint(1, "security:the guard post", 21, 9, 6, 3).paint(1, "bed:the barracks", 4, 5, 10, 7).paint(1, "mess", 4, 15, 9, 7).paint(1, "armoury", 14, 5, 7, 7).paint(1, "control", 27, 3, 11, 9).paint(1, "lab", 27, 15, 11, 8).paint(1, "brig", 13, 15, 5, 5).paint(1, "medical", 18, 15, 9, 5).paint(1, "hall:the way to the lower level", 38, 11, 3, 5);
  s.stairs(1, 39, 13).paint(2, "hall", 36, 12, 5, 3).paint(2, "power", 24, 9, 12, 9).paint(2, "store", 24, 18, 12, 6).paint(2, "hangar:the hidden hangar", 6, 9, 18, 15);
  return s.make("A secret base", ["On the surface", "Underground", "The lower level"], "dust-store hall-hall~ hall-security~ hall-bed hall-mess hall-armoury hall-control! hall-lab hall-brig hall-medical hall-power! power-store power-hangar+ store-hangar", { ways: [[0, 20, 30], [0, 3, 5], [0, 38, 6]], goals: ["control", "power"], sky: true });
}

/** A rich family's house in its garden, a wall round it all, and a vault under it. */
function estate(seed: number): Built {
  const s = new Site("estate", seed);
  s.paint(0, "garden", 0, 0, 52, 42).paint(0, "lawn", 14, 27, 24, 12).paint(0, "street:the drive", 24, 27, 4, 15).fence(0, WALLING, 0, 0, 52, 42, [24, 41, 4, 1], [51, 8, 1, 2], [0, 30, 1, 2]);
  s.put(0, FOUNTAIN, 25, 33).put(0, HEDGE, 16, 29, 1, 9).put(0, HEDGE, 35, 29, 1, 9);
  s.paint(0, "lobby:the great hall", 21, 11, 10, 16).paint(0, "lounge:the ballroom", 9, 11, 12, 9).paint(0, "office:the library", 9, 20, 12, 7).paint(0, "mess:the dining room", 31, 18, 11, 9).paint(0, "kitchen", 31, 11, 6, 7).paint(0, "store:the pantry", 37, 11, 5, 7).paint(0, "garage", 43, 19, 7, 8);
  s.paint(1, "hall:the upper gallery", 21, 11, 10, 16).none(1, 24, 15, 4, 7).fence(1, PARAPET, 23, 14, 6, 9).paint(1, "bed:the master suite", 9, 11, 12, 9).paint(1, "office:the study", 9, 20, 12, 7).paint(1, "hall:the upper gallery", 31, 17, 12, 2).row(1, "bed", 2, 31, 11, 6, 6).paint(1, "bath", 31, 19, 5, 8).paint(1, "bed:a guest room", 36, 19, 6, 8);
  s.paint(2, "hall:the cellar passage", 31, 13, 11, 3).paint(2, "store:the wine cellar", 22, 10, 9, 9).paint(2, "vault", 31, 16, 7, 7).paint(2, "security", 38, 16, 4, 7).paint(2, "power", 31, 9, 11, 4);
  s.stairs(0, 22, 12).stairs(0, 40, 14, 2);
  return s.make("A rich estate", ["Ground floor", "Upstairs", "The cellar"], "lawn-lobby+ street-lobby+ garden-lobby+ lobby-lounge+ lobby-office lobby-mess+ mess-kitchen lobby-kitchen kitchen-store garden-garage garden-store hall-bed hall-office hall-bath hall-store hall-vault! hall-security hall-power", { ways: [[0, 25, 40], [0, 50, 9], [0, 1, 31]], goals: ["office:the study", "vault"], up: [1] });
}

/** A walled yard with huts in it, and a tower at each end. */
function compound(seed: number): Built {
  const s = new Site("compound", seed);
  s.paint(0, "rocks", 0, 0, 54, 42).paint(0, "dust", 5, 5, 44, 32).paint(0, "dust:the track", 25, 36, 4, 6).fence(0, WALLING, 5, 5, 44, 32, [25, 36, 4, 1], [48, 12, 1, 2]);
  s.paint(0, "hall:the headquarters", 21, 8, 12, 9).paint(0, "control:the command post", 21, 8, 7, 6).paint(0, "office:the commander's office", 28, 8, 5, 6).row(0, "bed:a barracks", 2, 8, 8, 9, 7, true).paint(0, "mess", 8, 25, 9, 8).paint(0, "armoury", 38, 8, 7, 6).paint(0, "garage", 36, 17, 10, 8).paint(0, "power:the generator", 38, 28, 7, 6).paint(0, "brig", 21, 21, 6, 5).paint(0, "medical", 28, 21, 5, 5);
  for (const [x, y] of [[21, 33], [31, 33], [43, 15]] as const) s.put(0, PARAPET, x, y, 3, 1);
  for (const [x, y] of [[6, 6], [47, 6], [6, 35], [47, 35]] as const) s.put(0, PILLAR, x, y);
  return s.make("A compound", ["The compound"], "dust-hall+ hall-control hall-office dust-bed dust-mess dust-armoury! dust-garage+ dust-power dust-brig dust-medical", { ways: [[0, 26, 40], [0, 51, 13], [0, 2, 20]], goals: ["control:the command post", "armoury"], sky: true });
}

/** What is left of a temple, grown over, and what was dug under it. */
function ruins(seed: number): Built {
  const s = new Site("ruins", seed), broken = (x: number, y: number, w: number, h: number) => { for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) if (i === x || j === y || i === x + w - 1 || j === y + h - 1) { const u = s.random(); if (u < 0.55) s.put(0, WALLING, i, j, 1, 1, i === x || i === x + w - 1 ? 1 : 0); else if (u < 0.75) s.put(0, RUBBLE, i, j); } };
  s.paint(0, "overgrown", 0, 0, 48, 38).paint(0, "plaza:the old square", 17, 24, 14, 9);
  broken(14, 7, 20, 16); broken(4, 9, 8, 7); broken(5, 24, 9, 8); broken(37, 6, 8, 9); broken(36, 23, 9, 9);
  for (const x of [17, 20, 27, 30]) for (const y of [10, 13, 16, 19]) if (s.random() < 0.8) s.put(0, PILLAR, x, y);
  s.put(0, STATUE, 23, 9, 2, 1).stairs(0, 24, 12).stairs(0, 7, 28).put(0, STATUE, 24, 28);
  s.paint(1, "passage", 6, 11, 34, 3).paint(1, "passage:a fallen passage", 6, 14, 3, 16).paint(1, "temple:the pillared hall", 16, 14, 17, 12).paint(1, "chamber", 10, 3, 9, 8).paint(1, "chamber'", 19, 3, 8, 8).paint(1, "chamber", 33, 3, 9, 8).paint(1, "chamber:the flooded room", 9, 24, 7, 7).paint(1, "tomb", 19, 26, 11, 8).paint(1, "vault:the treasury", 33, 17, 8, 8);
  return s.make("Ruins", ["On the surface", "Underground"], "passage-passage~ passage-temple+ passage-chamber temple-tomb+ temple-vault temple-chamber passage-vault", { ways: [[0, 24, 35], [0, 2, 20], [0, 45, 18]], goals: ["tomb", "vault"], sky: true });
}

/** A station in orbit: a hub, four arms and a ring of modules, with the machinery under it and those who run it over it. */
function station(seed: number): Built {
  const s = new Site("station", seed);
  s.paint(0, "hall:the ring", 3, 3, 40, 30).none(0, 6, 6, 34, 24).paint(0, "hall:an arm", 21, 6, 4, 24).paint(0, "hall:an arm", 6, 16, 34, 4).paint(0, "concourse:the hub", 16, 11, 14, 14).paint(0, "shop:the station store", 16, 11, 5, 5).paint(0, "mess", 25, 11, 5, 5).paint(0, "customs", 16, 20, 5, 5).paint(0, "medical", 25, 20, 5, 5);
  s.row(0, "dock", 2, 16, 0, 7, 3).row(0, "dock", 2, 16, 33, 7, 3).row(0, "bed:a cabin", 4, 43, 8, 5, 5, true).paint(0, "warehouse", 0, 8, 3, 9).paint(0, "workshop", 0, 17, 3, 9).paint(0, "lounge", 34, 0, 9, 3).paint(0, "store", 4, 33, 9, 3).paint(0, "lab:the laboratory", 4, 0, 9, 3).paint(0, "brig", 34, 33, 6, 3);
  s.paint(1, "hall", 16, 11, 14, 14).paint(1, "control", 16, 11, 14, 7).row(1, "office", 2, 16, 20, 5, 5).paint(1, "security", 26, 20, 4, 5).stairs(0, 23, 14, 1, "lift");
  s.none(1, 23, 14, 1, 1).paint(1, "hall:the lift", 22, 14, 3, 6);
  s.paint(2, "hall:the lower deck", 13, 15, 20, 6).paint(2, "power", 13, 6, 20, 9).paint(2, "workshop:life support", 13, 21, 10, 8).paint(2, "warehouse:the fuel refinery", 23, 21, 10, 8).stairs(0, 23, 21, 2, "lift").stairs(0, 14, 17, 2, "lift");
  s.paint(2, "hall:the lift", 22, 20, 3, 3);
  return s.make("A space station", ["The main deck", "The command deck", "The lower deck"], "hall-hall~ hall-concourse+! concourse-shop concourse-mess~ concourse-customs concourse-medical hall-dock! hall-bed hall-warehouse hall-workshop hall-lounge hall-store hall-lab hall-brig hall-control! hall-office hall-security hall-power!", { ways: [[0, 19, 1], [0, 26, 34], [0, 19, 34]], goals: ["control", "power"], up: [1], aboard: true });
}

/** The ports' classes; and how much each has of what a port has: berths and shops, by its class. */
export type PortClass = "A" | "B" | "C" | "D" | "E" | "X";
const PORT: Readonly<Record<"A" | "B" | "C" | "D", { berths: number; shops: number }>> = { A: { berths: 5, shops: 8 }, B: { berths: 4, shops: 6 }, C: { berths: 3, shops: 4 }, D: { berths: 1, shops: 1 } };

/** A port in orbit: ships at one side of the concourse, whatever it sells at the other, and its works on the deck below. */
function highport(cls: "A" | "B" | "C" | "D", seed: number): Built {
  const s = new Site(`highport${cls}`, seed), { berths, shops } = PORT[cls], W = Math.max(berths * 11, shops * 7, 24), grand = cls === "A" || cls === "B";
  s.paint(0, "concourse", 0, 7, W + 6, 9).row(0, "shop", shops, 0, 0, 7, 7);
  if (shops * 7 < W) s.paint(0, "store:the port store", shops * 7, 0, W - shops * 7, 7);
  // At the seaward side: a customs hall, and past it the bays, each behind its airlock.
  s.paint(0, "customs", 0, 16, W, 6);
  for (let n = 0; n < berths; n++) s.paint(0, n % 2 ? "lock'" : "lock", n * 11 + 4, 22, 3, 2).paint(0, n % 2 ? "dock'" : "dock", n * 11, 24, 10, 6);
  s.paint(0, "security", W + 6, 7, 5, 9).paint(0, "medical", W, 16, 6, 6).paint(0, "mess", W, 0, 6, 7);
  if (grand) s.paint(0, "lounge:the Travellers' Aid Society's hostel", -8, 0, 8, 10).row(0, "bed:a hostel room", 2, -8, 10, 8, 3, true);
  // The deck over it, for those who run the port; and the one under it, for its works.
  s.paint(1, "hall", 0, 9, W, 3).paint(1, "control:traffic control", 0, 3, 12, 6).paint(1, "office:the port warden's office", 12, 3, 7, 6);
  for (let x = 19, n = 0; x + 6 <= W; x += 6, n++) s.paint(1, n % 2 ? "office'" : "office", x, 3, 6, 6);
  s.stairs(0, 3, 10, 1, "lift").stairs(0, W - 3, 10, 1, "lift");
  s.paint(2, "hall", 0, 9, W, 3).paint(2, "power", 0, 12, 14, 9).paint(2, "warehouse", 14, 12, W - 14, 9).paint(2, "workshop:life support", 0, 3, 12, 6).paint(2, "warehouse:the fuel store", 12, 3, W - 12, 6).stairs(0, 5, 11, 2, "lift").stairs(0, W - 5, 11, 2, "lift");
  if (cls !== "D") s.paint(2, "hangar:the repair yard", W, 3, cls === "C" ? 12 : 22, 18);
  return s.make(`A highport, class ${cls}`, ["The concourse", "The upper deck", "The works"], "concourse-shop+ concourse-store concourse-customs+ customs-lock! lock-dock! concourse-security concourse-mess~ customs-medical concourse-lounge+ lounge-bed concourse-bed hall-control! hall-office hall-power! hall-warehouse+ hall-workshop hall-hangar+ warehouse-hangar", { ways: Array.from({ length: berths }, (_, n): [number, number, number] => [0, n * 11 + 5, 28]), goals: ["control:traffic control", "power"], up: [1], aboard: true });
}

/** A port on the ground, our ship down on its pad: from a great port with a yard of its own to bare rock, or nothing at all. */
function downport(cls: PortClass, seed: number, tons: number): Built {
  const s = new Site(`downport${cls}`, seed), [sw, sl] = shipSize(tons), ship = (x: number, y: number) => s.put(0, HULL, x, y, sl, sw);
  if (cls === "E" || cls === "X") {
    // E: a marked bit of bedrock. X: not even that.
    s.paint(0, "rocks", 0, 0, 52, 34).paint(0, cls === "E" ? "pad:the bare rock they call a port" : "dust:a clearing among the rocks", 5, 6, 30, 22).paint(0, cls === "E" ? "store:the beacon hut" : "store:an old survey hut", 39, 9, 6, 5);
    ship(20 - Math.floor(sl / 2), 17 - Math.floor(sw / 2));
    if (cls === "E") s.paint(0, "office:the port officer's hut", 39, 17, 6, 5);
    else s.put(0, CONTAINER, 38, 20, 2, 1).put(0, CRATES, 41, 19).put(0, CRATES, 42, 21);
    return s.make(cls === "E" ? "A downport, class E" : "No port, class X", ["On the surface"], cls === "E" ? "pad-store rocks-store rocks-office" : "rocks-store", { ways: [[0, 20 + Math.ceil(sl / 2) + 2, 17], [0, 49, 31], [0, 49, 2]], goals: cls === "E" ? ["store:the beacon hut", "office:the port officer's hut"] : ["store:an old survey hut", "dust:a clearing among the rocks"], sky: true });
  }
  const { berths, shops } = PORT[cls], pads = Math.min(2, Math.ceil(berths / 2)), H = pads * 20 + 4, T = Math.max(H, shops * 5 + 10);
  // From left to right: the pads, the apron, the terminal along it, and the town's street beyond.
  s.paint(0, "street:the way to the town", 40, 0, 30, T).paint(0, "dust:the apron", 0, 0, 44, T);
  for (let n = 0; n < pads; n++) s.paint(0, `pad:landing pad ${n + 1}`, 2, 2 + n * 20, 28, 18);
  ship(16 - Math.floor(sl / 2), 11 - Math.floor(sw / 2));
  s.paint(0, "customs", 40, 3, 6, T - 6).paint(0, "concourse", 46, 3, 6, T - 6).row(0, "shop", shops, 52, 3, 8, 5, true).paint(0, "mess", 52, 3 + shops * 5, 8, Math.max(4, T - 6 - shops * 5));
  s.paint(0, "security", 40, 3, 6, 5).paint(0, "medical", 40, T - 8, 6, 5);
  // Over the terminal: the tower.
  s.paint(1, "hall", 46, 3, 6, T - 6).paint(1, "control:the control tower", 40, 3, 6, 8).paint(1, "office:the port warden's office", 40, 11, 6, 6).stairs(0, 48, 5, 1, "lift").stairs(0, 48, T - 5, 1, "lift");
  for (let y = 3, n = 0; y + 5 <= T - 3 && n < shops; y += 5, n++) s.paint(1, n % 2 ? "office'" : "office", 52, y, 8, 5);
  // The works across the apron.
  if (cls === "D") s.paint(0, "store:the fuel shed", 32, 2, 5, 5).paint(0, "power:the generator", 32, T - 7, 5, 5);
  else s.paint(0, "warehouse", 0, T, 16, 10).paint(0, "power", 16, T, 10, 10).paint(0, cls === "C" ? "workshop:the repair shed" : "hangar:the repair yard", 26, T, cls === "C" ? 14 : 26, 10);
  if (cls === "A") s.paint(0, "lounge:the Travellers' Aid Society's hostel", 60, 3, 8, 12).row(0, "bed:a hostel room", 4, 60, 15, 8, 4, true);
  return s.make(`A downport, class ${cls}`, ["The port", "The upper floor"], "dust-customs+ customs-concourse+ concourse-shop concourse-mess~ customs-security concourse-security customs-medical concourse-medical street-mess+ street-shop dust-store dust-power dust-warehouse+ dust-workshop+ dust-hangar+ warehouse-power shop-lounge mess-lounge lounge-bed street-lounge+ street-bed hall-control! hall-office", { ways: [[0, 33, 11], [0, 66, T - 2], [0, 1, 1]], goals: ["control:the control tower", "power"], up: [1] });
}

const CLASSES = ["A", "B", "C", "D"] as const;
/** Every place there is, by the group it is listed in. */
export const PLACES: readonly { id: string; name: string; group: string; make: (seed: number, tons: number) => Built }[] = [
  { id: "labs", name: "Science labs", group: "On a world", make: labs }, { id: "mall", name: "Shopping mall", group: "On a world", make: mall }, { id: "homes", name: "Residential area", group: "On a world", make: homes }, { id: "offices", name: "Offices", group: "On a world", make: offices },
  { id: "secret", name: "Secret base", group: "On a world", make: secret }, { id: "estate", name: "Rich estate", group: "On a world", make: estate }, { id: "compound", name: "Compound", group: "On a world", make: compound }, { id: "ruins", name: "Ruins", group: "On a world", make: ruins },
  { id: "station", name: "Space station", group: "Ports and stations", make: station },
  ...CLASSES.map((c) => ({ id: `highport${c}`, name: `Highport, class ${c}`, group: "Ports and stations", make: (seed: number) => highport(c, seed) })),
  ...([...CLASSES, "E", "X"] as const).map((c) => ({ id: `downport${c}`, name: c === "X" ? "No port, class X" : `Downport, class ${c}`, group: "Ports and stations", make: (seed: number, tons: number) => downport(c, seed, tons) })),
];
