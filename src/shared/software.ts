/**
 * Ship software (Core p161): what the computer runs, and buying more at a class A or B starport.
 *
 * The design carries its packages (Ship-Design); Fire Control and Evade can be bought or upgraded since, a new
 * level replacing the old. What is bought is the crew's and goes with them to a new ship; what came with a ship
 * stays with her. A bought package runs only if the computer has the bandwidth for it beside the rest: if it
 * doesn't fit, it doesn't run (the ship's own level of it, if she came with one, runs instead). A package needs the world's tech level to be had there, and room on the computer:
 * everything but Jump Control shares its Processing as bandwidth. The price is the book's for that level.
 */
import { SOFTWARE } from "@shipdesign/rules/software";
import { SHIP } from "./ship";
import type { GameState } from "./game";

export type ForSale = "fireControl" | "evade";
export const FOR_SALE: readonly ForSale[] = ["fireControl", "evade"];

const bandwidthOf = (pkg: string, level: number) => {
  const fam = SOFTWARE[pkg as keyof typeof SOFTWARE];
  return level > 0 ? fam?.levels[level - fam.firstLevel]?.bandwidth ?? 0 : 0;
};

/** The level of a package the ship came with (0 if none). */
const builtLevel = (pkg: ForSale) => SHIP.software.find((x) => x.software === pkg)?.level ?? 0;

/** The bandwidth the software takes (Jump Control apart, which is weighed on its own), Fire Control and Evade at these levels. */
function used(levels: Record<ForSale, number>): number {
  let total = 0;
  for (const x of SHIP.software) {
    if (x.software === "jumpControl" || (FOR_SALE as readonly string[]).includes(x.software)) continue;
    total += bandwidthOf(x.software, x.level);
  }
  for (const pkg of FOR_SALE) total += bandwidthOf(pkg, levels[pkg]);
  return total;
}

/** What the computer runs of Fire Control and Evade: what was bought if it fits beside the rest, else the ship's own. */
function running(g: GameState): Record<ForSale, number> {
  const out = { fireControl: builtLevel("fireControl"), evade: builtLevel("evade") };
  for (const pkg of FOR_SALE) {
    const lv = g.ship.software?.[pkg] ?? 0;
    if (lv > out[pkg] && used({ ...out, [pkg]: lv }) <= SHIP.processing) out[pkg] = lv;
  }
  return out;
}

/** A package's level running now (what combat uses): the ship's own, or what was bought, as far as the computer can run it. */
export function levelOf(g: GameState, pkg: ForSale): number {
  return running(g)[pkg];
}

/** A package's level owned: the ship's own, or what was bought, whichever is higher (whether or not the computer can run it). */
export function ownedOf(g: GameState, pkg: ForSale): number {
  return Math.max(builtLevel(pkg), g.ship.software?.[pkg] ?? 0);
}

/** The bandwidth the software running takes (Jump Control apart), or with a package at a given level. */
export function bandwidthUsed(g: GameState, swap?: { pkg: ForSale; level: number }): number {
  const levels = running(g);
  if (swap) levels[swap.pkg] = swap.level;
  return used(levels);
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
  // Bought, but more than this computer can run beside the rest.
  for (const pkg of FOR_SALE) {
    const own = ownedOf(g, pkg);
    if (own > levelOf(g, pkg)) out.push(`${SOFTWARE[pkg].label}/${own} owned, not run: needs ${bandwidthOf(pkg, own)} bandwidth, and Processing ${SHIP.processing} hasn't the room`);
  }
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
      if (level <= ownedOf(g, pkg)) continue;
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
