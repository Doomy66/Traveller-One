import * as B from "@babylonjs/core";
import { STATIONS, station, type StationId } from "../shared/stations";
import { buildRoom } from "./room";
import { buildSpace } from "./space";
import { buildConsoles, chairs, showIndicator, type Console } from "./consoles";
import { buildCanopy } from "./canopy";
import { loadUniverse, subsectorOfWorld, dayOf } from "../shared/universe";
import { onGame, startState, indicatorFor, writeGame, whenOf, type GameState } from "../shared/game";
import { lookOf } from "./world";

const canvas = document.getElementById("view") as HTMLCanvasElement;
const hud = document.getElementById("hud")!;
const label = document.getElementById("label")!;
const overlay = document.getElementById("overlay")!;
const overlayFrame = document.getElementById("overlay-frame") as HTMLIFrameElement;
const loading = document.getElementById("loading")!;
const where = document.getElementById("where")!;

type Quality = "high" | "medium" | "low";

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
    lights.push(l);
  }

  // Shadows from the sun through the windows. Glass and space cast none.
  const shadows = new B.ShadowGenerator(2048, space.sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = B.ShadowGenerator.QUALITY_MEDIUM;
  shadows.bias = 0.0015;
  shadows.normalBias = 0.02;
  const casters = [...kit.meshes, ...canopy.frame, ...chairs, ...consoles.flatMap((c) => c.meshes)].filter(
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
    space.sun.shadowEnabled = !lo;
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
  applyQuality("high");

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
      `Quality: ${quality}   (Q to change, H hides this)\n` +
      `Drag to look · click a console or press 1-5 · Esc closes · F11 full screen`;
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "q" || e.key === "Q") applyQuality(quality === "high" ? "medium" : quality === "medium" ? "low" : "high");
    if (e.key === "h" || e.key === "H") { hudOn = !hudOn; hud.hidden = !hudOn; }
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
    // The world is rebuilt only when the ship arrives somewhere new; travel in
    // the system and the passing hours just move and turn it.
    let shownAt = "", wanted = "";
    const showWorld = async (g: GameState) => {
      if (g.at === shownAt || g.at === wanted) return;
      wanted = g.at;
      const w = u.byHex.get(g.at);
      if (!w) return;
      const look = await lookOf(scene, u, w, g.date);
      if (wanted !== g.at) { look.surface.dispose(); return; }
      shownAt = g.at;
      space.setWorld(look);
      apply(latest);
      stage(`world shown: ${w.name} ${w.uwp}`);
    };
    // The bridge HUD: which system, where in it, and when.
    const showWhere = (g: GameState) => {
      const w = u.byHex.get(g.at);
      if (!w) return;
      const place = g.ship.place === "jumpPoint" ? "Clear of the jump shadow" : `In orbit at ${w.name}`;
      where.innerHTML =
        `<div class="sys">${w.name} <span>${w.at} · ${subsectorOfWorld(u, w)}</span></div>` +
        `<div>${place}</div><div class="when">${whenOf(g)}</div>`;
      where.hidden = false;
    };
    // Each console's LED bar, from the ship's state.
    const showLeds = (g: GameState) => { for (const c of consoles) showIndicator(c, indicatorFor(c.id, g)); };
    let latest = startState(u);
    const apply = (g: GameState) => {
      latest = g;
      showLeds(g);
      showWhere(g);
      space.setPlace(g.ship.place === "jumpPoint");
      space.setTime(dayOf(g.date) * 24 + g.hour);
    };
    apply(latest);
    await showWorld(latest);
    onGame((g) => { apply(g); void showWorld(g); });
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

async function openStation(id: StationId): Promise<void> {
  look?.at(id);
  secondScreen ??= window.traveller?.hasSecondScreen() ?? Promise.resolve(false);
  if (await secondScreen) {
    window.traveller!.openTerminal(id);
    return;
  }
  // One monitor: the terminal takes over the main screen.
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
