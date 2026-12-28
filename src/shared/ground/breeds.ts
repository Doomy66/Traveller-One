/**
 * The animals and robots that live in ruins (ruins.ts; the user's, 27 December 2026), as the books give them: Hits in place of
 * STR, DEX and END, metres for each Minor Action, skills, attacks, traits and behaviour (Core pp84-90). Only data: what
 * they do with it is in fight.ts and brain.ts (prowl), and how many are met in dwellers.ts.
 */
import type { Skilled } from "../skills";

/** What an animal does when it knows of us (Core p90, the Fight or Flight table): 2D at or under `flee`, off; at `fight` or over, at us; between, it stands its ground. */
export interface Temper { flee: number; fight: number;
  /** It attacks only with surprise, and is off if it is surprised (a pouncer); only if there are more of them than it can see of us (a chaser); or, if we are the bigger, on this instead (a hunter). */
  surprise?: true; pack?: true; smaller?: number }
export interface Breed {
  id: string; /** "Carthus", to number them; and all of them. */ name: string; many: string;
  hits: number; /** Metres for a Minor Action. */ speed: number;
  skills: Skilled["skills"];
  /** An animal's bite or claws, D6; or the gun built into a robot. */
  bite?: { name: string; dice: number }; gun?: string;
  armour: number; /** Large (+) or Small (-): the DM to be shot at. */ size: number;
  /** DM to Initiative, for a fast or a slow metabolism. */
  quick?: number; keen?: true; camouflaged?: true;
  /** None, for a robot: it does as it was told, for ever. */
  temper?: Temper;
  /** How it looks, for the view in three dimensions: metres long and high, and its colour. */
  look: { long: number; high: number; colour: string; wheels?: true; /** Long and jointed, going along on its belly. */ worm?: true };
}

const at = (level: number, spec?: string) => (spec ? { level: 0, specs: { [spec]: level } } : { level, specs: {} });
const wild = (melee: number, recon: number, stealth?: number, dodge?: number): Skilled["skills"] => ({ Melee: at(melee, "natural"), Recon: at(recon), Athletics: dodge ? at(dodge, "dexterity") : at(0), ...(stealth !== undefined ? { Stealth: at(stealth) } : {}) });
const HUNTER: Temper = { flee: 5, fight: 6, smaller: 10 }, KILLER: Temper = { flee: 3, fight: 6 }, POUNCER: Temper = { flee: 5, fight: 6, surprise: true }, CHASER: Temper = { flee: 5, fight: 6, pack: true };

const ALL: readonly Breed[] = [
  // Reach Adventure 4 (Last Flight of the Amuar).
  { id: "amuar", name: "Amuar predator", many: "amuar predators", hits: 12, speed: 6, skills: wild(2, 1, 2, 2), bite: { name: "Bite", dice: 1 }, armour: 1, size: -1, camouflaged: true, temper: POUNCER, look: { long: 1.2, high: 0.6, colour: "#5d5a48" } },
  // Referee's Briefing 6 (Garden Worlds).
  { id: "boroznin", name: "Boroznin", many: "boroznin", hits: 28, speed: 5, skills: wild(1, 1), bite: { name: "Claws and bite", dice: 2 }, armour: 2, size: 0, camouflaged: true, temper: HUNTER, look: { long: 1.8, high: 0.9, colour: "#6b5a3e" } },
  { id: "khta", name: "Khta", many: "khta", hits: 28, speed: 10, skills: wild(1, 0, undefined, 2), bite: { name: "Bite", dice: 2 }, armour: 0, size: 0, temper: CHASER, look: { long: 1.9, high: 1.3, colour: "#7a6248" } },
  { id: "pseudosaur", name: "Pseudosaur", many: "pseudosaurs", hits: 65, speed: 9, skills: wild(2, 1), bite: { name: "Bite", dice: 4 }, armour: 6, size: 3, temper: KILLER, look: { long: 4.5, high: 2.4, colour: "#4f5a3c" } },
  // Reach Adventures 1 and 2 (Marooned on Marduk, Theories of Everything).
  { id: "garinaembreight", name: "Garinaembreight", many: "garinaembreights", hits: 29, speed: 12, skills: wild(1, 2, 1, 1), bite: { name: "Bite and claws", dice: 4 }, armour: 0, size: 0, keen: true, temper: POUNCER, look: { long: 2, high: 1, colour: "#8a7a5c" } },
  // The Traveller Companion (p95): long and sinuous, slimed, with a bony plate for a head. How it unnerves whoever sees it (Strange) is left out.
  { id: "nightmare", name: "Nightmare", many: "Alversen's nightmares", hits: 30, speed: 4, skills: wild(1, 0), bite: { name: "Bite", dice: 2 }, armour: 4, size: 1, temper: POUNCER, look: { long: 3.6, high: 0.75, colour: "#6b4a4a", worm: true } },
  // Glorious Empire.
  { id: "taokhekhiya", name: "Tao'khekhiya", many: "tao'khekhiyas", hits: 16, speed: 8, skills: wild(2, 2, 2), bite: { name: "Bite", dice: 2 }, armour: 6, size: 0, keen: true, temper: HUNTER, look: { long: 1.7, high: 0.7, colour: "#9a8660" } },
  // The Drinaxian Companion.
  { id: "thebun-lion", name: "Thebun lion", many: "Thebun lions", hits: 22, speed: 10, skills: wild(2, 1, 2), bite: { name: "Claws", dice: 2 }, armour: 8, size: 1, keen: true, temper: HUNTER, look: { long: 2.2, high: 1.2, colour: "#a0764a" } },
  // Core p86.
  { id: "carthus", name: "Carthus", many: "carthuses", hits: 28, speed: 13, skills: wild(3, 2, 2), bite: { name: "Bite", dice: 4 }, armour: 0, size: 1, quick: 2, keen: true, camouflaged: true, temper: HUNTER, look: { long: 1.6, high: 2.1, colour: "#c9c3b4" } },
  // Robots: Shadows of Sindal, twice, and the Drinaxian Companion.
  { id: "combat-robot", name: "Combat robot", many: "old combat robots", hits: 25, speed: 2, skills: { "Gun Combat": at(0), Recon: at(0) }, gun: "shotgun", armour: 6, size: 0, look: { long: 0.9, high: 1.7, colour: "#6e7276" } },
  { id: "guard-robot", name: "Guard robot", many: "guard robots", hits: 14, speed: 12, skills: { "Gun Combat": at(1, "slug"), Recon: at(1), Tactics: at(0) }, gun: "submachine-gun", armour: 3, size: 0, look: { long: 1, high: 1, colour: "#5f6a72", wheels: true } },
  { id: "security-robot", name: "Security robot", many: "security robots", hits: 26, speed: 5, skills: { "Gun Combat": at(1), Recon: at(1) }, gun: "laser-carbine-tl9", armour: 12, size: 0, look: { long: 0.7, high: 0.8, colour: "#7c7f82", wheels: true } },
];
export const BREEDS: Readonly<Record<string, Breed>> = Object.fromEntries(ALL.map((b): [string, Breed] => [b.id, b]));
export const breedOf = (f: { breed?: string }): Breed | undefined => BREEDS[f.breed ?? ""];
export const isAnimal = (f: { breed?: string }): boolean => !!breedOf(f)?.temper;
export const isRobot = (f: { breed?: string }): boolean => { const b = breedOf(f); return !!b && !b.temper; };
/** Metres a Minor Action takes somebody (Core p74: six, on foot). */
export const paceOf = (f: { breed?: string }): number => breedOf(f)?.speed ?? 6;
