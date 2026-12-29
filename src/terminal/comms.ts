/**
 * Comms: the market, freight and passengers, contacts and missions, and the shipyard's ships.
 */
import { cr, signed, esc, possessive } from "../shared/text";
import { courtFirst } from "../shared/tasks";
import { periodOf } from "../shared/calendar";
import { S } from "./session";
import { hereOf } from "../shared/whereabouts";
import { canTrade, setLocalBroker } from "../shared/trade/market";
import { SHIP } from "../shared/ship";
import { body, sidePanel } from "./html";
import { V, type CommsPanel } from "./view";
import { portFeature, portEvent } from "../shared/ports";
import { answerComplaint } from "../shared/trade/paxevents";
import { complaintHolds } from "../shared/course";
import { askedAbout } from "../shared/tipoff";
import { show, content } from "./shell";
import { atStation } from "./atstation";
import { portLines } from "./fuelview";
import { logLine } from "./logicons";
import { writeGame } from "../shared/store";
import { pickView, dealings, type Dealings } from "./dealings";
import { marketHtml, holdHtml, wireGuides, wireMarket } from "./marketview";
import { freightHtml, passengersHtml, wireLoads } from "./loadview";
import { wireBlack } from "./blackview";
import { wireStolen } from "./stolenview";
import { relicsHtml, wireRelics } from "./relicsview";
import { contactsHtml, marqueSide, contactsSide, wireContacts } from "./contactsview";
import { fleetHtml, yardHtml, wireYard } from "./yardview";
import { askNavyEscort, navyEscortAsk } from "../shared/escort";
import { honourCardsHtml, wireHonourCards } from "./honourcards";

export function comms(): () => void {
  const g = S.game!, u = S.universe!, here = hereOf(u, g), d = dealings(g, u, here);
  const { dealer, hired, laneHere, laneNote, local, ours, port, trading, used, routeKey } = d;
  // The panels: the open trades first, then the contacts and black market (letters of marque are on Admin's Law tab).
  const hold = holdHtml(d);
  const panels: { id: CommsPanel; label: string; html: string; wire: ((b: HTMLElement, d: Dealings) => void)[] }[] = [
    { id: "market", label: "Market", html: `${relicsHtml(d)}${marketHtml(d)}${hold}`, wire: [wireGuides, wireMarket, wireStolen, wireRelics] },
    { id: "freight", label: "Freight and mail", html: `${freightHtml(d)}${hold}`, wire: [wireGuides, wireMarket, wireStolen, wireLoads] },
    { id: "passengers", label: "Passengers", html: passengersHtml(d), wire: [wireLoads] },
    { id: "yard", label: "Shipyard", html: fleetHtml(d) + yardHtml(d), wire: [wireYard] },
    { id: "black", label: "Contacts", html: contactsHtml(d), wire: [wireGuides, wireBlack, wireStolen] },
  ];
  const shown = panels.find((x) => x.id === V.commsPanel) ?? panels[0]!;
  // A passenger's demand for a refund, waiting on the captain (paxevents.ts).
  const pc = g.ship.paxComplaint;
  const complaintHtml = pc ? `<div class="event court"><p class="world"><b>A passenger complains</b></p>
    <p>At ${esc(u.byHex.get(pc.at)?.name ?? pc.at)}, ${esc(pc.who)} ${esc(pc.why)}, and demands ${cr(pc.refund)} back.</p>
    <p><button type="button" class="act" data-complaint="grant" ${g.ship.credits < pc.refund ? `disabled title="The account holds ${cr(g.ship.credits)}"` : ""}>Refund ${cr(pc.refund)}</button>
      <button type="button" class="small danger" data-complaint="refuse">Refuse</button>
      <span class="m">refusing costs the ship's name with passengers; refunding wins a little of it back</span></p>
    ${complaintHolds(g) ? `<p class="m">The ship can't leave port until it's answered.</p>` : ""}</div>` : "";
  // Somebody in port has been asking about a rich cargo (tipoff.ts).
  const asked = askedAbout(g, S.crew, here, u);
  const askedHtml = asked ? `<div class="event"><p class="world"><b>We have been asked about</b></p><p>${esc(asked)}</p></div>` : "";
  const b = body(`<nav class="subtabs">${panels.map((x) => `<button type="button" data-panel="${x.id}" class="${x.id === shown.id ? "on" : ""}">${x.label}</button>`).join("")}</nav>
    ${complaintHtml}${askedHtml}${honourCardsHtml(g, S.crew)}${shown.html}`);
  for (const wire of shown.wire) wire(b, d);
  for (const t of b.querySelectorAll<HTMLButtonElement>("button[data-mode-view]")) {
    t.addEventListener("click", () => { pickView(t.dataset.modeView as "local" | "route", routeKey); show("comms"); });
  }
  for (const t of b.querySelectorAll<HTMLButtonElement>("nav.subtabs button")) {
    t.addEventListener("click", () => { V.commsPanel = t.dataset.panel as CommsPanel; show("comms"); });
  }
  // Medals and Scout training owed to the crew (honourcards.ts): a choice waiting, nothing held up by it.
  wireHonourCards(b, () => show("comms"));
  for (const btn of b.querySelectorAll<HTMLButtonElement>("button[data-complaint]")) {
    btn.addEventListener("click", () => { writeGame(answerComplaint(S.game!, btn.dataset.complaint === "grant")); show("comms"); });
  }
  const side = V.commsPanel === "black" ? sidePanel("Contacts", contactsSide(d)) : sidePanel("Comms", `
    ${atStation("comms")}
    ${marqueSide(d)}
    ${(() => { const n = navyEscortAsk(g, u); return n ? `<h3>The Navy</h3><p><button type="button" class="act" id="navy-escort" ${n.why ? `disabled title="${esc(n.why)}"` : ""}>Ask for the Navy's escort</button>
      <span class="m">${esc(n.why ?? "Once a year: a Patrol Corvette sees us as far as a port in the next system we jump to, and fights pirates and raiders beside us.")}</span></p>` : ""; })()}
    <h3>Dealing</h3>
    <p>${esc(dealer.name)} deals for the ship (${signed(dealer.dm)} on the price roll${dealer.cut ? `, takes ${dealer.cut * 100}%` : ""}).</p>
    ${canTrade(here) ? `<p>Trade lanes: ${esc(laneHere.label)} <span class="m">${laneNote(laneHere)}</span></p>` : ""}
    ${canTrade(here) && (portFeature(here) || portEvent(here, periodOf(g.date))) ? `<h3>The starport</h3>${portLines(here, g, true)}${port !== here.at ? `<p class="note">These are ${possessive(esc(here.name))} main starport's: not this one's.</p>` : ""}` : ""}
    ${trading ? `<label class="opt"><input type="checkbox" id="hire-broker" ${hired ? "checked" : ""}> Hire a local broker
      <span class="m">Broker ${local.skill}, +2 for local knowledge (${signed(local.dm)} in all), takes 10% of every deal at ${esc(here.name)} this period. ${local.dm > ours.dm ? "Better than the crew's." : "No better than the crew's."}</span></label>` : ""}
    <h3>Hold</h3><dl><dt>Capacity</dt><dd>${SHIP.cargoCapacity} t</dd><dt>Loaded</dt><dd>${used} t</dd><dt>Credits</dt><dd>${cr(g.ship.credits)}</dd></dl>
    <h3>Log</h3>${g.ship.log?.length ? `<ol class="log">${g.ship.log.slice(0, 12).map((l) => logLine(l, esc)).join("")}</ol><p class="note">The full log is in Admin.</p>` : `<p class="note">Nothing yet.</p>`}`);
  for (const root of [b, side]) wireContacts(root, d);
  // The Navy's escort (escort.ts), once a year where we are a hero to the Navy.
  side.querySelector<HTMLButtonElement>("#navy-escort")?.addEventListener("click", () => { writeGame(askNavyEscort(S.game!, u)); show("comms"); });
  side.querySelector<HTMLInputElement>("#hire-broker")?.addEventListener("change", (e) => {
    writeGame(setLocalBroker(S.game!, here, (e.target as HTMLInputElement).checked, port));
  });
  // A case waiting before a court: no dealing, hiring or asking round until it is heard (playtest, 16 December 2026).
  const court = courtFirst(g);
  if (court) {
    for (const el of [b, side].flatMap((root) => [...root.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>("button, input, select")])) {
      // A complaint, a medal, training and looking at a contract are no dealing with the port.
      if (!el.closest("nav.subtabs, [data-complaint], [data-medal], [data-medal-pick], [data-medal-go], [data-train], [data-train-pick], [data-train-go], button[data-mpick]")) { el.disabled = true; el.title = court; }
    }
    b.querySelector("nav.subtabs")?.insertAdjacentHTML("afterend", `<p class="loss">${esc(court)}: no dealing until then.</p>`);
  }
  content.append(b, side);
  return () => {};
}
