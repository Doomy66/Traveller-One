/**
 * Compounds, secret bases, space stations and offices with a plan of their own each time, by the seed (the user's, 27 December
 * 2026, as ruins have: dungeons.ts): somebody who has raided one hasn't seen the next. The one plan each had before is
 * in places.ts, and still comes up now and then.
 */
import { CRATES } from "./build";
import { roomFor, FOUNTAIN, PARAPET, PILLAR, tried, WALLING, type Built, type Rect, type Site } from "./layout";

/** A room wanted: what it is, the least of it along the passage, and how far back it goes. */
export type Want = readonly [part: string, long: number, least?: number, most?: number];
/** One as it was laid out. */
export type Laid = Rect & { part: string };
export const long = (all: readonly Want[]): number => all.reduce((t, r) => t + r[1], 0);

/**
 * Rooms side by side for the whole of `len` squares from x, y along x (or down y), `side` 1 going back below (or right of)
 * the line and -1 above (or left of) it. Those with no depth of their own go back `deep`.
 */
export function along(s: Site, l: number, rooms: readonly Want[], x: number, y: number, len: number, o: { down?: boolean; side: 1 | -1; deep?: number }): Laid[] {
  let spare = len - long(rooms), at = 0;
  if (spare < 0 || !rooms.length) throw new Error("no room for them");
  const wide = rooms.map((r) => r[1]), out: Laid[] = [];
  for (; spare > 0; spare--) wide[s.int(0, wide.length - 1)]!++;
  rooms.forEach(([part, , least = 5, most = least], k) => {
    const w = wide[k]!, h = o.deep ?? s.int(least, most), back = o.side < 0 ? -h : 0, before = out.at(-1)?.part, r = { part: before === part ? `${part}'` : part, x: o.down ? x + back : x + at, y: o.down ? y + at : y + back, w: o.down ? h : w, h: o.down ? w : h };
    s.paint(l, r.part, r.x, r.y, r.w, r.h); out.push(r); at += w;
  });
  return out;
}
/** Dealt out to so many sides, so that each has about as much. */
function dealt(s: Site, rooms: readonly Want[], sides: number): Want[][] {
  const out: Want[][] = Array.from({ length: sides }, () => []);
  for (const r of s.shuffled(rooms)) out.sort((a, b) => long(a) - long(b))[0]!.push(r);
  return s.shuffled(out.map((x) => s.shuffled(x)));
}
/**
 * A level of rooms on passages three squares wide, with `from` in the main one: the one passage, one with another across its end, or
 * two with rooms between them. Where the rooms are, and the end of a passage a long way from where we came down.
 */
export function wing(s: Site, l: number, rooms: readonly Want[], [ax, ay]: readonly [number, number], kind: "one" | "tee" | "loop", hall = "hall"): { rooms: Laid[]; end: [number, number] } {
  const y = ay - 1, sides = dealt(s, rooms, kind === "one" ? 2 : 3), out: Laid[] = [];
  const len = Math.max(...sides.slice(0, kind === "tee" ? 2 : 3).map(long), 12) + s.int(0, 4), x = ax - s.int(2, len - 3), right = ax - x < len / 2;
  s.paint(l, hall, x, y, len, 3);
  if (kind === "loop") {
    const mid = s.int(5, 7), low = y + 3 + mid;
    s.paint(l, hall, x - 3, y, 3, mid + 6).paint(l, hall, x + len, y, 3, mid + 6).paint(l, hall, x, low, len, 3);
    out.push(...along(s, l, sides[0]!, x, y, len, { side: -1 }), ...along(s, l, sides[1]!, x, y + 3, len, { side: 1, deep: mid }), ...along(s, l, sides[2]!, x, low + 3, len, { side: 1 }));
    return { rooms: out, end: [right ? x + len + 1 : x - 2, low + 1] };
  }
  out.push(...along(s, l, sides[0]!, x, y, len, { side: -1 }), ...along(s, l, sides[1]!, x, y + 3, len, { side: 1 }));
  if (kind === "one") return { rooms: out, end: [right ? x + len - 2 : x + 1, ay] };
  // Across whichever end is further off, the rooms on the outside of it.
  const tall = Math.max(long(sides[2]!), 11) + s.int(0, 3), top = y - s.int(3, tall - 6), across = right ? x + len : x - 3;
  s.paint(l, hall, across, top, 3, tall);
  out.push(...along(s, l, sides[2]!, right ? across + 3 : across, top, tall, { down: true, side: right ? 1 : -1 }));
  return { rooms: out, end: [across + 1, ay - top > tall / 2 ? top + 1 : top + tall - 2] };
}
export const KINDS = ["one", "tee", "loop"] as const;
/** The first of them, and as many of the rest as chance has it. */
export const some = (s: Site, must: readonly Want[], may: readonly Want[], least: number): Want[] => [...must, ...s.shuffled(may).slice(0, s.int(least, may.length))];

/** A hut among the rocks, and a base of one level or two under it. */
export function hiddenBase(seed: number): Built {
  return tried("secret", seed, (s) => {
    const W = s.int(36, 46), H = s.int(28, 36), hx = s.int(8, W - 16), hy = s.int(6, H - 17), deep = s.random() < 0.7, at: [number, number] = [hx + 1, hy + 1];
    s.paint(0, "rocks", 0, 0, W, H).paint(0, `store:${s.pick(["the weather station", "the survey hut", "the mine office", "the relay station", "the prospector's hut"])}`, hx, hy, s.int(6, 8), s.int(5, 7)).paint(0, "dust:the track", hx + 2, hy + 5, 3, H - hy - 5).stairs(0, ...at);
    const power: Want = ["power", 9, 7, 9], store: Want = ["store", 8, 5, 6];
    const main = wing(s, 1, some(s, [["control", 9, 6, 9], ["bed:the barracks", 9, 6, 8], ["armoury", 6, 5, 7], ["security:the guard post", 5, 4, 5], ...(deep ? [] : [power, store])], [["mess", 8, 5, 7], ["lab", 9, 6, 8], ["brig", 5, 4, 5], ["medical", 6, 4, 6], ["workshop", 7, 5, 6], ["bed:the officers' quarters", 6, 5, 6]], 3), at, s.pick(KINDS));
    if (deep) { s.stairs(1, ...main.end); wing(s, 2, [power, store, ["hangar:the hidden hangar", 16, 11, 14]], main.end, s.pick(["one", "one", "tee"] as const)); }
    return s.make("A secret base", ["On the surface", "Underground", ...(deep ? ["The lower level"] : [])], "dust-store hall-security hall-bed hall-mess hall-armoury hall-control! hall-lab hall-brig hall-medical hall-workshop hall-power! hall-store hall-hangar+ power-store power-hangar+ store-hangar", { ways: [[0, hx + 3, H - 2], [0, 2, s.int(3, H - 4)], [0, W - 3, s.int(3, H - 4)]], goals: ["control", "power"], sky: true, oneWay: true });
  });
}

/** A walled yard, its gates and its huts where whoever built it put them. */
export function walledYard(seed: number): Built {
  return tried("compound", seed, (s) => {
    const W = s.int(46, 58), H = s.int(38, 46), w = W - 10, h = H - 10, gate = s.int(12, W - 16), side = s.int(9, H - 13), left = s.random() < 0.5, had: Rect[] = [];
    s.paint(0, "rocks", 0, 0, W, H).paint(0, "dust", 5, 5, w, h).paint(0, "dust:the track", gate, 4 + h, 4, H - 4 - h).fence(0, WALLING, 5, 5, w, h, [gate, 4 + h, 4, 1], [left ? 5 : 4 + w, side, 1, 2]);
    /** Somewhere with two squares clear all round it, and out of the way of the gate. */
    const placed = (rw: number, rh: number, must: boolean) => {
      const r = roomFor(s, had, { x: 7, y: 7, w: w - 4, h: h - 4 }, rw, rh, 2, (q) => q.y + rh > h - 1 && q.x < gate + 5 && q.x + rw > gate - 1);
      if (!r && must) throw new Error("no room in the yard");
      return r;
    };
    const hq = placed(s.int(12, 16), s.int(8, 11), true)!, split = s.int(6, hq.w - 5), rooms = hq.h - 3;
    s.paint(0, "hall:the headquarters", hq.x, hq.y, hq.w, hq.h).paint(0, "control:the command post", hq.x, hq.y, split, rooms).paint(0, "office:the commander's office", hq.x + split, hq.y, hq.w - split, rooms);
    const huts: [part: string, a: number, b: number, must: boolean][] = [["armoury", 7, 6, true], ["bed:a barracks", 13, 7, true], ["power:the generator", 7, 6, true],
      ...s.shuffled([["bed:a barracks'", 10, 6, false], ["mess", 9, 8, false], ["garage", 10, 8, false], ["brig", 6, 5, false], ["medical", 6, 5, false], ["workshop", 8, 6, false], ["store", 7, 7, false]] as [string, number, number, boolean][]).slice(0, s.int(4, 7))];
    for (const [part, a, b, must] of huts) { const turned = s.random() < 0.5, r = placed(turned ? b : a, turned ? a : b, must); if (r) s.paint(0, part, r.x, r.y, r.w, r.h); }
    s.put(0, PARAPET, gate - 4, 1 + h, 3, 1).put(0, PARAPET, gate + 5, 1 + h, 3, 1).put(0, PARAPET, left ? 8 : 1 + w, side - 2, 1, 2).put(0, CRATES, s.int(7, w), s.int(7, h - 2), 2, 1);
    for (const x of [6, 3 + w]) for (const y of [6, 3 + h]) s.put(0, PILLAR, x, y);
    return s.make("A compound", ["The compound"], "dust-hall+ hall-control hall-office dust-bed dust-mess dust-armoury! dust-garage+ dust-power dust-brig dust-medical dust-workshop dust-store", { ways: [[0, gate + 1, H - 2], [0, left ? 2 : W - 3, side], [0, left ? W - 3 : 2, s.int(4, H - 5)]], goals: ["control:the command post", "armoury"], sky: true });
  });
}

/** A station in orbit put together from modules, each its own way: a deck of them on their passages, who runs it over that, and the machinery under it. */
export function modules(seed: number): Built {
  return tried("station", seed, (s) => {
    const dock: Want = ["dock", 7, 4, 5], cabin: Want = ["bed:a cabin", 5, 4, 5];
    const main = wing(s, 0, [dock, dock, dock, ...some(s, [["warehouse", 8, 5, 8], cabin, cabin, ["mess", 7, 5, 6]], [["customs", 6, 5, 6], ["medical", 6, 4, 6], ["shop:the station store", 6, 5, 6], ["lab:the laboratory", 8, 5, 7], ["workshop", 7, 4, 6], ["lounge", 8, 4, 6], ["brig", 5, 4, 4], ["store", 6, 4, 6], cabin, cabin], 4)], [0, 0], s.pick(["one", "tee"] as const));
    const up: [number, number] = [0, 0], down = main.end;
    s.stairs(0, ...up, 1, "lift").stairs(0, ...down, 2, "lift");
    wing(s, 1, [["control", 11, 6, 8], ["office", 6, 4, 6], ["security", 6, 4, 6], ...(s.random() < 0.5 ? [["lounge:the officers' mess", 8, 5, 6] as Want] : [])], up, s.pick(["one", "one", "tee"] as const));
    wing(s, 2, [["power", 12, 7, 9], ["workshop:life support", 9, 6, 8], ["warehouse:the fuel refinery", 9, 6, 8], ...(s.random() < 0.5 ? [["store", 7, 5, 6] as Want] : [])], down, s.pick(["one", "one", "tee"] as const), "hall:the lower deck");
    const ways = main.rooms.filter((r) => /^dock/.test(r.part)).map((r): [number, number, number] => [0, r.x + (r.w >> 1), r.y + (r.h >> 1)]);
    return s.make("A space station", ["The main deck", "The command deck", "The lower deck"], "hall-dock! hall-warehouse+ hall-bed hall-mess+ hall-customs hall-medical hall-shop hall-lab! hall-workshop hall-lounge+ hall-brig hall-store hall-control! hall-office hall-security hall-power!", { ways, goals: ["control", "power"], up: [1], aboard: true });
  });
}

/**
 * Laboratories in orbit, as at a research station in a belt (sitejobs.ts; the user's, 28 December 2026): a spine with the docks and the
 * living quarters along it, the work that isn't safe in pods of its own out past airlocks, who runs it over that and the machinery under it.
 */
export function labRing(seed: number): Built {
  return tried("labring", seed, (s) => {
    const dock: Want = ["dock", 7, 4, 5], lab: Want = ["lab", 8, 5, 7], cabin: Want = ["bed:a cabin", 5, 4, 5];
    const sides: Want[][] = [[dock, lab, cabin], [dock, ["mess", 7, 5, 6], cabin]];
    for (const r of s.shuffled<Want>([["medical", 6, 4, 6], ["server", 7, 5, 6], ["store", 6, 4, 6], lab, ["workshop", 7, 4, 6], ["lab:the cold room", 6, 4, 6], cabin]).slice(0, s.int(4, 7))) [...sides].sort((a, b) => long(a) - long(b))[0]!.push(r);
    const len = Math.max(...sides.map(long)) + s.int(0, 3), rooms = sides.flatMap((list, k) => along(s, 0, [list[0]!, ...s.shuffled(list.slice(1))], 0, k ? 3 : 0, len, { side: k ? 1 : -1 }));
    s.paint(0, "hall:the spine", 0, 0, len, 3);
    // The main laboratory past the end of it, on a cross passage with a lock at each end; and more pods off the same.
    const w = s.int(12, 15), h = s.int(8, 11), x = len + 6;
    s.paint(0, "hall:the ring", len, -7, 3, 17).paint(0, "lab:the main laboratory", x, 1 - (h >> 1), w, h).paint(0, "lock", len + 3, -1, 3, 2).paint(0, "lock'", len + 3, 2, 3, 2);
    const pods = s.shuffled(["vault:the containment room", "lab:the clean room", "lab:the test chamber"]);
    [-1, 1].slice(0, s.int(1, 2)).forEach((side, k) => { const y = side < 0 ? -7 : 8; s.paint(0, "lock", len - 1 - 2 + 6, y, 3, 2); const ph = s.int(5, 6); s.paint(0, pods[k]!, x, side < 0 ? Math.min(-ph - (h >> 1), -7 - (ph >> 1)) : Math.max(h - (h >> 1) + 2, 8 - (ph >> 1)), s.int(7, 10), ph); });
    const up: [number, number] = [s.int(2, 5), 1], down: [number, number] = [len + 1, s.pick([-5, 7])];
    s.stairs(0, ...up, 1, "lift").stairs(0, ...down, 2, "lift");
    wing(s, 1, [["control", 9, 6, 8], ["security", 6, 4, 6], ["office:the director's office", 7, 4, 6], ...(s.random() < 0.5 ? [["lounge", 8, 4, 6] as Want] : [])], up, "one");
    wing(s, 2, [["power", 11, 6, 9], ["workshop:life support", 9, 5, 8], ["store", 7, 5, 6], ...(s.random() < 0.5 ? [["warehouse", 9, 5, 8] as Want] : [])], down, s.pick(["one", "tee"] as const), "hall:the lower deck");
    const ways = rooms.filter((r) => /^dock/.test(r.part)).map((r): [number, number, number] => [0, r.x + (r.w >> 1), r.y + (r.h >> 1)]);
    return s.make("An orbital research station", ["The main deck", "The command deck", "The lower deck"], "hall-hall~ hall-dock! hall-lock! lock-lab! lock-vault! hall-bed hall-mess+ hall-medical hall-server hall-store hall-lab! hall-workshop hall-warehouse+ hall-lounge+ hall-control! hall-office hall-security hall-power!", { ways, goals: ["lab:the main laboratory", "security"], up: [1], aboard: true });
  });
}

/** A prison in the wilds: a block of cells and those who mind it, in a wall with a gate and a way out at the side. */
export function gaol(seed: number): Built {
  return tried("prison", seed, (s) => {
    const cells = s.int(3, 5), len = cells * 4 + 5, W = Math.max(46, len + 24), H = s.int(40, 46), w = W - 10, h = H - 10, gate = s.int(12, W - 16), side = s.int(9, H - 13), left = s.random() < 0.5, had: Rect[] = [];
    s.paint(0, "rocks", 0, 0, W, H).paint(0, "dust:the exercise yard", 5, 5, w, h).paint(0, "dust:the track", gate, 4 + h, 4, H - 4 - h).fence(0, WALLING, 5, 5, w, h, [gate, 4 + h, 4, 1], [left ? 5 : 4 + w, side, 1, 2]);
    const placed = (rw: number, rh: number, must: boolean) => { const r = roomFor(s, had, { x: 7, y: 7, w: w - 4, h: h - 4 }, rw, rh, 2, (q) => q.y + rh > h - 1 && q.x < gate + 5 && q.x + rw > gate - 1); if (!r && must) throw new Error("no room in the yard"); return r; };
    // The cells down both sides of a passage, whoever we want at the far end of it from the guard room.
    const { x, y } = placed(len, 11, true)!, far = s.random() < 0.5;
    s.paint(0, "hall:the cell block", x, y, len, 11).row(0, "brig:a cell", cells, x + (far ? 5 : 0), y, 4, 4).row(0, "brig:a cell", cells, x + (far ? 5 : 0), y + 7, 4, 4).paint(0, "brig:the solitary cell", far ? x + len - 4 : x, y, 4, 4).paint(0, "security:the guard room", far ? x : x + len - 5, y, 5, 7);
    const huts: [part: string, a: number, b: number, must: boolean][] = [["control:the governor's office", 9, 7, true], ["bed:the guards' quarters", 12, 7, true], ["armoury", 6, 5, true], ["power:the generator", 7, 6, true],
      ...s.shuffled([["mess", 10, 8, false], ["workshop:the prison workshop", 10, 7, false], ["medical", 6, 5, false], ["garage", 9, 7, false], ["store", 7, 6, false], ["kitchen", 6, 6, false]] as [string, number, number, boolean][]).slice(0, s.int(3, 5))];
    for (const [part, a, b, must] of huts) { const turned = s.random() < 0.5, r = placed(turned ? b : a, turned ? a : b, must); if (r) s.paint(0, part, r.x, r.y, r.w, r.h); }
    s.put(0, PARAPET, gate - 4, 1 + h, 3, 1).put(0, PARAPET, gate + 5, 1 + h, 3, 1);
    for (const px of [6, 3 + w]) for (const py of [6, 3 + h]) s.put(0, PILLAR, px, py);
    return s.make("A prison", ["The prison"], "dust-hall+ hall-brig! hall-security dust-control dust-bed dust-armoury! dust-power dust-mess dust-workshop dust-medical dust-garage+ dust-store dust-kitchen", { ways: [[0, gate + 1, H - 2], [0, left ? 2 : W - 3, side], [0, left ? W - 3 : 2, s.int(4, H - 5)]], goals: ["brig:the solitary cell", "control:the governor's office"], sky: true });
  });
}

/** Two to four floors of offices on one passage or a ring of them. */
export function officeBlock(seed: number): Built {
  return tried("offices", seed, (s) => {
    const w = s.int(24, 32), ring = s.random() < 0.5, back = s.int(5, 7), front = s.int(6, 8), core = ring ? s.int(5, 6) : 0, h = back + front + (ring ? core + 4 : 3), x = 6, y = 5, floors = s.int(2, 4), W = w + 12, H = h + 13;
    const pass = y + back, ends = [x + 1, x + w - 2] as const, serverOn = s.int(1, floors - 1);
    s.paint(0, "street", 0, 0, W, H).paint(0, "plaza", x + 1, y + h, w - 2, 6).put(0, FOUNTAIN, x + 5, y + h + 3).put(0, FOUNTAIN, x + w - 6, y + h + 3);
    for (let l = 0; l < floors; l++) {
      s.paint(l, "hall", x, y, w, h);
      if (l < floors - 1) for (const e of ends) s.stairs(l, e, pass + 1);
      const top = l === floors - 1, must: Want[] = [...(top ? [["office:the director's office", 8], ["lounge:the boardroom", 9]] as Want[] : []), ...(l === serverOn ? [["server", 7]] as Want[] : [])];
      const may: Want[] = l === 0 ? [["mess", 8], ["store:the post room", 5], ["office", 6], ["office", 6], ["kitchen", 5]] : [["office:the open office", 11], ["office:a meeting room", 6], ["office:the accounts office", 8], ["office", 6], ["office", 6], ["kitchen", 5], ["store", 5], ["lounge", 7]];
      const lists: Want[][] = [[], ...(ring ? [[]] : []), l === 0 ? [["lobby", 11], ["security", 5]] : []], room = [w, ...(ring ? [w - 6] : []), w];
      for (const r of [...must, ...s.shuffled(may)]) { const into = s.shuffled(lists.map((_, k) => k)).find((k) => long(lists[k]!) + r[1] <= room[k]!); if (into !== undefined) lists[into]!.push(r); else if (must.includes(r)) throw new Error("no room for it"); }
      for (const [k, list] of lists.entries()) if (!list.length) list.push([k === 1 && ring ? "store:the service core" : "office:the open office", 6]);
      along(s, l, s.shuffled(lists[0]!), x, y + back, w, { side: -1, deep: back });
      if (ring) along(s, l, s.shuffled(lists[1]!), x + 3, pass + 2, w - 6, { side: 1, deep: core });
      along(s, l, s.shuffled(lists.at(-1)!), x, y + h - front, w, { side: 1, deep: front });
    }
    return s.make("Offices", ["Ground floor", "First floor", "Second floor", "Third floor"].slice(0, floors), "plaza-lobby+ lobby-hall+ lobby-security hall-office hall-mess hall-store hall-kitchen hall-lounge+ hall-server hall-security street-store mess-kitchen", { ways: [[0, x + (w >> 1), H - 2], [0, 2, s.int(4, H - 6)], [0, W - 3, s.int(4, H - 6)]], goals: ["office:the director's office", "server"], up: Array.from({ length: floors - 1 }, (_, k) => k + 1) });
  });
}
