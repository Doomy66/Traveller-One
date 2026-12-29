/**
 * More ships (the user's rules, 26 November 2026). At a class A starport's yard the crew can buy another ship and
 * keep the one they have: she is laid up at that port, where she was berthed, until they come back for her.
 *
 * - As many ships as the crew can pay for (the user's word, 1 December 2026: at first two at most): the one flown,
 *   and the rest laid up, each where she was left.
 * - Only one of them may carry a mortgage. With any ship still mortgaged, the new one is paid for in full and the
 *   loan stays where it is: laid up, its payments still fall due. With every ship paid off, the new ship comes with a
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
import { livingCrew } from "./crewstore";
import { andList, cr, possessive, plural } from "./text";
import type { Vessel } from "./shipstate";
import { type GameState, type ShipState } from "./game";
import type { Location } from "./travel";
import { parsecs, type Universe, type World } from "./universe";
import { dayOf, addDays, PERIOD_DAYS } from "./calendar";
import { SHIP, readShipChoice, shipOf } from "./ship";
import { atMarket, berthRate, chargeBerth } from "./trade/market";
import { mortgageState, sharesIn, surchargeAt, MORTGAGE_DAYS, REPO_SALE } from "./mortgage";
import { sharesBack, stakesIn, SHARE_CR, crewPooledShares } from "./funds";
import { noTradeIn, ageText, type Listing, type Shipyard, damageOff } from "./shipyard";
import { FAULT_TEXT, LIFE_SUPPORT, OVERHAUL_HOURS, maintenanceOf, type Fault } from "./upkeep";
import { plotFuelledCourse, jumpFuel, portFuelOf } from "./route";
import { starportOf } from "./starport";
import { hashByChar } from "./seeded";
import { bedless, noBeds } from "./trade/passengers";
import { laidUp, loanParked, replaceLaidUp } from "./laidup";
import { addTask } from "./tasks";
import { logged, loggedInOrder } from "./shiplog";
import { booked } from "./books";

/** Days a laid-up ship pays berthing for; after that she is in the yard's store. */
export const BERTH_DAYS = 28;
/** Laid up this long or longer, she needs the annual overhaul before she flies again. */
export const LAY_UP_DAYS = 28;

/** A ship's own part of the record (shipstate.ts Vessel), every field of it: it stays with her when she is laid up. */
const VESSEL_KEYS = Object.keys({
  fuel: 1, unrefined: 1, hold: 1, spares: 1, crewInHold: 1, condition: 1, faults: 1, dronesLost: 1, quirks: 1, maintDue: 1, maintRolled: 1, lastOverhaul: 1,
  price: 1, refitValue: 1, extraShares: 1, paidShares: 1, pirateName: 1, laws: 1, tradedAt: 1, paxRep: 1,
} satisfies Record<keyof Vessel, 1>) as (keyof Vessel)[];

/** A ship laid up at a starport while the crew fly another. */
export interface ParkedShip {
  /** Which of the ships laid up she is: her name and when she was laid up. */
  id: string;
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
  /** What the yard takes off her for her damage, as she was laid up (shipyard.ts damageOff). */
  repairs?: number;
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

/** The laid-up ship with this id. */
export function laidUpShip(g: GameState, id: string): ParkedShip | undefined {
  return laidUp(g.ship).find((p) => p.id === id);
}
const NONE = "That ship isn't laid up.";


/** The ship flown, laid up here as she is: her price kept (the loan and a sale are worked from it). */
function layUp(g: GameState, w: World, loan: boolean): ParkedShip {
  const b = g.ship.berth;
  const paid = b && typeof b === "object" && b.at === g.at ? b.until : g.date;
  return {
    ...(({ name: _n, ...c }) => c)(readShipChoice()), id: `${SHIP.name}|${g.date}|${g.hour.toFixed(3)}`, name: SHIP.name, type: SHIP.type,
    at: g.at, port: w.name, cls: w.uwp.charAt(0).toUpperCase(), loc: g.ship.loc,
    since: g.date, berthUntil: paid, ...(loan ? { loan: true } : {}), repairs: damageOff(g),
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

/** Why not, when the ship isn't in her berth: where she lies, highport or downport, and what to do to get there. */
function berthWhy(p: ParkedShip, doing: string): string {
  const landed = p.loc.mode === "landed";
  return `The ${p.type} is ${landed ? "landed at" : "docked at"} ${possessive(p.port)} ${landed ? "downport" : "highport"}: ${landed ? "land there" : "dock there"} to ${doing}.`;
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
  const loan = !mortgageState(g).paidOff, onLaid = loan ? loanParked(g.ship) : undefined;
  // Only the shares the new ship's price takes, beyond those already in the pot (the corners run: all 60 went into a
  // ship worth 37, and the account was Cr23M worse off for nothing).
  const held = stakesIn(g.ship.paidShares);
  const stake = loan ? 0 : Math.min(held, Math.max(0, Math.ceil(l.price / SHARE_CR) - crewPooledShares(g)));
  const pay = loan ? l.price : stake * SHARE_CR;
  const why = yard.cls !== "A" ? "Only a class A yard keeps a ship laid up for you."
    : g.ship.repossessed ? "The bank has the ship."
    : noTradeIn(g)
    ?? noBeds(l.ship, livingCrew(g.ship.crewSeed), 0)
    ?? (g.ship.credits < pay ? (loan ? `The ${onLaid ? `${onLaid.type} laid up at ${onLaid.port}` : SHIP.type} is still mortgaged, so the new ship must be paid for in full: ${cr(pay)}, and the account holds ${cr(g.ship.credits)}.`
      : `The crew's stake of ${plural(stake, "ship share")} in the ${SHIP.type} must be bought back first: ${cr(pay)}, and the account holds ${cr(g.ship.credits)}.`) : null);
  return { why, mortgage: !loan, pay, stake };
}

/**
 * Buy a ship and keep the one flown, laid up here. Says why instead if it can't be done. The caller writes it,
 * then the new ship's choice (writeShipChoice), and reloads the pages to build her.
 */
export function buySecondShip(g: GameState, w: World, yard: Shipyard, l: Listing): GameState | string {
  const t = secondShipTerms(g, yard, l);
  if (t.why) return t.why;
  // The loan stays where it is: on the ship flown, laid up now, unless a ship laid up before carries it.
  const parked = layUp(g, w, !t.mortgage && !loanParked(g.ship));
  const faults: Fault[] = l.faults.map((kind, i) => ({ id: `${g.date}-yard-${i}`, kind, text: FAULT_TEXT[kind], since: g.date }));
  let ship: ShipState = {
    ...withoutVessel(g.ship),
    // A new ship's tanks and hold are empty; her upkeep starts from today.
    fuel: 0, hold: [], spares: 0, crewInHold: bedless(l.ship, livingCrew(g.ship.crewSeed)) || undefined, condition: l.condition, faults, quirks: l.quirks,
    maintDue: addDays(g.date, PERIOD_DAYS), lastOverhaul: g.date, price: l.price,
    credits: g.ship.credits - t.pay, books: booked(g.ship, "ships", -t.pay),
    market: { ...(g.ship.market ?? {}), ...(l.isNew ? {} : { [`sold|${l.id}`]: 1 }) },
  };
  const lines = [`Bought the ${l.name}, ${ageText(l)} ${l.ship.type}, at ${w.name} for ${cr(l.price)}${t.mortgage ? ", on a mortgage" : ", paid in full"}; the ${SHIP.name} is laid up there${parked.loan ? ", with the mortgage still on her" : ""}.`];
  if (t.mortgage) {
    // The new ship's mortgage, the only one: the old ship is paid off.
    const { mortgageRefi: _r, mortgageCleared: _c, repossessed: _p, ...rest } = ship;
    ship = { ...rest, mortgageRepaid: 0, mortgageDue: addDays(g.date, MORTGAGE_DAYS) };
    if (t.stake) {
      // The crew's stake in the old ship, bought back: their shares are theirs to pool into the new one.
      const spentShares = { ...(ship.spentShares ?? {}) };
      const kept = { ...(g.ship.paidShares ?? {}) };
      let left = t.stake;
      for (const [k, n] of Object.entries(kept)) {
        const take = Math.min(left, n);
        left -= take; kept[k] = n - take;
        spentShares[k] = Math.max(0, (spentShares[k] ?? 0) - take);
      }
      ship = { ...ship, spentShares };
      parked.vessel = { ...parked.vessel, paidShares: Object.fromEntries(Object.entries(kept).filter(([, n]) => n > 0)) };
      lines.push(`Bought back the crew's stake of ${plural(t.stake, "ship share")} in the ${SHIP.name} for ${cr(t.pay)}: the shares go into the new ship's mortgage.`);
    }
  } else {
    // The mortgage stays on a ship laid up: no skipping out on it, and no hunt (mortgage.ts skipping).
    const { skip: _s, hunted: _h, ...rest } = ship;
    ship = rest;
  }
  return { ...g, ship: { ...ship, laidUp: [...laidUp(g.ship), parked], log: loggedInOrder(g, ...lines) } };
}

// ---- Taking her back -----------------------------------------------------------

/** What a period's upkeep would be for the laid-up ship, flown: her maintenance and the life support. */
function upkeepOf(g: GameState, p: ParkedShip): number {
  const s = shipOf(p.design, p.name);
  return maintenanceOf(s, p.vessel.quirks) + (s.staterooms + livingCrew(g.ship.crewSeed).length) * LIFE_SUPPORT;
}

export interface ReclaimTerms {
  why: string | null;
  /** Laid up LAY_UP_DAYS or more: the annual overhaul first, and what it costs. */
  overhaul: boolean;
  cost: number;
}

/** What taking a laid-up ship back would take. */
export function reclaimTerms(g: GameState, w: World, id: string): ReclaimTerms {
  const p = laidUpShip(g, id);
  if (!p) return { why: NONE, overhaul: false, cost: 0 };
  const overhaul = daysLaidUp(g, p) >= LAY_UP_DAYS;
  const cost = overhaul ? Math.round(upkeepOf(g, p) * surchargeAt(g, w)) : 0;
  const why = p.delivery ? `The ${p.type} is on her way to ${p.delivery.port}, due ${p.delivery.due}.`
    : !atHerBerth(g, p) ? berthWhy(p, "take her back")
    : noTradeIn(g) ?? noBeds(shipOf(p.design, p.name), livingCrew(g.ship.crewSeed), p.vessel.spares + p.vessel.hold.reduce((s, l) => s + (l.kind === "goods" && l.hidden ? 0 : l.tons), 0))
    ?? (g.ship.credits < cost ? `She needs the annual overhaul first, ${cr(cost)}, and the account holds ${cr(g.ship.credits)}.` : null);
  return { why, overhaul, cost };
}

/**
 * Take the laid-up ship back and lay the one flown up in her place. Says why instead if it can't be done. The caller writes
 * it, then her ship choice ({ name, design } of the one laid up before), and reloads the pages.
 */
export function reclaimShip(g: GameState, w: World, id: string): GameState | string {
  const p = laidUpShip(g, id);
  const t = reclaimTerms(g, w, id);
  if (!p || t.why) return t.why ?? NONE;
  const days = daysLaidUp(g, p);
  // The loan stays where it is: with her if she carries it, on another laid up, else on the ship now laid up.
  const flownLoan = !loanParked(g.ship) && !mortgageState(g).paidOff;
  const parked = layUp(g, w, flownLoan);
  // Her maintenance dates stood still while she was laid up. Software goes with the crew: any a ship laid up before
  // it did kept aboard her is dropped, so it can't put back what the crew have now.
  const { software: _s, softwareOff: _o, softwareKept: _k, softwarePick: _p, ...kept } = p.vessel as Vessel & Pick<ShipState, "software" | "softwareOff" | "softwareKept" | "softwarePick">;
  const vessel = { ...kept, maintDue: addDays(p.vessel.maintDue ?? g.date, days) };
  // The ship flown takes her place in the list.
  let ship: ShipState = { ...withoutVessel(g.ship), ...vessel, crewInHold: bedless(shipOf(p.design, p.name), livingCrew(g.ship.crewSeed)) || undefined, loc: p.loc, laidUp: replaceLaidUp(g.ship, id, parked) } as ShipState;
  if (flownLoan) { const { skip: _s, hunted: _h, ...rest } = ship; ship = rest; }
  const lines = [`Took the ${p.name} back at ${p.port} after ${plural(days, "day")} laid up; the ${SHIP.name} is laid up in her place.`];
  let next: GameState = { ...g, ship };
  if (t.overhaul) {
    // Laid up a month or more: the yard overhauls her before she flies (two weeks, as the annual overhaul).
    next = addTask({ ...next, ship: { ...next.ship, credits: next.ship.credits - t.cost, books: booked(next.ship, "yard", -t.cost), lastOverhaul: g.date, maintDue: addDays(g.date, PERIOD_DAYS), maintRolled: 0 } },
      { kind: "overhaul", label: "Annual overhaul", hours: OVERHAUL_HOURS, log: `${g.date} The annual overhaul at the shipyard is done.` });
    lines.push(`After ${days} days laid up she goes through the annual overhaul before she flies: ${cr(t.cost)}.`);
  }
  return { ...next, ship: { ...next.ship, log: loggedInOrder(g, ...lines) } };
}

/** A new ship picked in Settings, not bought (gamesettings.ts): nothing of the old one's, her tanks full, her upkeep from today. */
export function freshShip(g: GameState, fuel: number): GameState {
  return { ...g, ship: { ...withoutVessel(g.ship), fuel, hold: g.ship.hold, spares: 0, condition: 1, faults: [], maintDue: addDays(g.date, PERIOD_DAYS), lastOverhaul: g.date } };
}

// ---- Selling her ---------------------------------------------------------------

/**
 * What the yard gives for a laid-up ship: 75% of her price and refits, less her damage and what is owed on her mortgage,
 * and less what ship shares paid of her (sharesIn): they go on to the next ship, never into the account, which makes up any shortfall.
 */
export function parkedSale(g: GameState, id: string): { value: number; owed: number; net: number; shares: number; sharesCr: number } {
  const p = laidUpShip(g, id);
  if (!p) return { value: 0, owed: 0, net: 0, shares: 0, sharesCr: 0 };
  const value = Math.max(0, Math.round(((p.vessel.price ?? 0) + (p.vessel.refitValue ?? 0)) * 0.75) - (p.repairs ?? 0));
  const m = mortgageState(g);
  const owed = p.loan && !m.paidOff ? m.principalLeft + m.fees : 0, s = sharesIn(g, p);
  return { value, owed, net: value - owed - s.worth, shares: s.crew + s.extra, sharesCr: s.worth };
}

/** Why a laid-up ship can't be sold now, or null. */
export function noSale(g: GameState, id: string): string | null {
  const p = laidUpShip(g, id);
  if (!p) return NONE;
  if (p.delivery) return `The ${p.type} is on her way to ${p.delivery.port}, due ${p.delivery.due}.`;
  if (!atHerBerth(g, p)) return berthWhy(p, "sell her");
  const s = parkedSale(g, id);
  return g.ship.credits + s.net < 0 ? `She fetches ${cr(s.value)}, against ${[...(s.owed ? [`${cr(s.owed)} owed on her`] : []), ...(s.sharesCr ? [`${cr(s.sharesCr)} paid by ship shares, which go on to the next ship`] : [])].join(" and ")}: the account is ${cr(-(g.ship.credits + s.net))} short.` : null;
}

/** What goes with a laid-up ship sold as she lies, in words: her hold and spare parts; "" if she is empty. */
export function leftAboard(g: GameState, id: string): string {
  const v = laidUpShip(g, id)?.vessel;
  if (!v) return "";
  return andList([...v.hold.map((l) => `${Math.round(l.tons * 10) / 10} t of ${l.kind === "goods" ? l.name : l.kind}${l.kind !== "mail" && l.mission ? " (for a job)" : ""}`), ...(v.spares >= 0.1 ? [`${Math.round(v.spares * 10) / 10} t of spare parts`] : [])]);
}

/** Sell a laid-up ship to the yard. Says why instead if she can't be sold. */
export function sellParked(g: GameState, id: string): GameState | string {
  const p = laidUpShip(g, id), why = noSale(g, id);
  if (!p || why) return why ?? NONE;
  const s = parkedSale(g, id), left = leftAboard(g, id);
  const sharesLine = s.shares ? ` The ${plural(s.shares, "ship share")} in her (${cr(s.sharesCr)}) ${s.shares === 1 ? "goes" : "go"} on to the next ship: ${s.net < 0 ? `the account made up the ${cr(-s.net)} she fell short` : `the account got ${cr(s.net)}`}.` : "";
  // Her mortgage is settled from the sale. The shares in her go on: pooled ones stay in the pool, for the next loan, stakes join them, and the additional ones go to the ship flown.
  const extra = sharesIn(g, p).extra;
  const ship = { ...g.ship, ...(p.loan ? { mortgageCleared: g.ship.mortgageCleared ?? g.date } : {}), ...sharesBack(g.ship, p.vessel.paidShares), ...(extra ? { extraShares: Math.max(0, Math.round(g.ship.extraShares ?? 0)) + extra } : {}), laidUp: replaceLaidUp(g.ship, id, null) };
  return { ...g, ship: { ...ship, credits: g.ship.credits + s.net, books: booked(g.ship, "ships", s.net),
    log: logged(g, `Sold the ${p.name}, laid up at ${p.port}, for ${cr(s.value)}${s.owed ? `, ${cr(s.owed)} of it to the bank` : ""}.${left ? ` ${left[0]!.toUpperCase()}${left.slice(1)} went with her.` : ""}${sharesLine}`) } };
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
  return 1 + (hashByChar(`${p.name}|${p.at}|${g.at}|${g.date}`) % 6);
}

/** What having a laid-up ship brought here would take: berthed at this class A starport (w). */
export function deliveryTerms(g: GameState, u: Universe, w: World, id: string): DeliveryTerms {
  const none = { jumps: 0, hire: 0, days: 0, crew: 0, wages: 0, lifeSupport: 0, fuel: 0, fee: 0, cost: 0, due: g.date };
  const p = laidUpShip(g, id);
  if (!p) return { why: NONE, ...none };
  if (p.delivery) return { why: `She is on her way to ${p.delivery.port} already, due ${p.delivery.due}.`, ...none };
  if (!atMarket(g) || starportOf(w.uwp, w.seed).cls !== "A") return { why: "Only a class A starport's yard sends for a ship.", ...none };
  if (g.at === p.at) return { why: `She is laid up here at ${p.port} already.`, ...none };
  const from = u.byHex.get(p.at);
  const s = shipOf(p.design, p.name, p.military);
  // The fewest jumps her drive allows, filling up at starports that sell fuel (no skimming for a delivery crew).
  const plan = { capacity: s.fuelCapacity, start: s.fuelCapacity, burn: (pc: number) => jumpFuel(pc, s.tons), canRefuel: (x: World) => !!portFuelOf(x) };
  const path = from && s.jump > 0 ? plotFuelledCourse(u, from, w, s.jump, plan) : null;
  if (!path) return { why: `No course for her from ${p.port} to here: her drive (Jump-${s.jump}) and the starports' fuel on the way don't allow one.`, ...none };
  const jumps = path.length - 1, hire = hireDays(g, p), days = hire + jumps * DAYS_A_JUMP;
  const flying = s.crew.filter((c) => (c.roles ?? [c.role]).some((r) => FLYING.has(r))), crew = flying.reduce((t, c) => t + c.count, 0);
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

/** Send for her: paid now, she arrives here on the day due (parkedUpkeep). Says why instead if it can't be done. */
export function orderDelivery(g: GameState, u: Universe, w: World, id: string): GameState | string {
  const p = laidUpShip(g, id), t = deliveryTerms(g, u, w, id);
  if (!p || t.why) return t.why ?? NONE;
  const delivery = { at: g.at, port: w.name, cls: starportOf(w.uwp, w.seed).cls, loc: g.ship.loc, due: t.due };
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - t.cost, books: booked(g.ship, "ships", -t.cost), laidUp: replaceLaidUp(g.ship, id, { ...p, delivery }),
    log: logged(g, `Sent for the ${p.name}, laid up at ${p.port}: a delivery crew of ${t.crew} brings her here in ${plural(t.jumps, "jump")}, due ${t.due}. ${cr(t.cost)}.`) } };
}

// ---- While she is laid up ------------------------------------------------------

/**
 * Each laid-up ship's berthing as it falls due (weekly, for her first BERTH_DAYS), her arrival with a delivery
 * crew, and the bank taking her when the mortgage on her is past its final demand. Null if nothing changed.
 */
export function parkedUpkeep(g: GameState): GameState | null {
  let next: GameState | null = null;
  for (const { id } of laidUp(g.ship)) {
    const now: GameState = next ?? g, p0 = laidUpShip(now, id);
    if (!p0) continue;
    // Delivered: here on the day due, laid up as she was (her dates and berthing carry over).
    const d = p0.delivery;
    if (d && dayOf(now.date) >= dayOf(d.due)) {
      const { delivery: _d, ...rest } = p0;
      const p: ParkedShip = { ...rest, at: d.at, port: d.port, cls: d.cls, loc: d.loc };
      const g1: GameState = { ...now, ship: { ...now.ship, laidUp: replaceLaidUp(now.ship, id, p), log: logged(now, `The ${p.name} has arrived at ${d.port} with her delivery crew, laid up there.`) } };
      next = upkeepParked(g1, p) ?? g1;
    } else next = upkeepParked(now, p0) ?? next;
  }
  return next;
}

function upkeepParked(g: GameState, p: ParkedShip): GameState | null {
  if (p.loan) {
    const m = mortgageState(g);
    if (m.demandDays !== undefined && m.demandDays < 0) {
      const sale = Math.round(((p.vessel.price ?? 0) + (p.vessel.refitValue ?? 0)) * REPO_SALE);
      const debt = m.principalLeft + m.fees, shares = sharesIn(g, p), over = Math.max(0, sale - debt - shares.worth);
      const ship = { ...g.ship, laidUp: replaceLaidUp(g.ship, p.id, null) };
      return { ...g, ship: { ...ship, credits: ship.credits + over, books: booked(ship, "ships", over), mortgageCleared: g.date,
        log: logged(g, `The bank repossessed the ${p.name}, laid up at ${p.port}: sold for ${cr(sale)} against ${cr(debt)} owed${over ? `; ${cr(over)} came back` : ""}${shares.crew ? `. The crew keep their ${plural(shares.crew, "ship share")}` : ""}.`) } };
    }
  }
  const today = dayOf(g.date), end = dayOf(addDays(p.since, BERTH_DAYS));
  let until = p.berthUntil, weeks = 0;
  while (dayOf(until) <= today && dayOf(until) < end) { until = addDays(until, 7); weeks++; }
  if (!weeks) return null;
  const cost = berthRate(p.at, p.port, p.cls) * weeks;
  const charged = chargeBerth(g, cost);
  return { ...g, ship: { ...g.ship, ...charged.ship, laidUp: replaceLaidUp(g.ship, p.id, { ...p, berthUntil: until }),
    log: cost ? logged(g, `Berthing for the ${p.name}, laid up at ${p.port}, ${weeks === 1 ? "a week" : `${weeks} weeks`}: ${cr(cost)}${charged.note}.`) : g.ship.log } };
}
