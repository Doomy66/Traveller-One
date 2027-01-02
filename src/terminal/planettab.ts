/**
 * Sensors' Planet and Belt tabs: the world or belt the ship is at, its scan, and landing sites.
 */
import { pickForPiloting } from "./pilotmap";
import { esc } from "../shared/text";
import type { GameState } from "../shared/game";
import { beltScanCheck, beltMainHtml, prospectHtml } from "./prospectview";
import { S } from "./session";
import { kitOf, fieldOf, fieldPlace, seekField, scanField, beltScanOf, fieldLoc, siteHere, type Pace } from "../shared/prospect";
import { SHIP } from "../shared/ship";
import type { Body } from "../shared/bodies";
import { landingTarget, searchDMs, searchSite, searchStop, type LandingMark, townKm } from "../shared/landing";
import { V } from "./view";
import { heightOver, ourState, systemAtStart } from "../shared/whereabouts";
import { savedWorldOf, type Universe, type World } from "../shared/universe";
import { planetHere, planetHtml, planetShown, probeSpot, drawPlanetMap, notesOf, showScans, showFoundBases, placesOf, baseOf, planetSideHtml, chartedHtml, bodiesHtml, type ScanView, type LandingView } from "./planetview";
import { hiddenBaseBody } from "../shared/corsair";
import { chartedPlaces, placesAt, placesOut } from "../shared/sitejobs";
import { chartedSpots, findLanding, placeAndGo, wireGoIn } from "./raidview";
import { cannotLandOn, wildRiskOn } from "../shared/course";
import { lawBarsWild } from "../shared/refuel";
import { ORBIT_KM } from "../shared/travel";
import { AU_KM } from "@planethex/gen/jump";
import { atSensors, lastScan, scanBody } from "../shared/scan";
import { totalDM } from "../shared/skills";
import { courseButton, siteLoc, setCourse } from "./helm";
import { atStation } from "./atstation";
import { writeGame } from "../shared/store";
import type { StarSystem } from "@planethex/gen/system";
import { writeLive } from "./html";
import type { Desk } from "./desk";
import { siteHtmlNow, wireSite, beltLogHtml } from "./beltview";

/** The body picked in this system (view.ts), if any: one picked in another is no pick here. */
const pickHere = (g: GameState): string | null => (V.planetPick?.at === g.at ? V.planetPick.body : null);

/** A landing site being read off the Planet map (landing.ts), until the worker answers. */
let markReading = false;

/** Mark a found corsair base's landing field for the pilot: a prepared pad, Routine (6+). */
function markBase(at: string, b: Body, x: number, y: number): void {
  if (!S.game) return;
  const mark: LandingMark = { at, body: b.key, name: b.name, x, y, target: 6, base: true, water: false, iced: false, aboveM: 0, riseM: 0 };
  writeGame({ ...S.game, ship: { ...S.game.ship, mark } });
}

/**
 * The belt the ship is at, if any: the Belt tab is there only then, beside the Planet tab, which keeps to the world
 * (the user's, 10 December 2026: at a main-world belt the two on one tab were cluttered).
 */
export function beltBody(u: Universe): Body | null {
  try {
    const g = S.game!;
    if (g.ship.jump) return null;
    const { bodies } = systemAtStart(g, u), b = planetHere(g, bodies);
    if (b.kind !== "belt") return null;
    // Anywhere at it: its port, its field, a site, or elsewhere on its ring. Each belt has its own field and sites.
    return b;
  } catch { return null; }
}

/** Marks a landing site at a point of the Planet map (set while the Planet tab is drawn), `near` a settlement if it is one. */
let markSpot: (x: number, y: number, near?: string) => void = () => {};

/** The Planet tab: the world the ship is at or bound for, or the one picked, its map drawn by the surface worker as soon as it is ready. */
export function planetSheet(d: Desk): void {
  const { u, here, sheet } = d;
  const g = S.game!, { system, bodies } = systemAtStart(g, u);
  sheet.innerHTML = planetHtml(u, here, g, system, bodies, pickHere(g));
  const shown = planetShown(g, bodies, pickHere(g));
  // A landing site (landing.ts): the ground read at a point of the map and marked for the pilot; `near`, a settlement's.
  markSpot = (x, y, near) => {
    markReading = true; d.showSide();
    void probeSpot(shown, system, x, y).then((t) => {
      markReading = false;
      if (!t || !S.game) { d.showSide(); return; }
      const mark: LandingMark = { ...t, at: here.at, body: shown.key, name: shown.name, x, y, target: landingTarget(t), ...(near ? { near } : {}) };
      writeGame({ ...S.game, ship: { ...S.game.ship, mark } });
      d.redraw();
    });
  };
  // A click on the map reads the ground there and marks it for the pilot.
  const m = g.ship.mark, marked = m && m.at === here.at && m.body === shown.key ? { x: m.x, y: m.y } : null;
  const hb = hiddenBaseBody(here, bodies);
  // Ruins found, and jobs on foot out in the wilds: where they are is read off the ground once, and kept.
  const out = placesOut(g, shown.key), unread = out.find((q) => q.site.x === undefined);
  if (unread) void findLanding(unread, shown, system).then((found) => { if (found) d.redraw(); });
  drawPlanetMap(sheet, g, system, bodies, pickHere(g), notesOf(shown.seed ? savedWorldOf(u, here, shown.seed) : undefined), {
    mark: marked,
    base: hb?.key === shown.key,
    places: out,
    charted: chartedSpots(chartedPlaces(here, bodies).filter((c) => c.body.key === shown.key), system, () => { if (V.sensorsSheet === "planet") d.redraw(); }),
    // Landed on it: at the spot marked (landing.ts) or at its starport; at the water's edge or on the ice, nowhere kept.
    ship: !g.ship.trip && g.ship.loc.mode === "landed" && planetHere(g, bodies) === shown ? (g.ship.loc.spot ?? (g.ship.loc.site ? null : "port")) : null,
    onPick: cannotLandOn(shown) ? undefined : (x, y, onBase, near) => {
      // A click on a found base's diamond marks its landing field (planetview.ts).
      if (onBase) { markBase(here.at, shown, x, y); d.redraw(); return; }
      if (lawBarsWild(shown)) return;
      markSpot(x, y, near);
    },
  });
}

/** How the ship's sensors stand to a body: its scan, and the landing site marked on it. */
function viewsOf(d: Desk, g: GameState, system: StarSystem, bodies: Body[], shown: Body): { scan: ScanView; landing: LandingView } {
  const { u, here } = d;
  const seed = shown.seed ?? "", { who, dms } = atSensors(g, S.crew, ["INT", "EDU"]), km = heightOver(g, system, bodies, shown);
  // Scanned from orbit or further out, never closer: docked at its highport is in orbit; landed on it, or on the way
  // down below orbit, is too close.
  const loc = g.ship.loc, docked = !g.ship.trip && loc.mode === "docked" && planetHere(g, bodies) === shown;
  const scan: ScanView = {
    notes: notesOf(seed ? savedWorldOf(u, here, seed) : undefined),
    last: lastScan(g.ship.scans, seed, g.date),
    busy: (g.ship.busy?.tasks ?? []).some((t) => t.scan?.seed === seed),
    km, close: !docked && km < ORBIT_KM / 2,
    op: who, dm: totalDM(dms),
  };
  const m = g.ship.mark, foundBase = (g.ship.corsairs ?? []).find((c) => c.at === here.at && c.body === shown.key);
  const landing: LandingView = {
    mark: m && m.at === here.at && m.body === shown.key ? m : null, reading: markReading, cannot: cannotLandOn(shown) ?? lawBarsWild(shown),
    base: foundBase ? { date: foundBase.date, at: shown.seed ? baseOf(shown.seed) : null } : null,
    places: placesOut(g, shown.key),
    // The search round the mark (landing.ts): made flying over the world, from orbit or lower, not from the ground.
    search: searchStop(g, km),
    searchDM: totalDM(searchDMs(g, S.crew, m?.searches).dms),
    ...(m && !m.base && !m.site && m.at === here.at && m.body === shown.key ? { risk: wildRiskOn(g, S.crew, u, shown.key, m.target) } : {}),
  };
  return { scan, landing };
}

/** What the map has since found out, kept with the game: a landing's town, and a found base's landing field. */
function keepFound(here: World, g: GameState, shown: Body): void {
  const foundBase = (g.ship.corsairs ?? []).find((c) => c.at === here.at && c.body === shown.key);
  // Landed at a settlement's mark before the town went with the landing: given it now the scan's people are known.
  const sp = g.ship.loc.spot, mk0 = g.ship.mark;
  if (!g.ship.trip && g.ship.loc.mode === "landed" && sp && !sp.town && !sp.base && mk0?.near && g.ship.loc.body === shown.key && shown.seed
    && Math.abs(mk0.x - sp.x) < 1e-6 && Math.abs(mk0.y - sp.y) < 1e-6) {
    const people = placesOf(shown.seed)?.find((p) => p.name === mk0.near)?.people;
    if (people !== undefined) writeGame({ ...g, ship: { ...g.ship, loc: { ...g.ship.loc, spot: { ...sp, town: { name: mk0.near, people, km: townKm(mk0) } } } } });
  }
  // A base found before the map had placed it: its landing field kept with it now, for Piloting.
  const pad = foundBase && foundBase.x === undefined && shown.seed ? baseOf(shown.seed)?.[0] : undefined;
  if (pad) writeGame({ ...g, ship: { ...g.ship, corsairs: (g.ship.corsairs ?? []).map((c) => (c === foundBase ? { ...c, x: pad[0], y: pad[1] } : c)) } });
}

/** Prospecting for a new field, in the lower strip (prospect.ts seekField). */
function wireProspect(root: HTMLElement, shown: Body, u: Universe): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-prospect]")) b.addEventListener("click", () => {
    writeGame(seekField(S.game!, S.crew, shown, systemAtStart(S.game!, u).bodies, b.dataset.prospect as Pace));
  });
}

/** Scanning the field for sites: the page's button, until the field has its sites. */
function wireScan(root: HTMLElement, shown: Body): void {
  for (const b of root.querySelectorAll<HTMLButtonElement>("button[data-beltscan]")) b.addEventListener("click", () => {
    writeGame(scanField(S.game!, S.crew, shown));
  });
}

/** The Belt tab's page: the field, its sites, and the work at the one the ship is by. */
function beltPage(d: Desk, g: GameState, system: StarSystem, bodies: Body[], shown: Body): void {
  const { u, sheet } = d;
  const centre = ourState(g, system, bodies, shown.key).p;
  // A belt (prospect.ts): the scan at the console on the right; its sites, to travel to, and the site the ship is at,
  // with its survey and mining, on the page (planetview.ts's .belt-work). One that isn't the main world has nothing else.
  // The belt's field now (prospect.ts), and how far the ship is from it: the scan is made within reach of it.
  const field = fieldOf(g, shown), fp = fieldPlace(shown, field.arc);
  const fieldKm = Math.hypot(shown.x + centre[0] / AU_KM - fp.x, shown.y + centre[1] / AU_KM - fp.y) * AU_KM;
  // The best aboard by INT or EDU, whichever serves them better (prospect.ts scanDMs).
  const scanCheck = beltScanCheck(g, shown, kitOf(g, S.crew), S.crew);
  const work = sheet.querySelector<HTMLElement>(".belt-work");
  const away = !!g.ship.trip || fieldKm > 10_000, beltScan = beltScanOf(g, g.at, shown.key);
  if (work && writeLive(work, beltMainHtml(g, shown, fieldKm, (s) => courseButton(siteLoc(shown, s, beltScan), `Travel to ${esc(s.name)}`, `data-flysite="${esc(s.id)}"`),
    away ? courseButton(fieldLoc(shown, field), `Travel to ${esc(field.name)}`, `data-flyfield="1"`) : "",
    siteHere(g)?.scan.body === shown.key ? siteHtmlNow(g) : "", scanCheck, prospectHtml(g, shown, S.crew)))) {
    for (const b of work.querySelectorAll<HTMLButtonElement>("button[data-flysite]")) b.addEventListener("click", () => {
      const sc = beltScanOf(S.game!, S.game!.at, shown.key), s = sc?.sites.find((x) => x.id === b.dataset.flysite);
      if (s) setCourse(siteLoc(shown, s, sc));
    });
    work.querySelector<HTMLButtonElement>("button[data-flyfield]")?.addEventListener("click", () => setCourse(fieldLoc(shown, fieldOf(S.game!, shown))));
    wireScan(work, shown);
    wireProspect(work, shown, u);
    wireSite(work);
  }
}

/** The Planet and Belt tabs' right panel and lower strip. */
export function planetSide(d: Desk): void {
  const { u, here, side, status } = d;
  const g = S.game!, { system, bodies } = systemAtStart(g, u), belting = V.sensorsSheet === "belt";
  const shown = (belting ? beltBody(u) : null) ?? planetShown(g, bodies, pickHere(g));
  // The detailed scan (scan.ts): the worlds whose scan holds show their settlements on the map.
  showScans(bodies.filter((b) => b.seed && lastScan(g.ship.scans, b.seed, g.date)?.holds).map((b) => b.seed!));
  // Hidden corsair bases found here (corsair.ts): on the map for good.
  showFoundBases((g.ship.corsairs ?? []).filter((c) => c.at === here.at).map((c) => c.seed));
  // After the page is drawn: a write redraws the station, and this is in the middle of drawing it.
  queueMicrotask(() => { if (S.game && S.game.at === g.at && !S.game.ship.jump) keepFound(here, S.game, shown); });
  const { scan, landing } = viewsOf(d, g, system, bodies, shown);
  if (belting && shown.kind === "belt") beltPage(d, g, system, bodies, shown);
  const charted = chartedPlaces(here, bodies), there = charted.filter((c) => c.body.key === shown.key), at = chartedSpots(there, system, () => d.showSide());
  const sideHtml = belting ? `<h2>Sensors</h2>${beltLogHtml(g, shown.name)}`
    : planetSideHtml(u, here, g, shown, SHIP.fuelScoops, system, bodies, scan, landing, atStation("sensors"),
      placesAt(g, shown.key).filter((q) => q.site.from !== "wild").map((q) => placeAndGo(q, bodies)).join("") + chartedHtml(there.map((c) => at.find((x) => x.seed === c.seed) ?? c)));
  if (writeLive(side, sideHtml)) {
    wireGoIn(side);
    // Scan a belt for deposits: the sites it finds along the belt, and the task chain DM its mining takes.
    wireScan(side, shown);
    // A settlement picked to land near: the ground there marked, so the sensors can search round it.
    for (const btn of side.querySelectorAll<HTMLButtonElement>("button[data-landnear]")) btn.addEventListener("click", () => {
      const [x, y] = btn.dataset.landnear!.split(",").map(Number);
      if (Number.isFinite(x) && Number.isFinite(y)) markSpot(x!, y!, btn.dataset.name);
    });
    side.querySelector<HTMLButtonElement>("#mark-base")?.addEventListener("click", () => {
      const at = shown.seed ? baseOf(shown.seed)?.[0] : undefined;
      if (!at || !S.game) return;
      markBase(here.at, shown, at[0], at[1]);
      d.redraw();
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
      d.redraw();
    });
    side.querySelector<HTMLButtonElement>("#scan")?.addEventListener("click", () => {
      writeGame(scanBody(S.game!, S.crew, here, shown, bodies, baseOf(shown.seed ?? "")?.[0]));
    });
  }
  // The system's bodies to pick from, on the Planet tab (on the Belt tab a pick would change the other tab); on the
  // Belt tab, prospecting for a new field.
  const lower = belting && shown.kind === "belt" ? "" : S.game!.ship.jump ? `<p class="note">In Jump Space.</p>` : belting ? "" : bodiesHtml(S.game!, bodies, shown, charted);
  if (writeLive(status, lower)) {
    for (const li of status.querySelectorAll<HTMLElement>("li[data-body]")) li.addEventListener("click", () => { const body = li.dataset.body!; V.planetPick = { at: S.game!.at, body }; pickForPiloting(S.game!, body); d.redraw(); });
  }
}
