/**
 * Arms through the services (house rule 41, docs/ground-combat.md; the user's, 26 December 2026). The Central Supply
 * Catalogue (p5) sells paramilitary and military kit only to those who can show a need or a good record, with no
 * figures. Ours: each level of our honours with the Navy or the Scouts in a polity (honours.ts) counts so much off the
 * Law Level when we buy or sell arms there, and so much onto the Tech Level at its starports, up to the polity's
 * average. The service's own base sells at what its service is supplied at, or its system's Tech Level if that is higher.
 */
import { atStarport, hasScoutBase, served, stationHere, type BaseKind } from "../bases";
import type { CrewMember } from "../crew";
import { installationAt } from "../installations";
import type { GameState } from "../game";
import { levelAt, vouchedBy, type Service } from "../honours";
import { authorityOf, powerOf, samePower } from "../polity";
import { worldTL } from "../software";
import type { Universe, World } from "../universe";

/**
 * What our level is worth, none to 3 (the user's, 28 December 2026; it was 3 a level from the Navy and 2 from the Scouts): battle
 * dress and energy weapons, banned nearly everywhere, take a good name to come by.
 */
export const WORTH: Readonly<Record<Service, readonly number[]>> = { naval: [0, 2, 5, 10], scout: [0, 2, 4, 8] };

/**
 * The Tech Levels of the powers listed, by powerOf: the average the setting gives each (the Traveller Wiki's pages; the
 * Consulate's is "TL 9-10"), and the highest it reaches. For the Sword Worlds and the Darrians, which have none there,
 * what half their people live at or above, and their best world's.
 */
const LISTED: Readonly<Record<string, { average: number; top: number }>> = {
  Im: { average: 12, top: 15 }, Zh: { average: 10, top: 15 }, Sw: { average: 11, top: 12 }, Da: { average: 12, top: 16 },
  "Aslan Hierate": { average: 10, top: 14 }, "Solomani Confederation": { average: 11, top: 15 }, "Hive Federation": { average: 12, top: 15 },
};
const best = new WeakMap<Universe, { worlds: number; of: Map<string, number> }>();
/** A polity's average and highest Tech Levels, for the whole of its power: as listed, or for any other the best of its systems on the charts for both (the user's). An independent world's are its own. */
export function polityTL(u: Universe, w: World): { average: number; top: number } {
  const id = authorityOf(w).id, power = powerOf(id);
  const same = (tl: number) => ({ average: tl, top: tl });
  if (power === null) return same(worldTL(w.uwp));
  const listed = LISTED[power];
  if (listed) return listed;
  // Worked out again as the charts grow.
  let had = best.get(u);
  if (had?.worlds !== u.worlds.length) best.set(u, had = { worlds: u.worlds.length, of: new Map() });
  if (!had.of.has(power)) had.of.set(power, Math.max(worldTL(w.uwp), ...u.worlds.filter((x) => samePower(authorityOf(x).id, id)).map((x) => worldTL(x.uwp))));
  return same(had.of.get(power)!);
}
/**
 * What a service's bases in a polity are supplied at (the user's, 26 December 2026): the Navy's at its highest Tech Level,
 * the Scouts' at one less, as High Guard's Imperial warships are TL14 and 15 and its scout ships TL12 to 14.
 */
export const baseTL = (u: Universe, w: World, service: Service): number => polityTL(u, w).top - (service === "naval" ? 0 : 1);

/** What our standing is worth at a world, by whichever service does more for us; null if neither knows us there. */
export function permitAt(g: GameState, u: Universe, w: World): { service: Service; worth: number } | null {
  const [top] = (["naval", "scout"] as const).map((service) => ({ service, worth: WORTH[service][levelAt(g, u, w, service)]! })).sort((a, b) => b.worth - a.worth);
  return top!.worth ? top! : null;
}

/** Where a service has its bases in a world's polity: "scout", or "naval" for Scouts with none of their own. */
export const basesOf = (u: Universe, w: World, service: Service): BaseKind =>
  service === "naval" || u.worlds.some((x) => hasScoutBase(x) && authorityOf(x).id === authorityOf(w).id) ? service : "naval";

/** The Tech and Law Levels we buy at, and whose word it is. At a base, only if a service there knows us, the Navy's stores before the Scouts'. */
export function termsAt(g: GameState, u: Universe, w: World): { tl: number; law: number; by: Service; base: boolean } | null {
  const at = stationHere(g), base = at === "naval" || at === "scout", p = permitAt(g, u, w), by = base ? vouchedBy(g, u, w, at) : null;
  if (!p || (base && !by)) return null;
  const tl = worldTL(w.uwp), average = polityTL(u, w).average;
  return { tl: by ? Math.max(tl, baseTL(u, w, by)) : Math.max(tl, Math.min(average, tl + p.worth)), law: Math.max(0, w.profile.law - p.worth), by: p.service, base };
}

/** The careers an army base's stores are open to. */
const SOLDIERS: readonly string[] = ["army", "marine"];
/**
 * An army base's surplus (installations.ts; the user's, 28 December 2026), sold where the ship is at the starport of a world with
 * one: to anyone with somebody aboard who served in an army or the Marines, or in good standing there with the Navy or the
 * Scouts. The army is supplied a step below the Navy, as the Scouts are, and its word counts as the Navy's does, a level at the least.
 */
export function armyTerms(g: GameState, u: Universe, w: World, crew: readonly CrewMember[]): { tl: number; law: number } | null {
  if (g.ship.trip || g.ship.jump || !atStarport(g.ship.loc) || !installationAt(w, "army")) return null;
  const p = permitAt(g, u, w);
  return p || crew.some((c) => !c.dead && served(c, SOLDIERS)) ? { tl: polityTL(u, w).top - 1, law: Math.max(0, w.profile.law - Math.max(WORTH.naval[1]!, p?.worth ?? 0)) } : null;
}
