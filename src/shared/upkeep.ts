/**
 * Keeping the ship running, by the Mongoose 2022 rules (CRB pp154, 159).
 *
 * - Maintenance costs the design's figure (0.1% of its price a year, a
 *   twelfth of it) every four-week Maintenance Period, falling due like the
 *   salaries, with the life support (Cr1,000 a stateroom and Cr1,000 a crew
 *   member, CRB p154) in the same bill.
 *   Unpaid periods add up.
 * - With maintenance skipped, every later period rolls 2D + the periods
 *   skipped; on 8+ something breaks (the Poor Maintenance table). Once a year
 *   the maintenance should be done at a shipyard (a class A or B starport);
 *   each period the annual overhaul is overdue counts as one skipped.
 * - A fault is repaired with an Engineer (or Mechanic) check, 1D hours, and
 *   spare parts by its Effect (Cr100,000 a ton, carried in the hold). Lost hull
 *   points take a Routine (6+) Mechanic check each and spares by its Effect.
 *
 * Rolls are seeded by the game and the period, so reloading changes nothing.
 */
import { livingCrew } from "./crewstore";
import { signed, cr, partyText, plural } from "./text";
import { LOG_CAP } from "./logarchive";
import { type GameState } from "./game";
import { runningSoftware } from "./software";
import { seededRandom } from "@chargen/engine/dice";
import { type Universe } from "./universe";
import { dayOf, addDays, periodsDue, PERIOD_DAYS } from "./calendar";
import { SHIP, type Ship } from "./ship";
import { rolesOf, type CrewMember } from "./crew";
import { bestHand, chance as odds, handDMs, skillCheck, type DM, type Hand, type Way, totalDM } from "./skills";
import { readSettings } from "./settings";
import { spanD, hoursText } from "./rules";
import { moraleDM } from "./payroll";
import { servicesHere } from "./services";
import { hereOf } from "./whereabouts";
import { rollFor } from "./rolling";
import { hashOf, dice } from "./seeded";
import { tenths } from "./trade/cargo";
import { withHud } from "./hudlines";
import { doing, addTask, addYardTask, busyHours, courtFirst } from "./tasks";
import { asOf, now, powerOn } from "./gameclock";
import { logDate, logged, loggedDue } from "./shiplog";
import { booked, cantAfford } from "./books";
import { honouredHere, honourText, paidText } from "./honoured";


/** A period's maintenance: the design's, halved or doubled by an older ship's quirks. */
export function maintenanceCost(g: GameState): number {
  return maintenanceOf(SHIP, g.ship.quirks);
}
/** A period's maintenance for a design with these quirks (a laid-up ship's, fleet.ts, as well as the one flown). */
export function maintenanceOf(ship: Pick<Ship, "maintenance">, quirks: readonly string[] = []): number {
  return Math.round(ship.maintenance * (quirks.includes("wellMaintained") ? 0.5 : 1) * (quirks.includes("doubleMaint") ? 2 : 1));
}
/** Life support and supplies, Cr a Maintenance Period (CRB p154): each stateroom, and each person aboard not in a low berth. */
export const LIFE_SUPPORT = 1_000;

/**
 * A period's life support for the ship and crew: Cr1,000 for each stateroom and
 * each brig (High Guard p52), whether used or not, and Cr1,000 for each of the crew. Passengers' life
 * support is taken when they board (trade/passengers.ts).
 */
export function lifeSupportCost(g: GameState): number {
  return (SHIP.staterooms + SHIP.brigs + livingCrew(g.ship.crewSeed).length) * LIFE_SUPPORT;
}

/** What falls due each period with the maintenance: the maintenance itself and the life support. */
export function upkeepCost(g: GameState): number {
  return maintenanceCost(g) + lifeSupportCost(g);
}

/**
 * The yard's rate where the ship is: 0 at a starport of a polity whose Navy or Scouts honour us (honoured.ts; the user's,
 * 18 December 2026: maintenance, the overhaul, yard repairs and parts replaced there are free; life support and spare
 * parts are still paid), else 1.
 */
export const yardRate = (g: GameState): number => (honouredHere(g) ? 0 : 1);

/** Spare parts, Cr per ton (CRB p159). */
export const SPARES_PRICE = 100_000;

export type FaultKind = "mdrive" | "jdrive" | "weapon" | "power";
export interface Fault {
  id: string;
  kind: FaultKind;
  /** What broke, as the crew would put it. */
  text: string;
  since: string;
  /** How bad (a critical hit's Severity; wear and tear is 1): it counts against the repair's Effect for spare parts (Core p159). */
  severity?: number;
  /** For a weapon: which turret. */
  mount?: string;
  /** Destroyed, not broken: spare parts can't mend it; it is replaced at a shipyard, at this price (Cr) (Core p159). */
  destroyed?: boolean;
  replaceCost?: number;
}

export const FAULT_TEXT: Record<FaultKind, string> = {
  mdrive: "Manoeuvre drive damaged: Thrust −1, Pilot checks DM−1",
  jdrive: "Jump drive disabled: no jumps until it is repaired",
  weapon: "A weapon is faulty: DM-1 to attacks with it",
  power: "Power plant damaged: power -25%",
};

/** What broke, in a few words, for the log. */
export const FAULT_NAME: Record<FaultKind, string> = { mdrive: "manoeuvre drive", jdrive: "jump drive", weapon: "faulty weapon", power: "power plant" };

/** A seeded random number from 0 to 1, by the same parts as dice(). */
function rng(...parts: (string | number)[]): () => number {
  return seededRandom(hashOf(parts.join("|")));
}

// ---- Maintenance -------------------------------------------------------------

export interface MaintState {
  /** Periods unpaid. */
  months: number;
  owed: number;
  /** The earliest unpaid maintenance (if any is owed), else the next. */
  due: string;
  days: number;
  canPay: boolean;
  /** When the annual overhaul at a shipyard falls due, and periods it is overdue. */
  overhaulDue: string;
  /** Days until the overhaul is due (negative once it is late). */
  overhaulDays: number;
  overhaulLate: number;
  /** The DM on the Poor Maintenance roll next period: periods skipped, overhaul periods overdue. */
  risk: number;
  /** The maintenance in it the yard here does free (yardRate), already taken off `owed`. */
  waived: number;
}

export function maintState(g0: GameState): MaintState {
  const g = now(g0);
  const days = dayOf(g.ship.maintDue) - dayOf(g.date);
  const months = periodsDue(g.ship.maintDue, g.date);
  const a = missed(g), gross = a.cr + (months - a.months) * upkeepCost(g), waived = Math.min(gross, maintenanceCost(g) * months * (1 - yardRate(g))), owed = gross - waived;
  const overhaulDue = addDays(g.ship.lastOverhaul, 365);
  const late = dayOf(g.date) - dayOf(overhaulDue);
  // The first period late is free, as skipped maintenance's is (missed; playtest, 18 December 2026: a day late rolled at once).
  const overhaulLate = late > 0 ? Math.floor(late / PERIOD_DAYS) : 0;
  return { months, owed, due: g.ship.maintDue, days, canPay: owed > 0 && g.ship.credits >= owed,
    overhaulDue, overhaulDays: -late, overhaulLate, risk: months + overhaulLate, waived };
}

/** The periods already counted as missed (ship.upkeepArrears) and what they came to, at the crew and the ship of each. */
function missed(g: GameState): { months: number; cr: number } {
  const a = g.ship.upkeepArrears;
  return a && a.due === g.ship.maintDue ? a : { months: 0, cr: 0 };
}

/** A period's upkeep gone unpaid, counted at what it cost then (as payroll.ts tallyPay does salaries). Null if nothing new. */
export function tallyUpkeep(g: GameState): GameState | null {
  const m = maintState(g);
  if (m.months <= missed(g).months) return null;
  // A period there was no money for is said in the log (the corners run: four went by without a word).
  const log = g.ship.credits < m.owed ? logged(g, `Maintenance and life support went unpaid: ${cr(m.owed)} due, and the account has ${cr(g.ship.credits)}.`) : g.ship.log;
  return { ...g, ship: { ...g.ship, upkeepArrears: { due: g.ship.maintDue, months: m.months, cr: m.owed + m.waived }, log } };
}

/** Pay the maintenance owed (life support with it): the next falls due a period on, and the log says what it came to. `auto`: a period at a time, each on the day it fell due. */
export function payMaintenance(g: GameState, auto = false): GameState | string {
  const each = auto && !g.ship.upkeepArrears && maintState(g).months > 0, m = maintState(each ? asOf(g, g.ship.maintDue) : g);
  if (m.owed + m.waived <= 0) return "No maintenance is owed.";
  const short = cantAfford(g, m.owed);
  if (short) return short;
  const rooms = SHIP.staterooms, people = livingCrew(g.ship.crewSeed).length, by = honouredHere(g);
  const line = `Paid maintenance and life support${auto ? " automatically" : ""}: ${cr(m.owed)}${m.months > 1 ? ` for ${m.months} periods` : ""}`
    + ` (maintenance ${m.waived && by ? honourText(by) : cr(maintenanceCost(g) * m.months)}; life support ${cr(Math.max(0, m.owed + m.waived - maintenanceCost(g) * m.months))}, for ${plural(rooms, "stateroom")} and ${people} crew).`;
  const warn = overhaulWarning(m), lines = [...(warn ? [warn] : []), line];
  const paid = { ...g, ship: { ...g.ship, credits: g.ship.credits - m.owed, books: booked(g.ship, "maintenance", -m.owed, undefined, each ? g.ship.maintDue : undefined), maintDue: addDays(g.ship.maintDue, m.months * PERIOD_DAYS), upkeepArrears: undefined, maintRolled: Math.min(g.ship.maintRolled ?? 0, m.overhaulLate),
    log: each ? loggedDue(g, g.ship.maintDue, ...lines) : logged(g, ...lines) } };
  return warn ? withHud(paid, [warn]) : paid;
}

/**
 * The annual overhaul late: said with each period's maintenance, in the log and on the
 * HUD (playtest, 14 December 2026: it fell due with nothing said, and two periods on poor maintenance broke the jump
 * drive). Null until then: overhaulNotice says it is coming (playtest, 16 December 2026: both did, in the same minute).
 */
export function overhaulWarning(m: MaintState): string | null {
  if (m.overhaulDays < 0) return `The annual overhaul is ${-m.overhaulDays} days overdue (due ${m.overhaulDue}): each period late adds 1 to the Poor Maintenance roll until a shipyard (class A or B) does it.`;
  return null;
}

/**
 * How long the annual overhaul keeps the ship in the yard, hours. The 2022
 * books say only that it is done at a shipyard once a year (CRB p154); two
 * weeks is Classic Traveller's figure (house rule).
 */
export const OVERHAUL_HOURS = 14 * 24;
/** How long it takes here: half that at a maintenance facility, which is set up for it (Companion p139; house rule on how much, the user's, 28 December 2026). */
export const overhaulHours = (g: GameState, u: Universe): number => (servicesHere(g, u, hereOf(u, g)).facility ? OVERHAUL_HOURS / 2 : OVERHAUL_HOURS);

/** What the overhaul costs here: the maintenance owed, or a period's (its maintenance free where the yard's rate is 0). */
export const overhaulCost = (g: GameState, surcharge = 1): number => Math.round((maintState(g).owed || upkeepCost(g) - maintenanceCost(g) * (1 - yardRate(g))) * surcharge);

/** At a shipyard (a sentence if it can't be done): this period's maintenance done there, which counts as the annual overhaul. */
export function overhaul(g: GameState, u: Universe, surcharge = 1): GameState | string {
  const court = courtFirst(g);
  if (court) return court;
  const { yard, facility } = servicesHere(g, u, hereOf(u, g));
  if (!yard && !facility) return "The overhaul needs a shipyard, at a class A or B starport, or a maintenance facility";
  const m = maintState(g), cost = overhaulCost(g, surcharge);
  if (g.ship.credits < cost) return `It costs ${cr(cost)}, and the account has ${cr(g.ship.credits)}`;
  // Two weeks in the yard: a task like any other, so the ship stays put and the HUD can fast-forward it.
  return addTask({ ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "yard", -cost), lastOverhaul: g.date,
    maintDue: addDays(g.ship.maintDue, Math.max(1, m.months) * PERIOD_DAYS), upkeepArrears: undefined, maintRolled: 0 } },
    { kind: "overhaul", label: "Annual overhaul", hours: overhaulHours(g, u), log: `${logDate(g)} The annual overhaul at the ${facility ? "maintenance facility" : "shipyard"} is done${honouredHere(g) ? `, the yard's work ${honourText(honouredHere(g)!)}` : ""}.` });
}

/** How far ahead of the annual overhaul the captain is told, stopping the clock (overhaulNotice). */
export const OVERHAUL_NOTICE_DAYS = PERIOD_DAYS;
/** Told again so many days off, and then on the day it falls due (the user's, 28 December 2026: told once, four weeks ahead, it was forgotten, and a leak a period after it fell due killed twenty). */
const OVERHAUL_AGAIN: readonly number[] = [OVERHAUL_NOTICE_DAYS, 7, 0];

/**
 * The annual overhaul 28 days off (the user's, 14 December 2026: the playtest's only reminder came with a period's
 * maintenance, which can fall 29 days before it, or on the bridge 14 days before), again a week off, and on the day: on the HUD and in the
 * log; the caller stops any fast-forward and the bridge pings. Null if not due yet, already said, or under way.
 * `g` is the stored state: the clock is moved on to now here (maintState, logged), and only once (playtest, 16 December
 * 2026: given now's state as well, the notice came as early as the wait was long, dated ahead).
 */
export function overhaulNotice(g: GameState): GameState | null {
  // Not in Jump Space: the clock there is projected to the jump's end, and the line came out dated days ahead of the
  // arrival (year-long runs, 15 December 2026); it is said on arrival instead.
  if (!g.ship.lastOverhaul || overhauling(g) || g.ship.jump) return null;
  const m = maintState(g);
  // The last of the times to tell that has come, even if it came while in Jump Space; an older save has only the day it was due.
  const d = m.overhaulDays, n = OVERHAUL_AGAIN.filter((x) => d <= x).length, [due, had] = (g.ship.overhaulNoticed ?? "").split("|");
  if (!n || d < -OVERHAUL_NOTICE_DAYS || (due === m.overhaulDue && Number(had ?? 1) >= n)) return null;
  const line = `The annual overhaul ${d > 0 ? `falls due in ${plural(d, "day")}, on ${m.overhaulDue}` : d === 0 ? "falls due today" : `fell due ${plural(-d, "day")} ago, on ${m.overhaulDue}`}: two weeks at a shipyard (class A or B), or one at a maintenance facility. Each period late adds 1 to the Poor Maintenance roll: things break, and a leak can empty tanks that are nearly dry.`;
  return withHud({ ...g, ship: { ...g.ship, overhaulNoticed: `${m.overhaulDue}|${n}`, log: logged(g, line) } }, [{ alert: line }]);
}

/** Whether the ship is in the middle of its annual overhaul. */
export function overhauling(g: GameState): boolean {
  return doing(g, "overhaul");
}

/** Whether she has a weapon to go wrong: not with every mount destroyed (playtest, 14 December 2026: the fault then landed on the first new turret bought). */
export const weaponsLeft = (faults: readonly Fault[] = []): boolean =>
  SHIP.armed && new Set(faults.filter((f) => f.kind === "weapon" && f.destroyed).map((f) => f.mount)).size < SHIP.mounts;

/**
 * The Poor Maintenance rolls for every period that has passed with maintenance
 * skipped (the first skipped period itself is free): 2D + DM on 8+ breaks
 * something. Returns the new state, or null if there was nothing to roll.
 */
export function rollPoorMaintenance(g: GameState): GameState | null {
  const m = maintState(g);
  const toRoll = Math.max(0, m.months - 1) + m.overhaulLate;
  const done = g.ship.maintRolled ?? 0;
  if (toRoll <= done) return null;
  let s = { ...g.ship, faults: [...(g.ship.faults ?? [])] };
  let log = g.ship.log ?? [];
  for (let k = done + 1; k <= toRoll; k++) {
    const d = dice(g.ship.crewSeed, g.ship.maintDue, g.ship.lastOverhaul, "poor", k).roll;
    if (d(2) + k < 8) continue;
    const r = d(2);
    if (r <= 4) {
      // Dry tanks have nothing to leak.
      if (s.fuel < 0.5) continue;
      const lost = Math.min(s.fuel, d(1) * 0.1 * SHIP.fuelCapacity);
      s.fuel -= lost;
      log = [`${logDate(g)} Poor maintenance: a fuel leak lost ${Math.round(lost)} t of fuel.`, ...log];
      continue;
    }
    const kind: FaultKind = r <= 7 ? (d(1) <= 3 ? "mdrive" : "jdrive") : r <= 9 ? "weapon" : "power";
    if (kind === "weapon" && !weaponsLeft(s.faults)) continue;
    s.faults.push({ id: `${g.date}-${k}`, kind, text: FAULT_TEXT[kind], since: g.date });
    if (kind === "power") s.condition = Math.max(0, s.condition - d(1) / SHIP.hullPoints);
    log = [`${logDate(g)} Poor maintenance broke ${kind === "weapon" ? "a weapon" : `the ${FAULT_NAME[kind]}`}.`, ...log];
  }
  s = { ...s, maintRolled: toRoll, log: log.slice(0, LOG_CAP) };
  return { ...g, ship: s };
}

/** With the auto-pay setting on, maintenance paid as it falls due (if the account can). Null: nothing to pay. */
export function autoPayMaintenance(g: GameState): GameState | null {
  const paid = readSettings().autoPayMaintenance ? payMaintenance(g, true) : "";
  return typeof paid === "string" ? null : paid;
}

// ---- Faults and repairs ------------------------------------------------------

/** Thrust with the faults she has: the design's, less 1 for each in the manoeuvre drive (in a fight: combat/engine.ts thrustNow). */
function faultyThrust(g: GameState): number {
  if (unpowered(g)) return 0;
  return Math.max(0, SHIP.baseThrust - (g.ship.faults ?? []).filter((f) => f.kind === "mdrive").length);
}

/** Whether the jump drive can be used. */
export function jumpDriveWorks(g: GameState): boolean {
  return !(g.ship.faults ?? []).some((f) => f.kind === "jdrive");
}

/**
 * What the power plant puts out now: its rating less the worst of its faults. Battle damage by its Severity
 * (Core p170: 10%, 20%, half, then nothing); a Poor Maintenance fault, a quarter (Core p154).
 */
export function powerNow(g: GameState): number {
  const cut = Math.max(0, ...(g.ship.faults ?? []).filter((f) => f.kind === "power")
    .map((f) => (f.severity ? [0.1, 0.2, 0.5, 1, 1, 1][Math.min(6, Math.max(1, f.severity)) - 1]! : 0.25)));
  return SHIP.power * (1 - cut);
}

/**
 * Why nothing aboard has power (the user's, 16 December 2026: a ship with dry tanks flew and fought at full strength): the
 * plant's fuel gone away from a port, or a plant with no output left. No drive, then, and no guns. Null with power.
 */
export function unpowered(g: GameState): "fuel" | "plant" | null {
  return !powerOn(g) ? "fuel" : (g.ship.faults ?? []).some((f) => f.kind === "power") && powerNow(g) <= 0 ? "plant" : null;
}

/** Why she has no Thrust at all, or null if she has some: the fuel, the power plant, or the drive itself. */
export function driveOut(g: GameState): string | null {
  const why = unpowered(g);
  if (why) return why === "fuel" ? "The tanks are dry and the power is out (Thrust 0)" : "The power plant is out (Thrust 0)";
  return faultyThrust(g) === 0 ? "The manoeuvre drive is out (Thrust 0)" : null;
}

/**
 * Power to fire the jump drive (Core p151: 10% of the hull's tonnage times the drive's jump rating, only as it jumps).
 * Everything else can be shut down for it (the book's "jump dimming"); without enough the drive can't be activated.
 */
export const jumpPowerNeed = () => 0.1 * SHIP.tons * SHIP.jump;

/** Why she can't jump as she is: no hull left to hold together (house rule), or a plant that can't fire the drive. Null if she can. */
export function jumpPowerShort(g: GameState): string | null {
  if (hullLost(g) >= SHIP.hullPoints) return "No hull points left: patch the hull before she jumps, or she would break up";
  const p = powerNow(g), need = jumpPowerNeed();
  return p + 1e-9 < need ? `Not enough power for the jump drive: the plant gives ${Math.round(p)} of the ${Math.round(need)} it needs` : null;
}

/** Keep the ship's working figures in line with its faults (both windows call this on every change). */
export function applyFaults(g: GameState): void {
  SHIP.thrust = faultyThrust(g);
}

/** The Engineer speciality a fault's repair falls under, if any (Core p68: m-drive, j-drive, power). */
const REPAIR_SPEC: Partial<Record<FaultKind, string>> = { mdrive: "m-drive", jdrive: "j-drive", power: "power" };

/**
 * Who repairs a fault, and with what: anyone aboard, whoever does best at it with the skill and EDU (INT or EDU
 * for the hull). Repairs take Engineer or Mechanic (Core p159). Engineer counts at its speciality for the job
 * (Engineer (power) for the power plant), and at level 0 for anyone with Engineer in another speciality; nothing
 * in Engineer covers weapons, so they are Engineer 0 too (Core p57). Mechanic has no specialities and counts in
 * full. The hull is patched with Mechanic alone (Core p159).
 */
export function repairerFor(crew: readonly CrewMember[], kind: FaultKind | "hull"): { who?: CrewMember; skill: number; label: string; hand: Hand } {
  const spec = kind === "hull" ? undefined : REPAIR_SPEC[kind];
  // Engineer in another speciality counts as Engineer 0 (Core p57).
  const eng = (m: CrewMember) => {
    const s = m.skills["Engineer"];
    return !s ? -3 : spec ? s.specs[spec] ?? 0 : 0;
  };
  // Mechanic with INT or EDU (Core p59, repairing a damaged system); Engineer with EDU (house rule: the book names no
  // characteristic for an Engineer repair). Mechanic first, so it is the one named when the two are as good.
  const ways: Way[] = [{ skill: "Mechanic", stats: ["INT", "EDU"] }, ...(kind === "hull" ? [] : [{ skill: "Engineer", stats: ["EDU"] as const, level: eng }])];
  const h = bestHand(crew, ways), who = h.m;
  const label = !who || h.skill === "Mechanic" ? "Mechanic" : spec && who.skills["Engineer"]?.specs[spec] !== undefined ? `Engineer (${spec})` : "Engineer";
  return { ...(who ? { who } : {}), skill: h.level, label, hand: h };
}

/** Spare parts a repair takes, by the check's Effect (CRB p159). */
function sparesFor(effect: number): number {
  // Core p159: Effect 1 a ton, 2 0.8, 3 0.6, 4 0.4, 5 0.2, 6 or more none (a bare success, Effect 0, takes a ton).
  return effect >= 6 ? 0 : [1, 1, 0.8, 0.6, 0.4, 0.2][Math.max(0, effect)]!;
}

/**
 * Spare parts aboard and not yet promised: a repair under way takes its parts only when it ends (arrive.ts), so the
 * tons it holds (a task's negative `spares`) are counted off here, or two repairs could share the same ton or a
 * running one's parts be sold.
 */
export function sparesFree(g: GameState): number {
  const held = (g.ship.busy?.tasks ?? []).reduce((t, k) => t + Math.max(0, -(k.spares ?? 0)), 0);
  return Math.max(0, tenths(g.ship.spares - held));
}

export { hoursText } from "./rules";

/**
 * The DMs a repair is rolled with, named: the repairer's skill (as it counts for the job) and characteristic, an
 * awkward ship's quirk, the crew's morale, and Auto-Repair. The hull's patching takes only the skill, the
 * characteristic and the morale.
 */
export function repairDMs(g: GameState, r: ReturnType<typeof repairerFor>, hull = false): DM[] {
  const hand = handDMs(r.hand).map((d, i) => (i === 0 && r.who ? { ...d, label: r.hand.untrained ? `${r.label} untrained${r.hand.jack ? `, Jack-of-all-Trades ${r.hand.jack}` : ""}` : r.label } : d));
  // Auto-Repair with repair drones aboard (Core p161): its level as a DM to the repair.
  const auto = !hull && SHIP.repairDrones ? runningSoftware(g).autoRepair ?? 0 : 0;
  return [...hand,
    { label: "awkward to repair (quirk)", dm: !hull && (g.ship.quirks ?? []).includes("repairs") ? -1 : 0 },
    { label: "crew unpaid", dm: moraleDM(g) },
    { label: "Auto-Repair", dm: auto }];
}

/** The DM a repair is rolled with, all told. */
export function repairDM(g: GameState, r: ReturnType<typeof repairerFor>, hull = false): number {
  return totalDM(repairDMs(g, r, hull));
}

/** DMs as a check's working: "+4 Engineer (j-drive) +1 EDU −1 crew unpaid". The skill is always given, at 0 too. */
function dmsText(dms: readonly DM[]): string {
  return dms.filter((d, i) => i === 0 || d.dm !== 0).map((d) => `${signed(d.dm)} ${d.label}`).join(" ");
}

/** For Engineering: who would do a repair, and with what. "Sparky: +4 Engineer (j-drive) +1 EDU = DM +5". */
export function repairerText(g: GameState, crew: readonly CrewMember[], kind: FaultKind | "hull"): string {
  const r = repairerFor(crew, kind), dms = repairDMs(g, r, kind === "hull"), dm = totalDM(dms);
  return `${r.who?.name ?? "Nobody aboard"}: ${dmsText(dms)} = DM ${signed(dm)}`;
}

/** A check's full working for the log: "Repairing the jump drive (Sparky): 2D 7 +4 Engineer (j-drive) +1 EDU = 12 vs 8+, success (Effect +4)". */
function rollText(name: string, roll0: number, target: number, dms: readonly DM[]): { text: string; effect: number } {
  const c = skillCheck(name, rollFor(name, target, [...dms], roll0, "Repairs"), target, [...dms]), roll = c.roll;
  return { text: `${name}: 2D ${roll} ${dmsText(dms)} = ${c.total} vs ${target}+, ${c.success ? "success" : "failure"} (Effect ${signed(c.effect)})`, effect: c.effect };
}

/** Spare parts mending a fault takes: the worse the damage the more, each Severity past the first counting against the Effect (Core p159; Poor Maintenance faults are Severity 1). */
export const mendSpares = (effect: number, severity = 1): number => sparesFor(effect - Math.max(0, severity - 1));

/** The chance a try mends one of our faults (mendChance). */
export const repairChance = (g: GameState, crew: readonly CrewMember[], f: Fault): number => mendChance(g, repairDM(g, repairerFor(crew, f.kind)), f.severity);

/**
 * The chance a try at this DM mends a fault, ours or a lost ship's: an Average (8+) check, and the spare parts that
 * Effect calls for aboard. With few or no spares only the better rolls do it (Effect 6+, after the Severity, needs none).
 */
export function mendChance(g: GameState, dm: number, severity?: number): number {
  const have = sparesFree(g);
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) {
    const effect = a + b + dm - 8;
    if (effect >= 0 && mendSpares(effect, severity) <= have) n++;
  }
  return n / 36;
}

/**
 * Set to repairing a fault: an Average (8+) check, 1D hours, as a task (the
 * outcome is rolled now and known when it ends). On a success it takes spare
 * parts by the Effect; without enough aboard the fault stays.
 */
export function repair(g: GameState, crew: readonly CrewMember[], faultId: string, attempt: number): { g: GameState; text: string } {
  const f = (g.ship.faults ?? []).find((x) => x.id === faultId);
  if (!f) return { g, text: "" };
  if (f.destroyed) return { g, text: "Destroyed: it has to be replaced at a shipyard." };
  const r = repairerFor(crew, f.kind);
  // Seeded by when it is tried too: tries made while another is still under way had the same date and hour, and the
  // terminal's count of tries starts again each time Engineering is drawn, so they rolled the same, failure after
  // failure (9 December 2026). The busy clock's hours and the tries already on it tell them apart.
  const b = g.ship.busy, tries = (b?.tasks ?? []).filter((t) => t.repairing === faultId).length;
  const when = `${g.date}|${g.hour}|${b ? busyHours(b).toFixed(4) : 0}|${tries}`;
  const d = dice(g.ship.crewSeed, faultId, "repair", attempt, when).roll;
  // 1D hours, as a span of time (rules.ts spanD), seeded like the roll.
  const hours = spanD(1, rng(g.ship.crewSeed, faultId, "repair-time", attempt, when));
  const name = r.who?.name ?? "Nobody";
  const label = `Repairing the ${FAULT_NAME[f.kind]}`;
  // The whole check in the log: who, the skill as it counts for the job, the characteristic and every DM (an older
  // ship's quirk, the crew's morale, Auto-Repair). The HUD shows it without the dice when the setting says so.
  const c = rollText(`${label} (${name})`, d(2), 8, repairDMs(g, r));
  const effect = c.effect;
  const span = hoursText(hours);
  const text = `${name} is on it: ${span}. The bridge HUD can fast-forward; the outcome goes in the log.`;
  if (effect < 0) {
    return { g: addTask(g, { kind: "repair", label, hours, hud: true, repairing: faultId, log: `${logDate(g)} ${c.text}: ${name} spent ${span} on it and could not fix it.` }), text };
  }
  const need = mendSpares(effect, f.severity);
  const have = sparesFree(g);
  if (need > have + 1e-9) {
    return { g: addTask(g, { kind: "repair", label, hours, hud: true, repairing: faultId, log: `${logDate(g)} ${c.text}: ${name} found the fault, but mending it needs ${need} t of spare parts and the ship had only ${Math.floor(have * 10 + 1e-6) / 10} t of spares to use.` }), text };
  }
  return { g: addTask(g, { kind: "repair", label, hours, hud: true, repairing: faultId, fixFault: faultId, spares: -need,
    log: `${logDate(g)} ${c.text}: ${name} repaired it in ${span}${need ? `, using ${need} t of spares` : ", a clean job that needed no spares"}.` }), text };
}

/** Hull points lost. */
export function hullLost(g: GameState): number {
  return Math.round((1 - g.ship.condition) * SHIP.hullPoints);
}

/**
 * Who patches the hull (the user's, 17 December 2026: it was everyone with Mechanic, 42 of them on a big ship): the best
 * mechanic aboard, whatever their role, then everyone in the maintenance role and any engineer with Mechanic above 0. Each
 * takes a lost point of their own (each point is its own check, Core p159, so two patch two at once).
 */
export function hullTeam(crew: readonly CrewMember[]): ReturnType<typeof repairerFor>[] {
  const lead = repairerFor(crew, "hull"), holds = (m: CrewMember, role: string) => rolesOf(m).includes(role);
  const rest = crew.filter((m) => m !== lead.who && (holds(m, "maintenance") || holds(m, "engineer") || holds(m, "astrogator-engineer"))).map((m) => repairerFor([m], "hull"))
    .filter((r) => r.who && (holds(r.who, "maintenance") || r.skill > 0));
  return [lead, ...rest.sort((a, b) => b.hand.dm - a.hand.dm)];
}

/** Hours to patch this many points with this many hands: an hour a point each, worked side by side. */
export const hullHours = (points: number, hands: number) => Math.ceil(points / Math.max(1, hands));

/**
 * Patch the hull (Core p159, 2022 update): a Routine (6+) Mechanic check an hour for each lost point, using spare
 * parts by the Effect (the Critical Hit and Hull Repair table: a ton at Effect 0-1 down to none at 6+). The team
 * (hullTeam) works side by side, each on a point of their own each hour. The work stops when the spares run
 * short for a roll made.
 */
export function repairHull(g: GameState, crew: readonly CrewMember[], attempt: number): { g: GameState; text: string } {
  const lost = hullLost(g);
  if (lost < 1) return { g, text: "" };
  const have = sparesFree(g);
  if (have <= 0) return { g, text: "No spare parts to patch the hull with." };
  const team = hullTeam(crew).map((r) => ({ r, dms: repairDMs(g, r, true), dm: repairDM(g, r, true), rolls: [] as string[] }));
  const d = dice(g.ship.crewSeed, g.date, "hull", attempt).roll;
  let fixed = 0, used = 0, hours = 0, short = false, tried = 0, wanted = 0;
  // Hour by hour, each of the team on a point of their own, the best first.
  while (tried < lost && !short) {
    hours++;
    for (const w of team) {
      if (tried >= lost) break;
      tried++;
      const roll = d(2), effect = roll + w.dm - 6;
      w.rolls.push(`2D ${roll} = ${roll + w.dm}${effect < 0 ? " failed" : ""}`);
      if (effect < 0) continue;
      const need = sparesFor(effect);
      if (need > have - used + 1e-9) { short = true; wanted = need; break; }
      used = tenths(used + need);
      fixed++;
    }
  }
  const worked = team.filter((w) => w.rolls.length), names = worked.map((w) => w.r.who?.name ?? "Nobody");
  // A big ship's party by its best hand and how many more, and its rolls by the count (playtest, 16 December 2026: 42 names, and 42 rolls).
  const big = worked.length > 4, who = partyText(names);
  // Every roll in the log, with who made them and their DMs; the HUD drops the bracket when it hides the dice.
  const working = big ? `${tried} checks, ${fixed} made` : worked.map((w) => `${worked.length > 1 ? `${w.r.who?.name}: ` : ""}${dmsText(w.dms)}: ${w.rolls.join(", ")}`).join("; ");
  return { g: addTask(g, { kind: "patch", label: "Patching the hull", hours, hud: true, condition: fixed / SHIP.hullPoints, spares: -used,
    log: `${logDate(g)} ${who} patched ${fixed} of ${lost} hull points in ${hours} h, using ${used ? `${used} t of spares` : "no spares"}${short ? `; the spares ran short (${tenths(have - used)} t left, and the next point wanted ${wanted} t)` : ""} (a Routine (6+) check an hour a point${team.length > 1 ? `, ${team.length} working side by side` : ""}, ${working}).` }),
    text: `${who} ${worked.length > 1 ? "are" : "is"} patching the hull: ${plural(hours, "hour")}.` };
}

/** Buy spare parts at a starport or a base (services.ts): they go in the hold. */
export function buySpares(g: GameState, tons: number, free: number, surcharge = 1): GameState | string {
  const cost = Math.round(tons * SPARES_PRICE * surcharge), court = courtFirst(g);
  if (court) return `${court}.`;
  if (tons <= 0) return "Say how many tons.";
  if (tons > free) return `The hold has room for ${tenths(free)} t.`;
  const short = cantAfford(g, cost);
  if (short) return short;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "spares", -cost), spares: tenths(g.ship.spares + tons),
    log: sparesLog(g, "Bought", tons, cost) } };
}

/**
 * A spares purchase or sale in the log, folded into the line above when that's the same deal on the same day: a ton
 * at a time makes one line, not eight (playtest, 14 December 2026).
 */
function sparesLog(g: GameState, verb: "Bought" | "Sold", tons: number, cost: number): string[] {
  const log = g.ship.log ?? [];
  const date = logDate(g);
  const m = log[0]?.match(new RegExp(`^${date} ${verb} ([\\d.]+) t of spare parts for Cr([\\d,]+)\\.$`));
  if (!m) return logged(g, `${verb} ${tons} t of spare parts for ${cr(cost)}.`);
  const t = tenths(Number(m[1]) + tons), c = Number(m[2]!.replace(/,/g, "")) + cost;
  return [`${date} ${verb} ${t} t of spare parts for ${cr(c)}.`, ...log.slice(1)];
}

/** What a starport pays for spare parts sold back: half their price (a house rule, the user's, 29 November 2026). */
export const SPARES_RESALE = 0.5;

/**
 * Sell spare parts back at a starport, at half their price (SPARES_RESALE). A string if there aren't that many free:
 * parts held for a repair under way aren't for sale (sparesFree).
 */
export function sellSpares(g: GameState, tons: number): GameState | string {
  const court = courtFirst(g);
  if (court) return `${court}.`;
  if (tons <= 0) return "Say how many tons.";
  if (tons > sparesFree(g) + 1e-6) return `Only ${tenths(sparesFree(g))} t of spare parts are free to sell.`;
  const paid = Math.round(tons * SPARES_PRICE * SPARES_RESALE);
  return { ...g, ship: { ...g.ship, credits: g.ship.credits + paid, books: booked(g.ship, "spares", paid), spares: tenths(g.ship.spares - tons),
    log: sparesLog(g, "Sold", tons, paid) } };
}



/** The chance of making a roll: 2D + dm on target or more (skills.ts), Average (8+) unless said. */
export const chance = (dm: number, target = 8): number => odds(dm, target);

/** High Guard's Construction Time Reduction (p8): a yard of TL12 and up works faster, 90% of the time at TL12 down to 50% at TL16. */
export function yardTimeFactor(tl: number): number {
  return tl >= 16 ? 0.5 : tl >= 12 ? Math.round((1 - (tl - 11) * 0.1) * 10) / 10 : 1;
}

/** Days in the yard for work charged at `mcr` (the user's ruling, 14 December 2026): the book's build rate, a day a MCr, cut for the yard's TL; whole days, at least one. */
export function yardDays(mcr: number, tl: number): number {
  return Math.max(1, Math.ceil(mcr * yardTimeFactor(tl) - 1e-9));
}

/**
 * A destroyed part replaced at a shipyard (Core p159: destroyed equipment is replaced, not repaired), as a refit
 * (High Guard, Refitting Ships): 1.1 times the new part's price, a jump drive (a major refit) 1.5 times. Its time:
 * yardDays at the yard's TL on that price, as a refit's, but a jump drive's on its own price (the user's ruling, 14
 * December 2026: 1.5 times kept a Lodestar 99 days at a TL13 yard); queued behind the yard's other work (addYardTask).
 */
export function replacePrice(f: Fault): number {
  return Math.round((f.replaceCost ?? 0) * (f.kind === "jdrive" ? 1.5 : 1.1));
}

export function replaceDays(f: Fault, tl: number): number {
  return yardDays((f.kind === "jdrive" ? f.replaceCost ?? 0 : replacePrice(f)) / 1_000_000, tl);
}

/** What replacing a part costs where the ship is, with the yard's surcharge if it has one: free where the yard's rate is 0 (yardRate). */
export const replaceCost = (g: GameState, f: Fault, surcharge = 1): number => Math.round(replacePrice(f) * surcharge * yardRate(g));

export function replaceAtYard(g: GameState, faultId: string, tl: number, surcharge = 1): GameState | string {
  const f = (g.ship.faults ?? []).find((x) => x.id === faultId);
  if (!f || !f.destroyed) return "That has been seen to already.";
  const cost = replaceCost(g, f, surcharge), days = replaceDays(f, tl), court = courtFirst(g), no = court ? `${court}.` : cantAfford(g, cost);
  if (no) return no;
  return addYardTask({ ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "yard", -cost) } },
    { kind: "replace", label: `Replacing the ${FAULT_NAME[f.kind]}${f.mount ? ` (${f.mount})` : ""}`, hours: days * 24, fixFault: faultId, repairing: faultId,
      log: `${logDate(g)} The shipyard replaced the ${FAULT_NAME[f.kind]}${f.mount ? ` (${f.mount})` : ""}: ${paidText(cost, honouredHere(g))}, ${plural(days, "day")}.` });
}

/** The shipyard's charge for labour, on top of the parts (house rule). */
export const YARD_LABOUR = 0.1;

/**
 * What a shipyard would charge to put the ship right (house rule: the book prices only the parts): the lost hull
 * points and every fault short of a destroyed part (those are replaced: replaceAtYard), parts at the spares price
 * (0.6 t a hull point, the table's Effect 3 for a yard team; a ton per point of Severity for a fault) and 10% on top for the labour. A yard team patches
 * four hull points an hour and takes two hours over each fault. What our own crew are at work on is left to them.
 */
export function yardRepairQuote(g: GameState, surcharge = 1, hullOnly = false): { cost: number; hours: number; hull: number; faults: Fault[] } {
  const ours = (g.ship.busy?.tasks ?? []).filter((t) => t.kind !== "yardRepair");
  const hull = ours.some((t) => t.kind === "patch") ? 0 : hullLost(g);
  const faults = hullOnly ? [] : (g.ship.faults ?? []).filter((f) => !f.destroyed && !ours.some((t) => t.repairing === f.id));
  const tons = 0.6 * hull + faults.reduce((t, f) => t + Math.max(1, f.severity ?? 1), 0);
  const cost = Math.round(tons * SPARES_PRICE * (1 + YARD_LABOUR) * surcharge * yardRate(g));
  const hours = Math.max(1, Math.ceil(hull / 4) + 2 * faults.length);
  return { cost, hours, hull, faults };
}

/** Have the shipyard do the repairs (yardRepairQuote): paid now, done as a task the HUD can fast-forward. */
export function yardRepair(g: GameState, surcharge = 1, hullOnly = false, yard = "the starport's yard"): GameState | string {
  const q = yardRepairQuote(g, surcharge, hullOnly);
  if (!q.hull && !q.faults.length) return "There is nothing here the yard can repair.";
  const court = courtFirst(g), no = court ? `${court}.` : cantAfford(g, q.cost);
  if (no) return no;
  const what = [q.hull ? `${plural(q.hull, "hull point")}` : "", q.faults.length ? `${plural(q.faults.length, "fault")}` : ""].filter(Boolean).join(" and ");
  return addYardTask({ ...g, ship: { ...g.ship, credits: g.ship.credits - q.cost, books: booked(g.ship, "yard", -q.cost) } }, {
    kind: "yardRepair", label: "Shipyard repairs", hours: q.hours, condition: q.hull / SHIP.hullPoints, fixFaults: q.faults.map((f) => f.id),
    log: `${logDate(g)} ${yard[0]!.toUpperCase()}${yard.slice(1)} repaired ${what}: ${paidText(q.cost, honouredHere(g))}, ${hoursText(q.hours)}.`,
  });
}
