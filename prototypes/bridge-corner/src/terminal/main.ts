import { STATIONS, station, type StationId } from "../shared/stations";
import { loadUniverse, parsecs, subsectorOfWorld, systemOfWorld, fromText, storeUniverse, clearStoredUniverse, storedUniverse, UNIVERSE_REV_KEY, type Universe, type World } from "../shared/universe";
import { DESIGNS, readShipChoice, writeShipChoice, SHIP_KEY } from "../shared/ship";
import { subsectorLetter } from "@planethex/location";
import { parseImperialDate } from "@planethex/traveller";
import { writeGame, onGame, later, whenOf, watchTrips, startJump, jumpProgress, startState, SHIP, POWER_SYSTEMS, type GameState, type PowerSystem } from "../shared/game";
import { clearOf, positionOf, tripHours, describe, destination, manoeuvre, bodyAt, samePlace, startTrip, progress, tripPosition, type Location } from "../shared/travel";
import { bodiesOf, portOf } from "../shared/bodies";
import { refuelHere } from "../shared/refuel";
import { jumpTargets, plotJump, makeJump } from "../shared/jumping";
import { readCrew, rollCrew, fitCrew, crewFits, writeCrew, rollApplicants, fromSaved, poolKey, weekOf, readPool, writePool, atPost, skillOf, type CrewMember } from "../shared/crew";
import { payState, payCrew, autoPay, owedText } from "../shared/payroll";
import { readSettings, writeSettings, SETTINGS_KEY, type Settings } from "../shared/settings";
import { JUMP_STYLES } from "../shared/settings";
import { syncPooled, holdingOf, worth, pooledShares, crewPart, unitValue } from "../shared/funds";
import { parseUwp } from "@planethex/planet";
import { starportOf } from "../shared/starport";
import { mountStarMap } from "./starmap";
import { mountSystemView, type Body } from "./systemview";
import { planetDetail } from "@planethex/gen/detail";
import { uwpBreakdown } from "@planethex/gen/describe";
import { worldSettings, periodDaysOf } from "@planethex/gen/system";
import { starsLabel } from "@planethex/gen/star";
import { AU_KM, kmLabel } from "@planethex/gen/jump";
import { travelLabel } from "@planethex/gen/travel";

/**
 * The terminal: one station at a time. On a second monitor it is its own
 * window; with one monitor the bridge shows it in an overlay (embedded=1).
 */
const params = new URLSearchParams(location.search);
const embedded = params.get("embedded") === "1";
const tabs = document.getElementById("tabs")!;
const content = document.getElementById("content")!;
const closeBtn = document.getElementById("close") as HTMLButtonElement;
const where = document.getElementById("where")!;
document.getElementById("shipname")!.innerHTML = `${esc(SHIP.type.toUpperCase())} <b>${esc(SHIP.name.toUpperCase())}</b>`;
// A new ship or universe, chosen in either window: start again from it.
window.addEventListener("storage", (e) => { if (e.key === SHIP_KEY || e.key === UNIVERSE_REV_KEY) location.reload(); });
/** In the header, from every station: pay owed, with a button to pay it. */
const payBadge = document.createElement("span");
payBadge.id = "paydue";
payBadge.hidden = true;
where.after(payBadge);

let unmount: (() => void) | null = null;
/** Called a few times a second while a trip is under way, to update the panel's countdown. */
let tickPanel: (() => void) | null = null;
/** A station, or the Settings tab. */
type Tab = StationId | "settings";
let current: Tab | null = null;

for (const s of STATIONS) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.station = s.id;
  b.style.setProperty("--c", s.colour);
  b.innerHTML = `${s.label}<span class="key">${s.key}</span>`;
  b.addEventListener("click", () => switchTo(s.id));
  tabs.append(b);
}
{
  // Settings: not a station, so the bridge view stays where it is.
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.station = "settings";
  b.className = "settings";
  b.style.setProperty("--c", "#9fb3c8");
  b.innerHTML = `Settings<span class="key">0</span>`;
  b.addEventListener("click", () => show("settings"));
  tabs.append(b);
}

/** The player changed station here: show it, and turn the bridge view to its console. */
function switchTo(id: StationId): void {
  show(id);
  if (embedded) parent.postMessage({ lookAt: id }, "*");
  else window.traveller?.stationShown(id);
}

function show(id: Tab | null): void {
  current = id;
  tickPanel = null;
  unmount?.();
  unmount = null;
  content.className = "";
  content.innerHTML = "";
  for (const b of tabs.querySelectorAll<HTMLButtonElement>("button")) {
    b.setAttribute("aria-current", String(b.dataset.station === id));
  }
  if (!id) {
    content.className = "standby";
    content.textContent = "Standby · choose a station on the bridge";
    return;
  }
  if (id === "settings") {
    content.style.setProperty("--c", "#9fb3c8");
    unmount = settingsPanel();
    return;
  }
  content.style.setProperty("--c", station(id).colour);
  if (game?.ship.jump && universe) {
    // Nothing to do at any station in jump space but wait.
    content.className = "standby";
    const to = universe.byHex.get(game.ship.jump.to);
    content.innerHTML = `<div>In jump space · emerging at ${esc(to?.name ?? game.ship.jump.to)}<br><span id="jumpleft"></span></div>`;
    tickPanel = () => {
      const el = content.querySelector("#jumpleft"), j = game?.ship.jump;
      if (el && j) el.textContent = `${Math.round(j.hours * (1 - jumpProgress(j)))} hours to go`;
    };
    tickPanel();
    return;
  }
  if (!universe || !game) {
    content.className = "standby";
    content.textContent = "Reading the universe...";
    return;
  }
  unmount = PANELS[id]();
}

// ---- The universe and where the ship is ----------------------------------

let universe: Universe | null = null;
let game: GameState | null = null;
/** The crew, from Traveller-Char-Gen. */
let crew: CrewMember[] = [];

/** Who works a station, and their skill for it, for the station's panel. */
const STATION_POST: Partial<Record<StationId, { posts: string[]; skill: string; spec?: string; label: string }>> = {
  astrogation: { posts: ["astrogator", "pilot-astrogator"], skill: "Astrogation", label: "Astrogation" },
  piloting: { posts: ["pilot", "pilot-astrogator", "captain-pilot"], skill: "Pilot", spec: "spacecraft", label: "Pilot (spacecraft)" },
  comms: { posts: ["steward", "administrator", "captain"], skill: "Broker", label: "Broker" },
  gunnery: { posts: ["gunner"], skill: "Gunner", spec: "turret", label: "Gunner (turret)" },
  engineering: { posts: ["engineer", "astrogator-engineer"], skill: "Engineer", spec: "j-drive", label: "Engineer (j-drive)" },
};

function atStation(id: StationId): string {
  const p = STATION_POST[id];
  if (!p) return "";
  const m = atPost(crew, ...p.posts);
  if (!m) return `<h3>At the console</h3><p class="note">Nobody aboard holds this post.</p>`;
  const lv = skillOf(m, p.skill, p.spec);
  return `<h3>At the console</h3><p class="world"><b>${esc(m.name)}</b> <span class="uwp">${m.upp}</span></p>
    <dl><dt>${esc(p.label)}</dt><dd>${lv < 0 ? "untrained" : lv}</dd><dt>Post</dt><dd>${esc(m.postName)}</dd></dl>`;
}

function hereOf(u: Universe, g: GameState): World {
  return u.byHex.get(g.at)!;
}

// A function, not a const, so the header can use it before this line runs.
function esc(t: string): string {
  return t.replace(/[&<>"]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"));
}

/** A world's profile read out position by position, by PlanetHex. */
function worldInfo(u: Universe, w: World): string {
  const { system } = systemOfWorld(u, w, game!.date, game!.hour);
  const detail = planetDetail(w.seed, w.uwp, worldSettings(system));
  const rows = uwpBreakdown(w.uwp, detail) ?? [];
  const allegiance = u.allegianceNames.get(w.allegiance) ?? w.allegiance;
  const zone = w.zone === "A" ? "Amber" : w.zone === "R" ? "Red" : "";
  return `
    <p class="world"><b>${esc(w.name)}</b> <span class="uwp">${w.uwp}</span>
      ${zone ? `<span class="zone ${w.zone}">${zone} zone</span>` : ""}</p>
    <p class="where">${w.at} · ${esc(subsectorOfWorld(u, w))} · ${esc(allegiance)}</p>
    <dl>
      ${rows.map((r) => `<dt>${r.label}</dt><dd>${r.digit} <span class="m">${esc(r.meaning)}</span></dd>`).join("")}
      <dt>Trade</dt><dd>${w.trade.map((t) => `<span title="${esc(t.label)}">${t.code}</span>`).join(" ") || "—"}</dd>
      <dt>Stars</dt><dd>${starsLabel(w.stars)}</dd>
      <dt>Gas giants</dt><dd>${w.pbg.gasGiants}</dd>
      ${w.bases ? `<dt>Bases</dt><dd>${w.bases}</dd>` : ""}
    </dl>`;
}

/** Where a ship can refuel: a gas giant to skim, or a port that sells fuel. */
function refuel(w: World): string {
  const port = w.profile.starport;
  const sells = port === "A" || port === "B" ? "refined fuel at the port" : port === "C" || port === "D" ? "unrefined fuel at the port" : "";
  const skim = w.pbg.gasGiants > 0 ? "gas giant to skim" : "";
  return [sells, skim].filter(Boolean).join(", ") || "none";
}

// ---- Astrogation ---------------------------------------------------------

function astrogation(): () => void {
  const u = universe!, here = hereOf(u, game!);
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);

  const fuelPerJump = (pc: number) => Math.round(0.1 * SHIP.tons * pc);
  const g0 = game!;
  const isClear = (g0.ship.loc.mode === "clear" || g0.ship.loc.mode === "space") && !g0.ship.trip;
  // Where in the destination system the jump is aimed: the main world unless chosen otherwise.
  let aim = g0.ship.plot?.target ?? "main";

  const render = (target: World | null, course: World[] | null) => {
    let plot = `<p class="note">Click a system to plot a course. Drag to pan, wheel to zoom.</p>`;
    if (target) {
      const d = parsecs(here, target);
      if (!course) {
        plot = `<dl><dt>Distance</dt><dd>${d} pc</dd></dl><p class="note">No course: there is a gap wider than Jump-${SHIP.jump} on the way.</p>`;
      } else {
        const legs = course.slice(1).map((s, i) => ({ to: s, pc: parsecs(course[i]!, s) }));
        const next = legs[0]!;
        const need = fuelPerJump(next.pc);
        const plotted = g0.ship.plot && g0.ship.plot.to === next.to.at && g0.ship.plot.target === aim ? g0.ship.plot : null;
        const enough = game!.ship.fuel >= need;
        plot = `
          <dl><dt>Distance</dt><dd>${d} pc</dd>
            <dt>Jumps</dt><dd>${legs.length}, about ${legs.length} week${legs.length > 1 ? "s" : ""}</dd>
            <dt>Next jump</dt><dd>J-${next.pc} to ${esc(next.to.name)}, ${need} t fuel</dd></dl>
          ${legs.length > 1 ? `<ol class="legs">${legs.map((l) => `<li>${esc(l.to.name)} <span class="m">J-${l.pc} · refuel: ${refuel(l.to)}</span></li>`).join("")}</ol>` : ""}
          <h3>Arrive at</h3>
          <select id="aim" class="aim">${jumpTargets(u, next.to, g0.date).map((b) =>
            `<option value="${b.main ? "main" : b.key}" ${((b.main ? "main" : b.key) === aim) ? "selected" : ""}>${esc(b.name)}${b.main ? " (main world)" : b.kind === "giant" ? " (gas giant)" : b.kind === "moon" ? " (moon)" : ""}</option>`).join("")}
          </select>
          ${plotted ? `<p class="roll ${plotted.ok ? "ok" : "bad"}">${esc(plotted.check)}</p>` : ""}
          ${!enough
            ? `<button type="button" class="act" disabled>Not enough fuel: need ${need} t</button>`
            : !plotted || !plotted.ok
              ? `<button type="button" class="act" id="plot">${plotted ? "Plot again" : "Plot the jump"}</button>
                 <p class="note">Easy (4+) Astrogation, ${next.pc} parsec${next.pc > 1 ? "s" : ""}: DM -${next.pc}. Takes 10 to 60 minutes.</p>`
              : !isClear
                ? `<button type="button" class="act" disabled>Inside the jump shadow</button>
                   <p class="note">Plotted. Travel clear of the jump shadows first, at Piloting.</p>`
                : `<button type="button" class="act" id="jump">Jump to ${esc(next.to.name)}</button>
                   <p class="note">The engineer diverts power (Engineer (J-drive) 8+), then the jump roll: 8+ arrives on the edge of the target's jump shadow, less somewhere in the inner system, 0 or less misjumps.</p>`}`;
      }
    }
    const file = u.path.split(/[\\/]/).pop() ?? "";
    side.innerHTML = `
      <h2>Astrogation</h2>
      ${atStation("astrogation")}
      ${g0.ship.lastJump ? `<h3>Last jump</h3><p class="world"><b>${esc(g0.ship.lastJump.summary)}</b></p>
        ${g0.ship.lastJump.checks.map((c) => `<p class="roll">${esc(c)}</p>`).join("")}` : ""}
      <h3>Current system</h3>${worldInfo(u, here)}
      <h3>Fuel</h3>
      <dl><dt>In tanks</dt><dd>${Math.round(game!.ship.fuel)} of ${SHIP.fuelCapacity} t</dd><dt>In this system</dt><dd>${refuel(here)}</dd>
        <dt>Credits</dt><dd>Cr${game!.ship.credits.toLocaleString()}</dd></dl>
      <p class="note">Refuel at Piloting: docked or landed at a starport, or in orbit round a gas giant.</p>
      ${target ? `<h3>Destination</h3>${worldInfo(u, target)}` : ""}
      <h3>Course</h3>${plot}
      <p class="note">${esc(u.name)}, read from ${esc(file)}. No hex grid is drawn; jumps are still counted in hexes.</p>`;
    side.querySelector<HTMLSelectElement>("#aim")?.addEventListener("change", (e) => {
      aim = (e.target as HTMLSelectElement).value;
      render(target, course);
    });
    side.querySelector<HTMLButtonElement>("#plot")?.addEventListener("click", () => {
      const next = course![1]!, g = game!;
      const p = plotJump(parsecs(here, next), crew);
      writeGame({ ...later(g, p.minutes / 60), ship: { ...g.ship, plot: { to: next.at, target: aim, ok: p.ok, check: p.text } } });
    });
    side.querySelector<HTMLButtonElement>("#jump")?.addEventListener("click", () => {
      const next = course![1]!, g = game!;
      // The rolls are made now; where the ship comes out is decided, and seen a week later.
      const j = makeJump(u, here, next, aim, g.date, false, crew);
      const { plot: _used, ...rest } = g.ship;
      const ship = { ...rest, fuel: g.ship.fuel - fuelPerJump(parsecs(here, next)), jump: startJump(next.at, j.arrival, j.hours) };
      writeGame({ ...g, ship });
    });
  };
  render(null, null);
  const map = mountStarMap(view, u, here, { jump: SHIP.jump, onSelect: render });
  return () => map.dispose();
}

// ---- Piloting --------------------------------------------------------------

function piloting(): () => void {
  const u = universe!, here = hereOf(u, game!);
  const { system, names } = systemOfWorld(u, here, game!.date, game!.hour);
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);

  const port = starportOf(here.uwp, here.seed);
  const bodies = bodiesOf(system, names, port.highport);
  const main = bodies.find((b) => b.main);
  const highport = bodies.find((b) => b.kind === "highport");
  const g = game!;
  const loc = g.ship.loc;
  const at = bodyAt(loc, bodies);
  // The body the ship is round: the main world when docked at its highport.
  const round = loc.mode === "docked" && at.parent ? at.parent : at;
  const trip = g.ship.trip;
  const shipAt = positionOf(loc, system, bodies);
  // Where the ship is drawn: moving along the trip while one is under way.
  const shipNow = () => (trip ? tripPosition(trip, progress(trip), system, bodies) : shipAt);
  const kmFromShip = (b: Body) => Math.hypot(b.x - shipAt.x, b.y - shipAt.y) * AU_KM;
  const thrust = `${SHIP.thrust} G`;

  /** A button that takes the ship somewhere, with how long it takes. */
  const go = (to: Location, label: string) => {
    if (samePlace(loc, to, bodies)) return "";
    if (trip) return `<button type="button" class="act" disabled>${label}</button>`;
    const hours = tripHours(loc, to, system, bodies);
    return `<button type="button" class="act" data-mode="${to.mode}" data-body="${to.body}">${label} · ${travelLabel(hours)}</button>`;
  };
  const canLand = (b: Body) => {
    if (!portOf(b)) return false;
    const atm = parseUwp(b.uwp ?? "")?.atmosphere ?? 0;
    return atm === 0 || SHIP.streamlined;
  };

  const KIND: Record<string, string> = { world: "World", belt: "Asteroid belt", moon: "Moon", highport: "Orbital starport" };
  const bodyInfo = (b: Body): string => {
    const c = b.orbit.content;
    const dist = kmFromShip(b);
    const kind = b.kind === "giant" && c.kind === "giant" ? (c.large ? "Large gas giant" : "Small gas giant") : KIND[b.kind] ?? b.kind;
    const moons = bodies.filter((m) => m.parent === b && m.kind === "moon");
    const p = portOf(b);
    const actions = [
      b.kind !== "highport" ? go({ mode: "orbit", body: b.key }, `Orbit ${esc(b.name)}`) : "",
      canLand(b) ? go({ mode: "landed", body: b.key }, `Land at ${esc(b.name)} starport`) : "",
      (b.kind === "highport" || (b.main && highport)) ? go({ mode: "docked", body: "highport" }, `Dock at ${esc(highport!.name)}`) : "",
    ].join("");
    return `
      <p class="world"><b>${esc(b.name)}</b>${b.uwp ? ` <span class="uwp">${b.uwp}</span>` : ""}</p>
      <dl>
        <dt>Type</dt><dd>${kind}${b.parent ? ` <span class="m">of ${esc(b.parent.name)}</span>` : ""}</dd>
        ${b.parent
          ? `<dt>Orbit</dt><dd>${kmLabel(b.orbitKm ?? 0)} from ${esc(b.parent.name)}</dd>`
          : `<dt>Orbit</dt><dd>${b.orbit.au.toFixed(2)} AU, year ${Math.round(periodDaysOf(system, b.orbit.au))} days</dd>`}
        ${b.diameterKm ? `<dt>Diameter</dt><dd>${kmLabel(b.diameterKm)}</dd>` : ""}
        ${p ? `<dt>Port</dt><dd>${p}${canLand(b) ? "" : " <span class=\"m\">needs a streamlined hull</span>"}</dd>` : ""}
        <dt>From ship</dt><dd>${dist < 1 ? "here" : kmLabel(dist)}</dd>
        ${moons.length ? `<dt>Moons</dt><dd>${moons.map((m) => esc(m.name)).join(", ")}</dd>` : ""}
        ${b.kind === "giant" ? `<dt>Fuel</dt><dd>can be skimmed</dd>` : ""}
      </dl>
      ${actions}`;
  };

  const portInfo = `
    <dl>
      <dt>Class</dt><dd>${port.cls} <span class="m">${port.quality}</span></dd>
      <dt>Highport</dt><dd>${port.highport ? "yes, in synchronous orbit" : port.cls === "X" ? "—" : "no, downport only"}</dd>
      <dt>Fuel</dt><dd>${port.fuel}</dd>
      <dt>Shipyard</dt><dd>${port.shipyard}</dd>
      <dt>Repairs</dt><dd>${port.repair}</dd>
      ${here.bases ? `<dt>Bases</dt><dd>${esc(here.bases)}</dd>` : ""}
    </dl>`;

  // What can be done from where the ship is now.
  const clear = clearOf(system, bodies, round);
  const shadowNames = [clear.insideStar ? "the star's" : "", ...clear.inside.map((b) => `${esc(b.name)}'s`)]
    .filter(Boolean).join(", ") || "none";
  const refuel = refuelHere(g, loc, at, main);
  const hereActions = trip ? `
    <p class="world"><b>${esc(manoeuvre(trip, bodies) ?? `Under way to ${destination(trip.to, bodies)}`)}</b></p>
    <dl><dt>Arrives</dt><dd>${whenOf(later(g, trip.hours))}</dd><dt>To go</dt><dd id="eta"></dd></dl>
    <p class="note">The bridge HUD can fast-forward to arrival.</p>` : [
    loc.mode === "landed" ? go({ mode: "orbit", body: at.key }, "Lift off to orbit") : "",
    loc.mode === "docked" ? go({ mode: "orbit", body: round.key }, `Undock to orbit round ${esc(round.name)}`) : "",
    loc.mode !== "clear" && loc.mode !== "space" ? go({ mode: "clear", body: round.key }, "Travel clear of the jump shadows") : "",
    refuel && g.ship.fuel < SHIP.fuelCapacity - 0.5
      ? refuel.blocked
        ? `<button type="button" class="act" disabled>${esc(refuel.label)}: ${esc(refuel.blocked)}</button>`
        : `<button type="button" class="act" id="refuel">${esc(refuel.label)} · ${travelLabel(refuel.hours)}</button>`
      : "",
  ].join("");
  const showEta = () => {
    const el = side.querySelector("#eta");
    if (el && trip) el.textContent = travelLabel(trip.hours * (1 - progress(trip)));
  };

  const render = (sel: Body | null) => {
    side.innerHTML = `
      <h2>Piloting</h2>
      ${atStation("piloting")}
      <h3>System</h3>
      <p class="world"><b>${esc(names.system)}</b> <span class="uwp">${starsLabel(system.stars)}</span></p>
      <dl>
        <dt>Bodies</dt><dd>${system.orbits.filter((o) => o.content.kind !== "empty").length} in ${system.orbits.length} orbits</dd>
        <dt>Gas giants</dt><dd>${system.placed.gasGiants}, ${bodies.filter((m) => m.kind === "moon").length} moons</dd>
        <dt>Belts</dt><dd>${system.placed.belts}</dd>
        <dt>Thrust</dt><dd>${thrust} <span class="m">${esc(SHIP.type)} manoeuvre drive</span></dd>
      </dl>
      <h3>Ship</h3>
      ${trip ? "" : `<p class="world"><b>${esc(describe(loc, bodies))}</b></p>`}
      <dl>
        <dt>Shadows</dt><dd>${loc.mode === "clear" || loc.mode === "space" ? "clear of them all: Astrogation can jump" : `inside ${shadowNames}; clear ${kmLabel(clear.km)} out, any way`}</dd>
        <dt>Fuel</dt><dd>${Math.round(g.ship.fuel)} of ${SHIP.fuelCapacity} t</dd>
        <dt>Credits</dt><dd>Cr${g.ship.credits.toLocaleString()}</dd>
      </dl>
      ${hereActions}
      <h3>Starport at ${esc(here.name)}</h3>${portInfo}
      <h3>${sel ? "Selected" : "Go somewhere"}</h3>
      ${sel ? bodyInfo(sel) : `<p class="note">Click a world, gas giant, moon or the highport to go there: into orbit, to land at its starport, or to dock. Moons and the highport show once zoomed in.</p>`}
      <p class="note">System generated by PlanetHex from ${esc(here.name)}'s seed and published profile, as at ${whenOf(g)}. Moon orbits and the highport are placed by the game.</p>`;
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-mode]")) {
      btn.addEventListener("click", () => {
        const to: Location = { mode: btn.dataset.mode as Location["mode"], body: btn.dataset.body! };
        // Set out: the trip plays in real time, and settles at the destination when it ends.
        writeGame({ ...g, ship: { ...g.ship, trip: startTrip(loc, to, system, bodies) } });
      });
    }
    side.querySelector<HTMLButtonElement>("#refuel")?.addEventListener("click", () => {
      if (!refuel || refuel.blocked) return;
      writeGame({
        ...later(g, refuel.hours),
        ship: { ...g.ship, fuel: SHIP.fuelCapacity, credits: g.ship.credits - refuel.cost },
      });
    });
  };

  render(null);
  showEta();
  tickPanel = showEta;
  return mountSystemView(view, system, bodies, { ship: shipNow, onSelect: render });
}

// ---- The other stations: enough to show the layout ------------------------

function sidePanel(title: string, html: string): HTMLElement {
  const side = document.createElement("aside");
  side.className = "side";
  side.innerHTML = `<h2>${title}</h2>${html}`;
  return side;
}

function body(html: string): HTMLElement {
  const b = document.createElement("section");
  b.className = "panel-body";
  b.innerHTML = html;
  return b;
}

function comms(): () => void {
  content.append(
    body(`
      <h3 style="margin-top:0">Broker · speculative trade</h3>
      <table><tr><th>Goods</th><th>Tons</th><th>Price / t</th></tr>
        <tr><td>Common electronics</td><td class="num">12</td><td class="num">Cr 4,100</td></tr>
        <tr><td>Advanced machine parts</td><td class="num">8</td><td class="num">Cr 72,500</td></tr>
        <tr><td>Wood</td><td class="num">30</td><td class="num">Cr 950</td></tr></table>
      <h3>Freight and passengers</h3>
      <table><tr><th>Lot</th><th>To</th><th>Tons</th><th>Pays</th></tr>
        <tr><td>Major lot</td><td>0605</td><td class="num">30</td><td class="num">Cr 30,000</td></tr>
        <tr><td>Minor lot</td><td>0503</td><td class="num">5</td><td class="num">Cr 5,000</td></tr>
        <tr><td>3 middle passengers</td><td>0605</td><td class="num"></td><td class="num">Cr 24,000</td></tr></table>`),
    sidePanel("Comms", `
      ${atStation("comms")}
      <h3>Cargo hold</h3><dl><dt>Capacity</dt><dd>${SHIP.cargoCapacity} t</dd><dt>Loaded</dt><dd>${game!.ship.cargo} t</dd></dl>
      <h3>Channels</h3><p>Highport traffic control<br>Starport broker<br>X-boat mail office</p>
      <p class="note">Placeholder figures, not rolled.</p>`),
  );
  return () => {};
}

function gunnery(): () => void {
  content.append(body(`<h3 style="margin-top:0">Weapons safe</h3><p class="note">Combat comes later.</p>`),
    sidePanel("Gunnery", atStation("gunnery")));
  return () => {};
}

// ---- Ship's office: the crew ------------------------------------------------

/** "2 ship shares, Cr10,000, Cr4,000 a year pension, TAS member, Blade, ..." */
function benefitText(m: CrewMember): string {
  const b = m.benefits;
  if (!b) return "none recorded";
  const parts = [
    b.shipShares ? `${b.shipShares} ship share${b.shipShares === 1 ? "" : "s"}` : "",
    b.cash ? `Cr${b.cash.toLocaleString()}` : "",
    b.pension ? `pension Cr${b.pension.toLocaleString()} a year` : "",
    b.tas ? "TAS member" : "",
    ...b.ships, ...b.possessions,
  ].filter(Boolean);
  return parts.join(", ") || "none";
}

/** The whole Char-Gen record, folded away until wanted. */
function fullRecord(m: CrewMember): string {
  if (!m.sheet) return "";
  return `<details class="record"><summary>Full record</summary>
    <pre>${esc(m.sheet)}</pre>
    ${m.history?.length ? `<h4>History</h4><ol class="history">${m.history.map((h) => `<li><span class="m">${h.age}</span> ${esc(h.text)}</li>`).join("")}</ol>` : ""}
  </details>`;
}

function office(): () => void {
  const g = game!;
  const pay = crew.reduce((s, m) => s + m.salary, 0);
  const shares = crew.reduce((s, m) => s + (m.benefits?.shipShares ?? 0), 0);
  const settings = readSettings();
  /** "paid in Cr10,000, now worth Cr11,200; 2 ship shares" */
  const holdingText = (m: CrewMember) => {
    const h = holdingOf(g, m);
    if (!h) return "";
    return [h.units ? `paid in Cr${h.paidIn.toLocaleString()}, now worth Cr${worth(g, h).toLocaleString()}` : "",
      h.shares ? `${h.shares} ship share${h.shares === 1 ? "" : "s"}` : ""].filter(Boolean).join("; ");
  };
  // Hiring needs a port: docked at the highport or down at a starport.
  const atPort = g.ship.loc.mode === "docked" || g.ship.loc.mode === "landed";
  const ps = payState(g, pay);
  const payHtml = ps.months
    ? `<p class="pay due">Pay due${ps.days < 0 ? ` since ${ps.due} (${-ps.days} day${ps.days === -1 ? "" : "s"} overdue)` : " today"}: <b>${owedText(ps)}</b>
        <button type="button" class="act" id="paycrew" ${ps.canPay ? "" : "disabled"}>Pay the crew</button></p>
       ${ps.canPay ? "" : `<p class="note">The account is Cr${(ps.owed - g.ship.credits).toLocaleString()} short.</p>`}`
    : `<p class="pay">Next pay day ${ps.due}, in ${ps.days} day${ps.days === 1 ? "" : "s"}: Cr${pay.toLocaleString()}.</p>`;
  const b = body(`
    <h3 style="margin-top:0">Salaries</h3>
    ${payHtml}
    <p class="note">Salaries fall due every four weeks. Automatic payment is ${readSettings().autoPaySalaries ? "on" : "off"}; it will be a choice on the settings page.</p>
    <h3>Crew</h3>
    <table class="crew"><tr><th>Post</th><th>Name</th><th>Species</th><th class="num">Age</th><th>UPP</th><th class="num">Post skill</th><th class="num">Cr / month</th><th></th></tr>
      ${crew.map((m, i) => `<tr data-i="${i}"><td>${esc(m.postName)}</td><td>${esc(m.name)}</td><td>${esc(m.species)}</td><td class="num">${m.age}</td>
        <td><span class="uwp">${m.upp}</span></td><td class="num">${m.level}</td><td class="num">${m.salary.toLocaleString()}</td>
        <td class="num"><button type="button" class="small" data-replace="${i}" ${atPort ? "" : "disabled title=\"Only at a starport: docked at the highport or landed\""}>Replace</button></td></tr>`).join("")}
      <tr><td colspan="6"><b>Payroll</b></td><td class="num"><b>${pay.toLocaleString()}</b></td><td></td></tr></table>
    <h3>Ship shares and pooled funds</h3>
    <p>The crew mustered out with <b>${shares}</b> ship share${shares === 1 ? "" : "s"} between them.
      ${settings.poolShipShares ? `<b>${pooledShares(g)}</b> are pooled into the ship; they will count against its mortgage once the game has one.` : "They keep them: pooling ship shares is off."}</p>
    <p>${settings.poolCredits ? `The crew's mustering-out cash bought them <b>${Math.round(crewPart(g) * 100)}%</b> of the ship's account (a unit is worth Cr${unitValue(g).toFixed(2)}). Each takes their part of the account with them when they leave, profit or loss.` : "The crew keep their mustering-out cash: pooling credits is off."}</p>
    <p class="note">Pooling ship shares and pooling credits will be choices on the settings page.</p>
    <p class="note">Rolled by Traveller-Char-Gen: full lifepath characters for the posts the ${esc(SHIP.type)} design calls for. Click a crew member for their record. ${atPort ? "" : "Crew can be replaced only at a starport."}</p>`);
  const side = sidePanel("Ship's office", `<p class="note">Select a crew member.</p>`);
  const showMember = (m: CrewMember) => {
    side.innerHTML = `<h2>Ship's office</h2>
      <p class="world"><b>${esc(m.name)}</b> <span class="uwp">${m.upp}</span></p>
      <p class="where">${esc(m.postName)} · ${esc(m.species)} · ${esc(m.gender)} · age ${m.age}</p>
      <h3>Careers</h3><p>${esc(m.careers)}</p>
      <h3>Skills</h3><p>${esc(m.skillText)}</p>
      <h3>Mustering-out benefits</h3><p>${esc(benefitText(m))}</p>
      ${holdingText(m) ? `<p class="m">Pooled into the ship: ${holdingText(m)}.</p>` : ""}
      <dl><dt>Salary</dt><dd>Cr${m.salary.toLocaleString()} a month</dd></dl>
      ${fullRecord(m)}`;
  };
  // Applicants for a post at this port today, from Char-Gen; hire one in place of the crew member.
  const showApplicants = async (i: number) => {
    const m = crew[i]!;
    side.innerHTML = `<h2>Ship's office</h2><p class="note">Looking for a ${esc(m.postName.toLowerCase())} at the port...</p>`;
    // This week's list at this port: as rolled (seeded by port, week and post), or as hiring has left it.
    const key = poolKey(g.at, g.date, m.post);
    const postHash = [...m.post].reduce((h, c) => h * 31 + c.charCodeAt(0), 0) % 997;
    const seed = Math.floor(Math.abs(Math.sin(g.ship.crewSeed + Number(g.at) * 31 + weekOf(g.date) * 7 + postHash * 13)) * 2 ** 31);
    const list = readPool(key) ?? await rollApplicants(m.post, seed);
    // Letting them go cashes in what they pooled, at what it is worth now.
    const h = holdingOf(g, m);
    const outText = h ? [h.units ? `Cr${worth(g, h).toLocaleString()} (they paid in Cr${h.paidIn.toLocaleString()})` : "", h.shares ? `${h.shares} ship share${h.shares === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ") : "";
    side.innerHTML = `<h2>Ship's office</h2>
      <p class="world"><b>Replace ${esc(m.name)}</b></p>
      <p class="where">${esc(m.postName)} · now Cr${m.salary.toLocaleString()} a month · post skill ${m.level}</p>
      ${outText ? `<p class="m">Leaving, they take their part of the pot: ${outText}.</p>` : ""}
      <h3>Applicants at ${esc(hereOf(universe!, g).name)}</h3>
      ${list.length ? "" : `<p class="note">Nobody is looking for a berth.</p>`}
      ${list.map((c, k) => `<div class="applicant">
        <p class="world"><b>${esc(c.name)}</b> <span class="uwp">${c.upp}</span></p>
        <p class="where">${esc(c.species)} · ${esc(c.gender)} · age ${c.age} · post skill ${c.level} · Cr${c.salary.toLocaleString()} a month</p>
        <p class="m">${esc(c.careers)}</p>
        <p class="m">${esc(c.skillText)}</p>
        <p class="m">Benefits: ${esc(benefitText(c))}</p>
        ${fullRecord(c)}
        <button type="button" class="act" data-hire="${k}">Hire ${esc(c.name)}</button></div>`).join("")}
      <h3>Or someone you made</h3>
      <button type="button" class="act" id="load">Load a saved character...</button>
      <input type="file" id="loadfile" accept=".traveller,.json,application/json" hidden>
      <p class="note">A .traveller file saved from Traveller-Char-Gen.</p>
      <button type="button" class="act" id="keep">Keep ${esc(m.name)}</button>`;
    const hire = (who: CrewMember) => {
      // The one hired leaves the list; the one let go stays at the port, looking for a berth.
      writePool(key, [...list.filter((c) => c !== who), m]);
      crew = crew.map((x, j) => (j === i ? who : x));
      writeCrew(g.ship.crewSeed, crew);
      poolFunds();
      show("office");
    };
    const file = side.querySelector<HTMLInputElement>("#loadfile")!;
    side.querySelector<HTMLButtonElement>("#load")?.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        hire(fromSaved(await f.text(), m.post));
      } catch (err) {
        alert(err instanceof Error ? err.message : String(err));
      }
    });
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-hire]")) {
      btn.addEventListener("click", () => hire(list[Number(btn.dataset.hire)]!));
    }
    side.querySelector<HTMLButtonElement>("#keep")?.addEventListener("click", () => showMember(m));
  };
  b.querySelector<HTMLButtonElement>("#paycrew")?.addEventListener("click", () => payCrew(game!, pay));
  b.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const rep = el.closest("button[data-replace]") as HTMLButtonElement | null;
    if (rep) { if (!rep.disabled) void showApplicants(Number(rep.dataset.replace)); return; }
    const row = el.closest("tr[data-i]") as HTMLElement | null;
    if (row) showMember(crew[Number(row.dataset.i)]!);
  });
  content.append(b, side);
  if (crew[0]) showMember(crew[0]);
  return () => {};
}

function engineering(): () => void {
  const power = game!.ship.power;
  const b = body(`<h3 style="margin-top:0">Power allocation</h3><div class="bars">${POWER_SYSTEMS
    .map((p) => `<label class="bar"><span>${p.label}</span><input type="range" min="0" max="100" value="${power[p.id]}" data-id="${p.id}"><span class="v">${power[p.id]}%</span></label>`)
    .join("")}</div>
    <p class="note">Manoeuvre drive power shows on the Piloting console's LED bar, sensor power on Gunnery's.</p>`);
  b.addEventListener("input", (e) => {
    const input = e.target as HTMLInputElement;
    input.parentElement!.querySelector(".v")!.textContent = `${input.value}%`;
    const id = input.dataset.id as PowerSystem;
    writeGame({ ...game!, ship: { ...game!.ship, power: { ...game!.ship.power, [id]: Number(input.value) } } });
  });
  content.append(b, sidePanel("Engineering", `
    ${atStation("engineering")}
    <h3>Condition</h3><dl><dt>Undamaged</dt><dd>${Math.round(game!.ship.condition * 100)}%</dd></dl>
    <p>No damage reported.</p>
    <h3>Maintenance</h3><dl><dt>Last overhaul</dt><dd>9 months</dd><dt>Monthly</dt><dd>Cr 4,370</dd></dl>`));
  return () => {};
}

// ---- Settings ---------------------------------------------------------------

/** Every place in a system the ship can be put: in orbit, landed, docked, clear of the shadows. */
function placesIn(u: Universe, w: World, date: string): { label: string; loc: Location; key: string }[] {
  const { system, names } = systemOfWorld(u, w, date);
  const bodies = bodiesOf(system, names, starportOf(w.uwp, w.seed).highport);
  const out: { label: string; loc: Location; key: string }[] = [];
  const add = (loc: Location) => out.push({ label: describe(loc, bodies), loc, key: `${loc.mode}|${bodyAt(loc, bodies).key}` });
  for (const b of bodies) {
    if (b.kind === "highport") { add({ mode: "docked", body: b.key }); continue; }
    if (b.kind === "belt" && !b.main) continue;
    if (portOf(b)) add({ mode: "landed", body: b.key });
    add({ mode: "orbit", body: b.key });
  }
  add({ mode: "clear", body: "main" });
  return out;
}

/** "landed|o3": a location as placesIn keys it, whatever body key it was saved with. */
function placeKey(u: Universe, w: World, g: GameState): string {
  const { system, names } = systemOfWorld(u, w, g.date);
  const bodies = bodiesOf(system, names, starportOf(w.uwp, w.seed).highport);
  return `${g.ship.loc.mode}|${bodyAt(g.ship.loc, bodies).key}`;
}

/** The Settings tab's Game section: the ship, the date, where, the funds. Anything can be changed, mid-game too. */
function gameSettings(): string {
  const g = game!, u = universe!;
  const here = hereOf(u, g);
  const choice = readShipChoice();
  const known = DESIGNS.findIndex((d) => d.text === choice.design);
  const letters = [...u.subsectorNames.keys()].sort();
  const h = Math.floor(g.hour), m = Math.floor((g.hour - h) * 60);
  return `
    <h3 style="margin-top:0">Game</h3>
    <fieldset><legend>Ship</legend>
      <label class="row">Name <input type="text" id="g-name" value="${esc(SHIP.name)}" maxlength="40"></label>
      <label class="row">Design <select id="g-design">
        ${known < 0 ? `<option value="-1" selected>${esc(SHIP.type)} (from a file)</option>` : ""}
        ${DESIGNS.map((d, i) => `<option value="${i}" ${i === known ? "selected" : ""}>${esc(d.name)} · ${d.tons.toLocaleString()} t</option>`).join("")}
      </select></label>
      <button type="button" class="small" id="g-loadship">Load a .ship file...</button>
      <input type="file" id="g-shipfile" accept=".ship,.json,application/json" hidden>
      <p class="m">${esc(SHIP.type)}: ${SHIP.tons.toLocaleString()} t, Thrust ${SHIP.thrust}, Jump-${SHIP.jump}, fuel ${SHIP.fuelCapacity} t, cargo ${SHIP.cargoCapacity} t${SHIP.streamlined ? ", streamlined" : ""}${SHIP.fuelScoops ? ", fuel scoops" : ""}. Another design reloads both windows; the crew are fitted to its posts (those whose post it still has stay, Char-Gen fills the rest).</p>
    </fieldset>
    <fieldset><legend>Date and time</legend>
      <label class="row">Imperial date <input type="text" id="g-date" value="${g.date}" size="9"></label>
      <label class="row">Time <input type="time" id="g-time" value="${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}"></label>
      <p class="m" id="g-dateerr"></p>
    </fieldset>
    <fieldset><legend>Where</legend>
      <p class="m">Universe: <b>${esc(u.name)}</b> · ${esc(u.path)}</p>
      <button type="button" class="small" id="g-loaduni">Load a PlanetHex file...</button>
      <input type="file" id="g-unifile" accept=".sector,.subsector,.json" hidden>
      <button type="button" class="small" id="g-defaultuni" hidden>Use the default file</button>
      <label class="row">Subsector <select id="g-sub">${letters.map((l) => `<option value="${l}" ${l === subsectorLetter(here.hex) ? "selected" : ""}>${l} · ${esc(u.subsectorNames.get(l) ?? "")}</option>`).join("")}</select></label>
      <label class="row">System <select id="g-sys"></select></label>
      <label class="row">Place <select id="g-place"></select></label>
      <button type="button" class="act" id="g-move">Move the ship there</button>
      <p class="m">Moving ends any manoeuvre, jump or plotted course.</p>
    </fieldset>
    <fieldset><legend>Funds</legend>
      <label class="row">Credits <input type="number" id="g-credits" value="${Math.round(g.ship.credits)}" step="1000"></label>
    </fieldset>`;
}

function wireGameSettings(b: HTMLElement): void {
  const u = universe!;
  const $ = <T extends HTMLElement>(id: string) => b.querySelector<T>(`#${id}`)!;
  // Ship: name and design.
  $<HTMLInputElement>("g-name").addEventListener("change", (e) => {
    const name = (e.target as HTMLInputElement).value.trim();
    if (name) { writeShipChoice({ name }); location.reload(); }
  });
  $<HTMLSelectElement>("g-design").addEventListener("change", (e) => {
    const i = Number((e.target as HTMLSelectElement).value);
    if (i >= 0) { writeShipChoice({ design: DESIGNS[i]!.text }); location.reload(); }
  });
  const shipFile = $<HTMLInputElement>("g-shipfile");
  $("g-loadship").addEventListener("click", () => shipFile.click());
  shipFile.addEventListener("change", async () => {
    const f = shipFile.files?.[0];
    if (!f) return;
    try { writeShipChoice({ design: await f.text() }); location.reload(); } catch (err) { alert(err instanceof Error ? err.message : String(err)); }
  });
  // Date and time.
  const setWhen = () => {
    const date = $<HTMLInputElement>("g-date").value.trim();
    const [hh, mm] = $<HTMLInputElement>("g-time").value.split(":").map(Number);
    if (!parseImperialDate(date)) { $("g-dateerr").textContent = "A date is three digits for the day (001 to 365), a dash and the year: 007-1105."; return; }
    $("g-dateerr").textContent = "";
    writeGame({ ...game!, date, hour: (hh ?? 0) + (mm ?? 0) / 60 });
  };
  $("g-date").addEventListener("change", setWhen);
  $("g-time").addEventListener("change", setWhen);
  // Where: subsector, system, place.
  const sub = $<HTMLSelectElement>("g-sub"), sys = $<HTMLSelectElement>("g-sys"), place = $<HTMLSelectElement>("g-place");
  let places: { label: string; loc: Location; key: string }[] = [];
  const fillPlaces = () => {
    const w = u.byHex.get(sys.value);
    places = w ? placesIn(u, w, game!.date) : [];
    const atNow = w && w.at === game!.at ? placeKey(u, w, game!) : "";
    place.innerHTML = places.map((p, i) => `<option value="${i}" ${p.key === atNow ? "selected" : ""}>${esc(p.label)}</option>`).join("");
  };
  const fillSystems = () => {
    const ws = u.worlds.filter((w) => subsectorLetter(w.hex) === sub.value).sort((a, c) => a.at.localeCompare(c.at));
    sys.innerHTML = ws.map((w) => `<option value="${w.at}" ${w.at === game!.at ? "selected" : ""}>${w.at} ${esc(w.name)} · ${w.uwp}</option>`).join("");
    fillPlaces();
  };
  sub.addEventListener("change", fillSystems);
  sys.addEventListener("change", fillPlaces);
  fillSystems();
  $("g-move").addEventListener("click", () => {
    const p = places[Number(place.value)], w = u.byHex.get(sys.value);
    if (!p || !w) return;
    const { trip: _t, jump: _j, plot: _p, ...ship } = game!.ship;
    writeGame({ ...game!, at: w.at, ship: { ...ship, loc: p.loc } });
  });
  // Universe: a PlanetHex file, kept for both windows.
  const uniFile = $<HTMLInputElement>("g-unifile");
  $("g-loaduni").addEventListener("click", () => uniFile.click());
  void storedUniverse().then((s) => { $("g-defaultuni").hidden = !s; }).catch(() => {});
  uniFile.addEventListener("change", async () => {
    const f = uniFile.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      moveInto(fromText(text, f.name));
      await storeUniverse(f.name, text);
      location.reload();
    } catch (err) { alert(err instanceof Error ? err.message : String(err)); }
  });
  $("g-defaultuni").addEventListener("click", async () => {
    await clearStoredUniverse();
    location.reload();
  });
  // Funds.
  $<HTMLInputElement>("g-credits").addEventListener("change", (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    if (Number.isFinite(v)) writeGame({ ...game!, ship: { ...game!.ship, credits: Math.round(v) } });
  });
}

/** Put the ship somewhere in a new universe: the same hex if it has a world there, else its first class A port. */
function moveInto(nu: Universe): void {
  const g = game!;
  if (nu.byHex.has(g.at)) return;
  const w = nu.worlds.find((x) => x.profile.starport === "A") ?? nu.worlds[0];
  if (!w) throw new Error("That file has no worlds in it.");
  const { trip: _t, jump: _j, plot: _p, ...ship } = g.ship;
  const loc: Location = starportOf(w.uwp, w.seed).highport ? { mode: "docked", body: "highport" } : { mode: "orbit", body: "main" };
  writeGame({ ...g, at: w.at, ship: { ...ship, loc } });
}

function settingsPanel(): () => void {
  const s = readSettings();
  const radio = (key: keyof Settings, value: string | number, label: string, note = "") =>
    `<label class="opt"><input type="radio" name="${key}" value="${value}" ${String(s[key]) === String(value) ? "checked" : ""}> ${label}${note ? `<span class="m">${note}</span>` : ""}</label>`;
  const check = (key: keyof Settings, label: string, note: string) =>
    `<label class="opt"><input type="checkbox" name="${key}" ${s[key] ? "checked" : ""}> ${label}<span class="m">${note}</span></label>`;
  const b = body(`
    ${universe && game ? gameSettings() : ""}
    <h3>Bridge</h3>
    <fieldset><legend>Graphics quality</legend>
      ${radio("quality", "high", "High", "shadows, ambient occlusion, glow, anti-aliasing")}
      ${radio("quality", "medium", "Medium", "lighter shadows, no ambient occlusion")}
      ${radio("quality", "low", "Low", "no shadows or glow, lower resolution")}
    </fieldset>
    <fieldset><legend>Jump space</legend>
      ${JUMP_STYLES.map((name, i) => radio("jumpStyle", i, name)).join("")}
      ${radio("jumpStyle", -1, "A different one each jump")}
    </fieldset>
    <fieldset><legend>The terminal</legend>
      ${radio("terminal", "auto", "Automatic", "its own window on a second monitor, a pop-up over the bridge otherwise")}
      ${radio("terminal", "window", "Always its own window", "on the main monitor too, beside the bridge")}
      ${radio("terminal", "popup", "Always a pop-up over the bridge", "closes the terminal window")}
    </fieldset>
    <h3>Ship's business</h3>
    <fieldset>
      ${check("autoPaySalaries", "Pay salaries automatically", "when they fall due, if the account can cover them")}
      ${check("poolShipShares", "Pool ship shares", "the crew's mustering-out ship shares count towards the ship while they are aboard; they take them when they leave")}
      ${check("poolCredits", "Pool credits", "the crew's mustering-out cash buys them a part of the ship's account; they take that part, profit or loss, when they leave")}
    </fieldset>`);
  if (universe && game) wireGameSettings(b);
  b.addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    if (!input.name) return; // the Game section handles its own
    const key = input.name as keyof Settings;
    const now0 = readSettings();
    const value = input.type === "checkbox" ? input.checked : typeof now0[key] === "number" ? Number(input.value) : input.value;
    writeSettings({ ...now0, [key]: value } as Settings);
    // The pooled funds and auto-pay follow at once; the bridge picks up the rest from storage.
    poolFunds();
    showPay();
  });
  content.append(b, sidePanel("Settings", `
    <p>Changes take effect at once and are kept for next time.</p>
    <p class="note">Graphics quality can also be cycled with Q on the bridge. The terminal choice applies the next time a station is opened from the bridge.</p>`));
  return () => {};
}

const PANELS: Record<StationId, () => () => void> = { astrogation, piloting, comms, gunnery, engineering, office };

// ---- Wiring ---------------------------------------------------------------

window.addEventListener("keydown", (e) => {
  const s = STATIONS.find((x) => x.key === e.key);
  if (s) switchTo(s.id);
  if (e.key === "0") show("settings");
  if (e.key === "Escape" && embedded) parent.postMessage("close-terminal", "*");
});

if (embedded) {
  closeBtn.hidden = false;
  closeBtn.addEventListener("click", () => parent.postMessage("close-terminal", "*"));
}
window.traveller?.onStation((id) => show(id));

const initial = params.get("station") as Tab | null;
show(initial === "settings" || (initial && STATIONS.some((s) => s.id === initial)) ? initial : null);

const showWhere = () => {
  const w = hereOf(universe!, game!);
  where.textContent = `${w.name} ${w.at} · ${subsectorOfWorld(universe!, w)} · ${whenOf(game!)} · Cr${game!.ship.credits.toLocaleString()}`;
  showPay();
};

/** Bring the crew's pooled benefits into line with who is aboard and the settings. */
const poolFunds = () => {
  if (!game || !crew.length) return;
  const next = syncPooled(game, crew);
  if (next) { game = next; writeGame(next); }
};

/** Pay owed: paid at once with auto-pay on, else shown in the header with a Pay button. */
const showPay = () => {
  if (!crew.length) return;
  const pay = crew.reduce((s, m) => s + m.salary, 0);
  if (autoPay(game!, pay)) return; // the write comes back through onGame
  const p = payState(game!, pay);
  payBadge.hidden = !p.months;
  if (!p.months) return;
  const text = `PAY DUE ${owedText(p)}`;
  if (payBadge.dataset.text === `${text}${p.canPay}`) return;
  payBadge.dataset.text = `${text}${p.canPay}`;
  payBadge.innerHTML = `${text} <button type="button" ${p.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay</button>`;
  payBadge.querySelector("button")!.addEventListener("click", () => payCrew(game!, pay));
};

loadUniverse().then(async (u) => {
  universe = u;
  game = startState(u);
  showWhere();
  // The crew: rolled once by Char-Gen from the game's seed, then kept.
  crew = readCrew(game.ship.crewSeed) ?? [];
  if (!crew.length) {
    content.className = "standby";
    content.textContent = "Hiring the crew...";
    crew = await rollCrew(game.ship.crewSeed);
  } else if (!crewFits(crew)) {
    // Another ship design: keep whoever still has a post, hire for the rest.
    content.className = "standby";
    content.textContent = "Crewing the new ship...";
    crew = await fitCrew(crew, game.ship.crewSeed);
  }
  // Another ship design may hold less fuel or cargo.
  if (game.ship.fuel > SHIP.fuelCapacity || game.ship.cargo > SHIP.cargoCapacity) {
    game = { ...game, ship: { ...game.ship, fuel: Math.min(game.ship.fuel, SHIP.fuelCapacity), cargo: Math.min(game.ship.cargo, SHIP.cargoCapacity) } };
    writeGame(game);
  }
  poolFunds();
  show(current);
  showPay();
  // A pooling setting changed (from the settings page, when there is one): put in or pay back.
  window.addEventListener("storage", (e) => { if (e.key === SETTINGS_KEY) { poolFunds(); show(current); } });
  // While under way: the clock in the header, and the panel's countdown.
  watchTrips(() => game, () => { showWhere(); tickPanel?.(); });
  // A jump or refuel, from either window: redraw the station. A power slider
  // moving only changes the bridge's LEDs, so the panel is left alone while
  // it is being dragged.
  onGame((g) => {
    const before = game!;
    game = g;
    showWhere();
    const { power: _p, ...a } = before.ship, { power: _q, ...b } = g.ship;
    if (before.at !== g.at || before.date !== g.date || before.hour !== g.hour || JSON.stringify(a) !== JSON.stringify(b)) show(current);
  });
}).catch((err) => {
  content.className = "standby";
  content.textContent = `Could not read the universe: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
