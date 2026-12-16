/**
 * Comms: the market, freight and passengers, contacts and missions, and the shipyard's ships.
 */
import { shipyardAt, tradeIn, noTradeIn, secondLoan, holdWontFit, QUIRKS, newListing, designText, paymentFor, cannotBuild, fileListing, buyShip, type Listing } from "../shared/shipyard";
import { inspectionBlock, laidUp, addDays, loanParked, writeGame, type GameState } from "../shared/game";
import { dayOf, type World } from "../shared/universe";
import { fixerBriber, briber, blackProspectAt, compartmentsOf, isContraband, blackProspects, contrabandAboard, blackSaleValue, hasBlackMarket, contactAt, streetwise, fixerAt, searchChance, checkChance, finding, FIXER, streetwiseOf, searchParty, portSupplierDM, supplierTries, supplierDM, dealing, blackDealer, blackMarketOf, blackPurchasePct, DOCTORING, ARRANGING, doctorable, arrangedAt, policeCost, bribeLawDM, stow, lookForSupplier, doctorLists, arrangePolice, hireFixer, buyBlack, sellBlack } from "../shared/trade/contraband";
import { S } from "./session";
import { hereOf } from "../shared/whereabouts";
import { periodOf, atMarket, canTrade, portAt, dealerAt, crewBroker, localBroker, cargoTons, crewDealerAt, glutDM, laneDM, goodGuide, LANES, prospectAt, marketOf, tipDM, purchasePct, expectedSpoil, prospects, PERISHABLE, resaleBlock, saleValue, sellAllValue, spoiledPct, inSpace, dumpCost, TIP_DM, routesFrom, FREIGHT_DAYS, boardingBlock, dump, buy, sell, sellAll, board, loadFreight, setLocalBroker, type Prospect, type Route } from "../shared/trade/market";
import { atCorsairBase, baseRumourDisproved } from "../shared/corsair";
import { dockedBase, basesAt, baseWorkDM, stationHere } from "../shared/bases";
import { SHIP, shipOf, writeShipChoice } from "../shared/ship";
import { banOf, CODE_NAMES, GOODS, type Good } from "../shared/trade/tables";
import { esc, tonsSlider, buyLabel, perTonFor, body, errText, updateBuyLabel, sidePanel } from "./html";
import { astroTarget } from "./astrogation";
import { plotFuelledCourse, fuelPlanFor, routeStopsOf } from "../shared/route";
import { V, type CommsPanel } from "./view";
import { nexusBulkDM, NEXUS_BULK_TONS, portFeature, portEvent } from "../shared/ports";
import { patronOf, workHand, workTries, workDM, WORK_TARGET, navalStanding, patronsNow, cannotTake, CONTACT_DAYS, takeJob, declineJob, navalPatronAt, corsairPatronAt, patronAt, rumourAt, type Patron } from "../shared/patrons";
import { berthsOf, LUGGAGE_TONS, stewardsOf, PASSAGES, PASSAGE_NAME, reviveChance, type Passage } from "../shared/trade/passengers";
import { ASKING, askRound } from "../shared/askround";
import { moraleDM } from "../shared/payroll";
import { chance as chance2D, untrainedText, skillOf } from "../shared/skills";
import { regularsHere, callBlock, spentThisMonth, regularDM, regularPay, reportOutlook, reportMission, callOn, takeHerCrew, takeHerCargo, crewHer } from "../shared/missionplay";
import { baseMark, missionViews } from "./missionview";
import { portSecurityOf, portLawOf, authorityOf, possessive } from "../shared/law";
import { herKm, interceptHer, stopBeside } from "../shared/pursuit";
import { contractsRefused, mortgageState } from "../shared/mortgage";
import { paxRepText, paxRepDM, answerComplaint } from "../shared/trade/paxevents";
import { daysLaidUp, reclaimTerms, parkedSale, noSale, BERTH_DAYS, LAY_UP_DAYS, deliveryTerms, secondShipTerms, laidUpShip, orderDelivery, reclaimShip, sellParked, buySecondShip } from "../shared/fleet";
import { starportOf } from "../shared/starport";
import { shipView } from "./shipview";
import { complaintHolds } from "../shared/course";
import { show, showMessage, current, switchTo, content } from "./shell";
import { applyForMarque, prizeCrewFrom } from "../shared/marque";
import { marqueAsk } from "./lawview";
import { atStation } from "./atstation";
import { portLines } from "./fuelview";
import { logLine } from "./logicons";
import { crewBack } from "../shared/tick";
import { writeCrew } from "../shared/crew";

/** Faults as a yard lists them. */
const FAULT_LABEL: Record<string, string> = { mdrive: "manoeuvre drive", jdrive: "jump drive", power: "power plant", weapon: "a weapon" };

/** The ship picked at the shipyard ("used:2", "new:5", "file"), kept while the page is redrawn. */
let yardPick: string | null = null;

/** A design brought to the shipyard in a .ship file, to be built new. */
let yardFile: Listing | null = null;

/** At a class A yard: buy a ship and keep the one flown, laid up there (fleet.ts), rather than trade her in. */
let yardKeep = false;

/** The crewing picked for the ship to buy: true Military, false Commercial, null as her design says (reset with another pick). */
let yardCrew: boolean | null = null;

/**
 * The view on the Market, Freight and mail and Passengers tabs, one choice for all three: Local (everywhere
 * within two jumps) or Route (the stops on the way to the route's end). Until the player picks one for the route
 * plotted, it is Route on a course of more than one jump, and on the last jump of one; Local otherwise, with no
 * jump ahead or on a course of one jump from the start. A new course goes back to that.
 */
let routeView: { view: "local" | "route"; route: string } | null = null;

/** The route Comms shows now (where the ship is, and where the course goes), for the choice made on it. */
let routeShown = "";

/** Asking round for work and rumours (patrons.ts): the task's label. */

/** Who talks to officials on Comms' Contacts tab: the crew's best, or the hired fixer when the captain picks them. */
let bribeVia: "crew" | "fixer" = "crew";

/** Whether the fixer does the talking: picked, hired here, and better than the crew's best (only then are they offered). */
const fixerChosen = (g: GameState, w: World) => { const f = fixerBriber(g, w); return bribeVia === "fixer" && !!f && f.dm > briber(S.crew).dm; };

/** The goods guides left open on the trade page ("table heading|d66"). */
const openGuides = new Set<string>();

/** The market's order at the world and period it was first seen. */
let marketOrder: { key: string; d66s: number[] } = { key: "", d66s: [] };

export function comms(): () => void {
  const g = S.game!, u = S.universe!, here = hereOf(u, g);
  const period = periodOf(g.date);
  // Landed at a corsair base (corsair.ts): a little trade, its black market at once, a few passengers; no freight.
  const atBase = atCorsairBase(g);
  const trading = (atMarket(g) && canTrade(here)) || atBase;
  // Docked at a naval or scout base (bases.ts): asking round there, no market and no black market.
  const station = dockedBase(g), stationName = station ? basesAt(here).find((x) => x.kind === station)?.title ?? "base" : "";
  // This starport (the highport is its planet's): its own brokers, prices and local broker (market.ts portAt).
  const port = portAt(u, g, here);
  const dealer = dealerAt(g, here, S.crew, port);
  const ours = crewBroker(S.crew);
  const local = localBroker(here, period, port);
  const hired = !!g.ship.market?.[`${port}|${period}|broker`];
  const used = cargoTons(g);
  const free = Math.floor(SHIP.cargoCapacity - used + 1e-9);
  const cr = (n: number) => `Cr${Math.round(n).toLocaleString()}`;
  const jumpsText = (p: Prospect) => `${p.jumps} jump${p.jumps === 1 ? "" : "s"}`;
  /** "+Cr9,000", "−Cr2,000" */
  const money = (n: number) => `${n < 0 ? "−" : "+"}${cr(Math.abs(n))}`;
  // The broker at each destination: the crew's, with the ship's quirks there and the crew's morale (a local broker there is a gamble).
  const dealerFor = (w: World) => crewDealerAt(g, w, S.crew);
  // Where a good should sell, a market our sales have glutted counted against it (market.ts glutDM).
  const sellerFor = (d66: number) => (w: World) => { const d = dealerFor(w), dm = glutDM(g, w.at, d66); return dm ? { ...d, dm: d.dm - dm } : d; };
  // Trade lanes here (house rule, market.ts laneDM): a DM to both price rolls.
  const laneHere = laneDM(u, here);
  const laneNote = (l: typeof laneHere) => l.buy ? `${l.buy > 0 ? "+" : "−"}${Math.abs(l.buy)} on the purchase roll, ${l.sell > 0 ? "+" : "−"}${Math.abs(l.sell)} on the sale roll` : "no DM to prices";
  // A mark by a world where the good is against the law: sold there only on the black market, and a search would find it.
  const illegalAt = (good: Good | undefined, w: World) => {
    const ban = good ? banOf(good, w.profile.law) : null;
    if (ban === null) return "";
    const why = good!.illegal ? `${esc(good!.name)} is illegal everywhere` : `${esc(good!.name)} is banned at Law Level ${ban} and over; ${esc(w.name)}'s is ${w.profile.law}`;
    return ` <span class="illegal" title="Illegal at ${esc(w.name)}: ${why}. The price is the black market's, if the crew find a supplier there (or a fixer, for 20%), and a search there would find it.">🚫</span>`;
  };
  /** "Jewell (1 jump): expected profit about +Cr9,000/t, could be −Cr2,000 to +Cr15,000" and the next best, quietly. */
  const hint = (list: Prospect[], good?: Good) => {
    if (!list.length) return `<span class="m">no profit expected within reach</span>`;
    const p = list[0]!;
    const lane = p.lane ? `Trade lanes there: ${p.lane.label}, ${p.lane.sell ? `${p.lane.sell > 0 ? "+" : "−"}${Math.abs(p.lane.sell)} on the sale roll` : "no DM"}. ` : "";
    return `<span class="best" title="${esc(lane)}Expected sale ${cr(p.price)}/t, the average of the 3D roll there; half the time the offer falls in the range shown (the 25th to 75th percentile of the roll).">
        <b>${esc(p.world.name)}</b>${illegalAt(good, p.world)} (${jumpsText(p)}): expected profit about <span class="gain">${money(p.profit)}/t</span>,
        could be ${money(p.low)} to ${money(p.high)}
        <span class="${p.chance < 0.6 ? "soon" : "m"}" title="The price there is a 3D roll: this is how often it covers what was paid">${Math.round(p.chance * 100)}% chance of a profit</span></span>`
      + (list.length > 1 ? `<span class="more">${list.slice(1).map((q) => `${esc(q.world.name)}${illegalAt(good, q.world)} (${jumpsText(q)}) about ${money(q.profit)}/t`).join(" · ")}</span>` : "");
  };

  // Each good's guide: an ⓘ by its name opens where it is best bought and sold, and why.
  const infoBtn = (good: Good) => `<button type="button" class="info" data-info="${good.d66}" title="Where to buy and sell ${esc(good.name)}, and why">i</button>`;
  const sign = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`);
  const guideHtml = (good: Good) => {
    const gd = goodGuide(u, here, good);
    const codes = (list: { code: string; dm: number }[]) => list.map((c) => `${CODE_NAMES[c.code as keyof typeof CODE_NAMES]} ${sign(c.dm)}`).join(", ") || "none";
    const where = (list: typeof gd.buyNear, none: string) => list.length
      ? `<ol>${list.map((e) => `<li><b>${esc(e.world.name)}</b> <span class="m">${e.world === here ? "here" : `${e.jumps} jump${e.jumps === 1 ? "" : "s"}`}</span> DM ${sign(e.dm)} <span class="m">${esc(e.why)}</span></li>`).join("")}</ol>`
      : `<p class="m">${none}</p>`;
    return `<div class="guide">
      <p>${esc(good.name)} come from ${esc(gd.produced)}.${good.illegal ? " Illegal in the Imperium: bought only on the black market, and sold there, or openly on a world of Law Level 0." : ""}</p>
      <div class="guide-cols">
        <div><h4>Cheapest to buy</h4>
          <p class="m">Purchase DMs: ${codes(gd.buyCodes)}</p>
          ${where(gd.buyNear, "Nowhere within two jumps that makes it has an edge.")}</div>
        <div><h4>Best to sell</h4>
          <p class="m">Sale DMs: ${codes(gd.sellCodes)}</p>
          ${where(gd.sellNear, "Nowhere within two jumps has an edge.")}</div>
      </div>
      <p class="note">Why: the price is a 3D roll on the price table, and each DM moves it a step: plus on the Purchase DMs makes the asking price lower, plus on the Sale DMs makes the offer higher. Only the largest of each list that a world's trade codes earn counts, and the other list counts against it: a world that wants a good won't sell it cheap, and one that makes it won't pay much for it. Your broker's skill adds to both. Trade lanes count too (a house rule): where busy lanes bring ${LANES.busy} or more ships a day, goods are plentiful and buyers well supplied, +1 to the purchase roll and −1 to the sale roll (+2 and −2 at ${LANES.veryBusy} or more); at the end of quiet lanes, under ${LANES.quiet} a day or none, −1 to the purchase roll and +1 to the sale roll. Not on the black market.</p>
    </div>`;
  };

  // A Tainted cargo bay (an older ship's quirk) spoils food, drink, live animals and medical goods.
  const tainted = (g.ship.quirks ?? []).includes("tainted");
  // The market: what the supplier has, what it asks, and where it would sell at a profit.
  let marketHtml = "";
  // The route: the course plotted (or being plotted) in Astrogation, else the system picked there; the
  // systems on the way to it, where the Route view looks for buyers.
  const plotNow = (g.ship.busy?.tasks ?? []).find((t) => t.plot)?.plot ?? g.ship.plot;
  const routeHex = plotNow ? plotNow.dest ?? plotNow.to : astroTarget;
  const routeDest = routeHex ? u.byHex.get(routeHex) ?? null : null;
  const routePath = routeDest && routeDest !== here ? plotFuelledCourse(u, here, routeDest, SHIP.jump, fuelPlanFor(g)) : null;
  const routeStops = (routePath ?? []).slice(1);
  /** What a good bought at `paid` should fetch at each starport on the route (`spoiled` of it lost), the profitable ones, best first. */
  const onRoute = (good: (typeof GOODS)[number], paid: number, spoiled: number): Prospect[] => routeStops
    .map((w, i) => ({ w, jumps: i + 1 }))
    .filter(({ w }) => canTrade(w))
    .map(({ w, jumps }): Prospect | null => {
      // Banned at a stop: only its black market buys it, at the black market's price (none, no sale).
      if (banOf(good, w.profile.law) !== null) return blackProspectAt(here, w, jumps, good, paid, ours);
      return prospectAt(u, here, w, jumps, good, paid, sellerFor(good.d66)(w), spoiled);
    })
    .filter((p): p is Prospect => !!p && p.profit > 0)
    .sort((a, b) => b.profit - a.profit || a.jumps - b.jumps);
  const routeKey = `${g.at}>${routeHex ?? ""}`;
  routeShown = routeKey;
  if (routeStops.length > 1) V.longCourseTo = routeHex ?? null;
  const routeMode = routeView?.route === routeKey ? routeView.view === "route"
    : routeStops.length > 1 || (routeStops.length === 1 && routeHex === V.longCourseTo);
  const modeBar = `<div class="modes"><button type="button" data-mode-view="local" class="${routeMode ? "" : "on"}">Local</button><button type="button" data-mode-view="route" class="${routeMode ? "on" : ""}">Route${routeDest && routeDest !== here ? ` to ${esc(routeDest.name)}` : ""}</button></div>`;
  // Freight and passengers: the destinations listed, Local (all within one jump) or Route (the next stop on the way).
  const onView = (list: Route[]) => list.map((r, k) => ({ r, k }))
    .filter(({ r }) => !routeMode || routeStops.includes(r.to))
    .sort((x, y) => routeMode ? routeStops.indexOf(x.r.to) - routeStops.indexOf(y.r.to) : 0);
  const aheadNote = (what: string, list: Route[]) => routeMode
    ? routePath
      ? `<p class="note">On the way to ${esc(routeDest!.name)}: ${routeStops.map((w) => esc(w.name)).join(" → ")}.${routeStops.some((w) => !list.some((r) => r.to === w)) ? ` ${what} go only one jump ahead: the stops further on come up as the ship gets there.` : ""}</p>`
      : `<p class="loss">${routeDest && routeDest !== here ? `No course to ${esc(routeDest.name)} that the fuel allows.` : "No route: plot a course, or pick a destination, in Astrogation."}</p>`
    : "";
  if (trading) {
    const offers = marketOf(here, period, g.ship.market, port).map((o) => {
      const tip = tipDM(g, here, o.good.d66, "buy"), pct = purchasePct(u, here, period, o.good, dealer, port, tip);
      // What a ton costs in all: the asking price and any local broker's cut, as buy() charges it.
      const price = Math.round(o.good.base * pct / 100 * (1 + dealer.cut));
      // A trade nexus: a buy over 100 tons has DM+2 on the Purchase roll (ports.ts nexusBulkDM), its own price.
      const bulkDM = nexusBulkDM(here, NEXUS_BULK_TONS + 1, port);
      const bulk = bulkDM ? Math.round(o.good.base * purchasePct(u, here, period, o.good, dealer, port, tip + bulkDM) / 100 * (1 + dealer.cut)) : undefined;
      // Local: the best buyers within two jumps; Route: the best on the way to the route's end. A tainted bay's spoilage is expected, not yet rolled.
      const spoil = expectedSpoil(g, o.good);
      const best = routeMode ? onRoute(o.good, price, spoil) : prospects(u, here, o.good, price, sellerFor(o.good.d66), spoil);
      // What the ship could take: what the supplier has, the hold has room for and the account can pay for.
      // Over 100 tons at a nexus, what the account can pay for at the bulk price.
      const can0 = Math.max(0, Math.min(o.tons, free, Math.floor(g.ship.credits / price)));
      const canBulk = bulk ? Math.max(0, Math.min(o.tons, free, Math.floor(g.ship.credits / bulk))) : 0;
      const can = canBulk > NEXUS_BULK_TONS ? canBulk : can0;
      return { ...o, pct, price, bulk, best, can };
    }).sort((x, y) => (y.best[0]?.profit ?? -1) * Math.max(y.can, 0.01) - (x.best[0]?.profit ?? -1) * Math.max(x.can, 0.01));
    // The order is set when the market is first seen this period (each view its own), so buying does not reshuffle it.
    const orderKey = `${here.at}|${period}|${routeMode ? `route|${routeHex}` : "local"}`;
    if (marketOrder.key !== orderKey) marketOrder = { key: orderKey, d66s: offers.map((o) => o.good.d66) };
    const rank = (d: number) => { const i = marketOrder.d66s.indexOf(d); return i < 0 ? 999 : i; };
    offers.sort((x, y) => rank(x.good.d66) - rank(y.good.d66));
    const routeNote = routeMode
      ? routePath
        ? `<p class="note">On the way to ${esc(routeDest!.name)}: ${routeStops.map((w) => esc(w.name)).join(" → ")}. Each good shows what it should fetch at the starports on the way, the best first.</p>`
        : `<p class="loss">${routeDest && routeDest !== here ? `No course to ${esc(routeDest.name)} that the fuel allows.` : "No route: plot a course, or pick a destination, in Astrogation."}</p>`
      : "";
    marketHtml = `
      <h3 class="top">Market at ${atBase ? "the corsair base" : esc(here.name)}</h3>
      ${atBase ? `<p class="note">The base's dealers have little: the world's goods, in small lots, and none of the extras a starport turns up.</p>` : ""}
      ${modeBar}${routeNote}
      <table class="trade"><tr><th>Goods</th><th class="num">Tons</th><th class="num">Asking / t</th><th>${routeMode ? "Expected to sell for, on the route" : "Expected to sell for, nearby"}</th><th></th></tr>
        ${offers.map((o) => `<tr class="${o.tons ? "" : "sold"}">
          <td>${esc(o.good.name)} ${infoBtn(o.good)}${tainted && PERISHABLE.has(o.good.d66) ? ` <span class="loss" title="The tainted cargo bay spoils it: 1D x 10% of its value lost by the time it is sold">⚠ spoils</span>` : ""}<span class="m">base ${cr(o.good.base)}</span></td>
          <td class="num">${o.tons || "sold out"}</td>
          <td class="num">${cr(o.price)}<span class="m">${o.pct}% of base</span>${o.bulk ? `<span class="m" title="A trade nexus: DM+2 on the Purchase roll for a buy over ${NEXUS_BULK_TONS} tons">over ${NEXUS_BULK_TONS} t: ${cr(o.bulk)}</span>` : ""}</td>
          <td>${hint(o.best, o.good)}</td>
          <td class="num">${tonsSlider("d66", o.good.d66, o.can, o.price, o.bulk)}
            <button type="button" class="small" data-buy="${o.good.d66}" ${o.can < 1 ? `disabled title="${!o.tons ? "Sold out" : free < 1 ? "The hold is full" : "Not enough credits for a ton"}"` : ""}>${buyLabel(o.can, perTonFor(o.can, o.price, o.bulk))}</button>
            ${o.can >= 1 && o.best[0] ? `<span class="m">${o.can} t: expected about ${money(o.best[0].profit * o.can)}, could be ${money(o.best[0].low * o.can)} to ${money(o.best[0].high * o.can)}</span>` : ""}</td></tr>`).join("")}
      </table>
      <p class="note">Trade lanes at ${esc(here.name)}: ${esc(laneHere.label)}, ${laneNote(laneHere)} (a house rule: busy lanes bring goods in and buyers well supplied; quiet ones leave a world short).</p>
      <details class="why how"><summary>How this works</summary><p class="note">Prices are ${esc(dealer.name)}'s, this period (${PERIOD_DAYS} days). "Expected" is the average of the price roll ${esc(ours.name)} would get at that world's starport, with that world's trade codes and lanes, after what a tainted bay would spoil, against what a ton costs here in all; the real offer is rolled when you get there, and swings a long way either side: half the time it falls in the range shown, and the chance says how often it covers the cost. The profit is before fuel, berthing and the time it takes. A poor offer can be waited out: prices change every period. Ordered by the expected profit with the hold space and credits you have.</p></details>`;
  } else {
    marketHtml = `<h3 class="top">Market</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to trade." : `${esc(here.name)} has no starport to trade at.`}</p>`;
  }

  // The hold: goods (with what they fetch here and nearby), freight and mail; goods stowed in hidden compartments too.
  const comp = compartmentsOf(g);
  // Customs or the port police aboard (game.ts underInspection): nothing sold, stowed or brought out until they're done.
  const inspected = inspectionBlock(g);
  const stowButtons = (l: Extract<typeof g.ship.hold[number], { kind: "goods" }>, i: number) => {
    if (inspected) return "";
    const out: string[] = [];
    const fuelShut = comp.fuelOpen ? "" : ` disabled title="Only with the tanks a quarter full or less"`;
    if (l.hidden) out.push(`<button type="button" class="small" data-stow="${i}:hold"${l.hidden === "fuel" ? fuelShut : ""}>Bring out</button>`);
    if (l.hidden !== "compartment" && comp.concealed) out.push(`<button type="button" class="small" data-stow="${i}:compartment" ${comp.inConcealed >= comp.concealed ? `disabled title="The concealed compartments are full"` : `title="Stow it in the concealed compartments: DM−4 to a search"`}>Conceal</button>`);
    if (l.hidden !== "fuel" && comp.fuel) out.push(`<button type="button" class="small" data-stow="${i}:fuel" ${!comp.fuelOpen ? fuelShut : comp.inFuel >= comp.fuel ? `disabled title="The fuel tank compartments are full"` : `title="Stow it in a fuel tank compartment: DM−6 to a search"`}>In the tanks</button>`);
    return out.join("");
  };
  const holdRows = g.ship.hold.map((l, i) => {
    if (l.kind === "goods") {
      const good = GOODS.find((x) => x.d66 === l.d66)!;
      const banned = isContraband(l, here);
      // Bought here: not for sale back here for a month (market.ts resaleBlock).
      const again = resaleBlock(g, here, l, port);
      // A patron's secret cargo (patrons.ts) is theirs: carried, hidden if need be, never sold.
      const v = trading && !banned && !again && !l.mission ? saleValue(g, u, here, S.crew, l) : null;
      const gain = v ? v.total - l.paid * v.tons : 0;
      // A buyer takes only so much (market.ts buyerAt): Sell for them, Sell all for buyer after buyer, each the more glutted.
      const all = v && v.left > 0 ? sellAllValue(g, u, here, S.crew, i) : null;
      // Where it should sell: Local, the best within two jumps; Route, the stops on the way (black markets for illegal goods).
      // Against what was paid for it, with what has spoiled in a tainted bay (already rolled for a lot aboard).
      const spoil = spoiledPct(g, l) / 100;
      const best = routeMode
        ? onRoute(good, l.paid, spoil)
        // Illegal goods: the black markets, and the open market at a world of Law Level 0 (tables.ts banOf).
        : good.illegal ? [...blackProspects(u, here, good, l.paid, ours), ...prospects(u, here, good, l.paid, sellerFor(good.d66), spoil)].sort((a, b) => b.profit - a.profit || a.jumps - b.jumps).slice(0, 4)
        : prospects(u, here, good, l.paid, sellerFor(good.d66), spoil);
      return `<tr><td>${esc(l.name)} ${infoBtn(good)}${banned ? ` <span class="loss" title="Banned at ${esc(here.name)}: a search ${l.hidden ? "might" : "would"} find it">contraband here</span>` : ""}${l.hidden ? ` <span class="gain">${l.hidden === "fuel" ? "in a fuel tank compartment" : "concealed"}</span>` : ""}<span class="m">${l.mission ? `a patron's cargo for ${esc(u.byHex.get(patronOf(g, l.mission)?.mission.to ?? "")?.name ?? "delivery")}, not ours to sell` : `from ${esc(u.byHex.get(l.from)?.name ?? l.from)}, ${l.bought}`}</span></td><td class="num">${l.tons}</td>
        <td class="num">${cr(l.paid)}</td>
        <td>${l.mission ? `<span class="m">Delivered for the job (Contacts).</span>` : ""}${banned && trading && !l.mission ? `<span class="m">Black market only here.</span>` : ""}${again && trading && !banned ? `<span class="m">${esc(again)}</span>` : ""}${v ? `Offered <b>${cr(v.perTon)}</b>/t here (${v.pct}%${v.spoiled ? `, ${v.spoiled}% spoiled` : ""}${v.glut ? `, glutted by our sales: DM−${v.glut}` : ""}): profit <span class="${gain >= 0 ? "gain" : "loss"}">${money(Math.round(gain / v.tons))}/t</span> <span class="mi">(${cr(v.total)} for ${all ? `the ${v.tons} t this buyer wants` : `the ${l.tons} t`}, ${gain >= 0 ? "+" : "−"}${cr(Math.abs(gain))} in all)</span>${all ? `<span class="m">All ${l.tons} t: ${cr(all.total)} from ${all.buyers} buyers, each DM−1 on the last, the last at ${all.lastPct}%.</span>` : ""}` : ""}${l.mission ? "" : hint(best, good)}</td>
        <td class="num">${v ? `<button type="button" class="small" data-sell="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ` title="Sell ${all ? `the ${v.tons} t this buyer wants` : `the ${l.tons} t`} for ${cr(v.total)}"`}>Sell${all ? ` (${v.tons} t)` : ""}</button>` : ""}${all ? `<button type="button" class="small" data-sellall="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ` title="Sell all ${l.tons} t, buyer after buyer: ${cr(all.total)} in all"`}>Sell all</button>` : ""}${inSpace(g) ? `<button type="button" class="small" data-dump="${i}" title="Jettison it: ${esc(dumpCost(l).text)}">Dump</button>` : ""}${stowButtons(l, i)}</td></tr>`;
    }
    const to = u.byHex.get(l.to)?.name ?? l.to;
    const job = l.kind === "freight" && l.mission ? patronOf(g, l.mission) : undefined;
    const what = l.kind === "mail" ? `Mail, ${l.containers} container${l.containers === 1 ? "" : "s"}` : job ? `${job.who}'s cargo${l.kind === "freight" && l.dangerous ? " (dangerous)" : ""}` : "Freight";
    const late = l.kind === "freight" && dayOf(g.date) > dayOf(l.due);
    return `<tr><td>${esc(what)}<span class="m">for ${esc(to)}</span></td><td class="num">${l.tons}</td><td class="num">${cr(job ? job.mission.pay : l.fee)}<span class="m">${job ? "the job's pay" : "on delivery"}</span></td>
      <td>${l.kind === "freight" ? `<span class="${late ? "loss" : ""}">Due ${l.due}${late ? (job ? ": late, the patron pays less (1D+4 tenths off)" : ": late, pays less") : ""}</span>` : "Flat fee, no deadline"}</td>
      <td class="num"><button type="button" class="small" data-dump="${i}" title="Jettison it: ${esc(dumpCost(l).text)}">Dump</button></td></tr>`;
  }).join("");
  // Passengers aboard, and the berths: staterooms (less the crew's) and low berths.
  const berths = berthsOf(g, S.crew);
  const pax = g.ship.passengers ?? [];
  const highLuggage = Math.round(pax.reduce((s, p) => s + p.count * LUGGAGE_TONS[p.passage], 0) * 10) / 10;
  const basicHeld = pax.reduce((s, p) => s + (p.inHold ?? 0), 0);
  const holdHtml = `
    <h3>Hold · ${used} of ${SHIP.cargoCapacity} t${(() => {
      const cb = contrabandAboard(g, here), open = cb.filter((l) => !l.hidden).reduce((s, l) => s + l.tons, 0), hid = cb.filter((l) => l.hidden).reduce((s, l) => s + l.tons, 0);
      return `${open ? ` <span class="loss">· ${open} t contraband here</span>` : ""}${hid ? ` <span class="gain">· ${hid} t of it stowed out of sight</span>` : ""}`;
    })()}</h3>
    ${inspected ? `<p class="loss">${esc(inspected)}: no goods sold, no freight, mail or passengers off, nothing stowed or brought out. The bridge HUD can fast-forward it.</p>` : ""}
    ${g.ship.hold.length ? `<table class="trade"><tr><th>Lot</th><th class="num">Tons</th><th class="num">Paid / t</th><th></th><th></th></tr>${holdRows}</table>` : `<p class="note">Empty.</p>`}
    ${comp.concealed || comp.fuel ? `<p class="m">Hidden compartments: ${[comp.concealed ? `concealed ${comp.inConcealed} of ${comp.concealed} t (DM−4 to a search)` : "", comp.fuel ? `fuel tank ${comp.inFuel} of ${comp.fuel} t (DM−6; reached only with the tanks a quarter full or less${comp.fuelOpen ? "" : ", shut now"})` : ""].filter(Boolean).join(" · ")}. What is stowed there takes no room in the hold.</p>` : ""}
    ${highLuggage || basicHeld ? `<p class="note">With ${[highLuggage ? `${highLuggage} t of passengers' luggage` : "", basicHeld ? `${basicHeld} basic passenger${basicHeld === 1 ? "" : "s"} bedded down in ${basicHeld * 2} t` : ""].filter(Boolean).join(" and ")}.</p>` : ""}`;

  // The black market (contraband.ts): find a supplier or hire a fixer, then buy and sell what is banned here.
  // Contacts (the user's layout, 2026-11-23): looking for a contact on top, the black market and the contraband
  // aboard below, and on the right the contacts made (and, to come, patrons with a rumour, a mission or a deal).
  // The contraband aboard, wherever the ship is: what the black market here offers for it once a contact is found.
  const contrabandHtml = (offered: boolean) => {
    const mine = g.ship.hold.map((l, i) => ({ l, i })).filter(({ l }) => l.kind === "goods" && isContraband(l, here));
    return `<h3>Contraband aboard</h3>${mine.length ? `<table class="trade"><tr><th>Lot</th><th class="num">Tons</th><th class="num">Paid / t</th><th>Offered here</th><th></th></tr>
      ${mine.map(({ l, i }) => { if (l.kind !== "goods") return "";
        const from = `<td>${esc(l.name)}<span class="m">from ${esc(u.byHex.get(l.from)?.name ?? l.from)}, ${l.bought}${l.hidden ? `, stowed ${l.hidden === "fuel" ? "in the fuel tanks" : "in a hidden compartment"}` : ""}</span></td><td class="num">${l.tons}</td><td class="num">${cr(l.paid)}</td>`;
        if (l.mission) return `<tr>${from}<td><span class="m">A patron's cargo: delivered for the job, not sold.</span></td><td></td></tr>`;
        if (!offered) return `<tr>${from}<td><span class="m">${trading ? "Find a contact to sell it." : "Banned here."}</span></td><td></td></tr>`;
        const v = blackSaleValue(g, here, S.crew, l, port), gain = v.total - l.paid * l.tons, again = resaleBlock(g, here, l, port);
        return `<tr>${from}
          <td>${again ? `<span class="m">${esc(again)}</span>` : `<b>${cr(v.perTon)}</b>/t (${v.pct}%): profit <span class="${gain >= 0 ? "gain" : "loss"}">${gain >= 0 ? "+" : "−"}${cr(Math.abs(Math.round(gain / l.tons)))}/t</span> <span class="mi">(${cr(v.total)} for the ${l.tons} t, ${gain >= 0 ? "+" : "−"}${cr(Math.abs(gain))} in all)</span>`}</td>
          <td class="num">${again ? "" : `<button type="button" class="small" data-bmsell="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ""}>Sell</button>`}</td></tr>`; }).join("")}</table>` : `<p class="note">None that is banned here.</p>`}`;
  };
  const howBlack = `<details class="why how"><summary>How this works</summary><p class="note">Core Rulebook pp242-245 and 256-257. Finding a supplier is an Average (8+) Streetwise check; a fixer is a local broker for illegal goods. The supplier has the illegal goods this world's trade codes make, and one more. A locally banned good sells at the higher of its Sale DM and the Law Level less the ban's level. Caught with contraband, it is seized and the court sentences: 2D + the Law Level (less a local ban's level), less an Advocate check's Effect. Searches finding it on 8+ is a house rule.</p></details>`;
  const blackHead = `<h3 class="top">Black market${atBase ? " at the corsair base" : trading ? ` at ${esc(here.name)}` : ""}</h3>`;
  // Asking round the startown for work and rumours (patrons.ts): Carouse or Streetwise, Average (8+), 1D hours.
  const askWhere = atBase ? "at the corsair base" : station ? `at ${esc(here.name)} ${esc(stationName)}` : trading ? `at ${esc(here.name)}` : "";
  const askHtml = (() => {
    if (!trading && !station) return `<p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to ask round for work and rumours." : `${esc(here.name)} has no starport: nobody to ask.`}</p>`;
    const hand = workHand(S.crew), tries = workTries(g, here), asking = (g.ship.busy?.tasks ?? []).some((t) => t.label === ASKING);
    const bdm = baseWorkDM(g, S.crew), unpaid = moraleDM(g), chanceNow = chance2D(workDM(g, here, S.crew) + bdm.dm + unpaid, WORK_TARGET);
    // What the last ask here found (the log's line for it).
    const last = (g.ship.log ?? []).find((l) => l.includes(`Asking round at ${here.name}`));
    // Regulars here (missionplay.ts): called on directly, no check.
    const regs = regularsHere(g, here.at, stationHere(g) ?? "port");
    const regsHtml = regs.length ? `<h3>Regulars</h3>${regs.map((r) => { const why = callBlock(g, r);
      // Nothing more from them this month (called on already, or nothing to give): the whole entry greys out (the user's).
      return `<p${spentThisMonth(g, r) ? ` class="spent"` : ""}><button type="button" class="small" data-callon="${esc(r.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Call on ${esc(r.who)}${baseMark(r.station)} · 1D hours</button>
        <span class="m">${esc(r.title)}: ${r.done} mission${r.done === 1 ? "" : "s"} done for them since ${r.since}. No check: work on 1D 4+${r.done > 1 ? ` (DM+${regularDM(r)} for the missions done)` : ""}${r.done >= 3 ? `, the better paid of two jobs, at ${regularPay(r.done)} times the pay` : ""}, else news on 1D 4+. Once a month.</span></p>`; }).join("")}` : "";
    return `${last ? `<p class="m">Last time: ${esc(last.replace(/^\S+ /, ""))}</p>` : ""}
      ${station === "naval" ? (() => {
        // Our standing with this Navy (patrons.ts navalStanding): the DMs on its table, Effect and an officer aside.
        const st = navalStanding(u, g, here, S.crew), total = st.reduce((t, x) => t + x.dm, 0);
        return `<p class="m">Naval Intelligence gives bigger jobs to ships it trusts. Our standing with them: ${st.length ? `${st.map((x) => `${esc(x.label)} ${x.dm > 0 ? "+" : "−"}${Math.abs(x.dm)}`).join(", ")}; DM${total < 0 ? "−" : "+"}${Math.abs(total)}` : "nothing yet, DM+0"} on 2D, more for a good Effect asking round or an officer we know (Help).</p>`;
      })() : station === "scout" ? `<p class="m">The news comes in through a scout base, and the Scout Service has survey contracts.</p>` : ""}
      <p><button type="button" class="act" id="ask-round" ${asking ? `disabled title="Already asking round"` : ""}>Ask round for work and rumours · 1D hours</button>
        <span class="m">${esc(hand.name)}, ${esc(hand.skill)} ${hand.dm >= 0 ? "+" : "−"}${Math.abs(hand.dm)}${tries ? `, −${tries} for the tries here this month` : ""}${bdm.dm ? `, +${bdm.dm} ${esc(bdm.why)}` : ""}${unpaid ? `, −${-unpaid} for the crew unpaid` : ""}: ${Math.round(chanceNow * 100)}% to hear something worth knowing; a good result (Effect 2+) turns up a patron with a job too.</span></p>
      ${regsHtml}`;
  })();
  const blackHtml: { top: string; bottom: string } = (() => {
    const head = `<h3 class="top">A black market contact${trading && !atBase ? ` at ${esc(here.name)}` : ""}</h3>`;
    if (station) return { top: `<p class="note">No black market at a ${esc(stationName.toLowerCase())}.</p>`,
      bottom: `${blackHead}<p class="note">None here.</p>${contrabandHtml(false)}${howBlack}` };
    if (!trading) return { top: `<h3 class="top">Looking for contacts</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to look for contacts." : `${esc(here.name)} has no starport.`}</p>`,
      bottom: `${blackHead}<p class="note">Only in port.</p>${contrabandHtml(false)}${howBlack}` };
    const law = here.profile.law;
    if (!atBase && !hasBlackMarket(here)) return { top: `${head}<p class="note">Law Level 0: nothing is enforced at ${esc(here.name)}, so there is no black market to find.</p>`,
      bottom: `${blackHead}<p class="note">None: nothing is banned here, so anything sells on the open market.</p>${contrabandHtml(false)}${howBlack}` };
    const c = contactAt(g, here), sw = streetwise(S.crew), fixer = fixerAt(here, period);
    const sec = portSecurityOf(here);
    const pct = (where: "hold" | "compartment" | "fuel") => `${Math.round(searchChance(g, here, sec.searchDM, where) * 100)}%`;
    const risk = `<p>Law Level <b>${law}</b>. Banned here: the illegal goods (throughout the Imperium)${law >= 3 ? ", and Advanced Weapons (military weapons, banned from Law Level 3)" : ""}.
      The starport keeps its own law, Law Level ${portLawOf(here)}, with ${esc(sec.name)}${sec.force ? `: its police check ${Math.round(checkChance(g, here) * 100)}% of ships on their first approach; a search finds contraband in the hold ${pct("hold")} of the time${comp.concealed ? `, in the concealed compartments ${pct("compartment")}` : ""}${comp.fuel ? `, in the fuel tank compartments ${pct("fuel")}` : ""}` : ": nobody checks or searches ships there"}.</p>`;
    let contact: string;
    if (atBase) contact = `<p>The corsair base deals openly in what is illegal everywhere: no supplier to find, no fixer, no police, no search. ${esc(ours.name)} deals for us.</p>`;
    else if (c && finding(g)) contact = `<p>${c.via === "fixer" ? "Meeting the fixer" : `${esc(c.who)} is asking around for a supplier`}. The bridge HUD can fast-forward.</p>`;
    else if (c?.found) contact = `<p>${c.via === "fixer" ? `Our fixer (Streetwise ${c.skill}) deals for us: +${(c.skill ?? 0) + FIXER.dm} on the price roll, and takes ${FIXER.cut * 100}% of every deal` : `${esc(c.who)} found a supplier; ${esc(ours.name)} deals for us`}. ${c.until ? `The contact stays until ${c.until}, in port or not.` : "The contact lasts until the ship leaves port."}</p>`;
    else contact = `${c ? `<p class="loss">${esc(c.who)} found no black market last time.</p>` : ""}
      ${(() => {
        // Who to send: anyone aboard, each on their own (the best ticked unless chosen); the order they count as tries in.
        const all = S.crew.map((m) => ({ m, h: streetwiseOf(m) })).sort((a, b) => b.h.dm - a.h.dm);
        const picked = bmPicked.size ? [...bmPicked] : all.slice(0, 1).map((x) => x.m.name);
        const party = searchParty(g, here, S.crew, picked);
        const rows = all.map(({ m, h }) => { const p = party.find((x) => x.m === m);
          return `<label class="row"><input type="checkbox" data-bmwho="${esc(m.name)}" ${p ? "checked" : ""}> ${esc(m.name)} <span class="m">Streetwise ${h.untrained ? untrainedText(h) : h.level},${h.stat} ${h.statDM >= 0 ? "+" : "−"}${Math.abs(h.statDM)}${p ? ` · ${Math.round(p.chance * 100)}%` : ""}</span></label>`; }).join("");
        const any = 1 - party.reduce((q, p) => q * (1 - p.chance), 1);
        return `<details${bmPicked.size ? " open" : ""}><summary>Who goes: ${esc(party.map((p) => p.m.name).join(", ") || "nobody")} · ${Math.round(any * 100)}% that one of them finds one</summary>
          ${rows}<p class="note">Each searches on their own, all at once: DM−1 for every search made at ${esc(here.name)} earlier this month (each of them counts for any search after). The first to find a supplier ends the search.</p></details>`;
      })()}
      <p><button type="button" class="act" id="bm-look">Look for a supplier · 1D days</button>
        <span class="m">${esc(sw.m?.name ?? "Nobody")}, Streetwise ${sw.dm >= 0 ? "+" : ""}${sw.dm} with EDU or SOC${portSupplierDM(here) ? `, +${portSupplierDM(here)} for the starport` : ""}${supplierTries(g, here) ? `, −${supplierTries(g, here)} for the tries this month` : ""}: ${Math.round(chance2D(supplierDM(g, here, S.crew), 8) * 100)}% to find one</span></p>
      <p><button type="button" class="act" id="bm-fixer">Hire a fixer · 1D hours</button>
        <span class="m">Streetwise ${fixer.skill}, +${FIXER.dm} for knowing the trade; takes ${FIXER.cut * 100}% of every deal. Fixers have been known to inform on their clients.</span></p>`;
    let goods = "";
    if (dealing(g, here)) {
      const bd = blackDealer(g, here, S.crew);
      const offers = blackMarketOf(here, period, g.ship.market).map((o) => {
        const pct = blackPurchasePct(here, period, o.good, bd, port);
        const price = Math.round(o.good.base * pct / 100 * (1 + bd.cut));
        const can = Math.max(0, Math.min(o.tons, free, Math.floor(g.ship.credits / price)));
        return { ...o, pct, price, can, best: blackProspects(u, here, o.good, price, ours) };
      });
      goods = `${blackHead}<table class="trade"><tr><th>Goods</th><th class="num">Tons</th><th class="num">Asking / t</th><th>Expected on black markets nearby</th><th></th></tr>
        ${offers.map((o) => `<tr class="${o.tons ? "" : "sold"}"><td>${esc(o.good.name)} ${infoBtn(o.good)}<span class="m">base ${cr(o.good.base)}</span></td>
          <td class="num">${o.tons || "sold out"}</td><td class="num">${cr(o.price)}<span class="m">${o.pct}% of base</span></td><td>${hint(o.best, o.good)}</td>
          <td class="num">${tonsSlider("bmd66", o.good.d66, o.can, o.price)}
            <button type="button" class="small" data-bmbuy="${o.good.d66}" ${o.can < 1 ? `disabled title="${!o.tons ? "Sold out" : free < 1 ? "The hold is full" : "Not enough credits for a ton"}"` : ""}>${buyLabel(o.can, o.price)}</button></td></tr>`).join("")}
      </table>`;
      goods += contrabandHtml(true);
    } else goods = `${blackHead}<p class="note">${atBase ? "" : "Find a supplier or hire a fixer (above) to deal here."}</p>${contrabandHtml(false)}`;
    // Officials to be bought, through the contact (contraband.ts, house rules): the watch lists doctored, the port police arranged.
    let bribes = "";
    if (dealing(g, here) && !atBase) {
      // The crew's best does the talking; a hired fixer who would do better is offered too, never used without asking.
      const ours = briber(S.crew), fixer = fixerBriber(g, here), better = fixer && fixer.dm > ours.dm ? fixer : null;
      const viaFixer = !!better && bribeVia === "fixer", b = viaFixer ? better! : ours, cut = viaFixer ? FIXER.cut : 0;
      const busy = (g.ship.busy?.tasks ?? []).some((t) => t.label === DOCTORING || t.label === ARRANGING);
      const odds = (dm: number) => `${Math.round(chance2D(b.dm + dm, 8) * 100)}%`;
      const entries = doctorable(g, here).map((e) => ({ ...e, cost: Math.round(e.cost * (1 + cut)) }));
      const auth = authorityOf(here, u), until = arrangedAt(g, here), cost = Math.round(policeCost(here) * (1 + cut));
      const pickWho = (id: "crew" | "fixer", who: { text: string }) => `<label class="opt"><input type="radio" name="bribe-via" value="${id}" ${(id === "fixer") === viaFixer ? "checked" : ""}> ${esc(who.text)}</label>`;
      const btn = (attrs: string, label: string, price: number, why: string | null) =>
        `<button type="button" class="act" ${attrs} ${why ? `disabled title="${esc(why)}"` : price > g.ship.credits ? `disabled title="The account has ${cr(g.ship.credits)}"` : ""}>${label} · ${cr(price)}</button>`;
      bribes = `<h3>Officials</h3>
        <p class="m">The contact knows who can be bought. Doing the talking, our best at Persuade (INT or SOC)${better ? ", or the fixer, who would do better" : ""}:</p>
        ${better ? `<div class="bribe-via">${pickWho("crew", ours)}${pickWho("fixer", better)}</div>` : `<p><b>${esc(ours.text)}</b></p>`}
        <p class="m">Law Level ${here.profile.law}: DM${bribeLawDM(here) < 0 ? `−${-bribeLawDM(here)}` : "+0"}. Average (8+). Refused, nothing is paid; refused badly (Effect −6 or worse), the official keeps the money and reports us.</p>
        ${entries.length ? entries.map((e) => `<p>${btn(`data-doctor="${e.what}"`, `Have ${esc(e.label)} doctored off ${esc(possessive(auth.name))} lists`, e.cost, busy ? "Already dealing with an official" : null)}
          <span class="m">1D days; ${odds(e.dm)} chance. Gone from every port of ${esc(auth.name)}; its hunters and PRI stay as they are.</span></p>`).join("")
          : `<p class="m">${esc(auth.name.replace(/^the /, "The "))} has nothing on us to doctor.</p>`}
        <p>${until ? `<span class="gain">The port police here wave us through until ${until}.</span>`
          : `${btn('id="bm-police"', "Arrange things with the port police", cost, busy ? "Already dealing with an official" : portLawOf(here) === 0 || !portSecurityOf(here).force ? "Nothing to arrange" : null)}
          <span class="m">1D hours; ${odds(bribeLawDM(here))} chance. For three months, arriving here: no arrest on the watch lists, no check, no search.</span>`}</p>`;
    }
    return { top: `${head}${atBase ? "" : risk}${contact}${bribes}`, bottom: `${goods}${howBlack}` };
  })();

  // Contacts (the user's layout, 4 December 2026): asking round, the missions taken, the offers, the rumours and the
  // black market, each in a group box; the right panel the mission or offer picked, in full.
  const today = dayOf(g.date), rooms = berthsOf(g, S.crew).freeRooms;
  // A system on the route (the course plotted, or the system picked in Astrogation): its name in green.
  const routeSet = new Set(routeStops.map((w) => w.at));
  const box = (legend: string, html: string, note = "") => `<fieldset class="group"><legend>${legend}${note ? ` <span class="m">${note}</span>` : ""}</legend>${html}</fieldset>`;
  // A place: a link that opens Astrogation on it.
  const place = (at: string, name: string) => `<button type="button" class="link${routeSet.has(at) ? " on-route" : ""}" data-astro="${esc(at)}" title="Open in Astrogation">${esc(name)}</button>`;
  // Every mission drawn from the same templates (missionview.ts).
  const mv = missionViews({ g, crew: S.crew, esc, place, onRoute: (at) => routeSet.has(at), world: (at) => u.byHex.get(at), herKm: (p) => herKm(g, u, p) });
  const patronsAll = patronsNow(g);
  const taken = patronsAll.filter((p) => p.taken).sort((a, b) => Number(!!a.done) - Number(!!b.done) || dayOf(b.taken!) - dayOf(a.taken!));
  const offers = patronsAll.filter((p) => !p.taken && !p.done).sort((a, b) => dayOf(b.met) - dayOf(a.met));
  const missionsHtml = taken.map((p) => mv.card(p, V.missionPick === p.id)).join("");
  const offersHtml = offers.map((p) => { const why = cannotTake(g, p, rooms);
    const act = g.at === p.at ? `<button type="button" class="small" data-takejob="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Take the job</button> <button type="button" class="small" data-declinejob="${esc(p.id)}">Turn it down</button>${why ? ` <span class="m">${esc(why)}.</span>` : ""}`
      // Not taken yet (the user's, 4 December 2026): say so plainly, so it isn't mistaken for a job under way.
      : `<span class="loss">Not taken: nothing for it is aboard.</span> <span class="m">Take it at ${esc(mv.metAt(p)).replace(esc(p.where), place(p.at, p.where))} (Comms, Contacts) by ${p.until}.</span>`;
    return mv.offer(p, V.missionPick === p.id, act); }).join("");
  // A base rumour disproved (every world and moon scanned closely, no base) drops out of the list; Admin > Law still
  // shows it as "searched: none found" (the user's pick 27.1a, 15 December 2026).
  const rumours = (g.ship.rumours ?? []).filter((r) => (!r.until || dayOf(r.until) >= today) && !(r.kind === "base" && baseRumourDisproved(g, u, r.about)))
    .sort((a, b) => dayOf(b.heard) - dayOf(a.heard));
  const rumourHtml = rumours.map((r) => `<div class="contact rumour"><button type="button" class="forget" data-forget="${esc(r.id)}" title="Forget this rumour" aria-label="Forget this rumour">×</button><b${routeSet.has(r.about) ? ` class="on-route" title="On your route"` : ""}>${esc(u.byHex.get(r.about)?.name ?? r.about)}${routeSet.has(r.about) ? ` <span class="m">on your route</span>` : ""}</b><span class="m">Heard at ${esc(r.where)}, ${r.heard}</span><p>${esc(r.text)}${r.kind === "market" ? ` <span class="m">DM+${TIP_DM} on the ${r.side === "sell" ? "sale" : "purchase"} roll there until ${r.until}.</span>` : r.kind === "port" ? ` <span class="m">Until ${r.until}.</span>` : ""}</p></div>`).join("");
  const contactsHtml = box("Asking round", askHtml, askWhere)
    + box("Missions", missionsHtml || `<p class="note">None taken. A finished mission stays here a while with how it ended.</p>`)
    + box("Offers", offersHtml || `<p class="note">None yet: ask round in port, or at a naval or scout base, for work. A patron stays in touch for ${CONTACT_DAYS} days.</p>`, offersHtml ? "pick one for its details" : "")
    + box("Rumours", rumourHtml || `<p class="note">None heard yet: ask round in port, or keep an ear open.</p>`)
    + box("Black market", blackHtml.top + blackHtml.bottom);

  // Freight and mail to each world within a jump.
  let freightHtml = "";
  let routes: Route[] = [];
  if (atBase) {
    // Passengers only (market.ts routesFrom): freight and mail go through the starport.
    routes = routesFrom(u, here, g, S.crew);
    freightHtml = `<h3 class="top">Freight and mail</h3><p class="note">None at a corsair base: shippers and the post office deal through the starport.</p>`;
  } else if (trading) {
    // Flagged by the bank: Imperial A and B starports' shippers and post office won't deal with the ship. Passengers
    // still come (the routes are theirs too): only the freight and mail are left off.
    routes = routesFrom(u, here, g, S.crew);
    const refused = contractsRefused(g, here), shown = refused ? [] : onView(routes);
    freightHtml = `
      <h3 class="top">Freight and mail</h3>
      ${modeBar}${refused ? "" : aheadNote("Freight and mail", routes)}
      ${refused ? `<p class="loss">The bank has flagged the ship for missed mortgage payments: no freight or mail contracts at Imperial class A and B starports until it is paid up.</p>` : ""}
      ${shown.length ? shown.map(({ r, k }) => `<div class="route">
        <p class="world"><b>${esc(r.to.name)}</b> <span class="m">${r.jumps === 1 ? `1 jump, ${r.parsecs} pc` : `${r.jumps} jumps (${r.legs.join(" + ")} pc)`} · ${r.label} · ${cr(r.rate)}/t · due in ${FREIGHT_DAYS * r.jumps} days</span></p>
        ${r.freight || r.mail ? `<div class="lots">${r.freight ? (() => { const fits = Math.min(r.freight, Math.max(0, free)); return `<label class="${fits ? "" : "m"}"><input type="range" class="slider" min="0" max="${fits}" step="1" value="0" data-route="${k}" data-tons="1" data-freight ${fits ? "" : `disabled title="No room in the hold"`}><output>0</output>
            t of ${r.freight} t of freight, ${cr(r.rate)} a ton</label>`; })() : ""}
          ${r.mail ? `<label class="mail ${r.mail.containers * 5 > free ? "m" : ""}"><input type="checkbox" data-route="${k}" value="mail" data-tons="${r.mail.containers * 5}" ${r.mail.containers * 5 > free ? `disabled title="No room in the hold"` : ""}> Mail, ${r.mail.containers} × 5 t · ${cr(r.mail.fee)}</label>` : ""}</div>
          <button type="button" class="small" data-load="${k}" disabled>Load</button> <span class="m" data-room="${k}">${free} t free in the hold</span>` : `<p class="note">No freight or mail for ${esc(r.to.name)} this period.</p>`}
      </div>`).join("") : refused ? "" : routeMode ? (routePath ? `<p class="note">No starport at the next stop on the route.</p>` : "") : `<p class="note">No starport within one jump.</p>`}
      <details class="why how"><summary>How this works</summary><p class="note">Take as many tons of freight as you like, up to what is on offer. It is due within ${FREIGHT_DAYS} days, and is delivered and paid for when you dock or land at its destination. Worlds one jump away are listed (the book's freight and fares are for a single jump); the further the destination, the dearer the rate and the less freight there is (DM−1 a parsec past the first). Mail must all be taken, or none.</p></details>
      ${g.ship.noMailUntil && dayOf(g.ship.noMailUntil) > dayOf(g.date) ? `<p class="loss">No mail until ${g.ship.noMailUntil}: the ship dumped the mail.</p>` : ""}
      ${(g.ship.shunned ?? []).some((s) => s.at === here.at && dayOf(s.until) > dayOf(g.date)) ? `<p class="loss">No freight from ${esc(here.name)} until ${(g.ship.shunned ?? []).find((s) => s.at === here.at)!.until}: the ship dumped a shipper's cargo.</p>` : ""}`;
  }

  // Passengers: the berths and stewards at the top, then where people want to go, Local or Route like the market.
  const passengersHtml = (() => {
    const stewards = stewardsOf(S.crew);
    const df = SHIP.designedFor;
    const n = { high: 0, middle: 0, basic: 0, low: 0 } as Record<Passage, number>;
    for (const p of pax) n[p.passage] += p.count;
    const holdBeds = Math.max(0, Math.floor(free / 2));
    const top = `<h3 class="top">Berths and stewards</h3>
      <dl class="berths">
        <dt>Staterooms</dt><dd><b>${berths.freeRooms}</b> free of ${berths.staterooms} <span class="m">the crew use ${berths.crewRooms}${SHIP.doubleOccupancy ? " (double occupancy)" : ""}, passengers ${berths.passengerRooms}</span></dd>
        <dt>Takes</dt><dd>${berths.freeRooms} high or middle passenger${berths.freeRooms === 1 ? "" : "s"}, or ${berths.freeRooms * 2} basic <span class="m">and ${holdBeds} more basic bedded down in the hold, 2 t each</span></dd>
        <dt>Low berths</dt><dd><b>${berths.freeLow}</b> free of ${berths.lowBerths}</dd>
        <dt>Stewards</dt><dd>${stewards.length ? stewards.map((m) => `${esc(m.name)} <span class="m">Steward ${Math.max(0, skillOf(m, "Steward"))}</span>`).join(", ") : `<span class="loss">nobody holds the steward post</span>`}</dd>
        <dt>They can take</dt><dd>${berths.stewards ? `<b>${berths.room.high}</b> more high <span class="m">or</span> <b>${berths.room.middle}</b> more middle <span class="m">a level of Steward looks after 10 high or 100 middle passengers; Steward 0, 10 middle</span>` : `<span class="loss">no high or middle passengers: they need a steward</span>`}</dd>
        <dt>Aboard</dt><dd>${PASSAGES.filter((p) => n[p]).map((p) => `${n[p]} ${p}`).join(", ") || "nobody"}</dd>
        <dt>Reputation</dt><dd><b>${paxRepText(g)}</b> <span class="m">${paxRepDM(g) ? `DM${paxRepDM(g) > 0 ? "+" : ""}${paxRepDM(g)} to high and middle passengers wanting passage` : "no DM to passengers wanting passage"}; good service raises it, poor service and trouble lower it, and it fades back over a few months</span></dd>
        ${df.high || df.middle || df.low ? `<dt>Designed for</dt><dd>${PASSAGES.filter((p) => p !== "basic" && df[p as "high" | "middle" | "low"]).map((p) => `${df[p as "high" | "middle" | "low"]} ${p}`).join(", ")} <span class="m">the ${esc(SHIP.type)}'s plan, which sized its stewards: a guide, not a limit</span></dd>` : ""}
      </dl>
      ${pax.length ? `<table class="trade"><tr><th>Passage</th><th class="num">Aboard</th><th class="num">Fare paid</th><th>For</th></tr>
        ${pax.map((p) => `<tr><td>${PASSAGE_NAME[p.passage]}<span class="m">from ${esc(u.byHex.get(p.from)?.name ?? p.from)}, ${p.boarded}</span></td><td class="num">${p.count}${p.inHold ? `<span class="m">${p.inHold} in the hold</span>` : ""}${p.inBrig ? `<span class="m">${p.inBrig} in the brig</span>` : ""}</td>
          <td class="num">${cr(p.fare)}</td><td>${esc(u.byHex.get(p.to)?.name ?? p.to)}<span class="m">${p.passage === "low" ? `revived on arrival: Routine (6+) Medic, INT, with their END; about ${Math.round(reviveChance(S.crew, SHIP.tl, moraleDM(g)) * 100)}% each` : "leave on docking or landing there"}</span></td></tr>`).join("")}</table>` : ""}`;
    if (!trading) return `${top}<h3>Wanting passage</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to take on passengers." : `${esc(here.name)} has no starport.`}</p>`;
    const paxRoute = routeMode, bar = modeBar;
    const listed = onView(routes);
    const wanted = listed.filter(({ r }) => PASSAGES.some((p) => r.passengers[p]));
    const routeNote = aheadNote("Passengers", routes);
    const cell = (r: Route, k: number, p: Passage) => r.passengers[p]
      ? `<td class="num"><input type="range" class="slider pax" min="0" max="${r.passengers[p]}" step="1" value="0" data-proute="${k}" data-pax="${p}"><output>0</output> <span class="m">of ${r.passengers[p]} · ${cr(r.fares[p])} each</span></td>`
      : `<td class="num"><span class="m">none</span></td>`;
    const table = paxRoute && !routePath ? "" : wanted.length ? `<table class="trade pax"><tr><th>Destination</th>${PASSAGES.map((p) => `<th class="num">${PASSAGE_NAME[p]}</th>`).join("")}<th></th></tr>
      ${wanted.map(({ r, k }) => `<tr><td><b>${esc(r.to.name)}</b><span class="m">${r.jumps === 1 ? `1 jump, ${r.parsecs} pc` : `${r.jumps} jumps (${r.legs.join(" + ")} pc)`} · ${r.label}</span></td>
        ${PASSAGES.map((p) => cell(r, k, p)).join("")}<td class="num"><button type="button" class="small" data-board="${k}">Board</button></td></tr>`).join("")}</table>`
      : `<p class="note">${listed.length ? "Nobody wants passage to these worlds this period." : paxRoute ? "No starport at the next stop on the route." : `No starport within one jump.`}</p>`;
    return `${top}<h3>Wanting passage from ${atBase ? "the corsair base" : esc(here.name)}</h3>${bar}${routeNote}${table}
      ${listed.length > wanted.length ? `<p class="m">${listed.length - wanted.length} more within reach with nobody wanting passage this period.</p>` : ""}
      <details class="why how"><summary>How this works</summary><p class="note">Passengers: fares are the book's for each jump on the way, added up, paid on boarding, less their life support (Cr500 each in a stateroom, Cr100 in a low berth). High and middle passage take a stateroom each, basic two to a stateroom (or, once they are full, two tons of the hold each), low a low berth; high passengers bring a ton of luggage each and middle passengers 100 kg, in the hold. High and middle passengers need stewards: one for every 10 high and every 100 middle (High Guard's crew rule). They leave when you dock or land at their world. The traffic is the book's roll for each passage, with the route's DM: it changes each period.</p></details>`;
  })();

  // The shipyard: class A and B starports, docked or landed. New ships are named afresh at each yard and period.
  const yard = atMarket(g) ? shipyardAt(g, here) : null;
  const yardSeed = `${here.at}|${period}`;
  let yardHtml = "";
  let shipDetail: (pick: string | null) => string = () => "";
  /** The picked ship herself, to turn and zoom (shipview.ts), where her design has a model of its own. */
  let shipHull: (pick: string | null) => HTMLElement | null = () => null;
  let buyWhy: (l: Listing) => string | null = () => null;
  // The ships laid up (fleet.ts): where, how long, what each costs, and taking one back or selling her at her berth.
  const laidList = laidUp(g.ship);
  const fleetHtml = laidList.length ? `<h3 class="top">Laid up <span class="m">your other ship${laidList.length === 1 ? "" : "s"}</span></h3>` + laidList.map((laid) => {
    const id = esc(laid.id);
    const days = daysLaidUp(g, laid), rt = reclaimTerms(g, here, laid.id), sale = parkedSale(g, laid.id), nos = noSale(g, laid.id);
    const berthEnds = addDays(laid.since, BERTH_DAYS);
    const dis = (why: string | null) => (why ? `disabled title="${esc(why)}"` : "");
    return `<div class="laidup">
      <p><b>${esc(laid.name)}</b> ${esc(laid.type)} at ${esc(laid.port)}, since ${laid.since} (${days} day${days === 1 ? "" : "s"}).
        ${dayOf(g.date) < dayOf(berthEnds) ? `Berthing weekly until ${berthEnds}, then she is in the yard's store with nothing to pay.` : "Her berthing has ended: she is in the yard's store."}
        ${laid.loan ? "She carries the mortgage: its payments still fall due." : ""}
        ${days >= LAY_UP_DAYS ? "Taken back now, she goes through the annual overhaul first (two weeks in the yard)." : `Taken back within ${LAY_UP_DAYS - days} day${LAY_UP_DAYS - days === 1 ? "" : "s"}, she flies at once; after that she needs the annual overhaul first.`}
        Her fuel, hold and spares stay aboard her.</p>
      ${laid.delivery ? `<p>On her way to ${esc(laid.delivery.port)} with a delivery crew: due ${laid.delivery.due}. She arrives laid up as she is now.</p>`
        : `<p><button type="button" class="act" data-reclaim="${id}" ${dis(rt.why)}>Take her back${rt.overhaul ? ` · overhaul ${cr(rt.cost)}` : ""}</button>
        <button type="button" class="small danger" data-sellparked="${id}" ${dis(nos)}>Sell her · ${sale.net >= 0 ? "" : "−"}${cr(Math.abs(sale.net))}</button>
        ${rt.why ? `<span class="m">${esc(rt.why)}</span>` : ""}</p>`}
      ${(() => {
        // Sending for her (fleet.ts deliveryTerms): from a class A starport she isn't at.
        if (laid.delivery || g.at === laid.at || !atMarket(g) || starportOf(here.uwp, here.seed).cls !== "A") return "";
        const dt = deliveryTerms(g, u, here, laid.id);
        if (!dt.jumps) return `<p class="m">${esc(dt.why ?? "")}</p>`;
        return `<p><button type="button" class="act" data-sendfor="${id}" ${dis(dt.why)}>Have her brought here · ${cr(dt.cost)}</button>
          <span class="m">a delivery crew of ${dt.crew}: ${dt.hire} day${dt.hire === 1 ? "" : "s"} to hire them, then ${dt.jumps} jump${dt.jumps === 1 ? "" : "s"}, here ${dt.due}. Wages ${cr(dt.wages)}, life support ${cr(dt.lifeSupport)}, fuel ${cr(dt.fuel)}, the yard's fee ${cr(dt.fee)}.</span>
          ${dt.why ? `<span class="loss">${esc(dt.why)}</span>` : ""}</p>`;
      })()}</div>`;
  }).join("") : "";
  if (yard) {
    const ti = tradeIn(g);
    // No trading the ship in with anything running or waiting, or anything (or anyone) aboard.
    const blocked = noTradeIn(g) ?? secondLoan(g);
    // At a class A yard: the choice of keeping the one flown, laid up (fleet.ts).
    const canKeep = yard.cls === "A";
    const keep = canKeep && yardKeep;
    // What is in the hold moves to the new ship: only if it fits. Kept, she keeps her hold, and the new ship's is empty.
    buyWhy = (l) => (keep ? secondShipTerms(g, yard, l).why : blocked ?? holdWontFit(g, l.ship));
    const noBuyOf = (l: Listing) => { const w = buyWhy(l); return w ? `disabled title="${esc(w)}"` : ""; };
    const quirkText = (l: Listing) => l.quirks.length ? l.quirks.map((q) => { const x = Object.values(QUIRKS).find((y) => y.id === q)!; return `<span title="${esc(x.effect)}">${esc(x.name)}</span>`; }).join(", ") : "none";
    const shipText = (l: Listing) => `<b>${esc(l.name)}</b> ${esc(l.ship.type)}<span class="m">${l.ship.tons} t · J-${l.ship.jump} · ${l.ship.thrust} G · ${l.ship.cargoCapacity} t hold</span>`;
    // The ship picked (a used one's row, or the new-build list): its details, beside the ship the crew has now.
    const listingOf = (pick: string | null): Listing | null => {
      if (!pick) return null;
      const [kind, n] = pick.split(":");
      if (kind === "file") return yardFile;
      return kind === "used" ? yard.used[Number(n)] ?? null : yard.builds.includes(Number(n)) ? newListing(Number(n), yardSeed) : null;
    };
    shipHull = (pick) => { const l = listingOf(pick); return l ? shipView(l.ship.type, l.ship.tons) : null; };
    shipDetail = (pick) => {
      const l = listingOf(pick);
      if (!l) return `<p class="note">Pick a used ship's row, or a design from the list, for its details.</p>`;
      const built = l.ship.military, mil = yardCrew ?? built;
      const s = mil === built ? l.ship : shipOf(designText(l), l.name, mil);
      const row = (label: string, it: string, now: string) => `<tr><td>${label}</td><td>${it}</td><td class="now">${now}</td></tr>`;
      const pay = paymentFor(g, l.price);
      const inFull = keep && !secondShipTerms(g, yard, l).mortgage;
      const yes = (b: boolean) => (b ? "yes" : "no");
      const crewText = (x: typeof s) => x.crew.map((c) => `${c.label}${c.count > 1 ? ` x${c.count}` : ""}`).join(", ") || "none";
      const quirks = l.quirks.map((q) => Object.values(QUIRKS).find((y) => y.id === q)!).map((x) => `<li><b>${esc(x.name)}</b>: ${esc(x.effect)}</li>`).join("");
      return `<h3>${esc(l.name)} <span class="m">${esc(s.type)}, ${l.isNew ? "built new" : `${l.age} years old, ${Math.round(l.discount * 100)}% off`}; the name comes with the ship (Settings can change it)</span></h3>
        <table class="trade shipdetail"><tr><th></th><th>This ship</th><th>The ${esc(SHIP.type)} now</th></tr>
          ${row("Price", cr(l.price), "")}
          ${row("Mortgage payment", inFull ? "none: paid for in full (the mortgage stays where it is)" : `${cr(pay.payment)} every four weeks${pay.shares ? `<span class="sub">${pay.shares} pooled ship share${pay.shares === 1 ? "" : "s"} carried over: ${cr(pay.sharesCr)} off what is lent</span>` : ""}`, `${cr(mortgageState(g).payment)}`)}
          ${row("Maintenance", `${cr(s.maintenance)} every four weeks`, `${cr(SHIP.maintenance)}`)}
          ${row("Hull", `${s.tons.toLocaleString()} t, TL${s.tl}, ${s.hullPoints} hull points${l.isNew ? "" : `, ${Math.round(l.condition * 100)}% sound`}`, `${SHIP.tons.toLocaleString()} t, TL${SHIP.tl}, ${SHIP.hullPoints}`)}
          ${row("Drives", `Thrust ${s.thrust}, Jump-${s.jump}`, `Thrust ${SHIP.baseThrust}, Jump-${SHIP.jump}`)}
          ${row("Power", `${s.power}`, `${SHIP.power}`)}
          ${row("Fuel", `${s.fuelCapacity} t${s.fuelScoops ? ", scoops" : ""}${s.processorTons ? `, ${s.processorTons} t processor` : ""}`, `${SHIP.fuelCapacity} t${SHIP.fuelScoops ? ", scoops" : ""}${SHIP.processorTons ? `, ${SHIP.processorTons} t processor` : ""}`)}
          ${row("Hold", `${s.cargoCapacity} t`, `${SHIP.cargoCapacity} t`)}
          ${row("Staterooms", `${s.staterooms}${s.doubleOccupancy ? " (double occupancy)" : ""}, ${s.lowBerths} low berths`, `${SHIP.staterooms}, ${SHIP.lowBerths} low berths`)}
          ${row("Crewing", `<label><input type="radio" name="yardcrew" value="commercial" ${mil ? "" : "checked"}> Commercial${built ? "" : " (as designed)"}</label> <label><input type="radio" name="yardcrew" value="military" ${mil ? "checked" : ""}> Military${built ? " (as designed)" : ""}</label>`, SHIP.militaryCrew ? "Military" : "Commercial")}
          ${row("Crew", esc(crewText(s)), esc(crewText(SHIP)))}
          ${row("Armed", yes(s.armed), yes(SHIP.armed))}
          ${row("Streamlined", s.streamline, SHIP.streamline)}
        </table>
        ${l.faults.length ? `<p class="loss">Needs repairs: ${l.faults.map((f) => esc(FAULT_LABEL[f])).join(", ")}.</p>` : ""}
        ${quirks ? `<p>Quirks:</p><ul class="quirks">${quirks}</ul>` : ""}`;
    };
    const keepTerms = (() => {
      if (!keep) return "";
      const stake = Object.values(g.ship.paidShares ?? {}).reduce((t, n) => t + n, 0);
      const onLaid = loanParked(g.ship);
      return !mortgageState(g).paidOff
        ? `<p>The ${esc(SHIP.type)} stays here, laid up${onLaid ? "" : ", and keeps her mortgage: its payments still fall due"}. ${onLaid ? `The ${esc(onLaid.type)} laid up at ${esc(onLaid.port)} carries the mortgage, so the` : "The"} new ship is paid for in full from the account (${cr(g.ship.credits)}).</p>`
        : `<p>The ${esc(SHIP.type)} stays here, laid up. She is paid off, so the new ship comes with the mortgage, and the crew's pooled ship shares count against it.${stake ? ` Their stake of ${stake} ship share${stake === 1 ? "" : "s"} in the ${esc(SHIP.type)} is bought back from the account first: ${cr(stake * 1_000_000)}.` : ""}</p>`;
    })();
    yardHtml = `
      <h3 class="top">Shipyard at ${esc(here.name)} <span class="m">class ${yard.cls}</span></h3>
      ${canKeep ? `<p class="keepmode"><label><input type="radio" name="yardkeep" value="trade" ${keep ? "" : "checked"}> Trade the ${esc(SHIP.type)} in</label>
        <label><input type="radio" name="yardkeep" value="keep" ${keep ? "checked" : ""}> Keep her, laid up here</label>
        <span class="m">berthing for her first ${BERTH_DAYS} days, then stored free; taken back after ${LAY_UP_DAYS} days or more, she needs the annual overhaul first. Her fuel, hold and spares stay with her; the new ship's tanks and hold start empty.</span></p>` : ""}
      ${keep ? keepTerms : `${blocked ? `<p class="loss">No trading the ${esc(SHIP.type)} in yet. ${esc(blocked)}</p>` : ""}
      <p>The ${esc(SHIP.type)} would fetch ${cr(ti.value)}${ti.repairs ? ` (${cr(ti.repairs)} taken off for the repairs she needs)` : ""}${ti.owed ? `, less ${cr(ti.owed)} still owed on its mortgage${ti.shares ? ` (with the ${ti.shares} pooled ship share${ti.shares === 1 ? "" : "s"}, ${cr(ti.sharesCr)}, taken out of it: they go to the new ship and come off its mortgage)` : ""}` : ""}: <b class="${ti.net >= 0 ? "gain" : "loss"}">${ti.net >= 0 ? "" : "−"}${cr(Math.abs(ti.net))}</b> to the account. The new ship comes with a mortgage of its own.</p>`}
      ${yard.used.length ? `<table class="trade"><tr><th>Used</th><th class="num">Age</th><th class="num">Hull</th><th>Faults</th><th>Quirks</th><th class="num">Price</th><th></th></tr>
        ${yard.used.map((l, k) => `<tr class="pickable${yardPick === `used:${k}` ? " on" : ""}" data-shippick="used:${k}"><td>${shipText(l)}</td><td class="num">${l.age} yr</td><td class="num">${Math.round(l.condition * 100)}%</td>
          <td>${l.faults.length ? l.faults.map((f) => esc(FAULT_LABEL[f])).join(", ") : "none"}</td><td>${quirkText(l)}</td>
          <td class="num">${cr(l.price)}<span class="m">${Math.round(l.discount * 100)}% off · ${cr(paymentFor(g, l.price).payment)} a payment</span></td>
          <td class="num"><button type="button" class="small" data-buyship="${k}" ${noBuyOf(l)}>Buy</button></td></tr>`).join("")}</table>`
        : `<p class="note">No used ships for sale this period.</p>`}
      ${yard.builds.length ? `<p><label>Built new <select id="newship"><option value=""></option>${yard.builds.map((i) => { const l = newListing(i, yardSeed); return `<option value="${i}" ${yardPick === `new:${i}` ? "selected" : ""}>${esc(l.ship.type)} · ${l.ship.tons} t · J-${l.ship.jump} · ${cr(l.price)}</option>`; }).join("")}</select></label>
        <button type="button" class="small" id="buynew" ${(() => { const w = !yardPick?.startsWith("new:") ? "Pick a design first" : buyWhy(newListing(Number(yardPick.slice(4)), yardSeed)); return w ? `disabled title="${esc(w)}"` : ""; })()}>Buy new</button></p>` : `<p class="note">A class B yard builds no starships, only small craft and ships without jump drives.</p>`}
      <p><button type="button" class="small" id="yard-load">Design from a .ship file…</button>
        <input type="file" id="yard-file" accept=".ship,.json,application/json" hidden>
        <span class="m">a design saved from the ship designer, built new at its full price</span></p>
      ${yardFile ? (() => { const why = cannotBuild(yard, yardFile.ship); return `<p class="${yardPick === "file" ? "picked" : ""}"><span class="pickable${yardPick === "file" ? " on" : ""}" data-shippick="file"><b>${esc(yardFile.name)}</b> ${esc(yardFile.ship.type)} <span class="m">${yardFile.ship.tons.toLocaleString()} t · J-${yardFile.ship.jump} · ${yardFile.ship.thrust} G · ${yardFile.ship.cargoCapacity} t hold · ${cr(yardFile.price)}</span></span>
        <button type="button" class="small" id="buyfile" ${why ? `disabled title="${esc(why)}"` : noBuyOf(yardFile)}>Buy new</button>${why ? ` <span class="loss">${esc(why)}</span>` : ""}</p>`; })() : ""}
      <div id="shipdetail">${shipDetail(yardPick)}</div>
      <p class="note">Core Rulebook p188: class A yards build any ship; older ships come with a discount by age and quirks (hover a quirk for what it does). What is for sale changes every four weeks. Class A has a few well-kept ships, class B older ones needing repair.</p>`;
  }

  // The panels: the open trades first (the market and the hold, freight and mail, passengers, the shipyard), then the contacts and black market (letters of marque are on Admin's Law tab).
  const panels: { id: CommsPanel; label: string; html: string }[] = [
    { id: "market", label: "Market", html: `${marketHtml}${holdHtml}` },
    { id: "freight", label: "Freight and mail", html: `${freightHtml || `<h3 class="top">Freight and mail</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport for freight and mail." : `${esc(here.name)} has no starport.`}</p>`}${holdHtml}` },
    { id: "passengers", label: "Passengers", html: passengersHtml },
    { id: "yard", label: "Shipyard", html: fleetHtml + (yardHtml || `<h3 class="top">Shipyard</h3><p class="note">${atMarket(g) ? `${esc(here.name)} has no shipyard: class A and B starports have one.` : "Dock at the highport or land at a class A or B starport to visit its shipyard."}</p>`) },
    { id: "black", label: "Contacts", html: contactsHtml },
  ];
  const shown = panels.find((x) => x.id === V.commsPanel) ?? panels[0]!;
  // A passenger's demand for a refund, waiting on the captain (paxevents.ts).
  const pc = g.ship.paxComplaint;
  const complaintHtml = pc ? `<div class="event court"><p class="world"><b>A passenger complains</b></p>
    <p>At ${esc(u.byHex.get(pc.at)?.name ?? pc.at)}, ${esc(pc.who)} ${esc(pc.why)}, and demands Cr${pc.refund.toLocaleString()} back.</p>
    <p><button type="button" class="act" data-complaint="grant">Refund Cr${pc.refund.toLocaleString()}</button>
      <button type="button" class="small danger" data-complaint="refuse">Refuse</button>
      <span class="m">refusing costs the ship's name with passengers; refunding wins a little of it back</span></p>
    ${complaintHolds(g) ? `<p class="m">The ship can't leave port until it's answered.</p>` : ""}</div>` : "";
  const b = body(`<nav class="subtabs">${panels.map((x) => `<button type="button" data-panel="${x.id}" class="${x.id === shown.id ? "on" : ""}">${x.label}</button>`).join("")}</nav>
    ${complaintHtml}${shown.html}`);

  // The shipyard: picking a ship (a used one's row, or a design from the list) shows its details below, with the
  // ship herself under her name to turn and zoom (the user's, 13 December 2026).
  const fillDetail = () => {
    const detail = b.querySelector<HTMLElement>("#shipdetail");
    if (!detail) return;
    detail.innerHTML = shipDetail(yardPick);
    const hull = shipHull(yardPick);
    if (hull) detail.querySelector("h3")?.after(hull);
  };
  fillDetail();
  const pickShip = (pick: string | null) => {
    if (pick !== yardPick) yardCrew = null;
    yardPick = pick;
    for (const r of b.querySelectorAll<HTMLElement>("tr[data-shippick]")) r.classList.toggle("on", r.dataset.shippick === pick);
    fillDetail();
    const buyNew = b.querySelector<HTMLButtonElement>("#buynew");
    if (buyNew) {
      // Nothing running or waiting, no passengers, and the hold's contents fit the new ship.
      const why = !pick?.startsWith("new:") ? "Pick a design first" : buyWhy(newListing(Number(pick.slice(4)), yardSeed));
      buyNew.disabled = !!why; buyNew.title = why ?? "";
    }
    const sel = b.querySelector<HTMLSelectElement>("#newship");
    if (sel && !pick?.startsWith("new:")) sel.value = "";
  };
  // A design brought in a .ship file: read, shown with its details, ready to buy.
  b.querySelector<HTMLInputElement>("#yard-file")?.addEventListener("change", async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      yardFile = fileListing(await f.text());
      yardPick = "file"; yardCrew = null;
      show("comms");
    } catch (err) { showMessage(`${f.name}: ${errText(err)}`); }
  });
  for (const r of b.querySelectorAll<HTMLElement>("[data-shippick]")) {
    r.addEventListener("click", (e) => { if (!(e.target as HTMLElement).closest("button")) pickShip(r.dataset.shippick!); });
  }
  // Her crewing, Commercial or Military (High Guard p23's two columns): the crew row shows what she would need.
  b.addEventListener("change", (e) => {
    const r = e.target as HTMLInputElement;
    if (r.name !== "yardcrew") return;
    yardCrew = r.value === "military";
    fillDetail();
  });
  for (const r of b.querySelectorAll<HTMLInputElement>('input[name="yardkeep"]')) {
    r.addEventListener("change", () => { yardKeep = r.value === "keep"; show("comms"); });
  }
  b.querySelector<HTMLSelectElement>("#newship")?.addEventListener("change", (e) => {
    const v = (e.target as HTMLSelectElement).value;
    pickShip(v === "" ? null : `new:${v}`);
  });
  for (const r of b.querySelectorAll<HTMLInputElement>('input[name="bribe-via"]')) {
    r.addEventListener("change", () => { bribeVia = r.value as "crew" | "fixer"; show("comms"); });
  }
  for (const t of b.querySelectorAll<HTMLButtonElement>("button[data-mode-view]")) {
    t.addEventListener("click", () => { routeView = { view: t.dataset.modeView as "local" | "route", route: routeShown }; show("comms"); });
  }
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button")) {
    t.addEventListener("click", () => { V.commsPanel = t.dataset.panel as CommsPanel; show("comms"); });
  }
  for (const btn of b.querySelectorAll<HTMLButtonElement>("button[data-complaint]")) {
    btn.addEventListener("click", () => { writeGame(answerComplaint(S.game!, btn.dataset.complaint === "grant")); show("comms"); });
  }
  // A good's guide opens in a row under it (and stays open through a redraw).
  const toggleGuide = (btn: HTMLButtonElement, open: boolean) => {
    const row = btn.closest("tr")!, next = row.nextElementSibling;
    const key = `${btn.closest("table")?.querySelector("th")?.textContent}|${btn.dataset.info}`;
    if (next?.classList.contains("guide-row")) next.remove();
    if (!open) { openGuides.delete(key); btn.classList.remove("on"); return; }
    openGuides.add(key);
    btn.classList.add("on");
    const good = GOODS.find((x) => x.d66 === Number(btn.dataset.info))!;
    row.insertAdjacentHTML("afterend", `<tr class="guide-row"><td colspan="${row.cells.length}">${guideHtml(good)}</td></tr>`);
  };
  for (const btn of b.querySelectorAll<HTMLButtonElement>("button.info")) {
    const key = `${btn.closest("table")?.querySelector("th")?.textContent}|${btn.dataset.info}`;
    if (openGuides.has(key)) toggleGuide(btn, true);
    btn.addEventListener("click", () => toggleGuide(btn, !btn.classList.contains("on")));
  }
  const act = (f: () => GameState) => {
    try { writeGame(f()); } catch (err) { showMessage(errText(err)); }
  };
  // Who goes looking for the black market: ticked on or off, and the panel drawn again with their odds.
  b.addEventListener("change", (e) => {
    const who = (e.target as HTMLInputElement).dataset?.bmwho;
    if (who === undefined) return;
    const box = e.target as HTMLInputElement;
    if (!bmPicked.size) for (const x of b.querySelectorAll<HTMLInputElement>("input[data-bmwho]")) if (x !== box && x.checked) bmPicked.add(x.dataset.bmwho!);
    if (box.checked) bmPicked.add(who); else bmPicked.delete(who);
    show(current);
  });
  // The sliders stop where the ship can't take more: freight and mail, the room in the hold, all the destinations'
  // together; passengers, every class and destination together, as boarding would check them (market.ts
  // boardingBlock): the staterooms the high, middle and basic share, the stewards, the low berths, the hold.
  const clampSlider = (el: HTMLInputElement) => {
    const g = S.game!, free = SHIP.cargoCapacity - cargoTons(g);
    const value = (x: HTMLInputElement) => (x === el ? 0 : x.type === "checkbox" ? (x.checked ? Number(x.dataset.tons) : 0) : Math.floor(Number(x.value) || 0) * Number(x.dataset.tons ?? 1));
    let v = Math.floor(Number(el.value) || 0);
    if (el.dataset.route !== undefined) {
      const others = [...b.querySelectorAll<HTMLInputElement>("input[data-route]")].reduce((t, x) => t + value(x), 0);
      if (el.type === "checkbox") { if (el.checked && others + Number(el.dataset.tons) > free) el.checked = false; return; }
      v = Math.max(0, Math.min(v, Math.floor(free - others)));
    } else if (el.dataset.pax) {
      const want = () => { const n = { high: 0, middle: 0, basic: 0, low: 0 } as Record<Passage, number>;
        for (const x of b.querySelectorAll<HTMLInputElement>("input[data-pax]")) n[x.dataset.pax as Passage] += x === el ? v : Math.floor(Number(x.value) || 0);
        return n; };
      while (v > 0 && boardingBlock(g, S.crew, want()).why) v--;
    }
    el.value = String(v);
    if (el.nextElementSibling?.tagName === "OUTPUT") el.nextElementSibling.textContent = String(v);
  };
  b.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.type === "range" || (el.type === "checkbox" && el.dataset.route !== undefined)) clampSlider(el);
    // A goods slider: its Buy button says how much and what it costs.
    if (el.dataset.price) updateBuyLabel(el);
  });
  // The tons chosen for each destination against the room in the hold.
  b.addEventListener("input", (e) => {
    const k = (e.target as HTMLElement).dataset.route;
    if (k === undefined) return;
    const chosen = [...b.querySelectorAll<HTMLInputElement>(`input[data-route="${k}"]`)]
      .reduce((s, x) => s + (x.type === "checkbox" ? (x.checked ? Number(x.dataset.tons) : 0) : Math.max(0, Math.floor(Number(x.value) || 0)) * Number(x.dataset.tons)), 0);
    const btn = b.querySelector<HTMLButtonElement>(`button[data-load="${k}"]`)!;
    const room = b.querySelector<HTMLElement>(`[data-room="${k}"]`)!;
    btn.disabled = chosen === 0 || chosen > free;
    room.textContent = chosen ? `${chosen} of ${free} t free` : `${free} t free in the hold`;
    room.className = chosen > free ? "loss" : "m";
  });
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!el || el.disabled) return;
    if (el.id === "yard-load") {
      b.querySelector<HTMLInputElement>("#yard-file")?.click();
    } else if (el.dataset.sendfor !== undefined) {
      const id = el.dataset.sendfor, p = laidUpShip(S.game!, id), dt = deliveryTerms(S.game!, u, here, id);
      if (!p || dt.why) return;
      if (!confirm(`Have the ${p.name} brought here from ${p.port}?

A delivery crew of ${dt.crew} flies her here in ${dt.jumps} jump${dt.jumps === 1 ? "" : "s"}, arriving ${dt.due}. ${cr(dt.cost)} now: wages ${cr(dt.wages)}, life support ${cr(dt.lifeSupport)}, fuel ${cr(dt.fuel)}, the yard's fee ${cr(dt.fee)}.

She stays laid up as she is: her dates and berthing carry over.`)) return;
      act(() => orderDelivery(S.game!, u, here, id));
    } else if (el.dataset.reclaim !== undefined || el.dataset.sellparked !== undefined) {
      const id = el.dataset.reclaim ?? el.dataset.sellparked!, p = laidUpShip(S.game!, id);
      if (!p) return;
      if (el.dataset.reclaim !== undefined) {
        const t = reclaimTerms(S.game!, here, id);
        if (!confirm(`Take the ${p.name} back and lay the ${SHIP.name} up here in her place?${t.overhaul ? `\n\nAfter ${daysLaidUp(S.game!, p)} days laid up she goes through the annual overhaul first: two weeks in the yard, Cr${t.cost.toLocaleString()}.` : ""}`)) return;
        try {
          writeGame(reclaimShip(S.game!, here, id));
          writeShipChoice({ design: p.design, name: p.name, military: p.military });
          location.reload();
        } catch (err) { showMessage(errText(err)); }
      } else {
        const s = parkedSale(S.game!, id);
        if (!confirm(`Sell the ${p.name} to the yard for Cr${s.value.toLocaleString()}?${s.owed ? `\n\nCr${s.owed.toLocaleString()} of it goes to the bank to settle her mortgage.` : ""}`)) return;
        act(() => sellParked(S.game!, id));
      }
    } else if (el.dataset.buyship !== undefined || el.id === "buynew" || el.id === "buyfile") {
      const l = el.id === "buyfile" ? yardFile! : el.id === "buynew" ? newListing(Number(b.querySelector<HTMLSelectElement>("#newship")!.value), yardSeed) : yard!.used[Number(el.dataset.buyship)]!;
      if (yardKeep && yard!.cls === "A") {
        // Keeping the ship flown, laid up here (fleet.ts).
        const t = secondShipTerms(S.game!, yard!, l);
        const sure = confirm(`Buy the ${l.name}, ${l.isNew ? "a new" : `a ${l.age}-year-old`} ${l.ship.type}, for Cr${l.price.toLocaleString()}, and keep the ${SHIP.name}?\n\n`
          + `The ${SHIP.name} is laid up here with her fuel, hold and spares aboard: berthing for ${BERTH_DAYS} days, then stored free. `
          + (t.mortgage ? `The new ship comes with the mortgage.${t.stake ? ` The crew's stake of ${t.stake} ship share${t.stake === 1 ? "" : "s"} in the ${SHIP.name} is bought back for Cr${t.pay.toLocaleString()} and goes into it.` : ""}`
            : `The ${SHIP.name} keeps her mortgage; the new ship is paid for in full, Cr${t.pay.toLocaleString()}.`)
          + ` The new ship's tanks and hold are empty.${l.faults.length ? ` It needs repairs: ${l.faults.map((f) => FAULT_LABEL[f]).join(", ")}.` : ""}`);
        if (!sure) return;
        try {
          writeGame(buySecondShip(S.game!, here, yard!, l));
          writeShipChoice({ design: designText(l), name: l.name, military: yardCrew ?? undefined });
          yardCrew = null;
          if (l === yardFile) { yardFile = null; yardPick = null; }
          yardKeep = false;
          location.reload();
        } catch (err) { showMessage(errText(err)); }
        return;
      }
      const ti = tradeIn(S.game!);
      const sure = confirm(`Buy the ${l.name}, ${l.isNew ? "a new" : `a ${l.age}-year-old`} ${l.ship.type}, for Cr${l.price.toLocaleString()}?\n\n`
        + `The ${SHIP.type} goes to the yard for Cr${ti.value.toLocaleString()}${ti.owed ? `, Cr${ti.owed.toLocaleString()} of it to the bank` : ""}. ${ti.shares ? `The ${ti.shares} pooled ship share${ti.shares === 1 ? "" : "s"} (Cr${ti.sharesCr.toLocaleString()}) move to the new ship and come off its mortgage. ` : ""}`
        + `The new ship's mortgage starts on its price, the first payment in four weeks.${l.faults.length ? ` It needs repairs: ${l.faults.map((f) => FAULT_LABEL[f]).join(", ")}.` : ""}`);
      if (!sure) return;
      try {
        const next = buyShip(S.game!, here, l);
        writeGame(next);
        // The new ship comes with its own name.
        writeShipChoice({ design: designText(l), name: l.name, military: yardCrew ?? undefined });
        yardCrew = null;
        if (l === yardFile) { yardFile = null; yardPick = null; }
        location.reload();
      } catch (err) { showMessage(errText(err)); }
    } else if (el.dataset.dump) {
      const l = S.game!.ship.hold[Number(el.dataset.dump)];
      if (l && confirm(`Dump ${l.kind === "mail" ? "the mail" : l.kind === "goods" ? `${l.tons} t of ${l.name}` : `${l.tons} t of freight`}?\n\n${dumpCost(l).text}`)) act(() => dump(S.game!, u, Number(el.dataset.dump)));
    } else if (el.dataset.buy) {
      const n = Number(b.querySelector<HTMLInputElement>(`input[data-d66="${el.dataset.buy}"]`)?.value ?? 0);
      if (n > 0) act(() => buy(S.game!, u, here, S.crew, Number(el.dataset.buy), Math.floor(n)));
    } else if (el.dataset.sell) {
      act(() => sell(S.game!, u, here, S.crew, Number(el.dataset.sell)));
    } else if (el.dataset.sellall) {
      act(() => sellAll(S.game!, u, here, S.crew, Number(el.dataset.sellall)));
    } else if (el.dataset.stow) {
      const [i, to] = el.dataset.stow.split(":");
      act(() => stow(S.game!, Number(i), to as "hold" | "compartment" | "fuel"));
    } else if (el.id === "mq-apply") {
      act(() => applyForMarque(S.game!, here, S.crew, u));
    } else if (el.id === "ask-round") {
      act(() => askRound(S.game!, S.crew, u, here, astroTarget));
    } else if (el.id === "bm-look") {
      act(() => lookForSupplier(S.game!, here, S.crew, [...bmPicked]));
    } else if (el.dataset.doctor) {
      act(() => doctorLists(S.game!, here, S.crew, el.dataset.doctor as "warning" | "advisory", fixerChosen(S.game!, here)));
    } else if (el.id === "bm-police") {
      act(() => arrangePolice(S.game!, here, S.crew, fixerChosen(S.game!, here)));
    } else if (el.id === "bm-fixer") {
      act(() => hireFixer(S.game!, here));
    } else if (el.dataset.bmbuy) {
      const n = Number(b.querySelector<HTMLInputElement>(`input[data-bmd66="${el.dataset.bmbuy}"]`)?.value ?? 0);
      if (n > 0) act(() => buyBlack(S.game!, here, S.crew, Number(el.dataset.bmbuy), Math.floor(n), port));
    } else if (el.dataset.bmsell) {
      act(() => sellBlack(S.game!, here, S.crew, Number(el.dataset.bmsell), port));
    } else if (el.dataset.board) {
      const k = Number(el.dataset.board);
      const want = {} as Record<Passage, number>;
      for (const p of PASSAGES) want[p] = Math.max(0, Math.floor(Number(b.querySelector<HTMLInputElement>(`input[data-proute="${k}"][data-pax="${p}"]`)?.value) || 0));
      if (PASSAGES.some((p) => want[p])) act(() => board(S.game!, here, routes[k]!, want, S.crew));
    } else if (el.dataset.load) {
      const k = Number(el.dataset.load);
      const tons = Math.max(0, Math.floor(Number(b.querySelector<HTMLInputElement>(`input[data-freight][data-route="${k}"]`)?.value) || 0));
      const mail = !!b.querySelector<HTMLInputElement>(`input[type=checkbox][data-route="${k}"][value=mail]:checked`);
      if (tons || mail) act(() => loadFreight(S.game!, here, routes[k]!, tons, mail));
    }
  });

  // On Contacts, the right panel is the mission or offer picked, in full; with none picked, the black market contact here.
  const missionSide = (p: Patron) => mv.side(p);
  // Asking for a letter of marque at a naval base: at the top of the side panel on every Comms tab, Contacts too (the
  // user's, 16 December 2026: on Contacts, where the naval base's work is, it was nowhere to be seen).
  const marqueSide = station === "naval" ? marqueAsk(g, u, here) : "";
  const contactsSide = () => {
    const pick = V.missionPick ? patronsAll.find((x) => x.id === V.missionPick) : undefined;
    if (pick) return `${atStation("comms")}${marqueSide}<p><button type="button" class="small" data-mpick="">Back to the contact here</button></p>${missionSide(pick)}`;
    const c = contactAt(g, here);
    const met = atBase ? `<p class="contact"><b>The corsair base</b><span class="m">Deals openly in what is illegal everywhere.</span></p>`
      : c?.found ? `<p class="contact"><b>${c.via === "fixer" ? `A fixer (Streetwise ${c.skill ?? 0})` : "A supplier"}</b><span class="m">Black market goods at ${esc(here.name)}${c.via === "fixer" ? `, for ${FIXER.cut * 100}% of every deal` : `, found by ${esc(c.who)}`}. Knows which officials can be bought. Here until ${c.until ?? "the ship leaves port"}.</span></p>`
      : "";
    return `${atStation("comms")}${marqueSide}
      <h3>Here</h3>${met || `<p class="note">${trading ? "No black market contact made here yet." : station ? `None at a ${esc(stationName.toLowerCase())}.` : "None: only in port."}</p>`}
      <p class="note">Pick a mission or an offer for it in full: its briefing, goals and pay, and its places.</p>`;
  };
  const side = V.commsPanel === "black" ? sidePanel("Contacts", contactsSide()) : sidePanel("Comms", `
    ${atStation("comms")}
    ${marqueSide}
    <h3>Dealing</h3>
    <p>${esc(dealer.name)} deals for the ship (${dealer.dm >= 0 ? "+" : ""}${dealer.dm} on the price roll${dealer.cut ? `, takes ${dealer.cut * 100}%` : ""}).</p>
    ${canTrade(here) ? `<p>Trade lanes: ${esc(laneHere.label)} <span class="m">${laneNote(laneHere)}</span></p>` : ""}
    ${canTrade(here) && (portFeature(here) || portEvent(here, periodOf(g.date))) ? `<h3>The starport</h3>${portLines(here, g, true)}${port !== here.at ? `<p class="note">These are ${esc(here.name)}'s main starport's: not this one's.</p>` : ""}` : ""}
    ${trading ? `<label class="opt"><input type="checkbox" id="hire-broker" ${hired ? "checked" : ""}> Hire a local broker
      <span class="m">Broker ${local.skill}, +2 for local knowledge (${local.dm >= 0 ? "+" : ""}${local.dm} in all), takes 10% of every deal at ${esc(here.name)} this period. ${local.dm > ours.dm ? "Better than the crew's." : "No better than the crew's."}</span></label>` : ""}
    <h3>Hold</h3><dl><dt>Capacity</dt><dd>${SHIP.cargoCapacity} t</dd><dt>Loaded</dt><dd>${used} t</dd><dt>Credits</dt><dd>${cr(g.ship.credits)}</dd></dl>
    <h3>Log</h3>${g.ship.log?.length ? `<ol class="log">${g.ship.log.slice(0, 12).map((l) => logLine(l, esc)).join("")}</ol><p class="note">The full log is in Admin.</p>` : `<p class="note">Nothing yet.</p>`}`);
  // Contacts' own buttons, in the panel and the side panel alike: the jobs, the missions, the places, the rumours.
  for (const root of [b, side]) root.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("button, [data-mpick]");
    if (!el || (el as HTMLButtonElement).disabled) return;
    const d = el.dataset, g0 = S.game!;
    const redo = (next: GameState) => { writeGame(next); show("comms"); };
    if (d.takejob) redo(takeJob(g0, d.takejob));
    else if (d.declinejob) redo(declineJob(g0, d.declinejob));
    // A rumour not wanted: struck off the list (heard again later, it comes back).
    else if (d.forget) redo({ ...g0, ship: { ...g0.ship, rumours: (g0.ship.rumours ?? []).filter((r) => r.id !== d.forget) } });
    else if (d.report) {
      // Not all done: reporting ends the job, paid only for what's done (nothing done: failed), so asked first.
      const o = reportOutlook(g0, d.report);
      if (o && o.how !== "full" && !confirm(`${o.how === "late" ? `Done only after the due date (${(g0.ship.patrons ?? []).find((x) => x.id === d.report)?.due}): reporting now ends it as late, unpaid.` : o.how === "none" ? "Nothing of this mission is done yet: reporting now ends it as failed, unpaid." : "This mission is only done in part: reporting now ends it, paid for what's done."}${o.missing.length ? `

Not done: ${o.missing.join("; ")}.` : ""}

Report it anyway?`)) return;
      const r = reportMission(g0, d.report, (at) => S.universe!.byHex.get(at)); writeGame(r.g); crewBack(S, r.back); show("comms");
    }
    else if (d.callon) {
      // A regular called on (missionplay.ts): their own kind of work, or news.
      const reg = (g0.ship.regulars ?? []).find((x) => x.id === d.callon);
      if (!reg) return;
      const route = routeStopsOf(u, g0, astroTarget);
      redo(callOn(g0, reg, (seed) => reg.station === "naval" ? navalPatronAt(u, g0, here, seed, S.crew, route, { who: reg.who, done: reg.done })
        : reg.station === "corsair" ? corsairPatronAt(u, g0, here, seed, route, { who: reg.who, title: reg.title }) : patronAt(u, g0, here, seed, reg.station === "scout", route, { roll: reg.roll, who: reg.who, title: reg.title }),
        (seed) => rumourAt(u, g0, here, seed)));
    } else if (d.herintercept) { const r = interceptHer(g0, u, d.herintercept); if (typeof r === "string") showMessage(r); else redo(r); }
    else if (d.takecrew) redo(takeHerCrew(stopBeside(g0, u), S.crew, d.takecrew));
    else if (d.takecargo) redo(takeHerCargo(stopBeside(g0, u), d.takecargo));
    else if (d.crewher) {
      const party = prizeCrewFrom(S.crew);
      if (!party) return;
      const r = crewHer(stopBeside(g0, u), S.crew, d.crewher, party);
      S.crew = r.crew; writeCrew(r.g.ship.crewSeed, S.crew); redo(r.g);
    } else if (d.astro) { V.astroFocus = d.astro; switchTo("astrogation"); }
    else if (d.pilot !== undefined) switchTo("piloting");
    else if (d.mpick !== undefined && (el.tagName !== "BUTTON" || d.mpick === "")) { V.missionPick = d.mpick || null; show("comms"); }
  });
  side.querySelector<HTMLInputElement>("#hire-broker")?.addEventListener("change", (e) => {
    writeGame(setLocalBroker(S.game!, here, (e.target as HTMLInputElement).checked, port));
  });
  content.append(b, side);
  return () => {};
}

/** Who the captain sends to look for the black market (Comms), by name: empty, the crew's best. */
const bmPicked = new Set<string>();

/** Days in a trading period: markets and freight change every four weeks. */
const PERIOD_DAYS = 28;
