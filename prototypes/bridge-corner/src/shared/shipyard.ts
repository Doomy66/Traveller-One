/**
 * Buying a ship at a starport's shipyard (Core Rulebook 2022 p188).
 *
 * The book: a class A starport's yard builds any ship, starships with jump
 * drives included; a class B yard builds only small craft and ships without
 * jump drives; C and below build none. Older ships are bought by rolling 2D
 * on the Outdated Ships table (age, a discount and a number of quirks), the
 * quirks from the Spacecraft Quirks table. It doesn't say how many ships a
 * port has for sale, so (a house rule):
 *
 * - Class A: new ships built to any design, at full price, and 1D-2 used
 *   ships, younger ones (DM-2 on the age roll), well kept: hull sound, no
 *   faults.
 * - Class B: no new starships, but 1D-1 used ones, older (DM+1), each needing
 *   some repair: hull 70% to 95%, and a fault or two.
 * - What is for sale is rolled from the port and the four-week period, so it
 *   stays put until the period changes (less what has been bought).
 *
 * Buying: the yard takes the old ship at 75% of what it cost, less what is
 * still owed of its loan (not the interest to come); anything over goes to the account, anything
 * short has to come from it. The new ship comes with a fresh mortgage on its
 * price (mortgage.ts), and its quirks go with it (quirkEffects).
 */
import { spendShares } from "./funds";
import { seededRandom } from "@chargen/engine/dice";
import { DESIGNS, shipOf, type Ship } from "./ship";
import { addDays, type GameState } from "./game";
import type { World } from "./universe";
import { mortgageState, MORTGAGE_DAYS } from "./mortgage";
import { FAULT_TEXT, type Fault, type FaultKind } from "./upkeep";
import { periodOf } from "./trade/market";

/** The Outdated Ships table: 2D (modified) to the age band, the discount and how many quirks. */
const OUTDATED: { min: number; years: [number, number]; discount: number; quirks: number }[] = [
  { min: -99, years: [6, 10], discount: 0.05, quirks: 1 },
  { min: 3, years: [11, 15], discount: 0.1, quirks: 2 },
  { min: 4, years: [16, 25], discount: 0.15, quirks: 3 },
  { min: 5, years: [26, 50], discount: 0.2, quirks: 4 },
  { min: 10, years: [51, 100], discount: 0.25, quirks: 6 },
  { min: 11, years: [101, 250], discount: 0.3, quirks: 8 },
  { min: 12, years: [251, 400], discount: 0.4, quirks: 10 },
];

export type QuirkId = "blacklisted" | "wellMaintained" | "smuggling" | "tainted" | "sensors" | "repairs" | "doubleMaint" | "damaged" | "thrusters" | "famous" | "computer";

/** The Spacecraft Quirks table, Trader column, by 2D: what each is, and what it does in the game (if anything yet). */
export const QUIRKS: Record<number, { id: QuirkId; name: string; effect: string }> = {
  2: { id: "blacklisted", name: "Black-listed", effect: "DM-1 to Broker checks; at a Red Zone or Law Level 9+ port, held 1D days on 8+ unless a fine is paid" },
  3: { id: "wellMaintained", name: "Well maintained", effect: "maintenance costs half" },
  4: { id: "smuggling", name: "Concealed smuggling compartments", effect: "for later, with the black market" },
  5: { id: "tainted", name: "Tainted cargo bay", effect: "food, drink, live animals and medical goods lose 1D x 10% of their value" },
  6: { id: "sensors", name: "Damaged sensors", effect: "DM-1 to Electronics (sensors): identifying ships in traffic" },
  7: { id: "repairs", name: "Awkward to repair", effect: "DM-1 to repairs" },
  8: { id: "doubleMaint", name: "Costly to maintain", effect: "maintenance costs double" },
  9: { id: "damaged", name: "Severely damaged", effect: "hull 10% down" },
  10: { id: "thrusters", name: "Damaged thrusters", effect: "DM-1 to Pilot checks (landing, skimming)" },
  11: { id: "famous", name: "Famous trader", effect: "DM+1 to passenger and freight traffic, and to deals where it has traded before" },
  12: { id: "computer", name: "Upgraded computer", effect: "none yet" },
};

export interface Listing {
  /** Which design (index into DESIGNS), its summary, and the ship's own number at the yard. */
  design: number;
  ship: Ship;
  id: string;
  isNew: boolean;
  age: number;
  discount: number;
  quirks: QuirkId[];
  /** Hull condition 0 to 1, and faults to repair. */
  condition: number;
  faults: FaultKind[];
  price: number;
}

/** The yard here, if there is one: what it builds and what it has. */
export interface Shipyard {
  cls: "A" | "B";
  /** Designs it builds new (class A: every starship design). */
  builds: number[];
  used: Listing[];
}

function rng(...parts: (string | number)[]): () => number {
  let h = 2166136261;
  const t = parts.join("|");
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return seededRandom(h >>> 0);
}

/** Every design that is a starship (has a jump drive), with its summary. */
const STARSHIPS: { i: number; ship: Ship }[] = DESIGNS.map((d, i) => {
  try { return { i, ship: shipOf(d.text, d.name) }; } catch { return null; }
}).filter((x): x is { i: number; ship: Ship } => !!x && x.ship.jump > 0);
/** What turns up second-hand: trader-sized starships (600 t or less), not capital ships. */
const USED_STOCK = STARSHIPS.filter((s) => s.ship.tons <= 600);

/** A used ship as the yard has it. */
function usedShip(w: World, per: number, k: number, ageDM: number, rough: boolean): Listing {
  const r = rng(w.at, per, "yard", k);
  const d6 = () => Math.floor(r() * 6) + 1;
  const pick = USED_STOCK[Math.floor(r() * USED_STOCK.length)]!;
  const roll = d6() + d6() + ageDM;
  const band = [...OUTDATED].reverse().find((b) => roll >= b.min)!;
  const age = band.years[0] + Math.floor(r() * (band.years[1] - band.years[0] + 1));
  const quirks: QuirkId[] = [];
  for (let q = 0; q < band.quirks; q++) {
    const id = QUIRKS[d6() + d6()]!.id;
    if (!quirks.includes(id)) quirks.push(id);
  }
  let condition = rough ? 0.7 + Math.round(r() * 25) / 100 : 1;
  if (quirks.includes("damaged")) condition = Math.max(0.3, condition - 0.1);
  const faultKinds: FaultKind[] = ["mdrive", "jdrive", "power"];
  const faults: FaultKind[] = rough ? Array.from({ length: 1 + Math.floor(r() * 2) }, () => faultKinds[Math.floor(r() * faultKinds.length)]!) : [];
  const full = Math.round(pick.ship.cost * 1_000_000);
  return { design: pick.i, ship: pick.ship, id: `${w.at}|${per}|${k}`, isNew: false, age, discount: band.discount,
    quirks, condition, faults: [...new Set(faults)], price: Math.round(full * (1 - band.discount)) };
}

/** The yard at a world this period, or null if it has none (class C and below). */
export function shipyardAt(g: GameState, w: World): Shipyard | null {
  const cls = w.profile.starport;
  if (cls !== "A" && cls !== "B") return null;
  const per = periodOf(g.date);
  const r = rng(w.at, per, "yard-count");
  const n = Math.max(0, Math.floor(r() * 6) + 1 - (cls === "A" ? 2 : 1));
  const sold = g.ship.market ?? {};
  const used = Array.from({ length: n }, (_, k) => usedShip(w, per, k, cls === "A" ? -2 : 1, cls === "B"))
    .filter((l) => !sold[`sold|${l.id}`]);
  return { cls, builds: cls === "A" ? STARSHIPS.map((s) => s.i) : [], used };
}

/** A new ship built to a design, at full price. */
export function newListing(design: number): Listing {
  const s = STARSHIPS.find((x) => x.i === design)!;
  return { design, ship: s.ship, id: `new|${design}`, isNew: true, age: 0, discount: 0, quirks: [], condition: 1, faults: [],
    price: Math.round(s.ship.cost * 1_000_000) };
}

/** What the yard gives for the ship now: 75% of its price, less what is still owed on it. */
export function tradeIn(g: GameState): { value: number; owed: number; net: number } {
  const m = mortgageState(g);
  const value = Math.round(m.price * 0.75);
  const owed = m.principalLeft + m.fees;
  return { value, owed, net: value - owed };
}

/** The quirks' effects the game applies: maintenance cost and repair DM, Broker DM. */
export function quirkEffects(g: GameState): { maintenance: number; repairDM: number; brokerDM: number } {
  const q = g.ship.quirks ?? [];
  return {
    maintenance: (q.includes("wellMaintained") ? 0.5 : 1) * (q.includes("doubleMaint") ? 2 : 1),
    repairDM: q.includes("repairs") ? -1 : 0,
    brokerDM: q.includes("blacklisted") ? -1 : 0,
  };
}

/**
 * Buy a ship: the old one traded in, the new one's mortgage begun, its hull,
 * faults and quirks as listed. Throws, saying why, if the account can't
 * cover a shortfall. The caller writes it, then the ship choice (writeShipChoice), and reloads the pages to build the new ship.
 */
export function buyShip(g: GameState, w: World, l: Listing): GameState {
  const t = tradeIn(g);
  const credits = g.ship.credits + t.net;
  if (credits < 0) throw new Error(`The old ship still owes Cr${t.owed.toLocaleString()} and fetches Cr${t.value.toLocaleString()}: the account is Cr${(-credits).toLocaleString()} short.`);
  const faults: Fault[] = l.faults.map((kind, i) => ({ id: `${g.date}-yard-${i}`, kind, text: FAULT_TEXT[kind], since: g.date }));
  // The ship shares pooled into the old ship went with it: they are in what it fetched.
  const { state: spentG, spent } = spendShares(g);
  const { mortgageRefi: _r, repossessed: _p, ...ship } = spentG.ship;
  const next: GameState = { ...g, ship: { ...ship, credits, price: l.price, mortgageRepaid: 0, mortgageCleared: undefined, mortgageDue: addDays(g.date, MORTGAGE_DAYS),
    condition: l.condition, faults, quirks: l.quirks, lastOverhaul: g.date,
    market: { ...(g.ship.market ?? {}), ...(l.isNew ? {} : { [`sold|${l.id}`]: 1 }) },
    log: [`${g.date} Bought ${l.isNew ? "a new" : `a ${l.age}-year-old`} ${l.ship.type} at ${w.name} for Cr${l.price.toLocaleString()}; the old ship went for Cr${t.value.toLocaleString()}${t.owed ? `, Cr${t.owed.toLocaleString()} of it to the bank` : ""}${spent ? `, and the ${spent} ship share${spent === 1 ? "" : "s"} pooled into it went with it` : ""}.`, ...(g.ship.log ?? [])].slice(0, 500) } };
  return next;
}
