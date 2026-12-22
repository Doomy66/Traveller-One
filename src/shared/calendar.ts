/**
 * The calendar: Imperial dates ("045-1105", 365 days to a year) as day numbers and game hours, and the four-week period
 * that bills, markets and offers go by.
 */
import { dayFromEpoch, dateOrEpoch, parseImperialDate, DAYS_IN_YEAR, formatImperialDate } from "@planethex/traveller";

/** Days since the PlanetHex epoch for an imperial date string. */
export function dayOf(date: string): number {
  return dayFromEpoch(dateOrEpoch(date));
}

/** The game clock in hours, as Background counts it. */
export const clockHours = (g: { date: string; hour: number }): number => dayOf(g.date) * 24 + g.hour;

/** The date some days later. */
export function addDays(date: string, days: number): string {
  if (!Number.isFinite(days)) { console.error("[clock] addDays() by", days); days = 0; }
  const d = parseImperialDate(date) ?? { day: 1, year: 1105 };
  let day = d.day + days, year = d.year;
  while (day > DAYS_IN_YEAR) { day -= DAYS_IN_YEAR; year++; }
  // Back before the year began (a mission's past: when a ship was lost, a pirate's attacks): the year before.
  while (day < 1) { day += DAYS_IN_YEAR; year--; }
  return formatImperialDate({ day, year });
}

/** The date some days on from the game's own date and hour. */
export const dateAfter = (g: { date: string; hour: number }, days: number): string => addDays(g.date, Math.floor(g.hour / 24 + days));

/** The date and hour of an hour from the epoch, counted from a date the game has now. */
export function dateAtHour(g: { date: string }, h: number): { date: string; hour: number } {
  const day = Math.floor(h / 24);
  return { date: addDays(g.date, day - dayOf(g.date)), hour: h - day * 24 };
}

/** "14:30", for a time in whole minutes. */
export const hhmm = (mins: number): string => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/** The four-week period that pay, maintenance, the mortgage, a port's market and its offers go by. */
export const PERIOD_DAYS = 28;

/** The four-week period a date falls in: markets and freight change each period. */
export const periodOf = (date: string): number => Math.floor(dayOf(date) / PERIOD_DAYS);

/** The last day of a period (periodOf), counted from a date. */
export const periodEnd = (date: string, period: number): string => addDays(date, (period + 1) * PERIOD_DAYS - 1 - dayOf(date));

/** How many four-week payments have fallen due by `today`: none before `due`, one on the day, and one more each period after. */
export function periodsDue(due: string, today: string): number {
  const days = dayOf(due) - dayOf(today);
  return days > 0 ? 0 : Math.floor(-days / PERIOD_DAYS) + 1;
}
