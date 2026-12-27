/**
 * Ruins found by ourselves, not on a job (the user's, 27 December 2026): about one system in ten has some, always in the same place,
 * found by a detailed scan good enough to find a corsair base, or heard of in port. What is brought out, once, is a relic to sell.
 * Who lives in them is ground/dwellers.ts, and going in is ground/siteraid.ts, as for a job.
 */
import { atStarport, bodiesFor, dockedBase } from "./bases";
import type { Body } from "./bodies";
import { booked } from "./books";
import { hasGround } from "./corsair";
import type { GameState } from "./game";
import { lawBarsWild } from "./refuel";
import { dice, hashByChar, mixedUnit, pickOf, type Dice } from "./seeded";
import { loggedInOrder } from "./shiplog";
import { FINDS, GRADES, type Site, type SiteJob } from "./sitejobs";
import { cap, cr } from "./text";
import { tradesWithUs } from "./trade/market";
import { systemOfWorld, type Universe, type World } from "./universe";

/** Ruins we have found: when, and the place. Without a grade until we first go in; `got`, once we have what was in them. */
export interface Ruin { id: string; date: string; site: SiteJob }
/** Something brought out of them: worth so much to whoever wants it. */
export interface Relic { id: string; what: string; from: string; worth: number }

/** Their mark on the maps: two stones and a lintel, and its colour, duller once there is nothing left in them. */
export const RUIN_MARK = { glyph: "Π", ink: "#e8bd74", spent: "#8d7d60" } as const;

/** One system in so many has ruins; a few of those have nowhere a ship may land for them. */
const ONE_IN = 10;
const ruinsAt = (w: World): boolean => mixedUnit(`${w.seed}|ruins`) < 1 / ONE_IN;
/** The body they are on, or null: one with ground, whose law lets a ship set down in the wilds. */
export function ruinBody(w: World, bodies: readonly Body[]): Body | null {
  const fit = ruinsAt(w) ? bodies.filter((b) => hasGround(b) && !lawBarsWild(b)) : [];
  return fit[Math.floor(mixedUnit(`${w.seed}|ruins|where`) * fit.length)] ?? null;
}
const idOf = (w: World): string => `ruins|${w.at}`;
export const ruinKnown = (g: GameState, at: string): boolean => (g.ship.ruins ?? []).some((r) => r.site.at === at);
/** The ruins on a body, as found. */
export function ruinFound(g: GameState, w: World, b: Body, date: string): Ruin {
  const seed = hashByChar(`${b.seed}|ruins`), d = dice(String(seed), "ruins");
  return { id: idOf(w), date, site: { does: "explore", place: "ruins", seed, name: "the ruins", at: w.at, atName: w.name, body: b.key, bodyName: b.name, from: "wild", room: d.d6() <= 3 ? 0 : 1, what: pickOf(d, FINDS), foe: "toughs", called: "", them: "", n: 0, skill: 0, ...(g.ship.emptied?.includes(seed) ? { got: date } : {}) } };
}
/** Ruins that scans made closely enough have shown already, from before there were any to find: added to those we know of. */
export function ruinsShown(g: GameState, w: World, bodies: readonly Body[]): Ruin | null {
  const b = ruinKnown(g, w.at) ? null : ruinBody(w, bodies), s = b && (g.ship.scans ?? []).find((x) => x.seed === b.seed);
  return b && s?.ok && (s.deep ?? false) ? ruinFound(g, w, b, s.date) : null;
}

// ---- What is brought out ----

/** What it will fetch: 3D x Cr10,000, by how hard it was to come by, as a job to fetch one pays (sitejobs.ts). */
export const relicOf = (q: Site): Relic => ({ id: q.id, what: q.site.what!, from: `${q.site.name} on ${q.site.bodyName}`, worth: Math.round((dice(String(q.site.seed), "relic").roll(3) * 10_000 * (GRADES[q.site.n ? q.site.grade ?? 0 : 0]!.pay)) / 100) * 100 });
/** The least Tech Level of a world with anybody to buy one: its collectors, and its universities. */
export const RELIC_TL = 12;
/** Who would buy one where we are, or null: the Scouts at their base, or somebody on a world with the Tech Level for it. */
export function relicBuyer(g: GameState, here: World): string | null {
  if (dockedBase(g) === "scout") return "the Scouts";
  return atStarport(g.ship.loc) && tradesWithUs(g, here) && here.profile.tech >= RELIC_TL ? `a collector at ${here.name}` : null;
}
export function sellRelic(g: GameState, here: World, id: string): { g: GameState; line: string } | string {
  const r = (g.ship.relics ?? []).find((x) => x.id === id), to = relicBuyer(g, here);
  if (!r) return "It is sold already.";
  if (!to) return `Nobody here would buy it: a Tech Level ${RELIC_TL} world, or a scout base.`;
  const line = `${cap(r.what)} from ${r.from} sold to ${to} for ${cr(r.worth)}.`, ship = { ...g.ship, credits: g.ship.credits + r.worth, books: booked(g.ship, "salvage", r.worth), relics: g.ship.relics!.filter((x) => x !== r) };
  return { g: { ...g, ship: { ...ship, log: loggedInOrder(g, line) } }, line };
}

// ---- Word of them ----

/** How far off word comes from, parsecs. */
const HEARD_PC = 4;
/** Ruins said to be on a world or a moon somewhere near, and which: true on 2D 5+, as of a corsair base (patrons.ts). */
export function ruinWord(u: Universe, g: GameState, here: World, d: Dice, near: (w: World) => number): { w: World; body: Body; untrue: boolean } | null {
  const about = u.worlds.filter((w) => near(w) <= HEARD_PC && !ruinKnown(g, w.at)), untrue = d.roll(2) < 5, left = about.filter((w) => ruinsAt(w) !== untrue && w !== here);
  for (let i = 0; i < 4 && left.length; i++) {
    const w = left.splice(Math.floor(d.random() * left.length), 1)[0]!, bodies = bodiesOf(u, g, w), ground = bodies.filter(hasGround), b = untrue ? (ground.length ? pickOf(d, ground) : null) : ruinBody(w, bodies);
    if (b) return { w, body: b, untrue };
  }
  return null;
}
function bodiesOf(u: Universe, g: GameState, w: World): Body[] { try { const { system, names } = systemOfWorld(u, w, g.date, g.hour); return bodiesFor(system, names, w); } catch { return []; } }
/** Whether word of ruins has come to all it can: found, or the body it named scanned closely and nothing there. */
export const ruinWordDone = (g: GameState, r: { about: string; seed?: string }): boolean => ruinKnown(g, r.about) || (g.ship.scans ?? []).some((s) => s.seed === r.seed && !!s.deep);
