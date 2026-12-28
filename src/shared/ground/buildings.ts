/**
 * Compounds, secret bases, space stations and offices with a plan of their own each time, by the seed (the user's, 27 December
 * 2026, as ruins have: dungeons.ts): somebody who has raided one hasn't seen the next. The one plan each had before is
 * in places.ts, and still comes up now and then.
 */
import { CRATES } from "./build";
import { FOUNTAIN, PARAPET, PILLAR, Site, WALLING, type Built } from "./layout";
import { waysFrom } from "./sight";

const int = (s: Site, least: number, most: number): number => least + Math.floor(s.random() * (most - least + 1));
function shuffled<T>(s: Site, all: readonly T[]): T[] { const out = [...all]; for (let i = out.length - 1; i > 0; i--) { const j = int(s, 0, i); [out[i], out[j]] = [out[j]!, out[i]!]; } return out; }
const oneOf = <T>(s: Site, all: readonly T[]): T => all[int(s, 0, all.length - 1)]!;

/** A room wanted: what it is, the least of it along the passage, and how far back it goes. */
type Want = readonly [part: string, long: number, least?: number, most?: number];
interface Rect { part: string; x: number; y: number; w: number; h: number }
const long = (all: readonly Want[]): number => all.reduce((t, r) => t + r[1], 0);

/**
 * Rooms side by side for the whole of `len` squares from x, y along x (or down y), `side` 1 going back below (or right of)
 * the line and -1 above (or left of) it. Those with no depth of their own go back `deep`.
 */
function along(s: Site, l: number, rooms: readonly Want[], x: number, y: number, len: number, o: { down?: boolean; side: 1 | -1; deep?: number }): Rect[] {
  let spare = len - long(rooms), at = 0;
  if (spare < 0 || !rooms.length) throw new Error("no room for them");
  const wide = rooms.map((r) => r[1]), out: Rect[] = [];
  for (; spare > 0; spare--) wide[int(s, 0, wide.length - 1)]!++;
  rooms.forEach(([part, , least = 5, most = least], k) => {
    const w = wide[k]!, h = o.deep ?? int(s, least, most), back = o.side < 0 ? -h : 0, before = out.at(-1)?.part, r = { part: before === part ? `${part}'` : part, x: o.down ? x + back : x + at, y: o.down ? y + at : y + back, w: o.down ? h : w, h: o.down ? w : h };
    s.paint(l, r.part, r.x, r.y, r.w, r.h); out.push(r); at += w;
  });
  return out;
}
/** Dealt out to so many sides, so that each has about as much. */
function dealt(s: Site, rooms: readonly Want[], sides: number): Want[][] {
  const out: Want[][] = Array.from({ length: sides }, () => []);
  for (const r of shuffled(s, rooms)) out.sort((a, b) => long(a) - long(b))[0]!.push(r);
  return shuffled(s, out.map((x) => shuffled(s, x)));
}
/**
 * A level of rooms on passages three squares wide, with `from` in the main one: the one passage, one with another across its end, or
 * two with rooms between them. Where the rooms are, and the end of a passage a long way from where we came down.
 */
function wing(s: Site, l: number, rooms: readonly Want[], [ax, ay]: readonly [number, number], kind: "one" | "tee" | "loop", hall = "hall"): { rooms: Rect[]; end: [number, number] } {
  const y = ay - 1, sides = dealt(s, rooms, kind === "one" ? 2 : 3), out: Rect[] = [];
  const len = Math.max(...sides.slice(0, kind === "tee" ? 2 : 3).map(long), 12) + int(s, 0, 4), x = ax - int(s, 2, len - 3), right = ax - x < len / 2;
  s.paint(l, hall, x, y, len, 3);
  if (kind === "loop") {
    const mid = int(s, 5, 7), low = y + 3 + mid;
    s.paint(l, hall, x - 3, y, 3, mid + 6).paint(l, hall, x + len, y, 3, mid + 6).paint(l, hall, x, low, len, 3);
    out.push(...along(s, l, sides[0]!, x, y, len, { side: -1 }), ...along(s, l, sides[1]!, x, y + 3, len, { side: 1, deep: mid }), ...along(s, l, sides[2]!, x, low + 3, len, { side: 1 }));
    return { rooms: out, end: [right ? x + len + 1 : x - 2, low + 1] };
  }
  out.push(...along(s, l, sides[0]!, x, y, len, { side: -1 }), ...along(s, l, sides[1]!, x, y + 3, len, { side: 1 }));
  if (kind === "one") return { rooms: out, end: [right ? x + len - 2 : x + 1, ay] };
  // Across whichever end is further off, the rooms on the outside of it.
  const tall = Math.max(long(sides[2]!), 11) + int(s, 0, 3), top = y - int(s, 3, tall - 6), across = right ? x + len : x - 3;
  s.paint(l, hall, across, top, 3, tall);
  out.push(...along(s, l, sides[2]!, right ? across + 3 : across, top, tall, { down: true, side: right ? 1 : -1 }));
  return { rooms: out, end: [across + 1, ay - top > tall / 2 ? top + 1 : top + tall - 2] };
}
const KINDS = ["one", "tee", "loop"] as const;
/** The first of them, and as many of the rest as chance has it. */
const some = (s: Site, must: readonly Want[], may: readonly Want[], least: number): Want[] => [...must, ...shuffled(s, may).slice(0, int(s, least, may.length))];

/** A hut among the rocks, and a base of one level or two under it. */
export function hiddenBase(seed: number): Built {
  return tried("secret", seed, (s) => {
    const W = int(s, 36, 46), H = int(s, 28, 36), hx = int(s, 8, W - 16), hy = int(s, 6, H - 17), deep = s.random() < 0.7, at: [number, number] = [hx + 1, hy + 1];
    s.paint(0, "rocks", 0, 0, W, H).paint(0, `store:${oneOf(s, ["the weather station", "the survey hut", "the mine office", "the relay station", "the prospector's hut"])}`, hx, hy, int(s, 6, 8), int(s, 5, 7)).paint(0, "dust:the track", hx + 2, hy + 5, 3, H - hy - 5).stairs(0, ...at);
    const power: Want = ["power", 9, 7, 9], store: Want = ["store", 8, 5, 6];
    const main = wing(s, 1, some(s, [["control", 9, 6, 9], ["bed:the barracks", 9, 6, 8], ["armoury", 6, 5, 7], ["security:the guard post", 5, 4, 5], ...(deep ? [] : [power, store])], [["mess", 8, 5, 7], ["lab", 9, 6, 8], ["brig", 5, 4, 5], ["medical", 6, 4, 6], ["workshop", 7, 5, 6], ["bed:the officers' quarters", 6, 5, 6]], 3), at, oneOf(s, KINDS));
    if (deep) { s.stairs(1, ...main.end); wing(s, 2, [power, store, ["hangar:the hidden hangar", 16, 11, 14]], main.end, oneOf(s, ["one", "one", "tee"] as const)); }
    return s.make("A secret base", ["On the surface", "Underground", ...(deep ? ["The lower level"] : [])], "dust-store hall-security hall-bed hall-mess hall-armoury hall-control! hall-lab hall-brig hall-medical hall-workshop hall-power! hall-store hall-hangar+ power-store power-hangar+ store-hangar", { ways: [[0, hx + 3, H - 2], [0, 2, int(s, 3, H - 4)], [0, W - 3, int(s, 3, H - 4)]], goals: ["control", "power"], sky: true });
  });
}

/** A walled yard, its gates and its huts where whoever built it put them. */
export function walledYard(seed: number): Built {
  return tried("compound", seed, (s) => {
    const W = int(s, 46, 58), H = int(s, 38, 46), w = W - 10, h = H - 10, gate = int(s, 12, W - 16), side = int(s, 9, H - 13), left = s.random() < 0.5, had: { x: number; y: number; w: number; h: number }[] = [];
    s.paint(0, "rocks", 0, 0, W, H).paint(0, "dust", 5, 5, w, h).paint(0, "dust:the track", gate, 4 + h, 4, H - 4 - h).fence(0, WALLING, 5, 5, w, h, [gate, 4 + h, 4, 1], [left ? 5 : 4 + w, side, 1, 2]);
    /** Somewhere with two squares clear all round it, and out of the way of the gate. */
    const placed = (rw: number, rh: number, must: boolean) => {
      for (let t = 0; t < 120; t++) {
        const r = { x: int(s, 7, 3 + w - rw), y: int(s, 7, 3 + h - rh), w: rw, h: rh };
        if (r.y + rh > h - 1 && r.x < gate + 5 && r.x + rw > gate - 1) continue;
        if (had.every((o) => r.x + r.w + 2 <= o.x || o.x + o.w + 2 <= r.x || r.y + r.h + 2 <= o.y || o.y + o.h + 2 <= r.y)) { had.push(r); return r; }
      }
      if (must) throw new Error("no room in the yard");
      return null;
    };
    const hq = placed(int(s, 12, 16), int(s, 8, 11), true)!, split = int(s, 6, hq.w - 5), rooms = hq.h - 3;
    s.paint(0, "hall:the headquarters", hq.x, hq.y, hq.w, hq.h).paint(0, "control:the command post", hq.x, hq.y, split, rooms).paint(0, "office:the commander's office", hq.x + split, hq.y, hq.w - split, rooms);
    const huts: [part: string, a: number, b: number, must: boolean][] = [["armoury", 7, 6, true], ["bed:a barracks", 13, 7, true], ["power:the generator", 7, 6, true],
      ...shuffled(s, [["bed:a barracks'", 10, 6, false], ["mess", 9, 8, false], ["garage", 10, 8, false], ["brig", 6, 5, false], ["medical", 6, 5, false], ["workshop", 8, 6, false], ["store", 7, 7, false]] as [string, number, number, boolean][]).slice(0, int(s, 4, 7))];
    for (const [part, a, b, must] of huts) { const turned = s.random() < 0.5, r = placed(turned ? b : a, turned ? a : b, must); if (r) s.paint(0, part, r.x, r.y, r.w, r.h); }
    s.put(0, PARAPET, gate - 4, 1 + h, 3, 1).put(0, PARAPET, gate + 5, 1 + h, 3, 1).put(0, PARAPET, left ? 8 : 1 + w, side - 2, 1, 2).put(0, CRATES, int(s, 7, w), int(s, 7, h - 2), 2, 1);
    for (const x of [6, 3 + w]) for (const y of [6, 3 + h]) s.put(0, PILLAR, x, y);
    return s.make("A compound", ["The compound"], "dust-hall+ hall-control hall-office dust-bed dust-mess dust-armoury! dust-garage+ dust-power dust-brig dust-medical dust-workshop dust-store", { ways: [[0, gate + 1, H - 2], [0, left ? 2 : W - 3, side], [0, left ? W - 3 : 2, int(s, 4, H - 5)]], goals: ["control:the command post", "armoury"], sky: true });
  });
}

/** A station in orbit put together from modules, each its own way: a deck of them on their passages, who runs it over that, and the machinery under it. */
export function modules(seed: number): Built {
  return tried("station", seed, (s) => {
    const dock: Want = ["dock", 7, 4, 5], cabin: Want = ["bed:a cabin", 5, 4, 5];
    const main = wing(s, 0, [dock, dock, dock, ...some(s, [["warehouse", 8, 5, 8], cabin, cabin, ["mess", 7, 5, 6]], [["customs", 6, 5, 6], ["medical", 6, 4, 6], ["shop:the station store", 6, 5, 6], ["lab:the laboratory", 8, 5, 7], ["workshop", 7, 4, 6], ["lounge", 8, 4, 6], ["brig", 5, 4, 4], ["store", 6, 4, 6], cabin, cabin], 4)], [0, 0], oneOf(s, ["one", "tee"] as const));
    const up: [number, number] = [0, 0], down = main.end;
    s.stairs(0, ...up, 1, "lift").stairs(0, ...down, 2, "lift");
    wing(s, 1, [["control", 11, 6, 8], ["office", 6, 4, 6], ["security", 6, 4, 6], ...(s.random() < 0.5 ? [["lounge:the officers' mess", 8, 5, 6] as Want] : [])], up, oneOf(s, ["one", "one", "tee"] as const));
    wing(s, 2, [["power", 12, 7, 9], ["workshop:life support", 9, 6, 8], ["warehouse:the fuel refinery", 9, 6, 8], ...(s.random() < 0.5 ? [["store", 7, 5, 6] as Want] : [])], down, oneOf(s, ["one", "one", "tee"] as const), "hall:the lower deck");
    const ways = main.rooms.filter((r) => /^dock/.test(r.part)).map((r): [number, number, number] => [0, r.x + (r.w >> 1), r.y + (r.h >> 1)]);
    return s.make("A space station", ["The main deck", "The command deck", "The lower deck"], "hall-dock! hall-warehouse+ hall-bed hall-mess+ hall-customs hall-medical hall-shop hall-lab! hall-workshop hall-lounge+ hall-brig hall-store hall-control! hall-office hall-security hall-power!", { ways, goals: ["control", "power"], up: [1], aboard: true });
  });
}

/** Two to four floors of offices on one passage or a ring of them. */
export function officeBlock(seed: number): Built {
  return tried("offices", seed, (s) => {
    const w = int(s, 24, 32), ring = s.random() < 0.5, back = int(s, 5, 7), front = int(s, 6, 8), core = ring ? int(s, 5, 6) : 0, h = back + front + (ring ? core + 4 : 3), x = 6, y = 5, floors = int(s, 2, 4), W = w + 12, H = h + 13;
    const pass = y + back, ends = [x + 1, x + w - 2] as const, serverOn = int(s, 1, floors - 1);
    s.paint(0, "street", 0, 0, W, H).paint(0, "plaza", x + 1, y + h, w - 2, 6).put(0, FOUNTAIN, x + 5, y + h + 3).put(0, FOUNTAIN, x + w - 6, y + h + 3);
    for (let l = 0; l < floors; l++) {
      s.paint(l, "hall", x, y, w, h);
      if (l < floors - 1) for (const e of ends) s.stairs(l, e, pass + 1);
      const top = l === floors - 1, must: Want[] = [...(top ? [["office:the director's office", 8], ["lounge:the boardroom", 9]] as Want[] : []), ...(l === serverOn ? [["server", 7]] as Want[] : [])];
      const may: Want[] = l === 0 ? [["mess", 8], ["store:the post room", 5], ["office", 6], ["office", 6], ["kitchen", 5]] : [["office:the open office", 11], ["office:a meeting room", 6], ["office:the accounts office", 8], ["office", 6], ["office", 6], ["kitchen", 5], ["store", 5], ["lounge", 7]];
      const lists: Want[][] = [[], ...(ring ? [[]] : []), l === 0 ? [["lobby", 11], ["security", 5]] : []], room = [w, ...(ring ? [w - 6] : []), w];
      for (const r of [...must, ...shuffled(s, may)]) { const into = shuffled(s, lists.map((_, k) => k)).find((k) => long(lists[k]!) + r[1] <= room[k]!); if (into !== undefined) lists[into]!.push(r); else if (must.includes(r)) throw new Error("no room for it"); }
      for (const [k, list] of lists.entries()) if (!list.length) list.push([k === 1 && ring ? "store:the service core" : "office:the open office", 6]);
      along(s, l, shuffled(s, lists[0]!), x, y + back, w, { side: -1, deep: back });
      if (ring) along(s, l, shuffled(s, lists[1]!), x + 3, pass + 2, w - 6, { side: 1, deep: core });
      along(s, l, shuffled(s, lists.at(-1)!), x, y + h - front, w, { side: 1, deep: front });
    }
    return s.make("Offices", ["Ground floor", "First floor", "Second floor", "Third floor"].slice(0, floors), "plaza-lobby+ lobby-hall+ lobby-security hall-office hall-mess hall-store hall-kitchen hall-lounge+ hall-server hall-security street-store mess-kitchen", { ways: [[0, x + (w >> 1), H - 2], [0, 2, int(s, 4, H - 6)], [0, W - 3, int(s, 4, H - 6)]], goals: ["office:the director's office", "server"], up: Array.from({ length: floors - 1 }, (_, k) => k + 1) });
  });
}

/** Whether every way in leads to the rest. */
export const openTo = (b: Built): boolean => { const got = waysFrom(b.field, { open: {}, locked: {} }, b.ways[0]!, { through: true }).cost; return b.ways.every((w) => got.has(w)); };
/** Laid out again, by the same seed, if it won't go together, or the rocks shut one of the ways in off from the rest. */
function tried(id: string, seed: number, lay: (s: Site) => Built): Built {
  for (let go = 0; ; go++) try {
    const b = lay(new Site(`${id}${go || ""}`, seed));
    if (!openTo(b)) throw new Error("a way in shut off");
    return b;
  } catch (e) { if (go > 40) throw e; }
}
