/**
 * Ships' names: traffic's, the shipyard's, missions' merchants and the ones the pirates take.
 *
 * Four shapes, so no one word turns up often (the user's, 7 December 2026: too many Swifts, Shadows and Couriers when
 * the names were twenty words by twenty): a word and a word ("Copper Heron"), a name of its own ("Second Thoughts"),
 * somebody's ("Tamsin's Wager"), and something of somewhere ("Pride of the Rim"). About 150 words a side, so any
 * one word is on one ship in a few hundred.
 */

import { possessive } from "./text";

const FIRST = [
  "Amber", "Ashen", "Autumn", "Azure", "Bold", "Brave", "Bright", "Brisk", "Bronze", "Calm", "Careful", "Cheerful",
  "Clever", "Cobalt", "Constant", "Copper", "Coral", "Coreward", "Crimson", "Dauntless", "Distant", "Dusky", "Eager",
  "Early", "Emerald", "Errant", "Evening", "Faithful", "Fair", "Far", "First", "Fortunate", "Gallant", "Gentle", "Glad",
  "Golden", "Grand", "Green", "Grey", "Hardy", "Hidden", "High", "Honest", "Hopeful", "Indigo", "Iron", "Ivory", "Jade",
  "Jolly", "Keen", "Kind", "Lasting", "Late", "Lone", "Long", "Lucky", "Lunar", "Merry", "Midnight", "Modest",
  "Morning", "Narrow", "Nimble", "Noble", "Old", "Opal", "Patient", "Pearl", "Plain", "Polar", "Proud", "Quick",
  "Quiet", "Restless", "Rimward", "Roving", "Ruby", "Russet", "Saffron", "Scarlet", "Second", "Silent", "Silver",
  "Slow", "Sober", "Solar", "Spinward", "Steady", "Stellar", "Stubborn", "Sudden", "Summer", "Sunward", "Swift",
  "Thrifty", "Tidy", "Trailing", "True", "Untold", "Vagrant", "Velvet", "Wandering", "Wary", "Wild", "Willing",
  "Windward", "Winter", "Wise", "Young", "Zealous", "Ochre", "Umber", "Cerulean", "Sable", "Tawny", "Lilac", "Hazel",
  "Brindled", "Dapple", "Frugal", "Thankful", "Prudent", "Earnest", "Wayward", "Lively", "Lantern-lit", "Sleepless",
  "Unhurried", "Weathered", "Seasoned", "Tireless", "Homeward", "Outward", "Starlit", "Moonlit", "Daybreak", "Twilight",
  "Ninth", "Third", "Seventh", "Lesser", "Greater", "Western", "Eastern", "Highland", "Lowland", "Upland",
] as const;

const SECOND = [
  "Albatross", "Anchor", "Answer", "Arrow", "Bargain", "Beacon", "Blessing", "Bounty", "Bridge", "Caprice", "Caravan",
  "Chance", "Chorus", "Comet", "Compass", "Covenant", "Crane", "Crossing", "Crown", "Dawn", "Daughter", "Dividend",
  "Dowry", "Dream", "Drifter", "Eagle", "Echo", "Ember", "Endeavour", "Envoy", "Errand", "Falcon", "Fancy", "Farthing",
  "Ferry", "Folly", "Fortune", "Gambit", "Garland", "Gift", "Gull", "Harbour", "Harvest", "Haven", "Herald", "Heron",
  "Hope", "Horizon", "Journey", "Kestrel", "Kingfisher", "Kite", "Lady", "Lamplighter", "Lantern", "Lark", "Ledger",
  "Legacy", "Lodestar", "Margin", "Mariner", "Meridian", "Merchant", "Nomad", "Oath", "Orchard", "Osprey", "Partner",
  "Passage", "Pennant", "Pilgrim", "Pioneer", "Promise", "Prospect", "Providence", "Quest", "Rambler", "Raven", "Reach",
  "Remedy", "Return", "Ribbon", "Rover", "Runner", "Sail", "Seeker", "Shadow", "Signal", "Sojourn", "Song", "Sparrow",
  "Spirit", "Story", "Swallow", "Tally", "Tern", "Thistle", "Tide", "Token", "Trader", "Treasure", "Venture",
  "Vintage", "Voyager", "Wager", "Wake", "Wanderer", "Way", "Welcome", "Whim", "Wing", "Wish", "Wren", "Zephyr",
  "Badger", "Otter", "Hare", "Magpie", "Starling", "Plover", "Curlew", "Lapwing", "Petrel", "Swift", "Mayfly",
  "Dragonfly", "Moth", "Cricket", "Willow", "Rowan", "Hawthorn", "Bramble", "Clover", "Juniper", "Saffron", "Pepper",
  "Nutmeg", "Cinnamon", "Ginger", "Bell", "Drum", "Fiddle", "Ballad", "Sonnet", "Riddle", "Rumour", "Secret",
  "Matron", "Maiden", "Widow", "Duchess", "Countess", "Baroness", "Abbess", "Spinster", "Mule", "Packhorse", "Barrow",
  "Coffer", "Purse", "Strongbox", "Locket", "Thimble", "Teapot", "Kettle", "Hearth", "Homestead", "Waystation",
] as const;

const OWN = [
  "Persistence", "Prudence", "Patience", "Diligence", "Temperance", "Felicity", "Serendipity", "Clemency", "Tenacity",
  "Fortitude", "Constance", "Second Thoughts", "Better Days", "Small Mercies", "Good Measure", "Fair Shares",
  "Paid in Full", "Close Enough", "Overdue", "Afterthought", "Last Orders", "Plain Sailing", "Safe Return",
  "Due Diligence", "Payday", "Windfall", "Nest Egg", "Long Odds", "Fine Margins", "Slow Boat", "Outbound", "Bootstrap",
  "Brass Tacks", "Rainy Day", "Odd Jobs", "Making Do", "Fair Exchange", "Full Measure", "Honest Work", "Open Hand",
  "Small Change", "Easy Terms", "Cash on Delivery", "Good Hope", "High Water", "Quiet Life", "Old Habits",
  "No Fixed Abode", "Hindsight", "Stopgap", "Happenstance", "Ad Astra", "Mercy", "Sixpence", "Penny Wise",
  "Tuppence", "Make or Break", "Against the Odds", "One More Run", "Nothing Ventured", "Sweat Equity", "Hard Bargain",
  "Going Concern", "Net Profit", "Gross Tonnage", "Bill of Lading", "Manifest Destiny", "Pro Rata", "In Good Faith",
  "Fair Trade", "Free Hand", "Elbow Room", "Breathing Space", "Second Wind", "Third Time Lucky", "Fresh Start",
  "New Leaf", "Clean Slate", "Kaarnuu", "Shiirlar", "Ugashiin", "Ekhurii", "Laasharu", "Dumaniir", "Kiruuge",
  "Arshaalun", "Gimakhuu", "Ishiinkar",
] as const;

const WHO = [
  "Ada", "Aisha", "Anselm", "Bao", "Brin", "Cass", "Dara", "Eamon", "Elsa", "Femi", "Gita", "Hal", "Ilse", "Ivo",
  "Jun", "Kamala", "Kofi", "Lena", "Liang", "Mara", "Marek", "Nadia", "Nils", "Oona", "Pavel", "Priya", "Quinn",
  "Rafe", "Rosa", "Saba", "Sefton", "Tamsin", "Teodor", "Uma", "Vasco", "Wen", "Yara", "Zofia", "Grandmother",
  "Grandfather", "Mother", "Father", "Old Tom", "Aunt Bea", "Uncle Ned", "Ishkii", "Gaashu", "Kiiruu",
] as const;

const WHOSE = [
  "Fortune", "Folly", "Pride", "Promise", "Luck", "Gift", "Dream", "Choice", "Wager", "Legacy", "Joy", "Due", "Dowry",
  "Errand", "Bargain", "Return", "Lark", "Chance", "Whim", "Fancy", "Secret", "Song", "Wish", "Venture", "Hope",
] as const;

const OF_A = ["Pride", "Spirit", "Star", "Light", "Daughter", "Son", "Queen", "Lady", "Rose", "Jewel", "Flower", "Heart", "Hope", "Glory", "Voice",
  "Song", "Bride", "Pearl", "Lantern", "Wanderer", "Belle", "Maid", "Promise", "Treasure", "Blessing", "Gift", "Toast"] as const;
const OF_B = [
  "the Rim", "the Morning", "the Evening", "the Deep", "the Lanes", "Distant Suns", "Many Worlds", "Quiet Waters",
  "the Long Haul", "the North", "the South", "the Hills", "the Valley", "the Sea", "the Coast", "the Orchard",
  "the Spinward Reach", "the Trailing Stars", "Old Terra", "Vland", "the Highport", "the Downport",
] as const;

/**
 * The names ships of other powers go by, whoever flies them: merchants, police, hunters and pirates (the user's,
 * 17 December 2026: "Hound of Rhylanor" hunted us in the Sword Worlds). By the start of the allegiance code of the
 * space they are met in; anywhere else, the names below. Each is one of `a` run on into one of `b`, or somebody's (`whose`).
 */
const POWER_NAMES: readonly { space: RegExp; a: readonly string[]; whose?: true; b: readonly string[] }[] = [
  // Zhodani.
  { space: /^Zh/, a: ["Iezh", "Chti", "Shti", "Zdie", "Vle", "Tlia", "Dlia", "Prie", "Stie", "Zhda", "Ka", "Yeb", "Nin", "Shia", "Qie", "Tsa", "Zhan", "Dre", "Enje", "Brie"],
    b: ["diapr", "vlats", "plqie", "dl", "zhdia", "nzh", "antl", "vl", "tl", "nchiash", "bl", "zh", "shav", "driefl", "ntiash"] },
  // Sword Worlds: somebody's oath or blade.
  { space: /^Sw/, whose: true, a: ["Sigurd", "Hrafn", "Hjalmar", "Gunnar", "Ragnhild", "Brynhild", "Ingvar", "Thorvald", "Astrid", "Sigrun", "Egil", "Hervor", "Leif", "Gudrun", "Starkad", "Ulf", "Halfdan", "Signy", "Bjarke", "Freydis"],
    b: ["Oath", "Blade", "Shield", "Hammer", "Spear", "Wrath", "Honour", "Saga", "Raven", "Wolf", "Hearth", "Anvil", "Helm", "Ring", "Voyage"] },
  // Darrian.
  { space: /^Da/, a: ["Dar", "Tarn", "Lin", "Mir", "Zam", "Jor", "Ster", "Kand", "Ell", "Roc", "Nos", "Ilm", "Var", "Cun", "Engr", "Debar", "Ator", "Sal", "Teb", "Ond"],
    b: ["yen", "ine", "ange", "elar", "ith", "amis", "oril", "une", "essa", "adin", "ova", "eth", "arre", "isse", "alon"] },
  // Aslan.
  { space: /^As/, a: ["Ao", "Hrai", "Khtei", "Aih", "Eakh", "Fta", "Htyo", "Iuh", "Khau", "Roa", "Tlai", "Uaw", "Wahto", "Yerl", "Hkei", "Ftei", "Aes", "Loah", "Trei", "Syoi"],
    b: ["iyah", "eakhte", "oirl", "arleah", "aiw", "eahyu", "akhir", "yulea", "ealrew", "oi", "leiha", "ahrao", "erlea", "ikhea", "ouah"] },
  // Vargr.
  { space: /^V/, a: ["Gha", "Rru", "Kfo", "Aek", "Ue", "Gvoe", "Dzo", "Kna", "Oue", "Aeg", "Llu", "Thae", "Khou", "Ur", "Igh", "Ksue", "Vou", "Rra", "Fue", "Angf"],
    b: ["rrou", "gz", "ruzeng", "nou", "rrgh", "rz", "gvoun", "llae", "ksogh", "dhang", "rrakh", "ghzoe", "nguer", "kfaeg", "rrogh"] },
];

/** A name as ships go by in another power's space (an allegiance code, or its law's key: law.ts authorityOf). Undefined where that has none of its own. */
export function powerShipName(r: () => number, space = ""): string | undefined {
  const p = POWER_NAMES.find((x) => x.space.test(space));
  if (!p) return undefined;
  const a = p.a[Math.floor(r() * p.a.length)]!, b = p.b[Math.floor(r() * p.b.length)]!;
  return p.whose ? `${possessive(a)} ${b}` : a + b;
}

/** A ship's name, from a random source: "Copper Heron", "Second Thoughts", "Tamsin's Wager", "Pride of the Rim"; in another power's space, one of its own. */
export function shipName(r: () => number, space?: string): string {
  const theirs = powerShipName(r, space);
  if (theirs) return theirs;
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const shape = r();
  if (shape < 0.62) {
    // Not the same word twice ("Swift Swift").
    const a = pick(FIRST);
    let b = pick(SECOND);
    if (b === a) b = SECOND[(SECOND.indexOf(b) + 1) % SECOND.length]!;
    return `${a} ${b}`;
  }
  if (shape < 0.74) return pick(OWN);
  if (shape < 0.9) return `${pick(WHO)}'s ${r() < 0.5 ? pick(WHOSE) : pick(SECOND)}`;
  return `${pick(OF_A)} of ${pick(OF_B)}`;
}

/** A name not already taken, by adding II, III... (no extra dice, so the rest of a roll stays as it was). */
export function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const roman = ["II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  for (const n of roman) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
  return name;
}

const PIRATE_A = [
  "Black", "Red", "Grim", "Iron", "Savage", "Bloody", "Night", "Cruel", "Mad", "Hungry", "Crooked", "Rusty", "Ragged",
  "Sly", "Sharp", "Wicked", "Bitter", "Feral", "Howling", "Cold", "Dead", "Rotten", "Scarred", "Lean", "Greedy",
  // Fifteen more each side (the user's, 14 December 2026): 40 x 40, 1,600 names, as a name met is never used again.
  "Silent", "Hollow", "Broken", "Burning", "Vicious", "Lucky", "Hard", "Mean", "Restless", "Vengeful", "Shadow",
  "Starving", "Pale", "Ruthless", "Brazen",
] as const;
const PIRATE_B = [
  "Jack", "Wolf", "Reaver", "Hound", "Fang", "Shrike", "Knife", "Corsair", "Viper", "Harrier", "Cutlass", "Hook",
  "Jackal", "Buzzard", "Crow", "Rat", "Shark", "Talon", "Razor", "Cleaver", "Grin", "Debt", "Toll", "Tithe", "Ledger",
  "Blade", "Raven", "Vulture", "Dagger", "Spike", "Claw", "Hammer", "Scythe", "Wraith", "Bargain", "Ransom", "Grudge",
  "Wager", "Marauder", "Hyena",
] as const;

/** A pirate's name: "Rusty Cleaver", "Sly Jackal"; in another power's space, one of its own. */
export function pirateName(r: () => number, space?: string): string {
  const theirs = powerShipName(r, space);
  if (theirs) return theirs;
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  return `${pick(PIRATE_A)} ${pick(PIRATE_B)}`;
}
