/**
 * A corsair base as ground to fight on: the Drinaxian Companion's example (pp82-89), to its tonnages at two squares a
 * ton. On the surface a 400-ton landing field and an entry block like an old prospecting camp; under it a tunnel to a
 * hall, the corsairs' quarters off it, guest quarters with a brig, a chamber with the armoury, workshop and stores, and a
 * lower level with the power plant. How the rooms lie, how big they are, which end of the hall the guests are at, and how many
 * quarters there are, comes from the base's own seed.
 */
import { rng } from "../seeded";
import { Builder, CONSOLE, CRAG, CRATES, FURNITURE, HULL, MACHINE, ROCK, shipSize } from "./build";
import type { Field, Room } from "./field";

export const SURFACE = 0, UNDER = 1, LOWER = 2;
/** The air over the field: not a level to look at, but to fly in. */
const SKY = 3;
/** A base's ground, with the places in it the raid asks for: the foot of our ramp, and rooms by what they are. */
export interface BaseGround { field: Field; /** The square of the surface at a place as it is built, across and down from the block toward our ship. */ spot(x: number, y: number): number; ramp: number; /** The shaft's head, in the entry block. */ shaft: number; power: number; hall: number; brig: number; armoury: number; stores: number[]; block: number; /** Where the corsairs live, their leader's first. */ quarters: number[]; outside: ReadonlySet<number> }

export function baseGround(name: string, seed: string, o: { gravity: number; airless: boolean; tons: number; /** Raided before 28 December 2026, when only the quarters and which way about it was differed: laid out as then. */ asBefore?: boolean }): BaseGround {
  const random = rng(seed, "ground"), flipX = random() < 0.5, flipY = random() < 0.5, size = rng(seed, "rooms");
  /** A size from the least to the most, or what it was in every base before. */
  const int = (least: number, most: number, was: number): number => (o.asBefore ? was : least + Math.floor(size() * (most - least + 1)));
  // The rooms underground may lie the other way about, either way.
  const built = new Builder((l, x, y) => (l && l !== SKY ? [flipX ? -x : x, flipY ? -y : y] : [x, y])), { squares, rooms, clear } = built;
  const at = built.at.bind(built), get = built.get.bind(built), room = built.room.bind(built), door = built.door.bind(built), join = built.join.bind(built), fill = (r: Room, t: Parameters<Builder["fill"]>[1], share: number) => built.fill(r, t, share, random);

  // ---- The surface: the field, the block at its end, and broken ground all round ----
  const W = 34, H = 58, bx = int(6, 13, 12), bw = int(Math.max(8, 19 - bx), 22 - bx, 10), by = int(5, 9, 7), block = room(SURFACE, "cargo", "the entry block's stores", bx, by, bw, 17 - by);
  room(SURFACE, "airlock", "the block's airlock", 16, 17, 2, 2);
  const fw = int(2, 5, 2), refinery = room(SURFACE, "refinery", "the fuel refinery", bx + bw, 13, fw, 4);
  const pad = room(SURFACE, "landing", "the landing field", 3, 25, 28, 28);
  const wilds = [room(SURFACE, "rocks", "the rocks behind the block", 0, 0, W, 12), room(SURFACE, "rocks", "the ground before the block", 0, 12, W, 13), room(SURFACE, "rocks", "the rocks round the field", 0, 25, W, H - 25)];
  door(SURFACE, true, [16, 18, 16, 19], [17, 18, 17, 19]); door(SURFACE, true, [16, 16, 16, 17], [17, 16, 17, 17]); door(SURFACE, false, [bx + bw - 1, 14, bx + bw, 14]);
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
  // `turned`: the guests at the far end of the hall from the tunnel, and the stores and the way down at the near one.
  const turned = int(0, 1, 0) === 1, HW = turned ? int(17, 20, 16) : int(14, 19, 16), HH = int(12, 15, 12), hall = room(UNDER, "commonAreas", "the hall", 0, 0, HW, HH), quarters: number[] = [], wanted = 4 + Math.floor(random() * (turned ? 2 : 3));
  const slots = ([[-3, -1, 2], [5, -1, 7], [13, -1, Math.min(14, HW - 1)], [-3, 1, 2], [5, 1, 7], [13, 1, Math.min(14, HW - 1)]] as [number, -1 | 1, number][]).filter(([x, dir]) => !turned || x > 0 || dir > 0).map((x) => ({ x, v: random() })).sort((a, b) => a.v - b.v).slice(0, wanted).map((s) => s.x);
  slots.forEach(([x, dir, way], n) => {
    // A passage two squares long, a common room, and the two cabins at its far end.
    const y = (j: number) => (dir < 0 ? -1 - j : HH + j), top = (j: number, h: number) => (dir < 0 ? y(j + h - 1) : y(j)), whose = n ? "a corsair's" : "their leader's";
    room(UNDER, "~corridor", "a passage", way, top(0, 2), 1, 2);
    room(UNDER, "commonAreas", n ? "the corsairs' quarters" : "their leader's quarters", x, top(2, 5), 6, 5);
    const big = room(UNDER, "staterooms", `${whose} stateroom`, x, top(7, 5), 4, 5); room(UNDER, "staterooms", "a cabin", x + 4, top(7, 5), 2, 5);
    door(UNDER, false, [way, dir < 0 ? 0 : HH - 1, way, y(0)]); door(UNDER, false, [way, y(1), way, y(2)]); door(UNDER, false, [x + 1, y(6), x + 1, y(7)]); door(UNDER, false, [x + 4, y(6), x + 4, y(7)]);
    quarters.push(big.id);
  });
  // The way down from the block: a long sloping tunnel, with an airlock at the hall.
  const ty = HH - 3, long = turned ? int(17, 24, 20) : int(18, 26, 20);
  room(UNDER, "~corridor", "the tunnel", -long, ty, long, 2);
  door(UNDER, true, [-1, ty, 0, ty], [-1, ty + 1, 0, ty + 1]);
  /** What is off either end of the hall, given as if it were at the left, or at the right: `end` turns it about, and `down` moves it. */
  const end = (right: boolean, down: number) => {
    const X = (x: number) => (right ? HW - 1 - x : x), at4 = ([ax, ay, bx2, by2]: [number, number, number, number]): [number, number, number, number] => [X(ax), ay + down, X(bx2), by2 + down];
    return { room: (kind: string, called: string, x: number, y: number, w: number, h: number) => room(UNDER, kind, called, right ? HW - x - w : x, y + down, w, h), door: (iris: boolean, ...all: [number, number, number, number][]) => door(UNDER, iris, ...all.map(at4)), X, down };
  };
  // The guests' side, beyond its own airlock: a common room, cabins, and the brig.
  const guests = end(turned, 0), beds = int(3, 4, 4), gw = int(8, 12, 10), far = -2 - gw;
  guests.room("~corridor", "a passage", -2, 3, 2, 2); guests.room("commonAreas", "the guests' common room", far, -3, gw, 11);
  const brig = guests.room("brig", "the brig", far - 4, 5, 4, 3);
  for (let n = 0; n < beds; n++) { guests.room("staterooms", "a guest's cabin", far - 4, -3 + n * 2, 4, 2); guests.door(false, [far - 1, -3 + n * 2, far, -3 + n * 2]); }
  guests.door(true, [-1, 3, 0, 3], [-1, 4, 0, 4]); guests.door(false, [-3, 3, -2, 3], [-3, 4, -2, 4]); guests.door(false, [far - 1, 6, far, 6]);
  // The eighth chamber: the armoury and the workshop either side of the way in, then the stores, and the stairs down. Above the tunnel, where they are at that end.
  const works = end(!turned, turned ? HH - 16 : int(0, HH - 12, 0)), sw2 = int(6, 10, 8);
  works.room("~corridor", "a passage", -6, 5, 6, 2);
  const armoury = works.room("armoury", "the armoury", -6, 0, 4, 5), workshop = works.room("workshop", "the workshop", -6, 7, 4, 5), stores = works.room("cargo", "the stores", -6 - sw2, 0, sw2, 12);
  works.door(false, [0, 5, -1, 5], [0, 6, -1, 6]); works.door(false, [-4, 4, -4, 5]); works.door(false, [-4, 6, -4, 7]); works.door(false, [-6, 5, -7, 5], [-6, 6, -7, 6]);

  // ---- The lower level: the power plant ----
  const foot = works.X(-6 - sw2 + 1), low = works.down, pw = int(7, 12, 8), ph = int(6, 8, 6), px = foot - int(1, pw - 2, 5), stairs = int(2, 5, 2);
  room(LOWER, "~corridor", "the foot of the stairs", foot - (turned ? 0 : 2), low, 3, stairs);
  const power = room(LOWER, "powerPlant", "the power plant", px, low + stairs, pw, ph);
  door(LOWER, false, [turned ? foot + 1 : foot - 1, low + stairs - 1, turned ? foot + 1 : foot - 1, low + stairs]);
  const shaft = at(SURFACE, bx + 1, by + 1);
  join(shaft, get(UNDER, -long, ty)); join(get(UNDER, foot, low), get(LOWER, foot, low));
  // Rooms run into one another where there wasn't the space: nothing here is let.
  for (const r of rooms) if (r.level && !r.squares.length) throw new Error(`no room for ${r.name}`);

  fill(block, CRATES, 0.2); fill(refinery, MACHINE, 0.3); fill(hall, FURNITURE, 0.12); fill(stores, CRATES, 0.24); fill(workshop, FURNITURE, 0.25); fill(armoury, FURNITURE, 0.2); fill(power, MACHINE, 0.22);
  for (const r of rooms) if (r.kind === "staterooms" || (r.kind === "commonAreas" && r !== hall)) fill(r, FURNITURE, 0.15);
  const seat = power.squares.find((i) => !clear.has(i) && !squares[i]!.thing);
  if (seat !== undefined) squares[seat]!.thing = CONSOLE;

  const air = room(SKY, "sky", "the air over the field", 0, 0, W, H);
  const field = built.field(name, ["On the surface", "Underground", "The lower level"], { open: new Set([...open, air.id]), gravity: o.gravity, sky: SKY, airless: o.airless, deep: [UNDER, LOWER] });
  built.prune(field, ramp, open);
  // Built standing on end; drawn, and played, lying on its side, our ship at the left.
  for (const s of squares) [s.x, s.y] = [H - 1 - s.y, s.x];
  field.at = (l, x, y) => at(l, y, H - 1 - x);
  return { field, spot: (x, y) => at(SURFACE, x, y), ramp, shaft, power: power.id, hall: hall.id, brig: brig.id, armoury: armoury.id, stores: [stores.id, block.id], block: block.id, quarters, outside: open };
}
