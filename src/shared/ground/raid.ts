/**
 * A raid on a corsair base (the user's, 25 December 2026): we come down on its landing field and go in on foot, by the
 * book's rules (fight.ts), on the ground baseground.ts makes of it. If they think us a customer like any other we can slip off
 * the ship unnoticed (quiet.ts); if they know us for an enemy they are ready. Won by taking the power plant or beating them
 * all. The raid is kept in the game (`ship.raid`), so it is saved half way; what it came to is given back here.
 */
import { baseHostile, comingText, rouseBase, rouseFrom } from "../basedefence";
import { booked } from "../books";
import { withPatron } from "../byid";
import { addDays, dayOf } from "../calendar";
import { atCorsairField, baseEmpty, type FoundBase } from "../corsair";
import { corsairsHear } from "../corsairstanding";
import { rollApplicants, type CrewMember } from "../crew";
import { casualties } from "../fights";
import type { GameState } from "../game";
import { passTime, setPaused } from "../gameclock";
import type { Hit, Phys } from "../injury";
import { handedOver, running, takeCaptives } from "../missionplay";
import type { Peoples } from "../peoples";
import { spanD } from "../rules";
import { dice, hashByChar, rng } from "../seeded";
import { SHIP } from "../ship";
import { withHud } from "../hudlines";
import { logDate, loggedInOrder } from "../shiplog";
import { addTask } from "../tasks";
import { andList, cr, plural } from "../text";
import { fillHold } from "../trade/market";
import { GOODS, randomCargo } from "../trade/tables";
import { planetDetail } from "@planethex/gen/detail";
import { parseUwp } from "@planethex/planet";
import type { World } from "../universe";
import { baseGround, type BaseGround } from "./baseground";
import { anyBack, radioChecks, roused, seenBy, spent, unseen, untouched } from "./quiet";
import { HOLD, look, opened, ourOwn, setDown, type Aim, type Fight, type Fighter, type Ground } from "./fight";
import { armouryTons, issue } from "./locker";
import { armourOf, weaponOf, type Kit } from "./kit";
import { costOf, fighterOf } from "./people";
import { canGo, enemyOf, FOES, levelIn, noBetter, suited, theirKit, type FoeKind } from "./practice";
import { armedAs, gradeNear, HELD, type Grade } from "../sitejobs";
import { jobLevel } from "./strength";
import { nameSaid, wentWell } from "./company";
import { scanFor } from "./shipscan";
import { posts } from "./sight";
import { added, counted, listed } from "./things";

/** A raid under way: on which base, what its ground is made from, the fight, what each of ours had lost when it began, and whether they were ready for us. `job`: a job's (siteraid.ts), by its patron, and not on a base of theirs. */
export interface Raid { job?: string; at: string; body: string; name: string; seed: string; tons: number; gravity: number; airless: boolean; /** Nothing grows there (siteraid.ts): not on a raid from before ruins had plans of their own. */ barren?: boolean; /** Nor this, from before other places had (places.ts varied). */ varied?: true | 2; s: Fight; before: Record<string, Record<Phys, number>>; ready: boolean; /** Hours we waited for them, holding a place. */ waited?: number }

/** Surface gravity by Size (Core p249), for a raid on a world whose own isn't known, and the Atmospheres nobody can breathe without a sealed suit (Core p250). */
const GRAVITY = [0, 0.06, 0.15, 0.25, 0.35, 0.45, 0.7, 0.9, 1, 1.25, 1.4], AIRLESS = new Set([0, 1, 10, 11, 12, 15]);
/** The Tech Level of what corsairs carry. */
const THEIR_TL = 12;
/** Weeks before those lost in a raid are made up, and before a base we have taken is lived in again: 2D+6 (house rule 26). */
const MADE_UP_DAYS = 56, EMPTY_DICE = 2, EMPTY_PLUS = 6;
/** How many a base lost to us lately, and has not made up. */
const thinned = (g: GameState, c: FoundBase): number => (c.thin && dayOf(g.date) - dayOf(c.thin.date) < MADE_UP_DAYS ? c.thin.n : 0);

/** The base whose field we are down on, if it can be raided now. */
export function raidable(g: GameState): FoundBase | null {
  if (!atCorsairField(g) || g.ship.raid || g.ship.combat || baseEmpty(g, g.at)) return null;
  return (g.ship.corsairs ?? []).find((c) => c.at === g.at && c.body === g.ship.loc.body) ?? null;
}

/** How a raid on it would be: how many there may be, whether they know us for an enemy, and the ground. `uwp`, its world's or moon's. */
export interface Prospect { base: FoundBase; grade: Grade; foe: FoeKind; skill: number; n: number; ready: boolean; air: string; gravity: number; airless: boolean }
/** The gravity and the air of a world, by its profile. */
export const BREATHABLE = "Air to breathe.";
/** The air by its Atmosphere code, and what it takes to breathe it (Core p250). The masks are cheap, and taken as aboard. */
const airOf = (code: number): string => (AIRLESS.has(code) ? "Nothing to breathe out of doors: everyone who goes needs a sealed suit."
  : code === 2 ? "Very thin, tainted air: they wear respirators and filters out of doors." : code === 3 ? "Very thin air: they wear respirators out of doors."
  : code === 4 || code === 7 || code === 9 ? "Tainted air: they wear filter masks out of doors." : BREATHABLE);
/** `seed`, the world's or moon's own: its gravity is then what the Planet map says. */
export function outThere(uwp: string, seed?: string): { air: string; gravity: number; airless: boolean; /** Nothing grows: no air, or no water. */ barren: boolean } { const p = parseUwp(uwp), airless = AIRLESS.has(p?.atmosphere ?? 6); return { air: airOf(p?.atmosphere ?? 6), gravity: (seed && p ? planetDetail(seed, uwp).gravityG : null) ?? GRAVITY[Math.min(10, p?.size ?? 5)]!, airless, barren: airless || !(p?.hydrographics ?? 0) }; }
export function prospect(g: GameState, base: FoundBase, uwp: string, crew: readonly CrewMember[]): Prospect {
  // As strong as we are when we first go for it, near enough, as a job on foot is (the user's, 27 December 2026).
  const d = dice(base.seed, "garrison", base.back ?? ""), near = gradeNear(d, jobLevel(g, crew)), grade = base.grade ?? near, { n, skill } = HELD[grade]!(d), job = running(g).find((x) => x.mission.anti?.base === base.at);
  // Fewer for each of their ships we have beaten, on a job against them or when they came out for us; and for those lost to us already.
  const beaten = Math.max(job?.mission.goals?.find((x) => x.id === "ships")?.have ?? 0, g.ship.baseRoused?.beaten ?? 0), thin = thinned(g, base);
  return { base, grade, foe: armedAs(grade, "pirates"), skill, n: Math.max(Math.min(3, n), n - 2 * beaten - thin), ready: baseHostile(g, g.at), ...outThere(uwp, base.seed) };
}

/** Those of ours who can go, and what each has; out where there is no air, only those with a sealed suit. Somebody stays with the ship. */
export function raiders(g: GameState, crew: readonly CrewMember[], names: readonly string[] | null, airless: boolean, aboard = false): { fit: CrewMember[]; going: CrewMember[]; kits: Map<CrewMember, Kit>; why: string | null } {
  const fit = canGo(crew), want = names ? fit.filter((m) => names.includes(m.name)) : fit, had = issue(g.ship.locker, crew, SHIP.tl, armouryTons(), want, airless, aboard).of, kits = new Map(want.map((m) => [m, had.get(m)!.kit]));
  const bare = airless ? want.filter((m) => !armourOf(kits.get(m)!.armour)?.sealed) : [];
  return { fit, going: want, kits, why: !want.length ? "Nobody is going" : want.length >= crew.filter((m) => !m.dead && !m.away).length ? "Somebody has to stay with the ship" : bare.length ? `No air out there, and no sealed suit for ${andList(bare.map((m) => m.name))}` : null };
}

type Where = Pick<Raid, "name" | "seed" | "gravity" | "airless" | "tons" | "varied">;
const groundOf = (r: Where): BaseGround => baseGround(`the corsair base on ${r.name}`, r.seed, { ...r, asBefore: !r.varied });
let made: { key: string; b: BaseGround } | null = null;
/** The ground of a raid, made once. */
export function raidGround(r: Where): BaseGround {
  const key = `${r.seed}|${r.gravity}|${r.airless}|${r.tons}|${r.varied}`;
  if (made?.key !== key) made = { key, b: groundOf(r) };
  return made.b;
}

/** How many of those who hold a place are on post in the room that loses it, of so many (house rule 56; the user's, 27 December 2026: a room left empty lost a station to one woman). */
export const onPost = (n: number): number => (n >= 8 ? 2 : 1);
/** Rounds one roused takes to be up and about (house rule): from their bunk, or only without their armour to hand. */
export const upIn = (random: () => number, asleep: boolean): number => (asleep ? 2 + Math.floor(random() * 6) + Math.floor(random() * 6) : 1 + Math.floor(random() * 6));

/** Both sides set down: ours at the foot of the ramp; theirs at their posts if they are ready for us, else two or three on watch and the rest about the place or asleep. */
export async function raidFight(b: BaseGround, { foe = "pirates", skill = 1, ...o }: { foe?: FoeKind; skill?: number; grade?: Grade; n: number; ready: boolean; airless: boolean; seed: number; ours: readonly CrewMember[]; kits: readonly Kit[]; peoples?: Peoples | null }): Promise<Ground> {
  const { field } = b, random = rng("raid", o.seed), rolled = await rollApplicants("marine", o.seed, o.peoples ?? null, o.n), { near, somewhere } = posts(field, random), inside = (room: number) => (j: number) => field.squares[j]!.room === room;
  const starts = near(b.ramp, o.ours.length), aims: Record<string, Aim> = {}, fighters: Fighter[] = o.ours.map((m, i) => fighterOf(m, 0, starts[i]!, o.kits[i]!, `us${i}`));
  for (const f of fighters) aims[f.id] = { kind: "take", room: b.power };
  const out = (x: number, y: number) => near(b.spot(x, y) >= 0 && !field.squares[b.spot(x, y)]!.thing?.solid ? b.spot(x, y) : b.ramp, 1, (j) => b.outside.has(field.squares[j]!.room))[0]!;
  const onWatch = Math.max(2, Math.min(3, Math.round(o.n / 4))), watch: Record<string, { beat: number[]; to: number }> = {}, asleep: string[] = [], duty: string[] = [];
  const stores = b.stores[0]!;
  rolled.slice(0, o.n).forEach((m, i) => {
    const id = `them${i}`, kit = theirKit(foe, i, THEIR_TL), leads = i === o.n - 1, level = levelIn(skill, i, leads), sentry = i < onWatch, name = leads ? "Their leader" : `Corsair ${i + 1}`;
    let at: number | undefined, beat: number[] = [], bare = false, aim: Aim = { kind: "hunt" };
    if (sentry) {
      // Two outdoors: one before the block's door, one walking the field. The third by the way in to the hall.
      if (i === 0) { at = out(18, 20); beat = [at, out(12, 21)]; } else if (i === 1) { at = out(28, 30); beat = [at, out(28, 40), out(6, 40), out(6, 30)]; } else { at = near(b.shaft, 1, inside(b.hall))[0]!; aim = { kind: "hold", room: b.hall }; }
    } else if (i < onWatch + onPost(o.n)) {
      at = somewhere(b.power); aim = { kind: "hold", room: b.power, post: true };
    } else if (o.ready) {
      const k = i % 3;
      at = somewhere(k === 0 ? b.power : k === 1 ? b.hall : b.block); aim = { kind: "hold", room: field.squares[at ?? b.ramp]!.room };
    } else {
      // Off watch: half up and about, half asleep; their armour hung up, their weapons not on them.
      const sleeps = (i - onWatch) % 2 === 1, where = sleeps ? b.quarters[leads ? 0 : i % b.quarters.length]! : [b.hall, stores, b.hall, b.armoury][Math.floor(random() * 4)]!;
      at = somewhere(where) ?? somewhere(b.hall); bare = true; aim = i % 3 === 0 ? { kind: "take", room: b.power } : { kind: "hunt" };
      if (sleeps) asleep.push(id);
    }
    if (at === undefined) return;
    const { armour: _off, ...light } = kit, f = enemyOf(noBetter(m, level), { id, name, at, kit: sentry && i < 2 ? suited(kit, o.airless) : bare ? light : kit, level, leads });
    if (bare) { f.hand = -1; f.busy = upIn(random, asleep.includes(id)); }
    if (sentry) watch[id] = { beat, to: 1 };
    fighters.push(f); aims[id] = aim;
    if (sentry || aim.post) duty.push(id);
  });
  const g = setDown(field, fighters, o.seed, { aims, morale: [null, { mrl: Math.max(FOES.pirates.mrl + 1, FOES[foe].mrl), leader: `them${o.n - 1}`, tested: 0 }], exits: [b.ramp, null], goal: { team: 0, room: b.power, hold: HOLD } });
  g.s.fallBack = true;
  if (o.ready) opened(g); else { g.s.quiet = { tick: 0, watch, asleep, tried: {}, radio: true, ...radioChecks(o.grade, duty, o.seed) }; look(g, [0]); }
  return g;
}

/** Begin it, with these of ours. The game's clock stops for it. */
export async function beginRaid(g: GameState, crew: readonly CrewMember[], p: Prospect, names: readonly string[], peoples: Peoples | null): Promise<GameState | string> {
  if (!raidable(g)) return "There is nothing here to raid.";
  const { going, kits, why } = raiders(g, crew, names, p.airless);
  if (why) return `${why}.`;
  const r = { at: g.at, body: p.base.body, name: p.base.name, seed: p.base.seed, tons: SHIP.tons, gravity: p.gravity, airless: p.airless, varied: 2 as const, ready: p.ready };
  const ground = await raidFight(raidGround(r), { foe: p.foe, skill: p.skill, grade: p.grade, n: p.n, ready: p.ready, airless: p.airless, seed: hashByChar(`${p.base.seed}|raid|${g.date}|${g.hour.toFixed(3)}`), ours: going, kits: going.map((m) => kits.get(m)!), peoples });
  scanFor(ground, g, crew, going, "Adjacent", ground.s.dice);
  const raid: Raid = { ...r, s: ground.s, before: hurtsBefore(ground.s) };
  // They stay as strong as we found them, whatever we hire or buy before we come back.
  const corsairs = (g.ship.corsairs ?? []).map((c) => (c.at === p.base.at ? { ...c, grade: p.grade } : c));
  return setPaused({ ...g, ship: { ...g.ship, corsairs, raid } }, true);
}

/**
 * A raid made ready (beginRaid, siteraid.ts beginSite) put into the game as it is now, which may have moved on while it was made: the
 * raid itself; how strong the place was found to be, which is kept; and the time spent waiting for whoever is coming.
 */
export function begun(now: GameState, ready: GameState): GameState {
  const raid = ready.ship.raid!, g = passTime(now, raid.waited ?? 0), { ruins, corsairs } = ready.ship;
  return setPaused({ ...g, ship: { ...g.ship, ...(ruins ? { ruins } : {}), ...(corsairs ? { corsairs } : {}), raid } }, true);
}

/** The raid under way, on its ground; null if there is none. A raid whose ground has changed since it was saved is not one. */
export function raidUnderWay(g: GameState): { raid: Raid; b: BaseGround; ground: Ground } | null {
  const raid = g.ship.raid;
  if (!raid || raid.job) return null;
  const b = raidGround(raid);
  return raid.s.fighters.every((f) => f.at < b.field.squares.length) ? { raid, b, ground: { field: b.field, s: raid.s } } : null;
}

/** The game with the raid as it now stands on the screen, to save it; the base's ships called for once the alarm is given. */
export function raidNow(g: GameState, s: Fight, w: World): GameState {
  if (!g.ship.raid) return g;
  const next = { ...g, ship: { ...g.ship, raid: { ...g.ship.raid, s } } };
  return next.ship.raid!.job || !roused(s) ? next : rouseBase(next, w);
}

/** What the pick of what they have taken is worth, Cr, for each of 2D, by how strongly the place is held (the user's, 27 December 2026: a base paid a sixth of what a naval job of the same sort did). */
const PICKINGS: readonly number[] = [50_000, 100_000, 200_000, 300_000];
/** Goods a corsair takes a ship for: dear by the ton, and no trouble to sell. */
const DEAR = GOODS.filter((x) => x.base >= 50_000 && x.base <= 250_000 && !/^Illegal/.test(x.name));
/** What lies in the stores, their cash and what is in the armoury's racks, and whom they hold: the base's own, until it is taken. */
export function plunderOf(base: FoundBase): { cargo: { d66: number; name: string; tons: number }[]; cash: number; racks: string[]; held: number } {
  const d = dice(base.seed, "plunder", base.back ?? ""), r = rng(base.seed, "stores", base.back ?? ""), arms = FOES.pirates.arms.map((x) => x[0]!);
  const best = dice(base.seed, "pickings", base.back ?? ""), dear = DEAR[Math.floor(rng(base.seed, "dear", base.back ?? "")() * DEAR.length)]!, tons = Math.max(1, Math.round((best.roll(2) * PICKINGS[base.grade ?? 1]!) / dear.base));
  const common = randomCargo(d.roll(2) * 2, GOODS, 1 + Math.ceil(d.d6() / 2), r), had = common.find((x) => x.d66 === dear.d66);
  if (had) had.tons += tons;
  return { cargo: had ? common : [{ d66: dear.d66, name: dear.name, tons }, ...common], cash: d.roll(2) * 10_000, racks: Array.from({ length: d.roll(2) }, (_, i) => arms[i % arms.length]!), held: d.d6() <= 2 ? d.d6() : 0 };
}

/** What each of those they held is worth to whoever wants them back, Cr: as a captive brought in is to a patron. */
const RANSOM = 5_000;

/** What each of ours had lost before it. */
export const hurtsBefore = (s: Fight): Raid["before"] => Object.fromEntries(ourOwn(s).map((f) => [f.id, { ...f.hurt }]));
/** What it cost us: wounds; and, unless the place is ours, or nobody of theirs is left standing in it either, those who didn't get back are lost. `where`: "the corsair base". */
export function whatItCost(g: GameState, crew: readonly CrewMember[], raid: Raid, ours: boolean, where: string, what = "in the raid on"): { g: GameState; crew: CrewMember[]; lost: number } {
  const mine = ourOwn(raid.s), lost = new Set(ours ? [] : mine.filter((f) => f.down !== "gone").map((f) => f.name));
  const hits = mine.filter((f) => !lost.has(f.name)).flatMap((f): Hit[] => { const h = costOf(f, raid.before[f.id]!); return h ? [h] : []; });
  return { ...casualties(g, [...crew], { lost, hits, lostHow: `${what} ${where}`, how: what.replace(/ (on|of)$/, "") }), lost: lost.size };
}
/** How many points of damage to its owner put one on the 2D a suit of armour, or a weapon, needs to have come through it: the suit is what was hit (house rule 67). */
const WRECKED = { armour: 2, weapon: 4 } as const;
/** Whether a thing of somebody's that a fight can ruin has come through it: rolled for each once it is over, and the same however often it is asked. A stun does it no harm, nor one quiet attack that puts them down. */
function sound(s: Fight, f: Fighter, id: string, n: number): boolean {
  const hurt = f.neat ? 0 : f.took ?? f.hurt.STR + f.hurt.DEX + f.hurt.END;
  return !hurt || dice(s.dice, "salvage", f.id, id, n).roll(2) >= Math.ceil(hurt / WRECKED[armourOf(id) ? "armour" : "weapon"]);
}
/** The weapons and armour of theirs, left to whoever holds the place: those fit to use, and those too badly damaged. */
export function leftBehind(s: Fight): { whole: string[]; ruined: string[] } {
  const whole: string[] = [...(s.dropped ?? [])], ruined: string[] = [], ours = (id: string) => weaponOf(id).id === id || armourOf(id);
  for (const f of s.fighters) {
    if (f.breed || (f.down === "gone" && f.team === 1)) continue;
    const had = f.kit.arms.filter((c) => (c.of ?? f.team) === 1).map((c) => c.weapon), theirs = f.team === 1;
    [...had, ...(theirs && f.kit.armour ? [f.kit.armour] : [])].forEach((id, n) => (theirs && !sound(s, f, id, n) ? ruined : whole).push(id));
  }
  return { whole: whole.filter(ours), ruined: ruined.filter(ours) };
}
/** What was too badly damaged to be worth taking, said; or nothing. */
export const ruinedText = (ruined: readonly string[]): string => (ruined.length ? `Too badly damaged to use: ${listed(counted(ruined))}.` : "");

/** Whether nothing came of a raid on a base (a job's: siteraid.ts siteCameToNothing): nobody the wiser, and nobody of ours got as far as anything worth taking, that we haven't had already. */
export function cameToNothing(g: GameState, raid: Raid): boolean {
  if (!untouched(raid.s)) return false;
  return !lootSeen(g, raid);
}
/** Whether one of ours has got to the leader's cash or the racks of arms, still there to take. */
export function lootSeen(g: GameState, raid: Raid): boolean {
  const b = raidGround(raid), had = (g.ship.corsairs ?? []).find((c) => c.at === raid.at)?.taken, been = (room: number) => raid.s.been[0][room] !== undefined;
  return (been(b.quarters[0]!) && !had?.cash) || (been(b.armoury) && !had?.racks);
}

/** It is over, or we have slipped back aboard: wounds and losses, what we carried off, and the base left empty if it is ours. */
export function raidOver(g0: GameState, crew0: readonly CrewMember[], w: World): { g: GameState; crew: CrewMember[] } {
  const on = raidUnderWay(g0), { raid, ...ship } = g0.ship, bare: GameState = { ...g0, ship: { ...ship, loc: raid ? marked(ship.loc) : ship.loc } };
  if (!raid || !on || cameToNothing(g0, raid)) return { g: setPaused({ ...g0, ship }, false), crew: [...crew0] };
  const { b } = on, s = raid.s, won = s.over === 0, away = unseen(s), theirs = s.fighters.filter((f) => f.team === 1), base = (bare.ship.corsairs ?? []).find((c) => c.at === raid.at)!, lines: string[] = [];
  let g = setPaused(bare, false);
  g = passTime(g, spent(s) / 600);
  // Unseen, but with some of theirs down: they are missed soon enough. And whoever saw us tells the rest once we are gone.
  if (roused(s) || seenBy(s) || theirs.some((f) => f.down)) g = rouseFrom(g, w, raid.body);
  // Theirs: the dead, and those in our hands; when the base is taken the rest give up.
  const dead = theirs.filter((f) => f.down === "dead").length, held = won ? theirs.length - dead : 0;
  lines.push(won ? `The corsair base on ${raid.name} is taken: ${plural(dead, "corsair")} dead, ${held} taken.` : `The raid on the corsair base on ${raid.name} is over, and the base is still theirs.`);
  g = { ...g, ship: { ...g.ship, log: loggedInOrder(g, ...lines) } };
  const after = whatItCost(g, crew0, raid, won || away || s.over === "nobody", "the corsair base");
  // Never seen, and nobody of ours left there: they can't say who it was (house rule 26).
  const named = won || seenBy(s) || after.lost > 0;
  g = named ? corsairsHear(after.g, "raid") : after.g;
  if (named && dead && g.ship.baseRoused) g = { ...g, ship: { ...g.ship, baseRoused: { ...g.ship.baseRoused, blood: true } } };
  const said: string[] = [], p = plunderOf(base), prizes: string[] = [], had = base.taken ?? {};
  // Only with somebody back to carry it, and only once: it isn't made up until others move in.
  const home = away || anyBack(s), reached = (room: number) => home && s.been[0][room] !== undefined;
  // Cash from the leader's quarters and arms from the racks go with whoever got as far; the stores take time, and the base.
  const cash = !had.cash && (won || reached(b.quarters[0]!)) ? p.cash : 0, racks = !had.racks && (won || reached(b.armoury)) ? p.racks : [], left = won ? leftBehind(s) : { whole: [], ruined: [] }, arms = [...racks, ...left.whole];
  if (cash) prizes.push(`${cr(cash)} in cash`);
  if (arms.length) prizes.push(`arms for the locker (${listed(counted(arms))})`);
  g = { ...g, ship: { ...g.ship, credits: g.ship.credits + cash, books: booked(g.ship, "plunder", cash), ...(arms.length ? { locker: added(g.ship.locker, counted(arms)) } : {}) } };
  let bonus = 0;
  if (won) {
    const load = fillHold(g, p.cargo, (l, tons) => ({ kind: "goods", d66: l.d66, name: l.name, tons, paid: 0, from: g.at, bought: logDate(g), stolen: true }));
    if (load.took.length) prizes.push(`${andList(load.took)} from the stores`);
    g = { ...g, ship: { ...g.ship, hold: load.hold } };
    if (load.rest.length) said.push(`Our hold had no room for the other ${load.rest.reduce((t, x) => t + x.tons, 0)} t in the stores.`);
    if (load.took.length) g = addTask(g, { kind: "transfer", label: "Loading what was in their stores", hours: spanD(1), hud: true, loot: load.loaded });
    // A job here wants captives first; the rest are handed over for the bounty, as a pirate ship's crew is.
    const took = takeCaptives(g, after.crew, held, s.dice), rest = held - took.taken, paid = handedOver(took.g, rest, raid.seed + g.date), { bounty } = paid;
    g = paid.g; said.push(...took.lines);
    if (took.taken) said.push(`${plural(took.taken, "corsair")} taken aboard as captives for the job.`);
    if (bounty) said.push(`${took.taken ? "The other " : ""}${plural(rest, "corsair")} handed over for the bounty, ${cr(bounty)}.`);
    if (p.held) { const thanks = p.held * RANSOM; g = { ...g, ship: { ...g.ship, credits: g.ship.credits + thanks, books: booked(g.ship, "bounties", thanks) } }; said.push(`${plural(p.held, "captive")} freed from the brig: those who had been asked for a ransom pay us ${cr(thanks)} instead.`); }
    // A Stop the pirates job against this base pays for it over again.
    for (const job of running(g).filter((x) => x.mission.anti?.base === raid.at)) {
      const pay = job.mission.goals!.find((x) => x.id === "base")?.pay ?? 0;
      if (!pay || job.mission.goals!.some((x) => x.id === "raid")) continue;
      bonus += pay;
      g = withPatron(g, job.id, (x) => ({ ...x, mission: { ...x.mission, goals: [...x.mission.goals!, { id: "raid", text: "the pirates' base taken", pay, done: g.date }] } }));
    }
    if (bonus) said.push(`The job pays for the base taken as well: ${cr(bonus)} more.`);
  }
  if (left.ruined.length) said.unshift(ruinedText(left.ruined));
  if (prizes.length) said.unshift(`We carried off ${andList(prizes)}.`);
  // Empty for some weeks; or some of its people gone.
  const back = addDays(g.date, 7 * (dice(raid.seed, g.date, "back").roll(EMPTY_DICE) + EMPTY_PLUS));
  g = { ...g, ship: { ...g.ship, corsairs: (g.ship.corsairs ?? []).map((c) => {
    if (c.at !== raid.at) return c;
    if (won) { const { thin: _t, taken: _c, grade: _g, ...held } = c; return { ...held, back }; }
    const off = { ...c.taken, ...(cash ? { cash: true as const } : {}), ...(racks.length ? { racks: true as const } : {}) }, thin = thinned(g, c);
    return { ...c, ...(Object.keys(off).length ? { taken: off } : {}), ...(dead ? { thin: { n: dead + thin, date: g.date } } : {}) };
  }) } };
  if (won) said.push("The base stands empty. Others of their kind will move in, in a few months at most.");
  const crew = won ? wentWell(after.crew, s, base.grade) : after.crew;
  if (won) said.push(nameSaid(g, after.crew, crew));
  const coming = comingText(g);
  if (coming) { said.push(coming); g = withHud(g, [coming]); }
  return { g: { ...g, ship: { ...g.ship, log: loggedInOrder(g, ...said) } }, crew };
}
/** Down on their field as an enemy, not a customer. */
const marked = (l: GameState["ship"]["loc"]): GameState["ship"]["loc"] => (l.spot ? { ...l, spot: { ...l.spot, raid: true } } : l);
