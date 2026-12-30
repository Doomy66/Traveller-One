/**
 * Trade under the Mongoose 2022 rules (CRB pp238-245), made so the player
 * does not have to keep a spreadsheet:
 *
 * - Every roll is seeded by the world, the four-week period and what it is
 *   for, so a market is the same all period (no re-rolling a price by asking
 *   again) and a new period brings a new one, as the book's "wait a month" has
 *   it.
 * - The crew's best broker deals (or a hired local broker: skill 2D/3, DM+2,
 *   10% of the gross).
 * - For every good, the expected sale price at the worlds within two jumps
 *   (three if nothing nearer pays) where it would turn a profit, from the
 *   average of the price roll there, with the likely range (the 25th to 75th
 *   percentile of the roll) and the chance it covers the cost.
 * - Trade lanes move prices (house rule, laneDM below): busy lanes bring
 *   goods in and buyers compete, quiet ones leave a world short.
 * - Freight and mail are offered for each world within one jump, with Far
 *   Trader's route numbers as the referee's DM; they are delivered and paid
 *   for automatically on arrival at the destination's starport.
 */
import { now } from "../gameclock";
import { readCrew } from "../crewstore";
import { dice } from "../seeded";
import { signed, cr, plural } from "../text";
import { logWith, LOG_CAP } from "../logarchive";
import { type GameState } from "../game";
import { atStarport, bodiesFor } from "../bases";
import { parsecs, systemOfWorld, type Universe, type World } from "../universe";
import { dayOf, addDays, periodOf } from "../calendar";
import { portOf } from "../bodies";
import { type Location, bodyAt, isBerthed } from "../travel";
import { spanD, hoursText } from "../rules";
import { SHIP } from "../ship";
import { serviceRank, type CrewMember } from "../crew";
import { characteristicDM } from "@chargen/rules/tables";
import { bestHand, mostSkilled, type Hand } from "../skills";
import { moraleDM } from "../payroll";
import { settleVoyages, giveUp, paxRepDM } from "./paxevents";
import {
    PASSAGES, PASSAGE_NAME, LUGGAGE_TONS, PASSENGER_LIFE_SUPPORT, aboard, berthsOf, fareFor, findingEffect, passengerWorldDM,
    revive, stewardSkill, stewardsCover, trafficFor, basicInHold, podsInHold, POD_TONS, inBrigs, BASIC_HOLD_TONS, type Passage,
} from "./passengers";
import {
    GOODS, PURCHASE_PCT, SALE_PCT, pctFor, FREIGHT_RATE, freightLotDice, LOTS, freightWorldDM, mailTrafficDM, MAIL,
    SUPPLIER_BROKER, LOCAL_BROKER, CODE_NAMES, banOf, type Code, type Good, type LotSize,
} from "./tables";
import { btnOf, routeTrafficDM, routeLabel } from "./fartrader";
import { fuelPlanFor, jumpsWithin3, plotFuelledCourse, reachOf } from "../route";
import { arrivalsAt } from "../lanes";
import { atCorsairBase } from "../corsair";
import { corsairsHear } from "../corsairstanding";
import { goodsFactor, portPriceDM, nexusBulkDM, portEffects, freeportFindDM, newMarketTo, nexusLotTimes } from "../ports";
import { tenths, type Glut, type Lot, tonsOf } from "./cargo";
import { withHud } from "../hudlines";
import { doing, addTask, inspectionBlock } from "../tasks";
import { foeOf } from "../combat/foes";
import { logDate, logged } from "../shiplog";
import { booked, cantAfford } from "../books";
import { cancelTasks } from "../fastforward";
import { inPort } from "../ashore";
import { heroAt, favoursIn, spendFavour } from "../honours";
import { authorityOf } from "../law";
import { honouredBy, honouredHere, honourText } from "../honoured";

// ---- Dice, seeded -------------------------------------------------------------


/** Tenths off a late delivery's fee, as late freight's (Core p241): 1D+4, rolled once for the job or lot `id`. */
export const lateTenths = (id: string) => Math.min(10, dice(id, "late").roll(1) + 4);

/** How often each total comes up on 3D: 3 to 18. */
export const THREE_D: number[] = (() => {
  const f = Array(19).fill(0) as number[];
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) f[a + b + c]!++;
  return f;
})();

/** The 3D total at a percentile (0 to 1): the lowest total that many of the rolls come to or under. 25%: 8, 75%: 13. */
export function threeDAt(q: number): number {
  let n = 0;
  for (let t = 3; t <= 18; t++) { n += THREE_D[t]!; if (n >= q * 216) return t; }
  return 18;
}

// ---- Worlds and goods ------------------------------------------------------------

/** A world's trade codes, with its travel zone as the goods table uses it. */
export function codesOf(w: World): Set<Code> {
  const s = new Set(w.trade.map((t) => t.code as Code));
  if (w.zone === "A") s.add("Amber");
  if (w.zone === "R") s.add("Red");
  return s;
}

/** The largest DM from a list that applies to a world (0 if none does). */
export function dmFor(list: Good["buy"], codes: Set<Code>): number {
  const v = Object.entries(list).filter(([c]) => codes.has(c as Code)).map(([, d]) => d);
  return v.length ? Math.max(...v) : 0;
}

/**
 * The starport the ship is trading at, as a key: the main world's (docked at its highport, which counts as the world
 * it orbits, or landed there) is the system's hex; another world's or moon's is the hex and that body ("1910/o4m1").
 * Each starport has its own brokers: its own price rolls and local broker, and goods bought there can't be sold back
 * there for 28 days (resaleBlock). The market's goods and freight are the system's.
 */
let lastPort: { u: Universe; l: Location; w: World; date: string; port: string } | null = null;
export function portAt(u: Universe, g: GameState, w: World): string {
  const l = g.ship.loc, p = lastPort;
  // A corsair base's dealers are its own (corsair.ts).
  if (l.mode === "landed" && l.site === "spot" && l.spot?.base) return `${w.at}/${l.body}/base`;
  if (l.mode !== "landed" || l.site) return w.at;
  // Asked many times over in one sale (dealAll): the last answer kept.
  if (p && p.u === u && p.l === l && p.w === w && p.date === g.date) return p.port;
  const { system, names } = systemOfWorld(u, w, g.date);
  const b = bodyAt(l, bodiesFor(system, names, w)), port = b.main ? w.at : `${w.at}/${b.key}`;
  lastPort = { u, l, w, date: g.date, port };
  return port;
}

/** Whether a world has a starport to trade at. */
export function canTrade(w: World): boolean {
  return "ABCDE".includes(w.profile.starport);
}

/** Whether we could trade there: a starport, and one that hasn't exiled us (its traffic control would turn us away). */
export const tradesWithUs = (g: GameState, w: World): boolean => canTrade(w) && !(g.ship.exiled ?? []).includes(w.at);

// ---- Trade lanes -------------------------------------------------------------------

/**
 * Ships a day (lanes.ts arrivalsAt) at which a world's lanes count as quiet, busy and very busy.
 *
 * House rule: the book prices goods by trade code alone. Here the trade lanes count too. Where busy lanes bring
 * ships in, goods are plentiful and sellers compete: DM+1 on the Purchase roll (cheaper), and with buyers well
 * supplied, DM-1 on the Sale roll; very busy, +2 and -2. At the end of quiet lanes, or none, goods are scarce:
 * DM-1 on the Purchase roll (dearer) and DM+1 on the Sale roll.
 *
 * The thresholds suit the Spinward Marches as lanes.ts works them out: the ports' caps hold arrivals to 80 a day
 * at most, and only the very busiest hub or two come near Far Trader's "major route" 50, so 50 would be a DM
 * nobody gets. Of the 425 worlds with a starport, the median has about 4 ships a day; nearly a quarter (about
 * 100, nearly all class C to E ports off the main routes) have under 1, and are quiet; about one in ten (around
 * 50, the class A hubs and a few B: Jewell, Efate, Glisten...) have 12 or more, and are busy; about 10 have 20 or
 * more (Rhylanor, Darrian, Porozlo, Mire...), and are very busy. The rest, about two in three, have no DM. A DM of
 * 1 is one step on the price table, about 5% of the base price in the middle of it, so the lanes nudge a trade
 * rather than make one.
 */
export const LANES = { quiet: 1, busy: 12, veryBusy: 20 };

export interface LaneDM {
  /** Ships a day arriving on all the world's lanes. */
  ships: number;
  /** DM on the Purchase roll there: plus is cheaper. */
  buy: number;
  /** DM on the Sale roll there: minus is a poorer offer. */
  sell: number;
  /** "busy lanes (14 ships a day)", "no trade lanes" */
  label: string;
}

/** "14 ships a day", "0.4 ships a day", "1 ship a day" */
function shipsText(n: number): string {
  const v = n >= 10 ? Math.round(n) : Math.round(n * 10) / 10;
  return `${plural(v, "ship")} a day`;
}

/** A world's trade lanes as a DM to the price rolls there (house rule: LANES). */
export function laneDM(u: Universe, w: World): LaneDM {
  const ships = arrivalsAt(u, w);
  const n = ships >= LANES.veryBusy ? 2 : ships >= LANES.busy ? 1 : ships < LANES.quiet ? -1 : 0;
  const label = ships <= 0 ? "no trade lanes"
    : `${n === 2 ? "very busy" : n === 1 ? "busy" : n === -1 ? "quiet" : "steady"} lanes (${shipsText(ships)})`;
  return { ships, buy: n, sell: n ? -n : 0, label };
}

/** "busy lanes (14 ships a day) +1": the lanes' DM to one side of the deal, for the player; "" if none. */
export function laneWhy(l: LaneDM, side: "buy" | "sell"): string {
  const dm = l[side];
  return dm ? `${l.label} ${signed(dm)}` : "";
}

/** Where the ship can trade now: docked at the highport or landed at a starport (not at a base's station, bases.ts). */
export function atMarket(g: GameState): boolean {
  return !g.ship.trip && !g.ship.jump && atStarport(g.ship.loc);
}
export interface Offer {
  good: Good;
  /** Tons the supplier has left this period. */
  tons: number;
}

/**
 * What a world's supplier has this period (CRB p242): every Common good, every
 * Trade good its trade codes produce, and as many random rolls on the table
 * again as its Population digit. Less on small worlds, more on big ones.
 */
export function marketOf(w: World, period: number, bought: Record<string, number> = {}, port = w.at): Offer[] {
  // A corsair base's dealers (portAt) have little (house rule, the user's): the world's goods, none of its extra
  // rolls, and tons as a small world's (DM-3); its own stock, rolled and bought from apart from the starport's.
  const base = port.endsWith("/base");
  const pop = base ? 0 : w.profile.population;
  const codes = codesOf(w);
  const at = base ? port : w.at;
  const count = new Map<number, number>();
  // Goods banned here (Advanced Weapons at Law Level 3 and up) are the black market's; the Imperium's illegal goods
  // are never on the open market's shelves (CRB p242, 61-65 rolled again), though at Law Level 0 it buys them.
  const banned = (d66: number) => { const g = GOODS.find((x) => x.d66 === d66)!; return !!g.illegal || banOf(g, w.profile.law) !== null; };
  for (const g of GOODS) {
    if (banned(g.d66)) continue;
    if (g.available === "all" || g.available.some((c) => codes.has(c))) count.set(g.d66, 1);
  }
  const d = dice(w.at, period, "extras");
  for (let i = 0; i < pop; i++) {
    // Illegal goods and Exotics come up only on a black market: roll again.
    let d66 = 0;
    for (let tries = 0; tries < 20; tries++) { d66 = d.d6() * 10 + d.d6(); if (d66 < 61) break; }
    if (d66 < 61 && !banned(d66)) count.set(d66, (count.get(d66) ?? 0) + 1);
  }
  const out: Offer[] = [];
  for (const [d66, n] of count) {
    const good = GOODS.find((g) => g.d66 === d66)!;
    const q = dice(at, period, "tons", d66);
    let tons = 0;
    for (let k = 0; k < n; k++) {
      const roll = q.roll(good.tons.dice) + (pop <= 3 ? -3 : pop >= 9 ? 3 : 0);
      tons += Math.max(0, roll) * good.tons.times;
    }
    // The port's feature and event (ports.ts): a makeshift port's half, a boom's double, neglect's quarter...
    tons = Math.round(tons * goodsFactor(w, period, good.available === "all", port));
    const taken = bought[`${at}|${period}|bought|${d66}`] ?? 0;
    // Sold out to the ship, it stays on the list with none left.
    if (tons > taken || taken) out.push({ good, tons: Math.max(0, tons - taken) });
  }
  return out.sort((a, b) => a.good.d66 - b.good.d66);
}

// ---- Who deals -------------------------------------------------------------------

export interface Dealer {
  /** Who: a crew member's name, or "a local broker". */
  name: string;
  /** What goes on the price roll for them: Broker skill, plus DM+2 for a local broker. */
  dm: number;
  /** Their cut of the gross: 10% for a local broker. */
  cut: number;
}

/** Finding freight (Core p240): Average (8+) Broker (EDU or SOC) or Streetwise (INT, as for passengers). */
const FREIGHT_FINDING = [{ skill: "Broker", stats: ["EDU", "SOC"] as const }, { skill: "Streetwise", stats: ["INT"] as const }];

/** The crew member who deals for the ship: the highest Broker skill, as the price roll takes the skill alone (Core p243). */
export function crewBroker(crew: readonly CrewMember[]): Dealer & { member?: CrewMember; hand: Hand } {
  // Worked out once for a crew: Broker asks for it at every world for every good, and a big ship's crew runs to
  // hundreds (800 aboard an Azhanti High Lightning).
  const kept = brokerOf.get(crew);
  if (kept) return kept;
  const h = mostSkilled(crew, { skill: "Broker", stats: ["EDU", "SOC"] });
  const d = { name: h.name, dm: h.level, cut: 0, ...(h.m ? { member: h.m } : {}), hand: h };
  brokerOf.set(crew, d);
  return d;
}
/** crewBroker's answer for each crew list (the same array until the crew change). */
const brokerOf = new WeakMap<readonly CrewMember[], Dealer & { member?: CrewMember; hand: Hand }>();

/** The local broker for hire at a starport (portAt; the main world's by default) this period: skill 2D/3. */
export function localBroker(w: World, period: number, port = w.at): Dealer & { skill: number } {
  const skill = Math.floor(dice(port, period, "broker").roll(2) / 3);
  return { name: `a local broker (Broker ${skill})`, dm: skill + LOCAL_BROKER.dm, cut: LOCAL_BROKER.cut, skill };
}

/** A black-listed ship (an older ship's quirk) deals at DM-1; a famous trader at DM+1 where it has traded before. */
function quirkDM(g: GameState, w: World): number {
  const q = g.ship.quirks ?? [];
  return -(q.includes("blacklisted") ? 1 : 0) + (q.includes("famous") && (g.ship.tradedAt ?? []).includes(w.at) ? 1 : 0);
}

/** The crew's broker dealing at a world: their skill, the ship's quirks there, and the crew's morale (unpaid crew deal badly). */
export function crewDealerAt(g: GameState, w: World, crew: readonly CrewMember[]): Dealer {
  const d = crewBroker(inPort(g, crew));
  return { ...d, dm: d.dm + moraleDM(g) + quirkDM(g, w) };
}

/** Who deals for the ship at this starport now: the local broker if one is hired there (who doesn't care about the crew's pay), else the crew's. */
export function dealerAt(g: GameState, w: World, crew: readonly CrewMember[], port = w.at): Dealer {
  if (!g.ship.market?.[`${port}|${periodOf(g.date)}|broker`]) return crewDealerAt(g, w, crew);
  const d = localBroker(w, periodOf(g.date), port);
  return { ...d, dm: d.dm + quirkDM(g, w) };
}

/** A Famous trader (an older ship's quirk): shippers and passengers seek it out, DM+1 to their traffic. */
function fame(g: GameState): number {
  return (g.ship.quirks ?? []).includes("famous") ? 1 : 0;
}

/** This world noted as one the ship has traded at. */
function tradedHere(g: GameState, w: World): string[] {
  const t = g.ship.tradedAt ?? [];
  return t.includes(w.at) ? t : [...t, w.at];
}

/** Goods that can spoil in a Tainted cargo bay (an older ship's quirk): food, drink, the living and the medical. */
export const PERISHABLE: ReadonlySet<number> = new Set([15, 26, 33, 34, 36, 42, 51]);

/** How much of a lot has spoiled in a tainted bay, %: 1D x 10, seeded by the lot; 0 if it can't spoil or the bay is clean. */
export function spoiledPct(g: GameState, lot: Lot): number {
  if (lot.kind !== "goods" || !PERISHABLE.has(lot.d66) || !(g.ship.quirks ?? []).includes("tainted")) return 0;
  return dice(lot.from, lot.bought, lot.d66, "spoil").roll(1) * 10;
}

// ---- Prices ----------------------------------------------------------------------

/** The DM on the supplier's 3D: dealer + Purchase DM - Sale DM - the supplier's Broker 2 + the lanes' (house rule). */
export function purchaseDM(u: Universe, w: World, good: Good, dealer: Dealer): number {
  const codes = codesOf(w);
  return dealer.dm + dmFor(good.buy, codes) - dmFor(good.sell, codes) - SUPPLIER_BROKER + laneDM(u, w).buy;
}

/** The DM on a buyer's 3D: dealer + Sale DM - Purchase DM - the buyer's Broker 2 + the lanes' (house rule). */
export function saleDM(u: Universe, w: World, good: Good, dealer: Dealer): number {
  const codes = codesOf(w);
  return dealer.dm + dmFor(good.sell, codes) - dmFor(good.buy, codes) - SUPPLIER_BROKER + laneDM(u, w).sell;
}

/** What the supplier asks at a starport (portAt), % of base. `tip`: a market tip's DM (patrons.ts). */
export function purchasePct(u: Universe, w: World, period: number, good: Good, dealer: Dealer, port = w.at, tip = 0): number {
  const r = dice(port, period, "buy", good.d66).roll(3);
  return pctFor(PURCHASE_PCT, r + purchaseDM(u, w, good, dealer) + tip + portPriceDM(w, period, good.d66, good.available === "all", "buy", port));
}

/**
 * What a buyer offers at a starport (portAt), % of base. `tip`: a market tip's DM (patrons.ts). `buyer`: which buyer
 * there (buyerAt), the first 0, each rolling their own 3D; `glut`: the market's glut DM against it (buyerAt).
 */
export function salePct(u: Universe, w: World, period: number, good: Good, dealer: Dealer, port = w.at, tip = 0, buyer = 0, glut = 0): number {
  const r = (buyer ? dice(port, period, "sell", good.d66, buyer) : dice(port, period, "sell", good.d66)).roll(3);
  return pctFor(SALE_PCT, r + saleDM(u, w, good, dealer) + tip + portPriceDM(w, period, good.d66, good.available === "all", "sell", port) - glut);
}

/**
 * Buyers and gluts (the user's ruling, 14 December 2026, on a gap in CRB p243: selling "works just like purchasing
 * goods", and a supplier has only the good's Tons figure):
 * - A buyer takes no more than the good's Tons figure (1D t of Radioactives, 1D x 5 t of Crystals & Gems). The next
 *   is found at once, on their own 3D.
 * - Each buyer filled leaves the market glutted: DM-1 to every later offer for that good at that port, cumulative.
 * - A glut halves every four weeks, so a market can take a couple of loads, and has mostly recovered by the time the
 *   ship has sold at others. Dear goods', every twelve (the user's, 30 December 2026, after twenty-two play-tests: a
 *   year's trade in them made Cr17m to Cr43m an hour played, and work on foot Cr1.5m).
 */
const GLUT_HALF_DAYS = 28, DEAR_HALF_DAYS = 84;
/** Dear goods, Cr a ton at base. */
export const DEAR_BASE = 100_000;
/** How many days it takes half a good's glut to go. */
export const glutHalf = (d66: number): number => ((GOODS.find((x) => x.d66 === d66)?.base ?? 0) >= DEAR_BASE ? DEAR_HALF_DAYS : GLUT_HALF_DAYS);

export interface Buyer {
  /** Buyers filled at this port before this one (while the glut lasts). */
  index: number;
  /** Tons this buyer will still take. */
  tons: number;
  /** The glut's DM against the offer (positive: it is taken off). */
  glut: number;
  /** % of base offered (salePct). */
  pct: number;
}

const glutKey = (port: string, d66: number) => `${port}|${d66}`;

/** A port's glut of a good now: what it was, halved for every glutHalf days since; the buyers filled, and what the current one has taken. */
export function glutNow(g: GameState, port: string, d66: number): Glut {
  const r = g.ship.gluts?.[glutKey(port, d66)];
  if (!r) return { glut: 0, day: dayOf(g.date), n: 0, taken: 0 };
  const day = dayOf(g.date), half = glutHalf(d66), glut = r.glut * 0.5 ** (Math.max(0, day - r.day) / half);
  // Recovered: its buyers are new ones (those for stolen goods are only so many until then, stolenBuyers).
  return day - r.day >= half && glut < 0.5 ? { glut: 0, day, n: 0, taken: 0 } : { ...r, glut, day };
}

/** The glut's DM against offers for a good at a port: the whole buyers' worth still unrecovered. */
export function glutDM(g: GameState, port: string, d66: number): number {
  return Math.floor(glutNow(g, port, d66).glut + 1e-9);
}

/** How many tons a buyer takes in all: the good's Tons figure, rolled for that buyer. */
function buyerTons(port: string, good: Good, buyer: number): number {
  return dice(port, "buyer", good.d66, buyer).roll(good.tons.dice) * good.tons.times;
}

/**
 * Buyers for stolen goods on the open market of a world of Law Level 0 (a house rule, the user's, 18 December 2026:
 * Choleosti, population 1, took Cr20 million): as many as its Population digit until the market there has recovered
 * (glutNow), each wanting a sixth of the good's Tons figure for each, the whole of it from Population 6.
 */
export const stolenBuyers = (w: World): { buyers: number; share: number } => ({ buyers: w.profile.population, share: Math.min(1, w.profile.population / 6) });

/** What the next buyer at a port still wants of a good, in tons (`stolen`: only the few who ask no questions, stolenBuyers). */
function wantsLeft(g: GameState, w: World, good: Good, port: string, stolen: boolean): number {
  const s = glutNow(g, port, good.d66), few = stolen ? stolenBuyers(w) : { buyers: Infinity, share: 1 };
  return s.n < few.buyers ? buyerTons(port, good, s.n) * few.share - s.taken : 0;
}

/** Which buyer a good would go to next at a port, the tons they still want, and the glut's DM against their offer. `stolen`: as buyerAt's. */
export function nextBuyer(g: GameState, w: World, good: Good, port: string, stolen = false): Pick<Buyer, "index" | "tons" | "glut"> {
  const s = glutNow(g, port, good.d66);
  return { index: s.n, glut: Math.floor(s.glut + 1e-9), tons: Math.max(0, Math.round(wantsLeft(g, w, good, port, stolen) * 10) / 10) };
}

/** The buyer a good would go to next at a port, what is left of their wants, and their offer. `stolen`: for stolen goods sold openly (stolenBuyers). */
export function buyerAt(g: GameState, u: Universe, w: World, good: Good, dealer: Dealer, port = w.at, stolen = false): Buyer {
  const b = nextBuyer(g, w, good, port, stolen);
  return { ...b, pct: salePct(u, w, periodOf(g.date), good, dealer, port, tipDM(g, w, good.d66, "sell"), b.index, b.glut) };
}

/** The gluts after selling `tons` of a good to the current buyer at a port, who wanted `wants`: a buyer filled adds one; spent ones go. */
export function glutted(g: GameState, port: string, good: Good, tons: number, wants: number): Record<string, Glut> {
  const s = glutNow(g, port, good.d66), taken = s.taken + tons;
  const filled = tons >= wants - 1e-9;
  const out: Record<string, Glut> = {};
  for (const k of Object.keys(g.ship.gluts ?? {})) {
    const [p, d] = [k.slice(0, k.lastIndexOf("|")), Number(k.slice(k.lastIndexOf("|") + 1))];
    const r = glutNow(g, p, d);
    // As it was kept, by its own day: dated today, it never came round to being recovered (glutNow).
    if (r.glut >= 0.5 || r.taken > 0) out[k] = g.ship.gluts![k]!;
  }
  out[glutKey(port, good.d66)] = filled ? { glut: s.glut + 1, day: s.day, n: s.n + 1, taken: 0 } : { ...s, taken: Math.round(taken * 10) / 10 };
  return out;
}

/** The DM a market tip gives on the roll it is about (house rule, patrons.ts: rumours worth acting on). */
export const TIP_DM = 4;

/** A market tip heard (patrons.ts) about a world and a good, still good: its DM, buying or selling it there. */
export function tipDM(g: GameState | undefined, w: World, d66: number, side: "buy" | "sell"): number {
  if (!g) return 0;
  const today = dayOf(g.date);
  return (g.ship.rumours ?? []).some((r) => r.kind === "market" && r.about === w.at && r.d66 === d66 && r.side === side && !!r.until && dayOf(r.until) >= today) ? TIP_DM : 0;
}

/** A world's edge for a good, buying or selling: the net DM and what makes it up. */
export interface Edge { world: World; jumps: number; dm: number; why: string }

/** Where a good is best bought and sold: by trade code (the book's DMs), and the nearest worlds that have the edge. */
export interface GoodGuide {
  produced: string;
  buyCodes: { code: Code; dm: number }[];
  sellCodes: { code: Code; dm: number }[];
  buyNear: Edge[];
  sellNear: Edge[];
}

/**
 * "+5 Industrial, −3 Non-Industrial, busy lanes (14 ships a day) +1": the largest DM from each list that applies,
 * the other list's counting against, and the lanes' DM on that side of the deal.
 */
function edgeWhy(codes: Set<Code>, forList: Good["buy"], againstList: Good["buy"], lane: LaneDM, side: "buy" | "sell"): { dm: number; why: string } {
  const best = (list: Good["buy"]) => Object.entries(list).filter(([c]) => codes.has(c as Code))
    .sort((a, b) => b[1]! - a[1]!)[0] as [Code, number] | undefined;
  const f = best(forList), a = best(againstList);
  const parts = [f ? `${signed(f[1])} ${CODE_NAMES[f[0]]}` : "", a ? `${signed(-a[1])} ${CODE_NAMES[a[0]]}` : "", laneWhy(lane, side)].filter(Boolean);
  return { dm: (f?.[1] ?? 0) - (a?.[1] ?? 0) + lane[side], why: parts.join(", ") };
}

/** The goods guide for a good, from where the ship is: the worlds within two jumps (and here). */
export function goodGuide(u: Universe, g: GameState, here: World, good: Good, max = 3): GoodGuide {
  const far = jumpsWithin3(u, here, reachOf(g)), jumps = (w: World) => far.get(w) ?? Infinity;
  const near = u.worlds.filter((w) => tradesWithUs(g, w) && jumps(w) <= 2);
  const makes = (w: World) => good.available === "all" || good.available.some((c) => codesOf(w).has(c));
  const ranked = (list: Edge[]) => list.filter((e) => e.dm > 0).sort((a, b) => b.dm - a.dm || a.jumps - b.jumps).slice(0, max);
  const byDm = (list: Good["buy"]) => (Object.entries(list) as [Code, number][]).map(([code, dm]) => ({ code, dm })).sort((a, b) => b.dm - a.dm);
  return {
    produced: good.available === "all" ? "any world with a starport" : `${good.available.map((c) => CODE_NAMES[c]).join(", ").replace(/, ([^,]*)$/, " or $1")} worlds`,
    buyCodes: byDm(good.buy),
    sellCodes: byDm(good.sell),
    buyNear: ranked(near.filter(makes).map((w) => ({ world: w, jumps: jumps(w), ...edgeWhy(codesOf(w), good.buy, good.sell, laneDM(u, w), "buy") }))),
    sellNear: ranked(near.filter((w) => banOf(good, w.profile.law) === null).map((w) => ({ world: w, jumps: jumps(w), ...edgeWhy(codesOf(w), good.sell, good.buy, laneDM(u, w), "sell") }))),
  };
}

/**
 * Where a good should sell, and for how much: every figure the money in hand, Cr a ton, after the dealer's cut
 * and what spoils, against what was actually paid (a local broker's cut on buying included). The sale there is a
 * 3D roll, so the expected figure is its average, and the range is what the 25th and 75th percentile rolls
 * give: half the time the offer falls between them.
 */
export interface Prospect {
  world: World;
  parsecs: number;
  jumps: number;
  /** Expected sale, Cr per ton: the average of the roll. */
  price: number;
  /** Expected profit on what was paid, Cr per ton. */
  profit: number;
  /** The profit a ton on a poorish roll (25th percentile, 8 on 3D) and a goodish one (75th, 13 on 3D). */
  low: number;
  high: number;
  /** The chance the offer there at least covers what was paid (the 3D roll swings it a long way). */
  chance: number;
  /** The lanes' DM to the sale there (none on a black market). */
  lane?: LaneDM;
}

/** Expected spoilage in a Tainted cargo bay, as a fraction: 1D x 10% averages 35%. */
export const EXPECTED_SPOIL = 0.35;

/** What a good bought now would lose to spoiling before it is sold, as a fraction: expected, as the roll is not yet made. */
export function expectedSpoil(g: GameState, good: Good): number {
  return PERISHABLE.has(good.d66) && (g.ship.quirks ?? []).includes("tainted") ? EXPECTED_SPOIL : 0;
}

/** A sale's prospect from the DM on its 3D: the average, the 25th to 75th percentile, and the chance of covering `paid`. */
export function prospectFrom(here: World, w: World, jumps: number, good: Good, paid: number,
  dm: number, cut: number, spoiled: number, lane?: LaneDM): Prospect {
  const net = (t: number) => good.base * pctFor(SALE_PCT, t + dm) / 100 * (1 - spoiled) * (1 - cut);
  let sum = 0, n = 0;
  for (let t = 3; t <= 18; t++) { sum += THREE_D[t]! * net(t); if (net(t) >= paid) n += THREE_D[t]!; }
  // Averages and estimates, so to the nearest Cr10: no false precision.
  const r10 = (x: number) => Math.round(x / 10) * 10;
  const price = r10(sum / 216);
  return { world: w, parsecs: parsecs(here, w), jumps, price, profit: price - paid,
    low: r10(net(threeDAt(0.25)) - paid), high: r10(net(threeDAt(0.75)) - paid), chance: n / 216, ...(lane ? { lane } : {}) };
}

/** What a good bought at `paid` Cr a ton should fetch on a world's open market, with this dealer there, `spoiled` of it lost: a shortage we were told of there counted (tipDM), as the sale counts it. */
export function prospectAt(u: Universe, g: GameState, here: World, w: World, jumps: number, good: Good, paid: number, dealer: Dealer, spoiled = 0): Prospect {
  return prospectFrom(here, w, jumps, good, paid, saleDM(u, w, good, dealer) + tipDM(g, w, good.d66, "sell"), dealer.cut, spoiled, laneDM(u, w));
}

/** The dealer at each world: one for all, or as each world has it (the ship's quirks count where it has traded). */
export type DealerFor = Dealer | ((w: World) => Dealer);

/**
 * Where a good bought at `paid` Cr a ton should sell at a profit: the worlds
 * within two jumps of the ship's drive (three if none nearer pays), best first
 * by expected profit. The open market takes any amount at its price (the book
 * has no limit on what a buyer takes), so the profit a ton holds for the lot. Stolen goods: only where they are bought
 * as they are (buysStolen).
 */
export function prospects(u: Universe, g: GameState, here: World, good: Good, paid: number, dealer: DealerFor, spoiled = 0, stolen = false, max = 4): Prospect[] {
  const far = jumpsWithin3(u, here, reachOf(g));
  const at = typeof dealer === "function" ? dealer : () => dealer;
  const within = (jumps: number) => u.worlds
    .filter((w) => w !== here && tradesWithUs(g, w) && banOf(good, w.profile.law) === null && (!stolen || buysStolen(w)))
    .filter((w) => (far.get(w) ?? Infinity) <= jumps)
    .map((w) => prospectAt(u, g, here, w, far.get(w)!, good, paid, at(w), spoiled))
    .filter((p) => p.profit > 0);
  return nearestPaying(within, max);
}

/** The best of the markets that pay, the most profit first: within two jumps, or three if none nearer does. */
export function nearestPaying(within: (jumps: number) => Prospect[], max: number): Prospect[] {
  const best = (jumps: number) => within(jumps).sort((a, b) => b.profit - a.profit || a.parsecs - b.parsecs), near = best(2);
  return (near.length ? near : best(3)).slice(0, max);
}

// ---- Buying and selling ---------------------------------------------------------

/** Room left in the hold, to a tenth of a ton. */
export const roomLeft = (g: GameState): number => tenths(SHIP.cargoCapacity - cargoTons(g));
/** Whole tons free in the hold. */
export const holdRoom = (g: GameState): number => Math.max(0, Math.floor(SHIP.cargoCapacity - cargoTons(g)));

/**
 * Cargo taken aboard from another ship, the dearest first, as much as the hold will carry: each lot made by `lot`
 * (with its tons), the rest of each left where it was. With the words for what was taken ("12 t of Wood").
 */
export function fillHold<C extends { d66: number; name: string; tons: number }>(g: GameState, cargo: readonly C[], lot: (c: C, tons: number) => Lot): { hold: Lot[]; took: string[]; /** The same, as goods. */ loaded: C[]; rest: C[]; room: number } {
  const room = holdRoom(g), hold = [...g.ship.hold], took: string[] = [], loaded: C[] = [], rest: C[] = [];
  let left = room;
  const worth = (c: C) => GOODS.find((x) => x.d66 === c.d66)?.base ?? 0;
  for (const c of [...cargo].sort((a, b) => worth(b) - worth(a))) {
    const tons = tenths(Math.min(c.tons, left));
    if (c.tons - tons > 0) rest.push({ ...c, tons: tenths(c.tons - tons) });
    if (tons <= 0) continue;
    left = tenths(left - tons);
    hold.push(lot(c, tons));
    took.push(`${tons} t of ${c.name}`);
    loaded.push({ ...c, tons });
  }
  return { hold, took, loaded, rest, room };
}

/** Tons in the hold. */
export function cargoTons(g: GameState): number {
  // Passengers' luggage travels in the hold: a ton each for high passage, 100 kg for middle.
  const n = aboard(g);
  // Basic passengers bedded down in the hold take two tons each, and so do crew with no bed of their own.
  // Goods stowed in hidden compartments (contraband.ts) take none of it.
  return Math.round((g.ship.hold.reduce((s, l) => s + (l.kind === "goods" && l.hidden ? 0 : l.tons), 0) + (g.ship.spares ?? 0) + PASSAGES.reduce((s, p) => s + n[p] * LUGGAGE_TONS[p], 0)
    + (basicInHold(g) + (g.ship.crewInHold ?? 0)) * BASIC_HOLD_TONS + podsInHold(g) * POD_TONS) * 10) / 10;
}

/** Keep only this period's market records. */
function prune(market: Record<string, number>, period: number): Record<string, number> {
  return Object.fromEntries(Object.entries(market).filter(([k]) => k.includes(`|${period}|`)));
}

/** What is wanted of a supplier, and at what price: `pct` of base; `key` the market record it goes under, `at` the port its goods are marked from (portAt). */
interface Buying { offer: Offer | undefined; tons: number; dealer: Dealer; pct: () => number; key: string; port: string; where: string; also?: Partial<GameState["ship"]> }

/** Buy tons of a good from a supplier, on the open market or the black (contraband.ts). Says why instead if it cannot. */
export function buyLot(g: GameState, w: World, o: Buying): GameState | string {
  const { offer, tons, dealer } = o;
  if (!offer || offer.tons <= 0) return "The supplier has none left.";
  if (tons > offer.tons) return `The supplier has only ${offer.tons} tons.`;
  if (tons > roomLeft(g)) return `The hold has room for ${roomLeft(g)} tons.`;
  const perTon = Math.round(offer.good.base * o.pct() / 100);
  const cost = Math.round(perTon * tons * (1 + dealer.cut));
  const short = cantAfford(g, cost);
  if (short) return short;
  const market = prune(g.ship.market ?? {}, periodOf(g.date));
  market[o.key] = (market[o.key] ?? 0) + tons;
  const lot: Lot = { kind: "goods", d66: offer.good.d66, name: offer.good.name, tons, paid: Math.round(cost / tons), from: w.at, bought: now(g).date, ...(o.port !== w.at ? { port: o.port } : {}) };
  // Negotiating the deal is a Broker check, 1D hours (CRB p66).
  return addTask({ ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "purchases", -cost, offer.good.name), market, hold: [...g.ship.hold, lot], ...o.also,
    log: logged(g, `Bought ${tons} t of ${offer.good.name} ${o.where} for ${cr(cost)}.`) } },
    { kind: "buy", label: `Buying ${offer.good.name}`, hours: spanD(1) });
}

/** Buy tons of a good here at the supplier's price. Says why instead if it cannot. */
export function buy(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], d66: number, tons: number): GameState | string {
  const period = periodOf(g.date), port = portAt(u, g, w), dealer = dealerAt(g, w, crew, port);
  const offer = marketOf(w, period, g.ship.market, port).find((o) => o.good.d66 === d66);
  return buyLot(g, w, { offer, tons, dealer, port, where: `at ${w.name}`, key: `${port.endsWith("/base") ? port : w.at}|${period}|bought|${d66}`, also: { tradedAt: tradedHere(g, w) },
    pct: () => purchasePct(u, w, period, offer!.good, dealer, port, tipDM(g, w, d66, "buy") + nexusBulkDM(w, tons, port)) });
}

/** Days before goods can be sold again where they were bought (resaleBlock). */
export const RESALE_DAYS = 28;

/**
 * Why a lot can't be sold here yet, or null. The book's trade is buying in one market and selling in another (Core
 * p241, the Trade Checklist: "Travel to another market"); a price turned down means another buyer or a month's wait
 * (p243). So goods bought at a starport can't be sold back there for 28 days: the same planet (its highport counts
 * as it), not the whole system, so another world's or moon's starport in the system will buy them. Goods not bought,
 * taken or salvaged (nothing paid), can. `port` is where the ship is now (portAt).
 */
export function resaleBlock(g: GameState, w: World, lot: Lot, port = w.at): string | null {
  if (lot.kind !== "goods" || lot.paid <= 0 || lot.cleaned || (lot.port ?? lot.from) !== port) return null;
  const left = RESALE_DAYS - (dayOf(g.date) - dayOf(lot.bought));
  return left > 0 ? `Bought here on ${lot.bought}: goods are sold at another starport (another world or moon in this system, or another system), or back here after a month (${plural(left, "day")} more).` : null;
}

/**
 * What the next buyer here (buyerAt) offers for a lot: `tons` of it, the rest (`left`) for the buyers after. `whole`:
 * the whole lot at that buyer's price, as a valuation (the prize court's, marque.ts; the cargo of a prize), not a sale.
 */
export function saleValue(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], lot: Lot, whole = false): SaleValue {
  if (lot.kind !== "goods") return { perTon: 0, total: 0, pct: 0, spoiled: 0, tons: 0, left: 0, buyer: 0, wants: 0, glut: 0 };
  const good = GOODS.find((x) => x.d66 === lot.d66)!;
  const port = portAt(u, g, w), dealer = dealerAt(g, w, crew, port);
  const b = buyerAt(g, u, w, good, dealer, port, !!lot.stolen && !atCorsairBase(g));
  // What has spoiled in a tainted bay is worth nothing.
  const spoiled = spoiledPct(g, lot);
  const perTon = Math.round(good.base * b.pct / 100 * (1 - spoiled / 100));
  const tons = whole ? lot.tons : Math.min(lot.tons, b.tons);
  return { perTon, total: Math.round(perTon * tons * (1 - dealer.cut)), pct: b.pct, spoiled, tons, left: Math.round((lot.tons - tons) * 10) / 10, buyer: b.index, wants: b.tons, glut: b.glut };
}

export interface SaleValue {
  /** Cr a ton offered, less what has spoiled. */
  perTon: number;
  /** Cr for `tons`, after the broker's cut. */
  total: number;
  pct: number;
  spoiled: number;
  /** Tons this buyer takes of the lot. */
  tons: number;
  /** Tons of the lot left for the buyers after. */
  left: number;
  /** Which of the period's buyers this is (0 the first): DM-1 for each before. */
  buyer: number;
  /** Tons the buyer would still take. */
  wants: number;
  /** The market's glut DM against the offer (buyerAt). */
  glut: number;
}

/** Whether a world's open market buys stolen goods as they are: one with no law to speak of, and somebody living there. */
export const buysStolen = (w: World): boolean => w.profile.law === 0 && w.profile.population > 0;

/**
 * Why stolen goods can't be sold here as they are (stolen.ts), or null: only a corsair base, or a world of Law Level 0
 * with people on it, buys them, and a small one only so much (stolenBuyers) at its starport (`port`, market.ts portAt).
 */
export function stolenBlock(g: GameState, w: World, lot: Lot, port = w.at): string | null {
  if (lot.kind !== "goods" || !lot.stolen || atCorsairBase(g)) return null;
  if (!buysStolen(w)) return "Stolen: only a corsair base, or a world of Law Level 0 with people on it, buys it as it is. A black market will clean it, or it can be handed in at a starport.";
  return wantsLeft(g, w, GOODS.find((x) => x.d66 === lot.d66)!, port, true) < 0.05 ? `Stolen: the few buyers at ${w.name} who ask no questions have had all the ${lot.name} they want for now. A black market will clean it, or it can be handed in at a starport.` : null;
}

/** Why a lot stowed in a fuel tank compartment can't be reached, or null. */
export const shutAway = (g: GameState, lot: Lot & { kind: "goods" }): string | null =>
  (lot.hidden === "fuel" && g.ship.fuel > SHIP.fuelCapacity * 0.25 + 1e-9 ? `The ${lot.name} is in a fuel tank compartment: it can only be reached with the tanks a quarter full or less.` : null);

/** Why a lot of goods can't be sold here, or null. */
function noSaleOf(g: GameState, u: Universe, w: World, lot: Lot & { kind: "goods" }): string | null {
  const held = inspectionBlock(g);
  if (held) return `${held}.`;
  if (banOf(GOODS.find((x) => x.d66 === lot.d66)!, w.profile.law) !== null) return `${lot.name} can't be sold openly at ${w.name}: only on the black market.`;
  return stolenBlock(g, w, lot, portAt(u, g, w)) ?? resaleBlock(g, w, lot, portAt(u, g, w)) ?? shutAway(g, lot);
}

/** One buyer's deal (buyerAt): what they want of the lot, the rest left aboard, the market glutted the more. */
function dealOnce(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], index: number): GameState {
  const lot = g.ship.hold[index] as Lot & { kind: "goods" };
  const good = GOODS.find((x) => x.d66 === lot.d66)!;
  const v = saleValue(g, u, w, crew, lot);
  const gain = v.total - lot.paid * v.tons;
  const hold = v.left > 0 ? g.ship.hold.map((l, i) => (i === index ? { ...l, tons: v.left } : l)) : g.ship.hold.filter((_, i) => i !== index);
  const line = `Sold ${v.tons} t of ${lot.name} at ${w.name} for ${cr(v.total)} (${v.pct}%${v.spoiled ? `, ${v.spoiled}% spoiled in the tainted bay` : ""}; ${gain >= 0 ? "profit" : "loss"} ${cr(Math.abs(gain))})${v.left > 0 ? `: this buyer would take no more, ${v.left} t left aboard` : ""}.`;
  const heard = lot.stolen && atCorsairBase(g) ? corsairsHear(g, "goods") : g;
  return { ...heard, ship: { ...heard.ship, credits: g.ship.credits + v.total, books: booked(g.ship, "sales", v.total, lot.name), hold, gluts: glutted(g, portAt(u, g, w), good, v.tons, v.wants), tradedAt: tradedHere(g, w), log: logged(g, line) } };
}

/** Sell to the next buyer here (buyerAt) as much of a lot of goods as they want. */
export function sell(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], index: number): GameState | string {
  const lot = g.ship.hold[index];
  if (!lot || lot.kind !== "goods") return g;
  const why = noSaleOf(g, u, w, lot);
  if (why) return why;
  // Negotiating the deal is a Broker check, 1D hours (CRB p66).
  return addTask(dealOnce(g, u, w, crew, index), { kind: "sell", label: `Selling ${lot.name}`, hours: spanD(1) });
}

/** The whole of a lot sold, buyer after buyer, each at the glut the ones before left (sellAll; contraband.ts sellBlack): what the next one gives, and their deal. */
export function dealAll(g: GameState, value: (g: GameState) => { tons: number; left: number; pct: number }, once: (g: GameState) => GameState): { g: GameState; buyers: number; lastPct: number } {
  let buyers = 0, lastPct = 0;
  for (let left = Infinity; left > 0 && buyers < 1000; buyers++) {
    const v = value(g);
    // No buyer left who wants any (stolen goods on a small world: stolenBuyers).
    if (!v.tons) break;
    left = v.left; lastPct = v.pct;
    g = once(g);
  }
  return { g, buyers, lastPct };
}
const allOpen = (g: GameState, u: Universe, w: World, crew: readonly CrewMember[], index: number) =>
  dealAll(g, (x) => saleValue(x, u, w, crew, x.ship.hold[index]!), (x) => dealOnce(x, u, w, crew, index));

/** What selling the whole of a lot here would bring, buyer after buyer (sellAll): Cr, the buyers, and the last one's %. */
export function sellAllValue(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], index: number): { total: number; buyers: number; lastPct: number } {
  const lot = g.ship.hold[index];
  if (!lot || lot.kind !== "goods") return { total: 0, buyers: 0, lastPct: 0 };
  const r = allOpen(g, u, w, crew, index);
  return { total: r.g.ship.credits - g.ship.credits, buyers: r.buyers, lastPct: r.lastPct };
}

/** Sell the whole of a lot of goods here: to buyer after buyer, each deal a Broker check of 1D hours. */
export function sellAll(g: GameState, u: Universe, w: World, crew: readonly CrewMember[], index: number): GameState | string {
  const lot = g.ship.hold[index];
  if (!lot || lot.kind !== "goods") return g;
  const why = noSaleOf(g, u, w, lot);
  if (why) return why;
  const r = allOpen(g, u, w, crew, index);
  return addTask(r.g, { kind: "sell", label: `Selling ${lot.name} to ${plural(r.buyers, "buyer")}`, hours: spanD(r.buyers) });
}

/** Hire (or let go) the local broker at this world for the period. */
export function setLocalBroker(g: GameState, w: World, on: boolean, port = w.at): GameState {
  const period = periodOf(g.date);
  const market = prune(g.ship.market ?? {}, period);
  if (on) market[`${port}|${period}|broker`] = 1; else delete market[`${port}|${period}|broker`];
  return { ...g, ship: { ...g.ship, market } };
}


// ---- Freight and mail ------------------------------------------------------------

export interface FreightLot {
  id: string;
  size: LotSize;
  tons: number;
  fee: number;
}

export interface Route {
  to: World;
  /** Straight-line distance, parsecs (the traffic DM's). */
  parsecs: number;
  /** The course: the jumps it takes and each leg's parsecs. */
  jumps: number;
  legs: number[];
  /** Freight pay a ton: the book's rate for each jump on the way, added up (CRB p239: the table is for a single jump). */
  rate: number;
  /** Tons of freight on offer: every lot the book's rolls give, added up, less what the ship has taken this period. */
  freight: number;
  btn: number;
  label: string;
  lots: FreightLot[];
  /** Mail on offer: containers and the fee for all of them, if any. */
  mail?: { id: string; containers: number; fee: number };
  /** Passengers wanting each passage there this period (less those already aboard from here), and the fare for each. */
  passengers: Record<Passage, number>;
  fares: Record<Passage, number>;
}

/**
 * How far out freight, mail and passengers are offered: worlds one jump away, as the book prices and rolls them
 * ("for a single jump", Core p237). Two jumps were offered until 21 November 2026 (a house rule).
 */
export const FREIGHT_JUMPS = 1;

/** Days allowed to deliver freight, for each jump on the way: a week in jump, and two more to reach port. */
export const FREIGHT_DAYS = 21;

/**
 * Freight and mail from here to each world within one jump, this period
 * (CRB pp240-241). Lots already taken are gone.
 */
export function routesFrom(u: Universe, here: World, g: GameState, crew: readonly CrewMember[]): Route[] {
  const period = periodOf(g.date);
  // At a corsair base (house rule, the user's): a few passengers, its traffic as a population 1 world's with a class X port
  // (DM-7) and a quarter of what that gives;
  // no freight or mail, which go through the starport.
  const base = atCorsairBase(g);
  const taken = g.ship.market ?? {};
  // Finding freight: Average (8+) Broker or Streetwise (Core p240); the mail: + the highest Naval or Scout rank and
  // the highest SOC DM, whatever it is (p241).
  const finder = bestHand(inPort(g, crew), FREIGHT_FINDING);
  const soc = crew.length ? Math.max(...crew.map((m) => m.dm.SOC)) : 0;
  const rank = Math.max(0, ...crew.map(serviceRank));
  const hereDM = freightWorldDM(here.profile.population, here.profile.starport, here.profile.tech, here.zone);
  const today = dayOf(g.date);
  const shunned = (g.ship.shunned ?? []).some((s) => s.at === here.at && dayOf(s.until) > today);
  const noMail = !!g.ship.noMailUntil && dayOf(g.ship.noMailUntil) > today;
  // Worlds the ship can reach in one jump (FREIGHT_JUMPS).
  const reach = reachOf(g);
  // By the trade lanes whatever Astrogation's switch says: what a load pays goes by its course, and mustn't change with it.
  const fuel = { ...fuelPlanFor(g, u), direct: false };
  // The port's feature and this period's event (ports.ts); a corsair base has neither.
  const fx = portEffects(here, period, base ? `${here.at}/base` : here.at);
  // A hero in the news here (honours.ts heroAt; the user's, 18 December 2026): passengers seek the ship out, DM+1.
  const hero = heroAt(g, u, here) ? 1 : 0;
  const near = u.worlds.filter((w) => w !== here && canTrade(w) && parsecs(here, w) <= reach * FREIGHT_JUMPS).map((w) => w.at);
  const newMarket = base ? new Set<string>() : newMarketTo(here, period, near);
  return u.worlds
    // Nor a world we are exiled from: we could never land them there.
    .filter((w) => w !== here && tradesWithUs(g, w))
    .map((w) => ({ w, pc: parsecs(here, w) }))
    .filter(({ pc }) => pc <= reach * FREIGHT_JUMPS)
    .map(({ w, pc }) => {
      const course = pc <= reach ? [here, w] : plotFuelledCourse(u, here, w, reach, fuel);
      return { w, pc, course };
    })
    .filter((x): x is { w: World; pc: number; course: World[] } => !!x.course && x.course.length - 1 <= FREIGHT_JUMPS)
    .sort((a, c) => a.course.length - c.course.length || a.pc - c.pc || a.w.name.localeCompare(c.w.name))
    .map(({ w, pc, course }) => {
      // Paid jump by jump at the book's rate for each jump's parsecs (CRB p239: "for a single jump"), added up.
      const legs = course.slice(1).map((s, i) => parsecs(course[i]!, s));
      // A new market (ports.ts, event 10): three times the freight there, paying 2D x 5% over the rate.
      const opened = newMarket.has(w.at);
      const rate = Math.round(legs.reduce((t, l) => t + FREIGHT_RATE[Math.min(6, Math.max(1, l))]!, 0) * (opened ? 1 + fx.bonus / 100 : 1));
      const d = dice(here.at, w.at, period, "freight");
      const btn = btnOf(here, w, pc);
      // The broker's Average (8+) check, its Effect a DM to the traffic; the port's DMs to finding freight (ports.ts).
      const effect = d.roll(2) + finder.dm + moraleDM(g) - 8 + fx.freightDM + (base ? 0 : freeportFindDM(here, period, w.at));
      const traffic = hereDM + freightWorldDM(w.profile.population, w.profile.starport, w.profile.tech, w.zone) - (pc - 1) + routeTrafficDM(btn) + fame(g);
      // The book's major, minor and incidental lots, rolled as it says, then simply added up:
      // the ship takes as many tons as it wants of the total.
      const lots: FreightLot[] = [];
      for (const size of ["major", "minor", "incidental"] as LotSize[]) {
        const s = LOTS[size];
        // The port's (ports.ts): more lots at a trade nexus or in a boom, three times as many to a new market; bigger
        // ones at an industrial port or a nexus (1D times each), smaller at a makeshift port or a launch facility.
        const rolled = d.roll(freightLotDice(d.roll(2) + effect + s.dm + traffic));
        const n = Math.round(rolled * fx.freightLots * (opened ? 3 : 1));
        for (let i = 0; i < n; i++) {
          const id = `${here.at}>${w.at}|${period}|${size}|${i}`;
          const tons = Math.max(1, Math.round(d.roll(s.dice) * s.times * fx.freightTons * (fx.nexus ? nexusLotTimes(id) : 1)));
          lots.push({ id, size, tons, fee: rate * tons });
        }
      }
      // An industrial port always has freight: a major lot at least.
      if (fx.alwaysFreight && !lots.length) {
        const id = `${here.at}>${w.at}|${period}|major|0`, tons = Math.round(d.roll(LOTS.major.dice) * LOTS.major.times * fx.freightTons);
        lots.push({ id, size: "major", tons, fee: rate * tons });
      }
      const freight = Math.max(0, tonsOf(lots) - (taken[freightKey(here, w, period)] ?? 0));
      // Mail: 2D + the traffic DM banded + armed + low tech + SOC, on 12+.
      const m = d.roll(2) + mailTrafficDM(traffic + effect) + (SHIP.armed ? 2 : 0) + (here.profile.tech <= 5 ? -4 : 0) + soc + rank;
      const mailId = `${here.at}>${w.at}|${period}|mail`;
      const containers = d.roll(1);
      const mail = m >= MAIL.target && !taken[`taken|${mailId}`] && !noMail ? { id: mailId, containers, fee: containers * MAIL.fee } : undefined;
      // Passengers: a traffic roll for each passage, with the book's DMs and the route's.
      const pd = dice(here.at, w.at, period, "passengers");
      const pTraffic = findingEffect(crew, pd.roll(2)) + moraleDM(g) + Math.max(0, stewardSkill(crew))
        + (base ? passengerWorldDM(1, "X", here.zone) : passengerWorldDM(here.profile.population, here.profile.starport, here.zone))
        + passengerWorldDM(w.profile.population, w.profile.starport, w.zone) - (pc - 1) + routeTrafficDM(btn) + fame(g) + hero + fx.passengerDM;
      // The ship's name with passengers counts with those who pay for service: high and middle.
      const rep = paxRepDM(g);
      const wanting = trafficFor(pTraffic, (n) => pd.roll(n), { high: rep, middle: rep });
      const passengers = {} as Record<Passage, number>, fares = {} as Record<Passage, number>;
      for (const p of PASSAGES) {
        // At a corsair base, a quarter of what the roll gives: few go there to travel on.
        // The port's (ports.ts): three times as many at a passenger port, twice in a boom, half at a launch facility.
        passengers[p] = Math.max(0, (base ? Math.floor(wanting[p] / 4) : Math.round(wanting[p] * fx.passengers)) - (taken[paxKey(here, w, period, p)] ?? 0));
        // A fare for each jump on the way (CRB p238: the cost "is for a single jump").
        fares[p] = legs.reduce((t, l) => t + fareFor(p, l), 0);
      }
      return { to: w, parsecs: pc, jumps: legs.length, legs, rate, freight: shunned || base ? 0 : freight, btn, label: routeLabel(btn), lots: shunned || base ? [] : lots.sort((x, y) => y.tons - x.tons), ...(mail && !base ? { mail } : {}), passengers, fares };
    });
}

/** The market record of passengers of a passage taken aboard from here to there this period. */
function paxKey(here: World, to: World, period: number, p: Passage): string {
  return `taken|${here.at}>${to.at}|${period}|pax|${p}`;
}

/**
 * Why the ship can't take on these passengers as well as those aboard (staterooms, low berths, stewards, the hold
 * for luggage and basic passengers bedded down there), or null if it can; and how many basic ones would go in the
 * hold. Boarding and Broker's sliders both ask this, so what the sliders allow can always board.
 */
export function boardingBlock(g: GameState, crew: readonly CrewMember[], n: Record<Passage, number>, extraTons = 0): { why: string | null; basicHold: number } {
  const b = berthsOf(g, crew);
  // High and middle passengers need a stateroom each; basic ones double up in what is left (a spare bed
  // beside a basic passenger already aboard too), and the rest bed down in the hold, two tons each.
  const rooms = n.high + n.middle;
  if (rooms > b.freeRooms) return { why: `High and middle passengers need a stateroom each: ${rooms} wanted, ${b.freeRooms === 0 ? "none" : b.freeRooms} free.`, basicHold: 0 };
  const inRoomsNow = aboard(g).basic - basicInHold(g) - inBrigs(g);
  const beds = (b.freeRooms - rooms) * 2 + (inRoomsNow % 2);
  const basicHold = Math.max(0, n.basic - beds);
  if (n.low > b.freeLow) return { why: `They need ${plural(n.low, "low berth")}; ${b.freeLow === 0 ? "none are" : b.freeLow === 1 ? "1 is" : `${b.freeLow} are`} free.`, basicHold };
  // A level of Steward for every 10 high passengers and every 100 middle; Steward 0 serves 10 middle (Core p158).
  if ((n.high || n.middle) && !stewardsCover(b.service, b.high + n.high, b.middle + n.middle)) return { why: b.stewards
    ? `A level of Steward looks after 10 high or 100 middle passengers (Steward 0, 10 middle): the stewards' ${plural(b.service.levels, "level")}${b.service.zeros ? ` and ${b.service.zeros} at Steward 0` : ""} can't serve ${b.high + n.high} high and ${b.middle + n.middle} middle.`
    : "High and middle passengers need a steward: nobody holds the steward post (Admin can give someone the role).", basicHold };
  const luggage = Math.round((PASSAGES.reduce((s, p) => s + n[p] * LUGGAGE_TONS[p], 0) + basicHold * BASIC_HOLD_TONS) * 10) / 10;
  if (luggage + extraTons > roomLeft(g)) return { why: `They take ${luggage} t of the hold${basicHold ? ` (${plural(basicHold, "basic passenger")} bedded down there)` : ""}; it has room for ${tenths(roomLeft(g) - extraTons)}.`, basicHold };
  return { why: null, basicHold };
}

/**
 * Take passengers aboard for a destination: their fares are paid now, less
 * their life support. Says why instead if they can't all be taken.
 */
export function board(g: GameState, here: World, route: Route, want: Record<Passage, number>, crew: readonly CrewMember[]): GameState | string {
  const n = {} as Record<Passage, number>;
  for (const p of PASSAGES) n[p] = Math.max(0, Math.floor(want[p] || 0));
  const total = PASSAGES.reduce((s, p) => s + n[p], 0);
  if (!total) return g;
  for (const p of PASSAGES) if (n[p] > route.passengers[p]) return `Only ${route.passengers[p]} want ${p} passage to ${route.to.name}.`;
  const { why, basicHold } = boardingBlock(g, crew, n);
  if (why) return why;
  const period = periodOf(g.date);
  const market = prune(g.ship.market ?? {}, period);
  const groups = PASSAGES.filter((p) => n[p] > 0).map((p) => {
    const key = paxKey(here, route.to, period, p);
    const id = `${key.slice(6)}|${market[key] ?? 0}`;
    market[key] = (market[key] ?? 0) + n[p];
    return { id, passage: p, count: n[p], from: here.at, to: route.to.at, fare: route.fares[p] * n[p], boarded: now(g).date, ...(p === "basic" && basicHold ? { inHold: basicHold } : {}) };
  });
  const fares = groups.reduce((s, x) => s + x.fare, 0);
  const support = PASSAGES.reduce((s, p) => s + n[p] * PASSENGER_LIFE_SUPPORT[p], 0);
  const who = groups.map((x) => `${x.count} ${x.passage}`).join(", ");
  // Boarding takes 1D hours (a house rule, the user's, 28 November 2026: the book gives no time; as long as a deal).
  return addTask({ ...g, ship: { ...g.ship, market, credits: g.ship.credits + fares - support, books: booked(g.ship, "passengers", fares - support),
    passengers: [...(g.ship.passengers ?? []), ...groups],
    log: logged(g, `Boarded ${who} for ${route.to.name}: fares ${cr(fares)}, less ${cr(support)} life support.`) } },
    { kind: "board", label: `Boarding passengers for ${route.to.name}`, hours: spanD(1) });
}

/** The market record of freight tons taken from here to there this period. */
function freightKey(here: World, to: World, period: number): string {
  return `taken|${here.at}>${to.at}|${period}|freight`;
}

/** Load tons of freight and/or the mail for a destination. Says why instead if it can't. */
export function loadFreight(g: GameState, here: World, route: Route, freightTons: number, mail: boolean): GameState | string {
  const ft = Math.max(0, Math.floor(freightTons));
  if (ft > route.freight) return `There are only ${route.freight} tons of freight for ${route.to.name}.`;
  const mailTons = mail && route.mail ? route.mail.containers * MAIL.tonsPerContainer : 0;
  const tons = ft + mailTons;
  if (tons > roomLeft(g)) return `That is ${tons} tons; the hold has room for ${roomLeft(g)}.`;
  const period = periodOf(g.date);
  const market = prune(g.ship.market ?? {}, period);
  const due = addDays(now(g).date, FREIGHT_DAYS * Math.max(1, route.jumps));
  const key = freightKey(here, route.to, period);
  const added: Lot[] = ft ? [{ kind: "freight", id: `${key.slice(6)}|${market[key] ?? 0}`, tons: ft, from: here.at, to: route.to.at, toName: route.to.name, fee: route.rate * ft, due }] : [];
  if (ft) market[key] = (market[key] ?? 0) + ft;
  if (mail && route.mail) {
    added.push({ kind: "mail", id: route.mail.id, tons: mailTons, containers: route.mail.containers, from: here.at, to: route.to.at, fee: route.mail.fee });
    market[`taken|${route.mail.id}`] = 1;
  }
  // Loading takes 10D minutes, the mail with it (a house rule, the user's, 28 November 2026: the book gives no time).
  return addTask({ ...g, ship: { ...g.ship, market, hold: [...g.ship.hold, ...added],
    log: logged(g, `Loaded ${tons} t for ${route.to.name}${mail && route.mail ? ", with the mail" : ""}.`) } },
    { kind: "load", label: `Loading ${ft ? "freight" : "the mail"} for ${route.to.name}`, hours: spanD(10) / 60 });
}

/** How long a let-down shipper (three months), or the post office (a year), remembers. */
export const SHIPPER_GRUDGE_DAYS = 91;
export const MAIL_GRUDGE_DAYS = 365;

/**
 * What dumping a freight lot or the mail costs (a house rule: the book does
 * not say). Freight: the shipper is owed the freight fee back as
 * compensation, and ships nothing more with you from that world for three months.
 * Mail: no fee to pay, but the post office trusts the ship with no mail
 * anywhere for a year.
 */
export function dumpCost(l: Lot): { owed: number; text: string } {
  if (l.kind === "freight") {
    if (l.mission) return { owed: 0, text: "The job it was for is lost, and its pay with it; the patron's port ships nothing more with you for three months." };
    const owed = l.fee;
    if (!owed) return { owed, text: "The job it was for is over: nobody is owed anything for it." };
    return { owed, text: `No fee is paid, the shipper is owed the fee in compensation, ${cr(owed)}, and will ship nothing more with you from where it was loaded for three months.` };
  }
  if (l.kind === "mail") return { owed: 0, text: "No fee is paid, and the post office will trust the ship with no mail anywhere for a year." };
  return { owed: 0, text: `The goods are lost${l.mission ? ", and the job they are for with them" : l.paid ? `, and the ${cr(l.paid * l.tons)} paid for them` : ""}. Only in space, away from a port.` };
}

/** Whether the ship is out in space, where cargo can be jettisoned: not docked or landed (under way counts), and not in jump. */
export function inSpace(g: GameState): boolean {
  return !g.ship.jump && (!!g.ship.trip || !isBerthed(g.ship.loc));
}

/**
 * Why nothing can be jettisoned now, or null: hunters or a patrol alongside, waiting on our answer or fighting us, would see it
 * go (the user's, 17 December 2026). Hiding it away is another matter.
 */
export const dumpBlock = (g: GameState): string | null => {
  const c = g.ship.combat, foe = foeOf(c?.foe);
  return c && !c.outcome && !c.training && foe.take.arrest ? `Not with ${foe.they} watching: they would see it go` : null;
};

/**
 * Jettison a lot. Freight or the mail: no fee, and what dumpCost says (throws if it cannot be paid for).
 * Trade goods: lost, and only out in space (throws at a port); a way to be rid of contraband before a search.
 */
export function dump(g: GameState, u: Universe, index: number): GameState | string {
  const l = g.ship.hold[index], watched = dumpBlock(g);
  if (!l) return g;
  if (watched) return `${watched}.`;
  if (l.kind === "goods") {
    if (!inSpace(g)) return "Cargo can only be jettisoned out in space, not at a port.";
    return { ...g, ship: { ...g.ship, hold: g.ship.hold.filter((_, i) => i !== index),
      log: logged(g, `Jettisoned ${l.tons} t of ${l.name}${l.paid ? `, bought for ${cr(l.paid * l.tons)}` : ""}.`) } };
  }
  const c = dumpCost(l);
  if (c.owed > g.ship.credits) return `Dumping it means paying the shipper ${cr(c.owed)}; the ship has ${cr(g.ship.credits)}.`;
  const until = addDays(g.date, l.kind === "freight" ? SHIPPER_GRUDGE_DAYS : MAIL_GRUDGE_DAYS);
  const from = u.byHex.get(l.from)?.name ?? l.from, to = u.byHex.get(l.to)?.name ?? l.to;
  const what = l.kind === "mail" ? `the mail for ${to}` : `${l.tons} t of freight from ${from} for ${to}`;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - c.owed, books: booked(g.ship, l.kind === "mail" ? "mail" : "freight", -c.owed), hold: g.ship.hold.filter((_, i) => i !== index),
    ...(l.kind === "freight" ? (!l.mission && !l.fee) ? {} : { shunned: [...(g.ship.shunned ?? []).filter((s) => s.at !== l.from), { at: l.from, until }] } : { noMailUntil: until }),
    log: logged(g, `Dumped ${what}${c.owed ? `, paying the shipper ${cr(c.owed)}` : ""}.`) } };
}

/** The task a Black-listed ship is held by the authorities with. */
const HELD = "Held by the port authority";

/** Pay the fine and be released at once. Says why instead if the account can't cover it. */
export function payFine(g: GameState): GameState | string {
  const h = g.ship.held;
  if (!h) return g;
  if (g.ship.credits < h.fine) return `The fine is ${cr(h.fine)}; the account has ${cr(g.ship.credits)}.`;
  const freed = cancelTasks(g, (t) => t.kind === "held");
  return { ...freed, ship: { ...freed.ship, held: undefined, credits: freed.ship.credits - h.fine, books: booked(freed.ship, "law", -h.fine), log: logged(g, `Paid the port authority's fine, ${cr(h.fine)}, and the ship is free to go.`) } };
}

/** The polity a held ship is held in, while an Admiral's favour is held there to free her (honours.ts favoursIn); else null. */
export function favourFor(g: GameState, u: Universe): string | null {
  const w = g.ship.held && u.byHex.get(g.ship.held.at), auth = w ? authorityOf(w).id : null;
  return auth && favoursIn(g, auth) > 0 ? auth : null;
}

/** An Admiral's favour called in (honours.ts; the user's, 18 December 2026): the port authority lets the ship go, the fine waived. */
export function favourFreesShip(g: GameState, u: Universe): GameState | string {
  const h = g.ship.held, auth = favourFor(g, u);
  if (!h) return g;
  if (!auth) return "No Admiral's favour is held in this polity.";
  const freed = cancelTasks(g, (t) => t.kind === "held");
  return spendFavour({ ...freed, ship: { ...freed.ship, held: undefined } }, auth, `the port authority at ${u.byHex.get(h.at)?.name ?? h.at} lets the ship go, the fine of ${cr(h.fine)} waived`);
}

/** Berthing at a starport, Cr per 1D, by class (CRB): E and X charge nothing. */
const BERTHING: Readonly<Record<string, number>> = { A: 1_000, B: 500, C: 100, D: 10 };

/** A week's berthing at a port (its system's hex, its name and class): rolled once for each starport and kept (Core p257). */
export function berthRate(at: string, name: string, cls: string): number {
  return (BERTHING[cls] ?? 0) * dice(at, name, cls, "berth").roll(1);
}

/** Berthing charged to the account, or owed until it can cover it: what changes on the ship, and the log's word on it. */
export function chargeBerth(g: GameState, cost: number): { ship: Partial<GameState["ship"]>; note: string } {
  const due = (g.ship.berthOwed ?? 0) + cost;
  if (cost <= 0 || due <= g.ship.credits) return { ship: { credits: g.ship.credits - cost, books: booked(g.ship, "berthing", -cost) }, note: "" };
  return { ship: { berthOwed: due }, note: `, owed until the account can cover it${due > cost ? `, ${cr(due)} in all` : ""}` };
}

/**
 * Berthing (CRB p154 and p257): a weekly cost while docked at a starport's
 * highport or landed at it, 1D times the class's rate, charged on arriving and
 * again each week the ship stays; leaving (a trip, orbit, a jump) ends the stay. With the account short it is owed, as
 * other bills are, and paid as soon as the account covers it, wherever the ship is (the user's, 17 December 2026: it put
 * the account in debt). At a starport of a polity whose Navy or Scouts honour us (honoured.ts), berthing is free.
 */
export function berth(g0: GameState, u: Universe): GameState | null {
  const g = honouredNow(g0, u);
  return stay(g, u) ?? (g === g0 ? null : g);
}

/** Who honours us at the starport the ship is at, kept on the ship (honoured.ts honouredHere): the same game if unchanged. */
function honouredNow(g: GameState, u: Universe): GameState {
  const here = atMarket(g) ? u.byHex.get(g.at) : undefined, by = here ? honouredBy(g, u, here) : null;
  if (!here || by === honouredHere(g)) return g;
  return { ...g, ship: { ...g.ship, honouredAt: by ? { at: g.at, by } : undefined } };
}

/** Berthing for the stay (berth). */
function stay(g: GameState, u: Universe): GameState | null {
  // Held, and the hold has run its course: free to go.
  if (g.ship.held && !doing(g, "held")) return { ...g, ship: { ...g.ship, held: undefined } };
  const owing = g.ship.berthOwed;
  if (owing && g.ship.credits >= owing) {
    return { ...g, ship: { ...g.ship, berthOwed: undefined, credits: g.ship.credits - owing, books: booked(g.ship, "berthing", -owing), log: logged(g, `Paid the berthing we owed: ${cr(owing)}.`) } };
  }
  // Leaving port ends the stay, and a search for a black-market contact still unfinished; a contact found stays its
  // 28 days (contraband.ts, the user's rule), there to deal with again on coming back.
  const bm = g.ship.blackMarket, keepBm = bm?.found && bm.until ? bm : undefined;
  // Leaving port: the week paid stays paid (the user's ruling, 14 December 2026: a ship back within the week paid for
  // it twice), so a return before it runs out costs nothing.
  if (!atMarket(g)) {
    const b = g.ship.berth, kept = b && dayOf(g.date) < dayOf(b.until) ? { ...b, left: true as const } : undefined;
    const same = kept && b?.left;
    return (b && !same) || (bm && !keepBm) ? { ...g, ship: { ...g.ship, berth: kept, blackMarket: keepBm } } : null;
  }
  const b0 = g.ship.berth;
  if (b0 && !b0.left && b0.at === g.at && dayOf(g.date) < dayOf(b0.until)) return null;
  const here = u.byHex.get(g.at);
  if (!here) return null;
  // Docked: the main world's port; landed: the port of the body it is on (a moon's may differ).
  let cls = here.uwp.charAt(0).toUpperCase(), name = here.name;
  if (g.ship.loc.mode === "landed") {
    const { system, names } = systemOfWorld(u, here, g.date);
    const b = bodyAt(g.ship.loc, bodiesFor(system, names, here));
    cls = portOf(b) ?? cls;
    name = b.name;
  }
  // Back at the port she left, within the week paid: nothing more to pay. Anywhere else, or later, a new stay.
  if (b0?.left) {
    if (b0.at === g.at && (b0.port ?? name) === name && dayOf(g.date) < dayOf(b0.until)) {
      const { left: _l, ...stay } = b0;
      return { ...g, ship: { ...g.ship, berth: { ...stay, port: name }, log: berthRate(g.at, name, cls) ? logged(g, `Berthing at ${name}: ours until ${b0.until}${g.ship.berthOwed ? `, with ${cr(g.ship.berthOwed)} of berthing still owed` : ", already paid"}.`) : g.ship.log } };
    }
  }
  const b = b0?.left ? undefined : b0;
  const again = b && b.at === g.at;
  // Every week that has run out is paid for, however long the stay ran on (a long task, a spell in prison).
  const weeks = again ? Math.floor((dayOf(g.date) - dayOf(b.until)) / 7) + 1 : 1;
  const by = honouredHere(g), cost = by ? 0 : berthRate(g.at, name, cls) * weeks;
  const charged = chargeBerth(g, cost);
  const span = weeks === 1 ? "week" : `${weeks} weeks`;
  // Free berthing said once, on arriving (honoured.ts), not each week.
  let log = cost ? logged(g, `Berthing at ${name} (class ${cls}), ${again ? "another" : "a"} ${span}: ${cr(cost)}${charged.note}.`)
    : by && !again && berthRate(g.at, name, cls) ? logged(g, `Berthing at ${name} (class ${cls}): ${honourText(by)}.`) : g.ship.log;
  let next: GameState = { ...g, ship: { ...g.ship, berth: { at: g.at, port: name, until: again ? addDays(b.until, weeks * 7) : addDays(g.date, 7) }, ...charged.ship, log } };
  // A Black-listed ship arriving at a strict port (a Red Zone, or Law Level 9+): on 8+ the
  // authorities hold it for 1D days, unless the fine is paid (house rule).
  if (!again && (g.ship.quirks ?? []).includes("blacklisted") && (here.zone === "R" || here.profile.law >= 9)) {
    const d = dice(g.at, g.date, "inspect");
    if (d.roll(2) >= 8) {
      const days = spanD(1, d.random), fine = d.roll(1) * 5_000;
      log = logWith(log, `${logDate(g)} The port authority at ${name} has the ship on its black list: held for ${hoursText(days * 24)}, or a fine of ${cr(fine)}.`);
      next = addTask({ ...next, ship: { ...next.ship, held: { at: g.at, fine }, log } }, { kind: "held", label: HELD, hours: days * 24 });
    }
  }
  return next;
}

/**
 * Freight and mail for this world, delivered and paid for (late freight pays
 * less: 1D+4 x 10% off). Returns null if there is nothing to deliver here.
 */
export function deliver(g0: GameState, u: Universe): GameState | null {
  // Customs or the police aboard: passengers, freight and mail wait until they are done (tasks.ts underInspection).
  if (!atMarket(g0) || inspectionBlock(g0)) return null;
  const here = u.byHex.get(g0.at);
  if (!here) return null;
  // Passengers for here leave first; low passengers are revived, and some may not live.
  // A patron's passenger is the job's (patrons.ts jobsHere), not a fare's.
  const leaving = (g0.ship.passengers ?? []).filter((p) => p.to === g0.at && !p.mission);
  let g = giveUp(g0, u, here);
  if (leaving.length) {
    const crew = readCrew(g0.ship.crewSeed) ?? [];
    let log = g.ship.log ?? [];
    const lost = new Map<string, number>();
    for (const p of leaving) {
      if (p.passage === "low") {
        const d = dice(p.id, "revive");
        // Each passenger's END (2D, as anyone's: Core p13) gives its DM; then the Medic's check.
        const died = Array.from({ length: p.count }, () => { const end = characteristicDM(d.roll(2)); return !revive(crew, d.roll(2), end, SHIP.tl, moraleDM(g0)); }).filter(Boolean).length;
        lost.set(p.id, died);
        log = [`${logDate(g0)} ${plural(p.count, "low passenger")} revived at ${here.name}${died ? `: ${died} did not survive` : ", all alive"}.`, ...log];
      } else {
        log = [`${logDate(g0)} ${p.count} ${PASSAGE_NAME[p.passage].toLowerCase()} passenger${p.count === 1 ? "" : "s"} disembarked at ${here.name}.`, ...log];
      }
    }
    // The revivals rest on the Medic aboard: on the bridge HUD with the rest of the arrival.
    const revived = log.slice(0, log.length - (g.ship.log ?? []).length).filter((l) => l.includes("low passenger"));
    // How their trip went: the service, any event, the ship's name with passengers (paxevents.ts).
    g = settleVoyages({ ...g, ship: { ...g.ship, log: log.slice(0, LOG_CAP) } }, here, crew, leaving, lost, u);
    g = withHud({ ...g, ship: { ...g.ship, passengers: (g.ship.passengers ?? []).filter((p) => !leaving.includes(p)) } }, [...revived].reverse());
  }
  const due = g.ship.hold.filter((l) => l.kind !== "goods" && l.to === g.at && !(l.kind === "freight" && l.mission));
  if (!due.length) return g === g0 ? null : g;
  let credits = g.ship.credits, mailIn = 0;
  let log = g.ship.log ?? [];
  for (const l of due) {
    if (l.kind === "goods") continue;
    let fee = l.fee;
    const late = l.kind === "freight" && dayOf(g.date) > dayOf(l.due);
    if (late) fee = Math.round(fee * (1 - lateTenths(l.id) / 10));
    credits += fee;
    if (l.kind === "mail") mailIn += fee;
    const what = l.kind === "mail" ? `${plural(l.containers, "mail container")}` : `${l.tons} t of freight`;
    log = logWith(log, `${logDate(g)} Delivered ${what} at ${here.name}: ${cr(fee)}${late ? " (late)" : ""}.`);
  }
  return { ...g, ship: { ...g.ship, credits, books: booked({ ...g.ship, books: booked(g.ship, "mail", mailIn) }, "freight", credits - g.ship.credits - mailIn), log, hold: g.ship.hold.filter((l) => !due.includes(l)) } };
}
