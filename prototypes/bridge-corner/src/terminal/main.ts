import { STATIONS, station, type StationId } from "../shared/stations";
import { loadUniverse, parsecs, subsectorOfWorld, systemOfWorld, type Universe, type World } from "../shared/universe";
import { writeGame, onGame, later, whenOf, startState, SHIP, POWER_SYSTEMS, type GameState, type PowerSystem } from "../shared/game";
import { jumpPointOf } from "../shared/travel";
import { starportOf } from "../shared/starport";
import { mountStarMap } from "./starmap";
import { mountSystemView, bodiesOf, type Body } from "./systemview";
import { planetDetail } from "@planethex/gen/detail";
import { uwpBreakdown } from "@planethex/gen/describe";
import { worldSettings, periodDaysOf } from "@planethex/gen/system";
import { starsLabel } from "@planethex/gen/star";
import { AU_KM, kmLabel } from "@planethex/gen/jump";
import { hoursToStop, travelLabel } from "@planethex/gen/travel";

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

let unmount: (() => void) | null = null;
let current: StationId | null = null;

for (const s of STATIONS) {
  const b = document.createElement("button");
  b.type = "button";
  b.dataset.station = s.id;
  b.style.setProperty("--c", s.colour);
  b.innerHTML = `${s.label}<span class="key">${s.key}</span>`;
  b.addEventListener("click", () => switchTo(s.id));
  tabs.append(b);
}

/** The player changed station here: show it, and turn the bridge view to its console. */
function switchTo(id: StationId): void {
  show(id);
  if (embedded) parent.postMessage({ lookAt: id }, "*");
  else window.traveller?.stationShown(id);
}

function show(id: StationId | null): void {
  current = id;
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
  content.style.setProperty("--c", station(id).colour);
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

function hereOf(u: Universe, g: GameState): World {
  return u.byHex.get(g.at)!;
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ENTITIES[c]!);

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
  const inOrbit = game!.ship.place === "orbit";
  const canRefuel = inOrbit && refuel(here) !== "none" && game!.ship.fuel < SHIP.fuelCapacity;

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
        const enough = game!.ship.fuel >= need;
        plot = `
          <dl><dt>Distance</dt><dd>${d} pc</dd>
            <dt>Jumps</dt><dd>${legs.length}, about ${legs.length} week${legs.length > 1 ? "s" : ""}</dd>
            <dt>Next jump</dt><dd>J-${next.pc} to ${esc(next.to.name)}, ${need} t fuel</dd></dl>
          ${legs.length > 1 ? `<ol class="legs">${legs.map((l) => `<li>${esc(l.to.name)} <span class="m">J-${l.pc} · refuel: ${refuel(l.to)}</span></li>`).join("")}</ol>` : ""}
          ${!enough
            ? `<button type="button" class="act" disabled>Not enough fuel: need ${need} t</button>`
            : inOrbit
              ? `<button type="button" class="act" disabled>Inside the jump shadow</button>
                 <p class="note">Travel clear of the jump shadow first, at Piloting.</p>`
              : `<button type="button" class="act" id="jump">Jump to ${esc(next.to.name)}</button>`}
          <p class="note">A jump takes a week. In this prototype it happens at once and the date moves on.</p>`;
      }
    }
    const file = u.path.split(/[\\/]/).pop() ?? "";
    side.innerHTML = `
      <h2>Astrogation</h2>
      <h3>Current system</h3>${worldInfo(u, here)}
      <h3>Fuel</h3>
      <dl><dt>In tanks</dt><dd>${Math.round(game!.ship.fuel)} of ${SHIP.fuelCapacity} t</dd><dt>Refuel here</dt><dd>${refuel(here)}${inOrbit ? "" : " (from orbit)"}</dd></dl>
      ${canRefuel ? `<button type="button" class="act" id="refuel">Refuel to ${SHIP.fuelCapacity} t</button>` : ""}
      ${target ? `<h3>Destination</h3>${worldInfo(u, target)}` : ""}
      <h3>Course</h3>${plot}
      <p class="note">${esc(u.name)}, read from ${esc(file)}. No hex grid is drawn; jumps are still counted in hexes.</p>`;
    side.querySelector<HTMLButtonElement>("#jump")?.addEventListener("click", () => {
      const next = course![1]!;
      // A week in jump space; the ship comes out clear of the new system's shadows.
      const ship = { ...game!.ship, fuel: game!.ship.fuel - fuelPerJump(parsecs(here, next)), place: "jumpPoint" as const };
      writeGame({ ...later(game!, 7 * 24), at: next.at, ship });
    });
    side.querySelector<HTMLButtonElement>("#refuel")?.addEventListener("click", () => {
      // A day to take on fuel, at the port or skimming a gas giant.
      writeGame({ ...later(game!, 24), ship: { ...game!.ship, fuel: SHIP.fuelCapacity } });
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
  const main = bodies.find((b) => b.main) ?? bodies.find((b) => b.orbit.index === system.mainWorld.orbitIndex)!;
  const highport = bodies.find((b) => b.kind === "highport");
  const jp = jumpPointOf(system);
  const place = game!.ship.place;
  // Where the ship is now, AU: docked at the highport (or in orbit at the
  // world where there is none), or just clear of the world's shadow.
  const shipAt = place === "jumpPoint" ? { x: jp.x, y: jp.y } : highport ?? main;
  const kmFromShip = (b: Body) => Math.hypot(b.x - shipAt.x, b.y - shipAt.y) * AU_KM;
  const thrust = `${SHIP.thrust} G`;
  // Whose jump shadows the ship is in: only those have to be cleared.
  const bodyName = (orbit: number) => bodies.find((b) => b.orbit.index === orbit)?.name ?? "";
  const shadowNames = jp.inside.map((i) =>
    i.kind === "star" ? "the star's shadow" : `${esc(bodyName(i.orbit))}'s shadow`).join(", ") || "no shadow";

  const KIND: Record<string, string> = { world: "World", belt: "Asteroid belt", moon: "Moon", highport: "Orbital starport" };
  const bodyInfo = (b: Body): string => {
    const c = b.orbit.content;
    const dist = b === shipAt ? 0 : kmFromShip(b);
    const kind = b.kind === "giant" && c.kind === "giant" ? (c.large ? "Large gas giant" : "Small gas giant") : KIND[b.kind] ?? b.kind;
    const moons = bodies.filter((m) => m.parent === b && m.kind === "moon");
    return `
      <p class="world"><b>${esc(b.name)}</b>${b.uwp ? ` <span class="uwp">${b.uwp}</span>` : ""}</p>
      <dl>
        <dt>Type</dt><dd>${kind}${b.parent ? ` <span class="m">of ${esc(b.parent.name)}</span>` : ""}</dd>
        ${b.parent
          ? `<dt>Orbit</dt><dd>${kmLabel(b.orbitKm ?? 0)} from ${esc(b.parent.name)}</dd>`
          : `<dt>Orbit</dt><dd>${b.orbit.au.toFixed(2)} AU, year ${Math.round(periodDaysOf(system, b.orbit.au))} days</dd>`}
        ${b.diameterKm ? `<dt>Diameter</dt><dd>${kmLabel(b.diameterKm)}</dd>` : ""}
        <dt>From ship</dt><dd>${dist === 0 ? "here" : kmLabel(dist)}</dd>
        <dt>Travel</dt><dd>${dist === 0 ? "—" : `${travelLabel(hoursToStop(dist, SHIP.thrust))} at ${thrust}, arriving at rest`}</dd>
        ${moons.length ? `<dt>Moons</dt><dd>${moons.map((m) => esc(m.name)).join(", ")}</dd>` : ""}
        ${b.kind === "giant" ? `<dt>Fuel</dt><dd>can be skimmed</dd>` : ""}
      </dl>`;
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

  const travel = place === "orbit"
    ? `<dl><dt>Inside</dt><dd>${shadowNames}</dd><dt>Clear of it</dt><dd>${kmLabel(jp.km)} out, any direction</dd><dt>At ${thrust}</dt><dd>${travelLabel(jp.hoursOut)}, burning all the way</dd></dl>
       <button type="button" class="act" id="travel">Travel clear of the jump shadow</button>`
    : `<dl><dt>Back to orbit</dt><dd>${kmLabel(jp.km)}</dd><dt>At ${thrust}</dt><dd>${travelLabel(jp.hoursBack)}, arriving at rest</dd></dl>
       <p class="note">Clear of every jump shadow: Astrogation can jump from here.</p>
       <button type="button" class="act" id="travel">Return to ${highport ? esc(highport.name) : `orbit at ${esc(main.name)}`}</button>`;

  const render = (sel: Body | null) => {
    side.innerHTML = `
      <h2>Piloting</h2>
      <h3>System</h3>
      <p class="world"><b>${esc(names.system)}</b> <span class="uwp">${starsLabel(system.stars)}</span></p>
      <dl>
        <dt>Bodies</dt><dd>${system.orbits.filter((o) => o.content.kind !== "empty").length} in ${system.orbits.length} orbits</dd>
        <dt>Gas giants</dt><dd>${system.placed.gasGiants}, ${bodies.filter((m) => m.kind === "moon").length} moons</dd>
        <dt>Belts</dt><dd>${system.placed.belts}</dd>
        <dt>Ship</dt><dd>${place === "jumpPoint" ? "clear of the jump shadow" : highport ? `docked at ${esc(highport.name)}` : `in orbit at ${esc(main.name)}`}</dd>
        <dt>Thrust</dt><dd>${thrust} <span class="m">${esc(SHIP.type)} manoeuvre drive</span></dd>
      </dl>
      <h3>Starport</h3>${portInfo}
      <h3>${place === "orbit" ? "To jump" : "Clear to jump"}</h3>${travel}
      <h3>${sel ? "Selected" : "Select a body"}</h3>
      ${sel ? bodyInfo(sel) : `<p class="note">Click a world, gas giant, moon or the highport for its distance and travel time. Moons and the highport show once zoomed in.</p>`}
      <p class="note">System generated by PlanetHex from ${esc(here.name)}'s seed and published profile, as at ${whenOf(game!)}. Moon orbits and the highport are placed by the game.</p>`;
    side.querySelector<HTMLButtonElement>("#travel")?.addEventListener("click", () => {
      const g = game!;
      const hours = place === "orbit" ? jp.hoursOut : jp.hoursBack;
      writeGame({ ...later(g, hours), ship: { ...g.ship, place: place === "orbit" ? "jumpPoint" : "orbit" } });
    });
  };

  render(null);
  return mountSystemView(view, system, bodies, {
    mainOrbit: system.mainWorld.orbitIndex, clear: jp, place, onSelect: render,
  });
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
      <h3>Cargo hold</h3><dl><dt>Capacity</dt><dd>${SHIP.cargoCapacity} t</dd><dt>Loaded</dt><dd>${game!.ship.cargo} t</dd></dl>
      <h3>Channels</h3><p>Highport traffic control<br>Starport broker<br>X-boat mail office</p>
      <p class="note">Placeholder figures, not rolled.</p>`),
  );
  return () => {};
}

function gunnery(): () => void {
  content.className = "standby";
  content.textContent = "Weapons safe · combat comes later";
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
    <h3>Condition</h3><dl><dt>Undamaged</dt><dd>${Math.round(game!.ship.condition * 100)}%</dd></dl>
    <p>No damage reported.</p>
    <h3>Maintenance</h3><dl><dt>Last overhaul</dt><dd>9 months</dd><dt>Monthly</dt><dd>Cr 4,370</dd></dl>`));
  return () => {};
}

const PANELS: Record<StationId, () => () => void> = { astrogation, piloting, comms, gunnery, engineering };

// ---- Wiring ---------------------------------------------------------------

window.addEventListener("keydown", (e) => {
  const s = STATIONS.find((x) => x.key === e.key);
  if (s) switchTo(s.id);
  if (e.key === "Escape" && embedded) parent.postMessage("close-terminal", "*");
});

if (embedded) {
  closeBtn.hidden = false;
  closeBtn.addEventListener("click", () => parent.postMessage("close-terminal", "*"));
}
window.traveller?.onStation((id) => show(id));

const initial = params.get("station") as StationId | null;
show(initial && STATIONS.some((s) => s.id === initial) ? initial : null);

const showWhere = () => {
  const w = hereOf(universe!, game!);
  where.textContent = `${w.name} ${w.at} · ${subsectorOfWorld(universe!, w)} · ${whenOf(game!)}`;
};

loadUniverse().then((u) => {
  universe = u;
  game = startState(u);
  showWhere();
  show(current);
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
