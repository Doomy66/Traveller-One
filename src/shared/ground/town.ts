/**
 * Laboratories, shopping malls, homes and estates with a plan of their own each time, by the seed (the user's, 28 December
 * 2026: they all need some variation). The one plan each had before is in places.ts, and still comes up now and then.
 */
import { along, KINDS, long, some, wing, type Want } from "./buildings";
import { FOUNTAIN, gates, HEDGE, PARAPET, PILLAR, PLANT, roomFor, tried, WALLING, type Built, type Rect, type Site } from "./layout";

/** Those that must be there, and as many of the others as the length will take, in any order. */
function filled(s: Site, must: readonly Want[], more: readonly Want[], len: number): Want[] {
  const out = [...must];
  for (const r of s.shuffled(more)) if (long(out) + r[1] <= len) out.push(r);
  return s.shuffled(out);
}
const times = (n: number, w: Want): Want[] => Array.from({ length: n }, () => w);

/** Laboratories on a passage, two or a ring of them, in their own grounds, with the one that matters under them; or `wild`, a research station among the rocks. */
export function labBlock(seed: number, wild = false): Built {
  const ground = wild ? "rocks" : "lawn";
  return tried(wild ? "outpost" : "labs", seed, (s) => {
    const lab: Want = ["lab", 8, 6, 8], main = wing(s, 0, some(s, [["lobby", 11, 6, 7], ["security", 5, 5, 6], lab, lab, ["office", 5, 5, 6], ["mess", 7, 5, 7]], [lab, ["server", 7, 5, 6], ["lab:the clean room", 7, 5, 6], ["office", 5, 5, 6], ["store", 5, 5, 6], ["workshop", 8, 6, 7]], 2), [0, 0], s.pick(KINDS));
    s.stairs(0, ...main.end);
    wing(s, 1, some(s, [["lab:the main laboratory", 12, 9, 12], ["vault:the containment room", 7, 5, 6], ["power", 9, 6, 8], ["store", 6, 4, 5]], [["office:the director's office", 7, 4, 5], lab, ["lab:the cold room", 6, 5, 6], ["server", 7, 5, 6]], 1), main.end, s.pick(["one", "one", "tee"] as const));
    const front = main.rooms.find((r) => r.part === "lobby")!, land = s.second(0, 1, main.end).round(0, ground, 7);
    if (!s.beside(0, front, ground)) throw new Error("the lobby is shut in");
    return s.make(wild ? "A research station" : "Science labs", ["Ground floor", "Underground"], `${ground}-lobby+ lobby-hall+ hall-lab hall-office hall-security lobby-security hall-mess+ hall-server hall-vault! hall-power hall-store hall-workshop lab-office lab-store`, { ways: gates(s, land, front), goals: ["lab:the main laboratory", "security"] });
  });
}

/** Two floors of shops on a covered street, with a way out through them to the square, and at times shops along that too. */
export function arcade(seed: number): Built {
  return tried("mall", seed, (s) => {
    const len = s.int(30, 40), wide = s.int(9, 12), deep = s.int(6, 8), door = s.int(7, len - 14), more = s.random() < 0.5 ? s.int(6, 13) : 0, reach = deep + more, big = s.int(8, 11), jut = s.int(0, 4), shop: Want = ["shop", 6], out = wide + reach;
    s.paint(0, "concourse", 0, 0, len, wide).paint(0, "concourse", door, wide, 7, reach);
    along(s, 0, filled(s, [["store", 5]], times(5, shop), len - 4), 0, 0, len - 4, { side: -1, deep });
    along(s, 0, filled(s, [shop], times(4, shop), door), 0, wide, door, { side: 1, deep }); along(s, 0, filled(s, [shop], times(4, shop), len - door - 7), door + 7, wide, len - door - 7, { side: 1, deep });
    if (more) { along(s, 0, filled(s, [shop], [shop], more), door, wide + deep, more, { down: true, side: -1, deep: s.int(6, Math.min(8, door + 2)) }); along(s, 0, filled(s, [shop], [shop], more), door + 7, wide + deep, more, { down: true, side: 1, deep: s.int(6, 8) }); }
    // A big store at one end; at the other, more often than not, somewhere to eat.
    s.paint(0, "shop:the department store", -big, -jut, big, wide + jut); if (s.random() < 0.7) s.paint(0, "mess:the food court", len, 0, s.int(7, 10), wide); else s.paint(0, "shop:the market", len, 0, s.int(7, 10), wide);
    s.put(0, FOUNTAIN, s.int(8, len - 9), wide >> 1); for (let x = s.int(5, 7); x < len - 4; x += s.int(6, 8)) s.put(0, s.pick([PILLAR, PLANT]), x, 2).put(0, s.pick([PILLAR, PLANT]), x, wide - 3);
    // The gallery over it, open in the middle, and the back stairs.
    s.paint(1, "concourse:the gallery", 0, 0, len, wide).none(1, 6, 3, len - 12, wide - 6).fence(1, PARAPET, 5, 2, len - 10, wide - 4);
    s.paint(0, "hall:the back stairs", len - 4, -deep, 4, deep).paint(1, "hall:the back stairs", len - 4, -deep, 4, deep).stairs(0, len - 3, -deep + 2).stairs(0, 2, wide >> 1).stairs(0, len - 3, wide >> 1);
    const upper: Want[][] = [[], []]; for (const r of s.shuffled<Want>([["shop:the jeweller's", 7], ["security", 7], ["office:the manager's office", 6]])) s.pick(upper).push(r);
    [len - 4, len].forEach((n, k) => along(s, 1, filled(s, upper[k]!, [shop, shop, shop, ["office", 7], ["office", 7]], n), 0, k ? wide : 0, n, { side: k ? 1 : -1, deep }));
    s.paint(1, "lounge:the picture house", -big, 0, big, wide).paint(0, "plaza", door - 3, out, 13, 5);
    const ground = s.round(0, "street", 6, 5);
    return s.make("A shopping mall", ["Ground floor", "The gallery"], "plaza-concourse+ concourse-shop+ concourse-mess~ concourse-store concourse-lounge+ concourse-security concourse-office concourse-hall street-hall", { ways: gates(s, ground, { x: door, y: out, w: 7, h: 5 }), goals: ["security", "shop:the jeweller's"], up: [1] });
  });
}

/** A house: its rooms by floor, across from one side and back from the front, and its stairs. */
interface House { wide: number; rooms: readonly (readonly [level: 0 | 1, part: string, x: number, back: number, w: number, h: number])[]; stairs?: readonly [number, number] }
const HOUSES: readonly House[] = [
  // A hall at one side; one down the middle; and all on the one floor.
  { wide: 14, stairs: [9, 8], rooms: [[0, "living", 0, 0, 8, 6], [0, "hall:a hall", 8, 0, 3, 11], [0, "kitchen", 0, 6, 8, 5], [0, "bath", 11, 6, 3, 5], [0, "office:a study", 11, 0, 3, 6], [1, "hall:a landing", 8, 0, 3, 11], [1, "bed", 0, 0, 8, 6], [1, "bed'", 0, 6, 8, 5], [1, "bed:a small bedroom", 11, 0, 3, 6], [1, "bath", 11, 6, 3, 5]] },
  { wide: 15, stairs: [7, 7], rooms: [[0, "living", 0, 0, 6, 10], [0, "hall:a hall", 6, 0, 3, 10], [0, "kitchen", 9, 5, 6, 5], [0, "office:a study", 9, 0, 6, 5], [1, "hall:a landing", 6, 0, 3, 10], [1, "bed", 0, 0, 6, 5], [1, "bed'", 0, 5, 6, 5], [1, "bed:the best bedroom", 9, 0, 6, 6], [1, "bath", 9, 6, 6, 4]] },
  { wide: 15, rooms: [[0, "living", 0, 0, 7, 6], [0, "hall:a hall", 7, 0, 2, 10], [0, "kitchen", 0, 6, 7, 4], [0, "bed", 9, 0, 6, 5], [0, "bath", 9, 5, 6, 2], [0, "bed:a small bedroom", 9, 7, 6, 3]] },
];
/** A street of houses, no two the same way round. */
function street(s: Site): Built {
  const each = s.int(2, 3), n = each * 2, safe = s.int(1, n - 1), empty = n > 4 && s.random() < 0.4 ? s.pick(Array.from({ length: n }, (_, k) => k).filter((k) => k && k !== safe)) : -1, back: [number, number][] = [];
  s.paint(0, "street", -4, 0, each * 18 + 5, 6);
  for (let k = 0; k < n; k++) {
    if (k === empty) continue;
    const up = k % 2 === 0, set = s.int(1, 4), over = s.random() < 0.5, { wide, rooms, stairs } = k < 2 ? s.pick(HOUSES.slice(0, 2)) : s.pick(HOUSES), left = (k >> 1) * 18 + s.int(0, 2), high = Math.max(...rooms.map((r) => r[3] + r[5]));
    const X = (x: number, w: number) => left + (over ? wide - x - w : x), Y = (at: number, h: number) => (up ? -set - at - h : 6 + set + at);
    for (const [l, part, x, at, w, h] of rooms) s.paint(l, k === safe && part === "living" ? "living:the safe house" : part, X(x, w), Y(at, h), w, h);
    if (stairs) s.stairs(0, X(stairs[0], 1), Y(stairs[1], 1));
    if (s.random() < 0.7) s.put(0, HEDGE, left - 1, Y(high + 3, 1), 6, 1).put(0, HEDGE, left + 7, Y(high + 3, 1), 6, 1);
    back.push([left + (wide >> 1), Y(high + 2, 1)]);
  }
  s.round(0, "lawn", 0, 5);
  return s.make("Homes", ["Ground floor", "Upstairs"], "lawn-hall hall-living hall-kitchen hall-bath hall-office hall-bed living-kitchen", { ways: [[0, -2, 3], [0, each * 18 - 2, 3], [0, ...s.pick(back)]], goals: ["living:the safe house", "living"], up: [1] });
}
/** A block of flats: two or three floors of them, either side of a passage. */
function flats(s: Site): Built {
  const n = s.int(3, 4), floors = s.int(2, 3), len = n * 9, lobby = s.int(0, n - 1), safe = s.int(1, floors * n * 2 - 2);
  let k = 0;
  for (let l = 0; l < floors; l++) {
    s.paint(l, "hall", 0, 0, len, 3); if (l < floors - 1) s.stairs(l, 1, 1).stairs(l, len - 2, 1);
    for (const up of [true, false]) for (let i = 0; i < n; i++) {
      const x = i * 9, y = (at: number, h: number) => (up ? -at - h : 3 + at), tick = i % 2 ? "'" : "";
      if (!l && !up && i === lobby) { s.paint(0, "lobby", x, y(0, 8), 9, 8); continue; }
      s.paint(l, k++ === safe ? "living:the safe house" : `living${tick}`, x, y(0, 4), 9, 4).paint(l, "bed", x, y(4, 4), 4, 4).paint(l, "kitchen", x + 4, y(4, 4), 3, 4).paint(l, "bath", x + 7, y(4, 4), 2, 4);
    }
  }
  s.paint(0, "street", -6, 11 + s.int(3, 5), len + 12, 6);
  const ground = s.round(0, "lawn", 0, 6);
  return s.make("Homes", ["Ground floor", "First floor", "Second floor"].slice(0, floors), "lawn-lobby+ lobby-hall+ hall-living living-bed living-kitchen living-bath", { ways: gates(s, ground, { x: lobby * 9, y: 3, w: 9, h: 8 }), goals: ["living:the safe house", "living"], up: Array.from({ length: floors - 1 }, (_, l) => l + 1) });
}
export const homesOf = (seed: number): Built => tried("homes", seed, (s) => (s.random() < 0.3 ? flats(s) : street(s)));

/** A great house, its outbuildings about the garden where they fall, and its cellars. */
export function mansion(seed: number): Built {
  return tried("estate", seed, (s) => {
    const W = s.int(50, 60), H = s.int(42, 48), lw = s.int(8, 11), lh = s.int(13, 16), a = s.int(9, 13), b = s.int(10, 13), range = s.random() < 0.5 ? s.int(5, 7) : 0, hx = s.int(5, W - 5 - a - lw - b), hy = s.int(4, 7) + range, lx = hx + a, rx = lx + lw, foot = hy + lh, gate = lx + (lw >> 1) - 2;
    s.paint(0, "garden", 0, 0, W, H).paint(0, "lawn", hx + 3, foot, a + lw + b - 6, H - foot - 3).paint(0, "street:the drive", gate, foot, 4, H - foot).fence(0, WALLING, 0, 0, W, H, [gate, H - 1, 4, 1], [W - 1, s.int(6, H - 10), 1, 2], [0, s.int(6, H - 10), 1, 2]);
    for (const x of [hx + 5, rx + b - 6]) if (Math.abs(x - gate - 2) > 4) s.put(0, s.pick([FOUNTAIN, HEDGE, PLANT]), x, foot + 4, 1, s.int(1, H - foot - 9));
    /** Two rooms one behind the other for the depth of the house. */
    const pair = (l: number, parts: readonly string[], x: number, w: number, least: number): Rect[] => { const cut = s.int(least, lh - least), [p, q] = s.shuffled(parts); s.paint(l, p!, x, hy, w, cut).paint(l, q!, x, hy + cut, w, lh - cut); return [{ x, y: hy, w, h: cut, part: p! }, { x, y: hy + cut, w, h: lh - cut, part: q! }]; };
    s.paint(0, "lobby:the great hall", lx, hy, lw, lh); pair(0, ["lounge:the ballroom", "office:the library"], hx, a, 6);
    const back = pair(0, ["mess:the dining room", "kitchen"], rx, b, 6).find((r) => r.part === "kitchen")!, cook = s.int(5, b - 4), pantry: Rect = { x: rx + cook, y: back.y, w: b - cook, h: back.h };
    s.paint(0, "store:the pantry", pantry.x, pantry.y, pantry.w, pantry.h); if (range) s.paint(0, s.pick(["lounge:the winter garden", "office:the trophy room", "lounge:the music room"]), lx, hy - range, lw, range);
    // Upstairs: a gallery round the hall, and a passage to the bedrooms.
    const p = s.int(5, lh - 7), cellar: [number, number] = [pantry.x + (pantry.w >> 1), pantry.y + (pantry.h >> 1)];
    s.paint(1, "hall:the upper gallery", lx, hy, lw, lh).none(1, lx + 3, hy + 4, lw - 6, lh - 8).fence(1, PARAPET, lx + 2, hy + 3, lw - 4, lh - 6).stairs(0, lx + 1, hy + 1); pair(1, ["bed:the master suite", "office:the study"], hx, a, 6);
    s.paint(1, "hall:the upper gallery", rx, hy + p, b, 2); along(s, 1, s.shuffled<Want>([["bed", 5], ["bed", 5]]), rx, hy + p, b, { side: -1, deep: p }); along(s, 1, s.shuffled<Want>([["bath", 4], ["bed:a guest room", 6]]), rx, hy + p + 2, b, { side: 1, deep: lh - p - 2 });
    s.stairs(0, ...cellar, 2); wing(s, 2, some(s, [["store:the wine cellar", 8, 6, 9], ["vault", 7, 6, 7], ["security", 5, 5, 6], ["power", 8, 4, 6]], [["store", 6, 5, 6], ["workshop:the laundry", 7, 5, 6], ["lab:a private laboratory", 7, 6, 7]], 0), cellar, s.pick(["one", "one", "tee"] as const), "hall:the cellar passage");
    const had: Rect[] = [{ x: hx, y: hy - range, w: a + lw + b, h: lh + range }, { x: hx + 3, y: foot, w: a + lw + b - 6, h: H - foot }], outside: [string, number, number][] = [["garage", 7, 8], ...s.shuffled<[string, number, number]>([["store:the stables", 9, 6], ["store:the summer house", 5, 5], ["bed:the staff cottage", 8, 7], ["workshop:the gardener's shed", 5, 5], ["security:the gatehouse", 5, 5]]).slice(0, s.int(1, 4))];
    for (const [part, bw, bh] of outside) { const r = roomFor(s, had, { x: 5, y: 3, w: W - 10, h: H - 6 }, bw, bh); if (r) s.paint(0, part, r.x, r.y, r.w, r.h); }
    return s.make("A rich estate", ["Ground floor", "Upstairs", "The cellar"], "lawn-lobby+ street-lobby+ garden-lobby+ lobby-lounge+ lobby-office lobby-mess+ mess-kitchen lobby-kitchen kitchen-store garden-garage garden-store garden-bed garden-workshop garden-security hall-bed hall-office hall-bath hall-store hall-vault! hall-security hall-power hall-workshop hall-lab",
      { ways: [[0, gate + 1, H - 2], ...gates(s, { x: 0, y: 0, w: W, h: H }, { x: hx, y: hy, w: a + lw + b, h: lh }).slice(1)], goals: ["office:the study", "vault"], up: [1] });
  });
}
