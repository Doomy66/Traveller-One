/**
 * Ship software (Core p161, High Guard pp72-75): what the computer runs, and buying more at a class A or B starport
 * (Engineering's Refits and software tab).
 *
 * The design carries its packages (Ship-Design); those the game's combat uses can be bought or upgraded since. Every
 * level bought is kept (the user's ruling, 2026-12-03: only those bought, none given free below one): a lower one runs
 * where a higher won't fit, as on a smaller computer after changing ships. Fire Control and Evade (Core), and from High Guard Advanced Fire Control, Launch
 * Solution, Electronic Warfare, Broad Spectrum EW, Battle System, Auto-Repair (it needs repair drones), Virtual
 * Gunner and Virtual Crew. (Point Defence, Battle Network and Screen Optimiser work with other ships or screens the
 * game's fights don't have; Anti-Hijack, Conscious Intelligence and the rest do nothing in it yet.)
 *
 * What is bought is the crew's and goes with them to a new ship; what came with a ship stays with her. Everything
 * but Jump Control shares the computer's Processing as bandwidth: each package runs, in the order listed, if there is
 * room for it beside what runs already, at the highest level owned that fits (or the level the captain picked, and
 * below it). A package can be switched off to make room for another (Fire Control and Advanced Fire Control don't add together, so running both
 * wastes the bandwidth). A package needs the world's tech level to be had there. The price is the book's.
 */
import { cr } from "./text";
import { type GameState } from "./game";
import { ehexDigit } from "./skills";
import { SOFTWARE, type SoftwarePackage } from "@shipdesign/rules/software";
import { SHIP } from "./ship";
import { logged } from "./shiplog";
import { booked } from "./books";
import { courtFirst } from "./tasks";

export type ForSale = "fireControl" | "evade" | "advancedFireControl" | "launchSolution" | "electronicWarfare" | "broadSpectrumEw"
  | "battleSystem" | "autoRepair" | "virtualGunner" | "virtualCrew";
/** In the order the computer loads them. */
export const FOR_SALE: readonly ForSale[] = ["fireControl", "evade", "advancedFireControl", "launchSolution", "electronicWarfare",
  "broadSpectrumEw", "battleSystem", "autoRepair", "virtualGunner", "virtualCrew"];

/** What each does in a fight, for the shop and the list aboard. */
export const SOFTWARE_DOES: Record<ForSale, (level: number) => string> = {
  fireControl: (n) => `DM+${n} to a gunner's attack each round`,
  evade: (n) => `DM−${n} to every attack on the ship`,
  advancedFireControl: (n) => `DM+${n} to every attack by the ship's weapons (not with Fire Control's)`,
  launchSolution: (n) => `DM+${n} to the ship's missile and torpedo salvoes`,
  electronicWarfare: (n) => `DM+${n} to the sensor operator's electronic warfare (jamming missiles, breaking locks)`,
  broadSpectrumEw: () => "jams every enemy salvo within Long range by itself (Electronics 10+, the sensors' DM only)",
  battleSystem: (n) => `DM+${n} to the captain's Tactics (naval) check`,
  autoRepair: (n) => `DM+${n} to repairs, in a fight and out of one, with repair drones aboard`,
  virtualGunner: (n) => `mans any turret without a better gunner, at Gunner ${n}`,
  virtualCrew: (n) => `takes up to five pilot, gunner or sensor posts nobody better holds, at skill ${n}`,
};

/** None of a package. */
export const NONE = -1;

const familyOf = (p: string) => SOFTWARE[p as SoftwarePackage];
const ruleAt = (p: string, level: number) => {
  const f = familyOf(p);
  return f && level >= f.firstLevel ? f.levels[level - f.firstLevel] : undefined;
};
const bandwidthOf = (p: string, level: number) => ruleAt(p, level)?.bandwidth ?? 0;
/** A package at a level, as the book names it: "Fire Control/2", "Broad Spectrum EW". */
export const softwareLabel = (p: ForSale, level: number) => ruleAt(p, level)?.label ?? familyOf(p)!.label;

/** The level of a package the ship came with (NONE if none). */
const builtLevel = (p: ForSale) => SHIP.software.find((x) => x.software === p)?.level ?? NONE;
/** The level bought since (NONE if none). */
const boughtLevel = (g: GameState, p: ForSale) => g.ship.software?.[p] ?? NONE;

/** Every level of a package owned, highest first: the one bought, the lower ones kept, and the ship's own. */
export function levelsOwned(g: GameState, p: ForSale): number[] {
  const all = [boughtLevel(g, p), ...(g.ship.softwareKept?.[p] ?? []), builtLevel(p)];
  return [...new Set(all)].filter((l) => l !== NONE && ruleAt(p, l)).sort((a, b) => b - a);
}

/** Whether the captain has switched a package off. */
export const switchedOff = (g: GameState, p: ForSale) => (g.ship.softwareOff ?? []).includes(p);

/** The bandwidth the design's other packages take (Jump Control apart, which is weighed on its own). */
function baseBandwidth(): number {
  return SHIP.software.reduce((t, x) => t + (x.software === "jumpControl" || (FOR_SALE as readonly string[]).includes(x.software) ? 0 : bandwidthOf(x.software, x.level)), 0);
}

/** What the computer runs of the packages for sale, by level (absent: not running), with one package changed if asked. */
function running(g: GameState, swap?: { pkg: ForSale; level: number }): Partial<Record<ForSale, number>> {
  const out: Partial<Record<ForSale, number>> = {};
  let used = baseBandwidth();
  for (const p of FOR_SALE) {
    if (switchedOff(g, p) && swap?.pkg !== p) continue;
    // The level picked to run, else the highest owned; a lower one if it won't fit.
    const owned = levelsOwned(g, p), pick = g.ship.softwarePick?.[p];
    const tries = swap?.pkg === p ? [swap.level] : pick !== undefined && owned.includes(pick) ? owned.filter((l) => l <= pick) : owned;
    for (const l of tries) {
      const bw = bandwidthOf(p, l);
      if (used + bw <= SHIP.processing) { out[p] = l; used += bw; break; }
    }
  }
  return out;
}

/** What stops running, or runs at a lower level, for want of room once a package at this level is aboard: named, for the buyer. */
export function stoppedBy(g: GameState, pkg: ForSale, level: number): string[] {
  const before = running(g), after = running(g, { pkg, level });
  return FOR_SALE.filter((p) => p !== pkg && before[p] !== undefined && (after[p] ?? NONE) < before[p]!).map((p) => `${familyOf(p)?.label ?? p}/${before[p]}`);
}

/** The packages running now, by level: what combat uses (combat/ships.ts playerShip). */
export function runningSoftware(g: GameState): Partial<Record<ForSale, number>> {
  return running(g);
}

/** The bandwidth the software running takes (Jump Control apart), or with a package at a given level. */
export function bandwidthUsed(g: GameState, swap?: { pkg: ForSale; level: number }): number {
  const r = running(g, swap);
  return baseBandwidth() + FOR_SALE.reduce((t, p) => t + (r[p] !== undefined ? bandwidthOf(p, r[p]!) : 0), 0);
}

/** Everything aboard, by name and level, with whether it runs: "Fire Control/2", "Fire Control/1 (Fire Control/2 runs instead)"... */
export interface Aboard {
  pkg?: ForSale; level?: number; label: string; runs: boolean; why?: string;
  /** The bandwidth it takes; Jump Control's is weighed on its own (`apart`). */
  bandwidth: number; apart?: boolean;
  /** Whether the computer has room to run it, if picked (a package for sale, not running now). */
  fits?: boolean;
  /** Not running for want of room on the computer (shown as a loss), not by the captain's choice. */
  short?: boolean;
}
export function softwareAboard(g: GameState): Aboard[] {
  const out: Aboard[] = [];
  const r = running(g);
  for (const x of SHIP.software) {
    if ((FOR_SALE as readonly string[]).includes(x.software)) continue;
    const f = familyOf(x.software);
    if (f) out.push({ label: f.levels[Math.max(0, x.level - f.firstLevel)]?.label ?? f.label, runs: true,
      bandwidth: bandwidthOf(x.software, x.level), ...(x.software === "jumpControl" ? { apart: true } : {}) });
  }
  // Each package a row a level, highest first: the one running, and the rest off, saying why.
  for (const p of FOR_SALE) {
    const at = r[p], pick = g.ship.softwarePick?.[p];
    for (const level of levelsOwned(g, p)) {
      const bw = bandwidthOf(p, level), runs = at === level;
      // Off by choice (switched off, a higher level running, or a lower one picked), or for want of room.
      const chosen = switchedOff(g, p) || (at !== undefined && (at > level || (pick !== undefined && pick < level)));
      const why = runs ? undefined : switchedOff(g, p) ? "switched off"
        : at !== undefined ? (at > level ? `${softwareLabel(p, at)} runs instead` : chosen ? `${softwareLabel(p, pick!)} picked to run instead` : `no room on the computer: ${softwareLabel(p, at)} runs instead`)
        : `needs ${bw} bandwidth, and Processing ${SHIP.processing} hasn't the room`;
      out.push({ pkg: p, level, label: softwareLabel(p, level), runs, bandwidth: bw, ...(why ? { why } : {}), ...(runs || chosen ? {} : { short: true }),
        ...(runs ? {} : { fits: running({ ...g, ship: { ...g.ship, softwareOff: (g.ship.softwareOff ?? []).filter((x) => x !== p) } }, { pkg: p, level })[p] === level }) });
    }
  }
  return out;
}

/** Switch a package off, or on (at the highest level owned that fits). */
export function setSoftwareOn(g: GameState, p: ForSale, on: boolean): GameState {
  const off = (g.ship.softwareOff ?? []).filter((x) => x !== p);
  return { ...g, ship: { ...g.ship, softwareOff: on ? (off.length ? off : undefined) : [...off, p] } };
}

/** Run a package at a level owned, in place of the one running (switching it on if it was off). */
export function runSoftwareAt(g: GameState, p: ForSale, level: number): GameState {
  const on = setSoftwareOn(g, p, true), owned = levelsOwned(g, p);
  if (!owned.includes(level)) return on;
  const { [p]: _was, ...rest } = on.ship.softwarePick ?? {};
  const pick = level === owned[0] ? rest : { ...rest, [p]: level };
  return { ...on, ship: { ...on.ship, softwarePick: Object.keys(pick).length ? pick : undefined } };
}

/** A world's tech level, from its UWP (the digit after the dash, in eHex). */
export function worldTL(uwp: string): number {
  return ehexDigit(uwp.split("-")[1]?.[0]);
}

export interface Offer { pkg: ForSale; level: number; label: string; does: string; tl: number; bandwidth: number; cost: number; why?: string;
  /** A level owned already (bought, or the ship's own): listed, not for sale. */
  owned?: boolean;
  /** Packages that run now and wouldn't beside it (they come later in the computer's order). */
  displaces?: string[] }

/** Every level of each package, each with its price (Cr) and why it can't be had, if it can't: one owned already is listed, greyed. */
export function softwareOffers(g: GameState, tl: number, surcharge = 1): Offer[] {
  const out: Offer[] = [];
  for (const p of FOR_SALE) {
    const fam = familyOf(p)!;
    for (const [k, rule] of fam.levels.entries()) {
      const level = k + fam.firstLevel;
      const cost = Math.round(rule.cost * 1_000_000 * surcharge);
      if (levelsOwned(g, p).includes(level)) {
        out.push({ pkg: p, level, label: rule.label, does: SOFTWARE_DOES[p](level), tl: rule.tl, bandwidth: rule.bandwidth, cost, why: "In the list aboard", owned: true });
        continue;
      }
      // Whether it would run: loaded in its place in the order, beside what comes before it.
      const now = running(g), withIt = running(g, { pkg: p, level });
      const fits = withIt[p] === level;
      const displaces = FOR_SALE.filter((q) => q !== p && now[q] !== undefined && withIt[q] === undefined).map((q) => softwareLabel(q, now[q]!));
      const why = rule.tl > tl ? `Needs TL${rule.tl}; this world is TL${tl}`
        : !fits ? `Needs ${rule.bandwidth} bandwidth; the computer (Processing ${SHIP.processing}) hasn't the room beside what runs before it`
        : p === "autoRepair" && !SHIP.repairDrones ? "Needs repair drones aboard (a refit)"
        : cost > g.ship.credits ? "Not enough credits" : undefined;
      out.push({ pkg: p, level, label: rule.label, does: SOFTWARE_DOES[p](level), tl: rule.tl, bandwidth: rule.bandwidth, cost, ...(why ? { why } : {}), ...(displaces.length && !why ? { displaces } : {}) });
    }
  }
  return out;
}

/** Buy a package at a level: the highest bought goes in `software`, the others are kept below it (`softwareKept`). */
export function buySoftware(g: GameState, pkg: ForSale, level: number, tl: number, surcharge = 1): GameState | string {
  const o = softwareOffers(g, tl, surcharge).find((x) => x.pkg === pkg && x.level === level), court = courtFirst(g);
  if (court) return `${court}.`;
  if (!o || o.why) return `${o?.why ?? "That isn't sold here"}.`;
  const bought = [boughtLevel(g, pkg), ...(g.ship.softwareKept?.[pkg] ?? []), level].filter((l) => l !== NONE).sort((a, b) => b - a);
  const [top, ...lower] = [...new Set(bought)];
  const { [pkg]: _k, ...keptRest } = g.ship.softwareKept ?? {};
  const kept = lower.length ? { ...keptRest, [pkg]: lower } : keptRest;
  // A new best runs: a lower level picked before, or the package switched off, would leave it idle with nothing said.
  const { [pkg]: _p, ...picks } = g.ship.softwarePick ?? {}, off = (g.ship.softwareOff ?? []).filter((x) => x !== pkg), best = top === level;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - o.cost, books: booked(g.ship, "software", -o.cost), software: { ...g.ship.software, [pkg]: top! },
    softwareKept: Object.keys(kept).length ? kept : undefined,
    ...(best ? { softwarePick: Object.keys(picks).length ? picks : undefined, softwareOff: off.length ? off : undefined } : {}),
    log: logged(g, `Bought ${o.label} for the ship's computer: ${cr(o.cost)}.`) } };
}
