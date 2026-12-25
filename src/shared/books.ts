/**
 * The account's books: what each change to the credits was for, by the year, and what the ship was worth day by day.
 */
import { cr } from "./text";
import type { ShipState } from "./shipstate";
import type { GameState } from "./game";
import { now } from "./gameclock";
import { clockHours } from "./calendar";

/** Why a cost can't be paid, or null where the account covers it. */
export function cantAfford(g: GameState, cost: number): string | null {
  return cost > g.ship.credits ? `That costs ${cr(cost)}; the account has ${cr(g.ship.credits)}.` : null;
}

/**
 * The account's money by kind (the user's ruling, 14 December 2026: the playtest couldn't tell where 2.5 years'
 * money came from): each change to the credits is booked to a kind as it is made (booked), and writeGame files it
 * under the year. Whatever changed the credits without being booked goes down as Other, so the books always add up.
 */
export const BOOK_KINDS = {
  sales: "Goods sold", purchases: "Goods bought", freight: "Freight", mail: "Mail", passengers: "Passengers",
  missions: "Patrons and missions", bounties: "Bounties", prizes: "Prizes", plunder: "Plunder (safes)", salvage: "Salvage and rewards",
  wages: "Salaries", crew: "Crew funds (pooled, paid out, taken)", maintenance: "Maintenance and life support",
  mortgage: "Mortgage", berthing: "Berthing", fuel: "Fuel", yard: "Shipyard (repairs, parts, overhaul)",
  refits: "Refits", spares: "Spare parts", equipment: "Equipment (drones)", arms: "Arms and armour", software: "Software",
  medical: "Medical care", law: "Fines, bribes and fees", losses: "Taken by pirates", ships: "Ships bought, sold and laid up",
  bank: "Paid in and taken out", other: "Other",
} as const;

export type BookKind = keyof typeof BOOK_KINDS;

export interface Books {
  /** When the books were started (an older game's: when it was first saved with them). */
  since: string;
  /** The credits the books account for. */
  bal: number;
  /** By year ("1106"), then kind or kind:detail ("sales:Radioactives"), Cr (income positive). */
  years: Record<string, Record<string, number>>;
  /** Booked since the last save, to be filed under its year: this one, or the one in the key ("mortgage@1105"). */
  pending?: Record<string, number>;
}

/** The books with a change to the credits booked (`amount`, Cr, income positive): set them on the ship with its new credits. `on`: the day it fell due, where that is past. */
export function booked(ship: ShipState, kind: BookKind, amount: number, detail?: string, on?: string): Books | undefined {
  if (!amount || !Number.isFinite(amount)) return ship.books;
  const b = ship.books ?? { since: "", bal: ship.credits, years: {} };
  const key = `${kind}${detail ? `:${detail}` : ""}${on ? `@${on.slice(-4)}` : ""}`;
  return { ...b, bal: b.bal + amount, pending: { ...(b.pending ?? {}), [key]: (b.pending?.[key] ?? 0) + amount } };
}

/** The books filed for the save: what was booked under this year, and anything the credits did unbooked as Other. */
export function withBooks(g: GameState): GameState {
  const b = g.ship.books;
  if (!b) return { ...g, ship: { ...g.ship, books: { since: g.date, bal: g.ship.credits, years: {} } } };
  const odd = Math.round(g.ship.credits - b.bal);
  if (!b.pending && !odd && b.since) return g;
  // The year as the clock has it now (now()): the stored date stands at a task's or trip's start until it ends, so a
  // payment made on 003-1106 in the yard was filed under 1105 (the naval rerun, 15 December 2026).
  const pending = { ...(b.pending ?? {}), ...(odd ? { other: (b.pending?.other ?? 0) + odd } : {}) };
  return { ...g, ship: { ...g.ship, books: { since: b.since || g.date, bal: g.ship.credits, years: filed(b.years, pending, now(g).date.slice(-4)) } } };
}

/** The years with what is pending filed in them: each under the year in its key, or else `year`. */
export function filed(years: Books["years"], pending: Record<string, number>, year: string): Books["years"] {
  const out = { ...years };
  for (const [key, v] of Object.entries(pending)) {
    const [k, on = year] = key.split("@") as [string, string?];
    out[on] = { ...(out[on] ?? {}), [k]: Math.round((out[on]?.[k] ?? 0) + v) };
  }
  return out;
}

/** The goods in the hold at what was paid for them, Cr. */
export function cargoAtCost(g: GameState): number {
  return g.ship.hold.reduce((s, l) => s + (l.kind === "goods" ? l.paid * l.tons : 0), 0);
}

export function withLedger(g: GameState): GameState {
  const ledger = g.ship.ledger ?? [];
  const last = ledger[ledger.length - 1];
  const goods = cargoAtCost(g);
  if (last && last.credits === g.ship.credits && (last.goods ?? 0) === goods) return g;
  const h = clockHours(g);
  // Two changes in the same hour: keep the later.
  const kept = last && last.h >= h ? ledger.slice(0, -1) : ledger;
  return { ...g, ship: { ...g.ship, ledger: [...kept, { h, date: g.date, hour: g.hour, credits: g.ship.credits, ...(goods ? { goods } : {}) }].slice(-600) } };
}
