/**
 * Naval and scout bases (the user's design, 2026-11-24): stations in orbit of the main world, apart from the
 * starport's highport, the ship can dock at with someone aboard who served in that service or a letter of marque.
 *
 * Which a world has comes from its published Bases column where PlanetHex kept it (a world's publishedBases:
 * N and K naval, D a naval depot, R and T Aslan clan and Tlaukhu bases, S scout, V exploration, W a way station),
 * else from the naval and scout PlanetHex draws (N, S, A for both). A military base (M) is a ground facility for
 * troops (Core p259) and a corsair base (C) is corsair.ts's, so neither is a station here.
 *
 * Core p259: a naval base is a supply depot, refuelling station, repair yard or fortress, guarded by armed vessels
 * and fixed defences; p260: a scout base gives refined fuel and supplies to scout ships and is a good place for
 * rumours. Companion p139: naval bases are usually apart from the starport, in a region of restricted space; p140:
 * scout bases are often at small starports. Where they sit and that they are stations are house rules.
 */
import type { World } from "./universe";
import type { CrewMember } from "./crew";
import type { GameState } from "./game";
import type { Location } from "./travel";
import { authorityOf } from "./law";
import { marqueNow } from "./marque";
import { bodiesOf, type Body } from "./bodies";
import { starportOf } from "./starport";
import type { StarSystem, SystemNames } from "@planethex/gen/system";

export type BaseKind = "naval" | "scout";
export const BASE_KINDS: readonly BaseKind[] = ["naval", "scout"];

/** A base at a world: its kind, the published letter it stands for, and what it is called. */
export interface Base { kind: BaseKind; letter: string; title: string }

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
const served = (c: CrewMember, careers: readonly string[]) =>
  (c.careers ?? "").split(";").some((s) => careers.includes(s.trim().split(/[\s(]/)[0]!.toLowerCase()));

/** Careers that open each kind of base: the navy's own (and its marines), the scouts. */
const SERVICE: Record<BaseKind, string[]> = { naval: ["navy", "marine"], scout: ["scout"] };

/**
 * Whether the ship may dock at a world's base, and on whose word (house rule, the user's): someone aboard who served
 * in that service (any navy's: the crew's records don't say whose), or a letter of marque from the world's power.
 */
export function baseAccess(g: GameState, w: World, kind: BaseKind, crew: readonly CrewMember[]): { ok: true; by: string } | { ok: false; why: string } {
  const vet = crew.find((c) => served(c, SERVICE[kind]));
  if (vet) return { ok: true, by: `${vet.name}, ex-${kind === "naval" ? (served(vet, ["marine"]) && !served(vet, ["navy"]) ? "Marines" : "Navy") : "Scouts"}` };
  const m = marqueNow(g);
  if (m && m.issuer === authorityOf(w).id) return { ok: true, by: `our letter of marque from ${m.name}` };
  return { ok: false, why: `Restricted: only for those who served in the ${kind === "naval" ? "Navy or the Marines" : "Scouts"}, or a ship holding ${authorityOf(w).name}'s letter of marque` };
}

/** Everything in a world's system the ship can go to: its bodies, the highport if it has one, and its bases' stations. */
export function bodiesFor(system: StarSystem, names: SystemNames, w: World): Body[] {
  return bodiesOf(system, names, starportOf(w.uwp, w.seed).highport, basesAt(w));
}
