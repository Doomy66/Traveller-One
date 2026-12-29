/**
 * The fuller missions (docs/missions.md, agreed with the user 4 December 2026): search and rescue, targeted piracy,
 * assassination and anti-piracy, with espionage and counter-espionage as framings of them. This file holds what a
 * mission is and how one is offered; missionplay.ts how one is played out and reported.
 *
 * The book's Random Mission table decides (CRB p93), rolled again only where the ship still can't play it out:
 * 11 assassinate, 13 destroy a target (anti-piracy from an anti-piracy patron with a corsair base within 4 parsecs),
 * 14 steal from a target, 15 aid in a burglary (sitejobs.ts, as 11, 14 and 21 are half the time, and 23, 24, 63 and 64 a third), 16 stop a burglary, 26 sabotage and 65 aid a target (sitejobs.ts), 21 retrieve data (a data packet off a ship), 23 find a lost cargo, 24 find a lost person, 54 explore a ruin (sitejobs.ts),
 * 55 salvage a ship, 61 hijack a ship, 63 protect a target (anti-piracy, as 13, or in port an escort: escort.ts), 64 save a target (in port an escort too, or a ship to find). Everything about
 * how they run is house rules, the user's, each marked in docs/missions.md.
 */
import { tonsOf } from "./trade/cargo";
import { andList, plural } from "./text";
import { type Dice, dice, pickOf } from "./seeded";
import { shipName, pirateName } from "./shipnames";
import { parsecs, systemOfWorld, type Universe, type World } from "./universe";
import { dayOf, addDays, clockHours, dateAtHour, hhmm } from "./calendar";
import { type GameState } from "./game";
import { GOODS, randomCargo } from "./trade/tables";
import { canTrade, tradesWithUs } from "./trade/market";
import { hasHiddenBase } from "./corsair";
import { authorityOf, officialName, oneWorld } from "./polity";
import { basesAt, bodiesFor, servesIn } from "./bases";
import { clearOf } from "./travel";
import { AU_KM } from "@planethex/gen/jump";
import { SHIP } from "./ship";
import { jobCourse, jobDays, jobSystems, reachOf } from "./route";
import type { ContactKind } from "./traffic";
import { siteMission, type Match, type SiteJob, type SiteWork } from "./sitejobs";
import { kindValue, kindTons, kindStats } from "./combat/targets";

const round100 = (n: number) => Math.round(n / 100) * 100;

/** A goal of a mission, ticked off when it is met (the date), with what it pays. */
export interface Goal {
  id: string;
  text: string;
  pay: number;
  /** A lesser success (search and rescue's location only): pays its own line if nothing better is met. */
  part?: boolean;
  /** Goals counted towards a number (anti-piracy's pirate ships, captives handed in). */
  need?: number;
  have?: number;
  /** What was counted on each day, so those counted by the due date are paid for (missionplay.ts inTime). Jobs taken before this haven't it. */
  dated?: { date: string; n: number }[];
  /** A cargo wanted: its tons, and the tons handed over, paid by the ton (playtest, 16 December 2026: any part of it paid for all). Jobs taken before this have neither. A lost crew's
   * goal counts heads the same way: her crew, and those brought back, paid by the head (the user's, 18 December 2026). */
  tons?: number;
  got?: number;
  done?: string;
  /** Counted towards a number, but its pay is for them all (a system surveyed). */
  all?: true;
  /** Screens only (missionplay.ts goalsNow): met by what is aboard, not yet handed over or reported. */
  aboard?: boolean;
}

export type Want = "vessel" | "crew" | "cargo";
export interface Cargo { d66: number; name: string; tons: number }

/**
 * Where a search "between" two bodies is, as AU off the first: halfway to the second as they stood the day she was
 * lost, and kept there beside the first. The two go round at their own speeds, so their midpoint now would drift
 * millions of km a day, and the area would be gone from under a ship sent to it.
 */
export function betweenRel(u: Universe, w: World, r: Pick<Rescue, "lost" | "body" | "to">): { x: number; y: number } {
  const key = `${w.at}|${r.lost}|${r.body}|${r.to}`, held = betweenHeld.get(key);
  if (held) return held;
  const { system, names } = systemOfWorld(u, w, r.lost, 0);
  const bodies = bodiesFor(system, names, w);
  const a = bodies.find((b) => b.key === r.body), b = bodies.find((b) => b.key === r.to);
  const rel = a && b ? { x: (b.x - a.x) / 2, y: (b.y - a.y) / 2 } : { x: 0, y: 0 };
  betweenHeld.set(key, rel);
  return rel;
}
const betweenHeld = new Map<string, { x: number; y: number }>();
/** How far off a body's surface the middle of a search area beside it is, km. */
const NEAR_KM = 30_000;

/**
 * Where a search area is, as AU off its body (the main world, at its 100-diameter limit): the limit as it stood the
 * day she was lost, kept there beside the world. Where the limit is the star's shadow it swings round with the
 * world's orbit, millions of km a day, and worked out afresh she was found tens of millions of km from the area,
 * and moved on again the next day (the user's, 13 December 2026). Between two bodies: betweenRel. By a body: beside it,
 * NEAR_KM clear of its surface (playtest, 16 December 2026: the area was centred on it, and "Go to the search area"
 * parked us in the middle of a gas giant).
 */
export function areaRel(u: Universe, w: World, r: Pick<Rescue, "lost" | "body" | "to" | "mode">): { x: number; y: number } {
  if (r.mode === "between") return betweenRel(u, w, r);
  const key = `${w.at}|${r.lost}|${r.mode === "clear" ? "clear" : r.body}`, held = betweenHeld.get(key);
  if (held) return held;
  const { system, names } = systemOfWorld(u, w, r.lost, 0);
  const bodies = bodiesFor(system, names, w), main = bodies.find((b) => b.main) ?? bodies[0];
  const c = r.mode === "clear" && main ? clearOf(system, bodies, main) : undefined;
  const near = () => ({ x: ((bodies.find((b) => b.key === r.body) ?? main)?.diameterKm ?? 0) / 2 / AU_KM + NEAR_KM / AU_KM, y: 0 });
  const rel = r.mode !== "clear" ? near() : main && c ? { x: c.x - main.x, y: c.y - main.y } : { x: 0, y: 0 };
  betweenHeld.set(key, rel);
  return rel;
}

/** A search and rescue (the user's design): the last known position, the search area in patches, and what is found. */
export interface Rescue {
  want: Want;
  /** The system (hex) and the place: by a body, at the main world's 100-diameter limit, or between two bodies. */
  at: string;
  atName: string;
  /** Where she can be brought in, if not where the job was given: a base of the job's kind and power in her own system (S1's playtest). */
  home?: string;
  body: string;
  mode: "orbit" | "clear" | "between";
  to?: string;
  where: string;
  lost: string;
  /** The area's patches, the one she lies in, those covered (by us or the rival). */
  patches: number;
  her: number;
  covered: number[];
  /** Our sweeps so far. */
  sweeps: number;
  find: "wreck" | "crippled" | "frozen" | "bait";
  ship: { name: string; kind: ContactKind; tons: number; value: number; crew: number; cargo: Cargo[] };
  /** Days her awake crew can live from when she was lost (2D + 7). */
  life: number;
  rival?: { kind: "pirate" | "jumper" | "company"; name: string; ship: ContactKind; after: number; covered: number[];
    /** A pirate who has fought us over the find; gone from the search; warned, and won't hear another word (missionplay.ts). */
    sprung?: true; gone?: true; deaf?: true };
  /** Found: when (date and game hour from the epoch), by whom, and whether her crew had died by then. */
  found?: { date: string; h: number; by: "us" | "rival"; dead: boolean };
  /** Her damage, rolled when she is found (crippled). */
  faults?: HerFault[];
  /** Her crew taken aboard us; her cargo carried off; brought in under a prize crew; stripped by the rival. */
  crewOff?: number;
  cargoOff?: boolean;
  crewed?: string[];
  stripped?: boolean;
  /** A wreck salvaged, once (missionplay.ts salvageHer). */
  salvaged?: boolean;
}

/**
 * Where a lost ship stands, read from the rescue's record in one place. `gone`: a rival other than a pirate stripped
 * her and took her (nothing left to find); `wreck`: her crew died before she was found, or a pirate rival stripped her;
 * `onSensors`: found and still out there, ours to go to (not crewed home, not gone, and not salvaged with
 * her cargo off her: what is left has broken up, as a find met by chance goes; the user's, 17 December 2026); `cargoInHer`: her cargo still in
 * her holds; `crewInHer`: her crew alive aboard her.
 */
export const herGone = (r: Rescue): boolean => !!r.stripped && r.rival?.kind !== "pirate";
export const herWreck = (r: Rescue): boolean => !!r.found?.dead || !!r.stripped;
export const cargoInHer = (r: Rescue): boolean => !r.cargoOff && !r.stripped && r.ship.cargo.length > 0;
export const onSensors = (r: Rescue): boolean => !!r.found && !r.crewed && !herGone(r) && !(r.salvaged && !cargoInHer(r));

/** A fault on a crippled ship (house rule): 1D of them, Severity 1D-2 (at least 1), destroyed on a 6 (a yard's work). */
export interface HerFault { id: string; kind: "mdrive" | "power" | "jdrive" | "sensors" | "hull"; severity: number; destroyed?: boolean }

/** One stop on a target ship's route: the system, and the game hours (from the epoch) she arrives and leaves. */
export interface Stop { at: string; name: string; arrive: number; leave: number }

/** The share of a lost ship's value paid for bringing her in, and of what comes back unasked as her owners' salvage award (house rule, 4 and 17 December 2026). */
export const SALVAGE_SHARE = 0.05;
/** That share of a worth (Cr), to the nearest Cr100: the award as promised and as paid. */
export const salvageOf = (worth: number): number => round100(worth * SALVAGE_SHARE);

export type TargetGoal = "cargo" | "cargo+destroy" | "ship" | "destroy" | "pirate" | "data" | "person";

/** A target ship (targeted piracy, assassination): kept with the mission, on her own route. */
export interface TargetShip {
  goal: TargetGoal;
  name: string;
  kind: ContactKind;
  tons: number;
  value: number;
  /** The cargo wanted (a data packet has no tons); a person to be taken off her. */
  cargo?: Cargo;
  packet?: boolean;
  person?: string;
  /** Somebody aboard her is not to arrive: an assassination. */
  murder?: true;
  route: Stop[];
  /** The patron gave the time she leaves port, not only the day she arrives. */
  exact: boolean;
  /** Ships with her, and how many the patron said (a trap has more). */
  escort: number;
  /** The escort the patron named: a Patrol Corvette for an official's or the Navy's job, a Police Cutter otherwise. */
  guard?: ContactKind;
  claimed: number;
  /** Where the cargo or the ship is to be delivered, if not back to the patron. */
  deliver?: { at: string; name: string };
  /** A renowned pirate the Navy sends us after: she flies a heavy ship (combat/foes.ts PirateDanger 2). */
  heavy?: boolean;
  /** Dealt with: when, and how; the data packet aboard us. */
  taken?: string;
  destroyed?: string;
  packetAboard?: boolean;
}

/** Anti-piracy (the user's design): the area named, the base hidden near it, the goals. */
export interface AntiPiracy {
  area: string[];
  areaNames: string[];
  base: string;
  baseName: string;
  /** Recent attack sites the patron hands over (Drinaxian Companion p71). */
  attacks: { at: string; name: string; date: string }[];
  /** Pirate ships to deal with, and captives wanted (0: none). */
  ships: number;
  captives: number;
  /** The Navy's job: one of the ships at the base is a heavy one, the flagship. */
  flagship?: boolean;
}

/** The goals' pay summed, or the best one only (search and rescue's levels). */
export function goalsPay(m: { goals?: Goal[]; rescue?: Rescue; anti?: AntiPiracy; pay: number }): number {
  const gs = m.goals ?? [];
  if (!gs.length) return m.pay;
  // Search and rescue: the best of the find and the rest together (a scout ship and her crew both pay; goalsEarned).
  if (m.rescue) return Math.max(gs.filter((x) => !x.part).reduce((t, x) => t + x.pay, 0), ...gs.filter((x) => x.part).map((x) => x.pay));
  const sum = gs.reduce((t, x) => t + x.pay * (x.need ?? 1), 0);
  return m.anti ? Math.round(sum * 1.5) : sum;
}

/** What a goal met pays: its cargo by the ton, where only part of it was brought. */
const goalPay = (x: Goal): number => (x.tons && x.got !== undefined && x.got < x.tons ? Math.round((x.pay * x.got) / x.tons / 100) * 100 : x.pay);

/** What the goals met so far would pay. */
export function goalsEarned(m: { goals?: Goal[]; rescue?: Rescue; anti?: AntiPiracy }): number {
  const gs = m.goals ?? [];
  const met = gs.filter((x) => x.done || (x.have ?? 0) > 0);
  if (!met.length) return 0;
  if (m.rescue) {
    const full = met.filter((x) => !x.part);
    // Never less than the lesser success pays, for a ton or two of her cargo.
    return Math.max(full.reduce((t, x) => t + goalPay(x), 0), ...met.filter((x) => x.part).map(goalPay));
  }
  const sum = met.reduce((t, x) => t + goalPay(x) * (x.need ? Math.min(x.need, x.have ?? 0) : 1), 0);
  const all = gs.every((x) => (x.need ? (x.have ?? 0) >= x.need : !!x.done));
  return m.anti && all ? Math.round(sum * 1.5) : sum;
}

/** Whether a goal is met: done, or its count made up. */
export const goalMet = (x: Goal | undefined): boolean => !!x && (!!x.done || (x.need ? (x.have ?? 0) >= x.need : false));

/** A job of the Navy's: one from a base of its own, or row 53 of the patrons' table, a Naval Officer (Core p93). */
export const navysJob = (p: { station?: string; service?: "scout"; roll?: number }): boolean => servesIn(p) === "naval" || p.roll === 53;

/** How far a mission has got: everything met, something met, or nothing. */
export function successOf(m: { goals?: Goal[]; rescue?: Rescue }): "full" | "partial" | "none" {
  const gs = m.goals ?? [];
  const some = (x: Goal) => !!x.done || (x.have ?? 0) > 0;
  if (!gs.some(some)) return "none";
  if (m.rescue) return gs.some((x) => !x.part && goalMet(x)) ? "full" : "partial";
  return gs.every(goalMet) ? "full" : "partial";
}

// ---- Who wants what ------------------------------------------------------------------

/** Official patrons (CRB p93): 36 Police Officer, 53 Naval Officer, 66 Imperial Agent; they can offer a pardon. */
export const OFFICIAL = new Set([36, 53, 66]);
/** Anti-piracy patrons: the Navy, a local government or a corporation. */
export const ANTI = new Set([22, 23, 36, 44, 45, 53, 55, 66]);
/** Espionage (33 Spy, 45 Corporate Agent, 65 Agent of a Foreign Power) and counter-espionage (36, 66, Naval Intelligence). */
export const SPY = new Set([33, 45, 65]);
export const COUNTER = new Set([36, 66]);
/** Search and rescue: who wants the vessel, the crew or the cargo; the rest the dice decide. */
const WANTS: Record<number, Want> = { 41: "vessel", 42: "vessel", 43: "vessel", 46: "vessel", 53: "crew", 56: "crew", 64: "crew", 35: "crew", 24: "crew",
  44: "cargo", 45: "cargo", 12: "cargo" };

/** Who is offering, as missions see it: their Random Patron roll (0 for a base's), and where. */
export interface Offerer {
  roll: number;
  title: string;
  /** The authority whose official they are (a pardon, safe conduct), if official. */
  official?: string;
  station?: "naval" | "scout" | "corsair";
  /** The kind of base they are met at, where it isn't their service's own: a scout at a naval base (bases.ts scoutsAtNaval). */
  berth?: "naval";
  /** The grade of job on foot we are a match for, and our name brings (ground/company.ts); not said where there are none to be had. */
  level?: Match;
  /** The Navy, to a ship that is no match for an escort (patrons.ts ESCORT_FIT): their targets are ones with none. */
  weak?: boolean;
  trap: boolean;
}

/** A mission of the new kinds, ready for a patron. */
export interface NewMission {
  kind: "rescue" | "target" | "anti" | "site";
  text: string;
  to: string;
  toName: string;
  days: number;
  pay: number;
  goals: Goal[];
  brief: string;
  rescue?: Rescue;
  target?: TargetShip;
  anti?: AntiPiracy;
  site?: SiteJob;
  official?: string;
  pardon?: boolean;
  spy?: "espionage" | "counter";
  trap?: boolean;
}

/** "045-1105 at 14:30": a game hour for the briefing. */
export function hourText(g: GameState, h: number): string {
  const w = dateAtHour(g, h);
  return `${w.date} at ${hhmm(Math.floor(w.hour) * 60 + Math.floor((w.hour % 1) * 60))}`;
}

/**
 * The book's mission roll played as one of the new kinds, for this patron, or null (rolled again). `d` goes on
 * rolling from the patron's dice.
 */
export function newMission(u: Universe, g: GameState, here: World, d: Dice, roll: number, who: Offerer): NewMission | null {
  const anti = ANTI.has(who.roll) || who.station === "naval";
  const spy = SPY.has(who.roll) ? "espionage" as const : COUNTER.has(who.roll) || who.station === "naval" ? "counter" as const : undefined;
  // A base we've found counts: what we know is ours, and the navy may still be looking for it (the user's, 6 December 2026).
  const baseNear = u.worlds.some((w) => parsecs(here, w) <= 4 && hasHiddenBase(w));
  // On foot instead (sitejobs.ts): always for a burglary, one stopped, sabotage, somebody aided or a ruin; half the time for a theft or a killing (the user's pick 6a, 27 December 2026); a third for something or somebody lost, or protected. None of the Navy's or the Scouts' (they have their own rows), nor a trap.
  const foot = (does: SiteWork, on: number) => (who.trap || d.d6() < on ? null : onFoot(u, g, here, d, does, who));
  let m: NewMission | null = null;
  switch (roll) {
    case 15: m = foot("steal", 1); break;
    case 54: m = foot("explore", 1); break;
    case 16: case 65: m = foot("defend", 1); break;
    case 26: m = foot("sabotage", 1); break;
    case 11: m = foot("kill", 4) ?? (anti ? targetMission(u, g, here, d, "pirate", who) : spy && d.d6() <= 3 ? targetMission(u, g, here, d, "person", who) : targetMission(u, g, here, d, "destroy", who)); break;
    case 13: m = anti && baseNear ? antiMission(u, g, here, d, who) : targetMission(u, g, here, d, spy ? "person" : "destroy", who); break;
    case 14: m = foot("steal", 4) ?? targetMission(u, g, here, d, spy ? "data" : d.d6() <= 2 ? "cargo+destroy" : "cargo", who); break;
    case 21: m = foot(d.d6() <= 3 ? "steal" : "recover", 4) ?? targetMission(u, g, here, d, "data", who); break;
    case 23: m = foot("recover", 5) ?? rescueMission(u, g, here, d, "cargo", who); break;
    case 24: case 64: m = foot("rescue", 5) ?? rescueMission(u, g, here, d, WANTS[who.roll] === "vessel" || WANTS[who.roll] === "cargo" ? WANTS[who.roll]! : "crew", who); break;
    case 55: m = rescueMission(u, g, here, d, WANTS[who.roll] ?? (["vessel", "crew", "cargo"] as const)[Math.floor((d.d6() - 1) / 2)]!, who); break;
    case 61: m = targetMission(u, g, here, d, "ship", who); break;
    case 63: m = foot("defend", 5) ?? (anti && baseNear ? antiMission(u, g, here, d, who) : null); break;
  }
  return finished(m, who);
}

/**
 * Somebody's name, nobody's we know already (playtest, 17 December 2026: two Zev Pryces), those our jobs are about with
 * them (29 December 2026). `d` rolls it, as always; a clash is rolled again apart from it.
 */
export function strangerAt(g: GameState, d: Dice, seed: string): string {
  const name = (from: Dice) => `${pickOf(from, FIRST)} ${pickOf(from, LAST)}`;
  const jobs = g.ship.patrons ?? [], known = new Set([...(g.ship.regulars ?? []), ...jobs].map((p) => p.who).concat(jobs.flatMap((p) => [p.mission.target?.person, p.mission.site?.what]).filter((x) => x !== undefined)));
  const again = dice(seed, "another name");
  let who = name(d);
  for (let k = 0; k < 20 && known.has(who); k++) who = name(again);
  return who;
}

/** A job done on foot at a place that isn't a ship (sitejobs.ts), for this patron; null if there is nowhere for it round here. */
const onFoot = (u: Universe, g: GameState, here: World, d: Dice, does: SiteWork, who: Offerer): NewMission | null =>
  siteMission(u, g, here, d, does, { back: backText(here, who), lasts: LAST, person: strangerAt(g, d, `${here.at}|${g.date}`), level: who.level ?? 1, ...(who.official || ANTI.has(who.roll) ? { lawful: true } : {}) });

/** Naval Intelligence's own table's fuller jobs (patrons.ts navalPatronAt): each by name, not by the book's d66. */
export type NavalJob = "data" | "agent" | "destroy" | "ship" | "pirate" | "crew" | "cargo" | "vessel" | "anti" | "whole" | "raid" | "ruin";

/** One of Naval Intelligence's fuller jobs for this officer, or null if it can't be played from here. */
export function navalMission(u: Universe, g: GameState, here: World, d: Dice, job: NavalJob, who: Offerer): NewMission | null {
  const m = job === "raid" ? onFoot(u, g, here, d, "take", who) : job === "ruin" ? (d.d6() <= 3 ? onFoot(u, g, here, d, "explore", who) : null) ?? rescueMission(u, g, here, d, "cargo", who)
    : job === "anti" ? (u.worlds.some((w) => parsecs(here, w) <= 4 && hasHiddenBase(w)) ? antiMission(u, g, here, d, who) : null)
    : job === "crew" || job === "cargo" || job === "vessel" || job === "whole" ? rescueMission(u, g, here, d, job === "whole" ? "vessel" : job, who, job === "whole")
    : targetMission(u, g, here, d, job === "agent" ? "person" : job, who);
  return finished(m, who);
}

/** A mission rolled, finished for its patron: espionage's and the services' pay, an official's pardon, a trap. */
function finished(m: NewMission | null, who: Offerer): NewMission | null {
  if (!m) return null;
  // Espionage pays half as much again; so do Naval Intelligence and the Scout Service (as their jobs do now).
  const mult = (m.spy ? 1.5 : 1) * (who.station === "naval" || who.station === "scout" ? 1.5 : 1);
  if (mult !== 1) m = { ...m, goals: m.goals.map((x) => ({ ...x, pay: round100(x.pay * mult) })) };
  m.pay = goalsPay(m);
  // A pardon only where the job means an attack (N2's and S2's playtests: offered on Scout surveys and rescues).
  if (who.official) { m.official = who.official; if (m.target || m.anti || (m.site?.crime && m.site.crime !== "raid")) m.pardon = true; }
  if (who.trap) m.trap = true;
  return m;
}

/**
 * A corsair base contact's own work (the user's, 5 December 2026: jobs for pirates and others outside the law, played
 * as anywhere else): piracy (a cargo stolen, now and then the ship destroyed as well, or the ship hijacked), an
 * assassination (a ship destroyed with someone aboard), or a search for a lost ship. Their freight, smuggling and
 * deliveries are patrons.ts's. Null if none fits round here.
 */
export function corsairMission(u: Universe, g: GameState, here: World, d: Dice, job: "piracy" | "assassination" | "rescue", who: Offerer): NewMission | null {
  const k = d.d6();
  let m = job === "piracy" ? targetMission(u, g, here, d, k <= 3 ? "cargo" : k <= 5 ? "cargo+destroy" : "ship", who)
    : job === "assassination" ? targetMission(u, g, here, d, "destroy", who, true)
    : rescueMission(u, g, here, d, (["vessel", "crew", "cargo"] as const)[Math.floor((k - 1) / 2)]!, who);
  if (!m) return null;
  m = { ...m, pay: goalsPay(m) };
  if (who.trap) m.trap = true;
  return m;
}

/** A merchant's kind, for a lost ship or a target. */
const MERCHANTS: ContactKind[] = ["Free Trader", "Free Trader", "Far Trader", "Far Trader", "Subsidised Merchant", "Yacht"];
const HOLD: Partial<Record<ContactKind, number>> = { "Free Trader": 80, "Far Trader": 60, "Subsidised Merchant": 200, Yacht: 10, Scout: 3, "Safari Ship": 30, "Mining Ship": 30, Unknown: 40 };

/** Her cargo: one to three goods to fill her hold most of the way (illegal ones for a smuggler's). */
function cargoOf(d: Dice, tons: number, illegal: boolean): Cargo[] {
  const goods = GOODS.filter((x) => !!x.illegal === illegal);
  const load = Math.max(1, Math.round(tons * (0.5 + d.d6() / 12)));
  return randomCargo(load, goods, 1 + Math.floor((d.d6() - 1) / 2), d.random);
}

/** Cr at base prices. */
export const cargoWorth = (c: readonly Cargo[]) => c.reduce((t, x) => t + (GOODS.find((y) => y.d66 === x.d66)?.base ?? 0) * x.tons, 0);

/** Worlds a job can be for within `jumps` jumps (route.ts jobSystems; here first), by the fewest jumps, not a straight line. */
const within = (u: Universe, g: GameState, here: World, jumps: number, f: (w: World) => boolean = () => true) =>
  [...jobSystems(u, g, here, jumps).keys()].filter(f).sort((a, b) => parsecs(here, a) - parsecs(here, b));

/**
 * Where a job is reported: a naval or scout base's at any base of its kind and power (patrons.ts reportsAt), whose
 * power `pol` is; anyone else's where they were met (playtests, 18 December 2026: a lost ship's goals named only the
 * giver's base).
 */
export const reportedAt = (station: string | undefined, pol: string | null, where: string): string =>
  pol && (station === "naval" || station === "scout") ? `any ${station} base of ${officialName(pol, where)}` : station ? `the ${station} base at ${where}` : where;
/** Who the patron is to the report: where it is reported. */
const backText = (here: World, who: Offerer) => { const pol = authorityOf(here).id; return reportedAt(who.berth ?? who.station, oneWorld(pol) ? null : pol, here.name); };

/** People's names, for patrons, officers and those a job is after (one pool: N1's playtest met the same agent twice). */
export const FIRST = ["Ana", "Bren", "Cass", "Dov", "Elin", "Fenn", "Gael", "Hana", "Ivo", "Jarl", "Kesi", "Lio", "Mara", "Nils", "Oran", "Pell",
  "Quin", "Rhea", "Sven", "Tamsin", "Ulla", "Vesk", "Wynn", "Yara", "Zev", "Ilse", "Corin", "Dacia", "Emeric", "Hollis"];
export const LAST = ["Ashdown", "Brannoc", "Corvane", "Dellacroix", "Esterhal", "Falke", "Grimsdale", "Harrow", "Iskander", "Juvell", "Kessler",
  "Lindqvist", "Marrok", "Novak", "Orsini", "Pryce", "Quillon", "Reinholt", "Strand", "Tolliver", "Ulbrecht", "Varga", "Wexley", "Zorin"];

// ---- Search and rescue -----------------------------------------------------------------

/** A ship lost within two jumps (the user's design, docs/missions.md). */
function rescueMission(u: Universe, g: GameState, here: World, d: Dice, want: Want, who: Offerer, whole = false): NewMission | null {
  const sys = within(u, g, here, 2);
  if (!sys.length) return null;
  const w = pickOf(d, sys);
  const lostDays = d.d6() * 2, lost = addDays(g.date, -lostDays);
  const { system, names } = systemOfWorld(u, w, g.date, Math.floor(g.hour));
  const bodies = bodiesFor(system, names, w).filter((b) => b.kind === "world" || b.kind === "moon" || b.kind === "giant" || b.kind === "belt");
  const main = bodies.find((b) => b.main) ?? bodies[0];
  if (!main) return null;
  const k = d.d6();
  let body = main.key, mode: Rescue["mode"] = "orbit", to: string | undefined, where: string;
  if (k <= 3) { const b = pickOf(d, bodies); body = b.key; where = `near ${b.name}`; }
  else if (k <= 5 || bodies.length < 2) { mode = "clear"; where = `at the jump limit out from ${main.name}`; }
  else {
    const a = pickOf(d, bodies), others = bodies.filter((b) => b !== a), b = pickOf(d, others);
    body = a.key; to = b.key; mode = "between"; where = `on the way between ${a.name} and ${b.name}`;
  }
  // The trail going cold: 4 patches, and 1 more for each week since she was lost.
  const patches = 4 + Math.floor(lostDays / 7);
  const her = Math.floor(d.random() * patches);
  const rolled: Rescue["find"] = who.trap ? "bait" : ((r) => (r <= 2 ? "wreck" : r <= 5 ? "crippled" : "frozen"))(d.d6());
  // The Scouts' lost ship is one of theirs, but for a cargo: a merchant's (the playtest: a scout ship has none).
  const kind: ContactKind = who.station === "scout" && want !== "cargo" ? "Scout" : want === "crew" && d.d6() <= 2 ? "Yacht" : pickOf(d, MERCHANTS);
  // Her hold's tons for the cargo she carried; her hull's for her size.
  const name = shipName(d.random, w.allegiance), hold = HOLD[kind] ?? 40, tons = kindTons(kind);
  const cargo = kind === "Scout" ? [] : cargoOf(d, hold, who.roll === 12);
  // No more crew than her staterooms hold, and none frozen in low berths she hasn't got (playtest, 18 December 2026).
  const st = kindStats(kind), crew = Math.max(1, Math.min(2 + d.d6(), st.rooms || 99)), find = rolled === "frozen" && st.low < crew ? "crippled" : rolled;
  const value = kindValue(kind);
  const worth = cargoWorth(cargo);
  // Another ship after her: 2D 10+ (8+ for a cargo worth a lot); who she is on 1D.
  const rr = d.roll(2), rival = rr >= (worth >= 1_000_000 ? 8 : 10) ? (() => {
    const r = d.d6(), rk = r <= 2 ? "pirate" as const : r <= 4 ? "jumper" as const : "company" as const;
    return { kind: rk, name: rk === "pirate" ? pirateName(d.random, w.allegiance) : shipName(d.random, w.allegiance), ship: (rk === "pirate" ? "Unknown" : rk === "company" ? "Subsidised Merchant" : "Far Trader") as ContactKind,
      after: d.d6(), covered: [] as number[] };
  })() : undefined;
  // A base of the job's own kind and power in her system takes her in there (patrons.ts reportsAt does the same).
  const homeHere = !!who.station && who.station !== "corsair" && basesAt(w).some((b) => b.kind === (who.berth ?? who.station)) && authorityOf(w).id === authorityOf(here).id;
  const rescue: Rescue = { want, at: w.at, atName: w.name, ...(homeHere ? { home: w.at } : {}), body, mode, ...(to ? { to } : {}), where, lost, patches, her, covered: [], sweeps: 0, find,
    ship: { name, kind, tons, value, crew, cargo }, life: d.roll(2) + 7, ...(rival ? { rival } : {}) };
  const goals: Goal[] = [{ id: "found", text: `her position found and reported at ${backText(here, who)}`, pay: round100(d.roll(2) * 5_000), part: true }];
  if (want === "crew" || whole) goals.push({ id: "crew", text: `her crew brought back to ${backText(here, who)}`, pay: round100(d.roll(3) * 10_000) });
  if (want === "cargo") goals.push({ id: "cargo", text: `her cargo (${tonsOf(cargo)} t) brought back to ${backText(here, who)}`, pay: round100(worth / 4), tons: tonsOf(cargo) });
  if (want === "vessel") goals.push({ id: "vessel", text: `the ${name} brought in to ${backText(here, who)}`, pay: salvageOf(value) });
  // There and back by the fuelled course, and two weeks to search.
  const jumps = jobSystems(u, g, here, 2).get(w) ?? 2;
  const days = jobDays(21, jumps, 14, true);
  const whose = whole ? "Her crew and the ship herself are what matter" : want === "crew" ? "Her crew are what matter" : want === "cargo" ? "Her cargo is what matters" : "The ship herself is what matters";
  const brief = `The ${kind} ${name} went missing on ${lost} in the ${w.name} system, last heard ${where}. ${whose}. ${rival ? "Others may be looking for her too. " : ""}Search the area (Piloting) once there.${want === "vessel" || whole ? " If she can't move under her own power she has to be mended where she lies, so have spare parts aboard: up to a ton for each thing broken." : ""}`;
  const text = whole ? "Rescue a lost ship and her crew" : want === "crew" ? "Find a lost crew" : want === "cargo" ? "Find a lost cargo" : "Salvage a lost ship";
  return { kind: "rescue", text, to: w.at, toName: w.name, days, pay: 0, goals, brief, rescue };
}

/** Whether a mission's target is still about in the traffic: not destroyed, nor taken, unless she is still wanted destroyed. A pirate who struck lies on the sensors as our prize instead. */
export const stillAbout = (m: { goals?: Goal[]; target?: TargetShip }): boolean =>
  !!m.goals && !!m.target && !m.target.destroyed && (!m.target.taken || (m.target.goal !== "pirate" && m.goals.some((x) => x.id === "destroy" && !x.done)));

// ---- A target ship ---------------------------------------------------------------------

/**
 * Her route: where she starts (here or nearby), then two more stops, a day and a half and 1D days in each, and a week in
 * jump. The 1D days are the user's (18 December 2026): a ship leaving the same day as she did never caught her up.
 */
function routeOf(u: Universe, g: GameState, here: World, d: Dice): Stop[] | null {
  const starts = within(u, g, here, 1, canTrade);
  if (!starts.length) return null;
  const start = d.d6() <= 2 && canTrade(here) ? here : pickOf(d, starts);
  const now = clockHours(g), pc = parsecs(here, start);
  let arrive = start === here ? now + 6 + d.d6() * 6 : now + Math.ceil(pc / reachOf(g)) * 8 * 24 + d.d6() * 24;
  const route: Stop[] = [];
  let at = start;
  for (let i = 0; i < 3; i++) {
    const stay = stayOf(d);
    route.push({ at: at.at, name: at.name, arrive, leave: arrive + stay });
    const next = onward(u, at, route, d);
    if (!next) break;
    at = next;
    arrive = arrive + stay + 7 * 24 + d.d6();
  }
  return route;
}

/** How long a target ship stays at a stop, hours: a day and a half and 1D days. */
const stayOf = (d: Dice) => 30 + d.d6() * 3 + d.d6() * 24;

/** Where a target ship goes on to from `at`: a world within 2 parsecs that trades, not one of her last three stops. */
function onward(u: Universe, at: World, route: readonly Stop[], d: Dice): World | null {
  const next = u.worlds.filter((w) => w !== at && parsecs(at, w) <= 2 && canTrade(w) && !route.slice(-3).some((s) => s.at === w.at));
  return next.length ? pickOf(d, next) : null;
}

/**
 * A target ship sailing on past the end of her route, so she can still be found (the user's, 20 December 2026: missed
 * at her last stop, she was nowhere at all): more stops, each rolled from the one before, until one leaves after
 * `until`. Null if her route reaches that far already.
 */
export function sailedOn(u: Universe, t: TargetShip, until: number): Stop[] | null {
  const out = [...t.route];
  while (out.at(-1)!.leave < until) {
    const s = out.at(-1)!, w = u.byHex.get(s.at), d = dice(t.name, s.at, Math.round(s.leave), "sails on");
    const to = w && onward(u, w, out, d);
    if (!to) break;
    const arrive = s.leave + 7 * 24 + d.d6();
    out.push({ at: to.at, name: to.name, arrive, leave: arrive + stayOf(d) });
  }
  return out.length > t.route.length ? out : null;
}

/** Where a target ship is at a game hour: at a stop (its index), in jump to the next, or gone past her last. */
export function targetAt(t: TargetShip, h: number): { stop: number; inJump: boolean } | null {
  for (let i = 0; i < t.route.length; i++) {
    const s = t.route[i]!;
    if (h < s.arrive) return i === 0 ? { stop: 0, inJump: true } : { stop: i, inJump: true };
    if (h < s.leave) return { stop: i, inJump: false };
  }
  return null;
}

/** A target ship mission: piracy (a cargo, a data packet, a person, the ship), or her destruction. */
function targetMission(u: Universe, g: GameState, here: World, d: Dice, goal: TargetGoal, who: Offerer, hit = false): NewMission | null {
  const route = routeOf(u, g, here, d);
  if (!route) return null;
  const kind: ContactKind = goal === "pirate" ? "Unknown" : goal === "data" || goal === "person" ? (d.d6() <= 3 ? "Yacht" : "Scout") : pickOf(d, MERCHANTS.filter((k) => goal === "destroy" || k !== "Yacht"));
  const name = goal === "pirate" ? pirateName(d.random, here.allegiance) : shipName(d.random, here.allegiance);
  const value = kindValue(kind);
  // Illegal goods for a crime boss's job (roll 12), and half the time a corsair base's.
  const illegal = who.roll === 12 || (who.station === "corsair" && d.d6() <= 3);
  const good = pickOf(d, GOODS.filter((x) => (illegal ? !!x.illegal : !x.illegal) && x.base >= 20_000));
  const cargo: Cargo | undefined = goal === "cargo" || goal === "cargo+destroy" ? { d66: good.d66, name: good.name, tons: Math.max(1, Math.min(d.d6() * 4, Math.floor(SHIP.cargoCapacity))) } : undefined;
  // Protection: the Navy's high-risk jobs on 4+, espionage on 5+, the rest on 6. A renowned pirate keeps company anyway.
  const guarded = goal !== "pirate" && !who.weak && d.d6() >= (navysJob(who) ? 4 : SPY.has(who.roll) || COUNTER.has(who.roll) ? 5 : 6);
  const claimed = guarded ? 1 : 0, escort = who.trap ? claimed + 1 : claimed;
  // A pirate's company is pirates, a trap's too (the corners run: the Navy's corvette guarded the pirate it sent us after).
  const guardKind: ContactKind | undefined = escort ? (goal === "pirate" ? "Unknown" : who.station === "naval" || who.official ? "Patrol Corvette" : "Police Cutter") : undefined;
  // Delivered elsewhere: a hijacked ship always (the patron's contacts there); a cargo now and then.
  const away = within(u, g, here, 2, (w) => w !== here && tradesWithUs(g, w));
  const deliver = (goal === "ship" || ((goal === "cargo" || goal === "cargo+destroy") && d.d6() >= 5)) && away.length ? (() => { const w = pickOf(d, away); return { at: w.at, name: w.name }; })() : undefined;
  const person = goal === "person" || hit ? strangerAt(g, d, `${here.at}|${g.date}`) : undefined;
  // An assassination's mark goes down with the ship: not one to take off her.
  const target: TargetShip = { goal, name, kind, tons: kindTons(kind), value, ...(cargo ? { cargo } : {}), ...(goal === "data" ? { packet: true } : {}), ...(person && !hit ? { person } : {}), ...(hit ? { murder: true as const } : {}),
    route, exact: d.d6() >= 4, escort, claimed, ...(guardKind ? { guard: guardKind } : {}), ...(deliver ? { deliver } : {}), ...(goal === "pirate" && who.station === "naval" ? { heavy: true } : {}) };
  const back = backText(here, who), dest = deliver ? deliver.name : back;
  const goals: Goal[] = [];
  // Under escort, what is wanted off her pays as destroying her does: the fight is the same, and she must come through it (the user's, 29 December 2026: Cr90,000 to 405,000 for beating a Patrol Corvette, against Cr1.5M).
  const escorted = escort > 0 || claimed > 0;
  // A flat fee, as a hijack's, whatever the goods (the user's pick 1b, 14 December 2026: their value paid Cr32M for 16 t of Radioactives).
  if (cargo) goals.push({ id: "cargo", text: `the ${cargo.tons} t of ${cargo.name} taken off her and delivered to ${dest}`, pay: round100(d.roll(2) * 100_000), tons: cargo.tons });
  if (goal === "cargo+destroy") goals.push({ id: "destroy", text: `the ${name} destroyed`, pay: round100(d.roll(2) * 10_000) });
  if (goal === "ship") goals.push({ id: "ship", text: `the ${name} taken with a prize crew and handed in at ${dest}`, pay: round100(d.roll(2) * 100_000) });
  if (goal === "destroy") goals.push({ id: "destroy", text: `the ${name} destroyed${hit ? `, and ${person} with her` : ""}`, pay: round100(d.roll(4) * 25_000) });
  if (goal === "pirate") goals.push({ id: "destroy", text: `the pirate ${name} destroyed, or disabled and brought in`, pay: round100(d.roll(3) * 20_000) });
  if (goal === "data") goals.push({ id: "data", text: `the data packet taken off her and brought to ${dest}`, pay: round100(d.roll(escorted ? 4 : 2) * (escorted ? 25_000 : 10_000)) });
  if (goal === "person") goals.push({ id: "person", text: `${person} taken off her and brought to ${dest}`, pay: round100(d.roll(escorted ? 4 : 3) * (escorted ? 25_000 : 10_000)) });
  if (escorted) for (const x of goals) x.pay *= 2;
  const first = route[0]!, exact = target.exact;
  const whenText = exact ? `in the ${first.name} system from ${hourText(g, first.arrive)}, and jumping out at ${hourText(g, first.leave)}` : `due in the ${first.name} system about ${dateAtHour(g, first.arrive).date}, for a few days`;
  const spyWord = SPY.has(who.roll) ? "espionage" as const : (COUNTER.has(who.roll) || who.station === "naval") && (goal === "data" || goal === "person" || goal === "destroy") ? "counter" as const : undefined;
  const why = goal === "pirate" ? `The pirate ${name} has been preying on shipping here; she runs dark, and keeps company.${target.heavy ? " She flies a warship: go well armed." : ""}`
    : hit ? `${person} travels aboard the ${kind} ${name}, and is not to arrive: destroy her.`
    : goal === "destroy" ? `The ${kind} ${name} is to be destroyed${spyWord === "counter" ? ": a courier for a foreign power" : ""}.`
    : goal === "data" ? `The ${kind} ${name} carries a data packet ${spyWord === "counter" ? "stolen from us" : "we want"}: she must heave to, or be disabled and boarded.`
    : goal === "person" ? `${person} travels aboard the ${kind} ${name}: take them off her${spyWord === "counter" ? " (a foreign agent)" : ""}.`
    : goal === "ship" ? `The ${kind} ${name} is wanted whole: take her, put a prize crew aboard and bring her to ${dest}.`
    : `The ${kind} ${name} carries ${cargo!.tons} t of ${cargo!.name} that is wanted at ${dest}.`;
  // The escort named (the user's pick 2c, 14 December 2026: a Navy job's Patrol Corvette came as a surprise).
  const guard = claimed && guardKind ? ` She has an escort: a ${guardKind}${guardKind === "Patrol Corvette" ? (goal === "data" || spyWord === "counter" || who.station === "naval" || who.official ? ", her own power's" : " of the Navy") : ""}.` : "";
  const brief = `${why} She is ${whenText}.${guard} Miss her there and she is hard to find again: ask round for word of her.`;
  const text = goal === "pirate" ? "Hunt a renowned pirate" : hit ? "Assassinate someone" : goal === "destroy" ? "Destroy a ship" : goal === "ship" ? "Hijack a ship" : goal === "data" ? "Take a data packet" : goal === "person" ? "Take someone off a ship" : "Steal a cargo";
  // Until she leaves her last stop, then the fuelled course from there to where it is delivered, and a little.
  const last = route[route.length - 1]!, lastLeave = last.leave;
  const fromW = u.byHex.get(last.at), toW = u.byHex.get(deliver?.at ?? here.at);
  const course = fromW && toW ? jobCourse(u, g, fromW, toW) : null, onward = course ? course.length - 1 : 2;
  const days = Math.ceil((lastLeave - clockHours(g)) / 24) + (onward ? jobDays(14, onward, 2) : 14);
  return { kind: "target", text, to: deliver?.at ?? here.at, toName: deliver?.name ?? here.name, days, pay: 0, goals, brief, target, ...(spyWord ? { spy: spyWord } : {}) };
}

// ---- Anti-piracy ------------------------------------------------------------------------

/**
 * Anti-piracy: an area round a hidden corsair base within 4 parsecs (the user's design). One we've found already may
 * be the one: what we know is ours, not the navy's, so they may still ask, and its goal is met as soon as the job is
 * taken, with no scan again (missionplay.ts deliveredNow; the user's, 6 December 2026). One already sold to a job is
 * theirs, not ours (baseSold).
 */
function antiMission(u: Universe, g: GameState, here: World, d: Dice, who: Offerer): NewMission | null {
  const bases = u.worlds.filter((w) => parsecs(here, w) <= 4 && hasHiddenBase(w) && !baseSold(g, w.at));
  if (!bases.length) return null;
  const base = pickOf(d, bases);
  // The area: two or three systems near the base, the base's own now and then (so it can't be told by its absence).
  const near = u.worlds.filter((w) => w !== base && parsecs(base, w) <= 2).sort((a, b) => parsecs(base, a) - parsecs(base, b));
  const area: World[] = [];
  for (const w of near) { if (area.length >= 1 + Math.ceil(d.d6() / 3)) break; if (d.d6() >= 3) area.push(w); }
  if (!area.length && near.length) area.push(near[0]!);
  if (d.d6() <= 2 || !area.length) area.push(base);
  const attacks = Array.from({ length: 2 + Math.floor(d.d6() / 3) }, () => { const w = pickOf(d, area); return { at: w.at, name: w.name, date: addDays(g.date, -(d.roll(2) * 3)) }; })
    .sort((a, b) => dayOf(b.date) - dayOf(a.date));
  const ships = Math.min(3, Math.ceil(d.d6() / 2)), captives = d.d6() >= 4 ? d.d6() + 1 : 0;
  const anti: AntiPiracy = { area: area.map((w) => w.at), areaNames: area.map((w) => w.name), base: base.at, baseName: base.name, attacks, ships, captives, ...(who.station === "naval" ? { flagship: true } : {}) };
  const goals: Goal[] = [
    { id: "base", text: "the pirates' base located (a Detailed Scan finds it)", pay: round100(d.roll(4) * 20_000) },
    { id: "ships", text: `${plural(ships, "pirate ship")} destroyed or taken`, pay: round100(d.roll(2) * 10_000), need: ships, have: 0 },
    ...(captives ? [{ id: "captives", text: `${captives} pirates brought back captive`, pay: 5_000, need: captives, have: 0 }] : []),
  ];
  const brief = `Pirates are troubling the ${andList(area.map((w) => w.name))} ${area.length > 1 ? "systems" : "system"}. Recent attacks: ${[...new Set(attacks.map((a) => `${a.name} (${a.date}`))].map((t) => { const n = attacks.filter((a) => `${a.name} (${a.date}` === t).length; return `${t}${n > 1 ? `, ${n} of them` : ""})`; }).join(", ")}. Find their base, which is somewhere near, and deal with their ships.${anti.flagship ? " A warship leads them, and is mostly at the base." : ""} Paid on top of any bounty; all of it met, half as much again.`;
  return { kind: "anti", text: "Stop the pirates", to: here.at, toName: here.name, days: 56, pay: 0, goals, brief, anti };
}

/**
 * A corsair base already paid for by a Stop the pirates job: what we found is known now, and not ours to sell again (the
 * corners run, 18 December 2026: a regular paid Cr300,000 a time for one base). So is one found for a job to find it (the
 * play-tests, 29 December 2026). `but`: the job asking.
 */
export const baseSold = (g: GameState, base: string, but?: string): boolean => (g.ship.patrons ?? []).some((p) =>
  p.id !== but && !!p.done && (p.mission.kind === "hunt" ? p.mission.to === base && (p.done === "paid" || p.done === "late")
    : p.mission.anti?.base === base && !!p.mission.goals?.some((x) => x.id === "base" && x.done)));

/** The patron's own authority, if they are official. */
export const officialOf = (roll: number, here: World, station?: string) => (OFFICIAL.has(roll) || station ? authorityOf(here).id : undefined);

// ---- The law: contracts and safe conduct ------------------------------------------------

type HasPatrons = { ship: { patrons?: readonly { id: string; at: string; station?: string; taken?: string; done?: string; who: string; title: string; mission: { official?: string; to: string } }[];
  prizes?: readonly { mission?: string }[] } };

/** A running contract from an official of this authority (taken, not yet reported). */
export function contractWith(g: HasPatrons, auth: string) {
  return (g.ship.patrons ?? []).find((p) => p.taken && !p.done && p.mission.official === auth);
}

/**
 * Safe conduct (house rule, the user's): while the ship holds an official patron's contract, she is not inspected or
 * arrested at the place the patron was met (their base, or the starport), whatever is outstanding against her. With
 * the ship the job hijacked in company, at the world it names for handing her in too (the user's, 18 December 2026:
 * arrested there on the Warning the hijack itself had caused).
 */
export function safeConductAt(g: HasPatrons, at: string, place: "port" | "naval" | "scout") {
  return (g.ship.patrons ?? []).find((p) => p.taken && !p.done && !!p.mission.official
    && ((p.at === at && (p.station ?? "port") === place) || (p.mission.to === at && (g.ship.prizes ?? []).some((x) => x.mission === p.id))));
}
