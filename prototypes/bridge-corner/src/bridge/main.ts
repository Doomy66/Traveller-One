import * as B from "@babylonjs/core";
import { gameNow } from "../shared/clock";
import { STATIONS, station, type StationId } from "../shared/stations";
import { buildRoom } from "./room";
import { buildSpace } from "./space";
import { buildConsoles, chairs, crewChairs, showIndicator, type Console } from "./consoles";
import { seatCrew } from "./seated";
import { makePeople } from "./people";
import { buildSkim } from "./skim";
import { buildBelt } from "./belt";
import { portOf } from "../shared/bodies";
import { mortgageState, payMortgage } from "../shared/mortgage";
import { storedCrew } from "../shared/looks";
import { CREW_KEY } from "../shared/payroll";
import { buildCanopy } from "./canopy";
import { loadUniverse, subsectorOfWorld, systemOfWorld, dayOf, UNIVERSE_REV_KEY } from "../shared/universe";
import { SHIP_KEY } from "../shared/ship";
import { payState, payCrew, readPayroll, owedText } from "../shared/payroll";
import { maintState, payMaintenance, applyFaults } from "../shared/upkeep";
import { tasksLeft, fastForwardTo, refiningHours, waitForRefining, WAIT_REFINING, setPaused, readGame } from "../shared/game";
import { onGame, startState, indicatorFor, writeGame, whenOf, watchTrips, later, now, jumpProgress, jumpRemainingMs, NEW_GAME_KEY, type GameState } from "../shared/game";
import { lookOf, type WorldLook } from "./world";
import { bodiesOf, bodyByKey, type Body } from "../shared/bodies";
import { starportOf } from "../shared/starport";
import { bodyAt, clearOf, describe, destination, manoeuvre, progress, tripAlong, speedKms, phaseOf, positionOf, tripPosition, type Location } from "../shared/travel";
import { contactsIn, contactPosition, kmBetween, type Contact } from "../shared/traffic";
import { buildShips } from "./ships";
import { buildHighport } from "./highport";
import { BODY_BEARING } from "./space";
import { buildStreaks } from "./streaks";
import { nearStars, skySeed } from "../shared/sky";
import { buildJumpSpace, JUMP_STYLES } from "./jumpspace";
import { readSettings, writeSettings, SETTINGS_KEY, type Quality } from "../shared/settings";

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


async function main(): Promise<void> {
  const engine = new B.Engine(canvas, true, { stencil: true, antialias: true, powerPreference: "high-performance" }, true);
  const scene = new B.Scene(engine);
  scene.clearColor = new B.Color4(0, 0, 0, 1);
  scene.ambientColor = new B.Color3(0.02, 0.02, 0.03);
  (window as unknown as { __scene: B.Scene }).__scene = scene;

  // Image-based lighting from a CC0 hangar HDRI (Poly Haven), kept dim: it only
  // gives the metal something to reflect.
  const env = new B.HDRCubeTexture("assets/hdri/hangar_interior_1k.hdr", scene, 256, false, true, false, true);
  scene.environmentTexture = env;
  scene.environmentIntensity = 0.25;

  // In the captain's chair at the back of the bridge, looking forward.
  const camera = new B.UniversalCamera("eye", new B.Vector3(3.2, 1.3, -0.85), scene);
  camera.inputs.clear();
  camera.minZ = 0.05;
  camera.maxZ = 20000;
  camera.fov = 1.2;

  const t0 = performance.now();
  const stage = (s: string) => console.log(`[bridge] ${s} at ${(performance.now() - t0).toFixed(0)} ms`);
  const space = await buildSpace(scene);
  stage("space built");
  const { kit } = await buildRoom(scene);
  stage("room loaded");
  const canopy = buildCanopy(scene);
  const consoles = buildConsoles(scene);

  // Interior lights: cool overheads and a warm fill from the back.
  const lights: B.PointLight[] = [];
  for (const [x, z, c, i] of [
    [1.0, 1.2, "#bfe4ff", 6], [5.4, 1.2, "#bfe4ff", 6], [3.2, 3.2, "#9fd0ff", 5], [3.2, -0.6, "#ffd9b0", 3],
  ] as const) {
    const l = new B.PointLight(`lamp${lights.length}`, new B.Vector3(x, z > 1.6 ? 3.0 : 2.25, z), scene);
    l.diffuse = B.Color3.FromHexString(c);
    l.intensity = i;
    l.range = 9;
    // The canopy glass is near-perfectly smooth: lit by the lamps it shows each
    // one as a sharp highlight (twice, glass being drawn both sides), which read
    // as fixed stars on the window. It takes only its faint reflection of the
    // surroundings.
    l.excludedMeshes.push(canopy.glass);
    lights.push(l);
  }
  space.sun.excludedMeshes.push(canopy.glass);

  // Shadows from the sun through the windows. Glass and space cast none.
  const shadows = new B.ShadowGenerator(2048, space.sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = B.ShadowGenerator.QUALITY_MEDIUM;
  shadows.bias = 0.0015;
  shadows.normalBias = 0.02;
  // The crew at their consoles: Quaternius figures, or the plain ones made in code, or none (C switches).
  // Seated once the game (and so the crew) is known, below.
  const people = makePeople(scene, crewChairs);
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
      bench: (frames = 60) => {
        const gl = (engine as B.Engine)._gl as WebGL2RenderingContext;
        scene.render(); gl.finish();
        const t0 = performance.now();
        for (let i = 0; i < frames; i++) { scene.render(); gl.finish(); }
        return (performance.now() - t0) / frames;
      },
    };
  }
  const casters = [...kit.meshes, ...canopy.frame, ...chairs, ...seated.meshes, ...consoles.flatMap((c) => c.meshes)].filter(
    (m) => !(m.material?.metadata as { glass?: boolean } | undefined)?.glass,
  );
  for (const m of casters) shadows.addShadowCaster(m, false);
  space.sun.shadowMinZ = 1;
  space.sun.shadowMaxZ = 60;
  space.sun.autoUpdateExtends = false;
  space.sun.orthoLeft = -8; space.sun.orthoRight = 8; space.sun.orthoTop = 8; space.sun.orthoBottom = -8;

  // Allow more than four lights per material (sun + four lamps).
  for (const m of scene.materials) if (m instanceof B.PBRMaterial) m.maxSimultaneousLights = 6;

  const glow = new B.GlowLayer("glow", scene, { mainTextureRatio: 0.5, blurKernelSize: 48 });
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
  pipeline.imageProcessing.exposure = 1.15;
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
  const applyQuality = (q: Quality) => {
    quality = q;
    const hi = q === "high", lo = q === "low";
    shadows.mapSize = hi ? 2048 : 1024;
    shadows.filteringQuality = hi ? B.ShadowGenerator.QUALITY_MEDIUM : B.ShadowGenerator.QUALITY_LOW;
    space.setShadowsAllowed(!lo);
    if (hi !== ssaoOn) {
      if (hi) scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline("ssao", camera);
      else scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline("ssao", camera);
      ssaoOn = hi;
    }
    glow.isEnabled = !lo;
    pipeline.samples = hi ? 4 : 1;
    pipeline.fxaaEnabled = !hi;
    pipeline.chromaticAberrationEnabled = !lo;
    pipeline.grainEnabled = !lo;
    engine.setHardwareScalingLevel(lo ? 1.5 / window.devicePixelRatio : 1 / window.devicePixelRatio);
  };
  applyQuality(readSettings().quality);
  // Changed on the terminal's Settings tab.
  window.addEventListener("storage", (e) => {
    if (e.key !== SETTINGS_KEY) return;
    const now0 = readSettings();
    if (now0.quality !== quality) applyQuality(now0.quality);
    if (now0.showAvatars !== avatars) { avatars = now0.showAvatars; setCrew(avatars ? "people" : "off"); }
  });

  look = setupLook(scene, camera, consoles);
  setupStations(scene, consoles);

  // HUD: frame rate, renderer and which GPU is drawing.
  const gl = (engine as B.Engine)._gl as WebGL2RenderingContext | undefined;
  const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
  const gpu = dbg && gl ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : engine.getGlInfo().renderer;
  let hudOn = true;
  let hudAcc = 0;
  scene.onAfterRenderObservable.add(() => {
    hudAcc += engine.getDeltaTime();
    if (hudAcc < 250 || !hudOn) return;
    hudAcc = 0;
    hud.textContent =
      `${engine.getFps().toFixed(0)} fps   ${engine.getRenderWidth()}x${engine.getRenderHeight()}\n` +
      `WebGL2 · ${gpu}\n` +
      `Quality: ${quality}   (Q to change, H hides this)   Crew: ${crewMode} (C)\n` +
      `Drag to look · click a console or press 1-5 · Esc closes · F11 full screen`;
  });

  // Developing: every 10 s, the frame rate and what the frame is spent on, to the dev server's console (electron/main.cjs).
  if (import.meta.env.DEV) {
    const inst = new B.SceneInstrumentation(scene);
    inst.captureFrameTime = true;
    inst.captureRenderTime = true;
    const einst = new B.EngineInstrumentation(engine);
    einst.captureGPUFrameTime = true;
    setInterval(() => {
      const gpu = einst.gpuFrameTimeCounter.average ? `${(einst.gpuFrameTimeCounter.average * 1e-6).toFixed(1)} ms GPU` : "GPU time n/a";
      console.log(`[perf] ${engine.getFps().toFixed(0)} fps · frame ${inst.frameTimeCounter.average.toFixed(1)} ms · render ${inst.renderTimeCounter.average.toFixed(1)} ms · ${gpu} · ${inst.drawCallsCounter.current} draws · ${scene.getActiveMeshes().length} meshes · ${engine.getRenderWidth()}x${engine.getRenderHeight()} · quality ${quality} · crew ${crewMode} · ${document.hidden ? "hidden" : "shown"}`);
    }, 10_000);
  }
  window.addEventListener("keydown", (e) => {
    // Typing in a box: the keys are the box's, not shortcuts.
    const tgt = e.target as HTMLElement | null;
    if (tgt && (tgt.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName))) return;
    if (e.key === "q" || e.key === "Q") {
      applyQuality(quality === "high" ? "medium" : quality === "medium" ? "low" : "high");
      writeSettings({ ...readSettings(), quality });
    }
    if (e.key === "h" || e.key === "H") { hudOn = !hudOn; hud.hidden = !hudOn; }
    if (e.key === "p" || e.key === "P") { const g = readGame(); if (g) writeGame(setPaused(g, g.ship.pausedAt === undefined)); }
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
  loadUniverse().then(async (u) => {
    stage(`universe read: ${u.name}, ${u.worlds.length} worlds`);
    const jumpSpace = buildJumpSpace(scene);
    glow.addExcludedMesh(jumpSpace.mesh);
    // In jump space the bridge is lit only by what is outside: a light just
    // beyond the canopy, coloured and pulsing with it.
    const jumpLight = new B.PointLight("jumpLight", new B.Vector3(3.2, 2.4, 5.6), scene);
    jumpLight.range = 24;
    jumpLight.intensity = 0;
    jumpLight.excludedMeshes.push(canopy.glass);
    // A preview of each style without jumping: J on the bridge, in turn.
    let preview: { style: number; seed: number; start: number; ms: number } | null = null;
    let previewNext = 0;
    window.addEventListener("keydown", (e) => {
      if (e.key !== "j" && e.key !== "J") return;
      preview = { style: previewNext, seed: Math.random() * 1000, start: performance.now(), ms: 15000 };
      previewNext = (previewNext + 1) % JUMP_STYLES.length;
    });
    const highport = buildHighport(scene);
    for (const m of highport.root.getChildMeshes()) space.addOutside(m);
    const streaks = buildStreaks(scene);
    const skim = buildSkim(scene, space, camera);
    const belt = buildBelt(scene, space.addOutside);
    // Other ships outside the windows: the traffic within short range (shared/traffic.ts); and how many the sensors hold.
    const shipsOut = buildShips(scene, space.addOutside);
    let sensorCount = 0;

    // The system as it was when the state last changed (a trip is played
    // against the system as it was when it set out).
    let sys: { key: string; system: ReturnType<typeof systemOfWorld>["system"]; bodies: Body[] } | null = null;
    const systemFor = (g: GameState) => {
      const key = `${g.at}|${g.date}|${g.hour}`;
      if (sys?.key === key) return sys;
      const w = u.byHex.get(g.at)!;
      const { system, names } = systemOfWorld(u, w, g.date, g.hour);
      sys = { key, system, bodies: bodiesOf(system, names, starportOf(w.uwp, w.seed).highport) };
      clearKm.clear();
      return sys;
    };
    // How far out "clear of the shadows" is from each body, worked out once.
    const clearKm = new Map<string, number>();
    const offsetOf = (loc: Location, s: NonNullable<typeof sys>) => {
      // In open space (after an inaccurate jump): as far off as the ship really is.
      if (loc.mode === "space" && loc.x !== undefined && loc.y !== undefined) {
        const b = round(bodyAt(loc, s.bodies));
        return Math.hypot(loc.x - b.x, loc.y - b.y) * 149_597_870.7;
      }
      if (loc.mode !== "clear") return 0;
      const b = round(bodyAt(loc, s.bodies));
      if (!clearKm.has(b.key)) clearKm.set(b.key, clearOf(s.system, s.bodies, b).km);
      return clearKm.get(b.key)!;
    };
    // The highport is in orbit round the main world: that is what is seen.
    const round = (b: Body) => (b.kind === "highport" && b.parent ? b.parent : b);

    /** Which body is outside the window, and how far off it is. */
    const viewOf = (g: GameState) => {
      const s = systemFor(g);
      const t = g.ship.trip;
      if (t) {
        const f = tripAlong(t, progress(t));
        // Heading out to deep space there is nothing ahead: the world stays astern, shrinking.
        return f < 0.5 || t.to.mode === "clear"
          ? { body: round(bodyAt(t.from, s.bodies)), km: f * t.km + offsetOf(t.from, s), s }
          : { body: round(bodyAt(t.to, s.bodies)), km: (1 - f) * t.km + offsetOf(t.to, s), s };
      }
      return { body: round(bodyAt(g.ship.loc, s.bodies)), km: offsetOf(g.ship.loc, s), s };
    };

    // Looks are built once per body and kept while in the system. They are built ahead of need
    // (warmLooks below), so a body is ready to see by the time the ship gets there.
    const looks = new Map<string, Promise<WorldLook>>();
    const lookBuilt = new Set<string>();
    const buildLook = (key: string, system: ReturnType<typeof systemOfWorld>["system"], body: Body) => {
      if (looks.has(key)) return;
      const p = lookOf(scene, system, body);
      looks.set(key, p);
      void p.then(() => lookBuilt.add(key), () => lookBuilt.add(key));
    };
    let lookFor = "", shownBody = "";
    const showBody = (g: GameState, body: Body, s: NonNullable<typeof sys>) => {
      const key = `${g.at}|${body.key}`;
      if (key === lookFor) return;
      lookFor = key;
      buildLook(key, s.system, body);
      void looks.get(key)!.then((look) => {
        if (lookFor !== key) return;
        space.setWorld(look);
        shownBody = key;
        stage(`showing ${body.name} ${body.uwp ?? ""}`);
      }).catch((err) => console.warn("[bridge] look", err));
    };
    // Looks built ahead, one at a time: first where a trip or jump is going (a jump's real
    // arrival, rolled when it set out), then every other body in the system, so arriving
    // anywhere finds it drawn.
    let warmSys: { hex: string; system: ReturnType<typeof systemOfWorld>["system"]; bodies: Body[] } | null = null;
    setInterval(() => {
      const g = latest;
      if (!g || [...looks.keys()].some((k) => !lookBuilt.has(k))) return;
      const j = g.ship.jump;
      const hex = j ? j.arrival.at : g.at;
      if (warmSys?.hex !== hex) {
        const w = u.byHex.get(hex);
        if (!w) return;
        const { system, names } = systemOfWorld(u, w, g.date, g.hour);
        warmSys = { hex, system, bodies: bodiesOf(system, names, starportOf(w.uwp, w.seed).highport) };
      }
      const { system, bodies } = warmSys;
      const first = [j ? j.arrival.loc.body : g.ship.trip?.to.body, g.ship.loc.body]
        .flatMap((k) => { const b = k ? bodyByKey(bodies, k) : undefined; return b ? [round(b)] : []; });
      const next = [...first, ...bodies.filter((b) => b.kind !== "highport")].find((b) => !looks.has(`${hex}|${b.key}`));
      if (next) buildLook(`${hex}|${next.key}`, system, next);
    }, 1500);

    let shownAt = "";
    let landedShown = false, landedKey = "";
    // Which way the ship faces. Setting out, it turns to face where it is going
    // (the world it leaves swings away behind); under way it keeps facing
    // forward, speeding up and slowing down; arriving, a last short turn puts
    // the body where it sits in orbit. The sky and sun turn with it.
    let heading = 0, tripStartHeading = 0, tripKey = "";
    const TURN_MS = 3000;
    const ease = (x: number) => x * x * (3 - 2 * x);

    // Every frame: the body and its distance, the streaks, the station.
    scene.onBeforeRenderObservable.add(() => {
      const g = latest;
      if (g.at !== shownAt) {
        shownAt = g.at;
        // A new system: its own sky, drawn once and kept while here.
        const here = u.byHex.get(g.at);
        if (here) space.setSky(skySeed(u, here), nearStars(u, here));
        // The last system's looks go, all but any built ahead for this one (during the jump).
        for (const [k, l] of looks) {
          if (k.startsWith(`${g.at}|`)) continue;
          void l.then((x) => x.surface.dispose()).catch(() => {});
          looks.delete(k);
          lookBuilt.delete(k);
        }
      }
      // Jump space, real or a preview: nothing else outside.
      const j = g.ship.jump;
      if (preview && performance.now() - preview.start > preview.ms) preview = null;
      if (j || preview) {
        const style = j ? j.style : preview!.style, seed = j ? j.seed : preview!.seed;
        const elapsed = j ? (gameNow() - (j.began ?? j.realStart)) / 1000 : (performance.now() - preview!.start) / 1000;
        const remaining = j ? jumpRemainingMs(j) / 1000 : (preview!.start + preview!.ms - performance.now()) / 1000;
        jumpSpace.show(true, style, seed, elapsed, remaining);
        space.setInJump(true);
        space.setNear(0);
        space.setPort(false);
        space.setLanded(null);
        landedShown = false;
        highport.setVisible(false);
        streaks.setSpeed(0);
        belt.set(0, false);
        jumpLight.diffuse = jumpSpace.glow();
        jumpLight.intensity = 14;
        target.hidden = true;
        return;
      }
      jumpSpace.show(false, 0, 0, 0, 0);
      space.setInJump(false);
      jumpLight.intensity = 0;
      const v = viewOf(g);
      showBody(g, v.body, v.s);
      {
        const tr = g.ship.trip;
        let bodyAngle = 0;
        if (tr) {
          const key = `${JSON.stringify(tr.from)}>${JSON.stringify(tr.to)}|${tr.hours}`;
          if (key !== tripKey) { tripKey = key; tripStartHeading = heading; }
          const pp = progress(tr), elapsed = pp * tr.realMs, remaining = tr.realMs - elapsed;
          const turnIn = ease(Math.min(1, elapsed / TURN_MS));
          const turnOut = ease(1 - Math.min(1, remaining / TURN_MS));
          heading = tripStartHeading + (Math.PI - BODY_BEARING) * turnIn + BODY_BEARING * turnOut;
          bodyAngle = tripAlong(tr, pp) < 0.5 || tr.to.mode === "clear" ? heading - tripStartHeading : heading - (tripStartHeading + Math.PI);
        } else if (tripKey) {
          heading = tripStartHeading + Math.PI;
          tripKey = "";
        }
        space.setHeading(heading);
        space.setBodyAngle(bodyAngle);
        highport.setAngle(bodyAngle);

        // Under way to somewhere still too small to make out: a marker over it, with its distance.
        const toBody = tr ? round(bodyAt(tr.to, v.s.bodies)) : null;
        if (tr && toBody && tr.to.mode !== "clear" && tripAlong(tr, progress(tr)) >= 0.5) {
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
      }
      const d0 = Math.max(v.body.diameterKm * 1.5, 15000);
      const nearNow = shownBody === `${g.at}|${v.body.key}` ? d0 / (d0 + v.km) : 0;
      space.setNear(nearNow);
      // Skimming a gas giant: the dive, the clouds and the climb out (skim.ts).
      skim.frame(g, nearNow);
      // At a belt: the rocks all round, and the port's rock if it has a starport (belt.ts). Not once landed.
      // Only when the ship is in the belt (in orbit, docked, or nearly there): out at the jump limit or anywhere else
      // in open space it is far off, and the field doesn't show.
      const awayFromBelt = !g.ship.trip && (g.ship.loc.mode === "landed" || g.ship.loc.mode === "clear" || g.ship.loc.mode === "space");
      belt.set(v.body.kind === "belt" && !awayFromBelt ? nearNow : 0, !!portOf(v.body));
      const t = g.ship.trip;
      const p = t ? progress(t) : 0;
      // The starfield follows the real speed, on a log scale: moving at once,
      // still building at hundreds of km/s.
      const kms = t ? speedKms(t, p) : 0;
      streaks.setSpeed(kms <= 0 ? 0 : Math.min(1, Math.log10(1 + kms * 10) / Math.log10(1 + 2000 * 10)));
      const f = t ? tripAlong(t, p) : 0;
      const docked = t ? (t.from.mode === "docked" && f < 0.002) || (t.to.mode === "docked" && f > 0.998) : g.ship.loc.mode === "docked";
      highport.setVisible(docked);
      // The downport, seen from the highport or from orbit round the main world.
      const atMain = v.body.main && !t && (g.ship.loc.mode === "docked" || g.ship.loc.mode === "orbit");
      space.setPort(atMain && /^[A-E]/.test(v.body.uwp ?? ""));
      // Landed: the ground and sky instead of the world from space.
      const isLanded = !t && g.ship.loc.mode === "landed";
      if (isLanded !== landedShown || (isLanded && landedKey !== shownBody)) {
        landedShown = isLanded;
        landedKey = shownBody;
        const key = `${g.at}|${v.body.key}`;
        if (isLanded && looks.has(key)) void looks.get(key)!.then((lk) => space.setLanded(lk));
        else space.setLanded(null);
      }
      if (isLanded) space.setNear(0);
      space.setTime((dayOf(now(g).date) * 24) + now(g).hour);
    });

    // The bridge HUD: which system, where in it, and when; under way, the
    // destination, speed, ETA and time to go, with a fast-forward.
    const kmText = (km: number) => km >= 1e6 ? `${(km / 1e6).toFixed(km >= 1e7 ? 0 : 1)}M km` : `${Math.round(km).toLocaleString()} km`;
    const hms = (hours: number) => {
      const sec = Math.max(0, Math.round(hours * 3600));
      const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
      return `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`;
    };
    const showWhere = (g: GameState) => {
      const w = u.byHex.get(g.at);
      if (!w) return;
      const s = systemFor(g);
      const t = g.ship.trip;
      let body = `<div>${describe(g.ship.loc, s.bodies)}</div><div class="when">${whenOf(g)}</div>`;
      const j = g.ship.jump;
      if (j) {
        const to = u.byHex.get(j.to);
        body = `<div>In jump space · to ${to?.name ?? j.to}${j.aim ? `, ${j.aim}` : ""}</div><div class="when">${whenOf(g)}</div>
          <div class="trip">${JUMP_STYLES[j.style]} · ETA ${whenOf(later(g, j.hours))}</div>
          <div class="trip">emerging in <b>${hms(j.hours * (1 - jumpProgress(j)))}</b>
            <button type="button" id="ff" title="Fast-forward to emerging">&#x23E9;</button></div>`;
      }
      if (t) {
        const p = progress(t);
        const kms = speedKms(t, p);
        const local = manoeuvre(t, s.bodies);
        body = `<div>${local ?? `Under way to ${destination(t.to, s.bodies)}`}${t.berthHold ? ` · holding for a berth (${t.berthHold} h)` : ""}</div>
          <div class="when">${whenOf(g)}</div>
          <div class="trip">${local ? "manoeuvring thrusters" : `${kms < 10 ? kms.toFixed(2) : kms.toFixed(1)} km/s · ${phaseOf(t, p)}`}</div>
          <div class="trip">ETA ${whenOf(later(g, t.hours))} · <b>${hms(t.hours * (1 - p))}</b> to go
            <button type="button" id="ff" title="Fast-forward to arrival">&#x23E9;</button></div>`;
      }
      // Everything the ship is busy with, soonest done first, each with a fast-forward to its end.
      if (g.ship.busy) {
        body += tasksLeft(g.ship.busy).map((k) => `<div class="trip">${k.label} · <b>${hms(k.left)}</b> to go
          <button type="button" class="ffk" data-end="${k.end}" title="Fast-forward to the end of this">&#x23E9;</button></div>`).join("");
      }
      // The processor refining unrefined fuel, on its own: how long until it is all done, and a button to wait for it.
      // In jump too: the jump's own fuel went at the start, and the processor works on what is left.
      const rh = refiningHours(now(g));
      if (rh > 0 && !(g.ship.busy?.tasks ?? []).some((k) => k.label === WAIT_REFINING)) {
        body += `<div class="trip">Refining fuel · <b>${hms(rh)}</b> to go
          ${t || j ? "" : `<button type="button" id="ffrefine" title="Wait here until it is all refined, fast-forwarded">&#x23E9;</button>`}</div>`;
      }
      // Traffic in sensor range (shared/traffic.ts).
      if (sensorCount && !j) body += `<div class="trip">Sensors · ${sensorCount} contact${sensorCount === 1 ? "" : "s"} within 50,000 km</div>`;
      // An encounter waiting on the captain (Piloting deals with it).
      if (g.ship.event) body += `<div class="pay">&#x26A0; ${g.ship.event.title}: see Piloting</div>`;
      if (g.ship.court) body += `<div class="pay">&#x26A0; Before ${g.ship.court.where}'s court: see Piloting</div>`;
      if (g.ship.ended) body += `<div class="pay">The ship's story has ended: ${g.ship.ended.why}</div>`;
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
          <button type="button" id="pay" ${ps.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay</button></div>`;
      }
      const ms = maintState(g);
      if (ms.months) {
        body += `<div class="pay">Maintenance due <b>Cr${ms.owed.toLocaleString()}</b>
          <button type="button" id="paymaint" ${ms.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay</button></div>`;
      }
      const mg = mortgageState(g);
      if (g.ship.repossessed) {
        body += `<div class="pay">Repossessed by the bank at ${g.ship.repossessed.where}</div>`;
      } else if (mg.months) {
        // With automatic payment on it goes out without late fees (the bank took it on the day), so none are shown.
        const auto = readSettings().autoPayMortgage;
        body += `<div class="pay">Mortgage due <b>Cr${(auto ? mg.owed - mg.fees : mg.owed).toLocaleString()}</b>${auto ? " · paid automatically" : mg.fees ? " with late fees" : ""}
          <button type="button" id="paymortgage" ${mg.canPay ? "" : "disabled title=\"Not enough credits\""}>Pay</button></div>`;
        if (mg.demandBy) body += `<div class="pay">Final demand: pay by ${mg.demandBy} or lose the ship</div>`;
        else if (mg.flagged) body += `<div class="pay">The bank has flagged the ship</div>`;
      }
      // Redrawn several times a second, so only when it has changed; the buttons are handled on
      // pointer-down by one listener on the panel (below), so a redraw mid-click cannot lose them.
      // Pause is the P key (or the terminal header's button); the HUD shows it only while paused, with a button to carry on.
      const paused = g.ship.pausedAt !== undefined;
      const pauseBar = paused ? `<div class="pausebar on"><b>Paused</b>
        <button type="button" id="pause" title="Resume the game (P)">&#x25B6; Resume</button></div>` : "";
      const html = `<div class="sys">${w.name} <span>${w.at} · ${subsectorOfWorld(u, w)}</span></div>${pauseBar}${body}`;
      if (html !== shownHud) { where.innerHTML = html; shownHud = html; }
      where.hidden = false;
    };
    let shownHud = "";
    where.addEventListener("pointerdown", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!btn || btn.disabled || e.button !== 0) return;
      e.preventDefault();
      if (btn.id === "pause") writeGame(setPaused(latest, latest.ship.pausedAt === undefined));
      else if (btn.id === "pay") payCrew(latest, readPayroll(latest.ship.crewSeed));
      else if (btn.id === "paymaint") { const next = payMaintenance(latest); if (next) writeGame(next); }
      else if (btn.id === "paymortgage") { const next = payMortgage(latest); if (next) writeGame(next); }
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
          if (p0 >= 0.999 || jumpRemainingMs(j2) < 16000) return;
          const realMs = 15000 / (1 - p0);
          writeGame({ ...g2, ship: { ...g2.ship, jump: { ...j2, realMs, realStart: gameNow() - p0 * realMs } } });
          return;
        }
        if (!t2) return;
        const p0 = progress(t2);
        if (p0 >= 0.999) return;
        const realMs = 4000 / (1 - p0);
        writeGame({ ...g2, ship: { ...g2.ship, trip: { ...t2, realMs, realStart: gameNow() - p0 * realMs } } });
    };
    // Each console's LED bar, from the ship's state.
    const showLeds = (g: GameState) => { for (const c of consoles) showIndicator(c, indicatorFor(c.id, g)); };
    let latest = startState(u);
    // Every two seconds: which ships are near enough to see, and how many the sensors hold (contacts change each six-hour watch).
    let trafficKey = "", contacts: Contact[] = [];
    setInterval(() => {
      const g = latest;
      if (g.ship.jump || (!g.ship.trip && g.ship.loc.mode === "landed")) { shipsOut.set([]); sensorCount = 0; return; }
      const s = systemFor(g), w = u.byHex.get(g.at);
      if (!w) return;
      const key = `${g.at}|${Math.floor((dayOf(g.date) * 24 + g.hour) / 6)}`;
      if (key !== trafficKey) { trafficKey = key; contacts = contactsIn(u, w, s.bodies, g, dayOf); }
      const at = g.ship.trip ? tripPosition(g.ship.trip, progress(g.ship.trip), s.system, s.bodies) : positionOf(g.ship.loc, s.system, s.bodies);
      const km = contacts.map((c) => ({ c, km: kmBetween(at, contactPosition(c, (l) => positionOf(l, s.system, s.bodies))) }));
      shipsOut.set(km.filter((x) => x.km <= 1_250).map((x) => ({ thrusting: x.c.thrust > 0 })));
      sensorCount = km.filter((x) => x.km <= 50_000).length;
    }, 2000);
    const apply = (g: GameState) => {
      latest = g;
      applyFaults(g);
      showLeds(g);
      showWhere(g);
    };
    apply(latest);
    onGame(apply);
    // The crew in their chairs, and again whenever the terminal changes them.
    // The crew take shadows but cast none: the chairs hide most of them, and
    // skinned figures in the shadow map cost frame rate for little to see.
    let crewSeed = latest.ship.crewSeed;
    void people.setCrew(storedCrew(crewSeed));
    onGame((g) => { if (g.ship.crewSeed !== crewSeed) { crewSeed = g.ship.crewSeed; void people.setCrew(storedCrew(crewSeed)); } });
    window.addEventListener("storage", (e) => { if (e.key === CREW_KEY) void people.setCrew(storedCrew(latest.ship.crewSeed)); });
    watchTrips(() => latest, showWhere);
    // Test hook: change the game state as if a terminal had (capture script).
    (window as unknown as { __setGame: (g: GameState) => void }).__setGame = writeGame;
  }).catch((err) => console.error("[bridge] universe", err));
  loading.remove();
  hud.hidden = false;
  window.addEventListener("resize", () => engine.resize());
}

/** Turns the view to a station's console. Set once the scene is built. */
let look: { at(id: StationId): void } | null = null;

/**
 * Drag to look around from the seat, within what a seated person can turn to
 * see; the wheel zooms. Opening a station turns the view to its console.
 */
function setupLook(scene: B.Scene, camera: B.UniversalCamera, consoles: Console[]): { at(id: StationId): void } {
  let yaw = 0, pitch = 0.12, tYaw = yaw, tPitch = pitch;
  let fov = camera.fov, tFov = fov;
  // Pans to a console are slower than following the mouse.
  let rate = 0.0001;
  let down: { x: number; y: number } | null = null;
  scene.onPointerObservable.add((p) => {
    const e = p.event as PointerEvent;
    if (p.type === B.PointerEventTypes.POINTERDOWN && e.button === 0) down = { x: e.clientX, y: e.clientY };
    if (p.type === B.PointerEventTypes.POINTERUP) down = null;
    if (p.type === B.PointerEventTypes.POINTERMOVE && down && e.buttons & 1) {
      tYaw = clamp(tYaw + e.movementX * 0.0032 * (fov / 1.2), -2.0, 2.0);
      tPitch = clamp(tPitch + e.movementY * 0.0032 * (fov / 1.2), -0.75, 0.9);
      rate = 0.0001;
    }
    if (p.type === B.PointerEventTypes.POINTERWHEEL) {
      tFov = clamp(tFov * Math.pow(1.0012, (e as unknown as WheelEvent).deltaY), 0.55, 1.45);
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
      tYaw = clamp(Math.atan2(d.x, d.z), -2.0, 2.0);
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
  const meshes = consoles.flatMap((c) => c.meshes);
  const highlight = new B.HighlightLayer("hover", scene, { mainTextureRatio: 0.5 });
  highlight.innerGlow = false;
  highlight.blurHorizontalSize = 0.6;
  highlight.blurVerticalSize = 0.6;
  let hovered: StationId | null = null;
  let downAt: { x: number; y: number } | null = null;
  const pickable = new Set(meshes);

  const setHover = (id: StationId | null, x = 0, y = 0) => {
    if (id !== hovered) {
      highlight.removeAllMeshes();
      if (id) {
        const colour = B.Color3.FromHexString(station(id).colour);
        for (const m of meshes) if ((m.metadata as { station: StationId }).station === id) highlight.addMesh(m, colour);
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

// At the start: the terminal window on a second monitor, if there is one and the settings want a window.
if (window.traveller && readSettings().terminal !== "popup") {
  secondScreen = window.traveller.hasSecondScreen();
  void secondScreen.then((two) => { if (two) window.traveller!.openTerminal(null); });
}

async function openStation(id: StationId): Promise<void> {
  look?.at(id);
  // Where the settings want the terminal: its own window (on a second monitor, or
  // always), or a pop-up over the bridge.
  const mode = readSettings().terminal;
  if (window.traveller && mode !== "popup") {
    secondScreen ??= window.traveller.hasSecondScreen();
    if (mode === "window" || await secondScreen) {
      window.traveller.openTerminal(id, mode === "window");
      return;
    }
  }
  window.traveller?.closeTerminal();
  // The pop-up: the terminal takes over the main screen.
  overlayFrame.src = `terminal.html?station=${id}&embedded=1`;
  overlay.hidden = false;
}

function closeOverlay(): void {
  overlay.hidden = true;
  overlayFrame.removeAttribute("src");
  canvas.focus();
}

window.addEventListener("message", (e) => {
  if (e.data === "close-terminal") closeOverlay();
});
window.traveller?.onStation((id) => {
  // Only reaches the bridge when there is no second window.
  overlayFrame.src = `terminal.html?station=${id}&embedded=1`;
  overlay.hidden = false;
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
