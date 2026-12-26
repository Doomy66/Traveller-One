import { type GameState } from "../shared/game";
import { errText } from "../shared/text";
import { GAME_KEY, WELCOME_KEY, GALAXY_REV_KEY, SETTINGS_KEY } from "../shared/keys";
import * as B from "@babylonjs/core";
import { newScene } from "../ui/make";
import { STATIONS } from "../shared/stations";
import { LAYOUTS } from "./layouts";
import { bridgeOf } from "../shared/bridges";
import { buildSpace } from "./space";
import { buildConsoles, chairs, crewChairs, spareConsoles, setSpare, screenRedraw } from "./consoles";
import { seatCrew } from "./seated";
import { makePeople } from "./people";
import { merging } from "./merge";
import { seatsFor, roleStation, type Person } from "../shared/looks";
import { fetchGameSectors, loadUniverse } from "../shared/universe";
import { SHIP } from "../shared/ship";
import { surfaceWorker } from "./world";
import { bakeAo, registerBakedAo } from "./aovolume";
import { readSettings, writeSettings } from "../shared/settings";
import { canvas, loading, overlay, setView } from "./page";
import { DEV_OLD, reportToServer } from "./dev";
import { setupPicture } from "./picture";
import { frameRate, reportPerf } from "./perf";
import { setupLook, setupStations } from "./look";
import { openStation, popUp, closeOverlay, startTerminal } from "./windows";
import { setHudRolls } from "./hud";
import { playOn } from "./loop";
import { setPaused } from "../shared/gameclock";
import { fastForwardNext } from "../shared/fastforward";
import { keepTime, onGame, readGame, writeGame } from "../shared/store";
import { sectorMissing } from "../shared/newgame";

async function main(): Promise<void> {
  reportToServer();
  keepTime();
  // The canvas has no alpha channel: nothing shows through it (the page behind is black), and an
  // opaque canvas is one less layer for the browser to blend. Nor has it anti-aliasing of its own: the scene is drawn
  // to the passes' own picture (picture.ts), smoothed there, and only the finished picture comes to the canvas.
  // Before any material is made: the bridge's baked ambient shadowing reads through each of them (aovolume.ts).
  registerBakedAo();
  const engine = new B.Engine(canvas, false, { stencil: true, antialias: false, alpha: DEV_OLD.has("alpha"), powerPreference: "high-performance" }, true);
  const scene = newScene(engine);
  if (import.meta.env.DEV) (window as unknown as { __scene: B.Scene }).__scene = scene;

  // Image-based lighting from a CC0 hangar HDRI (Poly Haven), kept dim: it only
  // gives the metal something to reflect.
  const env = new B.HDRCubeTexture("assets/hdri/hangar_interior_1k.hdr", scene, 256, false, true, false, true);
  scene.environmentTexture = env;
  scene.environmentIntensity = 0.25;

  // The ship's bridge: by its size and whether it is a warship, or as chosen on the Settings tab.
  const layout = LAYOUTS[bridgeOf(SHIP, readSettings().bridge)];
  // In the captain's chair, looking forward.
  const camera = new B.UniversalCamera("eye", new B.Vector3(...layout.eye), scene);
  camera.inputs.clear();
  camera.minZ = 0.05;
  camera.maxZ = 20000;
  camera.fov = layout.view.fov;

  const t0 = performance.now();
  const stage = (s: string) => console.log(`[bridge] ${s} at ${(performance.now() - t0).toFixed(0)} ms`);
  merging.off = DEV_OLD.has("merge");
  surfaceWorker.off = DEV_OLD.has("worker");
  const space = await buildSpace(scene);
  if (DEV_OLD.has("order")) scene.setRenderingOrder(0, null);
  screenRedraw.together = DEV_OLD.has("screens");
  stage("space built");
  const shell = await layout.build(scene);
  stage(`room loaded: ${layout.id}`);
  const consoles = buildConsoles(scene, layout);

  // Interior lights, the bridge's own.
  const lights: B.PointLight[] = [];
  for (const lamp of layout.lamps) {
    const l = new B.PointLight(`lamp${lights.length}`, new B.Vector3(...lamp.at), scene);
    l.diffuse = B.Color3.FromHexString(lamp.colour);
    l.intensity = lamp.intensity;
    l.range = lamp.range ?? 9;
    // The window glass is near-perfectly smooth: lit by the lamps it shows each
    // one as a sharp highlight (twice, glass being drawn both sides), which read
    // as fixed stars on the window. It takes only its faint reflection of the
    // surroundings.
    l.excludedMeshes.push(...shell.glass);
    if (lamp.offCeiling && shell.ceiling) l.excludedMeshes.push(...shell.ceiling);
    if (lamp.onlyCeiling) {
      if (shell.ceiling?.length) l.includedOnlyMeshes = [...shell.ceiling];
      else l.setEnabled(false);
    }
    // Nor does it light anything outside (space.ts).
    if (!DEV_OLD.has("lamps")) space.keepInside(l);
    lights.push(l);
  }
  space.sun.excludedMeshes.push(...shell.glass);
  space.setInteriorSun(layout.sunlight === true);

  // Shadows from the sun through the windows. Glass and space cast none.
  // Only on a bridge that has the sun indoors (none does now): otherwise there is no shadow map to keep.
  const shadows = layout.sunlight === true ? new B.ShadowGenerator(2048, space.sun) : null;
  if (shadows) {
    shadows.usePercentageCloserFiltering = true;
    shadows.filteringQuality = B.ShadowGenerator.QUALITY_MEDIUM;
    shadows.bias = 0.0015;
    shadows.normalBias = 0.02;
  }
  // The crew at their consoles: Quaternius figures, or the plain ones made in code, or none (C switches).
  // Seated once the game (and so the crew) is known, below.
  // Spare consoles' chairs too: someone put at one sits there, and it works as their role's console.
  const people = makePeople(scene, [...crewChairs, ...spareConsoles.map((sp) => ({ chair: sp.chair, id: sp.seat }))], DEV_OLD.has("crew"));
  /** The crew into their chairs, and each spare console lit for whoever sits at it (or dark). */
  const seatAll = (crew: readonly Person[]) => {
    const seats = seatsFor(crew);
    for (const sp of spareConsoles) {
      const k = seats[sp.seat];
      setSpare(scene, sp, k === undefined ? null : roleStation(crew[k]!), layout.finish.screen);
    }
    return people.setCrew(crew);
  };
  const seated = seatCrew(scene, crewChairs);
  seated.setVisible(false);
  const CREW_MODES = ["people", "plain", "off"] as const;
  let crewMode: (typeof CREW_MODES)[number] = "people";
  const setCrew = (m: (typeof CREW_MODES)[number]) => { crewMode = m; people.setVisible(m === "people"); seated.setVisible(m === "plain"); };
  // The Settings tab's "Show the crew": on, the figures; off, empty chairs.
  let avatars = readSettings().showAvatars;
  setCrew(avatars ? "people" : "off");
  // For timing from the console while developing: __bridge.bench(frames) renders and waits for the GPU.
  if (import.meta.env.DEV) {
    (window as unknown as { __bridge: unknown }).__bridge = {
      crew: (m: (typeof CREW_MODES)[number]) => setCrew(m),
      scene,
      // For pictures to compare: the grain is random, so two frames never match with it on.
      still: () => { picture.pipeline.grainEnabled = false; screenRedraw.paused = true; },
      bench: (frames = 60) => {
        const gl = (engine as B.Engine)._gl as WebGL2RenderingContext;
        scene.render(); gl.finish();
        const t0 = performance.now();
        for (let i = 0; i < frames; i++) { scene.render(); gl.finish(); }
        return (performance.now() - t0) / frames;
      },
    };
  }
  const glassSet = new Set(shell.glass);
  const casters = [...shell.casters, ...chairs, ...seated.meshes, ...consoles.flatMap((c) => c.meshes)].filter(
    (m) => !glassSet.has(m) && !(m.material?.metadata as { glass?: boolean } | undefined)?.glass,
  );
  if (shadows) for (const m of casters) shadows.addShadowCaster(m, false);
  // What does not move (not the crew), measured once for the ambient shadowing used when the screen-space pass is off.
  {
    const crew = new Set<B.AbstractMesh>(seated.meshes);
    bakeAo(scene, casters.filter((m) => !crew.has(m)));
  }
  space.sun.shadowMinZ = 1;
  space.sun.shadowMaxZ = 60;
  space.sun.autoUpdateExtends = false;
  const sh = layout.shadowHalf;
  space.sun.orthoLeft = -sh; space.sun.orthoRight = sh; space.sun.orthoTop = sh; space.sun.orthoBottom = -sh;

  // Allow more than four lights per material (sun, the lamps and the jump light), those made later too: the crew's,
  // loaded once they are known, took the first four and never the light of Jump Space.
  const lit = (m: B.Material) => {
    if (!(m instanceof B.PBRMaterial)) return;
    m.maxSimultaneousLights = Math.max(6, layout.lamps.length + 2);
    // Thin bright edges would sparkle from frame to frame.
    m.enableSpecularAntiAliasing = true;
  };
  scene.materials.forEach(lit);
  scene.onNewMaterialAddedObservable.add(lit);
  // The haze over a landing is miles out: nothing in the room is worked out for it.
  for (const m of [...shell.casters, ...shell.glass, ...chairs, ...consoles.flatMap((c) => c.meshes)]) m.applyFog = false;

  /**
   * With the game paused, or the terminal open over the bridge, nothing outside moves: a third of the frames will do, and
   * the graphics card cools. Not while the view is being turned, nor for a second after.
   */
  let touched = 0;
  for (const k of ["pointermove", "pointerdown", "wheel", "keydown"]) window.addEventListener(k, () => { touched = performance.now(); }, { passive: true });
  // Not in a fight, which holds the clock too: there is plenty moving in one.
  const still = (g: GameState | null | undefined) => g?.ship.pausedAt !== undefined && !(g.ship.combat && !g.ship.combat.outcome);
  let paused = still(readGame());
  onGame((g) => { paused = still(g); });
  const resting = () => (!overlay.hidden || paused) && performance.now() - touched > 1000;

  const picture = setupPicture(scene, engine, camera, layout, space, shadows, resting);
  // Changed on the terminal's Settings tab.
  window.addEventListener("storage", (e) => {
    if (e.key !== SETTINGS_KEY) return;
    const now0 = readSettings();
    if (now0.quality !== picture.quality) picture.set(now0.quality);
    picture.setAdaptive(now0.adaptiveQuality);
    if (now0.showAvatars !== avatars) { avatars = now0.showAvatars; setCrew(avatars ? "people" : "off"); }
    setHudRolls(now0.hudRolls);
    // Another bridge: build it afresh.
    if (bridgeOf(SHIP, now0.bridge) !== layout.id) location.reload();
  });

  const look = setupLook(scene, camera, consoles, layout.view);
  setView(look);
  setupStations(scene, consoles);

  const fps = frameRate(scene, engine, picture, () => crewMode);
  if (import.meta.env.DEV) reportPerf({ scene, engine, camera, layout, space, shell, consoles, lights, people, env, picture, fps, crewMode: () => crewMode, look });
  window.addEventListener("keydown", (e) => {
    // Held down, or with Ctrl and the like: not a shortcut (P held paused and unpaused thirty times a second).
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    // Typing in a box: the keys are the box's, not shortcuts.
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName))) return;
    if (e.key === "q" || e.key === "Q") {
      picture.set(picture.quality === "high" ? "medium" : picture.quality === "medium" ? "low" : "high");
      writeSettings({ ...readSettings(), quality: picture.quality });
    }
    if (e.key === "h" || e.key === "H") fps.toggle();
    if (e.key === "p" || e.key === "P") { const g = readGame(); if (g) writeGame(setPaused(g, g.ship.pausedAt === undefined)); }
    // F: fast-forward what comes next, or stop the fast-forward under way (fastforward.ts fastForwardNext).
    if (e.key === "f" || e.key === "F") { const g = readGame(), next = g && fastForwardNext(g); if (next) writeGame(next); }
    if (e.key === "c" || e.key === "C") setCrew(CREW_MODES[(CREW_MODES.indexOf(crewMode) + 1) % CREW_MODES.length]!);
    if (e.key === "Escape") closeOverlay();
    const st = STATIONS.find((s) => s.key === e.key);
    if (st) openStation(st.id);
  });

  stage("pipelines set up");
  // Render from the start so shaders compile; show the view once it is ready.
  let turn = 0;
  engine.runRenderLoop(() => { if (!resting() || ++turn % 3 === 0) scene.render(); });
  const notReady = setInterval(() => {
    const meshes = scene.meshes.filter((m) => !m.isReady(true)).map((m) => m.name);
    const textures = scene.textures.filter((t) => !t.isReady()).map((t) => t.name);
    console.warn(`[bridge] waiting on meshes=${meshes.slice(0, 8).join(",")} (${meshes.length}) textures=${textures.join(",")}`);
  }, 4000);
  await scene.whenReadyAsync();
  clearInterval(notReady);
  stage("scene ready");

  // The world outside: wherever the ship is, made by PlanetHex. Rebuilt when
  // the ship jumps (from either window).
  // A first run fetches the sector (universe.ts): what it is doing, over the bridge, until it is done or has failed.
  const note = document.createElement("div");
  note.className = "universe-note";
  note.hidden = true;
  document.body.append(note);
  const say = (t: string) => { note.textContent = t; note.classList.remove("failed"); note.hidden = false; };
  // No game yet (a first run, or after New game): the terminal sets one up (its sector, then the ship, date, place and
  // funds: terminal/newgame.ts newGameSetup), and the bridge waits for it, starting again once the game is written. The
  // terminal opens for it: its own window on a second monitor (or if Settings want one), else over the bridge.
  const settingUp = readGame() === null;
  if (settingUp) {
    say("Set up the new game on the terminal.");
    window.addEventListener("storage", (e) => { if (e.key === GAME_KEY && e.newValue) location.reload(); });
    void (async () => {
      const mode = readSettings().terminal;
      if (window.traveller && mode !== "popup" && (mode === "window" || await window.traveller.hasSecondScreen())) {
        window.traveller.openTerminal(null, mode === "window");
        return;
      }
      // Over the bridge, the terminal says it all: the bridge's note would show through.
      note.style.display = "none";
      popUp(null, true);
    })();
  }
  // Just set up over the bridge (the terminal's newGameSetup left word in this tab's session): the terminal again, on
  // Settings, where it rolls the crew and opens on About. With the terminal in its own window, that window does it.
  if (!settingUp) {
    try {
      if (sessionStorage.getItem(WELCOME_KEY)) popUp("settings", true);
    } catch { /* no storage */ }
  }
  loadUniverse(say).then(async (u) => {
    if (settingUp) return;
    // The sectors the game names, fetched first where they aren't loaded (universe.ts fetchGameSectors): before anything
    // that reads the game starts.
    const got = await fetchGameSectors(u, localStorage.getItem(GAME_KEY), say).catch((err) => { console.warn("[bridge] game's sectors", err); return null; });
    if (got === "reload") { location.reload(); return; }
    // The ship's own sector couldn't be fetched (shared/newgame.ts sectorMissing): the game waits, never started with her put
    // round some other world. The terminal's Try again fetches it and marks the galaxy changed: then this starts afresh.
    const missing = got === null ? sectorMissing(u, localStorage.getItem(GAME_KEY)) : null;
    if (missing) {
      say(`The game needs the sector ${missing}, which couldn't be fetched from travellermap.com. Nothing in the game has changed: check the connection, then Try again on the terminal.`);
      window.addEventListener("storage", (e) => { if (e.key === GALAXY_REV_KEY) location.reload(); });
      return;
    }
    note.hidden = true;
    stage(`universe read: ${u.name}, ${u.worlds.length} worlds`);
    playOn(u, { scene, camera, layout, space, shell, consoles, lights, people, seatAll, say, unsay: () => { note.hidden = true; }, stage });
  }).catch((err) => {
    console.error("[bridge] universe", err);
    note.textContent = errText(err);
    note.classList.add("failed");
    note.hidden = false;
  });
  loading.remove();
  window.addEventListener("resize", () => engine.resize());
}

startTerminal();

main().catch((err) => {
  loading.textContent = `Failed to start: ${errText(err)}`;
  console.error(err);
});
