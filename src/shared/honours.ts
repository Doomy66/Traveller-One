/**
 * Honours from the services (house rule, the user's, 18 December 2026; the books have no table: the Companion p118
 * speaks only of medals and accolades, a priority docking slot, dinner with a navy captain). A contact at a naval or
 * scout base (a regular, missionplay.ts Regular) who has had 10, 20 and 30 jobs done for them raises us a level in the
 * polity of their world, for their service only: the Navy's and the Scouts' are counted apart. So do 20, 40 and 60 jobs
 * for all that service's contacts there together (the user's, 28 December 2026): whichever comes first, and the two
 * between them bring one reward, not two.
 *
 * - Renown, +1 a level, helps us on the polity's police, customs and court rolls: the best of our two services there.
 * - Each contact gives an Admiral's favour at each level (they stack; spent only in that polity): quash a conviction,
 *   call off a search, a boarding or an inspection, lift a Navy bar, wipe the polity's notices, or free a ship held.
 * - At 20 and 30 a medal, +1 SOC to a crew member of the captain's choice (one of each medal to a person; SOC to 15).
 * - Kit fitted free at any yard in the polity, whatever its tech level: military sensors at 10, a countermeasures suite at 20, and at 30 the
 *   Navy's military countermeasures or the Scouts' advanced sensors. Scout training at 30: a level of a skill.
 * - Privileges, while the contact stands: free fuel at the service's bases and priority docking (10), free berthing,
 *   fuel and yard work at the polity's starports (20), and at 30 hero in the news, and the Navy's friendly transponder
 *   and escort, or the Scouts' intelligence.
 * - Jobs from the service's bases in the polity have longer to run: a tenth more as standard, then the Navy's +50%,
 *   +100%, +150%; the Scouts' +50%, +100% and no limit.
 *
 * What was given (favours, kit, medals) stays when a contact is lost (a murder or mass murder conviction in the polity,
 * or a job let down); the privileges and renown fall to the next contact's level.
 */
import { type GameState } from "./game";
import { type Universe, type World } from "./universe";
import { authorityOf, polityName, realmName, samePower } from "./polity";
import { scoutsAtNaval, servesIn } from "./bases";
import { logged, loggedInOrder } from "./shiplog";
import { dayOf } from "./calendar";
import type { Regular } from "./missionplay";
import { SHIP } from "./ship";
import { SENSORS, type SensorGrade } from "@shipdesign/rules/index";

export type Service = "naval" | "scout";
/** What the services fit free (shipstate.ts kitOwed). */
export type Kit = "military sensors" | "countermeasures" | "military countermeasures" | "advanced sensors";

/** A sensor grade's place, worst first (Ship-Design's SENSORS). */
export const sensorRank = (s: SensorGrade): number => Object.keys(SENSORS).indexOf(s);
/** What each kind of kit is in a fit: a sensor grade (a better one carries it too), or a countermeasures suite's DM. */
export const KIT_PART: Readonly<Record<Kit, { grade: SensorGrade } | { cm: 4 | 6 }>> = {
  "military sensors": { grade: "military" }, "advanced sensors": { grade: "advanced" }, countermeasures: { cm: 4 }, "military countermeasures": { cm: 6 },
};
/** Whether a fit carries a kit already: kit isn't fitted, or promised, twice (S1's playtest: military sensors to a ship that had them). */
export const carries = (f: { sensors: SensorGrade; countermeasures: number }, k: Kit): boolean => { const p = KIT_PART[k]; return "grade" in p ? sensorRank(f.sensors) >= sensorRank(p.grade) : f.countermeasures >= p.cm; };

/** The jobs done for one contact that raise a level. */
export const HONOUR_AT = [10, 20, 30] as const;
/** A contact's level for so many jobs done: 0 to 3. */
export const honourOf = (done: number): number => HONOUR_AT.filter((n) => done >= n).length;
/** How many times as many it takes among all a service's contacts in a polity. */
export const TOGETHER = 2;

/** The authority (law.ts) of a regular's world, if the charts have it. */
const authOf = (u: Universe, r: Regular): string | null => { const w = u.byHex.get(r.at); return w ? authorityOf(w).id : null; };

/** Our contacts with a service, by the authority of their worlds. */
function contactsBy(g: GameState, u: Universe, service: Service): Map<string, Regular[]> {
  const out = new Map<string, Regular[]>();
  for (const r of g.ship.regulars ?? []) { const a = servesIn(r) === service ? authOf(u, r) : null; if (a) out.set(a, [...(out.get(a) ?? []), r]); }
  return out;
}
/** The jobs done for some contacts between them. */
const jobsFor = (rs: readonly Regular[]): number => rs.reduce((t, r) => t + r.done, 0);
/** The level some contacts of one service in one polity bring: the best of them, or all of them together. */
const levelOf = (rs: readonly Regular[]): number => Math.max(honourOf(jobsFor(rs) / TOGETHER), ...rs.map((r) => honourOf(r.done)));
/** The jobs done for a service's contacts in a polity: the most for one, and for all of them. */
export function jobsIn(g: GameState, u: Universe, auth: string, service: Service): { most: number; all: number } {
  const rs = contactsBy(g, u, service).get(auth) ?? [];
  return { most: Math.max(0, ...rs.map((r) => r.done)), all: jobsFor(rs) };
}

/**
 * Our level with a service in a polity: what our contacts of that service there bring (levelOf); or, where the polity is part of a power
 * with no one government (polity.ts), our best in the rest of it less one (the user's, 24 December 2026).
 */
export function levelIn(g: GameState, u: Universe, auth: string, service: Service): number {
  return Math.max(0, ...[...contactsBy(g, u, service)].map(([theirs, rs]) => (theirs === auth ? levelOf(rs) : samePower(theirs, auth) ? levelOf(rs) - 1 : 0)));
}
/** Our level in a polity with either service: the best of the two (they don't add). */
export const bestIn = (g: GameState, u: Universe, auth: string): number => Math.max(levelIn(g, u, auth, "naval"), levelIn(g, u, auth, "scout"));
/** The same, at a world. */
export const bestAt = (g: GameState, u: Universe, w: World): number => bestIn(g, u, authorityOf(w).id);
/** A service's level at a world's polity. */
export const levelAt = (g: GameState, u: Universe, w: World, service: Service): number => levelIn(g, u, authorityOf(w).id, service);

/** Renown at a world: the DM in our favour on its police, customs and court rolls (+1 a level). */
export const renownAt = (g: GameState, u: Universe | null | undefined, w: World): number => (u ? bestAt(g, u, w) : 0);

/** The services at a base: its own, and the Scouts at a naval base where the power has no scout bases, or where a scout we work for is found. */
export const servicesAt = (g: GameState, u: Universe, w: World, base: Service): Service[] =>
  base === "naval" && (scoutsAtNaval(u, w) || (g.ship.regulars ?? []).some((r) => r.at === w.at && r.station === "naval" && servesIn(r) === "scout")) ? ["naval", "scout"] : [base];
/** Which service at a base honours us, its own first; null if none does. */
export const vouchedBy = (g: GameState, u: Universe, w: World, base: Service): Service | null => servicesAt(g, u, w, base).find((s) => levelAt(g, u, w, s) >= 1) ?? null;

/** The privileges, each while our contacts stand (none is kept once its level is lost). */
export const freeFuelAtBase = (g: GameState, u: Universe, w: World, kind: Service): boolean => baseOpenTo(g, u, w, kind) || bestAt(g, u, w) >= 2;
export const baseOpenTo = (g: GameState, u: Universe, w: World, kind: Service): boolean => vouchedBy(g, u, w, kind) !== null;
export const priorityDocking = (g: GameState, u: Universe, w: World): boolean => bestAt(g, u, w) >= 1;
export const freeBerthing = (g: GameState, u: Universe, w: World): boolean => bestAt(g, u, w) >= 2;
export const freeYard = (g: GameState, u: Universe, w: World): boolean => bestAt(g, u, w) >= 2;
export const heroAt = (g: GameState, u: Universe, w: World): boolean => bestAt(g, u, w) >= 3;
export const friendlyTransponder = (g: GameState, u: Universe, w: World): boolean => levelAt(g, u, w, "naval") >= 3;
/** The Scouts' intelligence: from a hero's contact, on the whole of their power, or a clan's would be on one world. */
export const scoutIntelIn = (g: GameState, u: Universe, auth: string): boolean =>
  [...contactsBy(g, u, "scout")].some(([theirs, rs]) => levelOf(rs) >= 3 && samePower(theirs, auth));

/**
 * How much longer a job from a service's base in a polity has to run: Infinity is no limit. A tenth more from the first,
 * with no honours yet (the user's, 23 December 2026: something to say for a base, which has no market).
 */
const TIME: Readonly<Record<Service, readonly number[]>> = { naval: [1.1, 1.5, 2, 2.5], scout: [1.1, 1.5, 2, Infinity] };
export const jobTime = (g: GameState, u: Universe, auth: string, service: Service): number => TIME[service][levelIn(g, u, auth, service)]!;

/** Admiral's favours held in a polity. */
export const favoursIn = (g: GameState, auth: string): number => g.ship.favours?.[auth] ?? 0;
/** One favour spent there, and the log says what for ("the case dropped"). The game unchanged if none is held. */
export function spendFavour(g: GameState, auth: string, what: string): GameState {
  const left = favoursIn(g, auth) - 1;
  if (left < 0) return g;
  const { [auth]: _gone, ...rest } = g.ship.favours ?? {};
  const favours = left ? { ...rest, [auth]: left } : rest;
  return { ...g, ship: { ...g.ship, favours, log: logged(g, `An Admiral's favour called in: ${what}. ${left ? `${left} left` : "None left"} in this polity.`) } };
}

/** The adjective a medal takes: the great powers' own, else the polity's name. */
const ADJ: Readonly<Record<string, string>> = { Im: "Imperial", Sw: "Sword Worlds", Da: "Darrian", Zh: "Zhodani" };
/** A medal's name: "the Imperial Navy Star" at 20, "the Imperial Starburst" at 30, the Scouts' their own. */
export function medalName(auth: string, name: string, service: Service, level: number): string {
  const adj = ADJ[auth] ?? name.replace(/^the /, "").replace(/^clan of (.*)$/, "$1 clan");
  return `the ${adj} ${service === "naval" ? (level >= 3 ? "Starburst" : "Navy Star") : level >= 3 ? "Scout Starburst" : "Scout Service Star"}`;
}

/** The kit a service fits at each level (index 1 to 3). */
const KIT: Readonly<Record<Service, readonly (Kit | null)[]>> = {
  naval: [null, "military sensors", "countermeasures", "military countermeasures"],
  scout: [null, "military sensors", "countermeasures", "advanced sensors"],
};
const SERVICE_NAME: Readonly<Record<Service, string>> = { naval: "the Navy", scout: "the Scouts" };
const TITLE = ["", "a friend of", "honoured by", "a hero to"];

/**
 * Our levels as they stand, kept to see a fall: a contact who dropped us takes their level with them (the user's), and
 * nothing said so (playtest, 18 December 2026). A line for each level lost. Null if nothing changed.
 */
export function levelsNow(g: GameState, u: Universe): GameState | null {
  const was = g.ship.levels ?? {}, now: Record<string, number> = {};
  const theirs = (g.ship.regulars ?? []).flatMap((r) => { const s = servesIn(r), a = authOf(u, r); return s && a ? [`${a}|${s}`] : []; });
  // Those we had a level with too: what is left there may be the rest of its power's.
  for (const k of new Set([...Object.keys(was), ...theirs])) {
    const [a, s] = k.split("|") as [string, Service], n = levelIn(g, u, a, s);
    if (n) now[k] = n;
  }
  const keys = new Set([...Object.keys(was), ...Object.keys(now)]);
  if ([...keys].every((k) => was[k] === now[k])) return null;
  const lines = Object.entries(was).filter(([k, n]) => (now[k] ?? 0) < n).map(([k, n]) => {
    const [a, s] = k.split("|") as [string, Service], left = now[k] ?? 0, who = `${SERVICE_NAME[s]} in ${polityName(a, u)}`;
    return left ? `A contact lost: we are only ${TITLE[left]} ${who} now, and what came with the higher level is gone.` : `A contact lost: we are no longer ${TITLE[n]} ${who}, and what came with it is gone.`;
  });
  return { ...g, ship: { ...g.ship, levels: now, ...(lines.length ? { log: loggedInOrder(g, ...lines) } : {}) } };
}

/**
 * Levels newly reached by any naval or scout contact (a job done, or a save from before honours loaded): for each, a
 * favour, the kit owed, a medal and the Scouts' training owed, and the log. Each contact is honoured once a level
 * (Regular.honoured); a level all of a service's contacts there reach together is put down to one of them, so that it
 * and the first of them to reach it alone bring one reward between them. Null if nothing is new.
 */
export function honoursDue(g: GameState, u: Universe): GameState | null {
  type Due = { r: Regular; level: number; auth: string; service: Service; /** Whose jobs reached it, or none: all of theirs together. */ by?: Regular };
  const due: Due[] = [], given = new Map((g.ship.regulars ?? []).map((r) => [r, r.honoured ?? 0]));
  for (const service of ["naval", "scout"] as const) for (const [auth, rs] of contactsBy(g, u, service)) for (let level = 1; level <= HONOUR_AT.length; level++) {
    const alone = rs.filter((r) => honourOf(r.done) >= level), wanted = Math.max(alone.length, levelOf(rs) >= level ? 1 : 0);
    for (let n = rs.filter((r) => given.get(r)! >= level).length; n < wanted; n++) {
      const next = rs.filter((r) => given.get(r) === level - 1).sort((x, y) => y.done - x.done)[0];
      if (!next) break;
      const by = alone.includes(next) ? next : alone.find((r) => given.get(r)! < level);
      given.set(next, level); due.push({ r: next, level, auth, service, ...(by ? { by } : {}) });
    }
  }
  if (!due.length) return null;
  const favours = { ...g.ship.favours }, kitGiven = [...(g.ship.kitGiven ?? g.ship.kitOwed?.map((k) => k.what) ?? [])], kitOwed = [...(g.ship.kitOwed ?? [])], medalsOwed = [...(g.ship.medalsOwed ?? [])], trainingOwed = [...(g.ship.trainingOwed ?? [])];
  const lines: string[] = [];
  for (const { r, level, auth, service, by } of due) {
    const name = authorityOf(u.byHex.get(r.at)!).name, from = (by ?? r).who;
    favours[auth] = (favours[auth] ?? 0) + 1;
    const gifts = ["an Admiral's favour"], kit = KIT[service][level];
    if (kit && !kitGiven.includes(kit) && !carries({ sensors: SHIP.sensors as SensorGrade, countermeasures: SHIP.countermeasures }, kit)) { kitGiven.push(kit); kitOwed.push({ what: kit, auth, from }); gifts.push(`${kit} fitted free at a yard in ${realmName(auth, u)}`); }
    if (level >= 2) { medalsOwed.push({ auth, name, service, level, from, date: g.date }); gifts.push(medalName(auth, name, service, level)); }
    if (service === "scout" && level === 3) { trainingOwed.push({ auth, name, from }); gifts.push("Scout training for one of the crew"); }
    const jobs = HONOUR_AT[level - 1]!;
    lines.push(`${by ? `${jobs} jobs done for ${by.who} at ${by.where}` : `${jobs * TOGETHER} jobs done for our contacts with ${SERVICE_NAME[service]} in ${name}`}: we are ${TITLE[level]} ${SERVICE_NAME[service]} in ${name}. Given ${gifts.join(", ")}.`);
  }
  const regulars = (g.ship.regulars ?? []).map((r) => (given.get(r) !== (r.honoured ?? 0) ? { ...r, honoured: given.get(r)! } : r));
  return { ...g, ship: { ...g.ship, regulars, favours, kitGiven, kitOwed, medalsOwed, trainingOwed, log: loggedInOrder(g, ...lines) } };
}

/**
 * A murder or mass murder conviction in a polity (the user's): our top naval or scout contact there is lost, and our
 * level falls to the next. What they gave is kept. Their jobs still count with the Navy (marque.ts navalMissions).
 */
export function loseTopContact(g: GameState, u: Universe, auth: string): { g: GameState; line: string } | null {
  const top = (g.ship.regulars ?? []).filter((r) => servesIn(r) && authOf(u, r) === auth).sort((a, b) => b.done - a.done)[0];
  if (!top) return null;
  const regulars = (g.ship.regulars ?? []).filter((r) => r !== top);
  const navyServed = servesIn(top) === "naval" ? { ...g.ship.navyServed, [auth]: (g.ship.navyServed?.[auth] ?? 0) + top.done } : g.ship.navyServed;
  const line = `${top.who} at ${top.where} will have nothing more to do with us after the conviction.`;
  return { g: { ...g, ship: { ...g.ship, regulars, ...(navyServed ? { navyServed } : {}), log: logged(g, line) } }, line };
}

/** Whether a year has passed since the Navy's escort was last given in a polity (navyEscortUsed). */
export const escortDue = (g: GameState, auth: string): boolean => { const last = g.ship.navyEscortUsed?.[auth]; return !last || dayOf(g.date) - dayOf(last) >= 365; };
