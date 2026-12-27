/**
 * What the ship's sensors go on showing those who are out on foot (the user's, 25 December 2026). One scan is made as they
 * go in (shipscan.ts), and what it reaches holds for the whole fight: people are shown where they are now. It is told
 * to them, not seen by them, so nobody can be shot at by it. Our side only.
 */
import { SIDES, under, WALL, type Field } from "./field";
import type { Fighter, Ground } from "./fight";

/** What the scan reaches, by Core p160's levels. */
export interface Scan {
  /** Who works the sensors; none for the ship's own cameras. */
  who?: string;
  /** Whether the open ground shows, and anyone on it. */
  open: boolean;
  /** The floor plan, with what each room is: all of it, or the level we go in by. */
  plan?: "all" | "part";
  /** Those indoors: each of them, or only which rooms have somebody in. */
  minds?: "each" | "rooms";
  /** Our own ship's cameras, which watch her public rooms. */
  cameras?: true;
}

/** Where a ship has cameras (Core p161: public areas such as the galley, the cargo bay and the lounge, never the staterooms). */
const PUBLIC = new Set(["~corridor", "cargo", "commonAreas", "mess", "galley"]);
export const watched = (f: Field, i: number): boolean => PUBLIC.has(f.rooms[f.squares[i]!.room]!.kind);
/** Under the ground, where no ship's sensors reach (the user's, 27 December 2026). */
const buried = (f: Field, i: number): boolean => !!f.deep?.includes(f.squares[i]!.level);
const outdoors = (f: Field, i: number): boolean => !!f.rooms[f.squares[i]!.room]!.open || f.sky?.level === f.squares[i]!.level;

/** Those of theirs the sensors show and none of ours can see, where they are now, and the rooms with somebody in them. */
export function shown(g: Ground): { people: Fighter[]; rooms: Set<number> } {
  const { field, s } = g, scan = s.scan, people: Fighter[] = [], rooms = new Set<number>();
  if (scan) for (const f of s.fighters) {
    if (f.team === 0 || f.down || s.known[0][f.id]?.now || buried(field, f.at)) continue;
    if (scan.minds === "each" || (scan.open && outdoors(field, f.at)) || (scan.cameras && watched(field, f.at))) people.push(f);
    else if (scan.minds === "rooms") rooms.add(field.squares[f.at]!.room);
  }
  return { people, rooms };
}

/** The squares ours know from the start: what the scan lays out for them, the open ground if it shows that, and our own ship. */
export function charted(g: Ground): number[] {
  const { field, s } = g, x = s.scan, way = s.exits[0], level = way === null ? 0 : field.squares[way]!.level;
  return field.squares.filter((q) => q.thing?.what === "the ship" || (x && !buried(field, q.i) && ((x.open && outdoors(field, q.i)) || x.plan === "all" || (x.plan && q.level === level)))).map((q) => q.i);
}
/**
 * More of the place known: the squares of `seen` added to `known`, with the other end of any lift or ladder among them.
 * Whether there was anything new.
 */
export function learnt(f: Field, known: Set<number>, seen: Iterable<number>): boolean {
  const had = known.size;
  for (const i of seen) { const j = under(f, i); if (j >= 0) known.add(j); }
  for (const l of f.links) if (known.has(l.a) !== known.has(l.b)) { known.add(l.a); known.add(l.b); }
  return known.size > had;
}
/** The squares nobody can set out for: all those not known, but for the first beyond what is, through a door or an open way. */
export function darkIn(f: Field, known: ReadonlySet<number>): Set<number> {
  const near = (i: number) => { const q = f.squares[i]!; return SIDES.some(([dx, dy]) => { const j = f.at(q.level, q.x + dx, q.y + dy); return j >= 0 && known.has(j) && f.between(i, j) !== WALL; }); };
  return new Set(f.squares.filter((q) => { const i = under(f, q.i); return i >= 0 && !known.has(i) && !near(i); }).map((q) => q.i));
}

/** What it shows, in words. `deep`: whether any of the place is under the ground. */
export function scanText(x: Scan, deep = false): string {
  if (x.cameras) return "Our own cameras show anyone in the corridors, the hold and the common areas. There are none in the staterooms or the engine rooms.";
  const has = [x.plan === "all" ? "the whole floor plan" : x.plan ? "the floor plan of the level we go in by" : "", ...(x.minds === "each" ? ["everyone there, indoors and out"] : [x.open ? "the open ground and anyone on it" : "", x.minds ? "which rooms have somebody in them" : ""])].filter(Boolean);
  return has.length ? `The ship's sensors show ${has.length > 1 ? `${has.slice(0, -1).join(", ")}, and ${has.at(-1)}` : has[0]}${deep ? ", but nothing under the ground" : ""}.` : "The ship's sensors make nothing of the place.";
}
