/**
 * Sensors' Local and Traffic tabs: the ships about, what the sensors make of one, our weapons, and lying in wait.
 */
import { missionShipOf } from "../shared/contactid";
import { ourShip } from "../shared/combat/ourship";
import { inCompany } from "../shared/escort";
import { signed, esc } from "../shared/text";
import type { GameState } from "../shared/game";
import { S } from "./session";
import { SHIP } from "../shared/ship";
import { show, current } from "./shell";
import { BAND_NAME, type Band, kmText, rangeBand } from "../shared/distance";
import { ammoText, defencesText } from "../shared/combat/engine";
import { mountText } from "../shared/combat/ships";
import { warheadOf } from "../shared/combat/ordnance";
import { lurkBlock, waitForShip, stopLurking } from "../shared/lurk";
import { V } from "./view";
import { chartedHtml } from "./planetview";
import { placeAndGo, wireGoIn } from "./raidview";
import { jobOfContact, type WarnHow } from "../shared/missionplay";
import { wireMissionShip, wireDerelict, wireChase, hailContact, scanContact, warnRival, attackContact, byRange, contactName } from "./contacts";
import { shipActsHtml, shipNotesHtml } from "./shipacts";
import { sensorOperator, trafficOf, type Contact } from "../shared/traffic";
import { classOf, classInName, pictureOf, switchTransponder } from "../shared/sensing";
import { struckNear } from "../shared/pursuit";
import { skillOf } from "../shared/skills";
import { atStation } from "./atstation";
import { coverText, coverOf } from "../shared/marque";
import { hereOf, systemNow } from "../shared/whereabouts";
import { authorityOf } from "../shared/law";
import { busyText, doing } from "../shared/tasks";
import { writeGame } from "../shared/store";
import { writeLive } from "./html";
import type { Sighting, Desk } from "./desk";
import { lastResult, dropResult } from "./fightview";

/** What the law makes of calling on a ship to heave to: nothing where our letter of marque covers her, or a job is for the power whose space this is (fights.ts ownJob). */
function crimeSaid(c: Contact, known: boolean): string {
  const g = S.game!, here = hereOf(S.universe!, g), official = jobOfContact(g, c.id)?.mission.official;
  return official && official === authorityOf(here).id ? "She is our job here, and the law won't count it against us."
    : known && coverOf(g, S.universe!, here, c) ? "Our letter of marque covers her."
    : "Against a lawful ship it is piracy, whatever she does.";
}

/** Lying in wait, at Sensors (lurk.ts): until a ship comes within range, or a day, or six hours. */
function lurkHtml(): string {
  const g = S.game!;
  // Already lying in wait: a Stop button, ending it where the clock has got to.
  if (doing(g, "lurk")) return `<h3>Lie in wait</h3>
    <div class="acts"><button type="button" class="act danger" id="lurk-stop" data-icon="⏹️">Stop waiting</button></div>
    <p class="note">Lying in wait: ${esc(busyText(g))}. Stop, and the clock stays where it has got to.</p>`;
  const why = lurkBlock(g);
  const dis = why ? ` disabled title="${esc(why)}"` : "";
  return `<h3>Lie in wait</h3>
    <div class="acts"><button type="button" class="act" data-lurk="0"${dis}>Until a ship comes</button>
      <button type="button" class="small" data-lurk="168"${dis}>Up to a week, or the first ship</button><button type="button" class="small" data-lurk="24"${dis}>Up to a day, or the first ship</button><button type="button" class="small" data-lurk="6"${dis}>Up to six hours, or the first ship</button></div>
    <p class="note">${why ? `${esc(why)}.` : "Hold here, and let the clock run until a ship comes within Very Long range (50,000 km), where she can be hailed or fought."} At a busy highport that's minutes; by a gas giant, its skimmers and the odd trader topping up, often many hours; out in the empty reaches, perhaps never (the open wait gives up after a fortnight).</p>`;
}

/** Wait for a ship (lurk.ts waitForShip), and have her picked when she comes. */
function lieInWait(max0: number): void {
  const r = waitForShip(S.game!, S.crew, S.universe!, max0);
  if (!r) return;
  if (r.met) V.sensorsTarget = r.met;
  writeGame(r.g);
  show(current);
}

/** Our ship's weapons, under the range plot when there's no fight: each mount, its gunner, ammunition and state, and the software. */
export function weaponsStatusHtml(g: GameState): string {
  const sh = ourShip(g, S.crew);
  const range = (r: string | null) => r ? BAND_NAME[r as Band] : "special";
  const rows = sh.mounts.map((m, i) => {
    const gunner = sh.crew.gunners[i];
    const ammo = ammoText(m);
    return `<tr><td>${esc(m.label)}</td><td>${m.groups.map((x) => `${x.count > 1 ? `${x.count} × ` : ""}${esc(x.label)}${x.sand ? "" : ` <span class="m">${range(x.range)}${x.dice ? `, ${x.dice}D${x.multiple > 1 ? ` ×${x.multiple}` : ""}` : ""}</span>`}`).join("<br>") || "empty"}</td>
      <td>${gunner ? `${esc(gunner.name)} <span class="m">Gunner ${signed(gunner.dm)}</span>` : `<span class="loss">nobody</span>`}</td><td>${ammo || "n/a"}</td>
      <td>${m.state === "ok" ? "ready" : `<span class="loss">${m.state}</span>`}</td></tr>`;
  }).join("");
  const st = sh.stores ?? { sand: 0, missiles: 0 };
  return `<h3 class="top">Our weapons</h3>
    ${sh.mounts.length ? `<table class="trade"><tr><th>Mount</th><th>Weapons</th><th>Gunner</th><th>Loaded</th><th>State</th></tr>${rows}</table>` : `<p class="note">The ship carries no weapons.</p>`}
    ${sh.mounts.length ? `<p class="note">The gunners take the mounts first, the best at Gunner (turret) first; then the marines and the crew with no post of their own in a fight, those with Gunner first. The pilots, engineers, captain and sensor operator stay at their posts. A drill turret's gunner works its drill when mining.</p>` : ""}
    ${defencesText(sh) ? `<p class="m">Defences: ${esc(defencesText(sh))}</p>` : ""}
    <p class="m">Magazine: ${st.sand} sand canisters, ${st.missiles} missiles${Object.entries(st.ord ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `, ${n} ${esc(warheadOf(k).label.toLowerCase())}s`).join("")} · Fire Control/${sh.fireControl ?? 0} · Evade/${sh.evade ?? 0} · armour ${sh.armour} · sensors ${esc(SHIP.sensors)} (DM${signed(SHIP.sensorDM)})</p>`;
}

/** Our weapons in a line, for under a picked ship's reading: "Our weapons: Double turret 1 (Pulse Laser, Sandcaster), ready". */
function weaponsLine(g: GameState): string {
  const sh = ourShip(g, S.crew);
  if (!sh.mounts.length) return "Our weapons: none.";
  return `Our weapons: ${sh.mounts.map((m) => `${mountText(m)}, ${m.state === "ok" ? "ready" : m.state}`).join("; ")}. With no ship picked, the full list is here.`;
}

/** The actions on a picked ship (shipacts.ts), and the links in her reading. */
function wireOrders(d: Desk, root: HTMLElement): void {
  wireMissionShip(root);
  wireDerelict(root);
  // Piloting's chase controls here too (the user's, 9 December 2026): target, intercept, close in, break off.
  wireChase(root, () => d.pick());
  root.querySelector<HTMLButtonElement>("button[data-hail]")?.addEventListener("click", () => {
    const pick = d.contacts().find((x) => x.c.id === V.sensorsTarget);
    if (pick) hailContact(pick.c, pick.km);
  });
  root.querySelector<HTMLButtonElement>("button[data-shipscan]")?.addEventListener("click", (e) => {
    const pick = d.contacts().find((x) => x.c.id === V.sensorsTarget);
    if (pick && !(e.currentTarget as HTMLButtonElement).disabled) scanContact(pick.c, pick.km);
  });
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-warn]")) b.addEventListener("click", () => {
    const pick = d.contacts().find((x) => x.c.id === V.sensorsTarget);
    if (!pick || b.disabled) return;
    if (b.dataset.warn === "threaten" && !confirm(`Threaten the ${pick.c.name}? If it goes badly she may open fire.`)) return;
    warnRival(pick.c, pick.km, b.dataset.warn as WarnHow, Math.atan2(pick.dy, pick.dx));
    d.showSide();
  });
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-attack]")) b.addEventListener("click", () => {
    const pick = d.contacts().find((x) => x.c.id === V.sensorsTarget);
    if (!pick || b.disabled) return;
    if (b.dataset.attack === "fire" && !confirm(`Open fire on ${pick.known ? `the ${pick.c.name}` : "the unidentified contact"} without warning?`)) return;
    if (b.dataset.attack === "demand" && !confirm(`Order ${pick.known ? `the ${pick.c.name}` : "the unidentified contact"} to heave to? She may run or fight. ${crimeSaid(pick.c, pick.known)}`)) return;
    attackContact(pick.c, pick.km, b.dataset.attack as "demand" | "fire", Math.atan2(pick.dy, pick.dx));
  });
}

/** The Combat training tab's right panel: our ship as she would fight. */
export function readinessHtml(): string {
  const g = S.game!;
  const sh = ourShip(g, S.crew);
  const gunners = sh.crew.gunners.filter(Boolean).length;
  return `<h2>Sensors</h2><h3>Our ship, ready to fight</h3>
    <dl><dt>Hull</dt><dd>${sh.hull} of ${sh.hullMax} points</dd>
      <dt>Armour</dt><dd>${sh.armour}</dd><dt>Thrust</dt><dd>${sh.thrust} G</dd>
      <dt>Sensors</dt><dd>${esc(SHIP.sensors)} (DM${signed(sh.sensorDM)})</dd>
      <dt>Software</dt><dd>Fire Control/${sh.fireControl ?? 0}, Evade/${sh.evade ?? 0}</dd>
      <dt>Guns manned</dt><dd>${gunners} of ${sh.mounts.length}</dd>
      <dt>Pilot</dt><dd>${esc(sh.crew.pilot.name)} <span class="m">DM${signed(sh.crew.pilot.dm)}</span></dd>
      <dt>Sensors op</dt><dd>${esc(sh.crew.sensors.name)} <span class="m">DM${signed(sh.crew.sensors.dm)}</span></dd></dl>
    <p class="note">A practice fight changes nothing: the ship, the crew, the money and the clock are as they were afterwards.</p>`;
}

/** The Traffic tab's right panel: how busy the system is. */
export function trafficSide(d: Desk, id: string | null): void {
  const { u, here, side } = d;
  const t = trafficOf(u, here), op = sensorOperator(S.crew);
  const pickT = !S.game!.ship.jump ? d.contacts().find((x) => x.c.id === id) : undefined;
  if (writeLive(side, `<h2>Sensors</h2>${!S.game!.ship.jump ? shipActsHtml(S.game!, S.crew, pickT) : ""}${atStation("sensors")}<h3>Traffic at ${esc(here.name)}</h3>
    <p>About <b>${t.arrivals}</b> ship${t.arrivals === 1 ? "" : "s"} a day arrive on the trade routes, and ${t.local} local craft work the system.</p>
    ${t.routes.length ? `<dl>${t.routes.map((r) => `<dt>${esc(r.world.name)}</dt><dd>${esc(r.label)}</dd>`).join("")}</dl>` : `<p class="note">No regular trade routes${here.zone === "R" ? ": a Red Zone is closed to travel" : ""}.</p>`}
    <p>${esc(t.space.label)}.</p>
    ${inCompany(S.game!) ? `<p>${esc(inCompany(S.game!)!)}</p>` : ""}
    <p class="m">Sensors: ${esc(op?.name ?? "nobody")}, Electronics (sensors) ${Math.max(-3, skillOf(op, "Electronics", "sensors"))}. Ships with their transponders on name themselves; the rest have to be made out, within 50,000 km, by an Average (8+) Electronics (sensors) check or a detailed scan.</p>`)) wireOrders(d, side);
}

/** The picked ship's reading: what she shows of herself, and what the sensors make of her. */
function contactHtml(d: Desk, pick: Sighting): string {
  const { u, here } = d;
  const { c, km, known, dx, dy } = pick, band = rangeBand(km), dark = c.kind === "Unknown" && !c.derelict;
  const bearing = Math.round(((90 - (Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360);
  return `<div class="cblock"><h3>Contact</h3>
    <p class="world"><b>${known ? esc(c.name) : "Unidentified"}</b>${known && !dark && !classInName(c) ? ` <span class="m">${esc(classOf(c))}</span>` : ""}</p>
    <dl><dt>Range</dt><dd><span data-live="d-range">${band}, ${kmText(km)}</span>${band === "Very Long" || band === "Distant" ? ` <span class="m">beyond the turrets' working range</span>` : ""}</dd><dt>Bearing</dt><dd><span data-live="d-bearing">${String(bearing).padStart(3, "0")}°</span></dd>
      <dt>Transponder</dt><dd>${c.transponder ? "on" : "off"}</dd>
      ${(() => {
        // A mission's own contact (missionplay.ts): which mission she is part of.
        const j = c.job ? jobOfContact(S.game!, c.id) : undefined;
        const role = { lost: "The lost ship", rival: `A rival, after the ${j?.mission.rescue?.ship.name ?? "lost ship"} too`, pirate: "One of the pirates", target: "Mission target" }[missionShipOf(c.id)?.part ?? "target"];
        return j ? `<dt>Mission</dt><dd class="mission-note">${esc(role)}</dd>` : "";
      })()}
      ${(() => {
        // Our letter of marque (marque.ts coverText): whether it covers her, once we know whose she is.
        const cv = coverText(S.game!, u, here, c);
        return !cv ? "" : `<dt>Letter</dt><dd>${known ? `<span class="${cv.covered ? "gain" : "loss"}">${esc(cv.text)}</span>` : `<span class="m">Unidentified: no telling whose she is.</span>`}</dd>`;
      })()}
      ${known && !dark ? `<dt>Class</dt><dd>${esc(classOf(c))}</dd><dt>Tonnage</dt><dd>${c.tons.toLocaleString()} t</dd>` : ""}${known ? `<dt>Doing</dt><dd>${esc(c.mission)}</dd>` : ""}</dl></div>
    ${(() => {
      // What the sensors make of her (sensing.ts): the detail at this range, and what it shows.
      const sc = pictureOf(c, km, S.game!, S.crew);
      // A ship running dark (Unknown) gives no class or tonnage of her own: those are what the sensors make of her,
      // about her size at Limited detail, her design and true tonnage at Full (Short range or nearer).
      const lines = sc.lines.filter((l) => !(known && !dark && (l.label === "Tonnage" || l.label === "Class")));
      return `<div class="cblock"><h3>Sensors</h3><p class="m">${sc.level === "None" ? "Nothing at this range." : `${esc(`${sc.level} detail, ${sc.by}`)}.`}</p>
        ${lines.length ? `<dl>${lines.map((l) => `<dt>${esc(l.label)}</dt><dd>${esc(l.text)}</dd>`).join("")}</dl>` : ""}`;
    })()}
    ${known ? "" : `<p class="note">No transponder, and the sensors can't tell who she is from here. Hail her, scan her, or get closer.</p>`}
    </div>${shipNotesHtml(S.game!, pick)}`;
}

/** Local's right panel and lower strip; on Traffic, the strip alone (`lowerOnly`). */
export function showLocal(d: Desk, id: string | null, lowerOnly: boolean): void {
  const { u, here, side, status } = d;
  const inSpace = !S.game!.ship.jump;
  const result = lastResult();
  const list = inSpace ? d.contacts().filter((x) => x.km <= 300_000).sort(byRange(S.game!)) : [];
  // Picked in Traffic (or at Piloting), she may be further off than Local's list reaches: shown all the same, to target
  // and intercept (playtest, 14 December 2026: a wreck 43M km off picked there showed nothing).
  const pick = list.find((x) => x.c.id === id) ?? (id && inSpace ? d.contacts().find((x) => x.c.id === id) : undefined);
  const detail = pick ? contactHtml(d, pick) : "";
  const stations = inSpace ? d.stations() : [], bodies = stations.length ? systemNow(S.game!, u).bodies : [];
  const acts = inSpace ? shipActsHtml(S.game!, S.crew, pick) : `<p class="note">In Jump Space: nothing to see.</p>`;
  const html = `<h2>Sensors</h2>
    ${acts}
    ${inSpace && inCompany(S.game!) ? `<p class="note">${esc(inCompany(S.game!)!)}</p>` : ""}
    ${stations.map(({ q }) => (q ? placeAndGo(q, bodies) : "")).join("")}${chartedHtml(stations.flatMap(({ c }) => c ?? []))}
    ${atStation("sensors")}
    <div class="${S.game!.ship.dark ? "event" : ""}"><p>Transponder: <b>${S.game!.ship.dark ? `<span class="loss">off, running dark</span>` : "on"}</b>
      <button type="button" class="small" id="transponder">${S.game!.ship.dark ? "Switch it on" : "Switch it off"}</button></p>
      <p class="note">${S.game!.ship.dark ? "Yellow alert. Nobody can name us from our transponder. A ship we attack, or one looking on, has to work out who we are through our jamming. No starport will clear a ship running dark to dock or land." : "Ships we attack, and anyone watching, know exactly who we are. Switched off, we run dark."}</p></div>
    ${lurkHtml()}
    ${result ? `<div class="event"><p class="world"><b>${esc(result.title)}</b></p>${result.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
      ${S.game!.ship.event ? `<p class="note">${esc(S.game!.ship.event.title)}: waiting at Piloting.</p>` : ""}<button type="button" class="small" id="fight-ok">OK</button></div>` : ""}
    ${list.length ? `<h3>Ships within 300,000 km</h3><ol class="contacts">${list.map(({ c, km, known }) =>
      `<li data-contact="${esc(c.id)}" class="${c.id === id ? "on" : ""}">${contactName(S.game!, u, here, c, known)}${known && coverOf(S.game!, u, here, c) ? ` <span class="gain" title="Our letter of marque covers an attack on her">letter</span>` : ""} <span class="m" data-live="c-${esc(c.id)}">${rangeBand(km)}, ${kmText(km)}</span></li>`).join("")}</ol>` : ""}
    `;
  // Every couple of seconds only the ranges and bearing move: when nothing else has changed, just those figures
  // are written, in place, so buttons, tooltips and focus survive and a click mid-update isn't lost.
  // The lower strip: the picked ship's reading across the width, our weapons in a line beneath; with none picked, our
  // weapons in full. What can be done with her is at the top of the right-hand panel (shipacts.ts).
  const low = pick ? `<div class="contact-strip">${detail}</div><p class="m weapons-line">${esc(weaponsLine(S.game!))}</p>`
    : lowerOnly ? `<p class="note">Click a ship in the list for what the sensors make of her.</p>` : weaponsStatusHtml(S.game!);
  if (writeLive(status, low)) wireOrders(d, status);
  if (lowerOnly || !writeLive(side, html)) return;
  wireOrders(d, side);
  wireGoIn(side);
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-lurk]")) b.addEventListener("click", () => lieInWait(Number(b.dataset.lurk)));
  side.querySelector<HTMLButtonElement>("#lurk-stop")?.addEventListener("click", () => { writeGame(stopLurking(S.game!)); d.showSide(); });
  side.querySelector<HTMLButtonElement>("#fight-ok")?.addEventListener("click", () => { dropResult(); d.showSide(); });
  side.querySelector<HTMLButtonElement>("#transponder")?.addEventListener("click", () => {
    writeGame(switchTransponder(S.game!, S.universe ?? undefined, S.universe ? struckNear(S.game!, S.universe) : []));
    d.showSide();
  });
  for (const li of side.querySelectorAll<HTMLElement>("li[data-contact]")) li.addEventListener("click", () => { d.pick(li.dataset.contact!); });
}
