/**
 * Paying the crew. Salaries fall due every four weeks (the rules' "month" for
 * a ship's running costs), counted from the day the game began. Unpaid months
 * add up until someone pays them, from Admin or the bridge HUD;
 * with the auto-pay setting on, they are paid as they fall due if the account
 * can cover them.
 *
 * Kept apart from crew.ts so the bridge can read the payroll without loading
 * Char-Gen.
 */
import { booked } from "./game";
import { LOG_CAP } from "./logarchive";
import { now, writeGame, type GameState } from "./game";
import { addDays, PERIOD_DAYS, dayOf, periodsDue } from "./calendar";
import { readSettings } from "./settings";

/** Days between pay days. */
export const PAY_DAYS = PERIOD_DAYS;

/** Where the crew are kept (crew.ts writes it). */
export const CREW_KEY = "traveller1.crew.v3";

/** The crew's salaries a month, Cr, from the stored crew; 0 if none are stored for this game. */
export function readPayroll(seed: number): number {
  try {
    const raw = localStorage.getItem(CREW_KEY);
    if (!raw) return 0;
    // Parsed again only when the crew have changed: a big ship's crew is megabytes of records (800 aboard an Azhanti
    // High Lightning, 3.5 MB), and parsing it at every turn made Broker and Admin take seconds to open.
    if (payrollKept?.raw !== raw) {
      const held = JSON.parse(raw) as { seed: number; crew: { salary: number }[] };
      payrollKept = { raw, seed: held.seed, total: held.crew.reduce((s, m) => s + (m.salary || 0), 0) };
    }
    return payrollKept.seed === seed ? payrollKept.total : 0;
  } catch {
    return 0;
  }
}
/** The last crew record readPayroll parsed, and its payroll. */
let payrollKept: { raw: string; seed: number; total: number } | null = null;

export interface PayState {
  /** How many pay days have passed unpaid. */
  months: number;
  /** What is owed now, Cr. */
  owed: number;
  /** The earliest unpaid pay day (if any are owed), else the next one. */
  due: string;
  /** Days until the next pay day (negative: days overdue). */
  days: number;
  /** The ship's account can cover what is owed. */
  canPay: boolean;
}

/**
 * The unpaid pay days already counted (ship.payArrears) and what they came to, at the payroll on the day each fell
 * due: so crew who leave don't take their part of the arrears with them, and a new hire isn't billed for months
 * before they joined. Only while it counts from today's first unpaid pay day; else none (an older save, or paid since).
 */
function tallied(g: GameState, months: number): { months: number; cr: number } {
  const a = g.ship.payArrears;
  return a && a.due === g.ship.payDue && a.months <= months ? a : { months: 0, cr: 0 };
}

/** Where the crew's pay stands, as of now (part-way through a trip or jump, the clock has moved on). */
export function payState(g0: GameState, payroll: number): PayState {
  const g = now(g0);
  const due = g.ship.payDue;
  const days = dayOf(due) - dayOf(g.date), months = periodsDue(due, g.date);
  // Pay days not yet counted are billed at today's payroll.
  const t = tallied(g, months);
  const owed = t.cr + (months - t.months) * payroll;
  // Nothing owed (nobody on pay: all dead, crew.ts dead) passes the pay day at once, or new hires would start months unpaid.
  return { months, owed, due, days, canPay: owed > 0 ? g.ship.credits >= owed : months > 0 };
}

/**
 * Count the pay days passed unpaid since the last count at today's payroll, so they stay at what was owed then
 * whoever comes or goes later. Null if there are none new.
 */
export function tallyPay(g: GameState, payroll: number): GameState | null {
  const p = payState(g, payroll);
  if (p.months <= tallied(g, p.months).months) return null;
  return { ...g, ship: { ...g.ship, payArrears: { due: g.ship.payDue, months: p.months, cr: p.owed } } };
}

/**
 * What each of the crew puts by from their pay (house rule, the user's, 12 December 2026): a fifth of their salary,
 * added to their mustering-out cash (CrewMember benefits.cash) each pay day they are paid for. It comes out of the
 * salary, not on top: the ship's account pays the salaries as before.
 */
export const PUT_BY = 1 / 5;

/** What a member puts by on one pay day. */
const putByOf = (salary: number): number => Math.round((salary || 0) * PUT_BY);

/**
 * Add to each crew member's mustering-out cash what they put by on the pay days given, those on or after the day they
 * came aboard (CrewMember joined; undated, all of them) and after the last already counted for them (putBy: a payment
 * made twice from the same state, as the clock's ticks can, counts once). Straight on the stored record, as
 * readPayroll reads it, so the bridge can pay without loading Char-Gen; a window holding the crew reads them again
 * (the terminal's crewPaid). Returns the credits put by in all, and the crew with them in, for the game's own write
 * (writeGame); null if nothing was put by.
 */
export function putByPay(seed: number, payDays: readonly string[]): { kept: number; crew: readonly unknown[] } | null {
  try {
    const raw = localStorage.getItem(CREW_KEY);
    if (!raw || !payDays.length) return null;
    const held = JSON.parse(raw) as { seed: number; crew: { salary: number; joined?: string; putBy?: string; benefits?: { cash?: number } }[] };
    if (held.seed !== seed) return null;
    const days = payDays.map((date) => ({ date, day: dayOf(date) }));
    let total = 0;
    for (const m of held.crew) {
      const from = m.joined ? dayOf(m.joined) : -Infinity, after = m.putBy ? dayOf(m.putBy) : -Infinity;
      const counted = days.filter((d) => d.day >= from && d.day > after);
      const cr = putByOf(m.salary) * counted.length;
      if (cr <= 0) continue;
      m.benefits = { ...(m.benefits ?? {}), cash: (m.benefits?.cash ?? 0) + cr };
      m.putBy = counted.reduce((a, b) => (b.day > a.day ? b : a)).date;
      total += cr;
    }
    return total ? { kept: total, crew: held.crew } : null;
  } catch {
    return null;
  }
}

/** The pay days paid before `payDue` (the next unpaid one), each four weeks back from it, the latest first, back to `since`. */
export function paidPayDays(payDue: string, since: string): string[] {
  const out: string[] = [];
  const first = dayOf(since);
  for (let d = addDays(payDue, -PAY_DAYS); dayOf(d) >= first && out.length < 10_000; d = addDays(d, -PAY_DAYS)) out.push(d);
  return out;
}

/**
 * Pay everything owed: the credits go out, the next pay day moves on, and the log says so. Returns false if it could not.
 * `took` is given the crew with what they put by, before anything hears of the write: a window holding the crew takes them.
 */
export function payCrew(g: GameState, payroll: number, auto = false, took?: (crew: readonly unknown[]) => void): boolean {
  const p = payState(g, payroll);
  if (!p.canPay) return false;
  const days = Array.from({ length: p.months }, (_, i) => addDays(g.ship.payDue, i * PAY_DAYS));
  const by = putByPay(g.ship.crewSeed, days), kept = by?.kept ?? 0;
  const line = `${g.date} Paid the crew${auto ? " automatically" : ""}: Cr${p.owed.toLocaleString()} in salaries${p.months > 1 ? ` for ${p.months} months` : ""}${kept ? `, Cr${kept.toLocaleString()} of it put by in their mustering-out cash` : ""}.`;
  if (by) took?.(by.crew);
  writeGame({ ...g, ship: { ...g.ship, credits: g.ship.credits - p.owed, books: booked(g.ship, "wages", -p.owed), payDue: addDays(g.ship.payDue, p.months * PAY_DAYS), payArrears: undefined,
    log: [line, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } }, by?.crew);
  return true;
}

/**
 * With the auto-pay setting on, pay what is owed (if the account can). Called as the clock runs (the terminal's
 * header), so a pay day left unpaid is counted here as it passes, at the payroll then (tallyPay).
 */
export function autoPay(g: GameState, payroll: number, took?: (crew: readonly unknown[]) => void): boolean {
  if (readSettings().autoPaySalaries && payCrew(g, payroll, true, took)) return true;
  const t = tallyPay(g, payroll);
  if (t) writeGame(t);
  return false;
}

/**
 * Unpaid crew (house rule): with a month's pay owed they are unhappy, DM-1 on
 * every check they make for the ship; with two or more, DM-2, and each one may
 * walk off at the next starport (crewLeaves).
 */
export function moraleDM(g: GameState): number {
  // The months owed come from the pay day alone; the payroll (the crew's records) isn't needed.
  return -Math.min(2, payState(g, 0).months);
}

/** Two or more months owed: on arriving at a starport each crew member leaves on 2D + months owed of 12+. */
export function crewLeaves(roll2d: number, months: number): boolean {
  return months >= 2 && roll2d + months >= 12;
}

/** "Pay due: Cr12,000" or "Pay due: Cr24,000 (2 months)" */
export function owedText(p: PayState): string {
  return `Cr${p.owed.toLocaleString()}${p.months > 1 ? ` (${p.months} months)` : ""}`;
}
