import { chooseSector } from "../ui/firstrun";
import { readCrew, writeCrew } from "../shared/crewstore";
import { peoplesAt } from "../shared/peoples";
import { hereOf } from "../shared/whereabouts";
import { GAME_KEY, GALAXY_REV_KEY, UNIVERSE_REV_KEY, SHIP_KEY, CREW_KEY, SETTINGS_KEY, WELCOME_KEY, MOVED_NOTE_KEY } from "../shared/keys";
import { STATIONS, SISTER_APPS, type SisterApp, type StationId } from "../shared/stations";
import { fetchGameSectors, joinKeptSectors, loadUniverse } from "../shared/universe";
import { type GameState } from "../shared/game";
import { SHIP } from "../shared/ship";
import { portraitOf, portraitStage } from "./portrait";
import { rollCrew } from "../shared/crew";
import { watchActIcons } from "./acticons";
import { resumeCombat } from "../shared/combat/game";
import { derelictOf, withFind } from "../shared/encounters";
import { frameShip, frameArea } from "./systemview";
import { S } from "./session";
import { appFiles } from "../shared/appfiles";
import { poolFunds, crewChanged, outThere, chaseTick, settle, type Screens, payday, waitWatch } from "../shared/tick";
import { V } from "./view";
import { showPay, togglePause, showWhere } from "./header";
import { keepHowOpen, typing } from "./html";
import { esc, errText } from "../shared/text";
import { current, show, switchTo, tabs, showMessage, content, embedded, setAsleep, PANELS, params, callCaptain, type Tab } from "./shell";
import { showWhyNot, linkStations } from "./whynot";
import { astrogation } from "./astrogation";
import { piloting } from "./piloting";
import { comms } from "./comms";
import { devFight } from "./training";
import { sensors } from "./sensors";
import { charGenReturned } from "./chargen";
import { admin } from "./admin";
import { engineering, shipBack } from "./engineering";
import { newGameSetup } from "./newgame";
import { settingsPanel } from "./settingspanel";
import { fastForwardNext, fastForwarding } from "../shared/fastforward";
import { watchTrips } from "../shared/arrive";
import { gameUnsaved, keepTime, writeGame, onGame, readGame } from "../shared/store";
import { startState, sectorMissing } from "../shared/newgame";
import { gameFixes, crewFixes } from "../shared/startfixes";
import { searchAreaHere } from "../shared/missionplay";
import { SETTINGS_INK } from "./inks";

keepTime();
const closeBtn = document.getElementById("close") as HTMLButtonElement;
document.getElementById("shipname")!.innerHTML = `${esc(SHIP.type.toUpperCase())} <b>${esc(SHIP.name.toUpperCase())}</b>`;
// A new ship or universe, chosen in either window: start again from it.
window.addEventListener("storage", (e) => { if (e.key === SHIP_KEY || e.key === UNIVERSE_REV_KEY) location.reload(); });
// The whole galaxy grown by the bridge (universe.ts growGalaxy): the new sectors joined here in place, and the station
// drawn again if it shows the map (Astrogation) or picks places from it (Settings).
window.addEventListener("storage", (e) => {
  if (e.key !== GALAXY_REV_KEY || !S.universe) return;
  void joinKeptSectors(S.universe).then((joined) => { if (joined.length && (current === "astrogation" || current === "settings")) show(current); });
});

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
  b.style.setProperty("--c", SETTINGS_INK);
  b.innerHTML = `Settings<span class="key">0</span>`;
  b.addEventListener("click", () => show("settings"));
  tabs.append(b);
}
// Each big action button's icon, by what it does (acticons.ts).
watchActIcons(document.body);

// For checking portraits while developing.
if (import.meta.env.DEV) (window as unknown as { __portrait: unknown }).__portrait = (i: number) => portraitOf(S.crew[i]!);
if (import.meta.env.DEV) (window as unknown as { __portraitStage: unknown }).__portraitStage = portraitStage;

new MutationObserver(() => { showWhyNot(content); linkStations(content); keepHowOpen(content); }).observe(content, { childList: true, subtree: true });
content.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a.go");
  if (!a) return;
  e.preventDefault();
  if (a.dataset.go === "settings") show("settings"); else switchTo(a.dataset.go as StationId);
});

// PlanetHex and CharGen (the Where settings, the Crew tab): opened in the system's browser, or a new tab in a plain one.
document.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-app]");
  const which = btn?.dataset.app as SisterApp | undefined;
  if (!which || !(which in SISTER_APPS)) return;
  if (window.traveller?.openApp) window.traveller.openApp(which);
  else window.open(SISTER_APPS[which].url, "_blank", "noopener");
});

window.addEventListener("keydown", (e) => {
  // Typing in a box (tons, names, dates, a search): the keys are the box's, not shortcuts.
  if (typing(e)) {
    if (e.key === "Escape") (e.target as HTMLElement).blur();
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  const s = STATIONS.find((x) => x.key === e.key);
  if (s) switchTo(s.id);
  if (e.key === "0") show("settings");
  if (e.key === "p" || e.key === "P") togglePause();
  // F: fast-forward what comes next, or stop the fast-forward under way, as on the bridge.
  if ((e.key === "f" || e.key === "F") && S.game) { const next = fastForwardNext(S.game); if (next) writeGame(next); }
  if (e.key === "Escape" && embedded) parent.postMessage("close-terminal", "*");
});

if (embedded) {
  closeBtn.hidden = false;
  closeBtn.addEventListener("click", () => parent.postMessage("close-terminal", "*"));
}
window.traveller?.onStation((id) => show(id));
// Shown and hidden: by the bridge's pop-up (a station to show, or none), or with the terminal's own window.
if (embedded) {
  window.addEventListener("message", (e) => {
    const t = (e.data as { terminal?: { station: Tab | null; open: boolean } } | null)?.terminal;
    if (!t || e.source !== parent) return;
    if (t.station) show(t.station);
    setAsleep(!t.open);
  });
  parent.postMessage("terminal-ready", "*");
}
window.traveller?.onShown((shown) => setAsleep(!shown));

Object.assign(PANELS, { astrogation, piloting, comms, sensors, engineering, admin, settings: settingsPanel });
const initial = params.get("station") as Tab | null;
show(initial === "settings" || (initial && STATIONS.some((s) => s.id === initial)) ? initial : null);

/** What the tick shows here (tick.ts): a fight at Sensors, a find picked there, an encounter's report at Piloting. */
const screens: Screens = {
  fight: () => switchTo("sensors"),
  found: (id) => { V.sensorsTarget = id; },
  report: (r) => { V.eventResult = r; },
};

loadUniverse((t) => { V.universeNote = t; if (!S.universe) { content.className = "standby"; content.textContent = t; } }, chooseSector).then(async (u) => {
  S.universe = u;
  // No game saved yet (a first run, or after New game): it is set up first (newGameSetup), and the terminal starts
  // again once it is written.
  if (readGame() === null) { newGameSetup(u); return; }
  // The sectors the game names, fetched first where they aren't loaded (a saved game loaded into a galaxy begun afresh).
  try {
    const got = await fetchGameSectors(u, localStorage.getItem(GAME_KEY), (t) => { content.className = "standby"; content.textContent = t; });
    if (got === "reload") { location.reload(); return; }
  } catch (err) {
    // The ship's own sector (or her jump's or plot's) missing: the game waits, rather than start with her put round
    // some other world (shared/newgame.ts sectorMissing). Fetched on a retry, the bridge reloads too (GALAXY_REV_KEY).
    const missing = sectorMissing(u, localStorage.getItem(GAME_KEY));
    if (missing) {
      content.className = "standby";
      content.innerHTML = `<p>The game needs the sector ${esc(missing)}, which couldn't be fetched from travellermap.com (${esc(errText(err))}).</p>
        <p class="m">Nothing in the game has changed. Check the connection, then try again.</p>
        <p><button type="button" class="act" id="retry-sectors">Try again</button></p>`;
      content.querySelector("#retry-sectors")!.addEventListener("click", () => location.reload());
      return;
    }
    console.warn("[terminal] game's sectors", err);
  }
  S.game = startState(u);
  gameFixes(S, u);
  showWhere();
  // The crew: rolled once by Char-Gen from the game's seed, then kept.
  // Only a new game, with no crew stored at all, is crewed by Char-Gen: a crew that has been let go stays gone.
  const stored = readCrew(S.game.ship.crewSeed);
  S.crew = stored ?? [];
  if (!stored) {
    content.className = "standby";
    content.textContent = "Hiring the crew…";
    S.crew = (await rollCrew(S.game.ship.crewSeed, peoplesAt(u, hereOf(u, S.game)))).map((m) => ({ ...m, joined: S.game!.date }));
    writeCrew(S.game.ship.crewSeed, S.crew);
  }
  // Another ship design leaves posts vacant or crew without one: Admin deals with that, one person at a time. Nobody is
  // rolled for it here.
  crewFixes(S, !!stored);
  // Characters saved in the Char-Gen window come back here.
  appFiles()?.onCharGenReturned?.(charGenReturned);
  appFiles()?.onShipReturned?.(shipBack);
  // Paid from the bridge, some of the crew's pay is put by on their record there: read again here.
  window.addEventListener("storage", (e) => { if (e.key === CREW_KEY) { crewChanged(S); show(current); } });
  // Another ship design may hold less fuel.
  if (S.game.ship.fuel > SHIP.fuelCapacity) {
    S.game = { ...S.game, ship: { ...S.game.ship, fuel: SHIP.fuelCapacity, unrefined: Math.min(S.game.ship.unrefined ?? 0, SHIP.fuelCapacity) } };
    writeGame(S.game);
  }
  // A fight saved mid-way: brought up to the player's next choice (the pirates' moves played out).
  if (S.game.ship.combat) { S.game = { ...S.game, ship: { ...S.game.ship, combat: resumeCombat(S.game.ship.combat) } }; writeGame(S.game); }
  poolFunds(S);
  // What a write of the game runs, in the same order; again where hurt crew were seen to first (nothing hears the writes yet).
  if (!settle(S, screens)) settle(S, screens);
  payday(S);
  show(current);
  showPay();
  // Moved into empty space by a new universe file (moveInto): said once, now the terminal has reloaded, on Settings
  // where the file was loaded (and where she can be moved).
  const moved = sessionStorage.getItem(MOVED_NOTE_KEY);
  if (moved) { sessionStorage.removeItem(MOVED_NOTE_KEY); show("settings"); showMessage(moved, false); }
  // A pooling setting changed (from the settings page, when there is one): put in or pay back.
  window.addEventListener("storage", (e) => { if (e.key === SETTINGS_KEY) { poolFunds(S); show(current); } });
  // Developing: start a real pirate attack from the console (window.__pirates()).
  if (import.meta.env.DEV) (window as unknown as { __pirates: () => void }).__pirates = devFight;
  // Developing: a derelict sighted now, with its notice, as an encounter would (window.__derelict()).
  if (import.meta.env.DEV) (window as unknown as { __derelict: () => void }).__derelict = () => {
    const d = derelictOf(`${S.game!.at}|dev${Date.now() % 100000}`, S.game!.date, S.game!.at, { what: "a derelict" });
    S.game = withFind(S.game!, d);
    V.eventResult = { title: d.name, find: d.id, lines: [`On the sensors: ${d.what}, ${d.hurt}.`, "Close in on her to salvage her, or leave her be."] };
    writeGame(S.game);
    switchTo("piloting");
  };
  // Developing: pick a ship on Piloting's map by id, as a click on her would.
  if (import.meta.env.DEV) (window as unknown as { __pickContact: (id: string) => void }).__pickContact = (id) => { V.pilotContact = id; show(current); };
  // Developing: the game as the terminal holds it, and setting it (tests of the chase and the like).
  if (import.meta.env.DEV) Object.assign(window as unknown as Record<string, unknown>, { __universe: () => S.universe, __game: () => S.game, __setGame: (g: GameState) => { S.game = g; writeGame(g); show(current); } });
  // A game just set up (newGameSetup) opens on Settings' About tab (about.ts), once.
  try { if (sessionStorage.getItem(WELCOME_KEY)) { sessionStorage.removeItem(WELCOME_KEY); V.settingsTab = "about"; show("settings"); } } catch { /* no storage */ }
  // Piloting's map reframed once nothing is fast-forwarding (checked on every change of the game, and on the clock's
  // tick in case the last one runs out with nothing written). The user's, 12 December 2026: it zooms only for a new
  // destination. A course set frames the ship and where she's going (frameCourse). Arrived (a trip or a jump over),
  // it shows what she came for: the world she's at, or a search area big enough to see its patches. Only time skipped
  // (a wait, a task, a fast-forward stopped short), it recentres on her at the zoom it was left at.
  let frameDue: "arrive" | "follow" | null = null;
  const frameIfQuiet = (g: GameState) => {
    const f = fastForwarding(g);
    if (f.trip || f.jump || f.busy) return;
    const a = frameDue === "arrive" ? searchAreaHere(g, u) : null;
    if (a) frameArea(a); else frameShip(frameDue === "arrive");
    frameDue = null;
  };
  // While under way: the clock in the header, and the panel's countdown.
  watchTrips(() => S.game, () => { outThere(S, screens); chaseTick(S); waitWatch(S); if (S.game) callCaptain(S.game); payday(S); showWhere(); V.tickPanel?.(); if (frameDue && S.game) frameIfQuiet(S.game); });
  let toldUnsaved = false;
  // A jump, a trade or a repair, from either window: redraw the station.
  onGame((g) => {
    const before = S.game!;
    S.game = g;
    // No room to save in: said once where it is seen (not in a pop-up that's shut), until it saves again.
    if (!gameUnsaved()) toldUnsaved = false;
    else if (!toldUnsaved) toldUnsaved = showMessage("The game can't be saved: its storage is full or off. Nothing since is kept if you close it. Save it to a file now (Settings, The game).", true, true);
    callCaptain(g);
    // Piloting's map, now or when next shown, rather than left where it was (the user's, 6 December 2026); held until
    // nothing is fast-forwarding any more (9 December 2026: a scan done mid-trip left it recentring as the trip ran on).
    const due = (k: "arrive" | "follow") => { if (frameDue !== "arrive") frameDue = k; };
    const fastTrip = (t: GameState["ship"]["trip"]) => !!t && t.realMs < Math.round(t.hours * 3_600_000) * 0.99;
    const bt = before.ship.trip, gt = g.ship.trip;
    // Arrived (or stopped) at whatever speed, with no new course: what she came for. A jump over: the same.
    if (bt && !gt) due("arrive");
    // A fast-forwarded trip stopped short, running on in real time: only time skipped.
    else if (fastTrip(bt) && gt && gt.realStart === bt!.realStart && !fastTrip(gt)) due("follow");
    if (before.ship.jump && !g.ship.jump) due("arrive");
    // A fast-forwarded task done (a search sweep, a scan, a wait: the user's, 8 December 2026), with the ship where
    // she was: only time skipped.
    const ffKey = (x: GameState) => { const b = x.ship.busy; return b && b.ffUntil !== undefined ? `${b.originReal}|${b.ffUntil}` : ""; };
    const kb = ffKey(before);
    if (kb && (kb !== ffKey(g) || (g.ship.busy?.tasks.length ?? 0) < before.ship.busy!.tasks.length)) due("follow");
    if (frameDue) frameIfQuiet(g);
    if (!settle(S, screens)) return;
    payday(S);
    showWhere();
    if (before.at !== g.at || before.date !== g.date || before.hour !== g.hour || JSON.stringify(before.ship) !== JSON.stringify(g.ship)) show(current);
  });
}).catch((err) => {
  content.className = "standby";
  content.textContent = `Could not read the universe: ${errText(err)}`;
  console.error(err);
});
