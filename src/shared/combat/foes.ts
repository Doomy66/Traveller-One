/**
 * Who starts a fight (docs/design.md, Ship combat: beyond pirates). Pirates come from the Space Encounters
 * table's pirate results; its Hostile Vessel results (24, 51) roll again for type (Core p155, encounters.ts
 * hostileType): pirates, or raiders flying the merchant or private ship that comes up. The region rule that picked
 * Zhodani and Sword Worlds patrols, Vargr corsairs, rebels and terrorists was dropped (the user's, 15 December
 * 2026); those foes stay defined here, for combat training and anything that names them.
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
 * The first ship always comes, as she always has; only those with her are held back. Pirates and raiders met by chance
 * size us up as well, and most leave a much stronger ship alone (combat/game.ts sizedUp).
 */
import { cap } from "../text";

export type FoeId = "pirates" | "vargr" | "raiders" | "zhodani" | "swordWorlds" | "rebels" | "terrorists" | "merchant" | "patrol" | "hunters" | "inspectors";

export interface Temper {
  /** They hold fire, but for aimed shots up close, once the target's hull is down to this (1: always; a patrol fires only to disable). */
  holdAt: number;
  /** They stop firing even up close once it's down to this (and board instead). */
  stopAt: number;
  /** They stop so only while their own hull is at least this (the law's heavier ships); left out, whatever it is. */
  soundAt?: number;
  /** They break off once their own hull is below this. */
  breakOff: number;
  /** They have come to destroy us, not to take us: no hail, no boarding, no called shots, and no surrender. */
  kill?: boolean;
  /** The most turrets they fire in a round (after a prize, not a wreck; terrorists fire everything). */
  volley?: number;
}

/**
 * The heavier ships the law sends once its usual ones have been beaten (fights.ts lawFleet): they fire everything. With our
 * hull down to 40% they stop and call on us once more, while their own is three quarters sound or better; hurt worse than
 * that they are in a proper fight, and keep firing (the user's, 17 December 2026).
 */
export const HEAVY_TEMPER: Temper = { holdAt: 0, stopAt: 0.4, soundAt: 0.75, breakOff: 0.2 };

/** Hunters whose power has given up on taking us alive (law.ts noQuarter; the user's, 17 December 2026). */
export const KILL_TEMPER: Temper = { holdAt: 0, stopAt: 0, breakOff: 0.2, kill: true };

/** A corsair base's ships after a raid that killed its people (basedefence.ts; the user's, 28 December 2026): there for our blood, and no giving in to them. They break off as raiders do. */
export const REVENGE_TEMPER: Temper = { holdAt: 0, stopAt: 0, breakOff: 0.5, kill: true };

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
  /** What heaving to means where their power takes no prisoners (law.ts noQuarter), if it differs (inspectors: a fit is fired on). */
  complyNoQuarter?: string;
  /** The log's line for heaving to, where "let them take what they wanted" doesn't fit. */
  complied?: string;
  ships: readonly { name: string; weight: number }[];
  names: readonly string[];
  /** Whose names their ships go by (shipnames.ts powerShipName): their own power's, or the space they are met in (combat/game.ts startPirates). */
  space?: string;
  /** Crew skill: the lowest, and the chance of one level more. */
  skill: number;
  better: number;
  /** Pirates only: the share of their crews who are veterans, every hand at skill 2 (pirateShip). */
  veterans?: number;
  temper: Temper;
  /**
   * What they take if they win. `credits`: above 0, they take the cash aboard, all of it (combat/game.ts cashAboard: Cr10,000 and Cr1,000 a head; the
   * user's, 9 December 2026). The figure itself no longer counts: it was the most of the account they took.
   */
  take: { cargo: boolean; credits: number; spares?: boolean; fuel?: number; search?: boolean; arrest?: boolean; /** Arrested only if they find we are who they are after (combat/inspect.ts). */ inspect?: boolean };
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

const PIRATE_SHIPS = [{ name: "Free Trader", weight: 4 }, { name: "Scout/Courier", weight: 3 }, { name: "Far Trader", weight: 2 }, { name: "Safari Ship", weight: 1 }, { name: "Corsair", weight: 3 }];

/** The ships of the pirates worth a Navy's trouble (PirateDanger 2): the Naval Intelligence jobs', and those who come in strength for a strong ship. */
const HEAVY_PIRATES = [{ name: "Gazelle Close Escort", weight: 3 }, { name: "Patrol Corvette", weight: 3 }, { name: "Mercenary Cruiser", weight: 2 }, { name: "Broadsword Mercenary Cruiser", weight: 1 }];

/** Those who come as a pack instead, three or four together with no bigger ship among them (the user's, 17 December 2026). */
export const PACK_SHIPS = [{ name: "Corsair", weight: 1 }, { name: "Patrol Corvette", weight: 1 }];

/**
 * A ship of a pack built to catch one as quick as ours, full of boarders, while the rest keep our guns busy (the user's, 28 December
 * 2026): one with more Thrust than we have, for a ship of Thrust `from` or better, as often as `chance` says. House rule.
 */
export const CATCHERS = { from: 3, chance: 1 / 3, ships: [{ name: "Patrol Corvette", weight: 1 }, { name: "Gazelle Close Escort", weight: 1 }] } as const;

/**
 * The Gremlin Strike Boat (the user's own warship; the user's, 22 December 2026), who may come in place of the rest where the
 * worst is to be expected: after a ship in our charge, or out of a corsair base roused against us. She overpowers most
 * ships, so only when we (and any ship flying with us) are near her match: her strength (ships.ts strengthOf) at most
 * `match` times ours. Then she comes as often as `chance` says. Claude's figures, from a hundred fights each: at 1.25 a
 * Broadsword with a ship in her charge is boarded one time in 25; at 1.3, alone, one in four.
 */
export const STRIKE_BOAT = { name: "Gremlin Strike Boat", match: 1.25, chance: 0.5 };

/** Whether a pirate's design is one of HEAVY_PIRATES, or the Gremlin. */
export const isHeavyPirate = (design: string): boolean => design === STRIKE_BOAT.name || HEAVY_PIRATES.some((s) => s.name === design);

/**
 * How dangerous the pirates are (the user's, 17 December 2026: they were too easy, with few Corsairs): 0 as they come, 1
 * near a corsair base or in an Amber or Red zone (corsair.ts pirateDanger), 2 in heavy ships. It settles their ships,
 * their crews and how many come together. Pirates and raiders only: nobody else is the worse for it.
 */
export type PirateDanger = 0 | 1 | 2;
export const inDanger = (foe: Foe, danger: PirateDanger = 0): Foe => (!danger || !foe.veterans ? foe : { ...foe, veterans: 1 / 3,
  ships: danger === 2 ? HEAVY_PIRATES : foe.ships.map((s) => (s.name === "Corsair" ? { ...s, weight: 2 * s.weight } : s)),
  ...(foe.group ? { group: { ...foe.group, more: foe.group.more?.map((p) => 2 * p) } } : {}) });
/** The company a pirate of this danger keeps: a heavy ship's consorts are ordinary ones. */
export const companyOf = (foe: Foe, danger: PirateDanger = 0): Foe => inDanger(foe, danger ? 1 : 0);

// Sent to hunt pirates after an attack provoked a response (law.ts): mercenaries or a world's own warships,
// who want the crew alive for the court (and the bounty).
const HUNTERS: Foe = {
  id: "hunters", label: "Pirate hunters", they: "the hunters", craft: "the hunters' ship",
  hail: "Pirate vessel, you are wanted for piracy. Heave to and surrender. We'd rather take you alive.",
  comply: "They board and arrest the crew: the case goes before the court",
  complied: "The ship heaved to; the hunters came aboard and arrested the crew.",
  ships: [{ name: "Patrol Corvette", weight: 3 }, { name: "Corsair", weight: 1 }, { name: "Gazelle", weight: 1 }],
  names: ["Retribution", "Long Arm", "Justice Done", "Nemesis", "Steel Warrant", "Pursuit", "Hard Reckoning", "Day in Court", "No Appeal", "Long Memory", "Writ of Hand", "Bloodhound", "Due Process", "Cold Trail", "Iron Verdict", "Last Summons", "Fair Warning", "Ransom Paid", "True Bill", "Grey Bailiff", "Hue and Cry", "Reward Notice", "Plain Duty", "Gallows Wind"],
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
};

/**
 * Hunters where nothing names us: an Advisory, but neither a Warning nor an extradition request that reaches here. They have
 * no right to arrest us out of hand, so they stop us for an inspection (combat/inspect.ts), and firing back when they
 * fire first is no offence (the user's, 17 December 2026). In all else they are hunters.
 */
const INSPECTORS: Foe = {
  ...HUNTERS, id: "inspectors",
  hail: "We're hunting a pirate, and you fit the description. Heave to and stand by to be inspected.",
  comply: "They come aboard, hold the ship up to the description on the Advisory and look for what was stolen: if either fits they arrest the crew, and if not they let us go",
  // At PRI 14 a fit isn't taken in: they cast off and open fire at Close (fights.ts standDown; the user's, 17 December 2026).
  complyNoQuarter: "They come aboard, hold the ship up to the description on the Advisory and look for what was stolen: if either fits they take no prisoners, but cast off and open fire at Close range; if not they let us go",
  complied: "The ship heaved to, and the hunters came aboard to inspect her.",
  take: { ...HUNTERS.take, inspect: true },
  outcomes: { ...HUNTERS.outcomes, surrendered: "We surrendered, and the hunters came aboard to inspect the ship.", boarded: "The hunters fought their way aboard." },
};

export const FOES: Readonly<Record<FoeId, Foe>> = {
  pirates: {
    id: "pirates", label: "Pirates", they: "the pirates", craft: "the pirate ship",
    hail: "Heave to and prepare to be boarded. Hand over your cargo and nobody gets hurt.",
    refuse: "No answer: she comes about, guns run out.",
    comply: "They take as much cargo as they can carry and the petty cash aboard (never the account); no shots fired",
    ships: PIRATE_SHIPS, names: ["Black Margin", "Lucky Strike", "Fair Wind", "Quiet Profit", "Red Ledger", "Last Chance", "Rimward Wolf", "Silent Partner", "Cutthroat Bargain", "Night Errand"],
    skill: 1, better: 0.4, veterans: 0.2, temper: { holdAt: 0.7, stopAt: 0.4, breakOff: 2 / 3 }, take: { cargo: true, credits: 0.18 },
    group: { budget: 1.5, more: [0.25, 0.1], craft: true },
  },
  vargr: {
    id: "vargr", label: "Vargr corsairs", they: "the corsairs", craft: "the corsair",
    hail: "Cut your drive and open your hold. Do it now, or we open you.",
    comply: "They take as much cargo as they can carry and the petty cash aboard (never the account); no shots fired",
    ships: [{ name: "Corsair", weight: 3 }, { name: "Free Trader", weight: 2 }, { name: "Far Trader", weight: 1 }],
    names: [], space: "V",
    skill: 1, better: 0.5, veterans: 0.2, temper: { holdAt: 0.6, stopAt: 0.3, breakOff: 0.5, volley: 2 }, take: { cargo: true, credits: 0.24 },
    // A pack: Vargr corsairs seldom hunt alone.
    group: { budget: 2, more: [0.5, 0.3], craft: true },
  },
  raiders: {
    id: "raiders", label: "Raiders", they: "the raiders", craft: "the raider",
    hail: "You're carrying something we want. Heave to, or we'll take it off your wreck.",
    comply: "They take as much cargo as they can carry and the petty cash aboard (never the account); no shots fired",
    ships: [{ name: "Corsair", weight: 2 }, { name: "Free Trader", weight: 2 }, { name: "Far Trader", weight: 2 }, { name: "Safari Ship", weight: 1 }],
    names: ["Iron Debt", "Grey Hound", "Harrow", "Starless", "Takeback", "Wolf's Share", "Unpaid Bill"],
    skill: 1, better: 0.5, veterans: 0.2, temper: { holdAt: 0.6, stopAt: 0.3, breakOff: 0.5, volley: 2 }, take: { cargo: true, credits: 0.24 },
    group: { budget: 1.5, more: [0.3, 0.1], craft: true },
  },
  zhodani: {
    id: "zhodani", label: "a Zhodani patrol", they: "the Zhodani", craft: "the Zhodani patrol ship",
    hail: "Merchant vessel, this is a Zhodani Consulate patrol. Cut your drive and stand by for inspection.",
    comply: "They board and search the hold: contraband seized and fined, and the ship sent on its way",
    complied: "The ship heaved to for inspection.",
    ships: [{ name: "Patrol Corvette", weight: 1 }],
    names: [], space: "Zh",
    skill: 2, better: 0.5, temper: { holdAt: 1, stopAt: 0.4, breakOff: 1 / 3, volley: 1 }, take: { cargo: false, credits: 0, search: true },
    group: { budget: 3, flight: { name: "Kia Heavy Fighter", chance: 0.35, min: 2, max: 3, callsign: "Iezhd" } },
  },
  swordWorlds: {
    id: "swordWorlds", label: "a Sword Worlds patrol", they: "the Sword Worlders", craft: "the Sword Worlds patrol ship",
    hail: "This is the Sword Worlds Confederation Navy. Heave to and prepare for inspection. You will not be warned again.",
    comply: "They board and search the hold: contraband seized and fined, and the ship sent on its way",
    complied: "The ship heaved to for inspection.",
    ships: [{ name: "Patrol Corvette", weight: 1 }],
    names: [], space: "Sw",
    skill: 2, better: 0.5, temper: { holdAt: 1, stopAt: 0.4, breakOff: 1 / 3, volley: 1 }, take: { cargo: false, credits: 0, search: true },
    group: { budget: 3, flight: { name: "Wasp Heavy Fighter", chance: 0.35, min: 2, max: 3, callsign: "Valkyrie" } },
  },
  rebels: {
    id: "rebels", label: "Rebels", they: "the rebels", craft: "the rebel ship",
    hail: "In the name of the free people, heave to. We need fuel and parts, not your lives.",
    comply: "They take the spare parts, half the fuel and the petty cash aboard (never the account); no shots fired",
    ships: [{ name: "Free Trader", weight: 3 }, { name: "Far Trader", weight: 2 }, { name: "Safari Ship", weight: 1 }],
    names: ["Liberty", "Free Voice", "Long March", "Dawn Rising", "The People's Due", "Unbowed"],
    skill: 1, better: 0.25, temper: { holdAt: 0.7, stopAt: 0.4, breakOff: 0.75 }, take: { cargo: false, credits: 0.18, spares: true, fuel: 0.5 },
    group: { budget: 1.2, more: [0.15] },
  },
  terrorists: {
    id: "terrorists", label: "Terrorists", they: "the terrorists", craft: "the terrorists' ship",
    hail: "Your ship is ours. Heave to, or we burn it out of the sky.",
    comply: "They board and take hostages: the petty cash aboard (never the account) paid in ransom",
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
  hunters: HUNTERS,
  inspectors: INSPECTORS,
};

export const foeOf = (id: string | undefined): Foe => FOES[(id ?? "pirates") as FoeId] ?? FOES.pirates;

/** An outcome's text (combat/engine.ts OUTCOME_TEXT), worded for who it was. */
export function outcomeWords(text: string, foe: Foe): string {
  return text.replace(/the pirates/g, foe.they).replace(/The pirates/g, cap(foe.they))
    .replace(/the pirate ship/g, foe.craft).replace(/The pirate ship/g, cap(foe.craft))
    .replace(/the pirates' sensors/g, `${foe.they}' sensors`);
}
