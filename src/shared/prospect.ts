/**
 * Prospecting a belt (the user's design, 6 and 7 December 2026, built on the books where they speak):
 *
 * 1. A field (the user's, 10 December 2026): a place on the belt's ring worth working. Every belt has one to start
 *    with (bodies.ts startFieldArc: a main-world belt's 0.15 to 0.35 AU round from its port, any other belt's at its
 *    own place). Once its sites are worked out, or not liked, prospecting finds the next, which replaces it and its
 *    sites: Science (planetology) or Profession (belter), whichever the crew is better at, untrained DM-3, Average
 *    (8+), INT or EDU, 1 to 60 hours (house rule: the books give no time; Core p62's Timeframes put a search between
 *    repairing a ship and combing a city), quicker or slower a step at DM-2 or DM+2 (Core p62). Its Effect sets how
 *    near the ship the field lies (fieldReach), and gives the field's scan its DM (a task chain, Core p63).
 * 2. A Detailed Scan of the field (Core p67, Electronics (sensors), Routine (6+), INT or EDU; 1D hours, the user's, 9
 *    December 2026: the book's 1D x 10 minutes is for a world, and a belt is far bigger), once a field (again only
 *    after a failure), finds 1D+1 sites round it, places Piloting can fly to and hold at. Its Effect gives the DM every
 *    day's mining at a site takes (the user's: the book gives it to the next check only, and so it was for a day, 7
 *    December 2026, until mining stopped paying). A densitometer (Improved or Advanced sensors) gives DM+1; a mineral
 *    detection suite (High Guard, Spacecraft Options: it "determines types of minerals present and their quantities")
 *    DM+2 instead, and shows each site's tonnage and whether it has radioactive traces. The DMs are house rules: the
 *    books give the kit, not a number. (A survey of each site came between the scan and the mining until 10 December
 *    2026: sites surveyed then keep its Effect.)
 * 3. Mining, a day at a time (the book's figures are per day; its 1D hours is setting the drones going):
 *    - Mining drones (Core p158; High Guard 2022: 5D tons a day a set of five): Electronics (remote ops), Routine
 *      (6+), DEX (Core p67, "Using a Mining Drone to Excavate an Asteroid"). Each drone working digs 1D.
 *    - A ship's laser drill (High Guard p28: Adjacent range, used by belters "to penetrate asteroids"; house rule
 *      for the rest): Pilot, Routine (6+), once at a site, to close in and hold against the rock; then Gunner
 *      (turret), Average (8+), DEX, 2D tons a day a turret, +1 a die for each drill beyond the first in it (as
 *      weapons of one type fire together, High Guard p27).
 *    A failure digs nothing that day. Effect -6 or worse (the user's): a drone lost (replaced at a starport,
 *    Cr200,000), the drill damaged (a weapon fault, mended as any other), or, closing in, the hull grazed (1D).
 * 4. The day's Effect sets what was dug (the user's, 7 December 2026): S-curves, one for each grade, so a better day
 *    brings up more of the better ore, Uncommon giving way to Crystals & Gems and, at a site with radioactive traces
 *    (about one in three), Radioactives (oreMix). The Common Ore is left on the rock unless the crew choose to keep it
 *    (ShipState.keepCommon, the user's), and so is the Uncommon Ore if they choose (ShipState.leaveUncommon, the user's,
 *    9 December 2026; kept by default): the hold takes the rest, as trade goods paid nothing, sold at the book's prices.
 *
 * A site lasts until it is mined out, or until a new field replaces its own (the user's, 10 December 2026: they lasted
 * 28 days before): it holds 1D x 50 tons. The first day's mining shows whether it has radioactive traces; its tonnage,
 * unless seen by the suite, shows when it runs dry.
 */
import { diceFrom } from "./seeded";
import { tonsOf } from "./trade/cargo";
import { ourShip } from "./combat/ourship";
import { signed, cr, plural } from "./text";
import { type GameState, type ShipState } from "./game";
import type { CrewMember } from "./crew";
import { type Fault } from "./upkeep";
import { addDays, clockHours } from "./calendar";

import { bestHand, byHand, handOf, nobody, handDMs, type DM, type Hand, type Way, chainDM } from "./skills";
import { portOf, startFieldArc, type Body, bodyByKey } from "./bodies";
import { roundRing, type Location } from "./travel";
import { unconscious } from "./injury";
import { check, describeCheck, d6, dice, spanD, hoursText } from "./rules";
import { AU_KM } from "@planethex/gen/jump";
import { moraleDM } from "./payroll";
import { quickened } from "./scan";
import { SHIP } from "./ship";
import { cargoTons } from "./trade/market";
import { pilotCheck } from "./piloting";
import { mountGunners } from "./combat/ships";
import type { Lot } from "./trade/cargo";
import { addTask, type Task, fastForwardTask } from "./tasks";
import { now } from "./gameclock";
import { logDate, logged } from "./shiplog";
import { fastForwarding } from "./fastforward";
import { booked, cantAfford } from "./books";
import { hullLoss } from "./hudlines";

export const BELT_SCAN_TARGET = 6, FIELD_TARGET = 8, DRONE_TARGET = 6, DRILL_TARGET = 8, CLOSE_TARGET = 6;
/** A drone lost, replaced at a starport (a set of five is MCr1). */
export const DRONE_PRICE = 200_000;
/** Near enough to a field to scan it, km: its sites are found within this of it. */
export const BELT_REACH_KM = 5_000_000;
/** The ores, by their d66 on the Trade Goods table (Core p244). */
export const ORE = { common: 16, uncommon: 53, crystals: 31, radioactives: 45 } as const;
export const ORE_NAME: Record<number, string> = { 16: "Common Ore", 53: "Uncommon Ore", 31: "Crystals & Gems", 45: "Radioactives" };

export interface Site {
  id: string;
  /** "Site A" */
  name: string;
  /** Where, as an offset from the belt's own place (AU), so it keeps its place along the belt. */
  rel: { x: number; y: number };
  /** Tons it holds, and tons mined so far. */
  tons: number;
  mined: number;
  /** Radioactive traces (about one site in three). */
  radio: boolean;
  /** What the crew know: its tonnage (a survey, the suite, or mined out), its radioactive traces (and the first day's mining). */
  seenTons?: true;
  seenRadio?: true;
  /** Surveyed: the survey's Effect, which replaces the scan's, and whose DM goes on every day's mining there. */
  survey?: { effect: number; date: string; who: string };
  /**
   * Mined a day since the scan or survey: the chain's DM has been spent on that day (Core p63). A survey after mining
   * sets it false, its own DM going to the next day's. Absent (sites from before): mined at all.
   */
  worked?: boolean;
}

/** A belt's detailed scan: where (system hex, the belt's body key, its name), when, how it went, and the sites it found. */
export interface BeltScan {
  at: string;
  body: string;
  belt: string;
  date: string;
  ok: boolean;
  effect: number;
  /** Made with a mineral detection suite: tonnage and traces shown. */
  suite?: true;
  /** The field it was made at, radians round the ring from the belt's place (Location.field); missing, the belt's place. */
  arc?: number;
  sites: Site[];
}

/** A belt's field found by prospecting: where on the ring (Location.field), its number, and the prospecting's Effect. */
export interface BeltField { at: string; body: string; arc: number; n: number; date: string; effect: number; who: string }

/** The belt as its fields are named: a main world's is "<world> Belt". */
export const beltNameOf = (belt: Body): string => belt.main ? `${belt.name} Belt` : belt.name;

/** A belt's field now: the last prospecting found, else its first (bodies.ts startFieldArc). */
export interface FieldNow { arc: number; n: number; name: string; effect?: number; date?: string; who?: string }
export function fieldOf(g: GameState, belt: Body): FieldNow {
  const f = (g.ship.fields ?? []).find((x) => x.at === g.at && x.body === belt.key), n = f?.n ?? 1;
  const name = `${beltNameOf(belt)} field${n > 1 ? ` ${n}` : ""}`;
  return f ? { arc: f.arc, n, name, effect: f.effect, date: f.date, who: f.who } : { arc: startFieldArc(belt), n, name };
}

/** Where a field is now, AU. */
export const fieldPlace = (belt: Body, arc: number) => roundRing(belt, arc);

/** Out at a field, for Piloting to fly to. */
export function fieldLoc(belt: Body, f: FieldNow): Location {
  const p = fieldPlace(belt, f.arc);
  return { mode: "space", body: belt.key, x: p.x, y: p.y, rel: { x: 0, y: 0 }, field: { arc: f.arc, name: f.name } };
}

/** The scan of a field, if it has had one (a scan made elsewhere on the belt, before fields, isn't its). */
export function fieldScan(g: GameState, belt: Body, f: FieldNow): BeltScan | undefined {
  const s = beltScanOf(g, g.at, belt.key);
  return s && Math.abs((s.arc ?? 0) - f.arc) < 1e-9 ? s : undefined;
}

/** What the ship has to prospect with. */
export interface Kit {
  /** The sensors' DM (Core p181), and whether they carry a densitometer; a mineral detection suite. */
  sensorDM: number;
  densitometer: boolean;
  suite: boolean;
  damagedSensors: boolean;
  /** Mining drones: sets of five, and how many have been lost. */
  droneSets: number;
  dronesLost: number;
  /**
   * Turrets carrying laser drills (their combat labels, as weapon faults name them), how many drills in each, whether one
   * is out of action, and the gunner on it (the weapons table's, combat/ships.ts mountGunners), if it has one.
   */
  drills: { mount: string; count: number; faulty: boolean; gunner?: string }[];
}

/** The most a task chain gives (Core p63): DM+3, for Effect 6 or more. */
export const CHAIN_MAX = 3;

/** The DM as a word for the site's prospects. */
export function prospectsWord(dm: number): string {
  return dm <= -3 ? "very poor" : dm === -2 ? "poor" : dm === -1 ? "thin" : dm === 1 ? "fair" : dm === 2 ? "promising" : "rich";
}

/** The Effect a site's prospects come from: prospecting's, else the scan's. */
export const siteEffect = (scan: BeltScan, site: Site): number => site.survey ? site.survey.effect : scan.effect;

/** The DM a site's mining takes every day: from prospecting's Effect, else the scan's (the Task Chain table). */
export const siteDM = (scan: BeltScan, site: Site): number => chainDM(siteEffect(scan, site));

/** An Effect and the chain DM it gives, as the screens and log show it: "Effect +6 → DM+3" (the user's, 7 December 2026). */
export function chainText(effect: number): string {
  const dm = chainDM(effect);
  return `Effect ${signed(effect)} → DM${signed(dm)}${dm === CHAIN_MAX ? ", the maximum" : ""}`;
}

/** Whether a belt scan holds: it succeeded (its sites last until mined out, or a new field replaces them). */
export const scanHolds = (scan: BeltScan | undefined, _today?: string): boolean => !!scan && scan.ok;

/** The last scan of a belt. */
export function beltScanOf(g: GameState, at: string, body: string): BeltScan | undefined {
  return (g.ship.belts ?? []).find((s) => s.at === at && s.body === body);
}

/** The site the ship is holding at, and its belt's scan, while that scan holds; or null. */
export function siteHere(g: GameState): { scan: BeltScan; site: Site } | null {
  const l = g.ship.loc;
  if (g.ship.trip || g.ship.jump || !l.rock) return null;
  const scan = beltScanOf(g, g.at, l.body);
  const site = scan?.sites.find((s) => s.id === l.rock);
  return scan && site && scanHolds(scan, g.date) ? { scan, site } : null;
}

/** Tons still in a site. */
export const siteLeft = (s: Site): number => Math.max(0, Math.round((s.tons - s.mined) * 10) / 10);

/* The scan ---------------------------------------------------------------------------------------------------------- */

export interface BeltScanRoll { ok: boolean; effect: number; check: string; minutes: number; who: string }

/**
 * Who scans a field for sites, and the check's DMs: the operator's, the sensors and their kit, the prospecting that
 * found the field (its Effect, a task chain: Core p63; none for a belt's first field), the crew's pay.
 */
export function scanDMs(crew: readonly CrewMember[], kit: Kit, crewDM: number, op?: CrewMember, found?: number): { who: string; dms: DM[] } {
  const hand: Hand = op ? bestHand([op], { skill: "Electronics", spec: "sensors", stats: ["INT", "EDU"] })
    : bestHand(crew, { skill: "Electronics", spec: "sensors", stats: ["INT", "EDU"] });
  return { who: hand.name, dms: [
    ...handDMs(hand),
    { label: "sensors", dm: kit.sensorDM },
    { label: kit.suite ? "mineral detection suite" : "densitometer", dm: kit.suite && kit.densitometer ? 2 : kit.densitometer ? 1 : 0 },
    { label: "damaged sensors", dm: kit.damagedSensors ? -1 : 0 },
    { label: "the prospecting", dm: found === undefined ? 0 : chainDM(found) },
    { label: "crew unpaid", dm: crewDM },
  ] };
}

export function beltScanRoll(belt: string, crew: readonly CrewMember[], kit: Kit, crewDM: number, op?: CrewMember, found?: number): BeltScanRoll {
  const { who, dms } = scanDMs(crew, kit, crewDM, op, found);
  const c = check(`Scan of ${belt} for sites (${who})`, BELT_SCAN_TARGET, dms, "Belt scans");
  return { ok: c.success, effect: c.effect, check: describeCheck(c), minutes: spanD(1) * 60, who };
}

/** How far along the belt a scan's sites lie from its place, km, both ways. */
export const SITE_KM = { min: 400_000, max: 3_000_000 };

/**
 * The sites a scan finds: 1D+1, each SITE_KM along the belt from its field, on the belt's own curve, 1D x 50 tons, radioactive traces on 1 or 2 on 1D. `place`: the
 * belt's place (AU from the star).
 * The scan's Effect counts too (the user's, 9 December 2026): a site more at Effect 4+; each site's tons x (1 +
 * Effect/13.5); and traces on 1D of 2 + Effect/7 or less (rounded down), at most 5. (First tons x (1 + Effect/6) and
 * traces on 2 + Effect/3: too high, the user said, what Effect 4 gave should come at Effect 9.)
 */
export function newSites(id: string, place: { x: number; y: number }, suite: boolean, effect = 0, r: () => number = Math.random): Site[] {
  const d = diceFrom(r).d6;
  const e = Math.max(0, effect), bigger = 1 + e / 13.5, traces = Math.min(5, 2 + Math.floor(e / 7));
  const n = d() + 1 + (e >= 4 ? 1 : 0), out: Site[] = [];
  const span = SITE_KM, radius = Math.hypot(place.x, place.y) || 1;
  const outward = { x: place.x / radius, y: place.y / radius };
  for (let k = 0; k < n; k++) {
    // Spread along the belt, both ways, round its curve, and a little in or out of it.
    const side = k % 2 === 0 ? 1 : -1, km = (span.min + r() * (span.max - span.min)) * side, off = (r() - 0.5) * 300_000;
    const a = km / (radius * AU_KM), c = Math.cos(a), s = Math.sin(a);
    const rel = { x: place.x * c - place.y * s - place.x + outward.x * off / AU_KM, y: place.x * s + place.y * c - place.y + outward.y * off / AU_KM };
    const radio = d() <= traces;
    out.push({ id: `${id}|${k}`, name: `Site ${String.fromCharCode(65 + k)}`, rel, tons: Math.round(d() * 50 * bigger), mined: 0, radio,
      ...(suite ? { seenTons: true as const, seenRadio: true as const } : {}) });
  }
  return out;
}

/* Prospecting for a field ------------------------------------------------------------------------------------------- */

/** How fast to prospect (Core p62, Going Faster or Slower): a step quicker at DM-2, or slower at DM+2. */
export type Pace = "quick" | "normal" | "careful";
// Any whole hour from `min` to `max`, evenly (the user's, 11 December 2026: 1D x 10 hours came in lumps of ten).
export const PACES: Record<Pace, { min: number; max: number; dm: number; label: string; time: string }> = {
  quick: { min: 1, max: 24, dm: -2, label: "Prospect quickly", time: "1 to 24 hours" },
  normal: { min: 1, max: 60, dm: 0, label: "Prospect", time: "1 to 60 hours" },
  careful: { min: 24, max: 144, dm: 2, label: "Prospect carefully", time: "1 to 6 days" },
};

const PROSPECTING: Way[] = [{ skill: "Science", spec: "planetology", stats: ["INT", "EDU"] }, { skill: "Profession", spec: "belter", stats: ["INT", "EDU"] }];

/** Who prospects for a field, and the check's DMs: the best aboard at either skill (untrained DM-3), the pace, the crew's pay. */
export function prospectDMs(crew: readonly CrewMember[], crewDM: number, pace: Pace): { who: string; dms: DM[] } {
  const hand = bestHand(crew, PROSPECTING);
  return { who: hand.name, dms: [...handDMs(hand), { label: pace === "quick" ? "quickly" : "carefully", dm: PACES[pace].dm }, { label: "crew unpaid", dm: crewDM }] };
}

export function prospectRoll(belt: string, crew: readonly CrewMember[], crewDM: number, pace: Pace): { ok: boolean; effect: number; check: string; hours: number; who: string } {
  const { who, dms } = prospectDMs(crew, crewDM, pace);
  const c = check(`Prospecting ${belt} for a new field (${who})`, FIELD_TARGET, dms, "Prospecting");
  const { min, max } = PACES[pace];
  return { ok: c.success, effect: c.effect, check: describeCheck(c), hours: min + Math.floor(Math.random() * (max - min + 1)), who };
}

/**
 * How near a new field lies, round the ring, to the starport or the old field (fieldFromArc), by the prospecting's
 * Effect (the user's, 10 December 2026): AU, or null for anywhere on the ring further than the next band's 0.5 AU (a
 * weak find landing beside a good one's place beat it, the user found).
 */
export const fieldReach = (effect: number): number | null => effect >= 6 ? 0.05 : effect >= 4 ? 0.2 : effect >= 2 ? 0.5 : null;

/**
 * What a new field is measured from (the user's, 10 December 2026): a belt with a starport, the port (the belt's own
 * place, arc 0), so a good Effect finds rock near it; a belt without one, its field now. Radians round the ring.
 */
export const fieldFromArc = (belt: Body, field: { arc: number }): number => (portOf(belt) ? 0 : field.arc);

/** Where the new field lies, radians round the ring from the belt's place: `from`, the arc it is measured from (fieldFromArc). */
export function newFieldArc(effect: number, belt: { x: number; y: number }, from: number, r: () => number = Math.random): number {
  const radius = Math.hypot(belt.x, belt.y) || 1, reach = fieldReach(effect);
  // Not on top of it: a tenth of the reach at least. Anywhere: anywhere further round than 0.5 AU, either way.
  const far = Math.min(Math.PI, 0.5 / radius);
  const a = reach === null ? from + (r() < 0.5 ? -1 : 1) * (far + r() * (Math.PI - far))
    : from + (r() < 0.5 ? -1 : 1) * (0.1 + 0.9 * r()) * reach / radius;
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/* Mining ------------------------------------------------------------------------------------------------------------ */

/** An S-curve: 0 well below `mid`, `top` well above, half of it at `mid`; `width` sets how fast it climbs. */
const sCurve = (e: number, mid: number, width: number, top: number) => top / (1 + Math.exp(-(e - mid) / width));

/**
 * What a day's Effect digs, as shares of the day's tons (the user's S-curves, 7 December 2026). Each curve is the share
 * at that grade or better: Uncommon Ore or better climbs round Effect 3 to all of it; Crystals & Gems or better round
 * Effect 8 to 45%; Radioactives, at a site with traces, round 9.5 to 0.8% (a tenth of what it was: the user's, 29 December
 * 2026, after the year of mining made Cr376m), and none at Effect 6 or less. A good day
 * brings up little Common Ore (the user's): Effect 0, 78%; 2, 22%; 4, 2%. Uncommon peaks about Effect 4 (95%) and gives
 * way above it: Effect 6, 90% Uncommon, 9% Crystals & Gems; 9, 70% and 27%, and 3% Radioactives where there are
 * traces; 12, 58%, 35% and 7%.
 */
export function oreMix(effect: number, radio: boolean): Record<number, number> {
  const e = Math.max(0, effect);
  const better = sCurve(e, 1, 0.8, 1);
  const crystalsUp = Math.min(better, sCurve(e, 8, 1.5, 0.45));
  const radioactives = radio && e > 6 ? Math.min(crystalsUp, sCurve(e, 9.5, 1, 0.008)) : 0;
  return { [ORE.uncommon]: better - crystalsUp, [ORE.crystals]: crystalsUp - radioactives, [ORE.radioactives]: radioactives, [ORE.common]: 1 - better };
}

const GUNNERY: Way = { skill: "Gunner", spec: "turret", stats: ["DEX"] };

/**
 * Who works each drill turret (the user's, 10 December 2026): the gunner the weapons table puts on it; a turret with
 * none gets the best of the rest of the crew at Gunner (turret), untrained hands when the gunners run out, nobody
 * (DM-3) when the crew do. One to a turret (one gunner had worked them all at once).
 */
export function drillHands(crew: readonly CrewMember[], drills: readonly { gunner?: string }[]): Hand[] {
  const manned = new Set(drills.map((d) => d.gunner).filter((n): n is string => !!n));
  // Aboard and fit for duty, as at the guns (combat/ships.ts mountGunners).
  const fit = (m: CrewMember) => !m.refusing && !m.away && !unconscious(m);
  const spare = crew.filter((m) => fit(m) && !manned.has(m.name)).map((m) => handOf(m, GUNNERY)).sort(byHand);
  let i = 0;
  return drills.map((d) => {
    const m = d.gunner ? crew.find((c) => c.name === d.gunner && fit(c)) : undefined;
    return m ? handOf(m, GUNNERY) : spare[i++] ?? nobody("Gunner");
  });
}

/**
 * The mining checks' DMs: the drones' operator's (Electronics (remote ops), DEX) or a drill's gunner's (Gunner (turret),
 * DEX: `hand`, from drillHands), the site's chain DM, the crew's pay.
 */
export function mineDMs(crew: readonly CrewMember[], scan: BeltScan, site: Site, crewDM: number, tool: "drones" | "drill", hand0?: Hand): { who: string; dms: DM[] } {
  const hand = tool === "drones" ? bestHand(crew, { skill: "Electronics", spec: "remote ops", stats: ["DEX"] })
    : hand0 ?? bestHand(crew, GUNNERY);
  return { who: hand.name, dms: [...handDMs(hand), { label: site.survey ? "the prospecting" : "the scan", dm: siteDM(scan, site) }, { label: "crew unpaid", dm: crewDM }] };
}

/** A day's mining, rolled when the work is set going. `h`: the busy-clock hours from the start at which it ends. */
export interface MineDay {
  /**
   * The hours from the task's start at which the day begins and ends: a day is 24 hours unless the work ends in it (the
   * hold full, the rock dry, a mishap), when it ends at that hour (the user's, 9 December 2026: by the hour). Its tons
   * come at an even rate over it, so work stopped part-way keeps its share. `from` is missing in older saves: 24 hours
   * before `h`.
   */
  from?: number;
  h: number;
  date: string;
  /** Tons of each ore, by d66 (tenths of a ton). */
  tons: Record<number, number>;
  /** Tons of ore dug and left on the rock (Common, and Uncommon if the crew leave it): out of the site, not in the hold. */
  waste?: number;
  lines: string[];
  /** Drones lost, hull points lost, turrets whose drill was damaged; closed in with the drill. */
  lost?: number;
  hull?: number;
  hurt?: string[];
  closed?: true;
  /** Hours into the day the drill's ship closed in (1D after a failed try); missing, at once. */
  closedAt?: number;
  /** A mishap's lines: it ends the day at `h`, so work stopped before then never comes to it. */
  mishap?: string[];
  /** What was at work that day, for the bridge to show: the drones out, and the drills cutting (none while closing in). */
  work?: { drones: number; drills: number };
}

export interface MineResult {
  at: string; body: string; site: string; belt: string; days: MineDay[]; why: string;
  /** What was left on the rock, for the log: "Common Ore" when missing (saves from before Uncommon could be left). */
  leftOre?: string;
}

/** Why the ship can't mine at this site with this kit, or null. */
export function mineBlock(kit: Kit, site: Site, room: number): string | null {
  const drones = kit.droneSets * 5 - kit.dronesLost, drills = kit.drills.filter((d) => !d.faulty);
  if (drones <= 0 && !drills.length) {
    if (kit.droneSets > 0) return "Every mining drone has been lost: replace them at a starport";
    if (kit.drills.length) return "The laser drill is damaged: repair it first";
    return "No mining drones or laser drill aboard";
  }
  if (siteLeft(site) <= 0) return "Mined out";
  if (room < 0.1) return "The hold is full";
  return null;
}

/**
 * Up to `days` days' mining at a site, rolled now: each day stopping the work if the hold is full, the site mined out,
 * the scan gone stale, or a bad failure (Effect -6 or worse). `closed`: the ship has closed in on the rock already.
 */
export function planMining(o: {
  g: GameState; crew: readonly CrewMember[]; scan: BeltScan; site: Site; kit: Kit; days: number; room: number; closed: boolean; crewDM: number;
  /** Common Ore left on the rock, not taken aboard. */
  leaveCommon: boolean;
  /** Uncommon Ore left on the rock too. */
  leaveUncommon?: boolean;
  pilot: (extra: DM[]) => { ok: boolean; effect: number; text: string };
}): MineResult {
  const { g, crew, scan, site, kit, crewDM } = o;
  // The task chain (Core p63): the scan's DM, or an old survey's in its place, on every day's mining there (the user's):
  // mineDMs.
  let left = siteLeft(site), room = Math.round(o.room * 10) / 10, closed = o.closed, lost = kit.dronesLost;
  const hurt = new Set(kit.drills.filter((d) => d.faulty).map((d) => d.mount));
  const days: MineDay[] = [];
  const leaving = [...(o.leaveCommon ? [ORE.common] : []), ...(o.leaveUncommon ? [ORE.uncommon] : [])];
  let why = "";
  for (let i = 0; i < o.days; i++) {
    const from = 24 * i, endH = 24 * (i + 1), date = addDays(g.date, Math.floor((g.hour + endH) / 24));
    const day: MineDay = { from, h: endH, date, tons: {}, lines: [], work: { drones: Math.max(0, kit.droneSets * 5 - lost), drills: 0 } };
    // A mishap (Effect -6 or worse) comes at a random hour of the day, a graze closing in as she closes: the work up to
    // then counts, then it stops. Held until the day's end is known: the hold full or the rock dry first, it never comes.
    let bad = false, badAt = 24, mLost = 0, mHull = 0;
    const mHurt: string[] = [], mLines: string[] = [];
    const mishapAt = () => Math.random() * 24;
    const dig = (tons: number, effect: number) => {
      const mix = oreMix(effect, site.radio);
      for (const [k, share] of Object.entries(mix)) if (share > 0) day.tons[Number(k)] = (day.tons[Number(k)] ?? 0) + tons * share;
    };
    // Drones: each working one digs 1D.
    const drones = kit.droneSets * 5 - lost;
    if (drones > 0) {
      const m = mineDMs(crew, scan, site, crewDM, "drones");
      const c = check(`Mining drones (${m.who})`, DRONE_TARGET, m.dms);
      if (c.success) {
        const t = dice(drones);
        dig(t, c.effect);
        day.lines.push(`${describeCheck(c)}: ${drones} drones dug ${t} t.`);
      } else if (c.effect <= -6) {
        bad = true; badAt = Math.min(badAt, mishapAt()); mLost++;
        day.lines.push(`${describeCheck(c)}: trouble with the drones.`);
        mLines.push("A drone smashed against the rock and was lost.");
      } else day.lines.push(`${describeCheck(c)}: the drones dug nothing worth having.`);
    }
    // The laser drill: close in first (once at a site), then cut.
    const drills = kit.drills.filter((d) => !hurt.has(d.mount));
    if (drills.length) {
      let ready = closed, delay = 0;
      if (!closed) {
        const p = o.pilot([]);
        if (p.ok) { closed = true; ready = true; day.closed = true; day.lines.push(`Closing in on the rock: ${p.text}.`); }
        else if (p.effect <= -6) {
          // She grazes it as she closes, 1D hours in: the drill never starts.
          const hull = d6(); bad = true; badAt = Math.min(badAt, spanD(1)); mHull += hull;
          day.lines.push(`Closing in on the rock: ${p.text}.`);
          mLines.push(`She grazed the rock closing in: ${hullLoss(hull)}.`);
        } else {
          // A failed try costs 1D hours (the user's, 9 December 2026; it was the day), then she is in and the drill starts.
          delay = spanD(1); closed = true; ready = true; day.closed = true; day.closedAt = delay;
          day.lines.push(`Closing in on the rock: ${p.text}; ${hoursText(delay)} getting in close, then the drill started.`);
        }
      }
      if (ready) day.work!.drills = drills.length;
      const hands = drillHands(crew, drills);
      if (ready) for (const [n, d] of drills.entries()) {
        const m = mineDMs(crew, scan, site, crewDM, "drill", hands[n]);
        const c = check(`Laser drill, ${d.mount} (${m.who})`, DRILL_TARGET, m.dms, "Laser drills");
        if (c.success) {
          // A day's cut, less the hours spent getting in close.
          const t = dice(2) + 2 * (d.count - 1), cut = Math.round(t * (24 - delay) / 24 * 10) / 10;
          dig(cut, c.effect);
          day.lines.push(`${describeCheck(c)}: the drill cut ${cut} t${delay ? ` in ${hoursText(24 - delay)}` : ""}.`);
        } else if (c.effect <= -6) {
          bad = true; badAt = Math.min(badAt, delay + Math.random() * (24 - delay)); mHurt.push(d.mount);
          day.lines.push(`${describeCheck(c)}: trouble with the drill in the ${d.mount.toLowerCase()}.`);
          mLines.push(`The drill in the ${d.mount.toLowerCase()} burnt out, damaged.`);
        } else day.lines.push(`${describeCheck(c)}: the drill cut nothing worth having.`);
      }
    }
    // Radioactives come in lumps of a tenth of a ton: so little of a day's ore would always round down to none, so whether there is
    // one more is by the dice, and it is the Crystals & Gems there are less of.
    const hot = day.tons[ORE.radioactives];
    if (hot) { const lumps = Math.floor(hot * 10 + Math.random()) / 10, gems = day.tons[ORE.crystals] ?? 0; day.tons[ORE.radioactives] = Math.min(lumps, hot + gems); day.tons[ORE.crystals] = Math.max(0, gems + hot - lumps); }
    // What the day dug, as far as the site and the hold go: the ore the crew leave on the rock (Common, Uncommon or
    // both), the rest aboard. The work stops when the site runs dry, or when the hold is full.
    const dug = Object.values(day.tons).reduce((a, b) => a + b, 0);
    let dropped = 0;
    for (const k of leaving) { dropped += day.tons[k] ?? 0; delete day.tons[k]; }
    // A mishap ends the day at its hour: what was dug to then. Then the room and the rock: whichever runs out first ends
    // the day at that hour (the tons come at an even rate), and a mishap still to come never does.
    const kept = dug - dropped, share = dug > 0 ? kept / dug : 0, upTo = bad ? badAt / 24 : 1, dugBy = dug * upTo;
    const rock = Math.min(dugBy, left, share > 0 ? room / share : dugBy), scale = dug > 0 ? rock / dug : 0;
    if (bad && rock < dugBy - 1e-9) bad = false;
    const ends = dug > 0 ? scale : upTo;
    day.h = Math.round((from + Math.max(1 / 60, 24 * Math.min(upTo, ends))) * 60) / 60;
    // Dated when it ended, not when the whole day would have (the play-tests, 29 December 2026: logged a day ahead).
    day.date = addDays(g.date, Math.floor((g.hour + day.h) / 24));
    if (bad) {
      if (mLost) { lost += mLost; day.lost = mLost; }
      if (mHull) day.hull = mHull;
      if (mHurt.length) { for (const m of mHurt) hurt.add(m); day.hurt = mHurt; }
      day.mishap = mLines;
    }
    for (const k of Object.keys(day.tons)) {
      const t = Math.floor(day.tons[Number(k)]! * scale * 10) / 10;
      if (t > 0) day.tons[Number(k)] = t; else delete day.tons[Number(k)];
    }
    // The tenths lost rounding each ore taken aboard down: left on the rock with the Common Ore, or else Common Ore aboard.
    const short = Math.round((Math.floor(kept * scale * 10) / 10 - Object.values(day.tons).reduce((a, b) => a + b, 0)) * 10) / 10;
    if (!o.leaveCommon && short > 0) day.tons[ORE.common] = Math.round(((day.tons[ORE.common] ?? 0) + short) * 10) / 10;
    const got = Object.values(day.tons).reduce((a, b) => a + b, 0), waste = Math.round((rock - got) * 10) / 10;
    if (leaving.length && waste > 0) day.waste = waste;
    left = Math.round((left - rock) * 10) / 10; room = Math.round((room - got) * 10) / 10;
    days.push(day);
    if (bad) { why = "a bad failure"; break; }
    if (left <= 0) { why = `${site.name} is mined out`; break; }
    // Less than a ton of room: not worth another day.
    if (room < 1) { why = "the hold is full"; break; }
    if (kit.droneSets * 5 - lost <= 0 && !kit.drills.some((d) => !hurt.has(d.mount))) { why = "nothing left to mine with"; break; }
  }
  const leftOre = o.leaveCommon && o.leaveUncommon ? "Common and Uncommon Ore" : o.leaveUncommon ? "Uncommon Ore" : "Common Ore";
  return { at: g.at, body: scan.body, site: site.id, belt: scan.belt, days, why, leftOre };
}

/** "12.4 t: 9.1 t Common Ore, 3.3 t Uncommon Ore" */
export function oreText(tons: Record<number, number>): string {
  const parts = [ORE.radioactives, ORE.crystals, ORE.uncommon, ORE.common].filter((k) => (tons[k] ?? 0) > 0)
    .map((k) => `${fmtTons(tons[k]!)} t ${ORE_NAME[k]}`);
  const all = Object.values(tons).reduce((a, b) => a + b, 0);
  return parts.length ? `${fmtTons(all)} t: ${parts.join(", ")}` : "nothing";
}
/** Tons to a tenth, with thousands separators. */
export const fmtTons = (t: number) => (Math.round(t * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });

/** The work's label on the HUD. */
export const miningLabel = (site: string, belt: string) => `Mining ${site}, ${belt}`;

/** The task for a run of mining days: as long as the days rolled. */
export function miningTask(r: MineResult, siteName: string): Omit<Task, "startH"> {
  // As long as the work goes on: to the hour the last day ends (the user's, 9 December 2026; whole days before).
  return { kind: "mine", label: miningLabel(siteName, r.belt), hours: Math.max(1 / 60, r.days[r.days.length - 1]?.h ?? 1), prospect: { kind: "mine", ...r } };
}

/** Replace the mining drones lost, at a starport: Cr200,000 each. A string if none are lost or the account is short. */
export function replaceDrones(g: GameState): GameState | string {
  const n = g.ship.dronesLost ?? 0, cost = n * DRONE_PRICE;
  if (n <= 0) return "No mining drones are missing.";
  const short = cantAfford(g, cost);
  if (short) return short;
  const { dronesLost: _gone, ...ship } = g.ship;
  return { ...g, ship: { ...ship, credits: ship.credits - cost, books: booked(ship, "equipment", -cost), log: logged(g, `Replaced ${plural(n, "mining drone")}: ${cr(cost)}.`) } };
}

/** What a prospecting task carries, to be put on the ship when it is done (arrive.ts settle). */
export type ProspectTask =
  | { kind: "scan"; scan: BeltScan }
  /** Prospecting for a new field: where it lies, if found (background work: fastforward.ts Background). */
  | { kind: "field"; at: string; body: string; ok: boolean; arc: number; n: number; effect: number; who: string }
  /** A site's survey, in a save from before 10 December 2026. */
  | { kind: "survey"; at: string; body: string; site: string; effect: number; who: string }
  | ({ kind: "mine" } & MineResult);

/**
 * Mined ore into the hold: one lot of each ore a system, whichever of its belts and fields it came from (the user's, 10
 * December 2026: a lot for each field filled the market with rows of the same ore), added to any already there; lots
 * split that way before are merged as more is stowed.
 */
function stow(hold: Lot[], tons: Record<number, number>, at: string, belt: string, date: string): Lot[] {
  const same = (l: Lot, d66: number) => l.kind === "goods" && l.d66 === d66 && l.mined !== undefined && l.from === at && !l.hidden && !l.mission;
  let out = [...hold];
  for (const [k, t] of Object.entries(tons)) {
    const d66 = Number(k), lots = out.filter((l) => same(l, d66)) as Extract<Lot, { kind: "goods" }>[];
    const was = tonsOf(lots);
    const lot: Lot = lots[0] ? { ...lots[0], tons: Math.round((was + t) * 10) / 10 }
      : { kind: "goods", d66, name: ORE_NAME[d66]!, tons: Math.round(t * 10) / 10, paid: 0, from: at, bought: date, mined: belt };
    const i = lots[0] ? out.indexOf(lots[0]) : -1;
    out = out.filter((l) => !lots.includes(l as Extract<Lot, { kind: "goods" }>));
    out.splice(i >= 0 ? Math.min(i, out.length) : out.length, 0, lot);
  }
  return out;
}

/**
 * Prospecting's tasks done: a belt's scan kept (a failure again leaves a scan that holds standing), a survey on its
 * site, a run of mining days (those the task ran to: stopped early, the rest are dropped) into the hold and on the
 * site, with what went wrong. The ship as it is after the other results; what changed, and lines for the log and HUD.
 */
export function prospectAfter(ship: ShipState, done: readonly Omit<Task, "kind">[], date: string, at: string, hullPoints: number): { ship: Partial<ShipState>; log: string[]; hud: string[] } | null {
  const tasks = done.filter((k) => k.prospect);
  if (!tasks.length) return null;
  let belts = [...(ship.belts ?? [])], fields = [...(ship.fields ?? [])], hold = ship.hold, condition = ship.condition, faults = [...(ship.faults ?? [])];
  let lost = ship.dronesLost ?? 0, loc = ship.loc;
  const log: string[] = [], hud: string[] = [];
  const withSite = (a: string, body: string, id: string, f: (s: Site) => Site) => {
    belts = belts.map((s) => (s.at === a && s.body === body ? { ...s, sites: s.sites.map((x) => (x.id === id ? f(x) : x)) } : s));
  };
  for (const k of tasks) {
    const p = k.prospect!;
    if (p.kind === "scan") {
      const prev = belts.find((s) => s.at === p.scan.at && s.body === p.scan.body);
      if (!p.scan.ok && prev && scanHolds(prev, date)) continue;
      // Made of a field since replaced: its sites went with it.
      const cur = fields.find((f) => f.at === p.scan.at && f.body === p.scan.body);
      if (cur && p.scan.arc !== undefined && Math.abs(cur.arc - p.scan.arc) > 1e-9) continue;
      belts = [p.scan, ...belts.filter((s) => s !== prev)].slice(0, 60);
    } else if (p.kind === "field") {
      // A new field: it replaces the belt's last, and that field's sites go with it (the user's, 10 December 2026). A
      // ship holding at one of them is left where she was, in open space.
      if (!p.ok) continue;
      fields = [{ at: p.at, body: p.body, arc: p.arc, n: p.n, date, effect: p.effect, who: p.who }, ...fields.filter((f) => !(f.at === p.at && f.body === p.body))].slice(0, 60);
      belts = belts.filter((s) => !(s.at === p.at && s.body === p.body));
      if (at === p.at && loc.rock && loc.body === p.body) { const { rock: _r, closed: _c, ...rest } = loc; loc = rest; }
    } else if (p.kind === "survey") {
      withSite(p.at, p.body, p.site, (s) => ({ ...s, survey: { effect: p.effect, date, who: p.who }, seenTons: true, seenRadio: true, worked: false }));
    } else {
      // The days the task ran to, and its share of a day it was stopped part-way through (the tons come at an even
      // rate over a day: the user's, 9 December 2026; a day not finished used to dig nothing). A mishap ends its day, so a
      // day stopped short never comes to it.
      const ran = p.days.filter((d) => d.h <= k.hours + 1e-6);
      const part = p.days.find((d) => d.h > k.hours + 1e-6 && (d.from ?? d.h - 24) < k.hours - 1e-6);
      const all: Record<number, number> = {};
      let waste = 0;
      for (const d of ran) {
        waste += d.waste ?? 0;
        for (const [o, t] of Object.entries(d.tons)) all[Number(o)] = (all[Number(o)] ?? 0) + t;
        log.push(...[...d.lines, ...(d.mishap ?? [])].map((l) => `${d.date} ${l}`));
        if (d.lost) lost += d.lost;
        if (d.hull) condition = Math.max(0, condition - d.hull / hullPoints);
        for (const m of d.hurt ?? []) faults.push({ id: `${d.date}-drill-${m}`, kind: "weapon", mount: m, since: d.date, severity: 1, text: `The laser drill in the ${m.toLowerCase()} burnt out mining: DM-1 to attacks with it, and it can't mine until mended` } as Fault);
        if (d.closed && loc.rock === p.site) loc = { ...loc, closed: true };
      }
      if (part) {
        const from = part.from ?? part.h - 24, frac = Math.max(0, Math.min(1, (k.hours - from) / (part.h - from)));
        for (const [o, t] of Object.entries(part.tons)) { const x = Math.floor(t * frac * 10) / 10; if (x > 0) all[Number(o)] = Math.round(((all[Number(o)] ?? 0) + x) * 10) / 10; }
        waste += Math.floor((part.waste ?? 0) * frac * 10) / 10;
        log.push(...part.lines.map((l) => `${date} ${l}`));
        if (part.closed && k.hours - from >= (part.closedAt ?? 0) && loc.rock === p.site) loc = { ...loc, closed: true };
      }
      if (!ran.length && !Object.keys(all).length && waste < 0.1) { log.push(`${date} Mining at ${p.belt} stopped before anything was dug.`); continue; }
      const got = Object.values(all).reduce((a, b) => a + b, 0);
      hold = stow(hold, all, at, p.belt, date);
      let siteName = "";
      withSite(p.at, p.body, p.site, (s) => {
        siteName = s.name;
        const mined = Math.round((s.mined + got + waste) * 10) / 10;
        return { ...s, mined, seenRadio: true, worked: true, ...(mined >= s.tons - 0.05 ? { seenTons: true as const } : {}) };
      });
      const stopped = ran.length < p.days.length ? "stopped" : p.why;
      const line = `${hoursText(k.hours)} mining ${siteName}, ${p.belt}: ${oreText(all)}${waste >= 0.1 ? `; ${fmtTons(waste)} t of ${p.leftOre ?? "Common Ore"} left on the rock` : ""}${stopped ? ` (${stopped})` : ""}.`;
      // Dated by the last day dug (the log reads newest first: the job's start date put it below its own days' dice).
      log.push(`${part ? date : ran[ran.length - 1]?.date ?? date} ${line}`);
      hud.push(line);
      const site = belts.find((s) => s.at === p.at && s.body === p.body)?.sites.find((s) => s.id === p.site);
      if (site && !site.survey && ran.length) hud.push(site.radio ? `${site.name} shows radioactive traces.` : `${site.name} shows no radioactive traces.`);
      if (lost > (ship.dronesLost ?? 0)) hud.push("A mining drone was lost: replace it at a starport.");
    }
  }
  return { ship: { belts, fields, hold, condition, faults, loc, ...(lost ? { dronesLost: lost } : {}) }, log: log.reverse(), hud };
}

/** The site's prospects in words, for its panel (no DMs: the user's, 7 December 2026): the scan's, or an old survey's. */
export function prospectsText(scan: BeltScan, site: Site): string {
  return `Prospects ${prospectsWord(siteDM(scan, site))}, from ${site.survey ? "its survey" : "the scan"}: ${chainText(siteEffect(scan, site))}`;
}

/** Scan a belt's field for sites: rolled now, the sites marked when it is done. */
export function scanField(g: GameState, crew: readonly CrewMember[], belt: Body): GameState {
  const kit = kitOf(g, crew), f = fieldOf(g, belt), s = beltScanRoll(f.name, crew, kit, moraleDM(g), undefined, f.effect);
  const suite = kit.suite && kit.densitometer;
  const sites = s.ok ? newSites(`${g.at}|${belt.key}|${g.date}|${Math.floor(Math.random() * 1e6)}`, fieldPlace(belt, f.arc), suite, s.effect) : [];
  const prev = beltScanOf(g, g.at, belt.key), stands = !s.ok && scanHolds(prev, g.date);
  const line = `${s.check}: ${s.ok ? `${sites.length} sites round ${f.name}, prospects ${prospectsWord(chainDM(s.effect))} (${chainText(s.effect)})${suite ? "; the mineral detection suite shows what each holds" : ""}, marked on Piloting's map`
    : stands ? `nothing more to be made of it: the scan of ${prev!.date} stands` : "nothing to be made of it"}.`;
  return quickened(addTask(g, { kind: "beltscan", label: `Scanning ${f.name}`, hours: s.minutes / 60, onTheWay: true, hud: true, log: `${logDate(g)} ${line}`,
    prospect: { kind: "scan", scan: { at: g.at, body: belt.key, belt: f.name, date: g.date, ok: s.ok, effect: s.effect, arc: f.arc, ...(suite ? { suite: true as const } : {}), sites } } }));
}

/**
 * Prospecting for a new field on the belt picked (the user's, 10 December 2026): rolled now, where it lies by the Effect
 * and where the ship is; found when it is done, replacing the belt's field and its sites. Office work, in the background
 * (fastforward.ts Background): it holds nothing and fast-forwards nothing. `bodies`: the system's, now.
 */
export function seekField(g: GameState, crew: readonly CrewMember[], picked: Body, bodies: readonly Body[], pace: Pace): GameState {
  const f0 = fieldOf(g, picked), name = beltNameOf(picked);
  const r = prospectRoll(name, crew, moraleDM(g), pace);
  // Measured from the starport, on a belt with one; else from the field now (the user's, 10 December 2026).
  const belt = bodyByKey(bodies, picked.key) ?? picked, from = fieldFromArc(belt, f0);
  const arc = newFieldArc(r.effect, belt, from), at = fieldPlace(belt, arc), o = fieldPlace(belt, from), n = f0.n + 1;
  const fname = `${name} field ${n}`, au = Math.hypot(at.x - o.x, at.y - o.y);
  const line = `${r.check}: ${r.ok ? `found ${fname}, ${au.toFixed(2)} AU from ${portOf(belt) ? "the starport" : f0.name}, ${chainText(r.effect)} to its scan; ${f0.name} and its sites given up` : "no field worth working found"}.`;
  const job = { label: `${PACES[pace].label.replace("Prospect", "Prospecting")} ${name} (${r.who})`, until: clockHours(now(g)) + r.hours, hud: true, log: line,
    prospect: { kind: "field" as const, at: g.at, body: picked.key, ok: r.ok, arc, n, effect: r.effect, who: r.who } };
  return { ...g, ship: { ...g.ship, background: [...(g.ship.background ?? []), job] } };
}

/** Mine the site the ship is at for so many days, or until the hold is full. A string: why not; null: no site here. */
export function mineHere(g0: GameState, crew: readonly CrewMember[], days: number): GameState | string | null {
  const h = siteHere(g0);
  if (!h) return null;
  const kit = kitOf(g0, crew), room = SHIP.cargoCapacity - cargoTons(g0), why = mineBlock(kit, h.site, room);
  if (why) return `${why}.`;
  const r = planMining({ g: now(g0), crew: crew, scan: h.scan, site: h.site, kit, days, room, closed: !!g0.ship.loc.closed, crewDM: moraleDM(g0), leaveCommon: !g0.ship.keepCommon, leaveUncommon: !!g0.ship.leaveUncommon,
    pilot: (extra) => pilotCheck(g0, crew, CLOSE_TARGET, extra) });
  // Mining starts fast-forwarded, as lying in wait does (the user's, 9 December 2026): a day or a month of it is only waiting.
  const g1 = addTask(g0, miningTask(r, h.site.name)), k = g1.ship.busy?.tasks.find((t) => t.prospect?.kind === "mine");
  return k && !fastForwarding(g1).busy ? fastForwardTask(g1, k) : g1;
}

/** The ship's prospecting kit as she is now: sensors, drones (less those lost), laser drills (and whether each works). */
export function kitOf(g: GameState, crew: readonly CrewMember[]): Kit {
  const sh = ourShip(g, crew);
  const faults = (g.ship.faults ?? []).filter((f) => f.kind === "weapon"), gunners = mountGunners(crew);
  return {
    sensorDM: SHIP.sensorDM,
    densitometer: SHIP.sensors === "improved" || SHIP.sensors === "advanced",
    suite: SHIP.mineralSuite,
    damagedSensors: (g.ship.quirks ?? []).includes("sensors"),
    droneSets: SHIP.miningDrones,
    dronesLost: Math.min(g.ship.dronesLost ?? 0, SHIP.miningDrones * 5),
    drills: sh.mounts.map((m, i) => ({ m, i })).filter(({ m }) => m.groups.some((x) => x.kind === "laserDrill")).map(({ m, i }) => ({
      mount: m.label,
      ...(gunners[i] ? { gunner: gunners[i]!.name } : {}),
      count: m.groups.filter((x) => x.kind === "laserDrill").reduce((t, x) => t + x.count, 0),
      faulty: m.state !== "ok" || faults.some((f) => f.mount === m.label),
    })),
  };
}
