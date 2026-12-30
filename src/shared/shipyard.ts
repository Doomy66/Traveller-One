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
 * A design saved from Traveller-Ship-Design (a .ship file) can be brought to
 * the yard and built new, at its full price: a class A yard builds anything,
 * a class B yard only ships without a jump drive.
 *
 * Buying: the yard takes the old ship at 75% of what it cost, less what is
 * still owed of its loan (not the interest to come; the pooled ship shares
 * move to the new ship, so they no longer count against the old loan); anything over goes to the account, anything
 * short has to come from it. The new ship comes with a fresh mortgage on its
 * price (mortgage.ts), and its quirks go with it (upkeep.ts maintenance, market.ts quirkDM).
 */
import { possessive, cr, plural } from "./text";
import { type GameState } from "./game";
import { seededRandom } from "@chargen/engine/dice";
import { DESIGNS, SHIP, type Ship, shipOf } from "./ship";
import { parse, serialise } from "@shipdesign/io/save";
import { COMPUTERS } from "@shipdesign/rules/index";
import { addDays, periodOf, PERIOD_DAYS } from "./calendar";
import type { World } from "./universe";
import { mortgageState, MORTGAGE_DAYS, paymentOn, sharesIn, SHARE_CR } from "./mortgage";
import { crewPooledShares, sharesBack } from "./funds";
import { FAULT_TEXT, overhauling, replacePrice, yardRepairQuote, type Fault, type FaultKind } from "./upkeep";
import { cargoTons } from "./trade/market";
import { bedless, noBeds } from "./trade/passengers";
import { livingCrew } from "./crewstore";
import { shipName } from "./traffic";
import { shipyardLacking } from "./ports";
import { hashOf, dieOf, diceFrom } from "./seeded";
import { loanParked } from "./laidup";
import { logged } from "./shiplog";
import { booked } from "./books";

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
  4: { id: "smuggling", name: "Concealed smuggling compartments", effect: "concealed compartments of 2% of the hull, on no plan: DM-4 to a search for what is stowed in them" },
  5: { id: "tainted", name: "Tainted cargo bay", effect: "food, drink, live animals and medical goods lose 1D x 10% of their value" },
  6: { id: "sensors", name: "Damaged sensors", effect: "DM-1 to Electronics (sensors): identifying ships in traffic" },
  7: { id: "repairs", name: "Awkward to repair", effect: "DM-1 to repairs" },
  8: { id: "doubleMaint", name: "Costly to maintain", effect: "maintenance costs double" },
  9: { id: "damaged", name: "Severely damaged", effect: "hull 10% down" },
  10: { id: "thrusters", name: "Damaged thrusters", effect: "DM-1 to Pilot checks (landing, skimming)" },
  11: { id: "famous", name: "Famous trader", effect: "DM+1 to passenger and freight traffic, and to deals where it has traded before" },
  12: { id: "computer", name: "Upgraded computer", effect: "the computer is the next one up (Computer/5 to /10, and so on): more bandwidth for software" },
};

export interface Listing {
  /** The ship's own name: it becomes the crew's ship's name when bought (Settings can change it). */
  name: string;
  /** Which design (index into DESIGNS, -1 for one brought in a .ship file), its summary, and the ship's own number at the yard. */
  design: number;
  /** A design brought in a .ship file: its text. */
  text?: string;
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
  return seededRandom(hashOf(parts.join("|")));
}

/** Every design that is a starship (has a jump drive) of 100 tons or more, with its summary: smaller craft aren't for sale as the crew's ship. */
const STARSHIPS: { i: number; ship: Ship }[] = DESIGNS.map((d, i) => {
  try { return { i, ship: shipOf(d.text, d.name) }; } catch { return null; }
}).filter((x): x is { i: number; ship: Ship } => !!x && x.ship.jump > 0 && x.ship.tons >= 100);
/** What turns up second-hand: starships of 800 t or less (the Swan, the mercenary cruisers), not capital ships. */
const USED_STOCK = STARSHIPS.filter((s) => s.ship.tons <= 800);

/** A used ship as the yard has it. */
function usedShip(w: World, per: number, k: number, ageDM: number, rough: boolean): Listing {
  const r = rng(w.at, per, "yard", k);
  const { d6 } = diceFrom(r);
  const pick = USED_STOCK[Math.floor(r() * USED_STOCK.length)]!;
  const roll = d6() + d6() + ageDM;
  const band = [...OUTDATED].reverse().find((b) => roll >= b.min)!;
  const age = band.years[0] + Math.floor(r() * (band.years[1] - band.years[0] + 1));
  const quirks: QuirkId[] = [];
  for (let q = 0; q < band.quirks; q++) {
    const id = QUIRKS[d6() + d6()]!.id;
    if (!quirks.includes(id)) quirks.push(id);
  }
  // Upgraded computer: the next one up of the same kind, built into her design (none past the best: no quirk).
  let text: string | undefined, ship = pick.ship;
  if (quirks.includes("computer")) {
    text = stepComputer(DESIGNS[pick.i]!.text, 1) ?? undefined;
    if (text) ship = shipOf(text, DESIGNS[pick.i]!.name);
    else quirks.splice(quirks.indexOf("computer"), 1);
  }
  let condition = rough ? 0.7 + Math.round(r() * 25) / 100 : 1;
  if (quirks.includes("damaged")) condition = Math.max(0.3, condition - 0.1);
  const faultKinds: FaultKind[] = ["mdrive", "jdrive", "power"];
  const faults: FaultKind[] = rough ? Array.from({ length: 1 + Math.floor(r() * 2) }, () => faultKinds[Math.floor(r() * faultKinds.length)]!) : [];
  const full = Math.round(pick.ship.cost * 1_000_000);
  return { name: shipName(rng(w.at, per, "yard", k, "name")), design: pick.i, ...(text ? { text } : {}), ship, id: `${w.at}|${per}|${k}`, isNew: false, age, discount: band.discount,
    quirks, condition, faults: [...new Set(faults)], price: Math.round(full * (1 - band.discount)) };
}

/**
 * A design with its computer one up (the Spacecraft Quirks table's 12, Trader: "upgrade computer to next best type"),
 * or one down (the quirk taken off in Settings), keeping its /bis and /fib; null if it has none, or none further that
 * way. The yard prices an upgraded ship as her design, unupgraded.
 */
export function stepComputer(text: string, step: 1 | -1): string | null {
  const d = parse(text);
  if (!d?.computer) return null;
  const c = d.computer, core = c.core === true;
  const next = COMPUTERS.filter((r) => r.core === core && (step > 0 ? r.processing > c.processing : r.processing < c.processing))
    .sort((a, b) => step * (a.processing - b.processing))[0];
  return next ? serialise({ ...d, computer: { ...c, processing: next.processing } }) : null;
}

/** The yard at a world this period, or null if it has none (class C and below). */
export function shipyardAt(g: GameState, w: World): Shipyard | null {
  const cls = w.profile.starport;
  if (cls !== "A" && cls !== "B") return null;
  // A port short of a shipyard (ports.ts, a feature).
  if (shipyardLacking(w)) return null;
  const per = periodOf(g.date);
  const r = rng(w.at, per, "yard-count");
  const n = Math.max(0, dieOf(r) - (cls === "A" ? 2 : 1));
  const sold = g.ship.market ?? {};
  const used = Array.from({ length: n }, (_, k) => usedShip(w, per, k, cls === "A" ? -2 : 1, cls === "B"))
    .filter((l) => !sold[`sold|${l.id}`]);
  return { cls, builds: cls === "A" ? STARSHIPS.map((s) => s.i) : [], used };
}

/** A new ship built to a design, at full price; named afresh at each yard and period (`seed`: "hex|period"). */
export function newListing(design: number, seed = ""): Listing {
  const s = STARSHIPS.find((x) => x.i === design)!;
  return { name: shipName(rng(seed, design, "new name")), design, ship: s.ship, id: `new|${design}`, isNew: true, age: 0, discount: 0, quirks: [], condition: 1, faults: [],
    price: Math.round(s.ship.cost * 1_000_000) };
}

/** A new ship built to a design brought in a .ship file, at full price. Throws if the file is not a design. */
export function fileListing(text: string): Listing {
  const ship = shipOf(text, "");
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return { name: shipName(rng(h, "file name")), design: -1, text, ship, id: `file|${(h >>> 0).toString(36)}`, isNew: true, age: 0, discount: 0, quirks: [], condition: 1, faults: [],
    price: Math.round(ship.cost * 1_000_000) };
}

/**
 * The payment on the mortgage a ship at this price would come with: the crew's pooled ship shares, carried
 * over, come off what is lent. The additional shares set in Settings stay with the old ship.
 */
export function paymentFor(g: GameState, price: number, extra = true): { payment: number; shares: number; sharesCr: number } {
  const s = sharesIn(g), shares = crewPooledShares(g) + (s.settled ? s.crew : 0) + (extra ? s.extra : 0), sharesCr = Math.min(price, shares * SHARE_CR);
  // For a second ship, only as many as she needs leave the first (fleet.ts secondShipTerms).
  return { payment: paymentOn(price - sharesCr), shares: extra ? shares : Math.min(shares, Math.ceil(price / SHARE_CR)), sharesCr };
}

/**
 * Why the ship can't be traded in now, or null if it can: nothing may be
 * left running or waiting (the annual overhaul, a deal, refuelling, a plot,
 * an encounter or a court case), and no passengers aboard. What is in the
 * hold moves to the new ship, if it fits (holdWontFit).
 */
export function noTradeIn(g: GameState): string | null {
  if (g.ship.raid) return "Not with a fight on foot under way (Sensors).";
  if (overhauling(g)) return "The ship is in the middle of its annual overhaul: no trading it in until the yard is done.";
  const tasks = g.ship.busy?.tasks ?? [];
  if (tasks.length) return `The ship is still busy (${tasks.map((t) => t.label.toLowerCase()).join(", ")}): wait until it is done.`;
  if (g.ship.court) return "The court must be heard first.";
  if (g.ship.event) return "An encounter is waiting on the captain (Piloting).";
  const held = (g.ship.passengers ?? []).filter((p) => p.captive).reduce((s, p) => s + p.count, 0);
  if (held) return `${held} prisoner${held === 1 ? " is" : "s are"} aboard: hand them over first (Comms, Contacts).`;
  const pax = (g.ship.passengers ?? []).reduce((s, p) => s + p.count, 0);
  if (pax) return `${pax} passenger${pax === 1 ? " is" : "s are"} aboard: set them down at their worlds first.`;
  return null;
}

/**
 * Why a trade-in can't be made while a laid-up ship carries the mortgage (fleet.ts): the new ship would come with
 * a second one, and only one ship may carry a mortgage. Null if it can.
 */
export function secondLoan(g: GameState): string | null {
  const p = loanParked(g.ship);
  return p && !mortgageState(g).paidOff ? `The ${p.type} laid up at ${p.port} carries the mortgage, and a new ship would need a second: pay it off, sell her or take her back first.` : null;
}

/** Why what is in the hold (goods, freight, mail, spare parts), and any crew with no bed, won't fit a new ship's hold, or null if it does. */
export function holdWontFit(g: GameState, ship: Ship): string | null {
  // What was stowed in hidden compartments comes out into the new ship's hold.
  const tons = cargoTons({ ...g, ship: { ...g.ship, crewInHold: undefined } }) + g.ship.hold.reduce((s, l) => s + (l.kind === "goods" && l.hidden ? l.tons : 0), 0);
  return tons > ship.cargoCapacity ? `The hold has ${Math.round(tons * 10) / 10} t aboard and the ${possessive(ship.type)} hold takes ${ship.cargoCapacity} t: sell, deliver or dump ${Math.round((tons - ship.cargoCapacity) * 10) / 10} t first.` : noBeds(ship, livingCrew(g.ship.crewSeed), tons);
}

/** Whether a yard can build a ship new: class A anything, class B only ships without a jump drive. Null if it can, else why not. */
export function cannotBuild(yard: Shipyard, ship: Ship): string | null {
  return yard.cls === "B" && ship.jump > 0 ? "A class B yard builds no starships, only small craft and ships without jump drives." : null;
}

/** "a new", "a 12-year-old" or "an 80-year-old": a listing's age, before her type. */
export const ageText = (l: Listing): string => (l.isNew ? "a new" : `${/^(8|11$|18$)/.test(String(l.age)) ? "an" : "a"} ${l.age}-year-old`);

/** The text of the design a listing is built to, to make it the ship's. */
export function designText(l: Listing): string {
  return l.text ?? DESIGNS[l.design]!.text;
}

/**
 * What a yard takes off a damaged ship's trade-in: its own charge to put her right (yardRepairQuote) and to replace
 * whatever is destroyed (replacePrice). The year-long naval run (15 December 2026): a ship with her jump drive
 * destroyed and 29 hull points lost fetched the full 75% of her worth.
 */
export function damageOff(g: GameState): number {
  const destroyed = (g.ship.faults ?? []).filter((f) => f.destroyed).reduce((t, f) => t + replacePrice(f), 0);
  // The yard's own price, not an honoured port's free repairs (upkeep.ts yardRate): the trade-in is the same anywhere.
  return yardRepairQuote({ ...g, ship: { ...g.ship, honouredAt: undefined, busy: undefined } }).cost + destroyed;
}

/**
 * What the yard gives for the ship now: 75% of its price (and of what refits added), less what is still owed the bank on
 * it, and less what ship shares paid of it (sharesIn), whether it is paid off or not: they go on to the new ship and come
 * off its mortgage, counted once and never turned into money. `owed` is the bank's part, `sharesCr` the shares' worth
 * and `shares` how many there are, the crew's and any additional ones.
 */
export function tradeIn(g: GameState): { value: number; owed: number; net: number; shares: number; sharesCr: number; repairs: number } {
  const repairs = damageOff(g), s = sharesIn(g);
  // With the mortgage on a laid-up ship (fleet.ts), the one flown owes nothing.
  const m = loanParked(g.ship) ? null : mortgageState(g), price = m?.price ?? g.ship.price ?? Math.round(SHIP.cost * 1_000_000);
  const value = Math.max(0, Math.round((price + (g.ship.refitValue ?? 0)) * 0.75) - repairs);
  const owed = m && !m.paidOff ? m.principalLeft + m.fees : 0;
  return { value, owed, net: value - owed - s.worth, shares: s.crew + s.extra, sharesCr: s.worth, repairs };
}

/** Why a ship can't be bought with the one flown traded in, or null if she can: what stops the trade, the hold, or an account that can't cover what the old one still owes. */
export function cannotTradeFor(g: GameState, l: Listing): string | null {
  const why = noTradeIn(g) ?? secondLoan(g) ?? holdWontFit(g, l.ship);
  if (why) return why;
  const t = tradeIn(g), credits = g.ship.credits + t.net;
  return credits < 0 ? `The old ship fetches ${cr(t.value)}, against ${[...(t.owed ? [`${cr(t.owed)} owed to the bank`] : []), ...(t.sharesCr ? [`${cr(t.sharesCr)} paid by ship shares, which go on to the new ship`] : [])].join(" and ") || "nothing owed"}: the account is ${cr(-credits)} short.` : null;
}

/**
 * Buy a ship: the old one traded in, the new one's mortgage begun, its hull,
 * faults and quirks as listed. Says why instead if the account can't
 * cover a shortfall. The caller writes it, then the ship choice (writeShipChoice), and reloads the pages to build the new ship.
 */
export function buyShip(g: GameState, w: World, l: Listing): GameState | string {
  const why = cannotTradeFor(g, l);
  if (why) return why;
  const t = tradeIn(g), credits = g.ship.credits + t.net;
  const faults: Fault[] = l.faults.map((kind, i) => ({ id: `${g.date}-yard-${i}`, kind, text: FAULT_TEXT[kind], since: g.date }));
  // The ship shares in the old ship go on to the new one (tradeIn took their worth out of the old): pooled ones as they
  // are, and stakes in one paid off (funds.ts paidShares) as shares again.
  const back = sharesIn(g).settled ? { ...sharesBack(g.ship, g.ship.paidShares), paidShares: undefined } : {};
  // Her record with the law and her name as pirates go with her (fleet.ts VESSEL_KEYS); where she has traded and her name with
  // passengers are kept, at the user's word (docs/design.md): the new ship has no Warning on her.
  // The PRI and any extradition request are the crew's (ShipState.pri), so they stay.
  const { mortgageRefi: _r, repossessed: _p, laws: _l, pirateName: _n, dronesLost: _d, ...ship } = g.ship;
  // As much of the old ship's fuel as the new tanks hold.
  const fuel = Math.min(ship.fuel, l.ship.fuelCapacity);
  // The additional shares (Settings) go on to the new ship with the crew's (the user's, 29 December 2026: they were cleared).
  // Ships laid up (fleet.ts) stay: paid off (secondLoan), so the new ship's mortgage is the only one.
  const next: GameState = { ...g, ship: { ...ship, ...back, ...(ship.laidUp ? { laidUp: ship.laidUp.map(({ loan: _l, ...p }) => p) } : {}), refitValue: undefined, fuel, ...(ship.unrefined ? { unrefined: Math.min(ship.unrefined, fuel) } : {}), crewInHold: bedless(l.ship, livingCrew(g.ship.crewSeed)) || undefined, credits, books: booked(g.ship, "ships", t.net), price: l.price, mortgageRepaid: 0, mortgageCleared: undefined, mortgageDue: addDays(g.date, MORTGAGE_DAYS),
    // Her upkeep starts from today, as a second ship's does (fleet.ts buySecondShip): the old ship's periods owed went with her.
    condition: l.condition, faults, quirks: l.quirks, lastOverhaul: g.date, maintDue: addDays(g.date, PERIOD_DAYS), maintRolled: 0,
    hold: ship.hold.map((x) => (x.kind === "goods" && x.hidden ? (({ hidden: _h, ...rest }) => rest)(x) : x)),
    market: { ...(g.ship.market ?? {}), ...(l.isNew ? {} : { [`sold|${l.id}`]: 1 }) },
    log: logged(g, `Bought the ${l.name}, ${ageText(l)} ${l.ship.type}, at ${w.name} for ${cr(l.price)}; the old ship went for ${cr(t.value)}${t.owed ? `, ${cr(t.owed)} of it to the bank` : ""}${t.shares ? `; the ${plural(t.shares, "ship share")} in it go to the new ship` : ""}${t.net < 0 ? `; the account made up the ${cr(-t.net)} it fell short` : ""}.`) } };
  return next;
}
