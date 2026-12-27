/**
 * Jobs done on foot at a place that isn't a ship (the user's, 25 December 2026): a raid for the Navy on a base, a compound,
 * a laboratory or a station; a theft from an estate, offices, a mall or a laboratory; somebody held brought out; a ruin
 * looked into. The book's Random Mission table has them (CRB p93): 14 steal from a target, 15 aid in a burglary, 21
 * retrieve data or an object from a secure facility, 24 and 64 find or save somebody, 54 explore a ruin. This file holds
 * what such a job is, how one is offered, and where the ship must be to begin it; ground/siteraid.ts how it is fought.
 */
import { bodiesFor } from "./bases";
import type { Body } from "./bodies";
import { hasGround } from "./corsair";
import type { GameState } from "./game";
import type { FoeKind } from "./ground/practice";
import { withPatron } from "./byid";
import type { Goal, NewMission } from "./missions";
import type { Patron } from "./patrons";
import { authorityOf, ENEMIES, powerName, samePower } from "./polity";
import { lawBarsWild } from "./refuel";
import { jobDays, jobSystems } from "./route";
import { hashByChar, pickOf, dice, type Dice } from "./seeded";
import { hullAir } from "./ship";
import { possessive } from "./text";
import { tradesWithUs } from "./trade/market";
import { systemOfWorld, type Universe, type World } from "./universe";
import { bodyAt, type Location } from "./travel";

/** What is to be done there: take it from those who hold it, or bring away something, or somebody, or what a ruin has in it. */
export type SiteWork = "take" | "steal" | "rescue" | "explore";
/** How hard a place is to get into (the user's picks 2a, 3a and 4a, 25 December 2026): how the offer puts it, and what it does to the pay. */
export type Grade = 0 | 1 | 2 | 3;
export const GRADES: readonly { text: string; pay: number }[] = [{ text: "lightly guarded", pay: 1 / 3 }, { text: "guarded", pay: 1 }, { text: "strongly guarded", pay: 2 }, { text: "guarded like a fortress", pay: 4 }];
export interface SiteJob {
  does: SiteWork;
  /** What the place is (ground/places.ts), and the seed of its plan: the same place on the same world is always the same. */
  place: string; seed: number;
  /** "the Brannoc estate"; the world's system, and the body it is on or round. */
  name: string; at: string; atName: string; body: string; bodyName: string;
  /** Where it is gone to from: the starport, a landing out near it, or alongside it in orbit. */
  from: "port" | "wild" | "orbit";
  /** Which of its two rooms worth taking (ground/places.ts Built) it is about, and what is to be brought away. */
  room: 0 | 1; what?: string;
  /** How hard it is; none on a job from before there were grades. */
  grade?: Grade;
  /** Those who hold it: their kind, what each is called, who they all are, how many, and their skill (-1, untrained). */
  foe: FoeKind; called: string; them: string; n: number; skill: number;
  /** Animals or robots, in place of people (ground/breeds.ts): which. Only in ruins we found ourselves (ruins.ts). */
  breed?: string;
  /** A crime where it is: a theft, or a raid on another power's base (its id). */
  crime?: "theft" | "raid"; enemy?: string;
  /** Out near it, where the ship can set down (the Planet map's net units), and the Pilot check to; once the ground has been read. */
  x?: number; y?: number; target?: 8 | 10 | 12;
  /** Those of theirs dead in raids of ours before; when they were last roused; and when what we came for was got. */
  dead?: number; roused?: string; got?: string;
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
/** What they are armed as at each grade, but for one that is guarded: that goes by who they are. And who holds a place that isn't the Navy's to raid, where it is more than its own people can. */
const ARMED: readonly (FoeKind | null)[] = ["toughs", null, "soldiers", "elite"];
export const HIRED: readonly ({ called: string; them: string } | null)[] = [null, null, { called: "Gunman", them: "hired gunmen" }, { called: "Mercenary", them: "mercenaries" }];
/** Mostly at our own level, now and then a grade easier or harder. */
export const gradeNear = (d: Dice, level: Grade): Grade => { const x = d.d6(); return Math.max(0, Math.min(3, level + (x === 1 ? -1 : x === 6 ? 1 : 0))) as Grade; };
/** How many there may be, to say: near enough. */
export const howMany = (n: number): string => (n <= 3 ? "two or three" : `perhaps ${n - (n < 7 ? 1 : 2)} to ${n + (n < 7 ? 1 : 2)}`);

type Spot = { w: World; jumps: number; b: Body; from: SiteJob["from"] };
/** A world for it, from those that will do, and the body it is on. */
function placed(u: Universe, g: GameState, d: Dice, worlds: [World, number][], from: SiteJob["from"]): Spot | null {
  const left = [...worlds];
  for (let i = 0; i < 6 && left.length; i++) {
    const [w, jumps] = left.splice(Math.floor(d.random() * left.length), 1)[0]!;
    let bodies: Body[];
    try { const { system, names } = systemOfWorld(u, w, g.date, g.hour); bodies = bodiesFor(system, names, w); } catch { continue; }
    const fit = from === "port" ? bodies.filter((b) => b.main && b.kind !== "belt")
      : from === "orbit" ? bodies.filter((b) => b.kind === "world" || b.kind === "moon" || b.kind === "giant")
      : bodies.filter((b) => hasGround(b) && hullAir(parseInt(b.uwp![2] ?? "0", 16) || 0).can && !lawBarsWild(b));
    if (fit.length) return { w, jumps, b: pickOf(d, fit), from };
  }
  return null;
}

type Made = Pick<SiteJob, "place" | "room" | "foe" | "called" | "them"> & { name: (last: string) => string; what?: string; from: SiteJob["from"] };
const make = (does: SiteWork, s: Spot, m: Made, lasts: readonly string[], grade: Grade, d: Dice): SiteJob => {
  const seed = hashByChar(`${s.b.seed ?? `${s.w.seed}|${s.b.key}`}|${m.place}`), { name, from: _f, ...rest } = m;
  const armed = ARMED[grade], who = does === "take" ? null : HIRED[grade];
  return { does, ...rest, ...(armed && !(rest.foe === "marines" && grade < 3) ? { foe: armed } : {}), ...(who ?? {}), grade, ...HELD[grade]!(d), seed, name: name(pickOf(dice(String(seed), "whose"), lasts)), at: s.w.at, atName: s.w.name, body: s.b.key, bodyName: s.b.name, from: s.from };
};
/** "on Regina", "round Regina-6", with its system where the name doesn't say it. */
export const siteWhere = (s: Pick<SiteJob, "from" | "bodyName" | "atName">): string => `${s.from === "orbit" ? "in orbit round" : "on"} ${s.bodyName}${s.bodyName.startsWith(s.atName) ? "" : `, in the ${s.atName} system`}`;

/** What may be taken from each kind of place, and from which of its rooms. */
const LOOT: Readonly<Record<string, readonly [what: string, room: 0 | 1][]>> = {
  estate: [["the family papers", 0], ["a jewelled heirloom", 1], ["a painting", 1]], offices: [["the company's accounts", 0], ["the design files", 1]],
  mall: [["the jeweller's best pieces", 1]], labs: [["the research data", 0], ["a sample", 0]],
};
/** Whether what is wanted is more than one thing, to say "are" of. */
export const isMany = (what: string): boolean => /s$/.test(what) && !/^an? /.test(what);
export const FINDS = ["an inscribed tablet", "a sealed casket", "a machine nobody can name", "a carved figure"];

/**
 * One of these jobs, or null if nothing round here suits: within two jumps. `o`: whose job it is to report (missions.ts), the
 * surnames places are called by, somebody's name, and the grade of job we are a match for (ground/strength.ts).
 */
export function siteMission(u: Universe, g: GameState, here: World, d: Dice, does: SiteWork, o: { back: string; lasts: readonly string[]; person: string; level: Grade }): NewMission | null {
  const grade = gradeNear(d, o.level);
  const pool = [...jobSystems(u, g, here, 2)], navy = authorityOf(here).id;
  const towns = (least = TOWN_POP, tl = 0) => pool.filter(([w]) => tradesWithUs(g, w) && w.profile.population >= least && w.profile.tech >= tl && "ABCD".includes(w.profile.starport.toUpperCase()));
  let s: SiteJob | null = null, enemy: string | undefined;
  if (does === "take") {
    // Another power's, where one the Navy is against is in reach; else outlaws' in its own space.
    const theirs = pool.filter(([w]) => (ENEMIES[navy] ?? []).some((id) => samePower(id, authorityOf(w).id))), away = grade >= 2 && theirs.length > 0 && d.d6() >= 3, own = pool.filter(([w]) => samePower(authorityOf(w).id, navy));
    const what = pickOf(d, ["secret", "compound", "labs", "station"] as const), from = what === "station" ? "orbit" : "wild", at = placed(u, g, d, away ? theirs : own, from);
    if (!at) return null;
    enemy = away ? authorityOf(at.w).id : undefined;
    const held = away ? { foe: "marines" as const, called: "Marine", them: `${powerName(enemy!).replace(/^the /, "")} marines` }
      : what === "secret" ? { foe: "rebels" as const, called: "Rebel", them: "rebels" } : what === "compound" ? { foe: "pirates" as const, called: "Gunrunner", them: "gunrunners" }
      : what === "labs" ? { foe: "security" as const, called: "Guard", them: "hired guards" } : { foe: "pirates" as const, called: "Smuggler", them: "smugglers" };
    const name = away ? { secret: "a hidden base", compound: "a supply compound", labs: "a weapons laboratory", station: "a listening station" }[what] : { secret: "a rebels' base", compound: "a gunrunners' compound", labs: "an outlawed laboratory", station: "a smugglers' station" }[what];
    s = make(does, at, { place: what, room: 0, ...held, name: () => `${away ? `${possessive(powerName(enemy!))} ` : ""}${away ? name.replace(/^an? /, "") : `the ${name.replace(/^an? /, "")}`}`, from }, o.lasts, grade, d);
    // Marines are better armoured than the soldiers of their grade, so there are fewer of them.
    if (away) s = { ...s, ...(s.foe === "marines" ? { n: Math.round(s.n * 0.7) } : {}), crime: "raid", enemy: enemy! };
  } else if (does === "steal") {
    const what = pickOf(d, grade === 3 ? ["estate", "offices", "labs"] as const : ["estate", "offices", "mall", "labs"] as const), at = placed(u, g, d, towns(TOWN_POP, what === "labs" ? LAB_TL : 0), "port");
    if (!at) return null;
    const [thing, room] = pickOf(d, LOOT[what]!);
    s = { ...make(does, at, { place: what, room, what: thing, foe: "security", called: "Guard", them: "guards", from: "port",
      name: (last) => ({ estate: `the ${last} estate`, offices: `the ${last} Lines offices`, mall: `the ${last} shopping mall`, labs: `the ${last} Institute` })[what] }, o.lasts, grade, d), crime: "theft" };
  } else if (does === "rescue") {
    const what = pickOf(d, grade >= 2 ? ["compound", "compound", "estate"] as const : ["homes", "homes", "compound", "estate"] as const), wild = what === "compound", at = placed(u, g, d, wild ? pool.filter(([w]) => w.profile.population > 0) : towns(), wild ? "wild" : "port");
    if (!at) return null;
    s = make(does, at, { place: what, room: 0, what: o.person, foe: "rebels", called: "Kidnapper", them: "kidnappers", from: at.from,
      name: (last) => (what === "homes" ? "a safe house" : what === "compound" ? "the kidnappers' compound" : `the ${last} estate`) }, o.lasts, grade, d);
  } else {
    const at = placed(u, g, d, pool, "wild");
    if (!at) return null;
    s = make(does, at, { place: "ruins", room: d.d6() <= 3 ? 0 : 1, what: pickOf(d, FINDS), foe: "rebels", called: "Looter", them: "looters", from: "wild", name: (last) => `the ${last} ruins` }, o.lasts, grade, d);
  }
  const jumps = pool.find(([w]) => w.at === s!.at)?.[1] ?? 1, where = siteWhere(s), to = `brought back to ${o.back}`;
  const goals: Goal[] = does === "take" ? [{ id: "site", text: `${s.name} ${where} taken`, pay: round100(d.roll(4) * 20_000) }, { id: "leader", text: "whoever leads them brought back alive", pay: round100(d.roll(2) * 10_000) }]
    : does === "explore" ? [{ id: "site", text: `what is in ${s.name} ${where} ${to}`, pay: round100(d.roll(3) * 10_000) }, { id: "seen", text: "the other chamber down there seen and recorded", pay: round100(d.d6() * 10_000) }]
    : [{ id: "site", text: `${s.what} got out of ${s.name} ${where}, and ${to}`, pay: round100(d.roll(3) * 15_000) }];
  for (const x of goals) x.pay = round100(x.pay * GRADES[grade]!.pay);
  const go = s.from === "port" ? `Go in from ${possessive(s.bodyName)} starport` : s.from === "orbit" ? "It is boarded from orbit there" : "Land out near it, go in on foot";
  const brief = does === "take" ? `${s.name[0]!.toUpperCase()}${s.name.slice(1)} ${where} ${s.enemy ? "is to be put out of use" : "is to be cleaned out"}: ${s.them} hold it, ${howMany(s.n)} of them. ${go}, take its ${s.place === "labs" ? "main laboratory" : s.place === "compound" ? "command post" : "control room"}, and the rest give up.${s.enemy ? ` ${powerName(s.enemy)[0]!.toUpperCase()}${powerName(s.enemy).slice(1)} will call it a crime.` : ""}`
    : does === "steal" ? `${s.what![0]!.toUpperCase()}${s.what!.slice(1)} ${isMany(s.what!) ? "are" : "is"} wanted out of ${s.name} ${where}. By night there are only ${s.them}, ${howMany(s.n)} of them. ${go}, get it, and get back; best if nobody ever knows we were there.`
    : does === "rescue" ? `${s.what} is held in ${s.name} ${where} by ${s.them}, ${howMany(s.n)} of them. ${go}, and bring them out alive.`
    : `There are ruins ${where} that nobody has looked into properly, and word is that ${s.them} are already there, ${howMany(s.n)} of them. Land out near them, go in on foot, and bring back what is in ${s.room ? "the vault" : "the tomb"}.`;
  const text = does === "take" ? `Raid ${{ secret: "a base", compound: "a compound", labs: "a laboratory", station: "a station" }[s.place]!}` : does === "steal" ? "Steal something" : does === "rescue" ? "Free a captive" : "Explore a ruin", held = `${text} (${GRADES[grade]!.text})`;
  return { kind: "site", text: held, to: s.at, toName: s.atName, days: jobDays(28, jumps, 4, true), pay: 0, goals, brief, site: s };
}

/** A place to go into on foot: a job's, with whose it is, or ruins we found ourselves (ruins.ts). */
export interface Site { id: string; site: SiteJob; p?: Patron }
const ofJob = (p: Patron): Site[] => (p.mission.site ? [{ id: p.id, site: p.mission.site, p }] : []);
/** The jobs of this kind taken, with it still to do, in this system; and the ruins found in it that still have something in them. */
export const sitesHere = (g: GameState): Site[] =>
  [...(g.ship.patrons ?? []).filter((p) => !!p.taken && !p.done).flatMap(ofJob), ...(g.ship.ruins ?? [])].filter((q) => q.site.at === g.at && !q.site.got);
export const siteById = (g: GameState, id: string): Site | undefined => (g.ship.patrons ?? []).filter((p) => p.id === id).flatMap(ofJob)[0] ?? (g.ship.ruins ?? []).find((r) => r.id === id);
/** One of them changed. */
export const withSite = (g: GameState, id: string, f: (s: SiteJob) => SiteJob): GameState => (g.ship.ruins?.some((r) => r.id === id) ? { ...g, ship: { ...g.ship, ruins: g.ship.ruins.map((r) => (r.id === id ? { ...r, site: f(r.site) } : r)) } }
  : withPatron(g, id, (p) => (p.mission.site ? { ...p, mission: { ...p.mission, site: f(p.mission.site) } } : p)));

/** The landing out near one, once the ground there has been read. */
export function siteLanding(s: SiteJob): Location | null {
  return s.from === "wild" && s.x !== undefined && s.y !== undefined ? { mode: "landed", body: s.body, site: "spot", spot: { x: s.x, y: s.y, target: s.target ?? 8, near: s.name } } : null;
}

/** Why it can't be begun from where the ship is, or null. */
export function siteBlock(g: GameState, s: SiteJob, bodies: readonly Body[]): string | null {
  const l = g.ship.loc, at = g.ship.jump || g.ship.trip ? "" : bodyAt(l, bodies).key;
  if (g.ship.raid) return "Out on it now";
  if (g.ship.combat) return "In a fight";
  if (g.ship.jump) return "In Jump Space";
  if (g.ship.trip) return "Under way";
  if (g.ship.court) return "The court first";
  if (s.from === "orbit") return l.mode === "orbit" && at === s.body ? null : `Go into orbit round ${s.bodyName} first`;
  if (s.from === "wild") return l.mode === "landed" && at === s.body && !!l.spot && l.spot.x === s.x && l.spot.y === s.y ? null : `Land out near it on ${s.bodyName} first`;
  return (l.mode === "landed" && !l.site && at === s.body) || (l.mode === "docked" && l.body === "highport") ? null : `Berth at ${possessive(s.bodyName)} starport first`;
}
