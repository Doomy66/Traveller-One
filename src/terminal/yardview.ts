/**
 * Comms' shipyard: ships for sale, the one picked, and the ships laid up.
 */
import { onButton } from "./html";
import { bedless } from "../shared/trade/passengers";
import { cr, esc, errText, plural } from "../shared/text";
import { shipyardAt, tradeIn, noTradeIn, secondLoan, cannotTradeFor, ageText, QUIRKS, newListing, designText, paymentFor, cannotBuild, fileListing, buyShip, type Listing } from "../shared/shipyard";
import type { GameState } from "../shared/game";
import { dayOf, addDays } from "../shared/calendar";
import { S } from "./session";
import { atMarket } from "../shared/trade/market";
import { SHIP, shipOf, writeShipChoice } from "../shared/ship";
import { followsCrew } from "../shared/law";
import { mortgageState } from "../shared/mortgage";
import { daysLaidUp, leftAboard, reclaimTerms, parkedSale, noSale, BERTH_DAYS, LAY_UP_DAYS, deliveryTerms, secondShipTerms, laidUpShip, orderDelivery, reclaimShip, sellParked, buySecondShip } from "../shared/fleet";
import { starportOf } from "../shared/starport";
import { shipView } from "./shipview";
import { show, showMessage, written } from "./shell";
import { laidUp, loanParked } from "../shared/laidup";
import type { Dealings } from "./dealings";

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

/** A ship just bought made the one flown, under her own name, and the pages built afresh for her. */
function moveAboard(l: Listing): void {
  writeShipChoice({ design: designText(l), name: l.name, military: yardCrew ?? undefined });
  yardCrew = null;
  if (l === yardFile) { yardFile = null; yardPick = null; }
  location.reload();
}

/** What the law has that goes with the crew, when they change ships. */
const lawNote = (): string => { const t = followsCrew(S.game!, SHIP.name); return t && `\n\n${t}`; };

/** Said when buying a ship the crew won't all find a bed in: marines bunk in her barracks, if she has them. */
const bedsNote = (ship: typeof SHIP): string => {
  const barracks = ship.crew.find((c) => c.role === "marine")?.count ?? 0, living = S.crew.filter((m) => !m.dead);
  const people = living.length - Math.min(barracks, living.filter((m) => m.post === "marine").length), beds = ship.staterooms * 2, out = bedless(ship, living);
  return people > beds ? ` She has beds for only ${beds} of the ${people} crew who need one, two to a stateroom.` : out ? ` With ${plural(ship.staterooms, "stateroom")}, ${out} of the crew sleep in the hold, 2 t each, unless her staterooms are fitted with bunks.` : "";
};

/** The yard here and how a ship is bought at it: trading the one flown in, or keeping her laid up. Null: no yard, or not docked or landed at one. */
function yardOf(d: Dealings) {
  const { period, g, here } = d;
  // Class A and B starports. New ships are named afresh at each yard and period.
  const yard = atMarket(g) ? shipyardAt(g, here) : null, yardSeed = `${here.at}|${period}`;
  if (!yard) return null;
  // No trading the ship in with anything running or waiting, or anything (or anyone) aboard.
  const blocked = noTradeIn(g) ?? secondLoan(g);
  // At a class A yard: the choice of keeping the one flown, laid up (fleet.ts).
  const canKeep = yard.cls === "A";
  const keep = canKeep && yardKeep;
  // What is in the hold moves to the new ship: only if it fits. Kept, she keeps her hold, and the new ship's is empty.
  const buyWhy = (l: Listing): string | null => (keep ? secondShipTerms(g, yard, l).why : cannotTradeFor(g, l));
  // The ship picked (a used one's row, or the new-build list): its details, beside the ship the crew has now.
  const listingOf = (pick: string | null): Listing | null => {
    if (!pick) return null;
    const [kind, n] = pick.split(":");
    if (kind === "file") return yardFile;
    return kind === "used" ? yard.used[Number(n)] ?? null : yard.builds.includes(Number(n)) ? newListing(Number(n), yardSeed) : null;
  };
  return { yard, yardSeed, blocked, canKeep, keep, buyWhy, listingOf };
}
type Yard = NonNullable<ReturnType<typeof yardOf>>;

/** The ships laid up (fleet.ts): where, how long, what each costs, and taking one back or selling her at her berth. */
export function fleetHtml(d: Dealings): string {
  const { g, u, here } = d;
  const laidList = laidUp(g.ship);
  return laidList.length ? `<h3 class="top">Laid up <span class="m">your other ship${laidList.length === 1 ? "" : "s"}</span></h3>` + laidList.map((laid) => {
    const id = esc(laid.id);
    const days = daysLaidUp(g, laid), rt = reclaimTerms(g, here, laid.id), sale = parkedSale(g, laid.id), nos = noSale(g, laid.id);
    const berthEnds = addDays(laid.since, BERTH_DAYS);
    const dis = (why: string | null) => (why ? `disabled title="${esc(why)}"` : "");
    return `<div class="laidup">
      <p><b>${esc(laid.name)}</b> ${esc(laid.type)} at ${esc(laid.port)}, since ${laid.since} (${plural(days, "day")}).
        ${dayOf(g.date) < dayOf(berthEnds) ? `Berthing weekly until ${berthEnds}, then she is in the yard's store with nothing to pay.` : "Her berthing has ended: she is in the yard's store."}
        ${laid.loan ? "She carries the mortgage: its payments still fall due." : ""}
        ${days >= LAY_UP_DAYS ? "Taken back now, she goes through the annual overhaul first (two weeks in the yard)." : `Taken back within ${plural(LAY_UP_DAYS - days, "day")}, she flies at once; after that she needs the annual overhaul first.`}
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
          <span class="m">a delivery crew of ${dt.crew}: ${plural(dt.hire, "day")} to hire them, then ${plural(dt.jumps, "jump")}, here ${dt.due}. Wages ${cr(dt.wages)}, life support ${cr(dt.lifeSupport)}, fuel ${cr(dt.fuel)}, the yard's fee ${cr(dt.fee)}.</span>
          ${dt.why ? `<span class="loss">${esc(dt.why)}</span>` : ""}</p>`;
      })()}</div>`;
  }).join("") : "";
}

/** The details of the ship picked, beside the ship the crew has now. */
function shipDetail(d: Dealings, y: Yard, pick: string | null): string {
  const { g } = d;
  const { yard, keep, listingOf } = y;
  const l = listingOf(pick);
  if (!l) return `<p class="note">Pick a used ship's row, or a design from the list, for its details.</p>`;
  const built = l.ship.military, mil = yardCrew ?? built;
  const s = mil === built ? l.ship : shipOf(designText(l), l.name, mil);
  const row = (label: string, it: string, now: string) => `<tr><td>${label}</td><td>${it}</td><td class="now">${now}</td></tr>`;
  // Kept, the old ship keeps her additional shares; traded in, they go on.
  const pay = paymentFor(g, l.price, !yardKeep);
  const inFull = keep && !secondShipTerms(g, yard, l).mortgage;
  const yes = (b: boolean) => (b ? "yes" : "no");
  const crewText = (x: typeof s) => x.crew.map((c) => `${c.label}${c.count > 1 ? ` x${c.count}` : ""}`).join(", ") || "none";
  const quirks = l.quirks.map((q) => Object.values(QUIRKS).find((y) => y.id === q)!).map((x) => `<li><b>${esc(x.name)}</b>: ${esc(x.effect)}</li>`).join("");
  return `<h3>${esc(l.name)} <span class="m">${esc(s.type)}, ${l.isNew ? "built new" : `${l.age} years old, ${Math.round(l.discount * 100)}% off`}; the name comes with the ship (Settings can change it)</span></h3>
    <table class="trade shipdetail"><tr><th></th><th>This ship</th><th>The ${esc(SHIP.type)} now</th></tr>
      ${row("Price", cr(l.price), "")}
      ${row("Mortgage payment", inFull ? "none: paid for in full (the mortgage stays where it is)" : `${cr(pay.payment)} every four weeks${pay.shares ? `<span class="sub">${plural(pay.shares, "ship share")} carried over: ${cr(pay.sharesCr)} off what is lent</span>` : ""}`, `${cr(mortgageState(g).payment)}`)}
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
}

/** Buying a ship and keeping the one flown, laid up here: what becomes of the mortgage. */
function keepTerms(g: GameState): string {
  const stake = Object.values(g.ship.paidShares ?? {}).reduce((t, n) => t + n, 0);
  const onLaid = loanParked(g.ship);
  return !mortgageState(g).paidOff
    ? `<p>The ${esc(SHIP.type)} stays here, laid up${onLaid ? "" : ", and keeps her mortgage: its payments still fall due"}. ${onLaid ? `The ${esc(onLaid.type)} laid up at ${esc(onLaid.port)} carries the mortgage, so the` : "The"} new ship is paid for in full from the account (${cr(g.ship.credits)}).</p>`
    : `<p>The ${esc(SHIP.type)} stays here, laid up. She is paid off, so the new ship comes with the mortgage, and the crew's pooled ship shares count against it.${stake ? ` Their stake of ${plural(stake, "ship share")} in the ${esc(SHIP.type)} is bought back from the account first: ${cr(stake * 1_000_000)}.` : ""}</p>`;
}

/** The shipyard: the ships for sale, used and new, and the one picked. */
export function yardHtml(d: Dealings): string {
  const { g, here } = d;
  const y = yardOf(d);
  if (!y) return `<h3 class="top">Shipyard</h3><p class="note">${atMarket(g) ? `${esc(here.name)} has no shipyard: class A and B starports have one.` : "Dock at the highport or land at a class A or B starport to visit its shipyard."}</p>`;
  const { yard, yardSeed, blocked, canKeep, keep, buyWhy } = y;
  const ti = tradeIn(g);
  const noBuyOf = (l: Listing) => { const w = buyWhy(l); return w ? `disabled title="${esc(w)}"` : ""; };
  const quirkText = (l: Listing) => l.quirks.length ? l.quirks.map((q) => { const x = Object.values(QUIRKS).find((y) => y.id === q)!; return `<span title="${esc(x.effect)}">${esc(x.name)}</span>`; }).join(", ") : "none";
  const shipText = (l: Listing) => `<b>${esc(l.name)}</b> ${esc(l.ship.type)}<span class="m">${l.ship.tons} t · J-${l.ship.jump} · ${l.ship.thrust} G · ${l.ship.cargoCapacity} t hold</span>`;
  return `
    <h3 class="top">Shipyard at ${esc(here.name)} <span class="m">class ${yard.cls}</span></h3>
    ${canKeep ? `<p class="keepmode"><label><input type="radio" name="yardkeep" value="trade" ${keep ? "" : "checked"}> Trade the ${esc(SHIP.type)} in</label>
      <label><input type="radio" name="yardkeep" value="keep" ${keep ? "checked" : ""}> Keep her, laid up here</label>
      <span class="m">berthing for her first ${BERTH_DAYS} days, then stored free; taken back after ${LAY_UP_DAYS} days or more, she needs the annual overhaul first. Her fuel, hold and spares stay with her; the new ship's tanks and hold start empty.</span></p>` : ""}
    ${keep ? keepTerms(g) : `${blocked ? `<p class="loss">No trading the ${esc(SHIP.type)} in yet. ${esc(blocked)}</p>` : ""}
    <p>The ${esc(SHIP.type)} would fetch ${cr(ti.value)}${ti.repairs ? ` (${cr(ti.repairs)} taken off for the repairs she needs)` : ""}${ti.owed ? `, less ${cr(ti.owed)} still owed on its mortgage` : ""}${ti.sharesCr ? `, less ${cr(ti.sharesCr)} that ship shares paid of it (the ${plural(ti.shares, "share")} go to the new ship and come off its mortgage)` : ""}: <b class="${ti.net >= 0 ? "gain" : "loss"}">${ti.net >= 0 ? "" : "−"}${cr(Math.abs(ti.net))}</b> to the account. The new ship comes with a mortgage of its own.</p>`}
    ${yard.used.length ? `<table class="trade"><tr><th>Used</th><th class="num">Age</th><th class="num">Hull</th><th>Faults</th><th>Quirks</th><th class="num">Price</th><th></th></tr>
      ${yard.used.map((l, k) => `<tr class="pickable${yardPick === `used:${k}` ? " on" : ""}" data-shippick="used:${k}"><td>${shipText(l)}</td><td class="num">${l.age} yr</td><td class="num">${Math.round(l.condition * 100)}%</td>
        <td>${l.faults.length ? l.faults.map((f) => esc(FAULT_LABEL[f])).join(", ") : "none"}</td><td>${quirkText(l)}</td>
        <td class="num">${cr(l.price)}<span class="m">${Math.round(l.discount * 100)}% off · ${cr(paymentFor(g, l.price, !keep).payment)} a payment</span></td>
        <td class="num"><button type="button" class="small" data-buyship="${k}" ${noBuyOf(l)}>Buy</button></td></tr>`).join("")}</table>`
      : `<p class="note">No used ships for sale this period.</p>`}
    ${yard.builds.length ? `<p><label>Built new <select id="newship"><option value=""></option>${yard.builds.map((i) => { const l = newListing(i, yardSeed); return `<option value="${i}" ${yardPick === `new:${i}` ? "selected" : ""}>${esc(l.ship.type)} · ${l.ship.tons} t · J-${l.ship.jump} · ${cr(l.price)}</option>`; }).join("")}</select></label>
      <button type="button" class="small" id="buynew" ${(() => { const w = !yardPick?.startsWith("new:") ? "Pick a design first" : buyWhy(newListing(Number(yardPick.slice(4)), yardSeed)); return w ? `disabled title="${esc(w)}"` : ""; })()}>Buy new</button></p>` : `<p class="note">A class B yard builds no starships, only small craft and ships without jump drives.</p>`}
    <p><button type="button" class="small" id="yard-load">Design from a .ship file…</button>
      <input type="file" id="yard-file" accept=".ship,.json,application/json" hidden>
      <span class="m">a design saved from the ship designer, built new at its full price</span></p>
    ${yardFile ? (() => { const why = cannotBuild(yard, yardFile.ship); return `<p class="${yardPick === "file" ? "picked" : ""}"><span class="pickable${yardPick === "file" ? " on" : ""}" data-shippick="file"><b>${esc(yardFile.name)}</b> ${esc(yardFile.ship.type)} <span class="m">${yardFile.ship.tons.toLocaleString()} t · J-${yardFile.ship.jump} · ${yardFile.ship.thrust} G · ${yardFile.ship.cargoCapacity} t hold · ${cr(yardFile.price)}</span></span>
      <button type="button" class="small" id="buyfile" ${why ? `disabled title="${esc(why)}"` : noBuyOf(yardFile)}>Buy new</button>${why ? ` <span class="loss">${esc(why)}</span>` : ""}</p>`; })() : ""}
    <div id="shipdetail">${shipDetail(d, y, yardPick)}</div>
    <p class="note">Core Rulebook p188: class A yards build any ship; older ships come with a discount by age and quirks (hover a quirk for what it does). What is for sale changes every four weeks. Class A has a few well-kept ships, class B older ones needing repair.</p>`;
}

/** The shipyard's buttons: picking a ship, her crewing, buying, and the ships laid up. */
export function wireYard(b: HTMLElement, d: Dealings): void {
  const { u, here } = d;
  const y = yardOf(d);
  // The shipyard: picking a ship (a used one's row, or a design from the list) shows its details below, with the
  // ship herself under her name to turn and zoom (the user's, 13 December 2026).
  const fillDetail = () => {
    const detail = b.querySelector<HTMLElement>("#shipdetail");
    if (!detail || !y) return;
    detail.innerHTML = shipDetail(d, y, yardPick);
    const l = y.listingOf(yardPick), hull = l ? shipView(l.ship.type, l.ship.tons, designText(l)) : null;
    if (hull) detail.querySelector("h3")?.after(hull);
  };
  fillDetail();
  const pickShip = (pick: string | null) => {
    if (pick !== yardPick) yardCrew = null;
    yardPick = pick;
    for (const r of b.querySelectorAll<HTMLElement>("tr[data-shippick]")) r.classList.toggle("on", r.dataset.shippick === pick);
    fillDetail();
    const buyNew = b.querySelector<HTMLButtonElement>("#buynew");
    if (buyNew && y) {
      // Nothing running or waiting, no passengers, and the hold's contents fit the new ship.
      const why = !pick?.startsWith("new:") ? "Pick a design first" : y.buyWhy(newListing(Number(pick.slice(4)), y.yardSeed));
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
  onButton(b, (el) => {
    if (el.id === "yard-load") {
      b.querySelector<HTMLInputElement>("#yard-file")?.click();
    } else if (el.dataset.sendfor !== undefined) {
      const id = el.dataset.sendfor, p = laidUpShip(S.game!, id), dt = deliveryTerms(S.game!, u, here, id);
      if (!p || dt.why) return;
      if (!confirm(`Have the ${p.name} brought here from ${p.port}?

A delivery crew of ${dt.crew} flies her here in ${plural(dt.jumps, "jump")}, arriving ${dt.due}. ${cr(dt.cost)} now: wages ${cr(dt.wages)}, life support ${cr(dt.lifeSupport)}, fuel ${cr(dt.fuel)}, the yard's fee ${cr(dt.fee)}.

She stays laid up as she is: her dates and berthing carry over.`)) return;
      written(orderDelivery(S.game!, u, here, id));
    } else if (el.dataset.reclaim !== undefined || el.dataset.sellparked !== undefined) {
      const id = el.dataset.reclaim ?? el.dataset.sellparked!, p = laidUpShip(S.game!, id);
      if (!p) return;
      if (el.dataset.reclaim !== undefined) {
        const t = reclaimTerms(S.game!, here, id);
        if (!confirm(`Take the ${p.name} back and lay the ${SHIP.name} up here in her place?${t.overhaul ? `\n\nAfter ${daysLaidUp(S.game!, p)} days laid up she goes through the annual overhaul first: two weeks in the yard, ${cr(t.cost)}.` : ""}${lawNote()}`)) return;
        if (!written(reclaimShip(S.game!, here, id))) return;
        writeShipChoice({ design: p.design, name: p.name, military: p.military });
        location.reload();
      } else {
        const s = parkedSale(S.game!, id), left = leftAboard(S.game!, id);
        if (!confirm(`Sell the ${p.name} to the yard for ${cr(s.value)}?${s.owed ? `\n\n${cr(s.owed)} of it goes to the bank to settle her mortgage.` : ""}${s.sharesCr ? `\n\nShip shares paid ${cr(s.sharesCr)} of her price. They go on to the next ship, and the account ${s.net < 0 ? `makes up the ${cr(-s.net)} she falls short` : `gets ${cr(s.net)}`}.` : ""}${left ? `\n\nWhat is aboard her goes with her, and fetches nothing: ${left}. Take her back first to keep it.` : ""}`)) return;
        written(sellParked(S.game!, id));
      }
    } else if (el.dataset.buyship !== undefined || el.id === "buynew" || el.id === "buyfile") {
      const l = el.id === "buyfile" ? yardFile! : el.id === "buynew" ? newListing(Number(b.querySelector<HTMLSelectElement>("#newship")!.value), y!.yardSeed) : y!.yard.used[Number(el.dataset.buyship)]!;
      if (yardKeep && y!.yard.cls === "A") {
        // Keeping the ship flown, laid up here (fleet.ts).
        const t = secondShipTerms(S.game!, y!.yard, l);
        const sure = confirm(`Buy the ${l.name}, ${ageText(l)} ${l.ship.type}, for ${cr(l.price)}, and keep the ${SHIP.name}?\n\n`
          + `The ${SHIP.name} is laid up here with her fuel, hold and spares aboard: berthing for ${BERTH_DAYS} days, then stored free. `
          + (t.mortgage ? `The new ship comes with the mortgage.${t.stake ? ` The crew's stake of ${plural(t.stake, "ship share")} in the ${SHIP.name} is bought back for ${cr(t.pay)} and goes into it.` : ""}`
            : `The ${SHIP.name} keeps her mortgage; the new ship is paid for in full, ${cr(t.pay)}.`)
          + ` The new ship's tanks and hold are empty.${bedsNote(l.ship)}${l.faults.length ? ` It needs repairs: ${l.faults.map((f) => FAULT_LABEL[f]).join(", ")}.` : ""}${lawNote()}`);
        if (!sure) return;
        if (written(buySecondShip(S.game!, here, y!.yard, l))) { yardKeep = false; moveAboard(l); }
        return;
      }
      const ti = tradeIn(S.game!);
      const sure = confirm(`Buy the ${l.name}, ${ageText(l)} ${l.ship.type}, for ${cr(l.price)}?\n\n`
        + `The ${SHIP.type} goes to the yard for ${cr(ti.value)}${ti.owed ? `, ${cr(ti.owed)} of it to the bank` : ""}. ${ti.shares ? `The ${plural(ti.shares, "ship share")} in her (${cr(ti.sharesCr)}) go to the new ship and come off its mortgage. ${ti.net < 0 ? `The account makes up the ${cr(-ti.net)} the old one falls short. ` : ""}` : ""}`
        + `The new ship's mortgage starts on its price, the first payment in four weeks.${bedsNote(l.ship)}${l.faults.length ? ` It needs repairs: ${l.faults.map((f) => FAULT_LABEL[f]).join(", ")}.` : ""}${lawNote()}`);
      if (!sure) return;
      if (written(buyShip(S.game!, here, l))) moveAboard(l);
    }
  });
}
