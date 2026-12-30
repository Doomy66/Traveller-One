/**
 * Piloting: the system map, where the ship is, and where she can go.
 */
import { viewAndSide } from "./html";
import { identified } from "../shared/sensing";
import { inCompany } from "../shared/escort";
import { signed, esc, cr, possessive } from "../shared/text";
import { S } from "./session";
import { V } from "./view";
import { content, switchTo, written } from "./shell";
import { favourFor, favourFreesShip } from "../shared/trade/market";
import { clockHours, periodOf } from "../shared/calendar";
import { spot } from "../shared/whereabouts";
import { starportOf } from "../shared/starport";
import { portSecurityOf } from "../shared/bases";
import { centreOf, isStation, type Body } from "../shared/bodies";
import { lackNote, fuelButtons, fuelSplit, wireFuel } from "./fuelview";
import { mountSystemView, frameCourse } from "./systemview";
import { progress, positionOf, manoeuvre, destination, LOCAL_KM, clearHere, describe, pathState } from "../shared/travel";
import { SHIP } from "../shared/ship";
import { exiledFrom, checkChance } from "../shared/trade/contraband";
import { inspectionChance } from "../shared/trade/inspection";
import { travelLabel } from "@planethex/gen/travel";
import { DIG_DAYS_DICE, digFree, onWater } from "../shared/landing";
import { portFeature, portEvent } from "../shared/ports";
import { beltPilotHtml } from "./prospectview";
import { siteLoc } from "./helm";
import { beltScanOf, fieldLoc, fieldOf, siteHere } from "../shared/prospect";
import { authorityText, watchText, watchElsewhere, nameDM, nameText, portLawOf } from "../shared/law";
import { prizeCourtHere, prizeAward, jobOver, courtDice, courtTime } from "../shared/marque";
import { chaseHtml, missionShipHtml, hailHtml, wireMissionShip, wireChase } from "./contacts";
import { prizeVerb, prizeCargoValue } from "./lawview";
import { contactAt, contactsIn } from "../shared/traffic";
import { rangeBand, kmText, kmBetween } from "../shared/distance";
import { atStation } from "./atstation";
import { busyText, holdsShip, doing } from "../shared/tasks";
import { comingText, loadingLoot } from "../shared/basedefence";
import { whenOf, later, now } from "../shared/gameclock";
import { writeGame } from "../shared/store";
import { preparation, prepareForTakeOff, type Preparation } from "../shared/takeoff";
import { ROUTE_TARGET_KEY } from "../shared/keys";
import { type Chart, chartOf, type Courses, coursesFrom, wireCourses } from "./courses";
import { sosHtml, eventsHtml, wireEvents } from "./pilotevents";
import { mapOptions, corsairRow, installationRows, ruinRow } from "./pilotmap";
import { bodyHead, bodyRows, systemRows, scannedRow } from "./bodyrows";
import { systemFinder, wireSystemFinder, systemBrowser } from "./systembrowser";

/** A body picked on the map: what is known of it, and the courses there. */
function bodyInfo(c: Chart, q: Courses, b: Body): string {
  const { highport, g, shipAt, here, system, bodies } = c;
  const { go, wildHtml, canLand } = q;
  const dist = kmBetween(b, shipAt);
  const actions = [
    !isStation(b) ? go({ mode: "orbit", body: b.key }, b.kind === "belt" ? `Go to ${esc(b.name)}` : `Orbit ${esc(b.name)}`) : "",
    canLand(b) ? go({ mode: "landed", body: b.key }, `Land at ${esc(b.name)} starport`) : "",
    (b.kind === "highport" || (b.main && highport)) ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport!.name)}`) : "",
    b.kind === "naval" || b.kind === "scout" ? go({ mode: "docked", body: b.key }, `Dock at ${esc(b.name)}`) : "",
    wildHtml(b),
  ].join("");
  const portNote = canLand(b) ? "" : b.main && portFeature(here)?.noDownport ? " <span class=\"m\">no downport: ships dock at the highport</span>" : " <span class=\"m\">needs a streamlined or partially streamlined hull</span>";
  return `
    ${bodyHead(b)}
    <dl>
      ${bodyRows(system, bodies, b, portNote, `<dt>From ship</dt><dd>${dist < 1 ? "here" : kmText(dist)}</dd>`)}
    </dl>
    ${actions}
    ${b.kind === "belt" ? beltPilotHtml(g, b, (s) => go(siteLoc(b, s, beltScanOf(g, g.at, b.key)), `Travel to ${esc(s.name)}`), go(fieldLoc(b, fieldOf(g, b)), `Go to ${esc(fieldOf(g, b).name)}`)) : ""}`;
}

/** The main starport: what it has, its law, and how we stand with it. */
function portInfo(c: Chart): string {
  const { u, g, here } = c;
  const port = starportOf(here.uwp, here.seed);
  return `
    <dl>
      <dt>Class</dt><dd>${port.cls} <span class="m">${port.quality}</span></dd>
      <dt>Highport</dt><dd>${port.highport ? "yes, in synchronous orbit" : port.cls === "X" ? "no starport" : "no, downport only"}</dd>
      <dt>Fuel</dt><dd>${port.fuel}${lackNote(here, "fuel")}</dd>
      <dt>Shipyard</dt><dd>${port.shipyard}${lackNote(here, "shipyard")}</dd>
      <dt>Repairs</dt><dd>${port.repair}${lackNote(here, "repairs")}</dd>
      ${(() => { const f = portFeature(here), e = portEvent(here, periodOf(g.date));
        return `${f ? `<dt>Feature</dt><dd>${esc(f.name)} <span class="m">${esc(f.text)}</span></dd>` : ""}${e ? `<dt>This month</dt><dd>${esc(e.name)} <span class="m">${esc(e.text)}</span></dd>` : ""}`; })()}
      ${here.bases ? `<dt>Bases</dt><dd>${esc(here.bases)}</dd>` : ""}
      <dt>Authority</dt><dd>${esc(authorityText(here))}</dd>
      <dt>Watch lists</dt><dd>${(() => { const w = watchText(g, here); return w ? `<span class="loss">${esc(w)}</span>` : "not on them"; })()}${watchElsewhere(g, here).map((e) => `<br><span class="m">${esc(e.name.replace(/^the /, "The "))}: ${esc(e.text)}</span>`).join("")}</dd>
      ${g.ship.pirateName ? `<dt>Our name</dt><dd>${(() => { const dm = nameDM(g); return dm ? `<span class="${dm < 0 ? "gain" : "loss"}">${esc(nameText(g))}</span> <span class="m">DM${signed(dm)} on the authorities' response to an attack; merchants we call on to heave to are ${dm < 0 ? "readier" : "less ready"} to</span>` : `${esc(nameText(g))} <span class="m">as pirates: how our known attacks went decides it</span>`; })()}</dd>` : ""}
      <dt>Law Level</dt><dd>${here.profile.law}${exiledFrom(g, here) ? ` <span class="loss">we are exiled from ${esc(here.name)}</span>` : ""}</dd>
      ${"ABCDE".includes(here.uwp.charAt(0)) ? `<dt>Port law</dt><dd>Law Level ${portLawOf(here)}, ${esc(portSecurityOf(here).name)}${portSecurityOf(here).force ? ` <span class="m">${Math.round(inspectionChance(g, here, u) * 100)}% chance of an inspection each time we arrive, and ${Math.round(checkChance(g, here, u) * 100)}% of a police check</span>` : ""}</dd>` : ""}
    </dl>`;
}

/** What there is to do before she leaves (takeoff.ts), for the next jump marked in Astrogation. */
const readying = (c: Chart): Preparation | null => {
  let picked: string | null = null;
  try { picked = localStorage.getItem(ROUTE_TARGET_KEY); } catch { /* no storage */ }
  return preparation(S.game!, c.u, c.here, c.at, c.main, picked);
};

/** Prepare for Take Off, docked or landed: what it will do on the button, and why in its tooltip; disabled with nothing to do. */
function readyHtml(p: Preparation | null): string {
  if (!p) return "";
  const does = p.why ? "" : [p.fuel ? ` · ${p.fuel.label} · ${p.fuel.timeText}` : "", p.held.length ? ` · fast-forward ${travelLabel(p.hours)}` : ""].join("");
  const title = p.why ?? [p.fuel ? `Fill the tanks: ${p.to ? `the jump to ${p.to.name}` : `a jump-${p.pc} (no jump marked in Astrogation)`} takes ${p.need} t` : "", p.held.length ? `Wait for: ${p.held.join(", ")}` : ""].filter(Boolean).join(". ");
  return `<button type="button" class="act" id="prepare" ${p.why ? "disabled " : ""}title="${esc(title)}">Prepare for Take Off${esc(does)}</button>`;
}

/** What can be done from where the ship is now. */
function actionsHere(c: Chart, q: Courses): string {
  const { u, main, highport, g, loc, at, round, trip, clearPlace, fuel, here, system, bodies } = c;
  const { go, clearUnderWay, markHere, wildOk, wildHere, canLand, baseDocks, backToHer } = q;
  // Holding at a prospecting site (prospect.ts): survey it, mine it.
  const atSite = trip ? null : siteHere(g);
  const siteHtml = atSite ? `<p class="note">At ${esc(atSite.site.name)}, ${esc(atSite.scan.belt)}: prospecting and mining are on Sensors' Belt tab.</p>` : "";
  // Keeping station beside a ship (chase.ts): a day at a time, with no arrival to give (playtest: "arrives in 24.0 h" while
  // the log said we were alongside).
  const station = trip?.escort && !trip.escort.off1 && g.ship.target ? g.ship.target : null;
  const company = trip || g.ship.jump ? "" : inCompany(g) ?? "";
  return eventsHtml(c, q) + siteHtml + (company ? `<p class="note">${esc(company)}</p>` : "") + (trip && station ? `
    <p class="world"><b>Keeping station ${kmText(Math.hypot(...trip.escort!.off0))} off the ${esc(station.name)}</b></p>
    <p class="note">She sets the course: we stay beside her until we close in, hail her or break off, or she docks, lands or jumps out.</p>` : trip ? `
    <p class="world"><b>${esc(manoeuvre(trip, bodies) ?? `Under way to ${destination(trip.to, bodies)}`)}</b></p>
    <dl><dt>Arrives</dt><dd>${whenOf(later(g, trip.hours * (1 - progress(trip))))}</dd><dt>To go</dt><dd id="eta"></dd></dl>
    <p class="note">The bridge HUD can fast-forward to arrival. To change course, pick somewhere else: the ship kills its speed first, so the times include that.</p>
    ${trip.km >= LOCAL_KM && trip.from.mode !== "space" ? go(trip.from, `Turn back: ${esc(destination(trip.from, bodies))}`) : ""}
    ${clearUnderWay()}
    ${backToHer()}
    ${highport ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport.name)}`) : ""}
    ${main && canLand(main) ? go({ mode: "landed", body: main.key }, `Land at ${esc(main.name)} starport`) : ""}
    ${baseDocks()}` : [
    loc.mode === "landed" && g.ship.stuck ? `<p class="loss">${onWater(g) ? "Holed and low in the water after the crash: she can't lift off until she is pumped out." : "Stuck fast after the crash landing: she can't lift off until she is dug free."}</p>
      <button type="button" class="act" id="digfree" ${doing(g, "dig") ? "disabled" : ""}>${onWater(g) ? "Pump her out" : "Dig her free"} · ${DIG_DAYS_DICE}D days</button>` : "",
    loc.mode === "landed" && !g.ship.stuck ? go({ mode: "orbit", body: at.key }, `Lift off to orbit${g.ship.tilt ? ` (tilted: DM-${g.ship.tilt} to the Pilot check)` : ""}`) : "",
    loc.mode === "docked" ? go({ mode: "orbit", body: round.key }, `Undock to orbit round ${esc(round.name)}`) : "",
    backToHer(),
    !clearHere(loc, system, bodies) ? go(clearPlace, "Travel clear of the jump shadows") : "",
    // The main starport, wherever the ship is in the system: its highport, and its downport (a belt's is on one of its rocks).
    highport ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport.name)}`) : "",
    main && canLand(main) ? go({ mode: "landed", body: main.key }, `Land at ${esc(main.name)} starport`) : "",
    baseDocks(),
    // Wild Refuel where it's allowed: on the world or moon the ship is at (in orbit, docked over it, or landed at its
    // starport: a hop out to the wilds, the user's To do of 20 December 2026), else the main world. Only where it can be
    // done: the reasons it can't are on the body's own panel (click it on the map).
    wildHere([round, main].find((b) => b && !isStation(b) && wildOk(b)) ?? null),
    markHere(),
    // A prize that can be handed in here (the user's, 15 December 2026: missed at the foot of the Law tab).
    ...(g.ship.prizes ?? []).filter((p) => !prizeCourtHere(g, here, p)).map((p) => `<button type="button" class="act" data-icon="⚖️" data-prizecourt="${esc(p.id)}">${prizeVerb(p)} the ${esc(p.type)} ${esc(p.name)} · ${courtTime(courtDice(g, u, here, p))} · ${cr(prizeAward(g, p, prizeCargoValue(g, u, here)).total)}</button>`),
    // A prize whose job is over: nobody waits for her (playtest, 18 December 2026: it was only on Admin's Law tab).
    ...(g.ship.prizes ?? []).filter((p) => jobOver(g, p)).map((p) => `<button type="button" class="act" data-prizego="${esc(p.id)}" title="Her prize crew come back aboard, and she goes her way">Let the ${esc(p.type)} ${esc(p.name)} go: the job she was taken for is over</button>`),
    g.ship.held ? `<p class="loss">Held by the port authority: the ship is on its black list.</p>
      <button type="button" class="act" id="payfine" ${g.ship.credits >= g.ship.held.fine ? "" : "disabled title=\"Not enough credits\""}>Pay the fine · ${cr(g.ship.held.fine)}</button>${favourFor(g, u) ? `
      <button type="button" class="act" id="favourfine" title="The hold ends and the fine is waived (one of our Admiral's favours in this polity)">Call in an Admiral's favour</button>` : ""}` : "",
    comingText(g) ? `<p class="loss">${esc(comingText(g))}</p>` : "",
    loadingLoot(g) ? `<button type="button" class="act" id="stoploading" title="What is aboard already is ours; the rest stays behind">Stop loading and leave the rest</button>` : "",
    g.ship.busy ? `<p class="note">Busy: ${esc(busyText(g))}. ${holdsShip(g) ? "The ship cannot leave until it is done; the bridge HUD can fast-forward." : "The plot is finished on the way if the ship sets off."}</p>` : "",
    fuelButtons(fuel),
  ].join(""));
}

/** A ship in the traffic now, by id (the target on her fixed course). */
const contactById = (c: Chart, id: string) => contactsIn(c.u, c.here, c.bodies, now(S.game!)).find((x) => x.id === id);

/** A ship picked on the map: what is known of her; target her, chase her, close in, or let her go. */
function contactInfo(chart: Chart, id: string): string | null {
  const { shipNow, system, bodies } = chart;
  const gNow = S.game!, tg = gNow.ship.target, isTarget = tg?.id === id && tg.at === gNow.at;
  const c = contactById(chart, id);
  // Gone from the traffic: nothing selected any more.
  if (!c) { V.pilotContact = null; return null; }
  const hr = clockHours(now(gNow));
  const km = kmBetween(shipNow(), contactAt(gNow, c, system, bodies, hr));
  const known = identified(c, km, gNow, S.crew);
  const act = chaseHtml(gNow, c);
  return `<p class="world"><b>${known ? esc(c.name) : "Unidentified ship"}</b>${known ? ` <span class="m">${esc(c.kind)}, ${c.tons} t</span>` : ""}${isTarget ? ` <span class="m">targeted</span>` : ""}</p>
    <dl><dt>From ship</dt><dd>${kmText(km)} <span class="m">${rangeBand(km)}</span></dd>
      <dt>Doing</dt><dd>${known ? esc(c.mission) : "unknown"}</dd>
      <dt>Drive</dt><dd>${c.thrust ? "lit" : "cold"}</dd>
      <dt>Transponder</dt><dd>${c.transponder ? "on" : "off"}</dd></dl>
    ${act}${missionShipHtml(gNow, c)}`;
}

/** The station: the system's map, and beside it where the ship is and where she can go. */
export function piloting(): () => void {
  // Looking at another system's map: the browser, not the ship's own.
  if (V.pilotView && V.pilotView !== S.game!.at) {
    const other = S.universe!.byHex.get(V.pilotView);
    if (other) return systemBrowser(other);
  }
  V.pilotView = null;
  const c = chartOf(S.universe!), q = coursesFrom(c);
  const { g, loc, round, trip, clear, shadowNames, fuel, here, system, names, bodies } = c;
  const { view, side } = viewAndSide(content);

  const actions = actionsHere(c, q);
  const showEta = () => {
    const el = side.querySelector("#eta");
    if (el && trip) el.textContent = travelLabel(trip.hours * (1 - progress(trip)));
  };

  const render = (sel: Body | null) => {
    const picked = sel ? bodyInfo(c, q, sel) : V.pilotContact ? contactInfo(c, V.pilotContact) : null;
    side.innerHTML = `
      <h2>Piloting</h2>
      ${readyHtml(readying(c))}
      ${atStation("piloting")}
      ${sosHtml(S.game!)}
      ${hailHtml(S.game!)}
      ${S.game!.ship.chase && S.game!.ship.target ? `<p>Chasing the ${esc(S.game!.ship.target.name)}. <button type="button" class="small" data-chaseoff="1">Break off the chase</button></p>
        <p class="m">Or set another course: that gives her up too.</p>
        ${(() => { const her = sel || V.pilotContact === S.game!.ship.target.id ? undefined : contactById(c, S.game!.ship.target.id); return her ? missionShipHtml(S.game!, her) : ""; })()}` : ""}
      ${actions}
      ${picked ? `<h3>Selected</h3>${picked}` : ""}
      <h3>Ship</h3>
      ${trip ? "" : `<p class="world"><b>${esc(describe(loc, bodies))}</b></p>`}
      <dl>
        ${installationRows(here)}${corsairRow(here.at, bodies, true)}${ruinRow(here.at, bodies, true)}
        <dt>Shadows</dt><dd>${clearHere(loc, system, bodies) ? "clear of them all" : `inside ${shadowNames}; clear ${kmText(clear.km)} out, any way`}</dd>
        <dt>Thrust</dt><dd>${SHIP.thrust} G <span class="m">${esc(SHIP.type)} manoeuvre drive</span></dd>
        <dt>Fuel</dt><dd>${Math.round(g.ship.fuel)} of ${SHIP.fuelCapacity} t${fuelSplit(g)}</dd>
        <dt>Credits</dt><dd>${cr(g.ship.credits)}</dd>
        ${trip ? "" : scannedRow(round, true)}
      </dl>
      <h3>System</h3>
      ${systemRows(system, names, bodies)}
      <h3>Starport at ${esc(here.name)}</h3>${portInfo(c)}
      ${systemFinder()}
      ${picked ? "" : `<h3>Go somewhere</h3><p class="note">Click a world, gas giant, moon or the highport to go there: into orbit, to land at its starport, or to dock; or a ship, to chase her. Moons and the highport show once zoomed in.</p>`}
      <p class="note">System generated by PlanetHex from ${possessive(esc(here.name))} seed and published profile, as at ${whenOf(g)}. Moon orbits and the highport are placed by the game.</p>`;
    wireCourses(side, bodies);
    // The picked ship: target her, intercept her, close in, break off, drop her; and our answer to her hail (shared with Sensors).
    wireMissionShip(side);
    wireChase(side, () => render(null), (r) => {
      const tg = r.ship.target!, ch = r.ship.chase!;
      frameCourse(positionOf(spot(tg.track.frame, pathState({ ...ch.path!, t0: 0 }, ch.hours!, ch.hours!).p), system, bodies));
    }, () => switchTo("sensors"));
    wireFuel(side, fuel);
    side.querySelector("#prepare")?.addEventListener("click", () => { const p = readying(c); if (p) written(prepareForTakeOff(S.game!, S.crew, p)); });
    wireSystemFinder(side);
    wireEvents(side, c);
    // Dig a stuck ship free (landing.ts, house rule): 2D days of digging and shoring, a task the HUD can fast-forward.
    // A held ship freed by an Admiral's favour (market.ts favourFreesShip): the hold ends, the fine waived.
    side.querySelector<HTMLButtonElement>("#favourfine")?.addEventListener("click", () => written(favourFreesShip(S.game!, c.u)));
    side.querySelector<HTMLButtonElement>("#digfree")?.addEventListener("click", () => {
      writeGame(digFree(S.game!));
    });
  };

  render(null);
  showEta();
  V.tickPanel = showEta;
  // A body clicked is the Planet tab's too (the user's, 23 December 2026: it changed only sometimes); not one the map
  // only shows again as it is drawn, or an old pick would come back over a course set since.
  let drawn = false;
  const onSelect = (b: Body | null) => { if (drawn) { V.planetPick = b ? { at: g.at, body: centreOf(b).key } : null; if (b) V.sensorsTarget = null; } render(b); };
  const unmount = mountSystemView(view, system, bodies, { ...mapOptions(c), onSelect, onContact: (id) => { V.pilotContact = id; if (id) render(null); } });
  drawn = true;
  return unmount;
}
