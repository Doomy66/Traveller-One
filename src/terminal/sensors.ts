/**
 * Sensors: the range plot, the tabs in its place, and the panels beside and under it.
 */
import { identified } from "../shared/sensing";
import { esc } from "../shared/text";
import { S } from "./session";
import { content } from "./shell";
import { sidePanel, writeLive } from "./html";
import type { Body } from "../shared/bodies";
import { V } from "./view";
import { hereOf, systemNow } from "../shared/whereabouts";
import { systemOfWorld } from "../shared/universe";
import { clockHours } from "../shared/calendar";
import { trafficHtml, contactColour, missionContact } from "./contacts";
import { onFoot, trainingHtml, wireTraining } from "./training";
import { groundHelp } from "./groundsetup";
import { dropGround, groundOn, groundSide, mountGround } from "./groundview";
import { showBoarding } from "./boardview";
import { showRaid } from "./raidview";
import { contactsIn, contactPosition, type Contact } from "../shared/traffic";
import { positionOf, shipAt } from "../shared/travel";
import { AU_KM } from "@planethex/gen/jump";
import { atStation } from "./atstation";
import { mountRangePlot } from "./rangeplot";
import { now } from "../shared/gameclock";
import type { Desk } from "./desk";
import { lastFightHtml, showFight, dropFight } from "./fightview";
import { showPort, leavePort } from "./porttab";
import { beltBody, planetSheet, planetSide } from "./planettab";
import { weaponsStatusHtml, readinessHtml, trafficSide, showLocal } from "./localtab";

/**
 * Sensors: a range plot of the ships around this one (rangeplot.ts), out to Distant range, with the other tabs in its
 * place; in a fight, the fight.
 */
export function sensors(): () => void {
  const fight = S.game!.ship.combat;
  // A boarding being fought out on foot has the fight's place until it is settled.
  if (fight) { if (!showBoarding(fight)) showFight(fight); return () => {}; }
  // And so has a raid on a corsair base.
  if (showRaid()) { dropFight(); return () => {}; }
  dropFight(); dropGround();
  const u = S.universe!, here = hereOf(u, S.game!);
  const outer = document.createElement("section");
  outer.className = "view weapons-view";
  const view = document.createElement("div");
  view.className = "weapons-plot";
  const status = document.createElement("div");
  status.className = "weapons-status";
  status.innerHTML = weaponsStatusHtml(S.game!);
  // The tabs switch what the main view shows, so they sit over it.
  const tabsNav = document.createElement("nav");
  tabsNav.className = "subtabs weapons-tabs";
  const drawTabs = () => {
    const belt = beltBody(u);
    if (V.sensorsSheet === "belt" && !belt) V.sensorsSheet = "planet";
    // The Belt tab has no strip: prospecting heads its page (terminal.css .weapons-view.belting).
    outer.classList.toggle("belting", V.sensorsSheet === "belt");
    const tabs: [typeof V.sensorsSheet, string][] = [["plot", "Local"], ["planet", "Planet"], ...(belt ? [["belt", "Belt"] as [typeof V.sensorsSheet, string]] : []),
      ["traffic", "Traffic"], ["port", "Observation port"], ["training", "Combat training"], ["lastfight", "Last fight"]];
    tabsNav.innerHTML = tabs.map(([id, label]) => `<button type="button" data-gsheet="${id}" class="${V.sensorsSheet === id ? "on" : ""}">${label}</button>`).join("");
  };
  drawTabs();
  outer.append(tabsNav, view, status);
  const side = sidePanel("Sensors", "");
  content.append(outer, side);
  // The traffic list, in the plot's place when it is picked (sensorsSheet).
  const sheet = document.createElement("div");
  sheet.className = "panel-body sheet";
  view.append(sheet);
  // A handler that writes the game has the station drawn afresh at once (onGame); its own showSheet and showSide after
  // that would draw on this, the old one, and repoint planetview's map controls at a map no longer on the page.
  let drawnSheet: typeof V.sensorsSheet | null = null;
  const showSheet = () => {
    if (!outer.isConnected) return;
    // Another tab's page cleared first: the traffic is only written where it has changed since it was last drawn.
    if (drawnSheet !== V.sensorsSheet) { writeLive(sheet, ""); drawnSheet = V.sensorsSheet; }
    sheet.hidden = V.sensorsSheet === "plot" || V.sensorsSheet === "port";
    const canvas = view.querySelector<HTMLCanvasElement>("canvas.rangeplot");
    if (canvas) canvas.style.visibility = V.sensorsSheet !== "plot" ? "hidden" : "";
    showPort(view, u);
    if (V.sensorsSheet === "traffic") writeLive(sheet, S.game!.ship.jump ? `<p class="note">In Jump Space: nothing to see.</p>` : trafficHtml(u, here, S.game!));
    // A practice fight on foot, once begun, has the sheet to itself until it is ended.
    const onDeck = V.sensorsSheet === "training" && groundOn();
    sheet.classList.toggle("on-deck", onDeck);
    if (onDeck) mountGround(sheet); else if (V.sensorsSheet === "training") sheet.innerHTML = trainingHtml();
    if (V.sensorsSheet === "lastfight") sheet.innerHTML = lastFightHtml(S.game!);
    // The belt the ship is at: its sites and the work at the one she is by (filled by showSide).
    if (V.sensorsSheet === "belt") {
      const b = beltBody(u);
      // Its heading is the field's, written with the page (prospectview.ts beltMainHtml).
      sheet.innerHTML = b ? `<div class="planet"><div class="belt-work"></div></div>` : `<p class="note">The ship is not at a belt.</p>`;
    }
    if (V.sensorsSheet === "planet") planetSheet(desk);
  };
  wireTraining(sheet, () => { if (V.sensorsSheet === "training") desk.redraw(); });
  tabsNav.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-gsheet]");
    if (!t) return;
    V.sensorsSheet = t.dataset.gsheet as typeof V.sensorsSheet;
    desk.redraw();
  });
  // Picking a ship in the traffic list: her reading in the lower strip.
  sheet.addEventListener("click", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("tr[data-contact]");
    if (!row || V.sensorsSheet !== "traffic") return;
    V.sensorsTarget = row.dataset.contact!;
    plot.select(V.sensorsTarget);
    for (const r of sheet.querySelectorAll("tr[data-contact]")) r.classList.toggle("on", r === row);
    desk.showSide();
  });
  // The system as it is now, and the traffic this watch (changes every six game hours).
  let key = "", contacts: Contact[] = [], sys: { system: ReturnType<typeof systemOfWorld>["system"]; bodies: Body[] } | null = null;
  const refresh = () => {
    const g = now(S.game!);
    const k = `${g.at}|${Math.floor(clockHours(g) / 6)}`;
    if (k === key && sys) return;
    key = k;
    sys = systemNow(S.game!, u);
    contacts = contactsIn(u, here, sys.bodies, g);
  };
  /** Each contact from the ship: km east and north, and the rest. */
  const relative = () => {
    refresh();
    const g = S.game!, { system, bodies } = sys!;
    const at = shipAt(g, system, bodies);
    return contacts.map((c) => {
      const p = contactPosition(c, (l) => positionOf(l, system, bodies), clockHours(now(g)));
      const dx = (p.x - at.x) * AU_KM, dy = -(p.y - at.y) * AU_KM;
      const km = Math.hypot(dx, dy);
      return { c, dx, dy, km, known: identified(c, km, g, S.crew) };
    });
  };
  const showSide = (id: string | null) => {
    if (!outer.isConnected) return; // drawn afresh (showSheet)
    // Each tab's own right panel and lower strip.
    if (V.sensorsSheet === "planet" || V.sensorsSheet === "belt") { planetSide(desk); return; }
    if (V.sensorsSheet === "lastfight") {
      const f = S.game!.ship.lastFight;
      writeLive(side, `<h2>Sensors</h2>${atStation("sensors")}<h3>Last fight</h3>${f ? `<p>${esc(f.title.replace(/\.$/, ""))}${f.training ? " (training)" : ""}, ${esc(f.date)}.</p>
        <p class="note">Click a line's roll to see the dice and every DM. Kept until the next fight ends.</p>` : `<p class="note">No fight yet.</p>`}`);
      writeLive(status, weaponsStatusHtml(S.game!));
      return;
    }
    if (V.sensorsSheet === "training") {
      if (groundOn()) { groundSide(side, status, () => desk.redraw()); return; }
      writeLive(side, onFoot() ? groundHelp() : readinessHtml());
      writeLive(status, weaponsStatusHtml(S.game!));
      return;
    }
    if (V.sensorsSheet === "traffic") trafficSide(desk, id);
    // The lower strip on Traffic: the ship picked in the list, as on Local.
    showLocal(desk, id, V.sensorsSheet === "traffic");
  };
  const desk: Desk = {
    u, here, sheet, side, status, contacts: relative,
    pick: (id = V.sensorsTarget) => { V.sensorsTarget = id; plot.select(id); showSide(id); },
    showSide: () => showSide(V.sensorsTarget),
    redraw: () => { if (!outer.isConnected) return; drawTabs(); showSheet(); showSide(V.sensorsTarget); },
  };
  const plot = mountRangePlot(view, () => !S.game!.ship.jump ? relative().map(({ c, dx, dy, known }) => ({
    id: c.id, dx, dy, label: known ? c.name : "?",
    colour: contactColour(S.game!, u, here, c, known), first: missionContact(S.game!, c),
  })) : [], (id) => { V.sensorsTarget = id; showSide(id); });
  plot.select(V.sensorsTarget);
  let plotted = V.sensorsTarget;
  // The sheet first: the Belt tab's page (.belt-work) is filled by showSide, so it must be there to fill, or it stays
  // blank until the next refresh (the user's, 7 December 2026: the Belt screen blanking out and redrawing).
  showSheet();
  showSide(V.sensorsTarget);
  // The ranges change as ships move: the panel (and the traffic list, if shown) follows every couple of seconds.
  // A pick made elsewhere (a prize targeted as the fight ends, placeFinds) is marked on the plot too.
  const timer = setInterval(() => { if (plotted !== V.sensorsTarget) { plotted = V.sensorsTarget; plot.select(V.sensorsTarget); } showSide(V.sensorsTarget); if (V.sensorsSheet === "traffic") showSheet(); }, 2000);
  return () => {
    clearInterval(timer);
    plot.dispose();
    leavePort();
  };
}
