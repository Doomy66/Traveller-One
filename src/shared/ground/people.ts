/** The crew, and anyone else Char-Gen makes, as fighters; and what they bring with them. */
import { rolesOf, type CrewMember } from "../crew";
import { currentPhys, physOf, type Hit, type Phys } from "../injury";
import { partsOf, runningIn } from "../jacks";
import { augmentedSkill, ehexDigit, skillNow, skillOf, skillsNow } from "../skills";
import { personKey } from "../looks";
import { armourOf, biteId, BUILT_IN, hideId, loaded, MEDIKIT, naturalId, weaponOf, type Kit } from "./kit";
import { breedOf } from "./breeds";
import { aidDMs, newFighter, weaponDMs, type DMs, type Fighter, type Team } from "./fight";

/** Whether they are trained to wear it: a sealed suit asks for Vacc Suit at some level (Core p100), and untrained is DM-3 to everything. */
export const wears = (m: Pick<CrewMember, "skills">, id: string | undefined): boolean => { const a = armourOf(id); return !!a && (a.needs === undefined || skillNow(m, "Vacc Suit") >= a.needs); };

/** How well somebody uses a weapon: their skill with it, untrained at -3. */
export const skillWith = (m: Pick<CrewMember, "skills">, id: string): number => { const w = weaponOf(id); return skillNow(m, w.skill, w.spec || undefined); };

/** What a weapon does on average, to choose between two they use as well. */
export const hits = (id: string): number => { const d = weaponOf(id).damage; return d ? d.n * 3.5 + d.plus : 0; };

/** The implants that are weapons, by the name Char-Gen keeps them under. */
const IMPLANTS = [...BUILT_IN.values()].filter((w) => !w.id.startsWith(naturalId(""))).map((w) => ({ id: w.id, name: w.name.toLowerCase() }));
/**
 * The weapon somebody has with nothing in their hands, by item (kit.ts BUILT_IN): the best of their implants and what they
 * were born with, by how they use each and what it does, if any is better than their fists. An implant works in any
 * armour, since the Catalogue says nothing against it; a dewclaw or a bite is no use shut in a suit.
 */
export function builtIn(m: Pick<CrewMember, "skills"> & Partial<Pick<CrewMember, "species" | "benefits">>, armour?: string): string | undefined {
  const had = (m.benefits?.possessions ?? []).flatMap((p) => { const t = p.toLowerCase(); return IMPLANTS.find((x) => t === x.name || t.startsWith(`${x.name} (`))?.id ?? []; }), born = naturalId(m.species ?? "");
  const v = (id: string) => skillWith(m, id) * 3.5 + hits(id) + (weaponOf(id).traits.ap ?? 0) / 2, all = [...had, ...(BUILT_IN.has(born) && !armourOf(armour)?.sealed ? [born] : [])].sort((a, b) => v(b) - v(a));
  return all[0] !== undefined && v(all[0]) > v("unarmed") ? all[0] : undefined;
}

/** The crew as the kit page lists them and as they are fitted out, the first section choosing first (the user's, 26 December 2026): the marines, the gunners who can use a gun on foot, and everybody else. Each is in the first that fits. */
export const SECTIONS: readonly (readonly [name: string, is: (m: CrewMember) => boolean])[] = [
  ["Marines", (m) => rolesOf(m).includes("marine")],
  ["Gunners with gun skills", (m) => rolesOf(m).includes("gunner") && skillNow(m, "Gun Combat") >= 0],
  ["Others", () => true],
];
export const sectionOf = (m: CrewMember): number => SECTIONS.findIndex(([, is]) => is(m));
/** Wounded down to 2 or less in something; not somebody born that weak. */
const badlyHurt = (m: CrewMember): boolean => { const p = physOf(m), now = currentPhys(m); return (["STR", "DEX", "END"] as const).some((k) => now[k] <= 2 && now[k] < p[k]); };
/** Who picks their kit before whom, the highest first: by section, then the best fighters; the badly hurt after everybody. */
export const pickWorth = (m: CrewMember): number => fightingWorth(m) + (badlyHurt(m) ? 0 : (SECTIONS.length - 1 - sectionOf(m)) * 200);

/** How good each is in a fight, to say who goes first: the best of their gun and melee skills, then toughness; the badly hurt last. */
export const fightingWorth = (m: CrewMember): number => (badlyHurt(m) ? -100 : 0) + Math.max(skillNow(m, "Gun Combat"), skillNow(m, "Melee")) * 10 + currentPhys(m).END + currentPhys(m).DEX;

/** What a fight cost somebody, as a wound for their record: over what they had lost when it began. Null if nothing. */
export function costOf(f: Fighter, was: Readonly<Record<Phys, number>>): Hit | null {
  const cost = (k: Phys) => Math.max(0, (f.down === "dead" ? f.chars[k] : f.hurt[k]) - was[k]), spread = { STR: cost("STR"), DEX: cost("DEX"), END: cost("END") }, dmg = spread.STR + spread.DEX + spread.END;
  // What first aid in the fight has seen to isn't seen to again after it.
  const raw = Math.min(dmg, f.raw ?? (f.aided ? 0 : dmg));
  return dmg ? { name: f.name, dmg, spread, ...(raw < dmg ? { raw } : {}) } : null;
}

export function fighterOf(m: CrewMember, team: Team, at: number, kit: Kit, id = `${team}:${m.name}`): Fighter {
  const d = (i: number) => ehexDigit(m.upp[i]), p = physOf(m), w = m.wounds, fitted = augmentedSkill(m), implant = fitted && skillOf(m, fitted) >= 0 ? fitted : null, built = builtIn(m, kit.armour);
  // The programs in their jack for skills they have; those for skills they haven't are among their skills.
  const helped = Object.fromEntries(Object.entries(runningIn(m)).filter(([k]) => { const x = partsOf(k); return skillOf(m, x.name, x.spec) >= 0; }));
  const who = { name: m.name, lookKey: personKey(m), upp: m.upp, age: m.age, gender: m.gender, species: m.species, post: m.post };
  return newFighter({ id, name: m.name, team, at, kit, who, skills: skillsNow(m), ...(Object.keys(helped).length ? { helped } : {}), ...(implant ? { implant } : {}), ...(built ? { built } : {}), chars: { ...p, INT: d(3), EDU: d(4), SOC: d(5) }, ...(w ? { hurt: { STR: w.STR, DEX: w.DEX, END: w.END }, came: { STR: w.STR, DEX: w.DEX, END: w.END } } : {}) });
}

/** An animal or a robot (breeds.ts): its Hits kept as END, and nothing it does goes by a characteristic. A robot is strong enough for its own gun. */
export function beastOf(breed: string, id: string, name: string, at: number): Fighter {
  const b = breedOf({ breed })!, seven = { STR: b.gun ? 9 : 7, DEX: 7, END: b.hits, INT: 7, EDU: 7, SOC: 7 };
  return newFighter({ id, name, breed, team: 1, at, skills: b.skills, chars: seven, nerve: b.gun ? "never" : "open", kit: { armour: hideId(breed), arms: [b.gun ? loaded(b.gun) : { weapon: biteId(breed), shots: 0 }], spare: b.gun ? { [b.gun]: 3 } : {}, grenades: {} } });
}

/** What somebody adds to a roll with a weapon or a medikit in what they wear, by the fight's own sums: their skill, and the DM of the characteristic it goes with (the user's, 27 December 2026). */
export const usedWith = (m: CrewMember, id: string, armour: string | undefined): DMs => { const f = fighterOf(m, 0, 0, { armour, arms: [], spare: {}, grenades: {} }); return id in MEDIKIT ? aidDMs(f) : weaponDMs(f, weaponOf(id)); };
