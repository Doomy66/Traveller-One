/**
 * What Comms' panels share: the ship at this port, who deals for her, her course, and the words for prices.
 */
import { cr, signed, esc, possessive, plural } from "../shared/text";
import type { GameState } from "../shared/game";
import type { World, Universe } from "../shared/universe";
import { periodOf } from "../shared/calendar";
import { blackProspectAt, compartmentsOf } from "../shared/trade/contraband";
import { S } from "./session";
import { atMarket, canTrade, buysStolen, tradesWithUs, portAt, dealerAt, crewBroker, localBroker, cargoTons, crewDealerAt, glutDM, laneDM, prospectAt, routesFrom, type Prospect, type Route } from "../shared/trade/market";
import { inPort } from "../shared/ashore";
import { atCorsairBase } from "../shared/corsair";
import { dockedBase, basesAt } from "../shared/bases";
import { SHIP } from "../shared/ship";
import { banOf, GOODS, type Good } from "../shared/trade/tables";
import { astroTarget } from "./astrogation";
import { plotFuelledCourse, fuelPlanFor, jumpRange } from "../shared/route";
import { V } from "./view";
import { inspectionBlock, plottingNow } from "../shared/tasks";

/**
 * The view on the Market, Freight and mail and Passengers tabs, one choice for all three: Local (everywhere
 * within two jumps) or Route (the stops on the way to the route's end). Until the player picks one for the route
 * plotted, it is Route on a course of more than one jump, and on the last jump of one; Local otherwise, with no
 * jump ahead or on a course of one jump from the start. A new course goes back to that.
 */
let routeView: { view: "local" | "route"; route: string } | null = null;

/** Local or Route picked, for the course there is now. */
export function pickView(view: "local" | "route", route: string): void { routeView = { view, route }; }

/**
 * What Comms' panels work from: the ship at this port, who deals for her, what she has room for, the course she is on,
 * and the words for a price and a profit. Worked out once each time the station is drawn.
 */
export type Dealings = ReturnType<typeof dealings>;

export function dealings(g: GameState, u: Universe, here: World) {
  const period = periodOf(g.date);
  // Landed at a corsair base (corsair.ts): a little trade, its black market at once, a few passengers; no freight.
  const atBase = atCorsairBase(g);
  const trading = (atMarket(g) && canTrade(here)) || atBase;
  // Docked at a naval or scout base (bases.ts): asking round there, no market and no black market.
  const station = dockedBase(g), stationName = station ? basesAt(here).find((x) => x.kind === station)?.title ?? "base" : "";
  // This starport (the highport is its planet's): its own brokers, prices and local broker (market.ts portAt).
  const port = portAt(u, g, here);
  const dealer = dealerAt(g, here, S.crew, port);
  const ours = crewBroker(inPort(g, S.crew));
  const local = localBroker(here, period, port);
  const hired = !!g.ship.market?.[`${port}|${period}|broker`];
  const used = cargoTons(g);
  const free = Math.floor(SHIP.cargoCapacity - used + 1e-9);
  const jumpsText = (p: Prospect) => `${plural(p.jumps, "jump")}`;
  /** "+Cr9,000", "−Cr2,000" */
  const money = (n: number) => `${n < 0 ? "−" : "+"}${cr(Math.abs(n))}`;
  // The broker at each destination: the crew's, with the ship's quirks there and the crew's morale (a local broker there is a gamble).
  const dealerFor = (w: World) => crewDealerAt(g, w, S.crew);
  // Where a good should sell, a market our sales have glutted counted against it (market.ts glutDM).
  const sellerFor = (d66: number) => (w: World) => { const d = dealerFor(w), dm = glutDM(g, w.at, d66); return dm ? { ...d, dm: d.dm - dm } : d; };
  // Trade lanes here (house rule, market.ts laneDM): a DM to both price rolls.
  const laneHere = laneDM(u, here);
  const laneNote = (l: typeof laneHere) => l.buy ? `${signed(l.buy)} on the purchase roll, ${signed(l.sell)} on the sale roll` : "no DM to prices";
  // A mark by a world where the good is against the law: sold there only on the black market, and a search would find it.
  const illegalAt = (good: Good | undefined, w: World) => {
    const ban = good ? banOf(good, w.profile.law) : null;
    if (ban === null) return "";
    const why = good!.illegal ? `${esc(good!.name)} is illegal everywhere` : `${esc(good!.name)} is banned at Law Level ${ban} and over; ${possessive(esc(w.name))} is ${w.profile.law}`;
    return ` <span class="illegal" title="Illegal at ${esc(w.name)}: ${why}. The price is the black market's, if the crew find a supplier there (or a fixer, for 20%), and a search there would find it.">🚫</span>`;
  };
  /** "Jewell (1 jump): expected profit about +Cr9,000/t, could be −Cr2,000 to +Cr15,000" and the next best, quietly. */
  const hint = (list: Prospect[], good?: Good) => {
    if (!list.length) return `<span class="m">no profit expected within reach</span>`;
    const p = list[0]!;
    const lane = p.lane ? `Trade lanes there: ${p.lane.label}, ${p.lane.sell ? `${signed(p.lane.sell)} on the sale roll` : "no DM"}. ` : "";
    return `<span class="best" title="${esc(lane)}Expected sale ${cr(p.price)}/t, the average of the 3D roll there; half the time the offer falls in the range shown (the 25th to 75th percentile of the roll).">
        <b>${esc(p.world.name)}</b>${illegalAt(good, p.world)} (${jumpsText(p)}): expected profit about <span class="gain">${money(p.profit)}/t</span>,
        could be ${money(p.low)} to ${money(p.high)}
        <span class="${p.chance < 0.6 ? "soon" : "m"}" title="The price there is a 3D roll: this is how often it covers what was paid">${Math.round(p.chance * 100)}% chance of a profit</span></span>`
      + (list.length > 1 ? `<span class="more">${list.slice(1).map((q) => `${esc(q.world.name)}${illegalAt(good, q.world)} (${jumpsText(q)}) about ${money(q.profit)}/t`).join(" · ")}</span>` : "");
  };

  // An i by a good's name opens its guide (marketview.ts): where it is best bought and sold, and why.
  const infoBtn = (good: Good) => `<button type="button" class="info" data-info="${good.d66}" title="Where to buy and sell ${esc(good.name)}, and why">i</button>`;

  // A Tainted cargo bay (an older ship's quirk) spoils food, drink, live animals and medical goods.
  const tainted = (g.ship.quirks ?? []).includes("tainted");
  // The route: the course plotted (or being plotted) in Astrogation, else the system picked there; the
  // systems on the way to it, where the Route view looks for buyers.
  const plotNow = plottingNow(g)?.plot ?? g.ship.plot;
  const routeHex = plotNow ? plotNow.dest ?? plotNow.to : astroTarget;
  const routeDest = routeHex ? u.byHex.get(routeHex) ?? null : null;
  const routePath = routeDest && routeDest !== here ? plotFuelledCourse(u, here, routeDest, jumpRange(g), fuelPlanFor(g, u)) : null;
  const routeStops = (routePath ?? []).slice(1);
  /** What a good bought at `paid` should fetch at each starport on the route (`spoiled` of it lost), the profitable ones, best first. */
  const onRoute = (good: (typeof GOODS)[number], paid: number, spoiled: number, stolen = false): Prospect[] => routeStops
    .map((w, i) => ({ w, jumps: i + 1 }))
    .filter(({ w }) => tradesWithUs(g, w) && (!stolen || buysStolen(w)))
    .map(({ w, jumps }): Prospect | null => {
      // Banned at a stop: only its black market buys it, at the black market's price (none, no sale).
      if (banOf(good, w.profile.law) !== null) return blackProspectAt(here, w, jumps, good, paid, ours);
      return prospectAt(u, g, here, w, jumps, good, paid, sellerFor(good.d66)(w), spoiled);
    })
    .filter((p): p is Prospect => !!p && p.profit > 0)
    .sort((a, b) => b.profit - a.profit || a.jumps - b.jumps);
  const routeKey = `${g.at}>${routeHex ?? ""}`;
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
  // The hidden compartments aboard.
  const comp = compartmentsOf(g);
  // Customs or the port police aboard (tasks.ts underInspection): nothing sold, stowed or brought out until they're done.
  const inspected = inspectionBlock(g);
  // Where passengers and freight want to go, each world within a jump. A corsair base has passengers only; flagged by the
  // bank, the ship still has those (freightHtml leaves off the freight and mail).
  const routes = trading ? routesFrom(u, here, g, S.crew) : [];
  return {
    g, u, here, period, atBase, trading, station, stationName, port,
    aheadNote, comp, dealer, free, hint, hired, infoBtn, inspected, laneHere, laneNote, local, modeBar, money, onRoute, onView, ours,
    routeDest, routeHex, routeMode, routePath, routeStops, routes, sellerFor, tainted, used, routeKey,
  };
}
