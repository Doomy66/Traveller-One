/**
 * A boarding fought out on foot in place of the Core Rulebook's quick rule (p175), whenever the player chooses (the
 * user's, 25 December 2026): who and what is in it, taken from the fight between the ships, and what it came to, given
 * back to that fight (combat/engine.ts settleOnFoot). It is kept in the ship fight's own state, so it is saved half way.
 */
import { boardingBegun, run, settleOnFoot, type CombatState, type FootOutcome } from "../combat/engine";
import { foeOf, type FoeId } from "../combat/foes";
import { sensorsHit, type CombatShip, type Location } from "../combat/ships";
import { mindOf } from "../combat/targets";
import type { CrewMember } from "../crew";
import type { GameState } from "../game";
import { wound, type Phys } from "../injury";
import { SHIP } from "../ship";
import { passTime } from "../gameclock";
import type { Fight, Fighter, Ground } from "./fight";
import { armouryTons, issue } from "./locker";
import { camerasFor, scanFor } from "./shipscan";
import { costOf } from "./people";
import { boardingPlace, canGo, placeNamed, practice, type FoeKind, type Place } from "./practice";

/** A boarding being fought out on foot: whose, where (a design of the catalogue, or "" for wherever we are boarded), the fight, and what each of ours had lost when it began. */
export interface Foot { key: string; ours: boolean; place: string; s: Fight; before: Record<string, Record<Phys, number>>; lead: string }

/** What each foe's people are on foot, what each is called if not by that, and whether they are Vargr. */
const ON_FOOT: Readonly<Record<FoeId, { kind: FoeKind; called?: string; vargr?: true }>> = {
  pirates: { kind: "pirates" }, vargr: { kind: "pirates", called: "Corsair", vargr: true }, raiders: { kind: "pirates", called: "Raider" }, rebels: { kind: "rebels" }, terrorists: { kind: "rebels", called: "Terrorist" },
  zhodani: { kind: "marines" }, swordWorlds: { kind: "marines" }, patrol: { kind: "marines" }, hunters: { kind: "marines", called: "Hunter" }, inspectors: { kind: "marines", called: "Hunter" }, merchant: { kind: "crew" },
};

/** A boarding that can be fought out on foot now: whose it is, with whom, and where. */
export interface Aboard { key: string; ours: boolean; ship: CombatShip; foe: FoeId; kind: FoeKind; called?: string; vargr: boolean; tube: boolean; /** We drew them aboard, and place our people first. */ ready: boolean; n: number; strength: number; party: string[]; place: Place | null; note: string; foot?: Foot }
export function aboardNow(c: CombatState): Aboard | null {
  const b = boardingBegun(c);
  if (!b) return null;
  const foe = foeOf(b.kind.foe).id, on = ON_FOOT[foe], sh = b.ship, where = boardingPlace(b.ours ? { name: sh.name, design: sh.design ?? sh.type, tons: sh.tons } : undefined);
  return { key: b.key, ours: b.ours, ship: sh, foe, kind: on.kind, ...(on.called ? { called: on.called } : {}), vargr: !!on.vargr, tube: b.tube, ready: b.ready && !b.ours, n: sh.crew.fighters, strength: Math.max(0, Math.min(3, sh.crew.boarders.skill)), party: b.party, ...where, ...(b.foot ? { foot: b.foot } : {}) };
}

/** Our people as they are now, with the wounds this fight between the ships has given them so far; those who can still go. */
export function fitNow(c: CombatState, crew: readonly CrewMember[]): { all: CrewMember[]; fit: CrewMember[] } {
  const me = c.ships.player, gone = new Set([...(me.lost ?? []), ...(me.down ?? [])]);
  const all = crew.map((m) => (me.injuries ?? []).filter((h) => h.name === m.name && h.dmg > 0).reduce((x, h) => wound(x, h.dmg, "", h.spread).m, m));
  return { all, fit: canGo(all).filter((m) => !gone.has(m.name)) };
}

/** Begin it, with these of ours. The fight between the ships waits. */
export async function fightOnFoot(g: GameState, crew: readonly CrewMember[], names: readonly string[]): Promise<{ g: GameState; ground: Ground } | string> {
  const c = g.ship.combat, a = c && aboardNow(c);
  if (!c || !a || a.foot) return "There is no boarding to fight out.";
  if (!a.place) return a.note;
  if (a.n < 1) return "There is nobody aboard her who will fight.";
  const { all, fit } = fitNow(c, crew), going = fit.filter((m) => names.includes(m.name));
  if (!going.length) return "Nobody is going.";
  const had = issue(g.ship.locker, all, SHIP.tl, armouryTons(), going, false, true).of;
  const ground = await practice({ place: a.place, objective: a.ours ? "bridge" : "repel", foe: a.kind, strength: a.strength, count: a.n, ours: going, armoury: 0, kits: going.map((m) => had.get(m)!.kit), tl: a.ours ? a.ship.tl : Math.max(a.ship.tl, 8),
    seed: (c.seed ^ Math.imul(c.rolls + 1, 0x9e3779b1)) >>> 1, ...(a.called ? { called: a.called } : {}), ...(a.vargr ? { peoples: { aslan: 0, vargr: 1 } } : {}), tube: a.tube, ready: a.ready });
  if (a.ours) scanFor(ground, g, fit, going, "Adjacent", ground.s.dice, [sensorsHit(c.ships.player)]); else camerasFor(ground);
  const mine = ground.s.fighters.filter((f) => f.team === 0), lead = c.ships.player.roster?.duties.boarders.find((h) => mine.some((f) => f.name === h.name))?.name ?? mine[0]!.name;
  const foot: Foot = { key: a.key, ours: a.ours, place: a.ours ? a.place.name : "", s: ground.s, before: Object.fromEntries(mine.map((f) => [f.id, { ...f.hurt }])), lead };
  return { g: withFoot(g, foot), ground };
}
const withFoot = (g: GameState, foot: Foot): GameState => {
  const c = structuredClone(g.ship.combat!), p = [c, ...(c.wing ?? [])].find((x) => x.boarding);
  // The fight itself is shared, not copied: the screen plays on in it, and whatever saves the game saves it as it stands.
  if (p?.boarding) p.boarding.foot = foot;
  return { ...g, ship: { ...g.ship, combat: c } };
};

/** The one under way in a saved game, on its own ground; null if there is none, or the plan it was on has gone. */
export function footUnderWay(c: CombatState | undefined): { foot: Foot; ground: Ground; a: Aboard } | null {
  const a = c && aboardNow(c), foot = a?.foot;
  if (!a || !foot) return null;
  const place = foot.place ? placeNamed(foot.place) : boardingPlace().place;
  return place && foot.s.fighters.every((f) => f.at < place.field.squares.length) ? { foot, ground: { field: place.field, s: foot.s }, a } : null;
}

/** The ship's systems stray shots can put out (High Guard p133), by the room they are in. */
const SYSTEM: Readonly<Record<string, Location>> = { bridge: "bridge", powerPlant: "power", manoeuvre: "mdrive", jump: "jdrive", cargo: "cargo", fuel: "fuel" };
/** What the fight on foot came to, as the fight between the ships takes it. */
export function cameTo(foot: Foot, field: Ground["field"]): FootOutcome {
  const s = foot.s, mine = s.fighters.filter((f) => f.team === 0), theirs = s.fighters.filter((f) => f.team === 1), up = (x: Fighter[]) => x.filter((f) => !f.down).length;
  // Nobody left standing: the ship's own people keep her.
  const won = s.over === 0 || (s.over === "nobody" && !foot.ours && up(theirs) === 0);
  const hits = new Map<Location, number>();
  // A critical system damaged by a weapon of 4D or more (High Guard p133): Severity 1, or 2 from 6D or a blast; a system at most once.
  for (const d of s.damage) { const at = SYSTEM[field.rooms[d.room]?.kind ?? ""]; if (at && d.critical && d.grade !== "light") hits.set(at, Math.max(hits.get(at) ?? 0, d.grade === "wrecked" ? 2 : 1)); }
  return {
    won, rounds: s.round, lead: foot.lead,
    ours: mine.map((f) => {
      return { name: f.name, hit: costOf(f, foot.before[f.id]!), fate: f.down === "dead" ? "dead" : f.down === "out" ? "out" : f.down === "yielded" ? "taken" : f.down === "gone" ? "back" : "up" };
    }),
    theirs: { n: theirs.length, dead: theirs.filter((f) => f.down === "dead").length, held: theirs.filter((f) => f.down === "out" || f.down === "yielded" || (won && f.stunned && !f.down)).length },
    hits: [...hits].map(([at, severity]) => ({ at, severity })),
  };
}

/** The game with the fight as it now stands on the screen, to save it. */
export const footNow = (g: GameState, s: Fight): GameState => {
  const c = g.ship.combat!, at = <T extends Pick<CombatState, "boarding">>(p: T): T => (p.boarding?.foot ? { ...p, boarding: { ...p.boarding, foot: { ...p.boarding.foot, s } } } : p);
  return { ...g, ship: { ...g.ship, combat: { ...at(c), ...(c.wing ? { wing: c.wing.map(at) } : {}) } } };
};

/** It is over: what came of it given to the fight between the ships, which goes on to the player's next choice. */
export function footOver(g: GameState): GameState {
  const c0 = g.ship.combat, now = footUnderWay(c0);
  if (!c0 || !now || now.foot.s.over === undefined) return g;
  const c = structuredClone(c0);
  settleOnFoot(c, now.foot.key, cameTo(now.foot, now.ground.field));
  const after = run(c, mindOf(c)), next = { ...g, ship: { ...g.ship, combat: after } };
  return c0.training ? next : passTime(next, (after.minutes - c0.minutes) / 60);
}
/** Its plan has gone, so it can't go on: the quick rule settles the boarding after all. */
export function footLost(g: GameState): GameState {
  const c = structuredClone(g.ship.combat!);
  for (const p of [c, ...(c.wing ?? [])]) if (p.boarding) delete p.boarding.foot;
  return { ...g, ship: { ...g.ship, combat: c } };
}
