/**
 * Ship software (Core p161): what the computer runs, and buying more at a class A or B starport.
 *
 * The design carries its packages (Ship-Design); Fire Control and Evade can be bought or upgraded since, a new
 * level replacing the old. A package needs the world's tech level to be had there, and room on the computer:
 * everything but Jump Control shares its Processing as bandwidth. The price is the book's for that level.
 */
import { SOFTWARE } from "@shipdesign/rules/software";
import { SHIP } from "./ship";
import type { GameState } from "./game";

export type ForSale = "fireControl" | "evade";
export const FOR_SALE: readonly ForSale[] = ["fireControl", "evade"];

/** A package's level aboard now: the design's, or what has been bought since, whichever is higher. */
export function levelOf(g: GameState, pkg: ForSale): number {
  const built = SHIP.software.find((x) => x.software === pkg)?.level ?? 0;
  return Math.max(built, g.ship.software?.[pkg] ?? 0);
}

const bandwidthOf = (pkg: string, level: number) => {
  const fam = SOFTWARE[pkg as keyof typeof SOFTWARE];
  return fam?.levels[level - fam.firstLevel]?.bandwidth ?? 0;
};

/** The bandwidth the software aboard takes (Jump Control apart, which is weighed on its own), with a package at a given level. */
export function bandwidthUsed(g: GameState, swap?: { pkg: ForSale; level: number }): number {
  let total = 0;
  const seen = new Set<string>();
  for (const x of SHIP.software) {
    if (x.software === "jumpControl") continue;
    seen.add(x.software);
    const lv = (FOR_SALE as readonly string[]).includes(x.software) ? (swap?.pkg === x.software ? swap.level : levelOf(g, x.software as ForSale)) : x.level;
    total += bandwidthOf(x.software, lv);
  }
  for (const pkg of FOR_SALE) {
    if (seen.has(pkg)) continue;
    const lv = swap?.pkg === pkg ? swap.level : levelOf(g, pkg);
    if (lv > 0) total += bandwidthOf(pkg, lv);
  }
  return total;
}

/** Everything aboard, by name: "Fire Control/1", "Library"... */
export function softwareAboard(g: GameState): string[] {
  const out: string[] = [];
  for (const x of SHIP.software) {
    const fam = SOFTWARE[x.software as keyof typeof SOFTWARE];
    if (!fam) continue;
    const lv = (FOR_SALE as readonly string[]).includes(x.software) ? levelOf(g, x.software as ForSale) : x.level;
    out.push(fam.levels[Math.max(0, lv - fam.firstLevel)]?.label ?? fam.label);
  }
  for (const pkg of FOR_SALE) if (!SHIP.software.some((x) => x.software === pkg) && levelOf(g, pkg) > 0) out.push(`${SOFTWARE[pkg].label}/${levelOf(g, pkg)}`);
  return out;
}

/** A world's tech level, from its UWP (the digit after the dash, in eHex). */
export function worldTL(uwp: string): number {
  const c = uwp.split("-")[1]?.[0] ?? "0";
  return Math.max(0, "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ".indexOf(c.toUpperCase()));
}

export interface Offer { pkg: ForSale; level: number; label: string; tl: number; bandwidth: number; cost: number; why?: string }

/** The levels on offer above what's aboard, each with its price (Cr) and why it can't be had, if it can't. */
export function softwareOffers(g: GameState, tl: number, surcharge = 1): Offer[] {
  const out: Offer[] = [];
  for (const pkg of FOR_SALE) {
    const fam = SOFTWARE[pkg];
    for (const [k, rule] of fam.levels.entries()) {
      const level = k + fam.firstLevel;
      if (level <= levelOf(g, pkg)) continue;
      const cost = Math.round(rule.cost * 1_000_000 * surcharge);
      const room = SHIP.processing - bandwidthUsed(g, { pkg, level });
      const why = rule.tl > tl ? `Needs TL${rule.tl}; this world is TL${tl}`
        : room < 0 ? `Needs ${rule.bandwidth} bandwidth; the computer is ${-room} short (Processing ${SHIP.processing})`
        : cost > g.ship.credits ? "Not enough credits" : undefined;
      out.push({ pkg, level, label: rule.label, tl: rule.tl, bandwidth: rule.bandwidth, cost, ...(why ? { why } : {}) });
    }
  }
  return out;
}

/** Buy a package at a level (it replaces any lower level of it). */
export function buySoftware(g: GameState, pkg: ForSale, level: number, tl: number, surcharge = 1): GameState | null {
  const o = softwareOffers(g, tl, surcharge).find((x) => x.pkg === pkg && x.level === level);
  if (!o || o.why) return null;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - o.cost, software: { ...g.ship.software, [pkg]: level },
    log: [`${g.date} Bought ${o.label} for the ship's computer: Cr${o.cost.toLocaleString()}.`, ...(g.ship.log ?? [])].slice(0, 500) } };
}
