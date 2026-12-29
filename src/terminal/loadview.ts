/**
 * Comms' freight, mail and passengers.
 */
import { onButton } from "./html";
import { cr, signed, esc, possessive, plural } from "../shared/text";
import { dayOf } from "../shared/calendar";
import { S } from "./session";
import { canTrade, cargoTons, FREIGHT_DAYS, boardingBlock, board, loadFreight, type Route } from "../shared/trade/market";
import { SHIP } from "../shared/ship";
import { berthsOf, stewardsOf, PASSAGES, PASSAGE_NAME, LUGGAGE_TONS, reviveChance, type Passage } from "../shared/trade/passengers";
import { moraleDM } from "../shared/payroll";
import { skillOf } from "../shared/skills";
import { contractsRefused } from "../shared/mortgage";
import { paxRepText, paxRepDM } from "../shared/trade/paxevents";
import { showMessage, written } from "./shell";
import type { Dealings } from "./dealings";

/** Freight and mail to each world within a jump. */
export function freightHtml(d: Dealings): string {
  const { aheadNote, atBase, free, modeBar, onView, routeMode, routePath, routes, trading, g, here } = d;
  if (atBase) {
    // Freight and mail go through the starport.
    return `<h3 class="top">Freight and mail</h3><p class="note">None at a corsair base: shippers and the post office deal through the starport.</p>`;
  }
  if (trading) {
    // Flagged by the bank: Imperial A and B starports' shippers and post office won't deal with the ship. Passengers
    // still come: only the freight and mail are left off.
    const refused = contractsRefused(g, here), shown = refused ? [] : onView(routes);
    return `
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
  return `<h3 class="top">Freight and mail</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport for freight and mail." : `${esc(here.name)} has no starport.`}</p>`;
}

/** Passengers: the berths and stewards at the top, then where people want to go, Local or Route like the market. */
export function passengersHtml(d: Dealings): string {
  const { aheadNote, atBase, free, modeBar, onView, routeMode, routePath, routes, trading, g, u, here } = d;
  const pax = g.ship.passengers ?? [], berths = berthsOf(g, S.crew);
  const stewards = stewardsOf(S.crew);
  const df = SHIP.designedFor;
  const n = { high: 0, middle: 0, basic: 0, low: 0 } as Record<Passage, number>;
  for (const p of pax) n[p.passage] += p.count;
  const holdBeds = Math.max(0, Math.floor(free / 2));
  // Each high passenger's luggage takes a ton, a middle's a tenth of one (playtest, 16 December 2026: the hold full, the sliders went back to 0 with no reason).
  const noLuggage = free < LUGGAGE_TONS.middle ? "no room in the hold for their luggage" : free < LUGGAGE_TONS.high ? "no room in the hold for a high passenger's luggage, 1 t" : "";
  const top = `<h3 class="top">Berths and stewards</h3>
    <dl class="berths">
      <dt>Staterooms</dt><dd><b>${berths.freeRooms}</b> free of ${berths.staterooms} <span class="m">the crew use ${berths.crewRooms}${SHIP.doubleOccupancy ? " (double occupancy)" : ""}, passengers ${berths.passengerRooms}${g.ship.crewInHold ? `; ${g.ship.crewInHold} of the crew sleep in the hold, 2 t each` : ""}</span>${berths.freeRooms || (SHIP.doubleOccupancy && !berths.passengerRooms) ? "" : `<span class="m">For more rooms: Engineering, Refits${SHIP.doubleOccupancy ? " can fit staterooms in the hold" : " can put the crew two to a room, free, or fit staterooms in the hold"}.</span>`}</dd>
      <dt>Takes</dt><dd>${!berths.freeRooms && !holdBeds ? `nobody more <span class="m">no stateroom free, and no room in the hold</span>` : `${plural(berths.freeRooms, "high or middle passenger")}${noLuggage ? ` <span class="loss">but ${noLuggage}</span>` : ""}, or ${berths.freeRooms * 2} basic <span class="m">${holdBeds ? `and ${holdBeds} more basic bedded down in the hold, 2 t each` : "no room for more in the hold"}</span>`}</dd>
      <dt>Low berths</dt><dd><b>${berths.freeLow}</b> free of ${berths.lowBerths}</dd>
      <dt>Stewards</dt><dd>${stewards.length ? stewards.map((m) => `${esc(m.name)} <span class="m">Steward ${Math.max(0, skillOf(m, "Steward"))}</span>`).join(", ") : `<span class="loss">nobody holds the steward post</span>`}</dd>
      <dt>They can take</dt><dd>${berths.stewards ? `<b>${berths.room.high}</b> more high <span class="m">or</span> <b>${berths.room.middle}</b> more middle <span class="m">a level of Steward looks after 10 high or 100 middle passengers; Steward 0, 10 middle</span>` : `<span class="loss">no high or middle passengers: they need a steward</span>`}</dd>
      <dt>Aboard</dt><dd>${PASSAGES.filter((p) => n[p]).map((p) => `${n[p]} ${p}`).join(", ") || "nobody"}</dd>
      <dt>Reputation</dt><dd><b>${paxRepText(g)}</b> <span class="m">${paxRepDM(g) ? `DM${signed(paxRepDM(g))} to high and middle passengers wanting passage` : "no DM to passengers wanting passage"}; good service raises it, poor service and trouble lower it, and it fades back over a few months</span></dd>
      ${df.high || df.middle || df.low ? `<dt>Designed for</dt><dd>${PASSAGES.filter((p) => p !== "basic" && df[p as "high" | "middle" | "low"]).map((p) => `${df[p as "high" | "middle" | "low"]} ${p}`).join(", ")} <span class="m">the ${possessive(esc(SHIP.type))} plan, which sized its stewards: a guide, not a limit</span></dd>` : ""}
    </dl>
    ${pax.length ? `<table class="trade"><tr><th>Passage</th><th class="num">Aboard</th><th class="num">Fare paid</th><th>For</th></tr>
      ${pax.map((p) => `<tr><td>${PASSAGE_NAME[p.passage]}<span class="m">from ${esc(u.byHex.get(p.from)?.name ?? p.from)}, ${p.boarded}</span></td><td class="num">${p.count}${p.inHold ? `<span class="m">${p.inHold} in the hold</span>` : ""}${p.inBrig ? `<span class="m">${p.inBrig} in the brig</span>` : ""}</td>
        <td class="num">${cr(p.fare)}</td><td>${esc(u.byHex.get(p.to)?.name ?? p.to)}<span class="m">${p.passage === "low" ? `revived on arrival: Routine (6+) Medic, INT, with their END; about ${Math.round(reviveChance(S.crew, SHIP.tl, moraleDM(g)) * 100)}% each` : p.mission && (p.captive || p.rescued) ? "leave when the job is reported" : "leave on docking or landing there"}</span></td></tr>`).join("")}</table>` : ""}`;
  if (!trading) return `${top}<h3>Wanting passage</h3><p class="note">${canTrade(here) ? "Dock at the highport or land at the starport to take on passengers." : `${esc(here.name)} has no starport.`}</p>`;
  const listed = onView(routes);
  const wanted = listed.filter(({ r }) => PASSAGES.some((p) => r.passengers[p]));
  const routeNote = aheadNote("Passengers", routes);
  const cell = (r: Route, k: number, p: Passage) => r.passengers[p]
    ? `<td class="num"><input type="range" class="slider pax" min="0" max="${r.passengers[p]}" step="1" value="0" data-proute="${k}" data-pax="${p}"><output>0</output> <span class="m">of ${r.passengers[p]} · ${cr(r.fares[p])} each</span></td>`
    : `<td class="num"><span class="m">none</span></td>`;
  const table = routeMode && !routePath ? "" : wanted.length ? `<table class="trade pax"><tr><th>Destination</th>${PASSAGES.map((p) => `<th class="num">${PASSAGE_NAME[p]}</th>`).join("")}<th></th></tr>
    ${wanted.map(({ r, k }) => `<tr><td><b>${esc(r.to.name)}</b><span class="m">${r.jumps === 1 ? `1 jump, ${r.parsecs} pc` : `${r.jumps} jumps (${r.legs.join(" + ")} pc)`} · ${r.label}</span></td>
      ${PASSAGES.map((p) => cell(r, k, p)).join("")}<td class="num"><button type="button" class="small" data-board="${k}">Board</button></td></tr>`).join("")}</table>`
    : `<p class="note">${listed.length ? "Nobody wants passage to these worlds this period." : routeMode ? "No starport at the next stop on the route." : `No starport within one jump.`}</p>`;
  return `${top}<h3>Wanting passage from ${atBase ? "the corsair base" : esc(here.name)}</h3>${modeBar}${routeNote}${table}
    ${listed.length > wanted.length ? `<p class="m">${listed.length - wanted.length} more within reach with nobody wanting passage this period.</p>` : ""}
    <details class="why how"><summary>How this works</summary><p class="note">Passengers: fares are the book's for each jump on the way, added up, paid on boarding, less their life support (Cr500 each in a stateroom, Cr100 in a low berth). High and middle passage take a stateroom each, basic two to a stateroom (or, once they are full, two tons of the hold each), low a low berth; high passengers bring a ton of luggage each and middle passengers 100 kg, in the hold. High and middle passengers need stewards: a level of Steward looks after 10 high or 100 middle passengers, Steward 0 after 10 middle. They leave when you dock or land at their world. The traffic is the book's roll for each passage, with the route's DM: it changes each period.</p></details>`;
}

/** The sliders and buttons that load freight and mail and board passengers. */
export function wireLoads(b: HTMLElement, d: Dealings): void {
  const { free, routes, here } = d;
  // The sliders stop where the ship can't take more: freight and mail, the room in the hold, all the destinations'
  // together; passengers, every class and destination together, as boarding would check them (market.ts
  // boardingBlock): the staterooms the high, middle and basic share, the stewards, the low berths, the hold.
  const clampSlider = (el: HTMLInputElement) => {
    const g = S.game!, room = SHIP.cargoCapacity - cargoTons(g);
    const value = (x: HTMLInputElement) => (x === el ? 0 : x.type === "checkbox" ? (x.checked ? Number(x.dataset.tons) : 0) : Math.floor(Number(x.value) || 0) * Number(x.dataset.tons ?? 1));
    let v = Math.floor(Number(el.value) || 0);
    if (el.dataset.route !== undefined) {
      const others = [...b.querySelectorAll<HTMLInputElement>("input[data-route]")].reduce((t, x) => t + value(x), 0);
      if (el.type === "checkbox") { if (el.checked && others + Number(el.dataset.tons) > room) el.checked = false; return; }
      v = Math.max(0, Math.min(v, Math.floor(room - others)));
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
  });  // The tons chosen for each destination against the room in the hold.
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
  onButton(b, (_el, set) => {
    if (set.board) {
      const k = Number(set.board);
      const want = {} as Record<Passage, number>;
      for (const p of PASSAGES) want[p] = Math.max(0, Math.floor(Number(b.querySelector<HTMLInputElement>(`input[data-proute="${k}"][data-pax="${p}"]`)?.value) || 0));
      if (!PASSAGES.some((p) => want[p])) showMessage("Nobody picked: slide how many of each to take, then Board.");
      else written(board(S.game!, here, routes[k]!, want, S.crew));
    } else if (set.load) {
      const k = Number(set.load);
      const tons = Math.max(0, Math.floor(Number(b.querySelector<HTMLInputElement>(`input[data-freight][data-route="${k}"]`)?.value) || 0));
      const mail = !!b.querySelector<HTMLInputElement>(`input[type=checkbox][data-route="${k}"][value=mail]:checked`);
      if (tons || mail) written(loadFreight(S.game!, here, routes[k]!, tons, mail));
    }
  });
}
