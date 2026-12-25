import * as B from "@babylonjs/core";
import { newScene } from "../ui/make";
import { buildSpace } from "./space";
import { buildOutside, driveOutside } from "./outside";
import { buildOwnShip } from "./ownship";
import { EYE } from "./landed";
import { easeBetween } from "../shared/easing";
import { LAYOUTS } from "./layouts";
import { bridgeOf } from "../shared/bridges";
import { SHIP } from "../shared/ship";
import { readSettings } from "../shared/settings";
import type { Universe } from "../shared/universe";
import type { GameState } from "../shared/game";

/**
 * The observation port (Sensors): our ship from above and behind, and all that is round her (the user's, 22 December 2026;
 * it was the view from the bridge with no ship in it). A small Babylon scene of its own,
 * the terminal being a window apart from the bridge: the same outside the bridge draws, driven from the game by the
 * same code (outside.ts), less what only the bridge has (its room, lamps, glow and post-processing).
 * Built when the tab is opened and thrown away when it is left; drawn only while it is on the page.
 */
export interface PortView {
  /** The view, to be put on the page (it may be taken off and put back on a redraw: its canvas keeps its scene). */
  el: HTMLElement;
  dispose(): void;
}

/** First seen from: this far up from level astern (radians), and this many times as far off as her middle is from her furthest corner. */
const RISE = 0.4, OFF = 2.4;
/** How far below the middle of the picture she sits, radians. */
const TILT = 0.14;
/** The eye is kept this far over the ground, m. */
const EYE_CLEAR_M = 3;

export async function mountPort(u: Universe, game: () => GameState): Promise<PortView> {
  const el = document.createElement("div");
  el.className = "port-view";
  const canvas = document.createElement("canvas");
  const hint = document.createElement("p");
  hint.className = "port-hint";
  hint.textContent = "Drag to go round her · wheel to zoom · double-click for behind and above";
  el.append(canvas, hint);
  // Drawn at one pixel per CSS pixel, whatever the screen's scaling: a second WebGL
  // context on a laptop GPU that may be power-capped (the bridge is drawing too). Anti-aliased, for the edges of her hull.
  const engine = new B.Engine(canvas, true, { stencil: true, antialias: true, alpha: false, powerPreference: "high-performance" }, false);
  const scene = newScene(engine);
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
  camera.minZ = 0.5; // nothing is nearer than her hull
  camera.maxZ = 20000;
  camera.fov = 1.0;

  const space = await buildSpace(scene);
  space.setInteriorSun(false);
  space.setShadowsAllowed(false);
  const outside = driveOutside(scene, u, buildOutside(scene, space, camera, 0));

  // ---- The view: drag to go round her, all the way round, over and under; the wheel comes in and stands off; a
  // double-click goes back behind and above. `yaw` and `rise` are where the eye is, round from astern and up (radians);
  // `off`, how far off for her size.
  const ship = buildOwnShip(scene, space.addOutside);
  let yaw = 0, rise = RISE, off = OFF, tYaw = 0, tRise = RISE, tOff = OFF;
  let down: { x: number; y: number; id: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!down || e.pointerId !== down.id) return;
    // The ship turns with the pointer, as in Admin's view of her (shipview.ts).
    tYaw += (e.clientX - down.x) / 250;
    tRise = Math.max(-1.3, Math.min(1.5, tRise + (e.clientY - down.y) / 250));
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
    tOff = Math.max(1.3, Math.min(8, tOff * Math.exp(e.deltaY * 0.001)));
  }, { passive: false });
  canvas.addEventListener("dblclick", () => { tYaw = Math.round(tYaw / (2 * Math.PI)) * 2 * Math.PI; tRise = RISE; tOff = OFF; });

  const eye = new B.Vector3(), shift = new B.Vector3();
  let lastMs = performance.now();
  /** The eye and the ship for this frame, once what is outside is placed. */
  const place = (g: GameState, fall: number | null) => {
    // (Its own clock: the engine's counts every frame, and only every other one is drawn.)
    const t = performance.now(), a = 1 - Math.exp(-Math.min(100, t - lastMs) / 60);
    lastMs = t;
    // Eased towards where the pointer has put it: smooth at any frame rate.
    yaw += (tYaw - yaw) * a; rise += (tRise - rise) * a; off += (tOff - off) * a;
    const d = off * ship.reach;
    eye.set(-Math.sin(yaw) * Math.cos(rise), Math.sin(rise), -Math.cos(yaw) * Math.cos(rise)).scaleInPlace(d).addInPlace(ship.middle);
    // Closing on a world or climbing from one, it is drawn small and near, round the bridge's eye (landed.ts, space.ts):
    // the eye stays there then, with the ship drawn out ahead of it, and comes away behind her as she nears the ground.
    const high = space.over(EYE), seat = high < Infinity ? easeBetween(1200, 2200, high) : fall === null ? 0 : easeBetween(0, 0.1, fall);
    EYE.subtractToRef(eye, shift).scaleInPlace(seat);
    eye.addInPlace(shift);
    // Never in the ground behind her: lifted over it, still looking at her.
    const low = Math.max(0, EYE_CLEAR_M - space.over(eye));
    eye.y += low;
    camera.position.copyFrom(eye);
    const to = ship.middle.add(shift).subtractInPlace(eye);
    // She sits a little below the middle of the picture, what is ahead of her above.
    camera.rotation.set(Math.atan2(-to.y, Math.hypot(to.x, to.z)) - TILT, Math.atan2(to.x, to.z), 0);
    ship.set(shift, !!g.ship.trip && !g.ship.combat, seat > 0 ? Infinity : space.over(ship.middle));
  };

  if (import.meta.env.DEV) (window as unknown as { __port: unknown }).__port = { scene, engine };
  let disposed = false;
  // What is outside, from the game: as the bridge sees it (outside.ts).
  scene.onBeforeRenderObservable.add(() => {
    const g = game();
    outside.atSystem(g);
    // In jump space no station is open, so this view is never seen there; drawn empty but for the ship if it is.
    if (g.ship.jump) { outside.inJump(); place(g, null); }
    else place(g, outside.frame(g).fall);
  });
  // The traffic near enough to see, every two seconds (as the bridge's).
  outside.traffic(game());
  const trafficTimer = setInterval(() => outside.traffic(game()), 2000);

  // Drawn only while the canvas is on the page and has a size; the size follows the panel's.
  const resize = new ResizeObserver(() => engine.resize());
  resize.observe(canvas);
  // Every other frame: the bridge is drawing too, on the same card.
  let turn = 0;
  engine.runRenderLoop(() => {
    if (++turn % 2 || !canvas.isConnected || !canvas.clientWidth || document.hidden) return;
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
