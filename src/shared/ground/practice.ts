/**
 * A practice fight on foot (Sensors, Combat training; the user's, 25 December 2026): a ship's floor plan, an objective
 * and an enemy, our own crew as they are, and nothing of it kept. Nobody is hurt and nothing is used up.
 */
import { parse } from "@shipdesign/io/save";
import { DESIGNS, SHIP, readShipChoice } from "../ship";
import { rollApplicants, type CrewMember } from "../crew";
import { currentPhys, physDown } from "../injury";
import type { Peoples } from "../peoples";
import { rng } from "../seeded";
import { skillOf } from "../skills";
import { SIDES, type Field } from "./field";
import { PLACES } from "./places";
import { shipField } from "./shipground";
import { posts, reachedFrom } from "./sight";
import { armourOf, loaded, weaponOf, type Kit } from "./kit";
import { issue } from "./locker";
import { fighterOf } from "./people";
import { look, setDown, startFight, type Aim, type Fight, type Fighter, type Ground } from "./fight";

// ---- The ground ----

/** A plan as ground: `main`, the most of it that can be walked between; `fault`, why it won't do to fight on. */
export interface Place { name: string; field: Field; main: ReadonlySet<number>; fault: string | null;
  /** For a place built, not a ship: where people come in, and the two rooms worth taking. */ built?: { ways: number[]; goals: { name: string; room: number }[] } }
const places = new Map<string, Place | null>();
/** The biggest ship laid out as ground, tons, as if a bigger one had no plan: a dreadnought of 500,000 takes half a minute, with the game stopped. */
const BIGGEST = 100_000;
/** A design's plan (its text) as ground, by the name asked for, worked out once; null with no plan. */
export function placeOf(name: string, text: string): Place | null {
  const key = `${name}\n${text}`, had = places.get(key);
  if (had !== undefined) return had;
  let p: Place | null = null;
  try {
    const design = parse(text), field = design && design.hull.tons <= BIGGEST ? shipField(name, design.floorPlan) : null;
    if (field) {
      const free = field.squares.filter((s) => !s.thing?.solid), done = new Set<number>();
      let main = new Set<number>();
      for (const s of free) if (!done.has(s.i)) { const got = new Set(reachedFrom(field, s.i).keys()); for (const i of got) done.add(i); if (got.size > main.size) main = got; }
      const bridge = field.rooms.some((r) => r.kind === "bridge" && r.squares.some((i) => main.has(i)));
      const fault = !bridge ? "her bridge can't be reached" : main.size < free.length * 0.6 ? "much of her can't be reached" : main.size < 30 ? "she is too small" : null;
      p = { name, field, main, fault };
    }
  } catch { p = null; }
  places.set(key, p);
  return p;
}

/** The catalogue's version of a design: the one of its name, or whose name hers has in it (or the other way), the nearest in size. */
function catalogued(name: string, tons: number): { name: string; text: string } | undefined {
  const n = name.toLowerCase();
  return DESIGNS.filter((d) => { const k = d.name.toLowerCase(); return k === n || n.includes(k) || k.includes(n); }).sort((a, b) => Number(b.name.toLowerCase() === n) - Number(a.name.toLowerCase() === n) || Math.abs(a.tons - tons) - Math.abs(b.tons - tons))[0];
}

/**
 * Our ship as ground: her own plan as it is now, however she has been modified; the catalogue's for her class if she has
 * none or there is something wrong with it (the user's, 25 December 2026). `note` says so.
 */
export function ourPlace(): { place: Place | null; note: string } {
  const text = readShipChoice().design, own = placeOf(SHIP.name, text);
  if (own && !own.fault) return { place: own, note: "" };
  const why = own ? `Something is wrong with the ${SHIP.name}'s floor plan: ${own.fault}.` : `The ${SHIP.name} has no floor plan.`;
  const other = catalogued(SHIP.type, SHIP.tons), cat = other && other.text !== text ? placeOf(other.name, other.text) : null;
  return cat && !cat.fault ? { place: cat, note: `${why} The catalogue's ${other!.name} is used.` } : { place: null, note: `${why} Choose another ship.` };
}
/** The catalogue ship nearest in size whose plan is fit to fight on: her decks stand in where a ship has no plan that is (house rule 21). */
const standIn = (tons: number): Place | null => { for (const d of [...DESIGNS].sort((a, b) => Math.abs(a.tons - tons) - Math.abs(b.tons - tons) || a.name.localeCompare(b.name))) { const p = placeOf(d.name, d.text); if (p && !p.fault) return p; } return null; };
/** A ship to fight a boarding on: ours (`her` not given), or one of theirs by her design or class and size. */
export function boardingPlace(her?: { name: string; design: string; tons: number }): { place: Place | null; note: string } {
  if (!her) { const p = ourPlace(); if (p.place) return p; const other = standIn(SHIP.tons); return { place: other, note: other ? `${p.note.replace(" Choose another ship.", "")} The ${other.name}'s decks stand in for hers.` : p.note }; }
  const d = catalogued(her.design, her.tons), own = d ? placeOf(d.name, d.text) : null;
  if (own && !own.fault) return { place: own, note: "" };
  const other = standIn(her.tons);
  return { place: other, note: other ? `There is no good floor plan of a ${her.design}: the ${other.name}'s decks stand in for hers.` : `There is no floor plan of a ${her.design}.` };
}
/** The designs with a floor plan, by name, whether or not it is fit to fight on (placeOf says): quick, as reading every plan is not. */
export const withPlans = (): string[] => DESIGNS.filter((d) => d.tons <= BIGGEST && /"cells":\s*\{\s*"/.test(d.text)).map((d) => d.name);
/** A design of the catalogue as ground. */
export const placeNamed = (name: string): Place | null => { const d = DESIGNS.find((x) => x.name === name); return d ? placeOf(name, d.text) : null; };
/** Those fit to fight on, and those whose plan has something wrong with it: for testing plans, as it reads them all. */
export function planned(): { good: string[]; bad: { name: string; fault: string }[] } {
  const all = DESIGNS.map((d) => placeOf(d.name, d.text)).filter((p): p is Place => !!p);
  return { good: all.filter((p) => !p.fault).map((p) => p.name), bad: all.filter((p) => p.fault).map((p) => ({ name: p.name, fault: p.fault! })) };
}

/** One of the places that aren't ships (places.ts), laid out by its seed. */
export function placeBuilt(id: string, seed: number, tons: number): Place | null {
  const p = PLACES.find((x) => x.id === id), key = `${id}|${seed}|${tons}`;
  if (!p) return null;
  let had = places.get(key);
  if (!had) { const { field, ways, goals } = p.make(seed, tons); places.set(key, had = { name: p.name, field, main: new Set(reachedFrom(field, ways[0]!).keys()), fault: null, built: { ways, goals } }); }
  return had;
}

// ---- What for, and against whom ----

export type Objective = "bridge" | "engineering" | "clear" | "repel";
export const OBJECTIVES: readonly { id: Objective; name: string; text: string }[] = [
  { id: "bridge", name: "Take the bridge", text: "You come in by the airlock. End a round with someone on the bridge and nobody there able to stop them." },
  { id: "engineering", name: "Take engineering", text: "You come in by the airlock. End a round with someone in the engine room and nobody there able to stop them." },
  { id: "clear", name: "Clear the ship", text: "You come in by the airlock. They are all over the ship: put every one of them out of the fight." },
  { id: "repel", name: "Repel boarders", text: "They come in by the airlock, after your bridge. Stop them all." },
];

/** What there is to do at a place: aboard a ship as above, elsewhere by the rooms worth taking there. */
export function objectivesOf(p: Place | null): typeof OBJECTIVES {
  const b = p?.built;
  if (!b) return OBJECTIVES;
  const [first, second] = b.goals.map((g) => g.name) as [string, string], held = (what: string) => `End a round with someone in ${what} and nobody there able to stop them.`;
  return [
    { id: "bridge", name: `Take ${first}`, text: `You come in from outside. ${held(first)}` }, { id: "engineering", name: `Take ${second}`, text: `You come in from outside. ${held(second)}` },
    { id: "clear", name: "Clear the place", text: "You come in from outside. They are all over the place: put every one of them out of the fight." }, { id: "repel", name: "Hold it", text: `They come in from outside, after ${first}. Stop them all.` },
  ];
}

export type FoeKind = "crew" | "security" | "rebels" | "pirates" | "marines" | "toughs" | "soldiers" | "elite";
interface Outfit { name: string; /** What they carry beside a gun, if not a dagger. */ blade?: "cutlass"; /** Whether each carries a radio, so that one call tells them all (the user's, 25 December 2026); the rest can only shout. */ radio?: true; /** What each is called: "Pirate 2". */ one: string; /** Their morale (Companion p6: 2 to 12 or so), before how experienced they are. */ mrl: number; text: string; arms: string[][]; armour: string[]; grenades?: string; /** One in so many carries one. */ throwers?: number;
  /** One in so many has these instead. */ heavy?: { every: number; arm: string; armour: string } }
/** What each kind carries (house rule 6: who they are, by the ship's Tech Level): one from each list, the first the ship's Tech Level has. */
export const FOES: Readonly<Record<FoeKind, Outfit>> = {
  crew: { name: "A merchant's crew", one: "Crew", mrl: 5, text: "pistols and cutlasses, no armour", arms: [["snub-pistol", "revolver"], ["cutlass"], ["shotgun"], ["autopistol"], ["stunner-tl8", "revolver"]], armour: [] },
  security: { name: "Ship's security", one: "Guard", radio: true, mrl: 7, text: "submachine guns and stunners, cloth armour", arms: [["submachine-gun"], ["stunner-tl12", "stunner-tl10", "stunner-tl8"], ["submachine-gun"], ["shotgun"]], armour: ["cloth-tl10", "cloth-tl7"] },
  rebels: { name: "Rebels", one: "Rebel", mrl: 8, text: "rifles and pistols, flak jackets", arms: [["rifle"], ["autopistol"], ["autorifle", "rifle"], ["revolver"]], armour: ["flak-jacket-tl8", "flak-jacket-tl7"], grenades: "frag-grenade", throwers: 5 },
  pirates: { name: "Pirates", one: "Pirate", blade: "cutlass", mrl: 6, text: "pistols, shotguns, laser carbines and cutlasses, cloth armour", arms: [["autopistol"], ["shotgun"], ["laser-carbine-tl9", "autopistol"], ["submachine-gun"]], armour: ["cloth-tl7", "jack"], grenades: "frag-grenade", throwers: 6 },
  marines: { name: "Marines", one: "Marine", blade: "cutlass", radio: true, mrl: 10, text: "gauss or accelerator rifles, combat armour", arms: [["gauss-rifle", "accelerator-rifle", "assault-rifle"], ["accelerator-rifle", "assault-rifle"]], armour: ["combat-armour-tl12", "combat-armour-tl10", "cloth-tl7"], grenades: "stun-grenade", throwers: 4 },
  toughs: { name: "Toughs", one: "Tough", mrl: 4, text: "pistols and clubs, no armour", arms: [["revolver"], ["club"], ["autopistol", "revolver"]], armour: [] },
  soldiers: { name: "Soldiers", one: "Soldier", radio: true, mrl: 8, text: "assault rifles and laser carbines, cloth armour", arms: [["assault-rifle", "autorifle"], ["laser-carbine-tl11", "laser-carbine-tl9", "assault-rifle"]], armour: ["cloth-tl10", "flak-jacket-tl8", "cloth-tl7"], grenades: "frag-grenade", throwers: 5 },
  elite: { name: "Elite troops", one: "Trooper", blade: "cutlass", radio: true, mrl: 11, text: "gauss rifles and combat armour, and about one in eight in battle dress with a plasma gun", arms: [["gauss-rifle", "accelerator-rifle", "assault-rifle"], ["accelerator-rifle", "assault-rifle"]], armour: ["combat-armour-tl12", "combat-armour-tl10", "cloth-tl7"], grenades: "frag-grenade", throwers: 4, heavy: { every: 8, arm: "pghp-13", armour: "battle-dress-tl13" } },
};
export const STRENGTHS: readonly { level: number; name: string }[] = [{ level: 0, name: "Green (skill 0)" }, { level: 1, name: "Trained (skill 1)" }, { level: 2, name: "Veterans (skill 2)" }, { level: 3, name: "Elite (skill 3)" }];

export interface Setup { place: Place; objective: Objective; foe: FoeKind; strength: number; count: number; ours: readonly CrewMember[]; armoury: number; tl: number; seed: number; /** What each of ours has, in their order; without it, what suits them. */ kits?: Kit[];
  /** What each of them is called, if not by their kind; what people they are; and whether whoever comes aboard comes through a breaching tube. */ called?: string; peoples?: Peoples; tube?: boolean; /** We were waiting for them: nobody comes aboard until ours are where we want them. */ ready?: boolean }

/** Those of ours who can go: alive, conscious, aboard and willing. */
export const canGo = (crew: readonly CrewMember[]): CrewMember[] => crew.filter((m) => !m.dead && !m.away && !m.refusing && !physDown(currentPhys(m)));

/** What each of ours has if it isn't said: the best of their own, an armoury's of so many tons, and a cutlass, a vacc suit and a medikit such as any ship has. */
export const autoKits = (ours: readonly CrewMember[], tons: number, tl: number, aboard = true): Kit[] => {
  const n = ours.length, bare = ours.map(({ outfit: _o, ...m }) => m), had = issue({ cutlass: n, [tl >= 12 ? "vacc-suit-tl12" : tl >= 10 ? "vacc-suit-tl10" : "vacc-suit-tl8"]: n, [tl >= 10 ? "medikit-tl10" : "medikit-tl8"]: 1 }, bare, tl, tons, undefined, false, aboard).of;
  return bare.map((m) => had.get(m)!.kit);
};

/** What the `i`th of a kind carries, at a Tech Level. */
export function theirKit(foe: FoeKind, i: number, tl: number): Kit {
  const f = FOES[foe], pick = (ids: readonly string[]) => ids.find((id) => (weaponOf(id).id === id ? weaponOf(id).tl : armourOf(id)?.tl ?? 99) <= tl), big = f.heavy && i % f.heavy.every === f.heavy.every - 1 ? f.heavy : null, arm = (big && pick([big.arm])) ?? pick(f.arms[i % f.arms.length]!) ?? "cutlass", armour = (big && pick([big.armour])) ?? pick(f.armour);
  const w = weaponOf(arm);
  return { ...(armour ? { armour } : {}), arms: [loaded(arm), ...(w.range ? [loaded(f.blade ?? "dagger")] : [])], spare: w.magazine ? { [arm]: 3 } : {}, grenades: f.grenades && i % f.throwers! === f.throwers! - 1 ? { [f.grenades]: 1 } : {} };
}

/** How good the `i`th of theirs is, where most are of a `skill`: whoever leads them, and one in five, a level better. */
export const levelIn = (skill: number, i: number, leads: boolean): number => Math.min(4, skill + (leads || i % 5 === 4 ? 1 : 0));
/** What they carry, in a suit over it if they are `out` where there is nothing to breathe. */
export const suited = (kit: Kit, out: boolean): Kit => (out ? { ...kit, armour: "vacc-suit-tl12" } : kit);
/** One of theirs, no better in a fight than the place's people are: below 0, never trained. */
export function noBetter(m: CrewMember, level: number): CrewMember {
  const skills = { ...m.skills };
  for (const k of ["Gun Combat", "Heavy Weapons", "Melee", "Tactics"]) { const had = skills[k]; if (!had) continue; if (level < 0) delete skills[k]; else skills[k] = { ...had, level: Math.min(had.level, level), specs: Object.fromEntries(Object.entries(had.specs).map(([s, l]) => [s, Math.min(l, level)])) }; }
  return { ...m, skills };
}

/** Somebody Char-Gen rolled as one of the enemy: at least `level` with all they carry, able to wear what they have on, and, leading, as good at that. */
export function enemyOf(m: CrewMember, e: { id: string; name: string; at: number; kit: Kit; level: number; leads: boolean }): Fighter {
  const skills = { ...m.skills }, suit = armourOf(e.kit.armour)?.needs;
  const atLeast = (skill: string, spec: string | undefined, level: number) => { if (level < 0 || skillOf({ skills }, skill, spec) >= level) return; const had = skills[skill] ?? { level: 0, specs: {} }; skills[skill] = spec && level > 0 ? { ...had, specs: { ...had.specs, [spec]: level } } : { ...had, level: Math.max(had.level, level) }; };
  for (const c of e.kit.arms) atLeast(weaponOf(c.weapon).skill, weaponOf(c.weapon).spec, e.level);
  if (suit !== undefined) atLeast("Vacc Suit", undefined, suit);
  if (e.leads) { atLeast("Tactics", "military", e.level); atLeast("Leadership", undefined, e.level); }
  return fighterOf({ ...m, name: e.name, skills }, 1, e.at, e.kit, e.id);
}

/** Make the fight: the enemy rolled by Char-Gen as fighting people, at least as good as asked with what they carry, both sides set down, ready to begin. */
export async function practice(o: Setup): Promise<Ground> {
  const { field, main } = o.place, random = rng("practice", o.seed), rolled = await rollApplicants("marine", o.seed, o.peoples ?? null, o.count);
  const free = (i: number) => main.has(i) && !field.squares[i]!.thing;
  const room = (kinds: string[]) => { for (const k of kinds) { const r = field.rooms.filter((x) => x.kind === k && x.squares.some((i) => main.has(i))).sort((a, b) => b.squares.length - a.squares.length)[0]; if (r) return r; } return undefined; };
  const at = o.place.built, bridge = at ? field.rooms[at.goals[0]!.room]! : room(["bridge"])!, goal = o.objective !== "engineering" ? bridge : at ? field.rooms[at.goals[1]!.room]! : room(["powerPlant", "manoeuvre", "jump"]) ?? bridge;
  const goalAt = goal.squares.find((i) => main.has(i))!, away = reachedFrom(field, goalAt);
  // The way in: an outer door of hers, the farthest from what they are after; else the hold; else wherever is farthest.
  const locks = field.doors.filter((d) => d.outer).map((d) => d.between[0]![0]).filter((i) => main.has(i) && field.squares[i]!.room !== goal.id), hold = room(["cargo"])?.squares.filter((i) => main.has(i)) ?? [];
  // Of a built place's ways in, one that leads somewhere: rocks can wall in any but the first.
  const ways = at?.ways.filter((i) => main.has(i) && field.squares[i]!.room !== goal.id) ?? [], lock = at ? ways[Math.floor(random() * ways.length)] ?? at.ways[0]! : [...(locks.length ? locks : hold.length ? hold : main)].sort((a, b) => (away.get(b) ?? 0) - (away.get(a) ?? 0))[0]!;
  // A breaching tube goes through her hull anywhere (High Guard): house rule 20, as near as half the way from the lock.
  const hull = (i: number) => { const q = field.squares[i]!; return free(i) && q.room !== goal.id && SIDES.some(([x, y]) => field.at(q.level, q.x + x, q.y + y) < 0); };
  const entry = (o.tube ? [...main].filter((i) => hull(i) && (away.get(i) ?? 0) >= (away.get(lock) ?? 0) / 2).sort((a, b) => away.get(a)! - away.get(b)!)[0] : undefined) ?? lock;
  const { near: nearTo } = posts(field, random), near = (i: number, n: number, ok: (j: number) => boolean = () => true) => nearTo(i, n, (j) => main.has(j) && ok(j));
  // Never on the far side of a door in the very room they are after (playtest, 27 December 2026).
  const comeIn = near(entry, o.objective === "repel" ? o.count : o.ours.length, (j) => field.squares[j]!.room !== goal.id), goalRoom = (j: number) => field.squares[j]!.room === goal.id;
  const others = o.objective === "repel" ? o.ours.length : o.count, inside: number[] = [];
  // Those aboard: half where it matters, the rest about the ship, well clear of the way in.
  if (o.objective !== "clear") inside.push(...near(goalAt, Math.ceil(others / 2), goalRoom));
  const clear = reachedFrom(field, entry), rooms = field.rooms.filter((r) => r.squares.filter(free).length >= 2 && r.squares.some((i) => (clear.get(i) ?? 0) > 15));
  while (inside.length < others) { const r = rooms[Math.floor(random() * rooms.length)] ?? goal, got = near(r.squares.find((i) => main.has(i) && (clear.get(i) ?? 0) > 15) ?? goalAt, 1); if (!got.length) break; inside.push(...got); }
  const mine = o.objective === "repel" ? inside : comeIn, theirs = o.objective === "repel" ? comeIn : inside, aims: Record<string, Aim> = {}, kits = o.kits ?? autoKits(o.ours, o.armoury, o.tl, field.aboard);
  const fighters: Fighter[] = o.ours.slice(0, mine.length).map((m, i) => { const f = fighterOf(m, 0, mine[i]!, kits[i]!, `us${i}`); aims[f.id] = o.objective === "repel" ? { kind: goalRoom(f.at) ? "hold" : "take", room: goal.id } : o.objective === "clear" ? { kind: "hunt" } : { kind: "take", room: goal.id }; return f; });
  rolled.slice(0, theirs.length).forEach((m, i) => {
    const f = enemyOf(m, { id: `them${i}`, name: `${o.called ?? FOES[o.foe].one} ${i + 1}`, at: theirs[i]!, kit: theirKit(o.foe, i, o.tl), level: o.strength, leads: i === 0 }), r = field.squares[f.at]!.room;
    aims[f.id] = o.objective === "repel" ? { kind: "take", room: goal.id } : o.objective === "clear" ? (i % 2 ? { kind: "hunt" } : { kind: "hold", room: r }) : r === goal.id ? { kind: "hold", room: r } : { kind: "take", room: goal.id };
    fighters.push(f);
  });
  const with1 = { aims, morale: [null, { mrl: FOES[o.foe].mrl + o.strength, leader: "them0", tested: 0 }] as Fight["morale"], exits: (o.objective === "repel" ? [null, entry] : [entry, null]) as Fight["exits"], ...(o.objective === "clear" ? {} : { goal: { team: o.objective === "repel" ? 1 as const : 0 as const, room: goal.id } }) };
  if (!o.ready || o.objective !== "repel") return startFight(field, fighters, o.seed, with1);
  // Drawn aboard: ours are placed first, as for a place we were asked to hold (siteraid.ts defendFight), and then they come.
  const g = setDown(field, fighters.filter((f) => f.team === 0), o.seed, { ...with1, aims: Object.fromEntries(Object.entries(aims).filter(([id]) => !id.startsWith("them"))) });
  Object.assign(g.s, { waves: [{ fighters: fighters.filter((f) => f.team === 1), aims: Object.fromEntries(Object.entries(aims).filter(([id]) => id.startsWith("them"))), way: entry }], placing: true, quiet: { tick: 0, watch: {}, asleep: [], tried: {} }, mapped: field.squares.map((q) => q.i) });
  look(g, [0]);
  return g;
}
