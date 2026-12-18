/**
 * Comms' market and the hold: buying and selling, the goods' guides, stowing and dumping.
 */
import { tonsOf } from "../shared/trade/cargo";
import { cr, esc, signed, possessive, plural } from "../shared/text";
import { dayOf, PERIOD_DAYS } from "../shared/calendar";
import { isContraband, blackProspects, contrabandAboard, stow } from "../shared/trade/contraband";
import { S } from "./session";
import { canTrade, marketOf, tipDM, purchasePct, expectedSpoil, prospects, PERISHABLE, resaleBlock, stolenBlock, saleValue, sellAllValue, spoiledPct, inSpace, dumpCost, dumpBlock, dump, buy, sell, sellAll, LANES, goodGuide } from "../shared/trade/market";
import { SHIP } from "../shared/ship";
import { GOODS, CODE_NAMES, type Good } from "../shared/trade/tables";
import { tonsSlider, buyLabel, perTonFor, updateBuyLabel } from "./html";
import { nexusBulkDM, NEXUS_BULK_TONS } from "../shared/ports";
import { cargoFor, patronOf } from "../shared/patrons";
import { LUGGAGE_TONS } from "../shared/trade/passengers";
import { written } from "./shell";
import { STOLEN_ICON, stolenButtons } from "./stolenview";
import type { Dealings } from "./dealings";

/** The market's order at the world and period it was first seen. */
let marketOrder: { key: string; d66s: number[] } = { key: "", d66s: [] };

/** The market: what the supplier has, what it asks, and where it would sell at a profit. */
export function marketHtml(d: Dealings): string {
  const { atBase, dealer, free, hint, infoBtn, laneHere, laneNote, modeBar, money, onRoute, ours, period, port, routeDest, routeHex, routeMode, routePath, routeStops, sellerFor, tainted, trading, g, u, here } = d;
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
      const best = routeMode ? onRoute(o.good, price, spoil) : prospects(u, g, here, o.good, price, sellerFor(o.good.d66), spoil);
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
    return `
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
      <details class="why how"><summary>How this works</summary><p class="note">Prices are ${possessive(esc(dealer.name))}, this period (${PERIOD_DAYS} days). "Expected" is the average of the price roll ${esc(ours.name)} would get at that world's starport, with that world's trade codes and lanes, after what a tainted bay would spoil, against what a ton costs here in all; the real offer is rolled when you get there, and swings a long way either side: half the time it falls in the range shown, and the chance says how often it covers the cost. The profit is before fuel, berthing and the time it takes. A poor offer can be waited out: prices change every period. Ordered by the expected profit with the hold space and credits you have.</p></details>`;
  }
  return `<h3 class="top">Market</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to trade." : `${esc(here.name)} has no starport to trade at.`}</p>`;
}

/** The hold: goods (with what they fetch here and nearby), freight and mail; goods stowed in hidden compartments too. */
export function holdHtml(d: Dealings): string {
  const { comp, hint, infoBtn, inspected, money, onRoute, ours, port, routeMode, sellerFor, trading, used, g, u, here } = d;
  const stowButtons = (l: Extract<typeof g.ship.hold[number], { kind: "goods" }>, i: number) => {
    const out: string[] = [];
    const fuelShut = comp.fuelOpen ? "" : ` disabled title="Only with the tanks a quarter full or less"`;
    if (l.hidden) out.push(`<button type="button" class="small" data-stow="${i}:hold"${l.hidden === "fuel" ? fuelShut : ""}>Bring out</button>`);
    if (l.hidden !== "compartment" && comp.concealed) out.push(`<button type="button" class="small" data-stow="${i}:compartment" ${comp.inConcealed >= comp.concealed ? `disabled title="The concealed compartments are full"` : `title="Stow it in the concealed compartments: DM−4 to a search"`}>Conceal</button>`);
    if (l.hidden !== "fuel" && comp.fuel) out.push(`<button type="button" class="small" data-stow="${i}:fuel" ${!comp.fuelOpen ? fuelShut : comp.inFuel >= comp.fuel ? `disabled title="The fuel tank compartments are full"` : `title="Stow it in a fuel tank compartment: DM−6 to a search"`}>In the tanks</button>`);
    return out.join("");
  };
  const watched = dumpBlock(g);
  const jobAt = (id: string) => { const p = patronOf(g, id); return p ? cargoFor(p) : ""; };
  const rowOf = (l: typeof g.ship.hold[number], i: number) => {
    if (l.kind === "goods") {
      const good = GOODS.find((x) => x.d66 === l.d66)!;
      const banned = isContraband(l, here);
      // Bought here: not for sale back here for a month (market.ts resaleBlock).
      const stolen = !l.mission && stolenBlock(g, here, l, port), again = stolen || resaleBlock(g, here, l, port);
      // A patron's secret cargo (patrons.ts) is theirs: carried, hidden if need be, never sold.
      const v = trading && !banned && !again && !l.mission ? saleValue(g, u, here, S.crew, l) : null;
      const gain = v ? v.total - l.paid * v.tons : 0;
      // A buyer takes only so much (market.ts buyerAt): Sell for them, Sell all for buyer after buyer, each the more glutted.
      const all = v && v.left > 0 ? sellAllValue(g, u, here, S.crew, i) : null;
      // Where it should sell: Local, the best within two jumps; Route, the stops on the way (black markets for illegal goods).
      // Against what was paid for it, with what has spoiled in a tainted bay (already rolled for a lot aboard).
      const spoil = spoiledPct(g, l) / 100;
      const best = routeMode
        ? onRoute(good, l.paid, spoil, !!l.stolen)
        // Illegal goods: the black markets, and the open market at a world of Law Level 0 (tables.ts banOf).
        : good.illegal && !l.stolen ? [...blackProspects(u, g, here, good, l.paid, ours), ...prospects(u, g, here, good, l.paid, sellerFor(good.d66), spoil)].sort((a, b) => b.profit - a.profit || a.jumps - b.jumps).slice(0, 4)
        : prospects(u, g, here, good, l.paid, sellerFor(good.d66), spoil, !!l.stolen);
      return `<tr><td>${l.stolen ? `${STOLEN_ICON} ` : ""}${esc(l.name)} ${infoBtn(good)}${banned ? ` <span class="loss" title="Banned at ${esc(here.name)}: a search ${l.hidden ? "might" : "would"} find it">contraband here</span>` : ""}${l.hidden ? ` <span class="gain">${l.hidden === "fuel" ? "in a fuel tank compartment" : "concealed"}</span>` : ""}<span class="m">${l.mission ? `a patron's cargo for ${esc(u.byHex.get(jobAt(l.mission))?.name ?? "delivery")}, not ours to sell` : `from ${esc(u.byHex.get(l.from)?.name ?? l.from)}, ${l.bought}`}</span></td><td class="num">${l.tons}</td>
        <td class="num">${cr(l.paid)}</td>
        <td>${l.mission ? `<span class="m">Delivered for the job (Contacts).</span>` : ""}${banned && trading && !l.mission && !stolen ? `<span class="m">Black market only here.</span>` : ""}${stolen || (again && trading && !banned) ? `<span class="m">${esc(again || "")}</span>` : ""}${v ? `Offered <b>${cr(v.perTon)}</b>/t here (${v.pct}%${v.spoiled ? `, ${v.spoiled}% spoiled` : ""}${v.glut ? `, glutted by our sales: DM−${v.glut}` : ""}): profit <span class="${gain >= 0 ? "gain" : "loss"}">${money(Math.round(gain / v.tons))}/t</span> <span class="mi">(${cr(v.total)} for ${all ? `the ${v.tons} t this buyer wants` : `the ${l.tons} t`}, ${gain >= 0 ? "+" : "−"}${cr(Math.abs(gain))} in all)</span>${all ? `<span class="m">All ${l.tons} t: ${cr(all.total)} from ${all.buyers} buyers: each makes an offer of their own, at DM−1 for every one before. The last pays ${all.lastPct}%.</span>` : ""}` : ""}${l.mission || stolen ? "" : hint(best, good)}</td>
        <td class="num">${v ? `<button type="button" class="small" data-sell="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ` title="Sell ${all ? `the ${v.tons} t this buyer wants` : `the ${l.tons} t`} for ${cr(v.total)}"`}>Sell${all ? ` (${v.tons} t)` : ""}</button>` : ""}${all ? `<button type="button" class="small" data-sellall="${i}"${inspected ? ` disabled title="${esc(inspected)}"` : ` title="Sell all ${l.tons} t, buyer after buyer: ${cr(all.total)} in all"`}>Sell all</button>` : ""}${inSpace(g) || l.mission ? `<button type="button" class="small" data-dump="${i}" ${watched ? `disabled title="${esc(watched)}"` : `title="Jettison it: ${esc(dumpCost(l).text)}"`}>Dump</button>` : ""}${stolenButtons(d, l, i)}${stowButtons(l, i)}</td></tr>`;
    }
    const to = u.byHex.get(l.to)?.name ?? l.to;
    const job = l.kind === "freight" && l.mission ? patronOf(g, l.mission) : undefined;
    // A job's that is over (missionplay.ts overdueJobs): nobody's now, worth nothing, and free to dump.
    const lapsed = l.kind === "freight" && !job && !l.fee;
    const what = l.kind === "mail" ? `Mail, ${plural(l.containers, "container")}` : job ? `${possessive(job.who)} cargo${l.kind === "freight" && l.dangerous ? " (dangerous)" : ""}` : lapsed ? "Cargo of a job that is over" : "Freight";
    const late = l.kind === "freight" && dayOf(g.date) > dayOf(l.due);
    return `<tr><td>${esc(what)}<span class="m">for ${esc(to)}</span></td><td class="num">${l.tons}</td><td class="num">${cr(job ? job.mission.pay : l.fee)}<span class="m">${job ? "the job's pay" : "on delivery"}</span></td>
      <td>${lapsed ? "Nobody is waiting for it: dump it" : l.kind === "freight" && job?.noLimit ? "No time limit" : l.kind === "freight" ? `<span class="${late ? "loss" : ""}">Due ${l.due}${late ? (job ? ": late, the patron pays less (1D+4 tenths off)" : ": late, pays less") : ""}</span>` : "Flat fee, no deadline"}</td>
      <td class="num"><button type="button" class="small" data-dump="${i}" ${watched ? `disabled title="${esc(watched)}"` : `title="Jettison it: ${esc(dumpCost(l).text)}"`}>Dump</button></td></tr>`;
  };
  // Stolen goods under a heading of their own, apart from the rest.
  const loot = (l: typeof g.ship.hold[number]) => l.kind === "goods" && !!l.stolen;
  const rows = (which: boolean) => g.ship.hold.map((l, i) => (loot(l) === which ? rowOf(l, i) : "")).join("");
  const stolenRows = rows(true), holdRows = `${rows(false)}${stolenRows ? `<tr><th colspan="5">Stolen goods</th></tr>${stolenRows}` : ""}`;
  const pax = g.ship.passengers ?? [];
  const highLuggage = Math.round(pax.reduce((s, p) => s + p.count * LUGGAGE_TONS[p.passage], 0) * 10) / 10;
  const basicHeld = pax.reduce((s, p) => s + (p.inHold ?? 0), 0);
  return `
    <h3>Hold · ${used} of ${SHIP.cargoCapacity} t${(() => {
      const cb = contrabandAboard(g, here), open = tonsOf(cb.filter((l) => !l.hidden)), hid = tonsOf(cb.filter((l) => l.hidden));
      return `${open ? ` <span class="loss">· ${open} t contraband here</span>` : ""}${hid ? ` <span class="gain">· ${hid} t of it stowed out of sight</span>` : ""}`;
    })()}</h3>
    ${inspected ? `<p class="loss">${esc(inspected)}: no goods sold, no freight, mail or passengers off. Goods can still be stowed out of sight before they finish. The bridge HUD can fast-forward it.</p>` : ""}
    ${g.ship.hold.length ? `<table class="trade"><tr><th>Lot</th><th class="num">Tons</th><th class="num">Paid / t</th><th></th><th></th></tr>${holdRows}</table>` : `<p class="note">${g.ship.crewInHold ? `No cargo. ${g.ship.crewInHold} of the crew sleep${g.ship.crewInHold === 1 ? "s" : ""} here, 2 t each.` : "Empty."}</p>`}
    ${comp.concealed || comp.fuel ? `<p class="m">Hidden compartments: ${[comp.concealed ? `concealed ${comp.inConcealed} of ${comp.concealed} t (DM−4 to a search)` : "", comp.fuel ? `fuel tank ${comp.inFuel} of ${comp.fuel} t (DM−6; reached only with the tanks a quarter full or less${comp.fuelOpen ? "" : ", shut now"})` : ""].filter(Boolean).join(" · ")}. What is stowed there takes no room in the hold.</p>` : ""}
    ${highLuggage || basicHeld ? `<p class="note">With ${[highLuggage ? `${highLuggage} t of passengers' luggage` : "", basicHeld ? `${plural(basicHeld, "basic passenger")} bedded down in ${basicHeld * 2} t` : ""].filter(Boolean).join(" and ")}.</p>` : ""}`;
}

/** The goods guides left open on the trade page ("table heading|d66"). */
const openGuides = new Set<string>();

/** A good's guide: where it is best bought and sold, and why. */
function guideHtml({ u, g, here }: Dealings, good: Good): string {
  const gd = goodGuide(u, g, here, good);
  const codes = (list: { code: string; dm: number }[]) => list.map((c) => `${CODE_NAMES[c.code as keyof typeof CODE_NAMES]} ${signed(c.dm)}`).join(", ") || "none";
  const where = (list: typeof gd.buyNear, none: string) => list.length
    ? `<ol>${list.map((e) => `<li><b>${esc(e.world.name)}</b> <span class="m">${e.world === here ? "here" : `${plural(e.jumps, "jump")}`}</span> DM ${signed(e.dm)} <span class="m">${esc(e.why)}</span></li>`).join("")}</ol>`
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
}

/** Each good's guide, opened by the i beside its name: in a row under it, staying open through a redraw. */
export function wireGuides(b: HTMLElement, d: Dealings): void {
  const toggleGuide = (btn: HTMLButtonElement, open: boolean) => {
    const row = btn.closest("tr")!, next = row.nextElementSibling;
    const key = `${btn.closest("table")?.querySelector("th")?.textContent}|${btn.dataset.info}`;
    if (next?.classList.contains("guide-row")) next.remove();
    if (!open) { openGuides.delete(key); btn.classList.remove("on"); return; }
    openGuides.add(key);
    btn.classList.add("on");
    const good = GOODS.find((x) => x.d66 === Number(btn.dataset.info))!;
    row.insertAdjacentHTML("afterend", `<tr class="guide-row"><td colspan="${row.cells.length}">${guideHtml(d, good)}</td></tr>`);
  };
  for (const btn of b.querySelectorAll<HTMLButtonElement>("button.info")) {
    const key = `${btn.closest("table")?.querySelector("th")?.textContent}|${btn.dataset.info}`;
    if (openGuides.has(key)) toggleGuide(btn, true);
    btn.addEventListener("click", () => toggleGuide(btn, !btn.classList.contains("on")));
  }
}

/** The market's and the hold's buttons: buying, selling, stowing and dumping. */
export function wireMarket(b: HTMLElement, d: Dealings): void {
  const { u, here } = d;
  // A goods slider: its Buy button says how much and what it costs.
  b.addEventListener("input", (e) => { const el = e.target as HTMLInputElement; if (el.dataset.price) updateBuyLabel(el); });
  b.addEventListener("click", (e) => {
    const el = (e.target as HTMLElement).closest("button") as HTMLButtonElement | null;
    if (!el || el.disabled) return;
    const set = el.dataset;
    if (set.dump) {
      const l = S.game!.ship.hold[Number(set.dump)];
      if (l && confirm(`Dump ${l.kind === "mail" ? "the mail" : l.kind === "goods" ? `${l.tons} t of ${l.name}` : `${l.tons} t of freight`}?\n\n${dumpCost(l).text}`)) written(dump(S.game!, u, Number(set.dump)));
    } else if (set.buy) {
      const n = Number(b.querySelector<HTMLInputElement>(`input[data-d66="${set.buy}"]`)?.value ?? 0);
      if (n > 0) written(buy(S.game!, u, here, S.crew, Number(set.buy), Math.floor(n)));
    } else if (set.sell) written(sell(S.game!, u, here, S.crew, Number(set.sell)));
    else if (set.sellall) written(sellAll(S.game!, u, here, S.crew, Number(set.sellall)));
    else if (set.stow) {
      const [i, to] = set.stow.split(":");
      written(stow(S.game!, here, Number(i), to as "hold" | "compartment" | "fuel"));
    }
  });
}
