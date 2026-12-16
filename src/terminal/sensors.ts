/**
 * Sensors and weapons: the range plot and the fight, the Planet, Belt and Port tabs, scans, mining and lying in wait.
 */
import { holdsShip, busyText, writeGame, endTaskNow, now, logDate, type GameState } from "../shared/game";
import { sitePilotHtml, beltScanCheck, beltMainHtml, prospectHtml } from "./prospectview";
import { S } from "./session";
import { kitOf, mineHere, fieldOf, fieldPlace, seekField, scanField, beltScanOf, fieldLoc, siteHere, type Pace } from "../shared/prospect";
import { SHIP, readShipChoice } from "../shared/ship";
import { cargoTons } from "../shared/trade/market";
import { showMessage, show, current, content } from "./shell";
import { esc, sidePanel } from "./html";
import { playerShip, BAND_NAME, type Band } from "../shared/combat/ships";
import { hullLost } from "../shared/upkeep";
import { runningSoftware } from "../shared/software";
import { ammoText, defencesText, outcomeText } from "../shared/combat/engine";
import { warheadOf } from "../shared/combat/ordnance";
import type { Body } from "../shared/bodies";
import { landingTarget, searchSite, type LandingMark } from "../shared/landing";
import { LURKING, waitForShip, stopLurking } from "../shared/lurk";
import { V } from "./view";
import { fightLine, mountCombat, type CombatView } from "./combatview";
import { hushCrew, combatAct, hushHand, combatActions } from "../shared/combat/game";
import { scuttleHer, scuttleWanted, nobodyAboard, jobOfContact, rivalOf, RIVAL_FIRES, type WarnHow } from "../shared/missionplay";
import { standDown, bystanders, attackBlocked, outgunAt } from "../shared/fights";
import { hereOf, ourState } from "../shared/whereabouts";
import { systemOfWorld, savedWorldOf } from "../shared/universe";
import { clockHours } from "../shared/calendar";
import { bodiesFor } from "../shared/bases";
import { planetHere, planetHtml, planetShown, probeSpot, drawPlanetMap, notesOf, showScans, showFoundBases, placesOf, baseOf, planetSideHtml, bodiesHtml, type ScanView, type LandingView } from "./planetview";
import { trafficHtml, wireMissionShip, wireDerelict, wireChase, hailContact, warnRival, attackContact, byRange, missionShipHtml, derelictHtml, chaseHtml, hailHtml, contactColour, missionContact } from "./contacts";
import { trainingHtml, wireTraining } from "./training";
import { hiddenBaseBody } from "../shared/corsair";
import { cannotLandOn } from "../shared/course";
import { contactsIn, contactPosition, identified, sensorOperator, trafficOf, rangeBand, type Contact } from "../shared/traffic";
import { tripPosition, progress, shipPlace, positionOf, ORBIT_KM } from "../shared/travel";
import { AU_KM } from "@planethex/gen/jump";
import { lastScan, scanBody, scanOf, sensorKinds, SENSOR_NAME } from "../shared/scan";
import { handOf, UNTRAINED, skillOf } from "../shared/skills";
import { moraleDM } from "../shared/payroll";
import { courseButton, siteLoc, setCourse } from "./helm";
import { atStation } from "./atstation";
import { routeLabel } from "../shared/trade/fartrader";
import { kmText } from "../shared/distance";
import { missionText } from "../shared/patrons";
import { coverText, coverOf } from "../shared/marque";
import { LOG_CAP } from "../shared/logarchive";
import { mountRangePlot } from "./rangeplot";

/** The site the ship is holding at (prospect.ts), on Sensors' Belt tab: survey, mining and the hold. */
function siteHtmlNow(g: GameState): string {
  if (g.ship.trip) return "";
  return sitePilotHtml(g, S.crew, kitOf(g, S.crew), SHIP.cargoCapacity - cargoTons(g),
    holdsShip(g) && !(g.ship.busy?.tasks ?? []).some((t) => t.prospect) ? busyText(g) : null);
}

/** Its buttons: a day's mining, or until the hold is full; stopping it. */
function wireSite(side: HTMLElement): void {
  for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-mine]")) b.addEventListener("click", () => {
    const r = mineHere(S.game!, S.crew, Number(b.dataset.mine));
    if (typeof r === "string") showMessage(r); else if (r) writeGame(r);
  });
  side.querySelector<HTMLInputElement>("#leave-common")?.addEventListener("change", (e) => {
    const { keepCommon: _k, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, ship: (e.target as HTMLInputElement).checked ? ship : { ...ship, keepCommon: true } });
  });
  side.querySelector<HTMLInputElement>("#leave-uncommon")?.addEventListener("change", (e) => {
    const { leaveUncommon: _u, ...ship } = S.game!.ship;
    writeGame({ ...S.game!, ship: (e.target as HTMLInputElement).checked ? { ...ship, leaveUncommon: true } : ship });
  });
  side.querySelector<HTMLButtonElement>("#mine-stop")?.addEventListener("click", () => {
    const k = (S.game!.ship.busy?.tasks ?? []).find((t) => t.prospect?.kind === "mine");
    if (k) writeGame(endTaskNow(S.game!, k.label, () => ""));
  });
}

/**
 * The belt's log, one line an event (the user's, 10 December 2026: a line for every roll of every day couldn't be
 * followed): a mining run, a scan, a prospecting, each said short, its dice behind a click on it.
 */
function beltLogHtml(g: GameState, belt: string): string {
  // Only the belt's own work: a main-world belt shares the system's name, which most of the log mentions. A mining run's
  // day-by-day checks follow its line (the log is newest first), and go with it.
  const checks = /^\S+ (Mining drones|Laser drill|Closing in on the rock)/, work = /for sites|along the belt|Prospecting |[Mm]ining /;
  const events: { line: string; rolls: string[] }[] = [];
  let ours = false;
  for (const l of g.ship.log ?? []) {
    if (l.includes(belt) && work.test(l)) { ours = true; if (events.length >= 25) break; events.push({ line: l, rolls: [] }); }
    else if (checks.test(l)) { if (ours) events[events.length - 1]!.rolls.push(l.replace(/^\S+ /, "")); }
    else ours = false;
  }
  // "Macene Belt field 4" is "field 4" here: the panel is the belt's.
  const local = (t: string) => t.split(`${belt} Belt field`).join("field");
  const short = (t: string, rolls: string[]): string => {
    // A mining run: "20 hours 34 minutes mining Site E, Macene Belt field 4: 25.9 t: 1 t Radioactives, 24.9 t Crystals &
    // Gems; 148.1 t of Common Ore left on the rock (Site E is mined out)."
    const mine = /^(.+?) mining (.+?), [^:]+: (.+?)(?:; [\d.]+ t of .+? left on the rock)?(?: \((.+)\))?\.$/.exec(t);
    if (mine) {
      const [, time, site, ore, why] = mine, rich = ore!.replace(/^([\d.]+ t): (.+)$/, "$1 ($2)");
      return `Mined ${site}, ${time}: ${rich}${why ? `; ${why.replace(`${site} is `, "")}` : ""}.`;
    }
    // A check and what came of it: "What (who): 2D … vs 8+, success (Effect +1): the result; more."
    const chk = /^(.+?): (2D .+? vs \d+\+, [^:]+?): (.+)$/.exec(t);
    if (chk) {
      rolls.unshift(`${chk[2]}.`);
      // A prospecting's Effect is on its own line in the dice: "found field 4, 0.02 AU from …, Effect +1 → DM+2 to its scan".
      const [first, ...more] = chk[3]!.replace(/\.$/, "").replace(/, (Effect [^;]*? to its scan)/, (_m, e: string) => { rolls.push(`${e}.`); return ""; }).split("; ");
      if (more.length) rolls.push(`${more.join("; ")}.`);
      return `${chk[1]}: ${first}.`;
    }
    return t;
  };
  const items = events.map(({ line, rolls }) => {
    const m = /^(\S+) (.*)$/.exec(line), date = m?.[1] ?? "", all = [...rolls].reverse(), text = local(short(m?.[2] ?? line, all));
    const head = `<span class="m">${esc(date)}</span> ${esc(text)}`;
    return all.length ? `<li><details><summary>${head}</summary><ul class="rolls">${all.map((r) => `<li>${esc(local(r))}</li>`).join("")}</ul></details></li>` : `<li>${head}</li>`;
  });
  return `<h3>Log</h3>${items.length ? `<ol class="log belt-log">${items.join("")}</ol><p class="note">Newest first; click a line for its dice. The full log is in Admin.</p>` : `<p class="note">Nothing yet at ${esc(belt)}.</p>`}`;
}

/** Our ship's weapons, under the range plot when there's no fight: each mount, its gunner, ammunition and state, and the software. */
function weaponsStatusHtml(g: GameState): string {
  const choice = readShipChoice();
  const sh = playerShip(choice.design, choice.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
  const range = (r: string | null) => r ? BAND_NAME[r as Band] : "special";
  const rows = sh.mounts.map((m, i) => {
    const gunner = sh.crew.gunners[i];
    const ammo = ammoText(m);
    return `<tr><td>${esc(m.label)}</td><td>${m.groups.map((x) => `${x.count > 1 ? `${x.count} × ` : ""}${esc(x.label)}${x.sand ? "" : ` <span class="m">${range(x.range)}${x.dice ? `, ${x.dice}D${x.multiple > 1 ? ` ×${x.multiple}` : ""}` : ""}</span>`}`).join("<br>") || "empty"}</td>
      <td>${gunner ? `${esc(gunner.name)} <span class="m">Gunner ${gunner.dm >= 0 ? "+" : ""}${gunner.dm}</span>` : `<span class="loss">nobody</span>`}</td><td>${ammo || "—"}</td>
      <td>${m.state === "ok" ? "ready" : `<span class="loss">${m.state}</span>`}</td></tr>`;
  }).join("");
  const st = sh.stores ?? { sand: 0, missiles: 0 };
  return `<h3 class="top">Our weapons</h3>
    ${sh.mounts.length ? `<table class="trade"><tr><th>Mount</th><th>Weapons</th><th>Gunner</th><th>Loaded</th><th>State</th></tr>${rows}</table>` : `<p class="note">The ship carries no weapons.</p>`}
    ${sh.mounts.length ? `<p class="note">The gunners take the mounts first, the best at Gunner (turret) first; then the marines and the crew with no post of their own in a fight, those with Gunner first. The pilots, engineers, captain and sensor operator stay at their posts. A drill turret's gunner works its drill when mining.</p>` : ""}
    ${defencesText(sh) ? `<p class="m">Defences: ${esc(defencesText(sh))}</p>` : ""}
    <p class="m">Magazine: ${st.sand} sand canisters, ${st.missiles} missiles${Object.entries(st.ord ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `, ${n} ${esc(warheadOf(k).label.toLowerCase())}s`).join("")} · Fire Control/${sh.fireControl ?? 0} · Evade/${sh.evade ?? 0} · armour ${sh.armour} · sensors ${esc(SHIP.sensors)} (DM${SHIP.sensorDM >= 0 ? "+" : "−"}${Math.abs(SHIP.sensorDM)})</p>`;
}

/** Our weapons in a line, for under a picked ship's reading: "Our weapons: Double turret 1 (Pulse Laser, Sandcaster), ready". */
function weaponsLine(g: GameState): string {
  const choice = readShipChoice();
  const sh = playerShip(choice.design, choice.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
  if (!sh.mounts.length) return "Our weapons: none.";
  return `Our weapons: ${sh.mounts.map((m) => `${m.label} (${m.groups.map((x) => x.label).join(", ")}), ${m.state === "ok" ? "ready" : m.state}`).join("; ")}. With no ship picked, the full list is here.`;
}

/** What came of the last fight, shown at Sensors until dismissed. */
/** What came of the last fight, for Sensors > Local, and where it was (gone once we leave, as its wrecks are). */
let fightResult: { title: string; lines: string[]; at?: string } | null = null;

/**
 * The observation port (bridge/port.ts): its own small scene of what is outside, built when the tab is opened. Kept
 * over a redraw of the station (its canvas put back in the new view), thrown away when the tab or the station is left.
 */
let portUi: import("../bridge/port").PortView | null = null, portLoading: Promise<void> | null = null;

function dropPort(): void {
  portUi?.dispose();
  portUi = null;
}

/** The body picked on the Planet tab (its key), kept while the station is revisited; none, the one the ship is at. */
let planetPick: string | null = null, planetPickAt = "";

/** A landing site being read off the Planet map (landing.ts), until the worker answers. */
let markReading = false;

/** Marks a landing site at a point of the Planet map (set while the Planet tab is drawn), `near` a settlement if it is one. */
let markSpot: (x: number, y: number, near?: string) => void = () => {};

/** Mark a found corsair base's landing field for the pilot: a prepared pad, Routine (6+). */
function markBase(at: string, b: Body, x: number, y: number): void {
  if (!S.game) return;
  const mark: LandingMark = { at, body: b.key, name: b.name, x, y, target: 6, base: true, water: false, iced: false, aboveM: 0, riseM: 0 };
  writeGame({ ...S.game, ship: { ...S.game.ship, mark } });
}

/** Lying in wait, at Sensors (lurk.ts): until a ship comes within range, or a day, or six hours. */
function lurkHtml(): string {
  const g = S.game!;
  // Already lying in wait: a Stop button, ending it where the clock has got to.
  if ((g.ship.busy?.tasks ?? []).some((k) => k.label === LURKING)) return `<h3>Lie in wait</h3>
    <div class="acts"><button type="button" class="act danger" id="lurk-stop" data-icon="⏹️">Stop waiting</button></div>
    <p class="note">Lying in wait: ${esc(busyText(g))}. Stop, and the clock stays where it has got to.</p>`;
  const why = g.ship.combat ? "In a fight" : g.ship.jump ? "In Jump Space" : g.ship.trip ? "Under way: stop somewhere first" : holdsShip(g) ? `Busy: ${busyText(g)}` : null;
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
  if (r.met) V.gunTarget = r.met;
  writeGame(r.g);
  show(current);
}

/** The last fight's log (standDown keeps it), drawn as the fight drew it. */
function lastFightHtml(g: GameState): string {
  const f = g.ship.lastFight;
  if (!f) return `<p class="note">No fight yet: the next one's log is kept here once it ends.</p>`;
  const names = new Map(Object.entries(f.names));
  return `<h3 class="top">${esc(f.title)}${f.training ? " (training)" : ""} <span class="m">${esc(f.date)}</span></h3>
    <div class="combat-log last-fight">${f.log.map((l) => fightLine(l, names)).join("")}</div>`;
}

/** The fight's screen, kept while it lasts (combatview.ts): put back on each redraw, never rebuilt. */
let combatUi: CombatView | null = null;

/**
 * Weapons: a range plot of the ships around this one (rangeplot.ts), out to
 * Distant range; click one for what is known of it. Weapons stay safe: combat
 * comes later.
 */
export function gunnery(): () => void {
  // In a fight, the Weapons station is the fight.
  const fight = S.game!.ship.combat;
  if (fight) {
    combatUi ??= mountCombat(
      (id) => writeGame(id.startsWith("hush:") ? hushCrew(S.game!, id.slice(5) as "pay" | "threat", S.crew) : id === "scuttle" ? scuttleHer(S.game!) : combatAct(S.game!, id)),
      () => {
        combatUi?.dispose(); combatUi = null;
        // What came of it (loot, damage, wounds, a wreck or a prize waiting), from the lines standing down adds to the log: shown here until OK.
        const before = S.game!, c = before.ship.combat, stood = standDown(before, S.crew, S.universe!), after = stood.g;
        S.crew = stood.crew;
        if (c?.training) {
          const how: Record<string, string> = { "pirates destroyed": "was destroyed", "pirates disabled": "was disabled", "pirates fled": "broke off", "boarders repelled": "cast off", yielded: "struck", escaped: "lost us", taken: "was taken" };
          fightResult = { title: `Combat training: ${c.outcome ? outcomeText(c) : "called off"}`, lines: [...(c.fallen ?? []).map((f) => `${f.ship.name} (${f.ship.type}) ${how[f.outcome] ?? "left the fight"}.`),
            `${c.round} round${c.round === 1 ? "" : "s"}. A simulation: the ship, the crew, the money and the clock are as they were.`] };
          writeGame(after);
          return;
        }
        const old = before.ship.log ?? [], log = after.ship.log ?? [];
        const added = old.length ? log.slice(0, Math.max(0, log.indexOf(old[0]!))) : log;
        const title = c?.outcome ? outcomeText(c) : "The fight is over";
        // The outcome's own log line is the box's title (with the fight's length): kept once, as the title.
        const lines = added.map((l) => l.replace(/^\d{3}-\d{4} /, "")).reverse(), own = lines.find((l) => l.startsWith(title));
        fightResult = lines.length ? { title: own ?? title, lines: lines.filter((l) => l !== own), at: after.at } : null;
        writeGame(after);
      },
      () => bystanders(S.game!, S.crew, S.universe!),
      () => S.game!.ship.credits,
      () => ({ pay: hushHand(S.crew, "pay")?.text ?? "nobody aboard (−3)", threat: hushHand(S.crew, "threat")?.text ?? "nobody aboard (−3)" }),
      () => scuttleWanted(S.game!)?.who ?? null,
      // Fought before this was stopped: a mission's lost ship with nobody aboard, who can't report anything.
      () => { const c = S.game!.ship.combat; return c?.contact ? nobodyAboard(S.game!, c.contact) : null; },
    );
    content.append(combatUi.view, combatUi.side);
    combatUi.update(fight, combatActions(fight));
    return () => {};
  }
  if (combatUi) { combatUi.dispose(); combatUi = null; }
  const u = S.universe!, here = hereOf(u, S.game!);
  // A body picked on the Planet tab belongs to its system: in another, the tab starts with where the ship is.
  if (planetPickAt !== here.at) { planetPick = null; planetPickAt = here.at; }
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
  // The belt the ship is at, if any: the Belt tab is there only then, beside the Planet tab, which keeps to the world
  // (the user's, 10 December 2026: at a main-world belt the two on one tab were cluttered).
  const beltBody = (): Body | null => {
    try {
      const g = S.game!;
      if (g.ship.jump) return null;
      const { system, names } = systemOfWorld(u, here, g.date, g.hour), bodies = bodiesFor(system, names, here), b = planetHere(g, bodies);
      if (b.kind !== "belt") return null;
      // Anywhere at it: its port, its field, a site, or elsewhere on its ring. Each belt has its own field and sites.
      return b;
    } catch { return null; }
  };
  const drawTabs = () => {
    const belt = beltBody();
    if (V.gunSheet === "belt" && !belt) V.gunSheet = "planet";
    // The Belt tab has no strip: prospecting heads its page (terminal.css .weapons-view.belting).
    outer.classList.toggle("belting", V.gunSheet === "belt");
    const tabs: [typeof V.gunSheet, string][] = [["plot", "Local"], ["planet", "Planet"], ...(belt ? [["belt", "Belt"] as [typeof V.gunSheet, string]] : []),
      ["traffic", "Traffic"], ["port", "Observation port"], ["training", "Combat training"], ["lastfight", "Last fight"]];
    tabsNav.innerHTML = tabs.map(([id, label]) => `<button type="button" data-gsheet="${id}" class="${V.gunSheet === id ? "on" : ""}">${label}</button>`).join("");
  };
  drawTabs();
  outer.append(tabsNav, view, status);
  const side = sidePanel("Sensors", "");
  content.append(outer, side);
  // The traffic list, in the plot's place when it is picked (gunSheet).
  const sheet = document.createElement("div");
  sheet.className = "panel-body sheet";
  view.append(sheet);
  // A handler that writes the game has the station drawn afresh at once (onGame); its own showSheet and showSide after
  // that would draw on this, the old one, and repoint planetview's map controls at a map no longer on the page.
  const showSheet = () => {
    if (!outer.isConnected) return;
    sheet.hidden = V.gunSheet === "plot" || V.gunSheet === "port";
    const canvas = view.querySelector<HTMLCanvasElement>("canvas.rangeplot");
    if (canvas) canvas.style.visibility = V.gunSheet !== "plot" ? "hidden" : "";
    // The observation port: its view in the plot's place, built the first time (Babylon loaded only then).
    // Left while it was still opening: its note goes too.
    if (V.gunSheet !== "port") { dropPort(); view.querySelector(".port-wait")?.remove(); }
    else if (portUi) view.append(portUi.el);
    else if (!portLoading) {
      const wait = document.createElement("p");
      wait.className = "note port-wait";
      wait.textContent = "Opening the shutters…";
      view.append(wait);
      portLoading = import("../bridge/port").then((m) => m.mountPort(u, () => S.game!)).then((p) => {
        portLoading = null;
        // Left before it was ready: not wanted now.
        if (V.gunSheet !== "port" || current !== "gunnery" || S.game?.ship.combat) { p.dispose(); content.querySelector(".port-wait")?.remove(); return; }
        portUi = p;
        const at = content.querySelector(".weapons-plot");
        content.querySelector(".port-wait")?.remove();
        at?.append(p.el);
      }, (err) => { portLoading = null; console.error("[port]", err); wait.textContent = "The observation port could not be shown."; });
    }
    if (V.gunSheet === "traffic") sheet.innerHTML = S.game!.ship.jump ? `<p class="note">In Jump Space: nothing to see.</p>` : trafficHtml(u, here, S.game!);
    if (V.gunSheet === "training") sheet.innerHTML = trainingHtml();
    if (V.gunSheet === "lastfight") sheet.innerHTML = lastFightHtml(S.game!);
    // The belt the ship is at: its sites and the work at the one she is by (filled by showSide).
    if (V.gunSheet === "belt") {
      const b = beltBody();
      // Its heading is the field's, written with the page (prospectview.ts beltMainHtml).
      sheet.innerHTML = b ? `<div class="planet"><div class="belt-work"></div></div>` : `<p class="note">The ship is not at a belt.</p>`;
    }
    // The world the ship is at, in detail (planetview.ts): its map drawn by the surface worker as soon as it is ready.
    if (V.gunSheet === "planet") {
      const g = S.game!, { system, names } = systemOfWorld(u, here, g.date, g.hour);
      const bodies = bodiesFor(system, names, here);
      sheet.innerHTML = planetHtml(u, here, g, system, bodies, planetPick);
      const shown = planetShown(g, bodies, planetPick);
      // A landing site (landing.ts): the ground read at a point of the map and marked for the pilot; `near`, a settlement's.
      markSpot = (x, y, near) => {
        markReading = true; showSide(V.gunTarget);
        void probeSpot(shown, system, x, y).then((t) => {
          markReading = false;
          if (!t || !S.game) { showSide(V.gunTarget); return; }
          const mark: LandingMark = { ...t, at: here.at, body: shown.key, name: shown.name, x, y, target: landingTarget(t), ...(near ? { near } : {}) };
          writeGame({ ...S.game, ship: { ...S.game.ship, mark } });
          showSheet(); showSide(V.gunTarget);
        });
      };
      // A click on the map reads the ground there and marks it for the pilot.
      const m = g.ship.mark, marked = m && m.at === here.at && m.body === shown.key ? { x: m.x, y: m.y } : null;
      const hb = hiddenBaseBody(here, bodies);
      drawPlanetMap(sheet, g, system, bodies, planetPick, notesOf(shown.seed ? savedWorldOf(u, here, shown.seed) : undefined), {
        mark: marked,
        base: hb?.key === shown.key,
        // Landed on it: at the spot marked (landing.ts) or at its starport; at the water's edge or on the ice, nowhere kept.
        ship: !g.ship.trip && g.ship.loc.mode === "landed" && planetHere(g, bodies) === shown ? (g.ship.loc.spot ?? (g.ship.loc.site ? null : "port")) : null,
        onPick: cannotLandOn(shown) ? undefined : (x, y, onBase) => {
          // A click on a found base's diamond marks its landing field (planetview.ts).
          if (onBase) { markBase(here.at, shown, x, y); showSheet(); showSide(V.gunTarget); return; }
          markSpot(x, y);
        },
      });
    }
  };
  wireTraining(sheet, () => { if (V.gunSheet === "training") sheet.innerHTML = trainingHtml(); });
  tabsNav.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-gsheet]");
    if (!t) return;
    V.gunSheet = t.dataset.gsheet as typeof V.gunSheet;
    drawTabs();
    showSheet();
    showSide(V.gunTarget);
  });
  // Picking a ship in the traffic list: her reading in the lower strip.
  sheet.addEventListener("click", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("tr[data-contact]");
    if (!row || V.gunSheet !== "traffic") return;
    V.gunTarget = row.dataset.contact!;
    plot.select(V.gunTarget);
    for (const r of sheet.querySelectorAll("tr[data-contact]")) r.classList.toggle("on", r === row);
    showSide(V.gunTarget);
  });
  // The system as it is now, and the traffic this watch (changes every six game hours).
  let key = "", contacts: Contact[] = [], sys: { system: ReturnType<typeof systemOfWorld>["system"]; bodies: Body[] } | null = null;
  const refresh = () => {
    const g = now(S.game!);
    const k = `${g.at}|${Math.floor(clockHours(g) / 6)}`;
    if (k === key && sys) return;
    key = k;
    const { system, names } = systemOfWorld(u, here, g.date, g.hour);
    sys = { system, bodies: bodiesFor(system, names, here) };
    contacts = contactsIn(u, here, sys.bodies, g);
  };
  /** Each contact from the ship: km east and north, and the rest. */
  const relative = () => {
    refresh();
    const g = S.game!, { system, bodies } = sys!;
    const at = g.ship.trip ? tripPosition(g.ship.trip, progress(g.ship.trip), system, bodies) : shipPlace(g.ship.loc, system, bodies);
    return contacts.map((c) => {
      const p = contactPosition(c, (l) => positionOf(l, system, bodies), clockHours(now(g)));
      const dx = (p.x - at.x) * AU_KM, dy = -(p.y - at.y) * AU_KM;
      return { c, dx, dy, km: Math.hypot(dx, dy), known: identified(c, g, S.crew) };
    });
  };
  const inGame = () => !S.game!.ship.jump;
  /** The figures that move on their own (data-live spans), and the panel's last drawing with them taken out. */
  const LIVE = /(<span[^>]*data-live="[^"]*"[^>]*>)[^<]*(<\/span>)/g, LIVE_VALUE = /<span[^>]*data-live="([^"]*)"[^>]*>([^<]*)<\/span>/g;
  // Nothing drawn yet: a shape no drawing has, so an empty one (the Belt tab's lower strip) still clears what is there.
  const sideShape = { shape: "\0" }, lowShape = { shape: "\0" }, beltShape = { shape: "\0" };
  /**
   * A panel drawn again: in full when what it shows has changed, else only its moving figures (ranges, bearing) written
   * in place, so buttons, tooltips and focus survive and a click mid-update isn't lost. True if it was drawn in full.
   */
  const writeLive = (el: HTMLElement, html: string, last: { shape: string }): boolean => {
    const shape = html.replace(LIVE, "$1$2");
    if (shape === last.shape && el.firstChild) {
      for (const m of html.matchAll(LIVE_VALUE)) {
        const x = el.querySelector(`[data-live="${m[1]}"]`);
        if (x && x.textContent !== m[2]) x.textContent = m[2]!;
      }
      return false;
    }
    last.shape = shape;
    el.innerHTML = html;
    return true;
  };
  /** The orders on a picked ship (Hail, Demand, Open fire), wherever her reading is drawn. */
  const wireOrders = (root: HTMLElement) => {
    wireMissionShip(root);
    wireDerelict(root);
    // Piloting's chase controls here too (the user's, 9 December 2026): target, intercept, close in, break off.
    wireChase(root, () => { plot.select(V.gunTarget); showSide(V.gunTarget); });
    root.querySelector<HTMLButtonElement>("button[data-hail]")?.addEventListener("click", () => {
      const pick = relative().find((x) => x.c.id === V.gunTarget);
      if (pick) hailContact(pick.c, pick.km);
    });
    for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-warn]")) b.addEventListener("click", () => {
      const pick = relative().find((x) => x.c.id === V.gunTarget);
      if (!pick || b.disabled) return;
      if (b.dataset.warn === "threaten" && !confirm(`Threaten the ${pick.c.name}? If it goes badly she may open fire.`)) return;
      warnRival(pick.c, pick.km, b.dataset.warn as WarnHow, Math.atan2(pick.dy, pick.dx));
      showSide(V.gunTarget);
    });
    for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-attack]")) b.addEventListener("click", () => {
      const pick = relative().find((x) => x.c.id === V.gunTarget);
      if (!pick || b.disabled) return;
      if (b.dataset.attack === "fire" && !confirm(`Open fire on ${pick.known ? `the ${pick.c.name}` : "the unidentified contact"} without warning?`)) return;
      attackContact(pick.c, pick.km, b.dataset.attack as "demand" | "fire", Math.atan2(pick.dy, pick.dx));
    });
  };
  /** The system's bodies now, for the Planet tab's panels. */
  const systemNow = () => { const g = S.game!, { system, names } = systemOfWorld(u, here, g.date, g.hour); return { system, bodies: bodiesFor(system, names, here) }; };
  /** The Combat training tab's right panel: our ship as she would fight. */
  const readinessHtml = () => {
    const g = S.game!, choice = readShipChoice();
    const sh = playerShip(choice.design, choice.name, S.crew, { hullLost: hullLost(g), faults: g.ship.faults ?? [], software: runningSoftware(g) });
    const gunners = sh.crew.gunners.filter(Boolean).length;
    return `<h2>Sensors</h2><h3>Our ship, ready to fight</h3>
      <dl><dt>Hull</dt><dd>${sh.hull} of ${sh.hullMax} points</dd>
        <dt>Armour</dt><dd>${sh.armour}</dd><dt>Thrust</dt><dd>${sh.thrust} G</dd>
        <dt>Sensors</dt><dd>${esc(SHIP.sensors)} (DM${sh.sensorDM >= 0 ? "+" : "−"}${Math.abs(sh.sensorDM)})</dd>
        <dt>Software</dt><dd>Fire Control/${sh.fireControl ?? 0}, Evade/${sh.evade ?? 0}</dd>
        <dt>Guns manned</dt><dd>${gunners} of ${sh.mounts.length}</dd>
        <dt>Pilot</dt><dd>${esc(sh.crew.pilot.name)} <span class="m">DM${sh.crew.pilot.dm >= 0 ? "+" : "−"}${Math.abs(sh.crew.pilot.dm)}</span></dd>
        <dt>Sensors op</dt><dd>${esc(sh.crew.sensors.name)} <span class="m">DM${sh.crew.sensors.dm >= 0 ? "+" : "−"}${Math.abs(sh.crew.sensors.dm)}</span></dd></dl>
      <p class="note">A practice fight changes nothing: the ship, the crew, the money and the clock are as they were afterwards.</p>`;
  };
  const showSide = (id: string | null) => {
    if (!outer.isConnected) return; // drawn afresh (showSheet)
    // Each tab's own right panel and lower strip.
    if (V.gunSheet === "planet" || V.gunSheet === "belt") {
      const g = S.game!, { system, bodies } = systemNow(), belting = V.gunSheet === "belt";
      const shown = (belting ? beltBody() : null) ?? planetShown(g, bodies, planetPick);
      // The detailed scan (scan.ts): the worlds whose scan holds show their settlements on the map.
      showScans(bodies.filter((b) => b.seed && lastScan(g.ship.scans, b.seed, g.date)?.holds).map((b) => b.seed!));
      // Hidden corsair bases found here (corsair.ts): on the map for good.
      showFoundBases((g.ship.corsairs ?? []).filter((c) => c.at === here.at).map((c) => c.seed));
      const seed = shown.seed ?? "", op = sensorOperator(S.crew);
      const opHand = op ? handOf(op, { skill: "Electronics", spec: "sensors", stats: ["INT", "EDU"] }) : null;
      const sensorsDM = SHIP.sensorDM + ((g.ship.quirks ?? []).includes("sensors") ? -1 : 0) + moraleDM(g);
      const centre = ourState(g, system, bodies, shown.key).p, km = Math.max(0, Math.hypot(centre[0], centre[1]) - shown.diameterKm / 2);
      // Scanned from orbit or further out, never closer: docked at its highport is in orbit; landed on it, or on the way
      // down below orbit, is too close.
      const loc = g.ship.loc, docked = !g.ship.trip && loc.mode === "docked" && planetHere(g, bodies) === shown;
      const scan: ScanView = {
        notes: notesOf(seed ? savedWorldOf(u, here, seed) : undefined),
        last: lastScan(g.ship.scans, seed, g.date),
        busy: (g.ship.busy?.tasks ?? []).some((t) => t.scan?.seed === seed),
        km, close: !docked && km < ORBIT_KM / 2,
        op: opHand?.name ?? "nobody", dm: (opHand?.dm ?? UNTRAINED) + sensorsDM,
      };
      // Landed at a settlement's mark before the town went with the landing: given it now the scan's people are known.
      const sp = g.ship.loc.spot, mk0 = g.ship.mark;
      if (!g.ship.trip && g.ship.loc.mode === "landed" && sp && !sp.town && !sp.base && mk0?.near && g.ship.loc.body === shown.key && shown.seed
        && Math.abs(mk0.x - sp.x) < 1e-6 && Math.abs(mk0.y - sp.y) < 1e-6) {
        const people = placesOf(shown.seed)?.find((p) => p.name === mk0.near)?.people;
        if (people !== undefined) writeGame({ ...g, ship: { ...g.ship, loc: { ...g.ship.loc, spot: { ...sp, town: { name: mk0.near, people, km: mk0.site ? Math.max(1.5, parseFloat(mk0.site) || 1.5) : 1.5 } } } } });
      }
      const m = g.ship.mark, foundBase = (g.ship.corsairs ?? []).find((c) => c.at === here.at && c.body === shown.key);
      // A base found before the map had placed it: its landing field kept with it now, for Piloting.
      const pad = foundBase && foundBase.x === undefined && shown.seed ? baseOf(shown.seed)?.[0] : undefined;
      if (pad) writeGame({ ...g, ship: { ...g.ship, corsairs: (g.ship.corsairs ?? []).map((c) => (c === foundBase ? { ...c, x: pad[0], y: pad[1] } : c)) } });
      const landing: LandingView = {
        mark: m && m.at === here.at && m.body === shown.key ? m : null, reading: markReading, cannot: cannotLandOn(shown),
        base: foundBase ? { date: foundBase.date, at: shown.seed ? baseOf(shown.seed) : null } : null,
        // The search round the mark (landing.ts): made flying over the world, from orbit or lower, not from the ground.
        search: (g.ship.busy?.tasks ?? []).some((t) => t.siteSearch) ? "Searching…" : g.ship.trip ? "Under way"
          : loc.mode === "landed" ? "Landed: lift off to search from the air" : km > 2 * ORBIT_KM ? "Too far: it is searched from orbit or lower" : null,
        searchDM: (op ? handOf(op, { skill: "Electronics", spec: "sensors", stats: ["INT"] }).dm : UNTRAINED) + sensorsDM,
      };
      // A belt (prospect.ts): the scan at the console on the right; its sites, to travel to, and the site the ship is at,
      // with its survey and mining, on the page (planetview.ts's .belt-work). One that isn't the main world has nothing else.
      // The belt's field now (prospect.ts), and how far the ship is from it: the scan is made within reach of it.
      const field = belting && shown.kind === "belt" ? fieldOf(g, shown) : null, fp = field ? fieldPlace(shown, field.arc) : null;
      const fieldKm = fp ? Math.hypot(shown.x + centre[0] / AU_KM - fp.x, shown.y + centre[1] / AU_KM - fp.y) * AU_KM : 0;
      // The best aboard by INT or EDU, whichever serves them better (prospect.ts scanDMs).
      const scanCheck = field ? beltScanCheck(g, shown, kitOf(g, S.crew), S.crew) : "";
      // Prospecting for a new field, in the lower strip (prospect.ts seekField).
      const wireProspect = (root: HTMLElement) => {
        for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-prospect]")) b.addEventListener("click", () => {
          writeGame(seekField(S.game!, S.crew, shown, systemNow().bodies, b.dataset.prospect as Pace));
        });
      };
      // Scanning the field for sites: the page's button, until the field has its sites.
      const wireScan = (root: HTMLElement) => {
        for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-beltscan]")) b.addEventListener("click", () => {
            writeGame(scanField(S.game!, S.crew, shown));
        });
      };
      const work = field ? sheet.querySelector<HTMLElement>(".belt-work") : null;
      const away = !!g.ship.trip || fieldKm > 10_000, beltScan = beltScanOf(g, g.at, shown.key);
      if (field && work && writeLive(work, beltMainHtml(g, shown, fieldKm, (s) => courseButton(siteLoc(shown, s, beltScan), `Travel to ${esc(s.name)}`, `data-flysite="${esc(s.id)}"`),
        away ? courseButton(fieldLoc(shown, field), `Travel to ${esc(field.name)}`, `data-flyfield="1"`) : "",
        siteHere(g)?.scan.body === shown.key ? siteHtmlNow(g) : "", scanCheck, prospectHtml(g, shown, S.crew)), beltShape)) {
        for (const b of work.querySelectorAll<HTMLButtonElement>("button[data-flysite]")) b.addEventListener("click", () => {
          const sc = beltScanOf(S.game!, S.game!.at, shown.key), s = sc?.sites.find((x) => x.id === b.dataset.flysite);
          if (s) setCourse(siteLoc(shown, s, sc));
        });
        work.querySelector<HTMLButtonElement>("button[data-flyfield]")?.addEventListener("click", () => setCourse(fieldLoc(shown, fieldOf(S.game!, shown))));
        wireScan(work);
        wireProspect(work);
        wireSite(work);
      }
      const sideHtml = belting ? `<h2>Sensors</h2>${beltLogHtml(g, shown.name)}`
        : planetSideHtml(u, here, g, shown, SHIP.fuelScoops, system, bodies, scan, landing, atStation("gunnery"));
      if (writeLive(side, sideHtml, sideShape)) {
        // Scan a belt for deposits: the sites it finds along the belt, and the task chain DM its mining takes.
        wireScan(side);
        // A settlement picked to land near: the ground there marked, so the sensors can search round it.
        for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-landnear]")) btn.addEventListener("click", () => {
          const [x, y] = btn.dataset.landnear!.split(",").map(Number);
          if (Number.isFinite(x) && Number.isFinite(y)) markSpot(x!, y!, btn.dataset.name);
        });
        side.querySelector<HTMLButtonElement>("#mark-base")?.addEventListener("click", () => {
          const at = shown.seed ? baseOf(shown.seed)?.[0] : undefined;
          if (!at || !S.game) return;
          markBase(here.at, shown, at[0], at[1]);
          showSheet(); showSide(V.gunTarget);
        });
        // Search round the mark for a safe landing site (landing.ts searchSite).
        side.querySelector<HTMLButtonElement>("#site-search")?.addEventListener("click", () => {
          const g2 = S.game!, mk = g2.ship.mark;
          if (!mk) return;
          writeGame(searchSite(g2, S.crew, shown, mk));
        });
        side.querySelector<HTMLButtonElement>("#mark-clear")?.addEventListener("click", () => {
          const { mark: _gone, ...ship } = S.game!.ship;
          writeGame({ ...S.game!, ship });
          showSheet(); showSide(V.gunTarget);
        });
        side.querySelector<HTMLButtonElement>("#scan")?.addEventListener("click", () => {
          writeGame(scanBody(S.game!, S.crew, here, shown, bodies, baseOf(seed)?.[0]));
        });
      }
      // The system's bodies to pick from, on the Planet tab (on the Belt tab a pick would change the other tab); on the
      // Belt tab, prospecting for a new field.
      const lower = field ? "" : S.game!.ship.jump ? `<p class="note">In Jump Space.</p>` : belting ? "" : bodiesHtml(S.game!, bodies, shown);
      if (writeLive(status, lower, lowShape)) {
        for (const li of status.querySelectorAll<HTMLElement>("li[data-body]")) li.addEventListener("click", () => { planetPick = li.dataset.body!; drawTabs(); showSheet(); showSide(V.gunTarget); });
      }
      return;
    }
    if (V.gunSheet === "lastfight") {
      const f = S.game!.ship.lastFight;
      writeLive(side, `<h2>Sensors</h2>${atStation("gunnery")}<h3>Last fight</h3>${f ? `<p>${esc(f.title)}${f.training ? " (training)" : ""}, ${esc(f.date)}.</p>
        <p class="note">Click a line's roll to see the dice and every DM. Kept until the next fight ends.</p>` : `<p class="note">No fight yet.</p>`}`, sideShape);
      writeLive(status, weaponsStatusHtml(S.game!), lowShape);
      return;
    }
    if (V.gunSheet === "training") {
      writeLive(side, readinessHtml(), sideShape);
      writeLive(status, weaponsStatusHtml(S.game!), lowShape);
      return;
    }
    if (V.gunSheet === "traffic") {
      const t = trafficOf(u, here), op = sensorOperator(S.crew);
      const pickT = relative().find((x) => x.c.id === id);
      writeLive(side, `<h2>Sensors</h2>${atStation("gunnery")}<h3>Traffic at ${esc(here.name)}</h3>
        <p>About <b>${t.arrivals}</b> ship${t.arrivals === 1 ? "" : "s"} a day arrive on the trade routes, and ${t.local} local craft work the system.</p>
        ${t.routes.length ? `<dl>${t.routes.map((r) => `<dt>${esc(r.world.name)}</dt><dd>${esc(routeLabel(r.btn))}</dd>`).join("")}</dl>` : `<p class="note">No regular trade routes.</p>`}
        <p>${esc(t.space.label)}.</p>
        <p class="m">Sensors: ${esc(op?.name ?? "nobody")}, Electronics (sensors) ${Math.max(-3, skillOf(op, "Electronics", "sensors"))}. Ships with their transponders on name themselves; the rest take an Average (8+) Electronics (sensors) check to identify.</p>`, sideShape);
      void pickT;
      // The lower strip: the ship picked in the list, as on Local.
      return void showLocal(id, true);
    }
    showLocal(id, false);
  };
  const showLocal = (id: string | null, lowerOnly: boolean) => {
    // A fight's result, once we've left its system (a year-long run: a week-old one still showed at another world).
    if (fightResult?.at && (fightResult.at !== S.game!.at || S.game!.ship.jump)) fightResult = null;
    const list = inGame() ? relative().filter((x) => x.km <= 300_000).sort(byRange(S.game!)) : [];
    // Picked in Traffic (or at Piloting), she may be further off than Local's list reaches: shown all the same, to target
    // and intercept (playtest, 14 December 2026: a wreck 43M km off picked there showed nothing).
    const pick = list.find((x) => x.c.id === id) ?? (id && inGame() ? relative().find((x) => x.c.id === id) : undefined);
    const detail = pick ? (() => {
      const { c, km, known, dx, dy } = pick, band = rangeBand(km), dark = c.kind === "Unknown";
      const bearing = Math.round(((90 - (Math.atan2(dy, dx) * 180) / Math.PI) + 360) % 360);
      return `<div class="cblock"><h3>Contact</h3>
        <p class="world"><b>${known ? esc(c.name) : "Unidentified"}</b>${known ? ` <span class="m">${esc(c.kind)}</span>` : ""}</p>
        <dl><dt>Range</dt><dd><span data-live="d-range">${band}, ${kmText(km)}</span></dd><dt>Bearing</dt><dd><span data-live="d-bearing">${String(bearing).padStart(3, "0")}°</span></dd>
          <dt>Transponder</dt><dd>${c.transponder ? "on" : "off"}</dd>
          ${(() => {
            // A mission's own contact (missionplay.ts): which mission she is part of.
            const j = c.job ? jobOfContact(S.game!, c.id) : undefined;
            // Her part in it, by her id's last part (traffic.ts missionShips): the target, the lost ship, a rival, a pirate.
            const part = j ? c.id.slice(`m|${j.id}|`.length).split("|")[0] : "";
            const role = part === "w" ? "The lost ship" : part === "r" ? `A rival, after the ${j?.mission.rescue?.ship.name ?? "lost ship"} too` : part?.startsWith("p") ? "One of the pirates" : "Mission target";
            return j ? `<dt>Mission</dt><dd class="mission-note">${esc(role)}: ${esc(j.who)}'s job, ${esc(missionText(j))}</dd>` : "";
          })()}
          ${(() => {
            // Our letter of marque (marque.ts coverText): whether it covers her, once we know whose she is.
            const cv = coverText(S.game!, u, here, c);
            return !cv ? "" : `<dt>Letter</dt><dd>${known ? `<span class="${cv.covered ? "gain" : "loss"}">${esc(cv.text)}</span>` : `<span class="m">Unidentified: no telling whose she is.</span>`}</dd>`;
          })()}
          ${known && !dark ? `<dt>Class</dt><dd>${esc(c.kind)}</dd><dt>Tonnage</dt><dd>${c.tons.toLocaleString()} t</dd>` : ""}${known ? `<dt>Doing</dt><dd>${esc(c.mission)}</dd>` : ""}</dl></div>
        ${(() => {
          // What the sensors make of her (scan.ts, Core p160): the detail at this range, and what it shows.
          const sc = scanOf(c, band, sensorKinds(SHIP.sensors, !!S.game!.ship.dark));
          // A ship running dark (Unknown) gives no class or tonnage of her own: those are what the sensors make of her,
          // about her size at Limited detail, her design and true tonnage at Full (Short range or nearer).
          const lines = sc.lines.filter((l) => !(known && !dark && (l.label === "Tonnage" || l.label === "Class")));
          return `<div class="cblock"><h3>Sensors</h3><p class="m">${sc.level === "None" ? "Nothing at this range." : `${sc.level} detail, from the ${SENSOR_NAME[sc.by!]}${S.game!.ship.dark ? " (radar and lidar passive while running dark)" : ""}.`}</p>
            ${lines.length ? `<dl>${lines.map((l) => `<dt>${esc(l.label)}</dt><dd>${esc(l.text)}</dd>`).join("")}</dl>` : ""}`;
        })()}
        ${known ? "" : `<p class="note">No transponder, and the sensors couldn't identify it (Average (8+) Electronics (sensors)). Hail her, or it may become clear closer in.</p>`}
        </div>${(() => { const ms = missionShipHtml(S.game!, c) + derelictHtml(S.game!, c, km); return ms ? `<div class="cblock">${ms}</div>` : ""; })()}
        ${inGame() ? `<div class="cblock"><h3>Chase</h3>${chaseHtml(S.game!, c)}</div>` : ""}<div class="cblock"><h3>Orders</h3>
        ${V.gunHail?.id === c.id ? `<p class="m">${esc(V.gunHail.text)}</p>` : ""}
        <p class="note">${band === "Medium" || band === "Long" || band === "Short" || band === "Close" || band === "Adjacent" ? "Within the turrets' working range." : "Beyond the turrets' working range (Medium to Long)."}</p>
        ${(() => {
          const why = attackBlocked(S.game!, c, km);
          const dis = why ? ` disabled title="${esc(why)}"` : "";
          // A rival searcher (missionplay.ts warnOffRival): warned or threatened off the search, once.
          const rv = rivalOf(S.game!, c.id)?.r.rival, warnable = !!rv && !rv.covered.some((k) => k <= -2);
          const warn = warnable ? `<div class="acts"><button type="button" class="act" data-warn="warn">Warn her off the search</button>
            <button type="button" class="act" data-warn="threaten">Threaten her</button></div>
            <p class="note">Warning her off: Persuade (INT or SOC), ${rv!.kind === "jumper" ? "Average (8+)" : "Difficult (10+)"}; if it works she leaves the search. Threatening her: Persuade (STR or SOC), Very Difficult (12+), so it seldom works${RIVAL_FIRES[rv!.kind] === null ? ", and a company ship won't fight over it" : `; if not, she opens fire on 2D ${RIVAL_FIRES[rv!.kind]}+, or ignores us`}${(() => { const o = outgunAt(S.game!, S.crew, c, km); return o > 0 ? `. We outgun her two to one here: DM+1 to threaten her${RIVAL_FIRES[rv!.kind] === null ? "" : ", DM−1 on her roll to fire"}` : o < 0 ? `. She outguns us two to one here: DM−1 to threaten her${RIVAL_FIRES[rv!.kind] === null ? "" : ", DM+1 on her roll to fire"}` : ""; })()}. Either way, once: after that she won't hear another word.</p>`
            : rv?.covered.includes(-3) ? `<p class="note">She won't be warned off the search.</p>` : "";
          return `${warn}<div class="acts"><button type="button" class="act" data-hail="${esc(c.id)}">Hail</button>
            <button type="button" class="act" data-attack="demand"${dis}>Order her to heave to</button>
            <button type="button" class="act danger" data-attack="fire"${dis}>Open fire</button></div>
            ${why ? `<p class="note">${esc(why)}.</p>` : `<p class="note">Demanding: a merchant may heave to, or run. Opening fire without warning catches her unawares: she can take no actions in the first round. A patrol fights, and arrests; attacking a lawful ship is piracy. A ship running dark with no reason to may be a pirate, and fair game.</p>`}`;
        })()}</div>`;
    })() : `<p class="note">${inGame() ? "Click a ship on the plot, or in the list, for what is known of it." : "In Jump Space: nothing to see."}</p>`;
    const html = `<h2>Sensors</h2>
      ${atStation("gunnery")}
      ${hailHtml(S.game!)}
      <div class="${S.game!.ship.dark ? "event" : ""}"><p>Transponder: <b>${S.game!.ship.dark ? `<span class="loss">off, running dark</span>` : "on"}</b>
        <button type="button" class="small" id="transponder">${S.game!.ship.dark ? "Switch it on" : "Switch it off"}</button></p>
        <p class="note">${S.game!.ship.dark ? "Yellow alert. Nobody can name us from our transponder: a ship we attack can only describe us. No starport will clear a ship running dark to dock or land." : "Ships we attack, and anyone watching, know exactly who we are. Switched off, we run dark."}</p></div>
      ${lurkHtml()}
      ${fightResult ? `<div class="event"><p class="world"><b>${esc(fightResult.title)}</b></p>${fightResult.lines.map((l) => `<p>${esc(l)}</p>`).join("")}
        ${S.game!.ship.event ? `<p class="note">${esc(S.game!.ship.event.title)}: waiting at Piloting.</p>` : ""}<button type="button" class="small" id="fight-ok">OK</button></div>` : ""}
      ${detail}
      ${list.length ? `<h3>Ships within 300,000 km</h3><ol class="contacts">${list.map(({ c, km, known }) =>
        `<li data-contact="${esc(c.id)}" class="${c.id === id ? "on" : ""}">${known ? esc(c.name) : "<span class=\"loss\">Unidentified</span>"}${known && coverOf(S.game!, u, here, c) ? ` <span class="gain" title="Our letter of marque covers an attack on her">letter</span>` : ""} <span class="m" data-live="c-${esc(c.id)}">${rangeBand(km)}, ${kmText(km)}</span></li>`).join("")}</ol>` : ""}
      `;
    // Every couple of seconds only the ranges and bearing move: when nothing else has changed, just those figures
    // are written, in place, so buttons, tooltips and focus survive and a click mid-update isn't lost.
    // The lower strip: the picked ship's reading across the width, our weapons in a line beneath; with none picked, our
    // weapons in full.
    const low = pick ? `<div class="contact-strip">${detail}</div><p class="m weapons-line">${esc(weaponsLine(S.game!))}</p>`
      : lowerOnly ? `<p class="note">Click a ship in the list for what the sensors make of her.</p>` : weaponsStatusHtml(S.game!);
    if (writeLive(status, low, lowShape)) wireOrders(status);
    if (lowerOnly || !writeLive(side, html, sideShape)) return;
    wireOrders(side);
    for (const b of side.querySelectorAll<HTMLButtonElement>("button[data-lurk]")) b.addEventListener("click", () => lieInWait(Number(b.dataset.lurk)));
    side.querySelector<HTMLButtonElement>("#lurk-stop")?.addEventListener("click", () => { writeGame(stopLurking(S.game!)); showSide(V.gunTarget); });
    side.querySelector<HTMLButtonElement>("#fight-ok")?.addEventListener("click", () => { fightResult = null; showSide(V.gunTarget); });
    side.querySelector<HTMLButtonElement>("#transponder")?.addEventListener("click", () => {
      const g = S.game!, dark = !g.ship.dark;
      writeGame({ ...g, ship: { ...g.ship, dark, log: [`${logDate(g)} ${dark ? "Transponder off: running dark." : "Transponder back on."}`, ...(g.ship.log ?? [])].slice(0, LOG_CAP) } });
      showSide(V.gunTarget);
    });
    for (const li of side.querySelectorAll<HTMLElement>("li[data-contact]")) li.addEventListener("click", () => { V.gunTarget = li.dataset.contact!; plot.select(V.gunTarget); showSide(V.gunTarget); });

  };
  const plot = mountRangePlot(view, () => inGame() ? relative().map(({ c, dx, dy, known }) => ({
    id: c.id, dx, dy, label: known ? c.name : "?",
    colour: contactColour(S.game!, u, here, c, known), first: missionContact(S.game!, c),
  })) : [], (id) => { V.gunTarget = id; showSide(id); });
  plot.select(V.gunTarget);
  let plotted = V.gunTarget;
  // The sheet first: the Belt tab's page (.belt-work) is filled by showSide, so it must be there to fill, or it stays
  // blank until the next refresh (the user's, 7 December 2026: the Belt screen blanking out and redrawing).
  showSheet();
  showSide(V.gunTarget);
  // The ranges change as ships move: the panel (and the traffic list, if shown) follows every couple of seconds.
  // A pick made elsewhere (a prize targeted as the fight ends, placeFinds) is marked on the plot too.
  const timer = setInterval(() => { if (plotted !== V.gunTarget) { plotted = V.gunTarget; plot.select(V.gunTarget); } showSide(V.gunTarget); if (V.gunSheet === "traffic") showSheet(); }, 2000);
  return () => {
    clearInterval(timer); plot.dispose();
    // Redrawn in place, the port's canvas is back in the new view by now; otherwise the station was left.
    queueMicrotask(() => { if (portUi && !portUi.el.isConnected) dropPort(); });
  };
}
