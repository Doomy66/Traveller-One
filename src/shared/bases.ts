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
import { authorityOf, lawNow } from "./law";
import { contractWith } from "./missions";
import { dayOf as dayOfDate } from "./universe";
import { marqueNow } from "./marque";
import { bodiesOf, type Body } from "./bodies";
import { starportOf } from "./starport";
import type { StarSystem, SystemNames } from "@planethex/gen/system";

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
  // A Naval Intelligence job let down (patrons.ts): that power's naval bases closed to the ship for a while.
  const auth = authorityOf(w), contract = contractWith(g, auth.id);
  // Safe conduct (an official's contract running) opens a base barred to us too (the user's, 15 December 2026).
  // Only this base, the one whose job it was (the user's, 16 December 2026): not every base of the power.
  const barred = kind === "naval" && !contract ? g.ship.navyBar?.[w.at] : undefined;
  if (barred && dayOfDate(g.date) < dayOfDate(barred)) return { ok: false, why: `Barred until ${barred}: this base remembers the job we let down` };
  // A mission failed outright and reported (missionplay.ts): the bar starts once the ship has left (the user's).
  if (kind === "naval" && !contract && (g.ship.barPending ?? []).some((b) => b.base === w.at)) return { ok: false, why: "Barred: this base remembers the mission we failed" };
  // Clean to start with (house rule, the user's, 4 December 2026): a Warning or an extradition request with this
  // power keeps the ship out of its bases, unless she holds its contract.
  const law = lawNow(g, auth);
  if ((law.warning || law.wanted) && !contract) return { ok: false, why: `Closed to us: ${auth.name} has ${law.warning ? "a Warning" : "an extradition request"} out on the ship` };
  if (contract) return { ok: true, by: `our contract with ${contract.who} (${contract.title})` };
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

/**
 * Where the ship is for meeting contacts and reporting to them (not under way): docked at a base, landed at a corsair
 * base's field (corsair.ts atCorsairBase, written out here: corsair.ts imports this file), or null.
 */
export const stationHere = (g: GameState): Station | null => {
  const l = g.ship.loc;
  if (g.ship.trip || g.ship.jump) return null;
  return dockedBase(g) ?? (l.mode === "landed" && l.site === "spot" && l.spot?.base ? "corsair" : null);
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
 * depot +8. A military base (M) counts from the published letters, as it is no station here.
 */
export function baseSecurityDM(w: World): number {
  const published = w.publishedBases ?? "";
  if (published.includes("D")) return 8;
  return hasNavalBase(w) || published.includes("M") ? 4 : 0;
}

/**
 * Inspection DM+1 with a naval base present (High Guard p127). Rolled on docking at the naval base itself
 * (contraband.ts navalTrafficControl and arrivalLaw), not at the starport: the user's ruling, 2026-11-27, the navy inspecting
 * the ships at its own station, not the world's port.
 */
export const baseInspectionDM = (w: World): number => (hasNavalBase(w) ? 1 : 0);

/**
 * Asking round at a base (patrons.ts): DM+2 at a scout base, where the news comes in (CRB p260: "an excellent place
 * to pick up rumours"), and at a naval base with someone aboard who served (p259: ex-Naval Travellers meet Contacts
 * there). House rule on the size.
 */
export function baseWorkDM(g: GameState, crew: readonly CrewMember[]): { dm: number; why: string } {
  const at = dockedBase(g);
  if (at === "scout") return { dm: 2, why: "a scout base, where the news comes in" };
  if (at === "naval" && crew.some((c) => served(c, SERVICE.naval))) return { dm: 2, why: "old shipmates at the naval base" };
  return { dm: 0, why: "" };
}
