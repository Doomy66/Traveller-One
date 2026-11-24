/**
 * Who holds space on the star map, and each holder's colour (starmap.ts: the washes, the Political view's dots, the
 * key's "Space held by").
 *
 * A world's allegiance falls into a group: a family the map treats as one power (the Imperium's domains, the Zhodani
 * provinces, the Aslan clans and so on), a polity of its own, or the minor states (any other polity of three worlds or
 * fewer, among all the sectors loaded) together. The non-aligned and the unknown are in none, and get no wash.
 *
 * The Imperium, the Zhodani, the Sword Worlds and the Darrians keep the colours people expect. The rest take colours
 * from a set of well-separated hues, biggest first, each the one least like its neighbours' (groups with worlds within
 * a few parsecs of each other, the closer and more of them the more it counts): so polities that touch don't look
 * alike, while two far apart may share a colour. Worked out again when more sectors join the galaxy.
 */
import type { Universe, World } from "../shared/universe";
import { hexDistance } from "@planethex/location";

export interface Polity {
  /** The group's key: a family's prefix, an allegiance code, or MINOR. */
  key: string;
  name: string;
  /** "r,g,b". */
  rgb: string;
  /** Worlds in it, among all those loaded. */
  worlds: number;
}

export interface Polities {
  /** The group a world's allegiance is in, or null for the non-aligned and the unknown (no wash). */
  of(code: string): Polity | null;
}

export const MINOR = "minor";
/** A polity with this many worlds or fewer, not in a family, is one of the minor states. */
const MINOR_MAX = 3;

/** Families: one power on the map however many allegiance codes it has. The first four keep their colours. */
const FAMILIES: { prefix: string; name: string; rgb?: string }[] = [
  { prefix: "Im", name: "Third Imperium", rgb: "70,130,255" },
  { prefix: "Zh", name: "Zhodani Consulate", rgb: "255,80,90" },
  { prefix: "Sw", name: "Sword Worlds", rgb: "240,200,70" },
  { prefix: "Da", name: "Darrian Confederation", rgb: "90,220,140" },
  { prefix: "As", name: "Aslan Hierate" },
];

/** The minor states' one colour: a muted tan, unlike the palette and the independents' grey. */
const MINOR_RGB = "190,150,100";

/** The other polities' colours: bright enough to show as a faint wash, apart from each other and from the four above. */
const PALETTE = [
  "255,140,40", // orange
  "165,95,255", // violet
  "40,215,235", // cyan
  "240,70,220", // magenta
  "180,240,40", // chartreuse
  "235,235,240", // white
  "255,175,210", // pale pink
  "30,150,130", // deep teal
  "120,100,220", // indigo
  "255,110,110", // coral
];

/** No group: no allegiance, the non-aligned, or unknown. */
const unheld = (code: string) => !code || code.startsWith("Na") || /^X+$/.test(code) || code === "----";

/** How alike two colours look, 0 (far apart) to 1 (the same): the "redmean" weighted RGB distance. */
function alike(a: string, b: string): number {
  const [r1, g1, b1] = a.split(",").map(Number) as [number, number, number];
  const [r2, g2, b2] = b.split(",").map(Number) as [number, number, number];
  const rm = (r1 + r2) / 2, dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  const d = Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
  return Math.max(0, 1 - d / 400);
}

/**
 * Groups with worlds within this many parsecs count as neighbours, the nearer the more: washes (about 2.6 parsecs
 * across) touch within 5 or so, and those further off are still on screen together at a sector across.
 */
const NEAR = 12;
/** What each use of a colour already given adds to its score: enough to spread them when the neighbours allow. */
const REUSE = 0.1;

const cache = new WeakMap<Universe, { n: number; p: Polities }>();

/** The groups and their colours for a universe: worked out once, and again when its worlds change (the galaxy grows). */
export function politiesOf(u: Universe): Polities {
  const kept = cache.get(u);
  if (kept && kept.n === u.worlds.length) return kept.p;
  const p = work(u);
  cache.set(u, { n: u.worlds.length, p });
  return p;
}

function work(u: Universe): Polities {
  // Each allegiance's group key, before the minor states are pooled.
  const familyOf = (code: string) => FAMILIES.find((f) => code.startsWith(f.prefix));
  const rawKey = (code: string) => (unheld(code) ? null : familyOf(code)?.prefix ?? code);
  const count = new Map<string, number>();
  for (const w of u.worlds) { const k = rawKey(w.allegiance); if (k) count.set(k, (count.get(k) ?? 0) + 1); }
  const keyOfCode = new Map<string, string | null>();
  const keyOf = (code: string): string | null => {
    let k = keyOfCode.get(code);
    if (k === undefined) {
      const r = rawKey(code);
      k = r && !familyOf(code) && (count.get(r) ?? 0) <= MINOR_MAX ? MINOR : r;
      keyOfCode.set(code, k);
    }
    return k;
  };

  const groups = new Map<string, Polity>();
  for (const w of u.worlds) {
    const k = keyOf(w.allegiance);
    if (!k) continue;
    let g = groups.get(k);
    if (!g) {
      const fam = familyOf(w.allegiance);
      g = {
        key: k, worlds: 0, rgb: k === MINOR ? MINOR_RGB : fam?.rgb ?? "",
        name: k === MINOR ? `Minor states (${MINOR_MAX} worlds or fewer)` : fam?.name ?? u.allegianceNames.get(w.allegiance) ?? w.allegiance,
      };
      groups.set(k, g);
    }
    g.worlds++;
  }

  // Neighbours: how many pairs of worlds of two groups lie within NEAR parsecs, the nearer the more (by hex buckets).
  const contact = new Map<string, Map<string, number>>();
  const bucket = new Map<string, { w: World; k: string }[]>();
  const cell = (c: number) => Math.floor(c / NEAR);
  for (const w of u.worlds) {
    const k = keyOf(w.allegiance);
    if (!k) continue;
    const b = `${cell(w.hex.col)},${cell(w.hex.row)}`;
    (bucket.get(b) ?? bucket.set(b, []).get(b)!).push({ w, k });
  }
  const touch = (a: string, b: string, by: number) => {
    const m = contact.get(a) ?? contact.set(a, new Map()).get(a)!;
    m.set(b, (m.get(b) ?? 0) + by);
  };
  for (const [b, here] of bucket) {
    const [bx, by] = b.split(",").map(Number) as [number, number];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const there = bucket.get(`${bx + dx},${by + dy}`);
      if (!there) continue;
      for (const a of here) for (const o of there) {
        if (a.k === o.k) continue;
        const d = hexDistance(a.w.hex, o.w.hex);
        if (d <= NEAR) touch(a.k, o.k, ((NEAR + 1 - d) / (NEAR + 1)) ** 2);
      }
    }
  }

  // Colour the rest, biggest first: the palette colour least like its coloured neighbours', weighted by contact, and
  // a little against those used most already; ties to the palette's order.
  const used = new Map<string, number>();
  const order = [...groups.values()].filter((g) => !g.rgb).sort((a, b) => b.worlds - a.worlds || a.key.localeCompare(b.key));
  for (const g of order) {
    const near = contact.get(g.key) ?? new Map<string, number>();
    let best = PALETTE[0]!, bestScore = Infinity;
    for (const c of PALETTE) {
      let score = 0;
      // A neighbour counts up to 1 as the contact grows: a long shared border no more than a short one, a faint one less.
      for (const [k, wgt] of near) { const o = groups.get(k)!; if (o.rgb) score += (1 - Math.exp(-wgt / 3)) * alike(c, o.rgb); }
      score += (used.get(c) ?? 0) * REUSE;
      if (score < bestScore - 1e-9) { best = c; bestScore = score; }
    }
    g.rgb = best;
    used.set(best, (used.get(best) ?? 0) + 1);
  }

  return { of: (code) => { const k = keyOf(code); return k ? groups.get(k) ?? null : null; } };
}

