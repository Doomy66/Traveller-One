/**
 * Naval and scout bases (the user's design, 2026-11-24): stations in orbit of the main world, apart from the
 * starport's highport, the ship can dock at with someone aboard who served in that service or a letter of marque.
 *
 * Which a world has comes from its published Bases column where PlanetHex kept it (a world's publishedBases:
 * N and K naval, D a naval depot, R and T Aslan clan and Tlaukhu bases, S scout, V exploration, W a way station),
 * else from the naval and scout PlanetHex draws (N, S, A for both). A military base (M) is a ground facility for
 * troops (Core p259; installations.ts) and a corsair base (C) is corsair.ts's, so neither is a station here.
 *
 * Core p259: a naval base is a supply depot, refuelling station, repair yard or fortress, guarded by armed vessels
 * and fixed defences; p260: a scout base gives refined fuel and supplies to scout ships and is a good place for
 * rumours. Companion p139: naval bases are usually apart from the starport, in a region of restricted space; p140:
 * scout bases are often at small starports. Where they sit and that they are stations are house rules.
 */
import type { Universe, World } from "./universe";
import type { CrewMember } from "./crew";
import type { GameState } from "./game";
import type { Location } from "./travel";
import { PORT_FORCE_DM, authorityOf, lawless } from "./law";
import { corsairsLike } from "./corsairstanding";
import { bodiesOf, type Body } from "./bodies";
import { garrisonAt, isReserve } from "./installations";
import { starportOf } from "./starport";
import type { StarSystem, SystemNames } from "@planethex/gen/system";
import { rng, twoDice } from "./seeded";

export type BaseKind = "naval" | "scout";
export const BASE_KINDS: readonly BaseKind[] = ["naval", "scout"];
/** Where a contact is met, besides the starport: a naval or scout base's station, or a corsair base's landing field. */
export type Station = BaseKind | "corsair";

/** A base at a world: its kind, the published letter it stands for, and what it is called. */
export interface Base { kind: BaseKind; letter: string; title: string }

/** Each kind's mark, as Astrogation's star map draws it, and beside a contact met at one (Comms, Contacts). */
export const BASE_MARK: Record<Station, { glyph: string; ink: string; name: string }> = {
  naval: { glyph: "★", ink: "#ff8a6b", name: "naval base" },
  scout: { glyph: "▲", ink: "#ffc96b", name: "scout base" },
  corsair: { glyph: "◆", ink: "#c77dff", name: "corsair base" },
};

/** The published letters that are a station of each kind, best first, and what each is called. */
const STATIONS: Record<BaseKind, [string, string][]> = {
  naval: [["D", "Naval Depot"], ["N", "Naval Base"], ["K", "Naval Base"], ["T", "Tlaukhu Base"], ["R", "Clan Base"]],
  scout: [["W", "Way Station"], ["S", "Scout Base"], ["V", "Exploration Base"]],
};

/** The bases at a world, naval first: none, one or both. */
export function basesAt(w: World): Base[] {
  const published = w.publishedBases;
  const out: Base[] = [];
  for (const kind of BASE_KINDS) {
    if (published !== undefined) {
      const hit = STATIONS[kind].find(([l]) => published.includes(l));
      if (hit) out.push({ kind, letter: hit[0], title: hit[1] });
    } else if (kind === "naval" ? /[NA]/.test(w.bases) : /[SA]/.test(w.bases)) {
      out.push({ kind, letter: kind === "naval" ? "N" : "S", title: kind === "naval" ? "Naval Base" : "Scout Base" });
    }
  }
  return out;
}

export const hasNavalBase = (w: World): boolean => basesAt(w).some((b) => b.kind === "naval");
export const hasScoutBase = (w: World): boolean => basesAt(w).some((b) => b.kind === "scout");

/**
 * Which service a contact or their job is of: the one whose base they were met at, but for a scout met at a naval base
 * (`service`), where their polity has no scout bases of its own (scoutsAtNaval).
 */
export const servesIn = (x: { station?: string; service?: "scout" }): BaseKind | null =>
  x.service ?? (x.station === "naval" || x.station === "scout" ? x.station : null);

/**
 * Whether the scouts of the power here work out of its naval bases: it has one here, and no scout base anywhere on the
 * charts (the Zhodani, the Sword Worlds, the Darrians). A contact found at one is either Naval Intelligence's or a
 * scout's, each with their own table (the user's, 22 December 2026).
 */
export function scoutsAtNaval(u: Universe, here: World): boolean {
  if (!hasNavalBase(here)) return false;
  const power = authorityOf(here).id;
  return !u.worlds.some((w) => hasScoutBase(w) && authorityOf(w).id === power);
}

/** Whether a published corsair base (C) is listed at the world. */
export const publishedCorsairBase = (w: World): boolean =>
  /C/.test(w.publishedBases ?? "");

/** Whether a location is a berth at a base (docked at a naval or scout base) rather than at the starport. */
export const atBaseStation = (l: Location): l is Location & { body: BaseKind } =>
  l.mode === "docked" && (l.body === "naval" || l.body === "scout");

/** Docked at the highport or landed at a starport (not in the wilds): where the starport's services are. */
export const atStarport = (l: Location): boolean =>
  (l.mode === "docked" && !atBaseStation(l)) || (l.mode === "landed" && !l.site);

/** Which service a crew member's careers put them in, by Char-Gen's career ids ("navy (line) 3 terms; ..."). */
export const served = (c: CrewMember, careers: readonly string[]) =>
  (c.careers ?? "").split(";").some((s) => careers.includes(s.trim().split(/[\s(]/)[0]!.toLowerCase()));

/** Careers that open each kind of base: the navy's own (and its marines), the scouts. */
export const SERVICE: Record<BaseKind, string[]> = { naval: ["navy", "marine"], scout: ["scout"] };

/** Everything in a world's system the ship can go to: its bodies, the highport if it has one, and its bases' stations. */
export function bodiesFor(system: StarSystem, names: SystemNames, w: World): Body[] {
  const bodies = bodiesOf(system, names, starportOf(w.uwp, w.seed).highport, basesAt(w));
  return isReserve(w) ? bodies.map((b) => (b.main ? Object.assign(b, { reserve: true as const }) : b)) : bodies;
}

/**
 * Where the ship is for meeting contacts and reporting to them (not under way): docked at a base, landed at a corsair
 * base's field (corsair.ts atCorsairBase, written out here: corsair.ts imports this file), or null.
 */
export const stationHere = (g: GameState): Station | null => {
  const l = g.ship.loc;
  if (g.ship.trip || g.ship.jump) return null;
  return dockedBase(g) ?? (l.mode === "landed" && l.site === "spot" && l.spot?.base && !l.spot.raid ? "corsair" : null);
};

/** The base the ship is docked at now (not under way), or null. */
export const dockedBase = (g: GameState): BaseKind | null =>
  !g.ship.trip && !g.ship.jump && atBaseStation(g.ship.loc) ? g.ship.loc.body : null;

/**
 * The naval base's advanced hospital (CRB p259: "normally available only to naval personnel"): care as at a class A
 * starport, docked there with someone aboard who served in the Navy or the Marines (house reading of "personnel").
 */
export function navalHospital(g: GameState, crew: readonly CrewMember[]): boolean {
  return dockedBase(g) === "naval" && crew.some((c) => served(c, SERVICE.naval));
}

/** Navy-surplus weapons (CRB p259), at a naval base: this much of the yard's price, and nothing but weapons fitted. */
export const SURPLUS_PRICE = 0.75;

/**
 * Port Enforcement DMs for the bases in the system (Companion p141): a naval or military base present +4, a naval
 * depot +8. An army or a defence base (installations.ts) is a military one.
 */
export function baseSecurityDM(w: World): number {
  const published = w.publishedBases ?? "";
  if (published.includes("D")) return 8;
  return hasNavalBase(w) || garrisonAt(w) ? 4 : 0;
}

/**
 * Asking round at a base (patrons.ts): DM+2 at a scout base, where the news comes in (CRB p260: "an excellent place
 * to pick up rumours"), and at a naval base with someone aboard who served (p259: ex-Naval Travellers meet Contacts
 * there). House rule on the size. The same at a corsair base while the corsairs like us (corsairstanding.ts).
 */
export function baseWorkDM(g: GameState, crew: readonly CrewMember[]): { dm: number; why: string } {
  const at = dockedBase(g);
  if (at === "scout") return { dm: 2, why: "a scout base, where the news comes in" };
  if (at === "naval" && crew.some((c) => served(c, SERVICE.naval))) return { dm: 2, why: "old shipmates at the naval base" };
  if (stationHere(g) === "corsair" && corsairsLike(g)) return { dm: 2, why: "well liked by the corsairs" };
  return { dm: 0, why: "" };
}

/**
 * A starport's law enforcement (p141, the Port Enforcement table): 2D + the class's DM (A +6, B +3, C 0, D -3, E -6),
 * seeded by the world. `force`: a security force at all (3+). Without one (lawless) nobody checks, searches or
 * arrests a ship at the port (house rule, from the table's "no formal law enforcement"). `searchDM` on a search for
 * contraband (house rule, as the search roll is: contraband.ts): minimal -2, small -1, average 0, well-equipped +1,
 * paramilitary +2, military +3, a private army +4. None where nobody lives and no power holds (law.ts lawless).
 */
export function portSecurityOf(w: World): { roll: number; name: string; force: boolean; searchDM: number } {
  const dm = PORT_FORCE_DM[w.uwp.charAt(0).toUpperCase()];
  if (dm === undefined) return { roll: 0, name: "no starport", force: false, searchDM: 0 };
  if (lawless(w)) return { roll: 0, name: "nobody to keep the law", force: false, searchDM: 0 };
  // A naval or military base in the system +4, a naval depot +8 (p141, bases.ts).
  const r = rng(w.seed, "port enforcement"), roll = twoDice(r) + dm + baseSecurityDM(w);
  const [name, searchDM]: [string, number] = roll <= 0 ? ["but nobody at the port to keep it: lawless and violent", 0] : roll <= 2 ? ["but nobody at the port to keep it: lawless, if harmonious", 0] : roll <= 4 ? ["a minimal security force", -2]
    : roll <= 6 ? ["a small security force", -1] : roll <= 8 ? ["an average security force", 0] : roll <= 10 ? ["a well-equipped security force", 1]
    : roll <= 12 ? ["a paramilitary security service", 2] : roll <= 14 ? ["a military security service", 3] : ["a private army", 4];
  return { roll, name, force: roll >= 3, searchDM };
}
