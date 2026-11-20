/**
 * The black market and smuggling (Core Rulebook 2022 pp241-245 and 255-257).
 *
 * Buying and selling:
 * - Goods 61-65 on the Trade Goods table are illegal throughout the Imperium,
 *   and a world's own law bans more (tables.ts LOCAL_BANS: Advanced Weapons
 *   are military weapons, banned at Law Level 3). Where a good is banned it
 *   can't be bought or sold on the open market, only on the black market.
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
 *   black-listed ship, as acting suspiciously) at or under the Law Level:
 *   the police check the ship. An Average (8+) Admin (EDU) or Streetwise
 *   (INT) check satisfies them; otherwise they search it. Customs, sent
 *   aboard by traffic control, search it too.
 * - Police met in space board a ship carrying contraband on 2D at or under
 *   the system's Law Level, and search it. An informer has the port police
 *   search the ship as it leaves (DM+2).
 * - A search finds contraband on 8+ (house rule: the book has no search
 *   roll). Goods stowed out of sight are harder to find (High Guard): one roll
 *   for the whole search, DM-4 against a concealed compartment (p62, up to 5% of
 *   the hull) and DM-6 against a fuel tank compartment (p50, in the tanks, and
 *   reached only with them three-quarters empty). Only what is found is seized,
 *   and only that is before the court. An older ship's "concealed smuggling
 *   compartments" quirk is concealed compartments of 2% of the hull.
 * - Caught: the contraband is seized and the court sentences on 2D + the Law
 *   Level less the ban's level, less the Effect of the crew's Advocate check
 *   (CRB p257). Where the court gives a choice (prison, exile or a fine) the
 *   captain picks. Prison passes the months with the ship impounded; years,
 *   life or death end the game. The lenient setting caps sentences at a fine
 *   or exile.
 */
import { parsecs, type Universe, type World } from "../universe";
import { addDays, addTask, fastForwardTo, type Court, type GameState, type Lot, type Sentence } from "../game";
import { GOODS, PURCHASE_PCT, SALE_PCT, pctFor, SUPPLIER_BROKER, banOf, type Good } from "./tables";
import { dice, dmFor, codesOf, canTrade, crewBroker, cargoTons, periodOf, prospectFrom, type Dealer, type Offer, type Prospect } from "./market";
import { SHIP } from "../ship";
import { spanD } from "../rules";
import { skillOf, readCrew, handFor, type CrewMember } from "../crew";
import { readSettings } from "../settings";
import { advisoryDM, authorityOf, lawNow, warningOf, withLaw } from "../law";
import { starportOf } from "../starport";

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
 * where it was, as a lot of its own). Throws, saying why, if none can be moved.
 */
export function stow(g: GameState, index: number, to: Stowed): GameState {
  const lot = g.ship.hold[index];
  if (!lot || lot.kind !== "goods") throw new Error("Only goods can be stowed.");
  const from = stowedOf(lot);
  if (from === to) return g;
  const c = compartmentsOf(g);
  if ((from === "fuel" || to === "fuel") && !c.fuelOpen) throw new Error("The fuel tank compartments can only be reached with the tanks a quarter full or less.");
  const room = to === "compartment" ? c.concealed - c.inConcealed : to === "fuel" ? c.fuel - c.inFuel : SHIP.cargoCapacity - cargoTons(g);
  const tons = Math.min(lot.tons, Math.floor(room * 10) / 10);
  if (tons <= 0) throw new Error(to === "hold" ? "The hold is full." : to === "fuel" ? "The fuel tank compartments are full." : "The concealed compartments are full.");
  const { hidden: _h, ...plain } = lot;
  const moved = { ...plain, tons, ...(to === "hold" ? {} : { hidden: to }) };
  const left = Math.round((lot.tons - tons) * 10) / 10;
  const hold = [...g.ship.hold];
  hold.splice(index, 1, moved, ...(left > 0 ? [{ ...lot, tons: left }] : []));
  // Back with the rest of the same lot where it went (bought together, at one price), as one lot again.
  const same = (a: Lot, b: Lot) => a !== b && a.kind === "goods" && b.kind === "goods" && a.d66 === b.d66 && a.paid === b.paid && a.from === b.from
    && a.bought === b.bought && !!a.stolen === !!b.stolen && stowedOf(a) === stowedOf(b);
  const twin = hold.findIndex((x) => same(x, moved));
  if (twin >= 0) {
    const t = hold[twin] as Extract<Lot, { kind: "goods" }>;
    hold[twin] = { ...t, tons: Math.round((t.tons + tons) * 10) / 10 };
    hold.splice(hold.indexOf(moved), 1);
  }
  const where = to === "hold" ? "into the hold" : to === "fuel" ? "in a fuel tank compartment" : "in the concealed compartments";
  return { ...g, ship: { ...g.ship, hold, log: logged(g, `Stowed ${tons} t of ${lot.name} ${where}.`) } };
}
/** A fixer: DM+2 to the deal, 20% of it. */
export const FIXER = { dm: 2, cut: 0.2 };
/** The tasks of finding a contact. */
export const LOOKING = "Looking for a black market";
export const MEETING = "Meeting a fixer";
/** The tasks of bribing officials (house rules below). */
export const DOCTORING = "Doctoring the watch lists";
export const ARRANGING = "Arranging the port police";

type Dice = { d6: () => number; roll: (n: number) => number };

function logged(g: GameState, line: string, date = g.date): string[] {
  return [`${date} ${line}`, ...(g.ship.log ?? [])].slice(0, 500);
}

const goodOf = (d66: number): Good => GOODS.find((x) => x.d66 === d66)!;

/** The chance (0 to 1) 2D + dm comes to at least `target`. */
export function chance2D(dm: number, target: number): number {
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b + dm >= target) n++;
  return n / 36;
}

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
export function exiledFrom(g: GameState, w: World): boolean {
  return (g.ship.exiled ?? []).includes(w.at);
}

/** The crew member best at a check: skill plus the better of the characteristics. */
function bestAt(crew: readonly CrewMember[], skill: string, stats: (keyof CrewMember["dm"])[]): { m?: CrewMember; dm: number } {
  let m: CrewMember | undefined, top = -Infinity;
  for (const c of crew) { const s = skillOf(c, skill) + Math.max(...stats.map((k) => c.dm[k])); if (s > top) { top = s; m = c; } }
  return m ? { m, dm: top } : { dm: -3 };
}

/** Who looks for the black market: the crew's best at Streetwise (EDU or SOC), and their DM. */
export function streetwise(crew: readonly CrewMember[]): { m?: CrewMember; dm: number } {
  return bestAt(crew, "Streetwise", ["EDU", "SOC"]);
}

// ---- Contacts -------------------------------------------------------------------

/** The ship's black-market contact at this world, if it has one (found or not). */
export function contactAt(g: GameState, w: World): GameState["ship"]["blackMarket"] {
  const c = g.ship.blackMarket;
  return c && c.at === w.at ? c : undefined;
}

/** Still finding one: asking around, or meeting the fixer. */
export function finding(g: GameState): boolean {
  return (g.ship.busy?.tasks ?? []).some((t) => t.label === LOOKING || t.label === MEETING);
}

/** Whether the black market here is open to the ship: a contact found, and done finding. */
export function dealing(g: GameState, w: World): boolean {
  return !!contactAt(g, w)?.found && !finding(g);
}

/** Ask around for a black-market supplier: Streetwise 8+, 1D days. Throws if there is none to find. */
export function lookForSupplier(g: GameState, w: World, crew: readonly CrewMember[]): GameState {
  if (!hasBlackMarket(w)) throw new Error(`${w.name} has no black market to find.`);
  if (finding(g)) throw new Error("Someone is already finding one.");
  const s = streetwise(crew);
  const d = dice(w.at, g.date, g.hour.toFixed(3), "streetwise");
  const roll = d.roll(2), days = d.roll(1), found = roll + s.dm >= 8;
  const who = s.m?.name ?? "Nobody";
  const end = addDays(g.date, days);
  return addTask({ ...g, ship: { ...g.ship, blackMarket: { at: w.at, via: "crew", found, who } } }, {
    label: LOOKING, hours: days * 24,
    log: found ? `${end} ${who} found a black-market supplier at ${w.name} after ${days} day${days === 1 ? "" : "s"} asking around (Streetwise ${roll + s.dm}).`
      : `${end} ${who} asked around ${w.name} for ${days} day${days === 1 ? "" : "s"} and found no black market (Streetwise ${roll + s.dm}, needed 8).`,
  });
}

/** The fixer to be had at a world this period: Streetwise 2D/3, and whether they inform (a natural 2). */
export function fixerAt(w: World, period: number): { skill: number; informer: boolean } {
  const d = dice(w.at, period, "fixer");
  return { skill: Math.floor(d.roll(2) / 3), informer: d.roll(2) === 2 };
}

/** Hire the fixer: an introduction to the black market, 1D hours. */
export function hireFixer(g: GameState, w: World): GameState {
  if (!hasBlackMarket(w)) throw new Error(`${w.name} has no black market.`);
  if (finding(g)) throw new Error("Someone is already finding one.");
  const f = fixerAt(w, periodOf(g.date));
  return addTask({ ...g, ship: { ...g.ship, blackMarket: { at: w.at, via: "fixer", found: true, who: "the fixer", skill: f.skill, ...(f.informer ? { informer: true } : {}) } } },
    { label: MEETING, hours: spanD(1), log: `${g.date} Hired a fixer at ${w.name} (Streetwise ${f.skill}): the black market is open to us, at 20% of every deal.` });
}

/** Who deals on the black market: the fixer, if one is hired, else the crew's broker. */
export function blackDealer(g: GameState, w: World, crew: readonly CrewMember[]): Dealer {
  const c = contactAt(g, w);
  if (c?.via === "fixer") return { name: `the fixer (Streetwise ${c.skill ?? 0})`, dm: (c.skill ?? 0) + FIXER.dm, cut: FIXER.cut };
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
export function blackPurchasePct(w: World, period: number, good: Good, dealer: Dealer): number {
  const codes = codesOf(w);
  const r = dice(w.at, period, "black buy", good.d66).roll(3);
  return pctFor(PURCHASE_PCT, r + dealer.dm + dmFor(good.buy, codes) - dmFor(good.sell, codes) - SUPPLIER_BROKER);
}

/** What a black-market buyer offers, % of base. */
export function blackSalePct(w: World, period: number, good: Good, dealer: Dealer): number {
  const r = dice(w.at, period, "black sell", good.d66).roll(3);
  return pctFor(SALE_PCT, r + dealer.dm + blackSaleDM(good, w) - SUPPLIER_BROKER);
}

/** What a lot of contraband fetches on the black market here now, after any cut. */
export function blackSaleValue(g: GameState, w: World, crew: readonly CrewMember[], lot: Extract<Lot, { kind: "goods" }>): { perTon: number; total: number; pct: number } {
  const dealer = blackDealer(g, w, crew);
  const pct = blackSalePct(w, periodOf(g.date), goodOf(lot.d66), dealer);
  const perTon = Math.round(goodOf(lot.d66).base * pct / 100);
  return { perTon, total: Math.round(perTon * lot.tons * (1 - dealer.cut)), pct };
}

/** Buy contraband from the black market here. Throws, saying why, if it cannot. */
export function buyBlack(g: GameState, w: World, crew: readonly CrewMember[], d66: number, tons: number): GameState {
  if (!dealing(g, w)) throw new Error("Find the black market first.");
  const period = periodOf(g.date);
  const offer = blackMarketOf(w, period, g.ship.market).find((o) => o.good.d66 === d66);
  if (!offer || offer.tons <= 0) throw new Error("The supplier has none left.");
  if (tons > offer.tons) throw new Error(`The supplier has only ${offer.tons} tons.`);
  if (cargoTons(g) + tons > SHIP.cargoCapacity) throw new Error(`The hold has room for ${SHIP.cargoCapacity - cargoTons(g)} tons.`);
  const dealer = blackDealer(g, w, crew);
  const perTon = Math.round(offer.good.base * blackPurchasePct(w, period, offer.good, dealer) / 100);
  const cost = Math.round(perTon * tons * (1 + dealer.cut));
  if (cost > g.ship.credits) throw new Error(`That costs Cr${cost.toLocaleString()}; the account has Cr${g.ship.credits.toLocaleString()}.`);
  const market = Object.fromEntries(Object.entries(g.ship.market ?? {}).filter(([k]) => k.includes(`|${period}|`)));
  const key = `${w.at}|${period}|black|${d66}`;
  market[key] = (market[key] ?? 0) + tons;
  const lot: Lot = { kind: "goods", d66, name: offer.good.name, tons, paid: Math.round(cost / tons), from: w.at, bought: g.date };
  return addTask({ ...g, ship: { ...g.ship, credits: g.ship.credits - cost, market, hold: [...g.ship.hold, lot],
    log: logged(g, `Bought ${tons} t of ${offer.good.name} on the black market at ${w.name} for Cr${cost.toLocaleString()}.`) } },
    { label: `Buying ${offer.good.name}`, hours: spanD(1) });
}

/** Sell a lot of contraband on the black market here. */
export function sellBlack(g: GameState, w: World, crew: readonly CrewMember[], index: number): GameState {
  const lot = g.ship.hold[index];
  if (!lot || lot.kind !== "goods") return g;
  if (!dealing(g, w)) throw new Error("Find the black market first.");
  if (!isContraband(lot, w)) throw new Error(`${lot.name} is legal at ${w.name}: sell it on the open market.`);
  if (lot.hidden === "fuel" && !compartmentsOf(g).fuelOpen) throw new Error(`The ${lot.name} is in a fuel tank compartment: it can only be reached with the tanks a quarter full or less.`);
  const v = blackSaleValue(g, w, crew, lot);
  const gain = v.total - lot.paid * lot.tons;
  return addTask({ ...g, ship: { ...g.ship, credits: g.ship.credits + v.total, hold: g.ship.hold.filter((_, i) => i !== index),
    log: logged(g, `Sold ${lot.tons} t of ${lot.name} on the black market at ${w.name} for Cr${v.total.toLocaleString()} (${gain >= 0 ? "profit" : "loss"} Cr${Math.abs(gain).toLocaleString()}).`) } },
    { label: `Selling ${lot.name}`, hours: spanD(1) });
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
export function blackProspects(u: Universe, here: World, good: Good, paid: number, dealer: Dealer, max = 4): Prospect[] {
  const reach = Math.max(1, SHIP.jump);
  const within = (jumps: number) => u.worlds
    .filter((w) => w !== here && parsecs(here, w) <= reach * jumps)
    .map((w) => blackProspectAt(here, w, Math.ceil(parsecs(here, w) / reach), good, paid, dealer))
    .filter((p): p is Prospect => !!p && p.profit > 0)
    .sort((a, b) => b.profit - a.profit || a.parsecs - b.parsecs);
  const near = within(2);
  return (near.length ? near : within(3)).slice(0, max);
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

/** The sentences on the book's table for a total (CRB p257), fines rolled per ton; the lenient setting stops at a fine or exile. */
function sentences(total: number, tons: number, d: Dice, lenient: boolean): Sentence[] {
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

/** Caught: the case against the ship, the sentence rolled, on what was found; and what is seized (each good, and where it was stowed). */
function courtCase(g: GameState, w: World, how: string, d: Dice, found?: readonly Extract<Lot, { kind: "goods" }>[]): { court: Court; seize: string[] } {
  const lots = found?.length ? [...found] : contrabandAboard(g, w);
  const law = w.profile.law;
  const tons = lots.reduce((s, l) => s + l.tons, 0);
  const banDM = Math.max(...lots.map((l) => law - (banOf(goodOf(l.d66), law) ?? 0)));
  const crew = readCrew(g.ship.crewSeed) ?? [];
  const adv = bestAt(crew, "Advocate", ["EDU"]);
  const effect = adv.m && skillOf(adv.m, "Advocate") >= 0 ? Math.max(0, d.roll(2) + adv.dm - 8) : 0;
  const roll = d.roll(2), total = roll + banDM - effect;
  const lenient = readSettings().lenientSentences;
  return {
    seize: [...new Set(lots.map((l) => `${l.d66}|${stowedOf(l)}`))],
    court: {
      id: `${w.at}|${g.date}|${g.hour.toFixed(3)}`, at: w.at, where: w.name, what: whatOf(lots), tons, how,
      roll: `2D ${roll} + ${banDM} (Law Level ${law}${banDM !== law ? `, less the ban's ${law - banDM}` : ""})${effect ? ` − ${effect} (${adv.m!.name}'s Advocate)` : ""} = ${total}${lenient ? "; the lenient setting caps it at a fine or exile" : ""}`,
      options: sentences(total, tons, d, lenient),
    },
  };
}

/**
 * Arrested by a patrol for attacking a ship (combat/game.ts; house rule until the law has its own rules): the
 * book's sentence table (CRB p257) on 2D + half the Law Level + 1 if we fired, + 3 if we hit, less an Advocate
 * check's Effect. Nothing is seized; the lenient setting stops at a fine or exile.
 */
export function piracyCourt(g: GameState, law: { at: string; where: string; level: number }, what: string, violence: number,
  how = "Arrested by the system patrol", proven = true, marque = false): Court {
  const d = dice(law.at, g.date, g.hour.toFixed(3), "piracy");
  const crew = readCrew(g.ship.crewSeed) ?? [];
  const adv = bestAt(crew, "Advocate", ["EDU"]);
  const effect = adv.m && skillOf(adv.m, "Advocate") >= 0 ? Math.max(0, d.roll(2) + adv.dm - 8) : 0;
  // Arrested on a Warning, not caught in the act: "known but not yet proven" (Drinaxian Companion p77), DM-4.
  // Raiders under a letter of marque, tried as combatants rather than pirates (marque.ts): DM-2 (not in the Imperium's courts).
  const raider = marque ? 2 : 0;
  const half = Math.floor(law.level / 2), roll = d.roll(2), doubt = proven ? 0 : 4, total = roll + half + violence - effect - doubt - raider;
  const lenient = readSettings().lenientSentences;
  return {
    id: `${law.at}|${g.date}|${g.hour.toFixed(3)}|piracy`, at: law.at, where: law.where, what, tons: 0, how,
    roll: `2D ${roll} + ${half} (half the Law Level ${law.level})${violence ? ` + ${violence} (${violence >= 3 ? "shots that hit" : "shots fired"})` : ""}${doubt ? ` − ${doubt} (not proven)` : ""}${raider ? ` − ${raider} (a letter of marque)` : ""}${effect ? ` − ${effect} (${adv.m!.name}'s Advocate)` : ""} = ${total}${lenient ? "; the lenient setting caps it at a fine or exile" : ""}`,
    options: sentences(total, 1, d, lenient),
  };
}

/** Caught: the contraband seized, and the case waiting on the captain. */
function arrest(g: GameState, c: { court: Court; seize: string[] }, line: string, date = g.date): GameState {
  const seize = new Set(c.seize);
  return { ...g, ship: { ...g.ship, court: c.court, hold: g.ship.hold.filter((l) => !(l.kind === "goods" && seize.has(`${l.d66}|${stowedOf(l)}`))),
    log: logged(g, line, date) } };
}

/** The chance (0 to 1) the police check a ship on its first approach: 2D at or under the Law Level. */
export function checkChance(g: GameState, w: World): number {
  const suspicious = ((g.ship.quirks ?? []).includes("blacklisted") ? 1 : 0) + advisoryDM(g, w);
  return 1 - chance2D(-suspicious, w.profile.law + 1);
}

/** The chance (0 to 1) a search finds contraband aboard. */
/** The chance (0 to 1) a search finds contraband stowed in a place (the hold, a concealed or a fuel tank compartment). */
export function searchChance(g: GameState, w: World, dm = 0, where: Stowed = "hold"): number {
  return chance2D(dm + advisoryDM(g, w) + STOWED_DM[where], SEARCH.target);
}

/**
 * The law on arriving at a starport, rolled on setting off for it (like traffic
 * control): the police check on a first approach, a search if that goes badly
 * or customs come aboard, and the court if contraband is found.
 */
export function arrivalLaw(g: GameState, u: Universe, crew: readonly CrewMember[], customs: boolean): NonNullable<import("../travel").Trip["law"]> | undefined {
  const w = u.byHex.get(g.at);
  if (!w) return undefined;
  const law = w.profile.law;
  const d = dice(g.at, g.date, g.hour.toFixed(3), "law");
  const log: string[] = [];
  // An arrangement with this port's police: no arrest on the watch lists, no check, no search.
  if (arrangedAt(g, w)) {
    const why = [warningOf(g, w) ? "the Warning on the watch lists" : "", contrabandAboard(g, w).length ? "what's in the hold" : ""].filter(Boolean).join(" and ");
    return { log: [`${w.name}'s port police waved us through as arranged${why ? ` (never mind ${why})` : ""}.`] };
  }
  // Named on the watch lists (law.ts, the Drinaxian Companion p77): arrest on arrival, unless an Average (8+)
  // Deception or Diplomat check at DM-6 talks the crew past it. Backwater ports (D, E, X) seldom read the lists.
  const warned = warningOf(g, w), cls = starportOf(w.uwp, w.seed).cls;
  if (warned && (cls === "A" || cls === "B" || cls === "C" || (cls === "D" && d.roll(2) >= 8))) {
    const dc = bestAt(crew, "Deception", ["INT", "SOC"]), dp = bestAt(crew, "Diplomat", ["SOC", "EDU"]);
    const t = dc.dm >= dp.dm ? { ...dc, skill: "Deception" } : { ...dp, skill: "Diplomat" };
    const roll = d.roll(2) + t.dm - 6;
    if (roll >= 8) log.push(`${w.name} has us on its watch list (a Warning, for ${warned.why}); ${t.m?.name ?? "the captain"}'s ${t.skill} talked our way past it (${roll}).`);
    else {
      const court = piracyCourt(g, { at: w.at, where: w.name, level: law }, `piracy: ${warned.why}`, warned.violence >= 4 ? 3 : warned.violence >= 0 ? 1 : 0, "Arrested by the port police on arrival", false,
        !!warned.marque && authorityOf(w).id !== "Im");
      log.push(`${w.name} has us on its watch list (a Warning, for ${warned.why}): the port police arrested the crew on arrival (${t.m?.name ?? "the captain"}'s ${t.skill}, ${roll} at DM−6). The case goes before ${w.name}'s court.`);
      return { log, court };
    }
  }
  let searched = customs;
  if (g.ship.lawSeen !== g.at && law > 0 && d.roll(2) - ((g.ship.quirks ?? []).includes("blacklisted") ? 1 : 0) - advisoryDM(g, w) <= law) {
    const a = bestAt(crew, "Admin", ["EDU"]), s = bestAt(crew, "Streetwise", ["INT"]);
    const t = a.dm >= s.dm ? { ...a, skill: "Admin" } : { ...s, skill: "Streetwise" };
    // An Advisory: explaining ourselves is harder (DM-1 to -4).
    if (d.roll(2) + t.dm - advisoryDM(g, w) >= 8) log.push(`${w.name}'s police checked the ship on approach; ${t.m?.name ?? "the captain"}'s ${t.skill} satisfied them.`);
    else { log.push(`${w.name}'s police checked the ship on approach and weren't satisfied: they searched it.`); searched = true; }
  }
  if (!searched) return log.length ? { log } : undefined;
  const hours = customs ? 0 : d.roll(1) + 1;
  const who = customs ? "Customs" : "The police";
  const r = search(g, w, 0, d);
  if (!r.found) {
    if (contrabandAboard(g, w).length || !customs) log.push(`${who} searched the ship and ${r.text}.`);
    return { log, ...(hours ? { searchHours: hours } : {}) };
  }
  const c = courtCase(g, w, `${who} searched the ship on arrival at ${w.name}`, d, r.lots);
  log.push(`${who} searched the ship and found ${c.court.what}: seized, and the case goes before ${w.name}'s court.${missedText(g, w, r.lots)}`);
  return { log, court: c.court, seize: c.seize, ...(hours ? { searchHours: hours } : {}) };
}

/** What a search that found something missed, stowed out of sight: " They missed the 4 t of ... in the hidden compartments." */
function missedText(g: GameState, w: World, found: readonly Lot[]): string {
  const missed = contrabandAboard(g, w).filter((l) => !found.includes(l));
  return missed.length ? ` They missed the ${whatOf(missed)} in the hidden compartments.` : "";
}

/** Leaving port with an informer's fixer behind: the port police search the ship first (DM+2). Null if nobody informed. */
export function departureLaw(g: GameState, u: Universe): GameState | null {
  const c = g.ship.blackMarket, w = u.byHex.get(g.at);
  if (!c?.informer || c.at !== g.at || !w) return null;
  const d = dice(g.at, g.date, g.hour.toFixed(3), "informer");
  const r = search(g, w, SEARCH.informer, d);
  const g2: GameState = { ...g, ship: { ...g.ship, blackMarket: undefined } };
  if (!r.found) return { ...g2, ship: { ...g2.ship, log: logged(g, `The port police searched the ship as we made ready to leave: someone tipped them off. They ${r.text}.`) } };
  const cc = courtCase(g, w, "Tipped off by our fixer, the port police searched the ship as it made ready to leave", d, r.lots);
  return arrest(g2, cc, `The port police, tipped off by our fixer, searched the ship as we made ready to leave and found ${cc.court.what}: seized, and the case goes before ${w.name}'s court.${missedText(g, w, r.lots)}`);
}

/** Police met in space: a ship carrying contraband is boarded on 2D at or under the Law Level, and searched. Null if not. */
export function policeBoard(g: GameState, w: World, d: Dice, date: string): GameState | null {
  if (!contrabandAboard(g, w).length || d.roll(2) > w.profile.law) return null;
  const r = search(g, w, 0, d);
  if (!r.found) return { ...g, ship: { ...g.ship, log: logged(g, `A police vessel boarded and searched us. They ${r.text}.`, date) } };
  const cc = courtCase(g, w, "A police vessel boarded and searched the ship", d, r.lots);
  return arrest(g, cc, `A police vessel boarded and searched us, and found ${cc.court.what}: seized, and the case goes before ${w.name}'s court.${missedText(g, w, r.lots)}`, date);
}

/** A sentence, for the court's card and the log. */
export function sentenceText(s: Sentence, where: string): string {
  switch (s.k) {
    case "dismissed": return "Case dismissed";
    case "fine": return `A fine of Cr${s.cr.toLocaleString()}`;
    case "exile": return `Exile from ${where}, never to return`;
    case "prison": return `${s.months} month${s.months === 1 ? "" : "s"} in prison, the ship impounded`;
    case "years": return `${s.years} year${s.years === 1 ? "" : "s"} in prison: the end of the ship's story`;
    case "life": return "Life imprisonment: the end of the ship's story";
    case "death": return "Death: the end of the ship's story";
  }
}

/** Serve the sentence chosen (or the only one). */
export function serve(g: GameState, choice: number): GameState {
  const c = g.ship.court, s = c?.options[choice];
  if (!c || !s) return g;
  const ship = { ...g.ship, court: undefined };
  const base: GameState = { ...g, ship };
  const line = (text: string) => logged(g, text);
  switch (s.k) {
    case "dismissed":
      return { ...base, ship: { ...ship, log: line(`${c.where}'s court dismissed the case against us. What was seized stays seized.`) } };
    case "fine":
      return { ...base, ship: { ...ship, credits: ship.credits - s.cr, log: line(`${c.where}'s court fined us Cr${s.cr.toLocaleString()} for smuggling.`) } };
    case "exile": {
      const here = g.at === c.at && (g.ship.loc.mode === "docked" || (g.ship.loc.mode === "landed" && !g.ship.loc.site)) && !g.ship.trip;
      return { ...base, ship: { ...ship, exiled: [...new Set([...(ship.exiled ?? []), c.at])], ...(here ? { loc: { mode: "orbit", body: "main" } } : {}),
        log: line(`${c.where}'s court exiled us for smuggling: ${here ? "escorted off-world, and " : ""}never to return.`) } };
    }
    case "prison": {
      const days = s.months * 30;
      const jailed = addTask({ ...base, ship: { ...ship, log: line(`${c.where}'s court sentenced the crew to ${s.months} month${s.months === 1 ? "" : "s"} in prison for smuggling; the ship is impounded.`) } },
        { label: `In prison at ${c.where}`, hours: days * 24, log: `${addDays(g.date, days)} Released from prison at ${c.where}, the ship with us.` });
      const t = jailed.ship.busy!.tasks.at(-1)!;
      return fastForwardTo(jailed, t.startH + t.hours);
    }
    default:
      return { ...base, ship: { ...ship, ended: { date: g.date, where: c.where, why: sentenceText(s, c.where).replace(/: the end.*$/, "") },
        log: line(`${c.where}'s court: ${sentenceText(s, c.where).replace(/: the end.*$/, "").toLowerCase()} for smuggling. The ship's story ends here.`) } };
  }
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
export function briber(crew: readonly CrewMember[]): { name: string; dm: number; text: string } {
  const p = handFor(crew, "Persuade", ["INT", "SOC"]);
  return p ? { name: p.name, dm: p.dm, text: p.text } : { name: "Nobody", dm: -3, text: "nobody aboard (−3)" };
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
  return f ? { name: f.name, dm: f.dm, cut: FIXER.cut, skill: "Streetwise" } : { ...briber(crew), cut: 0, skill: "Persuade" };
}

/** The Law Level's DM on a bribe: the stricter the world, the warier its officials. */
export const bribeLawDM = (w: World) => -Math.floor(w.profile.law / 3);

/** What there is to doctor on this world's authority's lists, and what it costs: an Advisory, Cr5,000 a point of its DM; a Warning, Cr50,000 and Cr10,000 for each step of violence in it; more the stricter the world. */
export function doctorable(g: GameState, w: World): { what: "warning" | "advisory"; label: string; cost: number; dm: number }[] {
  const law = lawNow(g, authorityOf(w)), scale = 1 + w.profile.law / 5, out: { what: "warning" | "advisory"; label: string; cost: number; dm: number }[] = [];
  if (law.warning) out.push({ what: "warning", label: `the Warning, for ${law.warning.why}`, cost: Math.round((50_000 + 10_000 * Math.max(0, law.warning.violence)) * scale), dm: bribeLawDM(w) - 2 });
  if (law.advisory) out.push({ what: "advisory", label: `the Advisory (DM+${law.advisory.dm})`, cost: Math.round(5_000 * law.advisory.dm * scale), dm: bribeLawDM(w) });
  return out;
}

/** Reported for trying to bribe an official: a ship of our description on the lists, one point more for 1D months. */
function reported(g: GameState, w: World, months: number): GameState {
  const auth = authorityOf(w), law = lawNow(g, auth), dm = Math.min(4, (law.advisory?.dm ?? 0) + 1), until = addDays(g.date, months * 28);
  return withLaw(g, auth, { ...law, advisory: { dm, until: law.advisory && dayNo(law.advisory.until) > dayNo(until) ? law.advisory.until : until } });
}

/**
 * Have an official doctor the watch lists (house rule): the entry is deleted at the source, so every port of this
 * world's authority stops seeing it; its hunters and its Piracy Response Indicator are as they were. 1D days.
 */
export function doctorLists(g: GameState, w: World, crew: readonly CrewMember[], what: "warning" | "advisory", viaFixer = false): GameState {
  if (!dealing(g, w)) throw new Error("Find the black market first: it knows who can be bought.");
  const found = doctorable(g, w).find((e) => e.what === what);
  if (!found) throw new Error("There is nothing of that on the lists here.");
  const b = talker(g, w, crew, viaFixer), entry = { ...found, cost: Math.round(found.cost * (1 + b.cut)) };
  if (entry.cost > g.ship.credits) throw new Error(`That costs Cr${entry.cost.toLocaleString()}; the account has Cr${g.ship.credits.toLocaleString()}.`);
  const d = dice(w.at, g.date, g.hour.toFixed(3), "doctor", what);
  const roll = d.roll(2), total = roll + b.dm + entry.dm, effect = total - 8, days = d.roll(1), end = addDays(g.date, days);
  const auth = authorityOf(w), law = lawNow(g, auth);
  let next: GameState, line: string;
  if (effect >= 0) {
    const { [what]: _gone, ...kept } = law;
    void _gone;
    next = withLaw({ ...g, ship: { ...g.ship, credits: g.ship.credits - entry.cost } }, auth, kept);
    line = `${end} For Cr${entry.cost.toLocaleString()}, an official at ${w.name} saw to it that ${entry.label} went missing from ${auth.name}'s watch lists (${b.name}'s ${b.skill}, ${total}).`;
  } else if (effect <= -6) {
    const months = d.roll(1);
    next = reported({ ...g, ship: { ...g.ship, credits: g.ship.credits - entry.cost } }, w, months);
    line = `${end} The official at ${w.name} took Cr${entry.cost.toLocaleString()} and reported us: a ship of our description is on ${auth.name}'s watch lists for trying to bribe an officer (${b.name}'s ${b.skill}, ${total}).`;
  } else {
    next = g;
    line = `${end} The official at ${w.name} wouldn't touch the watch lists, and kept clear of us (${b.name}'s ${b.skill}, ${total}, needed 8).`;
  }
  return addTask(next, { label: DOCTORING, hours: days * 24, log: line });
}

/** What an arrangement with this port's police costs: Cr6,000 a Law Level, for three months. */
export const policeCost = (w: World) => 6_000 * w.profile.law;
const ARRANGED_DAYS = 3 * 28;

/** Whether the ship has an arrangement with this world's port police now. */
export function arrangedAt(g: GameState, w: World): string | null {
  const until = g.ship.arranged?.[w.at];
  return until && dayNo(until) >= dayNo(g.date) ? until : null;
}
const dayNo = (date: string) => { const m = /^(\d+)-(\d+)$/.exec(date); return m ? Number(m[2]) * 365 + Number(m[1]) : 0; };

/**
 * An arrangement with the port police (house rule): for three months, arriving at this starport, the ship is waved
 * through: no arrest on the watch lists, no check on approach, no search. 1D hours to set up.
 */
export function arrangePolice(g: GameState, w: World, crew: readonly CrewMember[], viaFixer = false): GameState {
  if (!dealing(g, w)) throw new Error("Find the black market first: it knows who can be bought.");
  const b = talker(g, w, crew, viaFixer), cost = Math.round(policeCost(w) * (1 + b.cut));
  if (cost > g.ship.credits) throw new Error(`That costs Cr${cost.toLocaleString()}; the account has Cr${g.ship.credits.toLocaleString()}.`);
  const d = dice(w.at, g.date, g.hour.toFixed(3), "police");
  const roll = d.roll(2), total = roll + b.dm + bribeLawDM(w), effect = total - 8;
  const auth = authorityOf(w);
  let next: GameState, line: string;
  if (effect >= 0) {
    const until = addDays(g.date, ARRANGED_DAYS);
    next = { ...g, ship: { ...g.ship, credits: g.ship.credits - cost, arranged: { ...(g.ship.arranged ?? {}), [w.at]: until } } };
    line = `${g.date} For Cr${cost.toLocaleString()}, ${w.name}'s port police will wave us through until ${until}: no checks, no searches, whatever the lists say (${b.name}'s ${b.skill}, ${total}).`;
  } else if (effect <= -6) {
    next = reported({ ...g, ship: { ...g.ship, credits: g.ship.credits - cost } }, w, d.roll(1));
    line = `${g.date} The police officer at ${w.name} took Cr${cost.toLocaleString()} and reported us: a ship of our description is on ${auth.name}'s watch lists for trying to bribe the police (${b.name}'s ${b.skill}, ${total}).`;
  } else {
    next = g;
    line = `${g.date} ${w.name}'s port police wouldn't be bought (${b.name}'s ${b.skill}, ${total}, needed 8).`;
  }
  return addTask(next, { label: ARRANGING, hours: spanD(1), log: line });
}
