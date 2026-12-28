/**
 * The black market and smuggling (Core Rulebook 2022 pp241-245 and 255-257).
 *
 * Buying and selling:
 * - Goods 61-65 on the Trade Goods table are illegal throughout the Imperium,
 *   and a world's own law bans more (tables.ts LOCAL_BANS: Advanced Weapons
 *   are military weapons, banned at Law Level 3). Where a good is banned it
 *   can't be bought or sold on the open market, only on the black market.
 *   At Law Level 0 nothing is banned: the open market buys the illegal goods
 *   there (the user's ruling, 5 December 2026), though it never sells them.
 * - A black market is found at a starport on a world of Law Level 1 or more:
 *   an Average (8+) Streetwise check (EDU or SOC), 1D days of asking around.
 *   Or a fixer is hired: Streetwise 2D/3, DM+2 to the deal for knowing the
 *   trade, 20% of it, and on a natural 2 an informer. The contact lasts until
 *   the ship leaves port.
 * - The black-market supplier has the illegal goods the world's trade codes
 *   make, and one more at random (1D on the table's sixth row; 66, Exotics,
 *   is left out). Prices are the book's. A good banned locally sells at the
 *   higher of its Sale DM and the world's Law Level less the ban's.
 * - The trade lanes' DM (house rule, market.ts laneDM) is left out here. The
 *   lanes count the lawful traffic a port turns round: what comes in on them
 *   is on a manifest, and a busy port's goods compete because buyers can
 *   shop around in the open. Contraband comes in however the smugglers
 *   bring it, a busy port watches its docks more closely, and a buyer on the
 *   black market can't shop around; the illegal goods' own trade-code DMs
 *   and a local ban's Law Level already price how scarce and wanted it is.
 *
 * Getting caught:
 * - On the first approach to a starport in a system, 2D (DM-1 for a
 *   black-listed ship, as acting suspiciously) at or under the port's own
 *   Law Level (Traveller Companion 2024 p140, law.ts portLawOf): the police
 *   check the ship. A port with no security force (p141, portSecurityOf)
 *   checks, searches and arrests nobody, and sends no customs aboard. An Average (8+) Admin (EDU) or Streetwise
 *   (INT) check satisfies them; otherwise they search it. Customs, sent
 *   aboard by traffic control, search it too.
 * - Police met in space board a ship carrying contraband on 2D at or under
 *   the system's Law Level, and search it. An informer has the port police
 *   search the ship as it leaves (DM+2).
 * - A search finds contraband on 8+ (house rule: the book has no search
 *   roll), at a starport with its security force's DM (house rule, -2 for a
 *   minimal force to +4 for a private army). Goods stowed out of sight are harder to find (High Guard): one roll
 *   for the whole search, DM-4 against a concealed compartment (p62, up to 5% of
 *   the hull) and DM-6 against a fuel tank compartment (p50, in the tanks, and
 *   reached only with them three-quarters empty). Only what is found is seized,
 *   and only that is before the court. An older ship's "concealed smuggling
 *   compartments" quirk is concealed compartments of 2% of the hull.
 * - Caught: the contraband is seized and the court sentences on 2D + the
 *   world's Law Level less the ban's level (the world's court, its ban: house
 *   rule, as the port's own law sets only how its police work), less the Effect of the crew's Advocate check
 *   (CRB p257). Where the court gives a choice (prison, exile or a fine) the
 *   captain picks. Prison passes the months with the ship impounded; years,
 *   life or death end the game. The lenient setting caps sentences at a fine
 *   or exile.
 */
import { type ShipState } from "../shipstate";
import { patronOf, withPatron } from "../byid";
import { tonsOf } from "./cargo";
import { andList, cap, possessive, signed, cr, plural } from "../text";
import { readCrew } from "../crewstore";
import { type Dice, dice } from "../seeded";
import { rollFor, unasked } from "../rolling";
import { moraleDM } from "../payroll";
import { type GameState } from "../game";
import { parsecs, type Universe, type World } from "../universe";
import { dayOf, addDays, periodOf, clockHours, dateAfter } from "../calendar";
import { logWith } from "../logarchive";
import { withHud } from "../hudlines";
import { later, now } from "../gameclock";
import { atBaseStation, atStarport, hasNavalBase, portSecurityOf } from "../bases";
import { GOODS, PURCHASE_PCT, SALE_PCT, pctFor, SUPPLIER_BROKER, banOf, type Good } from "./tables";
import { buyLot, nearestPaying, dmFor, codesOf, canTrade, crewBroker, dealAll, glutDM, glutted, nextBuyer, cargoTons, prospectFrom, resaleBlock, shutAway, stolenBlock, type Dealer, type Offer, type Prospect } from "./market";
import { SHIP } from "../ship";
import { reachOf } from "../route";
import { spanD, hoursText } from "../rules";
import { handFor, type CrewMember } from "../crew";
import { bestHand, better, canAct, chance, handDMs, handOf, type Hand, type Stat } from "../skills";
import { readSettings } from "../settings";
import { CRIME_NAME, type FootCrime, stored as storedLaw, attacksOf, chargeAt, type Charge, crimeScene, isOffence, wantedLookup, withoutAttacks, laidUpWithout, type Offence, onRecord, advisoryDM, authorityOf, honoursLetters, lawNow, piracySeverity, portLawOf, raisedAdvisory, unproven, warningOf, withLaw, attackViolence, type Authority, type Court, type Sentence } from "../law";
import { atCorsairBase, BASE_REACH } from "../corsair";
import { corsairsHear } from "../corsairstanding";
import type { Prize } from "../marque";
import { safeConductAt } from "../missions";
import { letDown, crimeOf } from "../patrons";
import { renownAt, bestIn, favoursIn, friendlyTransponder, spendFavour, loseTopContact } from "../honours";
import { callOff, courtAuth } from "../favours";
import { exiledFrom, portEffects, portFeature, type Lacks } from "../ports";
import type { Lot } from "./cargo";
import { doing, addTask, inspectionBlock, fastForwardTask } from "../tasks";
import { logDate, logged, loggedOn } from "../shiplog";
import { booked, cantAfford } from "../books";
import { withArrivalLaw, caseLine, seized } from "../arrive";
import { inspectionOf, pullRank, type Inspection } from "./inspection";
export { violenceOf } from "../law";

/** A military port, or a security clampdown this period (ports.ts): DM+2 to the police's check on approach and to searches. */
const tighter = (g: GameState, w: World) => portEffects(w, periodOf(g.date)).security;

/** A search finds contraband on 8+; in a concealed compartment DM-4, a fuel tank compartment DM-6; an informer's tip DM+2. */
export const SEARCH = { target: 8, compartments: -4, fuelCompartments: -6, informer: 2 };

/** Where a lot is: in the hold, or stowed in a hidden compartment. */
export type Stowed = "hold" | "compartment" | "fuel";
export const STOWED_DM: Record<Stowed, number> = { hold: 0, compartment: SEARCH.compartments, fuel: SEARCH.fuelCompartments };
const stowedOf = (l: Lot): Stowed => (l.kind === "goods" && l.hidden) || "hold";

/** The hidden compartments aboard: tons of each and how much is stowed in them, and whether the fuel tank ones can be reached. */
export function compartmentsOf(g: GameState): { concealed: number; fuel: number; inConcealed: number; inFuel: number; fuelOpen: boolean } {
  // The quirk's compartments, on no plan (shipyard.ts): 2% of the hull.
  const quirk = (g.ship.quirks ?? []).includes("smuggling") ? Math.max(1, Math.round(SHIP.tons * 0.02)) : 0;
  const tonsIn = (k: Stowed) => g.ship.hold.reduce((t, l) => t + (stowedOf(l) === k ? l.tons : 0), 0);
  return { concealed: SHIP.concealedTons + quirk, fuel: SHIP.fuelCompartmentTons, inConcealed: tonsIn("compartment"), inFuel: tonsIn("fuel"),
    fuelOpen: g.ship.fuel <= SHIP.fuelCapacity * 0.25 + 1e-9 };
}

/**
 * Stow goods out of sight, or bring them back into the hold: as much of a lot as there is room for (the rest stays
 * where it was, as a lot of its own). While the ship is being searched too (the user's, 16 December 2026): what the
 * search finds is worked out again for where things are now. Says why instead if none can be moved.
 */
export function stow(g: GameState, w: World, index: number, to: Stowed): GameState | string {
  const lot = g.ship.hold[index];
  if (!lot || lot.kind !== "goods") return "Only goods can be stowed.";
  const from = stowedOf(lot);
  if (from === to) return g;
  const c = compartmentsOf(g);
  if ((from === "fuel" || to === "fuel") && !c.fuelOpen) return "The fuel tank compartments can only be reached with the tanks a quarter full or less.";
  const room = to === "compartment" ? c.concealed - c.inConcealed : to === "fuel" ? c.fuel - c.inFuel : SHIP.cargoCapacity - cargoTons(g);
  const tons = Math.min(lot.tons, Math.floor(room * 10) / 10);
  if (tons <= 0) return to === "hold" ? "The hold is full." : to === "fuel" ? "The fuel tank compartments are full." : "The concealed compartments are full.";
  const { hidden: _h, ...plain } = lot;
  const moved = { ...plain, tons, ...(to === "hold" ? {} : { hidden: to }) };
  const left = Math.round((lot.tons - tons) * 10) / 10;
  const hold = [...g.ship.hold];
  hold.splice(index, 1, moved, ...(left > 0 ? [{ ...lot, tons: left }] : []));
  // Back with the rest of the same lot where it went (bought together, at one price), as one lot again.
  const same = (a: Lot, b: Lot) => a !== b && a.kind === "goods" && b.kind === "goods" && a.d66 === b.d66 && a.paid === b.paid && a.from === b.from
    && a.bought === b.bought && !!a.stolen === !!b.stolen && a.raid === b.raid && stowedOf(a) === stowedOf(b)
    && a.mission === b.mission && a.marque === b.marque && a.port === b.port && a.mined === b.mined;
  const twin = hold.findIndex((x) => same(x, moved));
  if (twin >= 0) {
    const t = hold[twin] as Extract<Lot, { kind: "goods" }>;
    hold[twin] = { ...t, tons: Math.round((t.tons + tons) * 10) / 10 };
    hold.splice(hold.indexOf(moved), 1);
  }
  const where = to === "hold" ? "out into the hold" : to === "fuel" ? "in a fuel tank compartment" : "in the concealed compartments";
  return searchedAgain({ ...g, ship: { ...g.ship, hold, log: logged(g, `${to === "hold" ? "Brought" : "Stowed"} ${tons} t of ${lot.name} ${where}.`) } }, w);
}
/** A fixer: DM+2 to the deal, 20% of it. */
export const FIXER = { dm: 2, cut: 0.2 };
/** The tasks of finding a contact. */
const LOOKING = "Looking for a black market";
const MEETING = "Meeting a fixer";
/** The tasks of bribing officials (house rules below). */
const DOCTORING = "Doctoring the watch lists";
const ARRANGING = "Arranging the port police";

const goodOf = (d66: number): Good => GOODS.find((x) => x.d66 === d66)!;


/** Whether a world has a black market to find: a starport, and a Law Level of 1 or more. */
export function hasBlackMarket(w: World): boolean {
  return canTrade(w) && w.profile.law >= 1;
}

/** Whether a lot is contraband at a world: illegal everywhere, or banned there. */
export function isContraband(lot: Lot, w: World): boolean {
  return lot.kind === "goods" && banOf(goodOf(lot.d66), w.profile.law) !== null;
}

/** The lots in the hold that are contraband at a world. */
export function contrabandAboard(g: GameState, w: World): Extract<Lot, { kind: "goods" }>[] {
  return g.ship.hold.filter((l): l is Extract<Lot, { kind: "goods" }> => isContraband(l, w));
}

/** Whether the ship is exiled from a world. */
export { exiledFrom };

/** What fuel the main world's starport can't sell us: what it's short of (ports.ts), or any, to a ship exiled from it (playtest, 16 December 2026: no port, and no pumping water in the wilds because there was one). */
export const fuelLacks = (g: GameState, w: World): Lacks | undefined => (exiledFrom(g, w) ? "fuel" : portFeature(w)?.lacks);

/** The crew member best at a check (skills.ts): skill plus the better of the characteristics. */
const bestAt = (crew: readonly CrewMember[], skill: string, stats: Stat[]): Hand => bestHand(crew, { skill, stats });

/** Who looks for the black market: the crew's best at Streetwise (EDU or SOC), and their DM. */
export function streetwise(crew: readonly CrewMember[]): Hand {
  return bestAt(crew, "Streetwise", ["EDU", "SOC"]);
}

// ---- Contacts -------------------------------------------------------------------

/** The ship's black-market contact at this world, if it has one (found or not). */
export function contactAt(g: GameState, w: World): GameState["ship"]["blackMarket"] {
  // At a corsair base the black market is open at once (corsair.ts, the user's rule): our broker deals.
  if (g.at === w.at && atCorsairBase(g)) return { at: w.at, via: "crew", found: true, who: "the corsair base" };
  return [g.ship.blackMarket, ...(g.ship.blackElsewhere ?? [])].find((c) => c && c.at === w.at && (!c.until || dayOf(c.until) >= dayOf(g.date)));
}

/** The contacts we keep at other worlds, as we look for one at `w`. */
function keptElsewhere(g: GameState, w: World): Pick<ShipState, "blackElsewhere"> {
  const today = dayOf(now(g).date);
  return { blackElsewhere: [g.ship.blackMarket, ...(g.ship.blackElsewhere ?? [])].flatMap((c) => (c?.found && c.until && c.at !== w.at && dayOf(c.until) >= today ? [c] : [])) };
}

/** Still finding one: asking around, or meeting the fixer. */
export function finding(g: GameState): boolean {
  return doing(g, "blackMarket", "fixer");
}

/** Whether the black market here is open to the ship: a contact found, and done finding. */
export function dealing(g: GameState, w: World): boolean {
  return !!contactAt(g, w)?.found && !finding(g);
}

/** The starport's DM to finding a supplier (Core p241): A +6, B +4, C +2. */
export const portSupplierDM = (w: World) => ({ A: 6, B: 4, C: 2 } as Record<string, number>)[w.profile.starport] ?? 0;

/** Tries already made to find a black-market supplier at a world this month (four-week period). */
const triesKey = (g: GameState, w: World) => `${w.at}|${periodOf(g.date)}`;
export const supplierTries = (g: GameState, w: World) => g.ship.supplierTries?.[triesKey(g, w)] ?? 0;

/** The DM the crew's Streetwise is rolled with to find a black-market supplier here now: the starport's, less a point a try this month. */
export const supplierDM = (g: GameState, w: World, crew: readonly CrewMember[]) => streetwise(crew).dm + portSupplierDM(w) + eventSupplierDM(g, w) + moraleDM(g) - supplierTries(g, w);

/** A port being rebuilt (ports.ts, event 12): workarounds round the normal channels, DM+2 to finding a supplier. */
const eventSupplierDM = (g: GameState, w: World) => portEffects(w, periodOf(g.date)).supplierDM;

/** A crew member's hand at finding a black-market supplier: Streetwise with EDU or SOC (Core p241). */
export const streetwiseOf = (m: CrewMember): Hand => handOf(m, { skill: "Streetwise", stats: ["EDU", "SOC"] });

/**
 * Who goes looking (best first), and each one's DM and chance: their Streetwise, the starport's DM, and DM-1 for every
 * search made here earlier this month. Those who go together search at the same time, each on their own: none of them
 * is an earlier try for another, but each counts as one for any search after.
 */
export function searchParty(g: GameState, w: World, crew: readonly CrewMember[], names?: readonly string[]): { m: CrewMember; hand: Hand; dm: number; chance: number }[] {
  const picked = names?.length ? crew.filter((m) => canAct(m) && names.includes(m.name)) : [...(streetwise(crew).m ? [streetwise(crew).m!] : [])];
  const before = supplierTries(g, w), port = portSupplierDM(w) + eventSupplierDM(g, w) + moraleDM(g);
  return picked.map((m) => ({ m, hand: streetwiseOf(m) })).sort((a, b) => b.hand.dm - a.hand.dm)
    .map((x) => { const dm = x.hand.dm + port - before; return { ...x, dm, chance: chance(dm, 8) }; });
}

/**
 * Ask around for a black-market supplier (Core p241): Average (8+) Streetwise, EDU or SOC, 1D days, with the
 * starport's DM and DM-1 for each search already made there this month. Several of the crew may go at once, each
 * searching on their own; the first to find one ends the search, else it ends when the last gives up. `names`: who goes (the crew's best if not said). Says why instead if there is none to find.
 */
export function lookForSupplier(g: GameState, w: World, crew: readonly CrewMember[], names?: readonly string[]): GameState | string {
  if (!hasBlackMarket(w)) return `${w.name} has no black market to find.`;
  if (finding(g)) return "Someone is already finding one.";
  const party = searchParty(g, w, crew, names);
  if (!party.length) return "Nobody to send.";
  // By the clock as it runs: a long job holds the game's own date still, and a second search rolled the first's dice.
  const t0 = now(g), d = dice(w.at, t0.date, t0.hour.toFixed(3), "streetwise");
  // 1D days each, as a span (rules.ts spanD).
  const asking = (p: (typeof party)[number]) => rollFor(`Finding a black market supplier (${p.m.name})`, 8, [...handDMs(p.hand), { label: "the port, the pay and tries this month", dm: p.dm - p.hand.dm }], d.roll(2));
  const tries = party.map((p) => { const roll = asking(p), days = spanD(1, d.random); return { ...p, total: roll + p.dm, days, found: roll + p.dm >= 8 }; });
  const finder = tries.filter((t) => t.found).sort((a, b) => a.days - b.days)[0];
  const days = finder ? finder.days : Math.max(...tries.map((t) => t.days));
  const end = dateAfter(t0, days), names2 = tries.map((t) => t.m.name);
  const who = finder ? finder.m.name : andList(names2);
  const rolls = tries.map((t) => `${tries.length > 1 ? `${t.m.name} ` : ""}${t.total}`).join(", ");
  const kept = { ...(g.ship.supplierTries ?? {}), [triesKey(g, w)]: supplierTries(g, w) + tries.length };
  return addTask({ ...g, ship: { ...g.ship, supplierTries: kept, ...keptElsewhere(g, w), blackMarket: { at: w.at, via: "crew", found: !!finder, who, ...(finder ? { until: addDays(t0.date, 28) } : {}) } } }, {
    kind: "blackMarket", label: LOOKING, hours: days * 24,
    log: finder ? `${end} ${who} found a black-market supplier at ${w.name} after ${hoursText(days * 24)} asking around (Streetwise ${rolls}; 8 needed).`
      : `${end} ${who} asked around ${w.name} for ${hoursText(days * 24)} and found no black market (Streetwise ${rolls}; 8 needed).`,
  });
}

/** The fixer to be had at a world this period: Streetwise 2D/3, and whether they inform (a natural 2). */
export function fixerAt(w: World, period: number): { skill: number; informer: boolean } {
  const d = dice(w.at, period, "fixer");
  return { skill: Math.floor(d.roll(2) / 3), informer: d.roll(2) === 2 };
}

/** Hire the fixer: an introduction to the black market, 1D hours. */
export function hireFixer(g: GameState, w: World): GameState | string {
  if (!hasBlackMarket(w)) return `${w.name} has no black market.`;
  if (finding(g)) return "Someone is already finding one.";
  const f = fixerAt(w, periodOf(g.date));
  return addTask({ ...g, ship: { ...g.ship, ...keptElsewhere(g, w), blackMarket: { at: w.at, via: "fixer", found: true, who: "the fixer", skill: f.skill, until: addDays(now(g).date, 28), ...(f.informer ? { informer: true } : {}) } } },
    { kind: "fixer", label: MEETING, hours: spanD(1), log: `${logDate(g)} Hired a fixer at ${w.name} (Streetwise ${f.skill}): the black market is open to us, at 20% of every deal.` });
}

/** Who deals on the black market: the fixer, if one is hired, else the crew's broker. */
export function blackDealer(g: GameState, w: World, crew: readonly CrewMember[]): Dealer {
  const c = contactAt(g, w);
  if (c?.via === "fixer") return { name: `the fixer (Streetwise ${c.skill ?? 0})`, dm: (c.skill ?? 0) + FIXER.dm, cut: FIXER.cut };
  // Not their morale, nor the ship's name in the trade: the user's word (docs/design.md).
  return crewBroker(crew);
}

// ---- The black market ------------------------------------------------------------

/** What a world's black-market supplier has this period: the illegal goods its trade codes make, and one more at random. */
export function blackMarketOf(w: World, period: number, bought: Record<string, number> = {}): Offer[] {
  const codes = codesOf(w), pop = w.profile.population;
  const count = new Map<number, number>();
  for (const g of GOODS) if (g.illegal && g.available !== "all" && g.available.some((c) => codes.has(c))) count.set(g.d66, 1);
  const extra = dice(w.at, period, "black extra").d6();
  if (extra <= 5) count.set(60 + extra, (count.get(60 + extra) ?? 0) + 1);
  const out: Offer[] = [];
  for (const [d66, n] of count) {
    const good = goodOf(d66);
    const q = dice(w.at, period, "black tons", d66);
    let tons = 0;
    for (let k = 0; k < n; k++) tons += Math.max(0, q.roll(good.tons.dice) + (pop <= 3 ? -3 : pop >= 9 ? 3 : 0)) * good.tons.times;
    const taken = bought[`${w.at}|${period}|black|${d66}`] ?? 0;
    if (tons > taken || taken) out.push({ good, tons: Math.max(0, tons - taken) });
  }
  return out.sort((a, b) => a.good.d66 - b.good.d66);
}

/** The Sale DM on the black market: a locally banned good's is the higher of its own and the Law Level less the ban's level. */
export function blackSaleDM(good: Good, w: World): number {
  const codes = codesOf(w);
  const ban = banOf(good, w.profile.law);
  const local = ban !== null && !good.illegal ? w.profile.law - ban : -Infinity;
  return Math.max(dmFor(good.sell, codes), local) - dmFor(good.buy, codes);
}

/** What the black-market supplier asks, % of base. */
export function blackPurchasePct(w: World, period: number, good: Good, dealer: Dealer, port = w.at): number {
  const codes = codesOf(w);
  const r = dice(port, period, "black buy", good.d66).roll(3);
  return pctFor(PURCHASE_PCT, r + dealer.dm + dmFor(good.buy, codes) - dmFor(good.sell, codes) - SUPPLIER_BROKER);
}

/** What a black-market buyer offers, % of base: which of them (`buyer`, the first 0), and how far our sales have glutted it (market.ts nextBuyer). */
export function blackSalePct(w: World, period: number, good: Good, dealer: Dealer, port = w.at, buyer = 0, glut = 0): number {
  const r = (buyer ? dice(port, period, "black sell", good.d66, buyer) : dice(port, period, "black sell", good.d66)).roll(3);
  return pctFor(SALE_PCT, r + dealer.dm + blackSaleDM(good, w) - SUPPLIER_BROKER - glut);
}

/**
 * What the next buyer on the black market here gives for a lot of contraband, after any cut: `tons` of it, the rest
 * (`left`) for the buyers after. They take no more each than those on the open market, and glut it as they do
 * (market.ts nextBuyer; the user's, 26 December 2026: any tonnage went at one price).
 */
export function blackSaleValue(g: GameState, w: World, crew: readonly CrewMember[], lot: Extract<Lot, { kind: "goods" }>, port = w.at): { perTon: number; total: number; pct: number; tons: number; left: number; wants: number; glut: number } {
  const dealer = blackDealer(g, w, crew), good = goodOf(lot.d66), b = nextBuyer(g, w, good, port);
  const pct = blackSalePct(w, periodOf(g.date), good, dealer, port, b.index, b.glut);
  const perTon = Math.round(good.base * pct / 100), tons = Math.min(lot.tons, b.tons);
  return { perTon, total: Math.round(perTon * tons * (1 - dealer.cut)), pct, tons, left: Math.round((lot.tons - tons) * 10) / 10, wants: b.tons, glut: b.glut };
}

/** Buy contraband from the black market here. Says why instead if it cannot. */
export function buyBlack(g: GameState, w: World, crew: readonly CrewMember[], d66: number, tons: number, port = w.at): GameState | string {
  if (!dealing(g, w)) return "Find the black market first.";
  const period = periodOf(g.date), dealer = blackDealer(g, w, crew);
  const offer = blackMarketOf(w, period, g.ship.market).find((o) => o.good.d66 === d66);
  return buyLot(g, w, { offer, tons, dealer, port, where: `on the black market at ${w.name}`, key: `${w.at}|${period}|black|${d66}`, pct: () => blackPurchasePct(w, period, offer!.good, dealer, port) });
}

/** Why a lot can't be sold on the black market here, or null. */
function noBlackSale(g: GameState, w: World, lot: Extract<Lot, { kind: "goods" }>, port: string): string | null {
  const held = inspectionBlock(g);
  if (held) return `${held}.`;
  if (!dealing(g, w)) return "Find the black market first.";
  if (!isContraband(lot, w)) return `${lot.name} is legal at ${w.name}: sell it on the open market.`;
  return stolenBlock(g, w, lot, port) ?? resaleBlock(g, w, lot, port) ?? shutAway(g, lot);
}

/** One buyer's deal there: what they want of the lot, the rest left aboard, the market glutted the more. */
function blackDeal(g: GameState, w: World, crew: readonly CrewMember[], index: number, port: string): GameState {
  const lot = g.ship.hold[index] as Extract<Lot, { kind: "goods" }>, v = blackSaleValue(g, w, crew, lot, port);
  const gain = v.total - lot.paid * v.tons;
  const heard = lot.stolen && atCorsairBase(g) ? corsairsHear(g, "goods") : g;
  const hold = v.left > 0 ? g.ship.hold.map((l, i) => (i === index ? { ...l, tons: v.left } : l)) : g.ship.hold.filter((_, i) => i !== index);
  return { ...heard, ship: { ...heard.ship, credits: g.ship.credits + v.total, books: booked(g.ship, "sales", v.total, lot.name), hold, gluts: glutted(g, port, goodOf(lot.d66), v.tons, v.wants),
    log: logged(g, `Sold ${v.tons} t of ${lot.name} on the black market at ${w.name} for ${cr(v.total)} (${v.pct}%; ${gain >= 0 ? "profit" : "loss"} ${cr(Math.abs(gain))})${v.left > 0 ? `: this buyer would take no more, ${v.left} t left aboard` : ""}.`) } };
}

/** The whole of a lot sold there, buyer after buyer, each at the glut the ones before left. */
const allBlack = (g: GameState, w: World, crew: readonly CrewMember[], index: number, port: string) =>
  dealAll(g, (x) => blackSaleValue(x, w, crew, x.ship.hold[index] as Extract<Lot, { kind: "goods" }>, port), (x) => blackDeal(x, w, crew, index, port));

/** What selling the whole of a lot there would bring (sellBlack `all`), Cr. */
export const allBlackValue = (g: GameState, w: World, crew: readonly CrewMember[], index: number, port = w.at): number =>
  allBlack(g, w, crew, index, port).g.ship.credits - g.ship.credits;

/** Sell a lot of contraband on the black market here: to the next buyer as much as they want, or (`all`) to buyer after buyer. */
export function sellBlack(g: GameState, w: World, crew: readonly CrewMember[], index: number, port = w.at, all = false): GameState | string {
  const lot = g.ship.hold[index];
  if (!lot || lot.kind !== "goods") return g;
  const why = noBlackSale(g, w, lot, port);
  if (why) return why;
  const r = all ? allBlack(g, w, crew, index, port) : { g: blackDeal(g, w, crew, index, port), buyers: 1 };
  return addTask(r.g, { kind: "sell", label: `Selling ${lot.name}${r.buyers > 1 ? ` to ${plural(r.buyers, "buyer")}` : ""}`, hours: spanD(r.buyers) });
}

/**
 * What contraband bought at `paid` should fetch on a world's black market, or null if it has none or the good is
 * legal there: the average of the roll, its 25th to 75th percentile, and the chance of covering the cost, after
 * the dealer's cut. It takes a supplier found there (Streetwise 8+, or a fixer at 20%), which isn't certain.
 */
export function blackProspectAt(here: World, w: World, jumps: number, good: Good, paid: number, dealer: Dealer): Prospect | null {
  if (!hasBlackMarket(w) || banOf(good, w.profile.law) === null) return null;
  return prospectFrom(here, w, jumps, good, paid, dealer.dm + blackSaleDM(good, w) - SUPPLIER_BROKER, dealer.cut, 0);
}

/** Where contraband bought at `paid` should sell at a profit on a black market: within two jumps (three if none nearer pays). */
export function blackProspects(u: Universe, g: GameState, here: World, good: Good, paid: number, dealer: Dealer, max = 4): Prospect[] {
  const reach = reachOf(g);
  const within = (jumps: number) => u.worlds
    .filter((w) => w !== here && !exiledFrom(g, w) && parsecs(here, w) <= reach * jumps)
    // A market our sales have glutted counted against it, as on the open market.
    .map((w) => blackProspectAt(here, w, Math.ceil(parsecs(here, w) / reach), good, paid, { ...dealer, dm: dealer.dm - glutDM(g, w.at, good.d66) }))
    .filter((p): p is Prospect => !!p && p.profit > 0);
  return nearestPaying(within, max);
}

// ---- The law ----------------------------------------------------------------------

/**
 * A search: one roll of 2D for the whole ship; contraband in the hold is found on 8+, in a concealed compartment at
 * DM-4, in a fuel tank compartment at DM-6. A ship on an Advisory gets a closer look (the Drinaxian Companion p76).
 * What is found, lot by lot, and what was missed.
 */
function search(g: GameState, w: World, dm: number, d: Dice): { found: boolean; lots: Extract<Lot, { kind: "goods" }>[]; text: string } {
  const all = contrabandAboard(g, w);
  if (!all.length) return { found: false, lots: [], text: "found nothing" };
  const roll = d.roll(2) + dm + advisoryDM(g, w);
  const lots = all.filter((l) => roll + STOWED_DM[stowedOf(l)] >= SEARCH.target);
  const missed = all.filter((l) => !lots.includes(l)), hid = missed.every((l) => stowedOf(l) !== "hold");
  return { found: lots.length > 0, lots, text: lots.length ? "found it" : hid ? "missed what was stowed in the hidden compartments" : "missed what we were carrying" };
}

/** "12 t of Illegal Drugs and 3 t of Advanced Weapons" */
function whatOf(lots: readonly Extract<Lot, { kind: "goods" }>[]): string {
  const by = new Map<string, number>();
  for (const l of lots) by.set(l.name, (by.get(l.name) ?? 0) + l.tons);
  return [...by].map(([n, t]) => `${t} t of ${n}`).join(", ").replace(/, ([^,]*)$/, " and $1");
}

/** The sentences on the book's table for a total (CRB p257), fines rolled per ton; the lenient setting stops at a fine or exile. Never exile from a world we are exiled from already (`exiled`): it was a free way out. */
function sentences(total: number, tons: number, d: Dice, lenient: boolean, exiled: boolean): Sentence[] {
  const all = tableOf(total, tons, d, lenient);
  return exiled ? all.filter((s) => s.k !== "exile") : all;
}

/** The book's table itself, before anything is struck off it. */
function tableOf(total: number, tons: number, d: Dice, lenient: boolean): Sentence[] {
  const fine = (n: number, per: number): Sentence => ({ k: "fine", cr: d.roll(n) * per * Math.max(1, Math.ceil(tons)) });
  if (total <= 0) return [{ k: "dismissed" }];
  if (total <= 2) return [fine(1, 1_000)];
  if (total <= 4) return [fine(2, 5_000)];
  if (total <= 6) return [{ k: "exile" }, fine(2, 10_000)];
  if (total <= 8 || lenient) {
    const f = fine(2, 20_000);
    return lenient ? [{ k: "exile" }, f] : [{ k: "prison", months: d.roll(1) }, { k: "exile" }, f];
  }
  if (total <= 10) return [{ k: "years", years: d.roll(1) }, { k: "exile" }];
  if (total <= 12) return [{ k: "years", years: d.roll(2) }, { k: "exile" }];
  if (total <= 14) return [{ k: "life" }];
  return [{ k: "death" }];
}

/** The crew's best Advocate pleads (8+): the Effect comes off the court's roll, and its dice go in the line, made or missed. Nobody trained, nothing. */
function advocateIn(crew: readonly CrewMember[], d: Dice): { effect: number; text: string } {
  const adv = bestAt(crew, "Advocate", ["EDU"]);
  if (!adv.m || adv.level < 0) return { effect: 0, text: "" };
  const roll = rollFor(`Pleading in court (${adv.name})`, 8, handDMs(adv), d.roll(2)), total = roll + adv.dm, effect = Math.max(0, total - 8);
  return { effect, text: ` − ${effect} (${possessive(adv.m.name)} Advocate, 2D ${roll} ${signed(adv.dm)} = ${total}; 8+)` };
}

/** Caught: the case against the ship, the sentence rolled, on what was found; and what is seized (each good, and where it was stowed). */
function courtCase(g: GameState, w: World, how: string, d: Dice, found?: readonly Extract<Lot, { kind: "goods" }>[], renown = 0): { court: Court; seize: string[] } {
  const lots = found?.length ? [...found] : contrabandAboard(g, w);
  const law = w.profile.law;
  const tons = tonsOf(lots);
  const banDM = Math.max(...lots.map((l) => law - (banOf(goodOf(l.d66), law) ?? 0)));
  const crew = readCrew(g.ship.crewSeed) ?? [];
  const adv = advocateIn(crew, d), effect = adv.effect;
  const roll = d.roll(2), total = roll + banDM - effect - renown;
  const lenient = readSettings().lenientSentences;
  return {
    seize: [...new Set(lots.map((l) => `${l.d66}|${stowedOf(l)}`))],
    court: {
      id: `${w.at}|${g.date}|${g.hour.toFixed(3)}`, at: w.at, where: w.name, what: whatOf(lots), tons, how,
      roll: `2D ${roll} + ${banDM} (Law Level ${law}${banDM !== law ? `, less the ban's ${law - banDM}` : ""})${adv.text}${renownText(renown)} = ${total}${lenient ? "; the lenient setting caps it at a fine or exile" : ""}`,
      options: sentences(total, tons, d, lenient, exiledFrom(g, w)),
    },
  };
}

/**
 * Arrested for attacking a ship (combat/game.ts, or on arrival): the book's sentence table (CRB p257) on 2D + the Law
 * Level + the crime's DM on the Companion's Crimes table (2024 p143, law.ts piracySeverity: armed robbery -2, shots
 * fired -1, harm done +0, a crewed ship destroyed, mass murder, +2), less an Advocate check's Effect. `violence`: 0 no
 * shots, 1 fired, 3 hits, 4 a ship destroyed (violenceOf). The Law Level is that of where it was done (law.ts crimeScene),
 * not of where we were caught (the user's, 17 December 2026). Nothing is seized; the lenient setting stops at a fine or exile.
 */
export function piracyCourt(g: GameState, law: { at: string; where: string; level: number; auth?: Authority; crime?: { where: string; level: number }; renown?: number }, what: string, violence: number,
  how = "Arrested by the system patrol", proven = true, marque = false, foot?: FootCrime): Court {
  const d = dice(law.at, g.date, g.hour.toFixed(3), "piracy");
  const crew = readCrew(g.ship.crewSeed) ?? [];
  const adv = advocateIn(crew, d), effect = adv.effect;
  // Not proven (law.ts unproven): nobody to say it was us. DM-4, a house rule.
  // Raiders under a letter of marque, tried as combatants rather than pirates (marque.ts): DM-2 (not in the Imperium's courts).
  const raider = marque ? 2 : 0;
  const sev = piracySeverity(violence, foot), crime = { dm: sev.dm, name: `${sev.name}: ${sev.what}` };
  const renown = law.renown ?? 0;
  const roll = d.roll(2), doubt = proven ? 0 : 4, level = law.crime?.level ?? law.level, total = roll + level + crime.dm - effect - doubt - raider - renown;
  const lenient = readSettings().lenientSentences;
  return {
    id: `${law.at}|${g.date}|${g.hour.toFixed(3)}|piracy`, at: law.at, where: law.where, what, tons: 0, how, ...(law.auth ? { auth: law.auth.id } : {}), ...(foot ? { crime: CRIME_NAME[foot] } : {}),
    roll: `2D ${roll} + ${level} (${law.crime && law.crime.where !== law.where ? `${possessive(law.crime.where)} Law Level, where it was done` : "Law Level"}) ${crime.dm < 0 ? `− ${-crime.dm}` : `+ ${crime.dm}`} (${crime.name})${doubt ? ` − ${doubt} (not proven)` : ""}${raider ? ` − ${raider} (a letter of marque)` : ""}${adv.text}${renownText(renown)} = ${total}${lenient ? "; the lenient setting caps it at a fine or exile" : ""}`,
    options: sentences(total, 1, d, lenient, (g.ship.exiled ?? []).includes(law.at)),
  };
}

/**
 * Arrested on a Warning (or an extradition request carrying one): the case for the attack it names, before `bench`'s
 * court. Or for an attack hunters had us for (combat/inspect.ts). The attack, on the record of the court's authority, sets the crime (law.ts attackViolence) and whether it is proven
 * (unproven); its letter of marque, if it covered the attack, counts where the courts honour letters. Caught with what was
 * taken in an attack on that record, or with the ship herself, that is the one tried, and they prove it (playtest, 17 December
 * 2026: let off as "not proven" with the goods in the hold). Only goods they found prove it (`found`, an inspection's; else
 * what is in the open hold), none hidden that they missed (playtest, 18 December 2026). A prize in company is there to be seen.
 */
export function warningCourt(g: GameState, charge: Omit<Charge, "warning"> & { warning: Pick<Offence, "id" | "why" | "marque"> }, how: string,
  found: readonly Lot[] = g.ship.hold.filter((l) => stowedOf(l) === "hold")): Court {
  const { bench, warning: warned, asked } = charge, auth = bench.auth;
  const caught = attacksOf(storedLaw(g, auth.id) ?? { pri: 0 }).filter((o) => caughtWith(g, o, found) && (!asked || o.where === bench.where));
  const tried = caught.find((o) => isOffence(o, warned.id ?? warned.why)) ?? caught.at(-1), o = tried ?? warned, key = o.id ?? o.why, foot = onRecord(g, auth, key)?.crime;
  return { ...piracyCourt(g, { ...bench, crime: crimeScene(g, auth, key) }, `${foot ? CRIME_NAME[foot] : "piracy"}: ${o.why}`, attackViolence(g, auth, key), tried ? `${how}, with what was taken from her` : how,
    !!tried || !unproven(g, auth, key), !!o.marque && honoursLetters(auth.id), foot), tried: key };
}

/** Whether something taken in an attack was found with us: goods from it among those found, or the ship herself in company. */
const caughtWith = (g: GameState, o: Offence, found: readonly Lot[]): boolean => o.fight !== undefined
  && (found.some((l) => l.kind === "goods" && !!l.stolen && l.raid === o.fight) || (g.ship.prizes ?? []).some((p) => p.raid === o.fight));

/** Caught: the contraband seized, and the case waiting on the captain. */
function arrest(g: GameState, c: { court: Court; seize: string[] }, line: string, date = logDate(g)): GameState {
  const seize = new Set(c.seize);
  return { ...g, ship: { ...g.ship, court: c.court, hold: g.ship.hold.filter((l) => !(l.kind === "goods" && seize.has(`${l.d66}|${stowedOf(l)}`))),
    log: loggedOn(g, date, line) } };
}

/** The chance (0 to 1) the police check a ship on its first approach: 2D at or under the port's Law Level, with a security force to do it. None while they are arranged (arrangePolice). With the universe, our renown there counts (honours.ts). */
export function checkChance(g: GameState, w: World, u?: Universe): number {
  if (!portSecurityOf(w).force || arrangedAt(g, w)) return 0;
  const suspicious = ((g.ship.quirks ?? []).includes("blacklisted") ? 1 : 0) + advisoryDM(g, w);
  return 1 - chance(renownAt(g, u, w) - suspicious, portLawOf(w) + tighter(g, w) + 1);
}

/** The chance (0 to 1) a search finds contraband stowed in a place (the hold, a concealed or a fuel tank compartment). With the universe, our renown there counts (honours.ts). */
export function searchChance(g: GameState, w: World, dm = 0, where: Stowed = "hold", u?: Universe): number {
  return chance(dm + advisoryDM(g, w) + STOWED_DM[where] - renownAt(g, u, w), SEARCH.target);
}

/** Renown in the court's polity (honours.ts) on its total, for the roll's words: " − 2 (renown)". */
const renownText = (n: number): string => (n ? ` − ${n} (renown)` : "");

/**
 * Why the port police here would arrest the crew on arriving at its starport (arrivalLaw): named on its watch lists,
 * or wanted by a world whose extradition request it honours. Null if neither, or nobody here acts on it (no security
 * force, or the police arranged). For the warning on Piloting's Dock and Land buttons.
 */
export function wantedAt(g: GameState, u: Universe, w: World): string | null {
  if (!portSecurityOf(w).force || arrangedAt(g, w) || safeConductAt(g, w.at, "port")) return null;
  const past = "the port police arrest the crew on arrival unless they're talked past (Deception or Diplomat, 8+ at DM−6)";
  const c = chargeAt(g, w, u);
  if (!c) return null;
  if (!c.asked) return `Wanted here: on ${possessive(w.name)} watch list (a Warning, for ${c.warning.why}); ${past}`;
  return `Wanted here: ${c.bench.at === w.at ? `${possessive(w.name)} own request is out for the crew` : `${possessive(c.bench.where)} extradition request reaches ${w.name}`} (for ${c.warning.why}); ${past}`;
}

/**
 * Arrived at a starport or a naval base's station, the law there rolled now (the user's, 15 December 2026: not as she set off, which a change of
 * course dropped, a course set again rolled away, and which tried cargo jettisoned on the way in): arrivalLaw, with
 * customs already aboard if an old save's trip brought them. The visit is marked checked (lawSeen) and inspected.
 */
export function lawArrives(g: GameState, u: Universe, crew: readonly CrewMember[]): GameState {
  const { lawDue: due, ...ship } = g.ship;
  // At a naval base's station, the Navy (its station's name in lawDue); at a starport, its police and customs.
  const naval = typeof due === "string" && atBaseStation(g.ship.loc) ? due : undefined;
  if (!naval && !atStarport(g.ship.loc)) return { ...g, ship };
  const customs = doing(g, "customs");
  // A search called off by an Admiral's favour (favours.ts callOff) comes back with the favour spent.
  const r = arrivalLaw(g, u, crew, customs, naval), base = r?.g ?? g;
  const { lawDue: _due, ...after } = base.ship;
  void _due;
  // A visit's police check is the starport's: the Navy has none.
  const checked: GameState = { ...base, ship: naval ? after : { ...after, lawSeen: g.at } };
  if (!r) return checked;
  const { g: _spent, ...law } = r;
  void _spent;
  return withArrivalLaw(checked, law);
}

/** Why the Navy would arrest the crew on docking at this world's naval base (arrivalLaw), or null. */
export function navyWantedAt(g: GameState, w: World): string | null {
  if (safeConductAt(g, w.at, "naval")) return null;
  const own = warningOf(g, w);
  return own ? `Wanted here: on ${possessive(authorityOf(w).name)} watch list (a Warning, for ${own.why}); the Navy arrests the crew on docking unless they're talked past (Deception or Diplomat, 8+ at DM−6)` : null;
}

/**
 * Where the ship is wanted and somebody there would act on it, for the star map (law.ts wantedLookup): its starport's
 * police, or its naval base (playtest, 16 December 2026: a port with no security force was marked too).
 */
export function wantedMarks(g: GameState, u: Universe): (w: World) => string | null {
  const why = wantedLookup(g, u);
  return (w) => { const x = why(w); return x && (wantedAt(g, u, w) || (hasNavalBase(w) && navyWantedAt(g, w))) ? x : null; };
}

/**
 * The law on arriving at a starport, or at a naval base's station (`naval`: its name), rolled once she is in
 * (lawArrives): arrest on the watch lists, the port police's check on a first arrival in a visit, a search if that goes
 * badly or customs (or the Navy) come aboard, and the court if contraband is found.
 *
 * At a naval base (the user's rulings, 2026-11-27 and 2026-12-02) the Navy acts, not the port police: it reads its own
 * power's watch lists (no extradition requests, no arrangement with the port's police, no police check), and searches
 * the ship if it is inspected (inspection.ts), for what the world bans, the
 * world's court hearing what it finds.
 */
export function arrivalLaw(g: GameState, u: Universe, crew: readonly CrewMember[], customs: boolean, naval?: string): (NonNullable<import("../travel").Trip["law"]> & { g?: GameState }) | undefined {
  const w = u.byHex.get(g.at);
  // A ship brought in with nobody alive aboard: nobody to arrest, or to ask (the user's, 27 December 2026).
  if (!w || !crew.some((m) => !m.dead && !m.away)) return undefined;
  // Our renown in the polity (honours.ts, the user's, 18 December 2026): in our favour on every roll here.
  const renown = renownAt(g, u, w), famed = renown ? `, renown +${renown}` : "";
  // The port's own law and security (Traveller Companion 2024 pp140-141, law.ts): without a security force, nobody acts.
  // At a naval base, the Navy is the force.
  const law = portLawOf(w), sec = portSecurityOf(w);
  if (!naval && !sec.force) return undefined;
  const d = dice(g.at, g.date, g.hour.toFixed(3), naval ? "naval law" : "law");
  const log: string[] = [];
  // Safe conduct (missionplay.ts, house rule): an official patron's contract met here, no arrest, no check, no search.
  // Said only where it spared us something (playtest, 18 December 2026: docking at a naval base on the contract's word, it
  // was told twice with nothing against us).
  const sc = safeConductAt(g, w.at, naval ? "naval" : "port");
  if (sc) {
    const ch = chargeAt(g, w, u), spared = [ch && !(naval && ch.asked) ? "the watch list" : "", contrabandAboard(g, w).length ? "what's in the hold" : ""].filter(Boolean).join(" and ");
    return spared ? { log: [`${naval ? `The Navy at ${naval}` : `${possessive(w.name)} port police`} let us in under safe conduct, our contract with ${sc.who} (${sc.title}): never mind ${spared}.`] } : undefined;
  }
  // An arrangement with this port's police: no arrest on the watch lists, no check, no search.
  if (!naval && arrangedAt(g, w)) {
    const why = [warningOf(g, w) ? "the Warning on the watch lists" : "", contrabandAboard(g, w).length ? "what's in the hold" : ""].filter(Boolean).join(" and ");
    return { log: [`${possessive(w.name)} port police waved us through as arranged${why ? ` (never mind ${why})` : ""}.`] };
  }
  // Named on the watch lists (law.ts, the Drinaxian Companion p77): arrest on arrival, unless an Average (8+)
  // Deception or Diplomat check at DM-6 talks the crew past it. A port with a security force reads the lists
  // (the Companion's Port Enforcement table, p141). Wanted by a world of another authority whose extradition request
  // reaches this far, with a treaty between the two (Companion p144, law.ts extraditionAt): the same, for that
  // world's court (house rule: the case is heard here; the ship stays put).
  const charge = chargeAt(g, w, u);
  if (charge && !(naval && charge.asked)) {
    const { bench, warning: warned, asked } = charge, atHome = bench.at === w.at;
    const t = better(bestAt(crew, "Deception", ["INT", "SOC"]), bestAt(crew, "Diplomat", ["SOC", "EDU"]));
    const roll = rollFor(`Talking our way past the watch list (${t.name})`, 8, [...handDMs(t), { label: "wanted", dm: -6 }, { label: "renown", dm: renown }], d.roll(2)) + t.dm - 6 + renown;
    const list = asked ? (atHome ? "its own extradition request" : `an extradition request from ${bench.where}`) : "a Warning";
    const lists = naval ? `The Navy has us on ${possessive(authorityOf(w).name)} watch list` : `${w.name} has us on its watch list`;
    if (roll >= 8) log.push(`${lists} (${list}, for ${warned.why}); ${possessive(t.m?.name ?? "the captain")} ${t.skill} talked our way past it (${roll}${famed}).`);
    else {
      const why = naval ? `Arrested by the Navy on docking at ${naval}` : asked ? `Arrested by ${possessive(w.name)} port police on arrival, ${atHome ? "on its own extradition request" : `at ${possessive(bench.where)} request`}` : "Arrested by the port police on arrival";
      const court = warningCourt(g, { ...charge, bench: { ...bench, renown: bestIn(g, u, bench.auth.id) } }, why);
      const who = naval ? `marines arrested the crew as we docked at ${naval}` : "the port police arrested the crew on arrival";
      log.push(`${lists} (${list}, for ${warned.why}): ${who} (${possessive(t.m?.name ?? "the captain")} ${t.skill}, ${roll} at DM−6${famed}). The case goes before ${possessive(bench.where)} court.`);
      return { log, court };
    }
  }
  // Inspected on coming in, once a visit (inspection.ts), by customs or the Navy: rolled now, as the rest of the law is.
  let base = g, spent = false, insp: Inspection | null = null;
  const who = naval ? "the Navy" : "customs", seed = `${g.date}|${g.hour.toFixed(3)}`;
  const byThem: SearchBy = { seed, customs: true, ...(naval ? { naval } : {}), ...(renown ? { renown } : {}) };
  if (!customs && g.ship.inspected !== g.at) {
    base = { ...g, ship: { ...g.ship, inspected: g.at } };
    const di = dice(g.at, g.date, g.hour.toFixed(3), "inspection");
    insp = inspectionOf(g, u, w, di);
    // A hero to the Navy carries its friendly transponder code (honours.ts, the user's, 18 December 2026): never inspected in its polity.
    if (insp && naval && friendlyTransponder(g, u, w)) { log.push("The Navy's friendly code on our transponder spared us an inspection."); insp = null; }
    if (insp) {
      log.push(`${cap(who)} ${insp.kind === "scan" ? "scanned the ship as we came in" : `called an inspection at ${naval ?? w.name}`} (${insp.roll})${insp.why ? `: a thorough one, as ${insp.why}` : ""}.`);
      // A routine one aboard, and our best Diplomat tries to keep them off (High Guard p128).
      if (insp.kind === "routine") {
        const p = pullRank(crew, who, di);
        log.push(`${p.text}.`);
        if (p.ok) insp = null;
      }
    }
    // Its search is rolled before anyone comes aboard: only one that would find something is worth an Admiral's favour to
    // call it off, under the standing order (favours.ts; the user's, 23 December 2026).
    const finds = insp && searchFinds(g, w, { ...byThem, ...(insp.kind === "scan" ? { scan: true } : {}) });
    const off = finds?.court ? callOff(base, w, `${naval ? "the Navy's" : "the customs"} inspection called off as we came in`) : null;
    if (off) { base = off; spent = true; insp = null; log.push("They would have found what we are carrying: an Admiral's favour called it off."); }
    // A scan sees what a search would: they come aboard only for what it shows.
    if (finds && insp?.kind === "scan") {
      if (finds.court) return { g: { ...base, ship: { ...base.ship, hold: seized(base.ship.hold, finds.seize) } }, log: [...log, ...finds.after!], after: [caseLine(finds.court)], court: finds.court, customsHours: insp.more, whole: true };
      log.push(...finds.after!);
    }
  }
  const aboard = insp && insp.kind !== "scan" ? insp : null;
  let searched = customs || !!aboard;
  // The police check, unless customs are coming through the ship already or a favour has seen to it.
  if (!searched && !spent && !naval && g.ship.lawSeen !== g.at && law > 0 && d.roll(2) - ((g.ship.quirks ?? []).includes("blacklisted") ? 1 : 0) - advisoryDM(g, w) + renown <= law + tighter(g, w)) {
    const t = better(bestAt(crew, "Admin", ["EDU"]), bestAt(crew, "Streetwise", ["INT"]));
    // An Advisory: explaining ourselves is harder (DM-1 to -4).
    const roll = rollFor(`Satisfying the police (${t.name})`, 8, [...handDMs(t), { label: "Advisory out on us", dm: -advisoryDM(g, w) }, { label: "renown", dm: renown }], d.roll(2));
    if (roll + t.dm - advisoryDM(g, w) + renown >= 8) log.push(`${possessive(w.name)} police checked the ship on approach; ${possessive(t.m?.name ?? "the captain")} ${t.skill} satisfied them${renown ? ` (renown +${renown})` : ""}.`);
    else {
      // An Admiral's favour calls the search off, under the standing order, if it would find something (favours.ts).
      const off = searchFinds(g, w, { ...byThem, customs: false }).court ? callOff(base, w, `${possessive(w.name)} police search of the ship called off`) : null;
      if (off) base = off;
      log.push(`${possessive(w.name)} police checked the ship on approach and weren't satisfied: ${off ? "they were about to search it when an Admiral's favour called them off" : "they are searching it"}.`);
      searched = !off;
    }
  }
  const after = base === g ? {} : { g: base };
  if (!searched) return log.length || base !== g ? { log, ...after } : undefined;
  // The police: 1D+1 hours, as a span (rules.ts spanD), not whole hours.
  const by: SearchBy = { ...byThem, customs: customs || !!aboard, ...(aboard?.more ? { more: aboard.more } : {}) };
  // What the search turns up is known when it is over (arrive.ts settled), not as it starts.
  return { log, by, ...after, ...searchFinds(base, w, by), ...(aboard ? { customsHours: aboard.hours, ...(aboard.kind === "thorough" ? { whole: true as const } : {}) } : customs ? {} : { searchHours: spanD(1, d.random) + 1 }) };
}

/** A search of the ship: its dice, whether customs or the Navy make it (else the police), the naval base's station, our renown there as it began (honours.ts), whether it is only a scan, and the hours of the thorough search that follows if it finds something (inspection.ts). */
export interface SearchBy { seed: string; customs: boolean; naval?: string; renown?: number; scan?: true; more?: number }

/** What a search of the ship finds, with things where they are now: its words, and the court and what is seized if it finds contraband. Its dice are its own, the same however often it is worked out, so the player isn't asked for any (rolling.ts). */
const searchFinds = (g: GameState, w: World, by: SearchBy): Finds => unasked(() => whatTheyFind(g, w, by));
interface Finds { after?: string[]; court?: Court; seize?: string[]; more?: number }
function whatTheyFind(g: GameState, w: World, by: SearchBy): Finds {
  const d = dice(w.at, by.seed, "search"), who = by.customs ? (by.naval ? "The Navy" : "Customs") : "The police";
  const r = search(g, w, (by.naval ? 0 : portSecurityOf(w).searchDM + tighter(g, w)) - (by.renown ?? 0), d);
  // The Navy's inspection said so too (playtest, 18 December 2026: cleared in "for an inspection by the Navy", then nothing).
  // Every search said, a clean one too (N2's playtest, 18 December 2026: customs found nothing, and nothing was logged).
  if (!r.found) return { after: [by.scan ? `The scan ${r.text}.` : `${who} searched the ship and ${r.text}.`] };
  const how = by.scan ? "scanned" : "searched";
  const c = courtCase(g, w, by.naval ? `The Navy ${how} the ship on docking at ${by.naval}` : `${who} ${how} the ship on arrival at ${w.name}`, d, r.lots, by.renown);
  const found = `${by.scan ? "The scan" : `${who} searched the ship and`} found ${c.court.what}: seized, and `;
  // A scan, or a routine inspection: the rest of the ship is gone through first, and the case is heard after (arrive.ts).
  if (by.scan || by.more) return { after: [`${found}they are going through the whole ship.${missedText(g, w, r.lots)}`], court: c.court, seize: c.seize, ...(by.more ? { more: by.more } : {}) };
  return { after: [`${found}the case goes before ${possessive(w.name)} court.${missedText(g, w, r.lots)}`], court: c.court, seize: c.seize };
}

/** A search under way, what it will find worked out again for what is where now. */
function searchedAgain(g: GameState, w: World): GameState {
  const b = g.ship.busy;
  if (!b?.tasks.some((k) => k.search)) return g;
  return { ...g, ship: { ...g.ship, busy: { ...b, tasks: b.tasks.map((k) => {
    if (!k.search) return k;
    const { found: _f, ...rest } = k, { after, ...r } = searchFinds(g, w, k.search);
    return { ...rest, ...(after ? { found: { log: after, ...r } } : {}) };
  }) } } };
}

/** What a search that found something missed, stowed out of sight: " They missed the 4 t of ... in the hidden compartments." */
function missedText(g: GameState, w: World, found: readonly Lot[]): string {
  const missed = contrabandAboard(g, w).filter((l) => !found.includes(l));
  return missed.length ? ` They missed the ${whatOf(missed)} in the hidden compartments.` : "";
}

/** Leaving port with an informer's fixer behind: the port police search the ship first (DM+2). Null if nobody informed. */
export function departureLaw(g: GameState, u: Universe): GameState | null {
  const w = u.byHex.get(g.at), c = w && contactAt(g, w);
  if (!w || !c?.informer || !portSecurityOf(w).force) return null;
  const d = dice(g.at, g.date, g.hour.toFixed(3), "informer");
  const renown = renownAt(g, u, w);
  const r = search(g, w, SEARCH.informer + portSecurityOf(w).searchDM + tighter(g, w) - renown, d);
  const without = (s: ShipState): ShipState => ({ ...s, blackMarket: s.blackMarket === c ? undefined : s.blackMarket, blackElsewhere: s.blackElsewhere?.filter((x) => x !== c) });
  const g2: GameState = { ...g, ship: without(g.ship) };
  if (!r.found) return { ...g2, ship: { ...g2.ship, log: logged(g, `The port police searched the ship as we made ready to leave: someone tipped them off. They ${r.text}.`) } };
  // They found something: an Admiral's favour calls it off, under the standing order (favours.ts).
  const off = callOff(g, w, "the port police search on our fixer's tip-off, called off as we made ready to leave");
  if (off) return { ...off, ship: without(off.ship) };
  const cc = courtCase(g, w, "Tipped off by our fixer, the port police searched the ship as it made ready to leave", d, r.lots, renown);
  return arrest(g2, cc, `The port police, tipped off by our fixer, searched the ship as we made ready to leave and found ${cc.court.what}: seized, and the case goes before ${possessive(w.name)} court.${missedText(g, w, r.lots)}`);
}

/**
 * Police met in space: a ship carrying contraband is boarded on 2D at or under the Law Level, and searched; with the
 * universe, our renown in the polity in our favour (honours.ts), and an Admiral's favour calls it off under the
 * standing order if it would find something (favours.ts). Null if not boarded.
 */
export function policeBoard(g: GameState, w: World, d: Dice, date: string, u?: Universe): GameState | null {
  const renown = renownAt(g, u, w);
  if (!contrabandAboard(g, w).length || d.roll(2) + renown > w.profile.law) return null;
  const r = search(g, w, -renown, d);
  if (!r.found) return { ...g, ship: { ...g.ship, log: loggedOn(g, date, `A police vessel boarded and searched us. They ${r.text}.`) } };
  const off = callOff(g, w, "a police vessel's boarding, called off before it came alongside");
  if (off) return off;
  const cc = courtCase(g, w, "A police vessel boarded and searched the ship", d, r.lots, renown);
  return arrest(g, cc, `A police vessel boarded and searched us, and found ${cc.court.what}: seized, and the case goes before ${possessive(w.name)} court.${missedText(g, w, r.lots)}`, date);
}

/** A sentence, for the court's card and the log. */
export function sentenceText(s: Sentence, where: string): string {
  switch (s.k) {
    case "dismissed": return "Case dismissed";
    case "fine": return `A fine of ${cr(s.cr)}`;
    case "exile": return `Exile from ${where}, never to return`;
    case "prison": return `${plural(s.months, "month")} in prison, the ship impounded`;
    case "years": return `${plural(s.years, "year")} in prison: the end of the ship's story`;
    case "life": return "Life imprisonment: the end of the ship's story";
    case "death": return "Death: the end of the ship's story";
  }
}

/**
 * A piracy case heard settles the attack it tried, and only that one (the user's, 15 December 2026, bug 3.1b; it used
 * to clear the whole Warning, attacks never charged among them). The attack comes off the record; while any other
 * attack our transponder named is still on it, the Warning stands (for the latest of them, until the last lapses), and
 * so does the extradition request. The hunters go on while any attack at all is on record, named or not (law.ts
 * withoutAttacks; the user's, 17 December 2026). The PRI and any Advisory stay. A case from before the court named what it tried clears every named attack.
 */
function settleWarning(g: GameState, auth: string, tried?: string): { g: GameState; left?: string } {
  const law = storedLaw(g, auth);
  if (!law) return { g };
  const today = dayOf(g.date), gone = (o: Offence) => (tried ? isOffence(o, tried) : !!o.named || o.why === law.warning?.why);
  const left = withoutAttacks(law, g.date, gone), w = left.warning;
  const after = laidUpWithout(withLaw(g, auth, left), auth, gone);
  const named = (left.offences ?? []).filter((o) => o.named && dayOf(o.until) >= today);
  const said = [w ? `The Warning stands for ${named.length <= 1 ? w.why : `${named.length} attacks, the latest ${w.why}`}, until ${w.until}.`
    : left.wanted?.attacks?.length ? `${possessive(left.wanted.where)} extradition request stands, for ${left.wanted.attacks.at(-1)!.why}, until ${left.wanted.until}.` : "",
  law.hunters?.some((h) => dayOf(h.until) >= today) ? (left.hunters ? "The hunters still out are after us for what is left on the record." : "The hunters sent after us are called off.") : ""].filter(Boolean).join(" ");
  return { g: after, ...(said ? { left: said } : {}) };
}

/**
 * Arrested for piracy, the power takes back what is its own, whatever the verdict (the user's, 15 December 2026, bug
 * 3.3a; the books are silent): prizes in company that were its ships (their prize crews come back aboard: the caller
 * saves the crew), any ship hijacked for a patron (the user's, 16 December 2026: the patron took her over, and paid,
 * within the hour of the arrest), and goods stolen in its space. So does the power whose space we are held in, where another's
 * warrant had us arrested (playtest, 17 December 2026). Salvaged derelicts were nobody's.
 */
function reclaim(g: GameState, c: Court, u?: Universe): { g: GameState; text: string } {
  const auth = c.auth;
  if (!auth) return { g, text: "" };
  // Hijacked for a patron, unless for this power's own official.
  const jobOf = (p: Prize) => (p.mission ? patronOf(g, p.mission) : undefined);
  const hijacked = (p: Prize) => !!p.mission && jobOf(p)?.mission.official !== auth;
  const authAt = (hex: string) => { const w = u?.byHex.get(hex); return w ? authorityOf(w).id : undefined; };
  const theirs = (id: string | undefined) => id !== undefined && (id === auth || id === authAt(g.at));
  const prizes = (g.ship.prizes ?? []).filter((p) => !p.salvage && (theirs(p.enemy) || hijacked(p)));
  const goods = g.ship.hold.filter((l) => l.kind === "goods" && l.stolen && theirs(authAt(l.from)));
  if (!prizes.length && !goods.length) return { g, text: "" };
  const tons = tonsOf(goods);
  const what = [...prizes.map((p) => `the ${p.type} ${p.name} (her prize crew back aboard${jobOf(p) ? `; ${jobOf(p)!.who} won't get her now` : ""})`), ...(tons ? [`${tons} t of goods stolen in its power's space${theirs(auth) && authAt(g.at) !== auth ? " and where we are held" : ""}`] : [])];
  const list = andList(what);
  // A job she was hijacked for is over with her gone.
  for (const p of prizes) { const j = jobOf(p); if (j && !j.done) g = letDown(withPatron(g, j.id, (x) => ({ ...x, done: "failed", until: addDays(g.date, 28) })), j).g; }
  return {
    g: { ...g, ship: { ...g.ship, prizes: (g.ship.prizes ?? []).filter((p) => !prizes.includes(p)), hold: g.ship.hold.filter((l) => !goods.includes(l)) } },
    text: ` ${c.where} took back what was stolen: ${list}.`,
  };
}

/** A case heard or quashed: a piracy case's attack off the record (settleWarning), what the power takes back (reclaim), the court gone; and the words for after. */
function closeCase(g: GameState, c: Court, u?: Universe): { g: GameState; after: string } {
  const piracy = c.id.endsWith("|piracy");
  const settled = piracy && c.auth ? settleWarning(g, c.auth, c.tried) : { g };
  const taken = piracy ? reclaim(settled.g, c, u) : { g: settled.g, text: "" };
  return { g: { ...taken.g, ship: { ...taken.g.ship, court: undefined } }, after: `${taken.text}${settled.left ? ` ${settled.left}` : ""}` };
}

/** Whether a piracy case tries a murder (an assassination job's attack, patrons.ts crimeOf) or mass murder (a crewed ship destroyed, law.ts attackViolence 4). */
function murderous(g: GameState, c: Court): boolean {
  if (!c.auth || !c.id.endsWith("|piracy")) return false;
  const job = onRecord(g, c.auth, c.tried)?.mission, p = job ? patronOf(g, job) : undefined;
  return attackViolence(g, c.auth, c.tried) >= 4 || (!!p && crimeOf(p.mission) === "murder");
}

/**
 * Serve the sentence chosen (or the only one). With the universe, goods stolen in the power's space are known (reclaim);
 * and convicted of murder or mass murder, our top naval or scout contact in the polity has done with us (honours.ts
 * loseTopContact; the user's, 18 December 2026), read before the attack comes off the record.
 */
export function serve(g: GameState, choice: number, u?: Universe): GameState {
  const c = g.ship.court, s = c?.options[choice];
  if (!c || !s) return g;
  const piracy = c.id.endsWith("|piracy");
  const lost = s.k !== "dismissed" && u && c.auth && murderous(g, c) ? loseTopContact(g, u, c.auth) : null;
  const closed = closeCase(lost?.g ?? g, c, u);
  const base = closed.g, ship = base.ship;
  const crime = piracy ? c.crime ?? "piracy" : "smuggling";
  const after = `${closed.after}${lost ? ` ${lost.line}` : ""}`;
  const line = (text: string) => logged(g, `${text}${after}`);
  switch (s.k) {
    case "dismissed":
      // A piracy case seizes nothing (piracyCourt), so only a smuggling case has anything to keep.
      return { ...base, ship: { ...ship, log: line(`${possessive(c.where)} court dismissed the case against us.${piracy ? "" : " What was seized stays seized."}`) } };
    case "fine":
      return { ...base, ship: { ...ship, credits: ship.credits - s.cr, books: booked(ship, "law", -s.cr), log: line(`${possessive(c.where)} court fined us ${cr(s.cr)} for ${crime}.`) } };
    case "exile": {
      const here = g.at === c.at && (g.ship.loc.mode === "docked" || (g.ship.loc.mode === "landed" && !g.ship.loc.site)) && !g.ship.trip;
      return { ...base, ship: { ...ship, exiled: [...new Set([...(ship.exiled ?? []), c.at])], ...(here ? { loc: { mode: "orbit", body: "main" } } : {}),
        log: line(`${possessive(c.where)} court exiled us for ${crime}: ${here ? "escorted off-world, and " : ""}never to return.`) } };
    }
    case "prison": {
      // Held where we were arrested, whoever's court it was.
      const days = s.months * 30, held = u?.byHex.get(g.at)?.name ?? c.where;
      const jailed = addTask({ ...base, ship: { ...ship, log: line(`${possessive(c.where)} court sentenced the crew to ${plural(s.months, "month")} in prison for ${crime}; the ship is impounded.`) } },
        { kind: "prison", label: `In prison at ${held}`, hours: days * 24, log: `${addDays(g.date, days)} Released from prison at ${held}, the ship with us.` });
      const t = jailed.ship.busy!.tasks.at(-1)!;
      return fastForwardTask(jailed, t);
    }
    default:
      return { ...base, ship: { ...ship, ended: { by: "court", date: g.date, court: c.where, why: sentenceText(s, c.where).replace(/: the end.*$/, "") },
        log: line(`${possessive(c.where)} court: ${sentenceText(s, c.where).replace(/: the end.*$/, "").toLowerCase()} for ${crime}. The ship's story ends here.`) } };
  }
}

/**
 * The case quashed by an Admiral's favour held in the court's polity (favours.ts; the user's, 18 December 2026): no
 * sentence, and a piracy case's attack comes off the record as if pardoned. What was seized stays seized, and the power
 * still takes back its own (reclaim). Why not, if it can't be.
 */
export function quash(g: GameState, u: Universe): GameState | string {
  const c = g.ship.court, auth = c ? courtAuth(c, u) : null;
  if (!c || !auth) return "No case waits before a court.";
  if (!favoursIn(g, auth)) return `We hold no Admiral's favour where ${possessive(c.where)} court sits.`;
  const closed = closeCase(g, c, u);
  const spent = spendFavour(closed.g, auth, `the case before ${possessive(c.where)} court dropped${c.id.endsWith("|piracy") ? ", and the attack it tried struck off the record" : ""}`);
  return closed.after ? { ...spent, ship: { ...spent.ship, log: logged(spent, closed.after.trim()) } } : spent;
}

// ---- Bribing officials (house rules) -----------------------------------------------
//
// The Drinaxian Companion (p77) says suborned port staff can "doctor" the watch lists, so a ship's Advisories and
// Warnings are deleted or missed, and that intimidation and bribery of the "you didn't see us do that" sort can work;
// the Core Rulebook puts bribery under Persuade. The rest is house rules: a black-market contact finds the official;
// the crew's best at Persuade (INT or SOC), or a hired fixer if the captain chooses (Streetwise + 2, for 20% on top), make an Average (8+) check,
// harder the higher the Law Level. Failing, the official won't do it and nothing is paid; badly failing (Effect -6 or
// worse), the official reports the attempt: the bribe is gone and a ship of our description is on the lists.

/** Who does the bribing from the crew: the best at Persuade (INT or SOC), their DM, and what it is made of ("Fenus Ashham: Persuade 2, SOC +1 (+3)"). */
export function briber(g: GameState, crew: readonly CrewMember[]): { name: string; dm: number; text: string } {
  const p = handFor(crew, "Persuade", ["INT", "SOC"]), pay = moraleDM(g);
  return p ? { name: p.name, dm: p.dm + pay, text: `${p.text}${pay ? `, pay owed ${signed(pay)}` : ""}` } : { name: "Nobody", dm: -3, text: "nobody aboard (−3)" };
}

/** The hired fixer, if there is one here, as a briber: Streetwise and +2 for knowing who's who; they take their 20% on top. */
export function fixerBriber(g: GameState, w: World): { name: string; dm: number; text: string } | null {
  const c = contactAt(g, w);
  if (c?.via !== "fixer") return null;
  const dm = (c.skill ?? 0) + FIXER.dm;
  return { name: "the fixer", dm, text: `the fixer: Streetwise ${c.skill ?? 0}, +${FIXER.dm} for knowing who's who (+${dm}), for ${FIXER.cut * 100}% on top` };
}

/** Who talks to the official: the crew's best, or the fixer if asked for (and hired). The fixer's cut goes on the price. */
function talker(g: GameState, w: World, crew: readonly CrewMember[], viaFixer: boolean): { name: string; dm: number; cut: number; skill: string } {
  const f = viaFixer ? fixerBriber(g, w) : null;
  return f ? { name: f.name, dm: f.dm, cut: FIXER.cut, skill: "Streetwise" } : { ...briber(g, crew), cut: 0, skill: "Persuade" };
}

/** A bribe's dice: the crew's to roll, a hired fixer's their own. */
const bribing = (what: string, b: ReturnType<typeof talker>, law: number, roll: number): number =>
  b.cut ? roll : rollFor(`${what} (${b.name})`, 8, [{ label: `${b.skill}, their characteristic and any pay owed`, dm: b.dm }, { label: "the law here", dm: law }], roll, "Bribes");

/** The Law Level's DM on a bribe: the stricter the world, the warier its officials. */
export const bribeLawDM = (w: World) => -Math.floor(w.profile.law / 3);

/** What there is to doctor on this world's authority's lists, and what it costs: an Advisory, Cr5,000 a point of its DM; a Warning (or the extradition request for the crew, in a ship with none), Cr50,000 and Cr10,000 for each step of violence in it; more the stricter the world. */
export function doctorable(g: GameState, w: World): { what: "warning" | "advisory"; label: string; cost: number; dm: number }[] {
  const law = lawNow(g, authorityOf(w)), scale = 1 + w.profile.law / 5, out: { what: "warning" | "advisory"; label: string; cost: number; dm: number }[] = [];
  if (law.warning) out.push({ what: "warning", label: `the Warning for ${law.warning.why}`, cost: Math.round((50_000 + 10_000 * Math.max(0, law.warning.violence)) * scale), dm: bribeLawDM(w) - 2 });
  // The crew wanted in another ship, with no Warning on her: the request itself, at a Warning's price.
  else if (law.wanted) out.push({ what: "warning", label: `${possessive(law.wanted.where)} extradition request`,
    cost: Math.round((50_000 + 10_000 * Math.max(0, ...(law.wanted.attacks ?? []).map((o) => o.circumstance ?? 0))) * scale), dm: bribeLawDM(w) - 2 });
  if (law.advisory) out.push({ what: "advisory", label: `the Advisory (DM+${law.advisory.dm})`, cost: Math.round(5_000 * law.advisory.dm * scale), dm: bribeLawDM(w) });
  return out;
}

/** Reported for trying to bribe an official: a ship of our description on the lists, one point more for 1D months. */
function reported(g: GameState, w: World, months: number): GameState {
  const auth = authorityOf(w), law = lawNow(g, auth);
  return withLaw(g, auth, { ...law, advisory: raisedAdvisory(law, g.date, months) });
}

/**
 * Have an official doctor the watch lists (house rule): the entry is deleted at the source, so every port of this
 * world's authority stops seeing it; its hunters and its Piracy Response Indicator are as they were. 1D days.
 */
export function doctorLists(g: GameState, w: World, crew: readonly CrewMember[], what: "warning" | "advisory", viaFixer = false): GameState | string {
  if (!dealing(g, w)) return "Find the black market first: it knows who can be bought.";
  const found = doctorable(g, w).find((e) => e.what === what);
  if (!found) return "There is nothing of that on the lists here.";
  const b = talker(g, w, crew, viaFixer), entry = { ...found, cost: Math.round(found.cost * (1 + b.cut)) };
  const short = cantAfford(g, entry.cost);
  if (short) return short;
  const t0 = now(g), d = dice(w.at, t0.date, t0.hour.toFixed(3), "doctor", what);
  const roll = bribing(`Doctoring ${entry.label}`, b, entry.dm, d.roll(2)), total = roll + b.dm + entry.dm, effect = total - 8, days = spanD(1, d.random), end = dateAfter(t0, days);
  const auth = authorityOf(w), law = lawNow(g, auth);
  let next: GameState, line: string;
  if (effect >= 0) {
    // A Warning goes with the extradition request raised with it, as when a case is heard.
    const { [what]: _gone, ...rest } = law;
    void _gone;
    const { wanted: _w, ...lapsed } = rest;
    void _w;
    // The attacks it was for go from the record too (law.ts offences): named ones with a Warning, described ones with an
    // Advisory. Left there, a court still weighed them (worstOnRecord) and a Warning stood on them again (settleWarning).
    const { offences: had, ...bare } = what === "warning" ? lapsed : rest;
    const left = (had ?? []).filter((o) => (what === "warning") !== !!o.named);
    const kept = left.length ? { ...bare, offences: left } : bare;
    next = withLaw({ ...g, ship: { ...g.ship, credits: g.ship.credits - entry.cost, books: booked(g.ship, "law", -entry.cost) } }, auth, kept);
    line = `${end} For ${cr(entry.cost)}, an official at ${w.name} saw to it that ${entry.label} went missing from ${possessive(auth.name)} watch lists (${possessive(b.name)} ${b.skill}, ${total}).`;
  } else if (effect <= -6) {
    const months = d.roll(1);
    next = reported({ ...g, ship: { ...g.ship, credits: g.ship.credits - entry.cost, books: booked(g.ship, "law", -entry.cost) } }, w, months);
    line = `${end} The official at ${w.name} took ${cr(entry.cost)} and reported us: a ship of our description is on ${possessive(auth.name)} watch lists for trying to bribe an officer (${possessive(b.name)} ${b.skill}, ${total}).`;
  } else {
    next = g;
    line = `${end} The official at ${w.name} wouldn't touch the watch lists, and kept clear of us (${possessive(b.name)} ${b.skill}, ${total}, needed 8).`;
  }
  return addTask(next, { kind: "doctor", label: DOCTORING, hours: days * 24, log: line });
}

/**
 * Doctoring at a corsair base (house rule, the user's 2026-12-02): the base's own forger reworks our record with the
 * power whose space the base is in, and only that one. No contact needed and no check: it's certain. It clears the
 * Warning, the Advisory, the extradition request with them, and calls off the hunters; the Piracy Response Indicator
 * stays (the authorities still know someone is raiding). Five times what a starport official asks for the same
 * entries (doctorable), and Cr50,000 at that rate for each hunt out after us; 1D days.
 */
export const BASE_DOCTOR_TIMES = 5;
const HUNT_PRICE = 50_000;

/** What a corsair base's forger can doctor on our record with one power, and the price. */
export interface BaseDoctoring { auth: Authority; cost: number; clears: string[] }

/** What the forger can doctor on our record with the power `w` belongs to, priced at `w`'s Law Level; null if nothing. */
function doctoringWith(g: GameState, w: World, auth: Authority): BaseDoctoring | null {
  const law = lawNow(g, auth), lists = doctorable(g, w), hunts = law.hunters?.length ?? 0;
  const clears = [...lists.map((e) => e.label), ...(law.wanted && law.warning ? [`${possessive(law.wanted.where)} extradition request`] : []),
    ...(hunts ? [hunts === 1 ? "the hunters out after us" : `the ${hunts} hunts out after us`] : [])];
  if (!clears.length) return null;
  return { auth, clears, cost: BASE_DOCTOR_TIMES * (lists.reduce((t, e) => t + e.cost, 0) + HUNT_PRICE * hunts) };
}

/**
 * What the corsair base at `w` can doctor: our record with every power within its reach, BASE_REACH parsecs (the
 * user's, 19 December 2026), nearest first; each priced at its nearest world's Law Level. Empty if there's nothing.
 */
export function baseDoctoring(g: GameState, w: World, u: Universe): BaseDoctoring[] {
  const seen = new Set<string>(), out: BaseDoctoring[] = [];
  for (const x of u.worlds.filter((x) => parsecs(w, x) <= BASE_REACH).sort((a, b) => parsecs(w, a) - parsecs(w, b))) {
    const auth = authorityOf(x);
    if (seen.has(auth.id)) continue;
    seen.add(auth.id);
    const d = doctoringWith(g, x, auth);
    if (d) out.push(d);
  }
  return out;
}

/** The forger's work under way (doctorAtBase): whose record, when it's done, and the attacks it covers, by id. */
export interface Forging { auth: Authority; dueH: number; due: string; cost: number; clears: string[]; covers: string[] }

const offenceKey = (o: { id?: string; why: string }) => o.id ?? o.why;

/**
 * Have the corsair base's forger doctor our record with a power within its reach: paid now, certain, done in 1D days.
 * The ship needn't wait (the user's, 19 December 2026): the record changes only when the work is done, and an attack
 * on that power's record meanwhile undoes it (forgingDue). One power at a time each, several powers at once.
 */
export function doctorAtBase(g: GameState, w: World, authId: string, u: Universe): GameState | string {
  if (!atCorsairBase(g) || g.at !== w.at) return "Only at a corsair base: land at its field first.";
  const busy = (g.ship.forging ?? []).find((f) => f.auth.id === authId);
  if (busy) return `The forger is already at work on our record with ${busy.auth.name}, until ${busy.due}`;
  const d = baseDoctoring(g, w, u).find((x) => x.auth.id === authId);
  if (!d) return "There is nothing on that record for the forger here to doctor.";
  const short = cantAfford(g, d.cost);
  if (short) return short;
  const t0 = now(g), hours = 24 * spanD(1, dice(w.at, t0.date, t0.hour.toFixed(3), "basedoctor", authId).random), done = later(t0, hours);
  const forging: Forging = { auth: d.auth, dueH: clockHours(t0) + hours, due: done.date, cost: d.cost, clears: d.clears, covers: (lawNow(g, d.auth).offences ?? []).map(offenceKey) };
  const line = `Paid the corsair base's forger ${cr(d.cost)} to make ${andList(d.clears)} go missing from ${possessive(d.auth.name)} records: done by ${done.date}. We needn't wait, but any attack on ${possessive(d.auth.name)} record meanwhile undoes it.`;
  return { ...g, ship: { ...g.ship, credits: g.ship.credits - d.cost, books: booked(g.ship, "law", -d.cost), forging: [...(g.ship.forging ?? []), forging], log: logged(g, line) } };
}

/** The forger's work done (doctorAtBase): the record doctored, or, with an attack on it since, nothing. Null till then. */
export function forgingDue(g: GameState): GameState | null {
  const all = g.ship.forging ?? [], f = g.ship.jump ? undefined : all.find((x) => clockHours(now(g)) >= x.dueH);
  if (!f) return null;
  const { forging: _f, ...rest } = g.ship, left = all.filter((x) => x !== f), ship = left.length ? { ...rest, forging: left } : rest, law = lawNow(g, f.auth), since = (law.offences ?? []).filter((o) => !f.covers.includes(offenceKey(o)));
  if (since.length) {
    const line = `The corsair base's forger finished, but ${since.map((o) => o.why).join("; ")} went on ${possessive(f.auth.name)} record since: the work came to nothing, and the ${cr(f.cost)} is gone.`;
    return withHud({ ...g, ship: { ...ship, log: logWith(ship.log, `${f.due} ${line}`) } }, [{ alert: line }], true);
  }
  // The attacks behind them too (law.ts offences), or a court would still weigh them.
  const { warning: _w, advisory: _a, wanted: _x, hunters: _h, offences: _o, ...kept } = law;
  void _w; void _a; void _x; void _h; void _o;
  const next = withLaw({ ...g, ship }, f.auth, kept);
  const line = `The corsair base's forger saw to it that ${andList(f.clears)} went missing from ${possessive(f.auth.name)} records.`;
  return withHud({ ...next, ship: { ...next.ship, log: logWith(next.ship.log, `${f.due} ${line}`) } }, [line], true);
}

/** What an arrangement with this port's police costs: Cr6,000 a Law Level (the port's own, law.ts portLawOf), for three months. */
export const policeCost = (w: World) => 6_000 * portLawOf(w);
const ARRANGED_DAYS = 3 * 28;

/** Whether the ship has an arrangement with this world's port police now. */
export function arrangedAt(g: GameState, w: World): string | null {
  const until = g.ship.arranged?.[w.at];
  return until && dayOf(until) >= dayOf(g.date) ? until : null;
}

/**
 * An arrangement with the port police (house rule): for three months, arriving at this starport, the ship is waved
 * through: no arrest on the watch lists, no check on approach, no search. 1D hours to set up.
 */
export function arrangePolice(g: GameState, w: World, crew: readonly CrewMember[], viaFixer = false): GameState | string {
  if (!dealing(g, w)) return "Find the black market first: it knows who can be bought.";
  const b = talker(g, w, crew, viaFixer), cost = Math.round(policeCost(w) * (1 + b.cut));
  const short = cantAfford(g, cost);
  if (short) return short;
  // As of now: the stored hour stands still while a long job runs, and every try rolled the same.
  const t = now(g), d = dice(w.at, t.date, t.hour.toFixed(3), "police");
  const roll = bribing("Paying the police to look away", b, bribeLawDM(w), d.roll(2)), total = roll + b.dm + bribeLawDM(w), effect = total - 8;
  const auth = authorityOf(w);
  let next: GameState, line: string;
  if (effect >= 0) {
    const until = addDays(t.date, ARRANGED_DAYS);
    next = { ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "law", -cost), arranged: { ...(g.ship.arranged ?? {}), [w.at]: until } } };
    line = `${logDate(g)} For ${cr(cost)}, ${possessive(w.name)} port police will wave us through until ${until}: no checks, no searches, whatever the lists say (${possessive(b.name)} ${b.skill}, ${total}).`;
  } else if (effect <= -6) {
    next = reported({ ...g, ship: { ...g.ship, credits: g.ship.credits - cost, books: booked(g.ship, "law", -cost) } }, w, d.roll(1));
    line = `${logDate(g)} The police officer at ${w.name} took ${cr(cost)} and reported us: a ship of our description is on ${possessive(auth.name)} watch lists for trying to bribe the police (${possessive(b.name)} ${b.skill}, ${total}).`;
  } else {
    next = g;
    line = `${logDate(g)} ${possessive(w.name)} port police wouldn't be bought (${possessive(b.name)} ${b.skill}, ${total}, needed 8).`;
  }
  return addTask(next, { kind: "bribe", label: ARRANGING, hours: spanD(1), log: line });
}
