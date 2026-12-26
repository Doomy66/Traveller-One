/** The crew, and anyone else Char-Gen makes, as fighters; and what they bring with them. */
import type { CrewMember } from "../crew";
import { currentPhys, physOf, type Hit, type Phys } from "../injury";
import { ehexDigit, skillOf } from "../skills";
import { personKey } from "../looks";
import { armourOf, weaponOf, type Kit } from "./kit";
import { newFighter, type Fighter, type Team } from "./fight";

/** Whether they are trained to wear it: a sealed suit asks for Vacc Suit at some level (Core p100), and untrained is DM-3 to everything. */
export const wears = (m: Pick<CrewMember, "skills">, id: string | undefined): boolean => { const a = armourOf(id); return !!a && (a.needs === undefined || skillOf(m, "Vacc Suit") >= a.needs); };

/** How well somebody uses a weapon: their skill with it, untrained at -3. */
export const skillWith = (m: Pick<CrewMember, "skills">, id: string): number => { const w = weaponOf(id); return skillOf(m, w.skill, w.spec || undefined); };

/** What a weapon does on average, to choose between two they use as well. */
export const hits = (id: string): number => { const d = weaponOf(id).damage; return d ? d.n * 3.5 + d.plus : 0; };

/** How good each is in a fight, to say who goes first: the best of their gun and melee skills, then toughness; the badly hurt last. */
export const fightingWorth = (m: CrewMember): number => (Math.min(...Object.values(currentPhys(m))) <= 2 ? -100 : 0) + Math.max(skillOf(m, "Gun Combat"), skillOf(m, "Melee")) * 10 + currentPhys(m).END + currentPhys(m).DEX;

/** What a fight cost somebody, as a wound for their record: over what they had lost when it began. Null if nothing. */
export function costOf(f: Fighter, was: Readonly<Record<Phys, number>>): Hit | null {
  const cost = (k: Phys) => Math.max(0, (f.down === "dead" ? f.chars[k] : f.hurt[k]) - was[k]), spread = { STR: cost("STR"), DEX: cost("DEX"), END: cost("END") }, dmg = spread.STR + spread.DEX + spread.END;
  // What first aid in the fight has seen to isn't seen to again after it.
  const raw = Math.min(dmg, f.raw ?? (f.aided ? 0 : dmg));
  return dmg ? { name: f.name, dmg, spread, ...(raw < dmg ? { raw } : {}) } : null;
}

export function fighterOf(m: CrewMember, team: Team, at: number, kit: Kit, id = `${team}:${m.name}`): Fighter {
  const d = (i: number) => ehexDigit(m.upp[i]), p = physOf(m), w = m.wounds;
  const who = { name: m.name, lookKey: personKey(m), upp: m.upp, age: m.age, gender: m.gender, species: m.species, post: m.post };
  return newFighter({ id, name: m.name, team, at, kit, who, skills: m.skills, chars: { ...p, INT: d(3), EDU: d(4), SOC: d(5) }, ...(w ? { hurt: { STR: w.STR, DEX: w.DEX, END: w.END }, came: { STR: w.STR, DEX: w.DEX, END: w.END } } : {}) });
}
