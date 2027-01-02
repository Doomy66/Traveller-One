/**
 * The crew, from Traveller-Char-Gen.
 *
 * The posts are the ship design's own (Traveller-Ship-Design's crew sheet for
 * the Far Trader), mapped to Char-Gen's crew posts the way Char-Gen maps them
 * when it imports a .ship file. Each post is filled by Char-Gen's crew roller:
 * full lifepath NPCs rolled until one has the post's skill (CharSpec 12).
 * Seeded, so a game's crew is always the same people; kept in localStorage so
 * they are rolled once.
 */

import { hashOf, twoDice } from "./seeded";
import { signed, plural } from "./text";
import { type SeatId, rolesOf } from "./looks";
import { rollCrewMember, crewLevel } from "@chargen/engine/crew";
import { DEFAULT_SETTINGS } from "@chargen/engine/context";
import { speciesFrom, type Peoples } from "./peoples";
import { seededRandom } from "@chargen/engine/dice";
import { upp, skillList, dm, type Traveller } from "@chargen/engine/character";
import { toText } from "@chargen/engine/export";
import { findPosition, crewSalary, skillGroups, CREW_POSITIONS, type CrewPosition } from "@chargen/rules/crew";
import { SHIPS } from "@chargen/rules/equipment";
import { SKILLS } from "@chargen/rules/skills";
import { SHIP } from "./ship";
import { POOL_KEY } from "./keys";
import { bestHand, bookStats, canAct, handText, skillOf, type Hand, type Stat } from "./skills";
import { dayOf } from "./calendar";
import { withWounds } from "./injury";
export { rolesOf, skillOf };

/** Ship-Design's crew roles as Char-Gen's posts (Char-Gen's ui/ship-import.ts has the same table). */
const DESIGNER_POSTS: Readonly<Record<string, string>> = {
  captain: "captain", pilot: "pilot", astrogator: "astrogator", engineer: "engineer",
  maintenance: "maintenance", gunner: "gunner", steward: "steward", administrator: "administrator",
  sensorOperator: "sensor-operator", medic: "medic", officer: "officer", marine: "marine",
};

/** One crew member, as much of the Char-Gen character as the game uses. */
export interface CrewMember {
  /** Aboard a prize as her prize crew (marque.ts): the prize's name. Off the bridge and out of fights until she is delivered. */
  away?: string;
  /**
   * Wants to leave the paid-off ship but can't: the account can't pay out their stake in it (funds.ts canLeave). The
   * date they asked. They do no duties (no checks, no console, no part in a fight) but still draw their pay, and go
   * at the next starport the account can pay them out at.
   */
  refusing?: string;
  /**
   * Dead (the user's, 14 December 2026): the date. They stay aboard, on the roster, until replaced, and do nothing:
   * no checks, no console, no part in a fight, no pay, no healing.
   */
  dead?: string;
  /** Their main role, "" if they hold none (crew can be aboard without one). */
  post: string;
  postName: string;
  /** Other roles they hold as well (one person can do several jobs). */
  posts?: string[];
  /** The console they have been put at by hand (Admin), over the game's choice; they do its checks. */
  seat?: SeatId;
  name: string;
  species: string;
  gender: string;
  age: number;
  upp: string;
  /** Their level in the post's skill. */
  level: number;
  /** Cr a month. */
  salary: number;
  skills: Traveller["skills"];
  /** Characteristic DMs. */
  dm: Record<"STR" | "DEX" | "END" | "INT" | "EDU" | "SOC", number>;
  /** "Merchant (free trader) 3 terms; Scout 1 term" */
  careers: string;
  /** "Astrogation 2, Pilot (spacecraft) 1, ..." */
  skillText: string;
  /** What they mustered out with (Char-Gen's benefits). */
  benefits: Benefits;
  /** Char-Gen's full character sheet as text: characteristics, careers, skills, money, gear, people, traits. */
  sheet: string;
  /** Their life, term by term, as Char-Gen recorded it. */
  history: { age: number; text: string }[];
  /** Damage taken and not yet healed, by characteristic, and the day it was last looked at (injury.ts). */
  wounds?: { STR: number; DEX: number; END: number; since: string };
  /** What their looks are picked by, kept when their record is updated from a file (updatedFrom): name, UPP and age as they were. */
  lookKey?: string;
  /**
   * The day they came aboard (the user's, 9 December 2026). Rehired, it starts again. Crew from before it was kept
   * are dated by datedCrew from the oldest record the save holds.
   */
  joined?: string;
  /** Taken on for three months at least (payroll.ts contractFrom): the day that is up. None for the crew a game begins with, or anyone from before there were contracts. */
  contract?: string;
  /** The last pay day some of their pay was put by for (payroll.ts putByPay), so no pay day is counted twice. */
  putBy?: string;
  /**
   * Terms served aboard and seen to (ageing.ts): four years each from the day they came aboard. Each added 4 to `age`
   * and a term to `careers`, so `age` is their age at the end of the last of them (or when they came aboard).
   */
  termsAboard?: number;
  /**
   * Medals the services pinned on them (honours.ts, the user's, 18 December 2026): the medal's name, the day and who
   * gave it. Kept through every update of their record (keptFrom).
   */
  medals?: Medal[];
  /** Their record on foot (ground/company.ts, the user's, 28 December 2026): the jobs that came off with them there, and the points for them. */
  foot?: { points: number; jobs: number };
  /** What they go out with on foot, once the player has chosen it; without it, what suits them (ground/locker.ts). */
  outfit?: Outfit;
  /** The Expert programs they own that the player set running in their jack, by skill (jacks.ts); without it, the first that fit. */
  programs?: string[];
  /** What has been taken from Char-Gen files read for them, by going, so that each purchase and sale there is taken once (chargen-back.ts). */
  charGen?: DealtThere[];
}

/** What somebody did with their money and things in Char-Gen: the change in their cash, what they got and what went. */
export interface Dealt { cash: number; got: string[]; gone: string[] }
/**
 * All of it from one going to Char-Gen. `id`: that going's (its engine/travellerone.ts, `pooled.sent`), or for a character made there
 * MADE and a hash of their history: all they own was got there.
 */
export interface DealtThere extends Dealt { id: string }
export const MADE = "made ";

/**
 * What somebody is to go out with on foot, as the player chose it (ground/locker.ts), by Char-Gen's item ids: their own
 * things, the ship's common ones or those bought for its locker. The first of `arms` is in hand. `spare`: magazines from
 * the locker, over the two that come with their own or the armoury's guns. `sights` and `quiet`: the guns with a laser sight on, and with a suppressor.
 */
export interface Outfit { armour?: string; arms: string[]; sights?: string[]; quiet?: string[]; spare?: Record<string, number>; grenades?: Record<string, number>; medikit?: string; /** A dose of combat drugs. */ drugs?: true; /** A grav belt. */ belt?: true }

/** A medal worn: "the Imperial Navy Star", the day it was pinned on, and who gave it. */
export interface Medal { name: string; date: string; from: string }

/** Mustering-out benefits, as Char-Gen records them. */
export interface Benefits {
  shipShares: number;
  cash: number;
  /** Cr a year. */
  pension: number;
  tas: boolean;
  /** Weapons, armour, equipment, implants... */
  possessions: string[];
  /** Ships, with how much of the mortgage is paid. */
  ships: string[];
}

/**
 * The people the ship's design calls for, each as the Char-Gen posts they hold: one post, or several where the design
 * merges jobs (a Pilot/Astrogator is one person holding both).
 */
function peopleOfShip(): string[][] {
  return SHIP.crew.flatMap((c) => {
    const posts = [...new Set((c.roles ?? [c.role]).map((r) => DESIGNER_POSTS[r]).filter((p): p is string => !!p))];
    return posts.length ? Array.from({ length: c.count }, () => posts) : [];
  });
}

/** The Char-Gen posts the ship's design calls for, each a role on the roster: a merged job's posts each their own. */
function postsOfShip(): string[] {
  return peopleOfShip().flat();
}

/**
 * The post to roll someone for who holds several: Char-Gen's own combined post if it has one (Pilot/Astrogator,
 * Astrogator/Engineer, Captain/Pilot), else the first post with the others' skills also needed.
 */
function rollingPost(posts: readonly string[]): CrewPosition {
  const first = findPosition(posts[0]!);
  if (posts.length === 1) return first;
  if (posts.length === 2) {
    const both = CREW_POSITIONS.find((p) => p.id === `${posts[0]}-${posts[1]}` || p.id === `${posts[1]}-${posts[0]}`);
    if (both) return both;
  }
  return { ...first, also: [...(first.also ?? []), ...posts.slice(1).flatMap((p) => skillGroups(findPosition(p)))] };
}

/** Seeds for Char-Gen, one after another. */
const seedsFrom = (random: () => number) => () => Math.floor(random() * 2 ** 31);

/** The skill level a new ship's crew are rolled for in their posts, at least (the user's, 10 December 2026; it had been 1). */
const CREW_LEVEL = 2;

/**
 * A new ship's crew: everyone her design calls for, rolled by Char-Gen from the game's seed. Takes a moment: every post
 * is a lifepath or several. `peoples`: who lives where the game begins (peoples.ts). The caller saves them.
 */
export async function rollCrew(seed: number, peoples: Peoples | null): Promise<CrewMember[]> {
  const random = seededRandom(seed);
  const nextSeed = seedsFrom(random);
  const crew: CrewMember[] = [];
  for (const posts of peopleOfShip()) {
    const id = posts[0]!;
    // Engineers as Char-Gen rolls them by default: any of j-drive, m-drive or power. Someone doing several jobs
    // (a merged role in the design) is rolled for all of them, holds the first as their main post and the rest besides,
    // and is paid the best of those posts' salaries, as Ship-Design pays them.
    const post = findPosition(id);
    const m = await rollCrewMember(rollingPost(posts), CREW_LEVEL, DEFAULT_SETTINGS, speciesFrom(peoples, random), nextSeed);
    const level = posts.length > 1 ? Math.max(0, crewLevel(m.t, post)) : m.level;
    const one = summarise(m.t, post.id, post.name, level);
    crew.push(posts.length > 1
      ? { ...one, posts: posts.slice(1), salary: Math.max(...posts.map((p) => crewSalary(findPosition(p), Math.max(1, Math.max(0, levelFor(one, p)))))) }
      : one);
  }
  return crew;
}

/** A role on the ship: the design's own (locked: it can't be taken away), or one added from the standard list. */
export interface RoleSlot {
  post: string;
  postName: string;
  /** Who fills it (an index into the crew), or null if it is vacant. */
  member: number | null;
  locked: boolean;
  /** For an added role: its place in the ship's list of added roles. */
  extra?: number;
}

/**
 * The ship's roles and who fills them: the design's (locked), then any added,
 * each filled by a crew member who holds that role (one person can fill
 * several, each of a different role) or vacant; and the crew who fill none
 * (hired without a role, or whose role the ship no longer has).
 */
export function rosterOf(crew: readonly CrewMember[], extra: readonly string[] = []): { slots: RoleSlot[]; spare: number[] } {
  const usedFor = new Map<string, Set<number>>();
  const filled = new Set<number>();
  const fill = (post: string) => {
    const used = usedFor.get(post) ?? new Set<number>();
    usedFor.set(post, used);
    const i = crew.findIndex((m, k) => rolesOf(m).includes(post) && !used.has(k));
    if (i >= 0) { used.add(i); filled.add(i); }
    return i >= 0 ? i : null;
  };
  const name = (post: string) => { try { return findPosition(post).name; } catch { return post; } };
  // Filled in this order, the design's roles first, so a role's holder goes to its locked slot before an added one.
  const own: RoleSlot[] = postsOfShip().map((post) => ({ post, postName: name(post), member: fill(post), locked: true }));
  const added: RoleSlot[] = extra.map((post, x) => ({ post, postName: name(post), member: fill(post), locked: false, extra: x }));
  return { slots: groupSlots(own, added), spare: crew.map((_, k) => k).filter((k) => !filled.has(k)) };
}

/** The kind of role a post is listed with: a combined or small-craft post with the main one it goes with. */
const SLOT_GROUP: Readonly<Record<string, string>> = {
  "small-craft-pilot": "pilot", "pilot-astrogator": "pilot", "captain-pilot": "captain", "astrogator-engineer": "astrogator",
};
const slotGroup = (post: string) => SLOT_GROUP[post] ?? post;

/**
 * The roles listed by kind (the user's, 11 December 2026): an added role straight after the design's own of its kind
 * (an extra sensor operator under the sensor operator, an extra engineer after the engineers); one of a kind the design
 * hasn't, after the design's roles, with the others added of its kind.
 */
function groupSlots(own: readonly RoleSlot[], added: readonly RoleSlot[]): RoleSlot[] {
  const out = [...own];
  for (const s of added) {
    const g = slotGroup(s.post);
    let at = -1;
    out.forEach((x, k) => { if (slotGroup(x.post) === g) at = k; });
    if (at < 0) out.push(s); else out.splice(at + 1, 0, s);
  }
  return out;
}

/** The standard roles (Char-Gen's crew positions) that can be added to a ship. */
export function standardRoles(): { id: string; name: string }[] {
  return CREW_POSITIONS.map((p) => ({ id: p.id, name: p.name }));
}

/**
 * Give a crew member a role as well as any they hold. Someone with no role
 * (or only a role the ship no longer has, when `replace`) takes it as their
 * main one, at their level and pay for it.
 */
export function giveRole(m: CrewMember, postId: string, replace = false): CrewMember {
  const held = rolesOf(m);
  if (held.includes(postId)) return m;
  if (replace || !held.length) return { ...asPost(m, postId), posts: [] };
  return { ...m, posts: [...(m.posts ?? []).filter((x) => x !== m.post), postId] };
}

/** Take a role away from a crew member: another of theirs becomes their main one; with none left, they hold no role. */
export function takeRole(m: CrewMember, postId: string): CrewMember {
  const rest = rolesOf(m).filter((x) => x !== postId);
  if (m.post !== postId) return { ...m, posts: rest.filter((x) => x !== m.post) };
  if (!rest.length) return { ...m, post: "", postName: "No role", posts: [] };
  // Their pay and level go with the main role, as when it is given (a belter's has neither in the crew table: kept).
  try { return { ...asPost(m, rest[0]!), posts: rest.slice(1) }; } catch { return { ...m, post: rest[0]!, postName: rest[0]!, posts: rest.slice(1) }; }
}

/** "Pilot / Astrogator", or "No role". */
export function rolesText(m: CrewMember): string {
  const r = rolesOf(m);
  return r.length ? r.map((p) => { try { return findPosition(p).name; } catch { return p; } }).join(" / ") : "No role";
}

/** A crew member's level for a post, from their skills: the best of its skills (the lower of two jobs'). */
export function levelFor(m: CrewMember, postId: string): number {
  return Math.min(...skillGroups(findPosition(postId)).map((g) => Math.max(...g.map((s) => skillOf(m, s.skill, s.spec)))));
}

/**
 * The characteristic that goes with each post's skill in a check: EDU for the
 * technical posts (the game's astrogation, jump-drive and repair checks use
 * it, and the steward's service check, the book's fine meal), DEX for flying, gunnery and marines, SOC for command,
 * INT for sensors.
 */
const POST_STAT: Readonly<Record<string, keyof CrewMember["dm"]>> = {
  captain: "SOC", officer: "SOC", pilot: "DEX", "pilot-astrogator": "DEX", astrogator: "EDU",
  "astrogator-engineer": "EDU", engineer: "EDU", maintenance: "EDU", gunner: "DEX",
  steward: "EDU", administrator: "EDU", "sensor-operator": "INT", medic: "EDU", marine: "DEX",
};

/**
 * The characteristics of a skill the book gives none, where the game rolls it in one check only (the user's, 10
 * December 2026: "the check decides", with one check): Profession (belter), prospecting's INT or EDU (prospect.ts).
 */
const gameStats = (name: string, spec?: string): Stat[] => (name === "Profession" && spec === "belter" ? ["INT", "EDU"] : []);

/** Of these characteristics, the one with the crew member's best DM (the first of them on a tie), or null if none. */
export const bestStat = (m: Pick<CrewMember, "dm">, stats: readonly Stat[]): Stat | null =>
  stats.reduce<Stat | null>((a, s) => (a === null || (m.dm[s] ?? 0) > (m.dm[a] ?? 0) ? s : a), null);

/**
 * The characteristic a crew member brings to a post's work (the user's, 10 December 2026): of the ones the book's
 * examples use with the skill they'd do it with (skills.ts bookStats; for each of the post's jobs, their best skill
 * for it), the one with their best DM. A post whose skills have none in the book (Profession) takes POST_STAT's.
 */
export function postStatOf(m: Pick<CrewMember, "dm" | "skills">, postId: string): keyof CrewMember["dm"] {
  let groups: ReturnType<typeof skillGroups> = [];
  try { groups = skillGroups(findPosition(postId)); } catch { /* no such post */ }
  const used = groups.map((g) => g.reduce((a, s) => (skillOf(m as CrewMember, s.skill, s.spec) > skillOf(m as CrewMember, a.skill, a.spec) ? s : a)));
  return bestStat(m, [...new Set(used.flatMap((s) => bookStats(s.skill, s.spec)))]) ?? POST_STAT[postId] ?? "EDU";
}

/** The post's characteristic and the crew member's DM for it, "EDU +1", or "" when the DM is 0. */
export function postStat(m: Pick<CrewMember, "dm" | "skills">, postId: string): string {
  const stat = postStatOf(m, postId);
  const v = m.dm[stat] ?? 0;
  return v ? `${stat} ${signed(v)}` : "";
}

/**
 * The characteristic that goes with a skill, for the crew record's tooltips and the skills table (the user's,
 * 10 December 2026): of those the book's example checks use with it (skills.ts bookStats, Char-Gen's checkStats),
 * the one with the crew member's best DM. A skill with none in the book (Profession) takes the post's
 * characteristic if the post uses it, else none. `fallback` says the post's was taken.
 */
export function skillStatOf(m: Pick<CrewMember, "dm" | "skills">, name: string, spec: string | undefined, post: boolean, postId: string): { stat: keyof CrewMember["dm"]; fallback?: true } | null {
  const own = bestStat(m, bookStats(name, spec)) ?? bestStat(m, gameStats(name, spec));
  return own ? { stat: own } : post && !/^jack/i.test(name) ? { stat: postStatOf(m, postId), fallback: true } : null;
}

const UPP_ORDER = ["STR", "DEX", "END", "INT", "EDU", "SOC"] as const;
/** A characteristic's score from the UPP ("7A8966": DEX 10), or null if the UPP has no digit for it. */
export function statScore(m: Pick<CrewMember, "upp">, stat: keyof CrewMember["dm"]): number | null {
  const c = m.upp.replace(/[^0-9A-Za-z]/g, "")[UPP_ORDER.indexOf(stat)];
  if (c === undefined) return null;
  const v = parseInt(c, 36);
  return Number.isNaN(v) ? null : v;
}

/** One of a crew member's skills as shown, and whether it is one their post uses. */
export interface SkillChip { text: string; level: number; post: boolean; name: string; spec?: string }

/** A crew member's skills, each speciality on its own, the ones a post uses first. */
export function skillChips(m: Pick<CrewMember, "skills">, postId: string): SkillChip[] {
  let wanted: { skill: string; spec?: string }[] = [];
  try { wanted = skillGroups(findPosition(postId)).flat(); } catch { /* not a post Char-Gen knows */ }
  const uses = (name: string, spec?: string) => wanted.some((w) => w.skill === name && (w.spec === undefined || w.spec === spec));
  const chips: SkillChip[] = [];
  for (const [name, s] of Object.entries(m.skills)) {
    const specs = Object.entries(s.specs);
    if (specs.length) for (const [spec, level] of specs) chips.push({ text: `${name} (${spec}) ${level}`, level, post: uses(name, spec), name, spec });
    else chips.push({ text: `${name} ${s.level}`, level: s.level, post: uses(name), name });
  }
  return chips.sort((a, b) => Number(b.post) - Number(a.post) || b.level - a.level || a.text.localeCompare(b.text));
}

/**
 * What a crew member's ship benefits are worth as ship shares: their part of
 * each ship they own (a Free Trader with 25% of its mortgage paid is a quarter
 * of its price), a share to each MCr1 (CRB), rounded down. A ship on loan
 * (a Scout on detached duty) or one the game has no price for counts nothing.
 */
export function shipEquity(m: Pick<CrewMember, "benefits">): { text: string; shares: number }[] {
  return (m.benefits?.ships ?? []).map((text) => {
    const part = /^(.*) \((\d+)% of the mortgage paid\)$/.exec(text);
    const whole = /^(.*) \(owned outright\)$/.exec(text);
    const name = part?.[1] ?? whole?.[1];
    const pct = part ? Number(part[2]) : whole ? 100 : 0;
    const ship = name ? SHIPS.find((s) => s.name === name) : undefined;
    return { text, shares: ship ? Math.floor((ship.costMCr * pct) / 100) : 0 };
  });
}

/** All a crew member's ship shares: those they mustered out with, and their part of any ship they own. */
export function shareCount(m: Pick<CrewMember, "benefits">): number {
  return (m.benefits?.shipShares ?? 0) + shipEquity(m).reduce((s, e) => s + e.shares, 0);
}

/** Crew back aboard from a prize or a ship brought in (missionplay.ts): no longer away. */
export function backAboard(crew: readonly CrewMember[], names: readonly string[]): CrewMember[] {
  if (!names.length) return [...crew];
  return crew.map((m) => (names.includes(m.name) && m.away ? (({ away: _a, ...rest }) => rest)(m) as CrewMember : m));
}

/** A crew member moved to another post, at their level and pay for it. */
export function asPost(m: CrewMember, postId: string): CrewMember {
  const p = findPosition(postId);
  const level = Math.max(0, levelFor(m, postId));
  return { ...m, post: p.id, postName: p.name, level, salary: m.dead ? 0 : crewSalary(p, Math.max(1, level)) };
}

/**
 * Crew on Cr0 in a post the crew table now pays (a scientist, before the house rule gave them Cr4,000): their post's
 * salary at their level, as taking the post now would give. Null if nobody is.
 */
export function payUnsalaried(crew: readonly CrewMember[]): { crew: CrewMember[]; who: { name: string; post: string; salary: number }[] } | null {
  const who: { name: string; post: string; salary: number }[] = [];
  const next = crew.map((m) => {
    if (!m.post || m.salary > 0 || m.dead) return m;
    let p: CrewPosition;
    try { p = findPosition(m.post); } catch { return m; }
    if (p.salary <= 0) return m;
    const salary = crewSalary(p, Math.max(1, Math.max(0, levelFor(m, m.post))));
    who.push({ name: m.name, post: p.name, salary });
    return { ...m, salary };
  });
  return who.length ? { crew: next, who } : null;
}

/** The same person twice (a bug once filled a new post with a copy of someone aboard): keep one. */
export function withoutCopies(crew: readonly CrewMember[]): CrewMember[] {
  const id = (m: CrewMember) => `${m.name}|${m.upp}|${m.age}`;
  return crew.filter((m, i) => crew.findIndex((x) => id(x) === id(m)) === i);
}

/**
 * A character saved from Traveller-Char-Gen (its .traveller file), to take a
 * post. Throws, saying why, if the file is not one.
 */
export function fromSaved(text: string, postId: string): CrewMember {
  let s: { format?: string; traveller?: Traveller; post?: { name?: string } };
  try { s = JSON.parse(text); } catch { throw new Error("That file is not a saved character."); }
  if (s.format !== "traveller-char-gen") throw new Error("That file was not saved by Traveller-Char-Gen.");
  const t = s.traveller;
  if (!t) throw new Error("That save has no finished character in it.");
  if (s.post?.name?.trim()) t.name = s.post.name.trim();
  // Sent to Char-Gen from here and back (chargen-export.ts), the file carries Char-Gen's note of the import: not their life.
  t.history = t.history.filter((h) => !h.text.startsWith("Imported from TravellerOne"));
  // A character Char-Gen imported from one of our saves carries `traveller.pooled` (their part of that ship's account
  // and stake, for show) and an `imported` note on the wrapper: neither is read, here or in updatedFrom. Only the ship's
  // own funds say what anyone holds in her. What is read is `pooled.sent`, the cash and things they went with; a file
  // from before it was kept (December 2026) can't say what was done there.
  const p = findPosition(postId), m = summarise(t, p.id, p.name, Math.max(0, crewLevel(t, p)));
  if (t.pooled && !t.pooled.sent) return m;
  const { id, cash, possessions } = t.pooled?.sent ?? { id: `${MADE}${hashOf(t.history.map((h) => h.text).join("|"))}`, cash: 0, possessions: [] };
  return { ...m, charGen: [{ id, cash: m.benefits.cash - cash, got: without(m.benefits.possessions, possessions), gone: without(possessions, m.benefits.possessions) }] };
}

/** `a` without what is in `b`, one for one: two magazines less one leaves one. */
export function without(a: readonly string[], b: readonly string[]): string[] {
  const left = [...b];
  return a.filter((x) => { const k = left.indexOf(x); if (k < 0) return true; left.splice(k, 1); return false; });
}

/**
 * A crew member's record brought up to date from a character saved under the same name (the user's, 5 December 2026:
 * the same name is the same person, updated in place, never a second one hired). From the file: characteristics, age,
 * skills, careers, the sheet and history, and the pay and level for their main role. Kept as the game has them: their
 * roles and seat, wounds, being away or refusing duty, what they mustered out with (their shares and cash are already
 * in the ship's funds), and their looks. `post` is the role the file was loaded for, used only if they hold none.
 * What they bought, sold and spent there is chargen-back.ts's.
 */
export function updatedFrom(m: CrewMember, text: string, post: string): CrewMember {
  // A post the crew table hasn't (a belter's, or none): read for any, their level and pay kept as they were.
  const id = m.post || post;
  const f = CREW_POSITIONS.some((p) => p.id === id) ? fromSaved(text, id) : { ...fromSaved(text, "steward"), level: m.level, salary: m.salary };
  return { ...keptFrom(m, f), ...(CREW_POSITIONS.some((p) => p.id === id) ? {} : { level: m.level, salary: m.salary }) };
}

/**
 * A crew member's record made again from their character (ageing.ts, after a term aboard), as updatedFrom does from
 * a file: the sheet, characteristics, age, skills and careers from `t`, the rest as the game has it.
 */
export function withTraveller(m: CrewMember, t: Traveller): CrewMember {
  // A post the crew table has: pay follows their level in it, as when hired (the user's pick 14a, 12 December 2026).
  // Else (no post, or a belter's) their level and pay stay as they were.
  const p = CREW_POSITIONS.find((x) => x.id === m.post);
  const f = p ? summarise(t, p.id, p.name, Math.max(0, crewLevel(t, p))) : { ...summarise(t, "steward", "", 0), level: m.level, salary: m.salary };
  return { ...keptFrom(m, f), ...(p ? {} : { level: m.level, salary: m.salary }), ...(m.termsAboard ? { termsAboard: m.termsAboard } : {}) };
}

/** `f0`, a record made afresh from a character, with what the game keeps of `m`'s (updatedFrom). */
function keptFrom(m: CrewMember, f0: CrewMember): CrewMember {
  const { charGen: _, ...f } = f0;
  const kept: CrewMember = {
    ...f,
    post: m.post, postName: m.postName,
    ...(m.posts ? { posts: m.posts } : {}), ...(m.seat ? { seat: m.seat } : {}), ...(m.away ? { away: m.away } : {}),
    ...(m.refusing ? { refusing: m.refusing } : {}), ...(m.dead ? { dead: m.dead } : {}),
    ...(m.joined ? { joined: m.joined } : {}), ...(m.contract ? { contract: m.contract } : {}), ...(m.putBy ? { putBy: m.putBy } : {}), ...(m.termsAboard ? { termsAboard: m.termsAboard } : {}),
    ...(m.medals?.length ? { medals: m.medals } : {}), ...(m.foot ? { foot: m.foot } : {}), ...(m.outfit ? { outfit: m.outfit } : {}), ...(m.programs ? { programs: m.programs } : {}),
    ...(m.charGen ? { charGen: m.charGen } : {}),
    benefits: m.benefits, lookKey: m.lookKey ?? `${m.name}|${m.upp}|${m.age}`,
    // In the same post their pay never goes down: marines hired for their Melee, before Gun Combat alone counted, keep theirs (the user's, 2 January 2027).
    ...(m.post ? { salary: Math.max(f.salary, m.salary) } : { level: m.level, salary: m.salary }),
    ...(m.dead ? { salary: 0 } : {}),
  };
  // Their wounds, and what those take off the DMs just made afresh.
  return m.wounds ? withWounds(kept, m.wounds, m.wounds.since) : kept;
}

/**
 * The crew with every member dated (joined), or null if all already are. If nobody is dated, the save is from before
 * dates were kept: all get `oldest`, the oldest date the save holds. If some are, the rest came aboard since by a way
 * that didn't date them, and get `today`.
 */
export function datedCrew(crew: readonly CrewMember[], today: string, oldest: string): CrewMember[] | null {
  if (crew.every((m) => m.joined)) return null;
  const when = crew.some((m) => m.joined) ? today : oldest;
  return crew.map((m) => (m.joined ? m : { ...m, joined: when }));
}

/** How long since they came aboard, in Imperial years of 365 days: "2 years 37 days". */
export function aboardText(joined: string, today: string): string {
  const days = Math.max(0, dayOf(today) - dayOf(joined));
  const y = Math.floor(days / 365), d = days % 365;
  return `${plural(y, "year")} ${plural(d, "day")}`;
}

/**
 * People looking for a berth at this port, for one post: Char-Gen NPCs rolled
 * for it, seeded by the port and the day, so the same port on the same day
 * has the same applicants.
 */
export const rollApplicants = (post: string, seed: number, peoples: Peoples | null, count = 4, dm = 0): Promise<CrewMember[]> =>
  rollLeaning(post, findPosition(post), seed, peoples, count, dm);

/**
 * The DM on the hiring level roll (hireLevel) at a port (house rule, the user's picks, 10 December 2026: the books
 * say nothing of how skilled those looking for a berth are): starport A +2, B +1, C 0, D −1, E or X −2; population
 * 9+ +1, 3 or less −1.
 */
export function hireDM(population: number, starport: string): number {
  const byPort = ({ A: 2, B: 1, C: 0, D: -1 } as Record<string, number>)[starport] ?? -2;
  return byPort + (population >= 9 ? 1 : population <= 3 ? -1 : 0);
}

/**
 * The skill level someone looking for a berth is rolled for, at least (Char-Gen keeps rolling until one has it; a
 * few posts' skills can fall short): 2D + the port's DM (hireDM), 2–8 level 1, 9–11 level 2, 12+ level 3. Their pay
 * is the post's salary +50% a level above 1 (Core p181, Char-Gen crewSalary).
 */
export function hireLevel(random: () => number, dm: number): number {
  const roll = twoDice(random) + dm;
  return roll >= 12 ? 3 : roll >= 9 ? 2 : 1;
}

/**
 * How many are looking for a berth for a post at a port each week (house rule, the user's choice, 7 December 2026:
 * more at bigger ports): by the world's population, 2 at the smallest to 8 at a world of ten billion or more; one
 * more at a class A starport, one fewer at D or E; never fewer than one.
 */
export function applicantCount(population: number, starport: string): number {
  const byPop = population <= 3 ? 2 : population <= 5 ? 3 : population <= 7 ? 4 : population === 8 ? 5 : population === 9 ? 6 : 8;
  const byPort = starport === "A" ? 1 : starport === "D" || starport === "E" ? -1 : 0;
  return Math.max(1, byPop + byPort);
}

/**
 * Belters (house rule, the user's choice, 7 December 2026): at a world with a belt in its system, people off the
 * rocks looking for a berth, steered by Char-Gen to the Drifter's scavenger work (asteroid miners and salvage crews,
 * Core p28) and to the mining skills.
 */
export const BELTER: CrewPosition = {
  id: "belter", name: "Belter", salary: 0, source: "house rule", careers: ["drifter/scavenger"],
  skills: [{ skill: "Profession", spec: "belter" }, { skill: "Electronics", spec: "remote ops" }],
  stats: ["DEX", "INT", "EDU"],
};
/**
 * Those looking for a berth at a corsair base (the user's, 24 December 2026; the books say nothing of it): up to three a
 * week for any post, steered by Char-Gen to the Rogue's and the Drifter's work (Core pp28, 40), a kind picked for each.
 */
export const OUTLAWS: readonly CrewPosition[] = [
  { id: "outlaw", name: "Pirate", salary: 0, source: "house rule", careers: ["rogue/pirate"], skills: [{ skill: "Gunner", spec: "turret" }, { skill: "Pilot" }, { skill: "Vacc Suit" }], stats: ["DEX", "INT"] },
  { id: "outlaw", name: "Enforcer", salary: 0, source: "house rule", careers: ["rogue/enforcer"], skills: [{ skill: "Gun Combat" }, { skill: "Melee" }, { skill: "Streetwise" }], stats: ["STR", "DEX", "END"] },
  { id: "outlaw", name: "Thief", salary: 0, source: "house rule", careers: ["rogue/thief"], skills: [{ skill: "Stealth" }, { skill: "Electronics" }, { skill: "Deception" }], stats: ["DEX", "INT"] },
  { id: "outlaw", name: "Drifter", salary: 0, source: "house rule", careers: ["drifter/scavenger", "drifter/wanderer"], skills: [{ skill: "Mechanic" }, { skill: "Pilot", spec: "small craft" }, { skill: "Vacc Suit" }], stats: ["DEX", "END"] },
];
/** How many are looking at a base in a week, and what each is: seeded as a port's applicants are. */
export function outlawsAt(seed: number): CrewPosition[] {
  const random = seededRandom(seed);
  return Array.from({ length: 1 + Math.floor(random() * 3) }, () => OUTLAWS[Math.floor(random() * OUTLAWS.length)]!);
}

/** How many belters there are for each post's list: two at an asteroid-belt world, one where the system has a belt. */
export const beltersAt = (asteroid: boolean, belts: number): number => (asteroid ? 2 : belts > 0 ? 1 : 0);

/** Every skill and speciality that can be asked round for: "Admin", "Engineer (j-drive)". Jack-of-all-Trades is not asked for. */
export const HAND_SKILLS: readonly string[] = SKILLS.filter((s) => !/^jack/i.test(s.name))
  .flatMap((s) => (s.specialities?.length ? s.specialities.map((p) => `${s.name} (${p})`) : [s.name]));

/**
 * Someone with one skill to look for (a hand found asking round): Char-Gen steered to that skill, and to the careers
 * of the posts that call for it; a marine's for Melee and Heavy Weapons, which no post calls for.
 */
export function leanFor(skill: string, spec?: string): CrewPosition {
  const posts = CREW_POSITIONS.filter((p) => p.skills.some((s) => s.skill === skill && (!spec || !s.spec || s.spec === spec)) || (p.id === "marine" && /^(Melee|Heavy Weapons)$/.test(skill)));
  const careers = [...new Set(posts.flatMap((p) => p.careers))], stats = posts.find((p) => p.stats)?.stats;
  return { id: "hand", name: spec ? `${skill} (${spec})` : skill, salary: 0, source: "house rule", careers, skills: [{ skill, ...(spec ? { spec } : {}) }], ...(stats ? { stats } : {}) };
}

/**
 * People rolled with Char-Gen leaning to `lean` (belters, or someone with a skill), each taken on for `post`: their
 * pay and post skill as that post has them. Seeded, as the applicants are.
 */
export async function rollLeaning(post: string, lean: CrewPosition, seed: number, peoples: Peoples | null, count: number, dm = 0): Promise<CrewMember[]> {
  const random = seededRandom(seed);
  const nextSeed = seedsFrom(random);
  const p = findPosition(post);
  const out: CrewMember[] = [];
  for (let i = 0; i < count; i++) {
    // The hiring level roll (hireLevel), as the applicants have it (the user's pick 4a).
    const min = hireLevel(random, dm);
    const m = await rollCrewMember(lean, min, DEFAULT_SETTINGS, speciesFrom(peoples, random), nextSeed);
    out.push(summarise(m.t, p.id, p.name, Math.max(0, crewLevel(m.t, p))));
  }
  return out;
}

/** The week a date falls in, counted from 001-1105: a port's applicants change weekly. */
export function weekOf(date: string): number {
  return Math.floor(dayOf(date) / 7);
}

/**
 * "1910|w1|engineer|s3": a port, a week and a post. "s2" since the applicants' seed was mended (28 November 2026):
 * lists kept from before were the same four people everywhere, so they are rolled again; "s3" since a port's size
 * sets how many there are (applicantCount, 7 December 2026).
 */
export function poolKey(at: string, date: string, post: string): string {
  return `${at}|w${weekOf(date)}|${post}|s3`;
}

/**
 * Who is looking for a berth at a port today, for one post, once the list has been changed by hiring: the one hired
 * gone, the one let go added. Kept for the week; a new week at the port brings a fresh list.
 */
export function readPool(key: string): CrewMember[] | null {
  try {
    const all = JSON.parse(localStorage.getItem(POOL_KEY) ?? "{}") as Record<string, CrewMember[]>;
    return all[key] ?? null;
  } catch {
    return null;
  }
}

export function writePool(key: string, list: CrewMember[]): void {
  try {
    const all = JSON.parse(localStorage.getItem(POOL_KEY) ?? "{}") as Record<string, CrewMember[]>;
    // Only this week's lists are worth keeping.
    const week = key.split("|")[1];
    const kept = Object.fromEntries(Object.entries(all).filter(([k]) => k.split("|")[1] === week));
    localStorage.setItem(POOL_KEY, JSON.stringify({ ...kept, [key]: list }));
  } catch { /* no storage */ }
}

function summarise(t: Traveller, post: string, postName: string, level: number): CrewMember {
  const stats = ["STR", "DEX", "END", "INT", "EDU", "SOC"] as const;
  return {
    post, postName, level,
    name: t.name, species: t.speciesId, gender: t.gender, age: t.age, upp: upp(t),
    salary: crewSalary(findPosition(post), Math.max(1, level)),
    skills: t.skills,
    dm: Object.fromEntries(stats.map((s) => [s, dm(t, s)])) as CrewMember["dm"],
    careers: t.careers.map((c) => `${c.careerId}${c.assignmentId ? ` (${c.assignmentId})` : ""} ${plural(c.terms, "term")}`).join("; "),
    skillText: skillList(t).map((s) => `${s.name} ${s.level}`).join(", "),
    benefits: {
      shipShares: t.shipShares,
      cash: t.cash,
      pension: t.pension,
      tas: t.tasMember,
      possessions: t.possessions.map((p) => p.detail ? `${p.name} (${p.detail})` : p.name),
      ships: t.ships.map((s) => s.note?.startsWith("On detached duty") ? `${s.name} (on loan from the Scout Service)` : s.paidPercent >= 100 ? `${s.name} (owned outright)` : `${s.name} (${s.paidPercent}% of the mortgage paid)`),
    },
    sheet: toText(t),
    history: t.history.filter((h) => h.kind !== "roll").map((h) => ({ age: h.age, text: h.text })),
  };
}

/**
 * A crew member's highest Naval or Scout rank (the mail roll, Core p241), from their Char-Gen sheet ("Navy (Line/
 * Crew), 7 terms, rank O6 Admiral": 6). 0 for anyone who never served in either.
 */
export function serviceRank(m: CrewMember): number {
  let best = 0;
  for (const x of (m.sheet ?? "").matchAll(/\b(Navy|Scout)s?\b[^;\n]*?rank O?(\d+)/gi)) best = Math.max(best, Number(x[2]));
  return best;
}

/**
 * The crew member best at a check, and what makes up their DM (skills.ts bestHand): the skill's level (-3
 * untrained) and the better of the characteristics' DMs. "Fenus Ashham: Persuade 2, SOC +1 (+3)", for the screens.
 * Null with nobody aboard.
 */
export function handFor(crew: readonly CrewMember[], skill: string, stats: Stat[]): { name: string; skill: number; stat: string; statDM: number; dm: number; text: string } | null {
  if (!crew.length) return null;
  const h = bestHand(crew, { skill, stats });
  return { name: h.name, skill: h.level, stat: h.stat ?? "", statDM: h.statDM, dm: h.dm, text: handText(h) };
}

/**
 * Who does a job: of the crew at its posts (or, with nobody there, anyone), the one with the best roll for it,
 * skill plus their characteristic DM. Who sits at which console is for show (and a ship may have several of a
 * kind): it doesn't choose who rolls.
 */
export function bestFor(crew: readonly CrewMember[], posts: readonly string[], skill: string, spec: string | undefined, stat: Stat): CrewMember | undefined {
  return handAt(crew, posts, skill, spec, stat).m;
}

export const PILOTS = ["pilot", "captain-pilot", "pilot-astrogator", "small-craft-pilot"], ENGINEERS = ["engineer", "astrogator-engineer"];

/** Posts with a duty of their own in a fight (Core p164): those holding them stay at it rather than take a gun. */
export const DUTY_POSTS = [...PILOTS, ...ENGINEERS, "captain", "sensor-operator"];

/**
 * Of those equally good at the sensors, whose job it is (lowest first): a sensor operator, then someone with no duty of
 * their own in a fight, then the rest (playtest, 16 December 2026: an engineer as good as the sensor operator was put on
 * the sensors, and couldn't mend the drive).
 */
export const sensorPost = (m: CrewMember): number => {
  const at = rolesOf(m);
  return at.includes("sensor-operator") ? 0 : at.some((p) => DUTY_POSTS.includes(p)) ? 2 : 1;
};

/** The same, as the hand they bring to the check (skills.ts): nobody (DM-3) with nobody aboard. */
export function handAt(crew: readonly CrewMember[], posts: readonly string[], skill: string, spec: string | undefined, stat: Stat): Hand {
  const way = { skill, stats: [stat], ...(spec !== undefined ? { spec } : {}) };
  // Only those at the posts who can act: with them all dead, out cold or refusing duty, anyone else aboard does it.
  const at = crew.filter((m) => rolesOf(m).some((p) => posts.includes(p)) && canAct(m));
  return bestHand(at.length ? at : crew, way);
}

/** " (777777, age 34, now 787777, age 38)": what an updated record changed, for the log; nothing if neither did. */
export const changedText = (was: CrewMember, now: CrewMember): string =>
  (now.upp !== was.upp || now.age !== was.age ? ` (${was.upp}, age ${was.age}, now ${now.upp}, age ${now.age})` : "");
