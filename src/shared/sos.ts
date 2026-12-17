/**
 * Stranded, and the SOS (the user's design, 14 December 2026). A ship that can't get herself anywhere (the manoeuvre
 * drive out, a jump drive fault nobody here can mend with no spares aboard, or no fuel to jump and nowhere in the
 * system to get any) can register with a transport company at the nearest class A starport. Registering takes 1D+3
 * days; then a ship ten times her size comes for her and carries her back to that port, at the usual times (a week a
 * jump and two days in each system, as a delivery crew: fleet.ts). The charge is as a delivery's: the big ship's crew
 * by the month, their life support and her fuel there and back, and the company's fee; the account pays it, or goes
 * into debt for it.
 *
 * Until she is aboard, her own plant keeps her alive. Its fuel gone, the power fails (house rule, the user's): no heat,
 * no air scrubbers, no medical bay, and everyone aboard takes 1D damage a day until the power is back. Low passengers
 * die as it fails (their berths go cold); the others die once the days add up to an ordinary person's STR, DEX and END
 * (21). The crew die as their own wounds take them, and stay aboard, dead, until they are replaced (crew.ts dead).
 */
import { booked } from "./books";
import { cr } from "./text";
import { type GameState } from "./game";
import { parsecs, type Universe, type World } from "./universe";
import { dayOf, addDays, PERIOD_DAYS } from "./calendar";
import { SHIP } from "./ship";
import { starportOf } from "./starport";
import { DAYS_A_JUMP } from "./fleet";
import { LIFE_SUPPORT, sparesFree, hullLost, driveOut } from "./upkeep";
import { jumpFuel } from "./route";
import { fuelAt } from "./refuel";
import { fuelLacks } from "./trade/contraband";
import { systemNow } from "./whereabouts";
import type { Location } from "./travel";
import { hashByChar } from "./seeded";
import { berthed } from "./gameclock";
import { logDate, loggedInOrder, loggedOn } from "./shiplog";
import { startLoc } from "./newgame";
import { hasShipyard, repairsAt } from "./services";

export interface Sos {
  /** The system she was stranded in. */
  from: string;
  /** The class A starport she is taken to, and where in its system she is left. */
  at: string;
  port: string;
  loc: Location;
  /** The ship that comes for her, and her tonnage. */
  rescuer: string;
  tons: number;
  jumps: number;
  cost: number;
  /** Sent; registered (the rescue sets out); alongside (she is taken aboard); at the port. */
  sent: string;
  ready: string;
  alongside: string;
  due: string;
  /** Taken aboard the rescue ship: her power and life support are the big ship's from then. */
  aboard?: boolean;
}

/** The power out (plant fuel gone): since when, the last day its damage was dealt, and the passengers' damage so far. */
export interface PowerOut { since: string; day: number; pax: number }

/** A rescue ship is ten times the size of the ship she carries. */
export const RESCUE_SIZE = 10;
/** A big transport's jump drive. */
const RESCUE_JUMP = 2;
/** Days in a system each way when the port is in this one (fleet.ts: two in each system). */
const IN_SYSTEM_DAYS = 2;
/** Refined fuel, Cr a ton, and the company's fee on the crew's wages and life support (as a delivery: fleet.ts). */
const FUEL_CR = 500, FEE = 0.5;
/** An ordinary person's STR, DEX and END together: a passenger's damage before they die without power. */
export const PAX_LIFE = 21;

const NAMES = ["Long Haul", "Steady Hand", "Second Chance", "Patient Mercy", "Heavy Lifter", "Sure Return", "Tow Line", "Good Shepherd", "Broad Shoulders", "Homeward"];

/** Why she is stranded, or null: never at a starport (its yard and fuel are there), in jump, or already rescued. */
export function strandedWhy(g: GameState, u: Universe, here: World): string | null {
  if (g.ship.jump || g.ship.sos || g.ship.court || (g.ship.combat && !g.ship.combat.outcome)) return null;
  const l = g.ship.loc;
  if (l.mode === "docked" || (l.mode === "landed" && !l.site)) return null;
  const still = driveOut(g);
  if (still) return still;
  // Exiled, this world's port is no use to us (playtest, 17 December 2026: stuck for good with a dead jump drive).
  const port = (g.ship.exiled ?? []).includes(here.at) ? "X" : starportOf(here.uwp, here.seed).cls;
  // Spares mend a damaged drive, never a destroyed one: only a shipyard replaces that (year-long naval run, 15 December
  // 2026: 0.2 t of spares aboard hid the SOS from a ship with her jump drive destroyed).
  const jd = (g.ship.faults ?? []).filter((f) => f.kind === "jdrive");
  if (jd.some((f) => f.destroyed) && !hasShipyard(port))
    return "The jump drive is destroyed, and there is no shipyard in this system we can use to replace it";
  if (jd.length && sparesFree(g) <= 0 && repairsAt(port) !== "full")
    return "The jump drive is damaged, with no spare parts aboard and no starport in this system able to repair it";
  if (hullLost(g) >= SHIP.hullPoints && sparesFree(g) <= 0 && !repairsAt(port)) return "No hull points left to jump with, no spare parts aboard, and no starport in this system to repair her";
  // Anywhere in the system, not only its main world (playtest, 16 December 2026: "stranded" beside a moon's sea).
  if (g.ship.fuel < jumpFuel(1)) {
    const { system, bodies } = systemNow(g, u), lacks = fuelLacks(g, here);
    if (!bodies.some((b) => fuelAt(b, system, lacks).length)) return "Too little fuel to jump, and nowhere in this system to get more";
  }
  return null;
}

let nearMemo: { from: string; count: number; near: { w: World; dist: number } | null } | null = null;
/** The nearest class A starport (this one, if it has one) that hasn't exiled us. */
export function nearestPortA(g: GameState, u: Universe, here: World): { w: World; dist: number } | null {
  const exiled = g.ship.exiled ?? [], from = [here.at, ...exiled].join(" ");
  if (nearMemo && nearMemo.from === from && nearMemo.count === u.worlds.length) return nearMemo.near;
  let near: { w: World; dist: number } | null = null;
  for (const w of u.worlds) {
    if (starportOf(w.uwp, w.seed).cls !== "A" || exiled.includes(w.at)) continue;
    const dist = parsecs(here, w);
    if (!near || dist < near.dist) near = { w, dist };
  }
  nearMemo = { from, count: u.worlds.length, near };
  return near;
}

export interface SosTerms {
  why: string | null;
  port: World | null;
  dist: number;
  jumps: number;
  /** Days each way, once registered. */
  leg: number;
  tons: number;
  crew: number;
  wages: number;
  lifeSupport: number;
  fuel: number;
  fee: number;
  cost: number;
}

/** What a rescue would take from here. */
export function sosTerms(g: GameState, u: Universe, here: World): SosTerms {
  const near = nearestPortA(g, u, here);
  const tons = SHIP.tons * RESCUE_SIZE;
  if (!near) return { why: "There is no class A starport in the charts to send to.", port: null, dist: 0, jumps: 0, leg: 0, tons, crew: 0, wages: 0, lifeSupport: 0, fuel: 0, fee: 0, cost: 0 };
  const jumps = Math.ceil(near.dist / RESCUE_JUMP), leg = jumps ? jumps * DAYS_A_JUMP : IN_SYSTEM_DAYS;
  // Her crew (High Guard, roughly): three pilots (one her captain), an astrogator, and an engineer to each 35 t of
  // drives and plant (about 13.5% of her tonnage for Jump-2 and Thrust 1).
  const engineers = Math.max(1, Math.ceil((tons * 0.135) / 35)), crew = 3 + 1 + engineers;
  const months = Math.max(1, (2 * leg) / PERIOD_DAYS);
  const wages = Math.round((3 * 6_000 + 5_000 + engineers * 4_000) * months);
  const lifeSupport = Math.round(crew * LIFE_SUPPORT * months);
  // There and back: a tenth of her tonnage a parsec.
  const fuel = Math.round(2 * near.dist * 0.1 * tons * FUEL_CR);
  const fee = Math.round((wages + lifeSupport) * FEE);
  return { why: null, port: near.w, dist: near.dist, jumps, leg, tons, crew, wages, lifeSupport, fuel, fee, cost: wages + lifeSupport + fuel + fee };
}


/** Send the SOS: registered with the company in 1D+3 days (`d6`), charged now (into debt if need be). */
export function sendSos(g: GameState, u: Universe, here: World, d6: () => number): { g: GameState; lines: string[] } | string {
  const t = sosTerms(g, u, here);
  if (t.why || !t.port) return t.why ?? "No port to send to.";
  const reg = d6() + 3, ready = addDays(g.date, reg), alongside = addDays(ready, t.leg), due = addDays(alongside, t.leg);
  const rescuer = NAMES[hashByChar(`${g.ship.crewSeed}|${g.date}|${here.at}|rescue`) % NAMES.length]!;
  const sos: Sos = { from: here.at, at: t.port.at, port: t.port.name, loc: startLoc(t.port), rescuer, tons: t.tons, jumps: t.jumps, cost: t.cost, sent: g.date, ready, alongside, due };
  const credits = g.ship.credits - t.cost;
  const lines = [
    `SOS sent: registering with the ${t.port.name} transport company takes ${reg} days (until ${ready}). Then the ${rescuer} (${t.tons.toLocaleString()} t) comes for us${t.jumps ? ` in ${t.jumps} jump${t.jumps === 1 ? "" : "s"}` : ""}, alongside on ${alongside}, and carries us to ${t.port.name}, due ${due}. ${cr(t.cost)}${credits < 0 ? `: the account is ${cr(-credits)} in debt` : ""}.`,
  ];
  return { g: { ...g, ship: { ...g.ship, credits, books: booked(g.ship, "yard", -t.cost), sos, log: loggedInOrder(g, ...lines) } }, lines };
}

/**
 * The rescue as the days pass: closed if she has left the system by herself; taken aboard once the rescue ship is
 * alongside (not in a fight); at the port on the day due. `date` is the clock as it runs (gameclock.ts now: a fast-forward
 * moves it before the state's own date settles). Returns the state and lines for the HUD, or null.
 */
export function sosTick(g: GameState, u: Universe, date = logDate(g)): { g: GameState; lines: string[]; arrived?: boolean } | null {
  const s = g.ship.sos;
  if (!s || g.ship.jump) return null;
  const today = dayOf(date);
  if (!s.aboard && g.at !== s.from) {
    const { sos: _s, ...ship } = g.ship;
    const line = `The ${s.rescuer} came for us at ${u.byHex.get(s.from)?.name ?? s.from} and found us gone: the SOS is closed, its ${cr(s.cost)} not refunded.`;
    return { g: { ...g, ship: { ...ship, log: loggedOn(g, date, line) } }, lines: [line] };
  }
  if (!s.aboard && today >= dayOf(s.alongside)) {
    if (g.ship.combat && !g.ship.combat.outcome) return null;
    const { trip: _t, target: _tg, chase: _c, ...ship } = g.ship;
    const line = `The ${s.rescuer} (${s.tons.toLocaleString()} t) has come alongside and taken us aboard: her power and life support keep us now, until ${s.port} on ${s.due}.`;
    return { g: { ...g, ship: { ...ship, sos: { ...s, aboard: true }, log: loggedOn(g, s.alongside, line) } }, lines: [line] };
  }
  if (s.aboard && today >= dayOf(s.due)) {
    // Its police read the watch lists as for any arrival (contraband.ts lawArrives). The power out ends at the port (tick.ts rescueTick: its line, and healing from that day).
    const { sos: _s, trip: _t, target: _tg, chase: _c, ...ship } = g.ship;
    const line = `The ${s.rescuer} has brought us to ${s.port}, and set us down in its care.`;
    const arrivals = [{ at: s.at, date: g.date }, ...(ship.arrivals ?? [])].slice(0, 40);
    return { g: { ...g, at: s.at, ship: { ...ship, loc: s.loc, arrivals, lawDue: true, log: loggedOn(g, s.due, line) } }, lines: [line], arrived: true };
  }
  return null;
}

/** Hours the plant's fuel lasts where she is (Infinity berthed, or with a plant that burns none). */
export function plantHoursLeft(g: GameState): number {
  if (berthed(g) || SHIP.plantFuelPerHour <= 0) return Infinity;
  return Math.max(0, g.ship.fuel) / SHIP.plantFuelPerHour;
}

/** The rescue's state for the HUD: one line, and a warning if the plant's fuel runs out before the rescue ship comes. */
export function sosHud(g: GameState): { line: string; warn: string | null } | null {
  const s = g.ship.sos;
  if (!s) return null;
  const today = dayOf(g.date), days = (d: string) => { const n = dayOf(d) - today; return n <= 0 ? "today" : `in ${n} day${n === 1 ? "" : "s"}`; };
  const line = s.aboard ? `Aboard the ${s.rescuer} · at ${s.port} on ${s.due}, ${days(s.due)}`
    : today < dayOf(s.ready) ? `SOS · registering with the ${s.port} transport company until ${s.ready}; the ${s.rescuer} alongside on ${s.alongside}, ${days(s.alongside)}`
    : `SOS · the ${s.rescuer} is on her way: alongside on ${s.alongside}, ${days(s.alongside)}`;
  let warn: string | null = null;
  if (!s.aboard && !g.ship.powerOut) {
    const left = plantHoursLeft(g), need = (dayOf(s.alongside) - today) * 24 - g.hour;
    if (left < need) warn = `The plant's fuel runs out in ${hoursText(left)}, before the ${s.rescuer} comes: then the power fails, and everyone aboard takes 1D damage a day until she does.`;
  }
  return { line, warn };
}

const hoursText = (h: number) => (h < 48 ? `${Math.max(0, Math.round(h))} hours` : `${Math.floor(h / 24)} days`);
