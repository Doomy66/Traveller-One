/**
 * Prospecting a belt (the user's design, 6 and 7 December 2026, built on the books where they speak):
 *
 * 1. A Detailed Scan of the belt (Core p67, Electronics (sensors), Routine (6+), INT or EDU; 1D hours, the user's, 9 December 2026: the book's
 *    1D x 10 minutes is for a world, and a belt is far bigger) finds
 *    1D+1 sites round the ship's stretch of it, places Piloting can fly to and hold at. It is the first check of a task
 *    chain (Core p63): its Effect gives the DM every day's mining at a site takes, unless a survey replaces it (the
 *    user's: the book gives it to the next check only, and so it was for a day, 7 December 2026, until mining stopped
 *    paying). A
 *    densitometer (Improved or Advanced sensors) gives DM+1; a mineral detection suite (High Guard, Spacecraft Options:
 *    it "determines types of minerals present and their quantities") DM+2 instead, and shows each site's tonnage and
 *    whether it has radioactive traces. The DMs are house rules: the books give the kit, not a number.
 * 2. A survey of a site (optional, once a site): Science (planetology) or Profession (belter), whichever the crew is
 *    better at, Average (8+), 1D hours, INT or EDU. Only offered when someone aboard has one of them: most crews
 *    don't, and the user wanted no DM-3 for them. Its Effect replaces the scan's, and it shows the site's tonnage and
 *    radioactive traces. Its DM goes on every day's mining at the site, better or worse.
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
 * A site lasts 28 days from the scan, or until a new scan of the belt replaces it, or until it is mined out: it
 * holds 1D x 50 tons. The first day's mining shows whether it has radioactive traces; its tonnage, unless surveyed
 * or seen by the suite, shows when it runs dry.
 */
import type { CrewMember } from "./crew";
import type { Fault } from "./upkeep";
import type { GameState, ShipState, Lot, Task } from "./game";
import { addDays } from "./game";
import { dayOf } from "./universe";
import { bestHand, handOf, nobody, handDMs, skillOf, UNTRAINED, type DM, type Hand, type Way } from "./skills";
import { check, describeCheck, d6, dice, spanD, hoursText } from "./rules";
import { AU_KM } from "@planethex/gen/jump";

export const BELT_SCAN_TARGET = 6, SURVEY_TARGET = 8, DRONE_TARGET = 6, DRILL_TARGET = 8, CLOSE_TARGET = 6;
/** How long a belt scan's sites last (the user's): as long as a world's scan holds. */
export const SITE_DAYS = 28;
/** A drone lost, replaced at a starport (a set of five is MCr1). */
export const DRONE_PRICE = 200_000;
/** Near enough to a belt's place to scan it, km: its sites are found within this of it. */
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
  sites: Site[];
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
  /** Turrets carrying laser drills (their combat labels, as weapon faults name them), how many drills in each, and whether one is out of action. */
  drills: { mount: string; count: number; faulty: boolean }[];
}

/** The Task Chain table (Core p63): the DM one check's Effect gives the next. */
/** The most a task chain gives (Core p63): DM+3, for Effect 6 or more. */
export const CHAIN_MAX = 3;

export function chainDM(effect: number): number {
  return effect <= -6 ? -3 : effect <= -2 ? -2 : effect === -1 ? -1 : effect === 0 ? 1 : effect <= 5 ? 2 : 3;
}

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
  const sign = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n)}`;
  const dm = chainDM(effect);
  return `Effect ${sign(effect)} → DM${sign(dm)}${dm === CHAIN_MAX ? ", the maximum" : ""}`;
}

/** Whether a site has been mined a day already, so the chain's DM is spent (sites mined before the flag count by their tons). */
export const siteWorked = (site: Site): boolean => site.worked ?? site.mined > 0;

/** The date a scan's sites go stale. */
export const scanUntil = (scan: BeltScan): string => addDays(scan.date, SITE_DAYS);
/** Whether a belt scan holds: it succeeded and is under 28 days old. */
export const scanHolds = (scan: BeltScan | undefined, today: string): boolean => !!scan && scan.ok && dayOf(today) <= dayOf(scanUntil(scan));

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

/** Who scans a belt for sites, and the check's DMs: the operator's, the sensors and their kit, the crew's pay. */
export function scanDMs(crew: readonly CrewMember[], kit: Kit, crewDM: number, op?: CrewMember): { who: string; dms: DM[] } {
  const hand: Hand = op ? bestHand([op], { skill: "Electronics", spec: "sensors", stats: ["INT", "EDU"] })
    : bestHand(crew, { skill: "Electronics", spec: "sensors", stats: ["INT", "EDU"] });
  return { who: hand.name, dms: [
    ...handDMs(hand),
    { label: "sensors", dm: kit.sensorDM },
    { label: kit.suite ? "mineral detection suite" : "densitometer", dm: kit.suite && kit.densitometer ? 2 : kit.densitometer ? 1 : 0 },
    { label: "damaged sensors", dm: kit.damagedSensors ? -1 : 0 },
    { label: "crew unpaid", dm: crewDM },
  ] };
}

export function beltScanRoll(belt: string, crew: readonly CrewMember[], kit: Kit, crewDM: number, op?: CrewMember): BeltScanRoll {
  const { who, dms } = scanDMs(crew, kit, crewDM, op);
  const c = check(`Scan of ${belt} for sites (${who})`, BELT_SCAN_TARGET, dms);
  return { ok: c.success, effect: c.effect, check: describeCheck(c), minutes: spanD(1) * 60, who };
}

/**
 * The sites a scan finds: 1D+1, each a few hundred thousand to three million km along the belt from its place, 1D x 50
 * tons, radioactive traces on 1 or 2 on 1D. `along`: the belt's direction at its place (a unit vector, AU).
 * The scan's Effect counts too (the user's, 9 December 2026): a site more at Effect 4+; each site's tons x (1 +
 * Effect/13.5); and traces on 1D of 2 + Effect/7 or less (rounded down), at most 5. (First tons x (1 + Effect/6) and
 * traces on 2 + Effect/3: too high, the user said, what Effect 4 gave should come at Effect 9.)
 */
export function newSites(id: string, along: { x: number; y: number }, suite: boolean, effect = 0, r: () => number = Math.random): Site[] {
  const d = () => 1 + Math.floor(r() * 6);
  const e = Math.max(0, effect), bigger = 1 + e / 13.5, traces = Math.min(5, 2 + Math.floor(e / 7));
  const n = d() + 1 + (e >= 4 ? 1 : 0), out: Site[] = [];
  const out0 = { x: along.y, y: -along.x };
  for (let k = 0; k < n; k++) {
    // Spread along the belt, both ways, and a little in or out of it.
    const side = k % 2 === 0 ? 1 : -1, km = (400_000 + r() * 2_600_000) * side, off = (r() - 0.5) * 300_000;
    const rel = { x: (along.x * km + out0.x * off) / AU_KM, y: (along.y * km + out0.y * off) / AU_KM };
    const radio = d() <= traces;
    out.push({ id: `${id}|${k}`, name: `Site ${String.fromCharCode(65 + k)}`, rel, tons: Math.round(d() * 50 * bigger), mined: 0, radio,
      ...(suite ? { seenTons: true as const, seenRadio: true as const } : {}) });
  }
  return out;
}

/* The survey -------------------------------------------------------------------------------------------------------- */

/** Who would survey a site: the crew's best at Science (planetology) or Profession (belter); null if nobody has either. */
export function surveyor(crew: readonly CrewMember[]): Hand | null {
  const ways: Way[] = [{ skill: "Science", spec: "planetology", stats: ["INT", "EDU"] }, { skill: "Profession", spec: "belter", stats: ["INT", "EDU"] }];
  // Only someone with one of the skills: Jack-of-all-Trades alone doesn't make a surveyor.
  const able = crew.filter((m) => ways.some((w) => skillOf(m, w.skill, w.spec) > UNTRAINED));
  return able.length ? bestHand(able, ways) : null;
}

/** Who would prospect a site, and the check's DMs; null if nobody aboard has the skill. */
export function surveyDMs(crew: readonly CrewMember[], scan: BeltScan, crewDM: number): { who: string; dms: DM[] } | null {
  const hand = surveyor(crew);
  // The task chain (Core p63): the scan's Effect gives the prospecting its DM, as prospecting's gives the mining its own.
  return hand ? { who: hand.name, dms: [...handDMs(hand), { label: "the scan", dm: chainDM(scan.effect) }, { label: "crew unpaid", dm: crewDM }] } : null;
}

export function surveyRoll(site: Site, scan: BeltScan, crew: readonly CrewMember[], crewDM: number): { ok: boolean; effect: number; check: string; hours: number; who: string } | null {
  const hand = surveyor(crew);
  if (!hand) return null;
  const c = check(`Prospecting ${site.name}, ${scan.belt} (${hand.name})`, SURVEY_TARGET, surveyDMs(crew, scan, crewDM)!.dms);
  return { ok: c.success, effect: c.effect, check: describeCheck(c), hours: spanD(1), who: hand.name };
}

/* Mining ------------------------------------------------------------------------------------------------------------ */

/** An S-curve: 0 well below `mid`, `top` well above, half of it at `mid`; `width` sets how fast it climbs. */
const sCurve = (e: number, mid: number, width: number, top: number) => top / (1 + Math.exp(-(e - mid) / width));

/**
 * What a day's Effect digs, as shares of the day's tons (the user's S-curves, 7 December 2026). Each curve is the share
 * at that grade or better: Uncommon Ore or better climbs round Effect 3 to all of it; Crystals & Gems or better round
 * Effect 8 to 45%; Radioactives, at a site with traces, round 9.5 to 8%, and none at Effect 6 or less. A good day
 * brings up little Common Ore (the user's): Effect 0, 78%; 2, 22%; 4, 2%. Uncommon peaks about Effect 4 (95%) and gives
 * way above it: Effect 6, 90% Uncommon, 9% Crystals & Gems; 9, 70% and 27%, and 3% Radioactives where there are
 * traces; 12, 58%, 35% and 7%.
 */
export function oreMix(effect: number, radio: boolean): Record<number, number> {
  const e = Math.max(0, effect);
  const better = sCurve(e, 1, 0.8, 1);
  const crystalsUp = Math.min(better, sCurve(e, 8, 1.5, 0.45));
  const radioactives = radio && e > 6 ? Math.min(crystalsUp, sCurve(e, 9.5, 1, 0.08)) : 0;
  return { [ORE.uncommon]: better - crystalsUp, [ORE.crystals]: crystalsUp - radioactives, [ORE.radioactives]: radioactives, [ORE.common]: 1 - better };
}

/**
 * The mining checks' DMs: the drones' operator's (Electronics (remote ops), DEX) or a drill's gunner's (Gunner (turret),
 * DEX), the site's chain DM, the crew's pay. Each drill turret has a gunner of its own (the user's, 10 December 2026: one
 * gunner had worked them all at once): `nth` 0 the best Gunner (turret) aboard, 1 the next, and so on, untrained hands
 * when the gunners run out, nobody (DM-3) when the crew do.
 */
export function mineDMs(crew: readonly CrewMember[], scan: BeltScan, site: Site, crewDM: number, tool: "drones" | "drill", nth = 0): { who: string; dms: DM[] } {
  const gunnery: Way = { skill: "Gunner", spec: "turret", stats: ["DEX"] };
  const hand = tool === "drones" ? bestHand(crew, { skill: "Electronics", spec: "remote ops", stats: ["DEX"] })
    : nth === 0 ? bestHand(crew, gunnery)
    : crew.filter((m) => !m.refusing).map((m) => handOf(m, gunnery)).sort((a, b) => b.dm - a.dm)[nth] ?? nobody("Gunner");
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
  // The task chain (Core p63): the scan's DM, or the survey's in its place, on every day's mining there (the user's):
  // mineDMs.
  const until = dayOf(scanUntil(scan));
  let left = siteLeft(site), room = Math.round(o.room * 10) / 10, closed = o.closed, lost = kit.dronesLost;
  const hurt = new Set(kit.drills.filter((d) => d.faulty).map((d) => d.mount));
  const days: MineDay[] = [];
  const leaving = [...(o.leaveCommon ? [ORE.common] : []), ...(o.leaveUncommon ? [ORE.uncommon] : [])];
  let why = "";
  for (let i = 0; i < o.days; i++) {
    const from = 24 * i, endH = 24 * (i + 1), date = addDays(g.date, Math.floor((g.hour + endH) / 24));
    if (i > 0 && dayOf(addDays(g.date, Math.floor((g.hour + 24 * i) / 24))) > until) { why = `the scan's sites went stale on ${scanUntil(scan)}`; break; }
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
          mLines.push(`She grazed the rock closing in: ${hull} hull point${hull === 1 ? "" : "s"} lost.`);
        } else {
          // A failed try costs 1D hours (the user's, 9 December 2026; it was the day), then she is in and the drill starts.
          delay = spanD(1); closed = true; ready = true; day.closed = true; day.closedAt = delay;
          day.lines.push(`Closing in on the rock: ${p.text}; ${hoursText(delay)} getting in close, then the drill started.`);
        }
      }
      if (ready) day.work!.drills = drills.length;
      if (ready) for (const [n, d] of drills.entries()) {
        const m = mineDMs(crew, scan, site, crewDM, "drill", n);
        const c = check(`Laser drill, ${d.mount} (${m.who})`, DRILL_TARGET, m.dms);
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
    .map((k) => `${fmt(tons[k]!)} t ${ORE_NAME[k]}`);
  const all = Object.values(tons).reduce((a, b) => a + b, 0);
  return parts.length ? `${fmt(all)} t: ${parts.join(", ")}` : "nothing";
}
const fmt = (t: number) => (Math.round(t * 10) / 10).toLocaleString(undefined, { maximumFractionDigits: 1 });

/** The work's label on the HUD. */
export const miningLabel = (site: string, belt: string) => `Mining ${site}, ${belt}`;

/** The task for a run of mining days: as long as the days rolled. */
export function miningTask(r: MineResult, siteName: string): Omit<Task, "startH"> {
  // As long as the work goes on: to the hour the last day ends (the user's, 9 December 2026; whole days before).
  return { label: miningLabel(siteName, r.belt), hours: Math.max(1 / 60, r.days[r.days.length - 1]?.h ?? 1), prospect: { kind: "mine", ...r } };
}

/** Replace the mining drones lost, at a starport: Cr200,000 each. Null if none are lost or the account is short. */
export function replaceDrones(g: GameState): GameState | null {
  const n = g.ship.dronesLost ?? 0, cost = n * DRONE_PRICE;
  if (n <= 0 || g.ship.credits < cost) return null;
  const { dronesLost: _gone, ...ship } = g.ship;
  return { ...g, ship: { ...ship, credits: ship.credits - cost, log: [`${g.date} Replaced ${n} mining drone${n === 1 ? "" : "s"}: Cr${cost.toLocaleString()}.`, ...(ship.log ?? [])].slice(0, 500) } };
}

/** What a prospecting task carries, to be put on the ship when it is done (game.ts). */
export type ProspectTask =
  | { kind: "scan"; scan: BeltScan }
  | { kind: "survey"; at: string; body: string; site: string; effect: number; who: string }
  | ({ kind: "mine" } & MineResult);

/** Mined ore into the hold: one lot a grade a site, added to any already there. */
function stow(hold: Lot[], tons: Record<number, number>, at: string, belt: string, date: string): Lot[] {
  const out = [...hold];
  for (const [k, t] of Object.entries(tons)) {
    const d66 = Number(k), i = out.findIndex((l) => l.kind === "goods" && l.d66 === d66 && l.mined === belt && l.from === at && !l.hidden && !l.mission);
    if (i >= 0) { const l = out[i]!; out[i] = { ...l, tons: Math.round((l.tons + t) * 10) / 10 }; }
    else out.push({ kind: "goods", d66, name: ORE_NAME[d66]!, tons: Math.round(t * 10) / 10, paid: 0, from: at, bought: date, mined: belt });
  }
  return out;
}

/**
 * Prospecting's tasks done: a belt's scan kept (a failure again leaves a scan that holds standing), a survey on its
 * site, a run of mining days (those the task ran to: stopped early, the rest are dropped) into the hold and on the
 * site, with what went wrong. The ship as it is after the other results; what changed, and lines for the log and HUD.
 */
export function prospectAfter(ship: ShipState, done: readonly Task[], date: string, at: string, hullPoints: number): { ship: Partial<ShipState>; log: string[]; hud: string[] } | null {
  const tasks = done.filter((k) => k.prospect);
  if (!tasks.length) return null;
  let belts = [...(ship.belts ?? [])], hold = ship.hold, condition = ship.condition, faults = [...(ship.faults ?? [])];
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
      belts = [p.scan, ...belts.filter((s) => s !== prev)].slice(0, 60);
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
        log.push(...part.lines.map((l) => `${part.date} ${l}`));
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
      const line = `${hoursText(k.hours)} mining ${siteName}, ${p.belt}: ${oreText(all)}${waste >= 0.1 ? `; ${fmt(waste)} t of ${p.leftOre ?? "Common Ore"} left on the rock` : ""}${stopped ? ` (${stopped})` : ""}.`;
      log.push(`${date} ${line}`);
      hud.push(line);
      const site = belts.find((s) => s.at === p.at && s.body === p.body)?.sites.find((s) => s.id === p.site);
      if (site && !site.survey && ran.length) hud.push(site.radio ? `${site.name} shows radioactive traces.` : `${site.name} shows no radioactive traces.`);
      if (lost > (ship.dronesLost ?? 0)) hud.push("A mining drone was lost: replace it at a starport.");
    }
  }
  return { ship: { belts, hold, condition, faults, loc, ...(lost ? { dronesLost: lost } : {}) }, log: log.reverse(), hud };
}

/** The site's prospects in words, for its panel (no DMs: the user's, 7 December 2026): the survey's, else the scan's. */
export function prospectsText(scan: BeltScan, site: Site): string {
  return `Prospects ${prospectsWord(siteDM(scan, site))}, from ${site.survey ? "prospecting" : "the scan"}: ${chainText(siteEffect(scan, site))}`;
}
