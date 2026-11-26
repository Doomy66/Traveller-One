import * as B from "@babylonjs/core";
import { buildSpace } from "./space";
import { buildOutside, driveOutside } from "./outside";
import { LAYOUTS } from "./layouts";
import { bridgeOf } from "../shared/bridges";
import { SHIP } from "../shared/ship";
import { readSettings } from "../shared/settings";
import type { Universe } from "../shared/universe";
import type { GameState } from "../shared/game";

/**
 * The observation port (Sensors): the view all round the ship, with no ship in it. A small Babylon scene of its own,
 * the terminal being a window apart from the bridge: the same outside the bridge draws, driven from the game by the
 * same code (outside.ts), less what only the bridge has (its room, lamps, glow and post-processing).
 * Built when the tab is opened and thrown away when it is left; drawn only while it is on the page.
 */
export interface PortView {
  /** The view, to be put on the page (it may be taken off and put back on a redraw: its canvas keeps its scene). */
  el: HTMLElement;
  dispose(): void;
}

/** Where the eye is: a seat on the bridge, more or less (space.ts and landed.ts draw round it). */
const EYE = new B.Vector3(3.2, 1.4, 0);

export async function mountPort(u: Universe, game: () => GameState): Promise<PortView> {
  const el = document.createElement("div");
  el.className = "port-view";
  const canvas = document.createElement("canvas");
  const hint = document.createElement("p");
  hint.className = "port-hint";
  hint.textContent = "Drag to look round · wheel to zoom · double-click to look ahead";
  el.append(canvas, hint);
  // Drawn at one pixel per CSS pixel, whatever the screen's scaling, and without anti-aliasing: a second WebGL
  // context on a laptop GPU that may be power-capped (the bridge is drawing too).
  const engine = new B.Engine(canvas, false, { stencil: true, antialias: false, alpha: false, powerPreference: "high-performance" }, false);
  const scene = new B.Scene(engine);
  scene.skipPointerMovePicking = true;
  scene.skipPointerDownPicking = true;
  scene.skipPointerUpPicking = true;
  scene.clearColor = new B.Color4(0, 0, 0, 1);
  scene.ambientColor = new B.Color3(0.02, 0.02, 0.03);
  // The bridge's dim reflected surroundings (main.ts): without them the stations' metal (PBR) reflects nothing and
  // goes black on its shadowed side. The same small HDRI, the same strength.
  scene.environmentTexture = new B.HDRCubeTexture("assets/hdri/hangar_interior_1k.hdr", scene, 256, false, true, false, true);
  scene.environmentIntensity = 0.25;
  // Tone mapping as the bridge's post-processing pipeline (its bridge's exposure), straight on the materials: no extra passes.
  const ip = scene.imageProcessingConfiguration;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = LAYOUTS[bridgeOf(SHIP, readSettings().bridge)].exposure;
  ip.contrast = 1.12;

  const camera = new B.UniversalCamera("portEye", EYE.clone(), scene);
  camera.inputs.clear();
  camera.minZ = 0.05;
  camera.maxZ = 20000;
  camera.fov = 1.0;

  const space = await buildSpace(scene);
  space.setInteriorSun(false);
  space.setShadowsAllowed(false);
  const outside = driveOutside(scene, u, buildOutside(scene, space, camera, 0));

  // ---- The view: drag to look round, all the way round and up and down; the wheel zooms; a double-click looks ahead.
  let yaw = 0, pitch = 0, tYaw = 0, tPitch = 0, fov = 1.0, tFov = 1.0;
  let down: { x: number; y: number; id: number } | null = null;
  const LIMIT = Math.PI / 2 - 0.02;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!down || e.pointerId !== down.id) return;
    // A drag across the canvas's width turns the view by about its field of view: what was under the pointer stays under it.
    const k = fov / Math.max(1, canvas.clientHeight);
    tYaw -= (e.clientX - down.x) * k;
    tPitch = Math.max(-LIMIT, Math.min(LIMIT, tPitch - (e.clientY - down.y) * k));
    down = { ...down, x: e.clientX, y: e.clientY };
  });
  const up = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    canvas.classList.remove("dragging");
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    tFov = Math.max(0.3, Math.min(1.5, tFov * Math.exp(e.deltaY * 0.001)));
  }, { passive: false });
  canvas.addEventListener("dblclick", () => { tYaw = Math.round(tYaw / (2 * Math.PI)) * 2 * Math.PI; tPitch = 0; tFov = 1.0; });
  let lastMs = performance.now();
  scene.onBeforeRenderObservable.add(() => {
    const t = performance.now(), dt = Math.min(100, t - lastMs);
    lastMs = t;
    // Eased towards where the pointer has put it: smooth at any frame rate.
    const a = 1 - Math.exp(-dt / 60);
    yaw += (tYaw - yaw) * a; pitch += (tPitch - pitch) * a; fov += (tFov - fov) * a;
    camera.rotation.set(pitch, yaw, 0);
    camera.fov = fov;
  });

  let disposed = false;
  // What is outside, from the game: as the bridge sees it (outside.ts).
  scene.onBeforeRenderObservable.add(() => {
    const g = game();
    outside.atSystem(g);
    // In jump space no station is open, so this view is never seen there; drawn empty if it is.
    if (g.ship.jump) outside.inJump();
    else outside.frame(g);
  });
  // The traffic near enough to see, every two seconds (as the bridge's).
  outside.traffic(game());
  const trafficTimer = setInterval(() => outside.traffic(game()), 2000);

  // Drawn only while the canvas is on the page and has a size; the size follows the panel's.
  const resize = new ResizeObserver(() => engine.resize());
  resize.observe(canvas);
  engine.runRenderLoop(() => {
    if (!canvas.isConnected || !canvas.clientWidth || document.hidden) return;
    scene.render();
  });

  return {
    el,
    dispose() {
      if (disposed) return;
      disposed = true;
      outside.dispose();
      clearInterval(trafficTimer);
      resize.disconnect();
      engine.stopRenderLoop();
      scene.dispose();
      engine.dispose();
      el.remove();
    },
  };
}
