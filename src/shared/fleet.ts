/**
 * A second ship (the user's rules, 26 November 2026). At a class A starport's yard the crew can buy another ship and
 * keep the one they have: she is laid up at that port, where she was berthed, until they come back for her.
 *
 * - Two ships at most: the one flown, and one laid up.
 * - Only one of them may carry a mortgage. With the ship flown still mortgaged, the new one is paid for in full and
 *   the old one keeps the loan, laid up: its payments still fall due. With her paid off, the new ship comes with a
 *   mortgage of its own. The crew's pooled ship shares count against whichever ship carries the mortgage; any stake
 *   they have in the paid-off ship (funds.ts paidShares) is bought back from the account, so their shares can go
 *   into the new one.
 * - Each ship keeps her own fuel, hold, spare parts, hull, faults, quirks and upkeep dates: none of that moves
 *   between them. The crew, the account, the ship software bought (the user's rule: it transfers, as on a trade-in)
 *   and the rest go with whichever is flown.
 * - Laid up, a ship pays the port's weekly berthing for her first 28 days, then nothing (the yard has her in store),
 *   and no maintenance: her maintenance dates stand still. Taken back after 28 days or more, she goes through the
 *   annual overhaul first (two weeks in the yard, at its usual price).
 * - Past the bank's final demand with the mortgage on a laid-up ship, the bank repossesses her where she lies.
 * - Taking her back or selling her: only at her berth, nothing running and no passengers aboard.
 *
 * - Delivered (the user's rules, 1 December 2026): berthed at a class A starport, the crew can have the yard there send
 *   a delivery crew to fetch her. 1D days to hire them, then nine days a jump (a week in Jump Space, two in the
 *   systems either end) by the fewest jumps her drive and the starports' fuel allow. The charge, paid when ordered:
 *   the wages of those who fly her (captain, pilots, astrogator, engineers) for the days, a month at least; their life
 *   support for as long; the jumps' fuel at refined prices; and a fee of half the wages and life support for the yard
 *   (its profit and the crew's passage home). She arrives laid up as she was: her dates and berthing carry over.
 *
 * The 2022 books say nothing of laying a ship up, so all of this is house rule beside the book's berthing (p154).
 */
import { addDays, addTask, type GameState, type ShipState } from "./game";
import type { Location } from "./travel";
import { dayOf, parsecs, type Universe, type World } from "./universe";
import { SHIP, readShipChoice, shipOf } from "./ship";
import { atMarket, berthRate } from "./trade/market";
import { mortgageState, surchargeAt, MORTGAGE_DAYS, REPO_SALE } from "./mortgage";
import { spendShares, addStakes, SHARE_CR } from "./funds";
import { noTradeIn, type Listing, type Shipyard } from "./shipyard";
import { FAULT_TEXT, LIFE_SUPPORT, OVERHAUL_HOURS, PERIOD_DAYS, maintenanceOf, type Fault } from "./upkeep";
import { storedCrew } from "./looks";
import { plotFuelledCourse } from "./route";
import { portFuelOf } from "./refuel";
import { starportOf } from "./starport";

/** Days a laid-up ship pays berthing for; after that she is in the yard's store. */
export const BERTH_DAYS = 28;
/** Laid up this long or longer, she needs the annual overhaul before she flies again. */
export const LAY_UP_DAYS = 28;

/** What belongs to each ship, and stays with her when she is laid up: the rest of ShipState goes with the crew. */
const VESSEL_KEYS = [
  "fuel", "unrefined", "hold", "spares", "condition", "faults", "quirks", "maintDue", "maintRolled", "lastOverhaul",
  "price", "refitValue", "extraShares", "paidShares", "pirateName", "tradedAt", "paxRep",
] as const satisfies readonly (keyof ShipState)[];
export type Vessel = Pick<ShipState, (typeof VESSEL_KEYS)[number]>;

/** A ship laid up at a starport while the crew fly another. */
export interface ParkedShip {
  /** Her name and design (a .ship file's text): the ship choice to fly her again (ship.ts). */
  name: string;
  design: string;
  /** Her crewing, if not as the design says (ShipChoice.military). */
  military?: boolean;
  type: string;
  /** Where she lies: the system's hex, the starport's name and class, and her berth there. */
  at: string;
  port: string;
  cls: string;
  loc: Location;
  /** When she was laid up. */
  since: string;
  /** The date her berthing is paid until (it stops BERTH_DAYS after she was laid up). */
  berthUntil: string;
  /** She carries the mortgage. */
  loan?: boolean;
  /** Her own state, as she was left. */
  vessel: Vessel;
  /** On her way to another class A starport with a delivery crew (deliveryTerms): where, and the day she gets there. */
  delivery?: { at: string; port: string; cls: string; loc: Location; due: string };
}

function vesselOf(s: ShipState): Vessel {
  const v: Partial<Vessel> = {};
  for (const k of VESSEL_KEYS) if (s[k] !== undefined) (v as Record<string, unknown>)[k] = s[k];
  return v as Vessel;
}

function withoutVessel(s: ShipState): ShipState {
  const out = { ...s } as Record<string, unknown>;
  for (const k of VESSEL_KEYS) delete out[k];
  return out as unknown as ShipState;
}

const logged = (g: GameState, lines: string[]) => [...lines.map((l) => `${g.date} ${l}`), ...(g.ship.log ?? [])].slice(0, 500);
const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;

/** The ship flown, laid up here as she is: her price kept (the loan and a sale are worked from it). */
function layUp(g: GameState, w: World, loan: boolean): ParkedShip {
  const b = g.ship.berth;
  const paid = b && typeof b === "object" && b.at === g.at ? b.until : g.date;
  return {
    ...(({ name: _n, ...c }) => c)(readShipChoice()), name: SHIP.name, type: SHIP.type,
    at: g.at, port: w.name, cls: w.uwp.charAt(0).toUpperCase(), loc: g.ship.loc,
    since: g.date, berthUntil: paid, ...(loan ? { loan: true } : {}),
    vessel: { ...vesselOf(g.ship), price: g.ship.price ?? Math.round(SHIP.cost * 1_000_000) },
  };
}

/** Days she has been laid up. */
export function daysLaidUp(g: GameState, p: ParkedShip): number {
  return Math.max(0, dayOf(g.date) - dayOf(p.since));
}

/** Whether the ship flown is berthed where the laid-up one lies (the same port, docked or landed alike). Not while she is on her way somewhere. */
export function atHerBerth(g: GameState, p: ParkedShip): boolean {
  return !p.delivery && g.at === p.at && atMarket(g) && g.ship.loc.mode === p.loc.mode && g.ship.loc.body === p.loc.body;
}

// ---- Buying a second ship ------------------------------------------------------

export interface SecondShipTerms {
  /** Why not, or null. */
  why: string | null;
  /** The new ship comes with a mortgage (the one flown is paid off), else she is paid for in full. */
  mortgage: boolean;
  /** What the account pays now: the price in full, or buying back the crew's stake in the old ship. */
  pay: number;
  /** The crew's stake in the paid-off ship, bought back so their shares can go into the new one's mortgage. */
  stake: number;
}

/** What buying this ship and keeping the one flown would take. */
export function secondShipTerms(g: GameState, yard: Shipyard, l: Listing): SecondShipTerms {
  const loan = !mortgageState(g).paidOff;
  const stake = loan ? 0 : Object.values(g.ship.paidShares ?? {}).reduce((s, n) => s + n, 0);
  const pay = loan ? l.price : stake * SHARE_CR;
  const why = yard.cls !== "A" ? "Only a class A yard keeps a ship laid up for you."
    : g.ship.parked ? `Two ships at most: the ${g.ship.parked.type} is already laid up at ${g.ship.parked.port}.`
    : g.ship.repossessed ? "The bank has the ship."
    : noTradeIn(g)
    ?? (g.ship.credits < pay ? (loan ? `The ${SHIP.type} is still mortgaged, so the new ship must be paid for in full: ${cr(pay)}, and the account holds ${cr(g.ship.credits)}.`
      : `The crew's stake of ${stake} ship share${stake === 1 ? "" : "s"} in the ${SHIP.type} must be bought back first: ${cr(pay)}, and the account holds ${cr(g.ship.credits)}.`) : null);
  return { why, mortgage: !loan, pay, stake };
}

/**
 * Buy a ship and keep the one flown, laid up here. Throws, saying why, if it can't be done. The caller writes it,
 * then the new ship's choice (writeShipChoice), and reloads the pages to build her.
 */
export function buySecondShip(g: GameState, w: World, yard: Shipyard, l: Listing): GameState {
  const t = secondShipTerms(g, yard, l);
  if (t.why) throw new Error(t.why);
  const parked = layUp(g, w, !t.mortgage);
  const faults: Fault[] = l.faults.map((kind, i) => ({ id: `${g.date}-yard-${i}`, kind, text: FAULT_TEXT[kind], since: g.date }));
  let ship: ShipState = {
    ...withoutVessel(g.ship),
    // A new ship's tanks and hold are empty; her upkeep starts from today.
    fuel: 0, hold: [], spares: 0, condition: l.condition, faults, quirks: l.quirks,
    maintDue: addDays(g.date, PERIOD_DAYS), lastOverhaul: g.date, price: l.price,
    credits: g.ship.credits - t.pay,
    market: { ...(g.ship.market ?? {}), ...(l.isNew ? {} : { [`sold|${l.id}`]: 1 }) },
  };
  const lines = [`Bought the ${l.name}, ${l.isNew ? "a new" : `a ${l.age}-year-old`} ${l.ship.type}, at ${w.name} for ${cr(l.price)}${t.mortgage ? ", on a mortgage" : ", paid in full"}; the ${SHIP.name} is laid up there${t.mortgage ? "" : ", with the mortgage still on her"}.`];
  if (t.mortgage) {
    // The new ship's mortgage, the only one: the old ship is paid off.
    const { mortgageRefi: _r, mortgageCleared: _c, repossessed: _p, ...rest } = ship;
    ship = { ...rest, mortgageRepaid: 0, mortgageDue: addDays(g.date, MORTGAGE_DAYS) };
    if (t.stake) {
      // The crew's stake in the old ship, bought back: their shares are theirs to pool into the new one.
      const spentShares = { ...(ship.spentShares ?? {}) };
      for (const [k, n] of Object.entries(g.ship.paidShares ?? {})) spentShares[k] = Math.max(0, (spentShares[k] ?? 0) - n);
      ship = { ...ship, spentShares };
      parked.vessel = { ...parked.vessel, paidShares: {} };
      lines.push(`Bought back the crew's stake of ${t.stake} ship share${t.stake === 1 ? "" : "s"} in the ${SHIP.name} for ${cr(t.pay)}: the shares go into the new ship's mortgage.`);
    }
  } else {
    // The mortgage stays on the old ship, laid up: no skipping out on it, and no hunt (mortgage.ts skipping).
    const { skip: _s, hunted: _h, ...rest } = ship;
    ship = rest;
  }
  return { ...g, ship: { ...ship, parked, log: logged(g, lines.reverse()) } };
}

// ---- Taking her back -----------------------------------------------------------

/** What a period's upkeep would be for the laid-up ship, flown: her maintenance and the life support. */
function upkeepOf(g: GameState, p: ParkedShip): number {
  const s = shipOf(p.design, p.name);
  return maintenanceOf(s, p.vessel.quirks) + (s.staterooms + storedCrew(g.ship.crewSeed).length) * LIFE_SUPPORT;
}

export interface ReclaimTerms {
  why: string | null;
  /** Laid up LAY_UP_DAYS or more: the annual overhaul first, and what it costs. */
  overhaul: boolean;
  cost: number;
}

/** What taking the laid-up ship back would take. */
export function reclaimTerms(g: GameState, w: World): ReclaimTerms {
  const p = g.ship.parked;
  if (!p) return { why: "No ship is laid up.", overhaul: false, cost: 0 };
  const overhaul = daysLaidUp(g, p) >= LAY_UP_DAYS;
  const cost = overhaul ? Math.round(upkeepOf(g, p) * surchargeAt(g, w)) : 0;
  const why = p.delivery ? `The ${p.type} is on her way to ${p.delivery.port}, due ${p.delivery.due}.`
    : !atHerBerth(g, p) ? `The ${p.type} lies at ${p.port}: berth beside her to take her back.`
    : noTradeIn(g) ?? (g.ship.credits < cost ? `She needs the annual overhaul first, ${cr(cost)}, and the account holds ${cr(g.ship.credits)}.` : null);
  return { why, overhaul, cost };
}

/**
 * Take the laid-up ship back and lay the one flown up in her place. Throws if it can't be done. The caller writes
 * it, then her ship choice ({ name, design } of the one laid up before), and reloads the pages.
 */
export function reclaimShip(g: GameState, w: World): GameState {
  const p = g.ship.parked;
  const t = reclaimTerms(g, w);
  if (!p || t.why) throw new Error(t.why ?? "No ship is laid up.");
  const days = daysLaidUp(g, p);
  // The loan goes where it is: with her if she carries it, else it stays on the ship now laid up.
  const flownLoan = !p.loan && !mortgageState(g).paidOff;
  const parked = layUp(g, w, flownLoan);
  // Her maintenance dates stood still while she was laid up. Software goes with the crew: any a ship laid up before
  // it did kept aboard her is dropped, so it can't put back what the crew have now.
  const { software: _s, softwareOff: _o, ...kept } = p.vessel as Vessel & Pick<ShipState, "software" | "softwareOff">;
  const vessel = { ...kept, maintDue: addDays(p.vessel.maintDue ?? g.date, days) };
  let ship: ShipState = { ...withoutVessel(g.ship), ...vessel, loc: p.loc, parked } as ShipState;
  if (flownLoan) { const { skip: _s, hunted: _h, ...rest } = ship; ship = rest; }
  const lines = [`Took the ${p.name} back at ${p.port} after ${days} day${days === 1 ? "" : "s"} laid up; the ${SHIP.name} is laid up in her place.`];
  let next: GameState = { ...g, ship };
  if (t.overhaul) {
    // Laid up a month or more: the yard overhauls her before she flies (two weeks, as the annual overhaul).
    next = addTask({ ...next, ship: { ...next.ship, credits: next.ship.credits - t.cost, lastOverhaul: g.date, maintDue: addDays(g.date, PERIOD_DAYS), maintRolled: 0 } },
      { label: "Annual overhaul", hours: OVERHAUL_HOURS, log: `${g.date} The annual overhaul at the shipyard is done.` });
    lines.push(`After ${days} days laid up she goes through the annual overhaul before she flies: ${cr(t.cost)}.`);
  }
  return { ...next, ship: { ...next.ship, log: logged(g, lines.reverse()) } };
}

// ---- Selling her ---------------------------------------------------------------

/** What the yard gives for the laid-up ship: 75% of her price and refits, less what is owed on her mortgage. */
export function parkedSale(g: GameState): { value: number; owed: number; net: number } {
  const p = g.ship.parked;
  if (!p) return { value: 0, owed: 0, net: 0 };
  const value = Math.round(((p.vessel.price ?? 0) + (p.vessel.refitValue ?? 0)) * 0.75);
  const m = mortgageState(g);
  const owed = p.loan && !m.paidOff ? m.principalLeft + m.fees : 0;
  return { value, owed, net: value - owed };
}

/** Why the laid-up ship can't be sold now, or null. */
export function noSale(g: GameState): string | null {
  const p = g.ship.parked;
  if (!p) return "No ship is laid up.";
  if (p.delivery) return `The ${p.type} is on her way to ${p.delivery.port}, due ${p.delivery.due}.`;
  if (!atHerBerth(g, p)) return `The ${p.type} lies at ${p.port}: berth beside her to sell her.`;
  const s = parkedSale(g);
  return g.ship.credits + s.net < 0 ? `She fetches ${cr(s.value)} and ${cr(s.owed)} is owed on her: the account is ${cr(-(g.ship.credits + s.net))} short.` : null;
}

/** Sell the laid-up ship to the yard. Throws if she can't be sold. */
export function sellParked(g: GameState): GameState {
  const p = g.ship.parked, why = noSale(g);
  if (!p || why) throw new Error(why ?? "No ship is laid up.");
  const s = parkedSale(g);
  let next: GameState = g;
  let sharesLine = "";
  if (p.loan && s.owed > 0) {
    // Her mortgage settled from the sale; the shares pooled into it went with her (funds.ts).
    const r = spendShares(g);
    next = { ...r.state, ship: { ...r.state.ship, mortgageCleared: g.date } };
    if (r.spent) sharesLine = ` The ${r.spent} ship share${r.spent === 1 ? "" : "s"} pooled into her went with the sale.`;
  } else if (p.loan) {
    next = { ...g, ship: { ...g.ship, mortgageCleared: g.ship.mortgageCleared ?? g.date } };
  }
  // A stake the crew had in her carries over (as with a trade-in): what she fetched went into the account, which pays it.
  const { parked: _p, ...ship } = next.ship;
  return { ...next, ship: { ...ship, credits: next.ship.credits + s.net, paidShares: addStakes(ship.paidShares, p.vessel.paidShares),
    log: logged(g, [`Sold the ${p.name}, laid up at ${p.port}, for ${cr(s.value)}${s.owed ? `, ${cr(s.owed)} of it to the bank` : ""}.${sharesLine}`]) } };
}

// ---- Having her delivered -------------------------------------------------------

/** Days to hire a delivery crew (1D), and the days each jump takes them: a week in Jump Space, two in the systems. */
export const DAYS_A_JUMP = 9;
/** The posts a delivery crew fills: those who fly her, not those who serve passengers or fight. */
const FLYING = new Set(["captain", "pilot", "astrogator", "engineer"]);
/** Refined fuel, Cr a ton, and the yard's fee on the crew's wages and life support. */
const FUEL_CR = 500, FEE = 0.5;

export interface DeliveryTerms {
  /** Why not, or null. */
  why: string | null;
  /** The jumps, the days in all (`hire` of them to find the crew), the crew, and the charge, line by line. */
  jumps: number;
  hire: number;
  days: number;
  crew: number;
  wages: number;
  lifeSupport: number;
  fuel: number;
  fee: number;
  cost: number;
  due: string;
}

/** A die for the days to hire the crew, the same all day for this ship and this port (the terms shown are those charged). */
function hireDays(g: GameState, p: ParkedShip): number {
  let h = 2166136261;
  for (const ch of `${p.name}|${p.at}|${g.at}|${g.date}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return 1 + ((h >>> 0) % 6);
}

/** What having the laid-up ship brought here would take: berthed at this class A starport (w). */
export function deliveryTerms(g: GameState, u: Universe, w: World): DeliveryTerms {
  const none = { jumps: 0, hire: 0, days: 0, crew: 0, wages: 0, lifeSupport: 0, fuel: 0, fee: 0, cost: 0, due: g.date };
  const p = g.ship.parked;
  if (!p) return { why: "No ship is laid up.", ...none };
  if (p.delivery) return { why: `She is on her way to ${p.delivery.port} already, due ${p.delivery.due}.`, ...none };
  if (!atMarket(g) || starportOf(w.uwp, w.seed).cls !== "A") return { why: "Only a class A starport's yard sends for a ship.", ...none };
  if (g.at === p.at) return { why: `She is laid up here at ${p.port} already.`, ...none };
  const from = u.byHex.get(p.at);
  const s = shipOf(p.design, p.name, p.military);
  // The fewest jumps her drive allows, filling up at starports that sell fuel (no skimming for a delivery crew).
  const plan = { capacity: s.fuelCapacity, start: s.fuelCapacity, perParsec: 0.1 * s.tons, canRefuel: (x: World) => !!portFuelOf(x) };
  const path = from && s.jump > 0 ? plotFuelledCourse(u, from, w, s.jump, plan) : null;
  if (!path) return { why: `No course for her from ${p.port} to here: her drive (Jump-${s.jump}) and the starports' fuel on the way don't allow one.`, ...none };
  const jumps = path.length - 1, hire = hireDays(g, p), days = hire + jumps * DAYS_A_JUMP;
  const flying = s.crew.filter((c) => FLYING.has(c.role)), crew = flying.reduce((t, c) => t + c.count, 0);
  // Hired by the month, a month at least, and paid for the days after that.
  const months = Math.max(1, days / PERIOD_DAYS);
  const wages = Math.round(flying.reduce((t, c) => t + c.count * c.salary, 0) * months);
  const lifeSupport = Math.round(crew * LIFE_SUPPORT * months);
  const parsecsAll = path.slice(1).reduce((t, x, i) => t + parsecs(path[i]!, x), 0);
  const fuel = Math.round(parsecsAll * 0.1 * s.tons * FUEL_CR);
  const fee = Math.round((wages + lifeSupport) * FEE);
  const cost = wages + lifeSupport + fuel + fee;
  const why = g.ship.credits < cost ? `It costs ${cr(cost)}, and the account holds ${cr(g.ship.credits)}.` : null;
  return { why, jumps, hire, days, crew, wages, lifeSupport, fuel, fee, cost, due: addDays(g.date, days) };
}

/** Send for her: paid now, she arrives here on the day due (parkedUpkeep). Throws if it can't be done. */
export function orderDelivery(g: GameState, u: Universe, w: World): GameState {
  const p = g.ship.parked, t = deliveryTerms(g, u, w);
  if (!p || t.why) throw new Error(t.why ?? "No ship is laid up.");
  const delivery = { at: g.at, port: w.name, cls: starportOf(w.uwp, w.seed).cls, loc: g.ship.loc, due: t.due };
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - t.cost, parked: { ...p, delivery },
    log: logged(g, [`Sent for the ${p.name}, laid up at ${p.port}: a delivery crew of ${t.crew} brings her here in ${t.jumps} jump${t.jumps === 1 ? "" : "s"}, due ${t.due}. ${cr(t.cost)}.`]) } };
}

// ---- While she is laid up ------------------------------------------------------

/**
 * The laid-up ship's berthing as it falls due (weekly, for her first BERTH_DAYS), and the bank taking her when the
 * mortgage on her is past its final demand. Null if nothing changed.
 */
export function parkedUpkeep(g: GameState): GameState | null {
  const p0 = g.ship.parked;
  if (!p0) return null;
  // Delivered: here on the day due, laid up as she was (her dates and berthing carry over).
  const d = p0.delivery;
  if (d && dayOf(g.date) >= dayOf(d.due)) {
    const { delivery: _d, ...rest } = p0;
    const p: ParkedShip = { ...rest, at: d.at, port: d.port, cls: d.cls, loc: d.loc };
    const g1: GameState = { ...g, ship: { ...g.ship, parked: p, log: logged(g, [`The ${p.name} has arrived at ${d.port} with her delivery crew, laid up there.`]) } };
    return upkeepParked(g1, p) ?? g1;
  }
  return upkeepParked(g, p0);
}

function upkeepParked(g: GameState, p: ParkedShip): GameState | null {
  if (p.loan) {
    const m = mortgageState(g);
    if (m.demandDays !== undefined && m.demandDays < 0) {
      const sale = Math.round(((p.vessel.price ?? 0) + (p.vessel.refitValue ?? 0)) * REPO_SALE);
      const debt = m.principalLeft + m.fees, over = Math.max(0, sale - debt);
      const r = spendShares(g);
      const { parked: _p, ...ship } = r.state.ship;
      return { ...r.state, ship: { ...ship, credits: ship.credits + over, mortgageCleared: g.date,
        log: logged(g, [`The bank repossessed the ${p.name}, laid up at ${p.port}: sold for ${cr(sale)} against ${cr(debt)} owed${over ? `; ${cr(over)} came back` : ""}${r.spent ? `. The ${r.spent} ship share${r.spent === 1 ? "" : "s"} pooled into her went with her` : ""}.`]) } };
    }
  }
  const today = dayOf(g.date), end = dayOf(addDays(p.since, BERTH_DAYS));
  let until = p.berthUntil, weeks = 0;
  while (dayOf(until) <= today && dayOf(until) < end) { until = addDays(until, 7); weeks++; }
  if (!weeks) return null;
  const cost = berthRate(p.at, p.port, p.cls) * weeks;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - cost, parked: { ...p, berthUntil: until },
    log: cost ? logged(g, [`Berthing for the ${p.name}, laid up at ${p.port}, ${weeks === 1 ? "a week" : `${weeks} weeks`}: ${cr(cost)}.`]) : g.ship.log } };
}
