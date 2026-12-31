/**
 * Before anybody has noticed us (the user's, 25 December 2026: we can slip off the ship for surprise). There are no turns:
 * ours walk where they are sent, six seconds at a time, and the enemy's sentries go their rounds. One of theirs with a line
 * to any of ours may notice: Recon against Stealth (Core p84), the least stealthy of ours in their sight rolling for
 * all, once as we come into view, again within ten metres, and again each minute we stay there (house rule).
 * There is no alarm for the whole place (the user's, 25 December 2026): each of theirs knows only what they see, hear or are
 * told. Whoever notices us, or is attacked and still on their feet, fights, and spends a turn calling the others; those
 * who know nothing go on with their rounds. When nobody of theirs who knew is left standing, there are no turns again.
 */
import type { Roll } from "../combat/engine";
import { totalDM } from "../skills";
import { unasked } from "../rolling";
import { rng } from "../seeded";
import { SCUFFLE, able, act, blowDMs, blowWith, burdens, check, fighter, gotIt, inOrder, letFall, look, markNow, opened, ourOwn, say, setDown, shotDMs, skillDMs, takeUp, tellUs, timePasses, unaware, laired, type Fight, type Fighter, type Ground, type Order } from "./fight";
import { isAnimal } from "./breeds";
import { above, inAir, under } from "./field";
import { weaponOf, type Carried, type Dice } from "./kit";
import { beside, line, metres, nearestFirst, viewFrom, waysFrom, wayTo } from "./sight";

export interface Quiet {
  /** Six-second steps so far. */
  tick: number;
  /** Those of theirs on watch: the squares each goes between, and which is next. */
  watch: Record<string, { beat: number[]; to: number }>;
  /** Those of theirs asleep, who notice nothing. */
  asleep: string[];
  /** When each of theirs last had the chance to notice us, and whether that was near to. */
  tried: Record<string, { tick: number; near: boolean }>;
  /** Once there are turns: those of theirs who still know nothing. */
  unaware?: string[];
  /** They have radios: one call and everybody knows. Else they can only shout. */
  radio?: true;
  /** Who has had their look at which of the fallen, from too far off to be sure. */
  looked?: string[];
  /** Those of ours waiting out of sight by the way in, while others go ahead. */
  back?: string[];
  /** Those of theirs who have seen us or been told. */
  saw?: string[];
  /** We came out to strike at everybody in sight, not to take one down. */
  bold?: true;
  /** We went in fighting, not creeping: turns go on, whether they know of us or not. */
  openly?: true;
  /** Those on duty are called up by radio every so often, and one who can't answer gives the alarm (house rule 72). */
  calls?: Calls;
}
/** Radio checks: the steps between them, the step of the next, who answers, and whether we have overheard one, and so know when the next is. */
export interface Calls { every: number; next: number; duty: string[]; heard?: true }
/** Minutes between radio checks at places strongly guarded, and guarded like a fortress (the user's, 30 December 2026: never more often than every 10 to 15). */
const CHECKS: Partial<Record<number, number>> = { 2: 15, 3: 10 };
/** Ten six-second steps to a minute. */
const MINUTE = 10;
/** The radio checks at a place of that grade, the first of them at any moment from now; nothing where there are none. */
export function radioChecks(grade: number | undefined, duty: string[], seed: number): Pick<Quiet, "calls"> {
  const every = (CHECKS[grade ?? 0] ?? 0) * MINUTE;
  return every && duty.length ? { calls: { every, next: 1 + Math.floor(rng("radio checks", seed)() * every), duty } } : {};
}
/** Minutes between a place's radio checks, and to the next if we have overheard one. */
export const checksText = (q: Quiet): string => { const c = q.calls; if (!c) return ""; const left = Math.max(1, Math.ceil((c.next - q.tick) / MINUTE));
  return `Those on duty answer a radio check every ${c.every / MINUTE} minutes, and one who can't answer gives the alarm. ${c.heard ? `The next is in ${left === 1 ? "a minute or less" : `about ${left} minutes`}.` : "We won't know when the next is until we see one of them answer it."}`; };

/** Metres in six seconds: ours, somebody dragging a body, and a sentry. A shout carries so far, and a scuffle so far with no shut door between. */
const WALK = 6, DRAG = 3, STROLL = 3, NEAR = 10, AGAIN = 10, SHOUT = 30;
/** Metres from which somebody of theirs comes upon those waiting out of sight by the way in (house rule 69). */
const UPON = 3;

/** Walk toward a square, `most` metres of it, opening a door in the way (which takes the rest of the time). Nobody ends on another's square. */
function walk(g: Ground, f: Fighter, to: number, most: number, dark?: ReadonlySet<number>, shy?: ReadonlySet<number>): boolean {
  const { field, s } = g, held = new Set(s.fighters.filter((x) => x !== f && !x.down).map((x) => x.at)), foes = new Set(s.fighters.filter((x) => x.team !== f.team && !x.down).map((x) => x.at));
  const from = f.at;
  let left = most, behind = f.at, door = false;
  for (const st of wayTo(waysFrom(field, s, f.at, { to, through: !isAnimal(f), ...(dark ? { shut: dark } : {}), ...(shy ? { shy } : {}) }), to)) {
    if (st.door !== undefined && !s.open[st.door]) { s.open[st.door] = true; door = true; break; }
    left -= st.cost;
    // One square at least, however slow the going.
    if ((left < -1e-9 && f.at !== from) || foes.has(st.to)) break;
    if (!held.has(st.to)) { behind = f.at; f.at = st.to; }
  }
  const body = f.at !== from ? fighter(g, f.drags) : undefined;
  if (body) body.at = behind;
  return door || f.at !== from;
}

/** Every square that one of theirs we know of would see, from where they were last seen. */
function watched(g: Ground): Set<number> {
  const { field, s } = g, eyes = s.fighters.filter((e) => e.team === 1 && able(e) && !s.quiet!.asleep.includes(e.id)).flatMap((e) => { const c = s.known[0][e.id]; return c ? [viewFrom(field, s, c.at)] : []; });
  return new Set(eyes.length ? field.squares.flatMap((q) => (eyes.some((sees) => sees(q.i)) ? [q.i] : [])) : []);
}
/** The first shut door on somebody's way to a square, and the square they would open it from; null if there is none. */
export function doorOn(g: Ground, f: Fighter, to: number, dark?: ReadonlySet<number>): { door: number; from: number } | null {
  let from = f.at;
  for (const st of wayTo(waysFrom(g.field, g.s, f.at, { to, through: true, ...(dark ? { shut: dark } : {}) }), to)) {
    if (st.door !== undefined && !g.s.open[st.door]) return { door: st.door, from };
    from = st.to;
  }
  return null;
}
/** Whom of ours a door would show once it is open, with whoever opens it at `from` and the rest where they are: from how much of what is behind it, 0 to 1, the most first. */
export function shownBy(g: Ground, by: Fighter, { door, from }: { door: number; from: number }): { f: Fighter; share: number }[] {
  const { field, s } = g, then = { open: { ...s.open, [door]: true as const }, locked: s.locked }, past = field.doors[door]!.between.find((x) => x.includes(from))?.find((i) => i !== from);
  const far = past === undefined ? [] : field.rooms[field.squares[past]!.room]!.squares.filter((i) => !field.squares[i]!.thing?.solid);
  return s.fighters.filter((f) => f.team === 0 && !f.down).map((f) => { const sees = viewFrom(field, then, f === by ? from : f.at); return { f, share: far.length ? far.filter(sees).length / far.length : 0 }; }).filter((x) => x.share > 0).sort((a, b) => b.share - a.share);
}
/** What somebody's keeping out of sight is worth. */
export const stealthDMs = (g: Ground, f: Fighter) => [...skillDMs(f, "Stealth"), ...burdens(g, f, true)];
/** Who of ours a given one of theirs has in sight, and how far off the nearest is. */
const inView = (g: Ground, e: Fighter): { who: Fighter[]; d: number } => { const back = g.s.quiet?.back, who = g.s.fighters.filter((f) => f.team === 0 && able(f) && !(back?.includes(f.id) && metres(g.field, e.at, f.at) > UPON) && !!line(g.field, g.s, e.at, f.at)); return { who, d: Math.min(Infinity, ...who.map((f) => metres(g.field, e.at, f.at))) }; };

/** Those of theirs with their eyes open who know nothing. */
const watching = (g: Ground): Fighter[] => { const q = g.s.quiet ?? g.s.calm; return !q ? [] : g.s.fighters.filter((e) => e.team === 1 && able(e) && !q.asleep.includes(e.id) && (!!g.s.quiet || unaware(g.s, e))); };
/** Those of theirs who notice us now. */
function noticed(g: Ground): string[] {
  const { s } = g, q = (s.quiet ?? s.calm)!, out: string[] = [];
  for (const e of watching(g)) {
    const { who, d } = inView(g, e), had = q.tried[e.id], near = d <= NEAR;
    if (!who.length || (had && q.tick - had.tick < AGAIN && (had.near || !near))) continue;
    q.tried[e.id] = { tick: q.tick, near };
    const sneak = (f: Fighter) => totalDM(stealthDMs(g, f)), worst = who.reduce((a, b) => (sneak(b) < sneak(a) ? b : a));
    const theirs = check(s, e.name, "noticing anything", [...skillDMs(e, "Recon"), ...burdens(g, e, false)]), ours = check(s, worst.name, "keeping out of sight", stealthDMs(g, worst));
    const roll: Roll = { ...ours, target: theirs.total, effect: ours.total - theirs.total };
    if (theirs.total > ours.total) { say(g, `${e.name} has seen ${worst.name}.`, [worst, e], roll); out.push(e.id); }
    else say(g, `${worst.name} slips by ${s.known[0][e.id]?.now ? e.name : "somebody"} unseen.`, [worst], roll);
  }
  return out;
}
/** Those of theirs who come across one of their own lying there: for certain within ten metres, else on a Recon check, once (house rule). */
function found(g: Ground): string[] {
  const { s } = g, q = (s.quiet ?? s.calm)!, fallen = s.fighters.filter((b) => b.team === 1 && b.down && b.down !== "gone"), out: string[] = [];
  if (!fallen.length) return out;
  for (const e of watching(g)) for (const b of fallen) {
    if (out.includes(e.id) || !line(g.field, s, e.at, b.at)) continue;
    const key = `${e.id}|${b.id}`;
    if (metres(g.field, e.at, b.at) > NEAR) {
      if (q.looked?.includes(key)) continue;
      (q.looked ??= []).push(key);
      if (check(s, e.name, "noticing somebody down", [...skillDMs(e, "Recon"), ...burdens(g, e, false)]).effect < 0) continue;
    }
    say(g, `${e.name} finds ${b.name} lying there.`, [e]); out.push(e.id);
  }
  return out;
}
/** A radio check, when one is due: whether somebody on duty hasn't answered it, with any of theirs left up to know. */
function unanswered(g: Ground): boolean {
  const { s } = g, q = (s.quiet ?? s.calm)!, c = q.calls;
  if (!c || q.tick < c.next) return false;
  c.next += c.every;
  const duty = c.duty.flatMap((id) => fighter(g, id) ?? []), lost = duty.find((f) => !able(f) && f.down !== "gone");
  if (lost) {
    if (!watching(g).some((f) => f !== lost)) return false;
    tellUs(g, `There is a radio check, and ${lost.name} doesn't answer it. The alarm goes.`);
    return true;
  }
  const seen = duty.find((f) => s.known[0][f.id]?.now);
  if (seen) { c.heard = true; tellUs(g, `${seen.name} answers a radio check. The next is in ${c.every / MINUTE} minutes.`); }
  return false;
}
/** Those of theirs on watch, a little farther on their rounds. */
function patrol(g: Ground): void {
  const q = (g.s.quiet ?? g.s.calm)!;
  for (const [id, w] of Object.entries(q.watch)) {
    const f = fighter(g, id);
    if (!f || !able(f) || w.beat.length < 2 || (g.s.calm && !unaware(g.s, f))) continue;
    if (f.at === w.beat[w.to]) w.to = (w.to + 1) % w.beat.length;
    walk(g, f, w.beat[w.to]!, STROLL);
  }
}

/** Nobody of theirs is left who doesn't know: who had seen us, and the time it took, kept for afterwards. */
function allKnow(s: Fight): void { s.knew = { saw: s.calm!.saw ?? [], tick: Math.max(0, s.calm!.tick - s.round) }; delete s.calm; }
/** Turns begin: `knows`, those of theirs who have noticed; none, and it is we who strike first, `lead` before the rest, an ambush (Core p73). */
function begin(g: Ground, knows: readonly string[], lead?: string, ambush = !knows.length): void {
  const { s } = g, q = s.quiet;
  if (!q) return;
  delete s.quiet; delete s.ambush; delete q.back;
  for (const f of s.fighters) delete f.drags;
  s.calm = { ...q, unaware: s.fighters.filter((f) => f.team === 1 && !f.down && !knows.includes(f.id)).map((f) => f.id), saw: [...new Set([...(q.saw ?? []), ...knows])] };
  if (ambush) s.ambush = 0;
  if (!s.calm.unaware!.length) allKnow(s);
  opened(g, lead);
}
/** We strike first at whoever is in sight, in turns. */
export function strikeFirst(g: Ground): void { tellUs(g, "We strike first."); begin(g, []); if (g.s.calm) g.s.calm.bold = true; }
/** No creeping up: turns from where we stand, with nobody of theirs to strike at yet, so no ambush. They notice us as they see or hear us. */
export function goOpenly(g: Ground): void { tellUs(g, "We go in fighting. They don't know of us yet."); begin(g, [], undefined, false); if (g.s.calm) g.s.calm.bold = g.s.calm.openly = true; }
/** Whether anybody of theirs still living knows it was us; and whether the place as a whole does. */
export const roused = (s: Fight): boolean => !s.quiet && !s.calm && s.round > 0;
export const seenBy = (s: Fight): boolean => (roused(s) && s.fighters.some((f) => f.team === 1 && f.down !== "dead" && (!f.down || !s.knew || s.knew.saw.includes(f.id)))) || !!(s.quiet ?? s.calm)?.saw?.some((id) => s.fighters.some((f) => f.id === id && f.down !== "dead"));
/** Six-second steps so far, in turns or not. */
export const spent = (s: Fight): number => Math.max(s.round + (s.knew?.tick ?? 0), (s.quiet ?? s.calm)?.tick ?? 0, 1);
/** How near the way in, by foot, counts as back at it, m. */
const HOME = 12;
/** Everywhere that is by the way in, with the walk to it. */
const byTheWay = (g: Ground): Map<number, number> => waysFrom(g.field, g.s, g.s.exits[0]!, { through: true, most: HOME }).cost;
/** Those of ours who would wait out of sight by the way in while `who` go ahead: nobody, where there is no way in of ours. */
export function waitingBack(g: Ground, who: readonly string[]): string[] {
  const { s, field } = g;
  if (s.exits[0] === null || s.placing) return [];
  const near = byTheWay(g);
  return s.fighters.filter((f) => f.team === 0 && !f.down && !who.includes(f.id) && near.has(under(field, f.at))).map((f) => f.id);
}
/** Whether all of ours still about are back by the way in. */
export function allHome(g: Ground): boolean {
  const { s, field } = g, near = byTheWay(g);
  return s.fighters.every((f) => f.team !== 0 || !!f.down || near.has(under(field, f.at)));
}
/** Whether any of ours got away who had been in there: not somebody who only waited outside. */
export const anyBack = (s: Fight): boolean => s.fighters.some((f) => f.team === 0 && f.down === "gone" && !f.outside);
/** In by the way we came: somebody left outside, in a game saved when some could be (28 December 2026). */
export function comeIn(g: Ground, f: Fighter): string | null {
  const { s, field } = g;
  if (!s.quiet || !f.outside || s.exits[0] === null) return "Not now.";
  const full = new Set(s.fighters.filter((x) => !x.down).map((x) => x.at)), spot = nearestFirst(byTheWay(g)).find((i) => !full.has(i) && !field.squares[i]!.thing?.solid);
  if (spot === undefined) return "No room by the way in.";
  delete f.down; delete f.outside; f.at = spot; look(g, [0]);
  return null;
}
/** How easily somebody goes unseen: the DM they have to it. */
export const stealthDM = (g: Ground, f: Fighter): number => Math.max(-9, totalDM(stealthDMs(g, f)));
/** We could slip away now with nobody after us; and with nothing done that anybody would find. */
export const unseen = (s: Fight): boolean => !!s.quiet && s.over === undefined;
export const untouched = (s: Fight): boolean => unseen(s) && !s.placing && !s.round && !gotIt(s);

/** More of theirs know. Those who learn of it in the turn of `by`, and would act after them, act this round. */
function learn(g: Ground, ids: readonly string[], by: Fighter | null): void {
  const { s } = g, c = s.calm;
  if (!c) return;
  for (const id of ids) {
    const e = fighter(g, id)!;
    // An animal in its lair stirs for nothing it can't see (house rule 48).
    if (!c.unaware!.includes(id) || (laired(s, e) && !s.fighters.some((f) => f.team === 0 && !f.down && line(g.field, s, e.at, f.at)))) continue;
    c.unaware = c.unaware!.filter((x) => x !== id); c.asleep = c.asleep.filter((x) => x !== id);
    if (e.down) continue;
    (c.saw ??= []).push(id);
    if (by && inOrder(s, e, by) < 0) continue;
    const at = s.queue.findIndex((x) => inOrder(s, e, fighter(g, x)!) < 0);
    s.queue.splice(at < 0 ? s.queue.length : at, 0, id);
  }
  look(g, [1]);
}
/** Who somebody calling for help would tell: all of them by radio, else those within a shout. */
export function reached(g: Ground, f: Fighter): string[] {
  const c = g.s.calm, flat = (i: number) => g.field.squares[under(g.field, i)]!.level;
  return !c ? [] : c.unaware!.filter((id) => { const e = fighter(g, id)!; return !e.down && (c.radio || (flat(e.at) === flat(f.at) && metres(g.field, f.at, e.at) <= SHOUT)); });
}
/** A gun that makes no noise to speak of: a stunner, or one with a suppressor on. */
export const hushed = (c: Carried | undefined): boolean => { const w = weaponOf(c?.weapon); return !!c && w.range > 0 && (!!w.traits.stun || !!c.quiet); };

/** Nobody of theirs who knew is left to do anything about it: those only stunned are tied up, if one of ours can get to them in time. */
function settled(g: Ground): boolean {
  const { s, field } = g, left = s.fighters.filter((f) => f.team === 1 && !f.down && !unaware(s, f));
  if (s.calm!.openly) return false;
  for (const e of left) {
    if (!e.stunned) return false;
    const ways = waysFrom(field, s, e.at, { through: true, most: WALK * e.stunned }).cost;
    if (!s.fighters.some((f) => f.team === 0 && able(f) && ways.has(under(field, f.at)))) return false;
  }
  for (const e of left) { e.down = "yielded"; delete e.stunned; say(g, `${e.name} is tied up.`, [e]); }
  return true;
}
/** No more turns: nobody of theirs who knew is left standing. */
function hush(g: Ground): void {
  const { s } = g, { unaware: _none, bold: _bold, ...q } = s.calm!;
  // Whoever had what we came for, down in the round it went quiet: it lies there, for another of us.
  if (s.fetch) letFall(g);
  s.quiet = { ...q, tick: q.tick + 1 }; delete s.calm; delete s.ambush;
  s.now = null; s.queue = []; s.waiting = []; s.known[1] = {}; s.noise[1] = []; s.plans[1] = null;
  for (const f of s.fighters) { delete f.ghost; delete f.watch; delete f.waited; delete f.grip; delete f.bears; delete f.aim; delete f.forgo; delete f.spinning; f.big = false; f.small = 0; f.stride = 0; f.moved = 0; f.reacts = 0; f.tired = 0; if (f.team === 1 && f.down === "out") f.tied = true; }
  look(g, [0]);
  tellUs(g, "Nobody else has noticed.");
}

/** The shots that make a noise, unless there is a suppressor on; a stunner makes none (hushed). */
const GUNS: ReadonlySet<string> = new Set(["laser", "plasma", "slug", "pellets", "rocket"]);
/** An order carried out (fight.ts act), and who of those who knew nothing sees or hears it, or is told. */
export function play(g: Ground, o: Order): string | null {
  const { s } = g, f = fighter(g, s.now), no = !s.calm || !f ? act(g, o) : playCalm(g, o, f);
  if (!no) markNow(g);
  return no;
}
/** One of ours firing from cover: who, at whom, and the square they show themselves on. */
export interface CoverShot { by: string; id: string; at: number }
/** The first shot from cover an enemy's order would draw from ours, found on a copy, so that they can be shown before the dice are rolled. */
export function coverShot(g: Ground, o: Order): CoverShot | null {
  if (o.do === "done" || !g.s.fighters.some((f) => f.team === 0 && f.watch)) return null;
  const drawn: CoverShot[] = [], copy: Ground = { ...g, s: structuredClone(g.s), cover: (by, at) => { if (by.team === 0) drawn.push({ by: by.id, id: at.id, at: at.at }); } };
  unasked(() => play(copy, o));
  return drawn[0] ?? null;
}
function playCalm(g: Ground, o: Order, f: Fighter): string | null {
  const { s } = g;
  const round = s.round, gun = f.kit.arms[f.hand], held = f.grip, attack = o.do === "shoot" || o.do === "strike" || o.do === "grapple" || o.do === "grenade", told = o.do === "call" ? reached(g, f) : [];
  const loud = (o.do === "shoot" && !hushed(gun)) || (o.do === "grenade" && !weaponOf(o.id).cloud), lines = s.log.length, no = act(g, o);
  // Somebody on cover may have fired (fight.ts challenge), on either side.
  const shots = s.log.slice(lines).some((l) => l.fx && GUNS.has(l.fx.how) && !l.fx.hush);
  if (no || s.over !== undefined || !s.calm) return no;
  const by = s.round === round ? f : null;
  if (loud || shots) learn(g, s.calm.unaware!, by); else if (told.length) learn(g, told, by);
  else if (attack) {
    const at = "at" in o ? [held ?? o.at, ...(o.do === "shoot" ? o.also ?? [] : [])].flatMap((id) => fighter(g, id) ?? []) : [], near = hearing(g, [f, ...at]);
    learn(g, [...at.filter((t) => t.team === 1).map((t) => t.id), ...watching(g).filter((e) => notices(g, e, [f, ...at], near)).map((e) => e.id)], by);
  } else if (f.team === 0 && (o.do === "move" || o.do === "door")) learn(g, noticed(g), by);
  if (s.goal?.held && s.calm.unaware!.length) learn(g, s.calm.unaware!, null);
  if (s.round !== round) { s.calm.tick++; patrol(g); look(g, [0]); learn(g, unanswered(g) ? s.calm.unaware! : [...noticed(g), ...found(g)], null); }
  if (!s.calm.unaware!.some((id) => !fighter(g, id)!.down)) allKnow(s);
  else if ((attack || s.round !== round) && settled(g)) hush(g);
  return null;
}

// ---- Taking somebody down without the rest knowing ----

/** One way for one of ours to take down one of theirs who knows nothing: with a weapon they carry (`arm`), or by getting hold of them. `odds`: that they drop at once; in a hold, that they are held. */
export interface Takedown { by: string; at: string; how: "strike" | "shoot" | "hold"; arm: number; odds: number }
const orderOf = (t: Takedown): Order => (t.how === "strike" ? { do: "strike", at: t.at } : t.how === "shoot" ? { do: "shoot", at: t.at } : { do: "grapple", at: t.at, then: "hold" });
/** Weapon out; and a gun aimed for as long as it does any good (Core p75: DM+6), since nobody is hurrying us. */
const poised = (f: Fighter, t: Takedown): void => { f.hand = t.arm; if (t.how === "shoot") f.aim = { at: t.at, n: 6 }; };
const TRIALS = 60;
/** How often it comes off, tried out on copies of the two of them. */
function tried(g: Ground, t: Takedown): number {
  let n = 0;
  for (let i = 0; i < TRIALS; i++) {
    const [f, e] = [t.by, t.at].map((id) => structuredClone(fighter(g, id)!)) as [Fighter, Fighter], m = setDown(g.field, [f, e], (g.s.dice ^ ((i + 1) * 0x9e3779b1)) | 0);
    m.s.open = g.s.open; m.s.locked = g.s.locked; m.s.clouds = g.s.clouds; m.s.round = 1; m.s.now = f.id; m.s.queue = [];
    m.s.calm = { tick: 0, watch: {}, asleep: [], tried: {}, unaware: [e.id] }; m.s.known[0][e.id] = { at: e.at, round: 1, now: true };
    f.big = true; f.small = 1; poised(f, t); act(m, orderOf(t));
    if (t.how === "hold" ? !e.down && e.grip === f.id && m.s.log.some((l) => (l.roll?.effect ?? -1) > 0) : e.down || e.stunned) n++;
  }
  return n / TRIALS;
}
/** Everything ours could do now to those in sight, the likeliest first: for each of them the best blow, the best quiet shot and the best hold. `who`: only these of ours. */
export function takedowns(g: Ground, who: readonly string[] | null = null): Takedown[] {
  const { field, s } = g, out: Takedown[] = [], ours = ourOwn(s).filter((f) => able(f) && (!who || who.includes(f.id)));
  if (!s.quiet) return out;
  for (const e of s.fighters) {
    if (e.team !== 1 || e.down || !s.known[0][e.id]?.now) continue;
    // By DMs and what gets through, to see which is worth trying out.
    const best: Partial<Record<Takedown["how"], { t: Takedown; v: number }>> = {}, offer = (by: Fighter, how: Takedown["how"], arm: number, v: number) => { if (v > (best[how]?.v ?? -Infinity)) best[how] = { t: { by: by.id, at: e.id, how, arm, odds: 0 }, v }; };
    for (const f of ours) {
      const hurt = (d: Dice | null) => (d ? d.n * 3.5 + d.plus : 0);
      if (beside(field, s, f.at, e.at)) {
        // A blade or a club, a long gun swung as one, or bare hands.
        for (const i of [-1, ...f.kit.arms.keys()]) { const w = blowWith({ ...f, hand: i }); offer(f, "strike", i, totalDM(blowDMs(g, f, w)) * 2 + hurt(w.damage)); }
        offer(f, "hold", f.hand, totalDM([...skillDMs(f, "Melee", "unarmed"), ...burdens(g, f, true)]));
      }
      for (const [i, c] of f.kit.arms.entries()) { const w = weaponOf(c.weapon); if (!hushed(c) || !w.damage || (w.magazine && !c.shots)) continue; const d = shotDMs(g, { ...f, hand: i }, e, w); if (typeof d !== "string") offer(f, "shoot", i, totalDM(d.dms) * 2 + hurt(w.damage)); }
    }
    for (const x of Object.values(best)) out.push({ ...x.t, odds: unasked(() => tried(g, x.t)) });
  }
  return out.sort((a, b) => b.odds - a.odds);
}
/** Whether somebody would see a scuffle between these, or hear it. `near`: what is within hearing of each. */
const notices = (g: Ground, e: Fighter, of: readonly Fighter[], near: readonly ReadonlyMap<number, number>[]): boolean => of.some((x) => x !== e && !!line(g.field, g.s, e.at, x.at)) || near.some((c) => c.has(e.at));
const hearing = (g: Ground, of: readonly Fighter[]) => of.map((x) => waysFrom(g.field, g.s, under(g.field, x.at), { most: SCUFFLE }).cost);
/** Whoever else of theirs, that we know of, would see or hear it. */
export function witnesses(g: Ground, t: Takedown): Fighter[] { const of = [t.by, t.at].map((id) => fighter(g, id)!), near = hearing(g, of); return watching(g).filter((e) => e.id !== t.at && g.s.known[0][e.id]?.now && notices(g, e, of, near)); }
/** It is done. Null, or why it can't be. If they drop and nobody sees or hears, there are still no turns. */
export function takeDown(g: Ground, t: Takedown): string | null {
  const f = fighter(g, t.by), e = fighter(g, t.at);
  if (!g.s.quiet || !f || !e || e.down || !able(f)) return "Too late.";
  begin(g, [], f.id); poised(f, t);
  const no = play(g, orderOf(t));
  if (!no && e.down) e.neat = true;
  return no;
}

/** One of theirs who is down, that somebody could drag out of sight: beside them. */
export const toDrag = (g: Ground, f: Fighter): Fighter | undefined => (inAir(g.field, f.at) ? undefined : g.s.fighters.find((b) => b.team === 1 && b.down && b.down !== "gone" && (b.at === f.at || beside(g.field, g.s, f.at, b.at)) && !g.s.fighters.some((x) => x !== f && x.drags === b.id)));
/** Get hold of whoever is lying beside them, or let go. */
export function drag(g: Ground, f: Fighter): void { if (f.drags) delete f.drags; else { const b = toDrag(g, f); if (b) f.drags = b.id; } }

/**
 * Six seconds: those of ours in `who` toward a square, side by side when they get there; the sentries on their rounds; and
 * who sees whom. "there" when nobody has farther to go, "seen" if one of theirs has noticed us, or one of their own lying there, "sighted" if somebody new
 * comes into view, "won" if we stand in the room we came for with nobody there to stop us, "got" if one of us has what
 * we came to bring away. `dark`: squares they know nothing of, so no way goes by them; "no way", and no time gone, if that leaves none.
 */
export function creep(g: Ground, to: number, who: readonly string[], dark?: ReadonlySet<number>): "there" | "seen" | "sighted" | "won" | "got" | "no way" | null {
  const { field, s } = g, q = s.quiet;
  if (!q) return "there";
  const off = who.flatMap((id) => { const f = fighter(g, id); return f && f.team === 0 && able(f) ? [f] : []; }), open = { through: true, ...(dark ? { shut: dark } : {}) };
  if (off.length && !off.some((f) => { const goal = inAir(field, f.at) ? above(field, under(field, to)) : under(field, to); return goal >= 0 && (f.at === goal || waysFrom(field, s, goal, open).cost.has(f.at)); })) return "no way";
  // Whoever isn't going and is still by the way in keeps out of sight there until they are called (house rule 69).
  q.back = waitingBack(g, who);
  q.tick++;
  if (s.round) timePasses(g);
  for (const f of s.fighters) if (f.stunned && !--f.stunned) delete f.stunned;
  // Asked again: whoever was stunned a moment ago may be up to it now.
  const going = who.flatMap((id) => { const f = fighter(g, id); return f && f.team === 0 && able(f) ? [f] : []; });
  // Somebody of theirs we don't know of holds no square against us: a door with one just inside wouldn't open, which gave them away (playtest, 29 December 2026).
  const held = new Set(s.fighters.filter((x) => !x.down && !going.includes(x) && (x.team === 0 || s.known[0][x.id])).map((x) => x.at));
  // Making for the way out, round whatever guards we know of can see, if there is a way round (the user's, 29 December 2026).
  const shy = to === s.exits[0] ? watched(g) : undefined;
  let moved = false;
  // Those on foot, then those in the air, over the same place.
  for (const [party, goal] of [[going.filter((f) => !inAir(field, f.at)), under(field, to)], [going.filter((f) => inAir(field, f.at)), above(field, under(field, to))]] as const) {
    if (!party.length || goal < 0) continue;
    const ways = waysFrom(field, s, goal, open);
    const spots = [...ways.cost].filter(([i]) => !held.has(i) && !field.squares[i]!.thing?.solid).sort((a, b) => a[1] - b[1]).slice(0, party.length).map(([i]) => i), free = new Set(spots.filter((i) => !party.some((f) => f.at === i)));
    for (const f of party.filter((x) => !spots.includes(x.at)).sort((a, b) => (ways.cost.get(a.at) ?? 1e9) - (ways.cost.get(b.at) ?? 1e9))) {
      const spot = [...free][0];
      if (spot === undefined) break;
      free.delete(spot);
      if (walk(g, f, spot, f.drags ? DRAG : WALK, dark, shy)) moved = true;
    }
  }
  patrol(g);
  const fresh = look(g, [0])[0];
  markNow(g);
  if (s.fetch) { if (takeUp(g)) return "got"; } else if (s.goal?.team === 0 && !s.fighters.some((f) => f.team === 1 && able(f) && field.squares[f.at]!.room === s.goal!.room) && s.fighters.some((f) => f.team === 0 && able(f) && field.squares[f.at]!.room === s.goal!.room)) {
    if ((s.goal.hold ?? 1) <= 1) { s.over = 0; return "won"; }
    // Theirs only once it has been held: from here they know.
    tellUs(g, `We are in ${field.rooms[s.goal.room]!.name}, and the alarm goes.`);
    begin(g, s.fighters.filter((f) => f.team === 1).map((f) => f.id)); return "seen";
  }
  const knows = unanswered(g) ? s.fighters.filter((f) => f.team === 1 && !f.down).map((f) => f.id) : [...new Set([...noticed(g), ...found(g)])];
  if (knows.length) { begin(g, knows); return "seen"; }
  return fresh.length ? "sighted" : moved ? null : "there";
}
