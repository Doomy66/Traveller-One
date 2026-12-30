/**
 * What somebody the player doesn't command does on their turn. Given only what their own side knows (fight.ts `known`
 * and `noise`), never where an unseen enemy really is. Each fights whoever is in sight from cover, or goes to where the
 * side's aim or the last sign of the enemy is; and together (docs/ground-combat.md, stage 4) those going for a room gather
 * short of it and go in at once, those holding one take posts that cover its doors, searchers go in pairs, and whoever
 * has lost their nerve gets out of sight, runs or gives up.
 */
import { chance, skillOf, totalDM } from "../skills";
import { bareOf, cantBear, twoHanded, strideOf, able, act, barred, blowDMs, breathless, blowWith, byFetch, comeDown, fighter, halfDown, inBlast, inHand, lockedWith, ownCaught, roundsFor, shotDMs, statDM, steadyOdds, unaware, laired, upClose, type Aim, type Fighter, type Ground, type Mode, type Order, type Plan, type Team, inCharge, ourOwn, wanted } from "./fight";
import { hushed, play, reached } from "./quiet";
import { isAnimal } from "./breeds";
import { armourOf, MEDIKIT, weaponOf, type Weapon } from "./kit";
import { above, inAir, under, type Room } from "./field";
import { shown } from "./scanned";
import { beside, coverAt, doorwaysOf, line, metres, nearestFirst, postWorth, viewFrom, waysFrom, wayTo } from "./sight";

const mean = (w: Weapon, plus = 0): number => (w.damage ? (w.damage.n * 3.5 + w.damage.plus) * (w.damage.destructive ? 10 : 1) + plus : 0);
/** Points a hit is likely to do through their armour, with the usual Effect of a hit. */
const through = (w: Weapon, t: Fighter, plus = 0): number => { const a = armourOf(t.kit.armour); return Math.max(0.3, mean(w, plus) + 2 - Math.max(0, (w.laser ? Math.max(a?.protection ?? 0, a?.vsLaser ?? 0) : a?.protection ?? 0) * (w.pellets ? 2 : 1) - (w.traits.ap ?? 0))); };
/** What a shot is worth: the chance of it by the points it would do. */
function worth(g: Ground, f: Fighter, t: Fighter, w: Weapon, mode: Mode = "single"): number {
  const d = shotDMs(g, f, t, w, mode);
  return typeof d === "string" || ownCaught(g, f, t.at, w) ? 0 : chance(totalDM(d.dms), 8) * steadyOdds(g, f, w) * through(w, t, mode === "burst" ? w.traits.auto ?? 0 : 0) * (mode === "auto" ? w.traits.auto! : 1);
}
/** The chance of a blow with it. */
const strikes = (g: Ground, f: Fighter, w: Weapon, t?: Fighter): number => chance(totalDM(blowDMs(g, f, w, t)), 8) * steadyOdds(g, f, w);
const hasShots = (f: Fighter, i: number): boolean => { const c = f.kit.arms[i], w = weaponOf(c?.weapon); return !!c && w.range > 0 && !!w.damage && (!w.magazine || c.shots > 0); };

const NONE: ReadonlySet<number> = new Set();
/**
 * Toward a square: open the door in the way, or walk as far as one action goes, or as many as it takes to get past
 * friends to a square with nobody on it. Up to an enemy who fills the only way. Null if there is no getting nearer.
 * `dark`: squares they know nothing of, so no way goes by them.
 */
export function toward(g: Ground, f: Fighter, to: number, dark: ReadonlySet<number> = NONE): Order | null {
  const { field, s } = g, mates = new Set(s.fighters.filter((x) => x !== f && !x.down && x.team === f.team).map((x) => x.at)), acts = f.small + (f.big ? 2 : 0), slow = f.stance === "prone" ? 4 : 1;
  // Nothing left to go with: no need to look for the way, which takes a while in a big place.
  if (!acts && f.stride < 1.5) return null;
  const foes = barred(g, f), out = [...breathless(g, f), ...dark], through = !isAnimal(f);
  let way = wayTo(waysFrom(field, s, f.at, { through, to, shut: new Set([...foes, ...out]) }), to);
  if (!way.length && foes.size) way = wayTo(waysFrom(field, s, f.at, { through, to, shut: new Set(out) }), to);
  const pace = strideOf(g, f);
  let spent = 0, end: number | null = null, at = f.at;
  for (const st of way) {
    if (st.door !== undefined) { if (at === f.at) return acts ? { do: "door", door: st.door } : null; break; }
    spent += st.cost * slow;
    if (foes.has(st.to) || spent > f.stride + acts * pace + 1e-9 || (end !== null && spent > (f.stride >= 1.5 ? f.stride : pace) + 1e-9)) break;
    at = st.to;
    if (!mates.has(at)) end = at;
  }
  return end === null ? null : { do: "move", to: end };
}

/** A walk as it would go (goTo in terminal/groundview.ts), nothing done: the squares of it from where they stand, how many of its steps they have the actions for, what those take, and whether their Significant Action is one of them. */
export interface Stroll { way: number[]; reach: number; acts: number; big: boolean; doors: number[] }
export function stroll(g: Ground, f: Fighter, to: number, dark: ReadonlySet<number> = NONE): Stroll {
  const me = { ...f }, open = { ...g.s.open }, here: Ground = { field: g.field, s: { ...g.s, open } }, have = () => me.small + (me.big ? 2 : 0), had = have(), way = [f.at], doors: number[] = [];
  const spend = () => { if (me.small) me.small--; else { me.big = false; me.small = 1; } };
  for (let n = 0; n < 12 && me.at !== to; n++) {
    const o = toward(here, me, to, dark);
    if (!o) break;
    if (o.do === "door") { spend(); open[o.door] = true; doors.push(o.door); continue; }
    if (o.do !== "move") break;
    const slow = me.stance === "prone" ? 4 : 1, steps = wayTo(waysFrom(g.field, here.s, me.at, { to: o.to, shut: new Set([...barred(here, me), ...dark]) }), o.to), cost = steps.reduce((t, x) => t + x.cost * slow, 0);
    if (!steps.length) break;
    while (me.stride < cost - 1e-9 && have()) { spend(); me.stride += strideOf(g, f); }
    me.stride = Math.max(0, me.stride - cost); me.at = o.to; way.push(...steps.map((x) => x.to));
  }
  const reach = way.length - 1;
  // What is left of the way there, past what they can do this turn.
  if (me.at !== to) way.push(...wayTo(waysFrom(g.field, here.s, me.at, { through: true, to, shut: new Set([...barred(here, me), ...dark]) }), to).map((x) => x.to));
  return { way, reach, acts: had - have(), big: f.big && !me.big, doors };
}

/** Whether they are any use in a fight: a weapon, a grenade, or some training with their fists. */
const fights = (f: Fighter): boolean => !!f.kit.arms.length || Object.values(f.kit.grenades).some((n) => n > 0) || skillOf(f, "Melee") >= 0;
/** Those of a side going for a room together: on their feet, their nerve whole, able to fight, and not in it yet. */
const going = (g: Ground, t: Team): Fighter[] => g.s.fighters.filter((f) => f.team === t && able(f) && !f.shaken && fights(f) && g.s.aims[f.id]?.kind === "take" && g.field.squares[f.at]!.room !== g.s.aims[f.id]!.room);
/** How near where they gather counts as being there, in metres' walk; and the rounds they wait there for the rest. */
const GATHERED = 7.5, PATIENCE = 8;
/** And the most rounds a plan waits for anybody to get there at all. */
const LONGEST = 25;
/**
 * A side's plan for the room it is after, looked at once a round: gather two squares short of the way in, and go when all
 * who can are there, or those there have waited long enough, or some of them are in it already.
 */
function planned(g: Ground, t: Team): Plan | null {
  const { field, s } = g, had = s.plans[t];
  if (had?.round === s.round) return had;
  const us = going(g, t), aim = us.length ? s.aims[us[0]!.id]! : undefined;
  if (!aim || aim.room === undefined || us.length < 2) return s.plans[t] = had?.stage === "go" ? { ...had, round: s.round } : null;
  if (had?.stage === "go") return s.plans[t] = { ...had, round: s.round };
  const inside = s.fighters.some((f) => f.team === t && able(f) && s.aims[f.id]?.kind === "take" && field.squares[f.at]!.room === aim.room);
  let at = had?.at;
  if (at === undefined) {
    // From whoever is nearest: the last square but one before the room.
    const near = us.map((f) => { const w = waysFrom(field, s, f.at, { through: true }), to = field.rooms[aim.room!]!.squares.filter((i) => w.cost.has(i)).sort((a, b) => w.cost.get(a)! - w.cost.get(b)!)[0]; return { f, to, w, d: to === undefined ? Infinity : w.cost.get(to)! }; }).sort((a, b) => a.d - b.d)[0]!;
    if (near.to === undefined) return null;
    const way = wayTo(near.w, near.to).filter((x) => field.squares[x.to]!.room !== aim.room);
    at = way.at(-3)?.to ?? way[0]?.to ?? near.f.at;
  }
  const from = waysFrom(field, s, at, { through: true }).cost, there = us.filter((f) => (from.get(f.at) ?? Infinity) <= GATHERED), coming = us.filter((f) => from.has(f.at));
  const since = there.length ? had?.since || s.round : 0;
  const made = had?.made ?? s.round;
  return s.plans[t] = { round: s.round, at, since, made, stage: inside || there.length === coming.length || (since && s.round - since >= PATIENCE) || s.round - made >= LONGEST ? "go" : "gather" };
}

/** Squares beside a door: stand in one and nobody gets by. */
const choke = (g: Ground, i: number): boolean => g.field.doors.some((d) => !d.outer && d.between.some((p) => p.includes(i)));

/** Whether a square is out of sight of every enemy they know of. */
function unwatched(g: Ground, f: Fighter): (i: number) => boolean {
  const { field, s } = g, eyes = Object.entries(s.known[f.team]).filter(([id, c]) => !fighter(g, id)!.down && s.round - c.round <= 2).map(([, c]) => viewFrom(field, s, c.at));
  return (i) => !eyes.some((sees) => sees(i));
}
/** The squares everybody else is on. */
const takenBy = (s: Ground["s"], f: Fighter): Set<number> => new Set(s.fighters.filter((x) => x !== f && !x.down).map((x) => x.at));
/** Out of sight, by the shortest way; null if there is nowhere to go, or they are there. */
function hide(g: Ground, f: Fighter, most: number): Order | null {
  const { field, s } = g, unseen = unwatched(g, f), taken = takenBy(s, f);
  const ways = waysFrom(field, s, f.at, { through: !isAnimal(f), most, shut: barred(g, f) });
  const to = nearestFirst(ways.cost).find((i) => !taken.has(i) && unseen(i));
  return to === undefined || to === f.at ? null : toward(g, f, to);
}
/** Somebody no use in a fight, behind the nearest of those who are: near them, out of any enemy's sight, and not in a doorway. Null if they are there. */
function behind(g: Ground, f: Fighter, lead: readonly Fighter[]): Order | null {
  const { field, s } = g, cost = waysFrom(field, s, f.at, { through: true }).cost, first = lead.filter((x) => cost.has(x.at)).sort((a, b) => cost.get(a.at)! - cost.get(b.at)!)[0];
  if (!first) return null;
  const unseen = unwatched(g, f), taken = takenBy(s, f);
  const spots = [...waysFrom(field, s, first.at, { through: true, most: 9 }).cost].filter(([i]) => cost.has(i) && !taken.has(i) && !choke(g, i) && !field.squares[i]!.thing?.solid && unseen(i));
  if (spots.some(([i]) => i === f.at)) return null;
  const to = spots.sort((a, b) => cost.get(a[0])! - cost.get(b[0])!)[0];
  return to ? toward(g, f, to[0]) : null;
}
/** A step to the way off, or off by it; null with none, or nothing left to go with. */
function wayOut(g: Ground, f: Fighter): Order | null {
  const out = g.s.exits[f.team];
  if (out === null) return null;
  if (f.at === out || beside(g.field, g.s, f.at, out)) return f.small || f.big ? { do: "leave" } : { do: "done" };
  return toward(g, f, out);
}
/** What somebody whose nerve has gone does: get away if there is a way off, else out of sight; and give up if caught in the open. */
function frightened(g: Ground, f: Fighter, foes: readonly Fighter[], locked: boolean): Order {
  const { field, s } = g, out = s.exits[f.team], m = s.morale[f.team], close = foes.some((t) => metres(field, f.at, t.at) <= 9);
  if (locked || f.grip) return { do: "yield" };
  if (!f.small && !f.big && f.stride < 1.5) return { do: "done" };
  if (out !== null && (f.shaken === "routed" || (m?.tested ?? 0) >= 2)) {
    const o = f.stance === "prone" && f.stride < 1.5 && !inAir(field, f.at) ? { do: "stance", stance: "standing" } as const : wayOut(g, f);
    if (o) return o;
  }
  if (!foes.length) return (f.shaken === "routed" ? hide(g, f, 12) : null) ?? { do: "done" };
  return hide(g, f, f.stride + strideOf(g, f) * (f.small + (f.big ? 2 : 0))) ?? (close || f.shaken === "routed" ? { do: "yield" } : f.stance !== "prone" && (f.small || f.big) ? { do: "stance", stance: "prone" } : { do: "done" });
}

/** A post in the room they are holding: with its doors in sight from behind something, and not in the way in. Null if they are as well where they are. */
function post(g: Ground, f: Fighter, room: Room): number | null {
  const { field, s } = g, taken = new Set(s.fighters.filter((x) => x !== f && !x.down && x.team === f.team).map((x) => x.at));
  const ins = doorwaysOf(field, room.id);
  if (!ins.length) return null;
  const cost = waysFrom(field, s, f.at, { most: 30 }).cost, value = postWorth(field, s, ins);
  const best = room.squares.filter((i) => cost.has(i) && !taken.has(i)).map((i) => ({ i, v: value(i) - cost.get(i)! * 0.04 })).sort((a, b) => b.v - a.v)[0];
  return best && best.i !== f.at && best.v > value(f.at) + 1 ? best.i : null;
}

/**
 * Whoever of theirs our patron wants alive, while they are still up: ours leave them until the last, then stun them or
 * take hold of them (house rule 73).
 */
const prized = (g: Ground, f: Fighter): Fighter | undefined => { const t = f.team === 0 ? fighter(g, g.s.alive) : undefined; return t && !t.down ? t : undefined; };
/** Whether a blast there would catch them, as far as we know. */
const spoils = (g: Ground, f: Fighter, at: number, w: Weapon): boolean => { const t = f.team === 0 && !w.traits.stun ? fighter(g, g.s.alive) : undefined; return !!t && t.down !== "dead" && t.down !== "gone" && !!(t.down || g.s.known[0][t.id]?.now) && inBlast(g, at, t.at, w); };
/** How far they will run to take hold of somebody wanted alive, in metres' walk. */
const RUSH = 24;
/** Getting the better of them in a grapple: their weapon first, then whatever is left in them. */
const subdue = (t: Fighter): Order => ({ do: "grapple", at: t.id, then: t.kit.arms[t.hand] ? "disarm" : "hurt" });

/** A grenade worth throwing: where, and which. At two of them or more in reach of it, with none of ours in reach. */
function throwAt(g: Ground, f: Fighter, foes: readonly Fighter[]): Order | null {
  const { field } = g;
  for (const [id, n] of Object.entries(f.kit.grenades)) {
    const w = weaponOf(id);
    if (!n || !w.damage || !w.traits.blast) continue;
    const at = foes.filter((t) => metres(field, f.at, t.at) <= w.range * 2 && foes.filter((x) => inBlast(g, t.at, x.at, w)).length >= 2 && !ownCaught(g, f, t.at, w) && !spoils(g, f, t.at, w))[0];
    if (at) return { do: "grenade", id, to: at.at };
  }
  return null;
}

/** As far as somebody we have freed would run for it past one of theirs, m. */
const DASH = 36;
/** How near the way out those who wait for them stop, m. */
const SHORT_OF = 9;
/** How far off somebody is worth going back for, in metres' walk. */
const GO_BACK = 30;
/** Toward one of ours who can't walk, or up with them, if nobody better placed can; null if there is nobody to fetch. */
function fetchOurs(g: Ground, f: Fighter): Order | null {
  const { field, s } = g, down = s.fighters.filter((x) => x.team === f.team && x.down === "out" && cantBear(g, f, x) === null);
  if (!down.length) return null;
  const cost = waysFrom(field, s, f.at, { through: true, ...(down.some((x) => x.id === s.ward) ? {} : { most: GO_BACK }) }).cost, near = (y: Fighter, x: Fighter) => metres(field, y.at, x.at) + (field.squares[y.at]!.level === field.squares[x.at]!.level ? 0 : GO_BACK);
  const x = down.filter((t) => cost.has(t.at) && !s.fighters.some((y) => y !== f && y.team === f.team && able(y) && !y.shaken && s.fetch?.by !== y.id && (near(y, t) < near(f, t) || (near(y, t) === near(f, t) && y.id < f.id)) && cantBear(g, y, t) === null)).sort((a, b) => cost.get(a.at)! - cost.get(b.at)!)[0];
  if (!x) return null;
  if (x.at === f.at || beside(field, s, f.at, x.at)) return f.big ? { do: "lift", who: x.id } : { do: "done" };
  return toward(g, f, x.at);
}
/** Those of ours who could see whoever we have freed out of there, carried if they can't walk. */
const minders = (g: Ground, held: Fighter): Fighter[] => ourOwn(g.s).filter((x) => able(x) && !x.shaken && (!held.down || x.bears === held.id || cantBear(g, x, held) === null));
/** Holding back, to fire at whoever shows; or done, if they haven't the actions for it. */
const onWatch = (f: Fighter): Order => (f.big && f.small > 0 && !f.stride && !f.waited ? { do: "wait", watch: true } : { do: "done" });
/** Whether they are the one to stay by whoever we have freed, or to carry them: the nearest of ours who can. The rest go on ahead. */
function minds(g: Ground, f: Fighter, held: Fighter): boolean {
  if (f.team !== 0 || f === held || f.bears) return false;
  const { field } = g, off = (x: Fighter) => metres(field, x.at, held.at) + (field.squares[x.at]!.level === field.squares[held.at]!.level ? 0 : GO_BACK);
  const can = minders(g, held);
  return can.includes(f) && !can.some((x) => x !== f && (off(x) < off(f) || (off(x) === off(f) && x.id < f.id)));
}
/** The next order for whoever's turn it is. */
export function think(g: Ground): Order {
  const { field, s } = g, f = fighter(g, s.now)!, told: Aim = f.team === 0 && halfDown(s) ? { kind: "leave" } : s.aims[f.id] ?? { kind: "hunt" }, held = told.kind === "leave" ? inCharge(g) : undefined, aim: Aim = held && minds(g, f, held) ? { kind: "guard", who: held.id } : told, known = s.known[f.team], w = inHand(f);
  if (isAnimal(f)) return prowl(g, f);
  // Somebody who can be told is told before anything else; whoever has hold of them has to be got off first.
  if (s.calm && f.team === 1 && f.big && !f.grip && reached(g, f).length) return { do: "call" };
  if (f.busy && !f.grip) return { do: "done" };
  // Left to themselves, they fight: no body dragged about.
  if (f.drags) return { do: "loose" };
  if (f.spinning) return f.big || f.small ? { do: "steady" } : { do: "done" };
  // Those who can fight before those stunned, who are to be taken prisoner while it lasts.
  const inSight = s.fighters.filter((t) => t.team !== f.team && !t.down && known[t.id]?.now && !!line(field, s, f.at, t.at)), dazed = inSight.filter((t) => t.stunned || (wanted(s, t) && !ourOwn(s).some((x) => able(x) && (x.at === t.at || beside(field, s, x.at, t.at)))));
  // Ours leave alone whoever hasn't noticed, and keep it quiet, unless we came out to strike at everybody.
  const hushing = f.team === 0 && !!s.calm && !s.calm.bold;
  let foes = inSight.filter((t) => !t.stunned && !wanted(s, t) && !(hushing && unaware(s, t)));
  let locked = lockedWith(g, f).filter((t) => known[t.id]?.now);
  // Whoever is wanted alive is left till last; and then taken with care, unless ours are in too much trouble for it.
  const prize = prized(g, f), others = (l: Fighter[]) => (prize && l.length > 1 ? l.filter((t) => t !== prize) : l);
  foes = others(foes); locked = others(locked);
  const care = prize && foes.every((t) => t === prize) && f.hurt.END * 2 < f.chars.END && ourOwn(s).filter((x) => able(x) && fights(x)).length > 1 ? prize : undefined;
  if (f.shaken) return frightened(g, f, foes, locked.length > 0);
  // In the air with nobody to shoot at, or called back: down again, near the way out if that is where they are bound.
  const aloft = inAir(field, f.at);
  if (aloft && (f.small || f.big || f.stride >= 1.5) && (!foes.length || aim.kind === "leave" || !hasShots(f, f.hand))) {
    const down = above(field, comeDown(g, f, aim.kind === "leave" ? s.exits[f.team] ?? f.at : f.at));
    if (down === f.at) return f.small || f.big ? { do: "set" } : { do: "done" };
    const o = down >= 0 ? toward(g, f, down) : null;
    if (o) return o;
  }
  // Up off the floor before going far, with nothing to shoot at from there.
  const crawling = f.stance === "prone" && !aloft && f.stride < 1.5 && (f.small > 0 || f.big) && !f.grip && !locked.length;
  if (crawling && (aim.kind === "leave" || (foes.length > 0 && fights(f) && !hasShots(f, f.hand) && !f.kit.arms.some((_, i) => hasShots(f, i))))) return { do: "stance", stance: "standing" };
  // On the way out with nobody in sight, whoever of ours can't walk is carried, by the nearest who can manage it (house rule 55); and put down to fight.
  const bound = aim.kind === "leave" || (aim.kind === "guard" && fighter(g, aim.who)?.team === f.team);
  if (f.bears && (locked.length || !(bound && (aim.kind === "leave" || !foes.length)))) return { do: "drop" };
  if (bound && f.team === 0 && !foes.length && !locked.length && !f.bears && s.fetch?.by !== f.id && s.exits[0] !== null) {
    const o = fetchOurs(g, f);
    if (o) return o;
  }
  // Somebody we have freed keeps out of the way of a fight while there are ours to see to it, unless they can be off within a round or two.
  if (f === held && foes.length && !locked.length && !f.grip && ourOwn(s).some(able) && !(s.exits[0] !== null && waysFrom(field, s, f.at, { through: true, to: s.exits[0], most: DASH }).cost.has(s.exits[0]))) { const o = hide(g, f, 12); if (o) return o; }
  // Called back: to the way out while there is one and they aren't held up in close combat, else they fight on.
  if (aim.kind === "leave" && !locked.length && !f.grip) {
    // Not off without whoever we have freed, while one of ours could still bring them: they keep the way out, a little short of it so as not to be in it.
    if (held && f !== held && !f.bears && !foes.length && !halfDown(s) && s.exits[0] !== null && minders(g, held).length && waysFrom(field, s, f.at, { through: true, to: s.exits[0], most: SHORT_OF }).cost.has(s.exits[0])) return onWatch(f);
    const o = wayOut(g, f);
    if (o && !(o.do === "leave" && held && f !== held && !f.bears && !halfDown(s) && minders(g, held).length)) return o;
  }
  // Whoever ours are looking after keeps out of sight, and lies low with nowhere to go.
  if (f.id === s.ward && !locked.length && !f.grip) {
    return (foes.length ? hide(g, f, 30) : null) ?? (foes.length && f.stance !== "prone" && f.small ? { do: "stance", stance: "prone" } : { do: "done" });
  }
  if (care && f.grip === care.id) return f.big ? subdue(care) : { do: "done" };
  if (f.grip) return f.big ? { do: "grapple", at: f.grip, then: s.calm && f.team === 1 ? "escape" : s.calm && s.calm.unaware?.length ? "hurt" : upClose(f).damage && through(upClose(f), fighter(g, f.grip)!) > 4 ? "weapon" : "hurt" } : { do: "done" };
  // Somebody we have freed is no fighter: held up by one of theirs, they wait for ours.
  if (f === held && locked.length) return { do: "done" };
  // A stunner that would get through to them, if they carry one.
  const dart = care ? f.kit.arms.findIndex((c, i) => weaponOf(c.weapon).traits.stun && hasShots(f, i) && through(weaponOf(c.weapon), care) > 2) : -1;
  if (locked.length) {
    if (!f.big) return { do: "done" };
    if (care && locked[0] === care) {
      if (dart < 0 || !weaponOf(f.kit.arms[dart]!.weapon).oneHanded) return subdue(care);
      return f.hand === dart ? { do: "shoot", at: care.id } : f.small > 0 ? { do: "ready", arm: dart } : subdue(care);
    }
    const t = locked.slice().sort((a, b) => through(w, b) - through(w, a))[0]!;
    // The best thing for it that they carry: a pistol fired, or a blow with a blade.
    const each = f.kit.arms.map((c, i) => { const x = weaponOf(c.weapon); return { i, v: x.range ? (x.oneHanded && hasShots(f, i) ? worth(g, { ...f, hand: i }, t, x) : 0) : strikes(g, f, x) * through(x, t, statDM(f, "STR")) }; })
      .concat(f.built ? [{ i: -1, v: strikes(g, f, bareOf(f)) * through(bareOf(f), t, statDM(f, "STR")) }] : []).sort((a, b) => b.v - a.v)[0];
    if (each && each.i !== f.hand && (f.small > 0 || each.i < 0) && each.v > strikes(g, f, blowWith(f)) * through(blowWith(f), t, statDM(f, "STR")) + 0.5) return { do: "ready", arm: each.i };
    // Nothing they have gets through the armour: a hold does (Core p78).
    if (!each || each.v < 0.5) return { do: "grapple", at: t.id, then: "hurt" };
    return w.range && w.oneHanded && hasShots(f, f.hand) ? { do: "shoot", at: t.id } : { do: "strike", at: t.id };
  }
  if (dazed.length && !foes.length) {
    const near = dazed.slice().sort((a, b) => metres(field, f.at, a.at) - metres(field, f.at, b.at))[0]!;
    if (near.at === f.at || beside(field, s, f.at, near.at)) return f.big ? { do: "bind", who: near.id } : { do: "done" };
    // To them, if it isn't far from what is being held; else they are a target like any other.
    const go = f.stride >= 1.5 || f.small || f.big ? toward(g, f, near.at) : null;
    if (go && (aim.kind !== "hold" || metres(field, f.at, near.at) <= 9)) return go;
    if (!w.traits.stun) foes = dazed.filter((t) => !wanted(s, t));
  }
  if (care && foes.length) {
    if (dart >= 0 && f.hand !== dart && (f.small > 0 || f.big)) return { do: "ready", arm: dart };
    if (dart < 0) {
      // To get hold of them, if they aren't far; else on with what they came for, and no shooting.
      const cost = waysFrom(field, s, f.at, { through: true, most: RUSH }).cost, full = takenBy(s, f), by = [...cost].filter(([i]) => !full.has(i) && beside(field, s, i, care.at)).sort((a, b) => a[1] - b[1])[0];
      if (by && !aloft) return (f.small || f.big || f.stride >= 1.5 ? toward(g, f, by[0]) : null) ?? { do: "done" };
      foes = [];
    }
  }
  // Something loaded in hand before anything else: the best gun for who is in sight, or the hardest hitting.
  const guns = dart >= 0 && foes.length ? [dart] : f.kit.arms.map((_, i) => i).filter((i) => hasShots(f, i)), value = (i: number) => { const x = weaponOf(f.kit.arms[i]!.weapon); return foes.length ? Math.max(...foes.map((t) => worth(g, { ...f, hand: i }, t, x))) * (hushing && !hushed(f.kit.arms[i]) ? 0.5 : 1) : mean(x) * strikes(g, f, x); };
  if (f.small > 0 || f.big) {
    if (w.range && w.magazine && f.kit.arms[f.hand]!.shots === 0 && (f.kit.spare[w.id] ?? 0) > 0) return { do: "reload" };
    const top = guns.slice().sort((a, b) => value(b) - value(a))[0];
    if (top !== undefined && top !== f.hand && (!hasShots(f, f.hand) || value(top) > value(f.hand) * 1.5 + 0.5)) return { do: "ready", arm: top };
  }
  // Combat drugs take three rounds to tell, so they are taken at once.
  if (f.kit.drugs && f.dosed === undefined && f.small > 0) return { do: "drug" };
  // A side's leader, with the rest in it and nothing pressing of their own, tells them where to put it.
  if (f.big && !s.orders[f.team] && !foes.length && s.morale[f.team]?.leader === f.id && skillOf(f, "Leadership") + statDM(f, "INT") >= 2 && Object.values(known).some((c) => c.now)) return { do: "lead" };
  // Up off the floor before anything but a shot.
  if (f.stance === "prone" && !foes.length && f.stride === 0 && (f.small || f.big)) return { do: "stance", stance: "standing" };
  // Somebody of ours down beside them, hurt within the minute.
  const kit = f.kit.medikit !== undefined && f.kit.medikit in MEDIKIT, hurt = kit ? s.fighters.filter((x) => x.team === f.team && x.down === "out" && !x.aided && x.fresh && s.round - x.fresh.round < 8) : [];
  const near = hurt.find((x) => beside(field, s, f.at, x.at) || x.at === f.at);
  if (near && f.big && !foes.length && !f.bears) return { do: "aid", who: near.id };
  // Not with a long gun and somebody over a shoulder: on with them, out of it.
  const armed = hasShots(f, f.hand) && !twoHanded(f, "shoot");
  if (foes.length && f.big && f.small > 0 && !hushing) { const o = throwAt(g, f, foes); if (o) return o; }
  if (foes.length && armed) {
    // Those already hurt first, of those as easily hit: one out of it is worth two wounded.
    const t = foes.map((x) => ({ x, v: worth(g, f, x, w) * (isAnimal(x) && x.shaken ? 0.3 : x.hurt.END ? 1.25 : 1) * (x.id === s.mark?.id || x.id === s.ward ? 2 : 1) })).sort((a, b) => b.v - a.v)[0]!;
    // Too long a shot to try: closer, or a longer aim.
    if (t.v <= 0 && !ownCaught(g, f, t.x.at, w)) {
      // No hope of it however long the aim: closer, or out of their sight, rather than aim for ever.
      const most = shotDMs(g, { ...f, aim: { at: t.x.id, n: 6 } }, t.x, w);
      if (typeof most === "string" || chance(totalDM(most.dms), 8) <= 0) {
        if (!f.small && !f.big && f.stride < 1.5) return { do: "done" };
        const go = aim.kind !== "hold" ? toward(g, f, aloft ? above(field, under(field, t.x.at)) : under(field, t.x.at)) : null;
        return go ?? hide(g, f, 12) ?? { do: "done" };
      }
    }
    if (t.v <= 0) return !f.small && !f.big ? { do: "done" } : metres(field, f.at, t.x.at) > w.range * 2 && aim.kind !== "hold" ? toward(g, f, aloft ? above(field, under(field, t.x.at)) : under(field, t.x.at)) ?? { do: "aim", at: t.x.id } : { do: "aim", at: t.x.id };
    // Into cover first, if a step or two finds some that still has a line to them.
    // And out of a doorway with friends behind, to anywhere past it that has.
    const jam = aim.kind === "take" && choke(g, f.at) && s.fighters.some((x) => x !== f && x.team === f.team && able(x) && metres(field, f.at, x.at) <= 4.5 && !line(field, s, x.at, t.x.at));
    if (!aloft && f.small > 0 && f.big && (jam || !coverAt(field, s, t.x.at, f.at))) {
      const ways = waysFrom(field, s, f.at, { most: 6, shut: barred(g, f) }), taken = takenBy(s, f);
      const spot = [...ways.cost].filter(([i]) => i !== f.at && !taken.has(i) && !beside(field, s, i, t.x.at) && line(field, s, i, t.x.at) && !(jam && choke(g, i)) && (jam || coverAt(field, s, t.x.at, i))).sort((a, b) => a[1] - b[1] + (jam ? (coverAt(field, s, t.x.at, b[0]) ? 3 : 0) - (coverAt(field, s, t.x.at, a[0]) ? 3 : 0) : 0))[0];
      if (spot) return { do: "move", to: spot[0] };
    }
    if (f.small > 0 && f.big) return { do: "aim", at: t.x.id };
    if (f.big) {
      const shots = f.kit.arms[f.hand]!.shots, modes = (["single", "burst", "auto"] as const).filter((m) => m === "single" || (w.traits.auto && (!w.magazine || shots >= roundsFor(w, m))));
      const mode = modes.map((m) => ({ m, v: worth(g, f, t.x, w, m) })).sort((a, b) => b.v - a.v)[0]!.m;
      return { do: "shoot", at: t.x.id, mode, ...(mode === "auto" ? { also: foes.filter((x) => x !== t.x).map((x) => x.id) } : {}) };
    }
    return { do: "done" };
  }
  if (!f.small && !f.big && f.stride < 1.5) return { do: "done" };
  // Bare-handed and untrained at it: behind those of ours who can fight, out of the enemy's sight, or off if there are none. They still see to our wounded.
  if (!fights(f) && (foes.length || !hurt.length)) {
    const able1 = s.fighters.filter((x) => x.team === f.team && x !== f && able(x) && !x.shaken && fights(x)), wary = inSight.some((t) => !unaware(s, t));
    if (!able1.length && Object.entries(known).some(([id, c]) => { const e = fighter(g, id)!; return !e.down && !unaware(s, e) && s.round - c.round <= 5; })) {
      // Nowhere to go: out of sight, and no walking into them.
      const off = wayOut(g, f);
      if (off || !wary) return off ?? hide(g, f, 12) ?? { do: "done" };
    }
    if (wary) {
      return hide(g, f, 12) ?? (f.stance !== "prone" && !aloft && (f.small || f.big) ? { do: "stance", stance: "prone" } : { do: "done" });
    }
    if (able1.length && aim.kind !== "hold") { const o = behind(g, f, able1); return o ?? { do: "done" }; }
  }
  // Nobody to shoot at: with a blade, at them; else the last place an enemy was seen or heard; else the side's aim.
  if (foes.length) {
    const t = foes.slice().sort((a, b) => metres(field, f.at, a.at) - metres(field, f.at, b.at))[0]!, ways = waysFrom(field, s, f.at, { through: true }), taken = takenBy(s, f), spot = [...ways.cost].filter(([i]) => !taken.has(i) && beside(field, s, i, t.at)).sort((a, b) => a[1] - b[1])[0];
    // No getting at them: not left standing in the open for it.
    return (spot ? toward(g, f, spot[0]) : hide(g, f, 12)) ?? { do: "done" };
  }
  // Whoever they are there to look after, kept close by.
  const by = aim.kind === "guard" ? fighter(g, aim.who) : undefined;
  if (by && by !== f && (!by.down || by.team !== f.team)) {
    if ((by.team === f.team ? metres(field, f.at, by.at) > 4.5 : f.at !== by.at && !beside(field, s, f.at, by.at)) || field.squares[f.at]!.level !== field.squares[by.at]!.level) { const o = toward(g, f, by.at); if (o) return o; }
    return { do: "done" };
  }
  const room = aim.room !== undefined ? field.rooms[aim.room] : undefined, inRoom = room && field.squares[f.at]!.room === room.id, full = new Set(s.fighters.filter((x) => x !== f && !x.down && (x.team === f.team || known[x.id]?.now)).map((x) => x.at)), free = (i: number) => !field.squares[i]!.thing?.solid && !full.has(i);
  if (aim.kind === "hold" && inRoom && f.stride < 1.5) { const to = f.small || f.big ? post(g, f, room) : null, m = to !== null ? toward(g, f, to) : null; if (m) return m; }
  if (aim.kind === "hold" && inRoom) return onWatch(f);
  // The nearest square of a room they can get to.
  const cost = waysFrom(field, s, f.at, { through: true }).cost;
  const into = (r: Room): number | undefined => {
    let best: number | undefined, least = Infinity;
    for (const i of r.squares) { const c = cost.get(i); if (c === undefined || c >= least || !free(i)) continue; const v = c + (choke(g, i) ? 4 : 0); if (v < least) { least = v; best = i; } }
    return best;
  };
  // The last of a side in a room that is won by holding it stays there: no going after a noise, or to the fallen, a round from winning (the spy's second year, 30 December 2026).
  const keeps = aim.kind === "take" && !!inRoom && s.goal?.room === room.id && s.goal.team === f.team && !s.fighters.some((x) => x !== f && x.team === f.team && able(x) && !x.shaken && x.id !== s.ward && field.squares[x.at]!.room === room.id);
  // Somebody of ours down and bleeding within reach, and we have the medikit.
  const fallen = hurt.filter((x) => (cost.get(x.at) ?? 99) < 24)[0];
  if (fallen && !keeps) { const m = toward(g, f, fallen.at); if (m) return m; }
  // Going for a room together: to where they gather, and wait there for the rest.
  const plan = aim.kind === "take" && !inRoom ? planned(g, f.team) : null;
  if (plan?.stage === "gather" && going(g, f.team).includes(f)) {
    const from = waysFrom(field, s, plan.at, { through: true }).cost, d = from.get(f.at) ?? Infinity;
    if (d <= GATHERED) return onWatch(f);
    const spot = [...from].filter(([i, c]) => c <= GATHERED && free(i) && cost.has(i) && field.squares[i]!.room !== aim.room).sort((x, y) => x[1] - y[1])[0], m = spot ? toward(g, f, spot[0]) : null;
    if (m) return m;
  }
  // What we came for, lying where it was dropped: to there, and not only into the room.
  const lies = aim.kind === "take" && f.team === 0 ? s.fetch?.at : undefined;
  const signs = [...Object.entries(known).filter(([id, c]) => !fighter(g, id)!.down && s.round - c.round <= 5).map(([, c]) => ({ at: c.at, round: c.round })), ...s.noise[f.team].filter((n) => s.round - n.round <= 3).map((n) => ({ at: field.rooms[n.room]!.squares.find((i) => cost.has(i) && free(i)) ?? -1, round: n.round }))].filter((x) => x.at >= 0 && x.at !== f.at && !line(field, s, f.at, x.at)).sort((a, b) => b.round - a.round);
  const goals = [...(aim.kind === "hold" || keeps ? [] : signs.slice(0, 1).map((x) => x.at)), ...(lies !== undefined && !byFetch(g, f.at) ? [...waysFrom(field, s, lies, { through: true, most: 9 }).cost.keys()].filter((i) => free(i) && i !== f.at).slice(0, 6) : room && !inRoom ? [into(room) ?? -1].filter((i) => i >= 0) : [])];
  // In the room they came for and it isn't won: whoever holds it is round a corner of it. Look there, or stay.
  if (!goals.length && room && inRoom && aim.kind === "take") {
    const round = room.squares.filter((i) => cost.has(i) && free(i) && !line(field, s, f.at, i)).sort((x, y) => cost.get(x)! - cost.get(y)!)[0];
    if (round === undefined) return { do: "done" };
    goals.push(round);
  }
  // Ours with nothing else to go on: whoever the ship's sensors show, the nearest first.
  if (!goals.length && f.team === 0 && s.scan) {
    const told = shown(g), at = [...told.people.map((x) => under(field, x.at)), ...[...told.rooms].flatMap((r) => field.rooms[r]!.squares.filter((i) => cost.has(i)).sort((x, y) => cost.get(x)! - cost.get(y)!).slice(0, 1))];
    goals.push(...at.filter((i) => cost.has(i) && i !== f.at).sort((x, y) => cost.get(x)! - cost.get(y)!).slice(0, 1));
  }
  // With nothing to go on, a room nobody of theirs has looked over, or the one longest left: the nearest, but each with their
  // own leaning, so they don't all go to the same one (and one who sets off for a room gets there).
  if (!goals.length) {
    const lean = s.fighters.filter((x) => x.team === f.team && !x.down).indexOf(f) >> 1, swept = s.swept[f.team], here = field.squares[f.at]!.room;
    // The rest of a room begun on first: what of it nobody has seen, if they can get to it.
    const rest = (r: Room) => (s.unseen[f.team][r.id] ?? []).filter((i) => i !== f.at && cost.has(i) && free(i)).sort((x, y) => cost.get(x)! - cost.get(y)!)[0];
    const next = field.rooms.map((r) => ({ r, more: rest(r) })).map(({ r, more }) => ({ r, more, at: more ?? (r.id === here ? undefined : into(r)) })).filter((x) => x.at !== undefined)
      .map((x) => ({ at: x.at!, last: x.more === undefined && s.unseen[f.team][x.r.id] ? s.been[f.team][x.r.id] ?? -1 : swept[x.r.id] ?? -1, d: cost.get(x.at!)! + (x.r.id === here ? 0 : 12 * ((x.r.id + lean) % 3)) })).sort((x, y) => x.last - y.last || x.d - y.d).slice(0, 4);
    // More than one, as somebody of ours may be standing at the door to the first.
    goals.push(...next.map((x) => x.at));
  }
  for (const to of goals) { const m = toward(g, f, to); if (m) return m; }
  return { do: "done" };
}

/** What an animal does on its turn (Core pp89-90): off, out of our sight and away; at whoever it can get to soonest; or it stands its ground until somebody comes too near. */
function prowl(g: Ground, f: Fighter): Order {
  const { field, s } = g, foes = s.fighters.filter((t) => t.team !== f.team && !t.down && s.known[f.team][t.id]?.now), locked = lockedWith(g, f), DONE = { do: "done" } as const;
  if (f.grip) return f.big ? { do: "grapple", at: f.grip, then: f.shaken ? "escape" : "weapon" } : DONE;
  if (f.spinning) return f.big || f.small ? { do: "steady" } : DONE;
  const spent = !f.small && !f.big && f.stride < 1.5, bite = (at: readonly Fighter[]): Order => (at.length && f.big ? { do: "strike", at: at.slice().sort((a, b) => Number(!!a.stunned) - Number(!!b.stunned) || b.hurt.END - a.hurt.END)[0]!.id } : DONE);
  if (f.shaken) {
    if (!foes.length && !s.fighters.some((e) => e.team !== f.team && able(e) && line(field, s, e.at, f.at))) return { do: "slink" };
    return (spent ? null : hide(g, f, 90)) ?? bite(locked);
  }
  if (locked.length) return bite(locked);
  if (spent || (foes.length && !f.fierce)) return DONE;
  const ways = waysFrom(field, s, f.at, { shut: barred(g, f) }).cost, taken = takenBy(s, f), free = (i: number) => !field.squares[i]!.thing?.solid && !taken.has(i);
  const at = foes.length ? [...ways].filter(([i]) => free(i) && foes.some((t) => beside(field, s, i, t.at))).sort((a, b) => a[1] - b[1])[0]?.[0] : undefined;
  if (at !== undefined) { const go = at === f.at ? null : toward(g, f, at); if (go) return go; return bite(foes.filter((t) => beside(field, s, f.at, t.at))); }
  // No getting at them (up in the air, or behind a shut door): out of their sight.
  if (foes.length) return hide(g, f, 30) ?? DONE;
  if (laired(s, f) && !f.fierce) return DONE;
  // Where it last saw one of us, or heard a shot.
  const signs = [...Object.values(s.known[f.team]).filter((c) => s.round - c.round <= 5).map((c) => c.at), ...s.noise[f.team].filter((n) => s.round - n.round <= 3).flatMap((n) => field.rooms[n.room]!.squares.filter((i) => ways.has(i)).slice(0, 1))];
  for (const i of signs) { const go = i !== f.at && ways.has(i) ? toward(g, f, i) : null; if (go) return go; }
  return DONE;
}

/** More orders than anyone can use in a turn (two a round for waiting): past it, their turn is ended. */
export const ORDERS = 24;
/** Play until it is over, both sides thinking for themselves, or `most` rounds. Returns whether an order was ever refused. */
export function playOut(g: Ground, most = 200): string[] {
  const refused: string[] = [];
  let turn = "", orders = 0;
  for (let n = 0; n < most * 200 && g.s.over === undefined && g.s.round <= most; n++) {
    const f = fighter(g, g.s.now);
    if (!f) break;
    const key = `${g.s.round}|${f.id}`;
    orders = key === turn ? orders + 1 : 0; turn = key;
    const o = able(f) && orders < ORDERS ? think(g) : ({ do: "done" } as const), no = play(g, o);
    if (orders === ORDERS) refused.push("going round in circles");
    if (no) { refused.push(`${JSON.stringify(o)}: ${no}`); act(g, { do: "done" }); }
  }
  return refused;
}
