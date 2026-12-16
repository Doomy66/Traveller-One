/**
 * Piloting: the system map, courses and landing, encounters, and refuelling in the wilds.
 */
import { whenOf, later, busyText, holdsShip, now, writeGame, fastForwarding, fastForwardTo, withHud, type GameState } from "../shared/game";
import { hourNow, targetAt, areaRel } from "../shared/missions";
import { running, goalsOf, areaCentre, inSearchArea, sweepBlock, uncovered, startSweep, rivalOf, areaKm, MISSION_COLOUR } from "../shared/missionplay";
import { S } from "./session";
import { esc, errText } from "./html";
import { V } from "./view";
import { show, content, showMessage, switchTo, current } from "./shell";
import { systemOfWorld, subsectorOfWorld, parsecs, dayOf, type World } from "../shared/universe";
import { hereOf, spot } from "../shared/whereabouts";
import { starportOf } from "../shared/starport";
import { bodiesFor, atBaseStation } from "../shared/bases";
import { portOf, bodyByKey, isStation, type Body } from "../shared/bodies";
import { kmLabel, AU_KM } from "@planethex/gen/jump";
import { periodDaysOf } from "@planethex/gen/system";
import { starsLabel } from "@planethex/gen/star";
import { lackNote, fuelButtons, fuelSplit, wireFuel } from "./fuelview";
import { mountSystemView, frameCourse } from "./systemview";
import { lastScan } from "../shared/scan";
import { sosHud, strandedWhy, sosTerms, plantHoursLeft, sendSos } from "../shared/sos";
import { bodyAt, shipPlace, tripPosition, progress, samePlace, changeCourse, tripHours, positionOf, clearFrom, clearSpot, clearOf, manoeuvre, destination, LOCAL_KM, clearHere, describe, roundRing, pathState, type Location } from "../shared/travel";
import { SHIP, hullAir } from "../shared/ship";
import { courseBlock, cannotLandOn, restartTrip } from "../shared/course";
import { navyWantedAt, wantedAt, exiledFrom, checkChance, sentenceText, serve } from "../shared/trade/contraband";
import { travelLabel } from "@planethex/gen/travel";
import { TARGET_NAME, DIG_DAYS_DICE, digFree, type LandingTarget } from "../shared/landing";
import { wildWater, ftu, fuelOptions } from "../shared/refuel";
import { portFeature, portEvent } from "../shared/ports";
import { parseUwp } from "@planethex/planet";
import { beltPilotHtml, sitesOnMap, fieldsOnMap } from "./prospectview";
import { siteLoc, setCourse } from "./helm";
import { beltScanOf, fieldLoc, fieldOf, siteHere } from "../shared/prospect";
import { periodOf, payFine } from "../shared/trade/market";
import { authorityOf, watchText, watchElsewhere, nameDM, nameText, portLawOf, portSecurityOf } from "../shared/law";
import { surchargeAt } from "../shared/mortgage";
import { hoursText, d6 } from "../shared/rules";
import { prizeBar, prizeCrewFrom, prizeCourtHere, prizeAward, takePrize } from "../shared/marque";
import { holdNote, prizeNote, chaseHtml, missionShipHtml, hailHtml, wireMissionShip, wireChase, DERELICT_COLOUR, contactColour } from "./contacts";
import { prizeVerb, prizeCargoValue, handInPrize } from "./lawview";
import { contactsIn, trafficHour, identified, kmBetween, contactPosition, rangeBand, type Contact } from "../shared/traffic";
import { atStation } from "./atstation";
import { placesOf } from "./planetview";
import { answerDistress, salvage, ignoreEvent, leaveFind } from "../shared/encounters";
import { startFight } from "../shared/fights";
import { lootPrize } from "../shared/combat/game";
import { writeCrew } from "../shared/crew";
import { interceptFind, stopByFind } from "../shared/pursuit";
import { crewBack } from "../shared/tick";
import { scannedClosely } from "../shared/corsair";
import { trackEnd, trackState, type Vec } from "../shared/track";

/** What changes the missions' contacts (missionplay.ts): kept in the traffic cache's key, so a find or a stop shows at once. */
function missionKey(g: GameState): string {
  const h = hourNow(g);
  return running(g).map((p) => { const m = p.mission, at = m.target ? targetAt(m.target, h) : null;
    return [p.id, m.rescue?.sweeps, m.rescue?.found?.h, m.rescue?.crewed?.length, m.rescue?.rival?.covered.length, m.target?.taken, m.target?.destroyed, at?.stop, at?.inJump].join(","); }).join(";")
    + `|${(g.ship.derelicts ?? []).map((d) => `${d.id}${d.place ? "p" : ""}${d.repairable ? "r" : ""}`).join(",")}`;
}

// ---- Piloting --------------------------------------------------------------

/** The find-a-system box on Piloting: view another system's map, or come back. */
function systemFinder(): string {
  return `<p class="finder"><input type="search" id="sysfind" class="find" list="sysworlds" placeholder="View another system's map" autocomplete="off">
    <datalist id="sysworlds">${[...S.universe!.worlds].sort((a, b) => a.name.localeCompare(b.name)).map((w) => `<option value="${esc(w.name)}">${w.at}</option>`).join("")}</datalist></p>`;
}

function wireSystemFinder(root: HTMLElement): void {
  const find = root.querySelector<HTMLInputElement>("#sysfind");
  if (!find) return;
  const go = () => {
    const q = find.value.trim().toLowerCase();
    if (!q) return;
    const u = S.universe!;
    const w = u.worlds.find((x) => x.name.toLowerCase() === q || x.at === q)
      ?? u.worlds.find((x) => x.name.toLowerCase().startsWith(q)) ?? u.worlds.find((x) => x.name.toLowerCase().includes(q));
    if (!w) { find.setCustomValidity("No system by that name"); find.reportValidity(); return; }
    V.pilotView = w.at === S.game!.at ? null : w.at;
    show("piloting");
  };
  find.addEventListener("change", go);
  find.addEventListener("keydown", (e) => { find.setCustomValidity(""); if (e.key === "Enter") go(); });
}

/**
 * Another system's map, looked at from afar (from the find box, or from
 * Astrogation's destination): its bodies, starport and gas giants, where they
 * will be today; nothing here can be flown to.
 */
function systemBrowser(w: World): () => void {
  const u = S.universe!, g = S.game!, here = hereOf(u, g);
  const { system, names } = systemOfWorld(u, w, g.date, g.hour);
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);
  const port = starportOf(w.uwp, w.seed);
  const bodies = bodiesFor(system, names, w);
  const KIND: Record<string, string> = { world: "World", belt: "Asteroid belt", moon: "Moon", highport: "Orbital starport", naval: "Naval station, restricted", scout: "Scout station, restricted" };
  const render = (sel: Body | null) => {
    const info = sel ? (() => {
      const c = sel.orbit.content;
      const kind = sel.kind === "giant" && c.kind === "giant" ? (c.large ? "Large gas giant" : "Small gas giant") : KIND[sel.kind] ?? sel.kind;
      const moons = bodies.filter((m) => m.parent === sel && m.kind === "moon");
      const p = portOf(sel);
      return `<p class="world"><b>${esc(sel.name)}</b>${sel.uwp ? ` <span class="uwp">${sel.uwp}</span>` : ""}</p>
        <dl><dt>Type</dt><dd>${kind}${sel.parent ? ` <span class="m">of ${esc(sel.parent.name)}</span>` : ""}</dd>
          ${sel.parent ? `<dt>Orbit</dt><dd>${kmLabel(sel.orbitKm ?? 0)} from ${esc(sel.parent.name)}</dd>` : `<dt>Orbit</dt><dd>${sel.orbit.au.toFixed(2)} AU, year ${Math.round(periodDaysOf(system, sel.orbit.au))} days</dd>`}
          ${sel.diameterKm ? `<dt>Diameter</dt><dd>${kmLabel(sel.diameterKm)}</dd>` : ""}
          ${p ? `<dt>Port</dt><dd>${p}</dd>` : ""}
          ${moons.length ? `<dt>Moons</dt><dd>${moons.map((m) => esc(m.name)).join(", ")}</dd>` : ""}
          ${sel.kind === "giant" ? `<dt>Fuel</dt><dd>can be skimmed</dd>` : ""}${scannedRow(sel)}</dl>`;
    })() : `<p class="note">Click a world, gas giant or moon for what is there.</p>`;
    side.innerHTML = `<h2>Piloting</h2>
      <div class="event"><p class="world"><b>Viewing ${esc(w.name)}</b> <span class="m">${w.at} · ${esc(subsectorOfWorld(u, w))} · ${parsecs(here, w)} pc away</span></p>
        <p class="m">Its map as it will be today. The ship is at ${esc(here.name)}.</p>
        <button type="button" class="small" id="backhere">Back to ${esc(here.name)}</button></div>
      ${systemFinder()}
      <h3>System</h3>
      <p class="world"><b>${esc(names.system)}</b> <span class="uwp">${starsLabel(system.stars)}</span></p>
      <dl><dt>Bodies</dt><dd>${system.orbits.filter((o) => o.content.kind !== "empty").length} in ${system.orbits.length} orbits</dd>
        <dt>Gas giants</dt><dd>${system.placed.gasGiants}, ${bodies.filter((m) => m.kind === "moon").length} moons</dd>
        <dt>Belts</dt><dd>${system.placed.belts}</dd></dl>
      <h3>Starport</h3>
      <dl><dt>Class</dt><dd>${port.cls} <span class="m">${port.quality}</span></dd>
        <dt>Highport</dt><dd>${port.highport ? "yes" : port.cls === "X" ? "—" : "no, downport only"}</dd>
        <dt>Fuel</dt><dd>${port.fuel}${lackNote(w, "fuel")}</dd><dt>Shipyard</dt><dd>${port.shipyard}${lackNote(w, "shipyard")}</dd></dl>
      <h3>${sel ? "Selected" : "Bodies"}</h3>${info}`;
    side.querySelector<HTMLButtonElement>("#backhere")!.addEventListener("click", () => { V.pilotView = null; show("piloting"); });
    wireSystemFinder(side);
  };
  render(null);
  // No ship in this system: none is drawn, and no line to the body picked.
  return mountSystemView(view, system, bodies, { onSelect: render });
}

/**
 * A body's detailed scan (scan.ts), on Piloting's panel for it or for the ship where she is (`named`, the body named):
 * when, if it has been scanned; nothing if not.
 */
function scannedRow(b: Body, named = false): string {
  const g = S.game!, s = b.seed ? lastScan(g.ship.scans, b.seed, g.date) : null;
  // A survey of this body (patrons.ts): who wants it, until it's done.
  const job = b.seed ? (g.ship.patrons ?? []).find((p) => p.taken && !p.done && p.mission.kind === "survey" && p.mission.seed === b.seed) : undefined;
  const wanted = job && !goalsOf(g, job).every((x) => x.done) ? `<dt>Mission</dt><dd class="mission-note">${named ? `${esc(b.name)}: ` : ""}a Detailed Scan for ${esc(job.who)} (Sensors)</dd>` : "";
  if (!s?.ok) return wanted;
  return `${wanted}<dt>Scanned</dt><dd>${named ? `${esc(b.name)}, ` : ""}${s.date} <span class="m">${s.holds ? `settlements on the Planet map until ${s.until}` : "out of date now"}</span></dd>`;
}

/** Stranded (sos.ts): Piloting's SOS, with what a rescue would take; once sent, how it stands. */
const sosHtml = (g: GameState): string => {
  if (!S.universe) return "";
  const s = g.ship.sos;
  if (s) { const h = sosHud(g)!; return `<h3>SOS</h3><p>${esc(h.line)}.</p>${h.warn ? `<p class="loss">${esc(h.warn)}</p>` : ""}`; }
  const here = hereOf(S.universe, g), why = strandedWhy(g, here);
  if (!why) return "";
  const t = sosTerms(S.universe, here);
  if (t.why || !t.port) return `<h3>Stranded</h3><p>${esc(why)}.</p><p class="m">${esc(t.why ?? "")}</p>`;
  const alive = S.crew.some((m) => !m.dead && !m.away), soonest = 4 + t.leg, latest = 9 + t.leg, left = plantHoursLeft(g);
  const crs = (n: number) => `Cr${n.toLocaleString()}`;
  const lasts = left === Infinity ? "" : left < 48 ? `${Math.floor(left)} hours` : `${Math.floor(left / 24)} days`;
  return `<h3>Stranded</h3><p>${esc(why)}.</p>
    <p>An SOS registers the ship with the transport company at ${esc(t.port.name)}, the nearest class A starport${t.dist ? ` (${t.dist} parsec${t.dist === 1 ? "" : "s"})` : ", in this system"}: that takes 1D+3 days. Then the ${t.tons.toLocaleString()} t ship they send takes ${t.leg} days to reach us, and ${t.leg} more to carry us there. Alongside in ${soonest} to ${latest} days.</p>
    <dl><dt>Her crew</dt><dd>${t.crew}: ${crs(t.wages)}</dd><dt>Life support</dt><dd>${crs(t.lifeSupport)}</dd>
      <dt>Fuel</dt><dd>${crs(t.fuel)} <span class="m">there and back</span></dd><dt>Company's fee</dt><dd>${crs(t.fee)}</dd>
      <dt>In all</dt><dd><b>${crs(t.cost)}</b>${g.ship.credits < t.cost ? ` <span class="loss">the account holds ${crs(g.ship.credits)}: it goes into debt</span>` : ""}</dd></dl>
    ${g.ship.powerOut ? `<p class="loss">The power is out already, since ${esc(g.ship.powerOut.since)}: everyone aboard takes 1D damage a day until she comes, and few last ten days of it.</p>`
      : lasts && left < latest * 24 ? `<p class="loss">The plant's fuel lasts ${lasts}${left < soonest * 24 ? ": it runs out before the rescue can come" : ": the rescue may come after it runs out"}. Then the power fails, and everyone aboard takes 1D damage a day until she comes: few last ten days of it.</p>` : lasts ? `<p class="m">The plant's fuel lasts ${lasts}.</p>` : ""}
    <p><button type="button" class="act danger" id="sos-send" ${alive ? "" : `disabled title="Nobody aboard is alive to send it"`}>Send an SOS</button></p>
    <p class="m">While we wait, the mortgage, salaries and maintenance still fall due, cargo and passengers' deadlines still run, and pirates may still find us.</p>`;
};

export function piloting(): () => void {
  // Looking at another system's map: the browser, not the ship's own.
  if (V.pilotView && V.pilotView !== S.game!.at) {
    const other = S.universe!.byHex.get(V.pilotView);
    if (other) return systemBrowser(other);
  }
  V.pilotView = null;
  const u = S.universe!, here = hereOf(u, S.game!);
  const { system, names } = systemOfWorld(u, here, S.game!.date, S.game!.hour);
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);

  const port = starportOf(here.uwp, here.seed);
  const bodies = bodiesFor(system, names, here);
  const main = bodies.find((b) => b.main);
  const highport = bodies.find((b) => b.kind === "highport");
  const g = S.game!;
  const loc = g.ship.loc;
  const at = bodyAt(loc, bodies);
  // The body the ship is round: the main world when docked at its highport.
  const round = loc.mode === "docked" && at.parent ? at.parent : at;
  const trip = g.ship.trip;
  const shipAt = shipPlace(loc, system, bodies);
  // Where the ship is drawn: moving along the trip while one is under way.
  const shipNow = () => (trip ? tripPosition(trip, progress(trip), system, bodies) : shipAt);
  const kmFromShip = (b: Body) => Math.hypot(b.x - shipAt.x, b.y - shipAt.y) * AU_KM;
  const thrust = `${SHIP.thrust} G`;

  /** A button that takes the ship somewhere, with how long it takes. */
  const go = (to: Location, label: string) => {
    const toPort = to.mode === "docked" || (to.mode === "landed" && !to.site && !!portOf(bodyAt(to, bodies)));
    // Where she is, or already bound: nothing to set.
    if (trip ? samePlace(trip.to, to, bodies) : samePlace(loc, to, bodies)) return "";
    const why = courseBlock(g, S.crew, to, here, bodies);
    if (why) return `<button type="button" class="act" disabled title="${esc(why)}">${label}</button>`;
    // Wanted at this starport or naval base (contraband.ts wantedAt, navyWantedAt): a warning icon, and why in the tooltip.
    const wanted = atBaseStation(to) ? (to.body === "naval" ? navyWantedAt(g, here) : null) : toPort ? wantedAt(g, u, here) : null;
    const warn = wanted ? ` data-icon="⚠️" title="${esc(wanted)}"` : "";
    // Under way: a change of course from where she is now.
    if (trip) return `<button type="button" class="act" data-mode="${to.mode}" data-body="${to.body}"${posAttrs(to)}${placeAttrs(to)}${warn}>${label} · ${travelLabel(changeCourse(trip, to, system, bodies).hours)}</button>`;
    const hours = tripHours(loc, to, system, bodies);
    return `<button type="button" class="act" data-mode="${to.mode}" data-body="${to.body}"${posAttrs(to)}${placeAttrs(to)}${warn}>${label} · ${travelLabel(hours)}</button>`;
  };
  /**
   * Under way inside a jump shadow, and not already bound out of them: out to the nearest clear point from where the
   * ship is now, killing her speed first like any change of course.
   */
  const clearUnderWay = (): string => {
    if (!trip || trip.to.mode === "clear") return "";
    const end = positionOf(trip.to, system, bodies), endClear = clearFrom(system, bodies, end.x, end.y);
    if (!endClear.inside.length && !endClear.insideStar) return "";
    const p = shipNow(), c = clearFrom(system, bodies, p.x, p.y);
    if (!c.inside.length && !c.insideStar) return "";
    return go(clearSpot(c, bodies), "Travel clear of the jump shadows");
  };
  /**
   * A point in open space, on the button: held to a body (its offset), or fixed in the system (clear of the star's
   * shadow: travel.ts clearSpot). Without them she would arrive at the body's centre (Ficant, 140-1116).
   */
  const posAttrs = (to: Location) => to.rel ? ` data-rx="${to.rel.x}" data-ry="${to.rel.y}"`
    : to.mode === "space" && to.x !== undefined && to.y !== undefined ? ` data-x="${to.x}" data-y="${to.y}"` : "";
  /** Landing in the wilds: where, on the button (read back by the handler below). */
  const placeAttrs = (to: Location) => `${to.rock ? ` data-rock="${esc(to.rock)}"` : ""}${to.field ? ` data-farc="${to.field.arc}" data-fname="${esc(to.field.name)}"` : ""}${to.site ? ` data-site="${to.site}"` : ""}${to.spot ? ` data-sx="${to.spot.x}" data-sy="${to.spot.y}" data-st="${to.spot.target}"${to.spot.base ? ` data-sb="1"` : ""}` : ""}`;
  /** A landing site marked on the Planet map (landing.ts), on a body of this system: land there. */
  const markHere = (): string => {
    const m = g.ship.mark;
    // The corsair bases found in this system (corsair.ts), whether or not one is marked: their landing fields.
    const bases = (g.ship.corsairs ?? []).filter((c) => c.at === here.at && c.x !== undefined && c.y !== undefined && bodyByKey(bodies, c.body)
      && !(m?.base && m.at === c.at && m.body === c.body) && !cannotLandOn(bodyByKey(bodies, c.body)!))
      .map((c) => go({ mode: "landed", body: c.body, site: "spot", spot: { x: c.x!, y: c.y!, target: 6, base: true } }, `Land at the corsair base on ${esc(c.name)} (${TARGET_NAME[6]})`)).join("");
    if (!m || m.at !== here.at || !bodyByKey(bodies, m.body)) return bases;
    return bases + go({ mode: "landed", body: m.body, site: "spot", spot: { x: m.x, y: m.y, target: m.target, ...(m.base ? { base: true } : {}) } },
      `Land at ${m.base ? "the corsair base" : m.site ? "the safe site the sensors found" : "the marked site"} on ${esc(m.name)} (${TARGET_NAME[m.base || m.site ? 6 : m.target]})`);
  };
  /** Wild Refuel (refuel.ts): land in the wilds on a world with water and pump it aboard, or melt its ice. */
  const wildHtml = (b: Body): string => {
    const w = wildWater(b, system, !(b.main && portFeature(here)?.lacks === "fuel"));
    if (!w) return "";
    if ("why" in w) return `<button type="button" class="act" disabled title="${esc(w.why)}">Wild refuelling: land on ${esc(b.name)}</button><p class="note">${esc(w.why)}.</p>`;
    const ice = w.kind === "ice", n = ftu();
    return `${go({ mode: "landed", body: b.key, site: ice ? "ice" : "shore" }, `Wild refuelling: land on ${esc(b.name)}${ice ? "'s ice" : ""}`)}
      <p class="note">${ice ? `Land out on ${esc(b.name)}'s frozen sea and melt the ice: about ${Math.round(3.5 * n)} t an hour (1D an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`
        : `Land on dry ground at the shoreline and pump water aboard: about ${6 * n} t an hour (3D3 an hour${n > 1 ? ` for each of ${n} transfer units` : ""})`}, unrefined. Setting down on unprepared ground is an Average (8+) Pilot check, its Effect on the Wilderness Landing table (Companion p92): a bad one tilts the ship, hurts the crew, or crashes her.</p>`;
  };
  const wildOk = (b: Body) => { const w = wildWater(b, system, !(b.main && portFeature(here)?.lacks === "fuel")); return !!w && "kind" in w; };
  /** The Wild Refuel button for the quick actions, without its note; nothing once landed there. */
  const wildHere = (b: Body | null | undefined) => {
    if (!b || (loc.mode === "landed" && loc.site && loc.body === b.key)) return "";
    const ice = (wildWater(b, system, !(b.main && portFeature(here)?.lacks === "fuel")) as { kind: string }).kind === "ice";
    return go({ mode: "landed", body: b.key, site: ice ? "ice" : "shore" }, `Wild refuelling: land on ${esc(b.name)}${ice ? "'s ice" : ""}`);
  };
  const canLand = (b: Body) => {
    if (!portOf(b)) return false;
    // No downport at the main world (ports.ts, a feature): ships dock at the highport.
    if (b.main && portFeature(here)?.noDownport) return false;
    const atm = parseUwp(b.uwp ?? "")?.atmosphere ?? 0;
    return hullAir(atm).can;
  };

  const KIND: Record<string, string> = { world: "World", belt: "Asteroid belt", moon: "Moon", highport: "Orbital starport", naval: "Naval station, restricted", scout: "Scout station, restricted" };
  /** Docking at the bases' stations (bases.ts), each its own button. */
  const baseDocks = () => bodies.filter((b) => b.kind === "naval" || b.kind === "scout").map((b) => go({ mode: "docked", body: b.key }, `Dock at ${esc(b.name)}`)).join("");
  const bodyInfo = (b: Body): string => {
    const c = b.orbit.content;
    const dist = kmFromShip(b);
    const kind = b.kind === "giant" && c.kind === "giant" ? (c.large ? "Large gas giant" : "Small gas giant") : KIND[b.kind] ?? b.kind;
    const moons = bodies.filter((m) => m.parent === b && m.kind === "moon");
    const p = portOf(b);
    const actions = [
      !isStation(b) ? go({ mode: "orbit", body: b.key }, b.kind === "belt" ? `Go to ${esc(b.name)}` : `Orbit ${esc(b.name)}`) : "",
      canLand(b) ? go({ mode: "landed", body: b.key }, `Land at ${esc(b.name)} starport`) : "",
      (b.kind === "highport" || (b.main && highport)) ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport!.name)}`) : "",
      b.kind === "naval" || b.kind === "scout" ? go({ mode: "docked", body: b.key }, `Dock at ${esc(b.name)}`) : "",
      wildHtml(b),
    ].join("");
    return `
      <p class="world"><b>${esc(b.name)}</b>${b.uwp ? ` <span class="uwp">${b.uwp}</span>` : ""}</p>
      <dl>
        <dt>Type</dt><dd>${kind}${b.parent ? ` <span class="m">of ${esc(b.parent.name)}</span>` : ""}</dd>
        ${b.parent
          ? `<dt>Orbit</dt><dd>${kmLabel(b.orbitKm ?? 0)} from ${esc(b.parent.name)}</dd>`
          : `<dt>Orbit</dt><dd>${b.orbit.au.toFixed(2)} AU, year ${Math.round(periodDaysOf(system, b.orbit.au))} days</dd>`}
        ${b.diameterKm ? `<dt>Diameter</dt><dd>${kmLabel(b.diameterKm)}</dd>` : ""}
        ${p ? `<dt>Port</dt><dd>${p}${canLand(b) ? "" : b.main && portFeature(here)?.noDownport ? " <span class=\"m\">no downport: ships dock at the highport</span>" : " <span class=\"m\">needs a streamlined or partially streamlined hull</span>"}</dd>` : ""}
        <dt>From ship</dt><dd>${dist < 1 ? "here" : kmLabel(dist)}</dd>
        ${moons.length ? `<dt>Moons</dt><dd>${moons.map((m) => esc(m.name)).join(", ")}</dd>` : ""}
        ${b.kind === "giant" ? `<dt>Fuel</dt><dd>can be skimmed</dd>` : ""}
        ${scannedRow(b)}
      </dl>
      ${actions}
      ${b.kind === "belt" ? beltPilotHtml(g, b, (s) => go(siteLoc(b, s, beltScanOf(g, g.at, b.key)), `Travel to ${esc(s.name)}`), go(fieldLoc(b, fieldOf(g, b)), `Go to ${esc(fieldOf(g, b).name)}`)) : ""}`;
  };

  const portInfo = `
    <dl>
      <dt>Class</dt><dd>${port.cls} <span class="m">${port.quality}</span></dd>
      <dt>Highport</dt><dd>${port.highport ? "yes, in synchronous orbit" : port.cls === "X" ? "—" : "no, downport only"}</dd>
      <dt>Fuel</dt><dd>${port.fuel}${lackNote(here, "fuel")}</dd>
      <dt>Shipyard</dt><dd>${port.shipyard}${lackNote(here, "shipyard")}</dd>
      <dt>Repairs</dt><dd>${port.repair}${lackNote(here, "repairs")}</dd>
      ${(() => { const f = portFeature(here), e = portEvent(here, periodOf(g.date));
        return `${f ? `<dt>Feature</dt><dd>${esc(f.name)} <span class="m">${esc(f.text)}</span></dd>` : ""}${e ? `<dt>This month</dt><dd>${esc(e.name)} <span class="m">${esc(e.text)}</span></dd>` : ""}`; })()}
      ${here.bases ? `<dt>Bases</dt><dd>${esc(here.bases)}</dd>` : ""}
      <dt>Authority</dt><dd>${esc(authorityOf(here, u).name.replace(/^the /, "The "))}</dd>
      <dt>Watch lists</dt><dd>${(() => { const w = watchText(g, here); return w ? `<span class="loss">${esc(w)}</span>` : "not on them"; })()}${watchElsewhere(g, here).map((e) => `<br><span class="m">${esc(e.name.replace(/^the /, "The "))}: ${esc(e.text)}</span>`).join("")}</dd>
      ${g.ship.pirateName ? `<dt>Our name</dt><dd>${(() => { const dm = nameDM(g); return dm ? `<span class="${dm < 0 ? "gain" : "loss"}">${esc(nameText(g))}</span> <span class="m">DM${dm > 0 ? "+" : "−"}${Math.abs(dm)} on the authorities' response to an attack; merchants we call on to heave to are ${dm < 0 ? "readier" : "less ready"} to</span>` : `${esc(nameText(g))} <span class="m">as pirates: how our known attacks went decides it</span>`; })()}</dd>` : ""}
      <dt>Law Level</dt><dd>${here.profile.law}${exiledFrom(g, here) ? ` <span class="loss">we are exiled from ${esc(here.name)}</span>` : ""}</dd>
      ${"ABCDE".includes(here.uwp.charAt(0)) ? `<dt>Port law</dt><dd>Law Level ${portLawOf(here)}, ${esc(portSecurityOf(here).name)}${checkChance(g, here) > 0 ? ` <span class="m">police check ${Math.round(checkChance(g, here) * 100)}% of ships on their first approach</span>` : ""}</dd>` : ""}
    </dl>`;

  // What can be done from where the ship is now.
  // Out of the shadows: from the body the ship is round, or from where it really is in open space.
  const clear = loc.mode === "space" ? clearFrom(system, bodies, shipAt.x, shipAt.y) : clearOf(system, bodies, round);
  const clearPlace: Location = (() => {
    if (loc.mode !== "space") return { mode: "clear", body: round.key };
    return clearSpot(clear, bodies);
  })();
  const shadowNames = [clear.insideStar ? "the star's" : "", ...clear.inside.map((b) => `${esc(b.name)}'s`)]
    .filter(Boolean).join(", ") || "none";
  // Fuel the pilot takes on: skimming a gas giant (a Pilot check) and water from the wilds. Buying it at the port is Engineering's.
  const fuel = trip ? [] : fuelOptions(g, loc, at, main, surchargeAt(g, here)).filter((o) => o.task !== "Refuelling");
  // An encounter waiting on the captain (encounters.ts): answer or salvage, or leave it.
  const ev = g.ship.event;
  // A find on the sensors (a derelict, a pod): the notice asks what to do with her, Close in or Leave her (the user's,
  // 14 December 2026), so a sighting is never just waved away with OK; she stays on the sensors either way until chosen.
  const find = V.eventResult?.find ? (g.ship.derelicts ?? []).find((d) => d.id === V.eventResult!.find && d.at === g.at) : undefined;
  // Her notice goes once she's no longer here to deal with: left behind by a jump (playtest: still asking at Narsil, and
  // "Close in" did nothing), salvaged, or left.
  if (V.eventResult?.find && !find) V.eventResult = null;
  const resultHtml = !ev && V.eventResult ? `<div class="event"><p class="world"><b>${esc(V.eventResult.title)}</b></p>
    ${V.eventResult.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
    ${find ? `<button type="button" class="act" id="ev-closein">Close in on ${find.pod ? "it" : "her"}</button> <button type="button" class="small" id="ev-leavefind">Leave ${find.pod ? "it" : "her"}</button>`
      : `<button type="button" class="small" id="ev-ok">OK</button>`}${V.eventResult.until !== undefined ? ` <span class="m">The clock moves on to the end of the ${esc(V.eventResult.work ?? "work")}${V.eventResult.hours ? `, ${hoursText(V.eventResult.hours)}` : ""}.</span>` : ""}</div>` : "";
  const eventHtml = resultHtml + (ev ? `<div class="event"><p class="world"><b>${esc(ev.title)}</b></p><p>${esc(ev.text)}</p>
    ${ev.prizeOffer ? (() => { const why = prizeBar(g, S.crew, ev.prizeOffer); return `<button type="button" class="act" id="ev-takeprize" ${why ? `disabled title="${esc(why)}"` : ""}>Take her as a prize</button>
      <button type="button" class="act" id="ev-loot" ${ev.prizeOffer.looted ? `disabled title="Looted already"` : ""}>Loot her</button>${holdNote(ev.prizeOffer)}${why ? `<p class="note">${esc(why)}.</p>` : prizeNote(ev.prizeOffer, prizeCrewFrom(S.crew)!)}`; })()
    : ev.kind === "distress" ? `<button type="button" class="act" id="ev-answer">Answer it</button>` : `<button type="button" class="act" id="ev-salvage">${ev.pirate?.prize ? "Take her as a prize" : "Salvage it"}</button>`}
    <button type="button" class="small" id="ev-ignore">${ev.kind === "distress" ? "Ignore it" : ev.prizeOffer ? "Let her go" : "Leave it"}</button></div>` : "");
  // Caught with contraband (contraband.ts): the court's sentence, a choice where it gives one.
  const ct = g.ship.court;
  const courtHtml = ct ? `<div class="event court"><p class="world"><b>Before ${esc(ct.where)}'s court</b></p>
    <p>${ct.id.endsWith("|piracy") ? `${esc(ct.how)}, for ${esc(ct.what)}. Piracy: ${esc(ct.roll)}.` : `${esc(ct.how)} and found ${esc(ct.what)}, now seized. Smuggling: ${esc(ct.roll)}.`}</p>
    <p>${ct.options.length > 1 ? "The court lets us choose:" : "The sentence:"}</p>
    ${ct.options.map((s, i) => `<button type="button" class="${s.k === "fine" || s.k === "dismissed" || s.k === "exile" || s.k === "prison" ? "act" : "small danger"}" data-icon="⚖️" data-serve="${i}" ${trip ? "disabled title=\"Heard once the ship has stopped\"" : ""}>${esc(sentenceText(s, ct.where))}</button>`).join(" ")}
    ${ct.options.some((s) => s.k === "fine" && s.cr > g.ship.credits) ? `<p class="note">A fine the account can't cover leaves it overdrawn.</p>` : ""}</div>` : "";
  // A search and rescue's area here (missionplay.ts): go there, and search it as Lie in wait is offered at Sensors.
  const searchHtml = running(g).filter((p) => p.mission.rescue?.at === g.at && !p.mission.rescue.found).map((p) => {
    const r = p.mission.rescue!, c = areaCentre(r, bodies, areaRel(u, here, r));
    const inArea = !trip && inSearchArea(r, c, shipAt), why = sweepBlock(g, p, inArea);
    const anchor = bodies.find((b) => b.key === (r.mode === "clear" ? main?.key : r.body)) ?? main;
    const goThere = c && anchor && !inArea && !g.ship.combat ? go({ mode: "space", body: anchor.key, x: c.x, y: c.y, rel: { x: c.x - anchor.x, y: c.y - anchor.y } }, "Go to the search area") : "";
    const left = uncovered(r).length;
    return `<h3 class="mission-head">Search: the ${esc(r.ship.name)}</h3>
      <p class="m">${esc(p.who)}'s mission. Lost ${esc(r.where)}: ${left} of ${r.patches} patches still to search, shaded on the map.</p>
      ${goThere}
      <div class="acts"><button type="button" class="act" data-sweep="${esc(p.id)}" ${why ? `disabled title="${esc(why)}"` : ""}>Search the area · 1D hours</button></div>
      <p class="note">${why ? `${esc(why)}. ` : ""}One sweep is Analysing Sensor Data: Average (8+) Electronics (sensors), INT, with the sensors' DM. Success covers a patch, Effect 4+ two.</p>`;
  }).join("");
  // Holding at a prospecting site (prospect.ts): survey it, mine it.
  const atSite = trip ? null : siteHere(g);
  const siteHtml = atSite ? `<p class="note">At ${esc(atSite.site.name)}, ${esc(atSite.scan.belt)}: prospecting and mining are on Sensors' Belt tab.</p>` : "";
  // Keeping station beside a ship (chase.ts): a day at a time, with no arrival to give (playtest: "arrives in 24.0 h" while
  // the log said we were alongside).
  const station = trip?.escort && !trip.escort.off1 && g.ship.target ? g.ship.target : null;
  const hereActions = courtHtml + eventHtml + searchHtml + siteHtml + (trip && station ? `
    <p class="world"><b>Keeping station ${kmLabel(Math.hypot(...trip.escort!.off0))} off the ${esc(station.name)}</b></p>
    <p class="note">She sets the course: we stay beside her until we close in, hail her or break off, or she docks, lands or jumps out.</p>` : trip ? `
    <p class="world"><b>${esc(manoeuvre(trip, bodies) ?? `Under way to ${destination(trip.to, bodies)}`)}</b></p>
    <dl><dt>Arrives</dt><dd>${whenOf(later(g, trip.hours))}</dd><dt>To go</dt><dd id="eta"></dd></dl>
    <p class="note">The bridge HUD can fast-forward to arrival. To change course, pick somewhere else: the ship kills its speed first, so the times include that.</p>
    ${trip.km >= LOCAL_KM && trip.from.mode !== "space" ? go(trip.from, `Turn back: ${esc(destination(trip.from, bodies))}`) : ""}
    ${clearUnderWay()}
    ${highport ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport.name)}`) : ""}
    ${main && canLand(main) ? go({ mode: "landed", body: main.key }, `Land at ${esc(main.name)} starport`) : ""}
    ${baseDocks()}` : [
    loc.mode === "landed" && g.ship.stuck ? `<p class="loss">Stuck fast after the crash landing: she can't lift off until she is dug free.</p>
      <button type="button" class="act" id="digfree" ${g.ship.busy?.tasks.some((k) => k.unstick) ? "disabled" : ""}>Dig her free · ${DIG_DAYS_DICE}D days</button>` : "",
    loc.mode === "landed" && !g.ship.stuck ? go({ mode: "orbit", body: at.key }, `Lift off to orbit${g.ship.tilt ? ` (tilted: DM-${g.ship.tilt} to the Pilot check)` : ""}`) : "",
    loc.mode === "docked" ? go({ mode: "orbit", body: round.key }, `Undock to orbit round ${esc(round.name)}`) : "",
    !clearHere(loc, system, bodies) ? go(clearPlace, "Travel clear of the jump shadows") : "",
    // The main starport, wherever the ship is in the system: its highport, and its downport (a belt's is on one of its rocks).
    highport ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport.name)}`) : "",
    main && canLand(main) ? go({ mode: "landed", body: main.key }, `Land at ${esc(main.name)} starport`) : "",
    baseDocks(),
    // Wild Refuel where it's allowed: on the world or moon the ship is at (in orbit, or docked over it), else the main
    // world. Only where it can be done: the reasons it can't are on the body's own panel (click it on the map).
    wildHere(loc.mode === "landed" && !loc.site ? null : [round, main].find((b) => b && !isStation(b) && wildOk(b)) ?? null),
    markHere(),
    // A prize that can be handed in here (the user's, 15 December 2026: missed at the foot of the Law tab).
    ...(g.ship.prizes ?? []).filter((p) => !prizeCourtHere(g, here, p)).map((p) => `<button type="button" class="act" data-icon="⚖️" data-prizecourt="${esc(p.id)}">${prizeVerb(p)} the ${esc(p.type)} ${esc(p.name)} · Cr${prizeAward(p, prizeCargoValue(g, u, here)).total.toLocaleString()}</button>`),
    g.ship.held ? `<p class="loss">Held by the port authority: the ship is on its black list.</p>
      <button type="button" class="act" id="payfine" ${g.ship.credits >= g.ship.held.fine ? "" : "disabled title=\"Not enough credits\""}>Pay the fine · Cr${g.ship.held.fine.toLocaleString()}</button>` : "",
    g.ship.busy ? `<p class="note">Busy: ${esc(busyText(g))}. ${holdsShip(g) ? "The ship cannot leave until it is done; the bridge HUD can fast-forward." : "The plot is finished on the way if the ship sets off."}</p>` : "",
    fuelButtons(fuel),
  ].join(""));
  const showEta = () => {
    const el = side.querySelector("#eta");
    if (el && trip) el.textContent = travelLabel(trip.hours * (1 - progress(trip)));
  };

  /** A ship in the traffic now, by id (the target on her fixed course). */
  const contactById = (id: string) => contactsIn(u, here, bodies, now(S.game!), dayOf).find((c) => c.id === id);
  /** A ship picked on the map: what is known of her; target her, chase her, close in, or let her go. */
  const contactInfo = (id: string): string => {
    const gNow = S.game!, tg = gNow.ship.target, isTarget = tg?.id === id && tg.at === gNow.at;
    const c = contactById(id);
    if (!c) return `<p class="note">That ship is no longer in the traffic.</p>`;
    const hr = trafficHour(now(gNow), dayOf);
    const known = identified(c, gNow, S.crew);
    const km = kmBetween(shipNow(), contactPosition(c, (l) => positionOf(l, system, bodies), hr));
    const act = chaseHtml(gNow, c);
    return `<p class="world"><b>${known ? esc(c.name) : "Unidentified ship"}</b>${known ? ` <span class="m">${esc(c.kind)}, ${c.tons} t</span>` : ""}${isTarget ? ` <span class="m">targeted</span>` : ""}</p>
      <dl><dt>From ship</dt><dd>${kmLabel(km)} <span class="m">${rangeBand(km)}</span></dd>
        <dt>Doing</dt><dd>${known ? esc(c.mission) : "unknown"}</dd>
        <dt>Drive</dt><dd>${c.thrust ? "lit" : "cold"}</dd>
        <dt>Transponder</dt><dd>${c.transponder ? "on" : "off"}</dd></dl>
      ${act}${missionShipHtml(gNow, c)}`;
  };

  const render = (sel: Body | null) => {
    const picked = sel ? bodyInfo(sel) : V.pilotContact ? contactInfo(V.pilotContact) : null;
    side.innerHTML = `
      <h2>Piloting</h2>
      ${atStation("piloting")}
      ${sosHtml(S.game!)}
      ${hailHtml(S.game!)}
      ${S.game!.ship.chase && S.game!.ship.target ? `<p>Chasing the ${esc(S.game!.ship.target.name)}. <button type="button" class="small" data-chaseoff="1">Break off the chase</button></p>
        <p class="m">Or set another course: that gives her up too.</p>
        ${(() => { const c = sel || V.pilotContact === S.game!.ship.target.id ? undefined : contactById(S.game!.ship.target.id); return c ? missionShipHtml(S.game!, c) : ""; })()}` : ""}
      ${hereActions}
      ${picked ? `<h3>Selected</h3>${picked}` : ""}
      <h3>Ship</h3>
      ${trip ? "" : `<p class="world"><b>${esc(describe(loc, bodies))}</b></p>`}
      <dl>
        <dt>Shadows</dt><dd>${clearHere(loc, system, bodies) ? "clear of them all: Astrogation can jump" : `inside ${shadowNames}; clear ${kmLabel(clear.km)} out, any way`}</dd>
        <dt>Thrust</dt><dd>${thrust} <span class="m">${esc(SHIP.type)} manoeuvre drive</span></dd>
        <dt>Fuel</dt><dd>${Math.round(g.ship.fuel)} of ${SHIP.fuelCapacity} t${fuelSplit(g)}</dd>
        <dt>Credits</dt><dd>Cr${g.ship.credits.toLocaleString()}</dd>
        ${trip ? "" : scannedRow(round, true)}
      </dl>
      <h3>System</h3>
      <p class="world"><b>${esc(names.system)}</b> <span class="uwp">${starsLabel(system.stars)}</span></p>
      <dl>
        <dt>Bodies</dt><dd>${system.orbits.filter((o) => o.content.kind !== "empty").length} in ${system.orbits.length} orbits</dd>
        <dt>Gas giants</dt><dd>${system.placed.gasGiants}, ${bodies.filter((m) => m.kind === "moon").length} moons</dd>
        <dt>Belts</dt><dd>${system.placed.belts}</dd>
      </dl>
      <h3>Starport at ${esc(here.name)}</h3>${portInfo}
      ${systemFinder()}
      ${picked ? "" : `<h3>Go somewhere</h3><p class="note">Click a world, gas giant, moon or the highport to go there: into orbit, to land at its starport, or to dock; or a ship, to chase her. Moons and the highport show once zoomed in.</p>`}
      <p class="note">System generated by PlanetHex from ${esc(here.name)}'s seed and published profile, as at ${whenOf(g)}. Moon orbits and the highport are placed by the game.</p>`;
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-mode]")) {
      btn.addEventListener("click", () => {
        // In a fight the ship manoeuvres at Sensors, round by round.
        if (S.game!.ship.combat) return;
        // Stuck fast after a crash landing (landing.ts): nowhere until dug free.
        if (S.game!.ship.stuck && S.game!.ship.loc.mode === "landed") { showMessage("Stuck fast: dig her free first."); return; }
        const rel = btn.dataset.rx !== undefined ? { x: Number(btn.dataset.rx), y: Number(btn.dataset.ry) } : null;
        const kept = rel ? bodies.find((b) => b.key === btn.dataset.body) : undefined;
        const fixed = btn.dataset.x !== undefined && btn.dataset.mode === "space" ? { x: Number(btn.dataset.x), y: Number(btn.dataset.y) } : null;
        const field = btn.dataset.farc !== undefined ? { arc: Number(btn.dataset.farc), name: btn.dataset.fname ?? "" } : undefined;
        const fAt = kept && field ? roundRing(kept, field.arc) : kept;
        const to: Location = rel && kept && fAt ? { mode: "space", body: kept.key, x: fAt.x + rel.x, y: fAt.y + rel.y, rel, ...(btn.dataset.rock ? { rock: btn.dataset.rock } : {}), ...(field ? { field } : {}) }
          : fixed ? { mode: "space", body: btn.dataset.body!, ...fixed }
          : { mode: btn.dataset.mode as Location["mode"], body: btn.dataset.body!, ...(btn.dataset.site ? { site: btn.dataset.site as "shore" | "ice" | "spot" } : {}),
            ...(btn.dataset.sx ? { spot: { x: Number(btn.dataset.sx), y: Number(btn.dataset.sy), target: Number(btn.dataset.st) as LandingTarget, ...(btn.dataset.sb ? { base: true } : {}) } } : {}) };
        // Landing at a mark made at a settlement (Land near it): the town goes with her, its people from the scan, a
        // couple of km off, or as far as the safe site the sensors found (the bridge builds it beside her).
        const mk = S.game!.ship.mark;
        if (to.spot && mk?.near && !to.spot.base && Math.abs(mk.x - to.spot.x) < 1e-6 && Math.abs(mk.y - to.spot.y) < 1e-6) {
          const b = bodies.find((x) => x.key === to.body), people = b?.seed ? placesOf(b.seed)?.find((p) => p.name === mk.near)?.people ?? 0 : 0;
          to.spot = { ...to.spot, town: { name: mk.near, people, km: mk.site ? Math.max(1.5, parseFloat(mk.site) || 1.5) : 1.5 } };
        }
        setCourse(to);
      });
    }
    // The picked ship: target her, intercept her, close in, break off, drop her; and our answer to her hail (shared with Sensors).
    wireMissionShip(side);
    wireChase(side, () => render(null), (r) => {
      const tg = r.ship.target!, ch = r.ship.chase!;
      frameCourse(positionOf(spot(tg.track.frame, pathState({ ...ch.path!, t0: 0 }, ch.hours!, ch.hours!).p), system, bodies));
    }, () => switchTo("gunnery"));
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-sweep]")) b.addEventListener("click", () => {
      const r = startSweep(S.game!, S.crew, b.dataset.sweep!);
      if (!r.text) return;
      // A sweep starts fast-forwarded, as mining does (the user's, 12 December 2026): its hours are only waiting.
      const k = r.g.ship.busy?.tasks[r.g.ship.busy.tasks.length - 1];
      writeGame(k?.sweep && !fastForwarding(r.g).busy && !r.g.ship.combat ? fastForwardTo(r.g, k.startH + k.hours) : r.g);
      showMessage(r.text, false);
    });
    wireFuel(side, fuel);
    wireSystemFinder(side);
    side.querySelector<HTMLButtonElement>("#ev-answer")?.addEventListener("click", () => settleEvent((g) => answerDistress(g, (x) => startFight(x, S.crew, u, 7, { range: "close", cause: "A pirate's trap", surprise: true }))));
    side.querySelector<HTMLButtonElement>("#ev-salvage")?.addEventListener("click", () => settleEvent((g) => salvage(g, u)));
    // Stranded: the SOS sent (sos.ts), charged now.
    side.querySelector<HTMLButtonElement>("#sos-send")?.addEventListener("click", () => {
      const g = S.game!, here = hereOf(u, g);
      if (!strandedWhy(g, here)) return;
      const r = sendSos(g, u, here, d6);
      S.game = withHud(r.g, r.lines);
      writeGame(S.game);
      show("piloting");
    });
    side.querySelector<HTMLButtonElement>("#ev-loot")?.addEventListener("click", () => settleEvent(lootPrize));
    side.querySelector<HTMLButtonElement>("#ev-takeprize")?.addEventListener("click", () => {
      try {
        const r = takePrize(S.game!, S.crew);
        S.crew = r.crew;
        writeCrew(S.game!.ship.crewSeed, S.crew);
        settleEvent(() => r.g);
      } catch (err) { showMessage(errText(err)); }
    });
    side.querySelector<HTMLButtonElement>("#ev-ignore")?.addEventListener("click", () => settleEvent(ignoreEvent));
    // A find's notice: intercept her (targeted, as Sensors would), or leave her adrift.
    side.querySelector<HTMLButtonElement>("#ev-closein")?.addEventListener("click", () => {
      const r = interceptFind(S.game!, u, V.eventResult?.find ?? "");
      if (typeof r === "string") { showMessage(r); return; }
      V.eventResult = null;
      writeGame(r);
      show(current);
    });
    side.querySelector<HTMLButtonElement>("#ev-leavefind")?.addEventListener("click", () => {
      const id = V.eventResult?.find ?? "";
      V.eventResult = null;
      writeGame(leaveFind(stopByFind(S.game!, u), id));
      show(current);
    });
    side.querySelector<HTMLButtonElement>("#ev-ok")?.addEventListener("click", () => {
      // The time the work takes passes now: the clock fast-forwards to its end (if it is still going).
      const until = V.eventResult?.until;
      V.eventResult = null;
      if (until !== undefined && S.game?.ship.busy && !S.game.ship.combat) writeGame(fastForwardTo(S.game, until));
      show(current);
    });
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-serve]")) {
      btn.addEventListener("click", () => {
        const c = S.game!.ship.court, s = c?.options[Number(btn.dataset.serve)];
        if (!c || !s) return;
        const final = s.k === "years" || s.k === "life" || s.k === "death";
        if (!confirm(`${sentenceText(s, c.where)}?${final ? "\n\nThis ends the game: the ship's story is over." : s.k === "exile" ? `\n\nThe ship can never dock or land at ${c.where} again.` : s.k === "prison" ? "\n\nThe months pass at once, the ship impounded; wages, the mortgage and berthing keep running." : ""}`)) return;
        // A power taking back its own ships (trade/contraband.ts reclaim): their prize crews come back aboard.
        const before = S.game!.ship.prizes ?? [], next = serve(S.game!, Number(btn.dataset.serve), S.universe ?? undefined);
        writeGame(next);
        crewBack(S, before.filter((p) => !(next.ship.prizes ?? []).includes(p)).flatMap((p) => p.crew));
      });
    }
    side.querySelector<HTMLButtonElement>("#payfine")?.addEventListener("click", () => {
      try { writeGame(payFine(S.game!)); } catch (err) { showMessage(errText(err)); }
    });
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-prizecourt]")) b.addEventListener("click", () => {
      try { handInPrize(u, here, b.dataset.prizecourt!); } catch (err) { showMessage(errText(err)); }
    });
    // Dig a stuck ship free (landing.ts, house rule): 2D days of digging and shoring, a task the HUD can fast-forward.
    side.querySelector<HTMLButtonElement>("#digfree")?.addEventListener("click", () => {
      writeGame(digFree(S.game!));
    });
  };

  render(null);
  showEta();
  V.tickPanel = showEta;
  // Other ships in the system, this watch (traffic.ts), placed where they are now.
  let shownWatch = "", contacts: Contact[] = [];
  const contactsNow = () => {
    // The clock as it is now (a trip's fast-forward moves it): the watch's ships, each where it has got to.
    const gNow = now(S.game!), hr = trafficHour(gNow, dayOf);
    const key = `${gNow.at}|${Math.floor(hr / 6)}|${missionKey(gNow)}`;
    if (key !== shownWatch) { shownWatch = key; contacts = contactsIn(u, here, bodies, gNow, dayOf); }
    return contacts.map((c) => {
      const p = contactPosition(c, (l) => positionOf(l, system, bodies), hr);
      const known = identified(c, gNow, S.crew) || !!c.job;
      if (c.derelict) return { ...p, id: c.id, label: `${c.name} · ${c.mission === "struck to us" ? "prize" : "salvage"}`, colour: DERELICT_COLOUR };
      return { ...p, id: c.id, label: known ? `${c.name} · ${c.kind}${c.job ? (rivalOf(gNow, c.id) ? " · rival" : " · mission") : ""}` : "unidentified", colour: contactColour(gNow, u, here, c, known) };
    });
  };
  // A search area here (missionplay.ts): its patches still to cover shaded in the mission colour.
  const areasNow = () => running(S.game!).filter((p) => p.mission.rescue?.at === S.game!.at && !p.mission.rescue.found).map((p) => {
    const r = p.mission.rescue!, c = areaCentre(r, bodies, areaRel(u, here, r)) ?? { x: 0, y: 0 };
    return { ...c, km: areaKm(r), patches: r.patches, covered: [...r.covered, ...(r.rival?.covered ?? [])], colour: MISSION_COLOUR, label: `Search: the ${r.ship.name}` };
  });
  // The bodies scanned closely enough to count (corsair.ts scannedClosely): marked on the map (the user's, 15 December 2026).
  const scannedNow = () => { const sc = S.game!.ship.scans ?? []; return new Set(bodies.filter((b) => b.seed && sc.some((x) => x.seed === b.seed && scannedClosely(b, x))).map((b) => b.key)); };
  return mountSystemView(view, system, bodies, { ship: shipNow, onSelect: render, contacts: contactsNow, keep: `pilot|${g.at}`, areas: areasNow, scanned: scannedNow,
    sites: () => sitesOnMap(S.game!, bodies),
    fields: () => fieldsOnMap(S.game!, bodies, S.game!.ship.trip ? null : shipPlace(S.game!.ship.loc, system, bodies)),
    contact: V.pilotContact ?? (g.ship.target?.at === g.at ? g.ship.target.id : null),
    courses: () => {
      const gNow = S.game!, tg = gNow.ship.target;
      if (!tg || tg.at !== gNow.at) return [];
      const hr = trafficHour(now(gNow), dayOf), F = positionOf({ mode: "orbit", body: tg.track.frame }, system, bodies);
      const au = (p: Vec) => ({ x: F.x + p[0] / AU_KM, y: F.y + p[1] / AU_KM });
      const ch = gNow.ship.chase, meetAt = ch?.path && ch.start !== undefined && ch.hours !== undefined ? ch.start + ch.hours : null;
      const until = Math.min(trackEnd(tg.track), hr + Math.max(2, meetAt !== null ? (meetAt - hr) * 1.15 : 12));
      const her = Array.from({ length: 61 }, (_, i) => trackState(tg.track, hr + ((until - hr) * i) / 60)).filter((s) => !!s).map((s) => au(s!.p));
      const out: ReturnType<NonNullable<import("./systemview").SystemViewOptions["courses"]>> = [{ points: her, colour: "#ffc96b", dash: true }];
      if (ch?.path && meetAt !== null && (ch.stage === "to-range" || ch.stage === "to-meet")) {
        const from = Math.max(0, hr - ch.start!), path = { ...ch.path, t0: 0 };
        const ours = Array.from({ length: 61 }, (_, i) => au(pathState(path, ch.hours!, from + ((ch.hours! - from) * i) / 60).p));
        const meet = trackState(tg.track, meetAt);
        out.push({ points: ours, colour: "#7dffb0", ...(meet ? { mark: { ...au([meet.p[0] + ch.off[0], meet.p[1] + ch.off[1]]), label: `meet ${whenOf(later(now(gNow), Math.max(0, meetAt - hr)))}` } } : {}) });
        if (ch.stage === "to-range" && ch.rangeAt !== undefined) out.push({ points: [], colour: "#5fd4ff", mark: { ...au(pathState(path, ch.hours!, ch.rangeAt).p), label: "in range" } });
      }
      return out;
    },
    onContact: (id) => { V.pilotContact = id; if (id) render(null); } });
}

/** Deal with the encounter. */
const settleEvent = (f: (g: GameState) => GameState) => {
  const before = restartTrip(S.game!, S.universe!), ev = before.ship.event;
  const next = f(before);
  // What came of it, from the lines it added to the log: shown at Piloting until it is dismissed.
  const old = before.ship.log ?? [], log = next.ship.log ?? [];
  const added = old.length ? log.slice(0, Math.max(0, log.indexOf(old[0]!))) : log;
  // The work it started (salvaging, securing a prize...): OK fast-forwards to its end.
  const had = new Set((before.ship.busy?.tasks ?? []).map((x) => x.startH + "|" + x.label));
  const started = (next.ship.busy?.tasks ?? []).filter((x) => !had.has(x.startH + "|" + x.label));
  const until = started.length ? Math.max(...started.map((x) => x.startH + x.hours)) : undefined;
  if (ev && added.length) V.eventResult = { title: ev.title, lines: added.map((l) => l.replace(/^\d{3}-\d{4} /, "")).reverse(), ...(until !== undefined ? { until, work: started.map((x) => x.label.toLowerCase()).join(" and "), hours: Math.max(...started.map((x) => x.hours)) } : {}) };
  writeGame(next);
  if (S.game!.ship.combat && current !== "gunnery") switchTo("gunnery");
};
