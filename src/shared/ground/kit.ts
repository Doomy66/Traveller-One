/**
 * Arms and armour (Core pp98-134), read from Char-Gen's equipment list, whose figures are a line of text ("Range 10m,
 * Dmg 3D-3, Mag 15 (Cr10)"), into numbers a fight can use. The Core Rulebook's kit, and the Central Supply Catalogue's advanced blades (docs/ground-combat.md).
 */
import { ITEMS, type Item } from "@chargen/rules/equipment";
import { SPECIES } from "@chargen/rules/species";
import { charDM } from "../injury";
import { skillNow, type Skilled } from "../skills";
import { readSettings } from "../settings";
import { BREEDS } from "./breeds";

export interface Dice { n: number; plus: number; /** Destructive (Core p78, "2DD"): the total times 10. */ destructive?: true }
/** How awkward a weapon is aboard a ship (High Guard p131): pistols and blades not at all, the rest DM-1, -2 and -4. */
export type Bulk = "hand" | "carbine" | "long" | "heavy";
export const ABOARD_DM: Readonly<Record<Bulk, number>> = { hand: 0, carbine: -1, long: -2, heavy: -4 };
export interface Traits {
  ap?: number; auto?: number; blast?: number; bulky?: true; veryBulky?: true; scope?: true; smart?: true; stun?: true;
  zeroG?: true; radiation?: true; /** DM to parrying with it (rapier), or skill added (shield). */ parry?: number; shield?: true;
  /** The lowest Tech Level of weapon that can parry it: an arc-field's own, and none at all for a Smasher (Central Supply Catalogue pp131, 134). */ parriedBy?: number;
}
export interface Weapon {
  id: string; name: string; tl: number; cost: number; kg: number;
  skill: string; spec: string;
  /** Metres, or 0 for a weapon of the hand. */
  range: number;
  damage: Dice | null;
  /** Shots, or 0 for one that needs no loading; and what another magazine costs. */
  magazine: number; reload: number;
  traits: Traits; bulk: Bulk;
  /** Fired with one hand, so usable locked in close combat (Core p76). */
  oneHanded: boolean;
  laser: boolean; thrown: boolean; pellets: boolean;
  cloud?: "smoke" | "aerosol";
}
export interface Armour {
  id: string; name: string; tl: number; cost: number; kg: number;
  protection: number; /** Against lasers, where that differs. */ vsLaser?: number; rad: number;
  /** The Vacc Suit level it needs (Core p100), if any. */
  needs?: number;
  /** Sealed, with its own air. */
  sealed: boolean;
  /** Aboard ship (High Guard p131): combat armour DM-1 to physical actions, battle dress DM-2. */
  cramped: 0 | -1 | -2;
  powered: boolean;
  /** What battle dress adds to its wearer's STR and DEX (Core p100), for everything but taking damage. */
  boost?: { STR: number; DEX: number };
}

export function readDice(text: string): Dice | null {
  const m = /^(\d+)(DD?)([+-]\d+)?$/.exec(text.trim());
  return m ? { n: Number(m[1]), plus: Number(m[3] ?? 0), ...(m[2] === "DD" ? { destructive: true as const } : {}) } : null;
}
export const diceText = (d: Dice): string => `${d.n}${d.destructive ? "DD" : "D"}${d.plus ? (d.plus > 0 ? `+${d.plus}` : `−${-d.plus}`) : ""}`;

const ONE_HAND = /pistol|revolver|stunner/i, MIDDLING = /carbine|accelerator|submachine/i;

function readWeapon(i: Item): Weapon | null {
  const s = i.stats ?? "", skill = /^(.+?)(?: \((.+)\))?$/.exec(i.skill ?? "");
  if (!skill || !["Gun Combat", "Melee", "Heavy Weapons", "Athletics"].includes(skill[1]!) || skill[2] === "vehicle") return null;
  // A launcher does what its grenade does (Core p133): a frag grenade's, 5D and Blast 9.
  const launcher = /Dmg As grenade/i.test(s);
  const r = /Range (Melee|([\d.]+)m)/.exec(s), mag = /Mag (\d+)(?: \(Cr(\d+)\))?/.exec(s), dmg = /Dmg ([^,]+)/.exec(s)?.[1] ?? "";
  const num = (re: RegExp) => { const m = re.exec(s); return m ? Number(m[1]) : undefined; };
  const traits: Traits = {};
  for (const [k, v] of [["ap", num(/\bAP (\d+)/)], ["auto", num(/\bAuto (\d+)/)], ["blast", num(/\bBlast (\d+)/)], ["parry", num(/Parry DM\+(\d+)/)]] as const) if (v) traits[k] = v;
  for (const [k, re] of [["veryBulky", /Very Bulky/], ["bulky", /(?<!Very )Bulky/], ["scope", /Scope/], ["smart", /Smart/], ["stun", /\bStun\b/], ["zeroG", /Zero-G/], ["radiation", /Radiation/], ["shield", /when parrying/]] as const) if (re.test(s)) traits[k] = true;
  if (/Smasher/.test(s)) traits.parriedBy = Infinity; else if (/Arc-field/.test(s)) traits.parriedBy = i.tl;
  if (launcher) traits.blast = 9;
  const melee = skill[1] === "Melee", thrown = i.category === "grenade", oneHanded = melee ? !traits.bulky && i.id !== "staff" : ONE_HAND.test(i.name);
  // A launcher is loaded with grenades (Core p132): frag ones, at Cr30 each.
  return {
    id: i.id, name: i.name, tl: i.tl, cost: i.cost, kg: i.kg ?? 0, skill: skill[1]!, spec: skill[2] ?? "",
    range: melee ? 0 : Number(r?.[2] ?? 0), damage: launcher ? { n: 5, plus: 0 } : readDice(dmg), magazine: mag ? Number(mag[1]) : 0, reload: launcher && mag ? Number(mag[1]) * 30 : Number(mag?.[2] ?? 0),
    traits, oneHanded: oneHanded || thrown, laser: /laser/i.test(i.name), thrown, pellets: i.id === "shotgun",
    bulk: melee || thrown || oneHanded ? "hand" : i.category === "heavy" ? "heavy" : MIDDLING.test(i.name) ? "carbine" : "long",
    ...(i.id === "smoke-grenade" ? { cloud: "smoke" as const } : i.id === "aerosol-grenade" ? { cloud: "aerosol" as const } : {}),
  };
}

function readArmour(i: Item): Armour | null {
  const m = /Protection \+(\d+)(?: \((?:\+(\d+) )?vs\. lasers only\))?/.exec(i.stats ?? "");
  if (!m) return null;
  // Reflec is "+10 (vs. lasers only)": nothing against the rest. Ablat "+1 (+6 vs. lasers only)".
  const only = /^Protection \+\d+ \(vs/.test(i.stats!), both = /STR\/DEX \+(\d+)/.exec(i.stats!), str = both ?? /STR \+(\d+)/.exec(i.stats!), dex = both ?? /DEX \+(\d+)/.exec(i.stats!), needs = /Requires Vacc Suit (\d+)/.exec(i.stats!), rad = /Rad (\d+)/.exec(i.stats!);
  return {
    id: i.id, name: i.name, tl: i.tl, cost: i.cost, kg: i.kg ?? 0, protection: only ? 0 : Number(m[1]),
    ...(only ? { vsLaser: Number(m[1]) } : m[2] ? { vsLaser: Number(m[2]) } : {}), rad: Number(rad?.[1] ?? 0),
    ...(needs ? { needs: Number(needs[1]) } : {}), sealed: !!needs,
    cramped: /^battle-dress/.test(i.id) ? -2 : /^combat-armour/.test(i.id) ? -1 : 0, powered: /^battle-dress/.test(i.id),
    ...(str || dex ? { boost: { STR: Number(str?.[1] ?? 0), DEX: Number(dex?.[1] ?? 0) } } : {}),
  };
}

/** The Central Supply Catalogue's advanced blades (p135; the user's, 27 December 2026), written as Char-Gen writes the Core Rulebook's. */
export const BLADES: readonly Item[] = ([
  ["arc-field-weapon", "Arc-Field Weapon", 14, "5D+2", 4, 25000, "AP 30, Arc-field"], ["monofilament-axe", "Monofilament Axe", 12, "4D", 4, 3000, "AP 15, Bulky, Smasher"], ["monoblade", "Monoblade", 12, "3D", 1, 2500, "AP 10"],
  ["static-axe-tl12", "Static Axe (TL12)", 12, "4D+2", 4, 1000, "AP 8, Smasher"], ["static-blade-tl12", "Static Blade (TL12)", 12, "3D+2", 2, 900, "AP 6"], ["chaindrive-sword", "Chaindrive Sword", 10, "4D", 4, 500, "AP 2"],
] as const).map(([id, name, tl, dmg, kg, cost, traits]) => ({ id, name, category: "blade", tl, cost, kg, stats: `Range Melee, Dmg ${dmg}, ${traits}`, skill: "Melee (blade)", source: { book: "CSC", page: 135 } }));
const ARMS = [...ITEMS, ...BLADES].filter((i) => ["blade", "melee", "gun", "heavy", "grenade"].includes(i.category));
/** Bare hands, what comes to hand, and a gun swung as a club (Core pp76, 124). */
export const UNARMED: Weapon = {
  id: "unarmed", name: "Bare hands", tl: 0, cost: 0, kg: 0, skill: "Melee", spec: "unarmed", range: 0, damage: { n: 1, plus: 0 },
  magazine: 0, reload: 0, traits: {}, bulk: "hand", oneHanded: true, laser: false, thrown: false, pellets: false,
};
export const WEAPONS: ReadonlyMap<string, Weapon> = new Map([[UNARMED.id, UNARMED], ...ARMS.flatMap((i): [string, Weapon][] => { const w = readWeapon(i); return w ? [[w.id, w]] : []; })]);
/** The Central Supply Catalogue's emergency softsuit (p10), which every ship carries for her crew: air for four hours and no protection. */
export const SOFTSUIT: Item = { id: "emergency-softsuit", name: "Emergency Softsuit", category: "armour", tl: 10, cost: 2000, kg: 10, stats: "Protection +0, Requires Vacc Suit 0", source: { book: "CSC", page: 28 } };
export const ARMOURS: ReadonlyMap<string, Armour> = new Map([...ITEMS, SOFTSUIT].filter((i) => i.category === "armour").flatMap((i): [string, Armour][] => { const a = readArmour(i); return a ? [[a.id, a]] : []; }));
/** An animal's bite, and the hide or the casing of whatever isn't one of us (breeds.ts): never on sale, and never left for anybody to pick up. */
export const biteId = (breed: string): string => `bite:${breed}`;
export const hideId = (breed: string): string => `hide:${breed}`;
const BITES: ReadonlyMap<string, Weapon> = new Map(Object.values(BREEDS).flatMap((b): [string, Weapon][] => (b.bite ? [[biteId(b.id), { ...UNARMED, id: biteId(b.id), name: b.bite.name, spec: "natural", damage: { n: b.bite.dice, plus: 0 } }]] : [])));
const HIDES: ReadonlyMap<string, Armour> = new Map(Object.values(BREEDS).map((b): [string, Armour] => [hideId(b.id), { id: hideId(b.id), name: b.temper ? "its hide" : "its casing", tl: 0, cost: 0, kg: 0, protection: b.armour, rad: 0, sealed: true, cramped: 0, powered: false }]));
/** What a people are born with (Core pp45, 50), by its species in Char-Gen: an Aslan's dewclaw, a Vargr's bite. */
export const naturalId = (species: string): string => `natural:${species}`;
/** The claws whose arc-field runs down after so many rounds of a day, and what they are then (Central Supply Catalogue p56). */
export const ARC_CLAWS = "razor-claws-advanced", SPENT_CLAWS = "razor-claws-basic", ARC_ROUNDS = 10;
/** The implants that are weapons. */
export const IMPLANTED: readonly Weapon[] = [
  ...ITEMS.filter((i) => i.category === "augment" && i.skill).flatMap((i): Weapon[] => { const w = readWeapon(i); return w ? [i.id === ARC_CLAWS ? { ...w, traits: { ...w.traits, parriedBy: 14 } } : w] : []; }),
  ...(["dagger", "stunstick"] as const).map((of): Weapon => { const i = ITEMS.find((x) => x.id === `weapon-implant-${of}`)!; return { ...WEAPONS.get(of)!, id: i.id, name: i.name, tl: i.tl, kg: 0 }; }),
];
/**
 * Weapons that are part of somebody (the user's, 28 December 2026): implanted (Central Supply Catalogue pp54-57), and what
 * they were born with. Never kit: not on sale to the ship, in her locker or shared out, and nobody can knock one away.
 * The implants that are guns aren't here: they want loading.
 */
export const BUILT_IN: ReadonlyMap<string, Weapon> = new Map([...IMPLANTED,
  ...SPECIES.flatMap((s): Weapon[] => (s.natural ? [{ ...UNARMED, id: naturalId(s.id), name: s.natural.name, spec: "natural", damage: readDice(s.natural.damage) }] : [])),
].map((w) => [w.id, w]));
export const weaponOf = (id: string | undefined): Weapon => WEAPONS.get(id ?? "") ?? BUILT_IN.get(id ?? "") ?? BITES.get(id ?? "") ?? UNARMED;
export const armourOf = (id: string | undefined): Armour | undefined => ARMOURS.get(id ?? "") ?? HIDES.get(id ?? "");

/** First aid's DM with a medikit (Core p114), by its id, or undefined for anything else. */
export const MEDIKIT: Readonly<Record<string, number>> = { "medikit-tl8": 0, "medikit-tl10": 1, "medikit-tl12": 2, "medikit-tl14": 3 };

/** What one person has with them: armour worn, arms carried with the shots in each, and spare magazines by weapon. */
export interface Carried { weapon: string; shots: number; /** A laser sight fitted (Core p74). */ sight?: true; /** A suppressor on (Core p135). */ quiet?: true; /** The side it was taken from in a grapple. */ of?: 0 | 1 }
export interface Kit { armour?: string; arms: Carried[]; spare: Record<string, number>; grenades: Record<string, number>; medikit?: string; /** A dose of combat drugs. */ drugs?: boolean; /** A grav belt on (Core p118). */ belt?: boolean }
export const loaded = (id: string): Carried => ({ weapon: id, shots: weaponOf(id).magazine });

/** Somebody's characteristics as what they wear makes them: battle dress adds to STR and DEX, whatever they have lost of their own (Core p100). Not for taking damage. */
export function inArmour<P extends { STR: number; DEX: number }>(p: P, armour: string | undefined): P { const b = armourOf(armour)?.boost; return b ? { ...p, STR: Math.max(0, p.STR) + b.STR, DEX: Math.max(0, p.DEX) + b.DEX } : p; }

/** Cloth armour's Protection at TL10 (Core p99): what most people worth shooting at have on. */
export const CLOTH = 8;
/** The DM to everything somebody does in armour they haven't the Vacc Suit skill for (Core p100): what they are short by, or -3 with none at all. */
export const suitDM = (m: Skilled, armour: string | undefined): number => { const needs = armourOf(armour)?.needs, has = skillNow(m, "Vacc Suit"); return needs === undefined ? 0 : has < 0 ? -3 : Math.min(0, has - needs); };
/** The DM for using a Bulky or Very Bulky weapon at a STR (Core p79). */
export const bulkDM = (w: Weapon, STR: number): number => (w.traits.bulky && STR < 9 ? Math.min(0, charDM(STR) - 1) : w.traits.veryBulky && STR < 12 ? Math.min(0, charDM(STR) - 2) : 0);

/** What it weighs (Core p98): armour worn at a quarter, and battle dress nothing. */
export function weightOf(k: Kit): number {
  const a = armourOf(k.armour);
  return (a ? (a.powered ? 0 : a.kg / 4) : 0) + k.arms.reduce((t, c) => t + weaponOf(c.weapon).kg, 0) + Object.entries(k.grenades).reduce((t, [id, n]) => t + n * weaponOf(id).kg, 0) + (k.medikit ? 1 : 0) + (k.belt ? 6 : 0);
}

/** What somebody can carry without penalty, in kg (Core p98): STR and END, and their levels in Athletics (strength or endurance). Over it is DM-2 to all they do with their bodies. Twice as much, or no limit, by the player's setting (the user's, 26 December 2026). */
export const canCarry = (chars: { STR: number; END: number }, m: Skilled): number => CARRYING[readSettings().carrying] * bookCarry(chars, m);
const CARRYING = { book: 1, double: 2, ignore: Infinity } as const;
const bookCarry = (chars: { STR: number; END: number }, m: Skilled): number => Math.max(1, chars.STR + chars.END + Math.max(0, skillNow(m, "Athletics", "strength"), skillNow(m, "Athletics", "endurance")));

/**
 * What a ship's armoury holds (High Guard p58; the user's, 25 December 2026): a basic weapon for every melee and gun
 * skill, and basic armour, for all aboard. The blade and the slug thrower are High Guard's own picks for a boarding
 * party (cutlass, snub pistol), as is the laser pistol. `rifle`: for the marines aboard (p58, accelerator or gauss). Gun Combat (archaic) has no weapon in the Core list. Below a
 * weapon's Tech Level, the one before it.
 */
export function armoury(tl: number): { arms: { skill: string; spec: string; weapon: string }[]; armour: string; rifle?: string } {
  const first = (...ids: string[]) => ids.find((id) => weaponOf(id).tl <= tl);
  const rows: [string, string, string | undefined][] = [
    ["Melee", "blade", first("cutlass", "dagger")], ["Melee", "bludgeon", first("club")],
    ["Gun Combat", "slug", first("snub-pistol", "autopistol")], ["Gun Combat", "energy", first("laser-pistol-tl11", "laser-pistol-tl9", "stunner-tl8")],
  ];
  return { rifle: first("gauss-rifle", "accelerator-rifle", "assault-rifle", "rifle", "antique-rifle"), arms: rows.flatMap(([skill, spec, weapon]) => (weapon ? [{ skill, spec, weapon }] : [])), armour: tl >= 10 ? "cloth-tl10" : tl >= 7 ? "cloth-tl7" : "jack" };
}
/** How many a ton of armoury serves (High Guard p59): 25 crew, or five marines. */
export const ARMOURY_CREW_A_TON = 25, ARMOURY_MARINES_A_TON = 5;
export const COMBAT_DRUGS = "combat-drugs";
export const GRAV_BELT = "grav-belt";
/** And the rest of what a ton holds (High Guard p58: "grenades, combat drugs"), by item; the numbers are ours, since it gives none. */
export const armouryStock = (tl: number, tons: number): Record<string, number> => Object.fromEntries(([["stun-grenade", 7, 10], ["smoke-grenade", 6, 5], ["frag-grenade", 6, 5], [COMBAT_DRUGS, 10, 5]] as const).filter(([, at]) => tons > 0 && at <= tl).map(([id, , n]) => [id, n * tons]));
