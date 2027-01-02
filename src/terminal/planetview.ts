/**
 * Sensors' Planet tab: the world (or moon, or gas giant) the ship is at, in detail. A world's surface is drawn as a
 * flat map, by the same PlanetHex worker the bridge uses for the view outside (ui/world.worker.ts), with its cloud
 * cover over it; beside it, what PlanetHex makes of the world from its seed and profile: a description, its profile
 * digit by digit, and its physical details. The main world adds its starport, trade codes, bases and allegiance.
 */
import { placesAt, siteWhere, type Charted, type Site, type SiteJob } from "../shared/sitejobs";
import { INSTALLATION_MARK } from "../shared/installations";
import { RUIN_MARK } from "../shared/ruins";
import { JOB_MARK, ruinSvg, strikeMark } from "./ruinmark";
import { kmText } from "../shared/distance";
import { cap, esc, plural, possessive, signed } from "../shared/text";
import { SHIP } from "../shared/ship";
import { ehexDigit } from "../shared/skills";
import { planetDetail, compactNumber } from "@planethex/gen/detail";
import { describeUwp, uwpBreakdown } from "@planethex/gen/describe";
import { worldSettings, type StarSystem } from "@planethex/gen/system";
import { starsLabel } from "@planethex/gen/star";
import { ICO_EDGE_ANGLE, niceDistance } from "@planethex/ui/scale";
import { latticeRefPosition } from "@planethex/grid/coord";
import { NET_H, NET_W, netTriangle, onNet } from "../shared/icosanet";
import type { Planet } from "@planethex/planet";
import type { Place, PlateDone, PlateJob } from "../ui/world.worker";
import { type Body, centreOf, isStation, portOf } from "../shared/bodies";
import { bodyAt } from "../shared/travel";
import { starportOf } from "../shared/starport";
import { portFeature } from "../shared/ports";
import type { GameState } from "../shared/game";
import type { Universe, World } from "../shared/universe";
import { authorityText, watchText } from "../shared/law";
import { GOODS, banOf } from "../shared/trade/tables";
import { SCAN_DAYS, SCAN_RANGE_KM, SCAN_TARGET, lastScan } from "../shared/scan";
import { scannedClosely } from "../shared/corsair";
import { groundText, searchText, TARGET_NAME, type LandingMark, type SpotTerrain } from "../shared/landing";
import { portFuelOf } from "../shared/route";


const NET = Array.from({ length: 20 }, (_, f) => netTriangle(f));

/** The body the ship is at: what it is docked, landed, in orbit or holding near (the highport's world for the highport). */
export function planetHere(g: GameState, bodies: readonly Body[]): Body {
  const at = bodyAt(g.ship.loc, bodies);
  return centreOf(at);
}

/** The body the Planet tab shows: one picked there or on Piloting's map (by key), else the one the ship is bound for, else the one she is at. */
export function planetShown(g: GameState, bodies: readonly Body[], pick: string | null): Body {
  return (pick ? bodies.find((b) => b.key === pick && !isStation(b)) : undefined) ?? (g.ship.trip ? centreOf(bodyAt(g.ship.trip.to, bodies)) : planetHere(g, bodies));
}

/** The page for the body: its name and its map, the whole width (filled by drawPlanetMap); what is known of it is on the right. */
export function planetHtml(u: Universe, here: World, g: GameState, system: StarSystem, bodies: readonly Body[], pick: string | null = null): string {
  void u; void system;
  if (g.ship.jump) return `<p class="note">In Jump Space: no world to see.</p>`;
  const b = planetShown(g, bodies, pick);
  if (b.kind === "giant") return `<div class="planet"><h3 class="top">${esc(b.name)}</h3><p class="note">A gas giant has no surface to map.</p></div>`;
  if (b.kind === "belt" && (!b.uwp || !b.seed)) return `<div class="planet"><h3 class="top">${esc(b.name)}</h3><p class="note">A belt of rocks and ice ${b.orbit.au.toFixed(2)} AU from its star: no surface to map. At the belt, its sites are on the Belt tab.</p></div>`;
  if (!b.uwp || !b.seed) return `<div class="planet"><h3 class="top">${esc(b.name)}</h3><p class="note">Nothing more is known of it.</p></div>`;
  const zone = b.main && here.zone === "A" ? "Amber zone" : b.main && here.zone === "R" ? "Red zone" : "";
  return `<div class="planet">
    <h3 class="top">${esc(b.name)} <span class="uwp">${esc(b.uwp)}</span>${zone ? ` <span class="zone ${here.zone}">${zone}</span>` : ""}</h3>
    <div class="planet-map" data-seed="${esc(b.seed)}"><p class="note">Drawing the surface…</p></div>
    <p class="m map-help"><label>Zoom <input type="range" class="map-zoom" min="0" max="7" step="1" value="0"> <output class="map-zoom-at">×1</output></label>
      <span>Wheel to zoom, drag to move, double-click to see it all${b.kind === "belt" ? "" : ", click to mark a landing site"}.</span></p>
  </div>`;
}

/** What is known of the body: PlanetHex's description, its profile digit by digit, its physical details, and a main world's place in the stars. */
function aboutHtml(u: Universe, here: World, system: StarSystem, bodies: readonly Body[], b: Body): string {
  if (b.kind === "giant") {
    const moons = bodies.filter((m) => m.kind === "moon" && m.parent === b).length;
    return `<p>A gas giant, ${kmText(b.diameterKm)} across, ${b.orbit.au.toFixed(2)} AU from its star, with ${plural(moons, "moon")}.</p>`;
  }
  if (!b.uwp || !b.seed) return "";
  const detail = planetDetail(b.seed, b.uwp, worldSettings(system, b.orbit.index));
  const said = describeUwp(b.uwp, detail);
  const rows = uwpBreakdown(b.uwp, detail) ?? [];
  return `${said ? `<p class="planet-said">${esc(said)}</p>` : ""}
    <h3>Profile</h3><dl>${rows.map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.digit)} <span class="m">${esc(r.meaning)}</span></dd>`).join("")}</dl>
    <h3>Physical</h3><dl>${detail.rows.map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.text)}</dd>`).join("")}
      <dt>Orbit</dt><dd>${b.kind === "moon" && b.parent ? `round ${esc(b.parent.name)}, ${kmText(b.orbitKm ?? 0)} out` : `${b.orbit.au.toFixed(2)} AU from its star`}</dd></dl>
    ${b.main ? `<h3>In the stars</h3><dl>
      <dt>Trade</dt><dd>${here.trade.map((t) => esc(t.label)).join(", ") || "none"}</dd>
      ${here.bases ? `<dt>Bases</dt><dd>${esc(here.bases)}</dd>` : ""}
      <dt>Allegiance</dt><dd>${esc(here.holder ?? u.allegianceNames.get(here.allegiance) ?? here.allegiance)}</dd>
      <dt>Stars</dt><dd>${starsLabel(here.stars)}</dd>
      <dt>Gas giants</dt><dd>${here.pbg.gasGiants}</dd></dl>` : ""}`;
}

let jobs = 0;
const waiting = new Map<number, (d: PlateDone) => void>();
/**
 * Surface workers, one for each of the processor's cores bar one (four at most): a map's tiles are drawn several at a
 * time. Each keeps the world it last drew, so a world's tiles go on going to the workers that have it.
 */
const POOL = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
interface Slot { w: Worker; busy: boolean; job?: number }
const workers: Slot[] = [];
/**
 * The map on the page now, told when a worker comes free: a map drawn afresh while the last one's tiles still had
 * every worker busy found none idle, and nothing asked again once they were done ("Drawing…" for good).
 */
let workerFree: (() => void) | null = null;
function idleWorker(): Slot | null {
  while (workers.length < POOL) {
    const w = new Worker(new URL("../ui/world.worker.ts", import.meta.url), { type: "module" });
    const slot: Slot = { w, busy: false };
    const done = (d: PlateDone) => { slot.busy = false; waiting.get(d.id)?.(d); waiting.delete(d.id); workerFree?.(); };
    w.onmessage = (e: MessageEvent<PlateDone>) => done(e.data);
    w.onerror = (e) => { if (slot.busy && slot.job !== undefined) done({ id: slot.job, error: e.message || "the worker stopped" }); };
    workers.push(slot);
  }
  return workers.find((x) => !x.busy) ?? null;
}
/** A job given to a worker that is free: what comes of it, or the error it stopped with. */
function give(slot: Slot, job: PlateJob): Promise<PlateDone> {
  slot.busy = true; slot.job = job.id;
  return new Promise((done) => { waiting.set(job.id, done); slot.w.postMessage(job); });
}

/** A view of the net: net units at the picture's top left corner, and pixels to a net unit (a face edge). */
interface NetView { x: number; y: number; px: number }
/** The zoom levels, times the fitted view: PlanetHex's round figures, 1, 2 and 5 times a power of ten. */
const ZOOMS = [1, 2, 5, 10, 20, 50, 100, 200] as const;
/** Each world's view, by seed, kept for the session: its zoom level and the net point at the middle of the picture. */
const views = new Map<string, { level: number; cx: number; cy: number }>();
/** A tile of the map, pixels square: each zoom level is drawn in these and they are kept, so moving about and coming back costs nothing. */
const TILE = 256;
const tiles = new Map<string, HTMLCanvasElement>();
/** Where each world's starport falls on the net, net units (from the first tile drawn of it). */
const ports = new Map<string, [number, number][]>();
/** Each world's settlements (the surface worker's, from the first tile drawn of it), biggest first. */
const places = new Map<string, Place[]>();
/** The worlds whose detailed scan holds (scan.ts): their settlements are shown. Set by the station (showScans). */
let scanned = new Set<string>();
/** Paints the map on show, again (a scan has come in or gone stale). */
let repaint: (() => void) | null = null;
/** Moves the map on show to a point of the net (goTo), zoomed in to at least ×5, and rings it for a moment. */
let panTo: ((x: number, y: number) => void) | null = null;

/** A place in the side panel's list of what the scan found (data-at, net units "x,y"): clicked, the map goes to it. */
const atAttr = (at: readonly (readonly [number, number])[] | undefined) => (at?.[0] ? ` class="goto" data-at="${at[0][0].toFixed(5)},${at[0][1].toFixed(5)}" title="Show on the map"` : "");
document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-at]");
  if (!el || !panTo) return;
  const [x, y] = el.dataset.at!.split(",").map(Number);
  if (Number.isFinite(x) && Number.isFinite(y)) panTo(x!, y!);
});

/** The worlds whose scan holds now: the map shows their settlements, repainted if that has changed. */
export function showScans(seeds: readonly string[]): void {
  const next = new Set(seeds);
  if (next.size === scanned.size && [...next].every((s) => scanned.has(s))) return;
  scanned = next;
  repaint?.();
}

/**
 * The ground at a point of a body's map (net units), read by a surface worker (world.worker.ts probe): for marking a
 * landing site. Null off the net, or where there is no ground.
 */
export async function probeSpot(b: Body, system: StarSystem, x: number, y: number): Promise<SpotTerrain | null> {
  if (!b.seed || !b.uwp) return null;
  let slot = idleWorker();
  while (!slot) { await new Promise((r) => setTimeout(r, 50)); slot = idleWorker(); }
  const job: PlateJob = { id: ++jobs, seed: b.seed, uwp: b.uwp, name: b.name, settings: worldSettings(system, (b.kind === "moon" && b.parent ? b.parent : b).orbit.index), width: 0, clouds: 0, probe: [x, y] };
  const done = await give(slot, job);
  return done.terrain ?? null;
}

/** Where a hidden corsair base is on each world that has one (the worker's, shared/corsair.ts), by seed: net units. */
const bases = new Map<string, [number, number][]>();
export const baseOf = (seed: string): [number, number][] | null => bases.get(seed) ?? null;
/** The worlds whose hidden corsair base the ship has found: the map shows it. Set by the station (showFoundBases). */
let foundBases = new Set<string>();
export function showFoundBases(seeds: readonly string[]): void {
  const next = new Set(seeds);
  if (next.size === foundBases.size && [...next].every((s) => foundBases.has(s))) return;
  foundBases = next;
  repaint?.();
}

/** A world's settlements, once its first tile has been drawn: null until then. */
export const placesOf = (seed: string): Place[] | null => places.get(seed) ?? null;

/** How long the first drawing of a map takes to resolve once it is ready (terminal.css map-resolve, map-sweep). */
const REVEAL_MS = 750;

/**
 * The world as PlanetHex maps it (ui/map.ts): the icosahedron's twenty faces unfolded into the zigzag net, every pixel
 * of ground drawn rather than hexes. It fits the panel, at the panel's own pixels. The zoom goes in PlanetHex's round
 * steps (1, 2, 5, 10, 20, 50, 100, 200 times): the wheel steps it about the pointer, the slider about the middle, a drag
 * moves the map and a double-click fits it again. Each level is drawn afresh at the detail its pixels can show, never by
 * stretching a picture, in tiles the surface worker draws one at a time, nearest the middle first, and that are kept.
 */
export function drawPlanetMap(root: HTMLElement, g: GameState, system: StarSystem, bodies: readonly Body[], pick: string | null = null, notes: readonly Note[] = [],
  landing: { mark?: { x: number; y: number } | null; onPick?: (x: number, y: number, base?: boolean, near?: string) => void; base?: boolean;
    /** Ruins found on it, and jobs on foot out in its wilds (sitejobs.ts placesOut). */
    places?: readonly Site[];
    /** The installations on the ground there, and where on the map. */
    charted?: readonly ChartedSpot[];
    /** Landed on this body (the user's, 28 November 2026): where, or "port" for its starport, where the map finds that. */
    ship?: { x: number; y: number } | "port" | null } = {}): void {
  const box = root.querySelector<HTMLElement>(".planet-map");
  if (!box || g.ship.jump) return;
  const b = planetShown(g, bodies, pick);
  if (!b.seed || !b.uwp || box.dataset.seed !== b.seed) return;
  const seed = b.seed, settings = worldSettings(system, b.orbit.index), label = `Starport ${portOf(b) ?? ""}`.trim();
  const canvas = document.createElement("canvas"), busy = document.createElement("p");
  busy.className = "map-busy";
  busy.textContent = "Drawing…";
  // A world's first drawing (the user's, 6 December 2026): no tiles shown as they come in, but "Processing" until the
  // whole first view is ready, then the map resolves in a sweep across it. A view already drawn shows at once; tiles
  // for a zoom or a move afterwards come in as before, under "Drawing…".
  const proc = document.createElement("div");
  proc.className = "map-processing";
  proc.hidden = true;
  proc.innerHTML = `<div class="proc-ring"></div><div class="proc-text">Processing</div><div class="proc-bar"><span></span></div>`;
  let revealed = false, waited = false;
  const reveal = () => {
    canvas.classList.remove("map-wait");
    canvas.classList.add("map-reveal");
    const sweep = document.createElement("div");
    sweep.className = "map-sweep";
    box.append(sweep);
    proc.classList.add("done");
    setTimeout(() => { canvas.classList.remove("map-reveal"); sweep.remove(); proc.remove(); }, REVEAL_MS + 150);
  };
  box.replaceChildren(canvas, busy, proc);
  const dpr = () => window.devicePixelRatio || 1;
  let w = 0, h = 0, fitPx = 1;
  /** Tiles asked for and not yet back. */
  const pending = new Set<string>();
  const slider = root.querySelector<HTMLInputElement>(".map-zoom"), zoomAt = root.querySelector<HTMLOutputElement>(".map-zoom-at");
  if (slider) { slider.min = "0"; slider.max = String(ZOOMS.length - 1); slider.step = "1"; }

  const state = () => views.get(seed) ?? { level: 0, cx: NET_W / 2, cy: NET_H / 2 };
  /** The view now: its pixels to a net unit, and its top left corner on a whole pixel (so tiles meet exactly). */
  const viewNow = (): NetView => {
    const s0 = state(), px = fitPx * ZOOMS[s0.level]!;
    return { x: Math.round(s0.cx * px - w / 2) / px, y: Math.round(s0.cy * px - h / 2) / px, px };
  };
  /** The middle kept on the net: the picture never runs off it further than the fitted view does. */
  const held = (level: number, cx: number, cy: number) => {
    const px = fitPx * ZOOMS[level]!, hw = w / 2 / px, hh = h / 2 / px;
    return {
      level,
      cx: hw * 2 >= NET_W ? NET_W / 2 : Math.max(hw, Math.min(NET_W - hw, cx)),
      cy: hh * 2 >= NET_H ? NET_H / 2 : Math.max(hh, Math.min(NET_H - hh, cy)),
    };
  };
  const showZoom = () => {
    const z = ZOOMS[state().level]!;
    if (zoomAt) zoomAt.textContent = `×${z}`;
    if (slider) slider.value = String(state().level);
  };
  const keyOf = (px: number, tx: number, ty: number) => `${seed}|${px.toFixed(4)}|${tx}|${ty}`;

  /** The tiles the view needs, on the net: the ones still to draw, nearest the middle first. */
  const needed = (v: NetView) => {
    const x0 = Math.round(v.x * v.px), y0 = Math.round(v.y * v.px), all: { tx: number; ty: number; d: number }[] = [];
    const maxX = NET_W * v.px, maxY = NET_H * v.px;
    for (let ty = Math.floor(Math.max(0, y0) / TILE); ty * TILE < Math.min(maxY, y0 + h); ty++) {
      for (let tx = Math.floor(Math.max(0, x0) / TILE); tx * TILE < Math.min(maxX, x0 + w); tx++) {
        all.push({ tx, ty, d: Math.hypot((tx + 0.5) * TILE - (x0 + w / 2), (ty + 0.5) * TILE - (y0 + h / 2)) });
      }
    }
    return { x0, y0, all: all.sort((a, z) => a.d - z.d) };
  };

  /** The picture from the tiles drawn so far, with the faces' edges, the starport and the scale over them. */
  const paint = () => {
    if (!box.isConnected || !w || !h) return;
    const v = viewNow(), { x0, y0, all } = needed(v);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);
    let missing = 0;
    for (const t of all) {
      const tile = tiles.get(keyOf(v.px, t.tx, t.ty));
      if (tile) ctx.drawImage(tile, t.tx * TILE - x0, t.ty * TILE - y0); else missing++;
    }
    if (!revealed) {
      if (missing && !waited) { waited = true; canvas.classList.add("map-wait"); proc.hidden = false; }
      const bar = proc.querySelector<HTMLElement>(".proc-bar span");
      if (missing && bar && all.length) bar.style.width = `${Math.round((100 * (all.length - missing)) / all.length)}%`;
      if (!missing) { revealed = true; if (waited) reveal(); }
    }
    busy.hidden = missing === 0 || !revealed;
    const to = (x: number, y: number): [number, number] => [(x - v.x) * v.px, (y - v.y) * v.px];
    /** Words on the map, edged in black so they read over any ground. */
    const outlined = (text: string, x: number, y: number) => { ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.strokeText(text, x, y); ctx.fillText(text, x, y); };
    // The faces' edges, faint, as PlanetHex draws them over its map.
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = Math.max(1, dpr());
    for (const tri of NET) { ctx.beginPath(); for (const [x, y] of tri) ctx.lineTo(...to(x, y)); ctx.closePath(); ctx.stroke(); }
    // The scale: a bar about a fifth of the picture wide, in a round number of km (PlanetHex's). A face edge is the arc
    // between two corners of the icosahedron, its angle times the world's radius; true along the faces' middles, the
    // net stretching a little towards their corners.
    const kmPerPx = (ICO_EDGE_ANGLE * (b.diameterKm / 2)) / v.px;
    if (kmPerPx > 0 && Number.isFinite(kmPerPx)) {
      const km = niceDistance(w * 0.2 * kmPerPx), len = km / kmPerPx, bx = 14 * dpr(), by = h - 14 * dpr(), t = 6 * dpr();
      const text = km >= 1 ? `${km.toLocaleString("en-GB")} km` : `${Math.round(km * 1000)} m`;
      ctx.lineCap = "square";
      for (const [colour, width] of [["rgba(0,0,0,0.75)", 4 * dpr()], ["#e8f0f8", 1.6 * dpr()]] as const) {
        ctx.strokeStyle = colour; ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(bx, by - t); ctx.lineTo(bx, by); ctx.lineTo(bx + len, by); ctx.lineTo(bx + len, by - t); ctx.stroke();
      }
      ctx.font = `600 ${Math.round(12 * dpr())}px Segoe UI, sans-serif`;
      ctx.fillStyle = "#e8f0f8";
      outlined(text, bx, by - t - 4 * dpr());
    }
    // Its settlements, once a detailed scan has found them: a square and a name each (the starport has its own ring).
    if (scanned.has(seed)) {
      const s = 3.5 * dpr();
      ctx.font = `${Math.round(11 * dpr())}px Segoe UI, sans-serif`;
      for (const p of places.get(seed) ?? []) {
        if (p.port) continue;
        for (const [nx, ny] of p.at) {
          const [x, y] = to(nx, ny);
          if (x < -50 || y < -20 || x > w + 50 || y > h + 20) continue;
          ctx.fillStyle = "#000"; ctx.fillRect(x - s - 1, y - s - 1, 2 * s + 2, 2 * s + 2);
          ctx.fillStyle = POI_COLOUR.city; ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
          outlined(p.name, x + s * 2, y + s);
        }
      }
    }
    // The notes somebody put on it in PlanetHex, once scanned: a dot and a name each, in PlanetHex's colour for them.
    if (scanned.has(seed)) {
      const s = 4 * dpr();
      ctx.font = `${Math.round(11 * dpr())}px Segoe UI, sans-serif`;
      for (const n of notes) {
        for (const [nx, ny] of n.at) {
          const [x, y] = to(nx, ny);
          if (x < -50 || y < -20 || x > w + 50 || y > h + 20) continue;
          ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2);
          ctx.fillStyle = POI_COLOUR.comment; ctx.fill();
          ctx.lineWidth = 1.5 * dpr(); ctx.strokeStyle = "#000"; ctx.stroke();
          outlined(n.name, x + s * 2, y + s * 0.8);
        }
      }
    }
    // The starport: a ring and its name, wherever it falls on the net.
    const r = 7 * dpr();
    for (const [nx, ny] of ports.get(seed) ?? []) {
      const [x, y] = to(nx, ny);
      ctx.lineWidth = 2 * dpr();
      ctx.strokeStyle = "#000"; ctx.beginPath(); ctx.arc(x, y, r + 1.5, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = POI_COLOUR.starport; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = POI_COLOUR.starport; ctx.beginPath(); ctx.arc(x, y, r / 3, 0, Math.PI * 2); ctx.fill();
      ctx.font = `600 ${Math.round(12 * dpr())}px Segoe UI, sans-serif`;
      outlined(label, x + r * 1.6, y + r * 0.6);
    }
    // A hidden corsair base, once a scan has found it (corsair.ts): a diamond and its name.
    if (foundBases.has(seed)) {
      const s = 7 * dpr();
      ctx.font = `600 ${Math.round(12 * dpr())}px Segoe UI, sans-serif`;
      for (const [nx, ny] of bases.get(seed) ?? []) {
        const [x, y] = to(nx, ny);
        ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s, y); ctx.lineTo(x, y + s); ctx.lineTo(x - s, y); ctx.closePath();
        ctx.fillStyle = BASE_COLOUR; ctx.fill(); ctx.lineWidth = 2 * dpr(); ctx.strokeStyle = "#000"; ctx.stroke();
        ctx.fillStyle = BASE_COLOUR;
        outlined("Corsair base", x + s * 1.6, y + s * 0.5);
      }
    }
    // Ruins, and the places of jobs on foot out in the wilds: their mark and name.
    const marks = [...(landing.charted ?? []).map((c) => ({ x: c.x, y: c.y, name: c.it.name, spent: false, glyph: INSTALLATION_MARK[c.it.kind].glyph, ink: INSTALLATION_MARK[c.it.kind].ink })),
      ...(landing.places ?? []).flatMap(({ site }) => (site.x === undefined || site.y === undefined ? [] : [{ x: site.x, y: site.y, name: site.name, spent: site.place === "ruins" && !!site.got, ...placeMark(site) }]))];
    for (const m of marks) {
      const [x, y] = to(m.x, m.y);
      ctx.fillStyle = m.ink;
      ctx.font = `700 ${Math.round(20 * dpr())}px Segoe UI, sans-serif`;
      const left = x - ctx.measureText(m.glyph).width / 2;
      outlined(m.glyph, left, y + 7 * dpr());
      if (m.spent) strikeMark(ctx, left, y + 7 * dpr(), true);
      ctx.font = `600 ${Math.round(12 * dpr())}px Segoe UI, sans-serif`;
      // Below the landing site's own name, when that is marked on it.
      // To the left of it where it would run off the edge.
      const long = ctx.measureText(cap(m.name)).width, off = 17 * dpr();
      outlined(cap(m.name), x + off + long > w ? x - off - long : x + off, y + (landing.mark?.x === m.x && landing.mark?.y === m.y ? 11 : 4) * dpr());
    }
    // The landing site marked for the pilot (landing.ts): a ring with cross hairs and its name.
    if (landing.mark) {
      const [x, y] = to(landing.mark.x, landing.mark.y), r = 9 * dpr();
      ctx.lineCap = "butt";
      for (const [colour, width] of [["rgba(0,0,0,0.85)", 4.5 * dpr()], [MARK_COLOUR, 2 * dpr()]] as const) {
        ctx.strokeStyle = colour; ctx.lineWidth = width;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(x + dx! * r * 0.45, y + dy! * r * 0.45); ctx.lineTo(x + dx! * r * 1.6, y + dy! * r * 1.6); }
        ctx.stroke();
      }
      ctx.font = `600 ${Math.round(12 * dpr())}px Segoe UI, sans-serif`;
      ctx.fillStyle = MARK_COLOUR;
      outlined("Landing site", x + r * 1.9, y - r * 0.6);
    }
    // The ship, landed here: an arrowhead and her name, at the spot she came down on or at the starport.
    const shipAt = landing.ship === "port" ? ports.get(seed)?.[0] : landing.ship ? [landing.ship.x, landing.ship.y] as const : undefined;
    if (shipAt) {
      const [x, y] = to(shipAt[0], shipAt[1]), s = 8 * dpr();
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * 0.75, y + s * 0.7); ctx.lineTo(x, y + s * 0.3); ctx.lineTo(x - s * 0.75, y + s * 0.7); ctx.closePath();
      ctx.fillStyle = SHIP_COLOUR; ctx.fill(); ctx.lineWidth = 2 * dpr(); ctx.strokeStyle = "#000"; ctx.stroke();
      ctx.font = `600 ${Math.round(12 * dpr())}px Segoe UI, sans-serif`;
      ctx.fillStyle = SHIP_COLOUR;
      const name = SHIP.name;
      outlined(name, x - s * 1.4 - ctx.measureText(name).width, y + s * 0.5);
    }
    // A place just picked from the list (panTo): a ring round it that fades.
    const left = flash ? flash.until - performance.now() : 0;
    if (flash && left > 0) {
      const [x, y] = to(flash.x, flash.y), k = left / FLASH_MS;
      ctx.lineWidth = 2.5 * dpr(); ctx.strokeStyle = `rgba(255,255,255,${(0.9 * k).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, (10 + 22 * (1 - k)) * dpr(), 0, Math.PI * 2); ctx.stroke();
      requestAnimationFrame(paint);
    } else flash = null;
    if (missing) drawNext();
  };

  /**
   * Hand the missing tiles the view needs to the idle workers, nearest the middle first: as many at once as there are
   * workers, and no more, so a view moved meanwhile is served next. Each painted as it comes back.
   */
  const drawNext = () => {
    if (!box.isConnected) return;
    const v = viewNow();
    for (const next of needed(v).all) {
      const key = keyOf(v.px, next.tx, next.ty);
      if (tiles.has(key) || pending.has(key)) continue;
      const slot = idleWorker();
      if (!slot) return;
      pending.add(key);
      drawTile(slot, key, next.tx, next.ty, v);
    }
  };
  const drawTile = (slot: Slot, key: string, tx: number, ty: number, v: NetView) => {
    const tv: NetView = { x: (tx * TILE) / v.px, y: (ty * TILE) / v.px, px: v.px };
    // The clouds thin as the map is zoomed in, gone by eight times, so a close view shows the ground.
    const cloudOpacity = Math.max(0, 1 - Math.log2(ZOOMS[state().level]!) / 3);
    // The first tile of a world also finds its starport and settlements.
    const first = !ports.has(seed);
    const job: PlateJob = { id: ++jobs, seed, uwp: b.uwp!, name: b.name, settings, width: TILE, height: TILE, view: tv, clouds: 0, net: true,
      mark: first && !!portOf(b), places: first, cloudOpacity, ...(landing.base && !bases.has(seed) ? { base: true } : {}) };
    if (first) ports.set(seed, []);
    void give(slot, job).then((d) => {
      pending.delete(key);
      // The next tile asks for the starport and settlements again.
      if ((d.error || !d.colour) && first) ports.delete(seed);
      if (d.error || !d.colour) { box.innerHTML = `<p class="note">The surface couldn't be drawn: ${esc(d.error ?? "nothing came back")}.</p>`; return; }
      const tile = document.createElement("canvas");
      tile.width = TILE; tile.height = TILE;
      tile.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(d.colour), TILE, TILE), 0, 0);
      // Kept, the oldest let go past a few hundred.
      tiles.set(key, tile);
      if (tiles.size > 600) tiles.delete(tiles.keys().next().value!);
      if (job.mark) ports.set(seed, (d.marks ?? []).map(([x, y]) => [tv.x + x / tv.px, tv.y + y / tv.px]));
      if (job.places) places.set(seed, d.places ?? []);
      if (job.base && d.base) bases.set(seed, d.base);
      paint();
      drawNext();
    });
  };

  /** The picture as big as the panel, in device pixels; the fitted zoom worked out again. */
  const size = () => {
    const nw = Math.round(box.clientWidth * dpr()), nh = Math.round(box.clientHeight * dpr());
    // Hidden (another Sensors tab), the box is 0 by 0: nothing to fit, and held() would keep 0/0 as the view's middle,
    // which left the map empty for the rest of the session.
    if (!nw || !nh || (nw === w && nh === h)) return false;
    w = nw; h = nh; fitPx = Math.min(w / NET_W, h / NET_H);
    const s0 = views.get(seed);
    if (s0) views.set(seed, held(s0.level, s0.cx, s0.cy));
    return true;
  };
  /** Zoom to a level, keeping the net point at picture pixel (sx, sy) where it is. */
  let flash: { x: number; y: number; until: number } | null = null;
  const FLASH_MS = 1600;
  const zoomTo = (level: number, sx: number, sy: number) => {
    level = Math.max(0, Math.min(ZOOMS.length - 1, level));
    const s0 = state();
    if (level === s0.level) return;
    const v = viewNow(), nx = v.x + sx / v.px, ny = v.y + sy / v.px, px = fitPx * ZOOMS[level]!;
    views.set(seed, held(level, nx - sx / px + w / 2 / px, ny - sy / px + h / 2 / px));
    showZoom();
    paint();
  };

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    zoomTo(state().level + (e.deltaY < 0 ? 1 : -1), (e.clientX - rect.left) * dpr(), (e.clientY - rect.top) * dpr());
  }, { passive: false });
  slider?.addEventListener("input", () => zoomTo(Number(slider.value), w / 2, h / 2));
  let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
  let pickWait: ReturnType<typeof setTimeout> | undefined;
  canvas.addEventListener("pointerdown", (e) => { const s0 = state(); drag = { x: e.clientX, y: e.clientY, cx: s0.cx, cy: s0.cy, moved: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true;
    const px = viewNow().px, s0 = state();
    views.set(seed, held(s0.level, drag.cx - ((e.clientX - drag.x) * dpr()) / px, drag.cy - ((e.clientY - drag.y) * dpr()) / px));
    paint();
  });
  canvas.addEventListener("pointerup", (e) => {
    // A click, not a drag: the point of the net under it, to mark a landing site there.
    // Held a moment, so a double-click (fit the map) doesn't mark one too.
    if (drag && !drag.moved && e.button === 0 && landing.onPick) {
      const rect = canvas.getBoundingClientRect(), v = viewNow();
      const nx = v.x + ((e.clientX - rect.left) * dpr()) / v.px, ny = v.y + ((e.clientY - rect.top) * dpr()) / v.px;
      const pick = landing.onPick;
      // The first of two clicks doesn't mark one either (a pointerup's own count of clicks is always 0).
      clearTimeout(pickWait);
      // On a found corsair base's diamond (within a dozen pixels): its landing field, not the ground beside it.
      const pad = foundBases.has(seed) ? (baseOf(seed) ?? []).find(([bx, by]) => Math.hypot(bx - nx, by - ny) * v.px / dpr() <= 12) : undefined;
      if (pad) pickWait = setTimeout(() => pick(pad[0], pad[1], true), 280);
      // And so on ruins or a job's place: the ground the ship sets down on for it.
      const out = pad ? undefined : [...(landing.places ?? []).map((q) => q.site), ...(landing.charted ?? []).map((c) => ({ x: c.x, y: c.y, name: c.it.name }))].find((s) => s.x !== undefined && s.y !== undefined && Math.hypot(s.x - nx, s.y - ny) * v.px / dpr() <= 12);
      if (out) pickWait = setTimeout(() => pick(out.x!, out.y!, false, out.name), 280);
      else if (!pad && nx >= 0 && ny >= 0 && nx <= NET_W && ny <= NET_H) pickWait = setTimeout(() => pick(nx, ny), 280);
    }
    drag = null;
  });
  canvas.addEventListener("dblclick", () => { clearTimeout(pickWait); views.delete(seed); showZoom(); paint(); });
  // The panel resized (the window, the side column): fitted and drawn again.
  const watch = new ResizeObserver(() => { if (!box.isConnected) { watch.disconnect(); return; } if (size()) paint(); });
  watch.observe(box);
  size();
  showZoom();
  repaint = paint;
  workerFree = drawNext;
  panTo = (x, y) => {
    if (!box.isConnected) return;
    views.set(seed, held(Math.max(state().level, 2), x, y));
    flash = { x, y, until: performance.now() + FLASH_MS };
    showZoom();
    paint();
  };
  paint();
}

/** Where the station stands on a world's detailed scan: its last, one under way, how far off it is, and who would make it. */
export interface ScanView { /** The world's notes from PlanetHex (notesOf). */ notes: readonly Note[]; last: ReturnType<typeof lastScan>; busy: boolean; km: number; op: string; dm: number; /** Landed on it, or below orbit: too close to see it whole. */ close: boolean }

/** The landing site's colour on the map: amber, apart from PlanetHex's own. */
const MARK_COLOUR = "#ffb347";
/** The ship, landed: the green the route and our own side use. */
const SHIP_COLOUR = "#7dffb0";
/** A found corsair base's: violet, apart from the rest. */
const BASE_COLOUR = "#c77dff";

/** PlanetHex's colours for its points of interest (ui/globe.ts): the starport red, a city teal. */
const POI_COLOUR = { starport: "#ff4d47", city: "#4fd1c5", comment: "#d7dde6" } as const;

/** A note somebody put on the world in PlanetHex (a "comment" point of interest), and where it falls on the net. */
export interface Note { name: string; text: string; at: [number, number][] }

/** The notes on a world saved in PlanetHex: its "comment" points of interest, placed on the net (twice on a seam). */
export function notesOf(saved: Planet | undefined): Note[] {
  return (saved?.pois ?? []).filter((p) => p.kind === "comment")
    .map((p) => ({ name: p.name, text: p.narrative, at: onNet(latticeRefPosition(p.ref)) }));
}


/**
 * The detailed scan (scan.ts): the button to make one, one under way, or what a scan that holds has found (the
 * world's settlements, biggest first).
 */
function scanHtml(b: Body, s: ScanView, landable = false, near?: string): string {
  const head = `<h3>Detailed scan</h3>`;
  if (s.busy) return `${head}<p class="soon">Scanning ${esc(b.name)}…</p>`;
  if (s.last?.holds) {
    const list = placesOf(b.seed!);
    const found = list === null ? `<p class="note">Reading the scan…</p>`
      : list.length ? `<dl>${list.map((p) => `<dt${atAttr(p.port ? ports.get(b.seed!) ?? p.at : p.at)}><span class="poi-key" style="background:${p.port ? POI_COLOUR.starport : POI_COLOUR.city}"></span>${p.port ? `Starport ${esc(portOf(b) ?? "")}` : esc(p.name)}</dt><dd>${p.people > 0 ? `about ${compactNumber(p.people)}` : "a few"}${landable && !p.port && p.at[0] ? near === p.name ? ` <span class="m">marked for landing</span>`
        // A settlement picked to land near (the user's, 28 November 2026): the landing site marked there, for the sensors' search.
        : ` <button type="button" class="small" data-landnear="${p.at[0][0].toFixed(5)},${p.at[0][1].toFixed(5)}" data-name="${esc(p.name)}" title="Mark the ground at ${esc(p.name)} as the landing site; the sensors can then search round it for safe ground">Land near it</button>` : ""}</dd>`).join("")}</dl>`
      : `<p>No settlements: nobody lives there.</p>`;
    const notes = s.notes.length ? `<dl class="notes">${s.notes.map((n) => `<dt${atAttr(n.at)}><span class="poi-key" style="background:${POI_COLOUR.comment}"></span>${esc(n.name)}</dt>${n.text ? `<dd>${esc(n.text)}</dd>` : ""}`).join("")}</dl>` : "";
    // Scanning again (the user's, 6 December 2026): a closer look, for a hidden corsair base a rough scan (under
    // Effect 4) couldn't show. A failed one leaves this scan standing (arrive.ts scansAfter).
    const rough = s.last.deep === false ? `<p class="m">Too rough a scan to show a hidden corsair base, or ruins: that needs Effect 4+.</p>` : "";
    return `${head}<p class="m">Scanned ${s.last.date}; good until ${s.last.until}.</p>${rough}${found}${notes}${scanButton(s, "Scan again")}`;
  }
  return `${head}
    ${s.last && !s.last.ok ? `<p class="loss">The scan on ${s.last.date} made nothing of it.</p>` : s.last ? `<p class="m">The scan of ${s.last.date} is out of date.</p>` : ""}
    <p class="m">Routine (${SCAN_TARGET}+) Electronics (sensors), INT or EDU, 1D × 10 minutes: ${esc(s.op)} (DM${signed(s.dm)}). It shows the world's settlements on the map, for ${SCAN_DAYS} days, and on Effect 4+ a hidden corsair base, or ruins, if there are any.</p>
    ${scanButton(s, "Detailed scan")}`;
}

/** The button to scan (#scan), greyed out out of range or too close. */
function scanButton(s: ScanView, label: string): string {
  const far = s.km > SCAN_RANGE_KM, close = s.close;
  return `<p><button type="button" id="scan" class="small"${far || close ? " disabled" : ""} title="Electronics (sensors), INT or EDU: ${esc(s.op)} (DM${signed(s.dm)})">${label}</button>${close ? ` <span class="m">Too close: it is scanned from orbit, or from further out within sensor range.</span>`
      : far ? ` <span class="m">Out of sensor range: get within ${SCAN_RANGE_KM.toLocaleString("en-GB")} km.</span>` : ""}</p>`;
}

/** How a place to go into on foot is marked on the maps: ruins by their own mark, duller and with a line through it once they are empty; a job's by a square. */
const placeMark = (s: SiteJob): { glyph: string; ink: string } => ({ glyph: s.place === "ruins" ? RUIN_MARK.glyph : JOB_MARK.glyph, ink: s.got ? RUIN_MARK.spent : RUIN_MARK.ink });
const markHtml = (s: SiteJob): string => { const m = placeMark(s); return s.place === "ruins" ? ruinSvg(!!s.got) : `<span style="color:${m.ink}">${m.glyph}</span>`; };
/** One of them on the side panel: whose job or when found, and its place on the map. `there`: we are where it is gone into from. */
export function placeHtml({ site: s, p, ...r }: Site & { date?: string }, there = false): string {
  const at = s.x !== undefined && s.y !== undefined ? ` class="goto" data-at="${s.x.toFixed(5)},${s.y.toFixed(5)}" title="Show on the map"` : "";
  return `<h3>${s.place === "ruins" ? "Ruins" : "Job on foot"}</h3><dl><dt${at}>${markHtml(s)} ${esc(cap(s.name))}</dt><dd>${p ? `${possessive(esc(p.who))} job` : `found ${esc(r.date ?? "")}`}</dd></dl>
    <p class="note">${s.got ? (s.place === "ruins" ? `Empty: we had what was in them on ${esc(s.got)}.` : `Done on ${esc(s.got)}.`) : s.from === "wild" ? `Out in the wilds. Piloting has a landing near ${s.place === "ruins" ? "them" : "it"}, and going in.` : `${cap(siteWhere(s))}${s.from === "port" ? ", near the starport" : ""}.${there ? "" : " Piloting has the way there."}`}</p>`;
}

/** An installation on the ground, and where on its world's map. */
export type ChartedSpot = Charted & { x: number; y: number };
const chartedMark = (c: Charted): string => { const m = INSTALLATION_MARK[c.it.kind]; return `<span style="color:${m.ink}">${m.glyph}</span>`; };
/** What the charts mark there, on a panel of Sensors: each a row, and its place on the map if that has been read. */
export const chartedHtml = (all: readonly (Charted | ChartedSpot)[]): string => (all.length ? `<h3>On the charts</h3>${all.map((c) => `<dl><dt${"x" in c ? ` class="goto" data-at="${c.x.toFixed(5)},${c.y.toFixed(5)}" title="Show on the map"` : ""}>${chartedMark(c)} ${esc(cap(c.it.name))}</dt><dd>${c.from === "orbit" ? "in orbit" : "on the ground"}</dd></dl><p class="note">${esc(cap(c.it.kind === "research" ? "secret work, and guarded" : INSTALLATION_MARK[c.it.kind].text))}.</p>`).join("")}` : "");

/** The landing site on the side panel: the one marked on this body, if any; a reading under way; why the ship can't land on it. */
export interface LandingView {
  mark: LandingMark | null; reading: boolean; cannot: string | null;
  /** A hidden corsair base found on this body: when, and where on the map (null until the worker has placed it). */
  base?: { date: string; at: [number, number][] | null } | null;
  /** Ruins found on it, and jobs on foot out in its wilds (sitejobs.ts placesOut). */
  places?: readonly Site[];
  /** Why the sensors can't search round the mark for a safe site now (null: they can), and their DM. */
  search?: string | null;
  searchDM?: number;
  /** What a landing at the mark risks as it is (course.ts wildRiskOn). */
  risk?: string;
}

/** The Landing site section: what the ground is where it's marked, the pilot's check, and clearing it. */
function landingHtml(b: Body, l: LandingView): string {
  // A corsair base found here: where, and marking its landing field for the pilot.
  const at = l.base?.at?.[0];
  const places = (l.places ?? []).map((q) => placeHtml(q)).join("");
  const base = places + (l.base ? `<h3>Corsair base</h3>
    <dl><dt${at ? ` class="goto" data-at="${at[0].toFixed(5)},${at[1].toFixed(5)}" title="Show on the map"` : ""}><span class="poi-key" style="background:${BASE_COLOUR}"></span>Corsair base</dt><dd>hidden; found ${esc(l.base.date)}</dd></dl>
    <p class="m">Enough to refuel and maintain corsair ships (CRB p259), and where their raids are staged from. Its landing field is a prepared pad: Routine (6+), as at a starport.</p>
    ${at && !l.mark?.base ? `<p><button type="button" id="mark-base" class="small">Mark it for landing</button></p>` : ""}` : "");
  return base + landingSite(b, l);
}

function landingSite(b: Body, l: LandingView): string {
  const head = `<h3>Landing site</h3>`;
  // The law keeps ships out of the wilds, but not off a corsair base's field.
  if (l.cannot && !l.mark?.base) {
    const job = (l.places ?? []).find((q) => q.p && !q.site.got)?.site.name;
    return `${head}<p class="note">${esc(l.cannot)}${job ? `, but for the job: Piloting's own landing near ${esc(job)}` : ""}.</p>`;
  }
  if (l.reading) return `${head}<p class="soon">Reading the ground…</p>`;
  if (!l.mark) return `${head}<p class="m">Click the map to mark a landing site on ${esc(b.name)}, or pick a settlement the detailed scan found (Land near it). The pilot can then set down there (Piloting).</p>`;
  const t: SpotTerrain = l.mark;
  const mk = l.mark, safe = !mk.base && !!mk.site;
  const search = mk.base ? "" : `<p><button type="button" id="site-search" class="small"${l.search ? ` disabled title="${esc(l.search)}"` : ""}>Search for a safe site</button>
    <span class="m">${l.search ? esc(l.search) : `${searchText(l.searchDM ?? 0)} (Companion p91)`}.</span></p>`;
  return `${head}<dl>${mk.near ? `<dt>Near</dt><dd>${esc(mk.near)}</dd>` : ""}<dt><span class="poi-key" style="background:${MARK_COLOUR}"></span>Ground</dt><dd>${mk.base ? "the corsair base's landing field" : esc(groundText(t))}</dd>
    ${safe ? `<dt>Safe site</dt><dd>found ${esc(mk.site!)} from the mark</dd>` : mk.none ? `<dt>Searched</dt><dd>${esc(mk.none)}</dd>` : ""}
    <dt>Pilot check</dt><dd>${safe ? TARGET_NAME[6] : TARGET_NAME[mk.target]}</dd></dl>
    <p class="m">${mk.base ? "A prepared pad, as at a starport (CRB p152): a failure costs a hull point and an hour"
      : safe ? "The sensors found safe ground: an ordinary landing, as at a starport (Companion p91). A failure costs a hull point and an hour"
      : `Landing in the wild (CRB p152): ${t.water ? "a ship can come down on water" : "the rougher the ground, the harder"}. The check's Effect goes on the Wilderness Landing table (Companion p92): a bad one tilts the ship, hurts the crew, or crashes her${l.risk ? `. As we are, ${esc(l.risk)}` : ""}`}. Piloting has the landing.</p>
    ${search}
    <p><button type="button" class="small" data-at="${l.mark.x.toFixed(5)},${l.mark.y.toFixed(5)}">Show it</button> <button type="button" id="mark-clear" class="small">Clear the mark</button></p>`;
}

/**
 * The right panel on the Planet tab: what the body shown means to the ship. Its starport and what it offers, its law
 * (its Law Level, what can't be sold openly there, whose authority it is under and whether we're on its watch lists),
 * its travel zone; at a gas giant, skimming.
 */
export function planetSideHtml(u: Universe, here: World, g: GameState, b: Body, fuelScoops: boolean, system: StarSystem, bodies: readonly Body[], scan: ScanView, landing?: LandingView, seated = "", jobs = ""): string {
  // `seated`: who is at the Sensors console (atstation.ts), under the heading. `jobs`: the places in orbit round it, or
  // at its port, that a job of ours is to be done at, and what the charts mark there, first.
  if (g.ship.jump) return `<h2>Sensors</h2>${seated}<p class="note">In Jump Space.</p>`;
  if (b.kind === "giant") return `<h2>Sensors</h2>${seated}${jobs}<h3>${esc(b.name)}</h3>${aboutHtml(u, here, system, bodies, b)}<p>${fuelScoops ? "The ship's fuel scoops can skim unrefined fuel from it, in orbit (Piloting)" : "The ship has no fuel scoops to skim it"}.</p>`;
  const main = !!b.main, cls = main ? here.uwp[0]! : portOf(b);
  const sp = main ? starportOf(here.uwp, here.seed) : null;
  const law = main ? here.profile.law : ehexDigit((b.uwp ?? "")[6]);
  const banned = GOODS.filter((x) => !x.illegal && banOf(x, law) !== null).map((x) => x.name);
  const watch = watchText(g, here);
  return `<h2>Sensors</h2>${seated}${jobs}
    ${b.uwp && b.seed ? scanHtml(b, scan, !!landing && !landing.cannot, landing?.mark?.near) : ""}
    ${landing && b.uwp && b.seed ? landingHtml(b, landing) : ""}
    ${aboutHtml(u, here, system, bodies, b)}
    <h3>Starport</h3>
    ${cls && "ABCDEFGH".includes(cls) ? `<dl>
      <dt>Class</dt><dd>${esc(cls)}${sp ? `, ${sp.quality.toLowerCase()}` : ""}${sp?.highport ? ", with a highport" : ""}</dd>
      ${sp ? `<dt>Fuel</dt><dd>${(() => { const f = portFuelOf(here); return !f ? "none" : f === "refined" ? "refined and unrefined" : "unrefined"; })()}</dd>
      <dt>Shipyard</dt><dd>${esc(sp.shipyard)}</dd><dt>Repairs</dt><dd>${esc(sp.repair)}</dd>
      ${(() => { const f = portFeature(here); return f ? `<dt>Feature</dt><dd>${esc(f.name)} <span class="m">${esc(f.text)}</span></dd>` : ""; })()}` : `<dt>Fuel</dt><dd>${"CDFG".includes(cls) ? "unrefined" : cls === "A" || cls === "B" ? "refined and unrefined" : "none"}</dd>`}
    </dl>` : `<p class="note">No starport.</p>`}
    <h3>Law</h3>
    <dl><dt>Law Level</dt><dd>${law}</dd>
      <dt>Authority</dt><dd>${esc(authorityText(here))}</dd>
      <dt>Banned</dt><dd>${banned.length ? esc(banned.join(", ")) + ", and all illegal goods" : "only illegal goods"}</dd>
      <dt>Watch lists</dt><dd>${watch ? `<span class="loss">${esc(watch)}</span>` : "not on them"}</dd>
      ${main && here.zone ? `<dt>Travel zone</dt><dd>${here.zone === "R" ? '<span class="loss">Red</span>' : '<span class="soon">Amber</span>'}</dd>` : ""}</dl>`;
}

/** The lower strip on the Planet tab: the system's bodies, the one shown marked; each can be picked to see it. */
export function bodiesHtml(g: GameState, bodies: readonly Body[], shown: Body, charted: readonly Charted[]): string {
  const here = planetHere(g, bodies);
  const list = bodies.filter((b) => b.kind === "world" || b.kind === "giant" || b.kind === "moon" || b.kind === "belt");
  const kind = (b: Body) => (b.main ? "main world" : b.kind === "giant" ? "gas giant" : b.kind === "moon" ? `moon of ${b.parent?.name ?? "a giant"}` : b.kind === "belt" ? "belt" : "world");
  // Which have been scanned (the user's, 21 December 2026): a world's or moon's Detailed Scan, its settlements shown
  // while it holds; a belt's prospecting scan. Green, scanned closely enough to show a hidden corsair base; amber, too
  // roughly for that (the user's, 23 December 2026). Out of date, the colour stays: it still ruled a base out, or didn't.
  const scanned = (b: Body): string => {
    if (b.kind === "belt") {
      const s = (g.ship.belts ?? []).find((x) => x.at === g.at && x.body === b.key && x.ok);
      return s ? ` <span class="gain">· scanned ${esc(s.date)}</span>` : "";
    }
    const s = b.seed ? lastScan(g.ship.scans, b.seed, g.date) : null;
    if (!s?.ok) return "";
    const close = scannedClosely(b, s), why = close ? "Scanned closely enough to show a hidden corsair base, or ruins" : "Too rough a scan to show a hidden corsair base, or ruins: that needs Effect 4+";
    return ` <span class="${close ? "gain" : "soon"}" title="${why}">· scanned ${esc(s.date)}</span>${s.holds ? "" : ` <span class="m">out of date</span>`}`;
  };
  return `<h3 class="top">The system's worlds</h3><ol class="bodies">${list.map((b) => {
    const port = portOf(b);
    return `<li data-body="${esc(b.key)}" class="${b === shown ? "on" : ""}">${esc(b.name)} <span class="m">${kind(b)}${port ? `, port ${port}` : ""}${b === here ? " · the ship is here" : ""}</span>${scanned(b)}${placesAt(g, b.key).map(({ site: s }) => ` <span title="${esc(cap(s.name))}${s.place === "ruins" && s.got ? " (empty)" : ""}">${markHtml(s)}</span>`).join("")}${charted.filter((c) => c.body.key === b.key).map((c) => ` <span title="${esc(cap(c.it.name))}">${chartedMark(c)}</span>`).join("")}</li>`;
  }).join("")}</ol>`;
}
