/**
 * Contacts, patrons and rumours (the user's design, 23 November 2026), on Comms' Contacts tab.
 *
 * The book (Core Rulebook pp90-93): Patrons "employ the Travellers and give them missions", rolled on the Random
 * Patron and Random Mission tables (d66); the reward "a few hundred or a few thousand Credits", or a favour.
 * Gathering rumours is an Average (8+) Carouse check (p63's example: Difficult for something particular); on the
 * street, 1D hours (p60). Allies and Contacts pass on rumours; there is no faster-than-light communication, so they
 * are met only in the same system.
 *
 * The game's way of it (house rules, the user's):
 * - Asking round the startown for work and rumours: the crew's best at Carouse (INT or SOC) or Streetwise (INT),
 *   Average (8+), 1D hours, DM-1 for each try at that world this period. Success: a rumour; Effect 2+ a patron too.
 * - A simple rumour may be overheard unasked, arriving at a starport (1 in 3), to show the feature is there.
 *   New rumours go up on the bridge HUD in their own colour.
 * - Rumours: market tips (a world short of a good pays DM+4 on the sale roll for it, or one glutted with it sells
 *   at DM+4 on the purchase roll, for 28 days: true, and worth the trip) and corsair bases (a system said to
 *   harbour one; true on 2D 5+, as rumours can be wrong).
 * - Patrons are met in port only. The mission is rolled on the book's table; those the ship can't play out yet
 *   (on the ground, or needing things not built) are rolled again. Transport goods (quickly, secretly, dangerous
 *   ones), a person, data, or surveying a planet (a Detailed Scan of a world within two jumps, reported back to
 *   the patron). On 66 the patron means to betray us: the job is real enough until the delivery, where an ambush
 *   waits. The rewards are high (the user's word): several times what freight pays.
 * - A patron stays a contact for 28 days, or while the job runs; a job taken is paid on delivery before its due
 *   date (late, nothing).
 * - At the bases (bases.ts, the user's design, 2026-11-24): asking round at a scout base turns up a Scout Service
 *   survey; at a naval base, Naval Intelligence (the user's: covert, military-style work), who pay half as much
 *   again: a sealed dispatch carried to another naval base, a quiet cargo (contraband if found), reconnaissance of
 *   a world (a Detailed Scan), or finding a corsair base they suspect. Its jobs are taken and reported at the base,
 *   never a trap; one let down (late, or the cargo lost) closes that power's naval bases to the ship for 84 days.
 */
import { now } from "./gameclock";
import { patronOf, withPatron } from "./byid";
import { anA, signed, possessive, cr } from "./text";
import { type GameState } from "./game";
import { ruinWord } from "./ruins";
import { rumourLine } from "./hudlines";
import { parsecs, systemOfWorld, type Universe, type World } from "./universe";
import { dayOf, addDays, periodOf, periodEnd, clockHours } from "./calendar";
import { GOODS, FREIGHT_RATE, type Good } from "./trade/tables";
import { dmFor, codesOf, marketOf, tradesWithUs, roomLeft, lateTenths, TIP_DM, tipDM } from "./trade/market";
import { inPort } from "./ashore";
import { dice, times31, type Dice, pickOf } from "./seeded";
import { portEvent, type PortEvent } from "./ports";
import { hasGround, hasHiddenBase } from "./corsair";
import { corsairsHearJob } from "./corsairstanding";
import { lawNow } from "./law";
import { authorityOf, oneWorld, samePower } from "./polity";
import { basesAt, hasNavalBase, hasScoutBase, bodiesFor, servesIn, stationHere, type BaseKind, type Station } from "./bases";
import { SHIP } from "./ship";
import { LUGGAGE_TONS } from "./trade/passengers";
import { marqueNow, navalMissions } from "./marque";
import { JOB_JUMP, JOB_THRUST, jobCourse, jobDays, jobSystems, reachOf } from "./route";
import { clearOf, runHours } from "./travel";
import { kmBetween } from "./distance";
import { bestHand, type Hand } from "./skills";
import type { CrewMember } from "./crew";
import type { Match } from "./sitejobs";
import { isReserve } from "./installations";
import { nativeMet } from "./peoples";
import type { Regular } from "./missionplay";
import { heroAt, jobTime, levelAt, type Service } from "./honours";
import { newMission, navalMission, stillAbout, reportedAt, strangerAt, corsairMission, officialOf, targetAt, goalsPay, type NavalJob, type Goal, type Rescue, type TargetShip, type AntiPiracy, type Offerer, type NewMission } from "./missions";
import { escortHeld, escortJob, escortMission, navyEscort, type Escort } from "./escort";
import { type HazardKind, type Lot, tonsOf } from "./trade/cargo";
import { DANGERS, dangerFor, MUNITIONS } from "./trade/dangers";
import { logged, loggedInOrder } from "./shiplog";
import { laidUp } from "./laidup";
import { booked } from "./books";
import { courtFirst } from "./tasks";
export { TIP_DM, tipDM };

export const CONTACT_DAYS = 28;
/** The chance of overhearing a rumour unasked, arriving at a starport. */
export const OVERHEARD = 1 / 3;
export const WORK_TARGET = 8;

export type RumourKind = "market" | "base" | "ruins" | "port" | "target";

export interface Rumour {
  id: string;
  heard: string;
  /** Where it was heard (a world's name). */
  where: string;
  text: string;
  kind: RumourKind;
  /** The world it is about (hex). */
  about: string;
  /** A market tip: the good, and whether it sells high there ("sell") or is cheap there ("buy"); until when. */
  d66?: number;
  side?: "buy" | "sell";
  until?: string;
  /** Ruins: the body they are said to be on, by its seed. */
  seed?: string;
  /** A base rumour that is wrong. */
  untrue?: boolean;
}

export type MissionKind = "goods" | "quick" | "secret" | "dangerous" | "person" | "data" | "survey" | "courier" | "hunt"
  /** The fuller missions (missions.ts): search and rescue, a target ship (piracy, assassination), anti-piracy. */
  | "rescue" | "target" | "anti"
  /** One done on foot, at a place that isn't a ship (sitejobs.ts). */
  | "site"
  /** A ship in our charge, seen safely to a world (escort.ts). */
  | "escort"
  /** The Scouts' (the user's, 21 December 2026): a hazard beacon serviced, a world watched from orbit (scoutjobs.ts). */
  | "beacon" | "monitor";

export interface Mission {
  kind: MissionKind;
  /** The book's d66 mission, as the patron puts it. */
  text: string;
  /** Where to: the world to deliver to, or to survey. */
  to: string;
  toName: string;
  /** A dispatch's: the power whose naval base it goes to (its bar on us stops the job: cannotTake). */
  toPower?: string;
  days: number;
  pay: number;
  tons?: number;
  /** Dangerous goods: what they are (trade/dangers.ts); none on a job from before they were named. */
  danger?: { kind: HazardKind; name: string };
  /** A secret cargo: what it really is (an illegal good's d66). */
  d66?: number;
  /** Roll 66: the patron means to betray us. */
  trap?: boolean;
  /** A survey: the body's seed (its Detailed Scan is kept by it), and its name when it isn't the main world. */
  seed?: string;
  body?: string;
  /** A system survey: the seed of every world and moon there, each to have its Detailed Scan (the user's, 21 December 2026). */
  seeds?: string[];
  /** A watch kept on a world (kind "monitor"): the days in orbit round it. */
  watch?: number;
  /** The fuller missions (missions.ts): the goals ticked off as they are met, the briefing, and each kind's own. */
  goals?: Goal[];
  brief?: string;
  rescue?: Rescue;
  target?: TargetShip;
  anti?: AntiPiracy;
  site?: import("./sitejobs").SiteJob;
  escort?: Escort;
  /** An official patron's (an authority id): a pardon offered for the mission's crimes, and safe conduct while it runs. */
  official?: string;
  pardon?: boolean;
  /** Briefed as espionage or counter-espionage. */
  spy?: "espionage" | "counter";
}

/** Where a patron was met and a job is reported or delivered: at the starport, or at a naval or scout base. */
export type Where = "port" | Station;

export interface Patron {
  id: string;
  /** Where they were met (hex) and its name. */
  at: string;
  where: string;
  who: string;
  /** The Random Patron table's (CRB p93). */
  title: string;
  met: string;
  /** A contact until then, unless the job runs on. */
  until: string;
  mission: Mission;
  /** The job taken: when, and when it is due. */
  taken?: string;
  due?: string;
  /** A survey made (the Detailed Scan of the world). */
  surveyed?: boolean;
  /** A Scout job's work done there (scoutjobs.ts): the beacon serviced, the watch kept; when. */
  worked?: string;
  /** How it ended: the fuller missions also end in full or partial success, or failure (missionplay.ts). */
  done?: "paid" | "late" | "betrayed" | "lost" | "partial" | "failed";
  /** Met at a base (bases.ts): taken there, and a survey or hunt reported back there. */
  station?: Station;
  /** A scout's job, met at a naval base (bases.ts servesIn). */
  service?: "scout";
  /** Naval Intelligence's: the power (authority id) whose naval bases close to us if the job is let down. */
  navy?: string;
  /** A naval or scout base's job: the power (authority id) any of whose bases of that kind takes its report, not only
   * the one it was given at (the user's pick 1a, 15 December 2026). Deliveries still go where they are for. */
  polity?: string;
  /** The navy's bar for it already laid, on the day it fell due (missionplay.ts overdueJobs): not again on hand-in. */
  lateBarred?: true;
  /** Its contact dropped us over another job let down (serviceLetDown): done, it pays, but makes them no regular again. */
  dropped?: true;
  /** A naval or scout base's job: its normal span in days, before the service's extra time (timed; mission.days is
   * the span with it). None while it has none. */
  span?: number;
  /** No time limit (a hero to the Scouts in the polity: timed): never late, and no due date once taken. */
  noLimit?: true;
  /** Their Random Patron roll (CRB p93), kept for a regular's next job; 0 at a base. */
  roll?: number;
  /** Met by calling on a regular (missionplay.ts). */
  regular?: boolean;
  /** A regular's job: their pay multiplier (missionplay.ts regularPay). */
  rate?: number;
  /** What the report paid, and whether a pardon was given. */
  paid?: number;
  pardoned?: boolean;
}


/** The Random Patron table (CRB p93). */
const PATRONS: Record<number, string> = {
  11: "Assassin", 12: "Smuggler", 13: "Terrorist", 14: "Embezzler", 15: "Thief", 16: "Revolutionary",
  21: "Clerk", 22: "Administrator", 23: "Mayor", 24: "Minor Noble", 25: "Physician", 26: "Tribal Leader",
  31: "Diplomat", 32: "Courier", 33: "Spy", 34: "Ambassador", 35: "Noble", 36: "Police Officer",
  41: "Merchant", 42: "Free Trader", 43: "Broker", 44: "Corporate Executive", 45: "Corporate Agent", 46: "Financier",
  51: "Belter", 52: "Researcher", 53: "Naval Officer", 54: "Pilot", 55: "Starport Administrator", 56: "Scout",
  61: "Alien", 62: "Playboy", 63: "Stowaway", 64: "Family Relative", 65: "Agent of a Foreign Power", 66: "Imperial Agent",
};

/** What a patron of the table is called here: an Imperial Agent is the local power's own agent outside the Imperium (playtest, 27 December 2026: one was "an official of the Sword Worlds"). */
const titleOf = (roll: number, here: World): string => (roll === 66 && authorityOf(here).id !== "Im" ? "Government Agent" : PATRONS[roll]!);

/** The Random Mission table's entries the ship can play out (CRB p93); the rest are rolled again. */
const MISSIONS: Record<number, { kind: MissionKind; text: string }> = {
  31: { kind: "goods", text: "Transport goods" },
  32: { kind: "person", text: "Transport a person" },
  33: { kind: "data", text: "Transport data" },
  34: { kind: "secret", text: "Transport goods secretly" },
  35: { kind: "quick", text: "Transport goods quickly" },
  36: { kind: "dangerous", text: "Transport dangerous goods" },
  52: { kind: "survey", text: "Survey a planet" },
};


/** The worlds our jobs are for: where each is, and where it's handed in (hexes). */
export const jobWorlds = (g: GameState): string[] => (g.ship.patrons ?? []).filter((p) => p.taken && !p.done).flatMap((p) => [p.mission.to, p.at]);

/** Where a job's cargo is to be handed over (hex): where the patron said, with the patron for one to be brought back, else where the job is for. */
export const cargoFor = (p: Patron): string => p.mission.target?.deliver?.at ?? (p.mission.goals ? p.at : p.mission.to);

/** The patron a lot in the hold is carried for, if any. */
export const lotMission = (l: Lot): string | undefined => (l.kind === "mail" ? undefined : l.mission);
const d66 = (d: Dice) => d.d6() * 10 + d.d6();

/** Whose hand asks round: the crew's best at Carouse (INT or SOC) or Streetwise (INT). */
export function workHand(crew: readonly CrewMember[]): Hand {
  return bestHand(crew, [{ skill: "Carouse", stats: ["INT", "SOC"] }, { skill: "Streetwise", stats: ["INT"] }]);
}

/**
 * Where asking round is counted, and its key this period: the starport (the world's own key, as saves before the
 * places were told apart have it), or a naval, scout or corsair base, each counted on its own.
 */
export function workKey(g: GameState, w: World): string {
  const period = Math.floor(dayOf(g.date) / CONTACT_DAYS);
  const place = stationHere(g);
  return place ? `${w.at}|${place}|${period}` : `${w.at}|${period}`;
}

/** Tries at this place (the starport, or a base) this period: DM-1 each, as with finding a supplier. */
export function workTries(g: GameState, w: World): number {
  return g.ship.workTries?.[workKey(g, w)] ?? 0;
}

export function workDM(g: GameState, w: World, crew: readonly CrewMember[]): number {
  return workHand(inPort(g, crew)).dm - workTries(g, w);
}

// ---- Rumours ------------------------------------------------------------------------

/** A market tip from round here (2 jumps): a world short of a good (it sells high) or glutted with one (cheap). */
function marketRumour(u: Universe, g: GameState, here: World, d: Dice): Rumour | null {
  const reach = reachOf(g) * 2;
  const near = u.worlds.filter((w) => w !== here && tradesWithUs(g, w) && parsecs(here, w) <= reach);
  const tips: { w: World; good: Good; side: "buy" | "sell" }[] = [], now = periodOf(g.date), last = periodOf(addDays(g.date, CONTACT_DAYS));
  for (const w of near) {
    const codes = codesOf(w);
    for (const good of GOODS) {
      if (good.illegal) continue;
      const net = dmFor(good.sell, codes) - dmFor(good.buy, codes);
      if (net >= 2) tips.push({ w, good, side: "sell" });
      // Going cheap, there is some to be had for as long as the word holds (playtest, 30 December 2026: a week and more to Carse for Radioactives it hadn't got).
      if (-net < 2 || !(good.available === "all" || good.available.some((c) => codes.has(c)))) continue;
      if (Array.from({ length: last - now + 1 }, (_, i) => marketOf(w, now + i, g.ship.market)).every((m) => m.some((o) => o.good === good && o.tons > 0))) tips.push({ w, good, side: "buy" });
    }
  }
  if (!tips.length) return null;
  const t = pickOf(d, tips);
  const text = t.side === "sell" ? `${t.w.name} is short of ${t.good.name}: buyers there are paying well, for a few weeks yet.`
    : `${t.good.name} ${/s$/.test(t.good.name) ? "are" : "is"} going cheap at ${t.w.name}: a glut, for a few weeks yet.`;
  const date = g.date;
  return { id: `${here.at}|${date}|m${t.w.at}|${t.good.d66}`, heard: date, where: here.name, text, kind: "market", about: t.w.at,
    d66: t.good.d66, side: t.side, until: addDays(date, CONTACT_DAYS) };
}

/** A corsair base said to be somewhere near (4 parsecs): true on 2D 5+, else a system without one. None where there is no such base left to find: it could only be false
 * (playtest, 30 December 2026: 18 of 19 were untrue). */
function baseRumour(u: Universe, here: World, d: Dice, date: string, found: ReadonlySet<string>): Rumour | null {
  const near = u.worlds.filter((w) => parsecs(here, w) <= 4 && !found.has(w.at));
  const real = near.filter(hasHiddenBase), none = near.filter((w) => !hasHiddenBase(w) && w !== here);
  if (!real.length) return null;
  const untrue = d.roll(2) < 5;
  const list = untrue ? none : real;
  if (!list.length) return null;
  const w = pickOf(d, list);
  return { id: `${here.at}|${date}|b${w.at}`, heard: date, where: here.name, kind: "base", about: w.at, ...(untrue ? { untrue: true } : {}),
    text: `Corsairs are said to come and go from somewhere in the ${w.name} system: a hidden base, for a ship whose sensors look hard enough.` };
}

/** Ruins said to be somewhere near, and which world or moon to scan for them (ruins.ts). */
function ruinRumour(u: Universe, g: GameState, here: World, d: Dice): Rumour | null {
  const r = ruinWord(u, g, here, d, (w) => parsecs(here, w));
  return r && { id: `${here.at}|${g.date}|r${r.w.at}`, heard: g.date, where: here.name, kind: "ruins", about: r.w.at, seed: r.body.seed!, ...(r.untrue ? { untrue: true } : {}),
    text: `There are said to be old ruins on ${r.body.name}${r.body.name.startsWith(r.w.name) ? "" : `, in the ${r.w.name} system`}, that nobody has ever looked into: a good scan of it from orbit would show them.` };
}

/** What is going on at a starport round here (2 jumps) this period (ports.ts): true, and good until the period ends. */
function portRumour(u: Universe, g: GameState, here: World, d: Dice): Rumour | null {
  const date = g.date, reach = reachOf(g) * 2, period = periodOf(date);
  const near = u.worlds.filter((w) => w !== here && tradesWithUs(g, w) && parsecs(here, w) <= reach)
    .map((w) => ({ w, e: portEvent(w, period) })).filter((x): x is { w: World; e: PortEvent } => !!x.e);
  if (!near.length) return null;
  const { w, e } = pickOf(d, near);
  const until = periodEnd(date, period);
  return { id: `${here.at}|${date}|p${w.at}|${period}`, heard: date, where: here.name, kind: "port", about: w.at, until,
    text: `${e.name} at ${possessive(w.name)} starport: ${e.text}.` };
}

/** A rumour, rolled from `seed`: a market tip, or (one in three) a corsair base, or (one in six each) ruins, or news of a port. */
export function rumourAt(u: Universe, g: GameState, here: World, seed: string): Rumour | null {
  const d = dice(seed, "rumour");
  // Word of a target ship missed (missions.ts, house rule): where she is now, very likely true (2D 3+); the rumour
  // heard, while we hunt one (the user's, 20 December 2026), unless it is the same as one heard already.
  const hunted = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && stillAbout(p.mission));
  if (hunted.length) {
    const p = pickOf(d, hunted), t = p.mission.target!, h = clockHours(g), at = targetAt(t, h);
    if (at) {
      const untrue = d.roll(2) < 3, stop = untrue ? t.route[Math.floor(d.random() * t.route.length)]! : t.route[at.stop]!;
      const s = t.route.indexOf(stop), next = t.route[s + 1];
      const text = `The ${t.name} ${at.inJump && !untrue ? `is in Jump Space, bound for ${stop.name}` : `is at ${stop.name}`}${next ? `, and goes on to ${next.name}` : ", the last stop on her route"}.`;
      // Heard already: something else, rather than the same again (playtest, 16 December 2026: three times in a day).
      if (!(g.ship.rumours ?? []).some((x) => x.text === text)) return { id: `${here.at}|${g.date}|t${p.id}|${Math.floor(h)}`, heard: g.date, where: here.name, kind: "target", about: stop.at, ...(untrue ? { untrue: true } : {}), text, until: addDays(g.date, 14) };
    }
  }
  const found = new Set((g.ship.corsairs ?? []).map((c) => c.at));
  const heard = new Set((g.ship.rumours ?? []).map((r) => r.about));
  for (let i = 0; i < 4; i++) {
    const k = d.d6();
    const r = k <= 2 ? baseRumour(u, here, d, g.date, found) : k === 3 ? portRumour(u, g, here, d) ?? marketRumour(u, g, here, d) : k === 4 ? ruinRumour(u, g, here, d) ?? marketRumour(u, g, here, d) : marketRumour(u, g, here, d);
    if (r && !heard.has(r.about)) return r;
  }
  return null;
}

/** The most of the news to keep, and of the places we have heard of. */
const NEWS_KEPT = 12, PLACES_KEPT = 40;
/** Rumours to keep, newest first: a dozen of the passing kind, and every ruin and hidden base we have heard of (the user's, 27 December 2026: market gossip had pushed them off the list unsaid). */
export function rumoursKept(all: readonly Rumour[]): Rumour[] {
  const place = (r: Rumour) => !r.until && (r.kind === "base" || r.kind === "ruins"), n = { news: 0, places: 0 };
  return all.filter((r) => (place(r) ? ++n.places <= PLACES_KEPT : ++n.news <= NEWS_KEPT));
}

/** Rumours newest first, the stale market tips gone (rumoursKept). */
export function withRumour(g: GameState, r: Rumour): GameState {
  const today = dayOf(g.date);
  const kept = (g.ship.rumours ?? []).filter((x) => !x.until || dayOf(x.until) >= today);
  return { ...g, ship: { ...g.ship, rumours: rumoursKept([r, ...kept]) } };
}

/** The HUD's line for a rumour. */
export const rumourHud = (r: Rumour) => rumourLine(r.where, r.text);

// ---- Patrons ------------------------------------------------------------------------

/**
 * A destination on the route the ship has plotted (route.ts routeStopsOf: the systems on the way), half the time
 * (the user's, 28 November 2026): one of the stops that suits the job, and how many jumps off it is. Null when there
 * is no route, nothing on it suits, or the dice say a job off the route. No die is rolled without a route, so jobs
 * rolled without one come out as they always did. `rate` is freight's a ton for every jump on the way (house rule):
 * a job several jumps off pays as freight carried a jump at a time, not the rate for the whole distance in one jump.
 * With a longer jump than JOB_JUMP the jumps, and so the rate, are a JOB_JUMP ship's there (route.ts jobCourse), not ours.
 */
function onRoute(u: Universe, g: GameState, d: Dice, here: World, route: readonly World[], fits: (w: World) => boolean): { w: World; jumps: number; rate: number } | null {
  const on = route.filter(fits);
  if (!on.length || d.d6() > 3) return null;
  const w = pickOf(d, on), ours = route.slice(0, route.indexOf(w) + 1);
  const legs = (reachOf(g) > JOB_JUMP && jobCourse(u, g, here, w)?.slice(1)) || ours;
  return { w, jumps: legs.length, rate: legs.reduce((t, x, i) => t + FREIGHT_RATE[Math.min(6, Math.max(1, parsecs(i ? legs[i - 1]! : here, x)))]!, 0) };
}

/** Whether this government holds a Warning on us now (law.ts lawNow keeps only live ones): its officials offer us no work. */
export const underWarning = (g: GameState, auth: string): boolean => !!lawNow(g, auth).warning;

/** A job whose goods ride in our hold to be handed over (a transport, a smuggling run): paid, though less, when late. Not the Navy's, over the day after it falls due (missionplay.ts overdueJobs). */
export const lateDelivery = (p: Patron) => !!p.mission.tons && !p.mission.goals && !p.navy;

/** A late delivery's pay: the fee less 1D+4 tenths, as late freight's (market.ts lateTenths). */
export function lateCut(p: Patron): { pay: number; tenths: number } {
  const tenths = lateTenths(p.id);
  return { tenths, pay: Math.round((p.mission.pay * (10 - tenths)) / 10) };
}

/** A patron met here, with a job, rolled from `seed`; null if no job here fits (nowhere to send it). A scout base's job has the Scouts' time (timed). */
export function patronAt(u: Universe, g: GameState, here: World, seed: string, scoutBase = false, route: readonly World[] = [],
  regular?: { roll: number; who: string; title: string }, level?: Match): Patron | null {
  const p = rolledPatron(u, g, here, seed, scoutBase, route, regular, level);
  return p && timed(u, g, p);
}

function rolledPatron(u: Universe, g: GameState, here: World, seed: string, scoutBase: boolean, route: readonly World[],
  regular: { roll: number; who: string; title: string } | undefined, level: Match | undefined): Patron | null {
  const d = dice(seed, "patron");
  const roll = regular ? regular.roll : scoutBase ? 0 : d66(d);
  // One of the peoples of the world, as many as it has of them (survey.ts nativesIn); the table's Alien always, where it has any.
  const native = regular || scoutBase ? null : nativeMet(here, seed, roll === 61), plain = scoutBase ? "Scout Service surveyor" : titleOf(roll, here);
  const title = regular?.title ?? (native ? (roll === 61 ? native.called : `${plain}, ${anA(native.called)}`) : plain);
  const human = regular?.who ?? strangerAt(g, d, seed), who = native?.name ?? human;
  // An official has no work for a ship their government holds a Warning on (the user's pick 21.3a, 15 December 2026:
  // a Naval Officer offered work at Zamine the day we were convicted of piracy there).
  const off0 = officialOf(roll, here, scoutBase ? "scout" : undefined);
  if (off0 && underWarning(g, off0)) return null;
  const met = { id: `${seed}|p`, at: here.at, where: here.name, who, title, met: g.date, until: addDays(g.date, CONTACT_DAYS), roll,
    ...(scoutBase ? { station: "scout" as const, polity: authorityOf(here).id } : {}), ...(regular ? { regular: true } : {}) };
  let trap = false, m: { kind: MissionKind; text: string } | undefined;
  // The book's Random Mission table (CRB p93), rolled again until the ship can play it out: the transport jobs and
  // surveys as before, the fuller missions' entries (missions.ts), 66 a trap waiting behind whatever comes next.
  for (let i = 0; i < 30 && !m; i++) {
    const r = d66(d);
    if (r === 66) { trap = true; continue; }
    m = MISSIONS[r];
    if (!m) {
      const off: Offerer = { roll, title, official: officialOf(roll, here), level, trap };
      const escort = () => (trap ? null : escortMission(u, g, here, d));
      // 64, save a target: a ship to see safely there (escort.ts), for twice as many escorts (the user's, 17 December 2026), or one lost.
      const saved = r === 64 ? escort() : null;
      if (saved) return { ...met, mission: saved };
      const nm = newMission(u, g, here, d, r, off);
      if (nm) return patronFor(nm, { seed, here, g, who, title, roll, regular: !!regular });
      // 63, protect a target: the same, where it isn't anti-piracy.
      const mission = r === 63 ? escort() : null;
      if (mission) return { ...met, mission };
    }
  }
  m ??= MISSIONS[31]!;
  const mission = transportMission(u, g, here, d, m, route, trap);
  return mission ? { ...met, mission } : null;
}

/** A transport job or a survey from the book's table (CRB p93): where to, the pay and the days. Null if nowhere fits. */
function transportMission(u: Universe, g: GameState, here: World, d: Dice, m: Pick<Mission, "kind" | "text" | "danger">, route: readonly World[], trap: boolean): Mission | null {
  // By the fuelled course, not a straight line: two jump-2s on the map can be four jumps with nothing between, or
  // nowhere to refuel (route.ts jobSystems).
  const inReach = jobSystems(u, g, here, m.kind === "survey" ? 2 : 1);
  const dests = u.worlds.filter((w) => w !== here && inReach.has(w) && (m.kind === "survey" || tradesWithUs(g, w)));
  if (!dests.length) return null;
  const routed = onRoute(u, g, d, here, route, (w) => w !== here && (m.kind === "survey" || tradesWithUs(g, w)));
  // A survey is of a reserve one time in three, where there is one in reach: looked at from orbit, it does no harm.
  const reserves = m.kind === "survey" ? dests.filter(isReserve) : [], apart = reserves.length ? dice(`${here.seed}|${g.date}`, "reserve") : null;
  const to = routed?.w ?? (apart && apart.d6() <= 2 ? pickOf(apart, reserves) : pickOf(d, dests)), pc = Math.max(1, parsecs(here, to));
  const rate = routed?.rate ?? FREIGHT_RATE[Math.min(6, pc)]!;
  const k = m.kind;
  // Rewards high (the user's word): several times freight for goods, thousands to tens of thousands for the rest.
  const tons = k === "secret" ? d.roll(1) * 2 : k === "goods" || k === "quick" || k === "dangerous" ? d.roll(2) * 2 : 0;
  const mult = ({ goods: 4, quick: 6, dangerous: 8, secret: 12, person: 0, data: 0, survey: 0, courier: 0, hunt: 0 } as Partial<Record<MissionKind, number>>)[k] ?? 0;
  const pay = Math.round((tons * rate * mult + (k === "person" ? d.roll(2) * 10_000 : k === "data" ? d.roll(2) * 6_000 : k === "survey" ? d.roll(3) * 10_000 : d.roll(2) * 2_000)) / 100) * 100;
  // A survey is reported back here: there and back, and time for the scan. The rest are delivered there.
  const jumps = routed?.jumps ?? inReach.get(to) ?? 1;
  const days = k === "survey" ? jobDays(42, jumps, 5, true) : jobDays(k === "quick" ? 10 : 21, jumps, k === "quick" ? 1 : 2);
  const secret = k === "secret" ? GOODS.filter((x) => x.illegal)[d.roll(1) % 5]!.d66 : undefined;
  // A survey is of any world or moon in the system (the user's, 4 December 2026), the main world one time in three.
  const surveyed = k === "survey" ? surveyBody(u, to, g.date, d) : undefined;
  const mission: Mission = { kind: k, text: m.text, to: to.at, toName: to.name, days, pay, ...(tons ? { tons } : {}), ...(k === "dangerous" ? { danger: m.danger ?? dangerFor(`${here.seed}|${g.date}|${to.at}|${pay}`) } : {}), ...(secret ? { d66: secret } : {}), ...(trap ? { trap: true } : {}),
    ...(surveyed ? { seed: surveyed.seed, ...(surveyed.name ? { body: surveyed.name } : {}) } : {}) };
  return mission;
}

/** A patron with one of the fuller missions (missions.ts). */
function patronFor(nm: NewMission, o: { seed: string; here: World; g: GameState; who: string; title: string; roll: number; station?: Station; service?: "scout"; regular?: boolean }): Patron {
  const { kind, text, to, toName, days, pay, goals, brief, rescue, target, anti, site, official, pardon, spy, trap } = nm;
  const mission: Mission = { kind, text, to, toName, days, pay, goals, brief, ...(rescue ? { rescue } : {}), ...(target ? { target } : {}), ...(anti ? { anti } : {}), ...(site ? { site } : {}),
    ...(official ? { official } : {}), ...(pardon ? { pardon } : {}), ...(spy ? { spy } : {}), ...(trap ? { trap } : {}) };
  return { id: `${o.seed}|${o.station === "naval" ? "n" : o.station === "corsair" ? "c" : "p"}`, at: o.here.at, where: o.here.name, who: o.who, title: o.title, met: o.g.date, until: addDays(o.g.date, CONTACT_DAYS),
    mission, roll: o.roll, ...(o.station ? { station: o.station } : {}), ...(o.service ? { service: o.service } : {}), ...(servesIn(o) === "naval" ? { navy: authorityOf(o.here).id } : {}),
    ...(o.station === "naval" || o.station === "scout" ? { polity: authorityOf(o.here).id } : {}), ...(o.regular ? { regular: true } : {}) };
}

/** How long a Navy job let down counts against us (patrons.ts serviceStanding): 42 days, then 42 more at its own base. */
export const NAVY_FAIL_DAYS = 84;

/**
 * Our standing with a service's officers here. A power's Naval Intelligence (the user's, 16 December 2026): the DMs on its table, each small
 * and none capped overall. Missions done for the power +1 at 3, +2 at 8; for this officer (a regular called on) +1 at 2,
 * +2 at 4; asking round, its Effect +1 at 4+, +2 at 6+ (a regular called on +1); the ship armed +1, a military hull +1;
 * the crew's best service in the Navy, the Marines or the Scouts +1, an officer +2; a letter of marque from this power
 * +2, one against it -2; each job let down -4 at its own base for 42 days, -2 for 42 more, and -2 at the power's other
 * bases for the first 42. `effect`: the asking-round roll's; `regular`: the officer called on.
 * The Scouts' (18 December 2026) counts the same jobs done, the officer called on, the asking round and a hero, and a
 * Scout who served aboard; the Navy's alone count an armed ship, a letter of marque and its jobs let down.
 */
export function serviceStanding(service: Service, u: Universe, g: GameState, here: World, crew: readonly CrewMember[], o: { effect?: number; regular?: { done: number } } = {}): { label: string; dm: number }[] {
  const navy = authorityOf(here).id, naval = service === "naval", out: { label: string; dm: number }[] = [];
  const add = (label: string, dm: number) => { if (dm) out.push({ label, dm }); };
  const done = naval ? navalMissions(g, navy, u) : (g.ship.regulars ?? []).filter((r) => servesIn(r) === "scout" && (() => { const w = u.byHex.get(r.at); return !!w && authorityOf(w).id === navy; })()).reduce((t, r) => t + r.done, 0);
  add(`${done} missions for the ${naval ? "Navy" : "Scouts"}`, done >= 8 ? 2 : done >= 3 ? 1 : 0);
  add(`a hero to the ${levelAt(g, u, here, "naval") >= 3 ? "Navy" : "Scouts"}`, heroDM(g, u, here));
  if (o.regular) add(`${o.regular.done} for this officer`, o.regular.done >= 4 ? 2 : o.regular.done >= 2 ? 1 : 0);
  add(o.regular ? "a regular called on" : `asking round, Effect ${o.effect ?? 0}`, o.regular ? 1 : (o.effect ?? 0) >= 6 ? 2 : (o.effect ?? 0) >= 4 ? 1 : 0);
  const sv = serviceOf(crew, naval ? null : "Scout");
  if (sv) add(`${sv.who}, ${sv.officer ? "an officer" : "served"} in the ${sv.service}`, sv.officer ? 2 : 1);
  if (!naval) return out;
  add(SHIP.military ? "an armed warship" : "an armed ship", (SHIP.armed ? 1 : 0) + (SHIP.military ? 1 : 0));
  const mq = marqueNow(g);
  if (mq) add(mq.issuer === navy ? "our letter of marque from them" : "our letter of marque against them", mq.issuer === navy ? 2 : mq.against.includes(navy) ? -2 : 0);
  const today = dayOf(g.date);
  let let_ = 0, n = 0;
  for (const f of g.ship.navyFails ?? []) {
    const w = u.byHex.get(f.base);
    if ((f.auth ?? (w ? authorityOf(w).id : "")) !== navy) continue;
    const days = today - dayOf(f.date);
    const dm = f.base === here.at ? (days < 42 ? -4 : days < NAVY_FAIL_DAYS ? -2 : 0) : days < 42 ? -2 : 0;
    if (dm) { let_ += dm; n++; }
  }
  add(n === 1 ? "a job let down" : `${n} jobs let down`, let_);
  return out;
}

/** The crew's best service in the Navy, the Marines or the Scouts (Char-Gen's careers): an officer (rank O1 up) or not. */
function serviceOf(crew: readonly CrewMember[], only: "Scout" | null = null): { who: string; service: string; officer: boolean } | null {
  let best: { who: string; service: string; officer: boolean } | null = null;
  for (const m of crew) {
    const careers = /Careers: ([^\n]*)/.exec(m.sheet ?? "")?.[1] ?? "";
    for (const c of careers.split(";")) {
      const r = /^\s*(Navy|Marine|Scout)\b/.exec(c);
      if (!r || (only && r[1] !== only)) continue;
      const officer = /rank O\d/.test(c);
      if (!best || (officer && !best.officer)) best = { who: m.name, service: r[1] === "Marine" ? "Marines" : r[1] === "Scout" ? "Scouts" : "Navy", officer };
    }
  }
  return best;
}

/**
 * Naval Intelligence's table (the user's, 16 December 2026): 2D plus our standing (serviceStanding), the jobs in order of
 * what they pay, the hostile ones and the escorts repeated at the top for a ship it trusts most. A row that can't be played from here,
 * or whose objective is one the power has already offered or given us (the same pirate base), gives the row below.
 */
type Row = "courier" | "dangerous" | "person" | "secret" | "survey" | "escort" | "hunt" | ScoutRow | NavalJob;
/** The Scouts' own (the user's picks, 21 December 2026): a dispatch or survey further out, a whole system, a beacon, a watch. */
type ScoutRow = "farCourier" | "beacon" | "system" | "farSurvey" | "monitor" | "farSystem";
// Raids on foot (sitejobs.ts) at 10, 14 and 20 (the user's pick 1a, 25 December 2026).
// Corsair bases to be found and beaten at 12 and 15 (the user's, 29 December 2026: a year hunting pirates was offered one, on its last day); it was 13 alone.
// The surveys and the rescues went to the Scouts' table (the user's, 18 December 2026): each such row is the next job down.
const NAVAL_ROWS: readonly Row[] = [
  /* 3 or less */ "courier", /* 4 */ "dangerous", /* 5 */ "person", /* 6 */ "secret", /* 7 */ "data", /* 8 */ "data",
  /* 9 */ "agent", /* 10 */ "raid", /* 11 */ "destroy", /* 12 */ "anti", /* 13 */ "ship", /* 14 */ "raid", /* 15 */ "anti",
  /* 16 */ "destroy", /* 17 */ "ship", /* 18 */ "escort", /* 19 */ "pirate", /* 20 */ "raid", /* 21 */ "escort", /* 22 */ "pirate",
  /* 23 */ "ship", /* 24 or more */ "pirate",
];

/**
 * How strong a ship (combat/game.ts defenceOf; Match.guns) Naval Intelligence sends against an escort, or after pirates: a quarter of a
 * Patrol Corvette's strength. Any less, and her targets have no escort, and no pirates or convoys are offered her (the user's, 29
 * December 2026: a prospector was offered corvettes to fight).
 */
export const ESCORT_FIT = 1_600;
/** The hardest place the Navy sends a crew to on foot, by our level with it (the user's, 29 December 2026: strangers were given Cr5.2M raids): strongly guarded from the first, a fortress from the second. */
const raidMost = (level: number): Match["most"] => Math.min(3, 1 + level) as Match["most"];

/**
 * The Scout Service's table at a scout base (the user's, 18 December 2026; it was 1D, a survey or a rescue): 2D plus
 * our standing with the Scouts (serviceStanding), the jobs in order of what they pay: an express dispatch, a person
 * carried, surveys, the rescues, a suspected corsair base found, and a lost scout ship brought back whole with her crew.
 */
// Widened (the user's, 18 December 2026: with good standing nearly every job was a lost ship): surveys stay common.
// More kinds (the user's picks, 21 December 2026: at DM+4 eleven jobs in twelve were rescues): a dispatch further
// out, a beacon, a whole system surveyed, a survey further out, a watch, a whole system further out.
// At 12 a ruin to explore half the time, else a lost cargo (the user's pick 2a, 25 December 2026).
const SCOUT_ROWS: readonly Row[] = [
  /* 3 or less */ "courier", /* 4 */ "farCourier", /* 5 */ "person", /* 6 */ "beacon", /* 7 */ "survey", /* 8 */ "system",
  /* 9 */ "farSurvey", /* 10 */ "monitor", /* 11 */ "crew", /* 12 */ "ruin", /* 13 */ "vessel", /* 14 */ "hunt",
  /* 15 */ "farSystem", /* 16 or more */ "whole",
];
/**
 * Long-range Scout jobs (the user's pick 2c, 21 December 2026): three or four jumps out, at twice the pay; a planet's
 * survey at three times (the user's, 23 December 2026: twice was no better by the jump than one near by).
 */
const FAR_JUMPS = 4, FAR_PAY = 2, FAR_SURVEY_PAY = 3;
/** A distant planet's survey, as it is offered: startfixes.ts knows by it the jobs made at twice the pay. */
export const FAR_SURVEY = "Survey a distant planet", FAR_SURVEY_RAISE = FAR_SURVEY_PAY / FAR_PAY;
/** What the Scouts pay for each day of a watch (the user's, 23 December 2026: it was Cr30,000 a week, for 1D weeks). */
export const WATCH_DAY_CR = 75_000;
/**
 * The most of our standing that picks a Scout job; each point over it adds a tenth to the pay instead (the user's pick
 * 1a, 21 December 2026: at DM+7 a regular's jobs were four in five rescues, the rows at the top of the table).
 */
const SCOUT_ROW_DM = 4;

/** A job's pay multiplied: each goal's (or the job's own), to the nearest Cr100. */
export function payTimes(p: Patron, mult: number): Patron {
  if (mult === 1) return p;
  const r100 = (n: number) => Math.round(n * mult / 100) * 100;
  const m = p.mission;
  if (!m.goals) return { ...p, mission: { ...m, pay: r100(m.pay) } };
  const goals = m.goals.map((x) => ({ ...x, pay: r100(x.pay) }));
  return { ...p, mission: { ...m, goals, pay: goalsPay({ ...m, goals }) } };
}
/** Each service's table, its officer's title, its bases, what it calls its dispatch, and its name for a line. */
const SERVICE: Readonly<Record<Service, { rows: readonly Row[]; title: string; base: (w: World) => boolean; dispatch: string; name: string }>> = {
  naval: { rows: NAVAL_ROWS, title: "Naval Intelligence officer", base: hasNavalBase, dispatch: "Carry a sealed dispatch", name: "Naval Intelligence" },
  scout: { rows: SCOUT_ROWS, title: "Scout Service surveyor", base: hasScoutBase, dispatch: "Carry an express dispatch", name: "The Scout Service" },
};

/**
 * Naval Intelligence at a naval base: an officer's job from its table (NAVAL_ROWS), or, on a total of 2 or less, a
 * line saying they have one but we're not up to it. Null if nothing fits round here, and a line too while the power has a Warning out on us.
 */
export function navalPatronAt(u: Universe, g: GameState, here: World, seed: string, crew: readonly CrewMember[], route: readonly World[] = [],
  regular?: { who: string; done: number }, effect = 0, level?: Match): Patron | string | null {
  return servicePatronAt("naval", u, g, here, seed, crew, route, regular, effect, level);
}

/** A service's officer at its base: a job from its table (NAVAL_ROWS, SCOUT_ROWS), a line, or null; with the service's time (timed). */
export function servicePatronAt(service: Service, u: Universe, g: GameState, here: World, seed: string, crew: readonly CrewMember[], route: readonly World[] = [],
  regular?: { who: string; done: number }, effect = 0, level?: Match): Patron | string | null {
  const p = serviceRolled(service, u, g, here, seed, crew, route, regular, effect, level);
  return p && typeof p === "object" ? timed(u, g, p) : p;
}

function serviceRolled(service: Service, u: Universe, g: GameState, here: World, seed: string, crew: readonly CrewMember[], route: readonly World[],
  regular: { who: string; done: number } | undefined, effect: number, level: Match | undefined): Patron | string | null {
  const sv = SERVICE[service];
  // Where they are berthed: their service's own base, but for scouts working out of the navy's (bases.ts scoutsAtNaval).
  const berth: BaseKind = service === "scout" && !hasScoutBase(here) ? "naval" : service, lent = berth !== service;
  const baseHere = lent ? (w: World) => hasNavalBase(w) && samePower(authorityOf(w).id, authorityOf(here).id) : sv.base;
  const d = dice(seed, service === "naval" ? "naval patron" : "scout patron");
  const navy = authorityOf(here).id;
  if (underWarning(g, navy)) return `${sv.name} has no work for a ship with a Warning out on her`;
  // A regular called on (missionplay.ts callOn) is the officer we know, not a stranger (the user's, 6 December 2026).
  const who = regular?.who ?? strangerAt(g, d, seed), title = sv.title;
  const dms = serviceStanding(service, u, g, here, crew, { effect, ...(regular ? { regular } : {}) });
  const dm = dms.reduce((t, x) => t + x.dm, 0), roll = d.roll(2), total = roll + dm;
  if (total <= 2) return `${who} (${title}) has a job, but says we're not up to it (2D ${roll} ${signed(dm)} = ${total})`;
  // Pirate bases the power has already offered or given us a job against: not offered again until that one is over.
  const today = dayOf(g.date);
  const hunted = new Set((g.ship.patrons ?? []).filter((p) => p.navy === navy && !p.done && (p.taken || dayOf(p.until) >= today) && p.mission.anti).map((p) => p.mission.anti!.base));
  const twoJumps = jobSystems(u, g, here, 2);
  // Three or four jumps out, for the long-range jobs; worked out only when one is rolled.
  let farMemo: Map<World, number> | null = null;
  const farOff = () => (farMemo ??= new Map([...jobSystems(u, g, here, FAR_JUMPS)].filter(([, n]) => n > 2)));
  const ours = (m: Mission): Patron => ({ id: `${seed}|${service === "naval" ? "n" : "s"}`, at: here.at, where: here.name, who, title, met: g.date,
    until: addDays(g.date, CONTACT_DAYS), mission: m, station: berth, ...(lent ? { service: "scout" as const } : {}), ...(service === "naval" ? { navy } : {}), polity: navy, ...(regular ? { regular: true } : {}) });
  const weak = service === "naval" && level?.guns !== undefined && level.guns < ESCORT_FIT, trusted = service === "naval" && level ? { ...level, most: Math.min(level.most, raidMost(levelAt(g, u, here, "naval"))) as Match["most"] } : level;
  const job = (row: Row): Patron | null => {
    if (weak && (row === "anti" || row === "pirate" || row === "escort")) return null;
    if (row === "courier" || row === "farCourier") {
      const long = row === "farCourier", pool = long ? farOff() : twoJumps;
      const bases = u.worlds.filter((w) => w !== here && baseHere(w) && pool.has(w));
      if (!bases.length) return null;
      const mine = bases.filter((w) => authorityOf(w).id === navy);
      const routed = long ? null : onRoute(u, g, d, here, route, (w) => w !== here && baseHere(w));
      const to = routed?.w ?? pickOf(d, mine.length ? mine : bases), pc = Math.max(1, parsecs(here, to));
      return ours({ kind: "courier", text: long ? `${sv.dispatch} a long way` : sv.dispatch, to: to.at, toName: to.name, toPower: authorityOf(to).id, days: jobDays(7 + pc * 7, routed?.jumps ?? pool.get(to) ?? 1, 1),
        pay: Math.round((d.roll(2) * 5_000 + pc * 5_000) * 1.5 * (long ? FAR_PAY : 1) / 100) * 100 });
    }
    if (row === "secret") {
      const dests = u.worlds.filter((w) => w !== here && twoJumps.get(w) === 1 && tradesWithUs(g, w));
      if (!dests.length) return null;
      const routed = onRoute(u, g, d, here, route, (w) => w !== here && tradesWithUs(g, w));
      const to = routed?.w ?? pickOf(d, dests), pc = Math.max(1, parsecs(here, to)), tons = d.roll(1) * 2;
      const good = GOODS.filter((x) => x.illegal)[d.roll(1) % 5]!;
      return ours({ kind: "secret", text: "Carry a quiet cargo", to: to.at, toName: to.name, days: jobDays(21, routed?.jumps ?? 1, 2), tons, d66: good.d66,
        pay: Math.round((tons * (routed?.rate ?? FREIGHT_RATE[Math.min(6, pc)]!) * 18 + d.roll(2) * 3_000) / 100) * 100 });
    }
    // A planet's survey; a whole system's, every world and moon in it, the planet's pay for the main world and half as
    // much again for each of the others (the user's pick 2a, 21 December 2026); either three or four jumps out, the
    // frontier first (class E or X ports), at twice the pay (a planet, three times).
    if (row === "survey" || row === "system" || row === "farSurvey" || row === "farSystem") {
      const long = row === "farSurvey" || row === "farSystem", whole = row === "system" || row === "farSystem", pool = long ? farOff() : twoJumps;
      const all = u.worlds.filter((w) => w !== here && pool.has(w));
      if (!all.length) return null;
      const edge = long ? all.filter((w) => "EX".includes(w.uwp.charAt(0).toUpperCase())) : [];
      const routed = long ? null : onRoute(u, g, d, here, route, (w) => w !== here);
      const to = routed?.w ?? pickOf(d, edge.length ? edge : all);
      const { seeds, days: round } = whole ? systemSurvey(u, to, g.date) : { seeds: [], days: 0 };
      if (whole && seeds.length < 2) return null;
      const pay = d.roll(3) * 15_000 * (1 + Math.max(0, seeds.length - 1) / 2) * (!long ? 1 : whole ? FAR_PAY : FAR_SURVEY_PAY);
      const text = service === "naval" ? "Reconnaissance" : long && !whole ? FAR_SURVEY : `Survey ${long ? "a distant" : "a"} ${whole ? "system" : "planet"}`;
      return ours({ kind: "survey", text, to: to.at, toName: to.name, days: jobDays(42, routed?.jumps ?? pool.get(to) ?? 2, 5 + round, true),
        ...(whole ? { seeds } : { seed: to.seed }), pay: Math.round(pay / 100) * 100 });
    }
    // A hazard beacon at a system's jump limit (High Guard: survey scouts maintain beacons and markers), serviced and
    // reported back (house rule, the user's pick 1c, 21 December 2026): pay 2D x Cr10,000, at the Scouts' half as much again.
    if (row === "beacon") {
      const all = u.worlds.filter((w) => w !== here && twoJumps.has(w));
      if (!all.length) return null;
      const routed = onRoute(u, g, d, here, route, (w) => w !== here);
      const to = routed?.w ?? pickOf(d, all);
      return ours({ kind: "beacon", text: "Service a hazard beacon", to: to.at, toName: to.name, days: jobDays(21, routed?.jumps ?? twoJumps.get(to) ?? 1, 2, true), pay: Math.round(d.roll(2) * 10_000 * 1.5 / 100) * 100 });
    }
    // A watch kept on an unusual world (the Companion: scout bases monitor one), 2D days in orbit round it (the user's
    // pick 1d, 21 December 2026): an Amber or Red Zone, or exotic, corrosive or insidious air (A to C), where there is one.
    // Pay 3D x Cr10,000, at the Scouts' half as much again, and WATCH_DAY_CR a day.
    if (row === "monitor") {
      const all = u.worlds.filter((w) => w !== here && twoJumps.has(w));
      if (!all.length) return null;
      const odd = all.filter((w) => w.zone === "A" || w.zone === "R" || (w.profile.atmosphere >= 10 && w.profile.atmosphere <= 12));
      const to = pickOf(d, odd.length ? odd : all), watch = d.roll(2);
      return ours({ kind: "monitor", text: "Keep watch on a world", to: to.at, toName: to.name, watch, days: jobDays(21 + watch, twoJumps.get(to) ?? 1, watch + 2, true),
        pay: d.roll(3) * 15_000 + watch * WATCH_DAY_CR });
    }
    // Munitions to an outpost, an agent put in or a defector brought out: the book's transport jobs, at the services'
    // half as much again.
    if (row === "dangerous" || row === "person") {
      const m = transportMission(u, g, here, d, row === "dangerous" ? { kind: "dangerous", text: "Carry munitions", danger: MUNITIONS } : { kind: "person", text: service === "scout" ? "Carry a surveyor or a contact specialist" : "Carry an agent or a defector" }, route, false);
      return m ? ours({ ...m, pay: Math.round(m.pay * 1.5 / 100) * 100 }) : null;
    }
    if (row === "escort") { const m = escortMission(u, g, here, d, true); return m ? ours(m) : null; }
    // A corsair base the service suspects within two jumps, not one we know (the old Naval Intelligence job, 4D x Cr20,000).
    if (row === "hunt") {
      // Not one we know, nor one another job (held or on offer) is already after: one scan would pay both (the playtest).
      const known = new Set([...(g.ship.corsairs ?? []).map((c) => c.at), ...(g.ship.patrons ?? []).filter((p) => p.mission.kind === "hunt" && !p.done && (p.taken || dayOf(p.until) >= today)).map((p) => p.mission.to)]), suspects = u.worlds.filter((w) => twoJumps.has(w) && hasHiddenBase(w) && !known.has(w.at));
      if (!suspects.length) return null;
      const to = pickOf(d, suspects);
      return ours({ kind: "hunt", text: "Find a suspected corsair base", to: to.at, toName: to.name, days: jobDays(42, twoJumps.get(to) ?? 2, 5, true), pay: Math.round(d.roll(4) * 20_000 / 100) * 100 });
    }
    const nm = navalMission(u, g, here, d, row, { roll: 0, title, official: navy, station: service, ...(lent ? { berth: "naval" as const } : {}), ...(weak ? { weak } : {}), level: trusted, trap: false });
    if (!nm || (nm.anti && hunted.has(nm.anti.base))) return null;
    return patronFor(nm, { seed, here, g, who, title, roll: 0, station: berth, ...(lent ? { service: "scout" as const } : {}), regular: !!regular });
  };
  // The job on the table at a total; a row with nothing round here falls to the next row down.
  const pick = (t: number): Patron | null => {
    for (let i = Math.max(0, Math.min(sv.rows.length - 1, t - 3)); i >= 0; i--) {
      const p = job(sv.rows[i]!);
      if (p) return p;
    }
    return null;
  };
  const rowDm = service === "scout" ? Math.min(dm, SCOUT_ROW_DM) : dm;
  let p = pick(roll + rowDm);
  // The same kind of job as the last from this base: rolled once more (the user's picks 2a and 3c, 21 December 2026).
  // The Navy's by what it is (a hijack, a ship destroyed, a pirate hunted are all targets), the Scouts' by kind (any
  // rescue).
  const sort = (x: Patron) => (service === "naval" && x.mission.kind !== "site" ? x.mission.text : x.mission.kind);
  const last = (g.ship.patrons ?? []).filter((x) => servesIn(x) === service && x.at === here.at).reduce<Patron | null>((a, x) => (!a || dayOf(x.met) >= dayOf(a.met) ? x : a), null);
  if (p && last && sort(p) === sort(last)) p = pick(d.roll(2) + rowDm) ?? p;
  return p && dm > rowDm ? payTimes(p, 1 + (dm - rowDm) / 10) : p;
}

const CORSAIR_TITLES = ["Corsair captain", "Smuggler", "Fence", "Crime boss's agent", "Corsair quartermaster", "Information broker",
  "Gunrunner", "Disgraced noble", "Mercenary broker", "Bounty hunter"];

/**
 * A contact at a corsair base (the user's, 5 December 2026): work for pirates and others outside the law, played as
 * anywhere else. 1D: 1 piracy, 2 an assassination, 3 smuggling (goods carried secretly), 4 freight (goods, quickly, or
 * dangerous goods), 5 data or a passenger carried, 6 a search and rescue. Pay as a startown patron's; a betrayal on
 * D66 66 as anywhere. Taken and reported at the base's landing field. Null if nothing fits round here.
 */
export function corsairPatronAt(u: Universe, g: GameState, here: World, seed: string, route: readonly World[] = [],
  regular?: { who: string; title: string }): Patron | null {
  const d = dice(seed, "corsair patron");
  const title = regular?.title ?? pickOf(d, CORSAIR_TITLES), who = regular?.who ?? strangerAt(g, d, seed);
  const trap = d66(d) === 66;
  const off: Offerer = { roll: 0, title, station: "corsair", trap };
  const base = { at: here.at, where: here.name, who, title, met: g.date, until: addDays(g.date, CONTACT_DAYS), roll: 0, station: "corsair" as const, ...(regular ? { regular: true } : {}) };
  for (let i = 0; i < 12; i++) {
    const r = d.d6();
    if (r <= 2 || r === 6) {
      const nm = corsairMission(u, g, here, d, r === 1 ? "piracy" : r === 2 ? "assassination" : "rescue", off);
      if (nm) return patronFor(nm, { seed, here, g, who, title, roll: 0, station: "corsair", regular: !!regular });
      continue;
    }
    const m = r === 3 ? MISSIONS[34]! : r === 4 ? MISSIONS[[31, 35, 36][Math.floor((d.d6() - 1) / 2)]!]! : MISSIONS[d.d6() <= 4 ? 33 : 32]!;
    const mission = transportMission(u, g, here, d, m, route, trap);
    if (mission) return { id: `${seed}|c`, ...base, mission };
  }
  return null;
}

/**
 * A Navy job let down (the user's, 16 December 2026): a DM on Naval Intelligence's table (serviceStanding), not a base
 * closed to us, and the contact who gave it never offers work again (the base's others still do). Old failures, past
 * counting, are dropped. The line says so.
 */
export function navyLetDown(g: GameState, p: Patron): { g: GameState; line: string } {
  const regulars = dropRegular(g.ship.regulars, p);
  // What was done for them still counts with the Navy, though this officer is gone (marque.ts navalMissions).
  const gone = (g.ship.regulars ?? []).find((x) => !regulars.includes(x)), power = p.navy ?? p.mission.official;
  const navyServed = gone && servesIn(gone) === "naval" && power ? { ...g.ship.navyServed, [power]: (g.ship.navyServed?.[power] ?? 0) + gone.done } : g.ship.navyServed;
  const today = dayOf(g.date);
  const navyFails = [...(g.ship.navyFails ?? []).filter((f) => today - dayOf(f.date) < NAVY_FAIL_DAYS),
    { base: p.at, date: g.date, ...(p.navy ?? p.mission.official ? { auth: (p.navy ?? p.mission.official)! } : {}) }];
  return { g: { ...g, ship: { ...g.ship, regulars, navyFails, ...(navyServed ? { navyServed } : {}) } },
    line: `The Navy won't forget it: ${p.who} won't offer us work again, and its other officers think less of us (−4 on their work at ${p.where} for 42 days, then −2 for 42 more; −2 at its other naval bases for 42 days).` };
}

/** A job let down: Naval Intelligence's remembered (navyLetDown); anyone else's just over. */
export function letDown(g: GameState, p: Patron): { g: GameState; line: string } {
  return p.navy || servesIn(p) === "scout" ? serviceLetDown(g, p) : { g, line: "" };
}

/** A job of theirs that has failed: over, and them let down. */
export const failJob = (g: GameState, p: Patron, change: (x: Patron) => Patron = (x) => x): { g: GameState; line: string } => letDown(withPatron(g, p.id, (x) => change({ ...x, done: "failed", until: addDays(g.date, 28) })), p);

/** Their other jobs still open, once a contact has dropped us: done, they make them no regular again (playtest, 18 December 2026). */
export const markDropped = (ps: readonly Patron[], p: Patron): Patron[] => ps.map((x) => (x.id !== p.id && x.who === p.who && x.at === p.at && x.taken && !x.done ? { ...x, dropped: true as const } : x));

/** A service's job let down: the Navy's on its table (navyLetDown); the Scouts' ends that contact (the user's, 18 December 2026). */
export function serviceLetDown(g0: GameState, p: Patron): { g: GameState; line: string } {
  const g = { ...g0, ship: { ...g0.ship, patrons: markDropped(g0.ship.patrons ?? [], p) } };
  if (servesIn(p) !== "scout") return navyLetDown(g, p);
  return { g: { ...g, ship: { ...g.ship, regulars: dropRegular(g.ship.regulars, p) } }, line: `The Scouts won't forget it: ${p.who} won't offer us work again.` };
}

/**
 * The crime a job is, if it is one (the user's, 6 December 2026: marked so it can't be mistaken): smuggling (goods
 * carried secretly, contraband if found), murder (an assassination), or piracy (any other attack on a lawful ship: a
 * cargo, a data packet or a person taken off her, the ship hijacked or destroyed). Hunting a pirate is no crime (her
 * ship isn't lawful). A pardon offered doesn't change what it is: the attack is reported all the same until it's given.
 */
export function crimeOf(m: Mission): "smuggling" | "murder" | "piracy" | import("./law").FootCrime | null {
  if (m.site) return m.site.crime ?? null;
  if (m.kind === "secret") return "smuggling";
  if (m.kind !== "target" || !m.target || m.target.goal === "pirate") return null;
  return m.target.murder ? "murder" : "piracy";
}

/** What a survey is of: the main world by name, another body with its system's. */
export const surveyName = (m: Mission) => (m.body ? `${m.body}, in the ${m.toName} system` : m.toName);

/** What the job is, in a line: "Transport goods: 8 t to Rhylanor within 21 days, Cr48,000". */
export function missionText(p: Patron): string {
  const m = p.mission;
  if (m.goals) return `${m.text}${m.spy ? ` (${m.spy === "counter" ? "counter-espionage" : "espionage"})` : ""}: ${m.goals.map((x) => x.text).join("; ")}, ${within(p)}, for up to ${cr(m.pay)}${m.pardon ? ", and a pardon" : ""}`;
  // A base's job reports at any base of its kind and power (reportPolity, 45be61f): the year-long naval run found the
  // briefing still said "reported back here".
  const pol = reportPolity(p);
  const back = `${pol ? "at" : "here at"} ${reportedAt(p.station, pol, p.where)}`;
  const what = m.seeds ? `a Detailed Scan of every world and moon in the ${m.toName} system (${m.seeds.length}), reported back ${back}`
    : m.kind === "survey" ? `a Detailed Scan of ${surveyName(m)}, reported back ${back}`
    : m.kind === "beacon" ? `the hazard beacon at the ${m.toName} system's jump limit serviced (hours of work, clear of the jump shadows there), reported back ${back}`
    : m.kind === "monitor" ? `${m.watch} days' watch on ${m.toName} from orbit, reported back ${back}`
    : m.kind === "courier" ? `to the ${p.station ?? "naval"} base at ${m.toName}, unopened`
    : m.kind === "hunt" ? `the one suspected in the ${m.toName} system: find it (a Detailed Scan finds a hidden base) and report it ${back}`
    : m.escort ? `the ${m.escort.kind} ${m.escort.name} (${m.escort.tons} t, Jump-${m.escort.jump}) seen safely to ${m.toName}`
    : m.kind === "person" ? `a passenger to ${m.toName} (a stateroom)` : m.kind === "data" ? `a data package to ${m.toName}`
    : m.danger ? `${m.tons} t of ${m.danger.name} to ${m.toName} (hazardous: ${DANGERS[m.danger.kind].risk})`
    : `${m.tons} t to ${m.toName}${m.kind === "secret" ? " (don't ask what: it would not pass a search)" : m.kind === "dangerous" ? " (hazardous: it may damage the ship)" : ""}`;
  return `${m.text}: ${what}, ${within(p)}, for ${cr(m.pay)}`;
}

/** A job's time: "within 21 days", or none. */
const within = (p: Patron): string => (p.noLimit ? "with no time limit" : `within ${p.mission.days} days`);

/** Whether a job taken is past its due date by `today` (a day number): never with no time limit. */
export const pastDue = (p: Patron, today: number): boolean => !!p.due && dayOf(p.due) < today;

/**
 * A system survey: every world and moon with ground to scan (corsair.ts hasGround), and the days a JOB_THRUST ship takes
 * to go round them, in from the main world's jump limit, on to the nearest left each time, and out to a jump limit.
 */
function systemSurvey(u: Universe, w: World, date: string): { seeds: string[]; days: number } {
  try {
    const { system, names } = systemOfWorld(u, w, date), all = bodiesFor(system, names, w), left = all.filter(hasGround), seeds = left.map((b) => b.seed!);
    const main = all.find((b) => b.main);
    if (!left.length || !main) return { seeds, days: 0 };
    let at: { x: number; y: number } = clearOf(system, all, main), last = main, hours = 0;
    while (left.length) {
      const next = left.reduce((a, b) => (kmBetween(at, b) < kmBetween(at, a) ? b : a));
      hours += runHours(kmBetween(at, next), JOB_THRUST, false);
      left.splice(left.indexOf(next), 1);
      at = last = next;
    }
    return { seeds, days: Math.ceil((hours + runHours(kmBetween(at, clearOf(system, all, last)), JOB_THRUST, true)) / 24) };
  } catch { return { seeds: [], days: 0 }; }
}

/** The body a survey is of: the main world one time in three, else another world or moon there with a profile. */
function surveyBody(u: Universe, w: World, date: string, d: { roll: (n: number) => number }): { seed: string; name?: string } {
  const main = { seed: w.seed };
  if (d.roll(1) <= 2) return main;
  try {
    const { system, names } = systemOfWorld(u, w, date);
    const others = bodiesFor(system, names, w).filter((b) => b.seed && !b.main && b.seed !== w.seed);
    if (!others.length) return main;
    const b = others[(d.roll(3) * 7) % others.length]!;
    return { seed: b.seed!, name: b.name };
  } catch { return main; }
}

/** The patrons still in touch: within their 28 days, or with a job running. */
export function patronsNow(g: GameState): Patron[] {
  const today = dayOf(g.date);
  return (g.ship.patrons ?? []).filter((p) => (p.taken && !p.done) || dayOf(p.until) >= today);
}

/** A patron met (or a job finished): kept, the lapsed ones dropped. */
function withPatrons(g: GameState, list: Patron[]): GameState {
  return { ...g, ship: { ...g.ship, patrons: list } };
}


/** The jobs whose cargo or passenger is aboard. */
const jobsAboard = (g: GameState): Set<string | undefined> => new Set([...g.ship.hold.map(lotMission), ...(g.ship.passengers ?? []).map((x) => x.mission)]);

/**
 * Jobs that can't be finished now: the cargo seized, dumped or sold off, the passenger gone. Cargo in a ship of ours
 * laid up (fleet.ts) is still ours to deliver (playtest, 16 December 2026: a job lost the moment its ship was laid up). The patron hears of it
 * and the job ends unpaid. Null if none.
 */
export function lostJobs(g: GameState): GameState | null {
  const aboard = jobsAboard(g);
  for (const p of laidUp(g.ship)) for (const l of p.vessel.hold) aboard.add(lotMission(l));
  const lost = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && !NOTHING_ABOARD.has(p.mission.kind) && !aboard.has(p.id));
  if (!lost.length) return null;
  const ids = new Set(lost.map((p) => p.id));
  const gone: string[] = [];
  for (const p of lost) { const b = letDown(g, p); g = b.g; if (b.line) gone.push(b.line); }
  return { ...g, ship: { ...g.ship, patrons: (g.ship.patrons ?? []).map((p) => (ids.has(p.id) ? { ...p, done: "lost" as const, until: addDays(g.date, CONTACT_DAYS) } : p)),
    log: loggedInOrder(g, ...lost.map((p) => `The job for ${p.who} is lost: ${p.mission.kind === "person" ? "the passenger is no longer aboard" : "the cargo is no longer aboard"}.`), ...gone) } };
}

/** Why a job can't be taken now, or null. */
export function cannotTake(g: GameState, p: Patron, freeRooms: number): string | null {
  if (p.taken) return "Already taken";
  const court = courtFirst(g);
  if (court) return court;
  if (g.at !== p.at) return `Only at ${p.where}`;
  if (p.station && stationHere(g) !== p.station) return p.station === "corsair" ? "Only landed at the corsair base" : `Only docked at the ${p.station} base`;
  const m = p.mission;
  if (m.tons && m.tons > roomLeft(g)) return `It needs ${m.tons} t of the hold`;
  const other = m.escort && escortJob(g)?.mission.escort;
  if (other) return `We have a ship in our charge already, the ${other.name}`;
  if (m.escort && navyEscort(g)) return "Not while the Navy's escort is with us";
  if (m.kind === "person" && freeRooms < 1) return "It needs a free stateroom";
  // They travel as a high passenger does, a ton of luggage in the hold.
  if (m.kind === "person" && LUGGAGE_TONS.high > roomLeft(g)) return `Their luggage needs ${LUGGAGE_TONS.high} t of the hold`;
  return null;
}

/** Take the job: the goods in the hold (a secret cargo as what it is), the passenger aboard. */
export function takeJob(g: GameState, id: string): GameState {
  const p = patronOf(g, id);
  if (!p || p.taken) return g;
  const m = p.mission, today = now(g).date, due = p.noLimit ? undefined : addDays(today, m.days);
  let ship = { ...g.ship };
  if (m.kind === "secret") {
    const good = GOODS.find((x) => x.d66 === m.d66)!;
    ship = { ...ship, hold: [...ship.hold, { kind: "goods", d66: good.d66, name: good.name, tons: m.tons!, paid: 0, from: g.at, bought: today, mission: p.id }] };
  } else if (m.tons) {
    ship = { ...ship, hold: [...ship.hold, { kind: "freight", id: `${p.id}|lot`, tons: m.tons, from: g.at, to: m.to, toName: m.toName, fee: 0, due: lotDue(g, due), mission: p.id, ...(m.kind === "dangerous" ? { dangerous: true } : {}), ...(m.danger ? { hazard: { ...m.danger, since: today, weeks: 0 } } : {}) }] };
  } else if (m.kind === "person") {
    ship = { ...ship, passengers: [...(ship.passengers ?? []), { id: `${p.id}|pax`, passage: "high", count: 1, from: g.at, to: m.to, fare: 0, boarded: today, mission: p.id }] };
  }
  const list = (ship.patrons ?? []).map((x) => (x.id === id ? { ...x, taken: today, ...(due ? { due } : {}) } : x));
  return { ...g, ship: { ...ship, patrons: list, log: loggedInOrder(g, `Took a job from ${p.who} (${p.title}): ${missionText(p)}.`) } };
}

// ---- The services' time (honours.ts) -----------------------------------------------------------

/** How much longer a naval or scout base's job has to run (honours.ts jobTime): 1 for anyone else's. */
export function jobTimeOf(u: Universe, g: GameState, p: Patron): number {
  const service = servesIn(p), w = service ? u.byHex.get(p.at) : undefined;
  return service && w ? jobTime(g, u, authorityOf(w).id, service) : 1;
}

/**
 * A naval or scout base's job given its service's time in the polity (the user's, 18 December 2026): the normal span
 * times jobTime (a tenth more as standard), or no time limit; never shorter than it is, so a level lost later takes
 * nothing back. Taken, its due date goes with it. The patron itself if nothing changes.
 */
export function timed(u: Universe, g: GameState, p: Patron): Patron {
  const f = jobTimeOf(u, g, p), span = p.span ?? p.mission.days;
  if (p.noLimit || f === 1) return p;
  if (f === Infinity) { const { due: _d, ...rest } = p; return { ...rest, span, noLimit: true }; }
  const days = Math.ceil(span * f);
  if (days <= p.mission.days) return p;
  return { ...p, span, mission: { ...p.mission, days }, ...(p.taken ? { due: addDays(p.taken, days) } : {}) };
}

/** A job's cargo's due date: the job's, or a century off with no time limit (a lot has to have one). */
const lotDue = (g: GameState, due: string | undefined): string => due ?? addDays(g.date, 36_525);

/**
 * The jobs out given more time when a level rises (timed): offers and jobs taken alike, a job's cargo with it, the log
 * saying so for those taken. Never one already past its due date (it stays late). Null if none changes.
 */
export function stretchJobs(g: GameState, u: Universe): GameState | null {
  const today = dayOf(g.date), changed = new Map<string, Patron>();
  const patrons = (g.ship.patrons ?? []).map((p) => {
    if (p.done || (p.taken ? pastDue(p, today) : dayOf(p.until) < today)) return p;
    const q = timed(u, g, p);
    if (q !== p) changed.set(q.id, q);
    return q;
  });
  if (!changed.size) return null;
  const hold = g.ship.hold.map((l) => { const p = l.kind === "freight" && l.mission ? changed.get(l.mission) : undefined; return p?.taken && l.kind === "freight" ? { ...l, due: lotDue(g, p.due) } : l; });
  const lines = [...changed.values()].filter((p) => p.taken).map((p) => `${possessive(p.who)} job (${p.mission.text}) has longer to run: ${p.noLimit ? "no time limit now" : `due ${p.due}`}.`);
  return { ...g, ship: { ...g.ship, patrons, hold, ...(lines.length ? { log: loggedInOrder(g, ...lines) } : {}) } };
}

/** Hero in the news (honours.ts heroAt): DM+1 on a patron's roll at a world of the polity. */
export const heroDM = (g: GameState, u: Universe, w: World): number => (heroAt(g, u, w) ? 1 : 0);

/**
 * Offers left open lapse on a jump out (the user's pick 1a, 15 December 2026): once the ship has jumped they can't be
 * done in time, so each goes as Decline would (declineJob). Taken jobs and finished ones stay; a trip within the
 * system leaves them open.
 */
export function lapseOffers(g: GameState): GameState {
  const list = g.ship.patrons ?? [], kept = list.filter((p) => p.taken || p.done);
  return kept.length === list.length ? g : withPatrons(g, kept);
}

/** Work offered and not answered yet, that lapses as we jump. */
export const openOffers = (g: GameState): Patron[] => patronsNow(g).filter((p) => !p.taken && !p.done);

/** Turn the job down: the patron goes, and the log says so (N1's playtest, 18 December 2026: nothing did). */
export function declineJob(g: GameState, id: string): GameState {
  const p = patronOf(g, id);
  if (!p || p.taken) return g;
  const left = withPatrons(g, (g.ship.patrons ?? []).filter((x) => x.id !== id));
  return { ...left, ship: { ...left.ship, log: logged(left, `Turned down ${possessive(p.who)} job: ${p.mission.text.toLowerCase()}.${p.regular ? " Their next work comes after the month's wait." : ""}`) } };
}

/** Jobs that put nothing in the hold or a stateroom: a dispatch, data, a report. They can be handed over during an inspection. */
export const NOTHING_ABOARD: ReadonlySet<MissionKind> = new Set<MissionKind>(["survey", "data", "courier", "hunt", "rescue", "target", "anti", "site", "escort", "beacon", "monitor"]);
/**
 * The power whose bases take a base job's report (the user's pick 1a, 15 December 2026): a naval base's job at any naval
 * base of it, a scout base's at any scout base of it, not only where it was given. Null for a job from the starport or a
 * corsair base, or from a world with no other of its power known (polity.ts oneWorld): those are reported where given.
 * A job taken before this was kept falls back to the world it was given at (`worldOf`).
 */
export function reportPolity(p: Patron, worldOf?: (at: string) => World | undefined): string | null {
  if (p.station !== "naval" && p.station !== "scout") return null;
  const met = p.polity || p.navy ? undefined : worldOf?.(p.at);
  const pol = p.polity ?? p.navy ?? (met ? authorityOf(met).id : undefined);
  return pol && !oneWorld(pol) ? pol : null;
}

/** Whether a job reported back (not a delivery) can be reported at `here`, berthed at `where`. */
export function reportsAt(p: Patron, here: World, where: Where, worldOf?: (at: string) => World | undefined): boolean {
  if (where !== (p.station ?? "port")) return false;
  if (p.at === here.at) return true;
  const pol = reportPolity(p, worldOf);
  return !!pol && basesAt(here).some((b) => b.kind === p.station) && authorityOf(here).id === pol;
}

/** Each power's bases of a kind (cached by universe, and again when its worlds grow), for the nearest to report at. */
const basesOfPower = new WeakMap<Universe, Map<string, World[]>>();
/** The nearest base of the job's kind and power to `from`, for the star map; null for a job reported where given. */
export function nearestReportBase(u: Universe, from: World, p: Patron): World | null {
  const pol = reportPolity(p, (at) => u.byHex.get(at));
  if (!pol) return null;
  const kind = p.station as BaseKind, key = `${kind}|${pol}|${u.worlds.length}`;
  let byKey = basesOfPower.get(u);
  if (!byKey) basesOfPower.set(u, (byKey = new Map()));
  let list = byKey.get(key);
  if (!list) byKey.set(key, (list = u.worlds.filter((w) => basesAt(w).some((b) => b.kind === kind) && authorityOf(w).id === pol)));
  let best: World | null = null, bestPc = Infinity;
  for (const w of list) { const pc = parsecs(from, w); if (pc < bestPc) { best = w; bestPc = pc; } }
  return best;
}

/** The fuller missions' kinds (missions.ts): played out and reported by missionplay.ts, not delivered here. */
export const NEW_KINDS: ReadonlySet<MissionKind> = new Set<MissionKind>(["rescue", "target", "anti", "site"]);

/**
 * Jobs done at this port (in port, at `here`): goods, a passenger or data delivered at the world they were for; a
 * survey reported back where it was given. Paid if on time; late, nothing. A betrayal (roll 66) is sprung on the way
 * in (springTrap), not here. Returns null if nothing is due. With customs or the police aboard (`inspected`), only
 * jobs with nothing to bring off the ship: a sealed dispatch is handed over, cargo and passengers wait.
 */
export function jobsHere(g: GameState, here: World, where: Where = "port", inspected = false, worldOf?: (at: string) => World | undefined): { g: GameState; lines: string[] } | null {
  const today = dayOf(g.date);
  const scanned = (seed: string, since: string) => (g.ship.scans ?? []).some((s) => s.seed === seed && s.ok && dayOf(s.date) >= dayOf(since));
  // Reported back where the patron was met: the starport, or the base (bases.ts), or any base of its kind and power.
  const back = (p: Patron) => reportsAt(p, here, where, worldOf), aboard = jobsAboard(g);
  const done = (p: Patron) => {
    const m = p.mission;
    if (NEW_KINDS.has(m.kind)) return false;
    if (inspected && !NOTHING_ABOARD.has(m.kind)) return false;
    if (m.seeds) return back(p) && m.seeds.every((s) => scanned(s, p.taken!));
    if (m.kind === "survey") return back(p) && scanned(m.seed ?? "", p.taken!);
    if (m.kind === "beacon" || m.kind === "monitor") return back(p) && !!p.worked;
    // Found before or since the job was taken: no scan again for a base we know (the user's, 6 December 2026).
    if (m.kind === "hunt") return back(p) && (g.ship.corsairs ?? []).some((c) => c.at === m.to);
    if (m.kind === "courier") return m.to === here.at && where === (p.station ?? "naval");
    if (m.escort && (escortHeld(g, false) || m.escort.waits)) return false;
    return m.to === here.at && where === "port" && !m.trap && (NOTHING_ABOARD.has(m.kind) || aboard.has(p.id));
  };
  const due = (g.ship.patrons ?? []).filter((p) => p.taken && !p.done && done(p));
  if (!due.length) return null;
  let credits = g.ship.credits;
  const lines: string[] = [];
  const ids = new Set(due.map((p) => p.id)), shortPaid = new Map<string, number>();
  let regulars = g.ship.regulars;
  for (const p of due) {
    const late = pastDue(p, today);
    // A delivery come in late is taken all the same, its fee cut by 1D+4 tenths, as late freight's is (Core p241; the
    // user's pick 19c, 15 December 2026: it was taken for nothing). Other jobs late pay nothing.
    const cut = late && lateDelivery(p) ? lateCut(p) : null;
    // Cargo lost on the way (shot away in a fight): paid for what is handed over, by the ton, as freight is (the corners
    // run, 18 December 2026: 14 t of 16 paid in full).
    const want = p.mission.tons ?? 0, got = want ? Math.min(want, tonsOf(g.ship.hold.filter((l) => lotMission(l) === p.id))) : 0;
    const share = want ? got / want : 1, short = share < 1 ? ` for the ${got} t of ${want} that came through` : "";
    const pay = Math.round((cut ? cut.pay : p.mission.pay) * share);
    if (!late || cut) credits += pay;
    if (cut || short) shortPaid.set(p.id, pay);
    lines.push(cut ? `${p.who} takes the ${p.mission.text.toLowerCase()} delivery, late (due ${p.due}): ${pay ? `${cr(pay)} paid${short}, the fee cut by ${cut.tenths} tenths` : "the fee cut to nothing (1D+4 tenths off, and the die came up 6)"}.`
      : late ? `${p.who} won't pay for the ${p.mission.text.toLowerCase()} job: it came in after ${p.due}.`
      : `${p.mission.text} for ${p.who} done at ${here.name}: ${cr(pay)} paid${short}.`);
    // Done on time, a regular, as after a mission (missionplay.ts reportMission): these jobs never made one, so six
    // Naval Intelligence officers at one base, all paid, were forgotten a month later (the user's, 6 December 2026).
    if (!late && !p.mission.trap) {
      const r = befriend(regulars ?? [], p, g.date);
      regulars = r.regulars;
      if (r.line) lines.push(r.line);
    }
  }
  const hold = g.ship.hold.filter((l) => !(lotMission(l) !== undefined && ids.has(lotMission(l)!)));
  const passengers = (g.ship.passengers ?? []).filter((x) => !(x.mission && ids.has(x.mission)));
  let patrons = (g.ship.patrons ?? []).map((p) => (ids.has(p.id) ? { ...p, done: pastDue(p, today) ? "late" as const : "paid" as const, ...(shortPaid.has(p.id) ? { paid: shortPaid.get(p.id)! } : {}), until: addDays(g.date, CONTACT_DAYS) } : p));
  // Naval Intelligence let down by a late job: remembered on its table (navyLetDown).
  let navyFails = g.ship.navyFails, navyServed = g.ship.navyServed;
  for (const p of due) if (p.navy && !p.lateBarred && pastDue(p, today)) {
    const b = serviceLetDown({ ...g, ship: { ...g.ship, navyFails, regulars: regulars ?? g.ship.regulars, ...(navyServed ? { navyServed } : {}) } }, p);
    navyFails = b.g.ship.navyFails; regulars = b.g.ship.regulars; navyServed = b.g.ship.navyServed; patrons = markDropped(patrons, p);
    lines.push(b.line);
  }
  // What the corsairs make of it (corsairstanding.ts): those done on time, for them or against pirates.
  const heard = due.filter((p) => !p.mission.trap && !pastDue(p, today)).reduce(corsairsHearJob, g);
  return { g: { ...heard, ship: { ...heard.ship, credits, books: booked(g.ship, "missions", credits - g.ship.credits), hold, passengers, patrons, ...(navyFails ? { navyFails } : {}), ...(navyServed ? { navyServed } : {}), ...(regulars ? { regulars } : {}), log: loggedInOrder(g, ...lines) } }, lines };
}

/** The regular a patron is, if any: the same person at the same place. */
export const regularOf = (regs: readonly Regular[] | undefined, p: { who: string; at: string; title?: string }) => (regs ?? []).find((x) => x.who === p.who && x.at === p.at && (!p.title || x.title === p.title));
/** The regulars without this patron: their standing ended. */
export const dropRegular = (regs: readonly Regular[] | undefined, p: { who: string; at: string }) => (regs ?? []).filter((x) => !(x.who === p.who && x.at === p.at));

/** A success: a patron becomes a regular, or a regular's count goes up. The log line for a new one. */
export function befriend(regs: readonly Regular[], p: Patron, date: string): { regulars: Regular[]; line: string | null } {
  if (p.dropped) return { regulars: [...regs], line: null };
  const mine = regularOf(regs, p);
  // A job done: they may be called on again at once (missionplay.ts callBlock; the user's, 18 December 2026).
  const reg: Regular = mine ? { ...mine, done: mine.done + 1, again: true }
    : { id: `reg|${p.id}`, who: p.who, title: p.title, roll: p.roll ?? 0, at: p.at, where: p.where, ...(p.station ? { station: p.station } : {}), ...(p.service ? { service: p.service } : {}), done: 1, since: date };
  return { regulars: [...regs.filter((x) => x !== mine), reg],
    line: mine ? null : `${p.who} will call on us again: a regular at ${p.station ? `the ${p.station} base at ` : ""}${p.where} (Comms, Contacts).` };
}

/**
 * A betrayal sprung (roll 66): arrived in the system the job was for, in space, the patron's people are waiting. The
 * job ends (the cargo was a decoy, the passenger slips away), and the caller starts the fight. Null if none waits.
 */
export function springTrap(g: GameState): { g: GameState; cause: string; seed: number } | null {
  if (g.ship.jump || g.ship.trip) return null;
  // Anti-piracy's betrayal waits in the pirates' own system; a target ship's is her escort, a search's the bait.
  const p = (g.ship.patrons ?? []).find((x) => x.taken && !x.done && x.mission.trap
    && (x.mission.kind === "anti" ? x.mission.anti?.base === g.at : !NEW_KINDS.has(x.mission.kind) && x.mission.to === g.at));
  if (!p) return null;
  const hold = g.ship.hold.filter((l) => lotMission(l) !== p.id);
  const passengers = (g.ship.passengers ?? []).filter((x) => x.mission !== p.id);
  const patrons = (g.ship.patrons ?? []).map((x) => (x.id === p.id ? { ...x, done: "betrayed" as const } : x));
  const line = `The job for ${p.who} was a trap: an armed ship was waiting for us at ${p.mission.anti?.baseName ?? p.mission.toName}${p.mission.tons ? ", and the cargo is worthless ballast" : ""}.`;
  const seed = times31(p.id);
  // Whoever set us up is no regular of ours (playtest: a setup patron stayed one).
  const regulars = dropRegular(g.ship.regulars, p);
  return { g: { ...g, ship: { ...g.ship, hold, passengers, patrons, regulars, log: loggedInOrder(g, line) } }, cause: `An ambush: ${possessive(p.who)} job was a trap`, seed: seed % 100_000 };
}

/** A Navy job let down (patrons.ts navyLetDown): the base's world (hex), the day, the power (old saves may lack it). */
export interface NavyFail { base: string; date: string; auth?: string }
