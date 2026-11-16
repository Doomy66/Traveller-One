import { STATIONS, station, type StationId } from "../shared/stations";
import { hexDistance, hexLabel, makeSubsector, mountStarMap, type System } from "./starmap";

/**
 * The terminal: one station at a time. On a second monitor it is its own
 * window; with one monitor the bridge shows it in an overlay (embedded=1).
 */
const params = new URLSearchParams(location.search);
const embedded = params.get("embedded") === "1";
const tabs = document.getElementById("tabs")!;
const content = document.getElementById("content")!;
const closeBtn = document.getElementById("close") as HTMLButtonElement;

let unmount: (() => void) | null = null;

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
  unmount = PANELS[id]();
}

// ---- Astrogation ---------------------------------------------------------

const systems = makeSubsector();
const here = systems.reduce((best, s) => (Math.abs(s.col - 4.5) + Math.abs(s.row - 5.5) < Math.abs(best.col - 4.5) + Math.abs(best.row - 5.5) ? s : best));
const SHIP = { jump: 2, hullTons: 200, fuelTons: 41 };

function astrogation(): () => void {
  const view = document.createElement("section");
  view.className = "view";
  const side = document.createElement("aside");
  side.className = "side";
  content.append(view, side);

  const render = (target: System | null) => {
    const info = (s: System) => `
      <dl>
        <dt>Location</dt><dd>${hexLabel(s)}</dd>
        <dt>Profile</dt><dd>${s.uwp}</dd>
        <dt>Starport</dt><dd>${s.port}</dd>
        <dt>Gas giant</dt><dd>${s.gasGiant ? "yes" : "no"}</dd>
        <dt>Zone</dt><dd>${s.zone === "A" ? "Amber" : s.zone === "R" ? "Red" : "none"}</dd>
      </dl>`;
    let plot = `<p class="note">Click a system to plot a jump.</p>`;
    if (target) {
      const d = hexDistance(here, target);
      const jumps = Math.ceil(d / SHIP.jump);
      const fuel = Math.round(0.1 * SHIP.hullTons * Math.min(d, SHIP.jump));
      plot = d <= SHIP.jump
        ? `<dl><dt>Distance</dt><dd>${d} pc</dd><dt>Jump</dt><dd>J-${d}, about a week</dd><dt>Fuel</dt><dd>${fuel} t of ${SHIP.fuelTons} t</dd></dl>`
        : `<dl><dt>Distance</dt><dd>${d} pc</dd><dt>Route</dt><dd>${jumps} jumps, about ${jumps} weeks</dd></dl>
           <p class="note">Beyond Jump-${SHIP.jump}. Refuel on the way.</p>`;
    }
    side.innerHTML = `
      <h2>Astrogation</h2>
      <h3>Current system</h3>
      <p><b>${here.name}</b></p>${info(here)}
      ${target ? `<h3>Destination</h3><p><b>${target.name}</b></p>${info(target)}` : ""}
      <h3>Plot</h3>${plot}
      <p class="note">No hex grid is drawn. The systems still sit on the subsector's hexes, and jump range is counted in hexes.</p>`;
  };
  render(null);
  return mountStarMap(view, systems, here, { jump: SHIP.jump, hullTons: SHIP.hullTons, onSelect: (t) => render(t) });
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

function piloting(): () => void {
  const view = document.createElement("section");
  view.className = "view";
  const canvas = document.createElement("canvas");
  view.append(canvas);
  content.append(view, sidePanel("Piloting", `
    <dl><dt>Thrust</dt><dd>1 G</dd><dt>Heading</dt><dd>Highport</dd><dt>ETA</dt><dd>6 h 12 m</dd></dl>
    <h3>Sensors</h3><dl><dt>Contacts</dt><dd>3</dd><dt>Nearest</dt><dd>Customs cutter, 4,200 km</dd></dl>
    <p class="note">System view placeholder. In the game the orbits come from PlanetHex.</p>`));
  const ctx = canvas.getContext("2d")!;
  let raf = 0;
  const draw = (now: number) => {
    const r = view.getBoundingClientRect();
    const dpr = devicePixelRatio;
    if (canvas.width !== r.width * dpr) { canvas.width = r.width * dpr; canvas.height = r.height * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    const cx = r.width / 2, cy = r.height / 2, t = now / 1000;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 40);
    g.addColorStop(0, "#fff6d8"); g.addColorStop(1, "rgba(255,200,120,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 40, 0, 7); ctx.fill();
    [70, 120, 190, 270, 360].forEach((orbit, i) => {
      ctx.strokeStyle = "rgba(125,255,176,0.18)";
      ctx.beginPath(); ctx.arc(cx, cy, orbit, 0, 7); ctx.stroke();
      const a = t * (0.3 / (i + 1)) + i * 1.7;
      ctx.fillStyle = i === 2 ? "#7dffb0" : "#9fb4c8";
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * orbit, cy + Math.sin(a) * orbit, i === 3 ? 7 : 4, 0, 7); ctx.fill();
    });
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(raf);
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
      <h3>Cargo hold</h3><dl><dt>Capacity</dt><dd>61 t</dd><dt>Loaded</dt><dd>18 t</dd></dl>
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
  const sys = [["Power plant", 82], ["Manoeuvre drive", 35], ["Jump drive", 5], ["Sensors", 60], ["Life support", 90]] as const;
  const b = body(`<h3 style="margin-top:0">Power allocation</h3><div class="bars">${sys
    .map(([n, v], i) => `<label class="bar"><span>${n}</span><input type="range" min="0" max="100" value="${v}" data-i="${i}"><span class="v">${v}%</span></label>`)
    .join("")}</div>`);
  b.addEventListener("input", (e) => {
    const input = e.target as HTMLInputElement;
    input.parentElement!.querySelector(".v")!.textContent = `${input.value}%`;
  });
  content.append(b, sidePanel("Engineering", `
    <h3>Damage</h3><p>No damage reported.</p>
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
