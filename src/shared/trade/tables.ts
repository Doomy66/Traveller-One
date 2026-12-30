/**
 * The trade tables of the Mongoose Traveller 2022 Core Rulebook, as data, with
 * the page each comes from (printed page numbers). Trade codes are PlanetHex's
 * own two-letter codes (gen/trade.ts); "Amber" and "Red" are travel zones,
 * which the Trade Goods table uses like trade codes.
 */

import { dieOf } from "../seeded";

export type Code =
  | "Ag" | "As" | "Ba" | "De" | "Fl" | "Ga" | "Hi" | "Ht" | "IC" | "In"
  | "Lo" | "Lt" | "Na" | "NI" | "Po" | "Ri" | "Va" | "Wa" | "Amber" | "Red";

/** What each code means, for the goods guide. */
export const CODE_NAMES: Readonly<Record<Code, string>> = {
  Ag: "Agricultural", As: "Asteroid", Ba: "Barren", De: "Desert", Fl: "Fluid Oceans", Ga: "Garden",
  Hi: "High Population", Ht: "High Tech", IC: "Ice-Capped", In: "Industrial", Lo: "Low Population",
  Lt: "Low Tech", Na: "Non-Agricultural", NI: "Non-Industrial", Po: "Poor", Ri: "Rich", Va: "Vacuum",
  Wa: "Water World", Amber: "Amber Zone", Red: "Red Zone",
};

export interface Good {
  /** Its D66 number on the Trade Goods table. */
  d66: number;
  name: string;
  /** The trade codes that produce it, or "all" for the Common goods. */
  available: Code[] | "all";
  /** Tons available: dice D6 times a multiplier (2D x 10 is { dice: 2, times: 10 }). */
  tons: { dice: number; times: number };
  /** How many times its tons another ship's hold may have, if not twice (Robots, worth twice any other load at that: the user's, 16 December 2026; Radioactives a tenth of what they had, as mined ones are: 30 December). */
  holdTimes?: number;
  /** Cr per ton. */
  base: number;
  /** Purchase DMs and Sale DMs by trade code: only the largest that applies counts. */
  buy: Partial<Record<Code, number>>;
  sell: Partial<Record<Code, number>>;
  /** Illegal throughout the Imperium: black market only. */
  illegal?: boolean;
}

/** CRB pp244-245. 66, Exotics, is outside the rules and left out. */
export const GOODS: readonly Good[] = [
  { d66: 11, name: "Common Electronics", available: "all", tons: { dice: 2, times: 10 }, base: 20_000, buy: { In: 2, Ht: 3, Ri: 1 }, sell: { NI: 2, Lt: 1, Po: 1 } },
  { d66: 12, name: "Common Industrial Goods", available: "all", tons: { dice: 2, times: 10 }, base: 10_000, buy: { Na: 2, In: 5 }, sell: { NI: 3, Ag: 2 } },
  { d66: 13, name: "Common Manufactured Goods", available: "all", tons: { dice: 2, times: 10 }, base: 20_000, buy: { Na: 2, In: 5 }, sell: { NI: 3, Hi: 2 } },
  { d66: 14, name: "Common Raw Materials", available: "all", tons: { dice: 2, times: 20 }, base: 5_000, buy: { Ag: 3, Ga: 2 }, sell: { In: 2, Po: 2 } },
  { d66: 15, name: "Common Consumables", available: "all", tons: { dice: 2, times: 20 }, base: 500, buy: { Ag: 3, Wa: 2, Ga: 1, As: -4 }, sell: { As: 1, Fl: 1, IC: 1, Hi: 1 } },
  { d66: 16, name: "Common Ore", available: "all", tons: { dice: 2, times: 20 }, base: 1_000, buy: { As: 4 }, sell: { In: 3, NI: 1 } },
  { d66: 21, name: "Advanced Electronics", available: ["In", "Ht"], tons: { dice: 1, times: 5 }, base: 100_000, buy: { In: 2, Ht: 3 }, sell: { NI: 1, Ri: 2, As: 3 } },
  { d66: 22, name: "Advanced Machine Parts", available: ["In", "Ht"], tons: { dice: 1, times: 5 }, base: 75_000, buy: { In: 2, Ht: 1 }, sell: { As: 2, NI: 1 } },
  { d66: 23, name: "Advanced Manufactured Goods", available: ["In", "Ht"], tons: { dice: 1, times: 5 }, base: 100_000, buy: { In: 1 }, sell: { Hi: 1, Ri: 2 } },
  { d66: 24, name: "Advanced Weapons", available: ["In", "Ht"], tons: { dice: 1, times: 5 }, base: 150_000, buy: { Ht: 2 }, sell: { Po: 1, Amber: 2, Red: 4 } },
  { d66: 25, name: "Advanced Vehicles", available: ["In", "Ht"], tons: { dice: 1, times: 5 }, base: 180_000, buy: { Ht: 2 }, sell: { As: 2, Ri: 2 } },
  { d66: 26, name: "Biochemicals", available: ["Ag", "Wa"], tons: { dice: 1, times: 5 }, base: 50_000, buy: { Ag: 1, Wa: 2 }, sell: { In: 2 } },
  { d66: 31, name: "Crystals & Gems", available: ["As", "De", "IC"], tons: { dice: 1, times: 5 }, base: 20_000, buy: { As: 2, De: 1, IC: 1 }, sell: { In: 3, Ri: 2 } },
  { d66: 32, name: "Cybernetics", available: ["Ht"], tons: { dice: 1, times: 1 }, base: 250_000, buy: { Ht: 1 }, sell: { As: 1, IC: 1, Ri: 2 } },
  { d66: 33, name: "Live Animals", available: ["Ag", "Ga"], tons: { dice: 1, times: 10 }, base: 10_000, buy: { Ag: 2 }, sell: { Lo: 3 } },
  { d66: 34, name: "Luxury Consumables", available: ["Ag", "Ga", "Wa"], tons: { dice: 1, times: 10 }, base: 20_000, buy: { Ag: 2, Wa: 1 }, sell: { Ri: 2, Hi: 2 } },
  { d66: 35, name: "Luxury Goods", available: ["Hi"], tons: { dice: 1, times: 1 }, base: 200_000, buy: { Hi: 1 }, sell: { Ri: 4 } },
  { d66: 36, name: "Medical Supplies", available: ["Ht", "Hi"], tons: { dice: 1, times: 5 }, base: 50_000, buy: { Ht: 2 }, sell: { In: 2, Po: 1, Ri: 1 } },
  { d66: 41, name: "Petrochemicals", available: ["De", "Fl", "IC", "Wa"], tons: { dice: 1, times: 10 }, base: 10_000, buy: { De: 2 }, sell: { In: 2, Ag: 1, Lt: 2 } },
  { d66: 42, name: "Pharmaceuticals", available: ["As", "De", "Hi", "Wa"], tons: { dice: 1, times: 1 }, base: 100_000, buy: { As: 2, Hi: 1 }, sell: { Ri: 2, Lt: 1 } },
  { d66: 43, name: "Polymers", available: ["In"], tons: { dice: 1, times: 10 }, base: 7_000, buy: { In: 1 }, sell: { Ri: 2, NI: 1 } },
  { d66: 44, name: "Precious Metals", available: ["As", "De", "IC", "Fl"], tons: { dice: 1, times: 1 }, base: 50_000, buy: { As: 3, De: 1, IC: 2 }, sell: { Ri: 3, In: 2, Ht: 1 } },
  { d66: 45, name: "Radioactives", available: ["As", "De", "Lo"], tons: { dice: 1, times: 1 }, holdTimes: 0.2, base: 1_000_000, buy: { As: 2, Lo: 2 }, sell: { In: 3, Ht: 1, NI: -2, Ag: -3 } },
  { d66: 46, name: "Robots", available: ["In"], tons: { dice: 1, times: 5 }, holdTimes: 1, base: 400_000, buy: { In: 1 }, sell: { Ag: 2, Ht: 1 } },
  { d66: 51, name: "Spices", available: ["Ga", "De", "Wa"], tons: { dice: 1, times: 10 }, base: 6_000, buy: { De: 2 }, sell: { Hi: 2, Ri: 3, Po: 3 } },
  { d66: 52, name: "Textiles", available: ["Ag", "NI"], tons: { dice: 1, times: 20 }, base: 3_000, buy: { Ag: 7 }, sell: { Hi: 3, Na: 2 } },
  { d66: 53, name: "Uncommon Ore", available: ["As", "IC"], tons: { dice: 1, times: 20 }, base: 5_000, buy: { As: 4 }, sell: { In: 3, NI: 1 } },
  { d66: 54, name: "Uncommon Raw Materials", available: ["Ag", "De", "Wa"], tons: { dice: 1, times: 10 }, base: 20_000, buy: { Ag: 2, Wa: 1 }, sell: { In: 2, Ht: 1 } },
  { d66: 55, name: "Wood", available: ["Ag", "Ga"], tons: { dice: 1, times: 20 }, base: 1_000, buy: { Ag: 6 }, sell: { Ri: 2, In: 1 } },
  { d66: 56, name: "Vehicles", available: ["In", "Ht"], tons: { dice: 1, times: 10 }, base: 15_000, buy: { In: 2, Ht: 1 }, sell: { NI: 2, Hi: 1 } },
  { d66: 61, name: "Illegal Biochemicals", available: ["Ag", "Wa"], tons: { dice: 1, times: 5 }, base: 50_000, buy: { Wa: 2 }, sell: { In: 6 }, illegal: true },
  { d66: 62, name: "Illegal Cybernetics", available: ["Ht"], tons: { dice: 1, times: 1 }, base: 250_000, buy: { Ht: 1 }, sell: { As: 4, IC: 4, Ri: 8, Amber: 6, Red: 6 }, illegal: true },
  { d66: 63, name: "Illegal Drugs", available: ["As", "De", "Hi", "Wa"], tons: { dice: 1, times: 1 }, base: 100_000, buy: { As: 1, De: 1, Ga: 1, Wa: 1 }, sell: { Ri: 6, Hi: 6 }, illegal: true },
  { d66: 64, name: "Illegal Luxuries", available: ["Ag", "Ga", "Wa"], tons: { dice: 1, times: 1 }, base: 50_000, buy: { Ag: 2, Wa: 1 }, sell: { Ri: 6, Hi: 4 }, illegal: true },
  { d66: 65, name: "Illegal Weapons", available: ["In", "Ht"], tons: { dice: 1, times: 5 }, base: 150_000, buy: { Ht: 2 }, sell: { Po: 6, Amber: 8, Red: 10 }, illegal: true },
];

/** The most of one good in another ship's hold: this times a roll of its own tons on the Trade Goods table (unless its row says: Good holdTimes). */
const HOLD_TIMES = 2;

/**
 * What is in another ship's hold, `tons` of it: `kinds` different goods picked from `goods`, each at most twice a roll of its
 * tons on the Trade Goods table (Core p244; twice is the user's, 16 December 2026: every good was as likely and as
 * plentiful as the next, so a hold could be a hundred tons of Radioactives), and the rest made up with the common goods
 * among them. With none among them (a smuggler's), the rest of the hold is empty. Tenths of a ton are only of what has
 * less than its table's tons (Good holdTimes); the rest of that ton is empty.
 */
export function randomCargo(tons: number, goods: readonly Good[], kinds: number, r: () => number): { d66: number; name: string; tons: number }[] {
  const out: { d66: number; name: string; tons: number }[] = [], pick = (from: readonly Good[]) => from[Math.floor(r() * from.length)]!;
  let left = tons;
  const load = (g: Good, share = left) => {
    let most = 0;
    for (let i = 0; i < g.tons.dice; i++) most += dieOf(r);
    const t = Math.min(left, Math.max(1, Math.round(share)), Math.round(most * g.tons.times * (g.holdTimes ?? HOLD_TIMES) * 10) / 10), had = out.find((x) => x.d66 === g.d66);
    if (had) had.tons += t; else out.push({ d66: g.d66, name: g.name, tons: t });
    left = Number.isInteger(t) ? left - t : Math.floor(left - t);
  };
  for (let i = 0; i < kinds && left > 0; i++) load(pick(goods.filter((g) => !out.some((x) => x.d66 === g.d66))), i === kinds - 1 ? left : left * (0.3 + 0.4 * r()));
  const common = goods.filter((g) => g.available === "all");
  while (left > 0 && common.length) load(pick(common));
  return out;
}

/**
 * Goods a world's law bans (CRB p244 and the Law Level table, p256), and the
 * Law Level that bans them. Advanced Weapons count as military weapons,
 * banned at Law Level 3. The book leaves other bans (drugs, technology,
 * information) to the referee: none yet.
 */
export const LOCAL_BANS: Readonly<Record<number, { level: number; what: string }>> = {
  24: { level: 3, what: "military weapons" },
};

/**
 * The Law Level a good is banned from at a world of this Law Level: 0 for the
 * goods illegal throughout the Imperium, a local ban's level if the world's
 * law reaches it, or null if it is legal there. At Law Level 0 nothing is
 * banned (CRB p255, "no restrictions"), the Imperium's illegal goods included:
 * they sell on the open market there (the user's ruling, 5 December 2026).
 */
export function banOf(good: Good, law: number): number | null {
  if (good.illegal) return law >= 1 ? 0 : null;
  const b = LOCAL_BANS[good.d66];
  return b && law >= b.level ? b.level : null;
}

/** Modified Price table, CRB p243: % of base price for a modified 3D result of -3 or less up to 25 or more. */
export const PURCHASE_PCT = [300, 250, 200, 175, 150, 135, 125, 120, 115, 110, 105, 100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 35, 30, 25, 20, 15];
export const SALE_PCT = [10, 20, 30, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 100, 105, 110, 115, 120, 125, 130, 140, 150, 160, 175, 200, 250, 300, 400];

/** The Modified Price table's entry for a result. */
export function pctFor(table: readonly number[], result: number): number {
  return table[Math.max(0, Math.min(table.length - 1, result + 3))]!;
}

/** Freight, Cr per ton, for a single jump of so many parsecs (1 to 6). CRB p239. */
export const FREIGHT_RATE = [0, 1_000, 1_600, 2_600, 4_400, 8_500, 32_000];

/** Freight Traffic table, CRB p241: how many D6 of lots for a modified 2D roll (1 or less to 20 or more). */
export function freightLotDice(result: number): number {
  const t = [0, 1, 1, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 7, 8, 9, 10];
  return t[Math.max(0, Math.min(t.length - 1, result - 1))]!;
}

/** Lot sizes, CRB p240: dice D6 times a multiplier, and the DM to the traffic roll. */
export const LOTS = {
  major: { dice: 1, times: 10, dm: -4, label: "Major" },
  minor: { dice: 1, times: 5, dm: 0, label: "Minor" },
  incidental: { dice: 1, times: 1, dm: 2, label: "Incidental" },
} as const;
export type LotSize = keyof typeof LOTS;

/** A world's DM to freight traffic, CRB p240: applied for both source and destination. */
export function freightWorldDM(pop: number, port: string, tl: number, zone: string): number {
  let dm = pop <= 1 ? -4 : pop >= 8 ? 4 : pop >= 6 ? 2 : 0;
  dm += ({ A: 2, B: 1, E: -1, X: -3 } as Record<string, number>)[port] ?? 0;
  dm += tl <= 6 ? -1 : tl >= 9 ? 2 : 0;
  dm += zone === "A" ? -2 : zone === "R" ? -6 : 0;
  return dm;
}

/** Mail, CRB p241: the Freight Traffic DM banded into a DM on the mail roll. */
export function mailTrafficDM(freightDM: number): number {
  return freightDM <= -10 ? -2 : freightDM <= -5 ? -1 : freightDM <= 4 ? 0 : freightDM <= 9 ? 1 : 2;
}
/** Mail: 1D containers of 5 tons each, Cr25,000 each, on 12+. */
export const MAIL = { tonsPerContainer: 5, fee: 25_000, target: 12 };

/** A supplier's Broker skill, as the book assumes it (CRB p243). */
export const SUPPLIER_BROKER = 2;
/** A hired local broker: skill 2D/3, DM+2 for local knowledge, 10% of the gross (CRB p242). */
export const LOCAL_BROKER = { dm: 2, cut: 0.1 };
