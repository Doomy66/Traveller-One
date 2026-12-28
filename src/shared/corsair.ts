/**
 * Hidden corsair bases (the user's design, 23 November 2026). The starport table (Core Rulebook 2022 pp257-259) rolls
 * for a Corsair Base (C) at class D (12+), E and X (10+), DM+2 at Law Level 0 and DM-2 at Law Level 2+: enough to
 * refuel and maintain corsair ships, and where their raids are staged from. Rolled here once for each such world, from
 * its seed, so every game and both windows agree; one the published data already lists (its bases include C) is
 * known, and none is rolled. One that turns up is hidden: on any body of the system with ground to build on (the book:
 * "at the starport or nearby in the system"), picked from the seed, at a spot the surface worker picks (rough ground,
 * well away from the port: world.worker.ts). A detailed scan of that body (scan.ts) finds it on Effect 4+ (house
 * rule), and once found it is known for good (ship.corsairs).
 */
import { publishedCorsairBase, bodiesFor, servesIn } from "./bases";
import { dayOf } from "./calendar";
import { parsecs, systemOfWorld, type Universe, type World } from "./universe";
import type { Body } from "./bodies";
import type { Grade } from "./sitejobs";
import type { GameState } from "./game";
import { mixedUnit } from "./seeded";
import { authorityOf, realmName, samePower } from "./polity";
import { scoutIntelIn } from "./honours";
import { logged } from "./shiplog";
import { andList } from "./text";

/**
 * Landed at a corsair base's landing field, stopped there. What it offers (the book: "enough to refuel and maintain
 * corsair ships", CRB p259; the rest house rules, the user's first): its black market at once, no Streetwise roll, no
 * days spent looking and no fixer (the user's rule); unrefined fuel at Cr100 a ton, as at a class C or D port; and a
 * yard that repairs everything a class A to C starport's does, at the same price. No open market, no law, no customs.
 */
export const atCorsairBase = (g: GameState): boolean => atCorsairField(g) && !g.ship.loc.spot!.raid;
/** Down on a corsair base's landing field, as a customer or not. */
export function atCorsairField(g: GameState): boolean {
  const l = g.ship.loc;
  return !g.ship.trip && !g.ship.jump && l.mode === "landed" && l.site === "spot" && !!l.spot?.base;
}
/** Whether the base we found in a system stands empty, since we took it (ground/raid.ts). */
export const baseEmpty = (g: GameState, at: string): boolean => { const back = (g.ship.corsairs ?? []).find((c) => c.at === at)?.back; return !!back && dayOf(g.date) < dayOf(back); };

/** The nearest corsair base we have found, and how far it is, or null if we know of none. */
export function nearestBase(g: GameState, u: Universe): { w: World; pc: number } | null {
  const here = u.byHex.get(g.at);
  return (g.ship.corsairs ?? []).flatMap((c) => { const w = u.byHex.get(c.at); return w && here ? [{ w, pc: parsecs(here, w) }] : []; }).sort((a, b) => a.pc - b.pc)[0] ?? null;
}

/** The corsair base's target on the starport table, by class; none at A to C. */
const TARGET: Readonly<Record<string, number>> = { D: 12, E: 10, X: 10 };

/** The scan's Effect that finds a hidden base (house rule). */
export const BASE_EFFECT = 4;

const d6 = (key: string) => 1 + Math.floor(mixedUnit(key) * 6);

/**
 * Whether the world's system has a hidden corsair base: one the published data lists (C), else the book's roll, from
 * its seed. Either way the base is found by a scan, as before.
 */
export function hasHiddenBase(w: World): boolean {
  if (publishedCorsairBase(w)) return true;
  const target = TARGET[w.profile.starport.toUpperCase()];
  if (!target) return false;
  const law = w.profile.law, dm = law === 0 ? 2 : law >= 2 ? -2 : 0;
  return d6(`${w.seed}|corsair|1`) + d6(`${w.seed}|corsair|2`) + dm >= target;
}

/** How near a hidden base its ships are about, parsecs; its forger's reach too (trade/contraband.ts baseDoctoring). */
export const BASE_REACH = 2;
const basesNear = new Map<string, World[]>();
/** The hidden corsair bases within BASE_REACH parsecs of a world (its own included), worked out once. */
export function hiddenBasesNear(u: Universe, w: World): World[] {
  let near = basesNear.get(w.at);
  if (!near) {
    near = u.worlds.filter((b) => parsecs(w, b) <= BASE_REACH && hasHiddenBase(b));
    if (basesNear.size > 200) basesNear.delete(basesNear.keys().next().value!);
    basesNear.set(w.at, near);
  }
  return near;
}

/** How dangerous the pirates met in a system are (combat/foes.ts PirateDanger; house rule, the user's, 17 December 2026): the worse within two parsecs of a corsair base, found or not, and in an Amber or Red zone. */
export const pirateDanger = (u: Universe, w: World): 0 | 1 => (w.zone === "A" || w.zone === "R" || hiddenBasesNear(u, w).length ? 1 : 0);

/** A body with ground to build on: a world or moon with a surface (not a belt, a gas giant or a station). */
export const hasGround = (b: Body): boolean =>
  !!b.seed && !!b.uwp && (b.kind === "world" || b.kind === "moon") && parseInt(b.uwp[1] ?? "0", 16) > 0;

/**
 * A body scanned closely enough to count as scanned (the user's pick 27.2a, 15 December 2026): a world or moon a base
 * could be on, by a scan good enough to find one (Effect BASE_EFFECT+; an older scan of unknown Effect if it worked);
 * a gas giant, belt or station by any scan that worked.
 */
export const scannedClosely = (b: Body, s: { ok: boolean; deep?: boolean }): boolean => (hasGround(b) ? (s.deep ?? s.ok) : s.ok);

/**
 * Whether a system has been searched for a hidden base and none found there: every body a base could be on (hasGround)
 * scanned well enough to find one (Effect BASE_EFFECT+; a scan from before that was kept counts if it succeeded). For a
 * rumour of a base that proves false (the user's, 6 December 2026). Never while the system's base (hiddenBaseBody) is
 * still there unfound: a scan good enough would have found it, so the scans that say otherwise are older ones of
 * unknown Effect, and none found would be a lie.
 */
export function searchedAll(bodies: readonly Body[], scans: readonly { seed: string; ok: boolean; deep?: boolean }[], base: Body | null): boolean {
  if (base) return false;
  const ground = bodies.filter(hasGround);
  return ground.length > 0 && ground.every((b) => scans.some((s) => s.seed === b.seed && scannedClosely(b, s)));
}

type Scan = { seed: string; ok: boolean; deep?: boolean };

/**
 * What a scan adds to the search of a system (the user's, 6 December 2026): of the bodies the Sensors can scan, how
 * many are done counting it (a world or moon only once scanned closely enough: scannedClosely, the user's pick 27.2a),
 * whether it was the one that finished them, and whether it ruled out a rumoured base. Ruled out by this scan whether
 * or not it was the last body scanned at all: a close rescan of a world first scanned roughly can settle it (playtest:
 * Zamine never got the line, Nosea did). `had`: the scans before it, those under way included.
 */
export function scanAdds(bodies: readonly Body[], had: readonly Scan[], mine: Scan, base: Body | null, rumoured: boolean): { done: number; scanned: number; total: number; finished: boolean; ruledOut: boolean } {
  const scannable = bodies.filter((b) => b.uwp && b.seed);
  const got = (list: readonly Scan[]) => (b: Body) => list.some((x) => x.seed === b.seed && scannedClosely(b, x));
  const covered = (list: readonly Scan[]) => scannable.every(got(list)), after = [...had, mine];
  return {
    // Scanned at all (any scan that worked), beside those done closely enough (the user's pick 4b, 15 December 2026:
    // "0 of 6 bodies scanned" after a scan that worked read as a failure).
    done: scannable.filter(got(after)).length, scanned: scannable.filter((b) => after.some((x) => x.seed === b.seed && x.ok)).length, total: scannable.length,
    finished: mine.ok && scannable.length > 0 && !covered(had) && covered(after),
    ruledOut: rumoured && !base && !searchedAll(bodies, had, base) && searchedAll(bodies, after, base),
  };
}

/** Whether the Scouts' intelligence (scoutIntel) covers a world: every base in its power's space is marked, so a rumour of one there is false. */
export const scoutsCleared = (g: GameState, w: World): boolean => (g.ship.scoutIntel ?? []).some((id) => samePower(id, authorityOf(w).id));

/**
 * Whether a rumour of a base in this world's system has been disproved: every world and moon scanned closely, none found
 * (the user's, 6 December 2026), or the Scouts' intelligence covers it (S1's playtest, 18 December 2026).
 */
export function baseRumourDisproved(g: GameState, u: Universe, at: string): boolean {
  const w = u.byHex.get(at);
  if (!w) return false;
  if (scoutsCleared(g, w)) return true;
  const { system, names } = systemOfWorld(u, w, g.date, g.hour);
  const bodies = bodiesFor(system, names, w);
  return searchedAll(bodies, g.ship.scans ?? [], hiddenBaseBody(w, bodies));
}

/** The body the system's hidden corsair base is on, or null if it has none. */
export function hiddenBaseBody(w: World, bodies: readonly Body[]): Body | null {
  if (!hasHiddenBase(w)) return null;
  const ground = bodies.filter(hasGround);
  if (!ground.length) return null;
  return ground[Math.floor(mixedUnit(`${w.seed}|corsair|where`) * ground.length)]!;
}

/**
 * A hidden base the ship has found: in which system, on which body (its key and seed), and when; and where its landing
 * field is on the Planet map (net units), once the surface worker has placed it, so Piloting can land there.
 */
export interface FoundBase { at: string; body: string; seed: string; name: string; date: string; x?: number; y?: number;
  /** Taken in a raid: the day others move in. */
  back?: string;
  /** Corsairs of its killed in a raid that didn't take it, and when: not made up at once. */
  thin?: { n: number; date: string };
  /** Carried off in a raid that didn't take it: their cash, what was in the racks. Gone until others move in. */
  taken?: { cash?: true; racks?: true };
  /** How strongly those there now hold it, once we have gone for it: until then it goes by our own strength (ground/raid.ts). */
  grade?: Grade }

/** The bodies of a world's system, worked out from the charts; none if they fail. */
export function chartedBodies(u: Universe, g: GameState, w: World): Body[] {
  try { const { system, names } = systemOfWorld(u, w, g.date, g.hour); return bodiesFor(system, names, w); } catch { return []; }
}
/** The body a world's hidden corsair base is on; null if none. */
const baseBodyOf = (u: Universe, g: GameState, w: World): Body | null => { const all = chartedBodies(u, g, w); return all.length ? hiddenBaseBody(w, all) : null; };

/**
 * The Scouts' intelligence (honours.ts scoutIntelIn; the user's, 18 December 2026): a hero to the Scouts in a polity is
 * told every corsair base in it (in the whole of its power), once, when it starts (ship.scoutIntel). Each is known from then on as one found by a
 * scan is (its landing field placed when the Planet map shows it). Null if nothing is new.
 */
export function scoutIntel(g: GameState, u: Universe): GameState | null {
  const told = g.ship.scoutIntel ?? [], polities = new Map<string, string>();
  for (const r of g.ship.regulars ?? []) {
    const w = servesIn(r) === "scout" ? u.byHex.get(r.at) : undefined, a = w ? authorityOf(w) : null;
    if (a && ![...told, ...polities.keys()].some((id) => samePower(id, a.id)) && scoutIntelIn(g, u, a.id)) polities.set(a.id, realmName(a.id, u));
  }
  if (!polities.size) return null;
  const known = new Set((g.ship.corsairs ?? []).map((c) => c.at)), found: FoundBase[] = [], lines: string[] = [];
  for (const [auth, name] of polities) {
    const worlds = u.worlds.filter((w) => !known.has(w.at) && hasHiddenBase(w) && samePower(authorityOf(w).id, auth))
      .flatMap((w) => { const b = baseBodyOf(u, g, w); return b?.seed ? [{ w, base: { at: w.at, body: b.key, seed: b.seed, name: b.name, date: g.date } }] : []; });
    found.push(...worlds.map((x) => x.base));
    lines.push(`The Scouts share their intelligence on ${name}: ${worlds.length ? `corsair bases in the ${andList(worlds.map((x) => x.w.name))} ${worlds.length > 1 ? "systems" : "system"}, marked on Astrogation's map` : "no corsair base there that we didn't know of"}.`);
  }
  return { ...g, ship: { ...g.ship, scoutIntel: [...told, ...polities.keys()], ...(found.length ? { corsairs: [...(g.ship.corsairs ?? []), ...found] } : {}), log: logged(g, ...lines) } };
}
