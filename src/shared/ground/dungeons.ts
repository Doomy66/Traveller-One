/**
 * Ruins (the user's, 27 December 2026: "dungeons are everywhere", and no two alike): something left standing above ground, and under it
 * one to three levels, each of a kind of its own: rooms and passages, burial galleries, caves, a ring round a great hall, a
 * buried town, or a temple with its chapels. All of it by the seed. What is worth having is far from the stairs, on the
 * lowest level or, now and then, one of the two a level up.
 */
import { CRAG, CRATES } from "./build";
import { COFFIN, CONTAINER, PILLAR, RUBBLE, Site, STATUE, WALLING, type Built } from "./layout";
import { waysFrom } from "./sight";

type Spot = readonly [x: number, y: number];
interface Rect { x: number; y: number; w: number; h: number; /** What it is, where its level says; else a chamber or the like. */ part?: string }
/** Every level's size underground; the ground over it is a little bigger. */
const W = 44, H = 34;

/** A level as it is dug: its passages, and the rooms to be painted over them. */
class Dig {
  private cut = new Set<string>();
  constructor(readonly s: Site, readonly l: number, readonly from: readonly Spot[]) { for (const [x, y] of from) this.carve(x - 1, y - 1, 3, 3); }
  carve(x: number, y: number, w: number, h: number, part = "passage"): void { for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) if (i >= 0 && j >= 0 && i < W && j < H) { this.s.paint(this.l, part, i, j, 1, 1); this.cut.add(`${i},${j}`); } }
  /** A passage from one place to another, round one corner. */
  link([ax, ay]: Spot, [bx, by]: Spot, wide = 2): void {
    const across = this.s.random() < 0.5, x = across ? bx : ax, y = across ? ay : by;
    this.carve(Math.min(ax, bx), y, Math.abs(ax - bx) + wide, wide); this.carve(x, Math.min(ay, by), wide, Math.abs(ay - by) + wide);
  }
  /** Nothing dug there yet. */
  free(r: Rect, margin = 0): boolean { for (let i = r.x - margin; i < r.x + r.w + margin; i++) for (let j = r.y - margin; j < r.y + r.h + margin; j++) if (this.cut.has(`${i},${j}`)) return false; return r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H; }
  int(least: number, most: number): number { return least + Math.floor(this.s.random() * (most - least + 1)); }
}
const middle = (r: Rect): Spot => [r.x + (r.w >> 1), r.y + (r.h >> 1)];
const apart = (a: Rect, b: Rect, margin: number): boolean => a.x + a.w + margin <= b.x || b.x + b.w + margin <= a.x || a.y + a.h + margin <= b.y || b.y + b.h + margin <= a.y;
const far = (a: Spot, b: Spot): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
/** Rooms here and there, clear of each other and of what is there. */
function scatter(d: Dig, n: number, [w0, w1]: Spot, [h0, h1]: Spot, had: readonly Rect[] = []): Rect[] {
  const out: Rect[] = [];
  for (let t = 0; t < 300 && out.length < n; t++) { const w = d.int(w0, w1), h = d.int(h0, h1), r = { x: d.int(0, W - w), y: d.int(0, H - h), w, h }; if (d.free(r, 1) && [...had, ...out].every((o) => apart(r, o, 2))) out.push(r); }
  return out;
}
/** All of them joined, the nearest to each other first, and a few ways round besides. */
function join(d: Dig, spots: readonly Spot[], more: number): void {
  const [first, ...rest] = spots, had = [first!];
  while (rest.length) {
    const [a, b] = had.flatMap((x) => rest.map((y) => [x, y] as const)).sort((p, q) => far(...p) - far(...q))[0]!;
    d.link(a, b, d.int(1, 3) > 1 ? 2 : 1); had.push(b); rest.splice(rest.indexOf(b), 1);
  }
  for (let k = 0; k < more; k++) d.link(had[d.int(0, had.length - 1)]!, had[d.int(0, had.length - 1)]!);
}

// ---- What a level may be ----

/** Rooms and passages, with more ways than one round them. */
function rooms(d: Dig): Rect[] { const all = scatter(d, d.int(8, 12), [4, 9], [4, 7]); join(d, [...d.from, ...all.map(middle)], d.int(1, 3)); return all; }

/** Long galleries of the dead, a cell to each, with bigger rooms at the ends. */
function galleries(d: Dig): Rect[] {
  const rows = [5, 13, 21, 29].slice(0, d.int(3, 4)), ends = rows.flatMap((y) => [{ x: 0, y: y - 2, w: d.int(6, 8), h: 6 }, { x: W - 8, y: y - 2, w: 8, h: 6 }]).filter((r) => r.y + r.h <= H), big: Rect[] = [];
  for (let n = d.int(3, 5); n && ends.length; n--) big.push(ends.splice(d.int(0, ends.length - 1), 1)[0]!);
  for (const y of rows) d.carve(2, y, W - 4, 2);
  for (const x of [d.int(10, 16), d.int(20, 24), d.int(28, 33)].slice(0, d.int(2, 3))) d.carve(x, rows[0]!, 2, rows.at(-1)! - rows[0]! + 2);
  for (const [x, y] of d.from) { const to = [...rows].sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0]!; d.carve(x, Math.min(y, to), 2, Math.abs(y - to) + 1); }
  const cells: Rect[] = [];
  for (const y of rows) for (const up of [0, 1]) for (let x = 2, n = 0; x + 3 <= W - 2; x += 3, n++) {
    const r = { x, y: up ? y - 3 : y + 2, w: 3, h: 3, part: (n + up) % 2 ? "crypt'" : "crypt" };
    if (d.s.random() < 0.6 && d.free(r) && big.every((b) => apart(b, r, 1))) cells.push(r);
  }
  return [...cells, ...big];
}

const CAVERNS = ["the great cavern", "the dripping cavern", "the low cavern", "the cavern of bones", "the echoing cavern", "the glittering cavern"];
/** Caves, wandered through by whoever cut a few rooms off them. */
function caves(d: Dig): Rect[] {
  let rock = new Set<string>();
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (d.s.random() < 0.44 || x < 1 || y < 1 || x >= W - 1 || y >= H - 1) rock.add(`${x},${y}`);
  for (let t = 0; t < 4; t++) { const next = new Set<string>(); for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) { let n = 0; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) if (x + i < 0 || y + j < 0 || x + i >= W || y + j >= H || rock.has(`${x + i},${y + j}`)) n++; if (n >= 5) next.add(`${x},${y}`); } rock = next; }
  // The biggest of them; the little ones by it are left as rock.
  let best: string[] = [];
  const done = new Set<string>();
  for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) {
    if (rock.has(`${x},${y}`) || done.has(`${x},${y}`)) continue;
    const all = [`${x},${y}`]; done.add(all[0]!);
    for (const at of all) { const [a, b] = at.split(",").map(Number) as [number, number]; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const k = `${a + i},${b + j}`; if (a + i >= 0 && b + j >= 0 && a + i < W && b + j < H && !rock.has(k) && !done.has(k)) { done.add(k); all.push(k); } } }
    if (all.length > best.length) best = all;
  }
  if (best.length < 200) throw new Error("no cave to speak of");
  const open = best.map((k) => k.split(",").map(Number) as unknown as Spot), named = [...CAVERNS], hearts = Array.from({ length: d.int(2, 4) }, () => ({ at: open[d.int(0, open.length - 1)]!, name: named.splice(d.int(0, named.length - 1), 1)[0]! }));
  const near = (p: Spot) => open.reduce((a, b) => (far(b, p) < far(a, p) ? b : a)), all = scatter(d, d.int(4, 6), [5, 8], [4, 6]);
  for (const p of [...d.from, ...all.map(middle)]) d.link(p, near(p), d.int(1, 2));
  for (const p of open) d.carve(p[0], p[1], 1, 1, `cave:${hearts.reduce((a, b) => (far(b.at, p) < far(a.at, p) ? b : a)).name}`);
  return all;
}

/** A passage all the way round, and a great hall in the middle of it. */
function ring(d: Dig): Rect[] {
  const cx = 17, cy = 12, w = 10, h = 9, out: Rect[] = [{ x: cx, y: cy, w, h, part: "temple:the great hall" }];
  d.carve(4, 3, 36, 2); d.carve(4, 29, 36, 2); d.carve(4, 3, 2, 28); d.carve(38, 3, 2, 28);
  // Some of the ways in to the middle have fallen; never all of them.
  const spokes = [[21, 5, 2, 7], [21, 21, 2, 8], [6, 16, 11, 2], [27, 16, 11, 2]] as const, lost = d.int(0, 3);
  spokes.forEach((r, i) => { if (i !== lost || d.s.random() < 0.3) d.carve(r[0], r[1], r[2], r[3]); });
  for (const [x, y] of d.from) d.carve(x, Math.min(y, y < 17 ? 4 : 29), 2, Math.abs(y - (y < 17 ? 4 : 29)) + 1);
  for (const right of [false, true]) for (const down of [false, true]) {
    const a = d.int(6, 8), b = d.int(4, 6), c = d.int(5, 6);
    const two: Rect[] = [{ x: right ? 38 - a : 6, y: down ? 29 - b : 5, w: a, h: b }, { x: right ? 24 : 20 - c, y: down ? 25 : 5, w: c, h: 4 }];
    for (const r of two) if (d.free(r) && out.every((o) => apart(o, r, 1))) out.push(r);
  }
  return out;
}

/** A town gone under the ground: streets, houses, and a square where some stood. */
function town(d: Dig): Rect[] {
  const xs = [0, 14, 28, 42], ys = [0, 11, 22, 32], out: Rect[] = [];
  for (const x of xs) d.carve(x, 0, 2, H, "passage:a buried street");
  for (const y of ys) d.carve(0, y, W, 2, "passage:a buried street");
  let square = false;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const b = { x: xs[i]! + 2, y: ys[j]! + 2, w: 12, h: ys[j + 1]! - ys[j]! - 2 }, u = d.s.random();
    if (u < 0.15 && !square) { square = true; out.push({ ...b, part: "temple:the buried square" }); }
    else if (u < 0.3) d.carve(b.x, b.y, b.w, b.h, "passage:a buried street");
    else if (u < 0.65) { const w = d.int(5, 7); out.push({ ...b, w }, { ...b, x: b.x + w, w: b.w - w }); }
    else out.push({ ...b, h: 4 }, { ...b, y: b.y + 4, h: b.h - 4 });
  }
  return out;
}

/** A pillared temple with chapels down its sides, and what its priests had round it. */
function chapels(d: Dig): Rect[] {
  const w = d.int(18, 24), h = d.int(9, 11), hall: Rect = { x: d.int(4, W - w - 4), y: d.int(9, H - h - 9), w, h, part: "temple:the pillared temple" }, out = [hall];
  for (const y of [hall.y - 5, hall.y + h]) for (let x = hall.x, n = 0; x + 5 <= hall.x + w; x += 6, n++) if (d.s.random() < 0.75) { const r = { x, y, w: 5, h: 5 }; if (d.free(r)) out.push(r); }
  const more = scatter(d, d.int(3, 5), [5, 8], [4, 6], out);
  join(d, [...d.from, middle(hall), ...more.map(middle)], d.int(0, 2));
  return [...out, ...more];
}
const LEVELS = [rooms, rooms, galleries, caves, caves, ring, town, chapels] as const;

// ---- What is left above ground ----

/** The walls of something, as much of them as still stands. */
function broken(s: Site, x: number, y: number, w: number, h: number): void {
  for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) if (i === x || j === y || i === x + w - 1 || j === y + h - 1) { const u = s.random(); if (u < 0.55) s.put(0, WALLING, i, j, 1, 1, i === x || i === x + w - 1 ? 1 : 0); else if (u < 0.75) s.put(0, RUBBLE, i, j); }
}
/** Each lays out the ground (48 by 38) and says where its stairs go down. */
const TOPS: readonly ((s: Site, ground: string) => Spot[])[] = [
  // A standing circle, and a fallen house or two.
  (s) => { for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; if (s.random() < 0.85) s.put(0, PILLAR, 23 + Math.round(Math.cos(a) * 8), 16 + Math.round(Math.sin(a) * 8)); } s.put(0, STATUE, 23, 13); broken(s, 5, 24, 9, 7); broken(s, 35, 6, 8, 8); return [[23, 16], s.random() < 0.5 ? [9, 27] : [39, 10]]; },
  // A temple mount with its door still in it.
  (s) => { s.paint(0, "temple:the temple mount", 15, 8, 16, 11); for (const y of [6, 20]) for (let x = 13; x < 33; x += 2) if (s.random() < 0.6) s.put(0, RUBBLE, x, y); broken(s, 4, 10, 7, 9); broken(s, 35, 21, 8, 8); return [[19, 12], [27, 15]]; },
  // The mouth of a cave among crags.
  (s) => { s.paint(0, "cave:the cave mouth", 18, 9, 10, 8); for (let x = 16; x < 30; x++) for (let y = 7; y < 19; y++) if ((x < 18 || x > 27 || y < 9 || y > 16) && !(y > 16 && x > 20 && x < 25) && s.random() < 0.9) s.put(0, CRAG, x, y); broken(s, 34, 24, 8, 7); return [[22, 12], ...(s.random() < 0.4 ? [[38, 27] as const] : [])]; },
  // What was a town: a square, and houses down to their footings.
  (s) => { s.paint(0, "plaza:the old square", 17, 14, 14, 9); const at: Spot[] = [[4, 4], [15, 3], [26, 3], [36, 4], [4, 14], [36, 15], [5, 24], [34, 25]]; for (const [x, y] of at) if (s.random() < 0.85) broken(s, x, y, 8, 7); return [at[Math.floor(s.random() * 4)]!, at[4 + Math.floor(s.random() * 4)]!].map(([x, y]): Spot => [x + 4, y + 3]); },
  // Somebody's old dig: a pit, with what they left there.
  (s) => { s.paint(0, "dust:the old dig", 13, 8, 20, 14); for (let x = 12; x < 34; x += 1) for (const y of [7, 22]) if (s.random() < 0.55) s.put(0, RUBBLE, x, y); s.put(0, CONTAINER, 15, 10, 2, 1).put(0, CONTAINER, 28, 19, 2, 1).put(0, CRATES, 21, 9).put(0, CRATES, 22, 9).put(0, CRATES, 30, 12); broken(s, 36, 22, 8, 8); return [[18, 17], [27, 12]]; },
  // A fort: its wall, a keep, and a well.
  (s) => { s.fence(0, WALLING, 9, 5, 30, 23, [22, 27, 4, 1], [9, 14, 1, 3], [38, 9, 1, 2]); for (const [x, y] of [[10, 6], [37, 6], [10, 26], [37, 26]] as const) s.put(0, PILLAR, x, y); s.paint(0, "chamber:the keep", 19, 8, 9, 8); broken(s, 30, 17, 7, 7); return [[23, 11], [14, 21]]; },
  // An avenue of statues, up to a gatehouse.
  (s) => { for (let y = 18; y < 34; y += 3) for (const x of [20, 27]) if (s.random() < 0.8) s.put(0, STATUE, x, y); s.paint(0, "crypt:the gatehouse", 20, 8, 7, 7); broken(s, 6, 8, 9, 8); broken(s, 34, 10, 8, 7); return [[23, 11], ...(s.random() < 0.6 ? [[10, 12] as const] : [])]; },
];

const NAMES = ["the guard room", "the well room", "the cistern", "the store pits", "the kitchens", "the scribes' room", "the robing room", "the forge", "the hall of masks", "the painted room", "the flooded room", "the bone pit", "the map room", "the sleeping cells", "the shrine", "the fallen room", "the granary", "the room of jars",
  "the drowned stair", "the gallery of faces", "the counting room", "the cold room", "the looted room", "the room of mirrors", "the anteroom", "the long room"];
const TOMBS = ["the tomb", "the sealed tomb", "the burial chamber", "the founders' tomb", "the priests' tomb"], VAULTS = ["the treasury", "the strongroom", "the reliquary", "the archive", "the vault"];

function dug(seed: number, green: boolean, go: number): Built {
  const s = new Site(go ? `dungeon${go}` : "dungeon", seed), pick = <T,>(l: readonly T[]): T => l[Math.floor(s.random() * l.length)]!, ground = green ? "overgrown" : "barren";
  s.paint(0, ground, 0, 0, 48, 38);
  let from = pick(TOPS)(s, ground), last: unknown = null;
  for (const [x, y] of from) s.stairs(0, x, y);
  const u = s.random(), depth = u < 0.3 ? 1 : u < 0.8 ? 2 : 3, levels: { l: number; from: readonly Spot[]; all: Rect[]; stairs: Spot[] }[] = [];
  for (let l = 1; l <= depth; l++) {
    const kind = pick(LEVELS.filter((k) => k !== last)), d = new Dig(s, l, from), all = kind(d), big = all.filter((r) => r.w >= 4 && r.h >= 4), stairs: Spot[] = [];
    last = kind;
    // Down again, away from where we came in: by one way or two.
    if (l < depth) {
      const away = [...big].sort((a, b) => Math.min(...from.map((p) => far(p, middle(b)))) - Math.min(...from.map((p) => far(p, middle(a)))));
      for (const r of [away[Math.floor(s.random() * Math.min(3, away.length))]!, ...(s.random() < 0.65 ? [away[3 + Math.floor(s.random() * 3)]] : [])]) if (r) { const [x, y] = middle(r), p: Spot = [Math.max(1, Math.min(W - 2, x)), Math.max(1, Math.min(H - 2, y))]; if (!stairs.some((o) => far(o, p) < 6)) stairs.push(p); }
      for (const [x, y] of stairs) s.stairs(l, x, y);
    }
    levels.push({ l, from, all, stairs }); from = stairs;
  }
  // The two worth having: the farthest from the stairs, on the lowest level, or one of them a level up.
  const worth = (v: (typeof levels)[number]) => v.all.filter((r) => r.w >= 4 && r.h >= 4 && !r.part && ![...v.from, ...v.stairs].some(([x, y]) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)).sort((a, b) => Math.min(...v.from.map((p) => far(p, middle(b)))) - Math.min(...v.from.map((p) => far(p, middle(a)))));
  const low = levels.at(-1)!, over = depth > 1 && s.random() < 0.4 ? levels.at(-2)! : low, tomb = worth(low)[0], vault = worth(over).find((r) => r !== tomb);
  if (!tomb || !vault) throw new Error("nowhere for what is in it");
  s.put(low.l, COFFIN, middle(tomb)[0], middle(tomb)[1]); tomb.part = `tomb:${pick(TOMBS)}`; vault.part = `vault:${pick(VAULTS)}`;
  const names = [...NAMES];
  for (const { l, all } of levels) all.forEach((r) => { s.paint(l, r.part ?? `${r.w * r.h >= 48 && s.random() < 0.4 ? "temple" : "chamber"}:${names.splice(Math.floor(s.random() * names.length), 1)[0] ?? "a chamber"}`, r.x, r.y, r.w, r.h); });
  const b = s.make("Ruins", ["On the surface", ...["Underground", "Deeper down", "Deepest of all"].slice(0, depth)],
    `${ground}-temple+ ${ground}-chamber ${ground}-crypt ${ground}-cave~ passage-passage~ passage-cave~ cave-cave~ passage-chamber passage-crypt~ passage-temple+ passage-tomb passage-vault! cave-chamber cave-temple+ cave-tomb cave-vault! temple-chamber temple-crypt~ temple-tomb+ temple-vault! chamber-tomb chamber-vault`,
    { ways: [[0, 24, 35], [0, 2, 20], [0, 45, 18]], goals: ["tomb", "vault"], sky: true });
  // All of it to be got to, or it is dug again.
  const got = waysFrom(b.field, { open: {}, locked: {} }, b.ways[0]!, { through: true }).cost;
  if (b.ways.some((i) => !got.has(i)) || b.field.squares.some((q) => !q.thing?.solid && !b.field.rooms[q.room]!.open && !got.has(q.i))) throw new Error("part of it cut off");
  return b;
}
/** Ruins by their seed. `green`: things grow there. */
export function dungeon(seed: number, green = true): Built {
  for (let go = 0; ; go++) try { return dug(seed, green, go); } catch (e) { if (go > 30) throw e; }
}
/** The one plan all ruins had before 27 December 2026: kept for a fight that was under way in one when its game was saved. */
export function oldRuins(seed: number): Built {
  const s = new Site("ruins", seed);
  s.paint(0, "overgrown", 0, 0, 48, 38).paint(0, "plaza:the old square", 17, 24, 14, 9);
  broken(s, 14, 7, 20, 16); broken(s, 4, 9, 8, 7); broken(s, 5, 24, 9, 8); broken(s, 37, 6, 8, 9); broken(s, 36, 23, 9, 9);
  for (const x of [17, 20, 27, 30]) for (const y of [10, 13, 16, 19]) if (s.random() < 0.8) s.put(0, PILLAR, x, y);
  s.put(0, STATUE, 23, 9, 2, 1).stairs(0, 24, 12).stairs(0, 7, 28).put(0, STATUE, 24, 28);
  s.paint(1, "passage", 6, 11, 34, 3).paint(1, "passage:a fallen passage", 6, 14, 3, 16).paint(1, "temple:the pillared hall", 16, 14, 17, 12).paint(1, "chamber", 10, 3, 9, 8).paint(1, "chamber'", 19, 3, 8, 8).paint(1, "chamber", 33, 3, 9, 8).paint(1, "chamber:the flooded room", 9, 24, 7, 7).paint(1, "tomb", 19, 26, 11, 8).paint(1, "vault:the treasury", 33, 17, 8, 8);
  return s.make("Ruins", ["On the surface", "Underground"], "passage-passage~ passage-temple+ passage-chamber temple-tomb+ temple-vault temple-chamber passage-vault", { ways: [[0, 24, 35], [0, 2, 20], [0, 45, 18]], goals: ["tomb", "vault"], sky: true });
}
