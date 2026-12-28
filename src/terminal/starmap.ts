/**
 * The Astrogation star map, drawn from the PlanetHex universe with no hexes.
 *
 * The hexes are still underneath: each system sits at its hex's centre (nudged
 * a little so the map doesn't read as a grid), and jump range and routes are
 * counted in hexes by PlanetHex's own rule. Polities show as soft territory
 * rather than hex borders, and the X-boat network as faint lines.
 *
 * Drag to pan, wheel to zoom, click a system to plot a course to it.
 */
import { RUIN_MARK } from "../shared/ruins";
import { esc } from "../shared/text";
import { STAR_MAP_VIEW_KEY, STAR_MAP_LEGEND_KEY } from "../shared/keys";
import { type Universe, type World, parsecs } from "../shared/universe";
import { plotCourse, plotFuelledCourse, type FuelPlan } from "../shared/route";
import { allLanes } from "../shared/lanes";
import { politiesOf } from "./polities";
import { basesAt, BASE_MARK } from "../shared/bases";
import { ancientSite, INSTALLATION_MARK, installationsAt, type InstallationKind } from "../shared/installations";
import { hashOf } from "../shared/seeded";
import { worldTL } from "../shared/software";
import { PORT_INK } from "./inks";
import { zoomSlider } from "./html";
export { plotCourse, plotFuelledCourse, type FuelPlan };

export interface StarMapOptions {
  jump: number;
  /** Plot only courses the fuel allows, refuelling where it can. */
  fuel?: FuelPlan;
  /** The plotted course, here first, or null for none. */
  onSelect: (target: World | null, course: World[] | null) => void;
  /** Systems a mission is about (missionplay.ts missionWorlds), outlined in the mission colour. */
  marks?: () => readonly { at: string }[];
  /** The corsair bases the ship has found (corsair.ts): a violet diamond after the starport letter. */
  corsairs?: () => readonly { at: string }[];
  /** The ruins it has found (shared/ruins.ts), and whether there is anything left in them: two stones and a lintel, after that. */
  ruins?: () => readonly { at: string; got: boolean }[];
  /** Why the ship is wanted at a world (law.ts wantedLookup), or null: a red warning sign bottom right. */
  wanted?: () => (w: World) => string | null;
  /** The Trade lanes switch, left of the zoom: whether courses keep to them, and what turning it does. */
  lanes?: { on: boolean; set: (on: boolean) => void };
}

export interface StarMap {
  dispose(): void;
  /** Choose a destination (as a click on it would), centring the map on it if asked. */
  select(target: World | null, centre?: boolean): void;
  /** The ship moved: recentre and redraw. */
  setHere(here: World): void;
}

const ROOT3 = Math.sqrt(3);

/** Where a hex's system is drawn, in hex-radius units. */
function placeOf(w: World): [number, number] {
  const { col, row } = w.hex;
  // A small, fixed nudge per hex so the systems don't line up like a grid.
  const h = hashOf(w.at);
  const jx = ((h & 0xff) / 255 - 0.5) * 0.36;
  const jy = (((h >> 8) & 0xff) / 255 - 0.5) * 0.36;
  return [1.5 * (col - 1) + jx, ROOT3 * (row - 1 + (col % 2 === 0 ? 0.5 : 0)) + jy];
}

/** Dot size by starport class: a clear step between each, A the biggest, X a pinprick. */
const PORT_SIZE: Record<string, number> = { A: 5.2, B: 4.2, C: 3.3, D: 2.6, E: 2.1, X: 1.5 };
/** The dot the marks round a world are placed by, whatever its own dot's size: a class B port's, so they clear most. */
const MARK_DOT = 4.2;
/** A line of the map's key: its swatch and what it stands for. */
const row = (sw: string, text: string) => `<li>${sw}<span>${text}</span></li>`;

/**
 * What the dots' colours show: the star, the population, the world's trade, its Law Level or its Tech Level; or Political, the dot
 * coloured by who holds the world (the washes' colours) and sized by its population rather than its starport.
 */
export type MapView = "star" | "population" | "trade" | "law" | "tech" | "political";
const VIEW_NAMES: Record<MapView, string> = { star: "Star type", population: "Population", trade: "Trade", law: "Law Level", tech: "Tech Level", political: "Political" };

/**
 * Law Level 0 to A+, each step a colour of its own (the user's, 21 December 2026: the shades of one violet couldn't be
 * told apart): grey for no law, then blue, teal, green, yellow, orange, red and magenta as it tightens. A level between
 * two of the key's rows has the colour between them.
 */
const LAW_RAMP = ["#8d99a6", "#3f7dff", "#22a5e0", "#19cdb4", "#4fd35c", "#a8e03c", "#f0e23a", "#ffb21f", "#ff7a2a", "#ff3b3b", "#ff4fd8"];
/** What each level bans, by its weapons (Core Rulebook p251): the rest of the law tightens with it. */
const LAW_TEXT = ["no law", "poison gas, explosives, undetectable weapons", "portable energy weapons", "military weapons", "light assault weapons, submachine guns",
  "concealable weapons", "all firearms but shotguns and stunners", "shotguns", "bladed weapons, stunners", "all weapons", "all weapons, and much more besides"];

/** Tech Level 0 to 16 and up, each a colour of its own: grey and browns, then red round to violet as it rises, and nearly white past the best the Imperium has. */
const TECH_RAMP = ["#6b7480", "#7d5f4e", "#96604a", "#b0563f", "#e0463a", "#ff6a2c", "#ff9226", "#ffb92e", "#f0e23a", "#a8e03c", "#4fd35c", "#19cdb4", "#22a5e0", "#3f7dff", "#8a6bff", "#d05cff", "#ffe3fb"];
/** What a Tech Level is, and brings (Core Rulebook pp6-7), for the rows of the key. */
const TECH_TEXT: readonly [number, string][] = [[0, "0: primitive"], [3, "3: primitive"], [5, "5: industrial"], [7, "7: pre-stellar, satellites"], [8, "8: pre-stellar, fusion power"], [9, "9: gravity control, the first jump drives"], [10, "10: early stellar, colonies and trade"],
  [11, "11: Jump-2"], [12, "12: average stellar, Jump-3"], [13, "13: Jump-4, battle dress"], [14, "14: Jump-5"], [15, "15: high stellar"], [16, "16 and up"]];

/** Population digit 0 to A as one orange, dark (few) to pale (billions): not blue, which the Imperium's wash is. */
const POP_RAMP = ["#4a2410", "#5e2d12", "#783915", "#93461a", "#ae531f", "#c96227", "#dc7637", "#e8904f", "#f0ab72", "#f6c79c", "#fbe3c9"];
const POP_TEXT = ["none", "tens", "hundreds", "thousands", "tens of thousands", "hundreds of thousands", "millions", "tens of millions", "hundreds of millions", "billions", "tens of billions"];

/** A world's main trade role, first that applies, each with a fixed colour (checked for colour-blind readers). */
const TRADE: { code: string; name: string; colour: string }[] = [
  { code: "In", name: "Industrial", colour: "#d95926" },
  { code: "Ag", name: "Agricultural", colour: "#0ca30c" },
  { code: "Ri", name: "Rich", colour: "#c98500" },
  { code: "Hi", name: "High population", colour: "#3987e5" },
  { code: "Ni", name: "Non-industrial", colour: "#199e70" },
  { code: "Po", name: "Poor", colour: "#d55181" },
];
const TRADE_OTHER = "#7f8fa3";

/**
 * Trade lane classes (GURPS Far Trader, Traveller Map's route classes), biggest first: a warm gold that pales and
 * thickens as the route grows, so the trunk routes stand out and the minor ones are a faint thread.
 * Width is in pixels at the default zoom.
 */
const LANE_CLASSES: { min: number; name: string; ships: string; rgb: string; alpha: number; width: number }[] = [
  { min: 10, name: "Major", ships: "10 or more ships a day", rgb: "255,222,140", alpha: 0.62, width: 5 },
  { min: 5, name: "Main", ships: "5 to 10 ships a day", rgb: "255,206,112", alpha: 0.52, width: 3.6 },
  { min: 2.5, name: "Intermediate", ships: "2 or 3 ships a day", rgb: "246,186,92", alpha: 0.42, width: 2.5 },
  { min: 1, name: "Feeder", ships: "a ship or two a day", rgb: "232,166,80", alpha: 0.32, width: 1.6 },
  { min: 0, name: "Minor", ships: "less than a ship a day", rgb: "214,150,74", alpha: 0.24, width: 1 },
];
/** A lane's class by the ships a day it really carries (lanes.ts, after the starports' limits). */
const laneClassOf = (ships: number) => LANE_CLASSES.findIndex((c) => ships >= c.min);

function tradeOf(w: World): { name: string; colour: string } {
  const codes = new Set(w.trade.map((t) => t.code));
  return TRADE.find((t) => codes.has(t.code)) ?? { name: "None of these", colour: TRADE_OTHER };
}

/** A non-aligned world's dot in the Political view: no wash, so a plain grey. */
const UNALIGNED = "#8a96a6";
/** "r,g,b" as "#rrggbb", for the dots (which add their own alpha to it). */
const hexOf = (rgb: string) => `#${rgb.split(",").map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
/** Who holds a world, as its dot's colour in the Political view: the polity's wash colour (polities.ts), or grey for the non-aligned. */
const politicalColour = (u: Universe, w: World) => { const g = politiesOf(u).of(w.allegiance); return g ? hexOf(g.rgb) : UNALIGNED; };
/** A world's name is drawn in capitals from this population digit (a billion people) up. */
const LOUD_FROM = 9;

/** A dot's size in the Political view, by the population digit (0 to A, and more): from a speck to an A port's size. */
const popSize = (w: World) => 1.3 + Math.max(0, Math.min(11, w.profile.population)) * 0.38;

/** The dot's colour for a world in a view. */
function colourIn(view: MapView, w: World, u: Universe): string {
  if (view === "political") return politicalColour(u, w);
  if (view === "population") return POP_RAMP[Math.max(0, Math.min(10, w.profile.population))]!;
  if (view === "trade") return tradeOf(w).colour;
  if (view === "law") return LAW_RAMP[Math.max(0, Math.min(10, w.profile.law))]!;
  if (view === "tech") return TECH_RAMP[Math.max(0, Math.min(16, worldTL(w.uwp)))]!;
  return SPECTRAL[w.stars.primary.spectral] ?? "#ffffff";
}

/** Star colour by spectral class. */
const SPECTRAL: Record<string, string> = {
  O: "#9db4ff", B: "#aabfff", A: "#cad7ff", F: "#f6f3ff", G: "#fff1c8", K: "#ffd29a", M: "#ffb079",
};


/** Where the map was looking when last closed, so a redraw does not lose it. */
/** The bases' and the warning's marks, in pixels, at a zoom: the same for every world (markPx). */
const ICON_PX = 14;
/** How far the marks grow as the map is zoomed in: they are never smaller than ICON_PX, however far out. */
const ICON_GROW = 1.7;
/**
 * The marks' size at a zoom (pixels per hex radius): by the zoom alone, never the world's starport or population (the
 * user's, 21 December 2026), and never too small to see (the user's, 19 December 2026: Debarre's warning was).
 */
const markPx = (scale: number): number => ICON_PX * Math.min(ICON_GROW, Math.max(1, scale / 50));
let lastView: { at: string; cx: number; cy: number; scale: number } | null = null;

/** A small picture for the key: a dot, a ring, a line or a wash, drawn in SVG. */
function swatch(kind: "dot" | "ring" | "dash" | "line" | "lane" | "wash" | "course", colour: string, size = 5, dim = false): string {
  const body = {
    dot: `<circle cx="10" cy="8" r="${Math.min(7, size * 1.5)}" fill="${colour}" opacity="${dim ? 0.12 : 0.22}"/><circle cx="10" cy="8" r="${size * 0.62}" fill="${colour}" opacity="${dim ? 0.7 : 1}"/>`,
    ring: `<circle cx="10" cy="8" r="5.5" fill="none" stroke="${colour}" stroke-width="1.3"/>`,
    dash: `<path d="M1 12 A12 12 0 0 1 19 12" fill="none" stroke="${colour}" stroke-width="1.2" stroke-dasharray="2.5 3"/>`,
    line: `<line x1="1" y1="8" x2="19" y2="8" stroke="${colour}" stroke-width="1.2"/>`,
    lane: `<line x1="2" y1="8" x2="18" y2="8" stroke="${colour}" stroke-width="${size}" stroke-linecap="round"/>`,
    wash: `<rect x="1" y="2" width="18" height="12" rx="3" fill="${colour}" opacity="0.45"/>`,
    course: `<line x1="1" y1="8" x2="19" y2="8" stroke="${colour}" stroke-width="2" stroke-dasharray="5 3"/>`,
  }[kind];
  return `<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true">${body}</svg>`;
}

/** The key's section for what the dots' colours mean in a view (the Political view names the polities on the map). */
function colourSection(view: MapView): string {
  if (view === "political") {
    return `<h4>Who holds it: dot colour</h4><ul>${row(swatch("dot", "#4682ff"), "The polity's colour")}${row(swatch("dot", UNALIGNED), "Non-aligned or unknown")}</ul>
      <h4>Population: dot size</h4><ul>${[2, 5, 7, 9, 10].map((d) => row(swatch("dot", "#ffffff", Math.min(5.2, 1.3 + d * 0.38)), `${d === 10 ? "A" : d}: ${POP_TEXT[d]}`)).join("")}</ul>`;
  }
  if (view === "population") {
    return `<h4>Population</h4><ul>${[0, 2, 4, 6, 8, 9, 10].map((d) => row(swatch("dot", POP_RAMP[d]!), `${d === 10 ? "A" : d}: ${POP_TEXT[d]}`)).join("")}</ul>`;
  }
  if (view === "law") {
    return `<h4>Law Level (what it bans, on top of the levels below)</h4><ul>${[0, 1, 3, 5, 7, 9, 10].map((d) => row(swatch("dot", LAW_RAMP[d]!), `${d === 10 ? "A+" : d}: ${LAW_TEXT[d]}`)).join("")}</ul>`;
  }
  if (view === "tech") return `<h4>Tech Level</h4><ul>${TECH_TEXT.map(([d, text]) => row(swatch("dot", TECH_RAMP[d]!), text)).join("")}</ul>`;
  if (view === "trade") {
    return `<h4>Trade (first that applies)</h4><ul>${[...TRADE, { code: "", name: "None of these", colour: TRADE_OTHER }]
      .map((t) => row(swatch("dot", t.colour), t.code ? `${t.name} (${t.code})` : t.name)).join("")}</ul>
      <h4>Trade lanes (Far Trader)</h4><ul>${LANE_CLASSES
      .map((c) => row(swatch("lane", `rgba(${c.rgb},${Math.min(1, c.alpha + 0.25)})`, Math.max(1, c.width * 0.8)), `${c.name}: ${c.ships}`)).join("")}
      ${row(`<svg width="20" height="16" aria-hidden="true"></svg>`, "Fewer where a small starport can't handle them")}</ul>`;
  }
  return `<h4>Star</h4><ul>
    ${row(swatch("dot", SPECTRAL.B!), "O, B, A: blue-white")}
    ${row(swatch("dot", SPECTRAL.F!), "F: white")}
    ${row(swatch("dot", SPECTRAL.G!), "G: yellow, like the Sun")}
    ${row(swatch("dot", SPECTRAL.K!), "K: orange")}
    ${row(swatch("dot", SPECTRAL.M!), "M: red dwarf")}
  </ul>`;
}

/**
 * Who holds the space on screen, as the washes colour it (polities.ts: the Imperium's domains are one blue, the minor
 * states one tan, and so on): one row a group, most worlds on screen first, ten at most.
 */
function heldBy(u: Universe, onScreen: readonly World[]): string {
  const blank = `<svg width="20" height="16" aria-hidden="true"></svg>`;
  const p = politiesOf(u), groups = new Map<string, { name: string; rgb: string; n: number }>();
  for (const w of onScreen) {
    const g = p.of(w.allegiance);
    if (!g) continue;
    const s = groups.get(g.key) ?? groups.set(g.key, { name: g.name, rgb: g.rgb, n: 0 }).get(g.key)!;
    s.n++;
  }
  const all = [...groups.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)), top = all.slice(0, 10);
  return `${top.map((g) => row(swatch("wash", `rgb(${g.rgb})`), esc(g.name))).join("")}
    ${all.length > top.length ? row(blank, `and ${all.length - top.length} more`) : ""}
    ${all.length ? "" : row(blank, "Nobody's: all independent here")}
    ${row(blank, "No wash: independent or unknown")}`;
}

/** The bases' marks (bases.ts): the navy's red star and the scouts' amber triangle, as on Piloting's map. */
const BASE_INK = { naval: BASE_MARK.naval.ink, scout: BASE_MARK.scout.ink } as const;
/** A found corsair base's: the violet diamond the Planet map marks it with (planetview.ts). */
const CORSAIR_INK = BASE_MARK.corsair.ink;
/** A Warning out on us there (law.ts): a red warning sign, bottom right. */
const WANTED_INK = "#ff5a4a";

/** The map's key: what the colours, sizes and marks mean. Folds away; remembered per viewer. */
function mapKey(): HTMLElement {
  const el = document.createElement("div");
  el.className = "map-key";
  el.innerHTML = `
    <button type="button" class="map-key-toggle" aria-expanded="true">Key</button>
    <div class="map-key-body">
      <div class="map-key-colours"></div>
      <h4 class="map-key-port">Starport: dot size and letter</h4><ul>
        ${["A: excellent, shipyard, refined fuel", "B: good, shipyard, refined fuel", "C: routine, unrefined fuel", "D: poor, unrefined fuel", "E: frontier, no fuel", "X: none"].map((t) =>
          row(swatch("dot", "#ffffff", PORT_SIZE[t[0]!]!) + `<b style="color:${PORT_INK[t[0]!]};width:10px">${t[0]}</b>`, t.slice(3))).join("")}
      </ul>
      <h4>Marks</h4><ul>
        ${row(swatch("dot", "#fff1c8", 3.1), "Bright: within one jump")}
        ${row(swatch("dot", "#fff1c8", 3.1, true), "Dim: further")}
        ${row(`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><circle cx="9" cy="9" r="2" fill="#fff1c8"/><circle cx="15" cy="4" r="1.6" fill="rgba(200,220,255,0.75)"/></svg>`, "Small dot: gas giant to skim")}
        ${row(`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><circle cx="12" cy="9" r="2" fill="#fff1c8"/><text x="1" y="8" font-size="9" fill="${BASE_INK.naval}">★</text></svg>`, "Star, top left: naval base")}
        ${row(`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><circle cx="12" cy="7" r="2" fill="#fff1c8"/><text x="1" y="15" font-size="8" fill="${BASE_INK.scout}">▲</text></svg>`, "Triangle, bottom left: scout base")}
        ${row(`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><text x="10" y="12" font-size="11" text-anchor="middle" fill="${CORSAIR_INK}">◆</text></svg>`, "Known corsair base")}
        ${row(`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><text x="10" y="13" font-size="12" font-weight="700" text-anchor="middle" fill="${RUIN_MARK.ink}">${RUIN_MARK.glyph}</text></svg>`, "Ruins we have found; dull once empty")}
        ${[["army", "Army or defence base"], ["maintenance", "Maintenance facility"], ["research", "Research station"], ["prison", "Prison"]].map(([k, said]) => row(`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><text x="10" y="12" font-size="11" text-anchor="middle" fill="${INSTALLATION_MARK[k as InstallationKind].ink}">${INSTALLATION_MARK[k as InstallationKind].glyph}</text></svg>`, said!)).join("")}
        ${row(`<svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><circle cx="7" cy="6" r="2" fill="#fff1c8"/><text x="14" y="15" font-size="9" text-anchor="middle" fill="${WANTED_INK}">⚠</text></svg>`, "Wanted or extradition")}
        ${row(swatch("ring", "rgba(255,190,80,0.9)"), "Amber zone")}
        ${row(swatch("ring", "rgba(255,80,80,0.95)"), "Red zone")}
        ${row(swatch("dash", "rgba(95,212,255,0.8)"), "Your jump range")}
        ${row(swatch("line", "rgba(170,210,255,0.6)"), "X-boat route")}
        ${row(swatch("course", "#5fd4ff"), "Course: one jump")}
        ${row(swatch("course", "#ffc96b"), "Course: several jumps")}
        ${row(swatch("ring", "#ffffff"), "Your ship (pulsing)")}
      </ul>
      <h4>Space held by (on screen)</h4><ul class="map-key-held"></ul>
    </div>`;
  const toggle = el.querySelector<HTMLButtonElement>(".map-key-toggle")!;
  const set = (open: boolean) => {
    el.classList.toggle("closed", !open);
    toggle.setAttribute("aria-expanded", String(open));
    try { localStorage.setItem(STAR_MAP_LEGEND_KEY, open ? "open" : "closed"); } catch { /* no storage */ }
  };
  let open = true;
  try { open = localStorage.getItem(STAR_MAP_LEGEND_KEY) !== "closed"; } catch { /* no storage */ }
  set(open);
  toggle.addEventListener("click", () => set(el.classList.contains("closed")));
  // Clicks and wheel turns on the key are the key's, not the map's.
  for (const ev of ["pointerdown", "pointerup", "wheel"]) el.addEventListener(ev, (e) => e.stopPropagation());
  return el;
}

export function mountStarMap(host: HTMLElement, u: Universe, start: World, opts: StarMapOptions): StarMap {
  const canvas = document.createElement("canvas");
  host.append(canvas);
  const key = mapKey();
  host.append(key);
  let view: MapView = "star";
  try { const v = localStorage.getItem(STAR_MAP_VIEW_KEY) as MapView | null; if (v && v in VIEW_NAMES) view = v; } catch { /* no storage */ }
  const views = document.createElement("div");
  views.className = "map-views";
  views.setAttribute("role", "group");
  views.setAttribute("aria-label", "Colour the systems by");
  views.innerHTML = (Object.keys(VIEW_NAMES) as MapView[]).map((v) => `<button type="button" data-view="${v}">${VIEW_NAMES[v]}</button>`).join("");
  host.append(views);
  const setView = (v: MapView) => {
    view = v;
    for (const b of views.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.view === v));
    key.querySelector(".map-key-colours")!.innerHTML = colourSection(v);
    // In the Political view a dot's size is its population: the starport is its letter alone.
    key.querySelector(".map-key-port")!.textContent = v === "political" ? "Starport: letter" : "Starport: dot size and letter";
    try { localStorage.setItem(STAR_MAP_VIEW_KEY, v); } catch { /* no storage */ }
    dirty = true;
  };
  views.addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-view]"); if (b) setView(b.dataset.view as MapView); });
  for (const ev of ["pointerdown", "pointerup", "wheel"]) views.addEventListener(ev, (e) => e.stopPropagation());
  const ctx = canvas.getContext("2d")!;
  // Everything that only changes when the view does is drawn here once.
  const layer = document.createElement("canvas");
  const lctx = layer.getContext("2d")!;

  let here = start;
  const courseTo = (t: World) => (opts.fuel ? plotFuelledCourse(u, here, t, opts.jump, opts.fuel) : plotCourse(u, here, t, opts.jump));
  let target: World | null = null;
  let course: World[] | null = null;
  let hover: World | null = null;
  let dirty = true;
  setView(view);
  let raf = 0;
  let w = 0, h = 0;

  // View: the map point at the centre of the screen and pixels per hex radius;
  // kept from the last time the map was shown from the same place.
  let [cx, cy] = placeOf(here);
  let scale = 30;
  if (lastView && lastView.at === here.at) ({ cx, cy, scale } = lastView);
  const toScreen = (x: number, y: number): [number, number] => [w / 2 + (x - cx) * scale, h / 2 + (y - cy) * scale];
  const places = new Map(u.worlds.map((world) => [world, placeOf(world)]));
  /** Where a world is drawn: worked out once, and for a world joined since the map was shown (the whole galaxy grows). */
  const placed = (world: World) => { let p = places.get(world); if (!p) { p = placeOf(world); places.set(world, p); } return p; };
  const screenOf = (world: World) => { const [x, y] = placed(world); return toScreen(x, y); };

  const resize = () => {
    const r = host.getBoundingClientRect();
    const dpr = devicePixelRatio;
    w = r.width; h = r.height;
    for (const c of [canvas, layer]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (scale === 30) scale = Math.min(w / 13, h / 19); // about a subsector across
    dirty = true;
    showZoom();
  };

  // The zoom slider, under the view buttons: as far out and in as the wheel goes, evenly in log space, about the middle
  // of the map. The times shown are against a subsector across the map.
  const MIN_SCALE = 5, MAX_SCALE = 140;
  const tools = document.createElement("div");
  tools.className = "star-tools";
  host.append(tools);
  const lanes = opts.lanes;
  if (lanes) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "map-switch";
    b.setAttribute("role", "switch");
    b.setAttribute("aria-checked", String(lanes.on));
    b.title = lanes.on ? "Courses take the fewest jumps, along the busiest trade lanes. Turn off for the shortest way, which burns the least fuel."
      : "Courses take the fewest jumps, by the shortest way. Turn on to keep to the busiest trade lanes.";
    b.textContent = "Trade lanes";
    b.addEventListener("click", () => lanes.set(!lanes.on));
    tools.append(b);
  }
  const { slider: zoomIn, times: zoomOut } = zoomSlider(tools, " star-zoom");
  for (const ev of ["pointerdown", "pointerup", "wheel"]) tools.addEventListener(ev, (e) => e.stopPropagation());
  const LO = Math.log(MIN_SCALE), HI = Math.log(MAX_SCALE);
  function showZoom(): void {
    if (document.activeElement !== zoomIn) zoomIn.value = String(Math.round(((Math.log(scale) - LO) / (HI - LO)) * 1000));
    const z = scale / Math.max(1e-6, Math.min(w / 13, h / 19));
    zoomOut.textContent = `×${z < 10 ? z.toFixed(1) : Math.round(z)}`;
  }
  zoomIn.addEventListener("input", () => {
    scale = Math.exp(LO + (Number(zoomIn.value) / 1000) * (HI - LO));
    dirty = true;
    showZoom();
  });
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // Territory: a soft blob per world, drawn small and scaled up so it blurs.
  // Over every sector loaded (the whole galaxy has several), from its top left corner, a hex in from the worlds.
  const territory = document.createElement("canvas");
  const xs = [...places.values()].map((p) => p[0]), ys = [...places.values()].map((p) => p[1]);
  const tx0 = Math.min(0, ...xs) - 1, ty0 = Math.min(0, ...ys) - 1;
  {
    const px = 6; // pixels per hex radius on the territory canvas
    const [maxX, maxY] = [Math.max(1.5 * 32, ...xs) + 2 - tx0, Math.max(ROOT3 * 40, ...ys) + 2 - ty0];
    territory.width = Math.ceil(maxX * px);
    territory.height = Math.ceil(maxY * px);
    const t = territory.getContext("2d")!;
    const held = politiesOf(u);
    for (const world of u.worlds) {
      const c = held.of(world.allegiance)?.rgb;
      if (!c) continue;
      const [x0, y0] = places.get(world)!, x = x0 - tx0 - 1, y = y0 - ty0 - 1;
      const g = t.createRadialGradient(x * px + px, y * px + px, 0, x * px + px, y * px + px, 2.6 * px);
      g.addColorStop(0, `rgba(${c},0.2)`);
      g.addColorStop(1, `rgba(${c},0)`);
      t.fillStyle = g;
      t.fillRect(x * px - 2 * px, y * px - 2 * px, 6 * px, 6 * px);
    }
  }

  // The key's "Space held by": the groups with worlds on screen, a moment after the map stops moving.
  const heldList = key.querySelector<HTMLUListElement>(".map-key-held")!;
  let heldShown = "", heldTimer = 0;
  const showHeld = () => {
    const pad = 2.6 * scale; // a wash reaches into view from a world just off it
    const onScreen = u.worlds.filter((world) => { const [x, y] = screenOf(world); return x > -pad && x < w + pad && y > -pad && y < h + pad; });
    const html = heldBy(u, onScreen);
    if (html !== heldShown) heldList.innerHTML = heldShown = html;
  };
  const heldLater = () => { clearTimeout(heldTimer); heldTimer = window.setTimeout(showHeld, 150); };

  const drawLayer = () => {
    const c = lctx;
    c.clearRect(0, 0, w, h);
    heldLater();

    // Backdrop nebulae, fixed to the screen.
    for (const [fx, fy, rad, col] of [[0.72, 0.28, 0.65, "60,40,110"], [0.18, 0.82, 0.5, "20,80,110"]] as const) {
      const g = c.createRadialGradient(w * fx, h * fy, 0, w * fx, h * fy, w * rad);
      g.addColorStop(0, `rgba(${col},0.22)`);
      g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }

    // Territory, stretched to the view.
    const [ox, oy] = toScreen(tx0, ty0);
    c.imageSmoothingEnabled = true;
    // Fainter when the dots' colours show something else, so the two don't fight.
    c.globalAlpha = view === "star" ? 1 : 0.45;
    c.drawImage(territory, ox, oy, (territory.width / 6) * scale, (territory.height / 6) * scale);
    c.globalAlpha = 1;

    // Subsector names, large and faint, when zoomed out far enough to need them.
    if (scale < 40) {
      c.textAlign = "center";
      c.font = `600 ${Math.max(14, scale * 0.9)}px Segoe UI, sans-serif`;
      c.fillStyle = "rgba(160,190,230,0.13)";
      // Each sector's, where it lies (the whole galaxy has several), and its name larger still when zoomed far out.
      const secs = u.galaxy?.sectors ?? [{ dx: 0, dy: 0, name: u.name, subsectorNames: u.subsectorNames }];
      for (const s of secs) {
        for (const [letter, name] of s.subsectorNames) {
          const i = letter.charCodeAt(0) - 65;
          const [x, y] = toScreen(1.5 * ((i % 4) * 8 + 3.5 + s.dx), ROOT3 * (Math.floor(i / 4) * 10 + 4.75 + s.dy));
          if (x < -400 || x > w + 400 || y < -100 || y > h + 100) continue;
          c.fillText(name.toUpperCase(), x, y);
        }
      }
      if (u.galaxy && scale < 14) {
        c.font = `700 ${Math.max(22, scale * 2.4)}px Segoe UI, sans-serif`;
        c.fillStyle = "rgba(160,190,230,0.2)";
        for (const s of u.galaxy.sectors) {
          const [x, y] = toScreen(1.5 * (15.5 + s.dx), ROOT3 * (19.75 + s.dy));
          c.fillText(s.name.toUpperCase(), x, y);
        }
      }
    }

    // Trade lanes, in the Trade view: one path per class, smallest first so the big routes lie on top.
    if (view === "trade") {
      const z = Math.min(1.6, Math.max(0.5, scale / 40));
      const paths = LANE_CLASSES.map(() => new Path2D());
      const used = LANE_CLASSES.map(() => false);
      for (const l of allLanes(u)) {
        const k = laneClassOf(l.ships);
        if (k < 0) continue;
        const [ax, ay] = screenOf(l.a), [bx, by] = screenOf(l.b);
        if (Math.max(ax, bx) < -10 || Math.min(ax, bx) > w + 10 || Math.max(ay, by) < -10 || Math.min(ay, by) > h + 10) continue;
        paths[k]!.moveTo(ax, ay); paths[k]!.lineTo(bx, by);
        used[k] = true;
      }
      c.lineCap = "round";
      for (let k = LANE_CLASSES.length - 1; k >= 0; k--) {
        if (!used[k]) continue;
        const cls = LANE_CLASSES[k]!;
        c.strokeStyle = `rgba(${cls.rgb},${cls.alpha})`;
        c.lineWidth = cls.width * z;
        c.stroke(paths[k]!);
      }
      c.lineCap = "butt";
      c.lineWidth = 1;
    }

    // X-boat routes.
    c.strokeStyle = "rgba(170,210,255,0.22)";
    c.lineWidth = 1;
    c.beginPath();
    for (const r of u.routes) {
      if (r.kind !== "xboat") continue;
      const a = u.byHex.get(r.from), b = u.byHex.get(r.to);
      if (!a || !b) continue;
      const [ax, ay] = screenOf(a), [bx, by] = screenOf(b);
      c.moveTo(ax, ay); c.lineTo(bx, by);
    }
    c.stroke();

    // Jump range around the ship: a soft disc, not a ring of hexes.
    const [hx, hy] = screenOf(here);
    const jr = ROOT3 * scale * (opts.jump + 0.45);
    const range = c.createRadialGradient(hx, hy, jr * 0.2, hx, hy, jr);
    range.addColorStop(0, "rgba(95,212,255,0.10)");
    range.addColorStop(0.92, "rgba(95,212,255,0.06)");
    range.addColorStop(1, "rgba(95,212,255,0)");
    c.fillStyle = range;
    c.beginPath(); c.arc(hx, hy, jr, 0, Math.PI * 2); c.fill();
    c.strokeStyle = "rgba(95,212,255,0.35)";
    c.setLineDash([4, 8]);
    c.beginPath(); c.arc(hx, hy, jr, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);

    // Systems.
    const labels = scale > 22;
    const corsairs = new Set((opts.corsairs?.() ?? []).map((b) => b.at)), ruins = new Map((opts.ruins?.() ?? []).map((r) => [r.at, r.got]));
    const wanted = opts.wanted?.() ?? null;
    for (const world of u.worlds) {
      const [x, y] = screenOf(world);
      if (x < -60 || y < -60 || x > w + 60 || y > h + 60) continue;
      const d = parsecs(here, world);
      const near = d <= opts.jump;
      const p = world.profile;
      const col = colourIn(view, world, u);
      const zoomed = Math.min(1.4, Math.max(0.6, scale / 34));
      const size = (view === "political" ? popSize(world) : PORT_SIZE[p.starport] ?? 2.6) * zoomed;
      const g = c.createRadialGradient(x, y, 0, x, y, size * 5);
      g.addColorStop(0, col + (near ? "cc" : "70"));
      g.addColorStop(1, col + "00");
      c.fillStyle = g;
      c.beginPath(); c.arc(x, y, size * 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = col;
      c.globalAlpha = near ? 1 : 0.7;
      c.beginPath(); c.arc(x, y, size * 0.62, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
      if (world.zone === "A" || world.zone === "R") {
        c.strokeStyle = world.zone === "A" ? "rgba(255,190,80,0.75)" : "rgba(255,80,80,0.85)";
        c.beginPath(); c.arc(x, y, MARK_DOT * zoomed * 3, 0, Math.PI * 2); c.stroke();
      }
      if (world.pbg.gasGiants > 0) {
        c.fillStyle = "rgba(200,220,255,0.65)";
        c.beginPath(); c.arc(x + MARK_DOT * zoomed * 2.4, y - MARK_DOT * zoomed * 2.1, Math.max(1.2, MARK_DOT * zoomed * 0.38), 0, Math.PI * 2); c.fill();
      }
      // Its bases (bases.ts): a naval base's star top left, a scout base's triangle bottom left. The marks' size and how
      // far out they sit go by the zoom alone (markPx), so they are the same at every world.
      const bases = basesAt(world), mark = markPx(scale), off = Math.max(mark * 0.55, MARK_DOT * zoomed * 2.4);
      if (bases.length) {
        const fs = mark;
        c.font = `${fs}px Segoe UI Symbol, Segoe UI, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.globalAlpha = near ? 1 : 0.75;
        for (const b of bases) {
          c.fillStyle = BASE_INK[b.kind];
          c.fillText(b.kind === "naval" ? "★" : "▲", x - off, b.kind === "naval" ? y - off * 0.85 : y + off * 0.85);
        }
        c.globalAlpha = 1;
        c.textBaseline = "alphabetic";
      }
      // A Warning out on us there, or wanted there by extradition (the user's, 13 December 2026): bottom right.
      if (wanted?.(world)) {
        c.font = `${mark + 2}px Segoe UI Symbol, Segoe UI, sans-serif`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillStyle = WANTED_INK;
        c.fillText("⚠", x + off, y + off * 0.85);
        c.textBaseline = "alphabetic";
      }
      if (labels || near) {
        const fs = Math.max(10, Math.min(14, scale * 0.34));
        const ty = y + MARK_DOT * zoomed * 2 + Math.max(10, scale * 0.36);
        // A world of a billion or more (population digit 9 up) in capitals, as Traveller maps write it, and heavier
        // so it still reads for anyone who finds capitals hard going. Only the label: the name keeps its own case.
        const loud = p.population >= LOUD_FROM;
        const label = loud ? world.name.toUpperCase() : world.name;
        c.font = `${loud ? "700 " : ""}${fs}px Segoe UI, sans-serif`;
        c.letterSpacing = loud ? "0.5px" : "0px";
        c.textAlign = "center";
        c.fillStyle = near ? "#cfe8ff" : "rgba(160,190,215,0.62)";
        c.fillText(label, x, ty);
        // The starport class, in its own colour, after the name.
        const half = c.measureText(label).width / 2;
        c.letterSpacing = "0px";
        c.font = `700 ${fs}px Segoe UI, sans-serif`;
        c.textAlign = "left";
        c.fillStyle = PORT_INK[p.starport] ?? "#9fb3c8";
        c.globalAlpha = near ? 1 : 0.75;
        c.fillText(p.starport, x + half + fs * 0.35, ty);
        // A corsair base we found there: a violet diamond after the starport letter (the user's, 4 December 2026).
        let after = x + half + fs * 0.35 + c.measureText(p.starport).width + fs * 0.3;
        if (corsairs.has(world.at)) {
          c.fillStyle = CORSAIR_INK;
          c.font = `${fs}px Segoe UI Symbol, Segoe UI, sans-serif`;
          c.fillText("◆", after, ty);
          after += c.measureText("◆").width + fs * 0.2;
        }
        if (ruins.has(world.at)) { c.fillStyle = ruins.get(world.at) ? RUIN_MARK.spent : RUIN_MARK.ink; c.font = `700 ${fs}px Segoe UI, sans-serif`; c.fillText(RUIN_MARK.glyph, after, ty); after += c.measureText(RUIN_MARK.glyph).width + fs * 0.2; }
        // What else is there (installations.ts), an army and a defence base with the one mark between them.
        c.font = `${fs}px Segoe UI Symbol, Segoe UI, sans-serif`;
        for (const m of new Set(installationsAt(world).map((x) => INSTALLATION_MARK[x.kind].glyph))) { c.fillStyle = Object.values(INSTALLATION_MARK).find((x) => x.glyph === m)!.ink; c.fillText(m, after, ty); after += c.measureText(m).width + fs * 0.2; }
        c.globalAlpha = 1;
      }
    }
    c.textAlign = "start";
  };

  const draw = (now: number) => {
    if (dirty) { drawLayer(); dirty = false; }
    const t = now / 1000;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(layer, 0, 0, w, h);

    // The plotted course.
    if (course && course.length > 1) {
      ctx.strokeStyle = course.length === 2 ? "#5fd4ff" : "#ffc96b";
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -t * 24;
      ctx.beginPath();
      course.forEach((s, i) => { const [x, y] = screenOf(s); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      for (const s of course.slice(1, -1)) {
        const [x, y] = screenOf(s);
        ctx.strokeStyle = "rgba(255,201,107,0.8)";
        ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // A mission's systems: each hex outlined in the mission colour (missionplay.ts).
    const marked = new Set((opts.marks?.() ?? []).map((m) => m.at));
    if (marked.size) {
      ctx.strokeStyle = "#ffa040";
      ctx.lineWidth = 1.5;
      for (const at of marked) {
        const s = u.byHex.get(at);
        if (!s) continue;
        const [x, y] = screenOf(s), r = scale * 0.92;
        ctx.beginPath();
        for (let k = 0; k <= 6; k++) { const a = (k * Math.PI) / 3; if (k) ctx.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); else ctx.moveTo(x + r, y); }
        ctx.stroke();
      }
      ctx.lineWidth = 1;
    }

    for (const s of [hover, target]) {
      if (!s) continue;
      const [x, y] = screenOf(s);
      ctx.font = "600 13px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      // In the Political view, who holds it too.
      const holder = s.holder ?? u.allegianceNames.get(s.allegiance) ?? (s.allegiance && !s.allegiance.startsWith("Na") ? s.allegiance : "Non-aligned");
      // And its bases by name: "Regina · Naval Base, Scout Base".
      const why = opts.wanted?.()(s);
      const named = [...basesAt(s).map((b) => b.title), ...installationsAt(s).map((x) => (x.kind === "research" ? x.name.replace(/^the .*/, "research station") : INSTALLATION_MARK[x.kind].name.toLowerCase())), ...(ancientSite(s) ? ["a site of the Ancients"] : []), ...((opts.corsairs?.() ?? []).some((b) => b.at === s.at) ? ["a corsair base (found)"] : []), ...(opts.ruins?.() ?? []).filter((r) => r.at === s.at).map((r) => `ruins (${r.got ? "empty" : "found"})`), ...(why ? [why] : [])].join(", ");
      const text = (view === "political" ? `${s.name} (${holder})` : s.name) + (named ? ` · ${named}` : "");
      ctx.fillStyle = "#ffffff";
      ctx.fillText(text, x, y - 14);
      ctx.textAlign = "start";
    }

    // The ship pulses.
    const [hx, hy] = screenOf(here);
    const p = (Math.sin(t * 2.5) + 1) / 2;
    ctx.strokeStyle = `rgba(255,255,255,${0.4 + p * 0.5})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(hx, hy, 10 + p * 4, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1;

    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  const nearest = (e: MouseEvent): World | null => {
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best: World | null = null, bd = Math.max(10, scale * 0.7);
    for (const s of u.worlds) {
      const [x, y] = screenOf(s);
      const d = Math.hypot(x - mx, y - my);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  };

  let drag: { x: number; y: number; moved: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (drag && e.buttons & 1) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      drag.x = e.clientX; drag.y = e.clientY;
      cx -= dx / scale; cy -= dy / scale;
      dirty = true;
      return;
    }
    hover = nearest(e);
    canvas.style.cursor = hover ? "pointer" : "grab";
  });
  canvas.addEventListener("pointerup", (e) => {
    const wasDrag = drag && drag.moved > 5;
    drag = null;
    if (wasDrag) return;
    const s = nearest(e);
    target = s && s !== here ? s : null;
    course = target ? courseTo(target) : null;
    opts.onSelect(target, course);
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    // Zoom about the pointer.
    const wx = cx + (mx - w / 2) / scale, wy = cy + (my - h / 2) / scale;
    scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale * Math.pow(1.0015, -e.deltaY)));
    cx = wx - (mx - w / 2) / scale; cy = wy - (my - h / 2) / scale;
    dirty = true;
    showZoom();
  }, { passive: false });

  return {
    dispose() { lastView = { at: here.at, cx, cy, scale }; cancelAnimationFrame(raf); clearTimeout(heldTimer); ro.disconnect(); canvas.remove(); key.remove(); views.remove(); tools.remove(); },
    select(s, centre = false) {
      target = s && s !== here ? s : null;
      course = target ? courseTo(target) : null;
      if (target && centre) [cx, cy] = placed(target);
      dirty = true;
      opts.onSelect(target, course);
    },
    setHere(next) {
      here = next;
      [cx, cy] = placeOf(here);
      target = null; course = null;
      dirty = true;
    },
  };
}
