/**
 * A job done on foot (sitejobs.ts), fought as the raid on a corsair base is (raid.ts, whose record it shares): in unseen if
 * we can, take the place or bring away what we came for, and back to the way in. The place is one of those in places.ts.
 * What it came to is given back here: wounds and losses, the job's goals, and what the law hears of it.
 */
import { withPatron } from "../byid";
import { isAnimal, isRobot } from "./breeds";
import { relicOf } from "../ruins";
import { dayOf } from "../calendar";
import { forTheDead } from "../combat/game";
import { rollApplicants, type CrewMember } from "../crew";
import type { GameState } from "../game";
import { now, passTime, setPaused } from "../gameclock";
import { authorityOf, lawless, reportAttack } from "../law";
import { coverOf } from "../marque";
import { captivesAboard, siteFailed, tick } from "../missionplay";
import type { Peoples } from "../peoples";
import { dice, hashByChar, rng } from "../seeded";
import { isMany, ON_GUARD_DAYS, siteBlock, siteById, siteWhere, withSite, type Site, type SiteJob } from "../sitejobs";
import type { Body } from "../bodies";
import { logDate, loggedInOrder, loggedOn } from "../shiplog";
import { starportOf } from "../starport";
import { cap, cr } from "../text";
import type { Universe, World } from "../universe";
import { HOLD, look, opened, ourOwn, setDown, type Aim, type Fight, type Fighter, type Ground, type Wave } from "./fight";
import { outdoors, type Field } from "./field";
import type { Kit } from "./kit";
import { beastOf, fighterOf } from "./people";
import { dungeon, oldRuins } from "./dungeons";
import { withoutBackDoors, type Built } from "./layout";
import { PLACES } from "./places";
import { enemyOf, FOES, levelIn, noBetter, suited, theirKit } from "./practice";
import { anyBack, radioChecks, seenBy, spent, unseen, untouched } from "./quiet";
import { BREATHABLE, hurtsBefore, leftBehind, onPost, ruinedText, outThere, raiders, upIn, whatItCost, type Raid } from "./raid";
import { nameSaid, wentWell } from "./company";
import { scanFor, siteBand } from "./shipscan";
import { line, posts, reachedFrom } from "./sight";
import { added, counted, listed } from "./things";

/** How it would be: how many there may be, whether they are ready for us, and the ground outside. `b`, the body it is on. */
export interface SiteProspect { q: Site; n: number; ready: boolean; /** What the air is like. */ air: string; gravity: number; airless: boolean; /** Nothing grows there: no air, or no water. */ barren: boolean; /** Laid out by its seed (places.ts varied). */ varied: 2 }
export function siteProspect(g: GameState, q: Site, b: Body): SiteProspect {
  const s = q.site, out = outThere(b.uwp ?? "", b.seed);
  // Aboard a station there is gravity and air; in a town there is air, under a dome if need be. A prison is out of it, its yard under the sky.
  const town = s.from === "port" && s.place !== "prison";
  return { q, n: Math.max(Math.min(1, s.n), s.n - (s.dead ?? 0)), ready: !!s.roused && s.n > 0 && !isAnimal(s) && dayOf(g.date) - dayOf(s.roused) < ON_GUARD_DAYS, air: s.from === "orbit" ? BREATHABLE : town && out.airless ? "Nothing to breathe outside the town, but there is air where they are going." : out.air, gravity: s.from === "orbit" ? 1 : out.gravity, airless: s.from !== "orbit" && !town && out.airless, barren: out.barren, varied: 2 };
}

let made: { key: string; b: Built } | null = null;
/** The place itself, with the gravity and the air there; made once. */
export function siteGround(s: Pick<SiteJob, "place" | "seed" | "name">, o: { gravity: number; airless: boolean; barren?: boolean; varied?: Raid["varied"] }): Built {
  const key = `${s.place}|${s.seed}|${o.gravity}|${o.airless}|${o.barren}|${o.varied}`;
  if (made?.key !== key) {
    const at = PLACES.find((x) => x.id === s.place)!, before = (!o.varied ? at.drawn : undefined) ?? at.then ?? at.make;
    // A raid saved before ruins had plans of their own doesn't say whether the ground is bare; and one from before the rest were laid out as now says so in `varied`.
    const b = s.place === "ruins" ? (o.barren === undefined ? oldRuins(s.seed) : dungeon(s.seed, !o.barren)) : o.varied === 2 ? at.make(s.seed, 200) : withoutBackDoors(() => before(s.seed, 200)), f = b.field;
    const field: Field = { ...f, name: s.name, gravity: o.gravity, rooms: o.airless ? f.rooms.map((r) => (r.open ? { ...r, airless: true } : r)) : f.rooms };
    made = { key, b: { ...b, field } };
  }
  return made.b;
}

/** Where people sleep, where they sit about, and where they walk their rounds, by the kind of room. */
const BUNKS = ["staterooms", "chamber"], ABOUT = ["security", "mess", "commonAreas", "lobby", "armoury", "concourse", "warehouse", "cargo", "office", "temple", "cave", "crypt", "lab", "hangar"];
const ROUNDS = /corridor|concourse|lobby|plaza|dust|street|lawn|overgrown|barren|docks|temple|cave/;

/** The square of the way they would rather leave by than the one we came in at: the longest way round to it; null if there is none. */
function wayOff(b: Built, from: ReadonlyMap<number, number>): number | null { return b.ways.slice(1).filter((w) => from.has(w)).sort((x, y) => from.get(y)! - from.get(x)!)[0] ?? null; }

/**
 * A place to be held (the user's pick 4a, 27 December 2026): ours in and about the room that matters, with nobody there yet and no turns,
 * to be put where the player wants them (quiet.ts creep, fight.ts letCome); and those who come for it, in one lot or, from
 * "strongly guarded" up, in two, each by a way of its own where there are enough of them. Ours can get off by one they don't use.
 */
export async function defendFight(b: Built, s: SiteJob, o: { n: number; airless: boolean; tl: number; seed: number; ours: readonly CrewMember[]; kits: readonly Kit[]; peoples?: Peoples | null }): Promise<Ground> {
  const { field } = b, random = rng("defend", o.seed), rolled = await rollApplicants("marine", o.seed, o.peoples ?? null, o.n + 1), { near } = posts(field, random), room = field.rooms[b.goals[s.room]!.room]!;
  const main = reachedFrom(field, b.ways[0]!), ways = b.ways.filter((w) => main.has(w)), centre = room.squares.find((i) => main.has(i) && !field.squares[i]!.thing)!;
  // Whichever way is left over is ours; with only two, theirs all come by the one.
  const first = Math.floor(random() * ways.length), off = ways.length > 1 ? ways[(first + 1) % ways.length]! : null, second = ways.length > 2 ? ways[(first + 2) % ways.length]! : ways[first]!;
  const starts = near(centre, o.ours.length + (s.ward ? 1 : 0), (j) => field.squares[j]!.level !== field.sky?.level), aims: Record<string, Aim> = {}, hold: Aim = { kind: "hold", room: room.id };
  const fighters = o.ours.map((m, i) => fighterOf(m, 0, starts[i + (s.ward ? 1 : 0)]!, o.kits[i]!, `us${i}`));
  // Whoever we are looking after, indoors near by, as far as may be from every way in: upstairs, where there is one.
  const inside = (): number | undefined => {
    const round = reachedFrom(field, centre, HIDE_NEAR), by = ways.map((w) => reachedFrom(field, w)), far = (i: number) => Math.min(...by.map((c) => c.get(i) ?? Infinity));
    return [...round.keys()].filter((i) => !outdoors(field, i) && !field.squares[i]!.thing && !starts.includes(i)).sort((x, y) => far(y) - far(x))[0];
  };
  if (s.ward) fighters.push(fighterOf(noBetter({ ...rolled[o.n]!, name: s.what! }, -1), 0, inside() ?? starts[0]!, { arms: [], spare: {}, grenades: {} }, WARD));
  for (const f of fighters) aims[f.id] = { ...hold };
  const late = (s.grade ?? 1) >= 2 && o.n > 3 ? Math.round(o.n * 0.4) : 0, waves: Wave[] = [{ fighters: [], aims: {}, way: ways[first]! }, ...(late ? [{ fighters: [], aims: {}, way: second }] : [])];
  rolled.slice(0, o.n).forEach((m, i) => {
    const w = waves[i < o.n - late ? 0 : 1]!, id = `them${i}`, leads = i === 0, level = levelIn(s.skill, i, leads), kit = theirKit(s.foe, i, o.tl);
    w.fighters.push(enemyOf(noBetter(m, level), { id, name: leads ? "Their leader" : `${s.called} ${i + 1}`, at: w.way, kit: suited(kit, o.airless), level, leads }));
    // After somebody, half of them look for whoever it is from the first.
    w.aims[id] = s.ward && i % 2 ? { kind: "hunt" } : { kind: "take", room: room.id };
  });
  const g = setDown(field, fighters, o.seed, { aims, morale: [null, { mrl: FOES[s.foe].mrl, leader: "them0", tested: 0 }], exits: [off, ways[first]!], ...(s.ward ? {} : { goal: { team: 1, room: room.id } }) });
  Object.assign(g.s, { waves, placing: true, quiet: { tick: 0, watch: {}, asleep: [], tried: {} }, mapped: field.squares.map((q) => q.i), ...(s.ward ? { ward: WARD } : {}) });
  look(g, [0]);
  return g;
}
const WARD = "ward", MARK = "mark";
/** Metres from the room we hold within which whoever we are looking after is put. */
const HIDE_NEAR = 24;

/** Both sides set down: ours by the way in; theirs at their posts if they are ready for us, else two or three on their rounds and the rest about the place or, but for guards on their shift, asleep. */
export async function siteFight(b: Built, s: SiteJob, o: { n: number; ready: boolean; airless: boolean; tl: number; seed: number; ours: readonly CrewMember[]; kits: readonly Kit[]; peoples?: Peoples | null }): Promise<Ground> {
  const { field } = b, random = rng("site", o.seed), rolled: (CrewMember | undefined)[] = s.breed || !o.n ? Array.from({ length: o.n }) : await rollApplicants("marine", o.seed, o.peoples ?? null, o.n), { near, somewhere } = posts(field, random), way = b.ways[0]!, goal = b.goals[s.room]!.room;
  const starts = near(way, o.ours.length, (j) => field.squares[j]!.level !== field.sky?.level), aims: Record<string, Aim> = {}, fighters: Fighter[] = o.ours.map((m, i) => fighterOf(m, 0, starts[i]!, o.kits[i]!, `us${i}`));
  for (const f of fighters) aims[f.id] = { kind: "take", room: goal };
  // Nobody of theirs begins in sight of the way in, or near it.
  const from = reachedFrom(field, way), fromGoal = reachedFrom(field, field.rooms[goal]!.squares.find((i) => from.has(i) && !field.squares[i]!.thing)!);
  const hidden = (i: number) => (from.get(i) ?? 0) > 18 && !field.squares[i]!.thing && field.squares[i]!.level !== field.sky?.level && !line(field, { open: {}, locked: {} }, way, i);
  const rooms = (kinds: readonly string[]) => field.rooms.filter((r) => kinds.includes(r.kind) && r.id !== goal && r.squares.some((i) => from.has(i) && hidden(i))).map((r) => r.id);
  const bunks = rooms(BUNKS), sat = rooms(ABOUT), about = sat.length ? sat : bunks, rounds = [...from.keys()].filter((i) => ROUNDS.test(field.rooms[field.squares[i]!.room]!.kind) && hidden(i));
  const any = <T,>(l: readonly T[]): T | undefined => l[Math.floor(random() * l.length)];
  const shift = s.does === "steal", onWatch = Math.max(1, Math.min(3, Math.round(o.n / (shift ? 2 : 4)))), watch: Record<string, { beat: number[]; to: number }> = {}, asleep: string[] = [], duty: string[] = [];
  // A third of a pack of animals, or the only one, never leaves its lair, where what we came for is (the user's, 28 December 2026).
  const lair = isAnimal(s) ? Math.max(1, Math.round(o.n / 3)) : 0;
  rolled.slice(0, o.n).forEach((m, i) => {
    const id = `them${i}`, kit = theirKit(s.foe, i, o.tl), leads = i === o.n - 1, level = levelIn(s.skill, i, leads), home = i >= o.n - lair, sentry = i < onWatch && !home, post = s.does === "take" && !sentry && i < onWatch + onPost(o.n);
    let at: number | undefined, beat: number[] = [], bare = false, aim: Aim = { kind: "hunt" };
    if (home) { at = somewhere(goal); aim = { kind: "hold", room: goal }; } else if (post) {
      at = somewhere(goal); aim = { kind: "hold", room: goal, post: true };
    } else if (o.ready) {
      const k = i % 3, by = k === 0 ? goal : k === 1 ? any(about) : undefined;
      at = by !== undefined ? somewhere(by) : near(any(rounds.filter((j) => (fromGoal.get(j) ?? 99) < 25)) ?? any(rounds) ?? field.rooms[goal]!.squares[0]!, 1, hidden)[0];
      if (at !== undefined) aim = { kind: "hold", room: field.squares[at]!.room };
    } else if (sentry) {
      // The first by where we are going, the second by the way in, the third anywhere.
      const by = i === 0 ? rounds.filter((j) => (fromGoal.get(j) ?? 99) < 25) : i === 1 ? rounds.filter((j) => (from.get(j) ?? 99) < 45) : rounds, post = any(by.length ? by : rounds);
      if (post !== undefined) {
        at = near(post, 1, hidden)[0];
        const round = reachedFrom(field, at ?? post), on = rounds.filter((j) => field.squares[j]!.level === field.squares[post]!.level && (round.get(j) ?? 99) > 8 && (round.get(j) ?? 99) < 30 && outdoors(field, j) === outdoors(field, post));
        if (at !== undefined) beat = [at, any(on), any(on)].filter((x): x is number => x !== undefined);
      }
    } else {
      const sleeps = !shift && !isRobot(s) && bunks.length > 0 && (i - onWatch) % 2 === 1, room = any(sleeps ? bunks : about);
      at = room === undefined ? undefined : somewhere(room); bare = !shift; aim = i % 3 === 0 ? { kind: "take", room: goal } : { kind: "hunt" };
      if (sleeps && at !== undefined) asleep.push(id);
    }
    // Nowhere for them: with the others in the first room there is, or out on the rounds.
    at ??= about.map(somewhere).find((x) => x !== undefined) ?? near(any(rounds) ?? field.rooms[goal]!.squares[0]!, 1, (j) => field.squares[j]!.level !== field.sky?.level && (from.get(j) ?? 0) > 18)[0];
    if (at === undefined) return;
    const { armour: _off, ...light } = kit, f = s.breed ? beastOf(s.breed, id, o.n > 1 ? `${s.called} ${i + 1}` : s.called, at) : enemyOf(noBetter(m!, level), { id, name: leads ? "Their leader" : `${s.called} ${i + 1}`, at, kit: suited(bare ? light : kit, o.airless && outdoors(field, at)), level, leads });
    if (bare && !s.breed) { f.hand = -1; f.busy = upIn(random, asleep.includes(id)); }
    if (beat.length > 1) watch[id] = { beat, to: 1 };
    fighters.push(f); aims[id] = aim;
    if (sentry || post) duty.push(id);
  });
  // Whoever we came for: where we were told, or as near it as may be; armed, if they are the kind; and two to stay by them.
  const kill = s.does === "kill", boss = !s.crime, flee = kill ? wayOff(b, from) : null;
  if (kill) {
    const [m] = await rollApplicants("marine", o.seed ^ 0x3a7, o.peoples ?? null, 1), level = boss ? levelIn(s.skill, 0, true) : -1, { armour, ...arms } = boss ? theirKit(s.foe, 0, o.tl) : theirKit("toughs", 0, o.tl), at = somewhere(goal) ?? near(field.rooms[goal]!.squares[0]!, 1)[0]!;
    const f = enemyOf(noBetter({ ...m!, name: s.what! }, level), { id: MARK, name: s.what!, at, kit: suited({ ...arms, ...(armour && o.ready ? { armour } : {}) }, o.airless), level, leads: boss });
    if (!o.ready) { f.hand = -1; f.busy = upIn(random, false); }
    fighters.push(f); aims[MARK] = flee === null ? { kind: "hold", room: goal } : { kind: "leave" };
    for (const x of fighters.filter((y) => y.team === 1 && y !== f).sort((x, y) => (fromGoal.get(x.at) ?? 99) - (fromGoal.get(y.at) ?? 99)).slice(0, 2)) aims[x.id] = { kind: "guard", who: MARK };
  }
  const g = setDown(field, fighters, o.seed, { aims, morale: [null, s.breed ? null : { mrl: FOES[s.foe].mrl, leader: kill && boss ? MARK : `them${o.n - 1}`, tested: 0 }], exits: [way, flee], ...(kill ? {} : { goal: { team: 0, room: goal, ...(s.does === "take" ? { hold: HOLD } : {}) } }),
    // No animal can open a door: theirs have stood open for years.
    ...(isAnimal(s) ? { open: field.doors.flatMap((d, i) => (d.outer ? [] : [i])) } : {}), ...(s.does === "take" || kill ? {} : { fetch: { what: s.what!, ...(s.does === "rescue" ? { person: true as const } : s.does === "sabotage" ? { charge: true as const } : {}) } }) });
  if (kill) g.s.mark = { id: MARK };
  if (s.does === "take") g.s.alive = `them${o.n - 1}`;
  // Whoever is held there: in the room, no fighter, with nothing on them but what we have brought to breathe in.
  if (g.s.fetch?.person) {
    const [m] = await rollApplicants("steward", o.seed ^ 0x2c9, o.peoples ?? null, 1), at = somewhere(goal) ?? near(field.rooms[goal]!.squares[0]!, 1)[0]!;
    g.s.fetch.who = fighterOf(noBetter({ ...m!, name: s.what! }, -1), 0, at, suited({ arms: [], spare: {}, grenades: {} }, o.airless), WARD);
  }
  // Help near enough to come, if it comes to a stand-off: by a way of its own, half as many as there were to begin with.
  const who = helpFor(s), by = b.ways.slice(1).filter((w) => from.has(w)), more = who && by.length ? Math.max(2, Math.round(s.n / 2)) : 0;
  if (more) {
    const rolledToo = await rollApplicants("marine", o.seed ^ 0x5e1f, o.peoples ?? null, more), at = by[Math.floor(random() * by.length)]!, ids = rolledToo.map((_m, i) => `${HELP}${i}`);
    g.s.help = { who: who!, way: at, aims: Object.fromEntries(ids.map((id) => [id, { kind: "hunt" as const }])), fighters: rolledToo.map((m, i) => { const kit = theirKit(s.foe, i, o.tl); return enemyOf(noBetter(m, Math.min(4, s.skill)), { id: ids[i]!, name: `${s.called} ${s.n + i + 1}`, at, kit: suited(kit, o.airless), level: Math.min(4, s.skill), leads: false }); }) };
  }
  g.s.fallBack = true;
  if (o.ready) opened(g); else { g.s.quiet = { tick: 0, watch, asleep, tried: {}, ...((s.breed ? isRobot(s) : FOES[s.foe].radio) ? { radio: true as const, ...(s.breed ? {} : radioChecks(s.grade, duty, o.seed)) } : {}) }; look(g, [0]); }
  return g;
}

const HELP = "help";
/**
 * Who would come to help those who hold a place, if it came to a stand-off; null if nobody would (house rule 54). In a town there is
 * always somebody, and a base or a compound has people out; ruins, a station in orbit and a lightly held place have nobody near.
 */
export const helpFor = (s: Pick<SiteJob, "from" | "place" | "breed" | "grade" | "does">): string | null =>
  s.breed || s.does === "defend" || !s.grade ? null : s.from === "port" && s.place !== "prison" ? "a second party" : s.place === "secret" || s.place === "compound" || s.place === "prison" || s.place === "outpost" ? "a patrol" : null;

/** Why it can't be begun now, or null: where the ship is, or no room aboard for whoever is to be brought out. */
export function siteStop(g: GameState, crew: readonly CrewMember[], q: Site, bodies: readonly Body[]): string | null {
  const why = siteBlock(g, q.site, bodies);
  if (why || q.site.does !== "rescue") return why;
  return brought(g, crew, q) ? null : `No room aboard for ${q.site.what}`;
}
/** Whoever was held, aboard; null if there is nowhere to put them. */
function brought(g: GameState, crew: readonly CrewMember[], q: Site): GameState | null {
  const after = q.p ? captivesAboard(g, crew, q.p, 1, false, "rescued", () => g, q.site.what!) : g;
  return (after.ship.passengers ?? []).length > (g.ship.passengers ?? []).length ? after : null;
}

/**
 * Hours from our taking post to the attack: within 1D days (the user's pick 5a, 27 December 2026), the same for the same
 * job; the clock goes on to it (raid.ts begun). It comes in time for the job to be done by its date, if we were (the
 * user's, 27 December 2026: one came two days after, and a defence won was worth nothing).
 */
export const attackIn = (g: GameState, q: Site): number => {
  const d = dice(q.id, "attack"), days = d.d6(), u = d.random(), t = now(g), due = q.p?.due, left = due ? (dayOf(due) - dayOf(t.date) + 1) * 24 - t.hour - 2 : Infinity;
  return left <= 0 ? Math.max(3, Math.round(days * 24 * u)) : Math.max(Math.min(3, Math.floor(left)), Math.round(Math.min(days * 24, left) * u));
};
/** Begin it, with these of ours. The game's clock stops for it. */
export async function beginSite(g: GameState, crew: readonly CrewMember[], q: SiteProspect, names: readonly string[], bodies: readonly Body[], w: World, peoples: Peoples | null): Promise<GameState | string> {
  const s = q.q.site, stop = siteStop(g, crew, q.q, bodies), { going, kits, why } = raiders(g, crew, names, q.airless, siteGround(s, q).field.aboard);
  if (stop ?? why) return `${stop ?? why}.`;
  const ground = await (s.does === "defend" ? defendFight : siteFight)(siteGround(s, q), s, { n: q.n, ready: q.ready, airless: q.airless, tl: s.foe === "elite" ? 13 : s.foe === "marines" ? 12 : Math.max(8, Math.min(12, w.profile.tech)), seed: hashByChar(`${q.q.id}|site|${g.date}|${g.hour.toFixed(3)}`), ours: going, kits: going.map((m) => kits.get(m)!), peoples });
  scanFor(ground, g, crew, going, siteBand(g, s), ground.s.dice);
  const raid: Raid = { job: q.q.id, at: g.at, body: s.body, name: s.bodyName, seed: String(s.seed), tons: 0, gravity: q.gravity, airless: q.airless, barren: q.barren, varied: q.varied, ready: q.ready, s: ground.s, before: hurtsBefore(ground.s), ...(s.does === "defend" ? { waited: attackIn(g, q.q) } : {}) };
  // Whoever is in it stays as strong as we found them, for ruins of our own finding.
  const kept = q.q.p ? g : withSite(g, q.q.id, () => s);
  return setPaused({ ...kept, ship: { ...kept.ship, raid } }, true);
}

/** The job's raid under way, on its ground; null if there is none, or its ground has changed since it was saved. */
export function siteUnderWay(g: GameState): { raid: Raid; q: Site; b: Built; ground: Ground } | null {
  const raid = g.ship.raid, q = raid?.job ? siteById(g, raid.job) : undefined;
  if (!raid || !q) return null;
  const b = siteGround(q.site, raid);
  return raid.s.fighters.every((f) => f.at < b.field.squares.length) ? { raid, q, b, ground: { field: b.field, s: raid.s } } : null;
}

/** 2D for one of those we got away from to know us again (house rule). */
const KNOWN_ON = 8;
/** How bad it was, as the law weighs an attack (Companion p70): -4 nobody hurt, up to +2. */
const circumstance = (dead: number, hurt: number): number => (dead ? forTheDead(dead) : hurt ? -2 : -4);

/** Whether nothing came of a job on foot: nobody the wiser, and nothing seen that its patron wants to hear of. */
export function siteCameToNothing(g: GameState): boolean {
  const on = siteUnderWay(g), s = g.ship.raid?.s;
  if (!on || !s) return true;
  return untouched(s) && !otherSeen(on.q, on.b, s);
}

/** Whether whoever we were looking after got off with those of ours who gave the place up: alive, but not where they were to be kept safe. */
export const wardAway = (s: Fight): boolean => s.fighters.some((f) => f.id === s.ward && f.down === "gone");
/** Whether any of ours is still on their feet there, but for somebody we were looking after. */
export const leftUp = (s: Fight): boolean => ourOwn(s).some((f) => !f.down);
/** Whether any of ours has seen the other of its two rooms worth taking, for a job that pays for a record of it. */
export const otherSeen = (q: Site, b: Built, s: Fight): boolean => !!q.p && q.site.does === "explore" && s.been[0][b.goals[1 - q.site.room]!.room] !== undefined;
/** How a job on foot stands: whether the place is `ours` to look round at leisure, taken or with nobody of theirs left in it; and whether we have `got` what we came for. */
export function siteResult(site: SiteJob, s: Fight): { ours: boolean; got: boolean } {
  const theirs = s.fighters.filter((f) => f.team === 1), hold = site.does === "defend", mark = s.mark && theirs.find((f) => f.id === s.mark!.id);
  const ours = (s.over === 0 && (site.does === "take" || hold || theirs.every((f) => !!f.down))) || (hold && s.over === "nobody");
  return { ours, got: s.fetch?.lost ? false : mark ? !!s.mark!.done || (ours && mark.down !== "gone") : (unseen(s) && !hold && !!s.fetch?.by) || ours || !!s.fetch?.out };
}

/** What we come away with, once it is over (siteOver): what was in there, the record of the other chamber, and the arms of those who are down. */
export function bringing(q: Site, b: Built, s: Fight): string[] {
  const { ours, got } = siteResult(q.site, s), arms = ours ? counted(leftBehind(s).whole) : {}, seen = !!q.p && q.site.does === "explore" && (ours || (anyBack(s) && otherSeen(q, b, s)));
  return [...(got && ["explore", "steal", "recover"].includes(q.site.does) ? [q.site.what!] : []), ...(seen ? [`the record of ${b.goals[1 - q.site.room]!.name}`] : []), ...(Object.keys(arms).length ? [`arms for the locker (${listed(arms)})`] : [])];
}

/** What of theirs was too badly damaged to bring, said; or nothing. */
export const spoiled = (q: Site, s: Fight): string => (siteResult(q.site, s).ours ? ruinedText(leftBehind(s).ruined) : "");

/** What became of those who held a place that is ours: the dead, those taken, who are left for whoever sent us, and those who got away. */
function fate(theirs: readonly Fighter[], them: string, who = "whoever sent us"): string {
  const n = (k: string) => theirs.filter((f) => f.down === k).length, dead = n("dead"), gone = n("gone"), held = theirs.length - dead - gone, all = (k: number) => (k === theirs.length ? "all " : "");
  return [dead ? `${all(dead)}${dead} of the ${them} dead` : "", held ? `${all(held)}${held}${dead ? "" : ` of the ${them}`} taken and left for ${who} to deal with` : "", gone ? `${gone}${dead || held ? "" : ` of the ${them}`} got away` : ""].filter(Boolean).join(", ");
}
/** It is over, or we have slipped away: what it cost us, what we got, and what the law hears of it. */
export function siteOver(g0: GameState, crew0: readonly CrewMember[], u: Universe, w: World): { g: GameState; crew: CrewMember[] } {
  const on = siteUnderWay(g0), { raid, ...ship } = g0.ship, clear = setPaused({ ...g0, ship }, false);
  const s = raid?.s;
  if (!raid || !on || !s || siteCameToNothing(g0)) return { g: clear, crew: [...crew0] };
  const slipped = unseen(s), { q, b } = on, { p, site } = q, theirs = s.fighters.filter((f) => f.team === 1), take = site.does === "take", { ours, got } = siteResult(site, s);
  const hold = site.does === "defend", mark = s.mark && s.fighters.find((f) => f.id === s.mark!.id);
  const seen = seenBy(s), harm = theirs.some((f) => f.down);
  if (mark && got) mark.down = "dead";
  const dead = theirs.filter((f) => f.down === "dead").length, ownDead = theirs.filter((f) => f.down === "dead" && !f.id.startsWith(HELP)).length, hurt = theirs.filter((f) => f.down !== "dead" && (f.down === "out" || f.hurt.STR + f.hurt.DEX + f.hurt.END > 0)).length;
  let g = passTime(clear, spent(s) / 600);
  // Those who came for a place we were holding go once they have what they wanted: whoever of ours is up brings the rest away.
  const cost = whatItCost(g, crew0, raid, ours || slipped || s.over === "nobody" || (hold && leftUp(s)), site.name, hold ? "in the defence of" : undefined), where = siteWhere(site), said: string[] = [];
  g = cost.g;
  const relic = got && !p ? relicOf(q) : null;
  said.push(relic ? `We have ${relic.what} out of ${site.name} ${where}${theirs.length && !harm ? ", and nothing in there knew it" : ""}: worth ${cr(relic.worth)} to the Scouts, or on a high-tech world.` : take ? (ours ? `${cap(site.name)} ${where} is taken: ${fate(theirs, site.them, p?.who)}.` : `The raid on ${site.name} ${where} has failed.`)
    : hold ? (ours ? `${cap(site.name)} ${where} is held, and ${site.what} ${isMany(site.what!) ? "are" : "is"} safe: ${fate(theirs, site.them, p?.who)}.` : s.placing ? `We left ${site.name} ${where} before the ${site.them} came.` : site.ward && !wardAway(s) ? `${site.what} is dead: the ${site.them} got to them at ${site.name} ${where}.` : `${cap(site.name)} ${where} is lost to the ${site.them}${site.ward ? `, and ${site.what} got away with us for now` : ""}.`)
    : mark ? (got ? `${mark.name} is dead, at ${site.name} ${where}${seen ? "" : ", and nobody can say who did it"}.` : s.mark!.lost ? `${mark.name} got away from us at ${site.name} ${where}.` : `We came away from ${site.name} ${where}, and ${mark.name} is still alive.`)
    : site.does === "sabotage" ? (got ? `${cap(site.what!)} at ${site.name} ${where} ${isMany(site.what!) ? "are" : "is"} blown up${seen ? "" : ", and nobody can say who did it"}.` : `We came away from ${site.name} ${where} without setting the charge.`)
    : s.fetch?.lost ? `${cap(site.what!)} is dead: they were killed as we brought them out of ${site.name} ${where}.`
    : got ? `We have ${site.what} out of ${site.name} ${where}${seen ? "" : harm ? ", and nobody can say who did it" : ", and nobody saw us"}.` : `We came away from ${site.name} ${where} without ${site.what}.`);
  // Only once it is ours are their arms for the taking.
  const left = ours ? leftBehind(s) : { whole: [], ruined: [] }, arms = counted(left.whole);
  if (Object.keys(arms).length) { g = { ...g, ship: { ...g.ship, locker: added(g.ship.locker, arms) } }; said.push(`Arms for the locker: ${listed(arms)}.`); }
  if (left.ruined.length) said.push(ruinedText(left.ruined));
  g = { ...g, ship: { ...g.ship, log: loggedInOrder(g, ...said) } };
  if (got && p && site.does === "explore") g = { ...g, ship: { ...g.ship, emptied: [...(g.ship.emptied ?? []), site.seed] } };
  if (relic) g = { ...g, ship: { ...g.ship, relics: [...(g.ship.relics ?? []), relic] } };
  const change = (f: (x: SiteJob) => SiteJob, ...done: string[]) => { g = withSite(g, q.id, f); if (p) g = withPatron(g, p.id, (x) => done.reduce((y, id) => tick(y, id, g.date), x)); };
  // What was seen in there is only told by somebody who got back.
  const home = slipped || anyBack(s);
  change((x) => ({ ...x, ...(ownDead ? { dead: (x.dead ?? 0) + ownDead } : {}), ...(seen || harm ? { roused: g.date } : {}), ...(got ? { got: g.date } : {}) }),
    ...(got && (take || mark || hold || site.does === "sabotage") ? ["site"] : []), ...(site.does === "explore" && (ours || (home && otherSeen(q, b, s))) ? ["seen"] : []));
  if (got && site.does === "rescue") g = brought(g, cost.crew, q) ?? g;
  // Whoever led them, alive, for the brig; the rest are left for those who sent us.
  if (p && ours && take && theirs.some((f) => f.id === s.morale[1]?.leader && f.down !== "dead" && f.down !== "gone")) g = captivesAboard(g, cost.crew, p, 1, false, "captive", () => g, "their leader");
  // Nobody got away to tell of it: those in our hands go to whoever sent us (house rule 30). Unseen with nobody dead, nobody hears of it; else
  // the place is found as we left it, or they had called for help, but there is nobody who could say who we are.
  const nobody = take && ours && !theirs.some((f) => f.down === "gone"), silent = nobody && !seen && !dead;
  if (p && site.crime && (seen || (harm && !silent))) {
    // Come to kill, and nobody dead: an armed raid, no killing (the spy's second year, 30 December 2026).
    // Their word against us: named if one of ours was left there, or somebody would know our faces again.
    const left = cost.lost > 0, faces = !left && seen && !nobody && dice(p.id, g.date, g.hour.toFixed(3), "faces").roll(2) >= KNOWN_ON, cover = site.crime === "raid" ? coverOf(g, u, w, {}) : null;
    const r = reportAttack(g, { auth: authorityOf(w), at: w.at, where: w.name, port: starportOf(w.uwp, w.seed).cls, victim: site.name.replace(/^(the|an?) /, ""), fight: raid.s.fighters.length * 1000 + s.round, survived: true, reporters: site.them, distress: false, witnesses: 0,
      named: left || faces, crime: site.crime === "murder" && !dead ? "raid" : site.crime, ...((seen && !nobody) || left ? {} : { unseen: true as const }), ...(nobody && !left ? { how: "nobody there answers any more" } : {}), ...(left ? { sighting: `${cost.lost === 1 ? "one of ours was" : `${cost.lost} of ours were`} left there` } : faces ? { sighting: "somebody there knew our faces" } : {}), circumstance: circumstance(dead, hurt), lawLevel: w.profile.law, mission: p.id,
      ...(p.mission.official ? { jobFor: p.mission.official } : {}), ...(cover ? { marque: true, marqueBy: cover.issuer } : {}), ...(lawless(w) ? { lawless: true } : {}) });
    g = { ...r.g, ship: { ...r.g.ship, log: loggedOn(r.g, logDate(g), ...[...r.lines].reverse()) } };
  }
  // There is no second try at somebody who got away, or a place that is lost.
  if (p && !got && (hold || s.mark?.lost || s.fetch?.lost)) g = siteFailed(g, p.id);
  if (!p || !got || site.got) return { g, crew: cost.crew };
  const crew = wentWell(cost.crew, s, site.grade);
  return { g: { ...g, ship: { ...g.ship, log: loggedInOrder(g, nameSaid(g, cost.crew, crew)) } }, crew };
}
