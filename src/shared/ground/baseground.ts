/**
 * A corsair base as ground to fight on: the Drinaxian Companion's example (pp82-89), to its tonnages at two squares a
 * ton. On the surface a 400-ton landing field and an entry block like an old prospecting camp; under it a tunnel to a
 * hall, the corsairs' quarters off it, guest quarters with a brig, a chamber with the armoury, workshop and stores, and a
 * lower level with the power plant. How the rooms lie, and how many quarters there are, comes from the base's own seed.
 */
import { rng } from "../seeded";
import { OPEN, SIDES, WALL, type Door, type Field, type Link, type Room, type Square, type Thing } from "./field";

const CRATES: Thing = { what: "crates", solid: true, tall: false, protection: 8 }, MACHINE: Thing = { what: "machinery", solid: true, tall: true, protection: 10 };
const FURNITURE: Thing = { what: "furniture", solid: false, tall: false, protection: 6 }, CONSOLE: Thing = { what: "a console", solid: false, tall: false, protection: 6 };
/** Rocks go by the book's stone wall (Core p78): some to shelter behind, some too big to see over. */
const ROCK: Thing = { what: "a rock", solid: true, tall: false, protection: 8 }, CRAG: Thing = { ...ROCK, what: "a crag", tall: true, height: 3 }, HULL: Thing = { what: "the ship", solid: true, tall: true, protection: 15, height: 10 };

export const SURFACE = 0, UNDER = 1, LOWER = 2;
/** The air over the field: not a level to look at, but to fly in. */
const SKY = 3;
/** A base's ground, with the places in it the raid asks for: the foot of our ramp, and rooms by what they are. */
export interface BaseGround { field: Field; /** The square of the surface at a place as it is built, across and down from the block toward our ship. */ spot(x: number, y: number): number; ramp: number; /** The shaft's head, in the entry block. */ shaft: number; power: number; hall: number; brig: number; armoury: number; stores: number[]; block: number; /** Where the corsairs live, their leader's first. */ quarters: number[]; outside: ReadonlySet<number> }

/** Our ship on their field, in squares: a rough outline, for what she hides. */
const shipSize = (tons: number): [number, number] => { const w = Math.max(3, Math.min(11, Math.round(Math.sqrt(tons) / 2.4))); return [w, Math.min(24, Math.round(w * 2.2))]; };

export function baseGround(name: string, seed: string, o: { gravity: number; airless: boolean; tons: number }): BaseGround {
  const random = rng(seed, "ground"), squares: Square[] = [], rooms: Room[] = [], doors: Door[] = [], links: Link[] = [], index = new Map<string, number>(), edge = new Map<string, number>();
  const at = (l: number, x: number, y: number) => index.get(`${l},${x},${y}`) ?? -1, pair = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  // The rooms underground may lie the other way about, either way.
  const flipX = random() < 0.5, flipY = random() < 0.5, clear = new Set<number>();
  const X = (l: number, x: number) => (l && l !== SKY && flipX ? -x : x), Y = (l: number, y: number) => (l && l !== SKY && flipY ? -y : y);
  const get = (l: number, x: number, y: number) => at(l, X(l, x), Y(l, y));
  const room = (level: number, kind: string, called: string, x: number, y: number, w: number, h: number): Room => {
    const r: Room = { id: rooms.length, kind, name: called, level, squares: [] };
    rooms.push(r);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      if (get(level, i, j) >= 0) continue;
      const s: Square = { i: squares.length, level, x: X(level, i), y: Y(level, j), room: r.id };
      squares.push(s); index.set(`${level},${s.x},${s.y}`, s.i); r.squares.push(s.i);
    }
    return r;
  };
  /** A door between two squares side by side, or squares in a row along the same wall. */
  const door = (level: number, iris: boolean, ...between: [number, number, number, number][]) => {
    const d: Door = { id: doors.length, iris, level, outer: false, between: [] };
    doors.push(d);
    for (const [ax, ay, bx, by] of between) { const a = get(level, ax, ay), b = get(level, bx, by); if (a < 0 || b < 0) throw new Error(`No door at ${ax},${ay} to ${bx},${by}`); edge.set(pair(a, b), d.id); d.between.push([a, b]); clear.add(a); clear.add(b); }
  };
  const fill = (r: Room, t: Thing, share: number) => { for (const i of r.squares) if (!clear.has(i) && !squares[i]!.thing && random() < share) squares[i]!.thing = t; };

  // ---- The surface: the field, the block at its end, and broken ground all round ----
  const W = 34, H = 58, block = room(SURFACE, "cargo", "the entry block's stores", 12, 7, 10, 10);
  room(SURFACE, "airlock", "the block's airlock", 16, 17, 2, 2);
  const refinery = room(SURFACE, "refinery", "the fuel refinery", 22, 13, 2, 4);
  const pad = room(SURFACE, "landing", "the landing field", 3, 25, 28, 28);
  const wilds = [room(SURFACE, "rocks", "the rocks behind the block", 0, 0, W, 12), room(SURFACE, "rocks", "the ground before the block", 0, 12, W, 13), room(SURFACE, "rocks", "the rocks round the field", 0, 25, W, H - 25)];
  door(SURFACE, true, [16, 18, 16, 19], [17, 18, 17, 19]); door(SURFACE, true, [16, 16, 16, 17], [17, 16, 17, 17]); door(SURFACE, false, [21, 14, 22, 14]);
  const open = new Set([pad.id, ...wilds.map((r) => r.id)]);
  // Our ship stands on the field, her ramp down on the side away from the block.
  const [sw, sl] = shipSize(o.tons), sx = 17 - Math.floor(sw / 2), sy = 51 - sl;
  for (let y = sy; y < sy + sl; y++) for (let x = sx; x < sx + sw; x++) { const i = at(SURFACE, x, y); if (i >= 0) squares[i]!.thing = HULL; }
  const ramp = at(SURFACE, 17, Math.min(52, sy + sl));
  for (const i of pad.squares) { const s = squares[i]!; if (!s.thing && Math.hypot(s.x - 17, s.y - 51) > 4 && random() < 0.012) s.thing = CRATES; }
  for (const r of wilds) for (const i of r.squares) {
    const s = squares[i]!, edgeOf = Math.min(s.x, s.y, W - 1 - s.x, H - 1 - s.y);
    // A way kept open from the field to the block's door.
    if ((s.x >= 15 && s.x <= 18 && s.y >= 19) || clear.has(i)) continue;
    const roll = random();
    if (roll < (edgeOf < 2 ? 0.3 : 0.05)) s.thing = CRAG; else if (roll < (edgeOf < 2 ? 0.45 : 0.17)) s.thing = ROCK;
  }

  // ---- Underground: the hall, and what opens off it ----
  const hall = room(UNDER, "commonAreas", "the hall", 0, 0, 16, 12), quarters: number[] = [], wanted = 4 + Math.floor(random() * 3);
  const slots = ([[-3, -1, 2], [5, -1, 7], [13, -1, 14], [-3, 1, 2], [5, 1, 7], [13, 1, 14]] as [number, -1 | 1, number][]).map((x) => ({ x, v: random() })).sort((a, b) => a.v - b.v).slice(0, wanted).map((s) => s.x);
  slots.forEach(([x, dir, way], n) => {
    // A passage two squares long, a common room, and the two cabins at its far end.
    const y = (j: number) => (dir < 0 ? -1 - j : 12 + j), top = (j: number, h: number) => (dir < 0 ? y(j + h - 1) : y(j)), whose = n ? "a corsair's" : "their leader's";
    room(UNDER, "~corridor", "a passage", way, top(0, 2), 1, 2);
    room(UNDER, "commonAreas", n ? "the corsairs' quarters" : "their leader's quarters", x, top(2, 5), 6, 5);
    const big = room(UNDER, "staterooms", `${whose} stateroom`, x, top(7, 5), 4, 5); room(UNDER, "staterooms", "a cabin", x + 4, top(7, 5), 2, 5);
    door(UNDER, false, [way, dir < 0 ? 0 : 11, way, y(0)]); door(UNDER, false, [way, y(1), way, y(2)]); door(UNDER, false, [x + 1, y(6), x + 1, y(7)]); door(UNDER, false, [x + 4, y(6), x + 4, y(7)]);
    quarters.push(big.id);
  });
  // The way down from the block: a long sloping tunnel, with an airlock at the hall.
  room(UNDER, "~corridor", "the tunnel", -20, 9, 20, 2);
  door(UNDER, true, [-1, 9, 0, 9], [-1, 10, 0, 10]);
  // The guests' side, beyond its own airlock: a common room, cabins, and the brig.
  room(UNDER, "~corridor", "a passage", -2, 3, 2, 2); room(UNDER, "commonAreas", "the guests' common room", -12, -3, 10, 11);
  const brig = room(UNDER, "brig", "the brig", -16, 5, 4, 3);
  for (let n = 0; n < 4; n++) { room(UNDER, "staterooms", "a guest's cabin", -16, -3 + n * 2, 4, 2); door(UNDER, false, [-13, -3 + n * 2, -12, -3 + n * 2]); }
  door(UNDER, true, [-1, 3, 0, 3], [-1, 4, 0, 4]); door(UNDER, false, [-3, 3, -2, 3], [-3, 4, -2, 4]); door(UNDER, false, [-13, 6, -12, 6]);
  // The eighth chamber: the armoury and the workshop either side of the way in, then the stores, and the stairs down.
  room(UNDER, "~corridor", "a passage", 16, 5, 6, 2);
  const armoury = room(UNDER, "armoury", "the armoury", 18, 0, 4, 5), workshop = room(UNDER, "workshop", "the workshop", 18, 7, 4, 5), stores = room(UNDER, "cargo", "the stores", 22, 0, 8, 12);
  door(UNDER, false, [15, 5, 16, 5], [15, 6, 16, 6]); door(UNDER, false, [19, 4, 19, 5]); door(UNDER, false, [19, 6, 19, 7]); door(UNDER, false, [21, 5, 22, 5], [21, 6, 22, 6]);

  // ---- The lower level: the power plant ----
  room(LOWER, "~corridor", "the foot of the stairs", 26, 0, 3, 2);
  const power = room(LOWER, "powerPlant", "the power plant", 23, 2, 8, 6);
  door(LOWER, false, [27, 1, 27, 2]);
  const join = (a: number, b: number) => { links.push({ a, b, how: "stairs" }); clear.add(a); clear.add(b); };
  const shaft = at(SURFACE, 13, 8);
  join(shaft, get(UNDER, -20, 9)); join(get(UNDER, 28, 0), get(LOWER, 28, 0));

  fill(block, CRATES, 0.2); fill(refinery, MACHINE, 0.3); fill(hall, FURNITURE, 0.12); fill(stores, CRATES, 0.24); fill(workshop, FURNITURE, 0.25); fill(armoury, FURNITURE, 0.2); fill(power, MACHINE, 0.22);
  for (const r of rooms) if (r.kind === "staterooms" || (r.kind === "commonAreas" && r !== hall)) fill(r, FURNITURE, 0.15);
  const seat = power.squares.find((i) => !clear.has(i) && !squares[i]!.thing);
  if (seat !== undefined) squares[seat]!.thing = CONSOLE;

  const air = room(SKY, "sky", "the air over the field", 0, 0, W, H);
  for (const id of [...open, air.id]) rooms[id]!.open = true;
  const zoneOf = (i: number) => (open.has(squares[i]!.room) ? -1 : squares[i]!.room);
  const between = (a: number, b: number): number => { const e = edge.get(pair(a, b)); return e ?? (zoneOf(a) === zoneOf(b) ? OPEN : WALL); };
  const field: Field = { name, levels: ["On the surface", "Underground", "The lower level"], squares, rooms, doors, links, aboard: false, gravity: o.gravity, air: true, sky: { level: SKY, over: SURFACE }, at, between };
  if (o.airless) for (const id of [...open, air.id]) rooms[id]!.airless = true;
  // Anything that shuts part of a room off, or stands where there is no way round it, is taken away.
  const reach = new Set([ramp]), go = () => { reach.clear(); reach.add(ramp); for (const i of reach) { const s = squares[i]!; for (const [dx, dy] of SIDES) { const j = at(s.level, s.x + dx, s.y + dy); if (j >= 0 && !reach.has(j) && !squares[j]!.thing?.solid && between(i, j) !== WALL) reach.add(j); } for (const l of links) if (l.a === i || l.b === i) reach.add(l.a === i ? l.b : l.a); } };
  delete squares[ramp]!.thing;
  for (let n = 0; n < 200; n++) {
    go();
    // Out of doors a hollow among the rocks may stay shut off; indoors nothing may: one thing beside what is cut off goes at a time.
    const lost = squares.filter((s) => !reach.has(s.i) && !s.thing?.solid && !open.has(s.room) && s.level !== SKY);
    const by = lost.flatMap((s) => SIDES.map(([dx, dy]) => at(s.level, s.x + dx, s.y + dy)).filter((j) => j >= 0 && squares[j]!.thing?.solid && between(s.i, j) === OPEN));
    if (!by.length) break;
    delete squares[by.find((j) => SIDES.some(([dx, dy]) => { const s = squares[j]!, k = at(s.level, s.x + dx, s.y + dy); return k >= 0 && reach.has(k) && between(j, k) === OPEN; })) ?? by[0]!]!.thing;
  }
  // Built standing on end; drawn, and played, lying on its side, our ship at the left.
  for (const s of squares) [s.x, s.y] = [H - 1 - s.y, s.x];
  field.at = (l, x, y) => at(l, y, H - 1 - x);
  return { field, spot: (x, y) => at(SURFACE, x, y), ramp, shaft, power: power.id, hall: hall.id, brig: brig.id, armoury: armoury.id, stores: [stores.id, block.id], block: block.id, quarters, outside: open };
}
