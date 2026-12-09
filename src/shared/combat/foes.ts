/**
 * Who starts a fight (docs/design.md, Ship combat: beyond pirates). Pirates come from the Space Encounters
 * table's pirate results; its Hostile Vessel results (24, 51: "roll again for type", Core p155) are picked by
 * where the ship is in the Spinward Marches of 1105 (house rule): Zhodani and Sword Worlds patrols near their
 * borders, Vargr corsairs along the coreward edge (the Vargr Extents lie beyond it), and raiders, rebels and
 * terrorists anywhere.
 *
 * Each has its ships and crew, a temper (when it holds its fire, when it gives up) and what it wants:
 * - pirates: cargo and the cash aboard;
 * - corsairs: cargo and the cash aboard; they shoot harder and give up later;
 * - patrols: to search the ship; they seize contraband and fine, more if resisted;
 * - rebels: supplies (spare parts, half the fuel) and the cash aboard; amateurs, quick to quit;
 * - terrorists: to do harm; they never hold their fire, and a ship that gives in pays the cash aboard as a ransom.
 * Money: only the cash aboard, Cr10,000 and Cr1,000 a head (the user's, 9 December 2026: nobody carries millions in a
 * form a boarder can take). Before, a share of the account, 1D sixths of up to 24% (7 December 2026), took millions.
 *
 * Groups (house rule): some come with more than one ship (ships.ts wingOf): another of the band, the armed small
 * craft their ship carries launched as fighters, or a flight of fighters with a patrol. None of it swamps a weak
 * ship: the group's strength (firepower times toughness, ships.ts strengthOf) is held to a share of ours (`budget`).
 * The first ship always comes, as she always has; only those with her are held back.
 */
import { parsecs, type Universe, type World } from "../universe";

export type FoeId = "pirates" | "vargr" | "raiders" | "zhodani" | "swordWorlds" | "rebels" | "terrorists" | "merchant" | "patrol" | "hunters";

export interface Temper {
  /** They hold fire, but for aimed shots up close, once the target's hull is down to this (1: always; a patrol fires only to disable). */
  holdAt: number;
  /** They stop firing even up close once it's down to this (and board instead). */
  stopAt: number;
  /** They break off once their own hull is below this. */
  breakOff: number;
  /** The most turrets they fire in a round (after a prize, not a wreck; terrorists fire everything). */
  volley?: number;
}

export interface Foe {
  id: FoeId;
  /** "Vargr corsairs", "a Sword Worlds patrol": for the log and the screen. */
  label: string;
  /** What to call them in a sentence ("the corsairs"), and their ship ("the corsair"). */
  they: string;
  craft: string;
  /** Their hail, and what heaving to means. */
  hail: string;
  comply: string;
  /** The log's line for heaving to, where "let them take what they wanted" doesn't fit. */
  complied?: string;
  ships: readonly { name: string; weight: number }[];
  names: readonly string[];
  /** Crew skill: the lowest, and the chance of one level more. */
  skill: number;
  better: number;
  temper: Temper;
  /** What they take if they win. */
  /**
   * `credits`: above 0, they take the cash aboard, all of it (combat/game.ts cashAboard: Cr10,000 and Cr1,000 a head; the
   * user's, 9 December 2026). The figure itself no longer counts: it was the most of the account they took.
   */
  take: { cargo: boolean; credits: number; spares?: boolean; fuel?: number; search?: boolean; arrest?: boolean };
  /** Their answer when we demand they heave to (a ship we picked out of the traffic), if they refuse. */
  refuse?: string;
  /** Outcomes said their own way, "{ship}" for her name (combat/engine.ts outcomeText). */
  outcomes?: Partial<Record<string, string>>;
  /**
   * Who comes with the first ship: the chance of each further ship of theirs, one after another; the armed small
   * craft she carries, launched; a flight of fighters (a design, the chance, how many). The group's strength at most
   * `budget` times ours.
   */
  group?: { budget: number; more?: number[]; craft?: boolean; flight?: { name: string; chance: number; min: number; max: number; callsign: string } };
}

const PIRATE_SHIPS = [{ name: "Free Trader", weight: 4 }, { name: "Scout/Courier", weight: 3 }, { name: "Far Trader", weight: 2 }, { name: "Safari Ship", weight: 1 }, { name: "Corsair", weight: 1 }];

export const FOES: Readonly<Record<FoeId, Foe>> = {
  pirates: {
    id: "pirates", label: "Pirates", they: "the pirates", craft: "the pirate ship",
    hail: "Heave to and prepare to be boarded. Hand over your cargo and nobody gets hurt.",
    refuse: "No answer: she comes about, guns run out.",
    comply: "They take as much cargo as they can carry and the cash aboard; no shots fired",
    ships: PIRATE_SHIPS, names: ["Black Margin", "Lucky Strike", "Fair Wind", "Quiet Profit", "Red Ledger", "Last Chance", "Rimward Wolf", "Silent Partner", "Cutthroat Bargain", "Night Errand"],
    skill: 1, better: 0.4, temper: { holdAt: 0.7, stopAt: 0.4, breakOff: 2 / 3 }, take: { cargo: true, credits: 0.18 },
    group: { budget: 1.5, more: [0.25, 0.1], craft: true },
  },
  vargr: {
    id: "vargr", label: "Vargr corsairs", they: "the corsairs", craft: "the corsair",
    hail: "Cut your drive and open your hold. Do it now, or we open you.",
    comply: "They take as much cargo as they can carry and the cash aboard; no shots fired",
    ships: [{ name: "Corsair", weight: 3 }, { name: "Free Trader", weight: 2 }, { name: "Far Trader", weight: 1 }],
    names: ["Ghaerrou's Fang", "Rrugz", "Kforuzeng", "Aeknou Raider", "Thirsting Moon", "Uerrgh", "Long Hunt", "Gvoerz"],
    skill: 1, better: 0.5, temper: { holdAt: 0.6, stopAt: 0.3, breakOff: 0.5, volley: 2 }, take: { cargo: true, credits: 0.24 },
    // A pack: Vargr corsairs seldom hunt alone.
    group: { budget: 2, more: [0.5, 0.3], craft: true },
  },
  raiders: {
    id: "raiders", label: "Raiders", they: "the raiders", craft: "the raider",
    hail: "You're carrying something we want. Heave to, or we'll take it off your wreck.",
    comply: "They take as much cargo as they can carry and the cash aboard; no shots fired",
    ships: [{ name: "Corsair", weight: 2 }, { name: "Free Trader", weight: 2 }, { name: "Far Trader", weight: 2 }, { name: "Safari Ship", weight: 1 }],
    names: ["Iron Debt", "Grey Hound", "Harrow", "Starless", "Takeback", "Wolf's Share", "Unpaid Bill"],
    skill: 1, better: 0.5, temper: { holdAt: 0.6, stopAt: 0.3, breakOff: 0.5, volley: 2 }, take: { cargo: true, credits: 0.24 },
    group: { budget: 1.5, more: [0.3, 0.1], craft: true },
  },
  zhodani: {
    id: "zhodani", label: "a Zhodani patrol", they: "the Zhodani", craft: "the Zhodani patrol ship",
    hail: "Merchant vessel, this is a Zhodani Consulate patrol. Cut your drive and stand by for inspection.",
    comply: "They board and search the hold: contraband seized and fined, and the ship sent on its way",
    complied: "The ship heaved to for inspection.",
    ships: [{ name: "Patrol Corvette", weight: 1 }],
    names: ["Iezhdiapr", "Chtiavlats", "Shtiaplqie", "Zdiedl", "Vlezhdia", "Tlianzh"],
    skill: 2, better: 0.5, temper: { holdAt: 1, stopAt: 0.4, breakOff: 1 / 3, volley: 1 }, take: { cargo: false, credits: 0, search: true },
    group: { budget: 3, flight: { name: "Kia Heavy Fighter", chance: 0.35, min: 2, max: 3, callsign: "Iezhd" } },
  },
  swordWorlds: {
    id: "swordWorlds", label: "a Sword Worlds patrol", they: "the Sword Worlders", craft: "the Sword Worlds patrol ship",
    hail: "This is the Sword Worlds Confederation Navy. Heave to and prepare for inspection. You will not be warned again.",
    comply: "They board and search the hold: contraband seized and fined, and the ship sent on its way",
    complied: "The ship heaved to for inspection.",
    ships: [{ name: "Patrol Corvette", weight: 1 }],
    names: ["Hrafnkel", "Sigurd's Oath", "Tyrfing", "Gram", "Skofnung", "Hjalmar", "Dainsleif"],
    skill: 2, better: 0.5, temper: { holdAt: 1, stopAt: 0.4, breakOff: 1 / 3, volley: 1 }, take: { cargo: false, credits: 0, search: true },
    group: { budget: 3, flight: { name: "Wasp Heavy Fighter", chance: 0.35, min: 2, max: 3, callsign: "Valkyrie" } },
  },
  rebels: {
    id: "rebels", label: "Rebels", they: "the rebels", craft: "the rebel ship",
    hail: "In the name of the free people, heave to. We need fuel and parts, not your lives.",
    comply: "They take the spare parts, half the fuel and the cash aboard; no shots fired",
    ships: [{ name: "Free Trader", weight: 3 }, { name: "Far Trader", weight: 2 }, { name: "Safari Ship", weight: 1 }],
    names: ["Liberty", "Free Voice", "Long March", "Dawn Rising", "The People's Due", "Unbowed"],
    skill: 1, better: 0.25, temper: { holdAt: 0.7, stopAt: 0.4, breakOff: 0.75 }, take: { cargo: false, credits: 0.18, spares: true, fuel: 0.5 },
    group: { budget: 1.2, more: [0.15] },
  },
  terrorists: {
    id: "terrorists", label: "Terrorists", they: "the terrorists", craft: "the terrorists' ship",
    hail: "Your ship is ours. Heave to, or we burn it out of the sky.",
    comply: "They board and take hostages: the cash aboard paid in ransom",
    complied: "The ship heaved to; the terrorists came aboard and took hostages.",
    ships: [{ name: "Free Trader", weight: 2 }, { name: "Scout/Courier", weight: 2 }, { name: "Far Trader", weight: 1 }],
    names: ["Ashfall", "The Reckoning", "Cinder", "Last Word", "Martyr's Torch"],
    skill: 1, better: 0.4, temper: { holdAt: 0, stopAt: 0, breakOff: 0.5 }, take: { cargo: false, credits: 0.24 },
  },
  // Ships the player picks a fight with, out of the traffic (combat/targets.ts): merchants (and every other
  // civilian craft), who run or yield, and the system's patrols, who fight and arrest. A ship running dark with
  // no reason to is a pirate, and fights as pirates do.
  merchant: {
    id: "merchant", label: "a merchant", they: "her crew", craft: "the merchant",
    hail: "", comply: "", ships: [], names: [], skill: 0, better: 0.5,
    temper: { holdAt: 0, stopAt: 0, breakOff: 1 }, take: { cargo: false, credits: 0 },
    outcomes: {
      "pirates fled": "The {ship} got away.",
      "pirates disabled": "The {ship} was crippled and heaved to; we boarded her.",
      "pirates destroyed": "The {ship} was destroyed.",
      yielded: "The {ship} heaved to; we boarded her.",
      taken: "Our boarders took the {ship}.",
      "called off": "We broke off the attack on the {ship}.",
      escaped: "We got clear of the {ship}.",
    },
  },
  patrol: {
    id: "patrol", label: "the system patrol", they: "the patrol", craft: "the patrol ship",
    // Their hail when they come for a ship on the watch lists (law.ts); a fight we start has none.
    hail: "This is the system patrol. Your ship is named on the watch lists. Cut your drive and stand by to be boarded.",
    comply: "They board and arrest the crew: the case goes before the court",
    complied: "The ship heaved to; the patrol came aboard and arrested the crew.",
    refuse: "Negative. Cut your drive and stand by to be boarded. You are under arrest.",
    ships: [{ name: "Modular Cutter", weight: 2 }, { name: "Patrol Corvette", weight: 1 }],
    names: ["Vigilant", "Steadfast", "Warden", "Lawgiver", "Sentinel", "Keeper", "Constant", "Resolute"], skill: 2, better: 0.5,
    temper: { holdAt: 0.7, stopAt: 0.4, breakOff: 0.25, volley: 2 }, take: { cargo: false, credits: 0, arrest: true },
    // The system's own fighters, up from the highport, with the patrol ship.
    group: { budget: 3, flight: { name: "Rampart Light Fighter", chance: 0.3, min: 2, max: 4, callsign: "Lance" } },
    outcomes: {
      surrendered: "We surrendered; the patrol boarded and arrested the crew.",
      boarded: "The patrol's marines fought their way aboard and arrested the crew.",
      "pirates fled": "The {ship} broke off.",
      "pirates disabled": "The {ship} was disabled.",
      "pirates destroyed": "The {ship} was destroyed.",
      taken: "Our boarders took the patrol ship {ship}; her crew are our prisoners.",
      escaped: "We got clear of the patrol.",
    },
  },
  // Sent to hunt pirates after an attack provoked a response (law.ts): mercenaries or a world's own warships,
  // who want the crew alive for the court (and the bounty).
  hunters: {
    id: "hunters", label: "Pirate hunters", they: "the hunters", craft: "the hunters' ship",
    hail: "Pirate vessel, you are wanted for piracy. Heave to and surrender. We'd rather take you alive.",
    comply: "They board and arrest the crew: the case goes before the court",
    complied: "The ship heaved to; the hunters came aboard and arrested the crew.",
    ships: [{ name: "Patrol Corvette", weight: 3 }, { name: "Corsair", weight: 1 }, { name: "Gazelle", weight: 1 }],
    names: ["Retribution", "Long Arm", "Justice Done", "Nemesis", "Hound of Rhylanor", "Steel Warrant", "Pursuit"],
    skill: 2, better: 0.6, temper: { holdAt: 0.7, stopAt: 0.4, breakOff: 0.3, volley: 2 }, take: { cargo: false, credits: 0, arrest: true },
    group: { budget: 3, more: [0.35], craft: true },
    outcomes: {
      surrendered: "We surrendered; the hunters boarded and arrested the crew.",
      boarded: "The hunters fought their way aboard and arrested the crew.",
      "pirates fled": "The hunters broke off.",
      "pirates disabled": "The hunters' ship was disabled.",
      "pirates destroyed": "The hunters' ship was destroyed.",
      taken: "Our boarders took the hunters' ship; her crew are our prisoners.",
      escaped: "We got clear of the hunters.",
    },
  },
};

export const foeOf = (id: string | undefined): Foe => FOES[(id ?? "pirates") as FoeId] ?? FOES.pirates;

/**
 * A Hostile Vessel for where the ship is (house rule): weights by region, then one picked. `r` gives 0-1.
 * Near (within 3 parsecs) Zhodani or Zhodani-client worlds: Zhodani patrols; near the Sword Worlds: theirs; in the
 * coreward subsectors (rows 01-10): Vargr corsairs; anywhere: raiders, rebels (more among non-aligned and
 * client worlds) and terrorists.
 */
export function hostileFor(u: Universe, w: World, r: () => number): FoeId {
  const near = (prefixes: string[]) => u.worlds.some((x) => prefixes.some((p) => x.allegiance.startsWith(p)) && parsecs(w, x) <= 3);
  // Its row: the home sector's own, and in the whole galaxy, counted on from it (a sector coreward is 40 rows less).
  const row = w.hex.row;
  const weights: [FoeId, number][] = [
    ["zhodani", near(["Zh", "CsZh"]) ? 4 : 0],
    ["swordWorlds", near(["Sw"]) ? 4 : 0],
    ["vargr", row <= 10 ? 3 : 0],
    ["raiders", 2],
    ["rebels", /^(Na|Cs)/.test(w.allegiance) ? 2 : 1],
    ["terrorists", 1],
  ];
  const total = weights.reduce((t, [, n]) => t + n, 0);
  let x = r() * total;
  for (const [id, n] of weights) if ((x -= n) < 0) return id;
  return "raiders";
}

/** An outcome's text (combat/engine.ts OUTCOME_TEXT), worded for who it was. */
export function outcomeWords(text: string, foe: Foe): string {
  return text.replace(/the pirates/g, foe.they).replace(/The pirates/g, foe.they[0]!.toUpperCase() + foe.they.slice(1))
    .replace(/the pirate ship/g, foe.craft).replace(/The pirate ship/g, foe.craft[0]!.toUpperCase() + foe.craft.slice(1))
    .replace(/the pirates' sensors/g, `${foe.they}' sensors`);
}
