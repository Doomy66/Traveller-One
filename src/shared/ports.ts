/**
 * Port features and events (Traveller Companion 2024 pp134-138; the user's design, 23 November 2026).
 *
 * - A feature is the port's for good: the main world's starport has one on 2D 10+ (the book's 8+, the user's
 *   rarer chance), rolled from the world's seed, so every game and both windows agree. Navigation databases list it:
 *   it shows wherever the port does.
 * - An event lasts the four-week trade period (28 days, the user's): one is under way on 2D 8+ (the book's 6+, the
 *   user's rarer chance), rolled for the world and the period. It is known on arriving, or from a rumour (patrons.ts).
 * - Only the main world's starport has them, highport and downport alike: not another world's or moon's in the system,
 *   nor a corsair base.
 *
 * The book's effects are applied where the game has the thing they touch. House readings where it is unclear:
 * - Feature 7 (an installation) is 1D: 1-2 an army base, 3-4 a defence base, 5-6 a maintenance facility; the others in the
 *   book's list are on the map already (installations.ts, which has what each is for). No major trade nexus at class D
 *   or E, nor a missing capability at E (it has none to lack), nor no downport where there is no highport (the book:
 *   "subject to Referee interpretation or veto").
 * - Which specialist port (feature 6) is 1D: industrial, passenger, makeshift, military, private, launch facility.
 *   Which freeport (8) is 1D: 1-3 corporate, 4-6 independent. What a port lacks (4) is 1D by its class.
 * - "Find cargo" is finding freight (the speculative market needs no finding here); "cargo sizes" are freight lots
 *   and the goods on the market.
 * - A trade nexus's DM-2 for lots over 100 tons is read with the book's text (big buyers force prices down): DM+2 on
 *   the Purchase roll for a buy over 100 tons.
 * - A traffic surge's DM-2 is on both the Purchase and Sale rolls (the user's): dearer to buy, poorer to sell.
 * - Stores are fuel and spare parts; the yard is repairs, refits, the overhaul and spare parts.
 * - An embargo (event 2) is DM-2 to finding freight and passengers. Rebuilding (12) is DM+2 to finding a black market
 *   supplier: workarounds round the normal channels.
 * - Feature 5 (no dedicated downport) and 11 (the main port orbits another body) both mean no landing at the main
 *   world's starport: ships dock at the highport.
 */
import type { World } from "./universe";
import type { GameState } from "./game";

/** Whether a world has exiled us (law.ts): its port and its wilds are closed to us. */
export function exiledFrom(g: GameState, w: { at: string }): boolean {
  return (g.ship.exiled ?? []).includes(w.at);
}
import { starportOf } from "./starport";
import { hashOf, dice } from "./seeded";

export type Specialist = "industrial" | "passenger" | "makeshift" | "military" | "private" | "launch";
/** What a port's feature 7 can be. */
export type PortInstallation = "army" | "defence" | "maintenance";
export type Lacks = "shipyard" | "refined" | "repairs" | "fuel";

export interface PortFeature {
  roll: number;
  name: string;
  /** What it is, and what it does here, for the player. */
  text: string;
  specialist?: Specialist;
  freeport?: "corporate" | "independent";
  lacks?: Lacks;
  installation?: PortInstallation;
  /** A corporate freeport's mark-up on stores, %. */
  pct?: number;
  nexus?: boolean;
  noDownport?: boolean;
}

export interface PortEvent {
  roll: number;
  name: string;
  text: string;
  /** A new market (10): how many worlds within a jump have three times the freight, and the pay over the rate, %. */
  markets?: number;
  bonus?: number;
  /** Piracy in the region (11): the yard's mark-up, %. */
  pct?: number;
}

const SPECIALIST: Record<Specialist, { name: string; text: string }> = {
  industrial: { name: "an industrial port", text: "bulk freight for industry: DM−4 to finding freight and passengers, freight always to be had, in lots five times the size" },
  passenger: { name: "a passenger port", text: "geared to passengers: three times as many, and DM−3 to finding freight" },
  makeshift: { name: "a makeshift port", text: "a few prefabs and a landing pad: DM−1 to finding freight and passengers, and freight and goods in half the usual amounts" },
  military: { name: "a military port", text: "civilian ships tolerated, and watched: security checks and searches at DM+2" },
  private: { name: "a private port", text: "outsiders let in for a price: stores and yard work 20% dearer" },
  launch: { name: "a launch facility", text: "a launch site pressed into service: DM−3 to finding freight and passengers, half the passengers, and freight and goods in half the usual amounts" },
};

/** The main world's starport's feature, if it has one. */
export function portFeature(w: World): PortFeature | null {
  const cls = w.profile.starport;
  if (!"ABCDE".includes(cls)) return null;
  const d = dice("port", w.at, "feature");
  if (d.roll(2) < 10) return null;
  const roll = d.roll(2);
  const highport = starportOf(w.uwp, w.seed).highport;
  switch (roll) {
    case 2: return { roll, name: "Ruins", text: "the port is built on the ruins of something older, or is all but a ruin itself" };
    case 3: return { roll, name: "An alien quarter", text: "a large quarter given over to a people not usually seen in these parts" };
    case 4: {
      if (cls === "E") return null;
      const k = d.d6();
      const lacks: Lacks = "AB".includes(cls) ? (k <= 2 ? "shipyard" : k <= 4 ? "refined" : "repairs") : k <= 3 ? "repairs" : "fuel";
      const what = { shipyard: "no shipyard: no overhauls, refits, replacements or ships for sale", refined: "no refined fuel: unrefined only",
        repairs: cls === "D" ? "no repairs at all" : "only hull repairs", fuel: "no fuel to sell" }[lacks];
      return { roll, name: "Short of a service", text: `it lacks what a class ${cls} port should have: ${what}`, lacks };
    }
    case 5: return highport ? { roll, name: "No downport", text: "no downport as such: the highport serves a web of competing spaceports below, so ships dock at the highport", noDownport: true } : null;
    case 6: {
      const specialist = (["industrial", "passenger", "makeshift", "military", "private", "launch"] as const)[d.d6() - 1]!;
      const s = SPECIALIST[specialist];
      return { roll, name: s.name.replace(/^an? /, "").replace(/^./, (c) => c.toUpperCase()), text: s.text, specialist };
    }
    case 7: {
      const k = d.d6(), installation: PortInstallation = k <= 2 && !w.publishedBases?.includes("M") ? "army" : k <= 4 ? "defence" : "maintenance";
      const text = { army: "the army has a base on this world, away from the starport", defence: "a base for the system's defence craft and missiles, away from the starport", maintenance: "a maintenance facility beside the port: the annual overhaul in one week, not two, and every repair" }[installation];
      return { roll, name: { army: "An army base", defence: "A defence base", maintenance: "A maintenance facility" }[installation], text, installation };
    }
    case 8: {
      if (d.d6() <= 3) {
        const pct = d.d6() <= 3 ? 10 : 20;
        return { roll, name: "Corporate freeport", text: `an independent port run by a corporation to make money: clean, efficient, and stores ${pct}% dearer`, freeport: "corporate", pct };
      }
      return { roll, name: "Independent freeport", text: "an independent port run on a shoestring: DM+1D3 on the Purchase roll for each good, and DM−1D3 to finding freight", freeport: "independent" };
    }
    case 9: return { roll, name: "A shipping line's port", text: "run by a major shipping line, which looks after its own first" };
    case 10: return "DE".includes(cls) ? null : { roll, name: "Trade nexus", text: "a major trade nexus: DM+2 to finding freight and passengers, twice the freight lots, each 1D times the size, and DM+2 on the Purchase roll for a buy of over 100 tons", nexus: true };
    case 11: return highport ? { roll, name: "Port off the main world", text: "the starport orbits another body in the system; ships call at the highport, and few go down to the world", noDownport: true } : null;
    default: return { roll, name: "Unusual construction", text: "built in an unusual way: a port of rail yards and quays, or old starships welded together" };
  }
}

/** The event under way at the main world's starport this four-week period, if any. */
export function portEvent(w: World, period: number): PortEvent | null {
  if (!"ABCDE".includes(w.profile.starport)) return null;
  const d = dice("port", w.at, period, "event");
  if (d.roll(2) < 8) return null;
  const roll = d.roll(2);
  switch (roll) {
    case 2: return { roll, name: "Embargo", text: "a major shipping corporation is boycotting the port and harassing those who use it: DM−2 to finding freight and passengers" };
    case 3: return { roll, name: "Neglect", text: "long neglected or badly damaged, and most ships pass it by: Common goods down to a quarter (DM+3 to buy), the world's own goods doubled (DM−3 to buy)" };
    case 4: return { roll, name: "Security clampdown", text: "the port is full of naval, military or police personnel: security checks and searches at DM+2" };
    case 5: return { roll, name: "Run down", text: "short of investment, with many businesses closed: half the goods" };
    case 6: return { roll, name: "Slowdown", text: "traffic is down: half the Common goods, and stores 10% cheaper" };
    case 7: return { roll, name: "Boom", text: "entrepreneurs and small ships converging on rumours of good times: twice the goods, freight and passengers" };
    case 8: return { roll, name: "Traffic surge", text: "a surge in traffic: stores 20% dearer, and DM−2 on both the Purchase and Sale rolls" };
    case 9: return { roll, name: "Investment", text: "money pouring in, and traffic up: twice the goods" };
    case 10: {
      const markets = Math.ceil(d.d6() / 2), bonus = d.roll(2) * 5;
      return { roll, name: "A new market", text: `investors have opened a new market: three times the freight to ${markets === 1 ? "a world" : `${markets} worlds`} within a jump, paying ${bonus}% over the rate`, markets, bonus };
    }
    case 11: {
      const pct = (Math.ceil(d.d6() / 2) + Math.ceil(d.d6() / 2)) * 10;
      return { roll, name: "Piracy in the region", text: `piracy, smuggling and fighting nearby: repairs, refits, the overhaul and spare parts ${pct}% dearer`, pct };
    }
    default: return { roll, name: "Rebuilding", text: "being rebuilt, with sections closed and workarounds everywhere: DM+2 to finding a black market supplier" };
  }
}

/** What a port's feature and this period's event do, gathered for the places that apply them. */
export interface PortEffects {
  feature: PortFeature | null;
  event: PortEvent | null;
  /** DMs to finding freight and passengers. */
  freightDM: number;
  passengerDM: number;
  /** Multipliers: the number of freight lots, each lot's tons, the passengers wanting passage. */
  freightLots: number;
  freightTons: number;
  passengers: number;
  /** A trade nexus: each freight lot 1D times the size; DM+2 on the Purchase roll over 100 tons. */
  nexus: boolean;
  /** An industrial port: freight always to be had. */
  alwaysFreight: boolean;
  /** Stores (fuel, spare parts) and the yard (repairs, refits, the overhaul, spare parts): price multipliers. */
  stores: number;
  yard: number;
  /** DM to the police's check on approach and to searches. */
  security: number;
  /** DM to finding a black market supplier. */
  supplierDM: number;
  lacks?: Lacks;
  noDownport: boolean;
  /** A new market: how many worlds within a jump get three times the freight, and the pay over the rate, %. */
  markets: number;
  bonus: number;
}

const NONE: Omit<PortEffects, "feature" | "event"> = {
  freightDM: 0, passengerDM: 0, freightLots: 1, freightTons: 1, passengers: 1, nexus: false, alwaysFreight: false,
  stores: 1, yard: 1, security: 0, supplierDM: 0, noDownport: false, markets: 0, bonus: 0,
};

/** A port's feature and event as effects. `port`: the starport traded at (market.ts portAt); only the main world's has them. */
export function portEffects(w: World, period: number, port = w.at): PortEffects {
  if (port !== w.at) return { ...NONE, feature: null, event: null };
  const f = portFeature(w), e = portEvent(w, period);
  const x: PortEffects = { ...NONE, feature: f, event: e };
  switch (f?.specialist) {
    case "industrial": x.freightDM -= 4; x.passengerDM -= 4; x.freightTons *= 5; x.alwaysFreight = true; break;
    case "passenger": x.passengers *= 3; x.freightDM -= 3; break;
    case "makeshift": x.freightDM -= 1; x.passengerDM -= 1; x.freightTons *= 0.5; break;
    case "military": x.security += 2; break;
    case "private": x.stores *= 1.2; x.yard *= 1.2; break;
    case "launch": x.freightDM -= 3; x.passengerDM -= 3; x.freightTons *= 0.5; x.passengers *= 0.5; break;
  }
  if (f?.freeport === "corporate") x.stores *= 1 + (f.pct ?? 10) / 100;
  if (f?.nexus) { x.freightDM += 2; x.passengerDM += 2; x.freightLots *= 2; x.nexus = true; }
  if (f?.lacks) x.lacks = f.lacks;
  if (f?.noDownport) x.noDownport = true;
  switch (e?.roll) {
    case 2: x.freightDM -= 2; x.passengerDM -= 2; break;
    case 4: x.security += 2; break;
    case 6: x.stores *= 0.9; break;
    case 7: x.freightLots *= 2; x.passengers *= 2; break;
    case 8: x.stores *= 1.2; break;
    case 10: x.markets = e.markets ?? 1; x.bonus = e.bonus ?? 0; break;
    case 11: x.yard *= 1 + (e.pct ?? 20) / 100; break;
    case 12: x.supplierDM += 2; break;
  }
  return x;
}

/** How many tons of a good the market has, as a multiple of the usual (`common`: one of the Common goods, 11-16). */
export function goodsFactor(w: World, period: number, common: boolean, port = w.at): number {
  if (port !== w.at) return 1;
  const f = portFeature(w), e = portEvent(w, period);
  let k = f?.specialist === "makeshift" || f?.specialist === "launch" ? 0.5 : 1;
  switch (e?.roll) {
    case 3: k *= common ? 0.25 : 2; break;
    case 5: k *= 0.5; break;
    case 6: if (common) k *= 0.5; break;
    case 7: case 9: k *= 2; break;
  }
  return k;
}

/**
 * The port's DM on a price roll for a good: an independent freeport's 1D3 on buying each good (rolled for the good and
 * the period), neglect's ±3 on buying, a surge's −2 on both. A trade nexus's bulk DM is nexusBulkDM, on the buy.
 */
export function portPriceDM(w: World, period: number, d66: number, common: boolean, side: "buy" | "sell", port = w.at): number {
  if (port !== w.at) return 0;
  const f = portFeature(w), e = portEvent(w, period);
  let dm = 0;
  if (side === "buy" && f?.freeport === "independent") dm += Math.ceil(dice("port", w.at, period, d66, "freeport").d6() / 2);
  if (side === "buy" && e?.roll === 3) dm += common ? 3 : -3;
  if (e?.roll === 8) dm -= 2;
  return dm;
}

/** The tons a buy must be over for a trade nexus's bulk DM. */
export const NEXUS_BULK_TONS = 100;

/** A trade nexus: DM+2 on the Purchase roll for a buy of over 100 tons. */
export function nexusBulkDM(w: World, tons: number, port = w.at): number {
  return port === w.at && tons > NEXUS_BULK_TONS && portFeature(w)?.nexus ? 2 : 0;
}

/** An independent freeport's DM-1D3 to finding freight to a world, rolled for the route and the period. */
export function freeportFindDM(w: World, period: number, to: string): number {
  return portFeature(w)?.freeport === "independent" ? -Math.ceil(dice("port", w.at, to, period, "freeport find").d6() / 2) : 0;
}

/** Whether a world within a jump is one a new market (event 10) has three times the freight for: the first `n` by a seeded order. */
export function newMarketTo(w: World, period: number, to: readonly string[]): Set<string> {
  const n = portEvent(w, period)?.markets ?? 0;
  if (!n) return new Set();
  return new Set([...to].sort((a, b) => hashOf(`${w.at}|${period}|${a}`) - hashOf(`${w.at}|${period}|${b}`)).slice(0, n));
}

/** A trade nexus: the size multiplier (1D) for one freight lot. */
export function nexusLotTimes(id: string): number {
  return dice("port", id, "nexus").d6();
}

/** A shipyard here, for this world's own starport: its class's (A or B), unless it lacks one. */
export const shipyardLacking = (w: World) => portFeature(w)?.lacks === "shipyard";
