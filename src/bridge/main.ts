import * as B from "@babylonjs/core";
import { routeStopsOf, ROUTE_TARGET_KEY } from "../shared/route";
import { rumourHud } from "../shared/patrons";
import { bodiesFor } from "../shared/bases";
import { gameNow } from "../shared/clock";
import { kmText } from "../shared/distance";
import { STATIONS, station, type StationId, type UpdateInfo } from "../shared/stations";
import { LAYOUTS } from "./layouts";
import { bridgeOf } from "../shared/bridges";
import { buildSpace } from "./space";
import { buildOutside, driveOutside } from "./outside";
import { buildConsoles, chairs, crewChairs, spareConsoles, setSpare, screenRedraw, showIndicator, type Console } from "./consoles";
import type { BridgeLayout } from "./layout";
import { seatCrew } from "./seated";
import { makePeople } from "./people";
import { ping, pingFor, stoppedHere } from "./ping";
import { deathsIn, showDeaths, type Known } from "./obituary";
import { merging } from "./merge";
import { mortgageDueNow, mortgageState, payMortgage } from "../shared/mortgage";
import { storedCrew, seatsFor, roleStation, isSpare, type Person } from "../shared/looks";
import { CREW_KEY } from "../shared/payroll";
import { fetchGameSectors, loadUniverse, subsectorOfWorld, systemOfWorld, growGalaxy, joinKeptSectors, GALAXY_REV_KEY, UNIVERSE_REV_KEY } from "../shared/universe";
import { SHIP, SHIP_KEY } from "../shared/ship";
import { payState, payCrew, readPayroll, owedText } from "../shared/payroll";
import { maintState, payMaintenance, applyFaults, overhauling, OVERHAUL_NOTICE_DAYS } from "../shared/upkeep";
import { marqueWait } from "../shared/marque";
import { hoursText } from "../shared/rules";
import { LURKING } from "../shared/lurk";
import { backgroundLeft, ffReaches, waitForBackground, tasksLeft, endTaskNow, fastForwardTo, refiningHours, waitForRefining, WAIT_REFINING, setPaused, readGame, fastForwarding, stopFastForward, withHud, fastForwardNext, HULL_LOSS, loanParked } from "../shared/game";
import { onGame, startState, sectorMissing, indicatorFor, writeGame, whenOf, watchTrips, later, now, jumpProgress, jumpRemainingMs, busyStations, NEW_GAME_KEY, GAME_KEY, type GameState } from "../shared/game";
import { surfaceWorker } from "./world";
import { bodyByKey, centreOf, isStation, type Body } from "../shared/bodies";
import { bodyAt, describe, destination, manoeuvre, progress, tripAlong, speedKms, phaseOf, fastForwardTrip, landingPaced } from "../shared/travel";
import { openWaitPicker, waitTick, carryOnWaiting, dropWait, whenText as waitWhen } from "../shared/waituntil";
import { buildRedAlert } from "./redalert";
import { bakeAo, registerBakedAo, setBakedAo } from "./aovolume";
import { buildSparks, sparksFor } from "./sparks";
import { BAND_NAME } from "../shared/combat/ships";
import { sosHud } from "../shared/sos";
import { dayOf } from "../shared/universe";
import { nearestFirst } from "./space";
import { buildJumpSpace, JUMP_STYLES } from "./jumpspace";
import { readSettings, writeSettings, paceMs, SETTINGS_KEY, type Quality } from "../shared/settings";
import { plainRolls } from "../shared/plainroll";

/** The Settings tab's "Show the rolls on the HUD": off, the HUD gives each check's outcome without its dice. */
let hudRolls = readSettings().hudRolls;
/** A later release on GitHub, found at start-up (Settings, Updates): on the HUD until dismissed. */
let update: UpdateInfo | null = null;
/** The download pressed: how to install it shown under the notice (the user's, 5 December 2026), until it is dismissed. */
let updateSteps = false;

/**
 * How to put the new version in place once it has downloaded. The game must be closed first (the installer can't
 * replace files it holds open), and the file isn't code-signed, so Windows SmartScreen stops it as a download from the
 * internet: More info, then Run anyway, or Unblock in the file's Properties. Saved games and settings are kept apart
 * from the program, in Electron's own folder, so neither way loses them.
 */
function updateStepsHtml(u: UpdateInfo): string {
  const file = `TravellerOne-${u.portable ? "Portable" : "Setup"}-${u.version}.exe`;
  const steps = u.portable
    ? [`When ${file} has downloaded, quit TravellerOne: close both windows.`,
      `Put ${file} where this copy's .exe is, and run it in its place (the old one can be deleted).`]
    : [`When ${file} has downloaded, quit TravellerOne: close both windows, and check Task Manager shows none still running.`,
      `Run ${file} from your Downloads folder.`];
  steps.push(`If Windows says "Windows protected your PC", click More info, then Run anyway. With no Run anyway: right-click the file, choose Properties, tick Unblock, press OK and run it again. Windows warns because the file isn't code-signed.`,
    "Your saved game, crew and settings are kept: they're stored apart from the program.");
  return `<ol class="updsteps">${steps.map((s) => `<li>${s}</li>`).join("")}</ol>`;
}

const canvas = document.getElementById("view") as HTMLCanvasElement;
const hud = document.getElementById("hud")!;
const label = document.getElementById("label")!;
const overlay = document.getElementById("overlay")!;
const overlayFrame = document.getElementById("overlay-frame") as HTMLIFrameElement;
const loading = document.getElementById("loading")!;
// Still powering up after 20 seconds: offer a way out.
setTimeout(() => {
  if (!loading.isConnected) return;
  const p = document.createElement("div");
  p.className = "loading-stuck";
  p.innerHTML = `This is taking a while. <button type="button">Reload</button> <span>(or press F5)</span>`;
  p.querySelector("button")!.addEventListener("click", () => location.reload());
  loading.append(p);
}, 20_000);
const where = document.getElementById("where")!;
const target = document.getElementById("target")!;

/**
 * Developing: VITE_OLD=lamps,order,... brings back the slower way of doing each named thing, to
 * measure it against the new (the profiler below switches some of them in turn while running).
 */
const DEV_OLD = new Set<string>(import.meta.env.DEV ? [String(import.meta.env.VITE_OLD ?? ""), new URLSearchParams(location.search).get("old") ?? ""].join(",").split(",").filter(Boolean) : []);
if (DEV_OLD.has("all")) for (const k of ["alpha", "lamps", "jumpLight", "order", "windows", "screens", "crew", "merge", "worker"]) DEV_OLD.add(k);
const startedOld = new Set(DEV_OLD);
const dev: { old: Set<string>; jumpLight: B.PointLight | null; warmed: boolean; holdWarm: boolean } = { old: DEV_OLD, jumpLight: null, warmed: false, holdWarm: import.meta.env.DEV && !!import.meta.env.VITE_PROFILE_NOWARM };


async function main(): Promise<void> {
  // The canvas has no alpha channel: nothing shows through it (the page behind is black), and an
  // opaque canvas is one less layer for the browser to blend. It keeps its own anti-aliasing:
  // without it High quality drew with heavy colour fringes (Medium and Low were unharmed).
  // Developing: the "[perf]" and "[bridge]" reports go to the dev server too, which keeps them in
  // node_modules/.perf.log (vite.config.ts), to be read without the terminal the server runs in.
  if (import.meta.hot) {
    const hot = import.meta.hot, log = console.log.bind(console);
    console.log = (...a: unknown[]) => {
      log(...a);
      if (typeof a[0] === "string" && (a[0].startsWith("[perf]") || a[0].startsWith("[bridge]"))) hot.send("t1:perf", a[0]);
    };
    // Errors too, and whether the window is being drawn at all (a covered one is not, and its timings mean nothing).
    const err = console.error.bind(console);
    console.error = (...a: unknown[]) => { err(...a); hot.send("t1:perf", `[error] ${a.map(String).join(" ").slice(0, 400)}`); };
    window.addEventListener("error", (e) => hot.send("t1:perf", `[error] ${e.message} (${e.filename.split("/").pop() ?? ""}:${e.lineno})`));
    window.addEventListener("unhandledrejection", (e) => hot.send("t1:perf", `[error] unhandled: ${String(e.reason).slice(0, 400)}`));
  }
  // Before any material is made: the bridge's baked ambient shadowing reads through each of them (aovolume.ts).
  registerBakedAo();
  const engine = new B.Engine(canvas, true, { stencil: true, antialias: true, alpha: DEV_OLD.has("alpha"), powerPreference: "high-performance" }, true);
  const scene = new B.Scene(engine);
  // The bridge does its own picking (setupStations), against the consoles alone: Babylon's own pick
  // of the whole scene on every move, press and release of the mouse found nothing anyone used.
  scene.skipPointerMovePicking = true;
  scene.skipPointerDownPicking = true;
  scene.skipPointerUpPicking = true;
  scene.clearColor = new B.Color4(0, 0, 0, 1);
  scene.ambientColor = new B.Color3(0.02, 0.02, 0.03);
  (window as unknown as { __scene: B.Scene }).__scene = scene;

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
  const seatAll = (crew: Person[]) => {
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
      still: () => { pipeline.grainEnabled = false; screenRedraw.paused = true; },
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

  // Allow more than four lights per material (sun, the lamps and the jump light).
  for (const m of scene.materials) if (m instanceof B.PBRMaterial) m.maxSimultaneousLights = Math.max(6, layout.lamps.length + 2);

  // Developing, VITE_GLOW=0.25,24: try another size and blur for the glow layer, to measure it.
  const tryGlow = import.meta.env.DEV && import.meta.env.VITE_GLOW ? String(import.meta.env.VITE_GLOW).split(",").map(Number) : null;
  const glowSize = tryGlow ? { ratio: tryGlow[0]!, kernel: tryGlow[1]! } : layout.glow;
  const glow = new B.GlowLayer("glow", scene, { mainTextureRatio: glowSize?.ratio ?? 0.25, blurKernelSize: glowSize?.kernel ?? 24 });
  glow.intensity = 0.55;
  for (const m of space.excludeFromGlow) glow.addExcludedMesh(m);
  glow.addExcludedMesh(space.planet);

  const ssao = new B.SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [camera]);
  ssao.radius = 0.6;
  ssao.totalStrength = 1.1;
  ssao.samples = 16;
  ssao.expensiveBlur = true;
  ssao.maxZ = 40;

  const pipeline = new B.DefaultRenderingPipeline("post", true, scene, [camera]);
  pipeline.samples = 4;
  pipeline.bloomEnabled = true;
  pipeline.bloomThreshold = 0.85;
  pipeline.bloomWeight = 0.35;
  pipeline.bloomKernel = 64;
  pipeline.bloomScale = 0.5;
  pipeline.imageProcessingEnabled = true;
  pipeline.imageProcessing.toneMappingEnabled = true;
  pipeline.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  pipeline.imageProcessing.exposure = layout.exposure;
  pipeline.imageProcessing.contrast = 1.12;
  pipeline.imageProcessing.vignetteEnabled = true;
  pipeline.imageProcessing.vignetteWeight = 1.6;
  pipeline.chromaticAberrationEnabled = true;
  pipeline.chromaticAberration.aberrationAmount = 6;
  pipeline.grainEnabled = true;
  pipeline.grain.intensity = 5;
  pipeline.grain.animated = true;

  let quality: Quality = "high";
  let ssaoOn = true;
  /**
   * What is given up, in order, while the frame rate is low (the T600 under its power limit, say), for each quality:
   * the ambient shadowing, the four-sample anti-aliasing (the cheap kind instead), then the picture drawn smaller and
   * stretched, by this much. `eased` is how many of them are given up now.
   */
  const easeSteps = (q: Quality): ("ssao" | "msaa" | number)[] => q === "high" ? ["ssao", "msaa", 1.15, 1.3, 1.5] : q === "medium" ? [1.15, 1.3, 1.5] : [1.2, 1.4];
  let eased = 0, adaptive = readSettings().adaptiveQuality;
  const applyQuality = (q: Quality) => {
    quality = q;
    const hi0 = q === "high", lo = q === "low";
    const given = easeSteps(q).slice(0, eased);
    const hi = hi0 && !given.includes("ssao"), msaa = hi0 && !given.includes("msaa");
    const smaller = given.reduce<number>((s, x) => (typeof x === "number" ? x : s), 1);
    if (shadows) {
      shadows.mapSize = hi0 ? 2048 : 1024;
      shadows.filteringQuality = hi0 ? B.ShadowGenerator.QUALITY_MEDIUM : B.ShadowGenerator.QUALITY_LOW;
    }
    space.setShadowsAllowed(!lo);
    if (hi !== ssaoOn) {
      if (hi) scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline("ssao", camera);
      else scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline("ssao", camera);
      ssaoOn = hi;
    }
    // Ambient shadowing all the same, from the room as measured when it was built, while the screen-space pass is off.
    setBakedAo(hi ? 0 : 0.6);
    glow.isEnabled = !lo;
    pipeline.samples = msaa ? 4 : 1;
    pipeline.fxaaEnabled = !msaa;
    pipeline.chromaticAberrationEnabled = !lo;
    pipeline.grainEnabled = !lo;
    engine.setHardwareScalingLevel(((lo ? 1.5 : 1) * smaller) / window.devicePixelRatio);
  };
  // Developing, VITE_QUALITY=high|medium|low: that quality whatever the settings say (for measuring on a kept save).
  applyQuality((import.meta.env.DEV && (import.meta.env.VITE_QUALITY as Quality | undefined)) || readSettings().quality);
  // Each second: under 50 frames a second for four seconds, the next thing is given up; at 57 or better for half a
  // minute, the last is taken back. If that proves too much within a few seconds, it is given up again, and the wait
  // before trying once more doubles (to ten minutes at most), so the picture does not flicker between the two.
  {
    let lowFor = 0, highFor = 0, settle = 25, retryAfter = 30, sinceBack = 999;
    setInterval(() => {
      // Not while the window is hidden (its frames are held back), nor while the profiler is switching things itself.
      if (!adaptive || document.hidden || import.meta.env.VITE_PROFILE) { lowFor = highFor = 0; return; }
      sinceBack++;
      if (settle > 0) { settle--; return; }
      const fps = engine.getFps();
      // A frame or two a second is a window held back (behind another, or minimised), not a card that cannot keep up.
      if (fps < 5) { lowFor = highFor = 0; return; }
      lowFor = fps < 50 ? lowFor + 1 : 0;
      highFor = fps >= 57 ? highFor + 1 : 0;
      if (lowFor >= 4 && eased < easeSteps(quality).length) {
        if (sinceBack < 15) retryAfter = Math.min(600, retryAfter * 2);
        eased++;
        applyQuality(quality);
        lowFor = 0; settle = 4;
        if (import.meta.env.DEV) console.log(`[perf] eased to ${eased} (${String(easeSteps(quality)[eased - 1])}) at ${fps.toFixed(0)} fps`);
      } else if (highFor >= retryAfter && eased > 0) {
        eased--;
        applyQuality(quality);
        highFor = 0; settle = 3; sinceBack = 0;
        if (import.meta.env.DEV) console.log(`[perf] eased back to ${eased} at ${fps.toFixed(0)} fps`);
      }
    }, 1000);
  }
  // Changed on the terminal's Settings tab.
  window.addEventListener("storage", (e) => {
    if (e.key !== SETTINGS_KEY) return;
    const now0 = readSettings();
    if (now0.quality !== quality) { eased = 0; applyQuality(now0.quality); }
    if (now0.adaptiveQuality !== adaptive) { adaptive = now0.adaptiveQuality; if (!adaptive && eased) { eased = 0; applyQuality(quality); } }
    if (now0.showAvatars !== avatars) { avatars = now0.showAvatars; setCrew(avatars ? "people" : "off"); }
    hudRolls = now0.hudRolls;
    // Another bridge: build it afresh.
    if (bridgeOf(SHIP, now0.bridge) !== layout.id) location.reload();
  });

  look = setupLook(scene, camera, consoles, layout.view);
  setupStations(scene, consoles);

  // HUD: frame rate, renderer and which GPU is drawing.
  const gl = (engine as B.Engine)._gl as WebGL2RenderingContext | undefined;
  const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
  const gpuName = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : engine.getGlInfo().renderer;
  // Hidden until H shows it: it is for checking the graphics, not for play.
  let hudOn = false;
  hud.hidden = true;
  let hudAcc = 0;
  scene.onAfterRenderObservable.add(() => {
    hudAcc += engine.getDeltaTime();
    if (hudAcc < 250 || !hudOn) return;
    hudAcc = 0;
    hud.textContent =
      `${engine.getFps().toFixed(0)} fps   ${engine.getRenderWidth()}x${engine.getRenderHeight()}\n` +
      `WebGL2 · ${gpuName}\n` +
      `Quality: ${quality}${eased ? `, eased ${eased} of ${easeSteps(quality).length}` : ""}   (Q to change, H hides this)   Crew: ${crewMode} (C)\n` +
      `Drag to look · click a console or press 1-6 · Esc closes · F11 full screen`;
  });

  // Developing: every 10 s, the frame rate and what the frame is spent on, to the dev server's console (electron/main.cjs).
  if (import.meta.env.DEV) {
    const inst = new B.SceneInstrumentation(scene);
    inst.captureFrameTime = true;
    inst.captureRenderTime = true;
    const einst = new B.EngineInstrumentation(engine);
    einst.captureGPUFrameTime = true;
    // Whatever holds this thread, or the picture, for a fifth of a second or more: reported with when it happened.
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.duration >= 200) console.log(`[perf] long task: ${e.duration.toFixed(0)} ms, ${(e.startTime / 1000).toFixed(1)} s in`);
    }).observe({ entryTypes: ["longtask"] });
    // The same, with the scripts that ran in it named (where the browser can say).
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { scripts?: { invoker: string; sourceFunctionName: string; sourceURL: string; duration: number }[] })[]) {
          if (e.duration < 200) continue;
          const who = (e.scripts ?? []).filter((s) => s.duration >= 40)
            .map((s) => `${s.invoker}${s.sourceFunctionName ? ` in ${s.sourceFunctionName}` : ""} (${s.sourceURL.split("/").pop()?.split("?")[0] ?? ""}) ${s.duration.toFixed(0)} ms`).join("; ");
          console.log(`[perf] held for ${e.duration.toFixed(0)} ms, ${(e.startTime / 1000).toFixed(1)} s in: ${who || "no script named"}`);
        }
      }).observe({ type: "long-animation-frame", buffered: true });
    } catch { /* not in this browser */ }
    // A frame that holds this thread for a fifth of a second: where in it the time went.
    let f0 = 0, f1 = 0, f2 = 0, f3 = 0;
    scene.onBeforeAnimationsObservable.add(() => { f0 = performance.now(); });
    scene.onBeforeRenderObservable.add(() => { f1 = performance.now(); });
    scene.onBeforeCameraRenderObservable.add(() => { f2 = performance.now(); });
    scene.onBeforeDrawPhaseObservable.add(() => { f3 = performance.now(); });
    scene.onAfterRenderObservable.add(() => {
      const t = performance.now();
      if (t - f0 >= 200) console.log(`[perf] slow frame: ${(t - f0).toFixed(0)} ms, ${(f0 / 1000).toFixed(1)} s in: animations ${(f1 - f0).toFixed(0)}, textures drawn first ${(f2 - f1).toFixed(0)}, getting ready ${(f3 - f2).toFixed(0)}, drawing ${(t - f3).toFixed(0)}`);
    });
    let lastFrame = performance.now();
    scene.onAfterRenderObservable.add(() => {
      const t = performance.now();
      if (t - lastFrame >= 200) console.log(`[perf] no frame for ${(t - lastFrame).toFixed(0)} ms, ${(lastFrame / 1000).toFixed(1)} s in`);
      lastFrame = t;
    });
    setInterval(() => {
      const gpuTime = einst.gpuFrameTimeCounter.average ? `${(einst.gpuFrameTimeCounter.average * 1e-6).toFixed(1)} ms GPU` : "GPU time n/a";
      console.log(`[perf] ${engine.getFps().toFixed(0)} fps · frame ${inst.frameTimeCounter.average.toFixed(1)} ms · render ${inst.renderTimeCounter.average.toFixed(1)} ms · ${gpuTime} · ${inst.drawCallsCounter.current} draws · ${scene.getActiveMeshes().length} meshes · ${engine.getRenderWidth()}x${engine.getRenderHeight()} · bridge ${layout.id} · ${gpuName.replace(/^ANGLE \(|,.*$/g, "")} · quality ${quality}${eased ? ` eased ${eased}` : ""} · crew ${crewMode} · ${document.hidden ? "hidden" : "shown"}`);
    }, 10_000);
    // VITE_PROFILE=<groups> npm run dev: half a minute in, count the frames drawn a second with each
    // thing switched off (or done the old, slower way) and on again in turn, looking ahead, and print
    // what each costs. Groups, comma-separated: parts, post, fixes, outside, inside (1 means parts).
    // VITE_PROFILE_QUIT=1 closes the window when it is done.
    if (import.meta.env.VITE_PROFILE) setTimeout(async () => {
      (window as unknown as { __look: (y: number, p: number) => void }).__look(0, layout.view.pitch);
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      // Frames drawn a second, counted over two and a half seconds once settled (run uncapped), and the slowest frames.
      let frames = 0, lastAt = performance.now();
      const gaps: number[] = [];
      scene.onAfterRenderObservable.add(() => { frames++; const t = performance.now(); gaps.push(t - lastAt); lastAt = t; });
      let slow = 0, cpu = 0, gpu = 0;
      const sample = async () => {
        await wait(900);
        gaps.length = 0;
        const f0 = frames, t0 = performance.now();
        await wait(2100);
        const sorted = [...gaps].sort((x, y) => x - y);
        slow = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
        cpu = inst.frameTimeCounter.lastSecAverage;
        gpu = einst.gpuFrameTimeCounter.lastSecAverage * 1e-6;
        return ((frames - f0) * 1000) / (performance.now() - t0);
      };
      // The worlds of the system are drawn ahead, one after another, on this thread (world.ts): count what that does to the frames, and measure only once it is over.
      {
        const t0 = performance.now(), f0 = frames;
        gaps.length = 0;
        while (!dev.warmed && performance.now() - t0 < 240_000) await wait(500);
        const long = gaps.filter((g) => g > 50);
        console.log(`[perf] profile worlds drawn ahead: ${dev.warmed ? "done" : "still going"} ${((performance.now() - t0 + 30_000) / 1000).toFixed(0)} s after loading · meanwhile ${((frames - f0) * 1000 / Math.max(1, performance.now() - t0)).toFixed(0)} fps, ${long.length} frames over 50 ms, the longest ${Math.max(0, ...gaps).toFixed(0)} ms`);
        await wait(3000);
      }
      const hide = (ms: B.AbstractMesh[]) => { const was = ms.map((m) => m.isVisible); for (const m of ms) m.isVisible = false; return () => ms.forEach((m, i) => { m.isVisible = was[i]!; }); };
      const flag = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) => () => { const was = o[k]; o[k] = v; return () => { o[k] = was; }; };
      const old = (name: string, on: () => void, off: () => void) => () => { dev.old.add(name); on(); return () => { dev.old.delete(name); off(); }; };
      const interior = new Set<B.AbstractMesh>([...shell.casters, ...shell.glass, ...consoles.flatMap((c) => c.meshes), ...people.meshes()]);
      const isChair = (m: B.AbstractMesh) => m.name.startsWith("chair") || m.name.startsWith("badge") || m.name.startsWith("crew");
      const outside = scene.meshes.filter((m) => !interior.has(m) && !isChair(m));
      const named = (re: RegExp) => outside.filter((m) => re.test(m.name));
      const planet = [space.planet, ...space.planet.getChildMeshes()];
      const known = new Set<B.AbstractMesh>([...named(/^(sky|stars|hp|traffic|belt|sun)/), ...planet]);
      console.log(`[perf] profile outside: ${outside.length} meshes, ${outside.filter((m) => m.isEnabled() && m.isVisible).length} shown; the rest: ${[...new Set(outside.filter((m) => !known.has(m) && m.isEnabled() && m.isVisible).map((m) => m.name))].slice(0, 25).join(", ")}`);
      // What the frame is made of: the passes after the scene, the lights each kind of thing is shaded with, the canvas.
      const pps = (camera._postProcesses.filter(Boolean) as B.PostProcess[]).map((pp) => `${pp.name} ${pp.width}x${pp.height}`).join(" > ");
      const lit = (m: B.AbstractMesh | undefined) => (m ? `${m.name} ${m.lightSources.map((l) => l.name).join("+") || "none"}` : "");
      const attrs = gl?.getContextAttributes();
      console.log(`[perf] profile passes: ${pps}`);
      console.log(`[perf] profile lights: ${[space.planet, scene.getMeshByName("hpHull") ?? undefined, shell.casters[0], shell.glass[0], consoles[0]?.meshes[0]].map(lit).join(" | ")}`);
      console.log(`[perf] profile started the old way: ${[...startedOld].join(", ") || "nothing"}`);
      console.log(`[perf] profile canvas: antialias ${attrs?.antialias} alpha ${attrs?.alpha} stencil ${attrs?.stencil} · pre-pass ${scene.prePassRenderer?.enabled ?? "none"} · layers ${scene.effectLayers.map((l) => `${l.name} ${l.isEnabled && l.shouldRender() ? "drawn" : "idle"}`).join(", ")} · ${scene.materials.length} materials, ${scene.textures.length} textures, ${scene.lights.filter((l) => l.isEnabled()).length} lights on`);
      const lampLists = lights.map((l) => l.excludedMeshes);
      const windows = scene.getMaterialByName("hpWindows") as B.StandardMaterial | null;
      const toggle = (o: { [k: string]: unknown }, k: string) => () => { const was = o[k]; o[k] = !was; return () => { o[k] = was; }; };
      type Test = [string, () => () => void];
      const groups: Record<string, Test[]> = {
        parts: [
          ["everything outside", () => hide(outside)],
          ["the station", () => hide(named(/^hp/))],
          ["traffic, belt and sun disc", () => hide(named(/^(traffic|belt|sun)/))],
          ["the room and window frame", () => hide(shell.casters)],
          ["crew figures", () => hide(people.meshes())],
          ["glow layer", flag(glow, "isEnabled", false)],
          ["lamps", () => { for (const l of lights) l.setEnabled(false); return () => { for (const l of lights) l.setEnabled(true); }; }],
          ["three quarters of the pixels (half resolution)", () => { const was = engine.getHardwareScalingLevel(); engine.setHardwareScalingLevel(was * 2); return () => engine.setHardwareScalingLevel(was); }],
        ],
        glow: [
          ["glow layer", flag(glow, "isEnabled", false)],
          ["the glow's blur (kernel 1)", () => { const was = glow.blurKernelSize; glow.blurKernelSize = 1; return () => { glow.blurKernelSize = was; }; }],
          ["the glow's own drawing of the scene (one LED bar only)", () => { const m = consoles[0]!.meshes.find((x) => x.name === "led")!; glow.addIncludedOnlyMesh(m); return () => glow.removeIncludedOnlyMesh(m); }],
          ["bloom", toggle(pipeline as unknown as { [k: string]: unknown }, "bloomEnabled")],
          ["bloom at a quarter size, kernel 32", () => { const was = [pipeline.bloomScale, pipeline.bloomKernel] as const; pipeline.bloomScale = 0.25; pipeline.bloomKernel = 32; return () => { [pipeline.bloomScale, pipeline.bloomKernel] = was; }; }],
        ],
        // The same scene measured against itself: the plain frame rate, six times over, and how far two readings of one thing differ.
        base: [["nothing (the same scene both times)", () => () => {}]],
        far: [
          ["traffic ships", () => hide(named(/^traffic/))],
          ["traffic ships' lamps", () => hide(named(/^traffic(Port|Stbd|Strobe|Drive)/))],
          ["the sun's disc", () => hide(named(/^sunDisc/))],
          ["the station", () => hide(named(/^hp/))],
          ["everything outside", () => hide(outside)],
          ["crew figures", () => hide(people.meshes())],
        ],
        post: [
          ["glow layer", flag(glow, "isEnabled", false)],
          ["bloom", toggle(pipeline as unknown as { [k: string]: unknown }, "bloomEnabled")],
          ["chromatic aberration", toggle(pipeline as unknown as { [k: string]: unknown }, "chromaticAberrationEnabled")],
          ["grain", toggle(pipeline as unknown as { [k: string]: unknown }, "grainEnabled")],
          ["FXAA", toggle(pipeline as unknown as { [k: string]: unknown }, "fxaaEnabled")],
          ["every pass after the scene but tone mapping", () => {
            const was = [pipeline.bloomEnabled, pipeline.chromaticAberrationEnabled, pipeline.grainEnabled, pipeline.fxaaEnabled, glow.isEnabled] as const;
            pipeline.bloomEnabled = pipeline.chromaticAberrationEnabled = pipeline.grainEnabled = pipeline.fxaaEnabled = glow.isEnabled = false;
            return () => { [pipeline.bloomEnabled, pipeline.chromaticAberrationEnabled, pipeline.grainEnabled, pipeline.fxaaEnabled, glow.isEnabled] = was; };
          }],
          ["three quarters of the pixels (half resolution)", () => { const was = engine.getHardwareScalingLevel(); engine.setHardwareScalingLevel(was * 2); return () => engine.setHardwareScalingLevel(was); }],
        ],
        // "Without" here is the new way; "with" is the old, slower one.
        fixes: [
          ["(old) lamps lighting the world and station", old("lamps", () => { for (const l of lights) l.excludedMeshes = [...shell.glass]; }, () => lights.forEach((l, i) => { l.excludedMeshes = lampLists[i]!; }))],
          ["(old) jump light on at no brightness", old("jumpLight", () => dev.jumpLight?.setEnabled(true), () => dev.jumpLight?.setEnabled(false))],
          ["(old) sky and world drawn before the room", old("order", () => scene.setRenderingOrder(0, null), () => scene.setRenderingOrder(0, nearestFirst))],
          ["(old) station windows lit", old("windows", () => { if (windows) windows.disableLighting = false; }, () => { if (windows) windows.disableLighting = true; })],
          ["(old) screens all redrawn in one frame", flag(screenRedraw, "together", true)],
          ["(old) all of these", () => {
            for (const l of lights) l.excludedMeshes = [...shell.glass];
            dev.old.add("jumpLight"); dev.jumpLight?.setEnabled(true);
            scene.setRenderingOrder(0, null);
            if (windows) windows.disableLighting = false;
            screenRedraw.together = true;
            return () => {
              lights.forEach((l, i) => { l.excludedMeshes = lampLists[i]!; });
              dev.old.delete("jumpLight"); dev.jumpLight?.setEnabled(false);
              scene.setRenderingOrder(0, nearestFirst);
              if (windows) windows.disableLighting = true;
              screenRedraw.together = false;
            };
          }],
        ],
        outside: [
          ["everything outside", () => hide(outside)],
          ["the sky", () => hide(named(/^sky/))],
          ["the stars", () => hide(named(/^stars/))],
          ["the world", () => hide(planet)],
          ["the world's air", () => hide(named(/^atmosphere/))],
          ["the station", () => hide(named(/^hp/))],
          ["the naval and scout bases", () => hide(named(/^(naval|scout)|^bsLight/))],
          ["the glass", () => hide(shell.glass)],
          ["traffic ships", () => hide(named(/^traffic/))],
          ["traffic ships' lamps", () => hide(named(/^traffic(Port|Stbd|Strobe|Drive)/))],
          ["the sun's disc", () => hide(named(/^sunDisc/))],
          ["the downport's lights (18 tiny meshes: what a draw call costs)", () => hide(named(/^downportLight/))],
        ],
        inside: [
          ["the room and window frame", () => hide(shell.casters)],
          ["the consoles", () => hide(consoles.flatMap((c) => c.meshes))],
          ["chairs and badges", () => hide(scene.meshes.filter((m) => /^(chair|badge)/.test(m.name)))],
          ["crew figures", () => hide(people.meshes())],
          ["redrawing the screens", flag(screenRedraw, "paused", true)],
          ["lamps", () => { for (const l of lights) l.setEnabled(false); return () => { for (const l of lights) l.setEnabled(true); }; }],
          ["the reflected surroundings", () => { const was = scene.environmentIntensity; scene.environmentTexture = null; return () => { scene.environmentTexture = env; scene.environmentIntensity = was; }; }],
        ],
      };
      const wanted = String(import.meta.env.VITE_PROFILE).split(",").map((g) => (g === "1" ? "parts" : g));
      const tests = wanted.flatMap((g) => groups[g] ?? []);
      console.log(`[perf] profile ${layout.id} · ${quality} · ${engine.getRenderWidth()}x${engine.getRenderHeight()} · ${(await sample()).toFixed(0)} fps · GPU ${gpu.toFixed(1)} ms a frame · CPU ${inst.frameTimeCounter.lastSecAverage.toFixed(1)} ms, of it drawing ${inst.renderTimeCounter.lastSecAverage.toFixed(1)} ms · ${inst.drawCallsCounter.current} draws`);
      for (const [name, off] of tests) {
        // Alternate with and without, three times each: the machine's speed drifts.
        const withIt: number[] = [], without: number[] = [], slowWith: number[] = [], slowWithout: number[] = [], cpuWith: number[] = [], cpuWithout: number[] = [], gpuWith: number[] = [], gpuWithout: number[] = [];
        for (let r = 0; r < 3; r++) {
          withIt.push(await sample()); slowWith.push(slow); cpuWith.push(cpu); gpuWith.push(gpu);
          const undo = off();
          without.push(await sample()); slowWithout.push(slow); cpuWithout.push(cpu); gpuWithout.push(gpu);
          undo();
        }
        const mid = (xs: number[]) => { const o = [...xs].sort((x, y) => x - y); return (o[Math.floor((o.length - 1) / 2)]! + o[Math.ceil((o.length - 1) / 2)]!) / 2; };
        // An "(old)" test compares the new way (as the game now runs) with the old one; the others, the scene with and without a thing.
        const [a, b] = name.startsWith("(old)") ? ["new", "old"] : ["with", "without"];
        console.log(`[perf] profile ${layout.id} · ${name}: ${a} ${mid(withIt).toFixed(1)} fps, ${b} ${mid(without).toFixed(1)} (${((mid(without) / mid(withIt) - 1) * 100).toFixed(0)}%)  [${withIt.map((x) => x.toFixed(0)).join(" ")} | ${without.map((x) => x.toFixed(0)).join(" ")}] · GPU ${mid(gpuWith).toFixed(1)} | ${mid(gpuWithout).toFixed(1)} ms · slowest frames ${mid(slowWith).toFixed(0)} | ${mid(slowWithout).toFixed(0)} ms · CPU ${mid(cpuWith).toFixed(1)} | ${mid(cpuWithout).toFixed(1)} ms`);
      }
      console.log(`[perf] profile ${layout.id} · done`);
      if (import.meta.env.VITE_PROFILE_QUIT) window.close();
    }, 30_000);
  }
  window.addEventListener("keydown", (e) => {
    // Typing in a box: the keys are the box's, not shortcuts.
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName))) return;
    if (e.key === "q" || e.key === "Q") {
      eased = 0;
      applyQuality(quality === "high" ? "medium" : quality === "medium" ? "low" : "high");
      writeSettings({ ...readSettings(), quality });
    }
    if (e.key === "h" || e.key === "H") { hudOn = !hudOn; hud.hidden = !hudOn; }
    if (e.key === "p" || e.key === "P") { const g = readGame(); if (g) writeGame(setPaused(g, g.ship.pausedAt === undefined)); }
    // F: fast-forward what comes next, or stop the fast-forward under way (game.ts fastForwardNext).
    if (e.key === "f" || e.key === "F") { const g = readGame(), next = g && fastForwardNext(g); if (next) writeGame(next); }
    if (e.key === "c" || e.key === "C") setCrew(CREW_MODES[(CREW_MODES.indexOf(crewMode) + 1) % CREW_MODES.length]!);
    if (e.key === "Escape") closeOverlay();
    const st = STATIONS.find((s) => s.key === e.key);
    if (st) openStation(st.id);
  });

  stage("pipelines set up");
  // Render from the start so shaders compile; show the view once it is ready.
  engine.runRenderLoop(() => scene.render());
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
  // funds: terminal/main.ts newGameSetup), and the bridge waits for it, starting again once the game is written. The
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
      if (sessionStorage.getItem("traveller1.welcome")) popUp("settings", true);
    } catch { /* no storage */ }
  }
  loadUniverse(say).then(async (u) => {
    if (settingUp) return;
    // The sectors the game names, fetched first where they aren't loaded (universe.ts fetchGameSectors): before anything
    // that reads the game starts.
    const got = await fetchGameSectors(u, localStorage.getItem(GAME_KEY), say).catch((err) => { console.warn("[bridge] game's sectors", err); return null; });
    if (got === "reload") { location.reload(); return; }
    // The ship's own sector couldn't be fetched (game.ts sectorMissing): the game waits, never started with her put
    // round some other world. The terminal's Try again fetches it and marks the galaxy changed: then this starts afresh.
    const missing = got === null ? sectorMissing(u, localStorage.getItem(GAME_KEY)) : null;
    if (missing) {
      say(`The game needs the sector ${missing}, which couldn't be fetched from travellermap.com. Nothing in the game has changed: check the connection, then Try again on the terminal.`);
      window.addEventListener("storage", (e) => { if (e.key === GALAXY_REV_KEY) location.reload(); });
      return;
    }
    note.hidden = true;
    stage(`universe read: ${u.name}, ${u.worlds.length} worlds`);
    const jumpSpace = buildJumpSpace(scene);
    glow.addExcludedMesh(jumpSpace.mesh);
    // In jump space the bridge is lit only by what is outside: a light just
    // beyond the canopy, coloured and pulsing with it.
    const jumpLight = new B.PointLight("jumpLight", new B.Vector3(...layout.jumpLight), scene);
    jumpLight.range = 24;
    jumpLight.intensity = 0;
    jumpLight.excludedMeshes.push(...shell.glass);
    if (!DEV_OLD.has("lamps")) space.keepInside(jumpLight);
    // Off except in jump space: a light at no brightness is still worked out for every pixel it could reach.
    jumpLight.setEnabled(dev.old.has("jumpLight"));
    dev.jumpLight = jumpLight;
    // A preview of each style without jumping: J on the bridge, in turn.
    let preview: { style: number; seed: number; start: number; ms: number } | null = null;
    let previewNext = 0;
    window.addEventListener("keydown", (e) => {
      if (e.key !== "j" && e.key !== "J") return;
      preview = { style: previewNext, seed: Math.random() * 1000, start: performance.now(), ms: 15000 };
      previewNext = (previewNext + 1) % JUMP_STYLES.length;
    });
    // Everything outside (outside.ts): the stations, the traffic, the pirate in a fight, a belt's rocks, a gas giant's
    // clouds, the ground when landed. The observation port at Sensors (port.ts) draws the same.
    const outside = driveOutside(scene, u, buildOutside(scene, space, camera, windowMiddle(camera.position, shell.glass, layout.view.pitch)), stage);
    const { highport, pirateOut } = outside.parts;
    if (import.meta.env.DEV) (window as unknown as { __bases: unknown }).__bases = outside.parts.baseStations;
    if (import.meta.env.DEV) (window as unknown as { __highport: unknown }).__highport = highport;
    if (DEV_OLD.has("windows")) (scene.getMaterialByName("hpWindows") as B.StandardMaterial).disableLighting = false;
    // In a fight: the lamps at red alert. And how many ships the sensors hold.
    const redAlert = buildRedAlert(scene, lights);
    // Hit: the lamps flicker, and the console nearest the damage throws sparks (sparks.ts), as the hit bursts outside.
    const sparks = buildSparks(scene, consoles);
    pirateOut.onHitUs((loc, strength) => { redAlert.jolt(strength); sparks.burst(sparksFor(loc), strength); });
    let sensorCount = 0;

    const systemFor = outside.systemFor;
    // The highport is in orbit round the main world: that is what is seen.
    const round = (b: Body) => centreOf(b);
    const { looks, lookBuilt, buildLook } = outside;
    // Looks built ahead, one at a time: first where a trip or jump is going (a jump's real
    // arrival, rolled when it set out), then every other body in the system, so arriving
    // anywhere finds it drawn.
    let warmSys: { hex: string; system: ReturnType<typeof systemOfWorld>["system"]; bodies: Body[] } | null = null;
    setInterval(() => {
      const g = latest;
      if (!g || [...looks.keys()].some((k) => !lookBuilt.has(k))) return;
      // Developing, VITE_PROFILE_NOWARM=1: nothing drawn ahead, so the profiler need not wait for it.
      if (dev.holdWarm) { dev.warmed = looks.size > 0; return; }
      const j = g.ship.jump;
      const hex = j ? j.arrival.at : g.at;
      // In Jump Space nothing outside is seen: the sky she will come out under is drawn now.
      if (j) outside.skyAhead(hex);
      const w0 = performance.now();
      if (warmSys?.hex !== hex) {
        const w = u.byHex.get(hex);
        if (!w) return;
        const { system, names } = systemOfWorld(u, w, g.date, g.hour);
        warmSys = { hex, system, bodies: bodiesFor(system, names, w) };
      }
      const w1 = performance.now();
      const { system, bodies } = warmSys;
      const first = [j ? j.arrival.loc.body : g.ship.trip?.to.body, g.ship.loc.body]
        .flatMap((k) => { const b = k ? bodyByKey(bodies, k) : undefined; return b ? [round(b)] : []; });
      const next = [...first, ...bodies.filter((b) => !isStation(b))].find((b) => !looks.has(`${hex}|${b.key}`));
      if (next) buildLook(`${hex}|${next.key}`, system, next);
      if (import.meta.env.DEV && performance.now() - w0 > 100) console.log(`[perf] drawing ahead held ${(performance.now() - w0).toFixed(0)} ms: the system ${(w1 - w0).toFixed(0)}, starting ${next?.name ?? "nothing"} ${(performance.now() - w1).toFixed(0)}`);
      dev.warmed = !next;
    }, 1500);

    // Every frame: what is outside (outside.ts), or jump space; and a marker over where she is going.
    scene.onBeforeRenderObservable.add(() => {
      const g = latest;
      // Down to the ground from beyond orbit, fast-forwarded: its landing hour slowed to be seen (travel.ts landingPaced).
      const paced = g.ship.trip && !g.ship.combat ? landingPaced(g.ship.trip) : null;
      if (paced) writeGame({ ...g, ship: { ...g.ship, trip: paced } });
      outside.atSystem(g);
      // Jump space, real or a preview: nothing else outside.
      const j = g.ship.jump;
      if (preview && performance.now() - preview.start > preview.ms) preview = null;
      if (j || preview) {
        const style = j ? j.style : preview!.style, seed = j ? j.seed : preview!.seed;
        const elapsed = j ? (gameNow() - (j.began ?? j.realStart)) / 1000 : (performance.now() - preview!.start) / 1000;
        const remaining = j ? jumpRemainingMs(j) / 1000 : (preview!.start + preview!.ms - performance.now()) / 1000;
        jumpSpace.show(true, style, seed, elapsed, remaining);
        outside.inJump();
        jumpLight.diffuse = jumpSpace.glow();
        jumpLight.intensity = 14;
        jumpLight.setEnabled(true);
        target.hidden = true;
        return;
      }
      jumpSpace.show(false, 0, 0, 0, 0);
      jumpLight.intensity = 0;
      jumpLight.setEnabled(dev.old.has("jumpLight"));
      const { v, fall } = outside.frame(g);
      // Under way to somewhere still too small to make out: a marker over it, with its distance.
      const tr = g.ship.trip;
      const toBody = tr ? round(bodyAt(tr.to, v.s.bodies)) : null;
      if (tr && toBody && fall === null && tr.to.mode !== "clear" && tripAlong(tr, progress(tr)) >= 0.5) {
        const centre = space.planet.parent ? (space.planet.parent as B.TransformNode).getAbsolutePosition() : space.planet.getAbsolutePosition();
        const eng = scene.getEngine();
        const sp = B.Vector3.Project(centre, B.Matrix.Identity(), scene.getTransformMatrix(),
          camera.viewport.toGlobal(eng.getRenderWidth(), eng.getRenderHeight()));
        const ahead = B.Vector3.Dot(centre.subtract(camera.position), camera.getDirection(B.Axis.Z)) > 0;
        const sx = sp.x / (eng.getRenderWidth() / canvas.clientWidth), sy = sp.y / (eng.getRenderHeight() / canvas.clientHeight);
        if (ahead && sx > 0 && sy > 0 && sx < canvas.clientWidth && sy < canvas.clientHeight) {
          target.style.left = `${sx}px`;
          target.style.top = `${sy}px`;
          target.querySelector(".name")!.textContent = `${destination(tr.to, v.s.bodies)} · ${kmText(v.km)}`;
          target.hidden = false;
        } else target.hidden = true;
      } else target.hidden = true;
    });

    // The bridge HUD: which system, where in it, and when; under way, the
    // destination, speed, ETA and time to go, with a fast-forward.
    const hms = (hours: number) => {
      const sec = Math.max(0, Math.round(hours * 3600));
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
      return `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
    };
    const showWhere = (g: GameState) => {
      const w = u.byHex.get(g.at);
      if (!w) return;
      // A fast-forward under way: its button becomes a stop button (a second press stops it).
      const ffing = fastForwarding(g);
      const stopBtn = `<button type="button" class="ffstop" title="Stop the fast-forward: back to real time"><span class="sq"></span></button>`;
      const s = systemFor(g);
      const t = g.ship.trip;
      let body = `<div>${describe(g.ship.loc, s.bodies)}</div><div class="when">${whenOf(g)}</div>`;
      const j = g.ship.jump;
      if (j) {
        const to = u.byHex.get(j.to);
        body = `<div>In Jump Space · to ${to?.name ?? j.to}${j.aim ? `, ${j.aim}` : ""}</div><div class="when">${whenOf(g)}</div>
          <div class="trip">${JUMP_STYLES[j.style]} · ETA ${whenOf(later(g, j.hours))}</div>
          <div class="trip">Emerging in <b>${hms(j.hours * (1 - jumpProgress(j)))}</b>
            ${ffing.jump ? stopBtn : `<button type="button" id="ff" title="Fast-forward to emerging">&#x23E9;</button>`}</div>`;
      }
      if (t) {
        const p = progress(t);
        const kms = speedKms(t, p);
        const local = manoeuvre(t, s.bodies);
        // Keeping station on a ship we're chasing (chase.ts): it lasts until she leaves (or a day), not an arrival of ours.
        const tg = t.escort ? g.ship.target : undefined, her = tg ? `the ${tg.name}` : "her";
        const until = !t.escort ? "" : tg?.track.end.kind === "jump" ? "She jumps out" : tg?.track.end.kind === "dock" ? "She docks" : tg?.track.end.kind === "land" ? "She lands" : "Station kept until";
        // Her leaving if the station is kept to the end of her course; otherwise a day's station-keeping, then on again.
        const ends = !t.escort ? "" : tg && Math.abs(tg.track.end.at - (t.escort.t0 + t.hours)) < 0.01 ? until : "Station kept until";
        const title = t.escort ? (t.escort.off1 && p < 1 ? `Closing in on ${her}` : `Keeping station on ${her}`) : local ?? `Under way to ${destination(t.to, s.bodies)}`;
        body = `<div>${title}${t.berthHold ? ` · holding for a berth (${t.berthHold} h)` : ""}</div>
          <div class="when">${whenOf(g)}</div>
          <div class="trip">${local && !t.escort ? "manoeuvring thrusters" : `${kms < 10 ? kms.toFixed(2) : kms.toFixed(1)} km/s · ${phaseOf(t, p)}`}</div>
          <div class="trip">${ends || "ETA"} ${whenOf(later(g, t.hours))} · <b>${hms(t.hours * (1 - p))}</b> to go
            ${ffing.trip ? stopBtn : `<button type="button" id="ff" title="Fast-forward to arrival">&#x23E9;</button>`}</div>`;
      }
      // Everything the ship is busy with, soonest done first, each with a fast-forward to its end. While one runs, the
      // stop button stands on those it skips through (up to the one picked); those after keep their fast-forward.
      if (g.ship.busy) {
        // Lying in wait (lurk.ts) can be stopped outright: the clock stays where it has got to.
        body += tasksLeft(g.ship.busy).filter((k) => !k.waiting).map((k) => `<div class="trip">${k.label} · <b>${hms(k.left)}</b> to go
          ${k.label === LURKING ? `<button type="button" id="lurkstop" class="lurkstop" title="Stop lying in wait">Stop</button>` : ""}
          ${ffing.busy && k.end <= (g.ship.busy!.ffUntil ?? Infinity) + 1e-6 ? stopBtn : `<button type="button" class="ffk" data-end="${k.end}" title="Fast-forward to the end of this">&#x23E9;</button>`}</div>`).join("");
      }
      // Background work (game.ts Background: prospecting for a belt field): how long to go, and a fast-forward to its
      // end (never done of itself), the stop button while it runs; not under way or in Jump Space, whose own
      // fast-forward does it.
      // Its time up but held back by work at the field (game.ts heldByWork): it ends when that does.
      body += backgroundLeft(g).map((k) => k.left <= 1e-6 ? `<div class="trip">${k.label} · done when the work at the field ends</div>`
        : `<div class="trip">${k.label} · <b>${hms(k.left)}</b> to go
          ${t || j ? "" : ffReaches(g, k.until) ? stopBtn : `<button type="button" class="ffk" data-until="${k.until}" title="Fast-forward to the end of this">&#x23E9;</button>`}</div>`).join("");
      // Stranded (sos.ts): the rescue, with a fast-forward to its next step, and a warning if the plant's fuel runs out
      // before she comes; the power out, in red.
      const sh = sosHud(g);
      if (sh) {
        const s = g.ship.sos!, until = dayOf(s.aboard ? s.due : s.alongside) * 24;
        body += `<div class="trip">${sh.line}
          ${t || j ? "" : ffReaches(g, until) ? stopBtn : `<button type="button" class="ffk" data-until="${until}" title="Fast-forward to it">&#x23E9;</button>`}</div>`;
        if (sh.warn) body += `<div class="alert">&#x26A0; ${sh.warn}</div>`;
      }
      if (g.ship.powerOut) body += `<div class="alert">Power out since ${g.ship.powerOut.since} · everyone aboard takes 1D damage a day${g.ship.sos && !g.ship.sos.aboard ? ` until the ${g.ship.sos.rescuer} comes` : ""}</div>`;
      // Waiting until a date and time (waituntil.ts): where it is going; stopped short, the offer to carry on.
      const wt = g.ship.wait;
      if (wt?.on) body += `<div class="trip">Waiting until <b>${waitWhen(g, wt.until)}</b>, then pausing</div>`;
      else if (wt && !(g.ship.combat && !g.ship.combat.outcome)) body += `<div class="pay">The wait until <b>${waitWhen(g, wt.until)}</b> stopped short
          <button type="button" id="waiton" title="Fast-forward on to the time, then pause">Carry on waiting</button>
          <button type="button" id="waitx" title="Forget it">&#x2715;</button></div>`;
      // The processor refining unrefined fuel, on its own: how long until it is all done, and a button to wait for it.
      // In jump too: the jump's own fuel went at the start, and the processor works on what is left.
      const rh = refiningHours(now(g));
      if (rh > 0 && !(g.ship.busy?.tasks ?? []).some((k) => k.label === WAIT_REFINING)) {
        body += `<div class="trip">Refining fuel · <b>${hms(rh)}</b> to go
          ${t || j ? "" : `<button type="button" id="ffrefine" title="Wait here until it is all refined, fast-forwarded">&#x23E9;</button>`}</div>`;
      }
      // A letter of marque asked for (marque.ts): how long until the answer, which only comes out of Jump Space.
      const mw = marqueWait(g);
      if (mw !== null) body += `<div class="trip">Letter of marque from ${g.ship.marqueAsked!.name} · ${mw > 0 ? `answer by ${g.ship.marqueAsked!.due}, in <b>${hoursText(mw)}</b>` : "answer on leaving Jump Space"}</div>`;
      // Prizes in company (marque.ts); who is aboard her shows on the crew page.
      for (const p of g.ship.prizes ?? []) body += `<div class="trip">&#x26F5; Prize in company · ${p.name} (${p.type})</div>`;
      // A lost ship crewed home on a rescue job (missionplay.ts): she keeps company too, till the job is handed in
      // (the user's, 16 December 2026: she never showed here).
      for (const p of g.ship.patrons ?? []) {
        const r = p.mission.rescue;
        if (p.taken && !p.done && r?.crewed) body += `<div class="trip">&#x26F5; In company · ${r.ship.name} (${r.ship.kind}), for ${p.station ? `the ${p.station} base at ` : ""}${p.where}</div>`;
      }
      // Traffic in sensor range (shared/traffic.ts).
      if (sensorCount && !j) body += `<div class="trip">Sensors · ${sensorCount} contact${sensorCount === 1 ? "" : "s"} within 50,000 km</div>`;
      // A fight: red alert, who and how far, until it is stood down at Sensors.
      const fight = g.ship.combat;
      if (fight) body += fight.outcome
        ? `<div class="pay">Fight over: see <button type="button" class="golink" data-go="gunnery">Sensors</button></div>`
        : `<div class="alert">${fight.training ? "Combat training" : "Red alert"} · ${fight.ships.pirate.name} (${fight.ships.pirate.type}) at ${BAND_NAME[fight.range]}${fight.docked ? ", docked" : ""} range${fight.wing?.length ? `, and ${fight.wing.length} more` : ""} · see <button type="button" class="golink" data-go="gunnery">Sensors</button></div>`;
      // Running dark: yellow alert, until the transponder is back on (Weapons).
      if (g.ship.dark && !(fight && !fight.outcome)) body += `<div class="alert yellow">Yellow alert · running dark, transponder off · see <button type="button" class="golink" data-go="gunnery">Sensors</button></div>`;
      // An encounter waiting on the captain (Piloting deals with it).
      if (g.ship.event) body += `<div class="pay">&#x26A0; ${g.ship.event.title}: see <button type="button" class="golink" data-go="piloting">Piloting</button></div>`;
      // The ship we're closing on has hailed us (chase.ts): our answer is given at Piloting.
      if (g.ship.chase?.stage === "hailed" && g.ship.target) body += `<div class="pay">&#x26A0; The ${g.ship.target.name} hails us: answer at <button type="button" class="golink" data-go="piloting">Piloting</button></div>`;
      if (g.ship.court) body += `<div class="pay">&#x26A0; Before ${g.ship.court.where}'s court: see <button type="button" class="golink" data-go="piloting">Piloting</button></div>`;
      if (g.ship.ended) body += `<div class="pay">The ship's story has ended: ${g.ship.ended.why}</div>`;
      // What the crew's checks made of the last action (game.ts withHud): kept until the next is done, or dismissed.
      if (g.ship.hud?.length) {
        // A rumour about a system on the route (the course plotted, or the system picked in Astrogation): its name in green.
        const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
        let picked: string | null = null;
        try { picked = localStorage.getItem(ROUTE_TARGET_KEY); } catch { /* no storage */ }
        const onRoute = new Set(routeStopsOf(u, g, picked).map((w) => w.at));
        const routeName = (l: string): string | null => {
          const r = (g.ship.rumours ?? []).find((x) => rumourHud(x) === l);
          return r && onRoute.has(r.about) ? u.byHex.get(r.about)?.name ?? null : null;
        };
        body += `<div class="notes"><button type="button" id="hudx" title="Dismiss">&#x2715;</button>${g.ship.hud.map((l) => {
          const rumour = /^Rumour\b/.test(l), name = rumour ? routeName(l) : null;
          let html = esc(hudRolls ? l : plainRolls(l)).replace(HULL_LOSS, (m) => `<span class="loss">${m}</span>`);
          if (name) { const n = esc(name), at = html.indexOf(n, html.indexOf(":")); if (at >= 0) html = `${html.slice(0, at)}<span class="on-route" title="On your route">${n}</span>${html.slice(at + n.length)}`; }
          const mission = /^Mission/.test(l);
          return `<div${rumour ? ` class="rumour"` : mission ? ` class="mission"` : ""}>${html}</div>`;
        }).join("")}</div>`;
      }
      // Passengers aboard, by passage.
      const pax = g.ship.passengers ?? [];
      if (pax.length) {
        const n: Record<string, number> = {};
        for (const p of pax) n[p.passage] = (n[p.passage] ?? 0) + p.count;
        body += `<div class="trip">Passengers · ${["high", "middle", "basic", "low"].filter((k) => n[k]).map((k) => `${n[k]} ${k}`).join(", ")}</div>`;
      }
      // Pay owed to the crew, with a button to pay it.
      const payroll = readPayroll(g.ship.crewSeed);
      const ps = payState(g, payroll);
      if (ps.months) {
        body += `<div class="pay">Pay due <b>${owedText(ps)}</b>${ps.months >= 2 ? " · crew may walk off" : " · crew unhappy"}
          <button type="button" id="pay" ${ps.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay crew</button></div>`;
      }
      const ms = maintState(g);
      if (ms.months) {
        body += `<div class="pay">Maintenance due <b>Cr${ms.owed.toLocaleString()}</b>
          <button type="button" id="paymaint" ${ms.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay maintenance</button></div>`;
      }
      // The annual overhaul, from four weeks before it falls due (and once it is late), in red.
      if (ms.overhaulDays <= OVERHAUL_NOTICE_DAYS && !overhauling(g)) {
        const d = Math.abs(ms.overhaulDays), days = `${d} day${d === 1 ? "" : "s"}`;
        body += `<div class="pay red">Annual overhaul ${ms.overhaulDays > 0 ? `due in <b>${days}</b>` : ms.overhaulDays === 0 ? "due <b>today</b>" : `<b>${days}</b> overdue`}</div>`;
      }
      const mg = mortgageState(g);
      if (g.ship.repossessed) {
        body += `<div class="pay">Repossessed by the bank at ${g.ship.repossessed.where}</div>`;
      } else if (mg.months) {
        // With automatic payment on, without late fees unless it missed one (mortgage.ts mortgageDueNow).
        const due = mortgageDueNow(g);
        // On a ship laid up (fleet.ts), named: its payments fall due all the same.
        const lp = loanParked(g.ship), on = lp ? ` on the ${lp.name}` : "";
        body += `<div class="pay">Mortgage due${on} <b>Cr${due.owed.toLocaleString()}</b>${due.auto ? " · paid automatically" : due.fees ? " with late fees" : ""}
          <button type="button" id="paymortgage" ${mg.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay mortgage</button></div>`;
        if (mg.demandBy) body += `<div class="pay">Final demand: pay by ${mg.demandBy} or lose the ship</div>`;
        else if (mg.flagged) body += `<div class="pay">The bank has flagged the ship</div>`;
      }
      // Redrawn several times a second, so only when it has changed; the buttons are handled on
      // pointer-down by one listener on the panel (below), so a redraw mid-click cannot lose them.
      // Pause is the P key (or the terminal header's button); the HUD shows it only while paused, with a button to carry on.
      const paused = g.ship.pausedAt !== undefined;
      // A fight holds the clock: it moves on six minutes a round, and nothing is fast-forwarded until it's over.
      const fighting = !!fight && !fight.outcome;
      if (fighting) body = body.replace(/\s*<button type="button" (?:id="ff"|class="ffk"|class="ffstop"|id="ffrefine")[^>]*>(?:<span class="sq"><\/span>|[^<]*)<\/button>/g, "");
      const pauseBar = fighting ? `<div class="pausebar on"><b>Clock held</b> six minutes a round, round ${fight.round || 1}</div>`
        // An encounter waiting on the captain holds it too (game.ts holdForEvent): answered at Piloting, it runs again.
        : g.ship.event && g.ship.eventHeld ? `<div class="pausebar on"><b>Clock held</b> ${g.ship.event.title.replace(/[&<>"]/g, "")}: answer it at Piloting</div>`
        : paused ? `<div class="pausebar on"><b>Paused</b>
        <button type="button" id="pause" title="Resume the game (P)">&#x25B6; Resume</button>
        <button type="button" id="waituntil" aria-label="Wait until" title="Wait until: fast-forward to a date and time, then pause">&#x23E9;</button></div>` : "";
      // A later release: its notes and the download for this copy, the installer or the portable .exe.
      const upd = update ? `<div class="update">TravellerOne ${update.version} is out (this is ${update.current})
        <button type="button" id="updnotes" title="The release notes, in your browser">Release notes</button>
        <button type="button" id="upddl" title="${update.portable ? "The new portable .exe, in your browser: run it in place of this one" : "The new installer, in your browser: close the game, then run it to upgrade"}">${update.portable ? "Download" : "Download installer"}</button>
        <button type="button" id="updx" title="Not now">&#x2715;</button>${updateSteps ? updateStepsHtml(update) : ""}</div>` : "";
      const html = `<div class="sys">${w.name} <span>${w.at} · ${subsectorOfWorld(u, w)}</span></div>${pauseBar}${upd}${body}`;
      if (html !== shownHud) { patchHud(html); shownHud = html; }
      where.hidden = false;
      // New lines in the notes box: show its foot, now the HUD is laid out (a hidden box has no height to scroll).
      if (freshNotes) { freshNotes.scrollTop = freshNotes.scrollHeight; freshNotes = null; }
    };
    let shownHud = "";
    let freshNotes: Element | null = null;
    /**
     * The HUD redrawn piece by piece: only the lines that changed are replaced. The countdowns change it several times a
     * second, and replacing the lot each time put the notes box back at its top, so it couldn't be scrolled. The notes
     * box is kept as it is while its lines are the same; with new lines it shows its foot, where the newest are.
     */
    const patchHud = (html: string) => {
      const next = document.createElement("template");
      next.innerHTML = html;
      const want = [...next.content.children], have = [...where.children];
      for (let i = 0; i < want.length; i++) {
        const now = have[i], el = want[i]!;
        if (now && now.outerHTML === el.outerHTML) continue;
        if (now) now.replaceWith(el); else where.append(el);
        if (el.classList.contains("notes")) freshNotes = el;
      }
      for (const extra of have.slice(want.length)) extra.remove();
    };
    where.addEventListener("pointerdown", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!btn || btn.disabled || e.button !== 0) return;
      e.preventDefault();
      // A station named in a notice: open it.
      if (btn.dataset.go) void openStation(btn.dataset.go as StationId);
      else if (btn.id === "pause") writeGame(setPaused(latest, latest.ship.pausedAt === undefined));
      else if (btn.id === "waituntil") openWaitPicker(document, () => latest, writeGame);
      else if (btn.id === "waiton") { const next = carryOnWaiting(latest); if (next) writeGame(next); }
      else if (btn.id === "waitx") writeGame(dropWait(latest));
      else if (btn.id === "pay") payCrew(latest, readPayroll(latest.ship.crewSeed));
      else if (btn.id === "paymaint") { const next = payMaintenance(latest); if (next) writeGame(next); }
      else if (btn.id === "paymortgage") { const next = payMortgage(latest); if (next) writeGame(next); }
      else if (btn.classList.contains("ffstop")) { stoppedHere(); writeGame(stopFastForward(latest, true)); }
      else if (btn.id === "lurkstop") { stoppedHere(); writeGame(endTaskNow(latest, LURKING, (ran) => `${now(latest).date} Stopped lying in wait after ${Math.floor(ran)} h ${String(Math.round((ran % 1) * 60)).padStart(2, "0")} min: no ship had come within range.`)); }
      else if (btn.id === "hudx") writeGame(withHud(latest, [], true));
      else if (btn.id === "updnotes") window.traveller?.openUpdate?.("notes");
      else if (btn.id === "upddl") { window.traveller?.openUpdate?.("download"); updateSteps = true; showWhere(latest); }
      else if (btn.id === "updx") { update = null; updateSteps = false; showWhere(latest); }
      // A task's (busy hours), or background work's (game hours: prospecting): the same button, the same fast-forward.
      else if (btn.classList.contains("ffk") && btn.dataset.until) { const next = waitForBackground(latest, Number(btn.dataset.until)); if (next) writeGame(next); }
      else if (btn.classList.contains("ffk")) writeGame(fastForwardTo(latest, Number(btn.dataset.end)));
      else if (btn.id === "ff") fastForward();
      else if (btn.id === "ffrefine") {
        const waiting = waitForRefining(latest);
        const task = waiting.ship.busy?.tasks.find((k) => k.label === WAIT_REFINING);
        writeGame(task ? fastForwardTo(waiting, task.startH + task.hours) : waiting);
      }
    });
    const fastForward = () => {
        // Play the rest over a few seconds: the clock still moves on by all of it.
        const g2 = latest, t2 = g2.ship.trip, j2 = g2.ship.jump;
        if (j2) {
          // Jump space carries on to the end: the rest of it in about fifteen seconds.
          const p0 = jumpProgress(j2);
          if (p0 >= 0.999 || jumpRemainingMs(j2) < paceMs(15000) + 1000) return;
          const realMs = paceMs(15000) / (1 - p0);
          writeGame({ ...g2, ship: { ...g2.ship, jump: { ...j2, realMs, realStart: gameNow() - p0 * realMs } } });
          return;
        }
        // A trip: the rest in about four seconds, a docking, landing or lift-off in about twenty (travel.ts ffMs).
        const ff = t2 && fastForwardTrip(t2);
        if (ff) writeGame({ ...g2, ship: { ...g2.ship, trip: ff } });
    };
    // Each console's LED bar, from the ship's state.
    const showLeds = (g: GameState) => {
      for (const c of consoles) showIndicator(c, indicatorFor(c.id, g));
      // A spare console at work shows what its station's console shows.
      for (const sp of spareConsoles) if (sp.station) showIndicator(sp, indicatorFor(sp.station, g));
    };
    let latest = startState(u);
    // The crew turn to talk now and then, when neither's station is busy (game.ts busyStations); a spare console's
    // sitter is as busy as the station they stand in for.
    people.chatter((id) => {
      const st = isSpare(id) ? spareConsoles.find((sp) => sp.seat === id)?.station : id;
      return !!st && busyStations(latest).has(st);
    });
    // The whole galaxy (universe.ts growGalaxy): the sector the ship is in, or during a jump the one she comes out in,
    // has its neighbours fetched if they aren't loaded, quietly, and joined to the map in place: nothing reloads, and a
    // jump's week gives it time. The terminal is told and joins them too. Not in a fight; once for each place.
    let grownAt = "", growing = false;
    const grow = (g: GameState) => {
      const at = g.ship.jump ? g.ship.jump.arrival.at : g.at;
      if (!u.galaxy || growing || g.ship.combat || at === grownAt) return;
      growing = true;
      growGalaxy(u, at).then((joined) => {
        grownAt = at; growing = false;
        if (joined.length) console.log(`[bridge] galaxy joined: ${joined.join(", ")}`);
      }).catch((err) => {
        growing = false; grownAt = at;
        console.warn("[bridge] galaxy", err);
        say(`The sectors round about couldn't be fetched from travellermap.com (${err instanceof Error ? err.message : String(err)}): the ship can't jump into them yet.`);
        setTimeout(() => { note.hidden = true; }, 10_000);
      });
    };
    // Sectors another window joined (a Settings import grows the galaxy too): joined here as well.
    window.addEventListener("storage", (e) => { if (e.key === GALAXY_REV_KEY) void joinKeptSectors(u); });
    // Every two seconds: which ships are near enough to see, and how many the sensors hold (outside.ts).
    setInterval(() => {
      const t0 = performance.now();
      sensorCount = outside.traffic(latest);
      if (import.meta.env.DEV && performance.now() - t0 > 100) console.log(`[perf] traffic held ${(performance.now() - t0).toFixed(0)} ms`);
    }, 2000);
    // Waiting until a date and time (waituntil.ts): paused there, or the offer to carry on once it's stopped short.
    setInterval(() => { const next = latest && waitTick(latest); if (next) writeGame(next); }, 100);
    const apply = (g: GameState) => {
      latest = g;
      pirateOut.set(g.ship.combat ?? null);
      redAlert.set(g.ship.combat && !g.ship.combat.outcome ? "red" : g.ship.dark ? "yellow" : null);
      applyFaults(g);
      showLeds(g);
      showWhere(g);
    };
    apply(latest);
    onGame(apply);
    // A ping when the HUD brings damage or a fast-forward stops short (ping.ts): played here on the bridge only.
    let heard = latest;
    // Everyone seen aboard this session, kept past their death: the crew store drops the dead before the log says so.
    const known = new Map<string, Known>();
    const remember = () => { for (const m of storedCrew(latest.ship.crewSeed) as unknown as Known[]) known.set(m.name, m); };
    remember();
    window.addEventListener("storage", (e) => { if (e.key === CREW_KEY) remember(); });
    onGame((g) => {
      if (pingFor(heard, g)) ping();
      // A death: a notice with the details (obituary.ts), not just the ping.
      const d = deathsIn(heard, g);
      if (d.deaths.length) showDeaths(d.deaths, d.after, known, `${describe(g.ship.loc, systemFor(g).bodies)}${u.byHex.get(g.at) ? `, ${u.byHex.get(g.at)!.name} system` : ""}`);
      heard = g;
    });
    grow(latest);
    onGame(grow);
    // The crew in their chairs, and again whenever the terminal changes them.
    // The crew take shadows but cast none: the chairs hide most of them, and
    // skinned figures in the shadow map cost frame rate for little to see.
    let crewSeed = latest.ship.crewSeed;
    void seatAll(storedCrew(crewSeed));
    showLeds(latest);
    onGame((g) => { if (g.ship.crewSeed !== crewSeed) { crewSeed = g.ship.crewSeed; void seatAll(storedCrew(crewSeed)); showLeds(g); } });
    window.addEventListener("storage", (e) => { if (e.key === CREW_KEY) { void seatAll(storedCrew(latest.ship.crewSeed)); showLeds(latest); } });
    watchTrips(() => latest, showWhere);
    // A later release on GitHub (Settings, Updates): asked once, here at start-up; shown at once, paused or not.
    if (readSettings().checkUpdates) void window.traveller?.checkUpdate?.().then((found) => { if (found) { update = found; showWhere(latest); } }).catch(() => {});
    // Test hook: change the game state as if a terminal had (capture script).
    (window as unknown as { __setGame: (g: GameState) => void }).__setGame = writeGame;
  }).catch((err) => {
    console.error("[bridge] universe", err);
    note.textContent = err instanceof Error ? err.message : String(err);
    note.classList.add("failed");
    note.hidden = false;
  });
  loading.remove();
  window.addEventListener("resize", () => engine.resize());
}

/** Turns the view to a station's console. Set once the scene is built. */
let look: { at(id: StationId): void } | null = null;

/**
 * How far below level (radians, as a camera's pitch) the middle of the window straight ahead is, seen
 * from the eye: from the lowest glass to the highest on a line dead ahead. The skim's horizon goes there.
 * `fallback` if no glass is ahead.
 */
function windowMiddle(eye: B.Vector3, glass: B.AbstractMesh[], fallback: number): number {
  for (const m of glass) m.computeWorldMatrix(true);
  let lo = Infinity, hi = -Infinity;
  for (let a = -0.9; a <= 0.9; a += 0.005) {
    const ray = new B.Ray(eye, new B.Vector3(0, Math.sin(a), Math.cos(a)), 200);
    if (glass.some((m) => ray.intersectsMesh(m).hit)) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
  }
  const pitch = lo <= hi ? -(lo + hi) / 2 : fallback;
  (window as unknown as { __skimHorizon: number }).__skimHorizon = pitch; // test hook
  console.log(`[skim] window ahead from ${lo.toFixed(3)} to ${hi.toFixed(3)} rad: horizon at pitch ${pitch.toFixed(3)}`);
  return pitch;
}

/**
 * Drag to look around from the seat, within what a seated person can turn to
 * see; the wheel zooms. Opening a station turns the view to its console.
 */
function setupLook(scene: B.Scene, camera: B.UniversalCamera, consoles: Console[], view: BridgeLayout["view"]): { at(id: StationId): void } {
  const maxYaw = view.maxYaw;
  let yaw = 0, pitch = view.pitch, tYaw = yaw, tPitch = pitch;
  let fov = camera.fov, tFov = fov;
  // Pans to a console are slower than following the mouse.
  let rate = 0.0001;
  let down: { x: number; y: number } | null = null;
  scene.onPointerObservable.add((p) => {
    const e = p.event as PointerEvent;
    if (p.type === B.PointerEventTypes.POINTERDOWN && e.button === 0) down = { x: e.clientX, y: e.clientY };
    if (p.type === B.PointerEventTypes.POINTERUP) down = null;
    if (p.type === B.PointerEventTypes.POINTERMOVE && down && e.buttons & 1) {
      tYaw = clamp(tYaw + e.movementX * 0.0032 * (fov / 1.2), -maxYaw, maxYaw);
      tPitch = clamp(tPitch + e.movementY * 0.0032 * (fov / 1.2), -0.75, 0.9);
      rate = 0.0001;
    }
    if (p.type === B.PointerEventTypes.POINTERWHEEL) {
      tFov = clamp(tFov * Math.pow(1.0012, (e as unknown as WheelEvent).deltaY), view.minFov, view.maxFov);
      rate = 0.0001;
    }
  });
  scene.onBeforeRenderObservable.add(() => {
    const k = 1 - Math.pow(rate, scene.getEngine().getDeltaTime() / 1000);
    yaw += (tYaw - yaw) * k;
    pitch += (tPitch - pitch) * k;
    fov += (tFov - fov) * k;
    camera.rotation.set(pitch, yaw, 0);
    camera.fov = fov;
  });
  // Test hook: point the view without a mouse (used by the capture script).
  (window as unknown as { __look: (y: number, p: number) => void }).__look = (y, p) => {
    tYaw = yaw = y;
    tPitch = pitch = p;
  };
  return {
    at(id) {
      const c = consoles.find((k) => k.id === id);
      if (!c) return;
      const d = c.focus.subtract(camera.position);
      tYaw = clamp(Math.atan2(d.x, d.z), -maxYaw, maxYaw);
      tPitch = clamp(Math.atan2(-d.y, Math.hypot(d.x, d.z)) - 0.05, -0.75, 0.9);
      rate = 0.02;
    },
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Hovering a console names it; clicking without dragging opens its terminal. */
function setupStations(scene: B.Scene, consoles: Console[]): void {
  // The spare consoles too: one with someone at it opens their role's station (its metadata says which; none while empty).
  const meshes = [...consoles.flatMap((c) => c.meshes), ...spareConsoles.flatMap((sp) => [sp.screen, sp.pick])];
  let hovered: StationId | null = null;
  let downAt: { x: number; y: number } | null = null;
  const highlight = new B.HighlightLayer("hover", scene, { mainTextureRatio: 0.5 });
  highlight.innerGlow = false;
  highlight.blurHorizontalSize = 0.6;
  highlight.blurVerticalSize = 0.6;
  const pickable = new Set(meshes);

  const setHover = (id: StationId | null, x = 0, y = 0) => {
    if (id !== hovered) {
      highlight.removeAllMeshes();
      if (id) {
        const colour = B.Color3.FromHexString(station(id).colour);
        for (const m of meshes) if ((m.metadata as { station?: StationId } | null)?.station === id && m.isVisible) highlight.addMesh(m, colour);
        // The station's badge, a see-through plate where a console's back faces the player (the Cockpit's side
        // consoles), would show the glow of the console behind it through its clear parts and wash the icon out.
        for (const m of scene.meshes) if (m.name === `badge-${id}`) highlight.addExcludedMesh(m as B.Mesh);
      }
      hovered = id;
    }
    canvas.style.cursor = id ? "pointer" : "default";
    if (id) {
      const st = station(id);
      const ind = consoles.find((c) => c.id === id)?.indicator;
      label.textContent = `${st.label}  ·  ${st.key}${ind ? `  ·  ${ind.text}` : ""}`;
      label.style.color = st.colour;
      label.style.left = `${x}px`;
      label.style.top = `${y}px`;
      label.hidden = false;
    } else label.hidden = true;
  };

  scene.onPointerObservable.add((p) => {
    const e = p.event as PointerEvent;
    if (p.type === B.PointerEventTypes.POINTERDOWN) downAt = { x: e.clientX, y: e.clientY };
    if (p.type === B.PointerEventTypes.POINTERMOVE) {
      if (e.buttons & 1) { setHover(null); return; }
      const hit = scene.pick(scene.pointerX, scene.pointerY, (m) => pickable.has(m as B.Mesh));
      const id = hit?.hit ? ((hit.pickedMesh?.metadata as { station?: StationId })?.station ?? null) : null;
      setHover(id, e.clientX, e.clientY);
    }
    if (p.type === B.PointerEventTypes.POINTERUP && downAt) {
      const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
      downAt = null;
      if (moved < 5 && hovered) openStation(hovered);
    }
  });
}

let secondScreen: Promise<boolean> | null = null;

// A new ship or universe, chosen on the terminal's Settings tab: start again from it.
window.addEventListener("storage", (e) => { if (e.key === SHIP_KEY || e.key === UNIVERSE_REV_KEY || e.key === NEW_GAME_KEY) location.reload(); });

/**
 * The terminal over the bridge (the pop-up): loaded once and kept, shown or hidden, not unloaded while it is the
 * terminal in use. It runs the game's rules (encounters, upkeep, arrivals: terminal/main.ts) whether it is seen or not
 * (the review, 15 December 2026: with it closed, a trip met nothing and the bank, the doctor and the port waited).
 */
let popUpWant: { station: string | null; open: boolean } = { station: null, open: false };
function popUp(station: string | null, open: boolean): void {
  popUpWant = { station, open };
  overlay.hidden = !open;
  if (!overlayFrame.getAttribute("src")) overlayFrame.src = `terminal.html?${station ? `station=${station}&` : ""}embedded=1`;
  else overlayFrame.contentWindow?.postMessage({ terminal: popUpWant }, "*");
  if (open) overlayFrame.focus();
}
/** The terminal in a window of its own now (the settings changed): the pop-up's goes, so one terminal runs the rules. */
function dropPopUp(): void {
  overlay.hidden = true;
  overlayFrame.removeAttribute("src");
}
// The pop-up's terminal loaded (or reloaded itself): whether it is in sight. Its station it keeps.
window.addEventListener("message", (e) => {
  if (e.data === "terminal-ready" && e.source === overlayFrame.contentWindow) overlayFrame.contentWindow?.postMessage({ terminal: { station: null, open: popUpWant.open } }, "*");
});

// At the start, the terminal loaded where the settings want it, so its rules run from the first: its own window on a
// second monitor; on one monitor, its own window hidden until a station is chosen (set to a window), or the pop-up
// hidden. A new game (no game yet) is set up as main() has it.
void (async () => {
  const mode = readSettings().terminal;
  if (window.traveller && mode !== "popup") {
    secondScreen = window.traveller.hasSecondScreen();
    if (await secondScreen) { window.traveller.openTerminal(null); return; }
    if (mode === "window") { if (readGame()) window.traveller.openTerminal(null, true, true); return; }
  }
  if (readGame() && !overlayFrame.getAttribute("src")) popUp(null, false);
})();

async function openStation(id: StationId): Promise<void> {
  look?.at(id);
  // Where the settings want the terminal: its own window (on a second monitor, or
  // always), or a pop-up over the bridge.
  const mode = readSettings().terminal;
  if (window.traveller && mode !== "popup") {
    secondScreen ??= window.traveller.hasSecondScreen();
    if (mode === "window" || await secondScreen) {
      dropPopUp();
      window.traveller.openTerminal(id, mode === "window");
      return;
    }
  }
  window.traveller?.closeTerminal();
  // The pop-up: the terminal takes over the main screen.
  popUp(id, true);
}

/** The pop-up closed: hidden, its terminal still running the rules. */
function closeOverlay(): void {
  popUp(null, false);
  canvas.focus();
}

window.addEventListener("message", (e) => {
  if (e.data === "close-terminal") closeOverlay();
  // The pop-up's terminal calling the captain (a fight, an event waiting): it opens at that station.
  const call = (e.data as { openStation?: StationId } | null)?.openStation;
  if (call && e.source === overlayFrame.contentWindow) void openStation(call);
});
window.traveller?.onStation((id) => {
  // Only reaches the bridge when there is no second window.
  popUp(id, true);
});
// The terminal switched station itself (its tabs or keys): face that console.
window.traveller?.onLookAt((id) => look?.at(id));
window.addEventListener("message", (e) => {
  const id = (e.data as { lookAt?: StationId } | null)?.lookAt;
  if (id) look?.at(id);
});
overlay.addEventListener("click", (e) => { if (e.target === overlay) closeOverlay(); });

main().catch((err) => {
  loading.textContent = `Failed to start: ${err instanceof Error ? err.message : String(err)}`;
  console.error(err);
});
