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
import { parseImperialDate, dayFromEpoch } from "@planethex/traveller";
import { addDays, now, writeGame, type GameState } from "./game";
import { readSettings } from "./settings";

/** Days between pay days. */
export const PAY_DAYS = 28;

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

function dayNumber(date: string): number {
  const d = parseImperialDate(date);
  return d ? dayFromEpoch(d) : 0;
}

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
  const days = dayNumber(due) - dayNumber(g.date);
  const months = days > 0 ? 0 : Math.floor(-days / PAY_DAYS) + 1;
  // Pay days not yet counted are billed at today's payroll.
  const t = tallied(g, months);
  const owed = t.cr + (months - t.months) * payroll;
  return { months, owed, due, days, canPay: owed > 0 && g.ship.credits >= owed };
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

/** Pay everything owed: the credits go out, the next pay day moves on, and the log says so. Returns false if it could not. */
export function payCrew(g: GameState, payroll: number, auto = false): boolean {
  const p = payState(g, payroll);
  if (!p.canPay) return false;
  const line = `${g.date} Paid the crew${auto ? " automatically" : ""}: Cr${p.owed.toLocaleString()} in salaries${p.months > 1 ? ` for ${p.months} months` : ""}.`;
  writeGame({ ...g, ship: { ...g.ship, credits: g.ship.credits - p.owed, payDue: addDays(g.ship.payDue, p.months * PAY_DAYS), payArrears: undefined,
    log: [line, ...(g.ship.log ?? [])].slice(0, 500) } });
  return true;
}

/**
 * With the auto-pay setting on, pay what is owed (if the account can). Called as the clock runs (the terminal's
 * header), so a pay day left unpaid is counted here as it passes, at the payroll then (tallyPay).
 */
export function autoPay(g: GameState, payroll: number): boolean {
  if (readSettings().autoPaySalaries && payCrew(g, payroll, true)) return true;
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
