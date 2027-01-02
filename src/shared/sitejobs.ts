/**
 * Jobs done on foot at a place that isn't a ship (the user's, 25 December 2026): a raid for the Navy on a base, a compound,
 * a laboratory or a station; a theft from an estate, offices, a mall or a laboratory; somebody held brought out; a ruin
 * looked into; and, since 27 December 2026, mercenary work: something stolen got back, somebody killed, something blown up, or
 * a place held against an attack. The book's Random Mission table has them (CRB p93): 11 assassinate a target, 14 steal from a
 * target, 15 aid in a burglary, 16 stop a burglary, 21 retrieve data or an object from a secure facility, 23 find a lost cargo,
 * 24 and 64 find or save somebody, 26 sabotage a target, 54 explore a ruin, 63 protect a target, 65 aid a target. This file holds
 * what such a job is, how one is offered, and where the ship must be to begin it; ground/siteraid.ts how it is fought.
 */
import type { Body } from "./bodies";
import { chartedBodies, hasGround } from "./corsair";
import type { GameState } from "./game";
import type { FoeKind } from "./ground/practice";
import { withPatron } from "./byid";
import type { Goal, NewMission } from "./missions";
import type { Patron } from "./patrons";
import { authorityOf, ENEMIES, powerName, samePower } from "./polity";
import { lawBarsWild } from "./refuel";
import { jobDays, jobSystems } from "./route";
import { hashByChar, mixedUnit, pickOf, dice, type Dice } from "./seeded";
import { hullAir } from "./ship";
import { garrisonAt, installationAt, installationsAt, isReserve, researchSeat, type Installation, type InstallationKind } from "./installations";
import { starportOf } from "./starport";
import { cap, possessive } from "./text";
import { tradesWithUs } from "./trade/market";
import type { Universe, World } from "./universe";
import { bodyAt, type Location } from "./travel";

/** What is to be done there: take it from those who hold it; bring away something of theirs, or something they stole, or somebody, or what a ruin has in it; kill somebody; blow something up; or hold it against an attack. */
export type SiteWork = "take" | "steal" | "recover" | "rescue" | "explore" | "kill" | "sabotage" | "defend";
/** How hard a place is to get into (the user's picks 2a, 3a and 4a, 25 December 2026): how the offer puts it, and what it does to the pay. */
export type Grade = 0 | 1 | 2 | 3;
/** Work on foot pays three times what it first did (the user's, 29 December 2026: a year of it made mercenaries Cr0.6m an hour played, a miner Cr220m). */
export const FOOT_PAY = 3;
export const GRADES: readonly { text: string; pay: number }[] = [{ text: "lightly guarded", pay: 1 / 3 }, { text: "guarded", pay: 1 }, { text: "strongly guarded", pay: 2 }, { text: "guarded like a fortress", pay: 4 }];
/** The grade of job we are a match for, and the hardest our name brings us (ground/company.ts); and how strong our ship is, for the Navy's targets (patrons.ts ESCORT_FIT). */
export interface Match { level: Grade; most: Grade; guns?: number }
export interface SiteJob {
  does: SiteWork;
  /** What the place is (ground/places.ts), and the seed of its plan: the same place on the same world is always the same. */
  place: string; seed: number;
  /** "the Brannoc estate"; the world's system, and the body it is on or round. */
  name: string; at: string; atName: string; body: string; bodyName: string;
  /** Where it is gone to from: the starport, a landing out near it, or alongside it in orbit. */
  from: "port" | "wild" | "orbit";
  /** In orbit, but in a belt: there is nothing there to go round. */
  belt?: true;
  /** Which of its two rooms worth taking (ground/places.ts Built) it is about, and what is to be brought away, or who is to die, or who or what is to be kept safe. */
  room: 0 | 1; what?: string;
  /** Holding a place, somebody there who must live through it: `what`, by name. */
  ward?: true;
  /** How hard it is; none on a job from before there were grades. */
  grade?: Grade;
  /** Those who hold it: their kind, what each is called, who they all are, how many, and their skill (-1, untrained). */
  foe: FoeKind; called: string; them: string; n: number; skill: number;
  /** Animals or robots, in place of people (ground/breeds.ts): which. Only in ruins we found ourselves (ruins.ts). */
  breed?: string;
  /** A crime where it is: a theft, a murder, sabotage, or a raid on another power's base (its id). */
  crime?: import("./law").FootCrime; enemy?: string;
  /** Out near it, where the ship can set down (the Planet map's net units), and the Pilot check to; once the ground has been read. */
  x?: number; y?: number; target?: 8 | 10 | 12;
  /** The sensors' search there for a safe place to set down (landing.ts searchSite): how many, and what the last found. */
  searched?: { times: number; safe?: string; none?: string };
  /** Those of theirs dead in raids of ours before; when they were last roused; and when what we came for was got. */
  dead?: number; roused?: string; got?: string;
  /** On a world another owns: whose, for the talk of it ("Regina"). */
  rule?: string;
  /** Ruins the Ancients left (ruins.ts). */
  ancient?: true;
}

const round100 = (n: number) => Math.round(n / 100) * 100;
/** Days a place is on its guard after we have been seen there (house rule). */
export const ON_GUARD_DAYS = 14;
/** The least people a world must have (its Population digit) for the places in a town, and the least Tech Level for laboratories. */
const TOWN_POP = 5, LAB_TL = 8;

/** How many hold it at each grade, and their skill. */
export const HELD: readonly ((d: Dice) => { n: number; skill: number })[] = [
  (d) => ({ n: 2 + Math.floor(d.d6() / 4), skill: -1 }), (d) => ({ n: 3 + Math.ceil(d.d6() / 2), skill: d.d6() >= 4 ? 1 : 0 }),
  (d) => ({ n: 7 + Math.min(5, d.d6()), skill: d.d6() >= 5 ? 2 : 1 }), (d) => ({ n: 9 + Math.min(5, d.d6()), skill: d.d6() >= 6 ? 3 : 2 }),
];
/** What is said of an attack at each grade; and how many more come to take a place than would hold it: ours have the walls, and choose where they stand (tuned on hundreds of fights: docs/ground-combat.md). */
const ATTACKS: readonly string[] = ["light attack", "attack expected", "strong attack", "all-out attack"];
const ATTACKERS: readonly number[] = [1.5, 1.2, 1.4, 1.3];
/** What they are armed as at each grade, but for one that is guarded: that goes by who they are. */
const ARMED: readonly (FoeKind | null)[] = ["toughs", null, "soldiers", "elite"];
/** The same, with what they carry of their own where the grade doesn't say. */
export const armedAs = (grade: Grade, own: FoeKind): FoeKind => ARMED[grade] ?? own;
/** Who holds a place that isn't the Navy's to raid, where it is more than its own people can. */
export const HIRED: readonly ({ called: string; them: string } | null)[] = [null, null, { called: "Gunman", them: "hired gunmen" }, { called: "Mercenary", them: "mercenaries" }];
/**
 * At our own level or near it. A crew that is a match for the well guarded still hears of easier work, as often as not
 * (the user's, 27 December 2026: a few suits of combat armour drew hardly anything but fortresses all year).
 */
export const gradeNear = (d: Dice, level: Grade, most: Grade = 3): Grade => { const x = d.d6(), step = x === 6 ? 1 : x === 1 ? (level >= 2 ? -2 : -1) : x <= 3 && level >= 2 ? -1 : 0; return Math.max(0, Math.min(most, level + step)) as Grade; };
/** How many there may be, to say: near enough. */
export const howMany = (n: number): string => (n <= 3 ? "two or three" : `perhaps ${n - (n < 7 ? 1 : 2)} to ${n + (n < 7 ? 1 : 2)}`);

type Spot = { w: World; jumps: number; b: Body; from: SiteJob["from"] };
/** A world for it, from those that will do, and the body it is on. */
function placed(u: Universe, g: GameState, d: Dice, worlds: readonly [World, number][], from: SiteJob["from"], not: (w: World, b: Body) => boolean = () => false, reserve = false): Spot | null {
  const left = [...worlds];
  for (let i = 0; i < 6 && left.length; i++) {
    const [w, jumps] = left.splice(Math.floor(d.random() * left.length), 1)[0]!;
    const bodies = chartedBodies(u, g, w), fit = (from === "port" ? bodies.filter((b) => b.main && b.kind !== "belt")
      : from === "orbit" ? bodies.filter((b) => b.kind === "world" || b.kind === "moon" || b.kind === "giant" || b.kind === "belt")
      : bodies.filter((b) => hasGround(b) && hullAir(parseInt(b.uwp![2] ?? "0", 16) || 0).can && (b.reserve ? reserve : !lawBarsWild(b)))).filter((b) => !not(w, b));
    if (fit.length) return { w, jumps, b: pickOf(d, fit), from };
  }
  return null;
}

type Made = Pick<SiteJob, "place" | "room" | "foe" | "called" | "them"> & { name: (last: string) => string; what?: string; from: SiteJob["from"]; /** An installation: well guarded, it is by soldiers, not anybody hired. */ state?: boolean };
/** Those who stay what they are at any grade, and aren't hired by whoever owns the place. */
const OUTLAWS: ReadonlySet<string> = new Set(["Corsair", "Bandit", "Rebel", "Smuggler", "Gunrunner", "Raider", "Warden", "Poacher"]);
/** The seed of a place's plan: the same kind of place on the same world is always the same. */
const seedOf = (w: World, b: Body, place: string): number => hashByChar(`${b.seed ?? `${w.seed}|${b.key}`}|${place}`);
/** A research station is on the ground where the law lets a ship set down near it, but for one in three off the main world; else in orbit. */
const researchFrom = (w: World, seat: Body): Installation["from"] => (!hasGround(seat) || lawBarsWild(seat) || (!seat.main && mixedUnit(`${w.seed}|research|orbit`) < 1 / 3) ? "orbit" : "ground");
/** The plan an installation on the ground has, as a job at it does. */
const PLAN: Readonly<Record<InstallationKind, string>> = { army: "compound", defence: "compound", maintenance: "maintenance", research: "outpost", prison: "prison" };
/** An installation the charts mark, and the body it is on or in orbit round; its plan and its seed, the same as a job's there. */
export interface Charted { it: Installation; body: Body; from: Installation["from"]; place: string; seed: number }
/** Every one of a world's, in its system: no secret, so shown to anybody (the user's, 2 January 2027: "if thy are publicly known and on astro, then should be visible elsewhere"). */
export const chartedPlaces = (w: World, bodies: readonly Body[]): Charted[] => installationsAt(w).flatMap((it) => {
  const lab = it.kind === "research", body = lab ? researchSeat(w, bodies) : bodies.find((b) => b.main);
  if (!body) return [];
  const from = lab ? researchFrom(w, body) : it.from, place = from === "ground" ? PLAN[it.kind] : lab ? "labring" : "station";
  return [{ it, body, from, place, seed: seedOf(w, body, place) }];
});
/** Whether we have been sent to, or found, or emptied, the ruins on a body: nobody offers those again as untouched (playtest, 27 December 2026). */
const ruinsKnown = (g: GameState, seed: number): boolean => !!g.ship.emptied?.includes(seed) || (g.ship.ruins ?? []).some((r) => r.site.seed === seed) || (g.ship.patrons ?? []).some((p) => p.mission.site?.does === "explore" && p.mission.site.seed === seed);
const make = (does: SiteWork, s: Spot, m: Made, lasts: readonly string[], grade: Grade, d: Dice): SiteJob => {
  const seed = seedOf(s.w, s.b, m.place), { name, from: _f, state, ...rest } = m;
  const who = does === "take" || OUTLAWS.has(m.called) ? null : state && grade >= 2 ? { called: "Soldier", them: "soldiers" } : HIRED[grade];
  return { does, ...rest, ...(rest.foe === "marines" && grade < 3 ? {} : { foe: armedAs(grade, rest.foe) }), ...(who ?? {}), grade, ...HELD[grade]!(d), seed, name: name(pickOf(dice(String(seed), "whose"), lasts)), at: s.w.at, atName: s.w.name, body: s.b.key, bodyName: s.b.name, from: s.from, ...(s.b.kind === "belt" ? { belt: true as const } : {}) };
};
/** "on Regina", "round Regina-6", with its system where the name doesn't say it. */
export const siteWhere = (s: Pick<SiteJob, "from" | "bodyName" | "atName" | "belt">): string => `${s.belt ? "in" : s.from === "orbit" ? "in orbit round" : "on"} ${s.bodyName}${s.bodyName.startsWith(s.atName) ? "" : `, in the ${s.atName} system`}`;

/** What may be taken from each kind of place, and from which of its rooms. */
const LOOT: Readonly<Record<string, readonly [what: string, room: 0 | 1][]>> = {
  estate: [["the family papers", 0], ["a jewelled heirloom", 1], ["a painting", 1]], offices: [["the company's accounts", 0], ["the design files", 1]],
  mall: [["the jeweller's best pieces", 1]], labs: [["the research data", 0], ["a sample", 0]],
};
type Holders = Pick<SiteJob, "foe" | "called" | "them">;
type Job = Holders & { place: string; room: 0 | 1; from: SiteJob["from"]; name: string; what?: readonly string[]; wanted?: boolean; /** Somebody to be kept safe there, not the place. */ ward?: true; /** What those who come for it mean to do, if not have something from it. */ mean?: "carry off" | "take" };
const GUARDS: Holders = { foe: "security", called: "Guard", them: "guards" }, THIEVES: Holders = { foe: "pirates", called: "Thief", them: "thieves" }, REBELS: Holders = { foe: "rebels", called: "Rebel", them: "rebels" }, SMUGGLERS: Holders = { foe: "pirates", called: "Smuggler", them: "smugglers" }, GUNRUNNERS: Holders = { foe: "pirates", called: "Gunrunner", them: "gunrunners" };
/** Stolen things got back from those who took them (the user's pick 1a, 27 December 2026): no crime. `*` in a name is a surname of the place's own. */
const RECOVER: readonly Job[] = [
  { ...THIEVES, place: "estate", room: 1, from: "port", name: "the * estate", what: ["a stolen heirloom", "a stolen painting"] }, { ...THIEVES, place: "offices", room: 1, from: "port", name: "the * Lines offices", what: ["the stolen accounts", "the stolen design files"] },
  { ...THIEVES, place: "labs", room: 0, from: "port", name: "a back-street laboratory", what: ["the stolen research", "a stolen sample"] }, { ...THIEVES, place: "homes", room: 0, from: "port", name: "a thieves' den", what: ["the stolen jewels", "a stolen data core"] },
  { ...GUNRUNNERS, called: "Bandit", them: "hijackers", place: "compound", room: 0, from: "wild", name: "the hijackers' compound", what: ["the stolen cargo papers", "a hijacked strongbox"] }, { ...REBELS, place: "secret", room: 0, from: "wild", name: "a rebels' base", what: ["the stolen weapon plans"] },
  { ...SMUGGLERS, place: "station", room: 0, from: "orbit", name: "a smugglers' station", what: ["a stolen data core"] }, { ...THIEVES, place: "labring", room: 0, from: "orbit", name: "a private laboratory", what: ["the stolen research", "a stolen sample"] }, { ...THIEVES, foe: "rebels", called: "Looter", them: "looters", place: "ruins", room: 1, from: "wild", name: "the * ruins", what: ["a stolen relic"] },
];
/** Somebody to be killed (2a): outlaws the law wants dead, or private people, which is murder. */
const KILL: readonly Job[] = [
  { ...GUNRUNNERS, place: "compound", room: 0, from: "wild", name: "a gunrunners' compound", wanted: true }, { ...REBELS, place: "secret", room: 0, from: "wild", name: "a rebels' base", wanted: true },
  { ...SMUGGLERS, place: "station", room: 0, from: "orbit", name: "a smugglers' station", wanted: true }, { ...GUARDS, foe: "rebels", called: "Gunman", them: "gunmen", place: "homes", room: 0, from: "port", name: "a safe house", wanted: true },
  { ...GUARDS, them: "bodyguards", place: "estate", room: 0, from: "port", name: "the * estate" }, { ...GUARDS, place: "offices", room: 0, from: "port", name: "the * Lines offices" },
  { ...GUARDS, place: "labs", room: 0, from: "port", name: "the * Institute" }, { ...GUARDS, them: "bodyguards", place: "homes", room: 0, from: "port", name: "a quiet house" },
];
/** What is to be blown up (8a): outlaws' power and arms, or a rival's work, which is a crime. */
const SABOTAGE: readonly Job[] = [
  { ...REBELS, place: "secret", room: 1, from: "wild", name: "a rebels' base", what: ["the power plant"], wanted: true }, { ...GUNRUNNERS, place: "compound", room: 1, from: "wild", name: "a gunrunners' compound", what: ["the armoury"], wanted: true },
  { ...SMUGGLERS, place: "station", room: 1, from: "orbit", name: "a smugglers' station", what: ["the power plant"], wanted: true },
  { ...GUARDS, place: "labs", room: 0, from: "port", name: "the * Institute", what: ["the main laboratory"] }, { ...GUARDS, place: "labring", room: 0, from: "orbit", name: "the * orbital laboratories", what: ["the main laboratory"] }, { ...GUARDS, place: "offices", room: 1, from: "port", name: "the * Lines offices", what: ["the computer room"] },
];
/** What is to be held (4a), and who comes for it. */
const DEFEND: readonly Job[] = [
  { foe: "rebels", called: "Kidnapper", them: "kidnappers", place: "estate", room: 0, from: "port", name: "the * estate", what: ["the family"], mean: "carry off" }, { ...THIEVES, called: "Burglar", them: "burglars", place: "offices", room: 1, from: "port", name: "the * Lines offices", what: ["the company's records"] },
  { ...THIEVES, called: "Robber", them: "robbers", place: "mall", room: 1, from: "port", name: "the * shopping mall", what: ["the jeweller's stock"] }, { ...THIEVES, called: "Raider", them: "raiders", place: "labs", room: 0, from: "port", name: "the * Institute", what: ["the research"] },
  { foe: "pirates", called: "Killer", them: "hired killers", place: "homes", room: 0, from: "port", name: "a safe house", ward: true }, { foe: "rebels", called: "Bandit", them: "bandits", place: "compound", room: 0, from: "wild", name: "a settlers' compound", what: ["the settlers' stores"] },
  { foe: "rebels", called: "Looter", them: "looters", place: "ruins", room: 0, from: "wild", name: "the * dig", what: ["what the dig has found"] }, { foe: "pirates", called: "Corsair", them: "corsairs", place: "station", room: 0, from: "orbit", name: "a trading station", what: ["the station"], mean: "take" },
  { foe: "pirates", called: "Corsair", them: "corsairs", place: "downport", room: 0, from: "port", name: "the downport", what: ["the port"], mean: "take" }, { foe: "pirates", called: "Corsair", them: "corsairs", place: "highport", room: 0, from: "port", name: "the highport", what: ["the port"], mean: "take" },
];
/** Rebels after an army or a defence base (installations.ts): on the ground for its arms; one in orbit, for the place itself. */
const BASE_RAID: Record<Installation["from"], Job> = {
  ground: { ...REBELS, place: "compound", room: 1, from: "wild", name: "", what: ["the arms"] }, orbit: { ...REBELS, place: "station", room: 0, from: "orbit", name: "", what: ["the base"], mean: "take" },
};
/** On a reserve (installations.ts isReserve): something living brought out from under its wardens, a crime; or the wardens' stock kept from poachers. */
const WARDENS = "compound", POACH = ["a live cub", "a clutch of eggs", "a case of rare seedlings", "a breeding pair"], POACHERS: Job = { foe: "pirates", called: "Poacher", them: "poachers", place: WARDENS, room: 0, from: "wild", name: "the wardens' post", what: ["the breeding stock", "the wardens' young animals"] };
/** Against whoever rules a world for another that owns it (universe.ts World.owner): a crime there. */
const GOVERNORS: Holders = { ...GUARDS, them: "governor's guards" }, AGAINST: Readonly<Partial<Record<SiteWork, Job>>> = {
  steal: { ...GOVERNORS, place: "offices", room: 0, from: "port", name: "the governor's offices", what: ["the governor's papers", "the governor's accounts"] },
  kill: { ...GOVERNORS, place: "estate", room: 0, from: "port", name: "the governor's house" }, sabotage: { ...GOVERNORS, place: "offices", room: 1, from: "port", name: "the governor's offices", what: ["the computer room"] },
};
/** The port classes corsairs would try: better ones have the Navy or their own guns by. */
const PORTS_TRIED = "CDE";
/** Whether what is wanted is more than one thing, to say "are" of. */
export const isMany = (what: string): boolean => /s$/.test(what) && !/^an? /.test(what);
export const FINDS = ["an inscribed tablet", "a sealed casket", "a machine nobody can name", "a carved figure"];

/**
 * One of these jobs, or null if nothing round here suits: within two jumps. `o`: whose job it is to report (missions.ts), the
 * surnames places are called by, somebody's name, and the grade of job we are a match for (ground/strength.ts).
 */
export function siteMission(u: Universe, g: GameState, here: World, d: Dice, does: SiteWork, o: { back: string; lasts: readonly string[]; person: string; level: Grade | Match; lawful?: boolean }): NewMission | null {
  const match: Match = typeof o.level === "number" ? { level: o.level, most: 3 } : o.level, grade = gradeNear(d, match.level, match.most);
  const pool = [...jobSystems(u, g, here, 2)], navy = authorityOf(here).id;
  const towns = (least = TOWN_POP, tl = 0) => pool.filter(([w]) => tradesWithUs(g, w) && w.profile.population >= least && w.profile.tech >= tl && "ABCD".includes(w.profile.starport.toUpperCase()));
  /**
   * One of the installations within reach, two times in three if there is any (the user's 4b, 28 December 2026: a job is at a place
   * the map marks when one is near); from orbit at a belt, else the first of `ways` there is to it. On the main world, but for research.
   */
  const marked = (has: (w: World) => Installation | undefined, ways: readonly SiteJob["from"][], from: readonly [World, number][] = pool): { at: Spot; it: Installation } | null => {
    const all = from.flatMap(([w, jumps]) => { const it = has(w); return it ? [{ w, jumps, it }] : []; });
    if (!all.length || d.d6() <= 2) return null;
    const { w, jumps, it } = pickOf(d, all);
    const seat = it.kind === "research" ? researchSeat(w, chartedBodies(u, g, w)) : null;
    const how: readonly SiteJob["from"][] = (seat ? researchFrom(w, seat) : it.from) === "orbit" ? ["orbit"] : ways;
    for (const way of how) {
      const at = way === "port" && !(tradesWithUs(g, w) && "ABCDE".includes(starportOf(w.uwp, w.seed).cls)) ? null : placed(u, g, d, [[w, jumps]], way, (_w, b) => (seat ? b.key !== seat.key : !b.main));
      if (at) return { at, it };
    }
    return null;
  };
  // Worlds another owns (the user's, 28 December 2026): rebels are there two times in three, and one unlawful job in three is against the governor.
  const owned = pool.filter(([w]) => w.owner?.name && w.profile.population > 0), rebelsAt = (from: SiteJob["from"], within = pool) => { const all = owned.filter((x) => within.includes(x)); return all.length && d.d6() > 2 ? placed(u, g, d, all, from) : null; };
  const against = (): { at: Spot; j: Job } | null => { const j = AGAINST[does], all = towns().filter(([w]) => w.owner?.name), at = j && all.length && d.d6() <= 2 ? placed(u, g, d, all, "port") : null; return at && { at, j: j! }; };
  /** A reserve's wardens' post, one time in three where there is a reserve in reach. */
  const reserve = () => { const all = pool.filter(([w]) => isReserve(w)); return all.length && d.d6() <= 2 ? placed(u, g, d, all, "wild", (_w, b) => !b.reserve, true) : null; };
  /** A research station: laboratories out in the wilds, or in orbit. */
  const research = () => { const m = marked((w) => installationAt(w, "research"), ["wild"]); return m && { at: m.at, as: { place: m.at.from === "orbit" ? "labring" : "outpost", name: () => m.it.name, from: m.at.from, state: true } }; };
  let wild: Spot | null = null, gov: ReturnType<typeof against> = null, s: SiteJob | null = null, enemy: string | undefined, mean: Job["mean"];
  if (does === "take") {
    // Another power's, where one the Navy is against is in reach; else outlaws' in its own space.
    const theirs = pool.filter(([w]) => (ENEMIES[navy] ?? []).some((id) => samePower(id, authorityOf(w).id))), away = grade >= 2 && theirs.length > 0 && d.d6() >= 3, own = pool.filter(([w]) => samePower(authorityOf(w).id, navy));
    const base = away ? marked(garrisonAt, ["wild"], theirs) : null;
    const what = base ? (base.it.from === "orbit" ? "station" : "compound") : pickOf(d, ["secret", "compound", "labs", "station"] as const), from = what === "station" ? "orbit" : "wild", at = base?.at ?? (!away && what === "secret" ? rebelsAt(from, own) : null) ?? placed(u, g, d, away ? theirs : own, from);
    if (!at) return null;
    enemy = away ? authorityOf(at.w).id : undefined;
    const held = base ? { foe: "soldiers" as const, called: "Soldier", them: `${powerName(enemy!).replace(/^the /, "")} soldiers` } : away ? { foe: "marines" as const, called: "Marine", them: `${powerName(enemy!).replace(/^the /, "")} marines` }
      : what === "secret" ? { foe: "rebels" as const, called: "Rebel", them: "rebels" } : what === "compound" ? { foe: "pirates" as const, called: "Gunrunner", them: "gunrunners" }
      : what === "labs" ? { foe: "security" as const, called: "Guard", them: "hired guards" } : { foe: "pirates" as const, called: "Smuggler", them: "smugglers" };
    const name = away ? { secret: "a hidden base", compound: "a supply compound", labs: "a weapons laboratory", station: "a listening station" }[what] : { secret: "a rebels' base", compound: "a gunrunners' compound", labs: "an outlawed laboratory", station: "a smugglers' station" }[what];
    s = make(does, at, { place: what, room: 0, ...held, name: () => base?.it.name ?? `${away ? `${possessive(powerName(enemy!))} ` : ""}${away ? name.replace(/^an? /, "") : `the ${name.replace(/^an? /, "")}`}`, from }, o.lasts, grade, d);
    // Marines are better armoured than the soldiers of their grade, so there are fewer of them.
    if (away) s = { ...s, ...(s.foe === "marines" ? { n: Math.round(s.n * 0.7) } : {}), crime: "raid", enemy: enemy! };
  } else if (does === "steal" && (wild = reserve())) {
    s = { ...make(does, wild, { place: WARDENS, room: 0, what: pickOf(d, POACH), foe: "security", called: "Warden", them: "wardens", from: "wild", name: () => "the wardens' post" }, o.lasts, grade, d), crime: "poaching" };
  } else if (does === "steal" && (gov = against())) {
    const { what, name, ...m } = gov.j;
    s = { ...make(does, gov.at, { ...m, what: pickOf(d, what!), name: () => name, state: true }, o.lasts, grade, d), crime: "theft" };
  } else if (does === "steal") {
    const what = pickOf(d, grade === 3 ? ["estate", "offices", "labs"] as const : ["estate", "offices", "mall", "labs"] as const), known = what === "labs" ? research() : null, at = known?.at ?? placed(u, g, d, towns(TOWN_POP, what === "labs" ? LAB_TL : 0), "port");
    if (!at) return null;
    const [thing, room] = pickOf(d, LOOT[what]!);
    s = { ...make(does, at, { place: what, room, what: thing, foe: "security", called: "Guard", them: "guards", from: "port",
      name: (last) => ({ estate: `the ${last} estate`, offices: `the ${last} Lines offices`, mall: `the ${last} shopping mall`, labs: `the ${last} Institute` })[what], ...known?.as }, o.lasts, grade, d), crime: "theft" };
  } else if (does === "rescue") {
    // Out of a prison, where there is one: a crime, so nobody official asks it.
    const gaol = o.lawful ? null : marked((w) => { const p = installationAt(w, "prison"); return p?.from === "ground" ? p : undefined; }, ["wild", "port"]);
    if (gaol) s = { ...make(does, gaol.at, { place: "prison", room: 0, what: o.person, ...GUARDS, from: gaol.at.from, name: () => gaol.it.name, state: true }, o.lasts, grade, d), crime: "jailbreak" };
    else {
    const what = pickOf(d, grade >= 2 ? ["compound", "compound", "estate"] as const : ["homes", "homes", "compound", "estate"] as const), wild = what === "compound", at = placed(u, g, d, wild ? pool.filter(([w]) => w.profile.population > 0) : towns(), wild ? "wild" : "port");
    if (!at) return null;
    s = make(does, at, { place: what, room: 0, what: o.person, foe: "rebels", called: "Kidnapper", them: "kidnappers", from: at.from,
      name: (last) => (what === "homes" ? "a safe house" : what === "compound" ? "the kidnappers' compound" : `the ${last} estate`) }, o.lasts, grade, d);
    }
  } else if (does !== "explore") {
    // An official wants only outlaws dead or blown up; anybody else, more often than not, somebody the law has nothing against.
    const wanted = o.lawful || d.d6() <= 2, list = does === "recover" ? RECOVER : does === "defend" ? DEFEND : (does === "kill" ? KILL : SABOTAGE).filter((x) => !!x.wanted === wanted), base = does === "defend" ? marked(garrisonAt, ["wild"], pool.filter(([w]) => tradesWithUs(g, w))) : null;
    wild = does === "defend" && !base ? reserve() : null;
    gov = !wanted && (does === "kill" || does === "sabotage") ? against() : null;
    const j = base ? BASE_RAID[base.it.from] : wild ? POACHERS : gov ? gov.j : pickOf(d, list), known = j.place === "labs" && j.name.endsWith("Institute") ? research() : null, port = j.place === "downport" || j.place === "highport";
    const worlds = port ? pool.filter(([w]) => tradesWithUs(g, w) && PORTS_TRIED.includes(starportOf(w.uwp, w.seed).cls) && (j.place === "downport" || starportOf(w.uwp, w.seed).highport)) : j.from === "port" ? towns(TOWN_POP, j.place === "labs" ? LAB_TL : 0) : j.from === "orbit" || j.place === "ruins" ? pool : pool.filter(([w]) => w.profile.population > 0);
    const at = base?.at ?? wild ?? gov?.at ?? known?.at ?? (j.called === "Rebel" ? rebelsAt(j.from) : null) ?? placed(u, g, d, worlds, j.from);
    if (!at) return null;
    const { wanted: _w, what, name, ward, mean: means, ...m } = j, thing = does === "kill" || ward ? o.person : what ? pickOf(d, what) : undefined;
    s = { ...make(does, at, { ...m, place: port ? `${j.place}${starportOf(at.w.uwp, at.w.seed).cls}` : j.place, ...(thing ? { what: thing } : {}), name: (last) => base?.it.name ?? name.replace("*", last), ...known?.as, ...(gov ? { state: true } : {}), ...(does === "defend" ? { state: false } : {}) }, o.lasts, grade, d), ...(ward ? { ward } : {}), ...((does === "kill" || does === "sabotage") && !wanted ? { crime: does === "kill" ? "murder" : "sabotage" } : {}) };
    mean = means;
    if (does === "defend") s = { ...s, n: Math.round(s.n * ATTACKERS[grade]!) };
  } else {
    // Not ruins we know already, in any system there.
    const at = placed(u, g, d, pool, "wild", (w, b) => ruinsKnown(g, seedOf(w, b, "ruins")));
    if (!at) return null;
    s = make(does, at, { place: "ruins", room: d.d6() <= 3 ? 0 : 1, what: pickOf(d, FINDS), foe: "rebels", called: "Looter", them: "looters", from: "wild", name: (last) => `the ${last} ruins` }, o.lasts, grade, d);
  }
  const rule = pool.find(([w]) => w.at === s!.at)?.[0].owner?.name;
  if (rule && (s.called === "Rebel" || gov)) s = { ...s, rule };
  const jumps = pool.find(([w]) => w.at === s!.at)?.[1] ?? 1, where = siteWhere(s), to = `brought back to ${o.back}`;
  const goals: Goal[] = does === "take" ? [{ id: "site", text: `${s.name} ${where} taken`, pay: round100(d.roll(4) * 20_000) }, { id: "leader", text: "whoever leads them brought back alive", pay: round100(d.roll(2) * 10_000) }]
    : does === "explore" ? [{ id: "site", text: `what is in ${s.name} ${where} ${to}`, pay: round100(d.roll(3) * 10_000) }, { id: "seen", text: "the other chamber down there seen and recorded", pay: round100(d.d6() * 10_000) }]
    : does === "kill" ? [{ id: "site", text: `${s.what} killed, at ${s.name} ${where}`, pay: round100(d.roll(4) * 25_000) }]
    : does === "sabotage" ? [{ id: "site", text: `${s.what} blown up, at ${s.name} ${where}`, pay: round100(d.roll(4) * 15_000) }]
    : does === "defend" ? [{ id: "site", text: `${s.what} kept safe, at ${s.name} ${where}`, pay: round100(d.roll(4) * 15_000) }]
    : [{ id: "site", text: `${s.what} got out of ${s.name} ${where}, and ${to}`, pay: round100(d.roll(3) * 15_000) }];
  for (const x of goals) x.pay = round100(x.pay * GRADES[grade]!.pay * FOOT_PAY);
  const many = isMany(s.what ?? ""), What = cap(s.what ?? ""), are = many ? "are" : "is", them = many ? "them" : "it";
  const go = s.from === "port" ? `Go in from ${possessive(s.bodyName)} starport` : s.from === "orbit" ? `Board it ${s.belt ? "there" : "from orbit there"}` : "Land out near it, go in on foot";
  const brief = does === "take" ? `${cap(s.name)} ${where} ${s.enemy ? "is to be put out of use" : "is to be cleaned out"}: ${s.them} hold it, ${howMany(s.n)} of them. ${go}, take its ${s.place === "labs" || s.place === "outpost" ? "main laboratory" : s.place === "compound" ? "command post" : "control room"}, and the rest give up.${s.enemy ? ` ${cap(powerName(s.enemy))} will call it a crime.` : ""}`
    : does === "steal" ? `${What} ${are} wanted out of ${s.name} ${where}. By night there are only ${s.them}, ${howMany(s.n)} of them. ${go}, get it, and get back; best if nobody ever knows we were there.`
    : does === "rescue" ? `${s.what} is held in ${s.name} ${where} by ${s.them}, ${howMany(s.n)} of them. ${go}, and bring them out alive.${s.crime ? " The law put them there: it will call this a crime." : ""}`
    : does === "recover" ? `${What} ${are} in ${s.name} ${where}, held by ${s.them}, ${howMany(s.n)} of them. ${go}, and bring ${them} back. ${many ? "They belong" : "It belongs"} to those who want ${them}, so it is no crime.`
    : does === "kill" ? `${What} is to die. ${s.crime ? `The law has nothing against them: it would be murder.` : `They are wanted dead, and the law will not mind who does it.`} They are at ${s.name} ${where}, with ${s.them}, ${howMany(s.n)} of them. ${go}. Once the alarm is given they will make for another way out, and if they get away the job has failed.`
    : does === "sabotage" ? `${What} at ${s.name} ${where} ${are} to be blown up. ${cap(s.them)} are there, ${howMany(s.n)} of them. ${go}, set the charge we give you, and get clear.${s.crime ? "" : " They are outlaws, so it is no crime."}`
    : does === "defend" ? `${cap(s.them)} mean to ${s.ward ? `kill ${s.what}, who is at ${s.name} ${where}` : mean === "carry off" ? `carry off ${s.what} at ${s.name} ${where}` : mean === "take" ? `take ${s.name} ${where}` : `have ${s.what} from ${s.name} ${where}`}: ${howMany(s.n)} of them, ${s.grade! >= 2 ? "in two waves, " : ""}within six days of your getting there. ${s.from === "port" ? `Berth at ${possessive(s.bodyName)} starport` : s.belt ? "Go to it" : s.from === "orbit" ? "Go into orbit there" : "Land out near it"}, put your people where you want them, and beat them off.`
    : `There are ruins ${where} that nobody has looked into properly, and word is that ${s.them} are already there, ${howMany(s.n)} of them. Land out near them, go in on foot, and bring back what is said to be in them: ${s.what}.`;
  const armed = s.foe === "elite" ? " They are the best there are: combat armour and gauss rifles, and about one in eight in battle dress with a plasma gun." : "";
  const cause = !s.rule ? "" : s.called === "Rebel" ? ` ${s.atName} belongs to ${s.rule}, and they want it free.` : ` ${s.atName} belongs to ${s.rule}, and the governor rules it for them.`;
  const text = s.crime === "poaching" ? "Poach from a reserve" : does === "take" ? `Raid ${{ secret: "a base", compound: "a compound", labs: "a laboratory", station: "a station" }[s.place]!}` : does === "steal" ? "Steal something" : does === "recover" ? "Recover stolen goods" : does === "kill" ? "Assassinate somebody" : does === "sabotage" ? "Sabotage" : does === "defend" ? (s.ward ? "Protect somebody" : "Defend a place") : does === "rescue" ? "Free a captive" : "Explore a ruin", held = `${text} (${does === "defend" ? ATTACKS[grade]! : GRADES[grade]!.text})`;
  return { kind: "site", text: held, to: s.at, toName: s.atName, days: jobDays(28, jumps, 4, true), pay: 0, goals, brief: brief + cause + armed, site: s };
}

/** A place to go into on foot: a job's, with whose it is, or ruins we found ourselves (ruins.ts). */
export interface Site { id: string; site: SiteJob; p?: Patron }
const ofJob = (p: Patron): Site[] => (p.mission.site ? [{ id: p.id, site: p.mission.site, p }] : []);
/** The jobs of this kind under way in this system, and the ruins found in it: once, as the job's, those that a job is about. */
const placesHere = (g: GameState): Site[] => {
  const jobs = (g.ship.patrons ?? []).filter((p) => !!p.taken && !p.done).flatMap(ofJob);
  return [...jobs, ...(g.ship.ruins ?? []).filter((r) => !jobs.some((q) => q.site.place === "ruins" && q.site.seed === r.site.seed))].filter((q) => q.site.at === g.at);
};
/** Those of them with it still to do, or with something still in them. */
export const sitesHere = (g: GameState): Site[] => placesHere(g).filter((q) => !q.site.got);
/** Those on or round a body here, done or not. */
export const placesAt = (g: GameState, body: string): Site[] => placesHere(g).filter((q) => q.site.body === body);
/** A station in orbit round a body here that we have been sent to: the one still to go into first, else the last; it is there still once the job is done. */
export const stationRound = (g: GameState, body: string): SiteJob | undefined => {
  const all = (g.ship.patrons ?? []).filter((p) => !!p.taken && p.mission.site?.from === "orbit" && p.mission.site.at === g.at && p.mission.site.body === body);
  return (all.find((p) => !p.done) ?? all.at(-1))?.mission.site;
};
/** Of those here, the ones out in its wilds: marked on its map. */
export const placesOut = (g: GameState, body: string): Site[] => placesAt(g, body).filter((q) => q.site.from === "wild");
/** The places in a system, this one or another, that jobs of ours under way have still to be done at. */
export const jobsIn = (g: GameState, at: string): SiteJob[] => (g.ship.patrons ?? []).filter((p) => !!p.taken && !p.done).flatMap((p) => (p.mission.site?.at === at && !p.mission.site.got ? [p.mission.site] : []));
export const siteById = (g: GameState, id: string): Site | undefined => (g.ship.patrons ?? []).filter((p) => p.id === id).flatMap(ofJob)[0] ?? (g.ship.ruins ?? []).find((r) => r.id === id);
/** One of them changed. */
export const withSite = (g: GameState, id: string, f: (s: SiteJob) => SiteJob): GameState => (g.ship.ruins?.some((r) => r.id === id) ? { ...g, ship: { ...g.ship, ruins: g.ship.ruins.map((r) => (r.id === id ? { ...r, site: f(r.site) } : r)) } }
  : withPatron(g, id, (p) => (p.mission.site ? { ...p, mission: { ...p.mission, site: f(p.mission.site) } } : p)));

/** The landing out near one, once the ground there has been read. */
export function siteLanding(s: SiteJob): Location | null {
  return s.from === "wild" && s.x !== undefined && s.y !== undefined ? { mode: "landed", body: s.body, site: "spot", spot: { x: s.x, y: s.y, target: s.searched?.safe ? 6 : s.target ?? 8, near: s.name, ...(s.searched?.safe ? { safe: true as const } : {}) } } : null;
}
/** Whether a landing is the one a job of ours on foot is begun from, taken and not over: a reserve lets nobody else down (refuel.ts lawBarsWild). */
export const landsFor = (g: GameState, at: string, to: Location): boolean => (g.ship.patrons ?? []).some((p) => { const s = p.taken && !p.done ? p.mission.site : undefined; return !!s && s.at === at && s.body === to.body && s.from === "wild" && s.x !== undefined && to.spot?.x === s.x && to.spot.y === s.y; });
/** Searches for a safe landing just done, kept on the job or the ruins they were made for. */
export function landingsSearched<T extends Pick<GameState["ship"], "patrons" | "ruins">>(ship: T, done: readonly { siteSearch?: { x: number; y: number; far?: string; none?: string } }[]): Pick<T, "patrons" | "ruins"> {
  const found = done.flatMap((k) => (k.siteSearch ? [k.siteSearch] : []));
  if (!found.length) return {} as Pick<T, "patrons" | "ruins">;
  const on = (s: SiteJob): SiteJob => found.filter((f) => f.x === s.x && f.y === s.y).reduce((x, f): SiteJob => ({ ...x, searched: { times: (x.searched?.times ?? 0) + 1, ...(f.far ? { safe: f.far } : { none: f.none ?? "no safe site" }) } }), s);
  return { ...(ship.patrons ? { patrons: ship.patrons.map((p) => (p.mission.site ? { ...p, mission: { ...p.mission, site: on(p.mission.site) } } : p)) } : {}), ...(ship.ruins ? { ruins: ship.ruins.map((r) => ({ ...r, site: on(r.site) })) } : {}) } as Pick<T, "patrons" | "ruins">;
}

/** Why it can't be begun from where the ship is, or null. */
export function siteBlock(g: GameState, s: SiteJob, bodies: readonly Body[]): string | null {
  const l = g.ship.loc, at = g.ship.jump || g.ship.trip ? "" : bodyAt(l, bodies).key;
  if (g.ship.raid) return "Out on it now";
  if (g.ship.combat) return "In a fight";
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.trip) return "Under way";
  if (g.ship.court) return "The court first";
  if (s.from === "orbit") return l.mode === "orbit" && at === s.body ? null : `Go ${s.belt ? "to" : "into orbit round"} ${s.bodyName} first`;
  if (s.from === "wild") return l.mode === "landed" && at === s.body && !!l.spot && l.spot.x === s.x && l.spot.y === s.y ? null : `Land out near it on ${s.bodyName} first`;
  return (l.mode === "landed" && !l.site && at === s.body) || (l.mode === "docked" && l.body === "highport") ? null : `Berth at ${possessive(s.bodyName)} starport first`;
}
