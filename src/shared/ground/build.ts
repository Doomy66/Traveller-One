/**
 * Ground built rather than read from a floor plan: rooms laid out in squares, doors between them, ways up and down and
 * what stands about, made into a Field (field.ts). The corsair bases (baseground.ts) and every other place a fight on
 * foot can be at (places.ts) are built with it.
 */
import { OPEN, pairKey, placeKey, SIDES, WALL, type Door, type Field, type Link, type Room, type Square, type Thing } from "./field";

export const CRATES: Thing = { what: "crates", solid: true, tall: false, protection: 8 }, MACHINE: Thing = { what: "machinery", solid: true, tall: true, protection: 10 };
export const FURNITURE: Thing = { what: "furniture", solid: false, tall: false, protection: 6 }, CONSOLE: Thing = { what: "a console", solid: false, tall: false, protection: 6 };
/** Rocks go by the book's stone wall (Core p78): some to shelter behind, some too big to see over. */
export const ROCK: Thing = { what: "a rock", solid: true, tall: false, protection: 8 }, CRAG: Thing = { ...ROCK, what: "a crag", tall: true, height: 3 }, HULL: Thing = { what: "the ship", solid: true, tall: true, protection: 15, height: 10 };
/** A ship standing on a field, in squares: a rough outline, for what she hides. */
export const shipSize = (tons: number): [number, number] => { const w = Math.max(3, Math.min(11, Math.round(Math.sqrt(tons) / 2.4))); return [w, Math.min(24, Math.round(w * 2.2))]; };

export class Builder {
  readonly squares: Square[] = []; readonly rooms: Room[] = []; readonly doors: Door[] = []; readonly links: Link[] = [];
  /** Where a room runs into another with nothing between them. */
  readonly gaps: [number, number][] = [];
  /** Squares kept clear: at doors, and at ways up and down. */
  readonly clear = new Set<number>();
  private index = new Map<number, number>(); private edge = new Map<number, number>();
  /** `turned`: where a place as it is laid out comes to be, on a level (some lie the other way about). */
  constructor(private turned: (level: number, x: number, y: number) => [number, number] = (_l, x, y) => [x, y]) {}

  /** The square at a place as it came to be, and as it is laid out; or -1. */
  at(l: number, x: number, y: number): number { return this.index.get(placeKey(l, x, y)) ?? -1; }
  get(l: number, x: number, y: number): number { return this.at(l, ...this.turned(l, x, y)); }
  /** A room of these places, but for any that are taken. */
  region(level: number, kind: string, called: string, places: Iterable<readonly [number, number]>): Room {
    const r: Room = { id: this.rooms.length, kind, name: called, level, squares: [] };
    this.rooms.push(r);
    for (const [x, y] of places) {
      const [X, Y] = this.turned(level, x, y), k = placeKey(level, X, Y);
      if (this.index.has(k)) continue;
      const s: Square = { i: this.squares.length, level, x: X, y: Y, room: r.id };
      this.squares.push(s); this.index.set(k, s.i); r.squares.push(s.i);
    }
    return r;
  }
  room(level: number, kind: string, called: string, x: number, y: number, w: number, h: number): Room {
    return this.region(level, kind, called, Array.from({ length: w * h }, (_, n) => [x + (n % w), y + Math.floor(n / w)] as const));
  }
  /** A door between two squares side by side, or squares in a row along the same wall. */
  door(level: number, iris: boolean, ...between: [number, number, number, number][]): void {
    this.hang(level, iris, between.map(([ax, ay, bx, by]) => {
      const a = this.get(level, ax, ay), b = this.get(level, bx, by);
      if (a < 0 || b < 0) throw new Error(`No door at ${ax},${ay} to ${bx},${by}`);
      return [a, b];
    }));
  }
  hang(level: number, iris: boolean, between: [number, number][]): void {
    const d: Door = { id: this.doors.length, iris, level, outer: false, between };
    this.doors.push(d);
    for (const [a, b] of between) { this.edge.set(pairKey(a, b), d.id); this.clear.add(a); this.clear.add(b); }
  }
  /** Nothing between two rooms there: a way through with no door. */
  gap(a: number, b: number): void { this.edge.set(pairKey(a, b), OPEN); this.gaps.push([a, b]); }
  join(a: number, b: number, how: Link["how"] = "stairs", up = false): void { this.links.push({ a, b, how, ...(up ? { up: true } : {}) }); this.clear.add(a); this.clear.add(b); }
  /** A thing on this share of a room's squares. */
  fill(r: Room, t: Thing, share: number, random: () => number): void { for (const i of r.squares) if (!this.clear.has(i) && !this.squares[i]!.thing && random() < share) this.squares[i]!.thing = t; }

  /** The rooms made into ground: those `open` run into one another, being out of doors; `sky`, the level of the air over the first. */
  field(name: string, levels: string[], o: { open: ReadonlySet<number>; gravity: number; aboard?: boolean; sky?: number; airless?: boolean; /** The levels under the ground. */ deep?: readonly number[] }): Field {
    const { squares, rooms, edge } = this, zoneOf = (i: number) => (o.open.has(squares[i]!.room) ? -1 : squares[i]!.room);
    for (const id of o.open) { rooms[id]!.open = true; if (o.airless) rooms[id]!.airless = true; }
    return { name, levels, squares, rooms, doors: this.doors, links: this.links, aboard: !!o.aboard, gravity: o.gravity, air: true, ...(o.deep?.length ? { deep: o.deep } : {}), ...(o.sky !== undefined ? { sky: { level: o.sky, over: 0 } } : {}),
      at: (l, x, y) => this.at(l, x, y), between: (a, b) => edge.get(pairKey(a, b)) ?? (zoneOf(a) === zoneOf(b) ? OPEN : WALL) };
  }

  /** The nearest way out of some squares to where `reach` is, by doors and stairs, cleared of what stands in it. False if there is none. */
  private dig(field: Field, from: readonly number[], reach: ReadonlySet<number>): boolean {
    const { squares, links } = this, came = new Map<number, number>(from.map((i) => [i, -1]));
    for (const i of came.keys()) {
      if (reach.has(i)) { for (let k = i; k >= 0; k = came.get(k)!) if (squares[k]!.thing?.solid) delete squares[k]!.thing; return true; }
      const s = squares[i]!, next = [...SIDES.map(([dx, dy]) => this.at(s.level, s.x + dx, s.y + dy)).filter((j) => j >= 0 && field.between(i, j) !== WALL), ...links.flatMap((l) => (l.a === i ? [l.b] : l.b === i ? [l.a] : []))];
      for (const j of next) if (!came.has(j)) came.set(j, i);
    }
    return false;
  }
  /** Anything that shuts part of a room off from `start`, or stands where there is no way round it, taken away. */
  prune(field: Field, start: number, open: ReadonlySet<number>): void {
    const { squares, links } = this, { between } = field, reach = new Set([start]);
    const go = () => { reach.clear(); reach.add(start); for (const i of reach) { const s = squares[i]!; for (const [dx, dy] of SIDES) { const j = this.at(s.level, s.x + dx, s.y + dy); if (j >= 0 && !reach.has(j) && !squares[j]!.thing?.solid && between(i, j) !== WALL) reach.add(j); } for (const l of links) if (l.a === i || l.b === i) reach.add(l.a === i ? l.b : l.a); } };
    delete squares[start]!.thing;
    for (let n = 0; n < 200; n++) {
      go();
      // Out of doors a hollow among the rocks may stay shut off; indoors nothing may: one thing beside what is cut off goes at a time.
      const lost = squares.filter((s) => !reach.has(s.i) && !s.thing?.solid && !open.has(s.room) && s.level !== field.sky?.level);
      const by = lost.flatMap((s) => SIDES.map(([dx, dy]) => this.at(s.level, s.x + dx, s.y + dy)).filter((j) => j >= 0 && squares[j]!.thing?.solid && between(s.i, j) === OPEN));
      // Nothing beside it indoors: rocks out of doors have its way in closed.
      if (!by.length) { if (lost.length && this.dig(field, lost.map((s) => s.i), reach)) continue; break; }
      delete squares[by.find((j) => SIDES.some(([dx, dy]) => { const s = squares[j]!, k = this.at(s.level, s.x + dx, s.y + dy); return k >= 0 && reach.has(k) && between(j, k) === OPEN; })) ?? by[0]!]!.thing;
    }
  }
}
