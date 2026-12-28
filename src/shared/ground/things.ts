/** The arms, armour, tools and survival gear a ship or somebody aboard can own (docs/ground-combat.md, stage 2): what each is, costs, and where it is banned. */
import { ITEMS } from "@chargen/rules/equipment";
import type { CrewMember } from "../crew";
import { andList } from "../text";
import { ARMOURS, armourOf, BLADES, COMBAT_DRUGS, GRAV_BELT, MEDIKIT, SOFTSUIT, weaponOf, WEAPONS } from "./kit";

// ---- What there is to carry ----

/** Guns by how awkward they are aboard a ship (kit.ts Bulk). */
export type Kind = "small" | "medium" | "long" | "heavy" | "blades" | "grenades" | "armour" | "other" | "gear";
export const KIND_NAMES: Readonly<Record<Kind, string>> = { blades: "Melee weapons", small: "Small guns", medium: "Medium guns", long: "Long guns", heavy: "Heavy weapons", grenades: "Grenades", armour: "Armour and suits", other: "Medikits, drugs, sights, suppressors and grav belts", gear: "Tools, survival gear and sensors" };
export const GUNS: readonly Kind[] = ["small", "medium", "long"], ARMS: readonly Kind[] = ["blades", ...GUNS, "heavy"];
/** Something sold and carried. `mag`: a magazine for it, what another costs. */
export interface Thing { id: string; name: string; kind: Kind; tl: number; cost: number; kg: number; stats: string; ban: number; mag?: number }
/** No Law Level bans it. */
export const NEVER = 99;
export const LASER_SIGHT = "laser-sight", SUPPRESSOR = "suppressor";
/** Whether a suppressor goes on it (Core p135): any slug thrower that isn't automatic. */
export const suppressible = (id: string): boolean => { const w = weaponOf(id); return w.range > 0 && w.skill === "Gun Combat" && w.spec === "slug" && !w.traits.auto; };
/** A magazine for a weapon, as the locker counts it. */
export const magOf = (weapon: string): string => `mag:${weapon}`;

/**
 * The Law Level that bans a thing (Core p256), those above it banning it too. House reading, where the table names a kind
 * and not a weapon: rockets and fragmentation grenades are its explosives; plasma and fusion guns its energy weapons;
 * machine guns, launchers, gauss and advanced combat rifles and the other grenades its military weapons; the assault
 * rifle and autorifle its light assault weapons; pistols its concealable ones. A vacc suit is safety gear, never banned. Combat drugs are among
 * the illegal drugs of the Trade Goods table (61-65), banned wherever there is any law.
 */
function banLevel(id: string): number {
  const a = armourOf(id);
  if (a) return /^battle-dress/.test(id) ? 1 : /^combat-armour/.test(id) ? 2 : /^flak/.test(id) ? 3 : /^cloth/.test(id) ? 4 : id === "mesh" ? 5 : a.sealed ? NEVER : 8;
  if (id in MEDIKIT || id === LASER_SIGHT || id === SUPPRESSOR) return NEVER;
  if (id === COMBAT_DRUGS) return 1;
  if (id === GRAV_BELT) return NEVER;
  const w = weaponOf(id);
  if (/^(rocket-launcher|frag-grenade)/.test(id)) return 1;
  if (w.laser || /^[fp]ghp|^plasma|^arc-field/.test(id)) return 2;
  if (w.skill === "Heavy Weapons" || w.thrown || /^(gauss-rifle|advanced-combat-rifle)$/.test(id)) return 3;
  if (/^(submachine-gun|assault-rifle|autorifle)$/.test(id)) return 4;
  if (/^stun/.test(id) || w.spec === "blade") return 8;
  if (w.range === 0) return 9;
  return w.oneHanded ? 5 : id === "shotgun" ? 7 : 6;
}

const GEAR: Thing[] = ([
  // The Central Supply Catalogue's, where a ship's licence calls for one the Core Rulebook hasn't (pp10, 109, 120).
  ["survival-kit-tl5", "Survival Kit (TL5)", 5, 50, 5, "Four days' food, water, fire, a compass"], ["survival-kit-tl10", "Survival Kit (TL10)", 10, 100, 3, "Four days' food, water, fire, a compass"],
  ["bulkhead-patches", "Bulkhead Patches", 10, 150, 0, "Hold a breach for 4D hours"], ["iris-valve-opener", "Iris Valve Opener", 10, 200, 3, "Cranks a valve with no power, in 1D minutes"],
  ["portable-airlock", "Portable Airlock", 9, 1000, 8, "For two in vacc suits"],
] as const).map(([id, name, tl, cost, kg, stats]) => ({ id, name, kind: "gear" as const, tl, cost, kg, stats, ban: NEVER }));
/** Everything sold for going out on foot: the Core Rulebook's, and what a ship must carry to keep her licence. */
export const THINGS: ReadonlyMap<string, Thing> = new Map([...ITEMS, SOFTSUIT, ...BLADES].flatMap((i): Thing[] => {
  const w = WEAPONS.get(i.id), kind: Kind | null = ARMOURS.has(i.id) ? "armour" : i.id in MEDIKIT || i.id === LASER_SIGHT || i.id === SUPPRESSOR || i.id === COMBAT_DRUGS || i.id === GRAV_BELT ? "other" : ["toolkit", "survival", "sensor"].includes(i.category) ? "gear"
    : !w ? null : w.thrown ? "grenades" : w.range === 0 ? "blades" : w.skill === "Heavy Weapons" ? "heavy" : w.bulk === "hand" ? "small" : w.bulk === "carbine" ? "medium" : "long";
  return kind ? [{ id: i.id, name: i.name, kind, tl: i.tl, cost: i.cost, kg: i.kg ?? 0, stats: i.stats ?? "", ban: kind === "gear" ? NEVER : banLevel(i.id), ...(w?.magazine && w.reload ? { mag: w.reload } : {}) }] : [];
}).concat(GEAR).map((t) => [t.id, t]));
/** What a weapon's shots come in: an energy weapon has a power pack, one of its own (Core p128). */
export const loadName = (weapon: string): string => (weaponOf(weapon).spec === "energy" ? "power pack" : "magazine");
/** What the locker calls an item, a magazine for one included; and its price. */
export function lockerItem(id: string): { name: string; cost: number; tl: number; ban: number } | undefined {
  const mag = id.startsWith("mag:"), t = THINGS.get(mag ? id.slice(4) : id);
  // A launcher's magazine is six fragmentation grenades (kit.ts), which are banned before it is.
  return t && (mag ? t.mag === undefined ? undefined : { name: `${t.name} ${loadName(t.id)}`, cost: t.mag, tl: t.tl, ban: /launcher/.test(t.id) ? 1 : t.ban } : t);
}

// ---- What somebody owns ----

/** A thing's plain name in a record: Char-Gen calls a power pack a magazine too, and reads these. */
const inRecord = (id: string): string => lockerItem(id)!.name.replace(/ power pack$/, " magazine");
const BY_NAME = [...THINGS.keys()].flatMap((id) => [id, ...(THINGS.get(id)!.mag !== undefined ? [magOf(id)] : [])]).map((id) => ({ id, name: inRecord(id) })).sort((a, b) => b.name.length - a.name.length);
/** Whether a line of somebody's record is a thing of this name: by itself, or with what it does after it. */
export const isCalled = (text: string, name: string): boolean => { const t = text.toLowerCase(), n = name.toLowerCase(); return t === n || t.startsWith(`${n} (`); };
/** The thing a line of somebody's record is ("Cutlass (Range Melee, Dmg 3D)"), as crew.ts keeps possessions, by item. */
export function thingCalled(text: string): string | undefined {
  if (!called.has(text)) called.set(text, BY_NAME.find((x) => isCalled(text, x.name))?.id);
  return called.get(text);
}
const called = new Map<string, string | undefined>();
/** The line for one in somebody's record. */
export const recordOf = (id: string): string => { const t = THINGS.get(id); return t?.stats ? `${t.name} (${t.stats})` : inRecord(id); };
/** What somebody owns of use on foot, by item: what they mustered out with and what they have bought. */
export const owned = (m: Pick<CrewMember, "benefits">): string[] => (m.benefits?.possessions ?? []).flatMap((p) => thingCalled(p) ?? []);
/** Two counts of things added. */
export const added = (a: Readonly<Record<string, number>> | undefined, b: Readonly<Record<string, number>>): Record<string, number> => { const out = { ...a }; for (const [k, n] of Object.entries(b)) out[k] = (out[k] ?? 0) + n; return out; };
export const counted = (ids: readonly string[]): Record<string, number> => ids.reduce<Record<string, number>>((t, id) => ({ ...t, [id]: (t[id] ?? 0) + 1 }), {});
/** "2 × Blade and Shotgun" */
export const listed = (c: Readonly<Record<string, number>>): string => andList(Object.entries(c).map(([id, n]) => `${n > 1 ? `${n} × ` : ""}${lockerItem(id)?.name ?? id}`));
