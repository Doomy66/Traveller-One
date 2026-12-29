/**
 * The ship's mortgage (Mongoose 2022 Core Rulebook): the bank lends the ship's
 * price, less any ship shares, and is paid 1/240 of that a month for 480
 * months (40 years), twice what it lent. The game's month is the four-week
 * period salaries and maintenance use.
 *
 * Three numbers are kept apart, because the shares come and go with the crew:
 *
 * - the purchase price: the design's (ship.ts);
 * - what has been repaid so far (ShipState.mortgageRepaid; Settings can set
 *   it, Admin only pays);
 * - the ship shares counting against it now: the crew's, pooled while they
 *   are aboard (funds.ts), each MCr1 off the price.
 *
 * So the loan and its payments are worked out afresh from those three: more
 * shares, smaller payments and less left to pay; a shareholder leaving, the
 * other way.
 *
 * Falling behind (house rules where the book is silent, and its Skipping on Debts, p153):
 * - each payment missed costs a late fee of 10% of it;
 * - two behind, the bank flags the ship: at Imperial class A and B starports
 *   services cost 10% more and there are no freight or mail contracts;
 * - three behind, a final demand: everything owed within 28 days;
 * - ignored, the bank takes her at any class A or B starport, where she lies or as she berths (the user's, 17 December
 *   2026); keeping away from those, the crew are skipping on their debts (p153): for each new system the
 *   ship jumps to, 2D + DMs, on 8+ the bank's tracers find her there, and then any
 *   starport in that system will do. She is repossessed and sold, half its price, the bank
 *   taking what it is owed and the rest going to the ship's account.
 * Paying all that is owed clears it. So does refinancing, for a ship behind with her payments, at a class A or B
 * starport: the arrears and fees and a charge are
 * rolled into the loan (the charge 2% of what is still to pay), and the payments drop by a quarter, so there are more
 * of them and more to pay in all.
 */
import { totalDM } from "./skills";
import { cr, signed, plural } from "./text";
import { type GameState } from "./game";
import { atStarport } from "./bases";
import { SHIP } from "./ship";
import { pooledShares, crewPooledShares, spendShares, addStakes, stakesAdded, stakesIn, SHARE_CR } from "./funds";
import { readSettings } from "./settings";
import { type World } from "./universe";
import { dayOf, addDays, PERIOD_DAYS, periodsDue } from "./calendar";
import { loanParked, replaceLaidUp, type ParkedShip } from "./laidup";
import { asOf, now } from "./gameclock";
import { logged, loggedDue } from "./shiplog";
import { booked, cantAfford } from "./books";

export const MORTGAGE_DAYS = PERIOD_DAYS;
/** Payments over the term, and what each is of the amount lent. */
export const MORTGAGE_PAYMENTS = 480;
const PAYMENT_SHARE = 1 / 240;
/** What a ship share is worth against the price, Cr (funds.ts). */
export { SHARE_CR };
/** A missed payment's late fee, as part of the payment. */
export const LATE_FEE = 0.1;
/** What a flagged ship pays for services at Imperial A and B starports. */
export const FLAG_SURCHARGE = 1.1;
/** Days a final demand gives to pay. */
export const DEMAND_DAYS = 28;
/** Refinancing: the charge, on what is left, and what the payments become. */
export const REFI_CHARGE = 0.02;
export const REFI_PAYMENT = 0.75;

/** A payment on a loan, `factor` of the usual after refinancing. Rounded up: down, a few credits over made one more. */
export const paymentOn = (lent: number, factor = 1): number => Math.ceil(lent * PAYMENT_SHARE * factor - 1e-6);
/** What a repossessed ship sells for, of its price. */
export const REPO_SALE = 0.5;

export interface MortgageState {
  /** The ship's price, Cr. */
  price: number;
  /** Ship shares counting against it now, and what they take off, Cr. */
  shares: number;
  sharesCr: number;
  /** What the bank lends (price less shares), and what it is paid back in all (twice that, plus anything refinancing added). */
  lent: number;
  total: number;
  repaid: number;
  /** Still to pay, Cr; 0 once paid off. */
  left: number;
  /** What is still owed of the loan itself, without the interest to come: what settling it now would take. */
  principalLeft: number;
  /** A payment, Cr. */
  payment: number;
  paymentsLeft: number;
  /** Payments that have fallen due unpaid, their late fees, and all that is owed now. */
  months: number;
  fees: number;
  owed: number;
  /** The earliest unpaid payment (if any), else the next; days to it (negative: overdue). */
  due: string;
  days: number;
  canPay: boolean;
  paidOff: boolean;
  /** Two or more behind: the bank has flagged the ship. */
  flagged: boolean;
  /** Three or more behind: everything owed must be paid by this date, or the ship is repossessed. */
  demandBy?: string;
  /** Days to the demand's deadline (negative: past it). */
  demandDays?: number;
  /** Times it has been refinanced. */
  refinanced: number;
}

/**
 * The ship the mortgage is on (fleet.ts): the one flown, or the one laid up when she carries it. Only one of them
 * ever does. Her price, refits and additional shares are what the loan is worked from.
 */
export function loanShip(g: GameState): { price: number; refitValue: number; extraShares: number; type: string; parked: boolean } {
  const p = loanParked(g.ship);
  if (p) return { price: p.vessel.price ?? 0, refitValue: p.vessel.refitValue ?? 0, extraShares: p.vessel.extraShares ?? 0, type: p.type, parked: true };
  return { price: g.ship.price ?? Math.round(SHIP.cost * 1_000_000), refitValue: g.ship.refitValue ?? 0, extraShares: g.ship.extraShares ?? 0, type: SHIP.type, parked: false };
}

export function mortgageState(g0: GameState): MortgageState {
  const g = now(g0);
  const refi = g.ship.mortgageRefi ?? { factor: 1, extra: 0, times: 0 };
  const price = loanShip(g).price;
  const shares = pooledShares(g);
  const sharesCr = Math.min(price, shares * SHARE_CR);
  const lent = price - sharesCr;
  const total = lent * 2 + refi.extra;
  // Paid off early: settled for good, whatever the ship shares aboard do after.
  const repaid = g.ship.mortgageCleared ? total : Math.max(0, g.ship.mortgageRepaid ?? 0);
  const left = Math.max(0, total - repaid);
  // Ship shares cover the loan, and only what refinancing added is left: asked for in one.
  const payment = left > 0 ? Math.min(left, paymentOn(lent, refi.factor) || left) : 0;
  const due = g.ship.mortgageDue;
  const days = dayOf(due) - dayOf(g.date);
  const months = left > 0 ? periodsDue(due, g.date) : 0;
  const arrears = Math.min(left, months * payment);
  // Late only once its day has passed: a payment due today carries no fee.
  const late = days < 0 ? Math.min(months, Math.ceil(-days / MORTGAGE_DAYS)) : 0;
  const fees = late * Math.round(payment * LATE_FEE);
  const owed = arrears + fees;
  // The third missed payment fell due two periods after the first; the demand runs 28 days from it.
  const demandBy = months >= 3 ? addDays(due, 2 * MORTGAGE_DAYS + DEMAND_DAYS) : undefined;
  return {
    price, shares, sharesCr, lent, total, repaid, left, payment,
    // The interest is the loan once over; the rest of the total is the loan and what refinancing rolled in (late fees
    // and its charge, refi.extra), and each payment clears them in step. With nothing refinanced that is half of what's
    // repaid off the loan, as before; with it, the unpaid part of the fees and charges is owed on settling too.
    principalLeft: left > 0 ? Math.round(((lent + refi.extra) * left) / total) : 0,
    paymentsLeft: payment > 0 ? Math.ceil(left / payment) : 0,
    months, fees, owed, due, days, canPay: owed > 0 && g.ship.credits >= owed, paidOff: left <= 0,
    flagged: months >= 2,
    ...(demandBy ? { demandBy, demandDays: dayOf(demandBy) - dayOf(g.date) } : {}),
    refinanced: refi.times,
  };
}


/**
 * Pay what has fallen due, late fees and all. A string if nothing is due or the
 * account can't cover it. `onTime` (automatic payment): the first due alone, with no late fee: the
 * bank took it on the day it fell due, even if the game only settles it now
 * (after a jump or a fast-forwarded trip), and takes the next on its own day.
 */
export function payMortgage(g: GameState, onTime = false): GameState | string {
  const m = mortgageState(onTime && mortgageState(g).months ? asOf(g, g.ship.mortgageDue) : g), { fees, owed } = m;
  if (owed <= 0) return "No mortgage payment is due.";
  const short = cantAfford(g, owed);
  if (short) return short;
  const repaid = m.repaid + (owed - fees);
  const { mortgageMissed: _missed, ...ship } = g.ship;
  const paid: GameState = { ...g, ship: { ...ship, credits: g.ship.credits - owed, books: booked(g.ship, "mortgage", -owed, undefined, onTime ? m.due : undefined), mortgageRepaid: repaid,
    mortgageDue: addDays(g.ship.mortgageDue, m.months * MORTGAGE_DAYS),
    log: onTime ? loggedDue(g, m.due, `Paid the mortgage automatically: ${cr(owed)}.`) : logged(g, `Paid the mortgage: ${cr(owed)}${fees ? `, ${cr(fees)} of it late fees` : ""}.`) } };
  return repaid >= m.total ? cleared(paid, "The last mortgage payment is made") : inTheClear(paid);
}

/** Paid up: the bank's tracers are called off, and what they had found with them. */
function inTheClear(g: GameState): GameState {
  if ((!g.ship.skip && !g.ship.hunted) || mortgageState(g).months) return g;
  const { skip: _s, hunted: _h, ...ship } = g.ship;
  return { ...g, ship };
}

/** The mortgage settled for good: the ship shares pooled into it are spent. */
function cleared(g: GameState, what: string): GameState {
  const { state: s0, spent } = spendShares({ ...g, ship: { ...g.ship, mortgageCleared: g.date } });
  // A laid-up ship's mortgage (fleet.ts): the shares become stakes in her, not in the ship flown.
  const p = loanParked(g.ship);
  const state = p && spent ? { ...s0, ship: { ...s0.ship, paidShares: g.ship.paidShares,
    laidUp: replaceLaidUp(s0.ship, p.id, { ...p, vessel: { ...p.vessel, paidShares: addStakes(p.vessel.paidShares, stakesAdded(g.ship.paidShares, s0.ship.paidShares)) } }) } } : s0;
  return inTheClear({ ...state, ship: { ...state.ship, log: logged(g, `${what}: the ${loanShip(g).type}${p ? ` laid up at ${p.port}` : ""} is ours${spent ? `, and the ${plural(spent, "ship share")} pooled into it are spent: whoever leaves takes Cr1,000,000 a share of theirs from the account` : ""}.`) } });
}

/**
 * Ship shares pooled into the ship can cover what is left of the loan with no payment made (a new hire's shares,
 * say): it is settled then as by a last payment, and the shares become their owners' stakes (funds.ts). Null if
 * it is still owed, or was settled already.
 */
export function settleIfPaid(g: GameState): GameState | null {
  if (g.ship.mortgageCleared || g.ship.repossessed) return null;
  return mortgageState(g).paidOff ? cleared(g, "The ship shares pooled into it cover what is left of the mortgage") : null;
}

/**
 * The ship shares that paid for a ship (the one flown, or one laid up), and their worth, up to her price: the crew's (pooled
 * into a loan, or their stakes once it is settled), and the additional ones (`extra`: Settings, or a dead crew member's).
 * They all go on to the next ship when she is traded in or sold, never into the account (Core p47, shares can't be traded
 * for cash), and any shortfall on her is made up as part of the deal (the user's, 29 December 2026: a ship paid off by a
 * new hire's shares fetched Cr41M).
 */
export function sharesIn(g: GameState, p?: ParkedShip): { crew: number; extra: number; worth: number; settled: boolean } {
  const settled = !!g.ship.mortgageCleared || (p ? !p.loan : !!loanParked(g.ship)), v = p ? p.vessel : g.ship;
  const crew = settled ? stakesIn(v.paidShares) : crewPooledShares(g), extra = Math.max(0, Math.round(v.extraShares ?? 0));
  return { crew, extra, settled, worth: Math.min(v.price ?? Math.round(SHIP.cost * 1_000_000), (crew + extra) * SHARE_CR) };
}

/** What paying off the mortgage now takes: what is left of the loan itself (no interest to come), and any late fees. */
export function payoffAmount(g: GameState): number {
  const m = mortgageState(g);
  return m.paidOff ? 0 : m.principalLeft + m.fees;
}

/** Pay the mortgage off early. A string if it is already paid or the account can't cover it. */
export function payOffMortgage(g: GameState): GameState | string {
  const m = mortgageState(g), amount = payoffAmount(g);
  if (m.paidOff || amount <= 0) return "The mortgage is paid off already.";
  const short = cantAfford(g, amount);
  if (short) return short;
  return cleared({ ...g, ship: { ...g.ship, credits: g.ship.credits - amount, books: booked(g.ship, "mortgage", -amount), mortgageRepaid: m.total,
    log: logged(g, `Paid off the mortgage early: ${cr(amount)}${m.fees ? `, ${cr(m.fees)} of it late fees` : ""}.`) } }, "Mortgage paid off");
}

/**
 * With the setting on, pay it as it falls due, with no late fees, if the account can. If it can't, the bank couldn't
 * take it on the day: that's marked, and when it is paid at last its late fees are charged (the user's pick 16a,
 * 14 December 2026: they were always waived, while Accounts warned of them).
 */
export function autoPayMortgage(g: GameState): GameState | null {
  if (!readSettings().autoPayMortgage) return null;
  const m = mortgageState(g);
  if (!m.months) return null;
  const paid = payMortgage(g, !autoMissed(g));
  if (typeof paid !== "string") return paid;
  // Said in the log each time, as upkeep and pay are (playtests: the first went by without a word, then all but the first), for the day it fell due.
  const last = g.ship.mortgageMissed, next = autoMissed(g) ? addDays(last!, MORTGAGE_DAYS) : m.due;
  if (dayOf(next) > dayOf(now(g).date)) return null;
  const then = mortgageState(asOf(g, next));
  const line = `The mortgage payment fell due and couldn't be paid: ${cr(then.owed)} owed${then.months > 1 ? ` for ${then.months} payments and their late fees` : ", and a late fee of 10% to come"}, and the account has ${cr(g.ship.credits)}.`
    + (then.demandBy ? ((then.demandDays ?? 0) > 0 ? ` Final demand: all of it by ${then.demandBy}, or the bank takes the ship.` : " The final demand has run out: the bank takes the ship at any class A or B starport.") : then.flagged ? " The bank has flagged the ship." : "");
  return { ...g, ship: { ...g.ship, mortgageMissed: next, log: loggedDue(g, next, line) } };
}

/**
 * What the mortgage shows as due now: with automatic payment on, it goes out without late fees (the bank takes it on
 * the day), unless it missed one (autoMissed), when they stand.
 */
export function mortgageDueNow(g: GameState): { owed: number; auto: boolean; fees: number } {
  const m = mortgageState(g), auto = readSettings().autoPayMortgage && !autoMissed(g);
  return { owed: auto ? m.owed - m.fees : m.owed, auto, fees: auto ? 0 : m.fees };
}

/** Whether automatic payment has missed a payment now owed (so its late fees stand). */
export function autoMissed(g: GameState): boolean {
  const m = g.ship.mortgageMissed;
  return !!m && mortgageState(g).months > 0 && dayOf(m) >= dayOf(g.ship.mortgageDue);
}

/** A class A or B starport: where the bank can refinance, and where a flag or repossession bites. */
export function bankPort(w: World): boolean {
  return w.profile.starport === "A" || w.profile.starport === "B";
}

/** What services cost here for this ship: 10% more at an Imperial A or B starport while the bank has it flagged. */
export function surchargeAt(g: GameState, w: World): number {
  return mortgageState(g).flagged && bankPort(w) && /^Im/.test(w.allegiance) ? FLAG_SURCHARGE : 1;
}

/** Whether this port's shippers and post office will deal with the ship: not at Imperial A and B starports while it is flagged. */
export function contractsRefused(g: GameState, w: World): boolean {
  return surchargeAt(g, w) > 1;
}

/** What refinancing would come to now: the new payment, how many, and the charge. */
export function refinanceTerms(g: GameState): { charge: number; payment: number; paymentsLeft: number; total: number } {
  const m = mortgageState(g);
  const charge = Math.round(REFI_CHARGE * m.left);
  const left = m.left + m.fees + charge;
  const payment = Math.min(left, paymentOn(m.lent, (g.ship.mortgageRefi?.factor ?? 1) * REFI_PAYMENT) || left);
  return { charge, payment, paymentsLeft: payment > 0 ? Math.ceil(left / payment) : 0, total: m.total + m.fees + charge };
}

/** Why the bank won't refinance now, or null: only for a ship behind with her payments (the user's, 17 December 2026: it was open to anyone, for payments a quarter lower), and once a year (house rule; without it no payment need ever fall due). */
export function refinanceBlock(g: GameState): string | null {
  if (!mortgageState(g).months) return "The bank refinances only a ship that is behind with her payments";
  const last = g.ship.mortgageRefi?.last, again = last && addDays(last, REFI_AGAIN_DAYS);
  return again && dayOf(now(g).date) < dayOf(again) ? `Refinanced on ${last}: the bank won't do it again before ${again}` : null;
}

/** Days before the bank refinances a loan again. */
const REFI_AGAIN_DAYS = 365;

/** Refinance (at a bank port): arrears, fees and the charge rolled in, payments a quarter lower, the next four weeks on. */
export function refinance(g: GameState): GameState | string {
  const why = refinanceBlock(g);
  if (why) return why;
  const m = mortgageState(g);
  const t = refinanceTerms(g);
  const refi = g.ship.mortgageRefi ?? { factor: 1, extra: 0, times: 0 };
  const { mortgageMissed: _m, ...ship } = g.ship;
  return inTheClear({ ...g, ship: { ...ship,
    mortgageRefi: { factor: refi.factor * REFI_PAYMENT, extra: refi.extra + m.fees + t.charge, times: refi.times + 1, last: now(g).date },
    mortgageDue: addDays(now(g).date, MORTGAGE_DAYS),
    log: logged(g, `Refinanced the mortgage: ${cr(m.fees + t.charge)} added, payments now ${cr(t.payment)}.`) } });
}

/** Past the final demand: the crew are skipping on their debts (Core p153). */
export function skipping(g: GameState): boolean {
  // A laid-up ship carrying the mortgage can't be skipped with: the bank takes her where she lies (fleet.ts).
  if (loanParked(g.ship)) return false;
  const m = mortgageState(g);
  return m.demandDays !== undefined && m.demandDays < 0;
}

/**
 * Whether the bank's tracers find the ship in the system she jumps to (Core p153, Skipping on Debts): 2D + DMs, 8+.
 * DM-1 a parsec from where she skipped from or was last found; changes to the ship -1 to -6 (house values: renamed
 * -1, refitted -2, running dark -2); +1 per MCr10 of her value; +2 for a system visited more than once in three
 * months; how long overdue (the book's table reads "months" where weeks must be meant: under 4 weeks -4, 4 to 24
 * +4, 25 to 52 +2, longer +0); and the Law Level there, less 5. `from`: where she skipped from or was last found.
 */
export function huntCheck(g: GameState, from: World, to: World, parsecsTo: number, r2D: number): { found: boolean; text: string } {
  const m = mortgageState(g), skip = g.ship.skip;
  const weeks = Math.max(0, -m.days) / 7;
  const changes = -Math.min(6, (skip && skip.name !== SHIP.name ? 1 : 0) + (skip && (skip.refit ?? 0) !== (g.ship.refitValue ?? 0) ? 2 : 0) + (g.ship.dark ? 2 : 0));
  const since = dayOf(g.date) - 84, visits = (g.ship.arrivals ?? []).filter((a) => a.at === to.at && dayOf(a.date) >= since).length;
  const dms = [
    { label: `${parsecsTo} parsecs from ${from.name}`, dm: -parsecsTo },
    { label: "changes to the ship", dm: changes },
    { label: "her value", dm: Math.floor((m.price + (g.ship.refitValue ?? 0)) / 10_000_000) },
    { label: "visited more than once lately", dm: visits >= 2 ? 2 : 0 },
    { label: "how long overdue", dm: weeks < 4 ? -4 : weeks <= 24 ? 4 : weeks <= 52 ? 2 : 0 },
    { label: "Law Level less 5", dm: to.profile.law - 5 },
  ].filter((d) => d.dm !== 0);
  const total = r2D + totalDM(dms);
  return { found: total >= 8, text: `Skipping on debts: 2D ${r2D}${dms.map((d) => ` ${signed(d.dm)} ${d.label}`).join("")} = ${total} vs 8+` };
}

/**
 * Past the final demand, and berthed at a class A or B starport, or at any in a system the bank's tracers found her in: the ship is
 * impounded and sold. The bank takes what it is owed; anything over goes to the account. Null if it doesn't happen
 * here and now.
 */
export function repossessIfDue(g: GameState, w: World): GameState | null {
  if (g.ship.repossessed || g.ship.trip || g.ship.jump || loanParked(g.ship)) return null;
  const m = mortgageState(g);
  if (m.demandDays === undefined || m.demandDays >= 0 || (!bankPort(w) && g.ship.hunted?.at !== w.at)) return null;
  if (!atStarport(g.ship.loc)) return null;
  const sale = Math.round((m.price + (g.ship.refitValue ?? 0)) * REPO_SALE);
  const debt = m.principalLeft + m.fees;
  // What the ship shares paid of her never comes back as money: they stay with their owners.
  const shares = sharesIn(g), over = Math.max(0, sale - debt - shares.worth);
  return { ...g, ship: { ...g.ship, credits: g.ship.credits + over, books: booked(g.ship, "ships", over),
    repossessed: { date: g.date, where: w.name, sale, debt },
    log: logged(g, `The bank repossessed the ship at ${w.name}: sold for ${cr(sale)} against ${cr(debt)} owed${over ? `; ${cr(over)} came back` : ""}${shares.crew ? `. The crew keep their ${plural(shares.crew, "ship share")}` : ""}.`) } };
}

/** A new ship after a repossession: a fresh mortgage on it, the next payment four weeks on. */
export function freshMortgage(g: GameState): GameState {
  const { repossessed: _r, mortgageRefi: _f, mortgageMissed: _m, ...ship } = g.ship;
  return { ...g, ship: { ...ship, mortgageRepaid: 0, mortgageCleared: undefined, mortgageDue: addDays(g.date, MORTGAGE_DAYS) } };
}
