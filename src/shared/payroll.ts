/**
 * Paying the crew. Salaries fall due every four weeks (the rules' "month" for
 * a ship's running costs), counted from the day the game began. Unpaid months
 * add up until someone pays them, from Admin or the bridge HUD;
 * with the auto-pay setting on, they are paid as they fall due if the account
 * can cover them.
 *
 * Kept apart from crew.ts so the bridge can pay them without loading Char-Gen.
 */
import { cr } from "./text";
import { type CrewMember } from "./crew";
import { type GameState } from "./game";
import { addDays, PERIOD_DAYS, dayOf, periodsDue } from "./calendar";
import { readSettings } from "./settings";
import { asOf, now } from "./gameclock";
import { logged, loggedDue } from "./shiplog";
import { booked, cantAfford } from "./books";

/** Days between pay days. */
export const PAY_DAYS = PERIOD_DAYS;

/** The crew's salaries a month, Cr. */
export const payrollOf = (crew: readonly CrewMember[]): number => crew.reduce((s, m) => s + (m.salary || 0), 0);

/**
 * The part of a month's pay a member has earned by a pay day, 0 to 1: the days aboard since they joined, up to the four
 * weeks (the user's, 16 December 2026: one hired on pay day took the whole month). Undated, all of it.
 */
const earnedPart = (m: CrewMember, payDay: number): number => (m.joined ? Math.max(0, Math.min(PAY_DAYS, payDay - dayOf(m.joined))) / PAY_DAYS : 1);

/** What falls due on the pay days from `from` (its day number), `n` of them. */
const dueOn = (crew: readonly CrewMember[], from: number, n: number): number =>
  Array.from({ length: n }, (_, i) => crew.reduce((s, m) => s + Math.round((m.salary || 0) * earnedPart(m, from + i * PAY_DAYS)), 0)).reduce((a, b) => a + b, 0);

/** What these of the crew were counted for in the arrears (tallyPay): their part, if they go without it. */
export const tallyOf = (who: readonly CrewMember[], a: { due: string; months: number }): number => dueOn(who, dayOf(a.due), a.months);

/** Anybody taken on is taken on for three months at least (the user's, 27 December 2026), of four weeks each, as pay is counted. */
export const CONTRACT_DAYS = 3 * PAY_DAYS;
export const contractFrom = (date: string): string => addDays(date, CONTRACT_DAYS);
/**
 * What it costs to let somebody go before their three months are up: their pay to the end of it, with the days since the
 * last pay day, so that nobody comes cheaper by going the day before one. 0 once it is up, for the dead, and for anyone without one.
 */
export function contractPay(g0: GameState, m: CrewMember): number {
  const g = now(g0);
  if (!m.contract || m.dead || dayOf(m.contract) <= dayOf(g.date)) return 0;
  const lastPay = dayOf(g.ship.payDue) + (periodsDue(g.ship.payDue, g.date) - 1) * PAY_DAYS;
  return Math.round(((m.salary || 0) * (dayOf(m.contract) - Math.max(lastPay, m.joined ? dayOf(m.joined) : lastPay))) / PAY_DAYS);
}
/** The same paid, as they go. */
export function contractPaid(g: GameState, m: CrewMember): GameState {
  const due = contractPay(g, m);
  return due ? { ...g, ship: { ...g.ship, credits: g.ship.credits - due, books: booked(g.ship, "wages", -due), log: logged(g, `Paid ${m.name} ${cr(due)}, their pay to the end of their three months on ${m.contract}.`) } } : g;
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
  /** What the next pay day comes to with nothing owed, Cr: those new aboard only for their days (earnedPart). */
  next: number;
  /** The ship's account can cover what is owed. */
  canPay: boolean;
}

/**
 * The unpaid pay days already counted (ship.payArrears) and what they came to, for the crew aboard on the day each fell
 * due: so crew who leave don't take their part of the arrears with them, and a new hire isn't billed for months
 * before they joined. Only while it counts from today's first unpaid pay day; else none (an older save, or paid since).
 */
function tallied(g: GameState, months: number): { months: number; cr: number } {
  const a = g.ship.payArrears;
  return a && a.due === g.ship.payDue && a.months <= months ? a : { months: 0, cr: 0 };
}

/** Where the crew's pay stands, as of now (part-way through a trip or jump, the clock has moved on). */
export function payState(g0: GameState, crew: readonly CrewMember[]): PayState {
  const g = now(g0);
  const due = g.ship.payDue;
  const days = dayOf(due) - dayOf(g.date), months = periodsDue(due, g.date);
  // Pay days not yet counted are billed for today's crew.
  const t = tallied(g, months);
  const owed = t.cr + dueOn(crew, dayOf(due) + t.months * PAY_DAYS, months - t.months);
  // Nothing owed (nobody on pay, all dead, or all hired that day) passes the pay day at once, or new hires would start months unpaid.
  return { months, owed, due, days, next: months ? 0 : dueOn(crew, dayOf(due), 1), canPay: owed > 0 ? g.ship.credits >= owed : months > 0 };
}

/**
 * Count the pay days passed unpaid since the last count for today's crew, so they stay at what was owed then
 * whoever comes or goes later. Null if there are none new.
 */
export function tallyPay(g: GameState, crew: readonly CrewMember[]): GameState | null {
  const p = payState(g, crew);
  if (p.months <= tallied(g, p.months).months) return null;
  const log = g.ship.credits < p.owed ? logged(g, `The crew went unpaid: ${cr(p.owed)} due, and the account has ${cr(g.ship.credits)}.`) : g.ship.log;
  return { ...g, ship: { ...g.ship, payArrears: { due: g.ship.payDue, months: p.months, cr: p.owed }, log } };
}

/**
 * What each of the crew puts by from their pay (house rule, the user's, 12 December 2026): a fifth of their salary,
 * added to their mustering-out cash (CrewMember benefits.cash) each pay day they are paid for. It comes out of the
 * salary, not on top: the ship's account pays the salaries as before.
 */
export const PUT_BY = 1 / 5;

/** What a member puts by on one pay day (its day number), out of what they had earned by it. */
const putByOf = (m: CrewMember, payDay: number): number => Math.round((m.salary || 0) * earnedPart(m, payDay) * PUT_BY);

/**
 * Each crew member's mustering-out cash with what they put by on the pay days given, those on or after the day they
 * came aboard (CrewMember joined; undated, all of them) and after the last already counted for them (putBy: a payment
 * made twice from the same state, as the clock's ticks can, counts once). The credits put by in all, and the crew with
 * them in; null if nothing was put by.
 */
export function putByPay(crew: readonly CrewMember[], payDays: readonly string[]): { kept: number; crew: CrewMember[] } | null {
  const days = payDays.map((date) => ({ date, day: dayOf(date) }));
  let total = 0;
  const after = crew.map((m) => {
    const from = m.joined ? dayOf(m.joined) : -Infinity, last = m.putBy ? dayOf(m.putBy) : -Infinity;
    const counted = days.filter((d) => d.day >= from && d.day > last);
    const cr = counted.reduce((s, d) => s + putByOf(m, d.day), 0);
    if (cr <= 0) return m;
    total += cr;
    return { ...m, benefits: { ...m.benefits, cash: (m.benefits?.cash ?? 0) + cr }, putBy: counted.reduce((a, b) => (b.day > a.day ? b : a)).date } as CrewMember;
  });
  return total ? { kept: total, crew: after } : null;
}

/** The pay days paid before `payDue` (the next unpaid one), each four weeks back from it, the latest first, back to `since`. */
export function paidPayDays(payDue: string, since: string): string[] {
  const out: string[] = [];
  const first = dayOf(since);
  // Signing on is no pay day: the day they came aboard itself doesn't count.
  for (let d = addDays(payDue, -PAY_DAYS); dayOf(d) > first && out.length < 10_000; d = addDays(d, -PAY_DAYS)) out.push(d);
  return out;
}

/** The game, and the crew where they changed with it. */
export interface Paid { g: GameState; crew?: CrewMember[] }

/**
 * Pay everything owed: the credits go out, the next pay day moves on, each of the crew puts some by, and the log says
 * so. A string: why it can't be paid. `auto`: a month at a time, each on its own pay day (playtest, 17 December 2026: two
 * months in prison were both dated the first).
 */
export function payCrew(g: GameState, crew: readonly CrewMember[], auto = false): Paid | string {
  const each = auto && !g.ship.payArrears && payState(g, crew).months > 0, p = payState(each ? asOf(g, g.ship.payDue) : g, crew);
  if (!p.canPay) return cantAfford(g, p.owed) ?? "No pay is due.";
  // Nothing to pay (nobody alive, or all hired that day): the pay day passes without a word.
  if (!p.owed) return { g: { ...g, ship: { ...g.ship, payDue: addDays(g.ship.payDue, p.months * PAY_DAYS), payArrears: undefined } } };
  const days = Array.from({ length: p.months }, (_, i) => addDays(g.ship.payDue, i * PAY_DAYS));
  const by = putByPay(crew, days);
  const line = `Paid the crew${auto ? " automatically" : ""}: ${cr(p.owed)} in salaries${p.months > 1 ? ` for ${p.months} months` : ""}${by ? `, ${cr(by.kept)} of it put by in their mustering-out cash` : ""}.`;
  return { ...(by ? { crew: by.crew } : {}), g: { ...g, ship: { ...g.ship, credits: g.ship.credits - p.owed, books: booked(g.ship, "wages", -p.owed, undefined, each ? g.ship.payDue : undefined),
    payDue: addDays(g.ship.payDue, p.months * PAY_DAYS), payArrears: undefined, log: each ? loggedDue(g, g.ship.payDue, line) : logged(g, line) } } };
}

/**
 * A pay day come: with the auto-pay setting on, what is owed is paid (if the account can); else it is counted as it
 * passes, for the crew then (tallyPay). Null if there is nothing new.
 */
export function payDay(g: GameState, crew: readonly CrewMember[]): Paid | null {
  const paid = readSettings().autoPaySalaries ? payCrew(g, crew, true) : "";
  if (typeof paid !== "string") return paid;
  const t = tallyPay(g, crew);
  return t && { g: t };
}

/**
 * Unpaid crew (house rule): with a month's pay owed they are unhappy, DM-1 on
 * every check they make for the ship; with two or more, DM-2, and each one may
 * walk off at the next starport (crewLeaves).
 */
export function moraleDM(g: GameState): number {
  // The months owed come from the pay day alone; the crew's records aren't needed.
  return -Math.min(2, payState(g, []).months);
}

/** Two or more months owed: on arriving at a starport each crew member leaves on 2D + months owed of 12+. */
export function crewLeaves(roll2d: number, months: number): boolean {
  return months >= 2 && roll2d + months >= 12;
}

/** "Pay due: Cr12,000" or "Pay due: Cr24,000 (2 months)" */
export function owedText(p: PayState): string {
  return `${cr(p.owed)}${p.months > 1 ? ` (${p.months} months)` : ""}`;
}
